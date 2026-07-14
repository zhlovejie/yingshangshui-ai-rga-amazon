from __future__ import annotations

from rag_app.config import settings
from rag_app.factory import create_app


# ASGI 入口：保持 `uvicorn main:app` 的启动方式不变。
app = create_app(settings)

# 调试/测试时可直接从 main 导入这些对象，不必深入 rag_app 内部。
rag = app.state.rag
pdf_analyzer = app.state.pdf_analyzer


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
