---
title: 第 9 周 · LangGraph
description: 用 State、Node、条件边和 Checkpointer 把订单 Agent 写成可恢复的图。
---

# 第 9 周：LangGraph 核心机制

**本周结束时：** 你能独立写一个 `StateGraph`：状态有类型，节点职责单一，条件边决定去工具还是去结束，checkpoint 能在中断后继续。

LangGraph 的 API 仍在演进。下面的名字（`StateGraph`、`START`、`END`、`compile`、checkpointer、`interrupt`）是当前文档里的核心概念。函数参数以你安装的版本文档为准。

## 六个词

| 词 | 是什么 | 不是什么 |
| --- | --- | --- |
| State | 一张在节点之间传递的数据。每个节点返回要更新的字段 | 不是全局变量 |
| Node | 一个函数：读状态，做一件事，返回部分更新 | 不是「一个 Agent 类」 |
| Edge | 固定的下一站 | |
| Conditional Edge | 用状态做判断，选择下一站 | 判断函数本身不要调用模型 |
| Graph | 节点和边编译后的应用。`invoke` / `stream` 执行它 | |
| Checkpointer | 按线程把每一步状态存下来 | 不是聊天记录 UI |

Thread 是一次对话或一次任务的隔离键。同一用户的两个任务用两个 `thread_id`。Checkpoint 存在这个线程上，所以恢复时必须使用原来的 id。

Interrupt 把执行暂停在某个点，把线程状态留在 checkpointer 里。Resume 用同一个 `thread_id` 把人的决定送回去继续跑。本周先做「进程内暂停再恢复」。人工审批的产品形态放到第 10 周。

## 状态要小，要可序列化

Checkpointer 需要把状态存下来。状态里放消息、当前任务、工具结果、是否完成。不要放数据库连接、HTTP 客户端、锁。

```python
import operator
from typing import Annotated, Literal, TypedDict

class AgentState(TypedDict):
    question: str
    notes: Annotated[list[str], operator.add]
    tool_result: str | None
    need_tool: bool
    answer: str
    steps: int
```

`Annotated[list[str], operator.add]` 的意思是：节点返回的 `notes` 会追加到旧列表，而不是整个替换。这是 LangGraph 的 reducer。普通字段默认覆盖。选错会导致轨迹被最后一步清空，或列表无限嵌套。每个字段只选一种语义，写在类型旁边。

`steps` 用来做循环上限，节点每进入一次分析就加一。不要依赖「图看起来没有环所以是安全的」。你的图里有环。

## 节点

对照第 8 周的订单分析，拆成四个函数：

```text
用户提交任务
    ↓
analyze        读问题，决定 need_tool；steps + 1
    ↓
route          条件边，不是节点
    ├── 不需要工具 → answer
    └── 需要工具 → tool
                     ↓
                  record     把结果写入 tool_result 和 notes
                     ↓
                  route_done
                     ├── 未完成且 steps < 6 → analyze
                     └── 已完成或步数用尽 → answer
```

`analyze` 可以调用模型，但只问一个问题：还要不要工具、要的话参数是什么。`tool` 节点只执行第 7 周的执行器，不调用模型。`answer` 节点只生成最终文本。这样某个节点失败时，你知道是模型、工具还是总结出了问题。

条件边是纯函数：

```python
def route(state: AgentState) -> Literal["tool", "answer"]:
    if state["steps"] >= 6:
        return "answer"
    return "tool" if state["need_tool"] else "answer"
```

## 编译与检查点

```python
from langgraph.graph import StateGraph, START, END
from langgraph.checkpoint.memory import MemorySaver

builder = StateGraph(AgentState)
builder.add_node("analyze", analyze)
builder.add_node("tool", tool)
builder.add_node("record", record)
builder.add_node("answer", answer)
builder.add_edge(START, "analyze")
builder.add_conditional_edges("analyze", route, {"tool": "tool", "answer": "answer"})
builder.add_edge("tool", "record")
builder.add_conditional_edges("record", route_done, {"analyze": "analyze", "answer": "answer"})
builder.add_edge("answer", END)

graph = builder.compile(checkpointer=MemorySaver())
config = {"configurable": {"thread_id": "order-42"}}
result = graph.invoke(initial_state, config)
```

`MemorySaver` 存在进程内存里，用来把机制跑通。重启进程就没了。确认测试能恢复之后，再换成 SQLite 或 Postgres 的 checkpointer。驱动和类名以当前 `langgraph-checkpoint-*` 包为准。生产不要停在 `MemorySaver`。

恢复的验收方法：在 `tool` 节点里，当订单号为特定测试值时调用框架提供的 `interrupt()`，返回一个需要人补充的问题。第一次 `invoke` 会停住。你用同一个 `thread_id` 发送恢复命令（当前版本是 `Command(resume=...)`），图从中断处继续，并且 `notes` 里仍有中断前的记录。若恢复后笔记丢了，说明状态没进 checkpointer，或你用了新的 `thread_id`。

## 调试

- 用 `stream` 按节点看更新，不要只看最终 `answer`。
- 每个节点入口打日志：`thread_id`、节点名、`steps`。
- 失败时先看上一个节点写下的状态，再看这个节点的代码。多数「模型胡说」其实是 `tool_result` 字段名和提示词对不上。
- 给 `analyze` 和 `route` 写不调用模型的测试：手动构造 `AgentState`，断言下一跳。模型测试与图测试分开。

## 工作流级测试

至少四条，全部不依赖外网模型（`analyze` 在测试里替换成假函数）：

| 用例 | 断言 |
| --- | --- |
| `need_tool=False` | 不进入 `tool`，直接有 `answer` |
| 工具返回结果且标记完成 | `answer` 能读到 `tool_result` |
| 永远不完成 | `steps` 到 6 后仍会走到 `answer`，且答案说明未完成 |
| 中断后用同一 thread 恢复 | `notes` 保留中断前的内容 |

假节点通过依赖注入或编译前替换函数实现。不要为了测试去 patch 字符串形式的节点名而把图测得无法重构。

## 验收

- 能独立写出上面这张图，而不是从聊天记录里复制后说不清边
- 能指出某个字段是覆盖还是追加
- 能实现条件分支和回到 `analyze` 的环，并且环有上限
- 能用同一个 `thread_id` 恢复中断
- 能故意让 `tool` 抛错，并指出失败发生在该节点而不是「Agent 不行」

## 自测

1. 条件边里为什么不要调用模型？
2. `MemorySaver` 通过了恢复测试，为什么仍不能当生产存储？
3. 两个用户共用一个 `thread_id` 会怎样？

参考答案：

1. 边负责可预测的路由。模型调用放进节点，才有超时、日志和测试替身。
2. 它不跨进程，也不跨副本。服务一重启，所有进行中的任务状态都消失。
3. 后写的状态覆盖或混进同一条检查点序列，一个人会看到另一个人的工具结果。`thread_id` 必须不可猜测，并在你的业务层绑定到用户。
