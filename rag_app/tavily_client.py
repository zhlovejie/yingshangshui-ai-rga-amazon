from __future__ import annotations

import http.client
import json
import ssl
from urllib.parse import urlparse

import certifi

from .schemas import TavilySearchResult


class TavilyClient:
    """Minimal Tavily Search API client using the standard library HTTP stack."""

    def __init__(
        self,
        api_key: str | None,
        base_url: str,
        search_depth: str,
        max_results: int,
        timeout: float,
        include_domains: tuple[str, ...],
    ) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.search_depth = search_depth
        self.max_results = max_results
        self.timeout = timeout
        self.include_domains = include_domains

    @property
    def configured(self) -> bool:
        return bool(self.api_key)

    def search(
        self, query: str, max_results: int | None = None
    ) -> list[TavilySearchResult]:
        query_text = query.strip()
        if not query_text or not self.api_key:
            return []

        parsed = urlparse(self.base_url)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            raise RuntimeError(f"Invalid TAVILY_BASE_URL: {self.base_url}")

        body = json.dumps(
            {
                "query": query_text,
                "search_depth": self.search_depth,
                "max_results": max_results or self.max_results,
                "include_answer": False,
                "include_raw_content": False,
                "include_images": False,
                "include_domains": list(self.include_domains),
            },
            ensure_ascii=False,
        ).encode("utf-8")
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        path = f"{parsed.path.rstrip('/')}/search" if parsed.path else "/search"

        connection: http.client.HTTPConnection
        if parsed.scheme == "https":
            connection = http.client.HTTPSConnection(
                parsed.hostname,
                port=parsed.port,
                timeout=self.timeout,
                context=ssl.create_default_context(cafile=certifi.where()),
            )
        else:
            connection = http.client.HTTPConnection(
                parsed.hostname,
                port=parsed.port,
                timeout=self.timeout,
            )

        try:
            connection.request("POST", path, body=body, headers=headers)
            response = connection.getresponse()
            raw = response.read().decode("utf-8", errors="replace")
        finally:
            connection.close()

        if response.status >= 400:
            raise RuntimeError(f"Tavily request failed ({response.status}): {raw[:500]}")

        payload = json.loads(raw)
        results = payload.get("results") or []
        normalized: list[TavilySearchResult] = []
        for item in results:
            if not isinstance(item, dict):
                continue
            url = str(item.get("url") or "").strip()
            content = str(item.get("content") or "").strip()
            if not url or not content:
                continue
            score = item.get("score")
            normalized.append(
                TavilySearchResult(
                    title=str(item.get("title") or url).strip(),
                    url=url,
                    content=content,
                    score=float(score) if isinstance(score, (int, float)) else None,
                    published_date=item.get("published_date"),
                )
            )
        return normalized
