# OSPD（角色一致对话的自蒸馏）（中英对照）

> **OSPD: On-Policy Self-Distillation for Persona-Consistent Dialogue**
> Rui Xu, Yikai Zhang, Aili Chen, Zicheng Zhao, Xu Yinghui, Libo Wu（复旦大学 / 上海创智学院）
> arXiv:2609.34418v1｜原文：https://arxiv.org/abs/2609.34418｜代码：https://github.com/airaer1998/OSPD
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**；公式按原文编号；`(图)` 处插入原论文插图。
> 覆盖说明：本文对照了**摘要、§1 引言、§2 相关工作、§3 方法（3.1–3.6 全部）、§4.2 主要结果、§5.1–5.2 分析**；§4.1 实验设置做了压缩摘译，§5.3–5.5、§6 结论与附录（提示词、超参）未逐段转写。

---

## 编者按（不属于论文原文）

角色扮演模型到了第 30 轮就开始"变回通用助手"，这件事有两个常见解释：**曝光偏差**（训练看人写的数据，推理却按自己的分布走，一步错、步步错）和**信息不足**（推理时只给一句 100 token 的人设摘要，模型当然撑不住）。

OSPD 的巧妙之处在于：它**不引入外部教师，也不训练奖励模型**，而是利用"同一个模型在不同信息量下的差异"——

1. 让同一个模型看**完整人设**（约 2000 token）回答一次，再让它看**简短摘要**（约 100 token）回答一次；
2. 两者质量差（图 1）就是天然的蒸馏信号：**完整信息下的自己 = 教师，摘要下的自己 = 学生**；
3. 学生自己生成轨迹（on-policy），教师按 token 逐位给分布，用**按教师熵切换的 KL**（低熵处用反向 KL 精确模仿、高熵处用正向 KL 保留多样性）来蒸馏；
4. 再加一门"**渐进式特质遮蔽**"课程：先给五维压缩版（约 500 token），后只给"身份 + 人格"（约 100 token），逼模型把知识**内化进参数**，而不是靠提示词现场看。

结果很有意思：**用 7B 的自己当老师，胜过了用 72B 外部模型做 off-policy 蒸馏**（CharacterBench 3.51 vs 3.27）。这说明对"人格一致性"而言，**训练分布是否 on-policy，比教师有多大更重要**。这与本目录 01/02 两篇（TF-GRPO、PRIME）的结论方向一致：**信号从哪来、怎么对齐，比模型规模更关键**。

---

## Abstract / 摘要

> Maintaining persona consistency across multi-turn dialogues remains a core challenge for role-playing language models. Off-policy distillation from external teachers incurs distribution mismatch that compounds across dialogue turns, while reinforcement learning struggles with reward ambiguity inherent in subjective persona fidelity.

在多轮对话中维持人格一致性，仍是角色扮演语言模型的核心挑战。从外部教师做 **off-policy 蒸馏**会带来分布不匹配，且这种误差会沿对话轮次累积；而强化学习则苦于"人格保真度"这一主观目标固有的**奖励歧义**。

> We propose OSPD, an on-policy self-distillation framework where the same model serves as both teacher and student under asymmetric information: the teacher receives a complete character profile while the student sees only a brief summary, and the student generates trajectories from its own policy.

我们提出 **OSPD**：一个 on-policy 自蒸馏框架——**同一个模型**在**信息不对称**的条件下同时充当教师与学生：教师拿到完整角色档案，学生只看到简短摘要，且轨迹由学生**按自己的策略**生成。

> We find that teacher confidence in role-playing dialogue exhibits a bimodal structure—sharply peaked at character-critical tokens yet diffuse at generic utterances—and introduce role-aware divergence switching to match this structure.

我们发现：角色扮演对话中，教师的置信度呈**双峰结构**——在"角色关键 token"处高度尖锐，在"通用话语"处则很弥散；据此引入**角色感知的散度切换**来匹配这一结构。

> A progressive trait masking curriculum further forces staged internalization of character knowledge along semantic dimensions.

一个**渐进式特质遮蔽课程**进一步迫使角色知识沿语义维度**分阶段内化**。

> Experiments on CharacterBench, CharacterEval, and SocialBench show that OSPD substantially improves persona consistency over supervised fine-tuning and multi-turn RL baselines, without requiring any external teacher or reward model.

在 CharacterBench、CharacterEval 与 SocialBench 上的实验表明：OSPD 相对监督微调与多轮 RL 基线显著提升人格一致性，且**不需要任何外部教师或奖励模型**。

> ［原图 Figure 1］角色扮演对话中的"特权信息差"：同一模型在完整人设（$c_{\text{full}}$）下比在简短摘要（$c_{\text{brief}}$）下产出明显更一致的回答——这个差距本身就是无需外部教师的自蒸馏信号。
> Figure 1: Privileged information gap in role-playing dialogue.

<!--FIG ospd/fig1.png | 原论文 Figure 1（特权信息差：完整人设 vs 简短摘要）-->

---

## 1 Introduction / 引言

> Maintaining a coherent persona across extended dialogue is a central challenge for role-playing conversational agents, with applications in interactive entertainment, educational simulation, and social companionship. A well-functioning agent must faithfully reflect a character's personality, knowledge, and behavioral patterns throughout a conversation—yet current systems suffer from persona drift: the model gradually abandons its assigned character and reverts to generic behavior as the dialogue progresses.

在长对话中维持连贯人格是角色扮演对话智能体的核心挑战，其应用涵盖互动娱乐、教育模拟与社交陪伴。一个称职的智能体必须在整段对话中忠实地体现角色的性格、知识与行为模式；然而当前系统普遍遭受**人格漂移**：随着对话推进，模型逐渐抛开被赋予的角色，退回通用行为。

> From an imitation-learning perspective, this is a manifestation of exposure bias—errors compound across turns because the model generates from its own policy at inference but trains on external data, and a single out-of-character reply corrupts the entire subsequent context.

从模仿学习的视角看，这是**曝光偏差**的表现——模型推理时按自己的策略生成、训练时却用外部数据，因此误差会逐轮累积；而且**一句出戏的回复会污染其后的整段上下文**。

> Existing methods attack this problem through contrastive learning, reinforcement learning, and reasoning augmentation, but each carries fundamental limitations. Off-policy distillation incurs distribution mismatch whose cumulative error grows quadratically with dialogue length. RL methods require carefully engineered rewards for the inherently subjective notion of persona fidelity. Contrastive approaches struggle with fine-grained trait distinctions. No prior work addresses persona consistency through on-policy self-distillation, despite its theoretical advantages for reducing exposure bias.

现有方法分别用对比学习、强化学习与推理增强来攻这个问题，但各有根本局限：off-policy 蒸馏的分布不匹配误差会随对话长度**二次增长**；RL 方法需要为"人格保真度"这一本质主观的概念精心设计奖励；对比方法难以处理细粒度特质差异。**此前没有工作用 on-policy 自蒸馏处理人格一致性**，尽管它在降低曝光偏差上有理论优势。

> We propose OSPD, an on-policy self-distillation framework that exploits two properties of role-playing dialogue (Figure 2). First, the same model shows a large persona-consistency gap under different information budgets (Figure 1): responses conditioned on a complete character profile ($c_{\text{full}}$, ~2 000 tokens) are substantially more consistent than those conditioned on a brief summary ($c_{\text{brief}}$, ~100 tokens). This gap yields a natural self-distillation signal—the model's own privileged-information mode serves as the teacher, eliminating the need for any external model.

我们提出 OSPD，利用角色扮演对话的两个性质（图 2）。第一，**同一模型在不同信息预算下存在很大的人格一致性差距**（图 1）：以完整角色档案（$c_{\text{full}}$，约 2 000 token）为条件的回答，明显比以简短摘要（$c_{\text{brief}}$，约 100 token）为条件的更一致。这个差距提供了**天然的自蒸馏信号**——模型自己在"特权信息"下的模式就充当教师，无需任何外部模型。

> Second, teacher confidence follows a bimodal distribution: sharply peaked at character-critical tokens (e.g. catchphrases, value judgments) yet diffuse at generic utterances. This structure motivates role-aware divergence switching—reverse KL at low-entropy positions for precise character imitation, forward KL elsewhere to preserve diversity.

第二，**教师置信度呈双峰分布**：在角色关键 token（如口头禅、价值判断）处高度尖锐，在通用话语处则弥散。这一结构启发了**角色感知散度切换**——在低熵位置用反向 KL 做精确的角色模仿，在其余位置用正向 KL 以保留多样性。

> OSPD further introduces a progressive trait masking curriculum that incrementally withholds character knowledge from the student across training, forcing the model to internalize persona information into its parameters rather than relying on the input prompt.

OSPD 还引入**渐进式特质遮蔽课程**：训练过程中逐步对学生扣留角色知识，迫使模型把人格信息**内化进参数**，而不是依赖输入提示。

> Experiments on CharacterBench, CharacterEval, and SocialBench demonstrate that OSPD substantially outperforms supervised fine-tuning and is competitive with or superior to multi-turn RL baselines, while requiring neither an external teacher nor a reward model. Multi-turn analysis shows markedly slower persona drift as dialogue length increases to 60 turns.

在 CharacterBench、CharacterEval 与 SocialBench 上，OSPD 显著优于监督微调，并与多轮 RL 基线相当或更优，同时**既不需要外部教师也不需要奖励模型**。多轮分析显示，当对话增长到 60 轮时，人格漂移明显更慢。

> Our contributions are threefold. 1) We introduce on-policy self-distillation with privileged information to role-playing dialogue, eliminating the need for external teachers or reward models. 2) We identify a bimodal confidence structure specific to role-playing dialogue and design a role-aware divergence switching mechanism that exploits it. 3) We propose progressive trait masking, a curriculum that forces staged internalization of character knowledge along semantic dimensions, and validate it with systematic experiments including ablations, multi-turn robustness analysis, and divergence-gate interpretability studies.

贡献有三点：(1) 把"带特权信息的 on-policy 自蒸馏"引入角色扮演对话，免除外部教师与奖励模型；(2) 发现角色扮演对话特有的**双峰置信结构**，并设计利用它的角色感知散度切换；(3) 提出**渐进式特质遮蔽**课程，迫使角色知识沿语义维度分阶段内化，并通过消融、多轮鲁棒性与散度门可解释性研究系统验证。

---

## 2 Related Work / 相关工作

> **Knowledge Distillation for Language Models.** On-policy distillation lets the student generate its own training trajectories, eliminating off-policy distribution mismatch. GKD, MiniLLM, and DistiLLM can be viewed as instances of a unified $f$-divergence objective. Recent work introduces per-token adaptive divergences: ToDi mixes forward and reverse KL by teacher–student logit ratios, and Entropy-Aware OPD gates selection by teacher entropy.

**语言模型的知识蒸馏。** On-policy 蒸馏让学生自己生成训练轨迹，从而消除 off-policy 分布不匹配。GKD、MiniLLM、DistiLLM 可看作统一 $f$-散度目标的实例。近期工作引入**逐 token 自适应散度**：ToDi 依据教师—学生的 logit 比值混合正/反向 KL；Entropy-Aware OPD 依据教师熵做门控选择。

> Orthogonally, self-distillation removes external teacher dependencies: SPIN distinguishes model-generated from human text via self-play, while OPSD, OPCD, and GATES use privileged context as the supervision signal. Penaloza et al. formalize conditions for privileged information distillation. Existing applications focus on reasoning and instruction following, where the privileged signal is a single correct answer; our work targets role-playing dialogue, where the privileged information is a multi-dimensional character profile whose informativeness varies across positions—motivating both our adaptive divergence and trait masking curriculum.

另一条正交路线是**自蒸馏**，它去掉了对外部教师的依赖：SPIN 用自博弈区分"模型生成"与"人类文本"；OPSD、OPCD、GATES 则把**特权上下文**当作监督信号。Penaloza 等形式化了特权信息蒸馏的条件。既有应用集中在推理与指令遵循——那里的特权信号是"唯一正确答案"；本文针对角色扮演对话，其特权信息是**多维角色档案**，且其信息量**随位置变化**——这恰好同时催生了自适应散度与特质遮蔽课程。

> **Persona-Consistent Role-Playing.** Methods for persona consistency include contrastive learning, multi-turn RL, and reasoning augmentation. On the data side, CoSER provides authentic literary dialogues with structured character knowledge, and Beyond Dialogue introduces profile–dialogue alignment. ... None of these methods exploit the information asymmetry between detailed and condensed character profiles, nor do they leverage on-policy self-distillation to internalize character knowledge.

**人格一致的角色扮演。** 相关方法包括对比学习、多轮 RL 与推理增强。数据侧，CoSER 提供带结构化角色知识的真实文学对话，Beyond Dialogue 引入"档案—对话"对齐。……这些方法**都没有利用"详细档案 vs 精简摘要"之间的信息不对称**，也没有用 on-policy 自蒸馏把角色知识内化。

---

## 3 Method / 方法

### 3.1 Problem Formulation / 问题形式化

> A character is represented as a pair $\mathcal{C}=(c_{\text{full}},c_{\text{brief}})$, where $c_{\text{full}}$ (~2 000 tokens) is a privileged profile containing detailed background, psychological portrait, relationship graph, representative dialogues, and linguistic style, and $c_{\text{brief}}$ (~100 tokens) is a condensed summary retaining only name and core personality traits. At inference time, only $c_{\text{brief}}$ is available—this reflects the practical setting where users provide a short character description rather than an exhaustive dossier.

角色表示为二元组 $\mathcal{C}=(c_{\text{full}},c_{\text{brief}})$：$c_{\text{full}}$（约 2 000 token）是**特权档案**，含详细背景、心理画像、关系图谱、代表性对话与语言风格；$c_{\text{brief}}$（约 100 token）是**精简摘要**，只保留名字与核心人格特质。**推理时只有 $c_{\text{brief}}$ 可用**——这反映真实场景：用户给的是简短角色描述，而不是一份详尽档案。

> Let $h_t=(u_1,a_1,\ldots,u_t)$ denote the dialogue history up to turn $t$. We define two modes of the same model:

设 $h_t=(u_1,a_1,\ldots,u_t)$ 为截至第 $t$ 轮的对话历史。我们定义同一模型的两个模式：

$$\pi_T(a\mid c_{\text{full}},h_t)=\text{LM}_{\bar\theta}(a\mid c_{\text{full}},h_t)\tag{1}$$

$$\pi_S(a\mid c_{\text{brief}},h_t)=\text{LM}_{\theta}(a\mid c_{\text{brief}},h_t)\tag{2}$$

> where $\theta$ are the student parameters being optimized and $\bar\theta$ is an exponential moving average (EMA) of $\theta$. The information asymmetry resides entirely in the conditioning context; the EMA copy provides a slowly evolving target that stabilizes training.

其中 $\theta$ 是被优化的学生参数，$\bar\theta$ 是 $\theta$ 的**指数移动平均（EMA）**。信息不对称**完全体现在条件上下文**上；EMA 副本提供一个缓慢演化的目标，以稳定训练。

> ［原图 Figure 2］OSPD 总览：同一模型在信息不对称下兼任教师与学生；学生从 $c_{\text{brief}}$ 生成 on-policy 轨迹；EMA 教师从 $c_{\text{full}}$ 给出 token 级监督；角色感知散度切换适配双峰置信结构；渐进式特质遮蔽从"压缩的完整档案"（阶段 1）过渡到"仅身份 + 人格"（阶段 2）。
> Figure 2: Overview of OSPD.

<!--FIG ospd/fig2.png | 原论文 Figure 2（OSPD 总体流程）-->

> Figure 2 illustrates the overall pipeline. The student generates dialogue trajectories from its own policy, the teacher evaluates each trajectory under privileged information, and the resulting token-level distributional signal drives parameter updates through a role-aware divergence objective.

图 2 展示整体流程：学生按自己的策略生成对话轨迹，教师在特权信息下评估每条轨迹，由此得到的 token 级分布信号通过角色感知散度目标驱动参数更新。

### 3.2 On-Policy Self-Distillation / On-policy 自蒸馏

> To eliminate the distribution mismatch inherent in off-policy distillation, the student generates its own training trajectories. Each training step proceeds as follows.

为消除 off-policy 蒸馏固有的分布不匹配，**学生自己生成训练轨迹**。每个训练步如下：

> **Step 1: On-Policy Generation.** The student samples a response $\hat a_t\sim\pi_S(\cdot\mid c_{\text{brief}},h_t)$. The training distribution is the student's own behavioral distribution, directly removing exposure bias.

**第 1 步：on-policy 生成。** 学生采样回答 $\hat a_t\sim\pi_S(\cdot\mid c_{\text{brief}},h_t)$。训练分布就是学生自身的行为分布，**直接消除曝光偏差**。

> **Step 2: Teacher Evaluation.** Using the same dialogue context $h_t$ but conditioned on $c_{\text{full}}$, the EMA teacher computes a distribution over each token position of $\hat a_t$: $\pi_T(\cdot\mid c_{\text{full}},h_t,\hat a_{t,<k})$ for $k=1,\ldots,|\hat a_t|$. These distributions serve as position-wise supervision targets.

**第 2 步：教师评估。** 使用相同对话上下文 $h_t$，但以 $c_{\text{full}}$ 为条件，EMA 教师计算 $\hat a_t$ 每个 token 位置上的分布：$\pi_T(\cdot\mid c_{\text{full}},h_t,\hat a_{t,<k})$，$k=1,\ldots,|\hat a_t|$。这些分布作为**逐位置监督目标**。

> **Step 3: Divergence Computation.** The role-aware divergence loss $\mathcal{L}_{\text{OSPD}}$ is computed over the trajectory (§3.3).

**第 3 步：散度计算。** 在整条轨迹上计算角色感知散度损失 $\mathcal{L}_{\text{OSPD}}$（见 §3.3）。

> **Step 4: Gradient Update.** Gradients flow only through the student's log-probabilities; teacher logits are treated as fixed targets.

**第 4 步：梯度更新。** 梯度**只流经学生的对数概率**；教师 logits 视为固定的目标。

> A key distinction from pure self-play methods such as SPIN is that the OSPD teacher continuously injects external information through $c_{\text{full}}$. The model does not self-reinforce its own biases; instead, it aligns toward a distribution conditioned on richer information, preventing the policy saturation that plagues closed-loop self-distillation.

与 SPIN 这类纯自博弈方法的关键区别是：OSPD 的教师**持续通过 $c_{\text{full}}$ 注入外部信息**。模型不是在自我强化自身偏见，而是向"以更丰富信息为条件的分布"对齐，从而避免闭环自蒸馏常见的策略饱和。

> **EMA Teacher Stabilization.** Sharing parameters between teacher and student creates a moving-target problem: naive parameter sharing causes the target distribution to shift with every gradient step, risking training oscillation. We maintain an EMA copy of the student parameters as the teacher:

**EMA 教师稳定化。** 教师与学生共享参数会带来"移动靶"问题：朴素共享会让目标分布随每个梯度步漂移，训练可能震荡。我们用学生参数的 EMA 副本作为教师：

$$\bar\theta\leftarrow\alpha\,\bar\theta+(1-\alpha)\,\theta\tag{4}$$

> with momentum $\alpha\in[0.99,0.999]$, following the mean-teacher paradigm. The EMA teacher evolves slowly, providing a smoothed target that lags behind the student by a controlled margin.

动量 $\alpha\in[0.99,0.999]$，沿用 mean-teacher 范式。EMA 教师演化缓慢，提供落后学生一个受控幅度的平滑目标。

### 3.3 Role-Aware Divergence Switching / 角色感知散度切换

> The bimodal confidence structure of role-playing dialogue necessitates position-dependent learning strategies. When the teacher processes character-critical content—domain knowledge, catchphrases, value judgments—the privileged profile provides decisive guidance and the teacher distribution concentrates sharply (low entropy). At generic utterances—greetings, transitions, open-ended remarks—even full profile access leaves considerable uncertainty (high entropy).

角色扮演对话的双峰置信结构要求**位置相关**的学习策略。当教师处理角色关键内容（领域知识、口头禅、价值判断）时，特权档案给出决定性引导，教师分布**高度集中（低熵）**；而在通用话语（问候、过渡、开放式评论）处，即便有完整档案，不确定性依然很大（**高熵**）。

> We compute the teacher entropy at each token position $k$:

计算每个 token 位置的教师熵：

$$\mathcal{H}_k=\mathcal{H}\big(\pi_T(\cdot\mid c_{\text{full}},h,\hat a_{<k})\big)\tag{5}$$

> and define a gating coefficient:

并定义门控系数：

$$\alpha_k=\sigma\!\left(\frac{\mathcal{H}_k-\mu_{\mathcal{H}}}{\tau}\right)\tag{6}$$

> where $\mu_{\mathcal{H}}$ is the running mean of teacher entropy within the current batch and $\tau$ is a temperature hyperparameter.

其中 $\mu_{\mathcal{H}}$ 是当前 batch 内教师熵的滑动均值，$\tau$ 是温度超参。

> The distillation loss interpolates between reverse and forward KL:

蒸馏损失在反向 KL 与正向 KL 之间插值：

$$\mathcal{L}_{\text{OSPD}}=\sum_k\Big[(1-\alpha_k)\,D_{\text{KL}}(\pi_S\|\pi_T)+\alpha_k\,D_{\text{KL}}(\pi_T\|\pi_S)\Big]\tag{7}$$

> Low $\alpha_k$ (high teacher confidence) activates reverse KL, which is mode-seeking and drives precise imitation of peaked character behaviors. High $\alpha_k$ (low teacher confidence) activates forward KL, which is mode-covering and preserves expressive diversity.

$\alpha_k$ 低（教师置信高）时激活**反向 KL**：它**寻模（mode-seeking）**，驱动对尖峰角色行为的精确模仿；$\alpha_k$ 高（教师置信低）时激活**正向 KL**：它**覆模（mode-covering）**，保留表达多样性。

> This mechanism differs from generic adaptive divergence methods in a fundamental way: our switching logic is grounded in the semantic structure of role-playing dialogue. Teacher entropy directly reflects the informativeness of the privileged profile at the current position—low entropy signals that $c_{\text{full}}$ provides decisive guidance, high entropy signals that the profile is non-informative here. The divergence choice thus functions as an implicit detector of where privileged information matters.

该机制与通用自适应散度方法有本质不同：我们的切换逻辑**扎根于角色扮演对话的语义结构**。教师熵直接反映特权档案在当前位点的信息量——低熵说明 $c_{\text{full}}$ 提供了决定性引导，高熵说明档案在此无信息。于是"选哪种散度"本身成了一个**隐式的"特权信息何处重要"检测器**。

### 3.4 Progressive Trait Masking Curriculum / 渐进式特质遮蔽课程

> Naive information reduction—simply shortening the profile—ignores the hierarchical structure of character knowledge. We decompose the character profile into five semantic dimensions: i) Identity: name, age, occupation, relationships; ii) Personality: core values, emotional disposition; iii) Knowledge: domain expertise, character-specific facts; iv) Style: speech patterns, vocabulary, register; v) History: formative events, growth arc.

朴素的信息削减——单纯把档案变短——忽略了角色知识的**层级结构**。我们把角色档案分解为五个语义维度：(i) **身份**：姓名、年龄、职业、关系；(ii) **人格**：核心价值观、情绪倾向；(iii) **知识**：领域专长、角色特定事实；(iv) **风格**：说话模式、词汇、语域；(v) **经历**：塑形事件、成长弧线。

> **Stage 1 (Warm-up, 1 epoch).** The student receives a compressed version of all five dimensions (~500 tokens), while the teacher accesses the full profile. The moderate information gap eases early optimization.

**阶段 1（预热，1 个 epoch）。** 学生获得**五维压缩版**（约 500 token），教师仍看完整档案。**适中的信息差**让早期优化更容易。

> **Stage 2 (Masking, 2 epochs).** The student sees only Identity and Personality (~100 tokens); Knowledge, Style, and History are masked. The teacher retains the full profile. This forces the model to internalize deeper character knowledge into its parameters rather than relying on the input context.

**阶段 2（遮蔽，2 个 epoch）。** 学生**只看到身份与人格**（约 100 token），知识、风格与经历被遮蔽；教师保留完整档案。这迫使模型把更深的角色知识**内化进参数**，而非依赖输入上下文。

> The masking order reflects the information hierarchy at inference time: identity and personality constitute "public" information that users always specify, whereas knowledge, style, and history are "deep" information that is difficult to convey in a short prompt yet critical for persona consistency. Stage 1 uses an elevated temperature $\tau$ to broaden the gate $\alpha_k$ toward forward KL, providing broad-coverage learning; Stage 2 restores the standard temperature, letting the divergence switch be fully entropy-driven.

遮蔽顺序反映推理时的信息层级：身份与人格是用户**总会提供**的"公开"信息，而知识、风格、经历是难以在短提示里传达、却对人格一致性至关重要的"深层"信息。阶段 1 用较高的温度 $\tau$ 把门 $\alpha_k$ 推向正向 KL，以获得广覆盖的学习；阶段 2 恢复标准温度，让散度切换**完全由熵驱动**。

### 3.5 Trajectory Filtering / 轨迹过滤

> Not all on-policy trajectories are useful for distillation. When the student generates a severely out-of-character response, the teacher's distribution conditioned on this aberrant prefix may itself become unreliable. We introduce a lightweight Persona Consistency Verifier (PCV) that filters trajectories at two granularities: turn-level (trait adherence of each reply) and dialogue-level (cross-turn consistency). Only accepted trajectories contribute to $\mathcal{L}_{\text{OSPD}}$.

并非所有 on-policy 轨迹都适合蒸馏。当学生生成严重出戏的回复时，教师在这个异常前缀上的条件分布本身也可能不可靠。我们引入轻量的**人格一致性校验器（PCV）**，在两个粒度上过滤：**轮次级**（每条回复的特质遵循度）与**对话级**（跨轮一致性）。只有被接受的轨迹才计入 $\mathcal{L}_{\text{OSPD}}$。

> The PCV is an off-the-shelf quality filter, not a training objective—OSPD does not optimize for PCV scores, which fundamentally distinguishes it from RL approaches that optimize against a reward model. Our primary implementation uses GPT-5.1 as the LLM judge; Appendix D.2 compares it with an embedding-based MLP classifier, which yields a similar CharacterBench average (3.48 vs. 3.51).

PCV 是**现成的质量过滤器，而不是训练目标**——OSPD 并不去优化 PCV 分数，这一点把它与"针对奖励模型做优化"的 RL 方法从根本上区分开。主实现用 GPT-5.1 作 LLM 裁判；附录 D.2 与基于嵌入的 MLP 分类器做了对比，CharacterBench 平均分相近（3.48 vs. 3.51）。

### 3.6 Training Objective / 训练目标

> The overall loss combines the self-distillation objective with a supervised fine-tuning (SFT) regularizer:

总损失把自蒸馏目标与监督微调（SFT）正则项结合起来：

$$\mathcal{L}=\mathcal{L}_{\text{OSPD}}+\lambda\cdot\mathcal{L}_{\text{SFT}}\tag{8}$$

> where $\mathcal{L}_{\text{SFT}}$ is the standard next-token prediction loss on curated character dialogues and $\lambda$ is tuned from $\{0.1,0.5,1.0\}$. The SFT term maintains generation quality and prevents the mode collapse that can arise from pure distributional matching.

其中 $\mathcal{L}_{\text{SFT}}$ 是在精选角色对话上的标准下一 token 预测损失，$\lambda$ 从 $\{0.1,0.5,1.0\}$ 中调；SFT 项维持生成质量，防止纯分布匹配导致的**模式坍缩**。

---

## 4 Experiments / 实验

### 4.1 Setup（摘译）

> We use Qwen2.5-7B-Instruct as the base model for all experiments and extend to Qwen2.5-14B-Instruct for scaling analysis. All methods are fine-tuned with LoRA (rank = 64, $\alpha$ = 16, dropout = 0.1) using AdamW with a learning rate of 2e-5 and cosine scheduling. For OSPD, the EMA momentum is $\alpha$ = 0.995, on-policy rollouts run for 20 turns (Stage 1) and 40 turns (Stage 2), with 16 dialogues per training step. Training uses 8 × H100 GPUs.

所有实验以 **Qwen2.5-7B-Instruct** 为基座，扩展到 14B 做规模分析。所有方法用 LoRA（rank=64、$\alpha$=16、dropout=0.1）微调，AdamW、学习率 2e-5、余弦调度。OSPD 的 EMA 动量 $\alpha$=0.995；on-policy rollout 在阶段 1 跑 20 轮、阶段 2 跑 40 轮；每个训练步 16 段对话；8 × H100。

> We train primarily on CoSER, which provides 17,966 characters from 771 books with structured character knowledge bases, and supplement with Beyond Dialogue for profile–dialogue alignment data. ... The dialogue partner is Qwen2.5-7B-Instruct, mixing natural conversation (70%) with persona-probing questions (30%) designed from $c_{\text{full}}$.

主训练数据为 **CoSER**（771 本书中的 17,966 个角色，带结构化角色知识库），并用 Beyond Dialogue 补充"档案—对话"对齐数据。对话方为 Qwen2.5-7B-Instruct，混合**自然对话（70%）**与由 $c_{\text{full}}$ 设计的**人设探询问题（30%）**。

> We evaluate on three complementary benchmarks: i) CharacterBench: 22,859 human-annotated samples across 3,956 characters with 11 evaluation dimensions ... in both Chinese and English, scored on a 1–5 scale by GPT-4; ii) CharacterEval: 77 characters with 1,785 multi-turn dialogues in Chinese, measuring 13 metrics across 4 dimensions; iii) SocialBench: 500 character profiles with 6,000+ questions and 30,800+ multi-turn dialogues in English ... via accuracy-based metrics.

三个互补基准：(i) **CharacterBench**：3,956 个角色、22,859 条人工标注样本、11 个评测维度（中英双语），GPT-4 按 1–5 打分；(ii) **CharacterEval**：77 个角色、1,785 段中文多轮对话、13 项指标 4 个维度；(iii) **SocialBench**：500 个角色档案、6,000+ 问题、30,800+ 段英文多轮对话，用**准确率**类指标。

> We report benchmark-specific scores alongside two cross-benchmark metrics: Prompt-to-Line consistency (P2L), measuring per-turn alignment with the character profile; and the Internalization Ratio (IR = Perf($c_{\text{brief}}$)/Perf($c_{\text{full}}$)), measuring how well the model performs under limited information.

除各基准分数外，报告两个跨基准指标：**P2L**（逐轮与角色档案的对齐度）与**内化率 IR = Perf($c_{\text{brief}}$)/Perf($c_{\text{full}}$)**（在信息受限下的表现保持程度）。

> Baselines: SFT; SFT+DPO; PCL (persona-aware contrastive learning); Multi-turn RL (PPO with multi-dimensional consistency rewards); CPO; Off-policy Distillation (from an independent Qwen2.5-72B teacher); OSPD-FixedFwd / OSPD-FixedRev (只固定正向/反向 KL 的变体). At inference time, all methods use $c_{\text{brief}}$ only.

基线：SFT；SFT+DPO；PCL（人格感知对比学习）；多轮 RL（带多维一致性奖励的 PPO）；CPO；off-policy 蒸馏（独立 Qwen2.5-72B 教师）；以及只固定正向/反向 KL 的两个 OSPD 变体。**推理时所有方法都只用 $c_{\text{brief}}$**。

### 4.2 Main Results / 主要结果

**Table 1：主结果**（CB = CharacterBench 1–5；CE = CharacterEval 1–5；SB = SocialBench %；IR 为内化率）

| Method | CB Avg ↑ | CE PC ↑ | CE Avg ↑ | SB SA ↑ | SB Avg ↑ | IR ↑ |
|---|---|---|---|---|---|---|
| SFT | 3.00 | 2.90 | 3.12 | 59.4 | 56.8 | 0.71 |
| SFT + DPO | 3.15 | 3.08 | 3.24 | 61.5 | 58.5 | 0.74 |
| PCL† | 3.19 | 3.06 | 3.22 | 61.7 | 58.9 | 0.73 |
| Multi-turn RL† | 3.39 | 3.47 | 3.52 | 65.5 | 62.4 | 0.78 |
| CPO† | 3.28 | 3.33 | 3.41 | 66.0 | 63.2 | 0.76 |
| Off-policy Distill. | 3.27 | 3.16 | 3.30 | 64.1 | 61.5 | 0.77 |
| OSPD-FixedFwd | 3.37 | 3.36 | 3.47 | 65.8 | 63.0 | 0.82 |
| OSPD-FixedRev | 3.38 | 3.36 | 3.43 | 64.4 | 61.8 | 0.80 |
| **OSPD** | **3.51** | **3.49** | **3.58** | **67.6** | **64.8** | **0.86** |

> **OSPD vs. SFT.** OSPD outperforms SFT by +0.51 on CharacterBench (3.51 vs. 3.00) and +0.59 on CharacterEval PC (3.49 vs. 2.90), confirming that the self-distillation framework effectively transfers deep character understanding from privileged to limited information conditions. Improvements extend to overall metrics (CE Avg +0.46, SB Avg +8.0%), showing no sacrifice of general performance.

**OSPD vs. SFT。** 在 CharacterBench 上 +0.51（3.51 vs. 3.00），在 CharacterEval PC 上 +0.59（3.49 vs. 2.90），证实该自蒸馏框架能把"深层角色理解"从特权信息条件**迁移到信息受限条件**。提升也体现在整体指标（CE Avg +0.46、SB Avg +8.0%），说明**没有牺牲通用表现**。

> **On-policy vs. off-policy distillation.** Despite using a 10× smaller model as teacher, OSPD surpasses the off-policy 72B distillation baseline by +0.24 on CharacterBench (3.51 vs. 3.27), demonstrating that on-policy trajectory generation matters more than teacher capacity for persona consistency.

**On-policy vs. off-policy 蒸馏。** 尽管"教师"小了 10 倍，OSPD 仍比 72B 的 off-policy 蒸馏基线高 +0.24（3.51 vs. 3.27）——说明对人格一致性而言，**on-policy 轨迹生成比教师容量更重要**。

> **OSPD vs. RL methods.** OSPD outperforms Multi-turn RL on CharacterBench (+0.12) and SocialBench SA (+2.1%) without any reward engineering. Multi-turn RL is the strongest baseline on persona-specific metrics (CE PC 3.47) ... while CPO achieves the highest baseline SB SA (66.0%) ... Neither RL method requires external teachers, but both demand carefully engineered rewards.

**OSPD vs. RL 方法。** 在**没有任何奖励工程**的情况下，OSPD 在 CharacterBench 上比多轮 RL 高 +0.12、在 SocialBench SA 上高 +2.1%。多轮 RL 仍是"人格专项指标"上最强的基线（CE PC 3.47），CPO 则有最高的基线 SB SA（66.0%）。两种 RL 方法都不需要外部教师，但**都需要精心设计的奖励**。

> **Divergence switching matters.** Full OSPD outperforms both fixed-divergence variants, with FixedFwd and FixedRev showing complementary weaknesses: FixedRev achieves a comparable CB score (3.38) through mode-seeking but sacrifices self-awareness (SB SA 64.4% vs. 67.6%), while FixedFwd preserves diversity but loses precision at character-critical positions.

**散度切换确实有用。** 完整 OSPD 优于两个固定散度变体，而 FixedFwd 与 FixedRev 的短板恰好互补：FixedRev 靠寻模拿到接近的 CB（3.38），却牺牲了自我认知（SB SA 64.4% vs. 67.6%）；FixedFwd 保住了多样性，却在角色关键位点失去精度。

> **Internalization.** OSPD achieves an IR of 0.86, substantially closing the gap between $c_{\text{brief}}$ and $c_{\text{full}}$ conditions compared to SFT (0.71) and even Multi-turn RL (0.78). This indicates that progressive trait masking successfully forces the model to encode character knowledge into its parameters.

**内化。** OSPD 的 IR 达 0.86，显著缩小了 $c_{\text{brief}}$ 与 $c_{\text{full}}$ 两种条件之间的差距——对比 SFT（0.71）甚至多轮 RL（0.78）。这说明渐进式特质遮蔽成功迫使模型把角色知识**编码进参数**。

---

## 5 Analysis / 分析

### 5.1 Multi-Turn Robustness / 多轮鲁棒性

> Figure 3 plots persona consistency as dialogue length increases from 10 to 60 turns.

图 3 给出对话长度从 10 轮到 60 轮时的人格一致性变化。

> OSPD degrades by only 5.2 points from 10 to 60 turns (88.2 → 83.0), while SFT drops 22.0 points (82.0 → 60.0) and Multi-turn RL drops 12.0 points (86.0 → 74.0). The gap between OSPD and baselines widens progressively: at 10 turns the advantage over Multi-turn RL is 2.2 points, growing to 9.0 at 60 turns. On-policy training on long rollouts (40 turns in Stage 2) teaches the model to recover from minor drift rather than compound errors, explaining the flatter decay curve.

从 10 轮到 60 轮，OSPD 只下降 **5.2** 分（88.2 → 83.0），而 SFT 掉 **22.0** 分（82.0 → 60.0）、多轮 RL 掉 **12.0** 分（86.0 → 74.0）。OSPD 与基线的差距**逐步拉大**：10 轮时领先多轮 RL 2.2 分，到 60 轮时扩大到 9.0 分。阶段 2 在长 rollout（40 轮）上做 on-policy 训练，使模型学会**从轻微漂移中恢复**而不是让错误累积，这解释了更平缓的衰减曲线。

> Notably, Off-policy Distillation degrades faster than Multi-turn RL despite similar 10-turn performance (−16.5 vs. −12.0 from 10 to 60 turns), highlighting the severity of distribution mismatch in extended dialogues.

值得注意的是，off-policy 蒸馏虽然 10 轮表现接近，但衰减比多轮 RL 更快（10→60 轮：−16.5 vs. −12.0），凸显了长对话中**分布不匹配的严重性**。

### 5.2 Ablation Study / 消融

**Table 2：消融**（CB = CharacterBench 总平均；CE PC = CharacterEval 人格一致性）

| Variant | CB Avg ↑ | CE PC ↑ |
|---|---|---|
| OSPD (full) | 3.51 | 3.49 |
| w/o on-policy (off-policy traj.) | 3.29 | 3.22 |
| Fixed Forward KL | 3.37 | 3.36 |
| Fixed Reverse KL | 3.38 | 3.36 |
| w/o trait masking curriculum | 3.41 | 3.37 |
| w/o PCV filtering | 3.47 | 3.40 |

> 逐行含义（编者补注）：去掉 on-policy 轨迹影响最大（−0.22）；固定单一 KL 次之；去掉特质遮蔽课程为 −0.10；去掉 PCV 过滤为 −0.04（说明坏轨迹确实有害，但相对次要）。

---

## 术语对照（编者整理）

| English | 中文 | 说明 |
|---|---|---|
| persona consistency / persona drift | 人格一致性 / 人格漂移 | 长对话中角色"变回通用助手" |
| on-policy / off-policy distillation | on-policy / off-policy 蒸馏 | 轨迹由谁生成 |
| privileged information | 特权信息 | 仅教师可见的完整人设 |
| EMA teacher | EMA 教师 | 学生参数的指数移动平均副本 |
| reverse / forward KL | 反向 / 正向 KL | 寻模 / 覆模 |
| bimodal confidence | 双峰置信结构 | 低熵角色位点 + 高熵通用位点 |
| trait masking | 特质遮蔽 | 五维（身份/人格/知识/风格/经历）逐级扣留 |
| PCV | 人格一致性校验器 | 过滤轨迹，非训练目标 |
| IR (Internalization Ratio) | 内化率 | 受限信息下表现保持度 |

---

> 引用请以 arXiv 原文为准：<https://arxiv.org/abs/2609.34418>
