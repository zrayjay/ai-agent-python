---
title: 第 7 周 · 工具调用
description: 分清模型提议和后端执行，完成工具选择、参数校验、回传和权限拒绝。
---

# 第 7 周：Function Calling / Tool Calling

**本周结束时：** 你能走完这条链路——模型选择工具，后端校验并执行，结果回到模型，模型组织最终回答。模型不能绕过后端去碰业务数据。

## 机制

工具调用不是模型在你的服务器里执行 Python。模型只生成一份结构化提议：工具名和参数 JSON。谁执行、用谁的权限、失败了怎么办，全部由你的进程决定。

```text
用户：我的 10086 订单付了多少？
    → 模型返回 tool_call：query_order(order_no="10086")
        → 后端用当前登录用户的 id 查询，忽略模型如果自作主张传来的 user_id
            → 把工具结果作为 role=tool 的消息送回模型
                → 模型写出自然语言回答
```

若在你的代码里 `eval` 模型返回的字符串，或让模型直接给 SQL，这条边界就没了。本周的工具是普通 Python 函数，参数由 Pydantic 校验。

## Schema

每个工具有名字、给人读的描述、参数模型。描述写「什么时候用」，参数写「每个字段的单位和约束」。模型靠这些文字做选择，写得含糊它就会选错。

```python
class QueryOrderArgs(BaseModel):
    order_no: str = Field(description="业务订单号，不是数据库自增 id", min_length=4, max_length=32)

class CalcArgs(BaseModel):
    amount_cents: int = Field(ge=0, description="金额，单位为分")
    rate_bps: int = Field(ge=0, le=10000, description="费率，基点。100 表示 1%")

TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "query_order",
            "description": "查询当前登录用户自己的订单。无法查询他人订单。",
            "parameters": QueryOrderArgs.model_json_schema(),
        },
    },
]
```

Pydantic 的 `model_json_schema()` 就是要交给模型的参数 Schema。执行前再用 `QueryOrderArgs.model_validate(raw_args)` 校验一次。模型经常少字段、传字符串数字或编造额外字段。校验失败时，不要抛到 HTTP 500；把错误文本作为工具结果送回模型，让它有机会更正提问。同时记一条失败日志。

## 执行器

```python
async def execute(name: str, raw_args: dict, ctx: ToolContext) -> str:
    if name not in ALLOWED:
        return "工具不存在或未授权"
    try:
        if name == "query_order":
            args = QueryOrderArgs.model_validate(raw_args)
            order = await ctx.orders.get_own(ctx.user_id, args.order_no)
            if order is None:
                return "没有找到该订单"
            return order.model_dump_json()
        if name == "calc_fee":
            args = CalcArgs.model_validate(raw_args)
            fee = args.amount_cents * args.rate_bps // 10000
            return json.dumps({"fee_cents": fee})
    except ValidationError as error:
        return f"参数不合法: {error.errors()}"
    except ToolFailure as error:
        return f"工具执行失败: {error}"
```

`ToolContext` 里放当前用户 id、请求 id、以及你允许触达的服务。工具函数的签名不要接收「任意数据库 Session + 任意用户 id」。`query_order` 内部固定调用 `get_own(current_user_id, order_no)`。

如果模型在参数里加了 `user_id`，Schema 使用 Pydantic 默认的忽略额外字段或显式 `extra="forbid"`。无论哪种，查询条件都来自 `ctx.user_id`，不来自参数。这是本周最重要的一行代码。

## 循环，但还不是 Agent 框架

本周用一个有上限的循环把协议走完，先不引入 LangGraph。上限让你看见第 8 周要解决的问题。

```python
messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": question}]
for _ in range(4):
    response = await client.chat.completions.create(
        model=profile.model,
        messages=messages,
        tools=TOOLS,
        temperature=0,
    )
    message = response.choices[0].message
    if not message.tool_calls:
        return message.content or ""
    messages.append(message.model_dump())
    for call in message.tool_calls:
        payload = json.loads(call.function.arguments or "{}")
        result = await execute(call.function.name, payload, ctx)
        messages.append({
            "role": "tool",
            "tool_call_id": call.id,
            "content": result,
        })
return "工具调用次数已达上限"
```

不同 SDK 版本里，助手消息如何原样塞回 `messages` 可能要改成手写 `tool_calls` 字段。以你安装的 SDK 文档为准，目标是：工具结果必须带上对应的 `tool_call_id`。

温度用 0，减少「同一问题有时选工具、有时直接编订单号」。

## 本周要提供的工具

| 工具 | 行为 | 风险 |
| --- | --- | --- |
| `query_order` | 只查当前用户的订单 | 高。必须带用户隔离 |
| `query_user_profile` | 只查当前用户自己的资料 | 高 |
| `calc_fee` | 纯计算，不碰数据库 | 低 |
| `query_weather` | 调用合规的天气 HTTP API，城市名做参数 | 低。设置超时 |
| `query_business_record` | 查询你业务系统里一项允许自动化读取的数据，同样按当前用户过滤 | 高 |

天气工具没有密钥也可以先返回固定结构的假数据，但函数签名、超时参数和错误回传要按真实 HTTP 来写，第 3 周的 httpx 直接复用。

危险操作本周可以先不做「删除」。在工具描述和执行器里留一个拒绝分支：如果将来出现 `delete_order`，执行器直接返回「该操作需要人工确认」，并且不调用删除。第 10 周和第 15 周会把确认做成真正的中断。现在要先养成「执行器可以拒绝」的习惯。

## 日志

每次工具执行记：请求 id、用户 id、工具名、参数（去掉已经不存在的敏感字段）、是否成功、耗时、错误摘要。订单详情如果包含手机号，日志里打订单号即可，不要把工具的完整返回值写进 info 日志。

## 和直接写 if 的差别

「用户句子里有订单号就查订单」也能做演示。工具调用的价值是：模型负责从自然语言里选工具和填参数，后端负责可校验的执行。验收时要准备三句容易选错的话：

- 「10086 这个数字的百分之一是多少」应走计算，不应走查订单
- 「查一下订单 10086」应走订单
- 「查张三的订单」应拒绝或只在张三就是当前用户时成功

把这三句写成测试夹具。模型输出不稳定，测试可以分层：执行器测试不经过模型，直接喂参数；另外准备一个可选的在线测试，有密钥时才跑选择是否正确。

## 验收

- 能画出「提议 → 校验 → 执行 → 回传 → 最终回答」，并指出哪一步接触数据库
- 工具参数是 Schema，不是一段提示词里的口头约定
- 无效参数、天气接口超时、订单不存在，都会变成工具消息而不是未处理异常
- 用另一个用户的订单号调用时返回找不到。测试要造两条不同 `user_id` 的数据
- 代码里不存在把模型文本拼进 SQL 或 shell 的路径

## 自测

1. 模型返回了正确的工具名和错误的参数类型，数据库会被查到吗？
2. 为什么工具结果要送回模型，而不是由你的模板直接渲染给用户？
3. 循环上限用完仍没有最终文本，应该展示什么？

参考答案：

1. 不会，如果执行器先做 Pydantic 校验。缺了这一步才会用脏参数打到数据库。
2. 本周可以。但模型需要根据结果组织语言、决定是否再查一次。模板渲染适合字段固定的回执，不适合开放问题。两者可以共存：执行器返回结构化 JSON，最终展示仍以经过校验的字段为准，不把模型自由发挥的数字当成金额。
3. 明确告诉用户这次没能完成，并带上请求 id。不要再静默加一次循环。
