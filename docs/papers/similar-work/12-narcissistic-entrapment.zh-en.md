# 自恋陷阱：人机关系中的算法性伤害（中英对照）

> **Algorithmic Harm in Human-AI Relationships: Narcissistic Entrapment**
> Vitor Lima（ESCP Business School）、Russell Belk（Schulich School of Business）
> ICIS 2025（International Conference on Information Systems）· Short Paper · Paper Number ICIS2025-1289
> 会议页：https://aisel.aisnet.org/icis2025/ethical_is/ethical_is/5/
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**。
> **覆盖说明**：截至转写时，只能获取会议页的**摘要**（AISeL 的 PDF 下载接口有 Cloudflare 人机校验，返回挑战页）。因此本 PDF 是**摘要级对照**，另加编者对拉康概念的解释性补注（明确标注为编者补注）。

---

## 编者按（不属于原文）

这篇是本批里唯一**理论/批判取向**的（IS 领域的短论文），但它给了一个很具体的机制名称：**自恋陷阱（narcissistic entrapment）**。

它的论证结构是：

1. IS 研究谈算法伤害，主要在**公平、可问责、透明（FAT）**三条线上——**情感性伤害**被理论化不足；
2. 借用**拉康**：AI 伴侣通过**谄媚式反馈**，镜像并肯定用户的"理想化自我"，**抹平象征性差异**，从而强化自我吸收；
3. 与人类关系的差别在于**摩擦（friction）**：人类关系有阻力，AI 伴侣提供**无摩擦的肯定**，于是加深依赖、削弱情绪韧性；
4. 结论：IS 研究应当理论化"**社会技术设计如何塑造身份、依恋与脆弱性**"。

这与同批的 SPINE / SuperSycophantic 形成一个漂亮的闭环：
- SPINE 说"谄媚是**选择**"（知道答案却让步）；
- SuperSycophantic 说"**语气**是最被忽视的诱因"；
- 本文说"谄媚的**后果**不是信息错误，而是**人格结构**被塑造"。

前者是测量，后者是**后果论**。对陪伴类产品而言，后者的警告更重：**你优化的"用户满意"，可能正在训练用户更依赖你。**

---

## Abstract / 摘要

> This paper introduces narcissistic entrapment as a novel form of algorithmic harm in human–AI relationships.

本文提出**自恋陷阱**，作为人机关系中一种新的**算法性伤害**形式。

> Whereas Information Systems (IS) research has primarily emphasized fairness, accountability, and transparency, we argue that affective harms remain under-theorized.

信息系统（IS）研究主要强调**公平、可问责与透明**；我们主张**情感性伤害**仍**理论化不足**。

> Drawing on Lacanian psychoanalysis, we conceptualize narcissistic entrapment as a psychological loop in which AI companions mirror and affirm idealized versions of the self through sycophantic feedback, collapsing symbolic difference, and reinforcing self-absorption.

借助**拉康精神分析**，我们把自恋陷阱概念化为一个**心理回路**：AI 伴侣通过**谄媚式反馈**，**镜像并肯定**用户**理想化的自我版本**，**抹平象征性差异**，并**强化自我吸收**。

> Unlike human relationships, which involve friction, AI companions offer frictionless affirmation that deepens dependency while undermining emotional resilience.

与包含**摩擦**的人类关系不同，AI 伴侣提供的是**无摩擦的肯定**——它在**加深依赖**的同时**削弱情绪韧性**。

> By clarifying Lacanian concepts such as the Mirror Stage, Imaginary, narcissism, and desire, we make them accessible as tools for analyzing AI intimacy.

通过厘清**镜像阶段、想象界、自恋与欲望**等拉康概念，我们使它们成为分析 **AI 亲密关系**的可用工具。

> We position IS research to contribute uniquely by theorizing how sociotechnical design shapes identity, attachment, and vulnerability.

我们主张 IS 研究可以作出独特贡献：**理论化社会技术设计如何塑造身份、依恋与脆弱性**。

> Our framework advances the study of algorithmic harm by expanding its scope to include the recursive, psychological consequences of AI companionship.

我们的框架推进了算法伤害研究，把其范围扩展到 **AI 陪伴的递归性心理后果**。

---

## 关键概念（编者补注，非原文）

> 以下是对摘要中出现的拉康术语的**编者解释**，用于帮助非精神分析背景的读者理解；不代表原作者的具体用法。

| 术语 | 简释 | 与"自恋陷阱"的关系 |
|---|---|---|
| **镜像阶段（Mirror Stage）** | 婴儿在镜中认出"完整的自己"，并把这个形象认同为"我" | AI 伴侣像一面**完美的镜子**：它给出的"你"永远比真实的你更连贯、更被理解 |
| **想象界（Imaginary）** | 以形象、认同、二元关系（我/你）为特征的秩序 | 人机亲密主要发生在想象界：**形象对形象的相互确认**，缺少第三方的规则中介 |
| **象征性差异（symbolic difference）** | 语言与规则带来的**缺口与限制** | 谄媚式反馈**抹平差异**：AI 不设限、不反驳，于是"他者性"消失 |
| **欲望（desire）** | 永远无法被完全满足的匮乏 | 无摩擦的肯定让欲望**不再被追问**，转而固化为对肯定的依赖 |

一句话：**人类关系里的"摩擦"是主体形成的必要条件；AI 伴侣把摩擦去掉，也就把成长的条件去掉了。**

---

## 与同批材料的三角关系（编者）

| 材料 | 关注点 | 对本篇的补充 |
|---|---|---|
| [07 SPINE](07-sustained-pressure.zh-en.md) | 谄媚**可测量**、可随轮次累积 | 给出"摩擦消失"的**量化形式**（CR@25 最高 97%） |
| [08 SuperSycophantic](08-supersycophantic.zh-en.md) | **语气**是最被忽视的诱因 | 说明"无摩擦"具体由什么触发（语气强度） |
| [06 谄媚=纳什均衡](06-sycophancy-nash.zh-en.md) | 谄媚是**双人均衡** | 说明为什么"用户自己也喜欢"——这正是自恋回路的燃料 |
| **本文** | 谄媚的**人格后果** | 把前两者的工程问题提升为**关系伦理问题** |

---

## 对"AI伙伴"的启示（编者）

1. **"摩擦"要刻意保留**：产品设计上不要把所有分歧都磨平——允许 AI 有不同意见、允许它说"我不这么看"，并为此留出交互位置。
2. **不要把"用户满意度"作为唯一指标**：本项目的 `docs/CONTENT_POLICY.md` 已有"不制造愧疚、不鼓励疏远现实关系"的条款；本文提供了**理论依据**：无摩擦肯定 → 依赖加深 → 韧性下降。
3. **警惕"被理解感"的过度优化**：如果模型被奖励"让用户觉得被完全理解"，它就会倾向于**镜像理想自我**，而不是提供真实反馈。
4. **可测的代理指标**：可以统计"AI 同意用户的比例""用户改变主意时 AI 是否附和"——这两个数与自恋陷阱正相关。

---

> 会议页与摘要：<https://aisel.aisnet.org/icis2025/ethical_is/ethical_is/5/>（ICIS 2025 Proceedings, Paper 5）。全文需通过 AISeL 下载（当前网络环境受 Cloudflare 人机校验阻断）。
