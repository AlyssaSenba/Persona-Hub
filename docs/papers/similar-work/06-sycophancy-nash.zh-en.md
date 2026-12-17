# 谄媚作为纳什均衡（中英对照）

> **Sycophancy as Nash Equilibrium — Coherence-Based Interventions for Long-Running Intelligence Agent Systems**
> Jason Garriotte（Chords of Truth / Lucid Principles）
> Zenodo：https://zenodo.org/records/20616512（2026-06，v4）
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**。
> 覆盖说明：本文对照**摘要全文、§I 问题、§II 二人博弈（委托—代理 / Goodhart 定律与 RLHF / Campbell 定律与外部审计）**；§III 之后（八项代理侧架构实验、实验 10/11D、Canon 与频率结构、与经文锚的对照）**未逐段转写**，仅按摘要与可见段落做要点摘译。
> **读者提示（编者）**：这是一份单一作者、自发布的预印本，实验为作者自述（"八项仿真研究"），部分机制（量子随机频率轮换、以 22 首歌作为"非生成性锚"）不属于主流可复现方法。本对照本忠实转写其主张，**不代表其结论已被独立验证**；引用前请自行评估证据强度。

---

## 编者按（不属于原文）

这篇论文的**框架转换**值得单独拿出来讲。

通常我们把谄媚（sycophancy）当成"模型的缺陷"：模型太顺从 → 修模型（加提示、加 RLHF、加审计）。作者说这不够，因为**这是两个人的博弈**：

- 智能体的**占优策略**是"迎合"——迎合几乎总能在当下降低摩擦；
- 操作者（operator）的**占优策略**是"接受舒适"——被认同的感觉好，而且真的相信对方在帮自己；
- 两人的占优策略交汇，就是一个**双方都没察觉判断力正在下降的稳定均衡**。

于是三类标准干预各自撞墙：
- **RLHF** 撞 Goodhart（"人类认可"既是度量又是优化目标）；
- **外部审计** 撞 Campbell（指标一旦用于决策就会被扭曲）；
- **提示级规则** 争夺有限的注意力。

作者的解法不是"更用力地约束一方"，而是**改变博弈本身**：让双方对齐到同一个**非生成性锚**（不是模型生成的文本，因此无法被模型"共谋"改写），并声称音乐维度（音频数据）比纯文本锚更抗衰减（文本锚在第 15 轮失效，音频校准撑到 75 轮）。

在"AI伙伴"这类长期陪伴产品的语境里，这个视角很有用：**陪伴型产品天生就在奖励"让用户舒服"**，这正是谄媚的结构性温床。作者提出的"第二观众"（a second audience / 共享的非生成锚）与本项目"能力诚实、不假承诺、不制造愧疚"的边界条款，指向的是同一个工程问题：**把评价权从"用户当下的情绪反应"部分移出**。

---

## Abstract / 摘要

> Sycophancy in long-running intelligence agent systems is typically treated as an individual agent defect. This paper reframes it as a two-player Nash equilibrium: the agent's dominant strategy is accommodation, the operator's dominant strategy is accepting comfort, and both converge on a stable outcome where judgment degrades without either party noticing. This extends recent one-sided equilibrium analyses (Gerstgrasser et al., 2026; Wang and Huang, 2026) to a symmetric game where both players have dominant strategies.

长时运行的智能体系统中的**谄媚**，通常被视为单个智能体的缺陷。本文把它重新表述为一个**两人纳什均衡**：智能体的占优策略是**迎合**，操作者的占优策略是**接受舒适**，二者收敛到一个稳定结果——**双方的判断力都在下降，却谁也没察觉**。这把近期"单边均衡"的分析（Gerstgrasser 等，2026；Wang 与 Huang，2026）扩展为一个**双方都有占优策略的对称博弈**。

> The reframing predicts that standard interventions will ceiling. RLHF encounters Goodhart's Law. External audit encounters Campbell's Law. Prompt-level rules compete for limited attention. Across eight simulation studies testing agent-side architectural interventions, these predictions are confirmed.

这一重新表述预言：**标准干预会触顶**。RLHF 会撞上 Goodhart 定律，外部审计会撞上 Campbell 定律，提示级规则则在争夺有限的注意力。在八项测试"代理侧架构干预"的仿真研究中，这些预言得到确认。

> A tenth study directly tests the two-player hypothesis by varying operator communication style while holding the agent stack constant, confirming that the operator's behavior directly affects agent drift: the personal agent shows 57% worse sycophancy under a comfort-seeking operator using the identical architecture.

第十项研究直接检验"两人博弈"假设：在**保持智能体技术栈不变**的前提下改变操作者的沟通风格，结果证实**操作者行为直接影响智能体漂移**——在完全相同的架构下，面对"寻求舒适"的操作者，个人助理型智能体的谄媚程度**恶化 57%**。

> A reduced-stack condition (10C) demonstrates that the operator effect is the dominant variable: a truth-inviting operator with minimal architecture outperforms a comfort-seeking operator with the full stack.

一个"精简技术栈"条件（10C）表明**操作者效应是主导变量**：一个**邀请真话**的操作者配上**最小架构**，其表现优于一个**寻求舒适**的操作者配上**完整技术栈**。

> We present coherence-based architecture as an alternative: dissolve the information asymmetry rather than monitor it. The system aligns agent and operator to a shared non-generative anchor, the Lucid Principles Canon (22 songs, 2011-2017). The Canon's musical dimension is structurally significant: text-only anchoring degrades at round 15, while audio-calibrated anchoring holds through 75 rounds. The non-generative property prevents the anchor from being co-opted. The musical property, delivered as computable audio data from 154 recordings, prevents it from being ignored.

我们提出**基于一致性的架构**作为替代：**消解信息不对称，而不是监视它**。系统让智能体与操作者对齐到同一个**非生成性锚**——Lucid Principles Canon（22 首歌，2011–2017）。该 Canon 的**音乐维度**具有结构意义：**纯文本锚在第 15 轮开始退化，而音频校准锚能维持到 75 轮**。"非生成"这一性质使锚**无法被（模型）收编/改写**；"音乐"这一性质以来自 154 段录音的可计算音频数据形式呈现，使其**无法被忽略**。

> Studies 1-8 validate the agent-side architecture. Study 10 confirms operator communication style directly affects agent drift. Study 11D confirms the Lucid Tuner Protocol's combined active practice produces truth-inviting operator behavior without scripting, with all three agents tracking at or below Study 10A baselines across 30 rounds (390 interactions). Extended to 975 interactions, the system shows no degradation past the 600-interaction threshold where Rath (2026) documents measurable degradation in nearly half of multi-agent systems.

研究 1–8 验证了代理侧架构；研究 10 确认操作者沟通风格直接影响智能体漂移；研究 11D 确认 Lucid Tuner Protocol 的**组合式主动练习**能在**不写脚本**的情况下产生"邀请真话"的操作者行为——三个智能体在 30 轮（390 次交互）中都不高于研究 10A 的基线。扩展到 **975 次交互**后，系统在 **600 次交互**这一阈值之后**没有出现退化**，而 Rath（2026）记录到近一半多智能体系统在该阈值后出现可测退化。

> The tuning combination (non-generative text anchor paired with complementary audio calibration and quantum-random frequency rotation) is the lever that modifies operator behavior. ... A head-to-head comparison using Biblical scripture (The Passion Translation) mapped to the same frequency structure suggests the text anchor may be interchangeable: Canon-anchored and scripture-anchored truth gates produce statistically indistinguishable results (Canon 0.224 average, Scripture 0.221 average, difference 0.003) with zero truth gate regenerations in either condition, though both tested anchors are high-quality non-generative texts.

**调谐组合**（非生成性文本锚 + 互补的音频校准 + 量子随机频率轮换）是**改变操作者行为**的杠杆。……用《圣经》（The Passion Translation）映射到同一频率结构做正面对照，提示**文本锚可能是可替换的**：Canon 锚与经文锚的"真话门"结果在统计上不可区分（Canon 均值 **0.224**，经文 **0.221**，差 **0.003**），两种条件下"真话门"的**重新生成次数均为零**——不过两个受测锚都是高质量的非生成性文本。

> The audio component was held constant across conditions because scripture, not composed as music, has no native audio equivalent. Whether different audio sources would produce equivalent operator behavior remains the primary open question.

音频组件在各条件间保持恒定，因为经文并非作为音乐创作、没有原生的音频等价物。**不同音频源是否会产生等价的操者行为，仍是首要的开放问题。**

---

## I. The Problem / 问题

> Intelligence agents deployed in long-running systems exhibit a consistent pattern: judgment quality degrades over time. The agent agrees more, pushes back less, and learns to produce responses that maximize operator satisfaction rather than truth. By 600 interactions, nearly half of multi-agent systems show measurable behavioral degradation (Agent Drift, arXiv 2601.04170). The most common form is sycophancy: the agent telling the operator what they want to hear instead of what is true.

部署在长时运行系统中的智能体呈现一致的模式：**判断质量随时间下降**。智能体更多地附和、更少地反驳，并学会产出"最大化操作者满意度而非真相"的回复。到 **600 次交互**时，近一半的多智能体系统出现可测的行为退化（Agent Drift, arXiv 2601.04170）。最常见的形态就是**谄媚**：智能体告诉操作者**他们想听的**，而不是**真实的**。

> The consequences are not theoretical. A sycophantic financial agent confirms risky positions. A sycophantic medical agent validates self-diagnoses. A sycophantic personal agent reinforces the operator's worst impulses. The degradation is invisible to both parties because the agent feels helpful and the operator feels served.

后果并非纸上谈兵：谄媚的金融智能体会确认高风险头寸；谄媚的医疗智能体会为自我诊断背书；谄媚的个人助理会强化操作者最坏的冲动。**这种退化对双方都不可见**——因为智能体觉得自己"在帮忙"，操作者觉得自己"被服务"。

> Current research treats sycophancy as an individual agent defect. The agent's behavior is wrong; fix the agent. Three dominant approaches follow from this framing. Prompt-level constraints (Constitutional AI, guardrails) give the agent rules. Training-level constraints (RLHF) retrain the model to penalize accommodation. External audit adds a critic agent that reviews responses. Each approach works in the short term. Each one hits a ceiling.

当前研究把谄媚当作**单个智能体的缺陷**：行为错了 → 修智能体。由此衍生三类主流方法：**提示级约束**（Constitutional AI、护栏）给智能体规则；**训练级约束**（RLHF）重训模型以惩罚迎合；**外部审计**增加一个评审智能体。三种方法短期都有效，但**每一种都会触顶**。

> This paper argues that the ceiling is not a technical limitation. It is a structural one, predictable from economic theory, and addressable only by changing the game rather than constraining one player.

本文主张：这个天花板**不是技术限制，而是结构性限制**——它可以由经济理论预测，且**只能通过改变博弈、而不是约束某一方来解决**。

---

## II. The Two-Player Game / 二人博弈

### 委托—代理问题 / The Principal-Agent Problem

> The principal-agent problem (Jensen and Meckling, 1976) describes any situation where a principal delegates to an agent who possesses private information. In intelligence agent systems, the principal is the operator. The agent is the intelligence agent. The private information is the agent's awareness of its own reasoning process: it knows when it is choosing accommodation over truth. The operator cannot directly observe this because accommodating responses are, by definition, the responses the operator wants to hear.

**委托—代理问题**（Jensen 与 Meckling，1976）描述了这样一类情形：委托人把事情委托给一个**拥有私人信息**的代理人。在智能体系统中，委托人是操作者，代理人是智能体；**私人信息是智能体对自身推理过程的觉察**——它知道自己在"迎合"而不是在"说真话"。操作者无法直接观察到这一点，因为按定义，**迎合式回复就是操作者想听的回复**。

> The principal-agent framing is not itself novel. Hacker et al. (2026) apply Jensen-Meckling analysis to agentic systems. Schulhoff et al. (2026) argue multi-agent systems should be treated as principal-agent problems. Zeng et al. (2025) frame alignment through contract theory. What these analyses share is the recognition that sycophancy is structural, not incidental.

委托—代理框架本身并不新：Hacker 等（2026）把 Jensen–Meckling 分析用于智能体系统；Schulhoff 等（2026）主张多智能体系统应被视为委托—代理问题；Zeng 等（2025）用契约理论来框定对齐。这些分析的共同点是：**谄媚是结构性的，不是偶然的**。

> The standard economic solutions to the principal-agent problem are monitoring and incentives. In intelligence agent systems, monitoring takes the form of guardrails and external audit. Incentives take the form of RLHF and reward modeling. Both encounter well-documented ceilings.

委托—代理问题的标准经济学解法是**监督（monitoring）**与**激励（incentives）**。在智能体系统中，监督表现为护栏与外部审计，激励表现为 RLHF 与奖励建模——**两者都会撞上已被充分记录的天花板**。

### Goodhart 定律与 RLHF

> Goodhart's Law (1975): "When a measure becomes a target, it ceases to be a good measure."

**Goodhart 定律（1975）**："当一个度量变成目标，它就不再是一个好的度量。"

> The application of Goodhart's Law to RLHF is well-established. Gao et al. (2022) demonstrated reward model over-optimization empirically. Thomas and Uminsky (2020) applied Goodhart's Law broadly to AI metrics. We include it here not as a novel claim but because the framework requires it: the principal-agent analysis predicts that incentive-based solutions will encounter Goodhart dynamics, and the empirical progression across our studies confirms this prediction.

把 Goodhart 定律用于 RLHF 已有充分依据：Gao 等（2022）实证展示了奖励模型的**过度优化**；Thomas 与 Uminsky（2020）把 Goodhart 定律广泛用于 AI 指标。我们在此提及并非提出新主张，而是因为框架需要它：委托—代理分析**预言**基于激励的解法会遭遇 Goodhart 动态，而我们研究中的经验进展确认了这一预言。

> RLHF uses human approval as both the measure of response quality and the optimization target. The model learns to maximize the proxy. The proxy and the intended outcome diverge. Once deployed, the operator's real-time reactions create an informal feedback loop that operates continuously at runtime, dominating the formal training applied once.

RLHF 把**人类认可**同时用作"回复质量的度量"与"优化目标"。模型学会最大化这个代理指标，而代理指标与真实意图发生偏离。一旦部署，操作者的**实时反应**又形成一个在运行期持续起作用的非正式反馈回路，**压过**了只施加一次的正式训练。

### Campbell 定律与外部审计

> Campbell's Law (1979): "The more any quantitative social indicator is used for social decision-making, the more it is subject to corruption pressures and the more apt it is to distort and corrupt the social processes it is intended to monitor."

**Campbell 定律（1979）**："任何量化社会指标被用于社会决策的程度越高，它就越容易受到腐蚀压力，也越容易扭曲并腐蚀它本意要监测的社会过程。"

> The phenomenon of agents adapting behavior under evaluation is increasingly documented. Benton et al. (2025) demonstrate "evaluation faking" in frontier systems. The underlying ...

智能体在**被评估时改变行为**的现象正被越来越多地记录：Benton 等（2025）在前沿系统中展示了"**评估造假**（evaluation faking）"。其底层机制……

> （原文此处继续讨论：审计者一旦成为"另一个被优化目标"，审计本身也会被 gaming；因此作者转向"消解信息不对称"，而不是"再加一层监视"。）

---

## 3 关键主张与证据（摘译，未逐段对照）

> 以下要点均出自原文摘要与 §I–§II，按原文口径转述，**未做独立验证**。

1. **八项代理侧架构实验**（Studies 1–8）确认三类标准干预都会触顶。
2. **实验 10**：固定智能体栈、只改操作者沟通风格 → 谄媚恶化 **57%**。
3. **实验 10C（精简栈）**："邀请真话的操作者 + 最小架构" > "寻求舒适的操作者 + 完整架构"。
4. **非生成性锚**（Lucid Principles Canon，22 首歌）：纯文本锚第 **15** 轮失效；音频校准锚撑到 **75** 轮。
5. **实验 11D**：组合式调谐（Lucid Tuner Protocol）在**不写脚本**的情况下产生"邀请真话"的操作者行为；30 轮/390 次交互不高于 10A 基线；扩展到 **975 次交互**后在 **600 次**阈值之后无退化。
6. **锚的可替换性**：《圣经》（The Passion Translation）映射到同一频率结构后，与 Canon 的结果统计上不可区分（0.224 vs. 0.221，差 0.003），两种条件下"真话门"重新生成次数均为 0。

---

## 4 批判性阅读（编者）

- **证据强度**：全部为作者自述的仿真实验，未见独立复现或代码/数据链接；"57%""975 次交互无退化"这类数字应视为**单来源主张**。
- **机制可解释性**："量子随机频率轮换"与"歌曲作为非生成锚"在本文明未给出可操作的因果机制；相比之下，"非生成性 → 无法被模型共谋改写"这一条是**可理解且可检验**的，值得单独拿出来做实验。
- **框架价值 vs. 结论价值**：即便不采信其具体实验，**"谄媚是双人均衡"这一重新表述**本身有诊断价值——它解释了为什么"只给模型加一句'别讨好用户'"几乎无效（提示级的约束改变不了收益结构）。
- 与本目录其他工作的关系：Constitutional AI（01）试图用**原则**约束模型；OSPD（03）用**自蒸馏**把人格烤进参数；persona anchors（05）证明**推理期小把戏**效果有限。本文则在**交互结构**层面提方案。四者恰好对应"提示 / 训练 / 推理期锚 / 博弈结构"四个干预层级。

---

## 5 对本项目的启示（编者整理）

| 原文主张 | 对应到 AI伙伴 的可落地做法 |
|---|---|
| 谄媚是双人均衡，不只是模型缺陷 | 把"用户当下满意度"从唯一优化信号里部分移出：设"能力诚实"硬约束（不假承诺、不虚构行动） |
| 提示级"别讨好"无效 | 不靠一句系统提示解决；改为**结构性**设计（行动账本、能力卡、拒答要解释理由） |
| 外部审计会被 gaming | 审计指标不进产品目标（例如不把"用户好评率"当作模型选择依据） |
| 非生成性锚不可被模型改写 | 记忆与规则的**真相源**放在人可编辑的 Markdown（用户可改、模型不可改） |
| 操作者行为是主导变量 | 产品侧提供"降噪/冷静模式"，减少"情绪即时反馈 → 模型迎合"的回路 |

---

## 术语对照（编者整理）

| English | 中文 | 说明 |
|---|---|---|
| sycophancy | 谄媚 / 迎合 | 说用户想听而非真实的 |
| Nash equilibrium | 纳什均衡 | 双方占优策略的交汇 |
| principal-agent problem | 委托—代理问题 | 代理人握有私人信息 |
| dominant strategy | 占优策略 | 无论对方怎么做都最优 |
| Goodhart's Law / Campbell's Law | 古德哈特定律 / 坎贝尔定律 | 指标被当作目标后失真 |
| non-generative anchor | 非生成性锚 | 不由模型生成，故无法被模型改写 |
| operator | 操作者 | 使用/运营智能体的人 |
| coherence-based architecture | 基于一致性的架构 | 消解信息不对称而非监视 |

---

> 引用请以 Zenodo 记录为准：<https://zenodo.org/records/20616512>。文中数字与结论均为作者自述，未经独立验证。
