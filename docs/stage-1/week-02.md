---
title: 第 2 周 · 进阶与面向对象
description: 用类、异常、类型和 dataclass 把用户管理拆成可维护的模块。
---

# 第 2 周：Python 进阶与面向对象

**本周结束时：** 用户管理不再是一组互相传递 `list[dict]` 的函数，而是「数据形状 + 业务对象 + 明确的失败类型」。

## 推导式、lambda、高阶函数

字典推导式适合「由列表生成索引」：

```python
by_id = {user.id: user for user in users}
```

`lambda` 是只能写一条表达式的匿名函数。排序时够用，业务规则不要写进 `lambda`，无法写文档字符串，调试时栈上也没有名字。

```python
users.sort(key=lambda user: user.name)
```

高阶函数你在 TypeScript 里已经用过。Python 内置的 `map` / `filter` 返回迭代器，要得到列表必须 `list(...)`。多数情况下推导式更清楚。需要把函数当参数传时再写高阶函数：

```python
def select(users: list[User], predicate) -> list[User]:
    return [user for user in users if predicate(user)]
```

能标注的话把 `predicate` 写成 `Callable[[User], bool]`，来自 `collections.abc`。

## 类：先写数据，再决定要不要继承

第 1 周的用户是字典，字段拼错要到运行时才爆。本周用 `dataclass` 固定形状。

```python
from dataclasses import dataclass

@dataclass(slots=True)
class User:
    id: int
    name: str
    email: str

    def rename(self, name: str) -> None:
        if not name.strip():
            raise ValueError("用户名不能为空")
        self.name = name.strip()
```

`slots=True` 禁止随意挂新属性，字段写错会马上失败。这不是性能技巧，是约束。

方法的第一个参数是 `self`，调用时不传。把它理解成显式的 `this`。

### 继承、组合、多态

只有「子类是父类的一种，并且你愿意遵守父类的全部约定」时才继承。用户和订单都有 `id`，不构成继承关系。

组合是把另一个对象拿来用：

```python
class UserService:
    def __init__(self, store: JsonUserStore) -> None:
        self.store = store
```

`UserService` 不是一种 `JsonUserStore`。它拥有一个存储。存储以后可以从 JSON 换成数据库，服务的方法签名保持不变。这和 NestJS 里注入 `UserRepository` 是同一结构。

多态在本周只要求你能写出一个替换点：`UserService` 依赖的是「能 load / save 的对象」，而不是写死文件路径。真正的 `Protocol` 可以第 3 周再补。现在先把存储对象放进构造函数，不要在方法里 `JsonUserStore()` 新建一个。

## 异常

```python
class UserError(Exception):
    """用户业务失败的基类。"""

class DuplicateUser(UserError):
    pass

class UserNotFound(UserError):
    pass
```

业务失败用你自己的异常类型，`ValueError` 留给「这个参数在任何业务里都不合法」。调用方可以只捕获 `UserError`。

```python
try:
    service.add_user("Ada", "ada@example.com")
except DuplicateUser as error:
    print(error)
finally:
    store.save()
```

- `except UserError` 能接住子类。
- 不要写空的 `except:` 或 `except Exception:` 然后 `pass`。那会吞掉键盘中断和真正的缺陷。
- `finally` 用于必须执行的清理。文件更常用下面的 `with`，不必手写 `finally`。
- 异常不是流程控制的替代品。「用户不存在」如果在正常查询里非常常见，也可以返回 `User | None`。本周的增删改用异常，因为调用方忘了处理时应该大声失败。

## 文件与上下文管理器

```python
with DATA_FILE.open("r", encoding="utf-8") as file:
    data = json.load(file)
```

离开 `with` 块时文件一定被关闭，包括块里发生异常的情况。`Path.read_text` 已经帮你做了这件事，小文件继续用它即可。`with` 要理解，因为第 5 周的数据库 Session、锁和 HTTP 响应都会长得一样。

自己写上下文管理器本周不要求。知道 `with` 会调用对象的 `__enter__` 和 `__exit__` 即可。

## 类型标注

本教程统一用内置写法：

```python
def find(self, user_id: int) -> User | None: ...
def all(self) -> list[User]: ...
```

`typing` 里的 `Optional`、`Union`、`List`、`Dict` 是旧写法。读旧代码时认得出，新代码不写。

泛型本周只看一个场景：存储类如果以后要换成存订单，可以把 `User` 变成类型参数。现在不要为了泛型而泛型。用户存储就写死 `User`。

类型标注不会在运行时自动校验。`add_user(1, 2)` 解释器仍然会执行，直到你对 `1.strip()` 这种操作失败。运行时校验是第 4 周 Pydantic 的工作。

## 实战：用户管理模块

```text
python-user-manager/
├── main.py
├── models.py
├── services/
│   └── user_service.py
├── data/
│   └── users.json
└── tests/
    └── test_user_service.py
```

`tests/` 本周可以先空着，第 3 周用 pytest 填上。不要在第 2 周为了「像个项目」去学测试框架。

`models.py` 放 `User` 和异常。`services/user_service.py` 放存储和服务。`main.py` 只做命令演示。

存储负责序列化：

```python
class JsonUserStore:
    def __init__(self, path: Path) -> None:
        self.path = path

    def load(self) -> list[User]:
        if not self.path.exists():
            return []
        raw = json.loads(self.path.read_text(encoding="utf-8") or "[]")
        return [User(id=item["id"], name=item["name"], email=item["email"]) for item in raw]

    def save(self, users: list[User]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        payload = [{"id": u.id, "name": u.name, "email": u.email} for u in users]
        self.path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
```

服务负责规则。注意它在内存里改完列表，由调用方或服务方法在成功路径上 `save`。下面把保存放进每一个修改方法，调用方不容易忘：

```python
class UserService:
    def __init__(self, store: JsonUserStore) -> None:
        self.store = store
        self.users = store.load()

    def add_user(self, name: str, email: str) -> User:
        name = name.strip()
        if not name or "@" not in email:
            raise UserError("姓名或邮箱不合法")
        if any(user.name == name for user in self.users):
            raise DuplicateUser(name)
        user = User(id=self._next_id(), name=name, email=email)
        self.users.append(user)
        self.store.save(self.users)
        return user

    def get(self, user_id: int) -> User:
        for user in self.users:
            if user.id == user_id:
                return user
        raise UserNotFound(str(user_id))

    def search(self, keyword: str) -> list[User]:
        needle = keyword.casefold()
        return [user for user in self.users if needle in user.name.casefold()]

    def update_email(self, user_id: int, email: str) -> User:
        user = self.get(user_id)
        if "@" not in email:
            raise UserError("邮箱不合法")
        user.email = email
        self.store.save(self.users)
        return user

    def delete(self, user_id: int) -> None:
        user = self.get(user_id)
        self.users.remove(user)
        self.store.save(self.users)

    def _next_id(self) -> int:
        if not self.users:
            return 1
        return max(user.id for user in self.users) + 1
```

`services` 要成为包，需要空的 `services/__init__.py`。第 3 周会解释为什么。本周先建上这个文件。

`main.py`：

```python
from pathlib import Path
from services.user_service import JsonUserStore, UserService

def main() -> None:
    root = Path(__file__).resolve().parent
    service = UserService(JsonUserStore(root / "data" / "users.json"))
    user = service.add_user("Ada", "ada@example.com")
    print(service.search("ada"))
    service.delete(user.id)

if __name__ == "__main__":
    main()
```

在 `python-user-manager` 目录执行 `python main.py`。如果提示找不到 `services`，说明当前目录不在模块搜索路径里，确认你是在项目根目录运行，而不是在 `services/` 里面运行。

## 失败场景你要亲手做一遍

| 操作 | 期望 |
| --- | --- |
| 连续两次新增同名用户 | 第二次抛 `DuplicateUser`，文件里仍然只有一条 |
| 删除不存在的 id | 抛 `UserNotFound`，文件不变 |
| 把 `users.json` 改成 `{` | `json.loads` 失败。本周允许这个异常直接冒出来，第 3 周再包成日志 |
| 邮箱没有 `@` | 抛 `UserError`，不写入 |

「文件不变」要靠你在抛异常之前还没有 `save`。看上面的 `add_user`：校验和重名检查都在 `append` 之前，保存只在成功路径。不要用 `try/except` 包住一切再在 `except` 里保存。

## 常见误区

::: warning 为了「面向对象」把函数硬塞进类
没有共享状态的纯函数留在模块顶层。`casefold` 搜索不一定是方法。类用来保存「这份服务持有当前用户列表和存储」。
:::

::: warning 可变默认参数和共享列表
`UserService` 如果在类体里写 `users = []`，所有实例共享同一个列表。列表放在 `__init__` 里创建。
:::

::: warning 用继承模拟「用户的一种存储」
`class JsonUserService(UserService)` 很快会在构造函数和保存时机上缠住。存储是依赖，不是父类。
:::

## 验收

- 数据结构在 `models.py`，规则在 `services/`，演示在 `main.py`
- 主要函数和方法有类型标注
- 重名、不存在、空姓名、非法邮箱有明确行为
- 能说出：用户服务「拥有」存储，所以用组合；没有一种「用户是存储」的关系，所以不继承
- 能把第 1 周的字典版本和第 2 周的 `User` 版本差异讲出来：错字段何时暴露

## 自测

1. `dataclass` 帮你生成了什么？它没有帮你做什么运行时校验？
2. 为什么 `delete` 里先 `get`，再 `remove`？
3. `except UserError` 能否接住 `UserNotFound`？`except UserNotFound` 能否接住所有 `UserError`？

参考答案：

1. 它生成 `__init__`、`__repr__` 等。它不检查邮箱格式，也不会在赋值时拒绝空字符串，除非你自己写方法。
2. `get` 统一了「找不到就抛」的行为，`delete` 不必再写一遍循环。
3. 能。不能。捕获子类不会接住父类的其他异常。
