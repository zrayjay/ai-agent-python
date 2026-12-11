---
title: 第 5 周 · 数据库与缓存
description: 用 SQLAlchemy 2、Alembic、PostgreSQL 和 Redis 替换第 4 周的内存用户库。
---

# 第 5 周：数据库与后端工程

**本周结束时：** 第 4 周的用户 API 改为 PostgreSQL 持久化，有迁移、分页，以及一处说得清理由的 Redis 缓存。

你在 NestJS 里做过表和缓存。本周的新内容是 SQLAlchemy 2 的写法、Session 的边界，以及异步路由里不能混进阻塞驱动。

## 本地数据库

用 Docker 只起数据存储，应用仍在本机用 `uv run` 启动，调试更直接。第 18 周再把应用本身放进 Compose。

```yaml
services:
  postgres:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: app
    ports: ["5432:5432"]
  redis:
    image: redis:7
    ports: ["6379:6379"]
```

连接串放在环境变量 `DATABASE_URL`，例如 `postgresql+psycopg://postgres:postgres@localhost:5432/app`。

## 表

用户表先保持第 4 周的字段，并加上数据库能帮你守住的约束：

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | bigint | 主键，自增 |
| name | varchar(40) | 非空 |
| email | varchar(255) | 非空，唯一 |
| password_hash | varchar(255) | 非空 |
| created_at | timestamptz | 非空，默认当前时间 |

邮箱唯一性让数据库做最后一道保险。应用层先查询可以给出更好的错误信息，但两个并发注册仍可能同时通过查询，最终要靠唯一约束把其中一个变成数据库异常，再翻译成 409。

索引：唯一约束已经给 `email` 建了索引。登录按邮箱查，这条就够了。不要为每个字段预先建索引。

## SQLAlchemy 2

```python
from datetime import datetime
from sqlalchemy import String, create_engine, func, select
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

class Base(DeclarativeBase):
    pass

class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(40))
    email: Mapped[str] = mapped_column(String(255), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

engine = create_engine(os.environ["DATABASE_URL"], pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)
```

2.0 风格的查询是 `select()`，不是 `session.query()`：

```python
with SessionLocal() as session:
    user = session.scalar(select(User).where(User.email == email))
```

`pool_pre_ping=True` 会在拿出连接时探活，避免用到被数据库关掉的空闲连接。

### Session 的生命周期

一个请求一个 Session。在依赖里创建，请求结束时关闭：

```python
def get_session():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
```

路由通过 `Depends(get_session)` 接收。不要把 Session 放进全局变量后跨请求复用，它不是线程安全的连接本身，混用会导致对象状态串到别的请求。

`yield` 依赖是 FastAPI 的清理写法：生成器在响应之后继续执行 `finally`。和 `with` 是同一类资源边界。

### 同步驱动与 async 路由

本周使用同步的 SQLAlchemy Session 加 `psycopg`（或 psycopg2）。路由保持普通 `def`。FastAPI 会把 `def` 路由丢到线程池，阻塞等待数据库时不会卡住事件循环。

如果你把路由改成 `async def`，又在里面调用同步 Session，阻塞就会发生在事件循环上。两条路只能选一条：

- 同步 Session + `def` 路由（本周用这条，心智负担更小）
- `AsyncSession` + async 驱动 + 全程 `await`（以后接流式模型响应时再换）

不要在 `async def` 里「顺便」调用同步 ORM。

### 事务

`session.commit()` 提交当前事务，`session.rollback()` 撤销。一个用例里的多次写入共享同一个 Session，成功路径只 `commit` 一次。

唯一约束失败会抛 `IntegrityError`。捕获它，`rollback`，再抛你的 `DuplicateEmail`。捕获之后如果不回滚，同一个 Session 上的后续操作仍处在失败事务里。

```python
from sqlalchemy.exc import IntegrityError

try:
    session.add(user)
    session.commit()
except IntegrityError:
    session.rollback()
    raise DuplicateEmail(email) from None
```

## Alembic

迁移是一组有序脚本，描述表结构如何从「没有这张表」变到「现在这样」。改模型文件不会自动改数据库。

```bash
uv add alembic psycopg
uv run alembic init alembic
```

把 `alembic.ini` / `env.py` 里的数据库 URL 指到环境变量，并把 `Base.metadata` 交给 Alembic 的 autogenerate。然后：

```bash
uv run alembic revision --autogenerate -m "create users"
uv run alembic upgrade head
```

打开生成的文件，确认它只包含你期望的建表语句，再执行升级。autogenerate 会漏掉改名（它可能看成「删一列、加一列」），这种迁移必须手改。

规则：已经应用到共享库的迁移文件不再改。结构要变就新加一个 revision。

## 分页

列表接口接受 `limit`（默认 20，最大 100）和 `offset`，返回 `items` 与 `total`。`total` 用单独的 `count` 查询。

```python
stmt = select(User).order_by(User.id).limit(limit).offset(offset)
items = session.scalars(stmt).all()
```

偏移量在数据很大时会变慢。本周知道这件事即可，用户量还用不上键集分页（「id 大于上一页最后一条」）。排序必须稳定，否则同一条记录会在两页里出现或消失。

## Redis 缓存

缓存「按 id 读取公开资料」这种读多写少、短时间脏了也能接受的数据。不要缓存登录校验，也不要缓存带权限判断的原始查询结果后跨用户复用。

```python
key = f"user:public:{user_id}"
cached = redis.get(key)
if cached:
    return json.loads(cached)
# 读数据库，再
redis.set(key, json.dumps(payload), ex=60)
```

更新姓名或删除用户时删掉这个 key。这是本周要写进代码的失效策略。只设置过期、更新时不删除，会在 60 秒内读到旧名字。对公开昵称或许可以接受，但你要能说出这个窗口；本周的验收要求主动删除。

Redis 连不上时，读路径应退回数据库并记一条警告，而不是让整个查询接口 500。缓存是加速，不是正确性的来源。写路径失败不能假装成功。

使用官方 `redis` 包的同步客户端，和同步路由保持一致。

## 关联查询先做一张从表

给用户加一张 `profiles`（用户 id 主键兼外键、简介文本）或 `api_keys` 的元数据表（不要存真正的第三方密钥明文，只存名称和前后四位）。用 `relationship` 做一对一或一对多，并写一条按用户加载从表的查询。目的是让你见过 `selectinload` 或 `joinedload`，避免以后在循环里逐条查库。

如果本周时间不够，从表可以只设计到迁移和一条查询，不挂到对外 API。验收看的是你能解释关系，不是接口数量。

## 测试

集成测试需要数据库。用 pytest fixture 在事务里插入数据，测试结束回滚；或者每个测试使用独立 schema。最低要求：

- 注册后能用邮箱查到，且唯一约束生效
- 分页的 `limit` 真正限制条数
- 更新用户后，紧接着的读取不会返回缓存里的旧名字
- 数据库拒绝连接时，应用返回 503 或明确的 500，而不是无尽挂起。给引擎设置 `connect_timeout`

没有 Docker 的环境，至少把「`IntegrityError` 被翻译成 `DuplicateEmail`」用伪造 Session 或对服务函数的单测挡住。有 Docker 就做真正的往返。

## 验收

- 能独立设计这张用户表，并说明邮箱唯一约束解决了什么竞态
- 能用 SQLAlchemy 完成注册、按邮箱查询、分页列表
- 能用 Alembic 生成并执行迁移；再改一个可空字段，提交第二份迁移
- 能说明一个请求里 Session 何时创建、何时提交、何时关闭
- 能说明这处 Redis 缓存的键、过期时间和失效时机
- 能处理连接失败和唯一约束冲突

## 自测

1. 为什么应用里先查「邮箱是否存在」仍然需要数据库唯一约束？
2. `expire_on_commit=False` 解决的是哪一种访问已提交对象的麻烦？
3. 缓存键里如果没有用户 id，只有 `"current-user"`，会怎样？

参考答案：

1. 两次并发请求都会看到「不存在」，然后都插入。唯一约束让其中一个提交失败。
2. 默认情况下提交后属性过期，再次访问会触发查询。Session 已经关闭时这次查询会失败。`expire_on_commit=False` 允许你在提交后继续读已经加载的字段。关系数据并不因此自动可安全跨 Session 使用。
3. 所有用户共用一个缓存值，后登录的人会读到别人的资料。键必须含有隔离维度。
