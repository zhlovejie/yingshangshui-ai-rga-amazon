# 亚马逊利润工作台

亚马逊利润工作台是一个面向亚马逊卖家运营和财务复盘的全栈 Demo。它可以把亚马逊月度交易 CSV、仓储费 CSV，以及可选的广告账单 PDF 转成可检查、可修正、可复制的利润核算看板，并提供一个基于本地课程资料和可选网络搜索的 RAG AI 助手。

项目包含：

- `client/` 下的 Vite + React + TypeScript 前端
- `rag_app/` 下的 FastAPI 后端
- `txt/*.md` 本地 RAG 知识库
- `.chroma/` 本地 Chroma 向量库
- DeepSeek/OpenAI-compatible 聊天模型调用
- Tavily 网络搜索，并限制在可信亚马逊卖家相关域名
- PDF 文本提取和广告账单结构化解析

## 功能概览

- 导入亚马逊月度交易 CSV 报表。
- 导入亚马逊月度仓储费 CSV 报表。
- 可选上传广告账单 PDF，通过后端 LLM 解析广告活动费用。
- 按 SKU 计算销量、销售额、佣金、FBA 配送费、退款、仓储费、广告费、回款、成本、毛利润和毛利率。
- 支持编辑进价、重量、国内物流、海运报价等成本假设。
- 将系统计算的回款、广告费、仓储费与原始报表汇总值对比，并在差额超过阈值时预警。
- 展示待处理交易行，并支持人工分配 SKU 和目标计算列。
- 支持复制表格数据，方便继续放入表格工具处理。
- 支持中英文界面切换。
- 支持亮色和暗色主题。
- 内置 AI 助手，可基于本地课程资料和可选网络资料回答亚马逊选品、运营、广告、Listing、FBA 等问题。

## 项目结构

```text
.
├── main.py                  # FastAPI ASGI 入口
├── rag_app/                 # 后端配置、RAG 引擎、Tavily 客户端、PDF 解析器
├── txt/                     # 本地 Markdown 知识库
├── .chroma/                 # 本地 Chroma 向量库，运行时创建或复用
├── docs/                    # API 说明文档
├── client/                  # Vite React 前端
│   ├── src/components/      # 导入面板、报表表格、RAG 聊天、待处理数据等组件
│   ├── src/utils/           # 报表计算管线和请求工具
│   ├── src/i18n/            # 语言和主题偏好
│   └── src/mockdata/        # 示例报表文件
├── pyproject.toml           # Python 依赖
└── .env.example             # 后端环境变量模板
```

## 环境要求

- Python 3.12+
- `uv`
- 建议 Node.js 20+
- `pnpm`
- DeepSeek 或其他 OpenAI-compatible LLM API Key
- 如需网络搜索，需要 Tavily API Key

## 后端启动

安装 Python 依赖：

```bash
uv sync
```

复制环境变量文件：

```bash
cp .env.example .env
```

Windows PowerShell：

```powershell
Copy-Item .env.example .env
```

编辑 `.env`，至少填写：

```env
DEEPSEEK_API_KEY=sk-your-deepseek-api-key
```

如果需要网络搜索，再填写：

```env
ENABLE_WEB_SEARCH=true
TAVILY_API_KEY=tvly-your-tavily-api-key
```

启动后端：

```bash
uv run uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

后端启动时，如果 Chroma 集合为空，会自动读取 `txt/*.md`，切分文本并写入 `.chroma/`。

健康检查：

```bash
curl http://localhost:8000/api/health
```

重建本地知识库索引：

```bash
curl -X POST http://localhost:8000/api/reindex \
  -H "Content-Type: application/json" \
  -d "{\"force\":true}"
```

## 前端启动

安装依赖：

```bash
cd client
pnpm install
```

本地开发时，前端默认请求 `http://localhost:8000`。如需修改后端地址，可以创建 `client/.env.local`：

```env
VITE_API_BASE_URL=http://localhost:8000
```

启动前端：

```bash
pnpm dev
```

打开 Vite 地址，通常是：

```text
http://localhost:5173
```

生产构建：

```bash
pnpm build
```

本地预览生产构建：

```bash
pnpm preview
```

## 输入文件

工作台主要使用三类文件：

- 销售或交易 CSV：表头需要包含 `date/time`、`settlement id`、`type`、`order id`、`sku` 等字段。
- 仓储 CSV：表头需要包含 `asin`、`fnsku`、`product_name` 等字段。
- 广告账单 PDF：可选。后端会先提取 PDF 文本和表格，再调用 LLM 输出结构化 JSON。

当前产品字典、SKU/FNSKU/ASIN 映射、广告活动匹配规则和默认成本参数都定义在 `client/src/utils/calc.ts`。

## 后端 API

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/` | 查看 API 入口信息 |
| `GET` | `/api/health` | 查看服务状态、模型配置、索引数量、网络搜索和 PDF 配置 |
| `POST` | `/api/search` | 只检索本地和可选网络资料，不调用大模型 |
| `POST` | `/api/chat` | 以 SSE 方式流式返回 RAG 问答 |
| `POST` | `/analyze-pdf` | 上传并解析广告账单 PDF |
| `POST` | `/api/analyze-pdf` | PDF 解析接口的 API 前缀别名 |
| `POST` | `/api/reindex` | 构建或重建本地 Chroma 索引 |

### 聊天流程

`POST /api/chat` 的处理流程：

1. 规范化当前对话消息。
2. 检索 `txt/*.md` 本地课程资料。
3. 如果问题属于亚马逊卖家业务范围，并且开启了 Tavily，则检索网络资料。
4. 合并本地资料和网络资料，并重新编号引用。
5. 通过 SSE 输出来源事件和模型回答增量。

前端 AI 助手会直接解析这些 SSE 事件，并把会话保存到 `localStorage`。

### 检索流程

`POST /api/search` 请求示例：

```json
{
  "query": "2026 年亚马逊 FBA 费用有什么变化？",
  "top_k": 3,
  "include_web": true
}
```

响应会分别返回本地结果、网络结果、数量、跳过原因和网络错误。即使网络搜索失败，前端仍可展示本地检索结果。

### PDF 解析流程

`POST /analyze-pdf` 和 `POST /api/analyze-pdf` 接收 `multipart/form-data`，字段名为 `file`。

解析器会：

1. 校验文件类型、扩展名和大小。
2. 优先用 `pymupdf4llm` 提取 Markdown 风格文本，失败时回退到 `pdfplumber`。
3. 调用配置好的 OpenAI-compatible LLM。
4. 将模型返回内容解析成 `AnalysisResult` 结构。

## 重要环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | 空 | 主聊天模型 API Key |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | OpenAI-compatible Base URL |
| `DEEPSEEK_MODEL` | `deepseek-v4-flash` | 聊天模型 |
| `DEEPSEEK_THINKING` | `disabled` | 额外传给模型的 thinking 配置 |
| `PDF_LLM_API_KEY` | 回退到 OpenAI/DeepSeek Key | PDF 解析专用 API Key |
| `PDF_LLM_MODEL` | `deepseek-chat` | PDF 解析模型 |
| `PDF_MAX_FILE_SIZE_MB` | `10` | PDF 上传大小上限 |
| `ENABLE_WEB_SEARCH` | `true` | 是否启用 Tavily 网络搜索 |
| `WEB_SEARCH_RELEVANT_ONLY` | `true` | 是否只对亚马逊卖家相关问题触发网络搜索 |
| `TAVILY_API_KEY` | 空 | Tavily API Key |
| `TXT_DIR` | `./txt` | 本地 Markdown 知识库目录 |
| `CHROMA_PATH` | `./.chroma` | Chroma 持久化路径 |
| `RAG_TOP_K` | `5` | 本地检索返回数量 |
| `RAG_ANSWER_TOP_K` | `8` | 生成回答时使用的上下文数量 |
| `CORS_ORIGINS` | `*` | 允许跨域访问的前端地址 |

网络搜索在代码中固定限制到以下域名：

- `wearesellers.com`
- `ichuanglan.com`
- `cifnews.com`
- `bbs.fobshanghai.com`
- `sellercentral.amazon.com`

## 部署说明

前端部署到 Vercel 时：

- Root Directory 设置为 `client`。
- Framework Preset 选择 Vite。
- 设置 `VITE_API_BASE_URL` 为公网 HTTPS 后端地址。
- 后端 `.env` 里的 `CORS_ORIGINS` 需要包含 Vercel 域名。

如果前端是 HTTPS 页面，浏览器会阻止它请求 HTTP 后端。因此线上 FastAPI 后端也应提供 HTTPS 地址。

## 开发注意事项

- `/api/reindex` 当前没有鉴权，建议只在开发环境或可信内网暴露。
- 当前 embedding 使用本地中文字符 n-gram 哈希向量，不需要额外 embedding API，适合 Demo 快速跑通。
- `.chroma/`、`.env`、缓存目录和本地虚拟环境不要提交到仓库。
- 当前版本面向固定产品字典和月度利润核算流程，不是通用多店铺、多账号财务系统。
