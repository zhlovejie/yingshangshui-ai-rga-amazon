from __future__ import annotations

import uuid
from typing import Any

from fastapi import FastAPI, File, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

from .chat_prompts import validate_chat_request
from .config import FIXED_WEB_SEARCH_DOMAINS, Settings, settings as default_settings
from .pdf_analyzer import PDFAnalyzer
from .rag_engine import RAGEngine
from .schemas import AnalyzeResponse, ChatRequest, ReindexRequest, SearchRequest


def create_app(config: Settings = default_settings) -> FastAPI:
    """创建 FastAPI 应用，并把共享服务挂到 app.state 上。"""
    app = FastAPI(title="DeepSeek + Chroma RAG API")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(config.cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    rag = RAGEngine(config)
    pdf_analyzer = PDFAnalyzer(config)
    app.state.settings = config
    app.state.rag = rag
    app.state.pdf_analyzer = pdf_analyzer

    register_routes(app, config, rag, pdf_analyzer)
    return app


def register_routes(
    app: FastAPI, config: Settings, rag: RAGEngine, pdf_analyzer: PDFAnalyzer
) -> None:
    """集中声明 HTTP 路由，让 main.py 保持为轻量 ASGI 入口。"""

    @app.on_event("startup")
    def startup() -> None:
        rag.ensure_index()

    @app.get("/")
    def root() -> dict[str, Any]:
        return {
            "name": "DeepSeek + Chroma RAG API",
            "chat": "/api/chat",
            "health": "/api/health",
            "search": "/api/search",
            "analyze_pdf": "/analyze-pdf",
        }

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        return {
            "ok": True,
            "model": config.deepseek_model,
            "txt_dir": str(config.txt_dir),
            "collection": config.chroma_collection,
            "chunks": rag.collection.count(),
            "top_k": config.top_k,
            "answer_top_k": config.answer_top_k,
            "has_deepseek_key": bool(config.deepseek_api_key),
            "web_search_enabled": config.enable_web_search,
            "has_tavily_key": bool(config.tavily_api_key),
            "tavily_max_results": config.tavily_max_results,
            "web_search_relevant_only": config.web_search_relevant_only,
            "web_search_include_domains": list(FIXED_WEB_SEARCH_DOMAINS),
            "pdf_llm_model": config.pdf_llm_model,
            "has_pdf_llm_key": bool(config.pdf_llm_api_key),
            "pdf_max_file_size_mb": config.pdf_max_file_size_mb,
        }

    @app.post("/api/reindex")
    def reindex(request: ReindexRequest) -> dict[str, Any]:
        return rag.reindex(force=request.force)

    @app.post("/api/search")
    def search(request: SearchRequest) -> JSONResponse:
        context = rag.collect_context(request.query, request.top_k, request.include_web)
        local_results = [
            passage for passage in context.passages if passage.get("source_type") != "web"
        ]
        web_results = [
            passage for passage in context.passages if passage.get("source_type") == "web"
        ]
        return JSONResponse(
            {
                "results": context.passages,
                "local_results": local_results,
                "web_results": web_results,
                "local_count": context.local_count,
                "web_count": context.web_count,
                "web_skipped_reason": context.web_skipped_reason,
                "web_error": context.web_error,
            }
        )

    @app.post("/api/chat")
    def chat(request: ChatRequest) -> StreamingResponse:
        # 聊天接口只负责协议层校验，RAG 检索和模型流式输出在 RAGEngine 内完成。
        validate_chat_request(request, config)
        return StreamingResponse(
            rag.stream_answer(request),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache, no-transform",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
                "x-vercel-ai-ui-message-stream": "v1",
            },
        )

    @app.post("/api/analyze-pdf", response_model=AnalyzeResponse)
    @app.post("/analyze-pdf", response_model=AnalyzeResponse)
    async def analyze_pdf(
        request: Request, file: UploadFile = File(...)
    ) -> AnalyzeResponse:
        # 每个 PDF 分析请求都带 request_id，方便日志和前端问题追踪。
        request_id = str(uuid.uuid4())
        request.state.request_id = request_id
        result = await pdf_analyzer.analyze_upload(file, request_id)
        return AnalyzeResponse(success=True, data=result, request_id=request_id)
