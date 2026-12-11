---
title: 第 1 周 · Python 基础语法
description: 把 TypeScript 的类型、容器、函数和 JSON 读写迁移到 Python。
---

# 第 1 周：Python 基础语法

**阶段目标：** 把已有的 TypeScript 编程思维迁移到 Python，先掌握日常开发要用的语法。

**本周结束时：** 你能用函数组织一个小程序，完成数据筛选、统计，以及 JSON 文件的读取和写回。类、异常体系和测试放到第 2、3 周。

## 先把环境跑起来

安装 Python 3.12，确认终端里这条命令打印的版本号以 `3.12` 开头：

```bash
python --version
```

Windows 上如果 `python` 指向商店占位程序，改用安装器提供的 `py -3.12`。本周所有命令里的 `python` 都换成你机器上真正可用的那个。

新建一个空目录，里面只放 `.py` 文件。第 3 周再引入 `pyproject.toml`。

```bash
mkdir week01
cd week01
python hello.py
```

`hello.py`：

```python
def main() -> None:
    print("hello")

if __name__ == "__main__":
    main()
```

`if __name__ == "__main__"` 的作用接近「这个文件被直接运行时才执行」。被别的文件 `import` 时，`__name__` 是模块名，这段不会跑。后面每个入口文件都保留这个判断。

## 和 TypeScript 对齐

| Python | 你已经会的 TypeScript | 要注意的差别 |
| --- | --- | --- |
| `list` | `Array` | 可变；可装不同类型，但你自己不要这么写 |
| `dict` | `Record` / 对象 | 键通常是 `str`；用 `[]` 取值，缺失会抛 `KeyError` |
| `tuple` | 只读元组 / 固定长度数组 | 不可变 |
| `set` | `Set` | 无序、元素唯一 |
| `None` | `null` | Python 没有与 `undefined` 对应的第二层空值 |
| `def` | `function` | 用缩进划分函数体，不用花括号 |
| `import` | `import` | 导入的是模块或模块里的名字 |
| 列表推导式 | `map` / `filter` | 读起来更接近「从旧列表造新列表」 |
| `snake_case` | `camelCase` | 函数和变量用下划线 |

缩进是语法。同一函数里混用 Tab 和空格会直接语法错误。统一用 4 个空格。

语句末尾不加分号。字符串用单引号或双引号都可以，项目内保持一致，本教程用双引号。

## 变量与基本类型

Python 变量是名字到对象的绑定，没有 `let` / `const`。类型标注不强制执行，它给人和工具看。

```python
name: str = "Ada"
age: int = 36
score: float = 98.5
active: bool = True
nickname: str | None = None
```

`True` / `False` / `None` 首字母大写。`bool` 是 `int` 的子类，`True == 1` 为真。业务判断用 `is True` 并不更安全，直接写 `if active:`。

常用内置函数：

| 函数 | 作用 |
| --- | --- |
| `len(xs)` | 长度 |
| `str(n)` / `int(s)` / `float(s)` | 转换。`int("3.2")` 会失败，先 `float` 再 `int` |
| `isinstance(x, str)` | 运行时类型判断，相当于 `typeof` 做不到的那部分 |
| `round(x, 2)` | 四舍五入到指定小数位，注意银行家舍入，金额计算不要靠它 |

f-string 是默认的格式化方式：

```python
user = {"name": "Ada", "city": "上海"}
print(f"{user['name']} 在 {user['city']}")
```

## 容器

### list

```python
products: list[dict] = [
    {"name": "键盘", "price": 399, "stock": 5},
    {"name": "鼠标", "price": 129, "stock": 0},
    {"name": "显示器", "price": 1499, "stock": 2},
]

first = products[0]
last = products[-1]
products.append({"name": "耳机", "price": 259, "stock": 8})
```

切片 `products[1:3]` 含起点、不含终点，和 JS 的 `slice` 一样。负索引从末尾数。

### dict

```python
user = {"id": 1, "name": "Ada"}
user["email"] = "ada@example.com"
city = user.get("city", "未知")
```

`user["city"]` 在键不存在时抛 `KeyError`。拿可选字段用 `.get`。遍历：

```python
for key, value in user.items():
    print(key, value)
```

### tuple 和 set

元组用来表示「这一组值的结构固定」，例如坐标 `(lat, lng)`。集合用来去重和判断归属：

```python
seen: set[str] = set()
seen.add("Ada")
if "Ada" in seen:
    print("重复")
```

`in` 对 `list` 是线性查找，对 `set` / `dict` 是平均常数时间。去重场景用 `set`。

## 条件、循环、推导式

```python
def label(stock: int) -> str:
    if stock <= 0:
        return "缺货"
    elif stock < 5:
        return "紧张"
    else:
        return "充足"

for product in products:
    product["label"] = label(product["stock"])
```

`for` 遍历的是元素，不是下标。需要下标时用 `enumerate`。`while` 只在「不知道要循环几次」时使用，本周的数据任务几乎都用 `for`。

列表推导式：

```python
in_stock = [p for p in products if p["stock"] > 0]
names = [p["name"] for p in products]
```

把它读成：选出 `stock > 0` 的商品，组成新列表。嵌套超过一层，或条件里还要计算，就改回普通 `for`，可读性优先。

字典推导式第 2 周再用。本周知道列表推导式即可。

## 函数

```python
def filter_products(
    products: list[dict],
    max_price: int,
    only_in_stock: bool = True,
) -> list[dict]:
    result: list[dict] = []
    for product in products:
        if product["price"] > max_price:
            continue
        if only_in_stock and product["stock"] <= 0:
            continue
        result.append(product)
    return result
```

- 参数可以有默认值。默认值只在定义时计算一次，不要把 `[]` 或 `{}` 当作默认值，可变对象会在多次调用之间被共享。
- 返回值标注写在 `->` 后面。没有有意义的返回值就写 `None`。
- 一个函数只做一件事。筛选不要顺便写文件。

多个返回值其实是一个元组：

```python
def summarize(products: list[dict]) -> tuple[int, int]:
    count = len(products)
    total = sum(p["price"] for p in products)
    return count, total

count, total = summarize(products)
```

`sum(... for ...)` 是生成器表达式，不必先构造一个完整列表。

## 实战一：用户信息脚本

目录先保持扁平，第 2 周再拆模块。

```text
week01/
├── users.py
└── data/
    └── users.json
```

`users.py`：

```python
import json
from pathlib import Path

DATA_FILE = Path(__file__).resolve().parent / "data" / "users.json"


def load_users() -> list[dict]:
    if not DATA_FILE.exists():
        return []
    raw = DATA_FILE.read_text(encoding="utf-8")
    if not raw.strip():
        return []
    data = json.loads(raw)
    if not isinstance(data, list):
        raise ValueError("users.json 的顶层必须是数组")
    return data


def save_users(users: list[dict]) -> None:
    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    DATA_FILE.write_text(
        json.dumps(users, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def add_user(users: list[dict], name: str, email: str) -> dict:
    if any(user["name"] == name for user in users):
        raise ValueError(f"用户名已存在: {name}")
    user = {"id": next_id(users), "name": name, "email": email}
    users.append(user)
    return user


def next_id(users: list[dict]) -> int:
    if not users:
        return 1
    return max(user["id"] for user in users) + 1


def find_by_name(users: list[dict], keyword: str) -> list[dict]:
    needle = keyword.casefold()
    return [user for user in users if needle in user["name"].casefold()]


def update_email(users: list[dict], user_id: int, email: str) -> dict:
    for user in users:
        if user["id"] == user_id:
            user["email"] = email
            return user
    raise ValueError(f"用户不存在: {user_id}")


def delete_user(users: list[dict], user_id: int) -> None:
    for index, user in enumerate(users):
        if user["id"] == user_id:
            del users[index]
            return
    raise ValueError(f"用户不存在: {user_id}")
```

在文件末尾加一个只在直接运行时执行的演示，确认四条路径都能走通：

```python
def demo() -> None:
    users = load_users()
    created = add_user(users, "Ada", "ada@example.com")
    update_email(users, created["id"], "ada@company.com")
    print(find_by_name(users, "ada"))
    save_users(users)


if __name__ == "__main__":
    demo()
```

`ensure_ascii=False` 让中文以汉字写入，而不是 `\uXXXX`。`Path` 比字符串拼接路径更不容易在 Windows 上写错斜杠。

`casefold()` 用于忽略大小写的匹配，比 `lower()` 更适合做搜索。中文不受影响。

## 实战二：商品筛选

把本节前面的 `filter_products` 和 `summarize` 放进 `products.py`。再用一段数据验证：

- `max_price=400` 且只要有库存时，结果里有键盘，没有鼠标和显示器
- 空列表的 `summarize` 返回 `(0, 0)`
- 价格等于上限时被保留（条件是 `>` 而不是 `>=`，这是需求，写进注释或函数文档字符串）

文档字符串写在函数第一行：

```python
def filter_products(products: list[dict], max_price: int, only_in_stock: bool = True) -> list[dict]:
    """返回价格不超过 max_price 的商品。only_in_stock 为真时排除库存为 0 的项。"""
```

## 实战三：把逻辑拆开

当 `users.py` 同时包含读写、编号、搜索时，还可以接受。一旦你开始在同一个文件里写命令行菜单，就把「读数据」和「决定打印什么」分开。本周的最低要求是：文件读写函数不调用 `print`，业务函数不打开文件。打开文件只发生在 `load_users` / `save_users`。

这和你在前端把纯函数留在 `utils`、副作用留在请求层是同一件事。

## 常见误区

::: warning 缩进错误被当成逻辑错误
`for` 下面少缩进一层，语句会跑到循环外面，程序照样能运行，只是结果错。改完先看结构，再查算法。
:::

::: warning 原地修改和返回值混用
`list.sort()` 返回 `None`，就地排序。`sorted(xs)` 返回新列表。把 `sort()` 的返回值赋回去，会得到 `None`。
:::

::: warning JSON 不是 Python
`json.loads` 只接受文本。`json.load` 接受文件对象。字典里的元组键、`set`、自定义对象都不能直接 `json.dumps`。本周只持久化 `dict` / `list` / `str` / `int` / `float` / `bool` / `None`。
:::

## 验收

- 能正确使用 `str`、`int`、`float`、`bool`、`None`
- 能增删改查 `list` 和 `dict`，知道 `[]` 和 `.get` 的差别
- 能独立编写带参数、默认参数和返回值标注的函数
- 能完成筛选、转换和 `sum` 统计
- 能把用户列表写入 JSON，再读回来，中文不乱码
- 能说明为什么业务函数里不写 `open`

## 自测

1. `None`、缺键、空字符串，在你的用户脚本里分别会出现在什么地方？
2. 为什么 `add_user` 接收 `users` 参数，而不是在函数内部自己 `load_users()`？
3. `products[0:2]` 取到几个元素？

参考答案：

1. `None` 是值；缺键访问用 `[]` 会抛错；空字符串是合法的 `str`，搜索时要决定是否允许。
2. 这样 `add_user` 可以不碰磁盘，调用方决定何时保存。测试和第 2 周的服务层都会依赖这一点。
3. 两个。终点下标不包含在内。

## 本周日程

| 日子 | 任务 |
| --- | --- |
| 周一 | 安装 Python 3.12，变量、f-string、`bool` / `None` |
| 周二 | `list`、`dict`、`tuple`、`set`，各写 10 行实验 |
| 周三 | `if`、`for`、列表推导式、商品筛选 |
| 周四 | 函数、默认参数、多返回值、类型标注 |
| 周五 | `pathlib` 与 JSON 读写，跑通 `users.py` |
| 周六 | 补「重名」「找不到用户」这两条失败路径 |
| 周日 | 删掉函数里的 `print`，把演示收进 `demo()`，提交 Git |

下周会把这份脚本收成类，并正式处理异常。本周先让数据流在函数之间是清楚的。
