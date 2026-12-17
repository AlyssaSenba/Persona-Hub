# G-Memory 全文（中英对照）

> **G-Memory: Tracing Hierarchical Memory for Multi-Agent Systems**
> Guibin Zhang（NTU）、Muxin Fu（NUS）、Guancheng Wan（UCLA）、Miao Yu（A*STAR）、Kun Wang（NTU）、Shuicheng Yan（NUS / 同济）
> arXiv:2506.07398v1｜HTML 版：https://arxiv.org/html/2506.07398v1
> 代码：https://github.com/bingreeky/GMemory
>
> 本文是作者对照 arXiv HTML 版逐段转写的中英对照本：**引用块（`>`）为英文原文，紧随其后的常规段落为中文译文**。公式与表格数值保持原文；原文插图未内嵌，图注照译并标注 `［图 N］`。原文参考文献 70+ 条，此处不逐条照录。
>
> 说明：用户所提 "G-Mem" 在本目录中按 **G-Memory**（arXiv 2506.07398）处理。另有同名候选 **G-MemLLM**（arXiv 2602.00015，门控潜在记忆库，属模型结构类工作），若需要可另文补写。

---

## 编者按（不属于论文原文）

A-Mem 解决的是**单智能体**的记忆组织；G-Memory 把同一问题推到**多智能体系统（MAS）**。作者先给了一个很有说服力的量化观察：MAS 完成同一任务所需的交互轨迹长度可达单智能体的 **10 倍**（图 1 左，ALFWorld 上的 token 成本）。于是"把整条长轨迹塞进上下文"彻底失效——必须做**分层抽象**。

G-Memory 的三层图，正好对应组织记忆理论里的三个层次：

| 层 | 图上是什么 | 存什么 | 回答什么问题 |
|---|---|---|---|
| **Interaction Graph（交互图）** | 话语节点 $u_i=(\mathcal{A}_i, m_i)$，边表示"谁启发了谁" | 细粒度的对话日志 | 当时具体怎么做的？ |
| **Query Graph（查询图）** | 节点 $q_i=(Q_i,\Psi_i,\mathcal{G}^{(Q_i)}_{\text{inter}})$，$\Psi_i\in\{\text{Failed},\text{Resolved}\}$ | 历史任务 + 成败状态 + 对应交互图 | 以前遇到过类似任务吗？成败如何？ |
| **Insight Graph（洞见图）** | 节点 $\iota_k=(\kappa_k,\Omega_k)$，$\Omega_k$ 是支撑该洞见的历史查询集合 | 蒸馏出的可泛化洞见 | 有什么跨任务的经验？ |

检索是**双向**的：从查询图**向上**取洞见（式 6），**向下**取核心交互子图（式 7，用 LLM 做图稀疏化）。更新时三层一起动（式 9–11）。最实用的细节是：**每个 agent 拿到的是按自己 Role 过滤后的记忆**（式 8），而不是一份共享大杂烩——这是它相对单智能体记忆方案的真正差异点。

---

## Abstract / 摘要

> Large language model (LLM)-powered multi-agent systems (MAS) have demonstrated cognitive and execution capabilities that far exceed those of single LLM agents, yet their capacity for self-evolution remains hampered by underdeveloped memory architectures. Upon close inspection, we are alarmed to discover that prevailing MAS memory mechanisms (1) are overly simplistic, completely disregarding the nuanced inter-agent collaboration trajectories, and (2) lack cross-trial and agent-specific customization, in stark contrast to the expressive memory developed for single agents.

由 LLM 驱动的多智能体系统已展现出远超单个 LLM 智能体的认知与执行能力，但其自我演化能力仍受制于不成熟的记忆架构。细究之下我们会警觉地发现：现行 MAS 记忆机制 (1) 过于简陋，完全忽视了细腻的智能体间协作轨迹；(2) 缺乏跨试验（cross-trial）维度与面向具体智能体的定制——这与为单智能体开发的表现力丰富的记忆形成鲜明反差。

> To bridge this gap, we introduce G-Memory, a hierarchical, agentic memory system for MAS inspired by organizational memory theory, which manages the lengthy MAS interaction via a three-tier graph hierarchy: insight, query, and interaction graphs. Upon receiving a new user query, G-Memory performs bi-directional memory traversal to retrieve both high-level, generalizable insights that enable the system to leverage cross-trial knowledge, and fine-grained, condensed interaction trajectories that compactly encode prior collaboration experiences.

为弥合这一差距，我们提出 **G-Memory**：一种受**组织记忆理论**启发、面向 MAS 的分层智能体式记忆系统。它通过三层图结构——洞见图、查询图、交互图——来管理冗长的 MAS 交互。收到新的用户查询时，G-Memory 执行**双向记忆遍历**：既取回使系统能利用跨试验知识的高层可泛化洞见，也取回紧凑编码既往协作经验的细粒度浓缩交互轨迹。

> Upon task execution, the entire hierarchy evolves by assimilating new collaborative trajectories, nurturing the progressive evolution of agent teams. Extensive experiments across five benchmarks, three LLM backbones, and three popular MAS frameworks demonstrate that G-Memory improves success rates in embodied action and accuracy in knowledge QA by up to $20.89\%$ and $10.12\%$, respectively, without any modifications to the original frameworks.

任务执行后，整个层级通过吸收新的协作轨迹而演化，促成智能体团队的渐进式进化。跨五个基准、三个 LLM 骨干、三个主流 MAS 框架的大量实验表明：在完全不修改原框架的前提下，G-Memory 把具身动作的成功率与知识问答的准确率分别最高提升 $20.89\%$ 与 $10.12\%$。

> Our codes are available at https://github.com/bingreeky/GMemory.

代码见 https://github.com/bingreeky/GMemory。

---

## 1 Introduction / 引言

> As Large Language Models (LLMs) continue to redefine the frontier of artificial intelligence, LLM-driven agents have exhibited unprecedented prowess in perception, planning, reasoning, and action, which have catalyzed remarkable progress across diverse downstream domains, including code generation, data analysis, embodied tasks and autonomous driving. Building upon the impressive competencies of single agents, LLM-based Multi-Agent Systems (MAS) have been demonstrated to push the boundaries of single model capacity. Similar to collective intelligence arising from human social collaboration, MAS orchestrates multiple agents, whether through cooperation or competition, to transcend the cognitive and specialized limitations of solitary agents.

随着 LLM 不断重定义 AI 的前沿，LLM 驱动的智能体在感知、规划、推理与行动上展现出前所未有的能力，并推动了代码生成、数据分析、具身任务、自动驾驶等多个下游领域的显著进展。在单智能体出色能力的基础上，基于 LLM 的多智能体系统已被证明能进一步拓展单一模型能力的边界。与人类社会协作涌现出的集体智能类似，MAS 通过合作或竞争来编排多个智能体，从而超越孤立智能体在认知与专业化上的局限。

> **Self-Evolving Agents.** What especially characterizes LLM agents is their self-evolving capacity, i.e., the ability to continuously adapt and improve through interactions with the environment, as seen in prior works where such adaptability has led to two- to three-fold quantitative improvements. The central driving force behind such self-evolving nature is memory mechanism of agents, which parallels human abilities to accumulate knowledge, process past experiences, and retrieve relevant information. Previous successful memory mechanism designs, including both inside-trial memory (i.e., context retained within solving one single query) and cross-trial memory (i.e., experience accumulated across multiple tasks), have empowered agents to excel in diverse applications such as personalized chat, recommendation, embodied action, and social simulation, enabling them to evolve into experiential learners that effectively leverage past experiences and world knowledge.

**自演化智能体。** LLM 智能体最具特征的是**自我演化能力**，即通过与环境交互持续适应与改进的能力；在先前的工作中，这种适应性带来过 2–3 倍的量化提升。这种自演化本性的核心驱动力是智能体的**记忆机制**，它对应人类积累知识、加工过往经验、检索相关信息的能力。此前成功的记忆机制设计既包括**试验内记忆**（inside-trial memory，即解决单个查询期间保留的上下文），也包括**跨试验记忆**（cross-trial memory，即跨多个任务积累的经验），它们让智能体在个性化聊天、推荐、具身动作、社会模拟等应用中表现出色，成长为能有效利用过往经验与世界知识的"经验型学习者"。

> **Self-Evolving MAS.** However, such self-evolving capacity remains largely absent in multi-agent systems. Most existing MAS are still constrained by manually defined workflows, such as the Standard Operating Procedures (SOP) in MetaGPT and ChatDev, or rely on pre-defined communication topologies in MacNet and AgentPrune. More recent automated MASs, such as GPTSwarm, ADAS, AFlow, and MaAS have made it to automatically optimize inter-agent topologies or prompts, which, nevertheless, ultimately yield giant and cumbersome MAS architectures, lacking the agility to self-adjust with accumulated collaboration experience.

**自演化 MAS。** 然而这种自演化能力在多智能体系统中基本缺席。多数现有 MAS 仍受制于人工定义的工作流——例如 MetaGPT 与 ChatDev 的**标准作业流程（SOP）**——或依赖 MacNet、AgentPrune 中预定义的通信拓扑。较新的自动化 MAS（如 GPTSwarm、ADAS、AFlow、MaAS）已能自动优化智能体间拓扑或提示，但最终产出的架构往往庞大笨重，缺乏随积累的协作经验自我调整的敏捷性。

> **Memory for MAS.** The absence of the aforementioned self-evolving capacity is, in fact, rooted in the lack of memory mechanisms specifically tailored for MAS. One may challenge this claim from two perspectives: ❶ Do existing MASs lack memory mechanisms altogether? Not entirely. Classical MAS frameworks such as MetaGPT, ChatDev, and Exchange-of-Thought incorporate memory-related designs. However, these are often limited to inside-trial memory, while cross-trial memory, if present, remains rudimentary—typically involving the transmission of overly condensed artifacts (e.g., final solutions or execution results), and failing to enable meaningful learning from collaborative experience. ❷ Why not directly transfer existing single-agent memory mechanisms to MAS? Unfortunately, such a transfer is far from straightforward. The inherent nature of MAS, i.e., multi-turn orchestration across multiple agents, leads to substantially longer task-solving trajectories compared to single-agent settings (up to $10\times$ more tokens, as demonstrated by Figure 1 (Left)). This poses a significant challenge to traditional retrieval-based memory designs, as naive feeding of the entire long-context trajectory without proper abstraction from a collaborative perspective offers little benefit.

**面向 MAS 的记忆。** 上述自演化能力的缺失，其实根源于缺乏**专为 MAS 定制**的记忆机制。有人可能从两个角度质疑这一说法：

❶ 现有 MAS 是否完全没有记忆机制？并非如此。MetaGPT、ChatDev、Exchange-of-Thought 等经典框架都含记忆相关设计。但它们往往局限于试验内记忆；跨试验记忆即便存在也相当初级——通常只是传递过度浓缩的产物（如最终方案或执行结果），无法真正从协作经验中学习。

❷ 为什么不把现有单智能体记忆机制直接搬到 MAS？可惜这种迁移远非直截了当。MAS 的固有性质——跨多个智能体的多轮编排——导致任务求解轨迹比单智能体长得多（最多多出 $10\times$ 的 token，见图 1 左）。这对传统基于检索的记忆设计构成重大挑战：不做恰当的"协作视角抽象"就把整条长上下文轨迹硬塞进去，几乎带不来收益。

> Given the aforementioned challenges, a natural question arises:

面对上述挑战，一个自然的问题浮现出来：

> *How can we design a memory mechanism capable of storing, retrieving, and managing the lengthy interaction history of multi-agent systems, such that agent teams can benefit from concise and instructive experience and insights?*

*如何设计一种记忆机制，能够存储、检索并管理多智能体系统冗长的交互历史，使智能体团队能从简洁而有指导性的经验与洞见中受益？*

> ［图 1］(左) 我们报告了若干单智能体与 MAS 基线在 ALFWorld 基准上的 token 成本；(右) G-Memory 的三层分层记忆架构总览，涵盖洞见图、查询图与交互（话语）图。

> **The Present Work: G-Memory.** In response to the above question, we introduce a Graph-based Agentic Memory Mechanism for LLM-based Multi-Agent Systems, dubbed G-Memory, which manages the complex and lengthy interaction history of MAS through a three-tier hierarchical graph structure:

**本文工作：G-Memory。** 为回应上述问题，我们提出面向 LLM 多智能体系统的**基于图的智能体式记忆机制**（G-Memory），通过三层分层图结构管理 MAS 复杂而冗长的交互历史：

> - **Insight Graph**, which abstracts generalizable insights from historical experience;
> - **Query Graph**, which encodes meta-information of task queries and their connectivity;
> - **Interaction Graph**, which stores fine-grained textual communication logs among agents.

- **洞见图（Insight Graph）**：从历史经验中抽象出可泛化的洞见；
- **查询图（Query Graph）**：编码任务查询的元信息及其连接关系；
- **交互图（Interaction Graph）**：存储智能体之间细粒度的文本通信日志。

> Figure 1 (Right) visualizes these structures, and their formal definitions are placed in Section 3. When a new query arrives, G-Memory efficiently retrieves relevant query records by leveraging the topology of the query graph, and then traverses upward (i.e., query $\rightarrow$ insight graph) to extract associated high-level insights and downward (i.e., query $\rightarrow$ interaction graph) to identify core interaction subgraphs that are most pertinent to the task at hand, thereby mitigating information overload. Based on the retrieved memory, G-Memory offers actionable guidance to the MAS, e.g., division of labor, task decomposition, and lessons from past failures. Upon the completion of a task, all three levels of the memory hierarchy are updated in an agentic manner, with newly distilled insights, enriched query records, detailed MAS trajectories, and their level of detailed associations. Through this refinement, G-Memory functions as a plug-and-play module that can be seamlessly embedded into mainstream MAS frameworks, empowering evolving inter-agent collaboration and collective intelligence.

图 1（右）可视化了这些结构，其形式化定义放在第 3 节。新查询到达时，G-Memory 借助查询图的拓扑高效检索相关查询记录，然后**向上**遍历（查询 → 洞见图）抽取关联的高层洞见，**向下**遍历（查询 → 交互图）识别与当前任务最相关的核心交互子图，从而缓解信息过载。基于检索到的记忆，G-Memory 向 MAS 提供可操作的指导，例如分工、任务分解、以及过往失败的教训。任务完成后，记忆层级的三层都以智能体方式更新：新蒸馏的洞见、被丰富的查询记录、详细的 MAS 轨迹，以及它们之间不同详细程度的关联。经过这样的精炼，G-Memory 成为一个即插即用模块，可无缝嵌入主流 MAS 框架，赋能不断演进的智能体间协作与集体智能。

> Our contributions are summarized as follows:

贡献概括如下：

> - ❶ **Bottleneck Identification.** We conduct a thorough review of existing multi-agent systems and identify a fundamental bottleneck in their self-evolving capabilities, which is largely attributed to the oversimplified memory architectures.

- ❶ **瓶颈识别**：我们系统性地审视现有 MAS，指出其自演化能力的根本瓶颈在很大程度上归因于过度简化的记忆架构。

> - ❷ **Practical Solution.** We propose G-Memory, a hierarchical agentic memory architecture for MAS, which models complex and prolonged inter-agent collaboration through a three-tier structure comprising insight, query, and interaction graphs.

- ❷ **可行方案**：提出 G-Memory——面向 MAS 的分层智能体式记忆架构，通过洞见图、查询图、交互图的三层结构对复杂而漫长的智能体协作建模。

> - ❸ **Experimental Evaluation.** Extensive experiments across five benchmarks show that G-Memory is (I) high-performing, improving state-of-the-art MAS by up to $20.89\%$ and $10.12\%$ on embodied action and knowledge QA tasks, respectively; and (II) resource-friendly, maintaining comparable or even lower token usage than mainstream memory designs.

- ❸ **实验评估**：跨五个基准的大量实验表明，G-Memory (I) 性能强：在具身动作与知识问答任务上分别把 SOTA MAS 提升最多 $20.89\%$ 与 $10.12\%$；(II) 资源友好：token 用量与主流记忆设计相当甚至更低。

---

## 2 Related Works / 相关工作

> **Single-Agent Memory.** Memory serves as a primary driving force for agents to accumulate experiences and explore the world through interactions with the environment. It plays a critical role in both task-solving and social simulation LLM agents, and this work primarily focuses on the former. Early research on agent memory was confined to simple inside-trial memory, mainly addressing limitations posed by the LLM context window in chatbot applications, including MemoryBank, ChatDB, MemoChat, and MemGPT, which typically adopt retrieval-augmented generation (RAG)-style, similarity-based chunk retrieval. Subsequent developments have progressed toward more cognitively inspired memory architectures, including (1) memory scope extended to cross-trial memory like ExpeL and Synapse; (2) application domains broadened to include computer control, embodied action, coding and reasoning; and (3) management techniques evolved from coarse-grained textual similarity toward more sophisticated abstraction, summarization, and distillation of acquired knowledge and experiences.

**单智能体记忆。** 记忆是智能体积累经验、并通过与环境交互探索世界的主要驱动力，对任务求解型与社会模拟型 LLM 智能体都至关重要；本文主要关注前者。早期智能体记忆研究局限于简单的试验内记忆，主要解决聊天应用中 LLM 上下文窗口的限制，代表工作有 MemoryBank、ChatDB、MemoChat、MemGPT，它们通常采用 RAG 式的、基于相似度的分块检索。后续发展转向更具认知启发性的记忆架构：(1) 记忆范围扩展到跨试验记忆，如 ExpeL、Synapse；(2) 应用领域拓宽到计算机控制、具身动作、编码与推理；(3) 管理技术从粗粒度文本相似度进化到对已获知识与经验的更精细抽象、摘要与蒸馏。

> **Memory in Multi-agent System.** However, the memory mechanisms tailored for MAS remain markedly underexplored. Some representative frameworks, such as LLM-Debate and Mixture-of-Agent, omit memory components altogether. Others merely adopt simplistic inside-trial memory schemes. Even in frameworks that attempt cross-trial memory, the memory is merely compressed as the final outcome artifacts, overlooking the nuanced agent interactions. Collectively, there is a pressing need for a principled memory architecture that can capture, organize, and retrieve the inherently intricate task-solving processes unique to MAS.

**多智能体系统中的记忆。** 然而专为 MAS 定制的记忆机制仍明显欠探索。LLM-Debate、Mixture-of-Agent 等代表性框架完全不含记忆组件；其他框架仅采用简化的试验内记忆方案；即便是尝试跨试验记忆的框架，也只是把记忆压缩为最终产物，忽略了细腻的智能体交互。总体而言，迫切需要一种有原则的记忆架构，能够捕获、组织并检索 MAS 特有的、本质上错综复杂的任务求解过程。

> **LLM-based Multi-Agent Systems.** Our work focuses on task-solving MAS, which, unlike their single-agent counterparts, often lack the capacity for continual evolution through interaction with the environment. Early frameworks such as AutoGen, CAMEL, and AgentVerse rely entirely on pre-defined workflows. More recent efforts introduce a degree of adaptivity by generating dynamic MAS in response to environmental feedback. However, such evolution is often one-shot: for example, AFlow employs Monte Carlo Tree Search to construct a complex MAS tailored to a specific task domain, which yet lacks the capacity to evolve with increasing task exposure or transfer across domains. From this perspective, constructing MAS with genuine self-evolving capabilities remains an open and challenging research frontier.

**基于 LLM 的多智能体系统。** 我们的工作聚焦任务求解型 MAS：与单智能体不同，它们往往缺乏通过与环境的交互持续演化的能力。AutoGen、CAMEL、AgentVerse 等早期框架完全依赖预定义工作流。较新的工作通过响应环境反馈生成动态 MAS，带来一定适应性；但这种演化往往是一次性的：例如 AFlow 用蒙特卡洛树搜索构建针对特定任务领域的复杂 MAS，却不具备随任务暴露增多而演化、或跨领域迁移的能力。从这个角度看，构建具备真正自演化能力的 MAS 仍是一个开放且有挑战的前沿。

---

## 3 Preliminary / 预备知识

> In this section, we establish the notation and formalize key concepts of multi-agent systems and G-Memory's hierarchical memory architecture.

本节确立记号，并对多智能体系统与 G-Memory 的分层记忆架构中的关键概念做形式化。

> **Multi-agent System Formalization.** Consider a multi-agent framework represented by a directed graph $\mathcal{G}=(\mathcal{V},\mathcal{E})$, where $|\mathcal{V}|=N$ is the number of agents and $\mathcal{E}\subseteq\mathcal{V}\times\mathcal{V}$ defines their communication channels. Each node $C_i\in\mathcal{V}$ corresponds to an individual agent described by the quadruple:

**多智能体系统的形式化。** 考虑用有向图 $\mathcal{G}=(\mathcal{V},\mathcal{E})$ 表示的多智能体框架，其中 $|\mathcal{V}|=N$ 为智能体数量，$\mathcal{E}\subseteq\mathcal{V}\times\mathcal{V}$ 定义通信信道。每个节点 $C_i\in\mathcal{V}$ 对应一个个体智能体，用四元组描述：

$$C_i=(\mathsf{Base}_i,\ \mathsf{Role}_i,\ \mathsf{Mem}_i,\ \mathsf{Plugin}_i) \tag{1}$$

> where $\mathsf{Base}_i$ denotes the underlying large language model instance, $\mathsf{Role}_i$ specifies the agent's designated role or persona, $\mathsf{Mem}_i$ encapsulates its memory state, including past interactions or external knowledge stores, and $\mathsf{Plugin}_i$ is the set of auxiliary tools (e.g., web-search engine).

其中 $\mathsf{Base}_i$ 为底层 LLM 实例；$\mathsf{Role}_i$ 指定该智能体被赋予的角色或人格；$\mathsf{Mem}_i$ 封装其记忆状态（含过往交互或外部知识存储）；$\mathsf{Plugin}_i$ 是辅助工具集合（如网页搜索引擎）。

> Upon receiving a user query $Q$, the system evolves through $T$ synchronous communication epochs. At each epoch $t$, we derive a topological ordering $\pi=[\pi_1,\dots,\pi_N]$ of the nodes such that if there is an edge from $\pi_j$ to $\pi_k$, then $j<k$, which guarantees that every agent processes its inputs only after all its predecessors have acted. For each agent $C_i$ in $\pi$, its output at iteration $t$ is computed as:

收到用户查询 $Q$ 后，系统经过 $T$ 个**同步通信轮次**演化。每个轮次 $t$，我们对节点求一个拓扑序 $\pi=[\pi_1,\dots,\pi_N]$，使得若存在从 $\pi_j$ 指向 $\pi_k$ 的边，则 $j<k$——这保证每个智能体只在其全部前驱行动之后才处理输入。对 $\pi$ 中的每个智能体 $C_i$，其在第 $t$ 次迭代的输出计算为：

$$r_i^{(t)}=C_i\Big(P_{\mathrm{sys}}^{(t)},\ Q,\ \{r_j^{(t)}:C_j\in\mathcal{N}^{-}(C_i)\}\Big)$$

> where $r_i^{(t)}$ denotes the response generated by $C_i$ (which may include reasoning steps, intermediate analyses, or final proposals), $P_{\mathrm{sys}}^{(t)}$ comprises global instructions (including each agent's $\mathcal{R}_i$), $\mathcal{N}^{-}(C_i)$ is the set of in-neighbors of $C_i$, whose outputs serve as contextual inputs.

其中 $r_i^{(t)}$ 表示 $C_i$ 生成的回复（可含推理步骤、中间分析或最终提案）；$P_{\mathrm{sys}}^{(t)}$ 由全局指令构成（含各智能体的 $\mathcal{R}_i$）；$\mathcal{N}^{-}(C_i)$ 是 $C_i$ 的入邻居集合，其输出作为上下文输入。

> After all agents have acted, a global aggregation operator $\mathcal{A}$ fuses the collection of responses into an interim solution $a^{(t)}$:

所有智能体行动完毕后，全局聚合算子 $\mathcal{A}$ 把回复集合融合为临时解 $a^{(t)}$：

$$a^{(t)}=\mathcal{A}\big(r_1^{(t)},\dots,r_N^{(t)}\big)$$

> Common implementations for $\mathcal{A}$ include majority voting schemes, hierarchical summarization via dedicated aggregator agents, or simply adopting the final agent's output as the answer. These epochs iterate for $t=\{1,\dots,T\}$ until either a preset limit is reached or an early-stopping criterion is met, producing the final response $a^{(T)}$ to the query $Q$.

$\mathcal{A}$ 的常见实现包括多数投票、由专职聚合智能体做分层摘要、或直接采用最后一个智能体的输出作为答案。这些轮次迭代 $t=\{1,\dots,T\}$，直到达到预设上限或满足早停准则，最终产生对查询 $Q$ 的回复 $a^{(T)}$。

> **Memory Architecture.** Our proposed G-Memory orchestrates and manages the memory of multi-agent systems via the following three hierarchical graph structures:

**记忆架构。** G-Memory 通过以下三种分层图结构来编排与管理多智能体系统的记忆：

> **✱ Interaction Graph (Utterance Graph).** For query $Q$, let $\mathcal{G}_{\mathsf{inter}}^{(Q)}=(\mathcal{U}^{(Q)},\mathcal{E}_{\mathsf{u}}^{(Q)})$ denote its interaction trajectory, where (i) nodes $\mathcal{U}^{(Q)}=\{u_i\}$ represent atomic utterances, with each $u_i\triangleq(\mathcal{A}_i,m_i)$ containing $\mathcal{A}_i\in\mathcal{V}$ (speaking agent), and $m_i$ (textual content), (ii) Edges $\mathcal{E}_{\mathsf{u}}^{(Q)}\subseteq\mathcal{U}^{(Q)}\times\mathcal{U}^{(Q)}$ follow temporal relationships: $(u_j,u_k)\in\mathcal{E}_{\mathsf{u}}^{(Q)}\iff u_j$ is transmitted to and inspires $u_k$.

**✱ 交互图（话语图）。** 对查询 $Q$，记其交互轨迹为 $\mathcal{G}_{\mathsf{inter}}^{(Q)}=(\mathcal{U}^{(Q)},\mathcal{E}_{\mathsf{u}}^{(Q)})$，其中 (i) 节点 $\mathcal{U}^{(Q)}=\{u_i\}$ 表示原子话语，每个 $u_i\triangleq(\mathcal{A}_i,m_i)$ 含发言智能体 $\mathcal{A}_i\in\mathcal{V}$ 与文本内容 $m_i$；(ii) 边 $\mathcal{E}_{\mathsf{u}}^{(Q)}\subseteq\mathcal{U}^{(Q)}\times\mathcal{U}^{(Q)}$ 遵循时间关系：$(u_j,u_k)\in\mathcal{E}_{\mathsf{u}}^{(Q)}\iff u_j$ 被传递给 $u_k$ 并启发了它。

> **✱ Query Graph.** The query graph, storing previously tackled queries and metadata, is as follows:

**✱ 查询图。** 查询图存储此前处理过的查询及其元数据，定义如下：

$$\mathcal{G}_{\mathsf{query}}=(\mathcal{Q},\mathcal{E}_{\mathsf{q}})=\left(\big\{Q_i,\Psi_i,\mathcal{G}_{\mathsf{inter}}^{(Q_i)}\big\}_{i=1}^{|\mathcal{Q}|},\ \mathcal{E}_{\mathsf{q}}\right) \tag{2}$$

> where $\mathcal{Q}=\{q_i\}$ is the node set, node $q_i\triangleq(Q_i,\Psi_i,\mathcal{G}_{\mathsf{inter}}^{(Q_i)})$ is composed of the original query $Q_i$, task status $\Psi_i\in\{\mathsf{Failed},\mathsf{Resolved}\}$, and its associated interaction graph $\mathcal{G}_{\mathsf{inter}}^{(Q_i)}$. The edges $\mathcal{E}_{\mathsf{q}}\subseteq\mathcal{Q}\times\mathcal{Q}$ encode semantic relationships between queries. The query graph enables retrieval beyond coarse metrics such as embedding similarity, with its meticulous topology.

其中 $\mathcal{Q}=\{q_i\}$ 为节点集，节点 $q_i\triangleq(Q_i,\Psi_i,\mathcal{G}_{\mathsf{inter}}^{(Q_i)})$ 由原始查询 $Q_i$、任务状态 $\Psi_i\in\{\mathsf{Failed},\mathsf{Resolved}\}$ 及其关联的交互图 $\mathcal{G}_{\mathsf{inter}}^{(Q_i)}$ 构成。边 $\mathcal{E}_{\mathsf{q}}\subseteq\mathcal{Q}\times\mathcal{Q}$ 编码查询之间的语义关系。借助其精细的拓扑，查询图支持超越嵌入相似度这类粗粒度度量的检索。

> **✱ Insight Graph.** The highest-level insight graph is featured as follows:

**✱ 洞见图。** 最高层的洞见图如下：

$$\mathcal{G}_{\mathsf{insight}}=(\mathcal{I},\mathcal{E}_{\mathsf{i}})=\Big(\big\langle\underbrace{\kappa_k,\Omega_k}_{\iota_k}\big\rangle_{k=1}^{|\mathcal{I}|},\ \mathcal{E}_{\mathsf{i}}\Big) \tag{3}$$

> where the node set $\mathcal{I}=\{\iota_k\}$ represents distilled insights, each node $\iota_k$ is composed of the insight content $\kappa_k$ and the set of supporting queries $\Omega_k\subseteq\mathcal{Q}$. The edges $\mathcal{E}_{\mathsf{i}}\subseteq\mathcal{I}\times\mathcal{I}\times\mathcal{Q}$ forming hyper-connections where $(\iota_m,\iota_n,q_j)$ indicates insight $\iota_m$ contextualizes $\iota_n$ through query $q_j$.

其中节点集 $\mathcal{I}=\{\iota_k\}$ 表示蒸馏出的洞见；每个节点 $\iota_k$ 由洞见内容 $\kappa_k$ 与支撑查询集合 $\Omega_k\subseteq\mathcal{Q}$ 构成。边 $\mathcal{E}_{\mathsf{i}}\subseteq\mathcal{I}\times\mathcal{I}\times\mathcal{Q}$ 形成**超连接**：$(\iota_m,\iota_n,q_j)$ 表示洞见 $\iota_m$ 通过查询 $q_j$ 为 $\iota_n$ 提供语境。

> ［图 2］我们提出的 G-Memory 总览。

---

## 4 G-Memory

> This section outlines the management workflow of G-Memory, as illustrated in Figure 2. Specifically, upon the arrival of a new query $Q$, G-Memory first conducts coarse-grained retrieval to identify pertinent trajectory records (▷ Section 4.1). It then performs bi-directional hierarchical memory traversal: upward to retrieve collective cognitive insights, and downward to distill concrete procedural trajectories (▷ Section 4.2). After the memory-augmented MAS completes the query execution, the hierarchical memory architecture is jointly updated based on environmental feedback, thereby achieving the institutionalization of group knowledge (▷ Section 4.3).

本节概述 G-Memory 的管理流程（见图 2）。具体地，新查询 $Q$ 到达时，G-Memory 先做**粗粒度检索**以定位相关轨迹记录（▷ 4.1 节）；随后执行**双向分层记忆遍历**：向上取回集体认知洞见，向下蒸馏具体过程轨迹（▷ 4.2 节）；在记忆增强后的 MAS 完成查询执行之后，依据环境反馈对分层记忆架构做**联合更新**，从而实现群体知识的"制度化"（▷ 4.3 节）。

### 4.1 Coarse-grained Memory Retrieval / 粗粒度记忆检索

> As a plug-in designed for seamless integration into mainstream MAS, G-Memory is triggered when the MAS $\mathcal{G}$ encounters a new user query $Q$. As emphasized in organizational memory theory, efficient knowledge retrieval typically begins with broadly relevant schemas prior to more fine-grained access. Following this principle, G-Memory first performs a coarse-grained similarity-based retrieval over the query graph $\mathcal{G}_{\mathsf{query}}$ to efficiently obtain a sketched set of queries $\mathcal{Q}^{\mathcal{S}}$:

作为一个为无缝集成进主流 MAS 而设计的插件，G-Memory 在 MAS $\mathcal{G}$ 遇到新用户查询 $Q$ 时被触发。正如**组织记忆理论**所强调的：高效的知识检索通常先取宽泛相关的"图式"（schema），再做更细粒度的访问。遵循这一原则，G-Memory 先在查询图 $\mathcal{G}_{\mathsf{query}}$ 上做粗粒度相似度检索，高效得到一个查询"草图集" $\mathcal{Q}^{\mathcal{S}}$：

$$\mathcal{Q}^{\mathcal{S}}=\underset{q_i\in\mathcal{Q}\ \text{s.t.}\ |\mathcal{Q}^{\mathcal{S}}|=k}{\operatorname{arg\,top\text{-}k}}\left(\frac{\mathbf{v}(Q)\cdot\mathbf{v}(q_i)}{|\mathbf{v}(Q)|\,|\mathbf{v}(q_i)|}\right) \tag{4}$$

> where $\mathbf{v}(\cdot)$ maps queries into fixed-length embeddings using models such as MiniLM. While Equation 4 retrieves semantically similar historical queries, the similarity may be only superficial or noisy. Therefore, G-Memory further enlarges the relevant set via hop expansion on the query graph:

其中 $\mathbf{v}(\cdot)$ 用 MiniLM 等模型把查询映射为定长嵌入。式 4 检索到的是语义相似的历史查询，但相似性可能只是表面的、或含噪声的。因此 G-Memory 通过查询图上的**跳数扩展**进一步扩大相关集合：

$$\tilde{\mathcal{Q}}^{\mathcal{S}}=\mathcal{Q}^{\mathcal{S}}\cup\left\{Q_k\in\mathcal{Q}\ \middle|\ \exists Q_j\in\mathcal{Q}^{\mathcal{S}},\ Q_k\in\mathcal{N}^{+}(Q_j)\cup\mathcal{N}^{-}(Q_j)\right\} \tag{5}$$

> where $\tilde{\mathcal{Q}}^{\mathcal{S}}$ is augmented with the 1-hop neighbors of $\mathcal{Q}^{\mathcal{S}}$ on the query graph $\mathcal{G}_{\mathsf{query}}$. However, it is suboptimal to directly feed these relevant records as input akin to certain single-agent memory systems. On one hand, the excessive context length may overwhelm the LLM; on the other hand, agents in MAS play distinct roles and should be assigned specialized memory tailored to their functions. To address this, the next section introduces a bi-directional processing scheme in G-Memory that operates over both abstract and fine-grained memory levels.

其中 $\tilde{\mathcal{Q}}^{\mathcal{S}}$ 用 $\mathcal{Q}^{\mathcal{S}}$ 在查询图上的 **1 跳邻居**做了扩充。然而，像某些单智能体记忆系统那样直接把这些相关记录喂作输入并非最优：一方面，过长的上下文可能压垮 LLM；另一方面，MAS 中的智能体扮演不同角色，应当被分配**贴合其职能**的专门记忆。为此，下一节介绍 G-Memory 的双向处理方案，同时作用于抽象层与细粒度层。

### 4.2 Bi-directional Memory Traversal / 双向记忆遍历

> Subsequent to identifying the expanded set of relevant query nodes $\tilde{\mathcal{Q}}^{\mathcal{S}}$ within $\mathcal{G}_{\mathsf{query}}$, G-Memory executes a bi-directional memory traversal to furnish multi-granularity memory support. Specifically, G-Memory first performs an upward traversal ($\mathcal{G}_{\mathsf{query}}\rightarrow\mathcal{G}_{\mathsf{insight}}$), retrieving insight nodes that may provide high-level guidance for the current task:

在 $\mathcal{G}_{\mathsf{query}}$ 内确定扩充后的相关查询节点集合 $\tilde{\mathcal{Q}}^{\mathcal{S}}$ 之后，G-Memory 执行双向遍历以提供多粒度记忆支持。具体地，先做**向上遍历**（$\mathcal{G}_{\mathsf{query}}\rightarrow\mathcal{G}_{\mathsf{insight}}$），取回可为当前任务提供高层指导的洞见节点：

$$\mathcal{I}^{\mathcal{S}}=\Pi_{\mathcal{Q}\to\mathcal{I}}(\tilde{\mathcal{Q}}^{\mathcal{S}}),\qquad \Pi_{\mathcal{Q}\to\mathcal{I}}(\mathcal{S}_q)\triangleq\left\{\iota_k\in\mathcal{I}\ \middle|\ \Omega_k\cap\mathcal{S}_q\neq\emptyset\right\} \tag{6}$$

> where $\Pi_{\mathcal{Q}\to\mathcal{I}}$ is a query-to-insight projector that identifies all the insight nodes whose supporting query sets intersect with the input query set, and the retrieved insights $\mathcal{I}^{\mathcal{S}}$ encapsulate distilled, generalized knowledge potentially relevant for orienting the MAS $\mathcal{G}$'s strategic approach to $Q$.

其中 $\Pi_{\mathcal{Q}\to\mathcal{I}}$ 是"查询→洞见"投影算子，找出所有"支撑查询集与输入查询集相交"的洞见节点；检索到的洞见 $\mathcal{I}^{\mathcal{S}}$ 封装了蒸馏后的泛化知识，可能有助于为 MAS $\mathcal{G}$ 应对 $Q$ 的战略取向定调。

> Beyond generalized insights, the fine-grained textual interaction history of the MAS is equally valuable, as it reveals the underlying reasoning patterns that led to successful or failed collaborations. To utilize these concisely, in the downward traversal ($\mathcal{G}_{\mathsf{query}}\rightarrow\mathcal{G}_{\mathsf{interaction}}$), G-Memory employs an LLM-facilitated graph sparsifier $\mathcal{S}_{\text{LLM}}(\cdot,\cdot)$ to extract the core subgraph that encapsulates essential inter-agent collaboration:

除泛化洞见之外，MAS 细粒度的文本交互历史同样有价值——它揭示了导致协作成功或失败的内在推理模式。为简洁地利用这些内容，在**向下遍历**（$\mathcal{G}_{\mathsf{query}}\rightarrow\mathcal{G}_{\mathsf{interaction}}$）中，G-Memory 使用 LLM 辅助的**图稀疏化器** $\mathcal{S}_{\text{LLM}}(\cdot,\cdot)$ 抽取封装关键智能体协作的核心子图：

$$\{\hat{\mathcal{G}}^{Q_i}_{\mathsf{inter}}\}_{i=1}^{|M|}=\Big\{\mathcal{S}_{\text{LLM}}(\mathcal{G}_{\mathsf{inter}}^{(Q_j)},Q)\ \Big|\ q_j\in\!\!\operatorname*{argtop-M}_{\{q'_k\in\tilde{\mathcal{Q}}^{\mathcal{S}}\}}\!\!\mathcal{R}_{\text{LLM}}(Q,q'_k)\Big\} \tag{7}$$

> where $\mathcal{R}_{\text{LLM}}(Q,q_j)$ rates the relevancy of historical queries w.r.t. $Q$, and the sparsifier $\mathcal{S}_{\text{LLM}}(\mathcal{G}_{\mathsf{inter}}^{(Q_j)},Q)$ constructs a sparsified graph $\hat{\mathcal{G}}_{\mathsf{inter}}^{(Q_j)}=(\hat{\mathcal{U}}^{(Q_j)},\hat{\mathcal{E}}_{\mathsf{u}}^{(Q_j)})$ from the original $\mathcal{G}_{\mathsf{inter}}^{(Q_j)}$ by identifying and retaining dialogue elements. Please refer to Appendix C for their implementations.

其中 $\mathcal{R}_{\text{LLM}}(Q,q_j)$ 评估历史查询相对 $Q$ 的相关性；稀疏化器 $\mathcal{S}_{\text{LLM}}(\mathcal{G}_{\mathsf{inter}}^{(Q_j)},Q)$ 从原始 $\mathcal{G}_{\mathsf{inter}}^{(Q_j)}$ 中识别并保留对话要素，构造稀疏图 $\hat{\mathcal{G}}_{\mathsf{inter}}^{(Q_j)}=(\hat{\mathcal{U}}^{(Q_j)},\hat{\mathcal{E}}_{\mathsf{u}}^{(Q_j)})$。具体实现见附录 C。

> Upon completing the bi-directional traversal, we obtain both generalizable insights ($\mathcal{I}^{\mathcal{S}}$) and detailed collaborative trajectories ($\{\hat{\mathcal{G}}^{Q_i}_{\mathsf{inter}}\}_{i=1}^{|M|}$). G-Memory then proceeds to provide specialized memory support for each agent $\mathcal{C}\in\mathcal{V}$ within the MAS $\mathcal{G}$:

完成双向遍历后，我们同时得到可泛化洞见（$\mathcal{I}^{\mathcal{S}}$）与详细协作轨迹（$\{\hat{\mathcal{G}}^{Q_i}_{\mathsf{inter}}\}_{i=1}^{|M|}$）。G-Memory 随后为 MAS $\mathcal{G}$ 中的每个智能体 $\mathcal{C}\in\mathcal{V}$ 提供专门记忆支持：

$$\mathsf{Mem}_i\leftarrow\Phi\left(\mathcal{I}^{\mathcal{S}},\ \{\hat{\mathcal{G}}^{Q_i}_{\mathsf{inter}}\}_{i=1}^{|M|};\ \mathsf{Role}_i,\ Q\right),\quad \forall C_i=(\mathsf{Base}_i,\mathsf{Role}_i,\mathsf{Mem}_i,\mathsf{Plugin}_i)\in\mathcal{V} \tag{8}$$

> where the operator $\Phi(\cdot;\cdot)$ evaluates the utility and relevance of each insight $\iota_k\in\mathcal{I}^{\mathcal{S}}$ and sparsified interaction graph $\hat{\mathcal{G}}^{(Q_j)}_{\mathsf{inter}}$ concerning the agent's specific role $\mathsf{Role}_i$ and the task $Q$ (see Appendix C). Based on this evaluation, $\Phi$ initializes each agent's internal memory state $\mathsf{Mem}_i$ with filtered insights, interaction snippets, summaries thereof, equipping it with pertinent historical context before it participates in the subsequent reasoning epochs of the MAS. It is worth noting that G-Memory is invoked at the onset of solving query $Q$ in our implementation. However, practitioners may flexibly configure more fine-grained invocation strategies, such as at the beginning of each MAS dialogue round or selectively for specific agents, based on their needs.

其中算子 $\Phi(\cdot;\cdot)$ 评估每条洞见 $\iota_k\in\mathcal{I}^{\mathcal{S}}$ 与每个稀疏交互图 $\hat{\mathcal{G}}^{(Q_j)}_{\mathsf{inter}}$ 相对该智能体特定角色 $\mathsf{Role}_i$ 与任务 $Q$ 的效用与相关性（见附录 C）。基于此评估，$\Phi$ 用过滤后的洞见、交互片段及其摘要初始化每个智能体的内部记忆状态 $\mathsf{Mem}_i$，使其在参与 MAS 后续推理轮次之前就具备相关的历史语境。值得说明的是，我们的实现在求解查询 $Q$ 的**起点**调用 G-Memory；但实践者可按需配置更细粒度的调用策略，例如在每个 MAS 对话轮次开始时、或只对特定智能体选择性调用。

### 4.3 Hierarchy Memory Update / 分层记忆更新

> After completing memory augmentation for each agent, the system $\mathcal{G}$ is executed as outlined in Section 3, yielding a final solution $a^{(T)}$ and receiving environmental feedback, including execution status $\Psi_i\in\{\mathsf{Failed},\mathsf{Resolved}\}$, token usage, and other performance metrics. Subsequently, G-Memory updates its hierarchical memory architecture to incorporate this new query. At the interaction level, G-Memory traces each agent's utterances to construct the interaction graph $\mathcal{G}_{\mathsf{inter}}^{(Q)}$, which is then stored. At the query level, a new query node is instantiated and added to the query graph $\mathcal{Q}_{\mathsf{query}}$:

为每个智能体完成记忆增强后，系统 $\mathcal{G}$ 按第 3 节所述执行，产出最终解 $a^{(T)}$，并收到环境反馈——包括执行状态 $\Psi_i\in\{\mathsf{Failed},\mathsf{Resolved}\}$、token 用量以及其他性能指标。随后 G-Memory 更新其分层记忆架构以纳入这次新查询。在**交互层**，G-Memory 追踪各智能体的话语以构建交互图 $\mathcal{G}_{\mathsf{inter}}^{(Q)}$ 并存储。在**查询层**，实例化一个新查询节点并加入查询图：

$$q_{\text{new}}\leftarrow(Q,\Psi,\mathcal{G}_{\mathsf{inter}}^{(Q)}),\quad \mathcal{N}_{\text{conn}}\leftarrow\mathcal{Q}^{\mathcal{R}}\cup\Big(\bigcup_{\iota_k\in\mathcal{I}^{\mathcal{S}}}\Omega_k\Big)$$
$$\mathcal{E}_{\text{new}}\leftarrow\{(q_n,q_{\text{new}})\mid q_n\in\mathcal{N}_{\text{conn}}\},\quad \mathcal{G}_{\mathsf{query}}^{\text{next}}\leftarrow(\mathcal{Q}\cup\{q_{\text{new}}\},\ \mathcal{E}_{\mathsf{q}}\cup\mathcal{E}_{\text{new}}) \tag{9}$$

> where edges are established between $q_{\text{new}}$ and (i) the set $\mathcal{Q}^{\mathcal{R}}$ containing the top-$M$ relevant historical queries identified in Equation 7, and (ii) the set of queries $\bigcup_{\iota_k\in\mathcal{I}_{\text{ret}}}\Omega_k$ that support the insights $\mathcal{I}^{\mathcal{S}}$ utilized for solving $Q$. $\mathcal{G}_{\mathsf{query}}^{\text{next}}$ denotes the updated query graph.

其中在 $q_{\text{new}}$ 与以下两个集合之间建立边：(i) 式 7 中识别出的 top-$M$ 相关历史查询集合 $\mathcal{Q}^{\mathcal{R}}$；(ii) 支撑求解 $Q$ 所用洞见 $\mathcal{I}^{\mathcal{S}}$ 的查询集合 $\bigcup_{\iota_k\in\mathcal{I}_{\text{ret}}}\Omega_k$。$\mathcal{G}_{\mathsf{query}}^{\text{next}}$ 表示更新后的查询图。

> Finally, at the insight level, G-Memory integrates the learning from the completed query $Q$ into the insight graph $\mathcal{G}_{\mathsf{insight}}=(\mathcal{I},\mathcal{E}_{\mathsf{i}})$. First, possible new insights summarizing the experience are generated and structurally linked via a summarization function $\mathcal{J}(\cdot,\cdot)$:

最后在**洞见层**，G-Memory 把从已完成查询 $Q$ 学到的内容整合进洞见图。首先，通过摘要函数 $\mathcal{J}(\cdot,\cdot)$ 生成总结这次经验的新洞见并做结构连接：

$$\iota_{\text{new}}=\big(\mathcal{J}(\mathcal{G}_{\mathsf{inter}}^{(Q)},\Psi),\ \{q_{\text{new}}\}\big),\quad \mathcal{E}_{\text{i,new}}\leftarrow\{(\iota_k,\iota_{\text{new}},q_{\text{new}})\mid\iota_k\in\mathcal{I}^{\mathcal{S}}\}$$
$$\mathcal{G}_{\mathsf{insight}}^{\prime}\leftarrow(\mathcal{I}\cup\{\iota_{\text{new}}\},\ \mathcal{E}_{\mathsf{i}}\cup\mathcal{E}_{\text{i,new}}) \tag{10}$$

> where edges are added to connect the previously utilized insights which inspires the completion of $Q$ in Equation 6. Afterward, the supporting query sets ($\Omega_k$) for the utilized insights ($\mathcal{I}^{\mathcal{S}}$) are updated to include $q_{\text{new}}$, reflecting their relevance to this successful (or failed) application:

新增的边把此前被使用、并启发了 $Q$ 之完成的那些洞见连接起来（式 6）。随后，被使用洞见（$\mathcal{I}^{\mathcal{S}}$）的支撑查询集合（$\Omega_k$）被更新为包含 $q_{\text{new}}$，以反映它们与本次成功（或失败）应用的相关性：

$$\mathcal{I}^{\text{next}}\leftarrow(\mathcal{I}\setminus\mathcal{I}_{\text{ret}})\cup\{(\kappa_k,\Omega_k\cup\{q_{\text{new}}\})\mid\iota_k=(\kappa_k,\Omega_k)\in\mathcal{I}_{\text{ret}}\}\cup\{\iota_{\text{new}}\}$$
$$\mathcal{G}_{\mathsf{insight}}^{\text{next}}\leftarrow(\mathcal{I}^{\text{next}},\ \mathcal{E}_{\mathsf{i}}\cup\mathcal{E}_{\text{i,new}}) \tag{11}$$

> where the final node set $\mathcal{I}^{\text{next}}$ incorporates the new insight and the updated versions of the utilized insights, and the resulting graph $\mathcal{G}_{\mathsf{insight}}^{\text{next}}$ thus encapsulates the integrated knowledge. This continuous update cycle across all hierarchical levels enables G-Memory to learn and adaptively refine its collective memory based on ongoing experience.

最终节点集 $\mathcal{I}^{\text{next}}$ 包含了新洞见与被使用洞见的更新版本，所得图 $\mathcal{G}_{\mathsf{insight}}^{\text{next}}$ 因此封装了整合后的知识。这种跨所有层级持续进行的更新循环，使 G-Memory 能基于不断发生的经验学习并自适应地精炼其集体记忆。

---

## 5 Experiment / 实验

> In this section, we conduct extensive experiments to answer: (RQ1) How does G-Memory perform compared to existing single/multi-agent memory architectures? (RQ2) Does G-Memory incur excessive resource overhead? (RQ3) How sensitive is G-Memory to its key components and parameters?

本节通过大量实验回答三个研究问题：(RQ1) 相比现有单/多智能体记忆架构，G-Memory 表现如何？(RQ2) G-Memory 是否带来过度的资源开销？(RQ3) G-Memory 对其关键组件与参数的敏感度如何？

### 5.1 Experiment Setup / 实验设置

> **Datasets and Benchmarks.** To thoroughly evaluate the effectiveness of G-Memory, we adopt five widely-adopted benchmarks across three domains: (1) Knowledge reasoning, including HotpotQA and FEVER; (2) Embodied action, including ALFWorld and SciWorld; (3) Game, namely PDDL. Details on these benchmarks are in Section A.1.

**数据集与基准。** 为充分评估 G-Memory 的有效性，我们采用跨三个领域的五个广泛使用的基准：(1) **知识推理**：HotpotQA、FEVER；(2) **具身动作**：ALFWorld、SciWorld；(3) **游戏**：PDDL。详见附录 A.1。

> **Baselines.** We select four representative single-agent memory baselines, including non-memory, Voyager, MemoryBank, and Generative Agents, as well as three multi-agent memory implementations from MetaGPT, ChatDev, and MacNet, denoted as MetaGPT-M, ChatDev-M, and MacNet-M, respectively. Details are in Section A.2.

**基线。** 我们选取四个有代表性的单智能体记忆基线（无记忆、Voyager、MemoryBank、Generative Agents），以及三个来自 MetaGPT、ChatDev、MacNet 的多智能体记忆实现（记为 MetaGPT-M、ChatDev-M、MacNet-M）。详见附录 A.2。

> **MAS and LLM Backbones.** We select three representative multi-agent frameworks to integrate with G-Memory and the baselines, including AutoGen, DyLAN, and MacNet. More details on the MAS setups are placed in Section A.3. For instantiating these MAS frameworks, we adopt two open-source LLMs, Qwen-2.5-7b and Qwen-2.5-14b, as well as one proprietary LLM, gpt-4o-mini. The deployment of Qwen series is via local instantiation using Ollama, and GPT models are accessed via OpenAI APIs.

**MAS 与 LLM 骨干。** 我们选取三个有代表性的多智能体框架（AutoGen、DyLAN、MacNet）与 G-Memory 及各基线集成（MAS 设置细节见附录 A.3）。实例化这些 MAS 框架时，使用两个开源 LLM（Qwen-2.5-7b、Qwen-2.5-14b）与一个闭源 LLM（gpt-4o-mini）。Qwen 系列经 Ollama 本地实例化，GPT 系列经 OpenAI API 访问。

> **Parameter Configurations.** We implement the embedding function $\mathbf{v}(\cdot)$ in Equation 4 with all-MiniLM-L6-v2. The number of the most relevant interaction graphs $M$ in Equation 7 is set among $\{2,3,4,5\}$, and the number of relevant queries $k$ in Equation 4 is set among $\{1,2\}$. The detailed ablation study on hyper-parameters is placed in Section 5.4.

**参数配置。** 式 4 的嵌入函数 $\mathbf{v}(\cdot)$ 用 all-MiniLM-L6-v2；式 7 中最相关交互图数量 $M$ 在 $\{2,3,4,5\}$ 中选取；式 4 的相关查询数量 $k$ 在 $\{1,2\}$ 中选取。超参数的细致消融见 5.4 节。

> **Table 1: Performance comparison with single/multi-agent memory architectures on five benchmarks.** The underlying LLM backbone is GPT-4o-mini. We highlight the best and second best results.

**表 1：与单/多智能体记忆架构在五个基准上的性能比较**（LLM 骨干为 GPT-4o-mini）。表中每格为"分数 ↑ 相对同 MAS 无记忆基线的增益"。

| MAS | Memory | ALFWorld | SciWorld | PDDL | HotpotQA | FEVER | Avg. |
|---|---|---|---|---|---|---|---|
| **AutoGen** (COLM 2024) | No-memory | 77.61↑0.00 | 54.49↑0.00 | 23.53↑0.00 | 28.57↑0.00 | 57.13↑0.00 | 48.27↑0.00 |
| | Voyager | 85.07↑7.46 | 62.36↑7.87 | 24.56↑1.03 | 32.32↑3.75 | 63.27↑6.14 | 53.52↑5.25 |
| | MemoryBank | 74.96↓2.65 | 53.11↓1.38 | 20.41↓3.12 | 33.67↑5.10 | 61.22↑4.09 | 48.67↑0.40 |
| | Generative | 86.36↑8.75 | 61.19↑6.70 | 25.53↑2.00 | 31.63↑3.06 | 60.20↑3.07 | 52.98↑4.71 |
| | MetaGPT-M | 81.34↑3.73 | 61.91↑7.42 | 21.63↓1.90 | 32.67↑4.10 | 62.67↑5.54 | 52.04↑3.77 |
| | ChatDev-M | 79.85↑2.24 | 50.96↓3.53 | 16.65↓6.88 | 24.49↓4.08 | 59.18↑2.05 | 46.23↓2.04 |
| | MacNet-M | 76.55↓1.06 | 55.44↑0.95 | 22.94↓0.59 | 28.36↓0.21 | 60.87↑3.74 | 48.83↑0.56 |
| | **G-Memory (Ours)** | **88.81↑11.20** | **67.40↑12.91** | **27.77↑4.24** | **35.67↑7.10** | **66.24↑9.11** | **57.18↑8.91** |
| **DyLAN** | No-memory | 56.72↑0.00 | 55.38↑0.00 | 11.62↑0.00 | 31.69↑0.00 | 60.20↑0.00 | 43.12↑0.00 |
| | Voyager | 66.42↑9.70 | 62.83↑7.45 | 15.10↑3.48 | 32.64↑0.95 | 62.24↑2.04 | 47.85↑4.73 |
| | MemoryBank | 55.22↓1.50 | 54.74↓0.64 | 8.08↓3.54 | 29.59↓2.10 | 59.13↓1.07 | 41.35↓1.77 |
| | Generative | 67.91↑11.19 | 64.16↑8.78 | 13.87↑2.25 | 29.29↓2.40 | 62.30↑2.10 | 47.51↑4.39 |
| | MetaGPT-M | 69.40↑12.68 | 62.37↑6.99 | 14.45↑2.83 | 32.34↑0.65 | 60.20↑0.00 | 47.75↑4.63 |
| | ChatDev-M | 46.27↓10.45 | 53.35↓2.03 | 10.75↓0.87 | 22.45↓9.24 | 58.33↓1.87 | 38.23↓4.89 |
| | MacNet-M | 53.44↓3.28 | 54.32↓1.06 | 12.11↑0.49 | 30.12↓1.57 | 61.10↑0.90 | 42.22↓0.90 |
| | **G-Memory (Ours)** | **70.90↑14.18** | **65.64↑10.26** | **18.95↑7.33** | **34.69↑3.00** | **64.22↑4.02** | **50.88↑7.76** |
| **MacNet** (ICLR 2025) | No-memory | 51.49↑0.00 | 57.53↑0.00 | 12.18↑0.00 | 28.57↑0.00 | 60.29↑0.00 | 42.01↑0.00 |
| | Voyager | 61.94↑10.45 | 64.53↑7.00 | 14.06↑1.88 | 32.65↑4.08 | 62.54↑2.25 | 47.14↑5.13 |
| | MemoryBank | 50.00↓1.49 | 60.15↑2.62 | 8.64↓3.54 | 33.67↑5.10 | 61.22↑0.93 | 42.74↑0.73 |
| | Generative | 62.69↑11.20 | 65.49↑7.96 | 7.92↓4.26 | 29.59↑1.02 | 63.27↑2.98 | 45.79↑3.78 |
| | MetaGPT-M | 63.70↑12.21 | 65.27↑7.74 | 16.03↑3.85 | 31.00↑2.43 | 59.33↓0.96 | 47.07↑5.06 |
| | ChatDev-M | 49.25↓2.24 | 56.58↓0.95 | 13.51↑1.33 | 29.00↑0.43 | 59.18↓1.11 | 41.50↓0.51 |
| | MacNet-M | 53.44↑1.95 | 56.14↓1.39 | 13.59↑1.41 | 27.89↓0.68 | 59.20↓1.09 | 42.05↑0.04 |
| | **G-Memory (Ours)** | **67.16↑15.67** | **68.11↑10.58** | **24.33↑12.15** | **35.69↑7.12** | **64.44↑4.15** | **51.95↑9.94** |

### 5.2 Main Results (RQ1) / 主要结果

> Tables 3, 4 and 1 comprehensively report the performance of different memory architectures across three LLM backbones and three MAS frameworks. We summarize the key observations as follows:

表 3、表 4 与表 1 全面报告了不同记忆架构在三个 LLM 骨干与三个 MAS 框架下的表现。关键观察如下：

> **Takeaway ➊:** G-Memory consistently improves performance across all task domains and MAS frameworks. As shown in Table 3, when integrated with AutoGen and MacNet (powered by Qwen-2.5-7b), G-Memory surpasses the best-performing single-/multi-agent memory baselines by an average of $6.8\%$ and $5.5\%$, respectively. With the more capable Qwen-2.5-14b, the improvement is even more pronounced: in Table 4, G-Memory boosts MacNet's performance on ALFWorld from $58.21\%$ to $79.10\%$, achieving a substantial $20.89\%$ gain.

**结论 ➊：G-Memory 在所有任务领域与 MAS 框架上一贯提升性能。** 如表 3，与 AutoGen、MacNet（Qwen-2.5-7b 驱动）集成时，G-Memory 平均超过最佳单/多智能体记忆基线 $6.8\%$ 与 $5.5\%$。在更强的 Qwen-2.5-14b 上提升更明显：表 4 中 G-Memory 把 MacNet 在 ALFWorld 上的表现从 $58.21\%$ 提到 $79.10\%$，增益达 $20.89\%$。

> **Takeaway ➋:** Multi-agent systems demand specialized memory designs. A thorough examination of existing baselines reveals a surprising insight: most memory mechanisms fail to consistently benefit MAS settings. In Table 3, baselines such as Voyager and MemoryBank degrade AutoGen's performance on PDDL by as much as $4.17\%$ and $1.34\%$, respectively. We attribute this to the inability of these methods to provide agent role-specific memory support, which is essential in the PDDL strategic game tasks, where effective division of labor is critical to success. Even MAS-oriented designs, such as ChatDev-M, result in a $2.32\%$ performance drop when applied to MacNet+SciWorld. We attribute this to ChatDev-M's narrow memory scope—storing only the execution results of past queries, which provides limited utility in embodied action environments.

**结论 ➋：多智能体系统需要专门的记忆设计。** 细致检视现有基线会发现一个令人意外的现象：多数记忆机制在 MAS 设置下并不能稳定带来收益。表 3 中，Voyager 与 MemoryBank 等基线在 PDDL 上分别使 AutoGen 性能下降多达 $4.17\%$ 与 $1.34\%$。我们将其归因于这些方法无法提供**角色特定**的记忆支持——而在 PDDL 策略博弈任务中，有效的分工是成功的关键。即便是面向 MAS 的设计（如 ChatDev-M），用在 MacNet+SciWorld 上也导致 $2.32\%$ 的性能下降；我们归因于 ChatDev-M 的记忆范围过窄——只存过往查询的执行结果，在具身动作环境中效用有限。

> These findings highlight the necessity of G-Memory's core characteristics: role-specific memory cues, abstracted high-level insights, and trajectory condensation—all of which are critical for effective memory in MAS.

这些发现凸显了 G-Memory 核心特性的必要性：**角色特定的记忆提示、抽象的高层洞见、轨迹浓缩**——三者对于 MAS 中的有效记忆都至关重要。

### 5.3 Cost Analysis (RQ2) / 成本分析

> To evaluate the efficiency of G-Memory in terms of token consumption, we visualize the performance versus token cost trade-off across various settings, as shown in Figures 3 and 7. Our findings are:

为评估 G-Memory 在 token 消耗上的效率，我们在多种设置下可视化"性能 vs. token 成本"的权衡（图 3 与图 7）。发现如下：

> **Takeaway ➌:** G-Memory achieves high-performing collective memory without excessive token consumption. As depicted in Figure 3, G-Memory consistently delivers the highest performance improvement ($10.32\%\uparrow$ over no-memory setting on PDDL+AutoGen) while maintaining a modest increase in token consumption (only $1.4\times 10^{6}$). In contrast, MetaGPT-M incurred an additional $2.2\times 10^{6}$ tokens for a mere $4.07\%$ gain. This clearly demonstrates the token-efficiency of G-Memory.

**结论 ➌：G-Memory 在不过度消耗 token 的前提下实现了高性能的集体记忆。** 如图 3，G-Memory 一贯给最高性能提升（PDDL+AutoGen 上相对无记忆设置提升 $10.32\%$），而 token 增量有限（仅 $1.4\times10^{6}$）。相反，MetaGPT-M 多花 $2.2\times10^{6}$ token 却只换来 $4.07\%$ 的增益。这清楚展示了 G-Memory 的 token 效率。

> ［图 3］G-Memory 的成本分析：展示与不同记忆架构组合时的性能 vs. 系统总 token 成本。

> **Table 2: Ablation study on two variants of G-Memory.**（Insi. = 仅提供高层洞见；Inter. = 仅提供细粒度交互；✔ 表示启用。）

**表 2：G-Memory 两个变体的消融研究**

| MAS | Inter. | Insi. | PDDL | FEVER |
|---|---|---|---|---|
| AutoGen | ✔ | ○ | 54.46 | 63.27 |
| AutoGen | ○ | ✔ | 50.00 | 68.77 |
| AutoGen | ✔ | ✔ | **55.24** | **71.43** |
| DyLAN | ✔ | ○ | 48.75 | 61.39 |
| DyLAN | ○ | ✔ | 46.69 | 64.31 |
| DyLAN | ✔ | ✔ | **51.12** | **66.66** |

### 5.4 Framework Analysis (RQ3) / 框架分析

> ［图 4］(a) 式 5 中跳数扩展（hop expansion）的敏感度分析；(b) 式 4 中被选查询数量 $k$ 的敏感度分析；(c) G-Memory 的两个变体：只提供高层洞见（式 6 的 $\mathcal{I}^{\mathcal{S}}$）或只提供细粒度交互（式 7 的核心轨迹）。本节实验均在 Qwen-2.5-14b 上完成。
> Figure 4: (a) Sensitivity analysis of the hop expansion in Equation 5; (b) Sensitivity analysis of the number of selected queries $k$ in Equation 4; (c) We study two variants of G-Memory...

> **Sensitivity Analysis.** Regarding the hop expansion, as shown in Figure 4(a), 1-hop expansion consistently yields the best or near-best performance across tasks, with peak accuracies of $85.82\%$ (ALFWorld), $55.24\%$ (PDDL) in AutoGen. In contrast, 2-hop and 3-hop settings often degrade performance, e.g., PDDL drops to $49.79\%$ (2-hop). This suggests that excessive hop expansion may introduce irrelevant insights during memory upward traversal, impairing task-specific reasoning. Similarly, Figure 4(b) shows that the optimal $k$ is among $\{1,2\}$. Larger $k$ values (e.g., $k{=}5$) can significantly degrade the system performance, e.g., $7.71\%\downarrow$ on ALFWorld+AutoGen and $2.5\%\downarrow$ on FEVER+DyLAN, indicating that retrieving more queries may introduce task-irrelevant noise. Collectively, we employ 1-hop expansion and $k\in\{1,2\}$ throughout the experiments.

**敏感度分析。** 关于跳数扩展，如图 4(a)，**1 跳扩展**在各任务上一贯给出最佳或接近最佳的性能，AutoGen 下峰值准确率为 ALFWorld $85.82\%$、PDDL $55.24\%$。相反，2 跳与 3 跳设置常常降低性能，例如 PDDL 降到 $49.79\%$（2 跳）。这说明过度跳数扩展会在记忆向上遍历时引入无关洞见，损害任务特定推理。类似地，图 4(b) 显示最优 $k$ 在 $\{1,2\}$ 之间；更大的 $k$（如 $k{=}5$）会显著降低系统性能，例如 ALFWorld+AutoGen 下降 $7.71\%$、FEVER+DyLAN 下降 $2.5\%$，表明检索更多查询可能引入与任务无关的噪声。综合起来，我们在全部实验中使用 1 跳扩展与 $k\in\{1,2\}$。

> **Ablation Study.** Table 2 presents an ablation of G-Memory by isolating the impact of the high-level insight module ($\mathcal{I}^{\mathcal{S}}$ in Equation 6) and fine-grained interactions ($\{\hat{\mathcal{G}}^{Q_i}_{\mathsf{inter}}\}_{i=1}^{|M|}$ in Equation 7). As shown, removing either part leads to a consistent performance drop. When only fine-grained interactions are enabled, the average scores drop by $4.47\%\downarrow$ for AutoGen and $3.82\%\downarrow$ for DyLAN compared to the full method. Conversely, enabling only insights leads to smaller drops of $3.95\%$ and $3.39\%$. This indicates that while both components are contributive, interactions offer a slightly greater impact, likely due to their preserving more fine-grained, dialogue-level contextual grounding.

**消融研究。** 表 2 通过分别隔离高层洞见模块（式 6 的 $\mathcal{I}^{\mathcal{S}}$）与细粒度交互（式 7 的 $\{\hat{\mathcal{G}}^{Q_i}_{\mathsf{inter}}\}_{i=1}^{|M|}$）来消融 G-Memory。结果显示，移除任一部分都会导致一致的性能下降。仅启用细粒度交互时，相对完整方法，AutoGen 平均分下降 $4.47\%$、DyLAN 下降 $3.82\%$；反之，仅启用洞见时降幅较小，分别为 $3.95\%$ 与 $3.39\%$。这表明两个组件都有贡献，但交互的影响略大，可能因为其保留了更细粒度、对话级的上下文依据。

### 5.5 Case Study / 案例研究

> ［图 5］G-Memory 的案例研究：在不同任务上，它给出的具体记忆提示（检索到的相似历史查询 + 关键协作轨迹片段 + 高层洞见）。
> Figure 5: Case study of G-Memory.

> Figure 5 illustrates concrete memory cues provided by G-Memory across diverse tasks. For example, in the ALFWorld+AutoGen setting, given the task query "put a clean cloth in countertop", G-Memory successfully retrieves a highly analogous historical query, "put a clean egg in microwave"—both requiring the object to be in a **clean** state. Alongside this, G-Memory surfaces a critical trajectory segment where the solver agent attempts to place the egg in the microwave before cleaning, prompting the ground agent to intervene. This collaborative trajectory offers actionable guidance for the current task.

图 5 展示了 G-Memory 在多种任务中提供的具体记忆提示。例如在 ALFWorld+AutoGen 设置中，给定任务查询 "put a clean cloth in countertop"（把干净抹布放到台面上），G-Memory 成功检索到高度类似的历史查询 "put a clean egg in microwave"（把干净鸡蛋放进微波炉）——两者都要求物体处于 **clean**（干净）状态。同时，G-Memory 还浮出一段关键轨迹：求解智能体在清洗之前就试图把鸡蛋放进微波炉，促使地面智能体介入。这段协作轨迹为当前任务提供了可操作的指导。

> Moreover, the high-level insights retrieved by G-Memory prove equally valuable for task execution. In the context of HotpotQA's web search task, G-Memory retrieves an insight warning against "mistakenly referring", which helps prevent agents from incorrectly answering based on similarly named individuals. Overall, G-Memory provides effective multi-level memory support across varied domains, including embodied action, knowledge reasoning, and game environments.

此外，G-Memory 检索到的高层洞见对任务执行同样有价值。在 HotpotQA 的网页搜索任务中，G-Memory 检索到一条警示"mistakenly referring（误指）"的洞见，帮助智能体避免因同名人物而误答。总体而言，G-Memory 在具身动作、知识推理、游戏环境等不同领域都提供了有效的多层次记忆支持。

---

## 6 Conclusion & Limitation / 结论与局限

> In this paper, we conduct a thorough examination of existing memory architectures designed for multi-agent systems (MAS) and identify that their overly simplified designs fundamentally hinder the systems' capacity for self-evolution. To bridge this gap, we propose G-Memory, a hierarchical memory framework that organizes the complex and extended interaction trajectories of MAS into a three-tier graph hierarchy: the insight, query, and interaction graphs.

本文系统审视了为 MAS 设计的现有记忆架构，指出其过度简化的设计从根本上有碍系统的自演化能力。为弥合差距，我们提出 G-Memory：一个分层记忆框架，把 MAS 复杂而冗长的交互轨迹组织为三层图结构——洞见图、查询图、交互图。

> G-Memory provides each agent with customized and hierarchical memory cues, ranging from abstract, generalizable insights to fine-grained, task-critical collaborative segments, and dynamically evolves its knowledge base across episodes. Extensive experiments demonstrate that G-Memory can be seamlessly integrated into state-of-the-art MAS frameworks, significantly enhancing their self-evolution capability, e.g., up to $20.89\%\uparrow$ improvement on embodied action tasks.

G-Memory 为每个智能体提供定制化、分层的记忆提示——从抽象可泛化的洞见到细粒度、任务关键的协作片段——并跨 episode 动态演化其知识库。大量实验表明，G-Memory 能无缝集成进 SOTA MAS 框架，显著增强其自演化能力，例如在具身动作任务上最多提升 $20.89\%$。

> **Limitations:** Although G-Memory has been evaluated across three domains and five benchmarks, further validation on more diverse tasks (e.g., medical QA) would strengthen its soundness, which we leave for future work.

**局限：** 尽管 G-Memory 已在三个领域、五个基准上评估，仍需在更多样任务（如医疗问答）上进一步验证以增强其严谨性，我们将其留作未来工作。

---

## 附录要点（A / C 摘要）

> ［图 7］G-Memory 的成本分析（附录补充版）：与不同记忆架构组合时的性能 vs. 系统总 token 成本。
> Figure 7: Cost analysis of G-Memory. We showcase the performance versus the overall system token cost when combined with different memory architectures.


> 原文附录 A 给出数据集描述（A.1）、基线设置（A.2）、MAS 设置（A.3，含 AutoGen / DyLAN / MacNet 的配置）、以及额外实验结果（B.1 中 Qwen-2.5-7b 对应表 3、Qwen-2.5-14b 对应表 4）。附录 C 给出完整提示词集合，包括：

原文附录中包含的提示词与实现要点（节选转译，完整模板请查 arXiv 原文附录 C）：

1. **洞见蒸馏提示词**：给定任务（Task）、轨迹（Trajectory）、输出（Output）三段，要求 LLM 从一次完整协作轨迹中提炼可泛化的洞见。
2. **成功/失败对照提示词**：同时给出"成功轨迹"与"失败轨迹"，要求提炼"导致成败差异的关键行为"——这正是 warning 类知识的来源。
3. **洞见合并提示词（merge rules prompt）**：给出当前需要合并的若干洞见，要求"巩固并改写为**不超过 {limited_number} 条**精炼洞见"，以控制洞见图规模、避免同义重复。
4. **角色个性化提示词**：给定 Agent's Role、General Insights 与 Trajectory，要求输出"为该角色个性化的洞见"——这是式 8 中 $\Phi(\cdot;\cdot)$ 的具体实现方式，也是"角色特定记忆"得以落地的关键。

> 引用本文时请以 arXiv 原文为准：<https://arxiv.org/abs/2506.07398>。本对照本为人工转写，若与原文冲突，以原文为准。

