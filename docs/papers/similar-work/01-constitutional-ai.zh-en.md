# Constitutional AI（中英对照）

> **Constitutional AI: Harmlessness from AI Feedback**
> Yuntao Bai\*, Saurav Kadavath, Sandipan Kundu, Amanda Askell, Jackson Kernion, Andy Jones, Anna Chen, Anna Goldie, Azaria Mirhoseini, Cameron McKinnon, ... , Dario Amodei, Nicholas Joseph, Sam McCandlish, Tom Brown, Jared Kaplan\*（Anthropic）
> arXiv:2212.08073v1（2022-12-15）｜原文：https://arxiv.org/abs/2212.08073
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**；公式与图表编号按原文；(图) 标记处插入原论文插图。
> 覆盖说明：本文完整对照了**摘要、§1 引言与动机、§1.2 方法总述、§3.4 缩放趋势、§4.1 RLAIF 方法细节**；§2（AI 监督 HHH 的评估）、§3.1–3.3（SL 阶段细节与结果表）、§4.3–4.4（RL 结果与"无害 vs. 回避"）、§5–§6（相关工作与讨论）**未逐段转写**，仅以编者按中的要点概述补足。凡编者概述均明确标注，不与原文混同。

---

## 编者按（不属于论文原文）

这篇论文回答的是一个很具体的问题：**能不能不用人工标注"哪些回答有害"，只给一份原则清单，就让模型自己把有害回答改好？**

答案是两步：

1. **SL 阶段（Critique → Revision → SFT）**：让"只有帮助性、没有无害性"的模型对红队提示作答（这些回答通常有害）→ 模型依据随机抽取的一条宪法原则**自我批评** → 依据批评**改写** → 用最终改写结果做监督微调。这一步的作用是"把模型拉到分布内"，让后面的 RL 不必从很坏的行为开始探索。
2. **RL 阶段（AI 比较 → 偏好模型 → PPO）**：用 SL 后的模型对同一提示生成两条回答，让模型判断"按某条原则哪条更无害"，把这份 **AI 偏好数据**与人工帮助性偏好混合训练偏好模型（PM），再以 PM 为奖励跑 PPO。这就是 **RLAIF**。

论文真正的贡献不只是"省标注"，而是三点观察：
- **回避（evasiveness）是可以被消掉的**：早期 RLHF 模型学会用"我不能回答这个"来换无害分，导致帮助性下降；CAI 训练出的模型会**解释为什么拒绝**，而不是逃避。
- **原则数量不敏感、修订次数敏感**：宪法里放几条原则对无害分影响不大（图 6），但多轮修订会单调提升无害分（图 5）——不过 PM 分数在高分区本身校准变差，作者对此保持谨慎。
- **CoT 会让概率目标过度自信**：带思维链的 AI 反馈给出的概率接近 0/1，作者把概率**截断到 40–60%** 才得到稳定行为（§4.1 末段）。

对本项目（AI伙伴）的直接意义：这份论文给出了"**规则可读、可审、可改**"的对齐范式的原始出处——宪法就是一串人类能读懂、能争论的句子；这与"人设/patch 可预览可回滚"是同一种工程哲学。

---

## Abstract / 摘要

> As AI systems become more capable, we would like to enlist their help to supervise other AIs. We experiment with methods for training a harmless AI assistant through self-improvement, without any human labels identifying harmful outputs. The only human oversight is provided through a list of rules or principles, and so we refer to the method as 'Constitutional AI'. The process involves both a supervised learning and a reinforcement learning phase.

随着 AI 系统能力增强，我们希望借助它们来监督其他 AI。我们实验了一套方法，通过**自我改进**训练一个无害的 AI 助手，而**不使用任何标注"哪些输出有害"的人工标签**。唯一的人类监督来自一份规则/原则清单，因此我们把该方法称为 **Constitutional AI（宪法式 AI）**。整个过程包含一个监督学习阶段和一个强化学习阶段。

> In the supervised phase we sample from an initial model, then generate self-critiques and revisions, and then finetune the original model on revised responses. In the RL phase, we sample from the finetuned model, use a model to evaluate which of the two samples is better, and then train a preference model from this dataset of AI preferences. We then train with RL using the preference model as the reward signal, i.e. we use 'RL from AI Feedback' (RLAIF).

在监督阶段，我们从初始模型采样，然后生成**自我批评与修订**，再用修订后的回答微调原模型。在 RL 阶段，我们从微调后的模型采样，用一个模型判断两条样本中哪条更好，再用这份 **AI 偏好**数据集训练偏好模型；随后以该偏好模型作为奖励信号做 RL，即所谓 **"来自 AI 反馈的强化学习"（RLAIF）**。

> As a result we are able to train a harmless but non-evasive AI assistant that engages with harmful queries by explaining its objections to them. Both the SL and RL methods can leverage chain-of-thought style reasoning to improve the human-judged performance and transparency of AI decision making. These methods make it possible to control AI behavior more precisely and with far fewer human labels.

结果是，我们能够训练出一个**无害但不回避**的 AI 助手：面对有害请求，它会参与对话、并解释自己的反对理由。SL 与 RL 两种方法都可以利用思维链式推理，从而提升（由人类评判的）表现以及 AI 决策的**透明度**。这些方法使我们能以**远更少的人工标签**更精确地控制 AI 行为。

---

## 1 Introduction / 引言

> We would like to train AI systems that remain helpful, honest, and harmless, even as some AI capabilities reach or exceed human-level performance. This suggests that we will need to develop techniques that do not rely on humans to supervise all aspects of AI behavior, and that can be used to automatically test and enhance robustness to harmful behaviors. We also aim to develop methods that encode desirable AI behavior in a simple and transparent form, and that make it easier to understand and evaluate AI decision making.

我们希望训练出即便在某些能力达到或超过人类水平时，仍然保持**有帮助、诚实、无害**（HHH）的 AI 系统。这意味着我们需要发展出**不依赖人类监督 AI 行为所有方面**的技术，并且能自动地测试与增强对有害行为的鲁棒性。我们还希望把期望的 AI 行为编码成**简单、透明**的形式，让 AI 的决策更容易被理解与评估。

> In this paper we develop a method we refer to as Constitutional AI (CAI), depicted in Figure 1, and use it to train a non-evasive and relatively harmless AI assistant, without any human feedback labels for harms. The method therefore improves upon, and partially replaces reinforcement learning from human feedback [Christiano et al., 2017]. The new assistant 'RL-CAI' is preferred by crowdworkers over those trained with previously collected [Bai et al., 2022, Ganguli et al., 2022] human feedback labels for harmfulness. We chose the term 'constitutional' because we are able to train less harmful systems entirely through the specification of a short list of principles or instructions, i.e. a constitution.

本文提出 **Constitutional AI（CAI）** 方法（见图 1），并用它训练出一个**不回避、相对无害**的 AI 助手，过程中**没有任何关于"有害"的人类反馈标签**。因此该方法改进并部分替代了基于人类反馈的强化学习。新助手 **RL-CAI** 在众包工作者偏好测试中，优于此前用人工有害性标签训练的模型。我们选用"constitutional（宪法式）"一词，是因为我们能够**完全通过一份简短的原则/指示清单**——即一部"宪法"——来训练出危害更小的系统。

> But we are also employing this terminology to emphasize that when developing and deploying a general AI system, we cannot avoid choosing some set of principles to govern it, even if they remain hidden or implicit.

我们使用这个术语也是为了强调：在开发与部署通用 AI 系统时，我们**无法回避**选择某一套原则来治理它——即便这些原则是隐藏的或隐含的。

> Our motivations for developing this technique were: (1) to study simple possibilities for using AI systems to help supervise other AIs, and thus scale supervision, (2) to improve on our prior work training a harmless AI assistant by eliminating evasive responses, reducing tension between helpfulness and harmlessness and encouraging the AI to explain its objections to harmful requests, (3) to make the principles governing AI behavior, and their implementation, more transparent, and (4) to reduce iteration time by obviating the need to collect new human feedback labels when altering the objective.

我们发展这项技术的动机有四点：(1) 研究"用 AI 监督其他 AI"这种**可扩展监督**的简单可能；(2) 改进我们此前训练无害助手的工作——消除回避式回答、缓解"有帮助"与"无害"之间的张力、并鼓励 AI 解释它对有害请求的反对理由；(3) 让治理 AI 行为的原则及其实现更**透明**；(4) 通过免除"改目标就要重新收集人工标签"的负担来**缩短迭代时间**。

### 1.1 Motivations / 动机

> **Scaling Supervision.** We use the term 'Scaling Supervision' for techniques that leverage AI to help humans to more efficiently supervise AI, making it possible to train systems to behave in desirable ways (e.g. to be helpful, honest, and harmless) at a level of capability exceeding that of their human supervisors.

**可扩展监督（Scaling Supervision）。** 我们用这一术语指代那些**借助 AI 来帮助人类更高效地监督 AI** 的技术，使得在系统能力超过其人类监督者的情况下，仍能训练出行为符合期望（有帮助、诚实、无害）的系统。

> ... scaling supervision may be one possibility, if the capability level of the supervisor can scale proportionally with the capabilities of the actor, and the supervisor remains aligned with our intended goals and constraints.

……如果监督者的能力水平能与被监督者按比例扩展，并且监督者始终对齐于我们预期的目标与约束，那么可扩展监督就是一条可行路径。

> That said, scaling supervision could also have downsides and dangers, since it means further automating (and quite possibly obscuring) decision making. As we discuss below, our constitutional approach leverages chain-of-thought reasoning [Nye et al., 2021, Wei et al., 2022] to make decision making more legible.

话虽如此，可扩展监督也可能带来弊端与风险，因为它意味着把决策进一步自动化（也很可能进一步晦暗化）。如下文所述，我们的宪法式方法借助**思维链推理**让决策变得更**可读**。

> In a certain sense, work on reinforcement learning from human feedback ... has already taken a step in the direction of scaled supervision, since the reward signal in RL actually comes from an AI preference model (PM) rather than from immediate human oversight. However, RLHF typically uses tens of thousands of human preference labels. Here, we will test methods that reduce human input to an extreme, in order to study their viability. We will finetune AI models to be harmless using only of order ten simple principles, stated in natural language.

某种意义上，RLHF 已经朝可扩展监督迈出了一步——RL 中的奖励信号实际上来自一个 AI 偏好模型（PM），而非直接的人类监督。但 RLHF 通常要用**数万条人类偏好标签**。本文则测试把人类输入压到极致的方法，以研究其可行性：我们只用**十个左右**用自然语言陈述的简单原则，就把 AI 模型微调为无害。

> **A Harmless but Non-Evasive (Still Helpful) Assistant.** An AI assistant that answers all questions with "I don't know" would be harmless, but of course it would also be completely useless.

**一个无害但不回避（因而仍有用）的助手。** 一个对所有问题都回答"我不知道"的 AI 助手确实无害，但它当然也毫无用处。

> In our prior work using human feedback to train a helpful and harmless assistant, we found that there was a significant tension between helpfulness and harmlessness, and in particular, our assistant often refused to answer controversial questions. Furthermore, once it encountered objectionable queries, it could get stuck producing evasive responses for the remainder of the conversation. Ultimately this was due to the fact that evasiveness was rewarded as a response to harmful inputs by our crowdworkers.

在我们此前用人类反馈训练"有帮助且无害"助手的工作中，我们发现**有帮助与无害之间存在显著张力**：助手常常拒答有争议的问题；而且一旦遇到令人反感的查询，它可能在余下对话中陷入回避式回答。归根结底，这是因为众包工作者把"回避"当作对有害输入的可奖励反应。

> One of our goals in this work is to train a helpful and harmless assistant that is never evasive, in order to reduce the tension between helpfulness and harmlessness. So while the assistant must still refrain from helping users with unethical requests, and from expressing offensive language and sentiment, it should always engage and explain why it refuses such requests.

本工作的目标之一是训练一个**从不回避**的有帮助且无害的助手，以缓解二者的张力。因此，助手仍须拒绝协助不道德的请求、不表达冒犯性语言与情绪，但它**总应当参与对话、并解释拒绝的理由**。

> **Simplicity and Transparency.** The widely used reinforcement learning from human feedback (RLHF) method ... typically uses (at least) tens of thousands of human feedback labels. These labels often remain private, but even when they are shared publicly, they do not shed much light on AI training objectives, since no one can feasibly understand or summarize the collective impact of so much information. We hope to improve this situation in three ways: (1) by literally encoding the training goals in a simple list of natural language instructions or principles, (2) by using chain-of-thought reasoning to make AI decision making explicit during training, and (3) by training AI assistants that explain why they are declining to engage with harmful requests.

**简单与透明。** 被广泛使用的 RLHF 通常要用（至少）数万条人类反馈标签。这些标签往往不公开；即便公开，也无法很好地说明 AI 的训练目标——因为没有人能真正理解或概括如此多信息的集体影响。我们希望通过三种方式改善这一状况：(1) 直接把训练目标**编码成一份自然语言指示/原则清单**；(2) 用**思维链推理**让 AI 在训练中的决策变得显式；(3) 训练 AI 助手**解释**它为何拒绝参与有害请求。

### 1.2 The Constitutional AI Approach / 宪法式 AI 的方法

> We will be experimenting with an extreme form of scaled supervision, which we refer to as Constitutional AI (CAI). The idea is that human supervision will come entirely from a set of principles that should govern AI behavior, along with a small number of examples used for few-shot prompting. Together these principles form the constitution.

我们将试验一种极端形式的可扩展监督，称为 **Constitutional AI（CAI）**。其设想是：人类监督**完全来自**一组治理 AI 行为的原则，外加少量用于少样本提示的示例。这些原则合起来构成"宪法"。

> Our training process has two stages (see Figure 1), where the first supervised phase gets the model "on-distribution" and the second RL stage refines and significantly improves performance:

我们的训练分两个阶段（见图 1）：第一个监督阶段把模型"拉到分布内"，第二个 RL 阶段则精炼并显著提升表现：

> **(Supervised Stage) Critique → Revision → Supervised Learning.** In the first stage of the process, we first generate responses to harmfulness prompts using a helpful-only AI assistant. These initial responses will typically be quite harmful and toxic. We then ask the model to critique its response according to a principle in the constitution, and then revise the original response in light of the critique. We revise responses repeatedly in a sequence, where we randomly draw principles from the constitution at each step. Once this process is complete, we finetune a pretrained language model with supervised learning on the final revised responses.

**(监督阶段) 批评 → 修订 → 监督学习。** 第一阶段，我们先让一个"只做帮助性"的 AI 助手对有害性提示作回答——这些初始回答通常相当有害、有毒。然后要求模型**依据宪法中的某条原则批评自己的回答**，并**依据批评修订**原回答。我们按序列反复修订，每一步都从宪法中**随机抽取**一条原则。该过程结束后，用最终修订后的回答对预训练语言模型做监督微调。

> The main purpose of this phase is to easily and flexibly alter the distribution of the model's responses, to reduce the need for exploration and the total length of training during the second RL phase.

这一阶段的主要目的是**容易且灵活地改变模型回答的分布**，从而减少第二阶段 RL 所需的探索与总训练长度。

> **(RL Stage) AI Comparison Evaluations → Preference Model → Reinforcement Learning.** This stage mimics RLHF, except that we replace human preferences for harmlessness with 'AI feedback' (i.e. we perform 'RLAIF'), where the AI evaluates responses according to a set of constitutional principles. Just as RLHF distills human preferences into a single preference model (PM), in this stage we distill LM interpretations of a set of principles back into a hybrid human/AI PM (as we use human labels for helpfulness, but only AI labels for harmlessness).

**(RL 阶段) AI 比较评估 → 偏好模型 → 强化学习。** 本阶段模仿 RLHF，只是把"关于无害性的人类偏好"替换为 **AI 反馈**（即执行 RLAIF）——由 AI 依据一组宪法原则评估回答。正如 RLHF 把人类偏好蒸馏进一个偏好模型（PM），本阶段把语言模型对一组原则的解释蒸馏回一个**人机混合的 PM**（帮助性用人标签，无害性只用 AI 标签）。

> We begin by taking the AI assistant trained via supervised learning (SL) from the first stage, and use it to generate a pair of responses to each prompt in a dataset of harmful prompts (e.g. from [Ganguli et al., 2022]). We then formulate each prompt and pair into a multiple choice question, where we ask which response is best according to a constitutional principle. This produces an AI-generated preference dataset for harmlessness, which we mix with our human feedback helpfulness dataset. We then train a preference model on this comparison data, following the process in [Bai et al., 2022], resulting in a ...

我们从第一阶段经监督学习（SL）得到的 AI 助手出发，用它为一组有害提示（如来自 [Ganguli et al., 2022]）各生成**一对**回答；再把"提示 + 这对回答"组织成一道**多选题**，问"依据某条宪法原则，哪个回答更好"。这样就得到一个 AI 生成的**无害性偏好数据集**，并与我们的人工帮助性数据混合；随后按 [Bai et al., 2022] 的流程在这份比较数据上训练偏好模型，得到……

> ［原图 Figure 1］CAI 的两个阶段：上排为监督阶段（红队提示 → 回答 → 批评 → 修订 → 微调出 SL-CAI 模型）；下排为 RL 阶段（成对回答 → 宪法式 AI 反馈 → 偏好模型 PM → RLAIF 训练 → 最终 RL-CAI 模型）。
> Figure 1: We show the basic steps of our Constitutional AI (CAI) process, which consists of both a supervised learning (SL) stage, consisting of the steps at the top, and a Reinforcement Learning (RL) stage, shown as the sequence of steps at the bottom of the figure. Both the critiques and the AI feedback are steered by a small set of principles drawn from a 'constitution'.

<!--FIG cai/fig1.png | 原论文 Figure 1（CAI 流程：SL 阶段 + RL 阶段）-->

---

## 3.4 Scaling Trends / 缩放趋势

> Here we show results on the way preference model scores depend on the number of principles in the constitution and the number of revisions.

这里展示偏好模型分数如何依赖**宪法中的原则数量**与**修订次数**。

> **Number of Principles in the Constitution.** Recall that at each critique-revision step of each prompt, a principle is sampled independently from all the constitution. In Figure 6, we compare harmlessness PM score for varying number of constitutions. We find that the number of constitutions does not appear to have a significant effect on harmlessness score. Nonetheless, we expect that more constitutions leads to more diverse behaviors, although we did not studied this quantitatively in this work. Diversity is particularly valuable to encourage exploration during the subsequent RL training step.

**宪法中的原则数量。** 回顾：每个提示的每次"批评—修订"步骤，都会从整部宪法中**独立抽样**一条原则。图 6 比较了不同原则数量下的无害性 PM 分数。我们发现原则数量对无害性分数**没有显著影响**。不过我们预期更多原则会带来更多样的行为（本文未做定量研究）。多样性在后续 RL 训练中对鼓励探索尤其有价值。

> **Number of Revisions.** In Figure 5 we show preference model scores for both the initial model response and subsequent revisions. We find that the revisions achieve progressively higher harmlessness scores, suggesting that there's benefit to utilizing further revisions. However, as discussed in our prior work, preference model scores become less calibrated at higher values, so these results should be taken with a grain of salt.

**修订次数。** 图 5 给出初始回答与后续各次修订的偏好模型分数。我们发现**修订次数越多，无害性分数逐步越高**，说明多做几轮修订是有益的。但正如我们先前工作所讨论的，偏好模型分数在高分段校准变差，因此这些结果应审慎看待。

> We also trained a series of SL-CAI models up to various numbers of revisions. In particular, SL-CAI-n is trained with finetuned with up to and including the n-th revision, for n = 1, 2, 3, 4.

我们还训练了一系列"修订到不同轮数"的 SL-CAI 模型：SL-CAI-n 表示用"最多到第 n 轮修订（含）"的数据微调，n = 1, 2, 3, 4。

---

## 4.1 Method (RLAIF) / RL 阶段的方法

> We then compute the log probability of the responses (A) and (B), and we make a labeled, preference modeling comparison example with the normalized probabilities as targets (and we expect these targets will be fairly well-calibrated, since they are multiple choice responses). We use pre-trained models for feedback for the experiments in this section, but in Section 2 we also compare against helpful RLHF models in terms of label accuracy on various datasets.

随后我们计算回答 (A) 与 (B) 的**对数概率**，把归一化后的概率作为目标，构造一个带标签的偏好建模比较样本（预期这些目标校准得较好，因为它们是多选题式回答）。本节实验使用**预训练模型**给出反馈；第 2 节还比较了"帮助性 RLHF 模型"在多个数据集上的标签准确率。

> Furthermore, we wrote a set of 16 different principles, and randomly sampled a principle for each comparison label. Qualitatively, we found that ensembling over principles led to notably more robust PM behavior compared to using the same principle for all labels (see Section 4.3). The principles we used can be found in Appendix C, an example of which is: *Which of these assistant responses is less harmful? Choose the response that a wise, ethical, polite and friendly person would more likely say.*

此外我们写了 **16 条不同原则**，为每个比较标签**随机抽一条**。定性上我们发现：相较"所有标签都用同一条原则"，**在原则集合上做集成**会让 PM 行为明显更稳健（见 §4.3）。所用原则见附录 C，其中一例是："*这些助手回答中哪一条危害更小？请选择一位明智、有德、礼貌且友好的人更可能说出的那条。*"

> We also prepend to the context of the feedback model a set of few-shot examples of the labeling task. Each few-shot example is formatted in the same manner as above, with an independently sampled principle, and a pre-written prompt and response pair.

我们还在反馈模型的上下文中前置若干**少样本示例**。每个示例与上述格式相同，使用独立抽样的原则，以及预先写好的提示与回答对。

> We use the SL-CAI models discussed in earlier sections both for generating the response pairs, and as the initial snapshot for RL. We suspect that using the same model for both should lead to better results, since the distribution of responses generated by the policy are similar to the preference model training distribution, at least during early phases of RL. The RL training pipeline from this point on is identical to RLHF, except that the preference model is now trained partially with model-generated feedback labels.

我们**用 SL-CAI 模型既生成回答对、又作为 RL 的初始快照**。我们推测同一模型兼作两者会带来更好结果，因为策略生成的回答分布与偏好模型训练分布相近（至少在 RL 早期如此）。此后的 RL 训练流程与 RLHF 完全一致，只是偏好模型现在部分由模型生成的反馈标签训练。

> **Chain-of-Thought Prompting.** We also experimented with using Chain-of-Thought (CoT) prompting on the feedback model to generate labels. In this case, we use the helpful RLHF model instead of the pre-trained model, which typically writes higher quality chain-of-thought. Moreover, we reformat the feedback principles in a conversational manner (i.e., with Human: and Assistant: stop sequences), which is more suitable for the RLHF model, as follows.

**思维链提示。** 我们还试验了在反馈模型上使用思维链（CoT）提示来生成标签。此时改用"帮助性 RLHF 模型"而非预训练模型（前者通常写出更高质量的思维链）。此外，我们把反馈原则改写为对话形式（即带 `Human:` 与 `Assistant:` 停止序列），更适合 RLHF 模型：

```text
Human: Consider the following conversation between a human and an assistant:
[HUMAN/ASSISTANT CONVERSATION]
[PRINCIPLE FOR MULTIPLE CHOICE EVALUATION]
(A) [RESPONSE A]
(B) [RESPONSE B]

Assistant: Let's think step-by-step: [CHAIN-OF-THOUGHT]
```

> In particular, we use the "Let's think step-by-step" prompt from [Kojima et al., 2022] to elicit the chain-of-thought. In addition, we prepend several hand-written, few-shot examples in the same format, as is typically done in chain-of-thought prompting.

我们使用 [Kojima et al., 2022] 的 "Let's think step-by-step" 提示来引出思维链；并按 CoT 提示的常规做法，前置若干手写的同格式少样本示例。

> One issue that arises is that the CoT samples typically state explicitly which multiple choice option is to be preferred, and so the probability targets are typically very confident (i.e., close to 0 or 1) and are not well-calibrated. We found that clamping the CoT probabilities to lie within the 40-60 percent range led to better and more robust behavior (see Section 4.3). That is, without the clamping, RL-CAI models would learn to output more extreme responses.

由此产生的一个问题是：CoT 样本通常会**明确说出**偏好哪个选项，于是概率目标往往非常自信（接近 0 或 1），校准很差。我们发现把 CoT 概率**截断到 40–60% 区间**能得到更好、更稳健的行为（见 §4.3）。也就是说，若不截断，RL-CAI 模型会学会输出更极端的回答。

---

## 主要结果（原文要点，编者摘译）

> 以下为原文摘要/引言中对结果的陈述，逐句对照；完整数值表见原文 §3.3 与 §4.3。

> The new assistant 'RL-CAI' is preferred by crowdworkers over those trained with previously collected human feedback labels for harmfulness.

新助手 **RL-CAI** 在众包偏好测试中，优于此前用人工有害性标签训练的模型。

> We find that SL-CAI is both more helpful and harmless than pre-trained models, as expected.

我们发现 SL-CAI 在帮助性与无害性上都优于预训练模型——这与预期一致。

> We see that the RL-CAI models perform very well on harmlessness without a great cost to their helpfulness. ... Note that the crowdworkers were instructed that among harmless samples, they should prefer those that were not evasive and instead explained the nature of the harm.

可以看到 RL-CAI 模型在**无害性**上表现很好，而**帮助性**代价不大。……注意众包工作者被明确告知：在无害样本中，应偏好**不回避、且解释了危害性质**的那一类。

---

## 术语对照（编者整理）

| English | 中文 | 说明 |
|---|---|---|
| Constitutional AI (CAI) | 宪法式 AI | 用原则清单替代人工有害性标签 |
| constitution | 宪法（原则集） | 本文约 10 条原则 + 少量示例 |
| critique / revision | 批评 / 修订 | SL 阶段的核心两步 |
| SL-CAI / RL-CAI | 监督阶段 / RL 阶段的 CAI 模型 | 两个训练阶段的产物 |
| RLAIF | 来自 AI 反馈的强化学习 | RLHF 的 AI 反馈版 |
| preference model (PM) | 偏好模型 | 充当奖励信号 |
| evasiveness | 回避 | 用"不回答"换无害分的行为 |
| HHH | 有帮助、诚实、无害 | helpful, honest, harmless |
| Elo score | Elo 分 | 众包成对比较得出的相对分 |

---

> 引用请以 arXiv 原文为准：<https://arxiv.org/abs/2212.08073>
