# AI Agent 全栈工程师教程

面向已经会 Vue 3、TypeScript、NestJS，Python 从零开始的工程师。用每天 2～3 小时、大约 20 周（5 个月），补上 Python 与 AI 工程，形成「前端 + 业务后端 + Agent 服务」的交付能力。就业市场按中国大陆岗位来准备。

这是一套 **VitePress 教学站点**，不是一个可运行的 Agent 应用。每周的 Python、FastAPI、LangGraph 代码写在对应课文里，用来抄下来改成自己的练习项目。框架 API 变化很快，课文是教学骨架，接入时以你安装的稳定版官方文档为准。

在线阅读：https://zrayjay.github.io/ai-agent-python/

## 学完要能独立交付什么

一个可部署、可演示、具备基本生产习惯的 AI Agent 应用：

- 用 Python 写模块化、异步、可测试的服务
- 用 FastAPI 提供 API，并接上 PostgreSQL 和 Redis
- 调用大模型，完成流式对话、结构化输出和工具调用
- 用 LangGraph 做有状态、多步骤、可中断恢复的工作流
- 做带文档解析、向量检索和引用来源的 RAG 知识库
- 开发和接入 MCP Server / Client，并管住工具权限
- 给 Agent 加上评测、追踪、日志和基本安全控制
- 用 Docker 部署，并能讲清架构和关键取舍

NestJS 继续负责用户、权限和业务数据，不必为了学 Agent 推倒重来。Agent 主线是 LangGraph。向量检索的落地示例用 PostgreSQL + pgvector。任务队列先把数据库状态机做透，再点到 Celery 一类框架。

20 周是执行目标，不是截止日期。某一周验收没过，先补这一周，再进入下一阶段。

## 站点里有什么

| 部分 | 路径 | 内容 |
| --- | --- | --- |
| 开始之前 | `docs/guide/` | 怎么用这份教程、技术定位、服务边界、20 周总路线、每天的学习节奏 |
| 阶段一 | `docs/stage-1/` | 第 1～3 周：Python 语法、面向对象、工程化与异步 |
| 阶段二 | `docs/stage-2/` | 第 4～5 周：FastAPI、PostgreSQL、Redis |
| 阶段三 | `docs/stage-3/` | 第 6～7 周：模型调用、流式对话、工具调用 |
| 阶段四 | `docs/stage-4/` | 第 8～10 周：Agent 循环、LangGraph、记忆与多 Agent |
| 阶段五 | `docs/stage-5/` | 第 11～13 周：文档解析、向量检索、RAG 评测 |
| 阶段六 | `docs/stage-6/` | 第 14～15 周：MCP、Skills、工具权限 |
| 阶段七 | `docs/stage-7/` | 第 16～18 周：评测与追踪、任务可靠性、部署与安全 |
| 阶段八 | `docs/stage-8/` | 第 19～20 周：项目打磨、简历与面试 |
| 作品集 | `docs/portfolio/` | 企业知识库、工作流平台、个人工作助理 |
| 面试题 | `docs/interview/` | 岗位筛选，以及 Python、FastAPI、LLM、Agent、RAG、MCP、生产工程的回答要点 |
| 附录 | `docs/appendix/` | 执行原则、术语表、官方资料 |

每一课的结构是：本周目标、对照 TypeScript / NestJS 的概念、可运行示例、实战、误区、验收清单、自测。建议从[第 1 周](https://zrayjay.github.io/ai-agent-python/stage-1/week-01)开始，不要跳过 Python 直接进入框架。

第 1 周只要求用函数完成用户记录和 JSON 读写。类、异常和 pytest 分别在第 2 周和第 3 周。这是相对原始一周清单的调整，避免在还没学异常时写测试。

## 阅读和做练习分别需要什么

只阅读站点：Node.js 20 或以上，用于本地预览。发布流程使用 Node.js 22。

按周写代码时，从第 3 周起约定为：

- Python 3.12
- 依赖管理用 [uv](https://docs.astral.sh/uv/)
- 项目配置写在 `pyproject.toml`
- 测试用 pytest
- 类型标注用 `list[str]`、`str | None`

第 1、2 周用系统里的 Python 把语法跑通即可。模型密钥、PostgreSQL、Redis 和 Docker 在对应周次才需要，第 1 天不要一起装。

## 本地预览

```bash
npm install
npm run docs:dev
```

浏览器打开终端里打印的地址，默认是 http://localhost:5173/ 。本地预览的站点根路径是 `/`。

生产构建和本地预览构建结果：

```bash
npm run docs:build
npm run docs:preview
```

构建产物在 `docs/.vitepress/dist`，已被 `.gitignore` 忽略，不要提交。

## 自动发布

推送到 `main`，或在 GitHub 上手动运行 **Deploy VitePress site to Pages**，都会执行 `.github/workflows/deploy.yml`：

1. 用 Node.js 22 执行 `npm ci` 和 `npm run docs:build`
2. 把 `docs/.vitepress/dist` 发布到 GitHub Pages

Actions 构建时会把 VitePress 的 `base` 设为 `/ai-agent-python/`，对应项目页地址。本地开发不设置这个前缀。Pages 的构建来源是 GitHub Actions，不是分支上的某个目录。

发布完成后的地址：https://zrayjay.github.io/ai-agent-python/

工作流运行记录：https://github.com/zrayjay/ai-agent-python/actions

## 仓库结构

```text
.
├── .github/workflows/deploy.yml   # 推送到 main 后发布到 GitHub Pages
├── docs/
│   ├── .vitepress/                # 站点配置、主题和侧边栏
│   ├── index.md                   # 首页
│   ├── guide/                     # 导读
│   ├── stage-1/ … stage-8/        # 第 1～20 周
│   ├── portfolio/                 # 三个作品集项目
│   ├── interview/                 # 面试题
│   └── appendix/                  # 原则、术语、资料
├── package.json
└── package-lock.json
```

改课文时编辑 `docs/` 下对应的 Markdown。侧边栏和顶栏在 `docs/.vitepress/config.ts`。新增页面后要把链接加进侧边栏，否则上一篇 / 下一篇不会把它算进去。
