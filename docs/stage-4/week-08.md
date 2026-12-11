---
title: 第 8 周 · Agent 基础
description: 用有上限的 ReAct 循环做订单分析，分清聊天机器人和会决定下一步的 Agent。
---

# 第 8 周：Agent 基础概念

**阶段目标：** 从「一次工具调用」走到「模型可以决定下一步，直到回答完成或被你强制停止」。本周仍不引入 LangGraph。你要先把循环的停止条件写在自己的代码里，第 9 周再把同一张流程图搬进图。

主线框架是 LangGraph。不要同时把 AutoGen、CrewAI 或自研编排学到能写项目的深度。

## 聊天、链、Agent

| | 控制流在谁手里 | 典型形态 |
| --- | --- | --- |
| 普通聊天 | 你。一次请求，一次回复 | 第 6 周 |
| LLM Chain | 你。步骤顺序写死：先抽取再回答 | A 的输出是 B 的输入，没有选择 |
| Agent | 模型在你给的工具集合里选择下一步，你负责执行和叫停 | 循环 |

链适合步骤已知的流水线，例如「分类 → 按类别选模板 → 生成」。Agent 适合步骤取决于中间结果的任务：「要不要查订单，取决于这句话是不是在问订单；查完如果金额异常，再查支付记录」。

Agent 的代价是延迟、费用和不确定性都更高。能写成链就不要写成 Agent。本周的订单分析故意做成 Agent，是为了练习停止条件，不是因为这个需求不能写成表单。

## 循环里的四件事

一次循环通常被叫作 ReAct：模型先给出当前判断（Reasoning），再采取一个动作（Acting），你把观察结果（Observation）送回去。落到接口上，推理文字可能在 `content` 里，动作就是 `tool_calls`。有的模型会把推理藏在内部字段。你不要依赖「一定有一段思维链可以展示给用户」。该展示的是工具名、参数和结果摘要。

可以记四个词：

- **Planning：** 任务还要拆几步。本周允许它留在模型脑子里，第 10 周再把计划写成状态。
- **Tool Calling：** 第 7 周的提议。
- **Observation：** 工具的返回文本或错误文本。
- **Reflection：** 让模型检查上一轮结果是否足够。它能发现漏查，也会无限自我怀疑。本周不单做反思环节，只要求最终回答必须引用工具返回里的字段，而不是另编一个金额。

## 停止条件

下面几条都要写进代码，缺一条就不算本周通过：

| 条件 | 实现 |
| --- | --- |
| 模型不再请求工具 | 返回助手文本，结束 |
| 达到最大轮数 | 例如 6 轮。返回「未能在限定步骤内完成」 |
| 达到墙钟超时 | 例如 20 秒。循环每轮开始时检查 |
| 同一工具、同一参数重复出现 | 记入集合，第二次直接结束并说明重复调用 |
| 工具连续失败 | 例如连续 2 次。停止，避免用错误结果继续推理 |

无限循环通常不是模型「想很多」，而是你把工具错误当成空字符串，模型就再试一次同样的调用。

## 实战：订单分析 Agent

用户问题进入后：

1. 判断是否需要查询订单。不需要就直接回答，例如「你能做什么」。
2. 需要则调用 `query_order` 或 `query_orders_by_status`。工具仍遵守第 7 周的用户隔离。
3. 根据工具返回的金额、状态、时间做分析。分析规则写在系统提示里，例如「待支付超过 30 分钟则提醒」。日期比较放在 Python 里更可靠：与其让模型算天数，不如工具直接返回 `age_minutes`。
4. 生成自然语言答复，答复中的订单号和金额必须来自工具 JSON。
5. 记录每一步的输入摘要、输出摘要和耗时。

系统提示里写清：不得编造订单；工具说不存在就告诉用户不存在；不要为了「分析得完整」重复查询。

```python
@dataclass
class StepLog:
    name: str
    elapsed_ms: int
    detail: str

def run_agent(question: str, ctx: ToolContext) -> tuple[str, list[StepLog]]:
    logs: list[StepLog] = []
    seen: set[tuple[str, str]] = set()
    started = time.perf_counter()
    messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": question}]
    failures = 0
    for step in range(6):
        if time.perf_counter() - started > 20:
            return "执行超时", logs
        response = call_model(messages)  # 同步或异步都行，但要有超时
        message = response.choices[0].message
        if not message.tool_calls:
            return message.content or "模型没有给出回答", logs
        messages.append(dump_assistant(message))
        for call in message.tool_calls:
            key = (call.function.name, call.function.arguments or "")
            if key in seen:
                return "检测到重复的工具调用，已停止", logs
            seen.add(key)
            t0 = time.perf_counter()
            result = execute(call.function.name, json.loads(call.function.arguments or "{}"), ctx)
            logs.append(StepLog(call.function.name, int((time.perf_counter() - t0) * 1000), result[:500]))
            if result.startswith("工具执行失败"):
                failures += 1
            messages.append({"role": "tool", "tool_call_id": call.id, "content": result})
        if failures >= 2:
            return "工具连续失败，已停止", logs
    return "已达到最大步骤", logs
```

`call_model` 用第 6 周的客户端。温度保持 0。

## 你要准备的检查用例

| 输入 | 期望 |
| --- | --- |
| 「你好」 | 零次工具调用 |
| 「看看订单 A10086」 | 一次查询，回答里的金额与假数据一致 |
| 工具恒定返回失败 | 不超过 2 次失败调用后停止 |
| 把最大轮数改成 1 且问题需要工具 | 得到「达到最大步骤」或一轮后的明确结果，而不是挂住 |

假数据放在测试夹具里，不调用真实模型的测试覆盖执行器和停止条件。另有一个手动脚本走真实模型。

## 验收

- 能说明 Agent 和「一次聊天 + 你写死的 if」差在谁选择下一步
- 能指出本周代码里每一个停止条件的位置
- 工具失败不会变成无限循环
- 日志能还原每一步的名字、耗时和结果摘要
- 回答中的金额可以指回某一次工具返回

## 自测

1. 反思步骤为什么可能增加费用却不增加正确性？
2. 最大轮数和重复调用检测分别挡住哪一种失控？
3. 为什么年龄、超时分钟数这类计算放在 Python，而不是放在提示词里让模型口算？

参考答案：

1. 每一轮反思都是一次模型调用。若没有外部标准，模型只是在用另一种说法重复上一轮，你却为它付费。
2. 最大轮数挡住「一直换工具、一直有进展假象」。重复检测挡住「同一调用原地打转」。
3. 模型的算术和日期差不稳定。确定的计算做成工具返回值，模型只负责解释。
