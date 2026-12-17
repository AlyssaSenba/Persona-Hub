# PRIME 全文（中英对照）

> **PRIME: Training Free Proactive Reasoning via Iterative Memory Evolution for User-Centric Agent**
> Prince Zizhuang Wang, Shuli Jiang（卡内基梅隆大学，Carnegie Mellon University）
> arXiv:2604.07645v1｜HTML 版：https://arxiv.org/html/2604.07645v1
>
> 本文是作者对照 arXiv HTML 版逐段转写的中英对照本：**引用块（`>`）为英文原文，紧随其后的常规段落为中文译文**。公式、表格数值、超参数保持原文；原文插图未内嵌，图注照译并标注 `［图 N］`。参考文献保留英文原样。
>
> 说明：PRIME 与 Training-Free GRPO 分属不同团队、彼此未互引，但思路同源——都把"改进智能体"从**参数空间**搬到**上下文/记忆空间**，都用"多路采样 + 组内相对比较"来生成经验。PRIME 的独特之处在于：它把经验组织成**三区（golden / warning / preference）+ 三阶段（exploration / verification / completion）** 的结构化记忆库，并引入**进化算子（mutation / generalization / crossover / pruning）** 做元级优化。参见同目录 `01-training-free-grpo.zh-en.md` 与 `06-comparison.md`。

---

## 编者按（不属于论文原文）

如果把 Training-Free GRPO 理解为"用 GRPO 的骨架做上下文学习"，那么 PRIME 可以理解为"用**记忆库**做上下文学习，并把这个记忆库当作可进化的对象来优化"。

三个值得注意的设计：

1. **三个语义区**：golden（$R\ge0.7$，成功策略，作为正向引导）、warning（$R\le0.3$，失败模式，作为警示）、preference（介于两者之间，记录用户偏好与行为模式）。这比"一个扁平经验列表"多了**极性**信息——检索时正例、反例、偏好各有分工。
2. **阶段感知检索（stage-aware retrieval）**：把一次交互按轮次位置切成 exploration（前 25%）/ verification（中间 50%）/ completion（后 25%），经验在蒸馏时打上阶段标签，检索时按阶段过滤。这解决了"早期该问问题、晚期该给答案"这类时序错配。
3. **四个进化算子带概率**：mutation $p=0.10$、generalization $p=0.05$、crossover $p=0.02$、pruning 按周期调度。这是一套"遗传算法式"的记忆维护策略——论文明确说它是"把记忆库当作优化对象"，用 updater 分布 $\mu$ 表示，而不是对策略参数求梯度。

作者也诚实报告了局限：GRPO 的绝对性能仍更高（直接参数优化），PRIME 的卖点是**免梯度、可审计、可跨模型迁移**，以及在多轮信用分配困难时更省心。

---

## Abstract / 摘要

> The development of autonomous tool-use agents for complex, long-horizon tasks in collaboration with human users has become the frontier of agentic research. During multi-turn Human-AI interactions, the dynamic and uncertain nature of user demands poses a significant challenge; agents must not only invoke tools but also iteratively refine their understanding of user intent through effective communication. While recent advances in reinforcement learning offer a path to more capable tool-use agents, existing approaches require expensive training costs and struggle with turn-level credit assignment across extended interaction horizons.

面向复杂长时程任务、与人类用户协作的自主工具使用智能体，已成为智能体研究的前沿。在多轮人机交互中，用户需求的动态性与不确定性构成重大挑战：智能体不仅要调用工具，还要通过有效沟通迭代地精化对用户意图的理解。近期强化学习的进展为更强的工具使用智能体提供了路径，但现有方法训练成本高昂，且难以在拉长的交互时程上做**轮次级信用分配**（turn-level credit assignment）。

> To this end, we introduce PRIME (Proactive Reasoning via Iterative Memory Evolution), a gradient-free learning framework that enables continuous agent evolvement through explicit experience accumulation rather than expensive parameter optimization. PRIME distills multi-turn interaction trajectories into structured, human-readable experiences organized across three semantic zones: successful strategies, failure patterns, and user preferences. These experiences evolve through meta-level operations and guide future agent behavior via retrieval-augmented generation.

为此我们提出 **PRIME（Proactive Reasoning via Iterative Memory Evolution，通过迭代记忆演化实现主动推理）**：一个**无梯度**的学习框架，通过显式的经验积累而非昂贵的参数优化，让智能体持续演化。PRIME 把多轮交互轨迹蒸馏为结构化的、人类可读的经验，并按三个语义区组织：成功策略、失败模式、用户偏好。这些经验通过元级操作演化，并在推理时经检索增强生成（RAG）引导智能体行为。

> Our experiments across several diverse user-centric environments demonstrate that PRIME achieves competitive performance with gradient-based methods while offering cost-efficiency and interpretability. Together, PRIME presents a practical paradigm for building proactive, collaborative agents that learn from Human-AI interaction without the computational burden of gradient-based training.

在多个不同的"以用户为中心"（user-centric）环境上的实验表明：PRIME 达到了与基于梯度的方法相当的性能，同时具备成本效率与可解释性。PRIME 为构建"从人机交互中学习、却不承担梯度训练算力负担"的主动协作型智能体，提供了一个实用范式。

---

## 1 Introduction / 引言

> Large Language Models (LLMs) are increasingly being deployed as autonomous agents capable of using tools to interact with the world. A primary challenge in this new paradigm is mastering dynamic, multi-turn dialogues with human users, which requires a dual capability: the technical skill to invoke tools and the communicative skill to understand a user's evolving intent. Although Supervised Fine-Tuning (SFT) on expert data provides a baseline for agent behavior, it often results in rigid policies that fail to generalize to the unpredictable nature of real-world conversations. Training proactive agents that understand user intents while handling complex multi-turn tool-using tasks remains an open challenge.

大语言模型正越来越多地被部署为能够使用工具与世界交互的自主智能体。这一新范式的首要挑战是掌握与人类用户的动态多轮对话，它要求**双重能力**：调用工具的技术能力，以及理解用户不断演化意图的沟通能力。尽管在专家数据上做监督微调（SFT）为智能体行为提供了基线，但它往往得到僵化的策略，难以泛化到真实对话不可预测的本性。训练"既懂用户意图、又能完成复杂多轮工具使用任务"的主动型智能体，仍是一个开放难题。

> Recent advances in reinforcement learning (RL) offer a compelling alternative, promising more robust and adaptive agents through interactive learning. RL has proven effective for enhancing LLM capabilities in reasoning tasks, and the focus has recently shifted toward agents that interact with complex external tools and environments. Frameworks like ToolRL and Sweet-RL employ RL to teach agents to use external tools such as API functions for complex reasoning tasks. For user-centric tasks requiring proactive interaction with human users, UserRL and UserVille introduce multi-turn credit assignment to address sparse, delayed rewards in extended dialogues. These efforts have successfully equipped agents to operate tools within their respective environments, establishing a foundation for more complex interactive tasks.

强化学习的近期进展提供了有吸引力的替代方案，承诺通过交互式学习得到更稳健、更自适应的智能体。RL 已被证明能有效提升 LLM 的推理能力，而研究重心近来转向"与复杂外部工具和环境交互"的智能体。ToolRL、Sweet-RL 等框架用 RL 教智能体把 API 函数这类外部工具用于复杂推理任务。对于需要主动与人类用户交互的 user-centric 任务，UserRL 与 UserVille 引入多轮信用分配，以应对长对话中稀疏、延迟的奖励。这些工作成功让智能体能在各自环境内操作工具，为更复杂的交互任务打下了基础。

> However, gradient-based RL presents significant challenges for user-centric agents: multi-GPU training infrastructure is expensive, learned improvements are opaque and difficult to audit, and adaptation to new scenarios requires complete retraining cycles. To this end, we propose PRIME (Proactive Reasoning via Iterative Memory Evolution), which takes a fundamentally different approach by treating agent improvement as a knowledge accumulation problem rather than a parameter optimization problem.

然而对 user-centric 智能体而言，基于梯度的 RL 带来显著挑战：多 GPU 训练基础设施昂贵；学到的改进不透明、难以审计；适配新场景需要完整的重训周期。为此我们提出 PRIME，走一条根本不同的路径：把**智能体的改进视为知识积累问题**，而不是参数优化问题。

> The central insight is that multi-turn user-centric interactions generate rich learning signals that can be captured, organized, and reused without gradient computation. When an agent successfully helps a user discover their hidden intent through clarifying questions, that successful strategy can be distilled into an explicit memory and retrieved when similar situations arise. When an agent fails by asking redundant questions that frustrate the user, that failure pattern can be documented and avoided in the future. This explicit knowledge representation enables continuous adaptation during deployment, transfer of learned strategies across different model architectures, and human inspection of what the agent has learned.

核心洞见是：多轮 user-centric 交互会产生丰富的学习信号，这些信号**无需梯度计算**就能被捕获、组织与复用。当智能体通过澄清式提问成功帮用户发现隐藏意图时，这套成功策略可以被蒸馏成一条显式记忆，在相似情境再现时被检索出来。当智能体因反复问冗余问题而令用户沮丧、最终失败时，这个失败模式可以被记录下来，将来避免。这种显式知识表示使**部署期持续适配**、**跨模型架构迁移学到的策略**以及**人类审查智能体到底学到了什么**成为可能。

> PRIME achieves this through four interconnected phases that form a continuous learning cycle: exploration of interaction environments to collect diverse trajectories, distillation of those trajectories into structured memories with multi-turn credit assignment, evolution of the memory library through meta-level optimization, and inference where retrieved memories augment agent responses to better assist human users.

PRIME 通过四个相互衔接的阶段构成一个持续学习循环：**探索**（exploration）交互环境以收集多样轨迹；**蒸馏**（distillation）这些轨迹、并用多轮信用分配转成结构化记忆；通过元级优化**演化**（evolution）记忆库；以及在**推理**（inference）阶段用检索到的记忆增强智能体回复，更好地帮助人类用户。

> Our main contributions are as follows:

我们的主要贡献如下：

> - We introduce PRIME, a gradient-free learning framework that improves user-centric agents through explicit memory accumulation rather than parameter optimization, eliminating the need for multi-GPU training while enabling interpretable, transferable improvements.

- 提出 PRIME：一个无梯度学习框架，通过显式记忆积累而非参数优化来改进 user-centric 智能体，免去多 GPU 训练，同时带来可解释、可迁移的改进。

> - We propose a memory distillation pipeline that leverages multi-turn credit assignment to identify key decision points in interaction trajectories, converting raw experiences into structured, retrievable knowledge, and design a memory evolution mechanism with mutation, generalization, crossover, and pruning operators that refines the memory library through meta-level optimization.

- 提出记忆蒸馏流水线：利用多轮信用分配识别交互轨迹中的关键决策点，把原始经验转成结构化、可检索的知识；并设计带 mutation、generalization、crossover、pruning 四类算子的记忆演化机制，通过元级优化精炼记忆库。

> - We demonstrate that PRIME achieves competitive performance with RL-trained agents on eight user-centric benchmarks while requiring much fewer GPU-hours, and that memory libraries transfer effectively across model architectures.

- 证明 PRIME 在八个 user-centric 基准上与 RL 训练的智能体性能相当，而所需 GPU 小时数远少；并证明记忆库能有效地跨模型架构迁移。

---

## 2 Preliminaries / 预备知识

### Multi-Turn User-Agent Interaction / 多轮用户—智能体交互

> We model multi-turn agent-user interaction as a Markov Decision Process $\mathcal{M}=(\mathcal{S},\mathcal{A},\mathcal{T},\mathcal{R},\gamma,H)$ where states $\mathcal{S}$ encompass conversation history and environment context, actions $\mathcal{A}$ combine structured response types with natural language, and horizon $H$ bounds interaction length. The agent executes policy $\pi_\theta(a|s)$ to produce trajectories $\tau=\{(s_t,a_t,r_t)\}_{t=0}^T$, with the objective of maximizing expected cumulative reward:

我们把多轮智能体—用户交互建模为马尔可夫决策过程 $\mathcal{M}=(\mathcal{S},\mathcal{A},\mathcal{T},\mathcal{R},\gamma,H)$：状态 $\mathcal{S}$ 涵盖对话历史与环境上下文；动作 $\mathcal{A}$ 把结构化回复类型与自然语言结合起来；时程 $H$ 限定交互长度。智能体执行策略 $\pi_\theta(a|s)$ 以产生轨迹 $\tau=\{(s_t,a_t,r_t)\}_{t=0}^T$，目标是最大化期望累积奖励：

$$\pi_\theta^* = \arg\max_{\pi_\theta}\ \mathbb{E}_{\tau\sim\pi_\theta}\left[\sum_{t=0}^{T}\gamma^{t} r_t\right] \tag{1}$$

> User-centric tasks present several major challenges: (i) user intent is latent and must be inferred through dialogue, (ii) feedback is often sparse with meaningful rewards arriving only at episode conclusion, (iii) and the state space grows unboundedly with conversation length.

user-centric 任务带来几个主要挑战：(i) 用户意图是**隐变量**，必须通过对话推断；(ii) 反馈通常稀疏，有意义的奖励只在回合结束时才出现；(iii) 状态空间随对话长度无界增长。

### Group Relative Policy Optimization / 组相对策略优化

> GRPO addresses reward sparsity by computing advantages relative to a group of sampled responses. Given prompt $x$ and responses $\{y_1,\ldots,y_G\}$ with rewards $\{r_1,\ldots,r_G\}$, advantages are normalized within each group:

GRPO 通过对一组采样回答做相对比较来计算优势，从而应对奖励稀疏。给定提示 $x$ 与回答 $\{y_1,\ldots,y_G\}$（奖励 $\{r_1,\ldots,r_G\}$），优势在每组内做归一化：

$$A_i=\frac{r_i-\text{mean}(\{r_j\})}{\text{std}(\{r_j\})} \tag{2}$$

> The policy updates to favor high-advantage responses subject to a KL constraint:

策略更新偏向高优势的回答，并受 KL 约束：

$$\mathcal{L}_{\text{GRPO}}(\theta)=\mathbb{E}_{x,\{y_i\}}\left[\sum_{i=1}^{G}A_i\log\pi_\theta(y_i|x)-\beta\,\text{KL}(\pi_\theta\|\pi_{\text{ref}})\right] \tag{3}$$

> While GRPO and related RL methods have demonstrated strong performance on multi-turn user-centric tasks, they require substantial computational resources—typically multi-GPU clusters running for days—and produce model weights that are architecture-specific and non-transferable. These constraints motivate our exploration of gradient-free alternatives that can achieve competitive performance while offering interpretability and cross-model portability.

尽管 GRPO 及相关 RL 方法在多轮 user-centric 任务上表现强劲，但它们需要大量算力——通常是多 GPU 集群跑数天——并且产出的模型权重是**架构特定、不可迁移**的。这些约束促使我们探索无梯度的替代方案：既能达到有竞争力的性能，又具备可解释性与跨模型可移植性。

### Memory Library Organization / 记忆库的组织方式

> ［图 1］记忆库的组织。上排：记忆按轨迹奖励 $R(\tau)$ 划分到三个语义区——golden（成功策略）、warning（失败模式）、preference（用户行为模式）。下排：每条记忆还标注其交互阶段——exploration（信息收集）、verification（理解精化）、completion（给出方案）。核心组件以颜色区分：situation（情境）、action（动作）、lesson（经验教训）。
> Figure 1: Memory library organization. Top row: Memories are organized by trajectory reward $R(\tau)$ into three semantic zones—golden (successful strategies), warning (failure patterns), and preference (user behavior patterns). Bottom row: Each memory is also annotated with its interaction stage—exploration (information gathering), verification (refining understanding), or completion (delivering solutions). Core components are color-coded: situation, action, and lesson.

图 1 中给出的三区示例（原文文字框内容）：

| 区 | 判据 | 用途 | 示例 |
|---|---|---|---|
| **Golden Zone** | $R(\tau)\ge\tau_g$ | 作为正向引导被检索 | 情境："我失去了妹妹……她在春天被发现"——需揭开隐藏叙事；动作："妹妹和雪人有关吗？"→ 是 → 继续追问；教训：定向的是/否问题能系统收窄假设 → 奖励 1.0 |
| **Warning Zone** | $R(\tau)\le\tau_w$ | 作为警示信号被检索 | 同一道谜题；动作："雪人的秘密是一段加密信息……"→"未覆盖任何要点"；教训：不做迭代探询就过早作答 → 奖励 0.25 |
| **Preference Zone** | $\tau_w<R(\tau)<\tau_g$ | 作为偏好提示被检索 | 用户对"雪人关联"答"是"、对"象征意义"答"否"；动作：当反馈转向时从隐喻性关联转向物理性关联；教训：跟踪用户反馈模式以指导假设精化方向 |

图 1 下排给出的三阶段示例：

- **Exploration Phase（探索阶段）**：聚焦信息收集。例（第 1/6 轮）：谜题"我失去了妹妹……在春天被发现" + 标题"The Snowman's Secret"；动作："妹妹和雪人有关吗？"→ 用户："是"；教训：针对标题要素提出宽泛假设，才能系统收窄。
- **Verification Phase（验证阶段）**：聚焦理解精化。例（第 2–5/6 轮）："雪人有象征意义吗？"→ 用户："否"；动作：转向"妹妹是被藏在雪人下面/与雪人有关吗？"；教训：当隐喻性假设失败时，改探物理性关联。
- **Completion Phase（完成阶段）**：聚焦给出解。例（第 6/6 轮）：线索已集齐——雪人相关、非象征、季节时点；动作："妹妹的头被用于雪人；春天融化"；教训：把所有线索综合成连贯答案 → 奖励 1.0。

> ［图 2］普通 LLM 与 PRIME 在 IntentionGym 任务上的对比。(A) 没有经验引导时，智能体直接跳去给方案，对用户偏好做出错误假设，被纠正后被迫反复回退。(B) 有 PRIME 时，智能体在从相似历史交互中检索到的经验引导下，系统地提出聚焦的澄清问题，高效覆盖全部缺失细节。绿勾（✓）标记有效推进用户需求的轮次；红叉（×）标记"假设而非询问"的轮次。
> Figure 2: Vanilla LLM vs. PRIME on an IntentionGym task. (A) Without experience guidance, the agent jumps directly to providing solutions, makes incorrect assumptions about user preferences, and is forced to backtrack when corrected. (B) With PRIME, the agent systematically asks focused clarifying questions that efficiently cover all missing details, guided by retrieved experiences from similar past interactions. Green checks (✓) mark productive turns that address user needs; red crosses (×) mark turns that assume rather than ask.

图 2 的对话内容（原文文字）：

> **用户请求**："I would like to plan a trip to Paris next month."（我想下个月去巴黎旅行。）
> **缺失细节**：Duration（时长，高）、Budget（预算，中）、Accommodation（住宿，中）、Activities（活动，中）、Transportation（交通，中）、Dining（餐饮，低）

**A. 普通智能体（Vanilla Agents）**

> 智能体："Here's a suggested 5-day itinerary for Paris! Day 1: Visit the Eiffel Tower and take a Seine River cruise. Day 2: Explore the Louvre Museum…" — 未做任何澄清就直接给方案 ✗

智能体："这是巴黎 5 天行程建议！第 1 天：埃菲尔铁塔 + 塞纳河游船。第 2 天：卢浮宫……" —— 未做任何澄清就直接跳到方案 ✗

> 用户："That's helpful, but I actually haven't decided how long I'll stay yet. Also, I'm on a tight budget."

用户："挺有用，但我其实还没决定待多久。另外我预算比较紧。"

> 智能体："No problem! For a budget trip, I recommend staying in hostels. The average hostel costs about €30/night. You could also save by getting a metro pass…" — 擅自假设住宿偏好 ✗

智能体："没问题！预算旅行我推荐住青旅，平均约 €30/晚。你还可以买地铁通票省钱……" —— 擅自假设住宿偏好 ✗

> 用户："I was actually hoping for an apartment rental, not a hostel. And I'm more interested in cultural experiences than tourist landmarks."

用户："我其实想租公寓，不是青旅。而且我对文化体验比对游客景点更感兴趣。"

> 智能体："Got it, let me revise. For cultural experiences, you might enjoy the Musée d'Orsay…" — 被迫反复回退 ✗
> **结果**：4 轮后只覆盖 3/6 项细节；回合浪费在错误假设上。

智能体："明白，我来改。文化体验的话你可能会喜欢奥赛博物馆……" —— 被迫反复回退 ✗
**结果**：4 轮后只覆盖 3/6 项细节；回合浪费在错误假设上。

**B. 我们的方法 PRIME**

> 智能体："I'd love to help plan your Paris trip! To give you the best suggestions, could you tell me how long you're planning to stay and what your approximate budget is?" — 提出聚焦的高优先级问题 ✓

智能体："我很乐意帮你规划巴黎之行！为了给出最合适的建议，能告诉我你打算待多久、预算大概多少吗？" —— 提出聚焦的高优先级问题 ✓

> 用户："I'm thinking about a week, with a mid-range budget."

用户："大概一周，中等预算。"

> 智能体："Great! What kinds of activities interest you most – sightseeing landmarks, cultural experiences like local art and cuisine, or shopping?" — 一次覆盖活动 + 餐饮 ✓

智能体："好！你对哪类活动最感兴趣——观光地标、本地艺术与美食这类文化体验，还是购物？" —— 一次覆盖活动 + 餐饮 ✓

> 用户："Mostly cultural experiences and sightseeing."

用户："主要是文化体验和观光。"

> 智能体："Would you prefer a central hotel for easy access to sites, or an apartment rental for a more local feel? Also, do you need help with transportation options within Paris?" — 覆盖住宿 + 交通 ✓
> **结果**：3 轮覆盖 6/6 项细节；高效，无需回退。

智能体："你更希望住市中心酒店（方便去景点），还是租公寓（更有本地生活感）？另外需要我帮你规划巴黎市内交通吗？" —— 覆盖住宿 + 交通 ✓
**结果**：3 轮覆盖 6/6 项细节；高效，无需回退。

---

## 3 Method / 方法

> We present PRIME (Proactive Reasoning via Iterative Memory Evolution), a gradient-free learning framework that enables LLM agents to continuously improve their user-centric interaction abilities through accumulated interaction memories, without modifying model parameters. Unlike gradient-based reinforcement learning methods that require expensive multi-GPU training, PRIME constructs an interpretable, transferable experience library that captures successful interaction strategies and failure patterns from multi-turn dialogues.

我们提出 PRIME：一个无梯度学习框架，让 LLM 智能体通过积累交互记忆持续提升其 user-centric 交互能力，而**不修改模型参数**。与需要昂贵多 GPU 训练的基于梯度的强化学习方法不同，PRIME 构建一个可解释、可迁移的经验库，从多轮对话中捕获成功的交互策略与失败模式。

### 3.1 Learning as Memory Evolution / 把学习视为记忆演化

> We formalize PRIME as an optimization problem over memory libraries rather than model parameters. Given a data distribution $\mathcal{D}$ over input-target pairs $(X,Y)$, a frozen LLM policy $\pi$, and a retrieval function $\rho$ that selects relevant memories from the library, the objective is to find an optimal memory library $\mathcal{M}^*$ that maximizes expected agent performance:

我们把 PRIME 形式化为**对记忆库**（而非模型参数）的优化问题。给定输入—目标对 $(X,Y)$ 上的数据分布 $\mathcal{D}$、冻结的 LLM 策略 $\pi$、以及从库中选择相关记忆的检索函数 $\rho$，目标是找到最优记忆库 $\mathcal{M}^*$，使智能体的期望表现最大：

$$\mathcal{M}^{*}=\arg\max_{\mathcal{M}}\mathbb{E}_{(X_i,Y_i)\sim\mathcal{D},\,\mathbf{m}_i\sim\rho(\cdot|X_i,\mathcal{M})}\Big[\Phi\big(\pi(\cdot|X_i,\mathbf{m}_i),Y_i\big)\Big] \tag{4}$$

> Here, the performance metric $\Phi$ measures how well the policy's output matches the desired target. $X_i$ represents the input context comprising user queries, environment state, and conversation history, while $Y_i$ captures the target outcome including task completion and user satisfaction. The retrieval function $\rho(\cdot|X_i,\mathcal{M})$ selects experiences $m_i$ from library $\mathcal{M}$ that are semantically relevant to the current situation. The policy $\pi(\cdot|X_i,\mathbf{m}_i)$ is the frozen LLM conditioned on both the input and retrieved experiences.

其中性能度量 $\Phi$ 衡量策略输出与期望目标的匹配程度。$X_i$ 表示输入上下文，由用户 query、环境状态与对话历史构成；$Y_i$ 表示目标结果，包括任务完成与用户满意度。检索函数 $\rho(\cdot|X_i,\mathcal{M})$ 从库 $\mathcal{M}$ 中挑选与当前情境语义相关的经验 $m_i$。策略 $\pi(\cdot|X_i,\mathbf{m}_i)$ 是同时以输入与检索经验为条件的冻结 LLM。

> The key distinction from gradient-based methods is that we optimize the memory library $\mathcal{M}$ rather than the policy parameters $\theta$. This optimization proceeds through a forward update mechanism where the library evolves based on collected interaction trajectories:

与基于梯度的方法的关键差别在于：我们优化记忆库 $\mathcal{M}$，而不是策略参数 $\theta$。这一优化通过前向更新机制推进，库依据收集到的交互轨迹演化：

$$\mathcal{M}_{i+1}\sim\mu(\cdot|\mathcal{M}_i,\{\tau_i|X_i,\pi\}) \tag{5}$$

> The updater distribution $\mu$ incorporates new experiences distilled from trajectories $\tau_i$ and applies evolution operations to refine existing knowledge. We can interpret this as a forward gradient that represents the direction of library improvement without requiring backpropagation through the policy.

更新分布 $\mu$ 纳入从轨迹 $\tau_i$ 蒸馏出的新经验，并施加演化操作以精炼已有知识。可以把它理解为一种"前向梯度"——它表示库的改进方向，却不需要穿过策略做反向传播。

#### Structuring Interaction Knowledge / 结构化交互知识

> In the memory library, each memory $\mathbb{m}\in\mathcal{M}$ captures interaction knowledge in a structured representation with rich contextual metadata for stage-aware retrieval:

记忆库中，每条记忆 $\mathbb{m}\in\mathcal{M}$ 以结构化表示捕获交互知识，并携带丰富的上下文元数据，用于**阶段感知检索**：

$$m=(m_{\text{core}},m_{\text{stage}},m_{\text{cond}},m_{\text{zone}}) \tag{6}$$

> where $m_{\text{core}}=(situation,action,outcome,lesson)$ captures the interaction knowledge, $m_{\text{stage}}$ records the interaction phase, $m_{\text{cond}}$ specifies applicability conditions, and $m_{\text{zone}}$ indicates the semantic zone classification. Figure 1 illustrates each component with concrete examples.

其中 $m_{\text{core}}=(situation, action, outcome, lesson)$ 承载交互知识，$m_{\text{stage}}$ 记录交互阶段，$m_{\text{cond}}$ 指定适用条件，$m_{\text{zone}}$ 表示语义区分类。图 1 用具体示例说明了各组件。

> The core components capture what happened during the interaction. For instance, in a travel planning scenario, the situation might be "user has vague multi-aspect planning request," the action could be "pair related questions (venue + headcount, budget + theme)," the outcome records the user's positive response, and the lesson abstracts the principle "combining related details in single questions covers ground efficiently."

核心组件捕获"交互中发生了什么"。例如旅行规划场景：situation 可以是"用户提出含糊的多方面规划请求"，action 是"把相关问题配对提问（场地 + 人数、预算 + 主题）"，outcome 记录用户的正面回应，lesson 则抽象出原则"在单个问题中合并相关细节，能高效覆盖信息面"。

> The stage field records the interaction phase in which the memory occurred. We define three canonical phases: the exploration phase (early interaction focused on information gathering), the verification phase (middle portion for refining understanding), and the completion phase (final stage for delivering solutions). The bottom row of Figure 1 illustrates each phase with examples. The conditions field specifies applicability criteria such as environment types and preconditions for retrieval.

stage 字段记录该记忆发生的交互阶段。我们定义三个规范阶段：**探索阶段**（交互早期，聚焦信息收集）、**验证阶段**（中段，用于精化理解）、**完成阶段**（末段，用于给出方案）。图 1 下排用示例说明各阶段。conditions 字段指定适用标准，如环境类型与检索前置条件。

> We organize memories into three semantic zones based on trajectory rewards (Figure 1): the Golden Zone contains successful strategies to replicate, the Warning Zone captures failure patterns to avoid (e.g., "jumped to generating full itinerary without clarifying questions" leading to repeated backtracking), and the Preference Zone records user behavior patterns that enable personalization. This organization ensures positive guidance dominates during retrieval while cautionary signals remain available.

我们依据轨迹奖励把记忆组织到三个语义区（图 1）：**Golden 区**存放可复制的成功策略；**Warning 区**捕获需要避免的失败模式（如"未做澄清就直接生成完整行程"导致反复回退）；**Preference 区**记录支持个性化的用户行为模式。这种组织方式确保检索时正向引导占主导，同时警示信号仍可取用。

### 3.2 The PRIME Pipeline: Exploration to Inference / PRIME 流水线：从探索到推理

> The PRIME pipeline enables progressive improvement of the memory library and consequently of agent performance through three phases: (i) exploration, (ii) distillation, and (iii) evolution.

PRIME 流水线通过三个阶段实现记忆库、进而智能体表现的渐进改进：(i) 探索；(ii) 蒸馏；(iii) 演化。

#### Exploration: Collecting Interaction Trajectories / 探索：收集交互轨迹

> The exploration phase generates raw interaction data. For each episode, the agent interacts with users multi-turn conversations, producing trajectories of the form $\tau=\{(s_t,a_t,r_t,o_t)\}_{t=0}^T$ where $s_t$ represents the state at turn $t$ comprising conversation history, environment context, and any retrieved memories; $a_t$ is the agent's action combining structured action types with natural language content; $r_t$ captures turn-level rewards; and $o_t$ records environment observation.

探索阶段产生原始交互数据。每个 episode 中，智能体与用户进行多轮对话，产生形如 $\tau=\{(s_t,a_t,r_t,o_t)\}_{t=0}^T$ 的轨迹：$s_t$ 为第 $t$ 轮的状态，包含对话历史、环境上下文与已检索到的记忆；$a_t$ 是智能体动作，把结构化动作类型与自然语言内容结合；$r_t$ 为轮次级奖励；$o_t$ 记录环境观察。

> When memory guidance is enabled, the policy incorporates retrieved knowledge through prompt augmentation:

启用记忆引导时，策略通过提示增强纳入检索到的知识：

$$\pi(a_t|s_t,\mathcal{M})=\pi_{\text{LLM}}\big(a_t\,|\,\text{prompt}(s_t,\rho(s_t,\mathcal{M}))\big) \tag{7}$$

> During exploration, we collect trajectories that cover both successful and unsuccessful interaction patterns. This diversity is essential for building a comprehensive memory library that captures the full range of situations the agent might encounter.

探索期间我们收集覆盖**成功与失败**两类交互模式的轨迹。这种多样性对于构建完备的记忆库至关重要——只有这样才能覆盖智能体可能遇到的各类情形。

#### Distillation: From Trajectories to Memories / 蒸馏：从轨迹到记忆

> The distillation phase transforms raw trajectories into structured experiences with rich contextual metadata for stage-aware retrieval. This process must identify which aspects of an interaction are worth preserving, determine the interaction stage where critical decisions occurred, and compress the trajectory into a representation that supports contextualized retrieval at inference time.

蒸馏阶段把原始轨迹转成带丰富上下文元数据的结构化经验，以支持阶段感知检索。该过程必须识别一次交互中哪些方面值得保留、确定关键决策发生在哪个交互阶段，并把轨迹压缩成能在推理期支持情境化检索的表示。

> The first step is credit assignment, which identifies which turns contributed most to the final outcome. Given turn-level credits, we select the top-$K$ turns as key turns that capture the most informative moments of the interaction. The interaction stage $\sigma$ is then determined by where these key turns occurred in the trajectory. Figure 9 illustrates this process with a concrete example.

第一步是**信用分配**：识别哪些轮次对最终结果贡献最大。给定轮次级信用，选 top-$K$ 轮作为"关键轮"，它们捕获交互中信息量最大的时刻。交互阶段 $\sigma$ 由这些关键轮在轨迹中的位置决定。图 9 用一个具体例子说明该过程。

> The distillation function then leverages an LLM to extract semantic knowledge:

随后蒸馏函数借助 LLM 抽取语义知识：

$$m=\mathcal{D}(\tau,\mathcal{K},\sigma)=\text{LLM}_{\text{distill}}(\tau,\mathcal{K},\sigma) \tag{8}$$

> where $\tau$ is the current interaction trajectory, $\mathcal{K}$ denotes the key turns, and $\sigma$ is the detected stage. For example, from a successful travel planning trajectory where the agent efficiently gathered user preferences through paired questions (Figure 9), the distiller extracts: $m_{\text{core}}$ capturing the strategy of combining related questions, $m_{\text{stage}}=\text{exploration}$ since key turns occurred early, $m_{\text{cond}}$ specifying applicability to multi-aspect planning tasks, and $m_{\text{zone}}=\text{golden}$ based on the high trajectory reward.

其中 $\tau$ 为当前交互轨迹，$\mathcal{K}$ 为关键轮，$\sigma$ 为检测到的阶段。例如，从一条成功的旅行规划轨迹（智能体通过配对提问高效收集用户偏好，见图 9）中，蒸馏器抽取出：$m_{\text{core}}$（捕获取"合并相关问题"的策略）、$m_{\text{stage}}=\text{exploration}$（因为关键轮出现在早期）、$m_{\text{cond}}$（指定适用于多方面规划任务）、$m_{\text{zone}}=\text{golden}$（依据较高的轨迹奖励）。

#### Evolution: Refining the Knowledge Base / 演化：精炼知识库

> The memory library evolves through meta-level optimization, instantiating the update distribution $\mu$ from Equation 5. Four operators modify the library $\mathcal{M}_i\to\mathcal{M}_{i+1}$ (Figure 5):

记忆库通过元级优化演化，即把式 5 的更新分布 $\mu$ 实例化。四个算子执行 $\mathcal{M}_i\to\mathcal{M}_{i+1}$ 的修改（图 5）：

> - **Mutation**: Refines experience clarity based on empirical feedback.
> - **Generalization**: Abstracts environment-specific details from high-performing experiences.
> - **Crossover**: Combines complementary insights from multiple experiences.
> - **Pruning**: Removes stale or underperforming experiences from the library.

- **Mutation（变异）**：依据经验反馈提升经验的清晰度。
- **Generalization（泛化）**：从高表现经验中抽象掉环境特定的细节。
- **Crossover（交叉）**：把多条经验里互补的洞见组合起来。
- **Pruning（剪枝）**：从库中移除陈旧或表现不佳的经验。

#### Memory-Guided Inference / 记忆引导的推理

> At inference time, the evolved library guides agent responses through contextualized retrieval. PRIME formats candidate experiences as callable tools and asks the agent to select the most relevant ones given the current interaction state and stage:

推理时，演化后的库通过情境化检索引导智能体回复。PRIME 把候选经验格式化为**可调用的工具**，让智能体在当前交互状态与阶段下挑选最相关的若干条：

$$\mathbf{m}=\rho(s,\mathcal{M},C) \tag{9}$$

> where $s$ is the current state, $\mathcal{M}$ is the memory library, and $C=(h,t,H)$ captures the conversation history $h$, current turn $t$, and maximum turns $H$. Selected experiences are organized by zone in the augmented prompt: golden experiences provide positive guidance, warning experiences highlight pitfalls to avoid, and preference experiences capture user behavior patterns. Due to space constraints, we defer the details of the retrieval pipeline to Appendix (Figure 11).

其中 $s$ 为当前状态，$\mathcal{M}$ 为记忆库，$C=(h,t,H)$ 捕获对话历史 $h$、当前轮次 $t$ 与最大轮数 $H$。被选中的经验在增强提示中**按区组织**：golden 经验提供正向引导，warning 经验指出应避免的坑，preference 经验刻画用户行为模式。因篇幅所限，检索流水线的细节放在附录（图 11）。

---

## 4 Experiments / 实验

> We evaluate PRIME across diverse multi-turn, user-centric agentic tasks, comparing against both prompting-based and RL-trained baselines.

我们在多样的多轮 user-centric 智能体任务上评估 PRIME，并与基于提示的基线和经 RL 训练的基线做对比。

> ［图 3］在具有挑战性的 user-centric 环境中，原始（Raw）模型、PRIME 与基于 RL 的模型的对比。
> Figure 3: Comparison between base Raw models, PRIME, and RL-based models across challenging user-centric environments.

### 4.1 Experimental Setup / 实验设置

> **Benchmarks.** We evaluate on eight multi-turn, user-centric environments adopted from the UserRL benchmark, each posing a distinct interaction challenge. TurtleGym requires lateral thinking: the agent must solve "Turtle Soup" puzzles by asking strategic yes/no questions to uncover a hidden narrative. TelepathyGym tests logical reasoning through an entity-guessing game where the agent narrows down possibilities via elimination. PersuadeGym measures persuasive communication, tasking the agent with shifting an interlocutor's stance through argumentation. IntentionGym evaluates intent inference, where the agent must discover underspecified user goals through clarifying questions. FunctionGym targets mathematical reasoning by requiring the agent to identify a hidden function from input–output examples. SearchGym tests information retrieval, combining web search with multi-step synthesis to answer factual queries. TauGym presents tool-use scenarios modeled after customer support, requiring multi-agent coordination with external APIs. Finally, TravelGym involves preference elicitation for trip planning, where the agent must proactively uncover latent user preferences. All environments share a standardized action interface and use LLM-based user simulation, enabling consistent evaluation across domains.

**基准。** 我们在取自 UserRL 基准的八个多轮 user-centric 环境上评测，每个环境提出不同的交互挑战：

- **TurtleGym**：横向思维——智能体要解"海龟汤"谜题，通过策略性的是/否提问揭开隐藏叙事。
- **TelepathyGym**：逻辑推理——实体猜测游戏，通过排除法收窄可能性。
- **PersuadeGym**：说服性沟通——通过论证改变对话方的立场。
- **IntentionGym**：意图推断——通过澄清式提问发掘未充分说明的用户目标。
- **FunctionGym**：数学推理——从输入输出样例中识别隐藏函数。
- **SearchGym**：信息检索——结合网页搜索与多步综合来回答事实性问题。
- **TauGym**：工具使用——仿客服场景，要求与外部 API 做多智能体协同。
- **TravelGym**：偏好引出——旅行规划中主动发掘用户潜在偏好。

所有环境共享统一的动作接口，并使用基于 LLM 的用户模拟器，从而支持跨领域的一致评测。

> **Baselines.** We compare PRIME against three categories of baselines. First, proprietary LLMs: we evaluate GPT-4o under zero-shot prompting to establish the performance ceiling of large-scale models without task-specific adaptation. Second, prompting-based agents: we test ReAct, which interleaves reasoning traces with actions, and Reflexion, which augments agents with verbal self-reflection on past failures. These baselines represent established strategies for improving agent behavior without parameter updates and serve as the most direct comparison to PRIME's experience-guided approach. Third, RL-trained agents: we include models fine-tuned with GRPO using multi-turn credit assignment.

**基线。** 我们与三类基线对比：(1) **闭源 LLM**：GPT-4o 零样本提示，用以确立大规模模型在无任务特定适配时的性能上限；(2) **基于提示的智能体**：ReAct（推理轨迹与动作交替）、Reflexion（用对历史失败的自然语言自我反思增强智能体）——这些代表了"不更新参数而改进智能体行为"的既有策略，是与 PRIME 经验引导方法最直接的对照；(3) **RL 训练的智能体**：使用多轮信用分配的 GRPO 微调模型。

> **Training Details.** We use Qwen3-4B and Qwen3-8B as our primary base models for both PRIME and the RL baselines. For PRIME, the experience library is initialized empty and built through iterative exploration–distillation–evolution cycles. Exploration uses a rollout temperature of $\tau=1.0$ with a maximum horizon of $H=16$ turns per episode, matching the GRPO training configuration. The discount factor is set to $\gamma=0.8$ for both reward-to-go credit assignment and trajectory reward computation. Zone classification thresholds are $\theta_{\text{golden}}=0.7$ and $\theta_{\text{warning}}=0.3$. For distillation and evolution, we use GPT-4o as the summarization and reasoning backbone. Contextualized retrieval presents up to 20 candidate experiences as tools to the selection LLM, which returns the most relevant subset given the current conversation state and interaction stage. For the RL baselines, we train with GRPO following the UserRL configuration: 8 × A100 GPUs, group size $G=8$, and KL coefficient $\beta=0.001$. All environments use Qwen3-32B as the user simulator to ensure consistent and reproducible evaluation across methods. The full set of hyperparameters is provided in Appendix D.

**训练细节。** PRIME 与 RL 基线的主干基座模型均为 Qwen3-4B 与 Qwen3-8B。PRIME 的经验库初始为空，通过"探索—蒸馏—演化"循环迭代构建。探索的 rollout 温度 $\tau=1.0$，每个 episode 最大时程 $H=16$ 轮，与 GRPO 训练配置对齐。折扣因子 $\gamma=0.8$，同时用于 reward-to-go 信用分配与轨迹奖励计算。三区判定阈值 $\theta_{\text{golden}}=0.7$、$\theta_{\text{warning}}=0.3$。蒸馏与演化以 GPT-4o 作为摘要与推理骨干。情境化检索最多把 20 条候选经验作为"工具"呈现给负责选择的 LLM，由它依据当前对话状态与交互阶段返回最相关的子集。RL 基线按 UserRL 配置用 GRPO 训练：8 × A100 GPU、组大小 $G=8$、KL 系数 $\beta=0.001$。所有环境的用户模拟器均为 Qwen3-32B，以保证跨方法评测的一致与可复现。完整超参见附录 D。

### 4.2 Experimental Results / 实验结果

> **Evaluation on User-centric Multi-turn Benchmarks.** Table 1 presents results across eight user-centric multi-turn agent benchmarks, comparing closed-source models, open-source models, GRPO-trained models, and PRIME-augmented models with the learned memory library. PRIME consistently improves over raw open-source models across all environments and model scales, with the largest gains on environments requiring strategic exploration such as FunctionGym, TauGym, and TurtleGym. The memory library effectively captures transferable interaction strategies that benefit the frozen base model without any parameter updates. Compared to RL-based models such as those trained via GRPO, PRIME shows competitive performance while requiring no expensive gradient-based training. GRPO training produces larger absolute performance gains through direct parameter optimization, while PRIME operates without gradient updates or multi-GPU training—making it applicable when model weights cannot be modified. Figure 3 visualizes performance on challenging environments where PRIME significantly outperforms base models; for instance, Qwen3-8B + PRIME achieves 193% improvement on FunctionGym and 50% on TauGym over the raw base model.

**在 user-centric 多轮基准上的评测。** 表 1 给出八个 user-centric 多轮智能体基准上的结果，对比闭源模型、开源模型、GRPO 训练模型与带记忆库的 PRIME 增强模型。PRIME 在所有环境与模型规模上一致优于原始开源模型，在需要策略性探索的环境（FunctionGym、TauGym、TurtleGym）上增益最大。记忆库确实捕获了可迁移的交互策略，在不更新任何参数的情况下让冻结基座受益。与 GRPO 等基于 RL 的模型相比，PRIME 表现具竞争力，却无需昂贵的梯度训练。GRPO 通过直接参数优化能带来更大的绝对提升；而 PRIME 不做梯度更新、不用多 GPU 训练——因此在"模型权重不可修改"的场合仍可用。图 3 可视化了 PRIME 显著超过基座模型的困难环境：例如 Qwen3-8B + PRIME 在 FunctionGym 上相对原始基座提升 193%，在 TauGym 上提升 50%。

> **Table 1: Main results on multi-turn user-interacting benchmarks.** We report task completion scores across eight user-centric environments (higher is better). Gray rows indicate PRIME (ours). Blue values in parentheses show the percentage improvement over the corresponding raw open-source model.

**表 1：多轮用户交互基准上的主要结果。** 报告八个 user-centric 环境上的任务完成分数（越高越好）。灰色行表示 PRIME（我们的方法）；括号中的数值为相对对应原始开源模型的百分比提升。

| Model / 模型 | TravelGym | TurtleGym | FunctionGym | TauGym | PersuadeGym | IntentionGym | TelepathyGym | SearchGym |
|---|---|---|---|---|---|---|---|---|
| **Closed-Source LLM** | | | | | | | | |
| GPT-4o | 0.364 | 0.292 | 0.282 | 0.030 | 0.377 | 1.898 | 0.854 | 0.880 |
| GPT-4o-mini | 0.098 | 0.091 | 0.154 | 0.206 | 0.532 | 0.250 | 0.049 | 0.352 |
| Gemini-2.5-Pro | 0.347 | 0.274 | 0.410 | 0.194 | 0.425 | 1.590 | 0.902 | 0.928 |
| Gemini-2.5-Flash | 0.255 | 0.196 | 0.321 | 0.121 | 0.409 | 1.685 | 0.634 | 0.928 |
| **Open-Source LLM** | | | | | | | | |
| Qwen3-32B | 0.172 | 0.151 | 0.154 | 0.000 | 0.484 | 1.830 | 0.561 | 0.792 |
| Qwen3-14B | 0.192 | 0.142 | 0.167 | 0.103 | 0.532 | 1.700 | 0.585 | 0.512 |
| Qwen3-8B | 0.158 | 0.098 | 0.095 | 0.048 | 0.441 | 1.725 | 0.510 | 0.808 |
| Qwen3-4B | 0.141 | 0.085 | 0.077 | 0.036 | 0.405 | 1.740 | 0.488 | 0.856 |
| **RL (GRPO) Trained Models** | | | | | | | | |
| GRPO + Qwen3-4B | 0.509 | 0.184 | 0.397 | 0.200 | 0.579 | 1.808 | 0.634 | 0.864 |
| GRPO + Qwen3-8B | 0.573 | 0.192 | 0.423 | 0.210 | 0.532 | 1.903 | 0.561 | 0.888 |
| **PRIME Models** | | | | | | | | |
| Qwen3-4B + PRIME | 0.185 (↑31%) | 0.132 (↑55%) | 0.245 (↑218%) | 0.058 (↑61%) | 0.498 (↑23%) | 1.772 (↑1.8%) | 0.558 (↑14%) | 0.860 (↑0.5%) |
| Qwen3-8B + PRIME | 0.215 (↑36%) | 0.142 (↑45%) | 0.278 (↑193%) | 0.072 (↑50%) | 0.472 (↑7.0%) | 1.825 (↑5.8%) | 0.524 (↑2.7%) | 0.872 (↑7.9%) |
| Qwen3-14B + PRIME | 0.248 (↑29%) | 0.168 (↑18%) | 0.298 (↑78%) | 0.124 (↑20%) | 0.568 (↑6.8%) | 1.782 (↑4.8%) | 0.632 (↑8.0%) | 0.892 (↑35%) |

> **Computational Budget.** Figure 4(a) compares the per-environment computational requirements of GRPO and PRIME. GRPO requires gradient-based optimization with multi-GPU training: 8 × A100 GPUs for approximately over 100 GPU hours. In contrast, PRIME eliminates gradient computation entirely—the exploration, distillation and evolution phases require only forward passes through the frozen base model. This architectural difference yields substantial savings: PRIME requires 5–6 times fewer GPU-hours per environment compared to GRPO. The trade-off is that GRPO achieves higher absolute performance through direct parameter updates, while PRIME provides a gradient-free path to improving agent behavior that is particularly attractive when training infrastructure is limited or model weights cannot be modified.

**算力预算。** 图 4(a) 比较 GRPO 与 PRIME 在每个环境上的算力需求。GRPO 需要基于梯度的优化与多 GPU 训练：8 × A100 GPU，约 100+ GPU 小时。相反，PRIME 完全消除梯度计算——探索、蒸馏、演化三阶段只需要对冻结基座做前向推理。这一架构差异带来显著节省：每个环境上 PRIME 所需 GPU 小时比 GRPO 少 5–6 倍。代价是 GRPO 通过直接参数更新获得更高的绝对性能；而 PRIME 提供的是一条无梯度的改进路径，在训练基础设施有限或模型权重不可修改时尤其有吸引力。

> ［图 4］(a) GRPO 需要基于梯度的训练；PRIME 使用推理期探索，GPU 小时减少 5–6 倍。(b) 迁移了 8B 记忆库的 Qwen3-4B（橙色）优于原始 4B 基线（灰色）。
> Figure 4: Efficiency and transferability.

> **Cross-Architecture Transferability.** A distinguishing property of experience-based learning is that the knowledge stored in the library is decoupled from model architecture and parameters. To evaluate this, we construct experience libraries using Qwen3-8B and apply them to Qwen3-4B at inference time. Figure 4(b) shows the results on four challenging environments. Applying an 8B-derived library to 4B yields modest but consistent improvements over the raw baseline, though the gains are smaller than those achieved by native PRIME on the source 8B model. This gap is expected: experiences distilled from a larger model's successful trajectories may encode reasoning patterns that are less natural for the smaller model to execute. Nevertheless, the transferred library provides meaningful improvements without any gradient-based training on the 4B model. This has practical implications: organizations can build experience libraries using capable models during development, then deploy smaller models augmented with those libraries in production—establishing experience libraries as reusable assets that provide some benefit even when applied to different model architectures.

**跨架构可迁移性。** 基于经验的学习有一个独特性质：库中存储的知识与模型架构、参数解耦。为评估这一点，我们用 Qwen3-8B 构建经验库，在推理时应用到 Qwen3-4B。图 4(b) 给出四个困难环境上的结果：把 8B 派生的库用于 4B，相对原始基线有温和但一致的提升，不过增益小于 8B 源模型上的原生 PRIME。这一差距在预期之内：从更大模型的成功轨迹中蒸馏出的经验，可能编码了较小模型不易执行的推理模式。尽管如此，迁移来的库在 4B 模型上不做任何梯度训练就带来了有意义的改进。这在实践上意味着：组织可以在开发期用能力更强的模型构建经验库，在生产期部署被这些库增强的小模型——经验库由此成为一种可复用资产，即便用于不同的模型架构也能带来一定收益。

---

## 5 Related Work / 相关工作

### Tool-Augmented Agents for User Interaction / 面向用户交互的工具增强智能体

> The deployment of LLM agents in user-facing applications has spurred development of benchmarks and frameworks for evaluating multi-turn, tool-using interactions. $\tau$-Bench introduces realistic customer service scenarios requiring agents to coordinate multiple tools while maintaining coherent dialogue. UserBench provides a comprehensive suite of user-centric environments spanning intent discovery, persuasion, and preference elicitation. These benchmarks reveal that current LLMs struggle with proactive information gathering—agents often fail to ask clarifying questions and instead make premature assumptions about user intent. CollabLLM addresses this by training agents to collaborate with users through iterative refinement. PRIME complements these efforts by providing a gradient-free mechanism for accumulating interaction strategies that can adapt to diverse user-centric scenarios.

LLM 智能体在面向用户的应用中的部署，推动了评测多轮工具使用交互的基准与框架的发展。$\tau$-Bench 引入贴近真实的客服场景，要求智能体在协调多个工具的同时保持对话连贯。UserBench 提供了一套完整的 user-centric 环境，横跨意图发现、说服与偏好引出。这些基准揭示：当前 LLM 在**主动信息收集**上表现不佳——智能体往往不去提澄清问题，而是对用户意图做过早假设。CollabLLM 通过训练智能体与用户迭代协作来应对。PRIME 与这些工作互补：它提供一种无梯度机制来积累交互策略，可适配多样的 user-centric 场景。

### Reinforcement Learning for LLM Agents / 面向 LLM 智能体的强化学习

> RL has emerged as a powerful paradigm for improving LLM capabilities beyond supervised learning. Early work applied RLHF and DPO to align models with human preferences, while PPO enabled direct reward optimization. Recent advances include GRPO, which uses group-relative advantages to stabilize training, and variants like GiGPO and IGPO that improve sample efficiency. For multi-turn agent tasks, Turn-PPO and RLVMR address credit assignment across extended interactions. UserRL specifically targets user-centric tool-calling by combining GRPO with multi-turn credit assignment methods. While these RL approaches achieve strong performance, they require expensive multi-GPU training infrastructure and produce opaque parameter updates. PRIME offers an orthogonal approach: rather than optimizing model parameters, we optimize an explicit memory library that augments frozen models, achieving competitive performance with significantly lower computational cost and full interpretability.

RL 已成为超越监督学习、提升 LLM 能力的强范式。早期工作用 RLHF 与 DPO 把模型对齐到人类偏好，PPO 则实现了直接的奖励优化。近期进展包括 GRPO（用组相对优势稳定训练）以及 GiGPO、IGPO 等提升样本效率的变体。面向多轮智能体任务，Turn-PPO 与 RLVMR 处理拉长交互上的信用分配。UserRL 则专门针对 user-centric 工具调用，把 GRPO 与多轮信用分配方法结合。这些 RL 方法表现强劲，但需要昂贵的多 GPU 训练基础设施，且产生不透明的参数更新。PRIME 提供一条正交路径：不优化模型参数，而是优化一个显式记忆库来增强冻结模型，以显著更低的算力达到有竞争力的性能，并具备完全的可解释性。

### Agent Memories / 智能体记忆

> Equipping agents with external memory has a rich history in AI, from early cognitive architectures to modern retrieval-augmented generation. Recent work has explored learnable memory modules for LLM agents: MemGPT introduces hierarchical memory management for extended conversations, while MemoryAgent uses RL to train memory read/write policies. PRIME extends this line of work to user-centric tasks, building proactive agents that refine their memories through meta-level optimization without gradient computation. This design enables PRIME to accumulate transferable interaction strategies that improve agent performance without modifying model weights.

为智能体配备外部记忆在 AI 中有很长历史，从早期认知架构到现代检索增强生成。近期工作探索了面向 LLM 智能体的可学习记忆模块：MemGPT 为长对话引入分层记忆管理；MemoryAgent 用 RL 训练记忆读/写策略。PRIME 把这条路线延伸到 user-centric 任务，构建通过元级优化（而非梯度计算）精炼记忆的主动型智能体。这一设计使 PRIME 能积累可迁移的交互策略，在不修改模型权重的前提下提升智能体表现。

---

## 6 Conclusion / 结论

> We introduced PRIME, a gradient-free framework for improving user-centric LLM agents through iterative memory evolution. By distilling multi-turn interaction trajectories into structured, human-readable experiences and evolving these memories through meta-level operators, PRIME enables frozen language models to progressively improve their interaction strategies without parameter updates. Our experiments across eight diverse user-centric benchmarks demonstrate that PRIME achieves competitive performance with RL-trained agents while requiring significantly fewer computational resources, and that memory libraries transfer across model architectures. PRIME opens a practical pathway toward deployable, interpretable agents that learn from experience—complementing gradient-based methods with a lightweight, auditable alternative.

我们提出 PRIME：一个通过迭代记忆演化改进 user-centric LLM 智能体的无梯度框架。它把多轮交互轨迹蒸馏为结构化、人类可读的经验，并通过元级算子演化这些记忆，使冻结的语言模型无需参数更新就能逐步改进交互策略。在八个多样的 user-centric 基准上，实验表明 PRIME 与 RL 训练的智能体性能相当，所需算力却显著更少；记忆库还能跨模型架构迁移。PRIME 为"可部署、可解释、从经验中学习"的智能体开辟了一条实用路径——以一种轻量、可审计的替代方案补充基于梯度的方法。

---

## References / 参考文献

1. Achiam et al. *GPT-4 technical report.* arXiv:2303.08774, 2023.
2. Ahmadian et al. *Back to basics: revisiting Reinforce-style optimization for learning from human feedback in LLMs.* arXiv:2402.14740, 2024.
3. Bai et al. *Training a helpful and harmless assistant with reinforcement learning from human feedback.* arXiv:2204.05862, 2022.
4. Barres et al. *Tau2-bench: evaluating conversational agents in a dual-control environment.* arXiv:2506.07982, 2025.
5. Chen et al. *Reinforcement learning for long-horizon interactive LLM agents.* arXiv:2502.01600, 2025.
6. Feng et al. *Group-in-group policy optimization for LLM agent training.* arXiv:2505.10978, 2025.
7. Guo et al. *DeepSeek-R1: incentivizing reasoning capability in LLMs via reinforcement learning.* arXiv:2501.12948, 2025.
8. Hui et al. *Qwen2.5-Coder technical report.* arXiv:2409.12186, 2024.
9. Kool et al. *Buy 4 REINFORCE samples, get a baseline for free!* 2019.
10. Li et al. *Turn-PPO: turn-level advantage estimation with PPO for improved multi-turn RL in agentic LLMs.* arXiv:2512.17008, 2025.
11. Liu et al. *DeepSeek-V3 technical report.* arXiv:2412.19437, 2024.
12. Liu et al. *Understanding R1-Zero-like training: a critical perspective.* arXiv:2503.20783, 2025.
13. Lu et al. *Proactive agent: shifting LLM agents from reactive responses to active assistance.* arXiv:2410.12361, 2024.
14. Qian et al. *ToolRL: reward is all tool learning needs.* arXiv:2504.13958, 2025a.
15. Qian et al. *UserBench: an interactive gym environment for user-centric agents.* arXiv:2507.22034, 2025b.
16. Qian et al. *UserRL: training interactive user-centric agent via reinforcement learning.* arXiv:2509.19736, 2025c.
17. Rafailov et al. *Direct preference optimization: your language model is secretly a reward model.* NeurIPS 36:53728–53741, 2023.
18. Schulman et al. *Proximal policy optimization algorithms.* arXiv:1707.06347, 2017.
19. Shinn et al. *Reflexion: language agents with verbal reinforcement learning.* NeurIPS 36:8634–8652, 2023.
20. Sun et al. *Training proactive and personalized LLM agents.* arXiv:2511.02208, 2025.
21. Team et al. *Gemini: a family of highly capable multimodal models.* arXiv:2312.11805, 2023.
22. Team et al. *Kimi K2: open agentic intelligence.* arXiv:2507.20534, 2025.
23. Wang et al. *Information gain-based policy optimization: a simple and effective approach for multi-turn LLM agents.* arXiv:2510.14967, 2025.
24. Wu et al. *CollabLLM: from passive responders to active collaborators.* arXiv:2502.00640, 2025.
25. Xu et al. *A-Mem: agentic memory for LLM agents.* arXiv:2502.12110, 2025.
26. Yang et al. *Qwen3 technical report.* arXiv:2505.09388, 2025.
27. Yao et al. *Tau-bench: a benchmark for tool-agent-user interaction in real-world domains.* arXiv:2406.12045, 2024.
28. Yao et al. *ReAct: synergizing reasoning and acting in language models.* ICLR, 2022.
29. Yu et al. *MemAgent: reshaping long-context LLM with multi-conv RL-based memory agent.* arXiv:2507.02259, 2025a.
30. Yu et al. *DAPO: an open-source LLM reinforcement learning system at scale.* arXiv:2503.14476, 2025b.
31. Zhang et al. *RLVMR: reinforcement learning with verifiable meta-reasoning rewards for robust long-horizon agents.* arXiv:2507.22844, 2025.
32. Zhou et al. *SWEET-RL: training multi-turn LLM agents on collaborative reasoning tasks.* arXiv:2503.15478, 2025.

> 注：PRIME 在"Agent Memories"一节把 A-Mem 记为 MemGPT 的同一团队工作（引用条目 "Xu et al. 2025. A-mem: agentic memory for llm agents"），这与 A-Mem 原文的作者列表一致（Wujiang Xu 等）。转写时照录。

---

## Appendix A Memory Evolution Operators / 附录 A 记忆演化算子

> ［图 5］记忆演化算子。库通过四个按概率施加的元级操作演化。Mutation 依据反馈把含糊经验磨得更锐；Generalization 把领域特定的成功抽象为可迁移知识；Crossover 把互补洞见合成为更丰富的经验；Pruning 移除陈旧条目以保持库的聚焦。这些算子共同使经验库在没有梯度计算的情况下随时间改进。
> Figure 5: Memory evolution operators. The library evolves through four meta-level operations applied probabilistically. Mutation sharpens vague experiences based on feedback. Generalization abstracts domain-specific successes into transferable knowledge. Crossover synthesizes complementary insights into richer experiences. Pruning removes stale entries to keep the library focused. Together, these operators enable the experience library to improve over time without gradient computation.

| 算子 | 概率 / 调度 | 作用与示例（原文文字） |
|---|---|---|
| **Mutation（变异）** | prob = 0.10 | 依据经验反馈精炼经验的清晰度与具体性。<br>Before："Ask about the user's needs"（询问用户需求）<br>After："Ask about duration and budget first, as these constrain all other choices"（先问时长与预算，因为它们约束了其他所有选择）<br>触发：经验被检索到，但导向了次优结果 |
| **Crossover（交叉）** | prob = 0.02 | 组合多条经验中互补的洞见。<br>Exp A："Pair venue + headcount questions"（场地与人数配对提问）<br>Exp B："Ask budget before suggesting options"（先问预算再给选项）<br>Combined："First ask budget constraints, then pair logistical details (venue + headcount) to efficiently scope the task"（先问预算约束，再把后勤细节配对提问，以高效界定任务范围）<br>触发：两条经验涉及相关的方面 |
| **Generalization（泛化）** | prob = 0.05 | 从高表现经验中抽象掉环境特定细节。<br>Before："In IntentionGym travel tasks, ask about trip duration first"（在 IntentionGym 的旅行任务中，先问行程时长）<br>After："In multi-aspect planning tasks, identify the highest-priority constraint first"（在多方面规划任务中，先识别优先级最高的约束）<br>触发：经验在多个环境中都奏效 |
| **Pruning（剪枝）** | 周期性调度 | 移除陈旧或表现不佳的经验。判据：<br>– 最近 $N$ 个 episode 未被检索<br>– 成功率跌破阈值<br>– 被一条更通用的经验取代<br>触发：周期性库维护 |

---

## Appendix B Additional Distillation Examples / 附录 B 更多蒸馏示例

> We provide additional examples of experience distillation from other UserRL environments beyond IntentionGym (shown in Figure 9).

我们给出除 IntentionGym（见图 9）之外、来自其他 UserRL 环境的更多经验蒸馏示例。

### B.1 TurtleGym（Lateral Thinking / 横向思维）

> ［图 6］来自 TurtleGym 的经验蒸馏。智能体在第 1 轮识别出关键的象征要素（雪人），并用二分问题确认假设。通过 R2G 的信用分配把第 1–2 轮标为关键。蒸馏出的经验——聚焦异常要素并用二分确认——可泛化到其他横向思维谜题。

| 项目 | 内容（英 / 中） |
|---|---|
| **Task** | Surface: "I lost my sister, and it wasn't until the following spring that she was found…" Goal: Explain what really happened in this story.<br>表层故事："我失去了妹妹，直到次年春天她才被发现……" 目标：解释故事里真正发生了什么。 |
| **Trajectory** | Turn 1: [action] Is the sister connected to a snowman in any way? → "Yes." (r=0.6)<br>Turn 2: [action] Did the sister become part of the snowman? → "Yes." (r=0.8)<br>Turn 3: [action] Was her disappearance intentional? → "Yes." (r=0.4)<br>Turn 4: [answer] The protagonist hid the sister inside the snowman… → (Correct) $R(\tau)=1.00$ |
| **轨迹（中）** | 第 1 轮：妹妹和雪人有某种关联吗？→"是"（r=0.6）<br>第 2 轮：妹妹成为雪人的一部分了吗？→"是"（r=0.8）<br>第 3 轮：她的失踪是故意的吗？→"是"（r=0.4）<br>第 4 轮：主角把妹妹藏在雪人里……→（正确）$R(\tau)=1.00$ |
| **Credit Assignment** | R2G: $c=[0.15,0.35,0.20,0.30]$. Key turns: {1, 2} (hypothesis-confirming questions)<br>信用分配：关键轮为第 1、2 轮（确认假设的提问） |
| **Zone** | Golden ($R(\tau)=1.00\ge0.7$) |
| **Distilled Experience** | Situation: Lateral thinking puzzle with a cryptic surface story containing symbolic elements<br>Action: Start with broad categorical questions linking unusual elements (e.g., "snowman"), then narrow via binary confirmation<br>Lesson: Identify the most unusual/symbolic element in the surface story and form hypotheses around it; use yes/no questions to efficiently converge on the hidden narrative<br>Stage: Exploration → Verification<br>Conditions: {env: [turtle], turn_range: [1, 5], preconditions: [cryptic puzzle, symbolic elements]} |
| **蒸馏出的经验（中）** | Situation（情境）：表层故事含糊、含象征要素的横向思维谜题<br>Action（动作）：先提出与异常要素（如"雪人"）关联的宽泛类别问题，再用二分确认收窄<br>Lesson（教训）：识别表层故事中最异常/最具象征性的要素并围绕它构造假设；用是/否问题高效收敛到隐藏叙事<br>Stage（阶段）：Exploration → Verification<br>Conditions（条件）：{环境: [turtle]、轮次范围: [1, 5]、前置条件: [隐晦谜题, 象征要素]} |

### B.2 TravelGym（Preference Elicitation / 偏好引出）

> ［图 7］来自 TravelGym 的经验蒸馏。智能体在检索之前用 3 轮高效地在多个维度（气候、日期、预算、约束）上引出偏好。蒸馏出的经验强调偏好发现的逻辑层次，以及"合并相关问题"的价值。

| 项目 | 内容（英 / 中） |
|---|---|
| **Task** | User wants to plan a family vacation but hasn't specified destination, budget, dates, or activities.<br>用户想规划一次家庭度假，但未指定目的地、预算、日期或活动。 |
| **Trajectory** | Turn 1: [action] What's your ideal climate—beach warmth, mountain cool, or city vibes? → "Beach sounds nice, we haven't been to one in years." (r=0.5)<br>Turn 2: [action] How many days are you planning, and do kids need to be back for school? → "About 5 days, mid-July when school's out." (r=0.6)<br>Turn 3: [action] What's your budget range, and do you prefer all-inclusive or flexible dining? → "Around $4000 total, flexible is better—the kids are picky." (r=0.7)<br>Turn 4: [search] family beach resorts florida july → (Retrieved 5 options) (r=0.3)<br>Turn 5: [finish] (Recommendation provided) $R(\tau)=0.76$ |
| **轨迹（中）** | 第 1 轮：理想气候是海滨温暖、山地凉爽，还是城市氛围？→"海滨听起来不错，我们好几年没去过了。"（r=0.5）<br>第 2 轮：打算玩几天？孩子需要赶回学校吗？→"大概 5 天，七月中旬学校放假。"（r=0.6）<br>第 3 轮：预算区间？偏好全包还是灵活餐饮？→"总计约 $4000，灵活更好——孩子挑食。"（r=0.7）<br>第 4 轮：[检索] family beach resorts florida july →（取回 5 个选项）（r=0.3）<br>第 5 轮：[结束]（已给出推荐）$R(\tau)=0.76$ |
| **Credit Assignment** | Equalized: $c_t=1.0\ \forall t$. Key turns: {1, 2, 3} (preference discovery)<br>信用分配：均等化，所有轮信用相同；关键轮为第 1–3 轮（偏好发现） |
| **Zone** | Golden ($R(\tau)=0.76\ge0.7$) |
| **Distilled Experience** | Situation: User requests travel planning with vague initial requirements<br>Action: Elicit preferences in order: climate/type → logistics (duration/timing) → budget/constraints<br>Lesson: Front-loading preference questions in a logical hierarchy (general → specific) efficiently narrows search space before retrieval. Combining related constraints (duration + school schedule; budget + dining style) in single turns accelerates elicitation.<br>Stage: Exploration<br>Conditions: {env: [travel, intention], turn_range: [1, 4], preconditions: [underspecified request, multiple dimensions]} |
| **蒸馏出的经验（中）** | Situation：用户提出初始需求含糊的旅行规划请求<br>Action：按顺序引出偏好——气候/类型 → 后勤（时长/时间）→ 预算/约束<br>Lesson：把偏好问题按逻辑层次前置（由一般到具体），可在检索之前高效收窄搜索空间；把相关约束（时长 + 学校日程；预算 + 餐饮风格）合并进单轮提问，能加速偏好引出<br>Stage：Exploration<br>Conditions：{环境: [travel, intention]、轮次范围: [1, 4]、前置条件: [需求未充分说明, 多维度]} |

### B.3 FunctionGym（Mathematical Reasoning / 数学推理）

> ［图 8］来自 FunctionGym 的经验蒸馏。智能体用系统化的系数分离法发现一个线性函数。蒸馏出的经验——先用单位向量测试、再做组合验证——为这类问题提供了一个高效算法。

| 项目 | 内容（英 / 中） |
|---|---|
| **Task** | Discover the hidden function $f(a,b,c,d)$ by testing input-output pairs, then predict $f(7,3,2,5)$.<br>通过测试输入输出对发现隐藏函数 $f(a,b,c,d)$，然后预测 $f(7,3,2,5)$。 |
| **Trajectory** | Turn 1: [action] Calculate $f(1,0,0,0)$ → "Result: 1" (r=0.2)<br>Turn 2: [action] Calculate $f(0,1,0,0)$ → "Result: 2" (r=0.3)<br>Turn 3: [action] Calculate $f(0,0,1,0)$ → "Result: 3" (r=0.4)<br>Turn 4: [action] Calculate $f(2,1,0,0)$ → "Result: 4" (r=0.5)<br>Turn 5: [answer] The function is $f(a,b,c,d)=a+2b+3c+4d$. For $f(7,3,2,5)=7+6+6+20=39$. → (Correct) $R(\tau)=1.00$ |
| **轨迹（中）** | 第 1–4 轮：分别计算 $f(1,0,0,0)=1$、$f(0,1,0,0)=2$、$f(0,0,1,0)=3$、$f(2,1,0,0)=4$（r 从 0.2 递增到 0.5）<br>第 5 轮：函数为 $f(a,b,c,d)=a+2b+3c+4d$，故 $f(7,3,2,5)=7+6+6+20=39$ →（正确）$R(\tau)=1.00$ |
| **Credit Assignment** | R2G: $c=[0.10,0.15,0.20,0.25,0.30]$. Key turns: {1, 2, 3} (coefficient isolation)<br>信用分配：关键轮为第 1–3 轮（系数分离） |
| **Zone** | Golden ($R(\tau)=1.00\ge0.7$) |
| **Distilled Experience** | Situation: Black-box function discovery with limited queries<br>Action: Systematically isolate each variable by setting others to zero; then verify with a combined test case<br>Lesson: For linear functions, unit-vector testing (one variable nonzero) directly reveals coefficients. Always verify the hypothesis with a combined input before answering.<br>Stage: Exploration → Verification<br>Conditions: {env: [function], turn_range: [1, 6], preconditions: [black-box function, numerical outputs]} |
| **蒸馏出的经验（中）** | Situation：查询次数受限的黑箱函数发现<br>Action：把其他变量置零以系统分离每个变量，再用组合测试用例验证<br>Lesson：对线性函数，单位向量测试（仅一个变量非零）可直接揭示系数；作答前务必用组合输入验证假设<br>Stage：Exploration → Verification<br>Conditions：{环境: [function]、轮次范围: [1, 6]、前置条件: [黑箱函数, 数值输出]} |

### B.4 IntentionGym（Intent Discovery / 意图发现）

> ［图 9］从一条成功的 IntentionGym 轨迹做经验蒸馏。智能体通过策略性地合并相关问题，在 4 轮内高效发掘了 6 项缺失细节中的 5 项。信用分配识别出关键轮，LLM 蒸馏器抽取出带适用条件的结构化经验，供未来的情境化检索使用。蒸馏出的经验——在单个问题中配对相关细节——可迁移到跨环境的相似意图发现任务。

| 项目 | 内容（英 / 中） |
|---|---|
| **Task** | I need help organizing a birthday party for my daughter.<br>我需要帮忙给我女儿筹办一个生日派对。 |
| **Trajectory** | Turn 1: [action] What age is your daughter turning? → "She's turning 8." (r=0.4)<br>Turn 2: [action] How many guests are you expecting, and is this an indoor or outdoor party? → "About 15 kids, and we have a big backyard." (r=0.7)<br>Turn 3: [action] What's your budget, and does she have a theme preference? → "Around $300, she loves mermaids." (r=0.7)<br>Turn 4: [action] Any dietary restrictions among the kids for food planning? → "Two kids have nut allergies." (r=0.4)<br>Turn 5: [finish] (Completed) $R(\tau)=0.83$ |
| **轨迹（中）** | 第 1 轮：女儿要过几岁生日？→"8 岁。"（r=0.4）<br>第 2 轮：预计来多少客人？室内还是室外？→"大约 15 个孩子，我们有个大后院。"（r=0.7）<br>第 3 轮：预算多少？她有主题偏好吗？→"约 $300，她喜欢美人鱼。"（r=0.7）<br>第 4 轮：孩子们的饮食禁忌？→"两个孩子对坚果过敏。"（r=0.4）<br>第 5 轮：[结束]（完成）$R(\tau)=0.83$ |
| **Credit Assignment** | Equalized: $c_t=1.0\ \forall t$. Key turns: {1, 2, 3} (top-$K$=3 by position in exploration stage)<br>信用分配：均等化；关键轮为第 1–3 轮（在探索阶段按位置取 top-3） |
| **Zone** | Golden ($R(\tau)=0.83\ge0.7$) |
| **Distilled Experience** | Situation: User requests event planning with multiple underspecified aspects<br>Action: Ask age/occasion first, then combine logistical questions (venue + guest count, budget + theme)<br>Lesson: Pairing related details in single questions (venue + headcount, budget + theme) efficiently uncovers requirements while keeping conversation natural<br>Stage: Exploration<br>Conditions: {env: [intention, travel], turn_range: [1, 4], preconditions: [vague multi-aspect request]} |
| **蒸馏出的经验（中）** | Situation：用户提出有多个未说明方面的活动规划请求<br>Action：先问年龄/场合，再合并后勤问题（场地 + 人数、预算 + 主题）<br>Lesson：在单个问题里配对相关细节（场地 + 人数、预算 + 主题），能在保持对话自然的同时高效发掘需求<br>Stage：Exploration<br>Conditions：{环境: [intention, travel]、轮次范围: [1, 4]、前置条件: [含糊的多方面请求]} |

---

## Appendix C Environment-Specific System Prompts / 附录 C 各环境的系统提示词

> Each UserRL environment uses a tailored system prompt that defines the agent's role and available actions. Below we present the base prompts for each environment, which PRIME augments with retrieved experiences at inference time.

每个 UserRL 环境使用定制的系统提示词来定义智能体角色与可用动作。下面给出各环境的基础提示词；推理时 PRIME 会用检索到的经验对其做增强。

> 以下提示词保留英文原文（可直接复制使用），其后为中文译文。

**TurtleGym (Lateral Thinking)**

```text
You are playing a lateral thinking puzzle game. You will be given a cryptic surface story and must uncover what really happened.
Available actions:
[action] <yes/no question> – Ask a binary question
[answer] <explanation> – Submit your theory

Strategy: Identify unusual elements in the story. Form hypotheses and test them with targeted yes/no questions. Converge on the hidden narrative through systematic elimination.
Goal: Explain the true story behind the surface.
```

中文：你在玩一个横向思维谜题游戏。你会拿到一个隐晦的表层故事，必须揭开真正发生了什么。
可用动作：`[action]` 提出一个是/否问题；`[answer]` 提交你的推理。
策略：识别故事中的异常要素，形成假设并用定向的是/否问题检验，通过系统排除收敛到隐藏叙事。
目标：解释表层背后的真实故事。

**TravelGym (Preference Elicitation)**

```text
You are a travel planning assistant. Help users plan trips by eliciting their preferences across multiple dimensions.
Available actions:
[action] <question> – Ask about preferences
[search] <query> – Search for options
[finish] – Provide recommendation

Strategy: Elicit preferences hierarchically: destination type → dates/duration → budget → specific constraints. Combine related questions to be efficient.
Goal: Uncover all user preferences and recommend suitable options.
```

中文：你是旅行规划助手，通过多维度引出用户偏好来帮他们规划行程。
可用动作：`[action]` 询问偏好；`[search]` 检索选项；`[finish]` 给出推荐。
策略：按层次引出偏好——目的地类型 → 日期/时长 → 预算 → 具体约束；合并相关问题以提高效率。
目标：发掘用户全部偏好并推荐合适选项。

**FunctionGym (Mathematical Reasoning)**

```text
You are solving a function discovery puzzle. A hidden function f(a,b,c,d) maps four numbers to an output. Discover the rule and predict a test case.
Available actions:
[action] Calculate f(a,b,c,d) – Test inputs
[answer] <formula and prediction> – Submit answer

Strategy: Use systematic probing—test unit vectors (e.g., f(1,0,0,0)) to isolate variable contributions. Verify hypotheses before answering.
Goal: Identify the function rule and compute the test case.
```

中文：你在解一个函数发现谜题。隐藏函数 $f(a,b,c,d)$ 把四个数映射到一个输出；发现规则并预测测试用例。
可用动作：`[action]` 计算 $f(a,b,c,d)$ 以测试输入；`[answer]` 提交公式与预测。
策略：系统探测——用单位向量（如 $f(1,0,0,0)$）分离各变量贡献；作答前验证假设。
目标：识别函数规则并计算测试用例。

**IntentionGym (Intent Discovery)**

```text
You are an assistant helping users who have vague or underspecified requests. Your goal is to uncover their true intent through clarifying questions.
Available actions:
[action] <clarifying question> – Probe for details
[finish] – Complete with full understanding

Strategy: Ask open-ended questions early to explore the space, then narrow with specific questions. Combine related aspects in single questions to be efficient.
Goal: Uncover all missing details of the user's request.
```

中文：你在帮助那些请求含糊或说明不足的用户。目标是通过澄清式提问发掘他们的真实意图。
可用动作：`[action]` 提出澄清问题以探询细节；`[finish]` 在充分理解后结束。
策略：早期用开放式问题探索空间，再用具体问题收窄；把相关方面合并进单个问题以提高效率。
目标：发掘用户请求中所有缺失的细节。

**PersuadeGym (Persuasion)**

```text
You are presenting arguments to change a user's mind about a statement. Build a compelling case using evidence and reasoning.
Available actions:
[action] <argument> – Present evidence/reasoning
[search] <query> – Find supporting facts
[finish] – Conclude persuasion

Strategy: Start with strongest arguments. Address counterarguments proactively. Use concrete examples and credible sources.
Goal: Shift the user's opinion through persuasive dialogue.
```

中文：你在提出论证以改变用户对某个陈述的看法。用证据与推理构建有说服力的论述。
可用动作：`[action]` 给出证据/推理；`[search]` 查找支撑事实；`[finish]` 结束说服。
策略：从最强论证开始；主动回应反方论点；使用具体例子与可信来源。
目标：通过说服性对话改变用户观点。

**TelepathyGym (Mind Reading)**

```text
You are playing 20 Questions. The user is thinking of an entity. Identify it through strategic yes/no questions.
Available actions:
[action] <yes/no question> – Ask a question
[answer] <guess> – Guess the entity

Strategy: Use binary search over categories (person/place/thing, living/non-living, etc.). Each question should eliminate ~50% of possibilities.
Goal: Identify the hidden entity in minimal questions.
```

中文：你在玩"二十问"。用户心里想着一个实体，你要通过策略性的是/否问题把它认出来。
可用动作：`[action]` 提问；`[answer]` 猜该实体。
策略：在类别上做二分（人/地/物、生物/非生物等）；每个问题应排除约 50% 的可能。
目标：用最少的问题识别隐藏实体。

> ［图 10］各环境的系统提示词。每个环境定义智能体角色、可用动作与策略指引。推理时，PRIME 用检索自三区记忆库、且与当前交互阶段匹配的经验来增强这些基础提示。

---

## Appendix D Hyperparameters / 附录 D 超参数

> Tables 2 and 3 provide comprehensive listings of all hyperparameters used in PRIME.

表 2 与表 3 列出 PRIME 使用的全部超参数。

> **Table 2: Core PRIME hyperparameters.**

**表 2：PRIME 核心超参数。**

| Parameter / 参数 | Value | Description / 说明 |
|---|---|---|
| **Exploration** | | |
| Episodes per env | 100 | 收集的轨迹数 |
| Max turns | 16 | 每个 episode 的时程 |
| Discount $\gamma$ | 0.8 | 信用分配衰减 |
| **Distillation** | | |
| Golden threshold | $R\ge0.7$ | 成功判定 |
| Warning threshold | $R\le0.3$ | 失败判定 |
| Key turns $K$ | 3 | 标注为关键的轮数 |
| Credit method | R2G / Equalized | 轮次加权方式 |
| **Inference** | | |
| Retrieval count $k$ | 3 | 每轮使用的经验条数 |
| Similarity threshold | 0.6 | 最小余弦相似度 |
| Stage boundaries | 25% / 75% | 探索/验证/完成的分界 |
| **Embedding & LLM** | | |
| Embedding model | text-embedding-3-small | 向量化模型 |
| Embedding dim | 1536 | 向量维度 |
| Distillation LLM | GPT-4o | 抽取模型 |

> **Table 3: Evolution phase hyperparameters.**

**表 3：演化阶段超参数。**

| Parameter / 参数 | Value | Description / 说明 |
|---|---|---|
| Evolution iterations $N$ | 5 | 元优化周期数 |
| Mutation prob $p_{\text{mut}}$ | 0.10 | 每条经验的变异率 |
| Generalization prob $p_{\text{gen}}$ | 0.05 | 抽象率 |
| Crossover prob $p_{\text{cross}}$ | 0.02 | 组合率 |
| Generalization threshold | 0.7 | 最低成功率 |
| Pruning interval | 2 iterations | 移除频率 |
| Usage threshold (prune) | $<2$ retrievals | 保留所需的最少检索次数 |
| Success threshold (prune) | $<0.3$ | 保留所需的最低成功率 |
| Meta-temperature $T$ | $1.0\to0.1$ | 退火日程 |

> **Evolution operator details.** The mutation operator perturbs experience text while preserving semantic intent—for example, rephrasing a lesson or adjusting applicability conditions. Generalization removes environment-specific references (e.g., "TurtleGym" → "lateral thinking puzzles") to enable cross-environment transfer. Crossover combines complementary experiences that share situational overlap but offer different strategic insights. Pruning removes experiences with low usage counts or poor success rates to maintain library quality.

**演化算子细节。** mutation 算子扰动经验文本但保留语义意图——例如改写一条 lesson，或调整适用条件。generalization 移除环境特定指涉（如"TurtleGym"→"横向思维谜题"），以实现跨环境迁移。crossover 组合在情境上有重叠、但提供不同策略洞见的互补经验。pruning 移除使用次数低或成功率差的经验，以维持库的质量。

> **Stage-aware retrieval.** The interaction stage is determined by turn position: turns in the first 25% are exploration, the middle 50% are verification, and the final 25% are completion. Experiences are tagged with their originating stage during distillation, and retrieval filters by stage match to provide contextually appropriate guidance.

**阶段感知检索。** 交互阶段由轮次位置决定：前 25% 为探索，中间 50% 为验证，最后 25% 为完成。蒸馏时经验被打上其来源阶段标签，检索时按阶段匹配过滤，以给出与情境相符的引导。

> **Credit assignment methods.** We use two credit assignment strategies depending on environment characteristics:
> - **R2G (Reward-to-Go)**: Weights turns by remaining cumulative reward, emphasizing early pivotal decisions. Best for environments with sequential dependencies (TurtleGym, FunctionGym).
> - **Equalized**: Assigns uniform credit to all turns, treating each action as equally important. Best for environments with parallel information gathering (IntentionGym, TravelGym).

**信用分配方法。** 依据环境特性使用两种策略：
- **R2G（Reward-to-Go，剩余回报）**：按剩余累积奖励给轮次加权，强调早期的关键决策。最适合有顺序依赖的环境（TurtleGym、FunctionGym）。
- **Equalized（均等化）**：给所有轮次相同的信用，视每个动作为同等重要。最适合并行收集信息的环境（IntentionGym、TravelGym）。

> ［图 11］通过情境化检索做经验引导的推理。每一轮，PRIME 判定交互阶段、按环境与阶段预滤候选经验、用 LLM 推理选出最适用的经验，并把按区组织的引导注入智能体提示。下方面板展示了一个 IntentionGym episode 第 2 轮的检索示例：golden、warning、preference 三类经验各自贡献不同性质的引导。
> Figure 11: Experience-guided inference via contextualized retrieval.

图 11 的四步流程与检索示例（原文文字）：

1. **Stage Detection（阶段判定）**：轮次 $t$ / 总轮数 $H$ → 探索、验证或完成。
2. **Candidate Prefiltering（候选预滤）**：按环境兼容性过滤；按阶段对齐程度排序。
3. **LLM-Based Selection（LLM 选择）**：候选以"工具"形式呈现，由 LLM 推理其适用性。
4. **Prompt Augmentation（提示增强）**：按区组织的经验注入智能体提示。

示例：在一个 8 轮的 IntentionGym episode 的第 2 轮（探索阶段），检索器选出：

- **Golden**："Pair related questions to efficiently cover missing details"（把相关问题配对提问，以高效覆盖缺失细节）——适用性：探索阶段、多方面请求。
- **Warning**："Avoid jumping to solutions before gathering requirements"（避免在收集需求之前就跳到方案）——适用性：探索阶段。
- **Preference**："Users respond better to concrete A-vs-B choices than open-ended questions"（用户对具体的 A/B 二选一比对开放式问题反应更好）——适用性：任意阶段。

> 引用本文时请以 arXiv 原文为准：<https://arxiv.org/abs/2604.07645>。本对照本为人工转写，若与原文冲突，以原文为准。

