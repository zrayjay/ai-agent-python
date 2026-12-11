---
title: 技术组合与服务边界
description: 推荐技术栈，以及 NestJS 与 FastAPI 如何分工。
---

# 技术组合与服务边界

推荐组合是一条主线，不是采购清单。同类组件只深入一个。

```text
前端：Vue 3 + TypeScript
业务后端：NestJS（用户、权限、业务数据、管理后台 API）
AI 后端：Python + FastAPI
Agent：LangGraph（主学）+ LangChain（按需使用）
RAG：Embedding + Qdrant 或 PostgreSQL / pgvector
数据：PostgreSQL + Redis
工具集成：MCP + Agent Skills
评测与观测：pytest + Langfuse / OpenTelemetry
部署：Docker + Linux + Nginx + CI/CD
```

## 为什么不放弃 NestJS

你已经能用 NestJS 做认证、权限、校验和管理后台。这些能力在 AI 项目里同样要有，而且和模型无关。把它们重写成 FastAPI，学到的是你已经会的东西，挤占的是 Python 和 Agent 的时间。

两种合法的落地方式：

| 项目规模 | 做法 |
| --- | --- |
| 综合型 | NestJS 负责成熟业务域；Python 服务负责模型调用、RAG 和 Agent 工作流 |
| 小型练手 | 先用 FastAPI 完成全部后端，避免过早拆服务 |

第 4～13 周的练习默认全部放在 FastAPI 里，这样你被迫把路由、校验、数据库都用 Python 写一遍。到作品集项目三，再把 NestJS 接回来，练习服务边界。

## 服务之间怎么说话

综合型项目里，浏览器只认识一个入口。

```text
浏览器
  └─ Vue 3
       ├─ /api/auth、/api/orders     → NestJS
       └─ /api/chat、/api/agent      → 由 NestJS 转发，或经 Nginx 转到 FastAPI
            FastAPI
              ├─ PostgreSQL（会话、任务、文档元数据）
              ├─ Redis（缓存、任务队列）
              ├─ 向量库（Qdrant 或 pgvector）
              └─ 模型服务（OpenAI 兼容接口）
```

边界按「谁拥有数据、谁承担副作用」来划，不按语言喜好来划。

- 用户是否登录、能否看这份订单：NestJS 已经有的鉴权说了算。FastAPI 不自己再发一套用户体系去覆盖它，除非这个练习项目根本没有 NestJS。
- 模型决定「我想调用查订单工具」：这只是一个提议。真正查询发生在拥有订单数据的服务里，并且再做一次权限校验。
- 知识库文档、向量、Agent checkpoint：由 Python 服务拥有。NestJS 不直接写向量库。

## 主线选择

后面的课按这些选择写示例。你如果已经有强烈偏好，可以替换，但不要两套同时深入。

| 决策 | 本教程的选择 | 原因 |
| --- | --- | --- |
| Agent 框架 | LangGraph | 状态、分支、checkpoint、人工中断是岗位要问的能力 |
| LangChain | 只在加载文档、封装模型时按需用 | 它的组件多，不适合当作第二门主课 |
| 向量库 | 概念用通用说法；落地示例用 PostgreSQL + pgvector | 你已经要学 PostgreSQL，少运维一个服务。面试仍要能讲清 Qdrant 适合独立扩展的场景 |
| 任务队列 | 先用「数据库状态 + Redis 列表」把可靠性讲透，再点出 Celery | 先看见状态机，再使用框架 |
| 模型接口 | OpenAI 官方 SDK，用 `base_url` 切 DeepSeek、通义、GLM 等兼容服务 | 国内岗位更常接到这些服务，调用形态却是同一套 |

LangChain 和 LangGraph 现在的文档都在 [LangChain 文档站](https://docs.langchain.com/oss/python/langchain/overview) 下。包名仍是 `langchain`、`langgraph`。安装时锁定你写代码那天的稳定版，不要混用两年以前的教程签名。
