# Amazon Profit Workbench

Amazon Profit Workbench is a full-stack demo for Amazon seller operations. It turns monthly Amazon transaction CSVs, storage fee CSVs, and optional advertising invoice PDFs into a profit reconciliation dashboard, with a RAG chat assistant for Amazon seller questions.

The project combines:

- A Vite + React + TypeScript frontend in `client/`
- A FastAPI backend in `rag_app/`
- Local RAG knowledge from `txt/*.md`
- Chroma persistence in `.chroma/`
- DeepSeek/OpenAI-compatible chat completion APIs
- Tavily web search limited to trusted Amazon seller domains
- PDF extraction and structured advertising bill parsing

## Features

- Import Amazon monthly transaction CSV reports.
- Import Amazon monthly storage fee CSV reports.
- Optionally upload advertising invoice PDFs and extract campaign costs with an LLM.
- Calculate SKU-level sales, commissions, FBA fees, refunds, storage fees, ad spend, payout, cost, gross profit, and gross margin.
- Edit key cost columns such as purchase price, weight, domestic shipping, and ocean freight assumptions.
- Compare calculated payout, ad spend, and storage fees against source report totals, with gap warnings.
- Review unresolved or unallocated transaction rows and assign them back to SKUs and calculation columns.
- Copy table data for spreadsheet workflows.
- Switch between Chinese and English UI labels.
- Switch between light and dark themes.
- Use the AI assistant for Amazon seller operations questions with local course material and optional web search citations.

## Repository Layout

```text
.
├── main.py                  # FastAPI ASGI entry point
├── rag_app/                 # Backend config, RAG engine, Tavily client, PDF analyzer
├── txt/                     # Local Markdown knowledge base for RAG
├── .chroma/                 # Local Chroma vector store, created/reused at runtime
├── docs/                    # API notes
├── client/                  # Vite React frontend
│   ├── src/components/      # Import panel, report tables, RAG chat, pending repair UI
│   ├── src/utils/           # Report calculation pipeline and request helpers
│   ├── src/i18n/            # Language and theme preferences
│   └── src/mockdata/        # Example report files
├── pyproject.toml           # Python dependencies
└── .env.example             # Backend environment template
```

## Requirements

- Python 3.12+
- `uv`
- Node.js 20+ recommended
- `pnpm`
- DeepSeek or another OpenAI-compatible LLM API key
- Tavily API key if web search is enabled

## Backend Setup

Install Python dependencies:

```bash
uv sync
```

Create a local environment file:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Edit `.env` and set at least:

```env
DEEPSEEK_API_KEY=sk-your-deepseek-api-key
```

Optional, for web search:

```env
ENABLE_WEB_SEARCH=true
TAVILY_API_KEY=tvly-your-tavily-api-key
```

Start the API server:

```bash
uv run uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

The backend indexes `txt/*.md` into `.chroma/` on startup if the collection is empty.

Health check:

```bash
curl http://localhost:8000/api/health
```

Rebuild the local knowledge index:

```bash
curl -X POST http://localhost:8000/api/reindex \
  -H "Content-Type: application/json" \
  -d "{\"force\":true}"
```

## Frontend Setup

Install dependencies:

```bash
cd client
pnpm install
```

For local development, the frontend defaults to `http://localhost:8000` as the backend API. To override it, create `client/.env.local`:

```env
VITE_API_BASE_URL=http://localhost:8000
```

Start the frontend:

```bash
pnpm dev
```

Open the Vite URL, usually:

```text
http://localhost:5173
```

Build for production:

```bash
pnpm build
```

Preview the production build:

```bash
pnpm preview
```

## Input Files

The dashboard expects:

- Sales or transaction CSV: must contain headers such as `date/time`, `settlement id`, `type`, `order id`, and `sku`.
- Storage CSV: must contain headers such as `asin`, `fnsku`, and `product_name`.
- Advertising PDF: optional. The backend extracts text/tables and asks the configured LLM to return structured JSON.

The current product catalog, SKU/FNSKU/ASIN mapping, ad campaign matching rules, and default cost assumptions are defined in `client/src/utils/calc.ts`.

## Backend API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/` | API entry metadata |
| `GET` | `/api/health` | Runtime status, model config, index count, web search config, PDF config |
| `POST` | `/api/search` | Retrieve local and optional web passages without calling the LLM |
| `POST` | `/api/chat` | Stream RAG answers using the Vercel AI SDK UI Message Stream style |
| `POST` | `/analyze-pdf` | Upload and parse an advertising invoice PDF |
| `POST` | `/api/analyze-pdf` | Same PDF analyzer, API-prefixed alias |
| `POST` | `/api/reindex` | Build or rebuild the local Chroma index |

### Chat Flow

`POST /api/chat`:

1. Normalizes the current conversation messages.
2. Searches local course material from `txt/*.md`.
3. Optionally searches Tavily if the question is relevant to Amazon seller operations.
4. Merges and renumbers local and web passages.
5. Streams source events and model text deltas.

The frontend chat drawer parses these SSE events directly and stores conversations in `localStorage`.

### Search Flow

`POST /api/search` accepts:

```json
{
  "query": "What changed in 2026 Amazon FBA fees?",
  "top_k": 3,
  "include_web": true
}
```

It returns local results, web results, counts, skipped reasons, and web errors separately so the UI can display partial results even if web search fails.

### PDF Analysis Flow

`POST /analyze-pdf` and `POST /api/analyze-pdf` accept `multipart/form-data` with a `file` field.

The analyzer:

1. Validates file type, extension, and size.
2. Extracts Markdown-like text with `pymupdf4llm`, falling back to `pdfplumber`.
3. Calls the configured OpenAI-compatible LLM.
4. Parses the response into the `AnalysisResult` schema.

## Important Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | empty | Main chat model API key |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | OpenAI-compatible base URL |
| `DEEPSEEK_MODEL` | `deepseek-v4-flash` | Chat model |
| `DEEPSEEK_THINKING` | `disabled` | Extra body thinking mode |
| `PDF_LLM_API_KEY` | falls back to OpenAI/DeepSeek keys | PDF analyzer API key |
| `PDF_LLM_MODEL` | `deepseek-chat` | PDF analyzer model |
| `PDF_MAX_FILE_SIZE_MB` | `10` | Upload limit for PDFs |
| `ENABLE_WEB_SEARCH` | `true` | Enables Tavily web search |
| `WEB_SEARCH_RELEVANT_ONLY` | `true` | Searches web only for Amazon seller related questions |
| `TAVILY_API_KEY` | empty | Tavily API key |
| `TXT_DIR` | `./txt` | Local Markdown knowledge source |
| `CHROMA_PATH` | `./.chroma` | Chroma persistence path |
| `RAG_TOP_K` | `5` | Local search result count |
| `RAG_ANSWER_TOP_K` | `8` | Context count for answers |
| `CORS_ORIGINS` | `*` | Allowed frontend origins |

Web search is restricted in code to:

- `wearesellers.com`
- `ichuanglan.com`
- `cifnews.com`
- `bbs.fobshanghai.com`
- `sellercentral.amazon.com`

## Deployment Notes

For Vercel frontend deployment:

- Set Vercel root directory to `client`.
- Use the Vite preset.
- Set `VITE_API_BASE_URL` to the public HTTPS backend URL.
- Configure backend `CORS_ORIGINS` to include the Vercel domain.

Browsers block HTTPS frontend pages from calling an HTTP backend because of mixed content rules, so the deployed FastAPI backend should be available over HTTPS.

## Development Notes

- The backend has no authentication on `/api/reindex`; expose it only in trusted environments.
- The local embedding function is a Chinese character n-gram hash embedding, so no separate embedding API is required for this demo.
- `.chroma/`, `.env`, generated caches, and local virtual environments should remain out of commits.
- The project currently focuses on a fixed product catalog and monthly reconciliation workflow. General multi-account or multi-store management is outside the current demo scope.
