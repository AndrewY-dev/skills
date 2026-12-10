# Skill description 写法规范

本文是 `skill-distiller` 的配套技术文档，把 Anthropic 的 Agent Skills 官方指导蒸馏成可执行规则，并补上这一块最常见的缺口：**description 怎么写**。

适用对象：维护技能库的人、写 skill 的作者、需要判断"为什么这个技能不被触发"的排障者。

---

## 1. 为什么 description 决定成败

Agent Skills 用**渐进披露**三层加载：

1. 会话启动时，只有每个技能的 `name` 和 `description` 进系统提示。
2. 模型判断相关，才读取 `SKILL.md` 正文。
3. 正文里指向的 `references/` 等文件，按需再读。

这意味着 description 处在第一层，是**唯一一次筛选**。它没匹配上，后面两层等于不存在。

库里有一百个技能时，这件事的后果被放大：模型不是逐条读正文再选，而是在一张元数据表上做一次语义匹配。写得含糊的技能，等同于没有安装。

Anthropic 官方文档的定位很直接：description 要同时说清"做什么"和"什么时候用"，并且要带上具体的触发场景与关键术语。

---

## 2. 官方硬规则

来自 [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices)：

| 规则 | 内容 | 官方反例 |
|---|---|---|
| 双要素 | 同时写做什么与何时用，含具体触发场景与关键术语 | `Helps with documents` |
| 人称 | 必须第三人称 | `I can help you process Excel files`、`You can use this to process Excel files` |
| 具体 | 术语要具体，不用泛化动词 | `Processes data`、`Does stuff with files` |
| 长度 | 上限 1024 字符，不能含 XML 标签 | 无 |
| 一致性 | 描述承诺的动作，正文必须真的支持 | 无（属于一致性要求） |

官方给的正面样例结构一致：先一个动词短语说清产出，再 `Use when ...` 列场景。

```yaml
description: Extract text and tables from PDF files, fill forms, merge documents. Use when working with PDF files or when the user mentions PDFs, forms, or document extraction.
```

注意它把用户可能说的词（PDFs、forms、document extraction）直接列出来，而不是抽象成"文档处理需求"。

---

## 3. 模型会欠触发，所以要主动一点

官方的另一句话是这一节的依据：description 要包含 `specific triggers/contexts`，但它没说要多主动。

社区对官方实践的归纳指出，模型的偏差方向是**该用时不触发（undertrigger）**，不是乱触发。原因不神秘：加载一个不相关的技能会污染上下文，模型对这件事比较保守；而漏掉一个有用的技能，代价是用户多花一轮纠正。

由此得到一条可操作的原则：

> 场景要写满：用户此刻的状态、他可能真说出口的原话、以及他没明说但明显需要这个能力的情形。

但主动有上限：

> 只声明正文确实支持的能力。夸大会让它在错误场合被加载，代价比不触发更高，因为用户要先纠正一次误用，才轮到真正的任务。

这两条一起构成"有侵略性但不吹牛"的边界。

---

## 4. 结构模板

中文：

```
<做什么，一个动词短语>。当 <情境>、<情境>、<原话> 时使用。<一句边界：不适用于 X，用 Y。>
```

英文：

```
<Does X, produces Y>. Use when <situation>, <situation>, or when the user says '<phrase>'. <Boundary: not for X, use Y.>
```

三个位置各有职责，缺一段就出对应的毛病：

| 位置 | 作用 | 缺了会怎样 |
|---|---|---|
| 首句 | 定能力边界 | 模型不知道它能干什么，只看见一堆场景词 |
| 中段 | 定触发条件 | 该触发时不触发，技能形同虚设 |
| 末句 | 定近邻边界 | 会抢同族技能的活，两个都不准 |

---

## 5. 七条写法

1. **写状态，不写分类。** `when designing types` 是分类，模型很难对上现场。`when two arguments share a primitive type but mean different things` 是状态，能直接匹配眼前的代码。
2. **原话优先。** 至少一条用户会真的说出口的句子，用他那个语言的说法与引号。中文用「」，英文用单引号。
3. **关键词前置。** 最能区分这个技能的 2 到 4 个词必须出现在前 120 字符。目录对长描述会截断，放在尾巴上的触发词模型看不到。
4. **长度预算。** 官方上限 1024 字符；本机目录在约 560 字符处截断。实践区间 220 到 560，宁可短而准。
5. **边界放末尾一句。** 只在真有近邻时写，格式是「不适用于 X（用 Y）」。没有近邻就别编，编出来的边界会反过来削弱触发。
6. **一名一物。** description 里的术语必须与正文一致。正文叫 package，描述里写 bundle，模型会当成两件事。
7. **与正文同权。** 描述承诺的动作，正文必须确实能做。做不到就删掉描述里那句，不是补一句"尽量"。

---

## 6. 近邻去冲突

同族技能最常见的坏法是各写"做 X 的开发与排障"，于是互相抢。

正确做法是**写差异点，不写共性**。以两个模拟人生技能为例：

- 共性：都做 mod 开发、都读日志、都打包。
- 差异：一个写 `ITUN / OBJK / STBL / ScriptError`，另一个写 `.ts4script / lastException / Python 3.7`。

把差异写进描述，模型自然分开；只写共性，两个技能就变成同义词。

冲突处理顺序：

1. 先确认谁该赢：拿真实说法回放，看用户实际会怎么开口。
2. 输的那个，改它 `Use when` 里的**第一条情境**，不要整体缩短。缩短会把好不容易补上的场景删掉。
3. 改完再跑一遍相似度，最高那几对要能用一句话说出差异。

---

## 7. 落盘细则

这些是实测踩过的坑，不是理论：

| 坑 | 现象 | 做法 |
|---|---|---|
| 多行块标量 | `description: \|` 或 `>` 在部分加载器里解析失败，目录里直接少一个技能 | 一条物理行 |
| 内部双引号 | YAML 提前闭合，frontmatter 解析失败 | 整行双引号包裹，内部需要引号时用「」或单引号 |
| BOM | Windows PowerShell 5.1 的 `Set-Content -Encoding UTF8` 会写 BOM，frontmatter 识别不到 | 用 `[IO.File]::WriteAllText($p, $t, (New-Object Text.UTF8Encoding($false)))` |
| 会过期的内容 | 版本号、日期、绝对路径、模型名，半年后全错 | 不写进 description |
| 手改边界 | 用正则整体替换 YAML 时误删字符，frontmatter 开头少一个 `-` | 改完必须用 YAML 解析器重新校验一遍 |

---

## 8. 验收三件

1. **触发语回放。** 拿 5 到 10 条真实说法，逐条问"这条会落到哪个技能"。落错就改第一条情境，直到全对。
2. **相似度检查。** 全库两两比词面相似度，只看最高的那几对。能一句话说出差异就算过；说不出来就是共性写太多。
3. **截断检查。** 把描述按 560 字符切一刀，看切口之前是否已经出现核心能力与主要触发词。

三条都过才算写完。只过第一条不算：那只是"能触发"，不是"不会抢"。

---

## 9. 一次真实改造的数据

对 92 个技能做过一轮全量重写，对照如下：

| 指标 | 改前 | 改后 |
|---|---|---|
| 有显式 when 子句 | 55 / 92 | 92 / 92 |
| 平均长度 | 232 字符 | 422 字符 |
| 最长 | 469 字符 | 560 字符（截断线以下） |
| 全库最高描述相似度 | 0.47 | 0.18 |

相似度下降不是靠缩短，而是靠在每一对近邻的描述里写进各自的差异点。

---

## 10. 与其他规范的关系

- **与 `writing-for-agents` 的关系**：那份文档管"给 agent 读的文档怎么写"（指针、信息层级、完成判据）。本文只补一个字段：`description`。
- **与 `skill-distiller` 的关系**：蒸馏流程产出能力卡之后，第 5 步写完 A2（何时触发）就顺势写 description；本文是那一步的执行细则。
- **与仓库约定**：本仓库散文不用 em dash。写中文时用顿号、逗号、冒号、括号替代。

---

## 11. 出处

- Anthropic, [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices)（逐字版，含 frontmatter 校验规则、示例、反例）
- Anthropic, [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills)（渐进披露三层模型）
- 社区归纳, [Skill Authoring Guide](https://raw.githubusercontent.com/Paldom/node-skills/dcda1c533b074579d5e4200e2ca62358bb6b02e3/docs/skill-authoring.md)（undertrigger 倾向）