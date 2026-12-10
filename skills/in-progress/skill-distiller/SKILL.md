---
name: skill-distiller
description: "把文本文档、网页或会话历史蒸馏成可安装的 skill：逐页取料并留可回查锚点、五路并行抽候选、三关验证加覆盖审计、每张卡六段、写 description 并做触发语回放、盲测零误触发才装进 skills 目录。当用户说「把这篇文章做成 skill」「蒸馏成 skill」「把刚才这轮对话沉淀成 skill」；当要把一套跑通的流程固化成可复用能力；当已有 skill 该触发却没触发、或总抢别人的活，需要重写 description；当读完一本书只留摘要、下次还得重读时使用。不适用于只要摘要、读书笔记、读后感。"
---

# 把材料蒸馏成 skill

产出的判据只有一条：**换一组合法输入，它还能跑出结果**。摘要、导读、金句集不满足这条。

三条硬约束，任何来源都生效：

1. **有锚点**：每条能力指得回材料里的一处位置。指不回去的不写。
2. **一件事一张卡**：一个能力只解决一类任务。
3. **测过才装**：盲测没过的留在构建目录，不进 skills。

## 工作区与运行器

中间产物统一写在构建目录 `$DSH_HOME/skill-build/<source-slug>/`：`SOURCE.md`、`OVERVIEW.md`、`candidates.md`、`verified.md`、`coverage-audit.md`、`cards/`、`evals/`。这个目录本身就是构建目录，文件直接放里面，只在下面再分 `pages/`、`cards/`、`evals/` 几个子目录。重跑和加料时能接着用，也不会污染 skills 目录。

`<source-slug>` 取材料名：文档用文件名、网页用域名加末段路径、会话用标题，转成 kebab-case 并截到 40 字符内（`pricing-playbook`、`example-docs-getting-started`、`skyrim-mod-troubleshooting`）。

本机的 `node` 和 `python` 不在 PATH 上，脚本都用绝对路径调用：

```powershell
$skill = "$env:DSH_HOME\skills\skill-distiller"
$node  = "$env:DSH_HOME\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
$py    = "$env:DSH_HOME\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"
```

Linux / macOS 上把 `$env:DSH_HOME` 换成 `$DSH_HOME`，路径分隔符换成 `/`，`&` 换成直接调用。

## 七步

按顺序走。每步的完成判据是继续的前提；材料撑不住就停在那一步，说清缺什么。

两个确认点（第 2 步骨架、第 4 步取舍）默认都要问。用户明确说过「别问我，直接做」时跳过，但要在收尾汇报里列出你替他做的取舍。

一遍下来通过三关的能力少于 3 条时，如实说只够 1–2 个，不凑数；一条都过不了就停在编译之前，交参考清单和缺口说明。

### 1. 取料

| 来源 | 取法 | 锚点（写成实际值，不留尖括号） |
|---|---|---|
| 文本文档 | 直接读；docx/pptx/xlsx 先用宿主 Python 转文本 | `§3.2 决策清单 · 行 412–460` |
| 网页 | `web_fetch` 逐页取，多页文档先取目录页；每页正文落盘到 `pages/` | `example.com/pricing#tiers · 2026-10-25` |
| 会话历史 | 上下文里的对话直接用；历史会话用 `scripts/read-session.mjs` 导出 | `会话 5bf46d36 · seq 94`；当场取料写 `本会话 · 「原话片段」` |

落成 `SOURCE.md`：来源、取料时间、结构索引、锚点格式、缺口。

**完成判据**：`structure` 能定位到每一段正文；`gaps` 写清没拿到的部分，没有靠印象的地方。

转换命令、清洗规则、每类来源的特有风险 → [`references/sources.md`](references/sources.md)

### 2. 通读全篇

Adler 四步：结构（骨架 + 一级论点）→ 解释（术语 + 核心主张）→ 批判（前提、盲点、未证假设、最强反驳）→ 应用（哪些能变能力，哪些只当素材）。

同时按目录与正文列**任务清单**，，读者真正想做成的事，带位置与重要性。它是第 4 步覆盖审计的独立基准。

**完成判据**：主旨压到一句；骨架 3–7 条且标注并列/递进/对比；批判有依据或明写「材料未讨论」；任务清单每项有位置。

模板 → [`templates/OVERVIEW.md`](templates/OVERVIEW.md)

拿 `OVERVIEW.md` 找用户确认骨架（"我理解的骨架对吗？有想重点展开的方向吗？"），确认后再往下。

### 3. 五路齐扫

一次发 **5 个 `subagent`** 并行：框架 / 原则 / 案例 / 反例 / 术语。每个只找自己那一类，都带 `OVERVIEW.md` 当全局锚点。五路各写一份明细（`candidates-framework.md` 等五份），`candidates.md` 只放索引、每路条数和去重表。**这里只收候选，不筛选。**

超过约 5 万字按 `structure` 切块，逐块扫再合并，同一方法保留全部出处。

**完成判据**：五路都跑完（没有 subagent 能力就串行跑五遍）；每条候选有锚点、引文 ≤150 字、有 `task_id` 或说明为何没有。

职责边界与候选字段 → [`references/extraction.md`](references/extraction.md)

### 4. 三关 + 晋级门

合并去重后逐条判：

- **V1 来源充分性**：材料够不够支持这条规则；一处讲透即算过
- **V2 可执行性**：换一组新输入能不能走完并检验；纸面演练记作 `walkthrough`
- **V3 任务增益**：固化后具体少漏什么、统一什么

四类去向：`verified.md` / `reference.md` / `needs-review.md` / `rejected.md`，每类都落盘。`rejected` 写理由，`needs_review` 不进能力池。

`verified` 的再过**晋级门**：独立意图、独立契约、独立运行（必须全过）+ 独立复用、独立评测（至少一条）。晋级的独立成 skill；不晋级的作为能力卡留在入口里，**不淘汰**。只够补强别人的（例如一条判停条件）就并进那张卡的 E 或 B 段，在覆盖审计登记去向，不单独成卡。入口预算默认 ≤8；为压数量把契约不同的能力硬拼成一个，比多一个入口更糟。

写 `coverage-audit.md`：任务 → 位置 → 候选 → 判定 → 去向。

**完成判据**：每条候选有 V1/V2/V3 记录与 decision；`critical`/`high` 任务都有明确去向或「材料未覆盖」；缺口没有静默消失；四类结果都有文件。

判定细则与审计格式 → [`references/verification.md`](references/verification.md)

把四类结果和缺口一次性摆给用户拍板。用户确认的是范围，不替代来源核查。

### 5. 造卡 + 串联

每条 `verified` 写六段：**R 原文锚点 / I 方法内核 / A1 示例 / A2 何时触发 / E 执行 / B 边界**。

- **I** 用自己的话写；出现"作者认为"就是在抄
- **A2** 给得出用户会怎么开口的语言信号，并写明不适用的场景
- **E** 每步有可检查的完成标准；缺输入时先问，不猜
- **B** 四类：反场景、材料警告过的失败、来源局限、易混近邻
- **A1** 没有材料实例就写明确标注的合成演练，不冒充

然后两两扫依赖/对比/组合，写进卡末「相关能力」，并把 A2 的近邻区分改成定稿。

**完成判据**：每张卡六段齐全、无占位符；A2 有触发词和排除项；E 每步有完成标准；近邻区分定稿。

六段细则与失败模式 → [`references/cards.md`](references/cards.md) · 模板 → [`templates/capability.md`](templates/capability.md)

### 6. 盲测

`evals/test-prompts.json` 写三类：3–5 条该触发、2–3 条诱饵（至少 1 条是"该由兄弟能力处理"）、1–3 条边界。只有 1 个能力、没有兄弟能力时，邻居诱饵用本机已装的相近 skill（例如「总结这篇」应当落到 `paper-reading`）。

每条起一个干净 `subagent`，只给能力内容、用户 prompt、同批兄弟能力名单，**不给预期答案**；拿到回答再对表判分。负例零容错。

不通过回第 5 步改 A2/E/B，不是改两个字描述。另挑 1–2 个代表任务真跑一次，对照 E 段的交付物。

**完成判据**：诱饵零误触发；正面 ≥80%；至少一个代表任务的真实产出对过完成标准，或明确记录「未做输出评测」。

格式与判分 → [`references/testing.md`](references/testing.md)

### 7. 落盘

- 能力 ≤2 且共享同一意图 → **direct**：`SKILL.md` 就是那张卡加 frontmatter
- 否则 → **router**：入口 `SKILL.md` + `capabilities/<slug>.md`
- 晋级的能力各自成目录，入口里留一句指路和一句区分

装到 `$DSH_HOME/skills/<name>/`，装前查重名。跑 `& $node "$skill\scripts\check-skill.mjs" <安装目录>`，退出 0 才算过；再起一个 subagent 问它 skills 列表里有没有这个 name，确认当轮生效。

**完成判据**：校验退出 0；subagent 看得到；汇报写清装了什么、缺什么、哪项验证没做。

落盘与安装细节 → [`references/testing.md`](references/testing.md) · 模板 → [`templates/router.md`](templates/router.md)

## 写 description（模型唯一能看见的那一行）

会话启动时模型只看得到 `name` 和 `description`；正文没被加载就等于不存在。description 不是摘要，是触发契约。

结构：`<做什么>。当 <情境>、<原话> 时使用。<必要时一句边界：不适用于 X，用 Y。>`

四件必做：

1. 第三人称，禁「我能帮你」「你可以用这个」。
2. 至少两条用户真会说的原话，写他此刻的状态，不写技能分类（写「CI 绿了但线上还是崩」，不写「when debugging」）。
3. 补 1 到 2 个他没明说但明显需要的情形：模型倾向欠触发。但只能声明正文支持的能力，夸大会被在错误场合加载。
4. 最能区分的 2 到 4 个关键词放在前 120 字符；本机目录约 560 字符处截断，别把触发词放尾巴。

落盘：一条物理行、整行双引号、内部不出现英文双引号、文件无 BOM。

验收三件：触发语回放（5 到 10 条真实说法各落到哪个技能）、近邻相似度（最高那几对能一句话说出差异）、截断检查（按 560 字符切开后核心能力还在不在）。

细则、样例、出处 → [`references/description.md`](references/description.md)

**完成判据**：每条 description 有原话触发、有边界、过了回放，且没被截断。

## 质量红线

任一条不满足就停下，不交半成品：

1. 每条能力有可回查的锚点；引文 ≤150 字（英文 ≤100 词）
2. 每张卡六段齐全；A1 不冒充材料实例
3. 材料不在手就停下要材料，不凭记忆补
4. 没通过盲测的能力不进 skills 目录
5. 同一份材料不要同时装入口和独立 skill 去覆盖同一意图，二选一
6. `reference` 与 `needs_review` 有实际去向，不在交付里消失
7. 缺口照实写：「材料未覆盖」比编一条方法好
8. description 有原话触发与边界，过了触发语回放；没过不许落盘

## 常见失手

- 把摘要、导读、笔记当交付，，那不是能力
- 一次拆十几个 skill 塞给用户，，先给入口，有证据再拆
- 会话来源里把 agent 自己的即兴发挥写成规则，，只收用户确认过的

## 指针

- [`references/sources.md`](references/sources.md)：文档 / 网页 / 会话的取料、锚点、清洗、风险
- [`references/extraction.md`](references/extraction.md)：五路职责、候选字段、分块与降级
- [`references/verification.md`](references/verification.md)：三关、四类去向、覆盖审计、晋级门
- [`references/cards.md`](references/cards.md)：六段细则、串联、direct / router 两种形态
- [`references/testing.md`](references/testing.md)：盲测、输出评测、落盘与安装
- [`references/description.md`](references/description.md)：description 的写法、近邻去冲突、落盘坑与验收
- [`evals/cases.md`](evals/cases.md)：该触发 / 不该触发的样例，改 description 时对着看
- [`templates/`](templates)：OVERVIEW / capability / router / test-prompts
- `scripts/read-session.mjs`：导出 DSH 会话逐字稿（`--list` / `--session` / `--current`）
- `scripts/check-skill.mjs`：装前机械校验

方法论移植自 cangjie-skill 的 RIA-TV++（Adler 结构阅读 + 五路并行提取 + 三重验证 + RIA 能力卡），按文本文档、网页、会话历史三种来源做了适配。
