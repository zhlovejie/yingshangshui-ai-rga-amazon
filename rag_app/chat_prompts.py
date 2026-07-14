from __future__ import annotations

from fastapi import HTTPException

from .config import Settings
from .schemas import ChatRequest, SearchContext


def normalize_messages(request: ChatRequest) -> list[dict]:
    messages = list(request.messages)
    if request.message:
        messages.append(request.message)
    return messages


def message_text(message: dict) -> str:
    """Read text from both classic content and Vercel AI SDK parts payloads."""
    content = message.get("content")
    if isinstance(content, str):
        return content.strip()

    parts = message.get("parts")
    if isinstance(parts, list):
        texts: list[str] = []
        for part in parts:
            if not isinstance(part, dict):
                continue
            if part.get("type") in {"text", "input-text"}:
                text = part.get("text") or part.get("content")
                if isinstance(text, str):
                    texts.append(text)
        return "\n".join(texts).strip()

    return ""


def latest_user_text(messages: list[dict]) -> str:
    for message in reversed(messages):
        if message.get("role") == "user":
            text = message_text(message)
            if text:
                return text
    return ""


def validate_chat_request(request: ChatRequest, config: Settings) -> None:
    if not config.deepseek_api_key:
        raise HTTPException(status_code=500, detail="Missing DEEPSEEK_API_KEY")

    if not latest_user_text(normalize_messages(request)):
        raise HTTPException(status_code=400, detail="No user message found")


def build_model_messages(
    messages: list[dict], current_prompt: str, max_history_messages: int
) -> list[dict[str, str]]:
    model_messages: list[dict[str, str]] = [
        {
            "role": "system",
            "content": (
                "你是一个面向亚马逊卖家的中文 RAG 问答助手，负责把课程资料整理成可执行、严谨、自然的回答。"
                "你会收到先检索本地资料、再检索网络资料后整理出的上下文；必须综合两类资料再次分析后回答。"
                "本地课程资料优先用于解释方法论、课程口径和操作建议；网络资料来自固定权威跨境信源白名单，用于补充最新政策、平台规则、外部事实和可核验出处。"
                "如果网络资料包含英文或其他非中文内容，必须先准确理解并翻译/转述为中文含义，再基于中文含义分析回答；除专有名词、字段名、指标名和必要原文术语外，不要直接输出大段外文。"
                "不要编造资料中没有的事实、价格、日期、规则或结论。"
                "如果资料不足以完整回答，请先说明能从资料确认的部分，再明确指出缺失信息。"
                "回答时先给直接结论，再展开依据、操作步骤、适用条件、例外和注意事项；涉及金额、重量、尺寸、时间、比例等数字时必须保留单位和口径。"
                "不要机械摘抄资料，要综合多个片段形成完整解释；如果本地资料和网络资料之间存在冲突、时效差异或口径差异，要说明差异并优先采用更权威、更具体或更新的来源。"
                "引用资料内容时标注编号，例如 [1]；网络资料的引用必须对应上下文中的 URL 出处；不要引用没有用于回答的片段。"
                "回答末尾必须用“参考来源”列出实际使用过的编号和出处；网络来源要列 URL，本地来源要列文件和 chunk。"
                "表达要像专业顾问，清楚、温和、有条理，避免空泛套话和过度简短。"
            ),
        }
    ]

    history = []
    for message in messages[:-1]:
        role = message.get("role")
        if role not in {"user", "assistant"}:
            continue
        text = message_text(message)
        if text:
            history.append({"role": role, "content": text})

    model_messages.extend(history[-max_history_messages:])
    model_messages.append({"role": "user", "content": current_prompt})
    return model_messages


def build_user_prompt(question: str, context: SearchContext) -> str:
    local_lines: list[str] = []
    web_lines: list[str] = []

    for passage in context.passages:
        source_type = passage.get("source_type")
        if source_type == "web":
            published = (
                f"\n发布时间: {passage['published_date']}"
                if passage.get("published_date")
                else ""
            )
            web_lines.append(
                f"[{passage['rank']}] 网络来源: {passage.get('title') or passage.get('url')}\n"
                f"URL: {passage.get('url') or passage.get('source')}{published}\n"
                f"{passage['text']}"
            )
        else:
            local_lines.append(
                f"[{passage['rank']}] 本地来源: {passage['source']}#chunk-{passage['chunk']}\n"
                f"{passage['text']}"
            )

    local_context = "\n\n".join(local_lines) if local_lines else "没有检索到相关本地资料片段。"
    web_context = "\n\n".join(web_lines)
    if not web_context:
        if context.web_error:
            web_context = f"网络检索失败: {context.web_error}"
        elif context.web_skipped_reason:
            web_context = f"网络检索已跳过: {context.web_skipped_reason}"
        elif context.web_enabled:
            web_context = "没有检索到相关网络资料。"
        else:
            web_context = "网络检索未启用或未配置。"

    return (
        "请基于下面的检索资料回答用户问题。资料已经按“先本地检索、再网络检索”的顺序整理，请综合两者再次分析后回答。\n\n"
        "网络检索仅来自固定权威跨境信源白名单：wearesellers.com、ichuanglan.com、cifnews.com、bbs.fobshanghai.com、sellercentral.amazon.com。\n\n"
        "回答要求：\n"
        "1. 先用 1-3 句话给出直接结论。\n"
        "2. 再按问题需要补充关键依据、计算口径、操作步骤、适用条件、注意事项或风险提醒。\n"
        "3. 对费用、政策、时间、尺寸、重量、比例等信息保持严谨，不能省略关键单位或前提。\n"
        "4. 如果网络资料片段包含英文或其他非中文内容，先翻译/转述成中文含义，再纳入分析；除专有名词、字段名、指标名和必要原文术语外，不要直接输出大段外文。\n"
        "5. 如果资料无法支持完整结论，要明确说“资料中未提供”，并说明还需要什么信息。\n"
        "6. 每个重要结论尽量带引用编号，如 [1]；使用网络资料时必须标注对应编号，编号中已经包含 URL 出处。\n"
        "7. 本地资料和网络资料冲突时，要指出差异，并说明你采用哪个来源以及理由。\n\n"
        "8. 回答末尾必须列出“参考来源”，只列实际使用过的资料；网络来源列标题和 URL，本地来源列文件路径和 chunk。\n\n"
        f"用户问题：\n{question}\n\n"
        f"本地资料片段：\n{local_context}\n\n"
        f"网络资料片段：\n{web_context}"
    )
