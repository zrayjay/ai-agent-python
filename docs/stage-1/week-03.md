---
title: 第 3 周 · 工程化与异步
description: 用 uv、pyproject、asyncio、httpx、logging 和 pytest 把用户管理变成一个可安装、可测试的项目。
---

# 第 3 周：Python 工程化与异步编程

**阶段项目在本周收口。** 第 2 周的用户管理补上虚拟环境、测试和日志；同时另写一个异步 HTTP 小工具，把协程、超时和重试走通。不要把 HTTP 工具嵌进用户管理里凑一个「大项目」。

## 虚拟环境与 uv

系统 Python 是解释器，不是项目的依赖清单。每个项目一个环境，依赖写进文件，别人才能装出同一套库。

安装 [uv](https://docs.astral.sh/uv/) 后，在新目录：

```bash
uv init user-tools
cd user-tools
uv python pin 3.12
uv add httpx
uv add --dev pytest
```

`uv init` 生成 `pyproject.toml`。`uv add` 写入依赖并更新锁文件 `uv.lock`。日常命令用 `uv run`，它会使用项目的 `.venv`：

```bash
uv run python main.py
uv run pytest
```

你仍然可以用标准库 `venv` 和 `pip` 理解底层：`python -m venv .venv` 创建环境，激活后 `pip install` 把包装进这个环境。uv 做的是同一件事，加上锁文件和更快的解析。面试时说得清「环境隔离的是依赖，不是代码」即可。

`.venv/` 不提交。提交 `pyproject.toml` 和 `uv.lock`。

一个可安装的最小配置：

```toml
[project]
name = "user-tools"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = ["httpx>=0.28"]

[dependency-groups]
dev = ["pytest>=8"]

[tool.pytest.ini_options]
pythonpath = ["."]
testpaths = ["tests"]
```

`pythonpath = ["."]` 让测试能 `import services...`，不必先把项目发布到站点包。

## 模块和包

- 一个 `.py` 文件是一个模块。
- 一个带 `__init__.py` 的目录是一个包。Python 3.3 之后没有这个文件也可能被当作命名空间包导入，但应用项目请显式放上，读目录的人能看出它是包。
- `from services.user_service import UserService` 要求解释器能找到顶层的 `services`。`uv run` 在项目根目录执行时可以；测试靠上面的 `pythonpath`。

循环导入（`a` 导入 `b`，`b` 又在模块顶层导入 `a`）说明两个模块的职责缠在一起。把共享的数据类型下沉到 `models.py`。

## 配置与环境变量

密钥和本机路径不要写进代码。标准库够用：

```python
import os
from dataclasses import dataclass

@dataclass(frozen=True, slots=True)
class Settings:
    weather_base_url: str
    request_timeout: float

def load_settings() -> Settings:
    timeout = float(os.environ.get("REQUEST_TIMEOUT", "5"))
    return Settings(
        weather_base_url=os.environ.get("WEATHER_BASE_URL", "https://example.com"),
        request_timeout=timeout,
    )
```

复制一份 `.env.example`，列出变量名和示例值，不放真实密钥。本周可以手动在终端 `export`，不必引入 `python-dotenv`。等第 4 周项目变大，再考虑专门的配置库。

## 日志

用 `logging`，不要用 `print` 充当运行记录。`print` 留在命令行演示。

```python
import logging

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger(__name__)

logger.info("loaded users", extra={"count": len(users)})
```

库代码里只 `getLogger(__name__)`，不要在库里调用 `basicConfig`。配置放在程序入口，否则你的库会替宿主应用决定日志格式。

日志记事件和标识：用户 id、状态码、耗时。不要记邮箱全文、令牌和请求体里的密钥。

## asyncio

协程函数是「可以被暂停的函数」。调用它得到协程对象，并不会执行函数体。要执行，必须在事件循环里 `await`，或用 `asyncio.run` 作为入口。

```python
import asyncio

async def load_one(name: str) -> str:
    await asyncio.sleep(0.1)
    return name

async def main() -> None:
    results = await asyncio.gather(
        load_one("a"),
        load_one("b"),
    )
    print(results)

if __name__ == "__main__":
    asyncio.run(main())
```

和 TypeScript 的对应关系很直接：`async function` 对 `async def`，`await` 对 `await`，`Promise.all` 对 `asyncio.gather`。差别是 Python 的协程不会在创建时自动开始排队，你必须把它交给事件循环。

`asyncio` 只让「等待 I/O」的代码并发。`time.sleep` 会卡住整个线程，事件循环上的其他协程都动不了。等待用 `asyncio.sleep`，HTTP 用支持异步的客户端。CPU 密集计算不会因为加了 `async` 就变快。

## httpx

同步和异步是两套客户端。在 `async def` 里用 `AsyncClient`。

```python
import httpx

async def fetch_json(client: httpx.AsyncClient, url: str) -> dict:
    response = await client.get(url)
    response.raise_for_status()
    return response.json()
```

超时要显式写。httpx 的默认超时在不同版本里并不适合作为你的业务默认值：

```python
timeout = httpx.Timeout(5.0, connect=2.0)
async with httpx.AsyncClient(timeout=timeout) as client:
    data = await fetch_json(client, url)
```

`async with` 会关闭连接池。在循环里反复 `AsyncClient()` 会反复建连，客户端应在一批请求之外创建一次。

## 重试

只重试「再试一次可能成功」的失败：连接错误、超时、429、502、503、504。4xx 里的 400 和 404 重试没有意义。

```python
async def get_with_retry(client: httpx.AsyncClient, url: str, attempts: int = 3) -> httpx.Response:
    delay = 0.2
    for attempt in range(1, attempts + 1):
        try:
            response = await client.get(url)
            if response.status_code in {429, 502, 503, 504} and attempt < attempts:
                await asyncio.sleep(delay)
                delay *= 2
                continue
            return response
        except httpx.TransportError:
            if attempt == attempts:
                raise
            await asyncio.sleep(delay)
            delay *= 2
    raise RuntimeError("unreachable")
```

这是教学用的退避。生产里还要加抖动、上限，以及「这个请求是否允许重试」。会创建订单的 POST 不能因为超时就盲目重试，第 17 周讲幂等时会回到这里。

## pytest

测试文件名 `test_*.py`，测试函数名 `test_*`。断言用 `assert`，不用一堆 `self.assertEqual`。

把第 2 周的服务放进项目，测试使用临时目录，不碰真实的 `data/users.json`：

```python
from pathlib import Path
import pytest
from services.user_service import DuplicateUser, JsonUserStore, UserService

@pytest.fixture
def service(tmp_path: Path) -> UserService:
    return UserService(JsonUserStore(tmp_path / "users.json"))

def test_add_and_search(service: UserService) -> None:
    service.add_user("Ada", "ada@example.com")
    assert len(service.search("ada")) == 1

def test_duplicate(service: UserService) -> None:
    service.add_user("Ada", "ada@example.com")
    with pytest.raises(DuplicateUser):
        service.add_user("Ada", "ada2@example.com")
```

`tmp_path` 是 pytest 提供的临时目录，测试结束会清理。

异步测试本周可以写成「在测试里 `asyncio.run`」，少引入插件：

```python
def test_gather() -> None:
    async def scenario() -> None:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.get("https://httpbin.org/get")
            assert response.status_code == 200
    asyncio.run(scenario())
```

依赖外网的测试会让你在离线时无法验收。HTTP 工具的单测优先用 `httpx.MockTransport` 返回假响应，至少覆盖超时配置被传入、非 200 会抛错这两件事。外网请求留一个手动脚本即可。

```python
def handler(request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, json={"ok": True, "url": str(request.url)})

transport = httpx.MockTransport(handler)
```

## 实战：异步请求工具

```text
user-tools/
├── pyproject.toml
├── settings.py
├── http_client.py
├── main.py
└── tests/
    ├── test_user_service.py
    └── test_http_client.py
```

`http_client.py` 导出一个函数：接收 URL 列表，并发请求，返回每个 URL 的状态或错误信息，单个失败不影响其他 URL。`asyncio.gather(..., return_exceptions=True)` 可以做到这一点。再把每个结果用 `logger` 打出来：URL、耗时、成功或异常类型。耗时用 `time.perf_counter()`。

配置从环境变量读超时秒数。业务 URL 列表由 `main.py` 传入，不要写死在客户端模块里。

用户管理的测试同时迁到这个项目里，沿用第 2 周的目录。阶段结束时，一个仓库里有两块能力：用户 CRUD、异步 HTTP。它们共享工程配置，不共享业务代码。

## 阶段验收

- 能创建并使用项目自己的虚拟环境，说清 `.venv` 为什么不进 Git
- 能指出 `pyproject.toml` 里运行依赖和开发依赖的差别
- 能口头讲清：调用 `async def` 得到的是协程对象，`await` 才会执行到第一个暂停点
- 能用 `httpx.AsyncClient` 并发请求，并设置超时
- `uv run pytest` 能跑过用户服务的成功路径、重名路径，以及 HTTP 客户端的假响应路径
- 日志里没有 `print` 调试残留

## 自测

1. 为什么在异步函数里调用 `time.sleep(5)` 会拖住同一事件循环上的其他请求？
2. `uv.lock` 和把版本写死在 `pyproject.toml` 里，各解决什么问题？
3. 测试为什么要使用 `tmp_path`，而不是指向项目里的 `data/users.json`？

参考答案：

1. `time.sleep` 阻塞当前线程，事件循环跑在这个线程上，没法在这 5 秒里切换到其他协程。
2. `pyproject.toml` 声明允许的版本范围；锁文件记录本次解析出的具体版本，让别人安装到同一棵依赖树。
3. 测试会写入数据。指向真实文件会互相污染，也会把个人数据交进失败现场。
