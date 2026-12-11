---
title: 第 14 周 · MCP
description: 用官方 Python SDK 做一个带权限和确认语义的待办 MCP Server。
---

# 第 14 周：MCP

**阶段目标：** Agent 连接外部系统时，不给每个产品写一套私有插件协议。MCP 把「工具、资源和提示模板」的发现与调用标准化。本周你自己实现 Server，并用一个 Client 把它调通。

## 三个角色

| 角色 | 做什么 | 在你电脑上的例子 |
| --- | --- | --- |
| Host | 用户正在用的应用，负责同意连接、展示确认框 | Cursor、你的 Vue 工作台 |
| Client | Host 里说话的那一端，维持与 Server 的连接 | Host 进程内的 MCP 客户端 |
| Server | 提供工具和数据的进程 | 你写的待办服务 |

Host 可以同时连多个 Server。Server 不假设自己是模型，它只是能力提供方。模型在 Host 一侧。

本周用官方 Python SDK 的 FastMCP 写 Server。类名和启动参数以你安装的 `mcp` 包文档为准。教学结构如下：

```python
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("todo")

@mcp.tool()
def list_todos(user_id: str) -> list[dict]:
    """列出指定用户未删除的待办。"""
    return repo.list_open(user_id)
```

描述字符串会变成工具说明，写清楚副作用和权限，不要写「一个函数」。

## 三种能力

| 能力 | 用途 | 待办例子 |
| --- | --- | --- |
| Tools | 模型可调用的动作，可能有副作用 | 新增、完成、删除 |
| Resources | 按 URI 读取的数据，偏只读 | `todo://users/{id}/open` 返回当前清单 |
| Prompts | 可复用的提示模板，由 Host 填参数 | 「根据今日待办草拟站会稿」 |

不要把所有东西都做成 Tool。一份只读清单用 Resource 更合适，调用语义是读取不是动作。本周两种都做一件，体会差别。

## 传输

| 传输 | 何时用 |
| --- | --- |
| stdio | Server 是本机子进程。Host 启动它，通过标准输入输出通信。开发本地工具最直接 |
| Streamable HTTP | Server 是远程服务，多个用户通过 HTTP 连接。需要认证 |

旧教程里的 HTTP+SSE 传输正在被 Streamable HTTP 替代。新的 Server 按你所用 SDK 的 Streamable HTTP 示例来写，不要照着两年前的 SSE 样板起服务。

本周两条都要摸到：

- 开发时用 stdio，命令行 Client 能 `list_tools` 并调用 `add_todo`
- 再按文档加一个 Streamable HTTP 入口，请求必须带你自己校验的令牌。校验失败返回未认证，工具函数不会执行

选哪条作为作品集默认入口：本地单用户演示用 stdio；已经有登录用户的 Web 应用用 Streamable HTTP。不要在一个无认证的 HTTP 端口上暴露「删除待办」。

## 待办工具

数据先用 SQLite 或第 5 周的 PostgreSQL。工具：

| 工具 | 参数 | 权限 |
| --- | --- | --- |
| `list_todos` | 无业务 id，用户来自登录上下文 | 只看自己的 |
| `add_todo` | title，可选 due | 写入自己的 |
| `update_todo` | id、title 或 due | id 必须属于自己，否则当不存在 |
| `complete_todo` | id | 同上 |
| `delete_todo` | id、`confirm=true` | 高风险。`confirm` 不是 true 就拒绝执行 |

`confirm` 在 Server 侧强制。不要只在工具描述里写「请先确认」。模型可以忽略描述，Server 不能忽略参数校验。

更完整的人工确认是 Host 在调用前弹窗。Server 侧的 `confirm` 是第二道：即使 Host 有缺陷，直接调用也不会删除。第 15 周把 Host / Agent 侧的中断接上。

用户身份：stdio 练习可以先从环境变量读一个固定用户，这是本地单用户。HTTP 模式下从令牌解析 `user_id`，禁止工具参数里的 `user_id` 覆盖令牌。和第 7 周同一条规则。

```python
def delete_todo(todo_id: str, confirm: bool = False) -> str:
    """删除待办。这是不可恢复操作，confirm 必须为 true。"""
    user_id = current_user()
    if not confirm:
        return "拒绝：删除需要 confirm=true"
    deleted = repo.delete_own(user_id, todo_id)
    if not deleted:
        return "没有找到该待办"
    audit(user_id, "delete_todo", todo_id)
    return "已删除"
```

返回普通字符串或结构化字典都可以。失败用返回值说明，还是用异常，要看 SDK 如何把异常映射成 MCP 错误。两种都试一次：参数类型错误应成为调用错误；「未确认」是业务拒绝，调用本身成功，内容是拒绝原因。把你观察到的映射写进 README，这是在为排障留记录。

## 日志与生命周期

Server 启动时不要在 import 阶段连接数据库失败就打印一半栈然后挂住。在启动钩子里连接，失败时让进程以非 0 退出。

每次工具调用记审计日志：时间、用户、工具名、参数摘要、结果状态。删除记录尤其不能只留在标准输出的滚动里；写入数据库表 `tool_audit`。

关停时关闭连接池。stdio 模式下 Host 关掉子进程就是关停，你仍要把数据库连接放在 `with` 或关闭钩子里，避免测试里泄漏文件锁。

## Client 验收

写一个小脚本或用 SDK 的 Client：连接你的 Server，列出工具，新增一条，查询到它，不带 confirm 删除被拒绝，带 confirm 删除成功，再用另一个用户身份看不到第一条。HTTP 模式另测缺少令牌时调用不会执行 `repo.delete_own`。

## 验收

- 能画出 Host、Client、Server，并指出模型在哪一侧
- Server 能在 stdio 下被 Client 调用
- 能说明 Tools、Resources、Prompts 各做了哪一件
- 危险操作在 Server 侧被拒绝
- 他人 id、错误参数、未认证 HTTP 都有可观察的失败，且有审计记录

## 自测

1. 把删除逻辑只写在提示词里，模型直接调用工具，谁能拦住？
2. 为什么远程 Server 不适合无认证 stdio 的那套「本机用户」假设？
3. Resource 和「一个叫 list 的 Tool」重叠时怎么选？

参考答案：

1. 谁也拦不住。提示词不是权限边界。
2. HTTP 上的调用者不是启动进程的那个人。身份必须来自认证，而不是服务器上的环境变量。
3. 只读、可缓存、用 URI 标识的用 Resource。会改变数据的用 Tool。清单两种都算合理，但删除绝不能做成 Resource。
