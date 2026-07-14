from __future__ import annotations

import json
import re
from typing import Any, Iterable


def split_text(text: str, chunk_size: int, overlap: int) -> Iterable[str]:
    """Split markdown-ish course notes into overlapping chunks for retrieval."""
    lines = [line.strip() for line in text.replace("\r\n", "\n").split("\n")]
    lines = [line for line in lines if line]
    current: list[str] = []
    current_length = 0

    for line in lines:
        projected = current_length + len(line) + (1 if current else 0)
        if current and projected > chunk_size:
            chunk = "\n".join(current).strip()
            if chunk:
                yield chunk
            overlap_text = chunk[-overlap:].strip() if overlap > 0 else ""
            current = [overlap_text] if overlap_text else []
            current_length = len(overlap_text)

        current.append(line)
        current_length += len(line) + (1 if current_length else 0)

    chunk = "\n".join(current).strip()
    if chunk:
        yield chunk


def is_fba_fee_query(query: str) -> bool:
    """Detect FBA fee calculation questions that need special recall boosting."""
    normalized = query.lower()
    has_fba = "fba" in normalized
    has_fee_intent = any(
        keyword in query for keyword in ("费用", "配送费", "配送费用", "计算", "售价")
    ) or any(keyword in normalized for keyword in ("fee", "cost", "price"))
    has_product_measurement = any(
        keyword in query for keyword in ("长", "宽", "高", "尺寸", "重量", "克")
    ) or bool(re.search(r"\d+(?:\.\d+)?\s*(?:cm|g|kg|oz|lb|inch|in)\b", normalized))
    return has_fba and has_product_measurement and (
        has_fee_intent or bool(re.search(r"\$\s*\d+", normalized))
    )


def is_fba_fee_source(source: str) -> bool:
    return "FBA" in source and "配送费用" in source and "2026" in source


def is_amazon_seller_query(query: str) -> bool:
    """Gate web search to Amazon seller/business questions."""
    normalized = query.lower()
    keywords = (
        "amazon",
        "amz",
        "fba",
        "fbm",
        "asin",
        "sku",
        "sp广告",
        "sb广告",
        "sd广告",
        "acos",
        "roas",
        "cpc",
        "ctr",
        "cvr",
        "ppc",
        "listing",
        "buy box",
        "a+",
        "亚马逊",
        "选品",
        "运营",
        "广告",
        "站内广告",
        "自动广告",
        "手动广告",
        "关键词",
        "否定关键词",
        "搜索词",
        "竞价",
        "预算",
        "推广",
        "爆款",
        "螺旋",
        "排名",
        "流量",
        "转化率",
        "点击率",
        "客单价",
        "销量",
        "销售额",
        "利润",
        "毛利",
        "定价",
        "售价",
        "竞品",
        "类目",
        "节点",
        "类目审核",
        "店铺",
        "卖家",
        "卖家后台",
        "账号",
        "账户安全",
        "品牌备案",
        "品牌保护",
        "跟卖",
        "review",
        "rating",
        "qa",
        "q&a",
        "差评",
        "标题",
        "五行",
        "五点",
        "长描述",
        "图片",
        "主图",
        "库存",
        "补货",
        "断货",
        "库容",
        "物流",
        "配送费",
        "配送费用",
        "仓储费",
        "退货",
        "退款",
        "发货",
        "货件",
        "海运",
        "空运",
        "合规",
        "认证",
        "侵权",
        "申诉",
        "绩效",
        "政策",
        "促销",
        "coupon",
        "优惠券",
        "秒杀",
        "prime",
        "bd",
        "ld",
    )
    return any(keyword in normalized or keyword in query for keyword in keywords)


def passage_text_score(query: str, passage: dict[str, Any]) -> float:
    """Hybrid rerank score layered on top of Chroma distance."""
    text = f"{passage.get('source', '')}\n{passage.get('text', '')}"
    score = 0.0
    for keyword, weight in (
        ("FBA", 4.0),
        ("配送费用", 4.0),
        ("配送费", 3.0),
        ("2026", 3.0),
        ("小号标准尺寸", 3.0),
        ("大号标准尺寸", 2.0),
        ("发货重量", 2.0),
        ("体积重量", 2.0),
        ("盎司", 1.5),
        ("200g", 1.5),
        ("170.1~226.8g", 3.0),
        ("$2.81", 3.0),
    ):
        if keyword in text:
            score += weight

    if is_fba_fee_query(query) and is_fba_fee_source(str(passage.get("source", ""))):
        score += 30.0
        chunk = int(passage.get("chunk", 0))
        if chunk in {0, 1, 2}:
            score += 8.0 - chunk
        else:
            score -= chunk * 0.01

    distance = passage.get("distance")
    if isinstance(distance, (int, float)):
        score += max(0.0, 1.0 - float(distance))
    return score


def rerank_passages(
    query: str, passages: list[dict[str, Any]], top_k: int
) -> list[dict[str, Any]]:
    ranked = sorted(
        passages,
        key=lambda passage: passage_text_score(query, passage),
        reverse=True,
    )
    selected = ranked[:top_k]
    for index, passage in enumerate(selected, start=1):
        passage["rank"] = index
    return selected


def compact_text(text: str, max_length: int) -> str:
    normalized = re.sub(r"\s+", " ", text).strip()
    if len(normalized) <= max_length:
        return normalized
    return f"{normalized[:max_length].rstrip()}..."


def renumber_passages(passages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    for index, passage in enumerate(passages, start=1):
        passage["rank"] = index
    return passages


def passage_source_id(passage: dict[str, Any]) -> str:
    if passage.get("source_type") == "web":
        return str(passage.get("url") or passage.get("source") or "web")
    return f"{passage.get('source', 'unknown')}#chunk-{passage.get('chunk', 0)}"


def passage_source_title(passage: dict[str, Any]) -> str:
    rank = passage.get("rank", "?")
    if passage.get("source_type") == "web":
        title = passage.get("title") or passage.get("url") or passage.get("source")
        return f"[{rank}] 网络: {title}"
    return f"[{rank}] 本地: {passage_source_id(passage)}"


def sse(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False, separators=(',', ':'))}\n\n"
