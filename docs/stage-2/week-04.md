---
title: 第 4 周 · FastAPI
description: 用路由、Pydantic、Depends 和测试客户端写一个带 JWT 的用户 API，并对照 NestJS。
---

# 第 4 周：FastAPI

**阶段目标：** 掌握 AI 服务常用的 Python Web 写法。后端概念你已经有了，本周练的是它们在 FastAPI 里的位置。

## 概念对照

| FastAPI | NestJS 里你已经有的东西 |
| --- | --- |
| `APIRouter` | Controller，或按领域拆开的路由模块 |
| 函数参数 | `@Body()`、`@Query()`、`@Param()` |
| Pydantic 模型 | DTO + `class-validator` |
| `Depends` | 构造函数注入。差别是按「请求」声明依赖，而不是按类的构造函数 |
| Middleware | Middleware |
| 异常处理器 | Exception Filter 的一部分职责 |
| 自动 OpenAPI | Swagger |

FastAPI 的一个路由就是一个函数。依赖通过参数默认值 `Depends(...)` 声明，框架在调用函数前把依赖准备好。

## 项目骨架

```bash
uv init ai-user-api
cd ai-user-api
uv python pin 3.12
uv add "fastapi[standard]" "pyjwt[crypto]" pwdlib
uv add --dev pytest
```

`fastapi[standard]` 会带上 Uvicorn 和常用组件。若你锁定的版本没有这个 extra，就显式安装 `fastapi` 和 `uvicorn`。

```text
ai-user-api/
├── app/
│   ├── main.py
│   ├── api/routes/auth.py
│   ├── api/routes/users.py
│   ├── core/security.py
│   ├── core/errors.py
│   ├── schemas/user.py
│   └── services/user_store.py
└── tests/test_auth.py
```

`app/main.py`：

```python
from fastapi import FastAPI
from app.api.routes.auth import router as auth_router
from app.api.routes.users import router as users_router
from app.core.errors import install_error_handlers

app = FastAPI(title="AI User API")
install_error_handlers(app)
app.include_router(auth_router, prefix="/auth", tags=["auth"])
app.include_router(users_router, prefix="/users", tags=["users"])
```

启动：

```bash
uv run fastapi dev app/main.py
```

打开 `/docs` 就是 OpenAPI UI。路由函数的参数和返回模型会自动出现在文档里，所以类型不要写 `dict` 凑合。

## Pydantic 校验

Pydantic v2 是运行时校验，补上 Python 标注「只给人看」的缺口。

```python
from pydantic import BaseModel, EmailStr, Field

class UserCreate(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)

class UserPublic(BaseModel):
    id: int
    name: str
    email: EmailStr
```

`EmailStr` 需要额外安装 `email-validator`（`fastapi[standard]` 或 Pydantic 的 email extra 通常会带上它）。校验失败时 FastAPI 返回 422，身体里有字段路径。这是客户端错误，不要包成 500。

响应模型用 `response_model=UserPublic`，避免把密码哈希随手返回。请求模型和响应模型分开，和你拆 `CreateUserDto` / `UserResponseDto` 一样。

## 内存用户库与密码

第 5 周再换 PostgreSQL。本周用一个模块级仓库把接口形状定下来，并且把仓库放进 `Depends`，而不是在路由里 `UserStore()`。

```python
from pwdlib import PasswordHash

password_hash = PasswordHash.recommended()

class UserStore:
    def __init__(self) -> None:
        self._users: dict[str, dict] = {}
        self._seq = 0

    def create(self, name: str, email: str, password: str) -> dict:
        if email in self._users:
            raise DuplicateEmail(email)
        self._seq += 1
        record = {
            "id": self._seq,
            "name": name,
            "email": email,
            "password_hash": password_hash.hash(password),
        }
        self._users[email] = record
        return record

    def verify(self, email: str, password: str) -> dict | None:
        record = self._users.get(email)
        if record is None or not password_hash.verify(password, record["password_hash"]):
            return None
        return record
```

`PasswordHash.recommended()` 使用当前推荐的口令哈希算法。不要自己用 SHA256 加盐冒充口令哈希，那对撞库的成本不够。

模块里放一个 `store = UserStore()`，再用函数暴露给依赖系统：

```python
def get_store() -> UserStore:
    return store
```

测试时用 `app.dependency_overrides[get_store] = lambda: fresh_store` 换掉它。这就是 FastAPI 的「替换注入」，对应测试里替换 Nest provider。

## JWT

密钥来自环境变量 `JWT_SECRET`，至少 32 字节随机串。令牌只放 `sub`（用户 id）和 `exp`。不要把角色以外的敏感资料塞进一个无法随时作废的令牌里。本周可以先不放角色。

```python
import os
from datetime import datetime, timedelta, timezone
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

bearer = HTTPBearer(auto_error=False)

def create_token(user_id: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": str(user_id), "exp": now + timedelta(hours=2)}
    return jwt.encode(payload, os.environ["JWT_SECRET"], algorithm="HS256")

def get_current_user_id(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
) -> int:
    if credentials is None:
        raise HTTPException(status_code=401, detail="未登录")
    try:
        payload = jwt.decode(credentials.credentials, os.environ["JWT_SECRET"], algorithms=["HS256"])
        return int(payload["sub"])
    except jwt.PyJWTError as error:
        raise HTTPException(status_code=401, detail="令牌无效") from error
```

登录失败统一返回 401 和「邮箱或密码错误」，不要透露邮箱是否存在。

路由：

```python
@router.post("/register", response_model=UserPublic, status_code=201)
def register(body: UserCreate, store: UserStore = Depends(get_store)) -> dict:
    return store.create(body.name, body.email, body.password)

@router.get("/me", response_model=UserPublic)
def me(user_id: int = Depends(get_current_user_id), store: UserStore = Depends(get_store)) -> dict:
    return store.require(user_id)
```

`def` 路由会在线程池里执行，`async def` 路由跑在事件循环上。本周的内存仓库没有 I/O，用 `def` 即可。一旦函数是 `async def`，里面就不能调用阻塞的数据库驱动。第 5 周会把这条规则变成硬约束。

## 统一异常

业务异常带上 HTTP 状态码，一处转换成响应：

```python
class AppError(Exception):
    def __init__(self, message: str, status_code: int) -> None:
        self.message = message
        self.status_code = status_code

class DuplicateEmail(AppError):
    def __init__(self, email: str) -> None:
        super().__init__("邮箱已注册", 409)

def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(_request, exc: AppError):
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})
```

未捕获的 `Exception` 不要返回栈信息。记录日志，对外 500 和固定文案。422 交给 FastAPI 默认行为。

## 中间件、上传、后台任务

中间件包住整个请求，适合请求 id、耗时日志、CORS。不适合「当前用户是谁」——那依赖解析 Authorization 头，用 `Depends` 更清楚，也能在 OpenAPI 里显示为安全要求。

```python
@app.middleware("http")
async def access_log(request: Request, call_next):
    started = time.perf_counter()
    response = await call_next(request)
    response.headers["X-Elapsed-Ms"] = str(int((time.perf_counter() - started) * 1000))
    return response
```

文件上传用 `UploadFile`。读内容用 `await file.read()`，并限制大小。本周加一个 `POST /users/me/avatar` 即可，文件先写到本地 `uploads/`，目录放进 `.gitignore`。

`BackgroundTasks` 适合「响应发出后顺便做的短小工作」，例如写一条审计日志。它跑在同一进程里，进程退出任务就没了，没有重试。发邮件、跑 Agent、解析大文档都不要放这里。那是第 17 周队列的职责。

## 测试

```python
from fastapi.testclient import TestClient
from app.main import app

def test_register_and_me(monkeypatch) -> None:
    monkeypatch.setenv("JWT_SECRET", "test-secret-test-secret-test-secret")
    client = TestClient(app)
    created = client.post("/auth/register", json={
        "name": "Ada",
        "email": "ada@example.com",
        "password": "correct-horse",
    })
    assert created.status_code == 201
    token = client.post("/auth/login", json={"email": "ada@example.com", "password": "correct-horse"}).json()["access_token"]
    me = client.get("/users/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert "password" not in me.text
```

再补三条：重复邮箱 409、错误密码 401、缺令牌访问 `/users/me` 得到 401。`TestClient` 会触发应用的启动和依赖，不必单独起 Uvicorn。

如果存储是进程内单例，测试之间要清空，或者每个测试 override 一个新的 `UserStore`。第二种更干净。

## 验收

- 能从空目录创建 FastAPI 项目并打开 `/docs`
- 用户注册、登录、获取当前用户、更新姓名可以工作
- 非法邮箱、过短密码得到 422，身体里能看出是哪个字段
- 业务冲突走统一的 `AppError`，不是散落的 `HTTPException` 加一堆 500
- 密码不以明文或哈希出现在响应和日志里
- `uv run pytest` 覆盖注册成功、重复邮箱、登录失败、受保护路由

## 自测

1. 中间件和 `Depends` 都能碰到请求，为什么鉴权放在 `Depends`？
2. 路由写成 `async def` 之后，里面调用了同步的 `time.sleep`，会发生什么？
3. 为什么 `BackgroundTasks` 不能用来跑一份 200 页 PDF 的解析？

参考答案：

1. `Depends` 可以复用在单个路由上，能把安全方案写进 OpenAPI，测试能按依赖替换。中间件默认包住全部路径，包括登录和健康检查。
2. 它会堵住事件循环，同一进程里的其他请求在这期间无法被处理。
3. 任务绑在当前进程的生命周期上，没有持久化和重试。进程一重启，解析进度就丢了。
