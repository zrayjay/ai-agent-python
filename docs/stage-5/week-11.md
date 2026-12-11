---
title: 第 11 周 · 文档与 Embedding
description: 把 PDF、Word、Excel 解析成分块和向量，并记下来源与失败。
---

# 第 11 周：文档处理与 Embedding

**阶段目标：** 做企业里最常见的文档问答之前，先把「文件怎么变成可检索的块」做扎实。本周可以先把向量存进本地文件或 PostgreSQL 的普通表里验算；第 12 周再接真正的相似度索引。

## RAG 在这一周的位置

RAG 是「先检索、再让模型根据检索到的文字回答」。完整链路：

```text
上传 → 解析正文 → 清洗 → 分块 → 向量化 → 存储
提问 → 问题向量化 → 相似度检索 → 拼进提示词 → 模型回答 → 带来源
```

本周停在存储之前的全部准备，外加把向量和元数据写进一张你查得动的表。问答界面是第 12 周的事。不要在解析还不稳定时调提示词。

## 解析三种格式

选成熟库，不自己写 PDF 语法。版本以你安装时为准，下面是常见选择：

| 格式 | 库 | 你要拿到的结果 |
| --- | --- | --- |
| PDF | pypdf，扫描件再考虑单独的 OCR | 每页一段文本，保留页码 |
| Word（.docx） | python-docx | 段落文本。表格至少转成纯文本行 |
| Excel（.xlsx） | openpyxl | 每个工作表的表头加行。不要把整个工作簿揉成一个字符串而丢掉表名 |

.doc 旧格式和扫描版 PDF 可以明确报「暂不支持」，并在处理状态里记为失败。支持三种常见格式指的是 pdf、docx、xlsx。

每个提取结果带上定位信息：

```python
@dataclass(slots=True)
class TextSpan:
    text: str
    source_name: str
    locator: str  # "page:3" 或 "sheet:报价!row:12"
```

回答引用时靠 `locator` 把用户带回去。没有定位信息的正文，第 12 周无法做引用。

## 清洗

清洗要少而明确，每一步都写进函数，方便你以后知道「为什么这句话变了」：

- 去掉连续空行，保留段落
- 去掉明显的页眉页脚重复行（同一行在超过一半的页里出现）
- 不删除你不认识的字符集。中文文档被错误地按 latin-1 解码会整篇乱码，应在解析入口就失败

不要在清洗阶段做摘要。摘要是模型调用，会把错误写进索引，而且你失去了原文。

## 分块

检索的单位是块，不是文件。块太大，相似度被无关句子稀释，也浪费上下文。块太小，定义和例外被拆到两个块里，检索到一半。

起步参数（中文文档）：

| 参数 | 起步值 | 原因 |
| --- | --- | --- |
| 块大小 | 约 500～800 个汉字，或按 Token 计 400～800 | 能装下一段完整说明 |
| 重叠 | 块大小的 10%～20% | 减少句子刚好被切断 |
| 分隔 | 优先按段落，再按长度硬切 | 硬切是兜底，不是默认 |

```python
def chunk_paragraphs(text: str, size: int = 600, overlap: int = 80) -> list[str]:
    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    chunks: list[str] = []
    buf = ""
    for paragraph in paragraphs:
        if len(buf) + len(paragraph) + 1 <= size:
            buf = f"{buf}\n{paragraph}".strip()
            continue
        if buf:
            chunks.append(buf)
            buf = buf[-overlap:] + "\n" + paragraph
        else:
            buf = paragraph
    if buf:
        chunks.append(buf)
    return chunks
```

这是教学实现，重叠处可能切断词。第 13 周用评测比较「按段落」和「固定长度」时，把策略做成函数参数，不要散落在上传接口里。

每个块的元数据至少有：

| 字段 | 用途 |
| --- | --- |
| `doc_id` | 属于哪次上传 |
| `kb_id` | 属于哪个知识库 |
| `owner_id` | 谁的数据。第 12 周过滤靠它 |
| `filename` | 展示用 |
| `locator` | 页码或表位置 |
| `chunk_index` | 还原顺序 |
| `content_hash` | 识别重复块 |

## Embedding

Embedding 模型把文本变成一串浮点数。语义接近的文本，向量更接近。它不负责回答问题。

调用方式仍按第 6 周的剖面来：独立的 `embedding_model`、超时、重试、用量记录。不要为了省事把对话模型和向量模型写成同一个无配置的全局客户端。

```python
def embed(texts: list[str]) -> list[list[float]]:
    response = client.embeddings.create(model=profile.embed_model, input=texts)
    return [item.embedding for item in response.data]
```

一批不要无限大。按 32 或 64 条分批，失败时只重试这一批，并记下失败批次。向量维度由模型决定，同一知识库里不能混用两种维度。把维度和模型名写进知识库记录，插入前校验。

没有密钥的日子，用一个**只用于测试**的假嵌入：例如对字符做计数后填进固定维度。它检索质量很差，但能让你把流水线跑通。在代码里把假嵌入标成 `fake`，禁止用这个提供者回答真实问题。

## 文档与版本

```text
documents
  id, kb_id, owner_id, filename, version, status, error, content_hash, created_at
chunks
  id, document_id, chunk_index, locator, text, embedding(暂时可空), content_hash
```

`status`：`pending`、`ready`、`failed`。解析抛错时写成 `failed` 并保存异常类型和一句摘要，接口返回文档 id，而不是让上传请求挂到超时。

重复上传：内容哈希相同则拒绝或返回已有文档 id，不要再嵌入一次。哈希不同则 `version + 1`，旧版本标记为 retired，第 12 周检索默认排除 retired。本周先把字段和状态写对。

大文件：上传接口只负责落盘和写入 `pending` 行。解析可以先在请求里同步做**小文件**（例如 2MB 以下），大文件返回 202 和文档 id。真正的队列在第 17 周。本周至少不要把 50MB 的文件一次性读进内存还假装这是最终方案；你应能指出它的问题。

## 实战验收清单

- 各准备一个小的 pdf、docx、xlsx，能抽出带 locator 的文本
- 故意上传一个 0 字节文件和一个 .txt（若你不支持），状态为 `failed`，错误可查询
- 同一文件上传两次，不会出现两套重复块
- 分块函数有测试：一段短文得到一块；一段超过 size 的长文得到多块且相邻块有重叠片段
- 每块都能说清来源文件和位置
- 向量化按批执行，模型名被保存

## 自测

1. 为什么清洗阶段不做摘要？
2. 两个块重叠 20% 会让存储变多，换来什么？
3. 页眉被索引进去之后，用户会看到什么检索现象？

参考答案：

1. 摘要会引入模型错误，并且回答时无法引用原文句子。
2. 被切断的句子仍有较大机会完整出现在其中一块里，检索更稳。
3. 很多页都因为相同页眉被召回，真正的段落挤不进 Top-K。所以要去掉高频重复页眉。
