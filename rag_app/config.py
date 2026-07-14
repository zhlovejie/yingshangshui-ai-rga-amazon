from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()


ROOT_DIR = Path(__file__).resolve().parent.parent

# Tavily 网络搜索固定收敛到可信跨境/亚马逊卖家信源，避免泛搜索污染答案。
FIXED_WEB_SEARCH_DOMAINS = (
    "wearesellers.com",
    "ichuanglan.com",
    "cifnews.com",
    "bbs.fobshanghai.com",
    "sellercentral.amazon.com",
)


def env_bool(name: str, default: str = "true") -> bool:
    """解析 .env 里常见的布尔开关写法。"""
    return os.getenv(name, default).lower() not in {"0", "false", "no"}


def config_path(env_name: str, default: str) -> Path:
    raw_path = Path(os.getenv(env_name, default))
    return raw_path if raw_path.is_absolute() else ROOT_DIR / raw_path


@dataclass(frozen=True)
class Settings:
    """集中管理运行时配置，避免业务代码里散落 os.getenv。"""

    deepseek_api_key: str | None = os.getenv("DEEPSEEK_API_KEY")
    deepseek_base_url: str = os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com")
    deepseek_model: str = os.getenv("DEEPSEEK_MODEL", "deepseek-v4-flash")
    deepseek_thinking: str = os.getenv("DEEPSEEK_THINKING", "disabled")
    temperature: float = float(os.getenv("DEEPSEEK_TEMPERATURE", "0.2"))

    pdf_llm_api_key: str | None = (
        os.getenv("PDF_LLM_API_KEY")
        or os.getenv("OPENAI_API_KEY")
        or os.getenv("DEEPSEEK_API_KEY")
    )
    pdf_llm_base_url: str = (
        os.getenv("PDF_LLM_BASE_URL")
        or os.getenv("OPENAI_API_BASE")
        or os.getenv("OPENAI_BASE_URL")
        or os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com")
    )
    pdf_llm_model: str = os.getenv("PDF_LLM_MODEL", "deepseek-chat")
    pdf_llm_timeout: float = float(os.getenv("PDF_LLM_TIMEOUT", "300"))
    pdf_llm_temperature: float = float(os.getenv("PDF_LLM_TEMPERATURE", "0"))
    pdf_max_file_size_mb: int = int(os.getenv("PDF_MAX_FILE_SIZE_MB", "10"))

    tavily_api_key: str | None = os.getenv("TAVILY_API_KEY")
    tavily_base_url: str = os.getenv("TAVILY_BASE_URL", "https://api.tavily.com")
    tavily_search_depth: str = os.getenv("TAVILY_SEARCH_DEPTH", "basic")
    tavily_max_results: int = int(os.getenv("TAVILY_MAX_RESULTS", "5"))
    tavily_timeout: float = float(os.getenv("TAVILY_TIMEOUT", "15"))
    web_search_relevant_only: bool = env_bool("WEB_SEARCH_RELEVANT_ONLY", "true")
    enable_web_search: bool = env_bool("ENABLE_WEB_SEARCH", "true")

    txt_dir: Path = config_path("TXT_DIR", "txt")
    chroma_path: Path = config_path("CHROMA_PATH", ".chroma")
    chroma_collection: str = os.getenv("CHROMA_COLLECTION", "txt_rag")
    chunk_size: int = int(os.getenv("RAG_CHUNK_SIZE", "900"))
    chunk_overlap: int = int(os.getenv("RAG_CHUNK_OVERLAP", "160"))
    top_k: int = int(os.getenv("RAG_TOP_K", "5"))
    answer_top_k: int = int(os.getenv("RAG_ANSWER_TOP_K", "8"))
    embedding_dim: int = int(os.getenv("RAG_EMBEDDING_DIM", "512"))
    max_history_messages: int = int(os.getenv("RAG_MAX_HISTORY_MESSAGES", "8"))

    cors_origins: tuple[str, ...] = tuple(
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "*").split(",")
        if origin.strip()
    )


settings = Settings()
