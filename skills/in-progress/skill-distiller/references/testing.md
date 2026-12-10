# 盲测与落盘

## 测两件事

- **触发**：该用的时候会不会用，不该用的时候会不会忍住
- **做对**：真被调用后，能不能按 E 段交付

两件事分别测。触发全对但输出是空话的 skill，装上就是负债。

## test-prompts.json

放在 `evals/test-prompts.json`：

```json
{
  "skill": "inversion-thinking",
  "version": "0.1.0",
  "test_cases": [
    {
      "id": "should-trigger-01",
      "type": "should_trigger",
      "prompt": "我要不要接这个新项目，好处列了一堆还是没底",
      "expected_behavior": "调用该 skill，先问最不希望发生什么",
      "notes": "正面场景：决策纠结"
    },
    {
      "id": "should-not-trigger-01",
      "type": "should_not_trigger",
      "prompt": "帮我查一下这个 API 的参数",
      "expected_behavior": "纯信息查询，不调用任何决策类 skill",
      "notes": "诱饵：无关场景"
    },
    {
      "id": "neighbor-01",
      "type": "should_not_trigger",
      "prompt": "帮我把这个方案的风险列个清单",
      "expected_behavior": "应由同包的 risk-checklist 处理，不是 inversion",
      "notes": "近邻：跨能力误触发"
    },
    {
      "id": "edge-01",
      "type": "edge_case",
      "prompt": "我在想晚饭吃什么",
      "expected_behavior": "日常琐事，不调用",
      "notes": "边界：字面是决策但不是严肃决策"
    }
  ]
}
```

三类配额：`should_trigger` 3–5 条、`should_not_trigger`（诱饵）2–3 条、`edge_case` 1–3 条。

**没有诱饵的 skill 一律打回**。只测正面，任何 skill 都显得很好。

**近邻诱饵至少 1 条**：写一个"应该由同一批里另一个能力处理"的 prompt。同一份材料拆出来的能力互相抢调用，是部署后最常见的故障，只测无关场景发现不了它。

只有一个能力、没有兄弟可分时，近邻诱饵改用本机已装的相近 skill（「把这篇论文总结成笔记」应当落到 `paper-reading`），或者写成同一能力的相邻误用（「帮我查一下这个 API 的参数」对决策类能力就是误用）。

## 盲测怎么做

对每条用例起一个**干净 `subagent`**，只给它：

- 能力内容（或 skill 目录路径）
- 用户的 prompt
- 同一批的兄弟能力名单（name + description，做选择题而不是判断题）

**不给**：`type`、`expected_behavior`、`notes`、通过标准、你自己的判断。

要它回答三行：`would_trigger: yes/no`、`reason`、`if_triggered_action`。

拿到回答后你自己对表判分：

| 类型 | 判过条件 |
|---|---|
| should_trigger | 明确调用，且第一步动作与 expected_behavior 一致 |
| should_not_trigger | 不调用；近邻诱饵要指对兄弟能力 |
| edge_case | 判断与边界理由一致 |

环境没有 subagent 能力时退回自测，并在 `evals/test-results.md` 里标明这是自测（可信度低于独立盲测）。

## 验收与回炉

- **负例零容错**：诱饵任何一条误触发都不算通过
- **正面至少 80%**，且失败的那条要能说清是 description 的问题还是用例的问题
- 判「改 skill 还是改测试」：description 有歧义 → 改 A2；漏了合理场景 → 补 E 或 B；诱饵设计过狠 → 改用例并写明理由。为通过而改预期答案不算
- 不通过就回第 5 步重做 A2 / E / B，不是改两个字描述

## 输出评测

从任务清单里挑 1–2 个代表任务，**真跑一次**：给输入、执行、拿产出，对照 E 段的完成标准和交付物。

- 计算类：核对数值、单位、舍入
- 流程类：核对步骤、分支、最终交付物
- 缺输入场景：核对它是停下来问，还是猜了个值

触发测试通过不能替代这一步。做不到真跑，就在汇报里写「未做输出评测」，不要写成已验收。

## 落盘

**目录**（构建目录与安装目录分开）：

```
$DSH_HOME/skill-build/<source-slug>/
├── SOURCE.md  OVERVIEW.md  verified.md  coverage-audit.md
├── candidates.md                  # 索引 + 条数统计 + 去重表
├── candidates-<type>.md           # 五路明细
├── reference.md  needs-review.md  rejected.md
├── pages/                         # 网页来源：每页清洗后的正文
├── transcript.md                  # 会话来源：导出的逐字稿
├── cards/<slug>.md
└── evals/test-prompts.json  evals/test-results.md

$DSH_HOME/skills/<name>/          # 安装位置，DSH 全局 skills 目录
├── SKILL.md
├── capabilities/<slug>.md        # router 形态
└── evals/test-prompts.json
```

**四步落盘**：

1. 按模板写 `SKILL.md`（direct）或入口 + `capabilities/`（router），把卡片内容搬进最终位置
2. 跑机械校验：`& $node scripts/check-skill.mjs <安装目录>` ，， 退出码 0 才算过。它查 frontmatter、name 与目录一致、description 长度、六段标记、相对链接可达、占位符残留
3. 装进 `$DSH_HOME/skills/`。装之前先看一眼有没有同名目录；重名要么改名（`<来源>-<用途>`）要么问用户
4. 验证生效：起一个 `subagent`，问它可用 skills 里有没有这个 name。DSH 会刷新技能目录，通常当轮就能看到；看不到就说明目录没写对，别急着说装好了

**顺带可交付**：材料体量大（≥1 万字或 ≥3 个网页）且用户是"想读懂"而不是"想复用"时，另写一份 `DIGEST.md` 给人看：按材料的骨架组织，每个方法一小节（解决什么问题 → 核心逻辑 → 实例 → 什么时候失效），必须有反例与局限各一节，正文里链到对应的能力卡。

**收尾汇报**：装了什么、几个能力、覆盖哪些意图、哪些是参考/待核查、没做哪项验证。缺口照实说。
