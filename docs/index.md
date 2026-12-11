---
layout: home
title: AI Agent 全栈教程
titleTemplate: 20 周学习与求职

hero:
  name: AI Agent 全栈
  text: 20 周学习与求职教程
  tagline: 你已经会 Vue 3、TypeScript 和 NestJS。这条路线用每天 2～3 小时、大约 5 个月，补上 Python 与 AI 工程，形成「前端 + 业务后端 + Agent 服务」的交付能力。就业市场按中国大陆岗位来准备。
  actions:
    - theme: brand
      text: 从第 1 周开始
      link: /stage-1/week-01
    - theme: alt
      text: 先看 20 周路线
      link: /guide/roadmap

features:
  - title: 按验收推进，不按日历硬闯
    details: 每一周都有学习内容、可运行示例、实战任务和验收标准。本周做不到独立实现，就先补齐，再进下一阶段。
  - title: 用你已有的概念来翻译
    details: list 对 Array，Depends 对依赖注入，Pydantic 对 DTO。NestJS 继续负责用户、权限和业务数据，不必为了学 Agent 推倒重来。
  - title: 主线只选 LangGraph
    details: 先把一个 Agent 框架写扎实。向量库、任务队列也各选一条主线深入，不把时间摊到多个同类框架上。
  - title: 作品集对准岗位表述
    details: 三个项目分工明确：知识库讲 RAG，工作流讲状态与恢复，助理讲 NestJS 与 Python 的边界。简历写可验证的工程结果。
---

## 学完之后你应该能独立交付什么

一个可部署、可演示、具备基本生产习惯的 AI Agent 应用：

- 用 Python 写模块化、异步、可测试的服务
- 用 FastAPI 提供 API，并接上 PostgreSQL 和 Redis
- 调用大模型，完成流式对话、结构化输出和工具调用
- 用 LangGraph 做有状态、多步骤、可中断恢复的工作流
- 做带文档解析、向量检索和引用来源的 RAG 知识库
- 开发和接入 MCP Server / Client，并管住工具权限
- 给 Agent 加上评测、追踪、日志和基本安全控制
- 用 Docker 部署，并能讲清架构和关键取舍

建议现在只做[第一阶段](/stage-1/week-01)。先能独立写 Python 项目，再进入 FastAPI、模型和 Agent。
