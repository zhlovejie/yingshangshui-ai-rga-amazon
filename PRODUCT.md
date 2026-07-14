# Product

## Product Name

Amazon Profit Workbench

## One-line Positioning

A practical Amazon seller operations workbench that turns monthly source reports into SKU-level profit analysis, discrepancy checks, and AI-assisted seller guidance.

## Target Users

- Amazon sellers who reconcile monthly payouts and product profit.
- Operators who need to understand sales, refunds, fees, advertising spend, storage fees, and gross margin by SKU.
- Finance-focused team members who compare source reports against calculated totals.
- Chinese and English users who need the same workflow, labels, and feedback in both languages.

## Primary Jobs To Be Done

1. Import Amazon transaction and storage reports and quickly understand monthly SKU performance.
2. Attribute advertising invoice costs to known products and campaign rules.
3. Detect payout, ad spend, and storage fee discrepancies before decisions are made from bad numbers.
4. Repair unallocated transaction rows through a visible pending list instead of silently dropping them.
5. Ask Amazon seller operations questions using local course material and trusted web sources.

## Core Workflows

### Monthly Profit Reconciliation

Users upload a sales or transaction CSV and a storage fee CSV. The app parses dynamic headers, converts currency-like fields, calculates SKU-level metrics, and presents a dense table with summary cards.

### Advertising Bill Attribution

Users can upload an advertising invoice PDF. The backend validates the file, extracts text and tables, asks an OpenAI-compatible LLM for structured JSON, and the frontend maps campaign costs back to known products.

### Pending Transaction Repair

Rows that the calculation pipeline cannot confidently allocate remain visible in a pending list. Users can assign SKU and target calculation columns, then rerun the profit calculation with the repaired data.

### AI Seller Assistant

Users can open a chat drawer and ask Amazon seller questions. The assistant searches local Markdown course notes, optionally searches trusted seller domains through Tavily, emits source events, and streams the answer.

## Data Scope

- Sales or transaction CSV headers include fields such as `date/time`, `settlement id`, `type`, `order id`, and `sku`.
- Storage CSV headers include fields such as `asin`, `fnsku`, and `product_name`.
- Advertising PDF uploads are limited by `PDF_MAX_FILE_SIZE_MB`.
- Local RAG content comes from `txt/*.md`.
- The current SKU catalog, SKU/FNSKU/ASIN mapping, default costs, category mapping, coupon matching, and campaign matching rules live in `client/src/utils/calc.ts`.

## Key Capabilities

- SKU-level sales, commission, FBA fee, refund, storage fee, advertising fee, payout, cost, gross profit, and gross margin calculations.
- Editable cost assumptions for purchase price, weight, domestic shipping, and ocean freight.
- Currency exchange rate recalculation.
- Category-level gross profit summary.
- Column visibility controls and fast jumps to important columns.
- Table copy workflow for spreadsheet follow-up.
- Bilingual UI through local i18n mapping.
- Persistent language and theme preferences.
- RAG chat conversations stored in browser local storage.

## Product Principles

1. Make the reconciliation workflow legible before making it expressive.
2. Keep important financial values visible, comparable, and easy to audit.
3. Never hide unresolved data. Pending rows should stay actionable.
4. Treat Chinese and English users as first-class users.
5. Keep AI assistance grounded in visible sources and operational context.
6. Prefer familiar dashboard and table patterns over novelty interactions.

## Design Personality

Practical, precise, calm. The interface should feel like a reliable workbench for repeated financial and operational review: dense enough for real data, restrained enough for long sessions, and clear enough to trust.

## Anti-references

Avoid marketing-page treatment, oversized decorative hero sections, novelty controls, saturated dashboard gimmicks, and visual effects that distract from tables, calculations, warnings, and document review.

Avoid hiding important financial values behind vague summaries. Avoid treating AI output as a replacement for auditable report data.

## Technical Boundaries

- This is a demo/workbench around a fixed product catalog, not a general multi-store accounting platform.
- The backend currently exposes `/api/reindex` without authentication and should only be exposed in trusted environments.
- The local embedding function is a Chinese character n-gram hash embedding, chosen to avoid an external embedding API for the demo.
- Web search is restricted to fixed trusted domains and can be skipped when the question is outside Amazon seller operations.
- Production frontend deployments need an HTTPS backend URL and matching `CORS_ORIGINS`.

## Success Signals

- Users can move from raw CSV/PDF files to SKU-level profit review without building a spreadsheet from scratch.
- Source totals and calculated totals can be compared immediately.
- Unallocated rows are visible and repairable.
- AI answers cite or surface the materials used to answer seller operations questions.
- The same workflow remains usable in both Chinese and English.
