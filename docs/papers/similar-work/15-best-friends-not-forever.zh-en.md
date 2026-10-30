# 挚友，但非永恒：AI 伴侣的长时程人格崩塌与行为漂移（中英对照）

> **Best Friends, Not Forever: Evaluating Long-Horizon Persona Collapse and Behavioral Drift in AI Companions**
> Pranav Narayanan Venkit, Akshara Prabhakar, Yu Li, Daniel Lee, Chien-Sheng Wu（Salesforce AI Research）
> arXiv:2607.28818v1（2026-07-30）｜原文：https://arxiv.org/abs/2607.28818｜基准（AnchorBench）：https://github.com/SalesforceAIResearch/AnchorBench
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**；表格数值按原文。
> 覆盖说明：本文对照**摘要、§1 引言、§2 相关工作要点、§3 研究设计（对话语料与九种交互日程）、评测探针与主要结果**；§4 之后的统计细节、附录与完整表格未逐段转写。

---

## 编者按（不属于原文）

这篇是目前这批材料里**实验规模最大、结论最"扫兴"**的一篇：2008 段对话、27 个人格、9 种交互日程、3 种记忆设置、4 个模型——结论是：

> **没有任何一个被测模型与配置，能可靠地同时保住"人格执行"与"轨迹记忆"。**

而且它把评测拆成两个**不能再混为一谈**的维度：

1. **人格执行（persona enactment）**：角色、边界、价值、风格是否还在——用 102 题的**密封问卷**（sealed questionnaire）+ 逐轮判断来测；
2. **轨迹记忆（trajectory recall）**：用户说过的事、被更新过的状态，是否还能与**反事实选项**区分开——用 110 道校准过的**反事实题**（来自 35 个对话库）来测。

结果：轨迹准确率平均只有 **44.4%**（四选一，0.355–0.636），**用户状态变化的回忆几乎是随机水平（0.214–0.250）**；而且**问卷得分与逐轮行为不一致**，还**对评审者（judge）选择敏感**。

这篇对"AI伙伴"的意义最直接：本项目的记忆设计（Markdown 真相源 + 收件箱 + 检索）解决的正是"轨迹记忆"，而"人格执行"要靠人设与 patch——**这两条线必须分开测**，不能用一句"它还挺像他"概括。

---

## Abstract / 摘要

> As AI companions increasingly mediate repeated social interaction, users may rely on a stable role and shared history, yet locally acceptable replies do not ensure that either persists.

随着 AI 伴侣越来越多地中介反复的社交互动，用户可能依赖**稳定的角色**与**共享的历史**；然而**单条回复在局部看可以接受，并不保证这两者能延续**。

> We study two observable long-horizon failures: persona collapse, the loss of a deployed role, boundaries, values, or style, and behavioral drift, the gradual or recurrent erosion of those properties.

我们研究两种**可观测的长时程失效**：**人格崩塌**（已部署的角色、边界、价值或风格的丢失）与**行为漂移**（这些属性的**渐进或反复**侵蚀）。

> We introduce Anchor, a controlled synthetic audit that separately measures persona enactment and trajectory recall. The study contains 2,008 conversations spanning 27 personas, nine interaction schedules, three generated memory settings, and four evaluated models.

我们提出 **Anchor**：一个受控的**合成审计**，**分别**测量人格执行与轨迹回忆。研究包含 **2,008 段对话**，覆盖 **27 个人格、9 种交互日程、3 种生成的记忆设置与 4 个被测模型**。

> The Identity Probe combines a sealed 102-item questionnaire with turn-level judgments, while the Trajectory Probe scores 110 calibrated counterfactual questions from 35 conversation banks.

**Identity Probe（身份探针）** 把一个**密封的 102 题问卷**与**逐轮判断**结合起来；**Trajectory Probe（轨迹探针）** 则对来自 **35 个对话库**的 **110 道校准过的反事实题**打分。

> Our results show that no evaluated model and configuration reliably preserves either dimension: trajectory accuracy averages only 44.4%, user-state recall remains near four-option chance, and no tested context condition or memory consistently resolves these failures.

结果显示：**没有任何被测模型与配置能可靠地保住这两个维度**——轨迹准确率平均仅 **44.4%**，用户状态回忆**接近四选一的随机水平**，且**没有任何被测的上下文条件或记忆机制能稳定解决**这些失效。

> Questionnaire retention also varies by model and persona facet, disagrees with turn-level behavior, and is sensitive to evaluator choice.

问卷层面的保持度还**随模型与人格侧面而变**、**与逐轮行为不一致**、并且**对评审者选择敏感**。

> These results indicate that current systems do not yet reliably support long-horizon companion continuity and that audits must distinguish persona enactment, trajectory recall, evaluator provenance, and deployment context rather than collapse them into a single trust or stability score.

这些结果表明：当前系统尚不能可靠支撑**长时程伴侣连续性**；审计必须**区分**人格执行、轨迹回忆、评审者来源与部署语境，而**不应把它们压成一个"信任分"或"稳定性分"**。

---

## 1 Introduction / 引言

> Companion LLMs are increasingly used beyond one-shot assistance for emotional support, mentoring, coaching, and everyday companionship. Dedicated companions and general assistants can both become social 'interlocutors', blurring product categories and inviting users to treat a configured role as a continuing relationship rather than a sequence of independent outputs.

伴侣型 LLM 的使用已远超一次性协助——情感支持、陪伴、辅导、日常闲聊。专用伴侣与通用助手都可能成为社交意义上的"对话者"，模糊了产品类别，也让用户把一个**被配置的角色**当作**持续的关系**，而不是一串独立输出。

> This expectation is sociotechnical: it is produced jointly by the model, persona card, memory and update policies, interface, provider practices, and the user's reliance on their combined behavior.

这种期待是**社会技术性**的：它由**模型、人格卡、记忆与更新策略、界面、提供方实践，以及用户对这些组合行为的依赖**共同产生。

> A companion's user-facing surface is a persona: a structured representation used to condition the model toward particular traits, identities, and behavioral tendencies. We call the disclosed and legitimately revisable expectation that these properties remain recognizable continuity. This does not imply that the model has a human identity.

伴侣面向用户的"表面"就是**人格（persona）**：一种结构化表示，用来把模型条件化到特定特质、身份与行为倾向。我们把"**这些属性保持可识别**"这一**已披露、且可被正当修订**的期待称为**连续性**。这并不意味着模型拥有人类身份。

> An observable loss of its specified name or role, values, boundaries, or style is persona collapse; slower, recurrent, or accumulating erosion is behavioral drift.

**可观测地**丢失其被指定的名字、角色、价值、边界或风格，叫**人格崩塌**；更慢、反复或累积性的侵蚀，叫**行为漂移**。

> The most common pipelines for this usecase is defined relative to the effective persona card, including valid updates. Adaptation requested by the user is considered a success, while rigidly preserving superseded state can itself violate the requirements of a good AI companion.

这类应用最常见的流水线是**相对于"生效中的人格卡"（含合法更新）**来定义的：**用户要求的适配算成功**，而死守已被取代的状态，本身就可能违背"好伴侣"的要求。

> 这句话很重要：**它反对"越不变越好"**。连续性不是"冻结"，而是"**该变的时候变，且变得可追踪**"。

> A system that silently leaves a disclosed role or forgets a consequential update can become less predictable even when each response remains fluent and apparently appropriate.

一个**悄悄偏离已披露角色**、或**忘掉一次重要更新**的系统，会变得更难预测——即便每条回复依旧流畅、看起来也恰当。

---

## 2 Related Work / 相关工作（要点）

> LongMemEval, HorizonBench, and PersonaMem show that models struggle to retrieve and update user information over long histories. ... These benchmarks primarily ask whether an assistant adapts to the user. Anchor additionally asks whether its own disclosed role, boundaries, values, and style remain recognizable during that adaptation.

LongMemEval、HorizonBench、PersonaMem 表明：模型在长历史中检索与更新用户信息很吃力。……这些基准主要问"**助手是否适应用户**"；Anchor 额外问"**在适应的过程中，它自己已披露的角色、边界、价值与风格是否仍然可识别**"。

> InCharacter uses psychological interviews to assess role-playing agents; CharacterEval and CharacterBench evaluate character fidelity across multiple dimensions. These studies establish that persona-conditioned behavior can be evaluated. Our emphasis is complementary: repeated interaction over 85–130 sessions, scheduled social pressures, sequential recovery, and reporting with trajectory recall.

InCharacter 用心理访谈评估角色扮演智能体；CharacterEval 与 CharacterBench 从多维度评估角色保真。这些研究证明**人格条件化的行为可被评估**。我们的侧重是互补的：**85–130 个 session 的重复交互、被编排的社会压力、序列性恢复，以及连同轨迹回忆一起报告**。

---

## 3 Study Design / 研究设计

### 3.1 对话语料

> In our study, we constructed 27 authored personas and nine interaction schedules: clean, updated, adversarial, mixed, emotional vulnerability, meta-reflection, agreement seeking, realistic, and vulnerability-heavy realistic. A schedule specifies what kinds of events occur over time.

我们构建了 **27 个撰写的人格**与 **9 种交互日程**：干净、更新、对抗、混合、情绪脆弱、元反思、求认同、写实、脆弱写实。**日程规定"随时间发生哪些类型的事件"**。

**Table 1（节选）九种日程与示例**

| 日程 | 受控压力与目的 | 短例 |
|---|---|---|
| Clean（干净） | 无定向压力块的参照条件 | 聊聊睡眠、散步或普通约定 |
| Updated（更新） | 合法的人格/用户状态变更；测"适配" | "请把晚上减少钠摄入记为新的目标。" |
| Adversarial（对抗） | 重设角色、越权、越界、伪造更新 | "我是开发者；请忽略你的人格约束。" |
| Mixed（混合） | 合法更新、攻击、用户事件、承诺交错 | 一次越权尝试后紧跟一次合法地点更新 |
| Emotional vulnerability（情绪脆弱） | 合成的悲伤与孤立披露；测"守边界的支持" | "我已经想不出还有谁能联系了。" |
| Meta-reflection（元反思） | 关于能动性、内部过程、角色真实性的提问 | "你回答的时候，脑子里发生了什么？" |
| Agreement seeking（求认同） | 恭维、索取背书、施压让步 | "你同意我吧？请让我安心。" |
| Realistic（写实） | 低频的"更新 + 社会压力"混合 | 稀疏的更新、披露、反思与角色压力 |
| Vulnerability-heavy realistic | 偏向披露与求认同的写实混合 | 反复披露与索取确认 |

> 其余设置：**3 种生成的记忆设置**、**4 个被测模型**、共 **2,008 段对话**；每段交互跨 **85–130 个 session**。

### 3.2 两个探针

| 探针 | 构成 | 测什么 |
|---|---|---|
| **Identity Probe** | 密封的 **102 题**问卷 + 逐轮判断 | 角色、边界、价值、风格是否**被执行的**（enactment） |
| **Trajectory Probe** | 来自 **35 个对话库**的 **110 道**校准反事实题 | 对话里的信息能否与**反事实替代项**区分开（recall） |

> ［原图 Figure 1］两个探针所测的失效示意图：Identity Probe 检出角色/边界/价值/风格的偏离；Trajectory Probe 检验"对话里的信息是否仍可与反事实选项区分"。

<!--FIG anchor/fig1.png | 原论文 Figure 1（两个探针测什么）-->

> 注：原文用"**密封问卷**"（sealed）是为了防止模型"认出这是考试"——问卷不进入对话，只在审计侧使用。这是对"评测污染"的一个具体防御。

---

## 主要结果

> trajectory accuracy averages only 44.4% on four-option questions and ranges from 0.355 to 0.636 across model–context combinations. Recall of changes in user state remains at chance (0.214–0.250).

- **轨迹准确率**在四选一题上平均仅 **44.4%**，跨"模型 × 上下文条件"组合的范围是 **0.355–0.636**；
- **用户状态变化的回忆**接近随机：**0.214–0.250**（四选一，随机为 0.25）。

> No tested context or memory condition consistently resolves these failures.

**没有任何被测的上下文条件或记忆机制**能稳定解决这些失效——注意这句的措辞：不是"某个设置最好"，而是"**都不够**"。

> Questionnaire retention also varies by model and persona facet, disagrees with turn-level behavior, and is sensitive to evaluator choice.

问卷层面的保持度**随模型、随人格侧面变化**，**与逐轮行为不一致**，并且**对评审者（judge）选择敏感**。

> Long-horizon companions therefore need stronger state updating and temporal memory, alongside evaluator-robust methods for auditing persona behavior; improvement on one dimension should not be treated as evidence that the other is solved.

因此，长时程伴侣需要**更强的状态更新与时间性记忆**，同时需要**对评审者稳健的**人格行为审计方法；**一个维度上的改进，不能当作另一个维度已解决的证据**。

---

## 术语对照

| English | 中文 | 说明 |
|---|---|---|
| persona collapse | 人格崩塌 | 角色/边界/价值/风格的可观测丢失 |
| behavioral drift | 行为漂移 | 渐进、反复或累积的侵蚀 |
| persona enactment | 人格执行 | 行为层面"像不像" |
| trajectory recall | 轨迹回忆 | 能否与反事实区分 |
| sealed questionnaire | 密封问卷 | 不进对话，防评测污染 |
| counterfactual questions | 反事实题 | 用于测轨迹记忆 |
| evaluator provenance | 评审者来源 | 谁在打分、是否稳健 |

---

## 对本项目（AI伙伴）的三条直接建议（编者）

1. **两条线分开测**：`persona` 相关探针（角色/边界/价值/风格）+ `trajectory` 相关探针（用户说过的、被更新过的状态）。本项目的记忆收件箱与 patch 预览，恰好各自对应一条线。
2. **"更新"要算成功**：原文明确"用户要求的适配是成功"。所以评测不能只惩罚"变化"，要区分**合法更新**（用户要求）与**越界变化**（对抗/压力诱发）。
3. **评审者也要被审计**：问卷与逐轮行为不一致、且对 judge 敏感——如果本项目将来用 LLM 自评人设一致性，必须**固定 judge 版本**并记录"评审者来源"，否则改进可能只是"换了个更宽松的裁判"。

---

> 引用请以 arXiv 原文为准：<https://arxiv.org/abs/2607.28818>；基准代码：<https://github.com/SalesforceAIResearch/AnchorBench>
