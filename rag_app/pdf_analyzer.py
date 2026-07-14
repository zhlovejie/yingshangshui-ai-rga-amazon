from __future__ import annotations

import json
import logging
import tempfile
from io import BytesIO
from pathlib import Path

import pdfplumber
import pymupdf4llm
from fastapi import HTTPException, UploadFile
from openai import APIError, APITimeoutError, AsyncOpenAI, RateLimitError
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

from .config import Settings
from .schemas import AnalysisResult

PDF_ANALYSIS_PROMPT_TEMPLATE = """
请仔细解析文件内容，并严格按照以下JSON Schema返回数据：
1. 不得新增/遗漏字段
2. 字段名必须完全匹配（大小写、下划线）
3. 金额字段必须返回纯数字（如1865.72，禁止带 USD、逗号、$）
4. 缺失字段返回默认值：字符串返回""，数字返回0，数组返回[]
5. 仅返回JSON，无任何额外文字

JSON Schema：
{
  "statement_summary_totals": {
    "total_amount_due": 数字
  },
  "single_country_campaign_details": {
    "campaign_details_table": [
      {
        "campaign_name": "字符串",
        "amount_ex_tax": 数字
      }
    ],
    "campaign_charge_details_total": 数字
  }
}
"""

PDF_ALLOWED_CONTENT_TYPES = {
    "application/pdf",
    "application/octet-stream",
    "application/x-pdf",
}
PDF_RETRYABLE_EXCEPTIONS = (APITimeoutError, RateLimitError)

logger = logging.getLogger("pdf_analyzer")


class PDFAnalyzer:
    """PDF 分析服务：上传校验、文本提取、LLM 调用和 JSON 结构兜底。"""

    def __init__(self, config: Settings) -> None:
        self.config = config
        self.client = AsyncOpenAI(
            api_key=config.pdf_llm_api_key or "missing-pdf-llm-api-key",
            base_url=config.pdf_llm_base_url,
        )

    async def analyze_upload(self, file: UploadFile, request_id: str) -> AnalysisResult:
        if not self.config.pdf_llm_api_key:
            raise HTTPException(status_code=500, detail="Missing PDF LLM API key")

        pdf_bytes = await self._read_valid_pdf(file)

        try:
            pdf_text = await self.pdf_to_markdown_for_llm(pdf_bytes)
            if not pdf_text.strip():
                raise HTTPException(status_code=422, detail="无法从 PDF 提取文本")

            raw_json = await self._call_llm_with_http_errors(pdf_text, request_id)
            return self._parse_llm_json(raw_json, request_id)
        except HTTPException:
            raise
        except Exception as exc:
            logger.exception("PDF analysis failed request_id=%s", request_id)
            raise HTTPException(status_code=500, detail=f"PDF 分析失败: {exc}") from exc

    async def _read_valid_pdf(self, file: UploadFile) -> bytes:
        content_type = (file.content_type or "").lower()
        if content_type not in PDF_ALLOWED_CONTENT_TYPES:
            raise HTTPException(status_code=400, detail="只接受 PDF 文件")

        filename = (file.filename or "").strip()
        if not filename:
            raise HTTPException(status_code=400, detail="文件名不能为空")
        if not filename.lower().endswith(".pdf"):
            raise HTTPException(status_code=400, detail="文件扩展名必须为 .pdf")

        pdf_bytes = await file.read()
        if not pdf_bytes:
            raise HTTPException(status_code=400, detail="PDF 文件不能为空")

        max_file_size = self.config.pdf_max_file_size_mb * 1024 * 1024
        if len(pdf_bytes) > max_file_size:
            raise HTTPException(
                status_code=413,
                detail=(
                    f"文件大小超过上限 {self.config.pdf_max_file_size_mb}MB，当前大小: "
                    f"{len(pdf_bytes) / 1024 / 1024:.2f}MB"
                ),
            )
        return pdf_bytes

    async def pdf_to_llm_payload(self, pdf_bytes: bytes) -> str:
        """备用提取器：保留页面文本和简易表格行，供 LLM 理解。"""
        full_content = []

        with pdfplumber.open(BytesIO(pdf_bytes)) as pdf:
            for page in pdf.pages:
                text = page.extract_text() or ""
                if page.page_number == 1 and "Statement Summary" in text:
                    text = text.split("Statement Summary", 1)[1]
                if page.page_number > 1 and "Frequently Asked Questions" in text:
                    text = text.split("Frequently Asked Questions", 1)[0]

                table_strings = ""
                for table in page.extract_tables():
                    for row in table:
                        clean_row = [
                            str(item).replace("\n", " ") if item else ""
                            for item in row
                        ]
                        table_strings += "| " + " | ".join(clean_row) + " |\n"
                    table_strings += "\n"

                full_content.append(
                    f"--- Page {page.page_number} ---\n{text}\n\n[Tables]:\n{table_strings}"
                )

        return "\n".join(full_content)

    async def pdf_to_markdown_for_llm(self, pdf_bytes: bytes) -> str:
        """优先使用 pymupdf4llm，因为 Markdown 更能保留表格结构。"""
        temp_path: str | None = None
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as temp_file:
                temp_file.write(pdf_bytes)
                temp_path = temp_file.name

            result = pymupdf4llm.to_markdown(temp_path)
            if isinstance(result, list):
                return "\n\n".join(
                    chunk.get("text", "") for chunk in result if isinstance(chunk, dict)
                )
            return str(result)
        except Exception:
            logger.exception("pymupdf4llm failed; falling back to pdfplumber")
            return await self.pdf_to_llm_payload(pdf_bytes)
        finally:
            if temp_path:
                Path(temp_path).unlink(missing_ok=True)

    async def _call_llm_with_http_errors(
        self, pdf_text: str, request_id: str
    ) -> str:
        try:
            return await self.call_llm(pdf_text)
        except RateLimitError:
            raise HTTPException(status_code=429, detail="LLM API 限流，请稍后重试")
        except APITimeoutError:
            raise HTTPException(status_code=504, detail="LLM API 超时，请稍后重试")
        except APIError as exc:
            logger.error("LLM API error request_id=%s", request_id, exc_info=True)
            raise HTTPException(status_code=502, detail="LLM 服务暂时不可用") from exc

    def _parse_llm_json(self, raw_json: str, request_id: str) -> AnalysisResult:
        try:
            clean_json = strip_json_fences(raw_json)
            parsed = json.loads(clean_json)
            return AnalysisResult(**parsed)
        except (json.JSONDecodeError, ValueError) as exc:
            logger.error(
                "JSON parse error request_id=%s raw=%s", request_id, raw_json[:200]
            )
            raise HTTPException(
                status_code=422, detail="模型返回格式不合法，请重试"
            ) from exc

    @retry(
        retry=retry_if_exception_type(PDF_RETRYABLE_EXCEPTIONS),
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=2, max=10),
        reraise=True,
    )
    async def call_llm(self, pdf_text: str) -> str:
        response = await self.client.chat.completions.create(
            model=self.config.pdf_llm_model,
            messages=[
                {
                    "role": "system",
                    "content": "你是一个文档分析助手，可以帮助理解和分析文件内容。",
                },
                {
                    "role": "user",
                    "content": (
                        f"这是文件内容：\n\n{pdf_text}\n\n"
                        f"{PDF_ANALYSIS_PROMPT_TEMPLATE}"
                    ),
                },
            ],
            stream=False,
            temperature=self.config.pdf_llm_temperature,
            timeout=self.config.pdf_llm_timeout,
        )
        return response.choices[0].message.content or ""


def strip_json_fences(raw: str) -> str:
    """Remove ```json fences often returned by chat models."""
    raw = raw.strip()
    if raw.startswith("```json"):
        raw = raw.split("```json", 1)[1].rsplit("```", 1)[0]
    elif raw.startswith("```"):
        raw = raw.split("```", 1)[1].rsplit("```", 1)[0]
    return raw.strip()
