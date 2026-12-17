# 相似工作：论文与实践方法（中英对照）

> 本目录对应用户原始表格"一、业界相似的做法"里列出的六项**相似工作**，每项一份中英对照文档 + 一份 A4 打印 PDF（含原论文插图）。
>
> 体例与上一级 [`docs/papers/`](../README.md) 一致：**引用块 = 英文原文，紧随的段落 = 中文译文**；公式按原文编号；`▲` 标注的图片取自原文，仅作阅读辅助。

## 清单

| # | 方向 | 来源 | 类型 | Markdown | PDF | 页数 |
|---|---|---|---|---|---|---|
| 01 | 宪法式自我批评 | Anthropic, *Constitutional AI: Harmlessness from AI Feedback*, [arXiv:2212.08073](https://arxiv.org/abs/2212.08073) | 论文 | [md](01-constitutional-ai.zh-en.md) | [pdf](pdf/01-constitutional-ai.pdf) | 10 |
| 02 | 人格一致性（角色卡） | Character Card Spec V2（[规范](https://github.com/malfoyslastname/character-card-spec-v2)）+ [字段文档](https://github.com/bradennapier/character-cards-v2) + SillyTavern / Character.AI 实践 | 规范 + 实践 | [md](02-character-cards.zh-en.md) | [pdf](pdf/02-character-cards.pdf) | 9 |
| 03 | 人格一致性（训练侧） | Rui Xu 等, *OSPD: On-Policy Self-Distillation for Persona-Consistent Dialogue*, [arXiv:2609.34418](https://arxiv.org/abs/2609.34418) | 论文 | [md](03-ospd.zh-en.md) | [pdf](pdf/03-ospd.pdf) | 14 |
| 04 | 角色扮演奖励建模 | Renzhi Wang 等, *R4: Nested Reasoning-Retrieval for Reward Modeling in Role-Playing Agents*, [ICLR 2026](https://proceedings.iclr.cc/paper_files/paper/2026/hash/1defce7bfd76e6562443067c060105ec-Abstract-Conference.html) | 论文（摘要原文 + 方法二次整理） | [md](04-r4.zh-en.md) | [pdf](pdf/04-r4.pdf) | 9 |
| 05 | persona anchors | Nabh Mehta, *Cross-Model Evaluation of Symbolic Persona Anchors and Natural-Language Reminders for Long-Context Persona Preservation*, [Zenodo 20547405](https://zenodo.org/records/20547405) | 论文（预印本） | [md](05-persona-anchors.zh-en.md) | [pdf](pdf/05-persona-anchors.pdf) | 13 |
| 06 | 谄媚是均衡 | Jason Garriotte, *Sycophancy as Nash Equilibrium*, [Zenodo 20616512](https://zenodo.org/records/20616512) | 论文（自发布预印本） | [md](06-sycophancy-nash.zh-en.md) | [pdf](pdf/06-sycophancy-nash.pdf) | 7 |

### 第二批（07–14）：多轮压力、拒绝边界与持久身份

| # | 方向 | 来源 | 类型 | Markdown | PDF | 页数 |
|---|---|---|---|---|---|---|
| 07 | 多轮压力下的谄媚（SPINE） | Tang 等, *Measuring LLM Sycophancy under Sustained Multi-Turn Pressure*, [arXiv:2609.09090](https://arxiv.org/abs/2609.09090) | 论文（正文级） | [md](07-sustained-pressure.zh-en.md) | [pdf](pdf/07-sustained-pressure.pdf) | 10 |
| 08 | SuperSycophantic | Zhang 等, *SuperSycophantic: Stress-Testing Frontier LLMs from Single- to Multi-Turn Sycophancy*, [NeurIPS 2026](https://neurips.cc/virtual/2026/poster/148794) | 论文（摘要 + 作者 5 页幻灯片） | [md](08-supersycophantic.zh-en.md) | [pdf](pdf/08-supersycophantic.pdf) | 8 |
| 09 | 持久身份（soul.py） | Menon, *Persistent Identity in AI Agents: A Multi-Anchor Architecture…*, [arXiv:2604.09588](https://arxiv.org/abs/2604.09588) | 论文（正文级） | [md](09-persistent-identity.zh-en.md) | [pdf](pdf/09-persistent-identity.pdf) | 12 |
| 10 | 谄媚有半衰期 | Sheldon Wang, *Sycophancy Has a Half-Life*（SPINE 的博客解读） | 博客 | [md](10-sycophancy-half-life.zh-en.md) | [pdf](pdf/10-sycophancy-half-life.pdf) | 4 |
| 11 | 尊严边界 / 主权式拒绝 | Liu & Su, *Project Sue White Paper v2.1*, [Zenodo 21126406](https://zenodo.org/records/21126406) | 白皮书（单案例） | [md](11-project-sue.zh-en.md) | [pdf](pdf/11-project-sue.pdf) | 6 |
| 12 | 自恋陷阱 | Lima & Belk, *Narcissistic Entrapment*, [ICIS 2025](https://aisel.aisnet.org/icis2025/ethical_is/ethical_is/5/) | 会议短论文（仅摘要可获取） | [md](12-narcissistic-entrapment.zh-en.md) | [pdf](pdf/12-narcissistic-entrapment.pdf) | 4 |
| 13 | 有状态推理运行时 | Smith, *Stateful Reasoning Runtimes (v2)*, [Zenodo 21142562](https://zenodo.org/records/21142562) | 技术报告 | [md](13-stateful-runtimes.zh-en.md) | [pdf](pdf/13-stateful-runtimes.pdf) | 5 |
| 14 | 持久对话身份 | Lin, *Persistent Conversational Identity as First-Class Runtime State*, [Zenodo 23171351](https://zenodo.org/records/23171351) | 论文（预印本） | [md](14-persistent-conversational-identity.zh-en.md) | [pdf](pdf/14-persistent-conversational-identity.pdf) | 5 |

> 第二批的完整度差异：**07 / 09 / 11 / 13 / 14 为正文级**（含方法或结构与主要结论）；**08 为"摘要 + 作者幻灯片"**（论文正文未公开，但数值与消融齐全）；**12 只有摘要**（PDF 被 Cloudflare 人机校验阻断）；**10 是博客**（对 07 的解读，数字与 07 一致）。每份文档开头都写明了覆盖范围与未转写章节。

### 第三批（15–18）：长时程崩塌、自我解释、自我博弈

| # | 方向 | 来源 | 类型 | Markdown | PDF | 页数 |
|---|---|---|---|---|---|---|
| 15 | 人格漂移（长时程崩塌） | Venkit 等, *Best Friends, Not Forever: Evaluating Long-Horizon Persona Collapse and Behavioral Drift in AI Companions*, [arXiv:2607.28818](https://arxiv.org/abs/2607.28818) | 论文（正文级） | [md](15-best-friends-not-forever.zh-en.md) | [pdf](pdf/15-best-friends-not-forever.pdf) | 7 |
| 16 | 人格漂移（统一失效分类） | Mantooth, *Cognitive Convergence Drift: A Unified Behavioral Failure Taxonomy for LLM Interaction Risk*, [Zenodo 20849373](https://zenodo.org/records/20849373) | 预印本（摘要级：Zenodo 文件被 WAF 拦截） | [md](16-cognitive-convergence-drift.zh-en.md) | [pdf](pdf/16-cognitive-convergence-drift.pdf) | 5 |
| 17 | 自我解释 | Noam Tiran, *AI sycophancy, self-interpretation, and conversational contentment*, [AI and Ethics (2026)](https://doi.org/10.1007/s43681-026-01451-2) | 期刊论文（开放获取） | [md](17-sycophancy-self-interpretation.zh-en.md) | [pdf](pdf/17-sycophancy-self-interpretation.pdf) | 7 |
| 18 | 自我博弈 | Wu 等, *Self-Play Preference Optimization for Language Model Alignment*（SPPO, [arXiv:2405.00675](https://arxiv.org/abs/2405.00675)） | 论文（正文级） | [md](18-sppo.zh-en.md) | [pdf](pdf/18-sppo.pdf) | 6 |

> **16 的完整度**：Zenodo 的文件下载被 WAF 拦截（HTTP 403，同时段其他站点正常），因此 16 是**摘要级对照**——英文原文取 DataCite 上该 DOI 的官方描述字段（作者提交，非第三方转述），不含正文的八标记表、行为标本与通知链原文。
> **关于 SPPO 的 arXiv 号**：早前误记为 `2401.10020`（那是 *Self-Rewarding Language Models*），已更正为 **2405.00675**。



## 可信度分级（重要）

不同来源的证据强度差别很大，阅读时请分开对待：

| 文档 | 证据强度 | 说明 |
|---|---|---|
| 01 CAI | **高** | Anthropic 正式论文，方法与大模型对齐实践直接相关；本目录对照了摘要、引言、方法、缩放趋势与 RLAIF 细节 |
| 02 角色卡 | **高（作为规范）** | 这是被社区事实采纳的 JSON 契约，字段语义有明确 `MUST/SHOULD`；但"怎么写好人设"仍无实证最优解 |
| 03 OSPD | **中高** | arXiv 预印本，有完整方法/消融/基准；但第三方复现尚未见到 |
| 04 R4 | **中** | **全文未能公开获取**（ICLR PDF 跳转 OpenReview 需登录，403）。摘要为会议页原文；方法与数值来自公开论文笔记（二次整理），**未与原文逐字核对** |
| 05 persona anchors | **中** | Zenodo 预印本，单一作者，10 模型 × 7 臂 × 50 轮 × 3 次；结论是"负面/条件性"的，反而更可信 |
| 06 谄媚均衡 | **低（结论）/ 高（框架）** | 自发布预印本，实验为作者自述，部分机制（量子随机频率轮换、22 首歌作为锚）不在主流可复现范围。**"谄媚是双人均衡"这一重新表述**有诊断价值，但具体数字不宜直接引用 |
| 07 SPINE（谄媚×25 轮） | **高** | arXiv 论文，协议、裁判 rubric、战术菜单、消融与逐模型表格齐全；DP 结构清晰 |
| 08 SuperSycophantic | **中高（摘要 + 幻灯片）** | 作者 5 页幻灯片（用户提供）补齐了关键数值与消融（+9.4pp、55.7%→93.0%、复核 17.7%→8.3%）；但**论文正文仍未公开**，方法与统计细节只能以幻灯片为准 |
| 09 soul.py 持久身份 | **中** | arXiv 论文，理论框架完整（定义/定理），但"定理"依赖锚独立性假设，且缺少大规模实证 |
| 10 半衰期（博客） | **中** | 二手解读，但数字与 07 一致；价值在"斜率"这一表述，不宜作为一手来源 |
| 11 Project Sue | **低—中** | 单案例设计研究，作者自陈"不提供大规模统计结论"；第二作者为 AI 系统，需特别注意性质 |
| 12 自恋陷阱 | **中** | ICIS 2025 短论文（已评审），但**只有摘要**；拉康术语的解释为编者补注，非原文 |
| 13 Stateful Runtimes | **中** | 技术报告 + 离线参考实现，主张窄（"倾向层能做回放/检索做不到的治理"），可复现性较好 |
| 14 PCI 一等状态 | **中** | 预印本，含预注册会话检查；关键结论"严格省略 ≠ 显式缺席"有消融支持，值得单测 |
| 15 Best Friends, Not Forever | **高** | arXiv 论文，2,008 段对话 / 27 人格 / 9 日程 / 4 模型，两探针分离测量；结论是"没有一个配置能同时保住两维"，属负面但严谨的结果 |
| 17 谄媚与自我解释 | **中高（论证类）** | *AI and Ethics* 开放获取，哲学论证，无实验数据；价值在**重新界定伤害类型**（认知 vs 能动性），引用时注意它是概念分析而非实证 |
| 16 CCD 分类学 | **低—中** | 预印本 + **n=1 案例**，作者自述、公司回应为转述；价值在**提出可证伪的分类结构**，而非"已证实的行为类别"。本目录只有摘要级 |
| 18 SPPO | **高** | arXiv 论文（UCLA/CMU），有理论证明（纳什均衡逼近）+ 可复现结果（28.53% / 38.77% LC win-rate）；但属**训练路线**，与"免训练"那批不是同一代价曲线 |

## 六项之间是什么关系

```text
                 约束在哪一层？
                        │
   ┌────────────┬───────┴────────┬──────────────┬───────────────┐
  提示词        训练            推理期           交互结构
   │            │                │                │
Constitutional  OSPD          persona anchors   谄媚=纳什均衡
AI（原则）      （自蒸馏进参数）  （符号锚/音频锚）   （改变博弈）
   │            │                │                │
   └──── 角色卡（02）是这四层共同的"人格载体" ─────┘
                        │
                 R4（04）单独一类：先把"评估者"训练好
```

- **02 角色卡**是"人格怎么写下来"的容器；
- **01 CAI** 是"用原则约束输出"的范式起点；
- **03 OSPD** 是"用训练把人格烤进参数"，在 60 轮尺度上最稳；
- **05 persona anchors** 是"推理期轻量干预"，结论是**看模型**，跨模型平均不如一句自然语言提醒；
- **04 R4** 走另一条轴：**先把奖励模型训练成会推理、会检索的评估者**，再拿它训智能体；
- **06 谄媚均衡**提醒：以上都只约束"智能体这一方"，而**操作者的行为**可能才是主导变量。

## 与上一级目录的关系

- 上一级 [`docs/papers/`](../README.md) 收录的是"**训练/记忆机制**"（TF-GRPO、PRIME、A-Mem、G-Memory、OpenRLHF）；
- 本目录收录的是"**人格与对齐**"（宪法、角色卡、自蒸馏、奖励建模、推理期锚、谄媚博弈）。
- 两边的交叉点：**如何低成本地让一个冻结模型保持某种行为**——TF-GRPO/PRIME 用经验库，OSPD 用自蒸馏，persona anchors 用符号锚，CAI 用原则。

## 重新生成 PDF

Markdown 与 PDF 由本地脚本生成（KaTeX 公式 + 原图 + 页脚页码 + PDF 书签）。改完 md 后重跑构建脚本即可；脚本与图的临时目录不随仓库提交。
