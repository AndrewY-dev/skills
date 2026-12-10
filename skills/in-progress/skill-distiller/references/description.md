# 写 description

会话启动时，模型只看得到每个技能的 `name` 和 `description`。正文要等它决定加载才进上下文，所以 description 不是摘要，是**触发契约**：没被它匹配到，正文等于不存在。

一份库里通常有几十到上百个技能，模型在这张表上做一次语义选择。写得含糊，等于没有这个技能。

## 三条官方硬规则

来源：Anthropic《Skill authoring best practices》。

1. **同时写做什么与何时用**，并带上具体触发场景与关键术语。原文：`include both what the Skill does and specific triggers/contexts for when to use it`。
2. **第三人称**。反例被官方点名：`I can help you process Excel files`、`You can use this to process Excel files`。
3. **不许含糊**。官方反例：`Helps with documents`、`Processes data`、`Does stuff with files`。

## 会欠触发，所以要主动一点

模型的偏差方向是**该用时不触发**（undertrigger），不是乱触发。所以场景要写满：用户此刻的状态、他可能真说出口的原话、以及他没明说但明显需要这个能力的情形。

但积极有上限：**只声明正文确实支持的能力**。夸大会让它在错误场合被加载，代价比不触发更高，因为用户要多花一轮纠正。

## 结构

中文：

```
<做什么，一个动词短语>。当 <情境>、<情境>、<原话> 时使用。<一句边界：不适用于 X，用 Y。>
```

英文：

```
<Does X, produces Y>. Use when <situation>, <situation>, or when the user says '<phrase>'. <Boundary: not for X, use Y.>
```

三个位置各有职责：第一句定能力，中段定触发，末尾定边界。缺哪段都会出问题：缺第一句模型不知道它能干什么，缺中段不会被触发，缺末尾会抢别人的活。

## 七条写法

1. **写状态，不写分类。** `when designing types` 是分类，模型很难对上；`when two arguments share a primitive type but mean different things` 是状态，能直接匹配代码现场。
2. **原话优先。** 至少一条用户会真的说出口的句子，用他那个语言的说法与引号。中文用「」，英文用单引号。
3. **关键词前置。** 最能区分这个技能的 2 到 4 个词，必须出现在前 120 字符。目录会截断长描述，放在尾巴上的触发词模型看不到。
4. **长度预算。** 官方上限 1024 字符；本机目录在约 560 字符处截断。实践区间 220 到 560，宁可短而准。
5. **边界放末尾一句。** 只在真有近邻时写，格式是「不适用于 X（用 Y）」。没有近邻就别编，编出来的边界会反过来削弱触发。
6. **一名一物。** description 里的术语必须与正文一致。正文叫 package，描述里写 bundle，模型会把它们当两件事。
7. **与正文同权。** 描述承诺的动作，正文必须确实能做。做不到就删掉描述里那句，不是补一句「尽量」。

## 近邻去冲突

同族技能最常见的坏法是各写「做 X 的开发与排障」，于是互相抢。

正确做法是**写差异点，不写共性**：两个模拟人生技能都省掉「mod 开发」这种共性，一个写 ITUN / ScriptError，另一个写 ts4script / lastException，模型自然分开。

冲突处理顺序：

1. 先确认谁该赢：拿真实说法回放，看用户实际会怎么开口。
2. 输的那个，改它 `Use when` 里的**第一条情境**，不要整体缩短。缩短会把好不容易补上的场景删掉。
3. 改完再跑一遍相似度，最高那几对要能用一句话说出差异。

## 落盘细则（都是踩过的坑）

- **一条物理行。** 不要 `description: |` 或 `>` 块标量，部分加载器会把多行块当解析失败，目录里直接少一个技能。
- **整行双引号，内部不出现英文双引号。** 需要引号时用「」或单引号，省掉转义。
- **文件不能有 BOM。** Windows PowerShell 5.1 的 `Set-Content -Encoding UTF8` 会写 BOM，导致 frontmatter 解析失败。用 `[IO.File]::WriteAllText($p, $t, (New-Object Text.UTF8Encoding($false)))`。
- **不写会过期的东西。** 版本号、日期、绝对路径、模型名，半年后全是错的。

## 验收三件

1. **触发语回放。** 拿 5 到 10 条真实说法，逐条问「这条会落到哪个技能」。落错就改第一条情境，直到全对。
2. **相似度检查。** 全库两两比词面相似度，只看最高的那几对。能一句话说出差异就算过；说不出来就是共性写太多。
3. **截断检查。** 把描述按 560 字符切一刀，看切口之前是否已经出现核心能力与主要触发词。没有就是前置失败。

三条都过才落盘。只过第一条不算过，那是「能触发」而不是「不会抢」。

## 对照样例

| 技能 | 改前 | 改后 |
|---|---|---|
| unslop | `Cut AI tells from any writing.` | 列出具体 AI 痕迹（AI 词汇、三项排比、not-just-X-but-Y、破折号、复述自己的加粗标签）+ 用户原话 `this sounds like ChatGPT wrote it` + 与 technical-writing 的分工 |
| commit | `Use when committing code: splitting a dirty working tree...` | 先写产出与对账方式（一文件一 commit、按 path/hunk 暂存、`git show --stat` 核对），再列 6 个触发情境，含「index 吞了之前的 add」「状态字母看不懂」两个真实翻车现场 |
| principle-fix-root-causes | `Apply when debugging. Trace each symptom back...` | 症状写成三种可识别的情形：守卫/重试/吞异常让症状消失、同一缺陷在多处出现、本该不存在的状态被处理而不是被追查 |

## 出处

- Anthropic, [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices)
- Anthropic, [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills)
- undertrigger 的归纳见社区整理：[Skill Authoring Guide](https://raw.githubusercontent.com/Paldom/node-skills/dcda1c533b074579d5e4200e2ca62358bb6b02e3/docs/skill-authoring.md)