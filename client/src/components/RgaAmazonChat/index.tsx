import { useState, useRef, useEffect, useCallback } from "react";
import type {
  CSSProperties,
  KeyboardEvent,
} from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark, oneLight } from "react-syntax-highlighter/dist/esm/styles/prism";
import { API_BASE_URL, apiUrl } from "@/config/api";
import { useI18n, useThemeMode } from "@/i18n";

// ─── 配置 ────────────────────────────────────────────────────────────

type ChatRole = "user" | "assistant";

interface ChatMessage {
  role: ChatRole;
  content: string;
  _key?: string;
}

interface SourceDocument {
  url?: string;
  title?: string;
  sourceId?: string;
  rank?: number | null;
  [key: string]: unknown;
}

interface Conversation {
  id: string;
  name: string;
  messages: ChatMessage[];
  sources: Record<string, SourceDocument[]>;
}

type ChatHistoryMessage = Pick<ChatMessage, "role" | "content">;

type StreamEvent =
  | { type: "text-delta"; delta: string }
  | ({ type: "source-document" } & SourceDocument)
  | { type: "error"; errorText: string };

// ─── 工具函数 ─────────────────────────────────────────────────────────
function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}
function createConv(name = "新对话"): Conversation {
  return { id: genId(), name, messages: [], sources: {} };
}

function loadConversations(): Conversation[] {
  try {
    const saved = JSON.parse(localStorage.getItem("rag_convs") || "[]");
    return Array.isArray(saved) && saved.length ? saved : [createConv()];
  } catch {
    return [createConv()];
  }
}

// ─── SVG 图标 ─────────────────────────────────────────────────────────
const Icon = ({ d, size = 16 }: { d: string; size?: number }) => (
  <svg
    width={size} height={size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor"
    strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);
const Icons = {
  plus:   "M12 5v14M5 12h14",
  send:   "M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z",
  trash:  "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6",
  pencil: "M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z",
  copy:   "M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M8 4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v0a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2z",
  check:  "M20 6L9 17l-5-5",
  msg:    "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  bot:    "M9.75 3h4.5M12 3v2M5 7h14l-1 13H6L5 7zm4 4v6m4-6v6",
};

// ─── 打字指示器 ───────────────────────────────────────────────────────
function TypingDots() {
  return (
    <div style={{ display: "flex", gap: 4, padding: "4px 0", alignItems: "center" }}>
      {[0, 1, 2].map((i) => (
        <span key={i} style={{
          width: 6, height: 6, borderRadius: "50%",
          background: "var(--rag-muted)", display: "inline-block",
          animation: `ragBlink 1.2s ${i * 0.2}s infinite`,
        }} />
      ))}
    </div>
  );
}

// ─── 代码块（带复制按钮）────────────────────────────────────────────────
function CodeBlock({
  language,
  value,
}: {
  language?: string;
  value: string;
}) {
  const { t } = useI18n();
  const { themeMode } = useThemeMode();
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <div style={{ position: "relative", margin: "10px 0", borderRadius: 8, overflow: "hidden", border: "1px solid var(--rag-border)" }}>
      {/* 顶栏 */}
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "5px 12px", background: "var(--rag-surface)", borderBottom: "1px solid var(--rag-border)",
      }}>
        <span style={{ fontSize: 11, color: "var(--rag-muted)", fontFamily: "monospace" }}>
          {language || "code"}
        </span>
        <button onClick={copy} style={{
          display: "flex", alignItems: "center", gap: 3,
          background: "none", border: "none", cursor: "pointer",
          fontSize: 11, color: copied ? "#22c55e" : "var(--rag-muted)", fontFamily: "inherit",
          padding: "2px 4px", borderRadius: 4,
        }}>
          <Icon d={copied ? Icons.check : Icons.copy} size={12} />
          {copied ? t("已复制") : t("复制")}
        </button>
      </div>
      <SyntaxHighlighter
        language={language || "text"}
        style={themeMode === "dark" ? oneDark : oneLight}
        customStyle={{ margin: 0, borderRadius: 0, fontSize: 13, background: "var(--rag-surface)" }}
        showLineNumbers={value.split("\n").length > 5}
        wrapLongLines
      >
        {value}
      </SyntaxHighlighter>
    </div>
  );
}

// ─── Markdown 渲染器 ──────────────────────────────────────────────────
const mdComponents: Components = {
  // 代码块 / 行内代码
  code({ className, children, ...props }) {
    const language = /language-(\w+)/.exec(className || "")?.[1];
    const value = String(children).replace(/\n$/, "");
    if (language || value.includes("\n")) {
      return <CodeBlock language={language} value={value} />;
    }
    const codeProps = { ...props };
    delete (codeProps as { node?: unknown }).node;
    return (
      <code style={{
        background: "var(--rag-surface)", borderRadius: 4, padding: "1px 5px",
        fontSize: "0.88em", fontFamily: "monospace", color: "var(--app-focus)",
      }} {...codeProps}>
        {children}
      </code>
    );
  },
  // 段落
  p({ children }) {
    return <p style={{ margin: "6px 0", lineHeight: 1.7 }}>{children}</p>;
  },
  // 标题
  h1({ children }) { return <h1 style={{ fontSize: 18, fontWeight: 600, margin: "14px 0 6px", borderBottom: "1px solid var(--rag-border)", paddingBottom: 4 }}>{children}</h1>; },
  h2({ children }) { return <h2 style={{ fontSize: 16, fontWeight: 600, margin: "12px 0 5px" }}>{children}</h2>; },
  h3({ children }) { return <h3 style={{ fontSize: 14, fontWeight: 600, margin: "10px 0 4px" }}>{children}</h3>; },
  // 列表
  ul({ children }) { return <ul style={{ margin: "6px 0", paddingLeft: 20 }}>{children}</ul>; },
  ol({ children }) { return <ol style={{ margin: "6px 0", paddingLeft: 20 }}>{children}</ol>; },
  li({ children }) { return <li style={{ margin: "3px 0", lineHeight: 1.6 }}>{children}</li>; },
  // 引用
  blockquote({ children }) {
    return (
      <blockquote style={{
        margin: "8px 0", padding: "6px 12px",
        borderLeft: "3px solid var(--app-focus)",
        background: "var(--rag-surface)", borderRadius: "0 6px 6px 0",
        color: "var(--rag-text)",
      }}>
        {children}
      </blockquote>
    );
  },
  // 表格
  table({ children }) {
    return (
      <div style={{ overflowX: "auto", margin: "10px 0" }}>
        <table style={{ borderCollapse: "collapse", fontSize: 13, width: "100%" }}>
          {children}
        </table>
      </div>
    );
  },
  th({ children }) {
    return <th style={{ border: "1px solid var(--rag-border)", padding: "6px 10px", background: "var(--rag-surface)", fontWeight: 600, textAlign: "left" }}>{children}</th>;
  },
  td({ children }) {
    return <td style={{ border: "1px solid var(--rag-border)", padding: "6px 10px" }}>{children}</td>;
  },
  // 分割线
  hr() { return <hr style={{ border: "none", borderTop: "1px solid var(--rag-border)", margin: "12px 0" }} />; },
  // 链接
  a({ href, children }) {
    return <a href={href} target="_blank" rel="noreferrer" style={{ color: "var(--app-focus)", textDecoration: "underline" }}>{children}</a>;
  },
  // 加粗 / 斜体
  strong({ children }) { return <strong style={{ fontWeight: 600 }}>{children}</strong>; },
  em({ children }) { return <em style={{ fontStyle: "italic" }}>{children}</em>; },
};

function MarkdownContent({ content }: { content: string }) {
  return (
    <div style={{ fontSize: 14, lineHeight: 1.7, color: "var(--rag-text)", minWidth: 0 }}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>
        {content}
      </ReactMarkdown>
    </div>
  );
}

// ─── 复制按钮 ──────────────────────────────────────────────────────────
function CopyButton({ text }: { text: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <button onClick={handleCopy} style={s.copyBtn(copied)} title={t("复制回答")}>
      <Icon d={copied ? Icons.check : Icons.copy} size={13} />
      <span style={{ fontSize: 11 }}>{copied ? t("已复制") : t("复制")}</span>
    </button>
  );
}

// ─── 单条消息 ──────────────────────────────────────────────────────────
function Message({
  msg,
  isStreaming,
}: {
  msg: ChatMessage;
  isStreaming: boolean;
}) {
  const { t } = useI18n();
  const isUser = msg.role === "user";
  const isAI   = msg.role === "assistant";

  return (
    <div style={s.msgRow(isUser)}>
      <div style={s.avatar(isAI)}>
        {isAI ? <Icon d={Icons.bot} size={14} /> : t("你")}
      </div>
      <div style={s.bubbleWrap(isUser)}>
        <div style={s.bubble(isAI)}>
          {isAI && !msg.content && isStreaming
            ? <TypingDots />
            : isAI
              ? <MarkdownContent content={msg.content} />
              : <span style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 14 }}>{msg.content}</span>
          }
        </div>

        {isAI && msg.content && (
          <div style={s.bubbleFooter}>
            <CopyButton text={msg.content} />
          </div>
        )}

        {/* {isAI && sources?.length > 0 && (
          <div style={s.sourceList}>
            {sources.map((src, i) => <SourceTag key={i} src={src} />)}
          </div>
        )} */}
      </div>
    </div>
  );
}

// ─── 对话条目 ──────────────────────────────────────────────────────────
function ConvItem({
  conv,
  active,
  onSelect,
  onDelete,
  onRename,
}: {
  conv: Conversation;
  active: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => void;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft]     = useState(conv.name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);

  const commit = () => {
    onRename(conv.id, draft.trim() || t("新对话"));
    setEditing(false);
  };

  return (
    <div onClick={() => !editing && onSelect(conv.id)} style={s.convItem(active)}>
      <Icon d={Icons.msg} size={14} />
      {editing
        ? <input ref={inputRef} value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => { if (e.key === "Enter") commit(); e.stopPropagation(); }}
            onClick={(e) => e.stopPropagation()}
            style={s.renameInput}
          />
        : <span style={s.convName}>{conv.name === "新对话" ? t("新对话") : conv.name}</span>
      }
      <div style={s.convActions}>
        <button onClick={(e) => { e.stopPropagation(); setDraft(conv.name); setEditing(true); }}
          style={s.iconBtn} title={t("重命名")}>
          <Icon d={Icons.pencil} size={13} />
        </button>
        <button onClick={(e) => { e.stopPropagation(); onDelete(conv.id); }}
          style={{ ...s.iconBtn, color: "var(--app-danger-text)" }} title={t("删除")}>
          <Icon d={Icons.trash} size={13} />
        </button>
      </div>
    </div>
  );
}

// ─── 主组件 ───────────────────────────────────────────────────────────
export default function RagChat() {
  const { t } = useI18n();
  const apiUrlLabel = API_BASE_URL || t("当前 Vercel 域名");
  const [convs, setConvs] = useState<Conversation[]>(loadConversations);
  const [activeId, setActiveId] = useState<string | null>(
    () => convs[0]?.id ?? null,
  );
  const [input, setInput]       = useState("");
  const [streaming, setStreaming] = useState(false);
  const msgEndRef  = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    localStorage.setItem("rag_convs", JSON.stringify(convs));
  }, [convs]);

  useEffect(() => {
    msgEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [convs, activeId, streaming]);

  const autoResize = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  };

  const activeConv = convs.find((c) => c.id === activeId);

  const newConv = useCallback(() => {
    const c = createConv(t("新对话"));
    setConvs((prev) => [c, ...prev]);
    setActiveId(c.id);
    setTimeout(() => textareaRef.current?.focus(), 50);
  }, [t]);

  const deleteConv = useCallback((id: string) => {
    setConvs((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (!next.length) { const f = createConv(t("新对话")); setActiveId(f.id); return [f]; }
      if (id === activeId) setActiveId(next[0].id);
      return next;
    });
  }, [activeId, t]);

  const renameConv = useCallback((id: string, name: string) => {
    setConvs((prev) => prev.map((c) => c.id === id ? { ...c, name } : c));
  }, []);

  const updateActive = useCallback((updater: (conv: Conversation) => Conversation) => {
    setConvs((prev) => prev.map((c) => c.id === activeId ? updater(c) : c));
  }, [activeId]);

  const send = useCallback(async () => {
    const q = input.trim();
    if (!q || streaming || !activeConv) return;

    const history: ChatHistoryMessage[] = activeConv.messages.map(
      ({ role, content }) => ({ role, content }),
    );
    const userMsg: ChatMessage = { role: "user", content: q };
    const aiKey = genId();
    const assistantMsg: ChatMessage = {
      role: "assistant",
      content: "",
      _key: aiKey,
    };
    const isUntitled = activeConv.name === "新对话" || activeConv.name === t("新对话");
    const autoName =
      isUntitled && !activeConv.messages.length
        ? q.slice(0, 20) + (q.length > 20 ? "…" : "")
        : activeConv.name;

    updateActive((c) => ({
      ...c, name: autoName,
      messages: [...c.messages, userMsg, assistantMsg],
      sources: { ...c.sources, [aiKey]: [] },
    }));
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    setStreaming(true);

    try {
      const res = await fetch(apiUrl("/api/chat"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [...history, userMsg] }),
      });
      if (!res.ok || !res.body) throw new Error(t("请求失败: {status}", { status: res.status }));

      const reader = res.body.getReader();
      const dec    = new TextDecoder();
      let buf = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";

        for (const chunk of parts) {
          const line = chunk.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          const raw = line.slice(6);
          if (raw === "[DONE]") break;
          try {
            const ev = JSON.parse(raw) as StreamEvent;
            if (ev.type === "text-delta") {
              updateActive((c) => ({
                ...c,
                messages: c.messages.map((m) =>
                  m._key === aiKey ? { ...m, content: m.content + ev.delta } : m
                ),
              }));
            } else if (ev.type === "source-document") {
              const rankMatch = ev.title?.match(/^\[(\d+)\]/);
              updateActive((c) => ({
                ...c,
                sources: {
                  ...c.sources,
                  [aiKey]: [...(c.sources[aiKey] || []), { ...ev, rank: rankMatch ? +rankMatch[1] : null }],
                },
              }));
            } else if (ev.type === "error") {
              updateActive((c) => ({
                ...c,
                messages: c.messages.map((m) =>
                  m._key === aiKey ? { ...m, content: `**${t("错误：")}** ${ev.errorText}` } : m
                ),
              }));
            }
          } catch (parseError) {
            console.warn("Failed to parse chat stream event", parseError);
          }
        }
      }
    } catch (err) {
      const isAbortError = err instanceof Error && err.name === "AbortError";
      if (!isAbortError) {
        updateActive((c) => ({
          ...c,
          messages: c.messages.map((m) =>
            m._key === aiKey
              ? { ...m, content: `**${t("连接失败：请确认服务运行在 `{url}`", { url: apiUrlLabel })}**` }
              : m
          ),
        }));
      }
    } finally {
      setStreaming(false);
    }
  }, [input, streaming, activeConv, updateActive, t, apiUrlLabel]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  };

  const msgs = activeConv?.messages ?? [];

  return (
    <>
      <style>{`
        @keyframes ragBlink { 0%,80%,100%{opacity:.2} 40%{opacity:1} }
        .rag-conv-item { position: relative; }
        .rag-conv-item .rag-actions { visibility: hidden; }
        .rag-conv-item:hover .rag-actions,
        .rag-conv-item.active .rag-actions { visibility: visible; }
        .rag-icon-btn:hover { color: var(--rag-text) !important; background: var(--rag-ai); }
      `}</style>

      <div style={s.root}>
        {/* 侧边栏 */}
        <aside style={s.sidebar}>
          <div style={s.sidebarHeader}>
            <span style={s.sidebarTitle}>{t("对话列表")}</span>
            <button onClick={newConv} style={s.newBtn} title={t("新建对话")}>
              <Icon d={Icons.plus} size={13} /> {t("新建")}
            </button>
          </div>
          <div style={s.convList}>
            {convs.map((c) => (
              <ConvItem key={c.id} conv={c} active={c.id === activeId}
                onSelect={setActiveId} onDelete={deleteConv} onRename={renameConv} />
            ))}
          </div>
        </aside>

        {/* 主区域 */}
        <main style={s.main}>
          <div style={s.msgArea}>
            {msgs.length === 0
              ? <div style={s.empty}>
                  <Icon d={Icons.msg} size={32} />
                  <p style={{ fontSize: 14, marginTop: 8, color: "var(--rag-muted)" }}>{t("发送消息开始对话")}</p>
                </div>
              : msgs.map((m, i) => (
                  <Message
                    key={m._key || i}
                    msg={m}
                    isStreaming={streaming && m.role === "assistant" && i === msgs.length - 1}
                  />
                ))
            }
            <div ref={msgEndRef} />
          </div>

          <div style={s.inputBar}>
            <div style={s.inputWrap}>
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => { setInput(e.target.value); autoResize(); }}
                onKeyDown={handleKeyDown}
                placeholder={t("输入问题，Enter 发送，Shift+Enter 换行…")}
                rows={1}
                style={s.textarea}
                disabled={streaming}
              />
            </div>
            <button onClick={send} disabled={streaming || !input.trim()}
              style={s.sendBtn(streaming || !input.trim())} aria-label={t("发送")}>
              <Icon d={Icons.send} size={16} />
            </button>
          </div>
        </main>
      </div>
    </>
  );
}

// ─── 样式 ─────────────────────────────────────────────────────────────
const s: {
  root: CSSProperties;
  sidebar: CSSProperties;
  sidebarHeader: CSSProperties;
  sidebarTitle: CSSProperties;
  newBtn: CSSProperties;
  convList: CSSProperties;
  convItem: (active: boolean) => CSSProperties;
  convName: CSSProperties;
  renameInput: CSSProperties;
  convActions: CSSProperties;
  iconBtn: CSSProperties;
  main: CSSProperties;
  msgArea: CSSProperties;
  empty: CSSProperties;
  msgRow: (isUser: boolean) => CSSProperties;
  avatar: (isAI: boolean) => CSSProperties;
  bubbleWrap: (isUser: boolean) => CSSProperties;
  bubble: (isAI: boolean) => CSSProperties;
  bubbleFooter: CSSProperties;
  copyBtn: (copied: boolean) => CSSProperties;
  inputBar: CSSProperties;
  inputWrap: CSSProperties;
  textarea: CSSProperties;
  sendBtn: (disabled: boolean) => CSSProperties;
} = {
  root: { display: "flex", height: "100%", fontFamily: "system-ui,-apple-system,sans-serif", background: "var(--rag-bg)", overflow: "hidden" },
  sidebar: { width: 240, minWidth: 240, borderRight: "1px solid var(--rag-border)", display: "flex", flexDirection: "column", background: "var(--rag-sidebar)" },
  sidebarHeader: { padding: "14px 12px 10px", borderBottom: "1px solid var(--rag-border)", display: "flex", alignItems: "center", justifyContent: "space-between" },
  sidebarTitle: { fontSize: 12, fontWeight: 500, color: "var(--rag-muted)", letterSpacing: "0", textTransform: "none" },
  newBtn: { display: "flex", alignItems: "center", gap: 4, background: "var(--rag-surface)", border: "1px solid var(--rag-border)", borderRadius: 8, padding: "4px 10px", fontSize: 12, cursor: "pointer", color: "var(--rag-text)", fontFamily: "inherit" },
  convList: { flex: 1, overflowY: "auto", padding: 8 },
  convItem: (active:boolean) => ({ display: "flex", alignItems: "center", gap: 6, padding: "7px 10px", borderRadius: 8, cursor: "pointer", marginBottom: 2, background: active ? "var(--rag-surface)" : "transparent", border: active ? "1px solid var(--rag-border)" : "1px solid transparent", transition: "background 0.1s", color: "var(--rag-muted)" }),
  convName: { flex: 1, fontSize: 13, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", color: "var(--rag-text)" },
  renameInput: { flex: 1, background: "none", border: "none", outline: "none", fontSize: 13, color: "var(--rag-text)", fontFamily: "inherit", padding: 0 },
  convActions: { display: "flex", gap: 2 },
  iconBtn: { background: "none", border: "none", cursor: "pointer", padding: "3px 4px", borderRadius: 4, color: "var(--rag-muted)", lineHeight: 1, display: "flex", alignItems: "center", transition: "color 0.1s" },
  main: { flex: 1, display: "flex", flexDirection: "column", minWidth: 0, background: "var(--rag-bg)" },
  msgArea: { flex: 1, overflowY: "auto", padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16 },
  empty: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--rag-muted)" },
  msgRow: (isUser:boolean) => ({ display: "flex", flexDirection: isUser ? "row-reverse" : "row", gap: 12, alignItems: "flex-start" }),
  avatar: (isAI:boolean) => ({ width: 30, height: 30, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 500, flexShrink: 0, background: isAI ? "var(--rag-ai)" : "var(--rag-surface)", color: isAI ? "var(--app-focus)" : "var(--rag-muted)", border: "1px solid var(--rag-border)" }),
  bubbleWrap: (isUser:boolean) => ({ maxWidth: "78%", display: "flex", flexDirection: "column", gap: 4, alignItems: isUser ? "flex-end" : "flex-start", minWidth: 0 }),
  bubble: (isAI:boolean) => ({ padding: "10px 14px", borderRadius: isAI ? "4px 14px 14px 14px" : "14px 4px 14px 14px", lineHeight: 1.65, background: isAI ? "var(--rag-ai)" : "var(--rag-user)", color: isAI ? "var(--rag-text)" : "#fff", border: isAI ? "1px solid var(--rag-border)" : "none", maxWidth: "100%", minWidth: 0, overflowX: "auto" }),
  bubbleFooter: { display: "flex", alignItems: "center", gap: 4, paddingLeft: 2 },
  copyBtn: (copied:boolean) => ({ display: "flex", alignItems: "center", gap: 3, background: "none", border: "none", cursor: "pointer", padding: "2px 6px", borderRadius: 4, fontSize: 11, color: copied ? "#22c55e" : "var(--rag-muted)", fontFamily: "inherit", transition: "color 0.1s" }),
  inputBar: { padding: "12px 16px", borderTop: "1px solid var(--rag-border)", display: "flex", gap: 8, alignItems: "flex-end", background: "var(--rag-bg)" },
  inputWrap: { flex: 1, border: "1px solid var(--rag-border)", borderRadius: 12, overflow: "hidden", background: "var(--rag-surface)" },
  textarea: { width: "100%", resize: "none", border: "none", outline: "none", padding: "10px 12px", fontSize: 14, fontFamily: "inherit", background: "transparent", color: "var(--rag-text)", maxHeight: 120, lineHeight: 1.5, display: "block" },
  sendBtn: (disabled:boolean) => ({ background: disabled ? "var(--rag-border)" : "var(--rag-user)", color: "#fff", border: "none", borderRadius: 10, width: 38, height: 38, cursor: disabled ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "background 0.15s" }),
};
