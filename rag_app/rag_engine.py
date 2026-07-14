from __future__ import annotations

import hashlib
import threading
import uuid
from typing import Any, Iterable

import chromadb
from openai import OpenAI

from .chat_prompts import (
    build_model_messages,
    build_user_prompt,
    latest_user_text,
    normalize_messages,
)
from .config import FIXED_WEB_SEARCH_DOMAINS, ROOT_DIR, Settings
from .embedding import ChineseHashEmbeddingFunction
from .schemas import ChatRequest, SearchContext, TextChunk
from .tavily_client import TavilyClient
from .text_processing import (
    compact_text,
    is_amazon_seller_query,
    is_fba_fee_query,
    is_fba_fee_source,
    passage_source_id,
    passage_source_title,
    renumber_passages,
    rerank_passages,
    split_text,
    sse,
)


class RAGEngine:
    """RAG 核心服务：负责本地索引、网络检索、上下文融合和流式回答。"""

    def __init__(self, config: Settings) -> None:
        self.config = config
        self.embedding_function = ChineseHashEmbeddingFunction(config.embedding_dim)
        self.client = chromadb.PersistentClient(path=str(config.chroma_path))
        self.collection = self.client.get_or_create_collection(
            name=config.chroma_collection,
            embedding_function=self.embedding_function,
            metadata={"hnsw:space": "cosine"},
        )
        self.llm = OpenAI(
            api_key=config.deepseek_api_key or "missing-deepseek-api-key",
            base_url=config.deepseek_base_url,
        )
        self.tavily = TavilyClient(
            api_key=config.tavily_api_key,
            base_url=config.tavily_base_url,
            search_depth=config.tavily_search_depth,
            max_results=config.tavily_max_results,
            timeout=config.tavily_timeout,
            include_domains=FIXED_WEB_SEARCH_DOMAINS,
        )
        self.index_lock = threading.Lock()

    def ensure_index(self) -> dict[str, Any]:
        if self.collection.count() > 0:
            return {"indexed": False, "chunks": self.collection.count()}
        return self.reindex(force=False)

    def reindex(self, force: bool = False) -> dict[str, Any]:
        """Build or rebuild the Chroma index from txt/*.md course material."""
        with self.index_lock:
            if force:
                try:
                    self.client.delete_collection(self.config.chroma_collection)
                except Exception:
                    pass
                self.collection = self.client.get_or_create_collection(
                    name=self.config.chroma_collection,
                    embedding_function=self.embedding_function,
                    metadata={"hnsw:space": "cosine"},
                )
            elif self.collection.count() > 0:
                return {"indexed": False, "chunks": self.collection.count()}

            chunks = list(self._load_chunks())
            if not chunks:
                return {"indexed": True, "chunks": 0}

            self.collection.upsert(
                ids=[chunk.id for chunk in chunks],
                documents=[chunk.text for chunk in chunks],
                metadatas=[chunk.metadata for chunk in chunks],
            )
            return {"indexed": True, "chunks": len(chunks)}

    def search(self, query: str, top_k: int | None = None) -> list[dict[str, Any]]:
        query_text = query.strip()
        if not query_text:
            return []

        self.ensure_index()
        if self.collection.count() == 0:
            return []

        requested_count = top_k or self.config.top_k
        candidate_count = min(
            self.collection.count(),
            max(requested_count, requested_count * 8, 80),
        )
        result = self.collection.query(
            query_texts=[query_text],
            n_results=candidate_count,
            include=["documents", "metadatas", "distances"],
        )
        documents = result.get("documents", [[]])[0]  # type: ignore
        metadatas = result.get("metadatas", [[]])[0]  # type: ignore
        distances = result.get("distances", [[]])[0]  # type: ignore

        passages = []
        for index, document in enumerate(documents):
            metadata = metadatas[index] or {}
            passages.append(
                {
                    "rank": index + 1,
                    "text": document,
                    "source_type": "local",
                    "source": metadata.get("source", "unknown"),
                    "chunk": metadata.get("chunk", index),
                    "distance": distances[index] if index < len(distances) else None,
                }
            )

        passages = self._add_priority_passages(query_text, passages)
        return rerank_passages(query_text, passages, requested_count)

    def web_search(self, query: str, top_k: int | None = None) -> list[dict[str, Any]]:
        query_text = query.strip()
        if (
            not query_text
            or not self.config.enable_web_search
            or not self.tavily.configured
        ):
            return []

        results = self.tavily.search(query_text, top_k or self.config.tavily_max_results)
        passages: list[dict[str, Any]] = []
        for index, result in enumerate(results, start=1):
            passages.append(
                {
                    "rank": index,
                    "text": compact_text(result.content, 1500),
                    "source_type": "web",
                    "source": result.url,
                    "title": result.title,
                    "url": result.url,
                    "chunk": index - 1,
                    "score": result.score,
                    "published_date": result.published_date,
                }
            )
        return passages

    def collect_context(
        self, query: str, local_top_k: int | None = None, include_web: bool = True
    ) -> SearchContext:
        """合并本地和网络片段，并生成稳定的引用编号。"""
        local_passages = self.search(query, local_top_k)
        web_passages: list[dict[str, Any]] = []
        web_error: str | None = None
        web_skipped_reason: str | None = None
        web_enabled = (
            include_web and self.config.enable_web_search and self.tavily.configured
        )

        if include_web and not self.config.enable_web_search:
            web_skipped_reason = "网络搜索未启用"
        elif include_web and not self.tavily.configured:
            web_skipped_reason = "Tavily API Key 未配置"
        elif (
            web_enabled
            and self.config.web_search_relevant_only
            and not is_amazon_seller_query(query)
        ):
            web_enabled = False
            web_skipped_reason = "问题不属于亚马逊选品、运营、广告等卖家业务范围"

        if web_enabled:
            try:
                web_passages = self.web_search(query, self.config.tavily_max_results)
            except Exception as exc:
                web_error = str(exc)

        passages = renumber_passages(local_passages + web_passages)
        return SearchContext(
            passages=passages,
            local_count=len(local_passages),
            web_count=len(web_passages),
            web_enabled=web_enabled,
            web_skipped_reason=web_skipped_reason,
            web_error=web_error,
        )

    def stream_answer(self, request: ChatRequest) -> Iterable[str]:
        """按 Vercel AI SDK UI Message Stream 协议输出 SSE 事件。"""
        messages = normalize_messages(request)
        question = latest_user_text(messages)

        context = self.collect_context(
            question, max(self.config.top_k, self.config.answer_top_k)
        )
        prompt = build_user_prompt(question, context)
        model_messages = build_model_messages(
            messages, prompt, self.config.max_history_messages
        )

        message_id = f"msg-{uuid.uuid4().hex}"
        text_id = f"text-{uuid.uuid4().hex}"
        yield sse({"type": "start", "messageId": message_id})
        for passage in context.passages:
            source_id = passage_source_id(passage)
            yield sse(
                {
                    "type": "source-document",
                    "sourceId": source_id,
                    "mediaType": "text/plain",
                    "title": passage_source_title(passage),
                    **({"url": passage["url"]} if passage.get("url") else {}),
                }
            )
        yield sse({"type": "text-start", "id": text_id})

        try:
            stream = self.llm.chat.completions.create(
                model=self.config.deepseek_model,
                messages=model_messages,
                temperature=self.config.temperature,
                stream=True,
                extra_body={"thinking": {"type": self.config.deepseek_thinking}},
            )  # type: ignore
            for event in stream:
                choice = event.choices[0] if event.choices else None
                if not choice:
                    continue
                delta = choice.delta.content or ""
                if delta:
                    yield sse({"type": "text-delta", "id": text_id, "delta": delta})

            yield sse({"type": "text-end", "id": text_id})
            yield sse({"type": "finish-step"})
            yield sse({"type": "finish"})
            yield "data: [DONE]\n\n"
        except Exception as exc:
            yield sse({"type": "text-end", "id": text_id})
            yield sse({"type": "error", "errorText": f"DeepSeek request failed: {exc}"})
            yield "data: [DONE]\n\n"

    def _load_chunks(self) -> Iterable[TextChunk]:
        txt_dir = self.config.txt_dir
        if not txt_dir.exists():
            return

        for file_path in sorted(txt_dir.glob("*.md")):
            text = file_path.read_text(encoding="utf-8-sig", errors="ignore")
            for chunk_index, chunk_text in enumerate(
                split_text(text, self.config.chunk_size, self.config.chunk_overlap)
            ):
                source = file_path.relative_to(ROOT_DIR).as_posix()
                digest = hashlib.sha1(
                    f"{source}:{chunk_index}:{chunk_text}".encode("utf-8")
                ).hexdigest()
                yield TextChunk(
                    id=digest,
                    text=chunk_text,
                    metadata={"source": source, "chunk": chunk_index},
                )

    def _add_priority_passages(
        self, query: str, passages: list[dict[str, Any]]
    ) -> list[dict[str, Any]]:
        if not is_fba_fee_query(query):
            return passages

        existing = {
            (passage.get("source"), passage.get("chunk")) for passage in passages
        }
        extra_passages: list[dict[str, Any]] = []
        for source in self._matching_sources(lambda value: is_fba_fee_source(value)):
            result = self.collection.get(
                where={"source": source},
                include=["documents", "metadatas"],
            )
            documents = result.get("documents") or []
            metadatas = result.get("metadatas") or []
            for document, metadata in zip(documents, metadatas):
                metadata = metadata or {}
                chunk = metadata.get("chunk", 0)
                key = (source, chunk)
                if key in existing:
                    continue
                extra_passages.append(
                    {
                        "rank": len(passages) + len(extra_passages) + 1,
                        "text": document,
                        "source_type": "local",
                        "source": source,
                        "chunk": chunk,
                        "distance": 0.0,
                    }
                )
                existing.add(key)

        extra_passages.sort(key=lambda passage: int(passage.get("chunk", 0)))
        return passages + extra_passages

    def _matching_sources(self, predicate: Any) -> list[str]:
        sources: set[str] = set()
        total = self.collection.count()
        offset = 0
        while offset < total:
            result = self.collection.get(
                include=["metadatas"],
                limit=1000,
                offset=offset,
            )
            for metadata in result.get("metadatas") or []:
                source = (metadata or {}).get("source")
                if isinstance(source, str) and predicate(source):
                    sources.add(source)
            offset += 1000
        return sorted(sources)
