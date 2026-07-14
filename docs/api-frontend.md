# 前端接口调用说明

本文档面向前端开发人员，说明当前 RAG 问答服务的全部 HTTP 接口、请求参数、响应结构和流式聊天事件。

## 基础信息

- 本地开发地址：`http://localhost:8001`
- 如果你的服务启动在其他端口，请把示例里的 base URL 替换为实际地址。
- 响应数据均为 JSON，聊天接口除外，它返回 `text/event-stream`。
- `/api/chat` 兼容 Vercel AI SDK 默认 UI Message Stream Protocol。
- 当前回答流程：先检索本地课程资料，再检索 Tavily 网络资料，然后把两类资料整合后交给大模型回答。
- Tavily 网络搜索只会搜索固定权威跨境信源白名单：`wearesellers.com`、`ichuanglan.com`、`cifnews.com`、`bbs.fobshanghai.com`、`sellercentral.amazon.com`。

## 接口总览

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `GET` | `/` | 查看服务入口信息 |
| `GET` | `/api/health` | 查看服务状态和配置 |
| `POST` | `/api/search` | 只检索资料，不调用大模型 |
| `POST` | `/api/chat` | 流式大模型问答 |
| `POST` | `/analyze-pdf` / `/api/analyze-pdf` | 上传 PDF 并返回结构化解析结果 |
| `POST` | `/api/reindex` | 重建本地资料索引 |

## 通用 TypeScript 类型

```ts
export type SourceType = 'local' | 'web'

export interface SearchPassage {
  rank: number
  text: string
  source_type: SourceType
  source: string
  chunk: number
  distance?: number | null
  title?: string
  url?: string
  score?: number | null
  published_date?: string | null
}

export interface SearchResponse {
  results: SearchPassage[]
  local_results: SearchPassage[]
  web_results: SearchPassage[]
  local_count: number
  web_count: number
  web_skipped_reason: string | null
  web_error: string | null
}
```

字段说明：

- `rank`：合并后的引用编号。大模型回答里的 `[1]`、`[2]` 对应这个编号。
- `text`：检索到的文本片段。
- `source_type`：`local` 表示本地课程资料，`web` 表示 Tavily 网络资料。
- `source`：本地资料为文件路径；网络资料为 URL。
- `chunk`：本地资料的切片编号；网络资料用结果序号从 `0` 开始填充。
- `distance`：本地向量检索距离，越小通常越相关。
- `title`：网络资料标题。
- `url`：网络资料链接。
- `score`：Tavily 返回的相关性分数。
- `published_date`：网络资料发布时间；没有时为 `null` 或不存在。
- `web_skipped_reason`：网络搜索被跳过的原因，例如问题不属于亚马逊卖家业务范围。

## `GET /`

用于快速查看服务入口。

请求示例：

```ts
const res = await fetch('http://localhost:8001/')
const data = await res.json()
```

响应示例：

```json
{
  "name": "DeepSeek + Chroma RAG API",
  "chat": "/api/chat",
  "health": "/api/health",
  "search": "/api/search"
}
```

## `GET /api/health`

查看服务状态、模型配置、本地索引数量和 Tavily 网络搜索配置。

请求示例：

```ts
const res = await fetch('http://localhost:8001/api/health')
const data = await res.json()
```

响应示例：

```json
{
  "ok": true,
  "model": "deepseek-v4-flash",
  "txt_dir": "E:\\workspace\\demo\\ai-rga-amazon-weilaoshi-demo\\txt",
  "collection": "txt_rag",
  "chunks": 694,
  "top_k": 5,
  "answer_top_k": 8,
  "has_deepseek_key": true,
  "web_search_enabled": true,
  "has_tavily_key": true,
  "tavily_max_results": 5,
  "web_search_relevant_only": true,
  "web_search_include_domains": [
    "wearesellers.com",
    "ichuanglan.com",
    "cifnews.com",
    "bbs.fobshanghai.com",
    "sellercentral.amazon.com"
  ]
}
```

前端常用判断：

- `ok === true`：服务可用。
- `chunks > 0`：本地资料索引已建立。
- `web_search_enabled && has_tavily_key`：网络搜索已启用。
- `web_search_relevant_only === true`：只有亚马逊选品、运营、广告、Listing、FBA 等卖家业务相关问题会触发网络搜索。
- `web_search_include_domains`：Tavily 网络搜索的固定域名白名单。

## `POST /api/search`

只做资料检索，不调用大模型。适合前端调试引用来源、展示检索结果、或做搜索预览。

请求体：

```ts
export interface SearchRequest {
  query: string
  top_k?: number
  include_web?: boolean
}
```

参数说明：

- `query`：用户问题或搜索关键词，必填。
- `top_k`：返回多少条本地资料，默认使用后端配置 `RAG_TOP_K`。
- `include_web`：是否同时搜索网络资料，默认 `true`。

请求示例：

```ts
const res = await fetch('http://localhost:8001/api/search', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    query: '亚马逊 FBA 配送费 2026 有什么变化？',
    top_k: 3,
    include_web: true,
  }),
})

const data: SearchResponse = await res.json()
```

响应示例：

```json
{
  "results": [
    {
      "rank": 1,
      "text": "本地资料片段...",
      "source_type": "local",
      "source": "txt/亚马逊FBA配送费用2026.md",
      "chunk": 0,
      "distance": 0.23
    },
    {
      "rank": 4,
      "text": "网络资料片段...",
      "source_type": "web",
      "source": "https://sellercentral.amazon.com/...",
      "title": "2026 US FBA fulfillment fee changes",
      "url": "https://sellercentral.amazon.com/...",
      "chunk": 0,
      "score": 0.87,
      "published_date": null
    }
  ],
  "local_results": [],
  "web_results": [],
  "local_count": 3,
  "web_count": 5,
  "web_skipped_reason": null,
  "web_error": null
}
```

注意：

- `results` 是本地资料和网络资料合并后的完整列表。
- `local_results` 只包含本地资料。
- `web_results` 只包含网络资料。
- 只有亚马逊选品、运营、广告、Listing、FBA、库存、Review、品牌备案等卖家业务相关问题会触发网络搜索。
- 网络搜索结果只来自固定域名白名单；如果白名单内没有相关内容，`web_count` 可能为 `0`。
- 如果问题不属于业务范围，`web_count` 为 `0`，`web_skipped_reason` 会说明原因。
- 如果网络搜索失败，`web_error` 会有错误信息；本地资料仍会正常返回。
- 如果前端只想看本地资料，传 `include_web: false`。

## `POST /api/chat`

流式大模型问答接口。推荐前端聊天页面使用这个接口。

### 使用 Vercel AI SDK

```tsx
import { DefaultChatTransport } from 'ai'
import { useChat } from '@ai-sdk/react'
import { useState } from 'react'

export function Chat() {
  const [input, setInput] = useState('')
  const { messages, sendMessage, status } = useChat({
    transport: new DefaultChatTransport({
      api: 'http://localhost:8001/api/chat',
    }),
  })

  return (
    <form
      onSubmit={event => {
        event.preventDefault()
        if (!input.trim()) return
        sendMessage({ text: input })
        setInput('')
      }}
    >
      <input
        value={input}
        onChange={event => setInput(event.currentTarget.value)}
        disabled={status === 'streaming'}
      />
      <button type="submit" disabled={status === 'streaming'}>
        发送
      </button>
    </form>
  )
}
```

### 原生 fetch 请求体

后端兼容 Vercel AI SDK 的常见请求结构：

```ts
export interface ChatRequest {
  id?: string | null
  messages?: ChatMessage[]
  message?: ChatMessage | null
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system'
  content?: string
  parts?: Array<{
    type: 'text' | 'input-text' | string
    text?: string
    content?: string
  }>
}
```

请求示例：

```ts
const res = await fetch('http://localhost:8001/api/chat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    messages: [
      {
        role: 'user',
        content: '亚马逊 FBA 配送费 2026 有什么变化？',
      },
    ],
  }),
})
```

### SSE 事件结构

接口返回 `text/event-stream`，每一行数据形如：

```text
data: {"type":"text-delta","id":"text-xxx","delta":"回答内容"}
```

流结束时：

```text
data: [DONE]
```

当前会出现的事件类型：

```ts
export type ChatStreamEvent =
  | { type: 'start'; messageId: string }
  | {
      type: 'source-document'
      sourceId: string
      mediaType: 'text/plain'
      title: string
      url?: string
    }
  | { type: 'text-start'; id: string }
  | { type: 'text-delta'; id: string; delta: string }
  | { type: 'text-end'; id: string }
  | { type: 'finish-step' }
  | { type: 'finish' }
  | { type: 'error'; errorText: string }
```

本地来源事件示例：

```json
{
  "type": "source-document",
  "sourceId": "txt/亚马逊FBA配送费用2026.md#chunk-0",
  "mediaType": "text/plain",
  "title": "[1] 本地: txt/亚马逊FBA配送费用2026.md#chunk-0"
}
```

网络来源事件示例：

```json
{
  "type": "source-document",
  "sourceId": "https://sellercentral.amazon.com/help/hub/reference/external/GABBX6GZPA8MSZGW",
  "mediaType": "text/plain",
  "title": "[4] 网络: 2026 US FBA fulfillment fee changes",
  "url": "https://sellercentral.amazon.com/help/hub/reference/external/GABBX6GZPA8MSZGW"
}
```

前端展示建议：

- 聊天正文直接展示 `text-delta` 拼接后的文本。
- `source-document` 可以作为回答引用来源列表展示。
- 有 `url` 的来源渲染成可点击链接。
- 没有 `url` 的来源表示本地资料，可以展示 `title` 或 `sourceId`。

### 原生 SSE 解析示例

如果不使用 Vercel AI SDK，可以手动读取流：

```ts
async function chat(question: string) {
  const res = await fetch('http://localhost:8001/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', content: question }],
    }),
  })

  if (!res.ok || !res.body) {
    throw new Error(`Chat request failed: ${res.status}`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let answer = ''
  const sources: ChatStreamEvent[] = []

  while (true) {
    const { value, done } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const chunks = buffer.split('\n\n')
    buffer = chunks.pop() ?? ''

    for (const chunk of chunks) {
      const line = chunk.split('\n').find(item => item.startsWith('data: '))
      if (!line) continue

      const raw = line.slice(6)
      if (raw === '[DONE]') return { answer, sources }

      const event = JSON.parse(raw) as ChatStreamEvent
      if (event.type === 'text-delta') answer += event.delta
      if (event.type === 'source-document') sources.push(event)
      if (event.type === 'error') throw new Error(event.errorText)
    }
  }

  return { answer, sources }
}
```

## `POST /analyze-pdf` / `POST /api/analyze-pdf`

上传广告账单 PDF，后端会提取 PDF 文本/表格，并调用 OpenAI-compatible LLM 返回结构化 JSON。两个路径功能一致：`/analyze-pdf` 兼容原始脚本，`/api/analyze-pdf` 方便按当前项目 API 命名使用。

请求类型：`multipart/form-data`

请求参数：

- `file`：PDF 文件，必填。文件名必须以 `.pdf` 结尾，默认大小上限为 `10MB`。

请求示例：

```ts
const formData = new FormData()
formData.append('file', file)

const res = await fetch('http://localhost:8001/analyze-pdf', {
  method: 'POST',
  body: formData,
})

const data = await res.json()
```

响应示例：

```json
{
  "success": true,
  "data": {
    "statement_summary_totals": {
      "total_campaign_charges": 0,
      "total_adjustments": 0,
      "total_regulatory_advertising_fees": 0,
      "sub_total": 0,
      "total_amount_due": 1865.72
    },
    "single_country_campaign_details": {
      "country_name": "",
      "total_campaign_charges": 0,
      "campaign_details_table": [
        {
          "campaign_name": "Example campaign",
          "campaign_type": "",
          "campaign_id": "",
          "amount_ex_tax": 123.45,
          "invoice_id": ""
        }
      ],
      "campaign_charge_details_total": 123.45
    }
  },
  "message": "",
  "request_id": "..."
}
```

相关环境变量：

- `PDF_LLM_API_KEY`、`PDF_LLM_BASE_URL`：PDF 分析专用 LLM 配置；为空时会回退到 `OPENAI_API_KEY` / `OPENAI_API_BASE`，再回退到 `DEEPSEEK_API_KEY` / `DEEPSEEK_BASE_URL`。
- `PDF_LLM_MODEL`：默认 `deepseek-chat`。
- `PDF_MAX_FILE_SIZE_MB`：默认 `10`。

常见错误：

- `400`：文件类型、文件名或扩展名不合法。
- `413`：文件超过大小上限。
- `422`：无法提取 PDF 文本，或模型返回 JSON 格式不合法。
- `429` / `504` / `502`：LLM 限流、超时或服务不可用。

## `POST /api/reindex`

重建本地 Chroma 索引。当前接口没有鉴权，建议只在开发环境或可信内网里暴露。

请求体：

```ts
export interface ReindexRequest {
  force?: boolean
}
```

参数说明：

- `force: false`：如果已有索引，则不会重复构建。
- `force: true`：删除旧索引并重新读取 `txt/*.md` 构建。

请求示例：

```ts
const res = await fetch('http://localhost:8001/api/reindex', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ force: true }),
})

const data = await res.json()
```

响应示例：

```json
{
  "indexed": true,
  "chunks": 694
}
```

## 错误处理

常见 HTTP 错误：

- `400`：聊天请求中没有找到用户消息。
- `500`：未配置 `DEEPSEEK_API_KEY`。

聊天流里的大模型调用错误不会变成普通 JSON，而是 SSE 事件：

```json
{
  "type": "error",
  "errorText": "DeepSeek request failed: ..."
}
```

问题不属于亚马逊卖家业务范围时，`/api/search` 会跳过网络搜索：

```json
{
  "web_skipped_reason": "问题不属于亚马逊选品、运营、广告等卖家业务范围",
  "web_error": null
}
```

网络搜索失败时，`/api/search` 不会整体失败，而是在响应里返回：

```json
{
  "web_skipped_reason": null,
  "web_error": "Tavily request failed ..."
}
```

此时前端可以继续展示本地资料结果。
