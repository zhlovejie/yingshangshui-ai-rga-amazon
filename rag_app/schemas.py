from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    """Payload shape compatible with Vercel AI SDK useChat."""

    id: str | None = None
    messages: list[dict[str, Any]] = Field(default_factory=list)
    message: dict[str, Any] | None = None


class ReindexRequest(BaseModel):
    force: bool = False


class SearchRequest(BaseModel):
    query: str
    top_k: int | None = None
    include_web: bool = True


class CampaignDetail(BaseModel):
    campaign_name: str = ""
    campaign_type: str = ""
    campaign_id: str = ""
    amount_ex_tax: float = 0.0
    invoice_id: str = ""


class StatementSummaryTotals(BaseModel):
    total_campaign_charges: float = 0.0
    total_adjustments: float = 0.0
    total_regulatory_advertising_fees: float = 0.0
    sub_total: float = 0.0
    total_amount_due: float = 0.0


class SingleCountryCampaignDetails(BaseModel):
    country_name: str = ""
    total_campaign_charges: float = 0.0
    campaign_details_table: list[CampaignDetail] = Field(default_factory=list)
    campaign_charge_details_total: float = 0.0


class AnalysisResult(BaseModel):
    statement_summary_totals: StatementSummaryTotals = Field(
        default_factory=StatementSummaryTotals
    )
    single_country_campaign_details: SingleCountryCampaignDetails = Field(
        default_factory=SingleCountryCampaignDetails
    )


class AnalyzeResponse(BaseModel):
    success: bool
    data: AnalysisResult | None = None
    message: str = ""
    request_id: str = ""


@dataclass(frozen=True)
class TextChunk:
    id: str
    text: str
    metadata: dict[str, Any]


@dataclass(frozen=True)
class TavilySearchResult:
    title: str
    url: str
    content: str
    score: float | None = None
    published_date: str | None = None


@dataclass(frozen=True)
class SearchContext:
    passages: list[dict[str, Any]]
    local_count: int
    web_count: int
    web_enabled: bool
    web_skipped_reason: str | None = None
    web_error: str | None = None
