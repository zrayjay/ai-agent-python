---
title: 第 6 周 · 模型调用与对话
description: 用同一套 OpenAI 兼容客户端切换模型，完成流式输出、多轮对话和用量记录。
---

# 第 6 周：LLM API 与对话应用

**阶段目标：** 把模型调用做成工程，而不是在脚本里写死一把密钥。本周不做 Agent。模型每回合只回答一次，工具调用放到第 7 周。

## 先建立三个不变量

1. **密钥只存在环境变量或本机密钥存储里。** 仓库里只有 `.env.example`。日志、异常信息、前端仓库都不出现密钥。
2. **模型是配置，不是代码分支森林。** DeepSeek、通义千问、GLM、OpenAI 只要提供兼容 `/chat/completions` 的接口，就用同一个 SDK，换 `base_url`、`api_key` 和模型名。
3. **每一次调用都有超时、有限次重试和记录。** 记录模型名、耗时、以及服务商返回的 Token 用量。服务商没返回用量时记 `null`，不要自己估算后当成账单。

```python
from dataclasses import dataclass

@dataclass(frozen=True, slots=True)
class ModelProfile:
    name: str
    base_url: str
    api_key_env: str
    model: str
```

配置文件或环境变量列出 `deepseek`、`qwen` 等剖面。请求体只接收剖面名字，不接收用户传来的任意 `base_url`。允许调用方指定基地址，等于允许把密钥送到任意主机。

## 消息与参数

一次对话请求的消息是有角色的列表：

| 角色 | 作用 |
| --- | --- |
| `system` | 规定助手的边界和输出习惯。放规则，不放用户隐私长文 |
| `user` | 用户这一轮的输入 |
| `assistant` | 模型此前的回复。多轮对话时由你从数据库取出再送回去 |

模型不会记住上一次 HTTP 请求。多轮是你把历史消息再次提交。历史越长，输入 Token 越多，也越容易撑满上下文窗口。

上下文窗口是模型一次能处理的 Token 上限，输入和输出共享这扇窗。Token 是计费和长度的单位，不等同于一个汉字或一个英文单词。中文通常一个字对应一个到两个 Token，以服务商的 tokenizer 为准。你要在产品里做的是：历史太长时截断或摘要，并在记录里留下用了多少 Token。

常用生成参数：

| 参数 | 工程含义 |
| --- | --- |
| `temperature` | 越高越发散。抽取和工具参数用低温度，甚至 0 |
| `max_tokens` | 限制这一次输出的上限，用来控制成本和跑飞的长回复 |
| 超时 | 客户端超时应该短于你的网关超时，失败要可见 |

结构化输出是指让模型按 JSON Schema 返回，而不是让你从一段散文里用正则抠字段。支持该能力的服务用官方参数（例如响应格式 JSON Schema）。不支持时，在系统提示里给出示例，并在后端用 Pydantic 再校验一次。校验失败就当这次调用失败，不要把半截 JSON 写进业务表。

## 调用与流式输出

```python
import os
from openai import AsyncOpenAI

def client_for(profile: ModelProfile) -> AsyncOpenAI:
    return AsyncOpenAI(
        api_key=os.environ[profile.api_key_env],
        base_url=profile.base_url,
        timeout=30.0,
        max_retries=0,
    )
```

SDK 自带的重试先关掉，重试策略由你按状态码控制，避免和业务重试叠乘。对 429 和 5xx 做有限次退避；对 401 立刻失败，因为重试不会把密钥变正确。

流式输出用 SSE，让 Vue 边收边渲染。FastAPI：

```python
from fastapi.responses import StreamingResponse

@router.post("/chat")
async def chat(body: ChatRequest, user_id: int = Depends(get_current_user_id)):
    async def events():
        started = time.perf_counter()
        try:
            stream = await client.chat.completions.create(
                model=profile.model,
                messages=messages,
                stream=True,
                stream_options={"include_usage": True},
            )
            async for chunk in stream:
                choice = chunk.choices[0] if chunk.choices else None
                delta = choice.delta.content if choice and choice.delta else None
                if delta:
                    yield f"data: {json.dumps({'delta': delta}, ensure_ascii=False)}\n\n"
                if chunk.usage:
                    await usage_repo.save(chunk.usage, time.perf_counter() - started)
        except APITimeoutError:
            yield f"data: {json.dumps({'error': '模型超时'})}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(events(), media_type="text/event-stream")
```

不同兼容服务对 `stream_options` 的支持不一致。不支持时，用量字段留空，仍然记录耗时和模型名。在笔记里写明你用的服务商是否返回了 usage，这是面试里「我如何记录成本」的诚实版本。

SSE 的每一行以 `data: ` 开头，事件之间空一行。前端用 `fetch` 读流，不要假设所有浏览器环境都能用只支持 GET 的 `EventSource` 带上 Authorization 头。`fetch` 加上 Bearer 更适合带登录态的 POST。

Vue 侧只做三件事：提交选中的剖面和会话 id、把增量追加到当前消息、在 `[DONE]` 或 `error` 时结束等待状态。界面不要保存 API Key。

## 持久化

至少两张表：

| 表 | 字段 |
| --- | --- |
| conversations | id、user_id、title、model_profile、created_at |
| messages | id、conversation_id、role、content、created_at |
| model_calls | id、conversation_id、model、latency_ms、prompt_tokens、completion_tokens、status、error_code |

`model_calls` 可以和消息分开。一次用户消息可能对应一次失败和一次成功，用量挂在调用上，不挂在气泡上。

历史消息按 `created_at` 取出最近 N 条送给模型。N 先固定为 20 条，超过的丢弃最旧的用户/助手消息，系统提示保留。这是粗策略，足够本周使用。

## 失败行为

| 情况 | 行为 |
| --- | --- |
| 超时 | 对用户显示可重试；`model_calls.status = timeout` |
| 429 | 退避后重试最多 2 次，仍失败则提示稍后再试 |
| 401 / 403 | 不重试；日志只记剖面名字，不记密钥 |
| 模型返回空内容 | 记为失败，不写入一条空的助手消息 |
| 用户连点两次 | 前端禁按钮只是体验。后端可以用会话级的「进行中」标记拒绝重叠请求 |

## 实战范围

- 至少配置两个剖面，界面或请求参数能切换。没有两个供应商的密钥时，第二个剖面可以用同一供应商的另一个模型名，但代码路径必须仍是「按剖面取 base_url」，而不是 `if model == "x"`。
- SSE 流式输出
- 多轮对话从数据库重建
- 记录模型、耗时、Token（没有就记空）
- 处理超时、限流和 401
- Vue 3 聊天页：会话列表、消息列表、流式气泡、错误提示

## 验收

- 能独立完成一次非流式调用和一次流式调用
- 能解释 Token 和上下文窗口如何同时影响费用和「模型还能不能看见开头的系统提示」
- 能切换模型配置，密钥不在仓库和前端
- 能在数据库里指出某一次调用的耗时和用量
- 拔掉网线或把超时改成 0.01 秒时，接口给出明确错误，进程不挂死

## 自测

1. 为什么不能只把上一轮的用户输入发给模型，却指望它记得助手刚才的回答？
2. 流式连接已经开始之后，HTTP 状态码还能改成 500 吗？
3. 用户传入 `base_url` 有什么风险？

参考答案：

1. 每次请求对模型都是新的。助手上一轮的话在你的数据库里，不在模型里。
2. 响应头已经发出。错误只能作为 SSE 事件传到前端，所以要设计 `error` 事件，不能只依赖状态码。
3. 你的服务会拿着密钥去请求攻击者指定的地址，密钥可能被收走。基地址只能来自服务端配置。
