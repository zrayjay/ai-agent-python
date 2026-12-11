---
title: 官方资料
description: 各阶段优先阅读的官方文档。视频只作辅助。
---

# 官方资料

优先读官方文档。视频用来建立画面。文档和框架更新很快，实施时以你将要安装的稳定版为准，教程里的代码是骨架，不是锁定的 API 合同。

## Python 与后端

- [Python 教程](https://docs.python.org/3/tutorial/)
- [asyncio](https://docs.python.org/3/library/asyncio.html)
- [uv](https://docs.astral.sh/uv/)
- [FastAPI](https://fastapi.tiangolo.com/)
- [Pydantic](https://docs.pydantic.dev/latest/)
- [SQLAlchemy 2](https://docs.sqlalchemy.org/en/20/)
- [Alembic](https://alembic.sqlalchemy.org/)
- [pytest](https://docs.pytest.org/)
- [PostgreSQL](https://www.postgresql.org/docs/current/)
- [Redis](https://redis.io/docs/latest/)

## 模型与 Agent

- [OpenAI API](https://platform.openai.com/docs/)
- [LangChain 概述](https://docs.langchain.com/oss/python/langchain/overview)
- [LangGraph 概述](https://docs.langchain.com/oss/python/langgraph/overview)

国内模型服务以各自当前的「OpenAI 兼容」页面为准，只核对基地址、模型名和是否返回 usage。

## RAG 与向量

- [pgvector](https://github.com/pgvector/pgvector)
- [Qdrant](https://qdrant.tech/documentation/)（了解独立向量服务时读）
- [LlamaIndex](https://docs.llamaindex.ai/)（可选，本路线不作为主线）
- [Ragas](https://docs.ragas.io/)

## MCP、观测与部署

- [MCP 文档](https://modelcontextprotocol.io/docs/getting-started/intro)
- [Agent Skills](https://agentskills.io/)
- [Langfuse](https://langfuse.com/docs)
- [OpenTelemetry](https://opentelemetry.io/docs/)
- [Docker](https://docs.docker.com/)

## 和本教程的配合方式

每天 30 分钟理论，只读和当天那一节对应的官方页面。例如第 5 周读 Session 和事务，不从 SQLAlchemy 首页读到方言大全。官方示例和本教程冲突时，以官方当前稳定版为准，并在你的 `NOTES.md` 里写一行你改了什么。
