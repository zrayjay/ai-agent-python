---
title: 第 15 周 · Skills 与工具治理
description: 把 MCP 待办接入 LangGraph，并划清 Skill、Tool 与人工确认的边界。
---

# 第 15 周：Agent Skills 与工具治理

**本周结束时：** LangGraph Agent 能通过 MCP 使用待办和日历，生成工作报告；删除和发送必须停下来等人确认。工具能不能执行由服务端决定，Agent 只是发起者。

## Skill 和 Tool 不是一层东西

[Agent Skills](https://agentskills.io/) 是一份给 Agent 读的说明包，通常以 `SKILL.md` 为核心，里面是步骤、约定和何时启用。它改变的是模型「怎么做」。它不提供新的执行能力。

MCP Tool 是可调用的函数，改变的是模型「能做什么」。执行发生在 Server 进程里。

| | Skill | MCP Tool |
| --- | --- | --- |
| 载体 | 文档和附属文件 | 进程 / HTTP 服务 |
| 作用 | 指导步骤与输出格式 | 真正读写外部系统 |
| 权限 | 没有。读到技能不等于获得删除权 | 必须在 Server 鉴权 |
| 本周的例子 | 「写工作报告时按完成/未完成/阻塞三段」 | `list_todos`、`complete_todo` |

一个常见的错误是把 SQL 写进 Skill，让模型自己连数据库。那会同时破坏权限和注入防护。Skill 只描述何时调用哪个工具、结果如何组织。

A2A（Agent-to-Agent）是另一套代理之间协作的协议。本周知道它的目标是「跨应用把任务交给另一个 Agent」即可，不实现，也不要把它和 MCP 混成一个缩写。

## 发现工具

MCP Client 连接后 `list_tools`，把名字、描述和输入 Schema 交给模型。这和第 7 周手写 `TOOLS` 列表是同一消费方式，来源换成了 Server。

治理规则放在你的进程里，不放在模型里：

| 级别 | 工具 | Agent 能否直接调用 |
| --- | --- | --- |
| 读 | `list_todos`、`list_events` | 能。仍受 Server 的用户隔离限制 |
| 写 | `add_todo`、`update_todo` | 能。参数要校验 |
| 高风险 | `delete_todo`、`send_report` | 不能直接执行。图走到确认节点，人同意后由后端再调一次，并带上 Server 要求的 `confirm=true` |

白名单用代码里的集合表示。Server 新暴露了一个工具，Agent 不会自动获得它，直到你把它放进某个级别。默认拒绝。

```python
READ = {"list_todos", "list_events"}
WRITE = {"add_todo", "update_todo", "complete_todo"}
DANGEROUS = {"delete_todo", "send_report"}

def classify(name: str) -> str:
    if name in READ:
        return "read"
    if name in WRITE:
        return "write"
    if name in DANGEROUS:
        return "danger"
    return "deny"
```

`deny` 的工具即使模型点名也不调用。日志记「模型请求了未授权工具」。

## 接进第 9 周的图

节点 `tool` 的内部从「本地函数」换成「MCP Client 调用」。状态里增加：

```python
pending_action: dict | None  # {name, args, reason}
decision: str | None         # None / approved / rejected
```

路由：

- 分类为 read 或 write：执行，结果写回消息
- 分类为 danger：把提议写入 `pending_action`，`interrupt` 给出人和可读的说明（将要删除的标题，而不是只给一个 uuid）
- 恢复后 `decision=approved`：后端调用 MCP，参数由你构造，其中 `confirm=True` 由代码写入，不由模型消息决定
- `rejected`：把「用户拒绝」作为观察结果送回，让模型改口，禁止它换一个名字再调删除

日历用一个进程内假 Server：`list_events(day) -> list[{title, start}]`。接口形状按 MCP 来，数据写死在测试夹具里。不要为了本周注册真正的日历厂商。

## 工作报告

工具都返回之后，报告节点按 Skill 的三段结构生成：

1. 今日完成（来自已完成待办）
2. 未完成（来自未完成待办）
3. 日程（来自日历）

Skill 文件放在仓库 `skills/daily-report/SKILL.md`，节点在调用模型前把正文放进系统提示。报告里的每一条必须能在工具结果中找到原文。没有日程就写「没有日程」，不要编会议。

`send_report` 即使只是「模拟发送」，也归入高风险：它代表对外副作用。未确认不得写入 `sent_reports` 表。

## 审计

沿用第 14 周的审计表，补上这些列：`thread_id`、`approved_by`（用户 id）、`approved_at`。高风险调用没有 `approved_by` 就视为缺陷。读操作也记，但可以采样；练手项目数据量小，全部记录更方便你讲故事。

记录参数和结果摘要，不记录完整的报告正文如果其中复制了私密待办——摘要用条数和 id 列表。你要能在面试时打开一张表讲出「谁在什么时候确认了删除」。

## 实战场景

用对话完成，而不是只点 REST 按钮：

1. 「我今天有什么待办？」→ `list_todos`
2. 「加一条：写周报」→ `add_todo`
3. 「根据待办和日历写今日报告」→ 多个读工具 + 报告节点
4. 「把第一条删了」→ 图暂停，界面出现标题；拒绝后数据库条数不变
5. 再次删除并同意 → Server 收到 `confirm=true`，审计表有批准人

## 验收

- 能用一段话讲清 Skill 指导步骤、Tool 执行动作、Server 决定权限
- Agent 选择了 MCP 工具并完成待办查询和新增
- 未在白名单中的工具不会被调用
- 删除和发送在拒绝时没有副作用，同意时审计完整
- 日历即使是假数据，也是通过 MCP 工具返回的，不是模型提示词里写死的三场会议

## 自测

1. 模型在参数里写 `confirm: true`，确认节点却还没走，执行器应不应该照单全收？
2. Skill 文件里写了数据库连接串，会出什么问题？
3. 默认允许「Server 列出的所有工具」，白名单还有意义吗？

参考答案：

1. 不应该。`confirm` 只能由你的确认节点在人同意后写入。模型传入的同名字段要丢掉。
2. 技能文本会出现在提示词里，连接串进入模型和日志。技能不是配置文件。
3. 没有。任何一次 Server 升级都可能新赠一个危险工具，Agent 会立刻看见它。白名单是你显式接受风险的清单。
