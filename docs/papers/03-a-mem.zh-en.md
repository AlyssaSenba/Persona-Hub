# A-Mem 全文（中英对照）

> **A-Mem: Agentic Memory for LLM Agents**
> Wujiang Xu（罗格斯大学）、Zujie Liang（蚂蚁集团）、Kai Mei（罗格斯大学）、Hang Gao（罗格斯大学）、Juntao Tan（Salesforce Research）、Yongfeng Zhang（罗格斯大学）
> arXiv:2502.12110v1｜HTML 版：https://arxiv.org/html/2502.12110v1
> 代码：https://github.com/WujiangXu/AgenticMemory
>
> 本文是作者对照 arXiv HTML 版逐段转写的中英对照本：**引用块（`>`）为英文原文，紧随其后的常规段落为中文译文**。表格数值保持原文；原文插图未内嵌，图注照译并标注 `［图 N］`。参考文献未逐条照录（原文 60+ 条，属常规引用），只保留正文中被点名的关键工作；需要完整书目请查 arXiv 版。

---

## 编者按（不属于论文原文）

A-Mem 要解决的问题不是"怎么存"，而是"怎么组织"。它的出发点是**卡片盒笔记法（Zettelkasten）**：知识不是一堆积压的文档，而是一张张原子卡片（atomic note），卡片之间有链接，链接让知识网络自己长出来。

映射到工程上有三步，非常具体：

1. **建卡（Note Construction）**：每条新记忆不只是一段原文，而是一个结构体 $m_i=\{c_i,t_i,K_i,G_i,X_i,e_i,L_i\}$——原始内容、时间戳、LLM 生成的关键词/标签/上下文描述、稠密向量、以及链接集合。
2. **建链（Link Generation）**：用向量相似度先取 top-$k$ 近邻做候选，再让 LLM 判断"这条新卡与哪些旧卡有实质关联"，写进 $L_i$。
3. **演化（Memory Evolution）**：新记忆写入时会**反向更新邻近旧卡**的上下文描述与标签（式 7），于是旧记忆的含义会随新经历被重新表述。

这三点合起来回答了"为什么不用图数据库"：图数据库的 schema 是预先定义的，而 A-Mem 的关系是**运行时由 LLM 生成**的。代价是每次写入要多次调用 LLM，成本比纯向量检索高；收益是多跳（Multi-Hop）类问题上 F1 提升极其显著（GPT-4o-mini 下 18.41 → 45.85），且检索 token 量只有 LoCoMo/MemGPT 的约 1/7 到 1/14。

对"AI伙伴"这类长期陪伴型应用的启发很直接：这正好对应该项目 `docs/MEMORY.md` 里"提取 → 结构化 → 召回 → 总结 → 遗忘"的管线，A-Mem 提供的是"结构化"和"演化"两步的具体做法；而它的成本问题（每轮写记忆要调多次 LLM）也是本项目选择"批量写 + 收件箱"而非"逐条即时写"的现实理由。

---

## Abstract / 摘要

> While large language model (LLM) agents can effectively use external tools for complex real-world tasks, they require memory systems to leverage historical experiences. Current memory systems enable basic storage and retrieval but lack sophisticated memory organization, despite recent attempts to incorporate graph databases. Moreover, these systems' fixed operations and structures limit their adaptability across diverse tasks. To address this limitation, this paper proposes a novel agentic memory system for LLM agents that can dynamically organize memories in an agentic way.

尽管 LLM 智能体已经能有效使用外部工具完成复杂的真实任务，它们仍需要记忆系统来利用历史经验。现有记忆系统支持基本的存储与检索，却缺乏精细的记忆组织——即便近期有工作尝试引入图数据库。此外，这些系统的固定操作与结构限制了它们跨任务的适应性。为突破这一局限，本文提出一种新的**智能体式记忆系统**（agentic memory），能够以"智能体驱动"的方式动态组织记忆。

> Following the basic principles of the Zettelkasten method, we designed our memory system to create interconnected knowledge networks through dynamic indexing and linking. When a new memory is added, we generate a comprehensive note containing multiple structured attributes, including contextual descriptions, keywords, and tags. The system then analyzes historical memories to identify relevant connections, establishing links where meaningful similarities exist. Additionally, this process enables memory evolution - as new memories are integrated, they can trigger updates to the contextual representations and attributes of existing historical memories, allowing the memory network to continuously refine its understanding.

遵循卡片盒笔记法的基本原则，我们把记忆系统设计为通过**动态索引与链接**构建互联的知识网络。新增一条记忆时，我们生成一张包含多个结构化属性的完整卡片——上下文描述、关键词、标签等。随后系统分析历史记忆，识别相关连接，在存在有意义相似性的地方建立链接。进一步地，这一过程支持**记忆演化**：新记忆被整合时，可触发对既有历史记忆的上下文表示与属性的更新，使记忆网络不断精化其理解。

> Our approach combines the structured organization principles of Zettelkasten with the flexibility of agent-driven decision making, allowing for more adaptive and context-aware memory management.

我们的方法把 Zettelkasten 的结构化组织原则与"智能体驱动决策"的灵活性结合起来，实现更具自适应性与上下文感知的记忆管理。

> Empirical experiments on six foundation models show superior improvement against existing SOTA baselines. The source code is available at https://github.com/WujiangXu/AgenticMemory.

在六个基座模型上的实证实验显示，相对现有 SOTA 基线有优越的提升。源码见 https://github.com/WujiangXu/AgenticMemory。

---

## 1 Introduction / 引言

> Large Language Model (LLM) agents have demonstrated remarkable capabilities in various tasks, with recent advances enabling them to interact with environments, execute tasks, and make decisions autonomously. They integrate LLMs with external tools and delicate workflows to improve reasoning and planning abilities. Though LLM agent has strong reasoning performance, it still needs a memory system to provide long-term interaction ability with the external environment.

LLM 智能体已在各类任务上展现出众能力；近期进展使其能与环境交互、执行任务、自主决策。它们把 LLM 与外部工具、精细的工作流结合，以提升推理与规划能力。尽管 LLM 智能体的推理表现很强，它仍需要一个记忆系统来支撑与外部环境的**长期交互**。

> ［图 1］(a) 传统记忆系统；(b) 我们提出的智能体式记忆。传统记忆系统要求在 workflow 中预先规定记忆访问模式，限制了它们对多样场景的适应性；相比之下，A-Mem 通过支持动态记忆操作增强了 LLM 智能体的灵活性。
> Figure 1: Traditional memory systems require predefined memory access patterns specified in the workflow, limiting their adaptability to diverse scenarios. Contrastly, our A-Mem enhances the flexibility of LLM agents by enabling dynamic memory operations.

> Existing memory systems for LLM agents provide basic memory storage functionality. These systems require agent developers to predefine memory storage structures, specify storage points within the workflow, and establish retrieval timing.

面向 LLM 智能体的现有记忆系统只提供基本的记忆存储功能：要求智能体开发者预定义记忆存储结构、在工作流中指定写入点、并确立检索时机。

> Meanwhile, to improve structured memory organization, Mem0, following the principles of RAG, incorporates graph databases for storage and retrieval processes. While graph databases provide structured organization for memory systems, their reliance on predefined schemas and relationships fundamentally limits their adaptability. This limitation manifests clearly in practical scenarios - when an agent learns a novel mathematical solution, current systems can only categorize and link this information within their preset framework, unable to forge innovative connections or develop new organizational patterns as knowledge evolves. Such rigid structures, coupled with fixed agent workflows, severely restrict these systems' ability to generalize across new environments and maintain effectiveness in long-term interactions. The challenge becomes increasingly critical as LLM agents tackle more complex, open-ended tasks, where flexible knowledge organization and continuous adaptation are essential. Therefore, how to design a flexible and universal memory system that supports LLM agents' long-term interactions remains a crucial challenge.

同时，为改善结构化记忆组织，Mem0 依循 RAG 原则，把图数据库引入存储与检索流程。图数据库确实为记忆系统提供了结构化组织，但它们对**预定义 schema 与关系**的依赖从根本上限定了适应性。这一局限在真实场景中表现得很清楚：当智能体学到一种新奇的数学解法时，现有系统只能在预设框架内对它分类、连边，无法随知识演进出新奇的连接或新的组织模式。这种刚性结构叠加固定的智能体工作流，严重限制了系统在新环境中的泛化能力与长期交互中的有效性。随着 LLM 智能体处理更复杂、更开放的任务——此时灵活的知识组织与持续适应是必需的——这一挑战愈发关键。因此，**如何设计一个灵活、通用的记忆系统来支撑 LLM 智能体的长期交互，仍是一个关键挑战**。

> In this paper, we introduce a novel agentic memory system, named as A-Mem, for LLM agents that enables dynamic memory structuring without relying on static, predetermined memory operations. Our approach draws inspiration from the Zettelkasten method, a sophisticated knowledge management system that creates interconnected information networks through atomic notes and flexible linking mechanisms.

本文提出一种新的智能体式记忆系统 **A-Mem**，使 LLM 智能体能在不依赖静态、预定记忆操作的前提下动态组织记忆。我们的方法受**卡片盒笔记法（Zettelkasten）** 启发——这是一套精巧的知识管理系统，通过原子笔记与灵活链接机制构建互联的信息网络。

> Our system introduces an agentic memory architecture that enables autonomous and flexible memory management for LLM agents. For each new memory, we construct comprehensive notes, which integrates multiple representations: structured textual attributes including several attributes and embedding vectors for similarity matching.

我们的系统引入一种智能体式记忆架构，为 LLM 智能体提供自主、灵活的记忆管理。对每条新记忆，我们构建完整的卡片，融合多种表示：结构化的文本属性，以及用于相似度匹配的嵌入向量。

> Then A-Mem analyzes the historical memory repository to establish meaningful connections based on semantic similarities and shared attributes. This integration process not only creates new links but also enables dynamic evolution when new memories are incorporated, they can trigger updates to the contextual representations of existing memories, allowing the entire memories to continuously refine and deepen its understanding over time.

随后 A-Mem 分析历史记忆库，基于语义相似性与共享属性建立有意义的连接。这一整合过程不仅产生新链接，还在新记忆被纳入时触发动态演化：它们可触发对既有记忆上下文表示的更新，使整个记忆体系随时间不断精化、加深理解。

> The contributions are summarized as:

贡献概括如下：

> - We present A-Mem, an agentic memory system for LLM agents that enables autonomous generation of contextual descriptions, dynamic establishment of memory connections, and intelligent evolution of existing memories based on new experiences. This system equips LLM agents with long-term interaction capabilities without requiring predetermined memory operations.

- 提出 A-Mem：一种面向 LLM 智能体的智能体式记忆系统，支持自主生成上下文描述、动态建立记忆连接、以及基于新经验对既有记忆做智能演化。它让 LLM 智能体具备长期交互能力，而无需预先规定记忆操作。

> - We design an agentic memory update mechanism where new memories automatically trigger two key operations: (1) Link Generation - automatically establishing connections between memories by identifying shared attributes and similar contextual descriptions, and (2) Memory Evolution - enabling existing memories to dynamically evolve as new experiences are analyzed, leading to the emergence of higher-order patterns and attributes.

- 设计智能体式记忆更新机制：新记忆自动触发两项关键操作——(1) **链接生成**：通过识别共享属性与相似上下文描述，自动在记忆之间建立连接；(2) **记忆演化**：在分析新经验时让既有记忆动态演化，从而涌现出更高阶的模式与属性。

> - We conduct comprehensive evaluations of our system using a long-term conversational dataset, comparing performance across six foundation models using six distinct evaluation metrics, demonstrating significant improvements. Moreover, we provide T-SNE visualizations to illustrate the structured organization of our agentic memory system.

- 使用长期对话数据集对我们的系统做全面评测，在六个基座模型、六项评测指标上比较性能，展示出显著提升。此外给出 T-SNE 可视化，以展示该智能体式记忆系统的结构化组织效果。

---

## 2 Related Work / 相关工作

### 2.1 Memory for LLM Agents / 面向 LLM 智能体的记忆

> Prior works on LLM agent memory systems have explored various mechanisms for memory management and utilization. Some approaches complete interaction storage, which maintains comprehensive historical records through dense retrieval models or read-write memory structures. Moreover, MemGPT leverages cache-like architectures to prioritize recent information. Similarly, SCM proposes a Self-Controlled Memory framework that enhances LLMs' capability to maintain long-term memory through a memory stream and controller mechanism.

先前关于 LLM 智能体记忆系统的工作探索了多种记忆管理与利用机制。有些方法做**完整交互存储**：通过稠密检索模型或读写式记忆结构维护全面的历史记录。MemGPT 则利用类缓存的架构，优先保留近期信息。类似地，SCM 提出自控记忆（Self-Controlled Memory）框架，通过记忆流与控制器机制增强 LLM 维持长期记忆的能力。

> However, these approaches face significant limitations in handling diverse real-world tasks. While they can provide basic memory functionality, their operations are typically constrained by predefined structures and fixed workflows. These constraints stem from their reliance on rigid operational patterns, particularly in memory writing and retrieval processes. Such inflexibility leads to poor generalization in new environments and limited effectiveness in long-term interactions. Therefore, designing a flexible and universal memory system that supports agents' long-term interactions remains a crucial challenge.

然而这些方法在处理多样的真实任务时存在明显局限。它们虽能提供基本记忆功能，操作却通常受制于预定义结构与固定工作流——根源在于对刚性操作模式（尤其在记忆写入与检索过程中）的依赖。这种不灵活导致在新环境中泛化差、长期交互中的有效性有限。因此，设计一种灵活、通用、能支撑智能体长期交互的记忆系统仍是一个关键挑战。

### 2.2 Retrieval-Augmented Generation / 检索增强生成

> Retrieval-Augmented Generation (RAG) has emerged as a powerful approach to enhance LLMs by incorporating external knowledge sources. The standard RAG process involves indexing documents into chunks, retrieving relevant chunks based on semantic similarity, and augmenting the LLM's prompt with this retrieved context for generation. Advanced RAG systems have evolved to include sophisticated pre-retrieval and post-retrieval optimizations.

检索增强生成（RAG）已成为通过引入外部知识源来增强 LLM 的强有力方法。标准 RAG 流程是：把文档索引成块（chunk），按语义相似度检索相关块，再用检索到的上下文增强 LLM 提示以完成生成。进阶 RAG 系统已演化出复杂的前检索与后检索优化。

> Building upon these foundations, recent researches has introduced agentic RAG systems that demonstrate more autonomous and adaptive behaviors in the retrieval process. These systems can dynamically determine when and what to retrieve, generate hypothetical responses to guide retrieval, and iteratively refine their search strategies based on intermediate results.

在这些基础之上，近期研究提出了**智能体式 RAG** 系统，在检索过程中表现出更自主、更自适应的行为：能动态决定何时检索、检索什么；生成假设性回答以引导检索；并依据中间结果迭代精炼检索策略。

> However, while agentic RAG approaches demonstrate agency in the retrieval phase by autonomously deciding when and what to retrieve, our agentic memory system exhibits agency at a more fundamental level through the autonomous evolution of its memory structure. Inspired by the Zettelkasten method, our system allows memories to actively generate their own contextual descriptions, form meaningful connections with related memories, and evolve both their content and relationships as new experiences emerge. This fundamental distinction in agency between retrieval versus storage and evolution distinguishes our approach from agentic RAG systems, which maintain static knowledge bases despite their sophisticated retrieval mechanisms.

然而，智能体式 RAG 的"能动性"体现在**检索阶段**——自主决定何时检索、检索什么；我们的智能体式记忆系统则在更基础的层面体现能动性——**记忆结构自身的自主演化**。受卡片盒笔记法启发，我们的系统让记忆主动生成自己的上下文描述、与相关记忆形成有意义的连接、并随新经验的出现在内容与关系两个层面演化。这种"能动性位于检索 vs. 位于存储与演化"的根本区别，把我们的方法与智能体式 RAG 区分开来：后者尽管检索机制精巧，其知识库仍是静态的。

---

## 3 Methodology / 方法

> Our proposed agentic memory system draws inspiration from the Zettelkasten method, implementing a dynamic and self-evolving memory system that enables LLM agents to maintain long-term memory without predetermined operations. The system's design emphasizes atomic note-taking, flexible linking mechanisms, and continuous evolution of knowledge structures.

我们提出的智能体式记忆系统受卡片盒笔记法启发，实现了一套动态、自我演化的记忆系统，使 LLM 智能体无需预定操作即可维持长期记忆。系统设计强调原子化笔记、灵活的链接机制，以及知识结构的持续演化。

> ［图 2］A-Mem 的架构在记忆存储上包含三个不可分割的部分。在**卡片构建**中，系统处理新的交互记忆，并将其存为带多个属性的卡片。**链接生成**过程先检索最相关的历史记忆，再决定是否在它们之间建立连接。"盒子（box）"这一概念描述的是：相关记忆通过相似的上下文描述互相连接，类比于卡片盒笔记法；但我们的方法允许单条记忆同时存在于多个不同的盒子中。在**记忆检索**阶段，系统把 query 解析成若干关键词，并用这些关键词在记忆网络中搜索。
> Figure 2: Our A-Mem architecture comprises three integral parts in memory storage...

### 3.1 Note Construction / 卡片构建

> Building upon the Zettelkasten method's principles of atomic note-taking and flexible organization, we introduce an LLM-driven approach to memory note construction. When an agent interacts with its environment, we construct structured memory notes that capture both explicit information and LLM-generated contextual understanding. Each memory note $m_i$ in our collection $\mathcal{M}=\{m_1,m_2,...,m_N\}$ is represented as:

在卡片盒笔记法的"原子化笔记 + 灵活组织"原则之上，我们引入 LLM 驱动的记忆卡片构建方法。智能体与环境交互时，我们构建结构化的记忆卡片，同时捕获显式信息与 LLM 生成的上下文理解。集合 $\mathcal{M}=\{m_1,m_2,...,m_N\}$ 中的每张记忆卡片 $m_i$ 表示为：

$$m_i=\{c_i,\ t_i,\ K_i,\ G_i,\ X_i,\ e_i,\ L_i\} \tag{1}$$

> where $c_i$ represents the original interaction content, $t_i$ is the timestamp of the interaction, $K_i$ denotes LLM-generated keywords that capture key concepts, $G_i$ contains LLM-generated tags for categorization, $X_i$ represents the LLM-generated contextual description that provides rich semantic understanding, and $L_i$ maintains the set of linked memories that share semantic relationships.

其中 $c_i$ 为原始交互内容；$t_i$ 为交互时间戳；$K_i$ 为 LLM 生成的关键词，捕获核心概念；$G_i$ 为 LLM 生成的分类标签；$X_i$ 为 LLM 生成的上下文描述，提供丰富的语义理解；$e_i$ 为嵌入向量；$L_i$ 维护具有语义关联的链接记忆集合。

> To enrich each memory note with meaningful context beyond its basic content and timestamp, we leverage an LLM to analyze the interaction and generate these semantic components. The note construction process involves prompting the LLM with carefully designed templates $P_{s1}$:

为使每张卡片在基本内容与时间戳之外还带有有意义的上下文，我们用 LLM 分析该交互并生成这些语义组件。卡片构建过程用精心设计的模板 $P_{s1}$ 提示 LLM：

$$K_i,\ G_i,\ X_i \leftarrow \text{LLM}(c_i \,\|\, t_i \,\|\, P_{s1}) \tag{2}$$

> Following the Zettelkasten principle of atomicity, each note captures a single, self-contained unit of knowledge. To enable efficient retrieval and linking, we compute a dense vector representation via a text encoder that encapsulates all textual components of the note:

遵循卡片盒笔记法的**原子性**原则，每张卡片捕获一个单一、自足的知识单元。为支持高效检索与链接，我们用文本编码器计算稠密向量表示，封装卡片的全部文本组件：

$$e_i = f_{\text{enc}}\big[\ \text{concat}(c_i, K_i, G_i, X_i)\ \big] \tag{3}$$

> By using LLMs to generate enriched components, we enable autonomous extraction of implicit knowledge from raw interactions. The multi-faceted note structure ($K_i$, $G_i$, $X_i$) creates rich representations that capture different aspects of the memory, facilitating nuanced organization and retrieval. Additionally, the combination of LLM-generated semantic components with dense vector representations provides both human-interpretable context and computationally efficient similarity matching.

借助 LLM 生成这些增强组件，我们实现了从原始交互中**自主抽取隐含知识**。多方面的卡片结构（$K_i$、$G_i$、$X_i$）形成丰富表示，捕获记忆的不同侧面，便于细腻的组织与检索。此外，LLM 生成的语义组件与稠密向量表示相结合，既提供人类可解读的上下文，又提供计算高效的相似度匹配。

### 3.2 Link Generation / 链接生成

> Our system implements an autonomous link generation mechanism that enables new memory notes to form meaningful connections without predefined rules. When the constructed memory note $m_n$ is added to the system, we first leverage its semantic embedding for similarity-based retrieval. For each existing memory note $m_j\in\mathcal{M}$, we compute a similarity score:

我们的系统实现自主链接生成机制，使新卡片能在没有预定义规则的情况下形成有意义的连接。当新构建的卡片 $m_n$ 加入系统时，我们先利用其语义嵌入做基于相似度的检索。对每张已有卡片 $m_j\in\mathcal{M}$，计算相似度分数：

$$s_{n,j}=\frac{e_n\cdot e_j}{|e_n|\,|e_j|} \tag{4}$$

> The system then identifies the top-$k$ most relevant memories:

系统随后识别最相关的 top-$k$ 条记忆：

$$\mathcal{M}_{\text{near}}^{n}=\{m_j\ |\ \text{rank}(s_{n,j})\le k,\ m_j\in\mathcal{M}\} \tag{5}$$

> Based on these candidate nearest memories, we prompt the LLM to analyze potential connections based on their potential common attributes. Formally, the link set of memory $m_n$ update like:

在这些最近邻候选基础上，我们提示 LLM 依据潜在共同属性分析可能的连接。形式上，记忆 $m_n$ 的链接集合更新为：

$$L_i \leftarrow \text{LLM}(m_n \,\|\, \mathcal{M}_{\text{near}}^{n} \,\|\, P_{s2}) \tag{6}$$

> Each generated link $l_i$ is structured as: $L_i=\{m_i,...,m_k\}$.

每条生成的链接 $l_i$ 结构为 $L_i=\{m_i,\ldots,m_k\}$。

> By using embedding-based retrieval as an initial filter, we enable efficient scalability while maintaining semantic relevance. A-Mem can quickly identify potential connections even in large memory collections without exhaustive comparison. More importantly, the LLM-driven analysis allows for nuanced understanding of relationships that goes beyond simple similarity metrics. The language model can identify subtle patterns, causal relationships, and conceptual connections that might not be apparent from embedding similarity alone. We implements the Zettelkasten principle of flexible linking while leveraging modern language models. The resulting network emerges organically from memory content and context, enabling natural knowledge organization.

以基于嵌入的检索作为初筛，我们在保持语义相关性的同时获得良好的可扩展性：即使记忆库很大，A-Mem 也能在不做穷举比较的情况下快速识别潜在连接。更重要的是，LLM 驱动的分析能给出超越简单相似度度量的细腻关系理解——语言模型可以识别仅凭嵌入相似度难以显现的微妙模式、因果关系与概念连接。我们借助现代语言模型实现了卡片盒笔记法的"灵活链接"原则。由此形成的网络从记忆内容与语境中**有机涌现**，实现自然的知识组织。

### 3.3 Memory Evolution / 记忆演化

> After creating links for the new memory, A-Mem evolves the retrieved memories based on their textual information and relationships with the new memory. For each memory $m_j$ in the nearest neighbor set $\mathcal{M}_{\text{near}}^{n}$, the system determines whether to update its context, keywords, and tags. This evolution process can be formally expressed as:

为新记忆建立链接之后，A-Mem 依据被检索记忆的文本信息及其与新记忆的关系对它们做演化。对最近邻集合 $\mathcal{M}_{\text{near}}^{n}$ 中的每张记忆 $m_j$，系统判断是否更新其上下文、关键词与标签。该演化过程可形式化为：

$$m_j^{*}\leftarrow \text{LLM}\big(m_n \,\|\, \mathcal{M}_{\text{near}}^{n}\setminus m_j \,\|\, m_j \,\|\, P_{s3}\big) \tag{7}$$

> The evolved memory $m_j^{*}$ then replaces the original memory $m_j$ in the memory set $\mathcal{M}$. This evolutionary approach enables continuous updates and new connections, mimicking human learning processes. As the system processes more memories over time, it develops increasingly sophisticated knowledge structures, discovering higher-order patterns and concepts across multiple memories. This creates a foundation for autonomous memory learning where knowledge organization becomes progressively richer through the ongoing interaction between new experiences and existing memories.

演化后的记忆 $m_j^{*}$ 随后在记忆集合 $\mathcal{M}$ 中替换原记忆 $m_j$。这种演化式做法支持持续更新与新连接，模拟人类的学习过程。随着系统随时间处理更多记忆，它会发展出日益精巧的知识结构，在多个记忆之间发现更高阶的模式与概念。这为**自主记忆学习**奠定了基础：在新经验与既有记忆的持续互动中，知识组织逐步丰富。

### 3.4 Retrieve Relative Memory / 检索相关记忆

> In each interaction, our A-Mem performs context-aware memory retrieval to provide the agent with relevant historical information. Given a query text $q$ from the current interaction, we first compute its dense vector representation using the same text encoder used for memory notes:

在每次交互中，A-Mem 执行上下文感知的记忆检索，为智能体提供相关的历史信息。给定当前交互的查询文本 $q$，先用与记忆卡片相同的文本编码器计算其稠密向量：

$$e_q = f_{\text{enc}}(q) \tag{8}$$

> The system then computes similarity scores between the query embedding and all existing memory notes in $\mathcal{M}$ using cosine similarity:

随后用余弦相似度计算查询嵌入与 $\mathcal{M}$ 中所有记忆卡片的相似度分数：

$$s_{q,i}=\frac{e_q\cdot e_i}{|e_q|\,|e_i|},\quad \text{where } e_i\in m_i,\ \forall m_i\in\mathcal{M} \tag{9}$$

> Then we retrieve the k most relevant memories from the historical memory storage to construct a contextually appropriate prompt.

然后从历史记忆存储中取回最相关的 $k$ 条记忆，用于构建上下文合适的提示：

$$\mathcal{M}_{\text{retrieved}}=\{m_i\ |\ \text{rank}(s_{q,i})\le k,\ m_i\in\mathcal{M}\} \tag{10}$$

> These retrieved memories provide relevant historical context that helps the agent better understand and respond to the current interaction. The retrieved context enriches the agent's reasoning process by connecting the current interaction with related past experiences and knowledge stored in the memory system.

这些检索到的记忆提供相关的历史上下文，帮助智能体更好地理解并回应当前交互。检索到的上下文把当前交互与记忆中相关的过往经验、知识连接起来，从而丰富智能体的推理过程。

---

## 4 Experiment / 实验

### 4.1 Dataset and Evaluation / 数据集与评测

> To evaluate the effectiveness of instruction-aware recommendation in long-term conversations, we utilize the LoCoMo dataset, which contains significantly longer dialogues compared to existing conversational datasets. While previous datasets contain dialogues with around 1K tokens over 4-5 sessions, LoCoMo features much longer conversations averaging 9K tokens spanning up to 35 sessions, making it particularly suitable for evaluating models' ability to handle long-range dependencies and maintain consistency over extended conversations.

为评估长期对话中的效果，我们使用 **LoCoMo** 数据集——相比如今的对话数据集，它的对话长得多。此前数据集多为 4–5 个 session、约 1K token；LoCoMo 平均 9K token、最长跨 35 个 session，因此特别适合评估模型处理**长程依赖**、在长对话中保持一致性的能力。

> The LoCoMo dataset comprises diverse question types designed to comprehensively evaluate different aspects of model understanding: (1) single-hop questions answerable from a single session; (2) multi-hop questions requiring information synthesis across sessions; (3) temporal reasoning questions testing understanding of time-related information; (4) open-domain knowledge questions requiring integration of conversation context with external knowledge; and (5) adversarial questions assessing models' ability to identify unanswerable queries. In total, LoCoMo contains 7,512 question-answer pairs across these categories.

LoCoMo 包含多样的题型，用以全面评估模型理解的不同侧面：(1) **单跳**问题——可由单个 session 回答；(2) **多跳**问题——需要跨 session 综合信息；(3) **时间推理**问题——考察对时间相关信息的理解；(4) **开放域知识**问题——需要把对话上下文与外部知识整合；(5) **对抗性**问题——考察模型识别"不可回答"查询的能力。LoCoMo 在这些类别上共计 7,512 组问答对。

> For evaluation, we employ two primary metrics: the F1 score to assess answer accuracy by balancing precision and recall, and BLEU-1 to evaluate generated response quality by measuring word overlap with ground truth responses. Also, we report the average token length for answering one question. Besides, we report the experiment results with four extra metrics including ROUGE-L, ROUGE-2, METEOR and SBERT Similarity in the Appendix B.2.

评测使用两项主指标：**F1**（通过平衡精确率与召回率来评估答案准确性）与 **BLEU-1**（通过衡量与真值回答的词重叠来评估生成质量）。此外报告回答单个问题所需的平均 token 长度，并在附录 B.2 中报告 ROUGE-L、ROUGE-2、METEOR 与 SBERT 相似度四项补充指标。

### 4.2 Implementation Details / 实现细节

> For all baselines and our proposed method, we maintain consistency by employing identical system prompts as detailed in Appendix C. The deployment of Qwen-1.5B/3B and Llama 3.2 1B/3B models is accomplished through local instantiation using Ollama, with LiteLLM managing structured output generation. For GPT models, we utilize the official structured output API. In our memory retrieval process, we primarily employ $k$=10 for top-$k$ memory selection to maintain computational efficiency, while adjusting this parameter for specific categories to optimize performance. The detailed configurations of $k$ can be found in Appendix B.4. For text embedding, we implement the all-minilm-l6-v2 model across all experiments.

对所有基线与我们的方法，我们使用完全相同的系统提示词（见附录 C）以保持一致。Qwen-1.5B/3B 与 Llama 3.2 1B/3B 通过 Ollama 本地实例化部署，由 LiteLLM 管理结构化输出生成；GPT 系列使用官方结构化输出 API。记忆检索过程主要采用 $k$=10 做 top-$k$ 选择以维持计算效率，并针对特定类别调整该参数以优化性能（$k$ 的详细配置见附录 B.4）。文本嵌入在所有实验中统一使用 `all-minilm-l6-v2`。

> **Table 1: Experimental results on LoCoMo dataset of QA tasks across five categories** (Single Hop, Multi Hop, Temporal, Open Domain, and Adversarial) using different methods. Results are reported in F1 and BLEU-1 (%) scores. The best performance is marked in bold, and our proposed method A-MEM (highlighted in gray) demonstrates competitive performance across six foundation language models.

**表 1：LoCoMo 数据集上五类 QA 任务的实验结果**（单跳、多跳、时间、开放域、对抗性），不同方法对比；数值为 F1 与 BLEU-1（%）。原文以粗体标最佳、以灰底标出 A-MEM。下表按原文数值照录（每类两列，依次为 F1、BLEU-1；末三列为平均排名 F1、平均排名 BLEU-1、回答 token 长度）。

**GPT-4o-mini**

| Method | Single Hop | Multi Hop | Temporal | Open Domain | Adversarial | Rank F1 | Rank BLEU | Tokens |
|---|---|---|---|---|---|---|---|---|
| LoCoMo | 25.02 / 19.75 | 18.41 / 14.77 | 12.04 / 11.16 | 40.36 / 29.05 | 69.23 / 68.75 | 2.4 | 2.4 | 16,910 |
| ReadAgent | 9.15 / 6.48 | 12.60 / 8.87 | 5.31 / 5.12 | 9.67 / 7.66 | 9.81 / 9.02 | 4.2 | 4.2 | 643 |
| MemoryBank | 5.00 / 4.77 | 9.68 / 6.99 | 5.56 / 5.94 | 6.61 / 5.16 | 7.36 / 6.48 | 4.8 | 4.8 | 432 |
| MemGPT | 26.65 / 17.72 | 25.52 / 19.44 | 9.15 / 7.44 | 41.04 / 34.34 | 43.29 / 42.73 | 2.4 | 2.4 | 16,977 |
| **A-Mem** | **27.02 / 20.09** | **45.85 / 36.67** | **12.14 / 12.00** | **44.65 / 37.06** | 50.03 / 49.47 | **1.2** | **1.2** | **2,520** |

**GPT-4o**

| Method | Single Hop | Multi Hop | Temporal | Open Domain | Adversarial | Rank F1 | Rank BLEU | Tokens |
|---|---|---|---|---|---|---|---|---|
| LoCoMo | 28.00 / 18.47 | 9.09 / 5.78 | 16.47 / 14.80 | 61.56 / 54.19 | 52.61 / 51.13 | 2.0 | 2.0 | 16,910 |
| ReadAgent | 14.61 / 9.95 | 4.16 / 3.19 | 8.84 / 8.37 | 12.46 / 10.29 | 6.81 / 6.13 | 4.0 | 4.0 | 805 |
| MemoryBank | 6.49 / 4.69 | 2.47 / 2.43 | 6.43 / 5.30 | 8.28 / 7.10 | 4.42 / 3.67 | 5.0 | 5.0 | 569 |
| MemGPT | 30.36 / 22.83 | 17.29 / 13.18 | 12.24 / 11.87 | 60.16 / 53.35 | 34.96 / 34.25 | 2.4 | 2.4 | 16,987 |
| **A-Mem** | **32.86 / 23.76** | **39.41 / 31.23** | **17.10 / 15.84** | 48.43 / 42.97 | 36.35 / 35.53 | **1.6** | **1.6** | **1,216** |

**Qwen2.5-1.5b**

| Method | Single Hop | Multi Hop | Temporal | Open Domain | Adversarial | Rank F1 | Rank BLEU | Tokens |
|---|---|---|---|---|---|---|---|---|
| LoCoMo | 9.05 / 6.55 | 4.25 / 4.04 | 9.91 / 8.50 | 11.15 / 8.67 | 40.38 / 40.23 | 3.4 | 3.4 | 16,910 |
| ReadAgent | 6.61 / 4.93 | 2.55 / 2.51 | 5.31 / —※ | 12.24 / 10.13 | 7.54 / 5.42 | 4.6 | 4.6 | 752 |
| MemoryBank | 11.14 / 8.25 | 4.46 / 2.87 | 8.05 / 6.21 | 13.42 / 11.01 | 36.76 / 34.00 | 2.6 | 2.6 | 284 |
| MemGPT | 10.44 / 7.61 | 4.21 / 3.89 | 13.42 / 11.64 | 9.56 / 7.34 | 31.51 / 28.90 | 3.4 | 3.4 | 16,953 |
| **A-Mem** | **18.23 / 11.94** | **24.32 / 19.74** | **16.48 / 14.31** | **23.63 / 19.23** | **46.00 / 43.26** | **1.0** | **1.0** | **1,300** |

**Qwen2.5-3b**

| Method | Single Hop | Multi Hop | Temporal | Open Domain | Adversarial | Rank F1 | Rank BLEU | Tokens |
|---|---|---|---|---|---|---|---|---|
| LoCoMo | 4.61 / 4.29 | 3.11 / 2.71 | 4.55 / 5.97 | 7.03 / 5.69 | 16.95 / 14.81 | 3.2 | 3.2 | 16,910 |
| ReadAgent | 2.47 / 1.78 | 3.01 / 3.01 | 5.57 / 5.22 | 3.25 / 2.51 | 15.78 / 14.01 | 4.2 | 4.2 | 776 |
| MemoryBank | 3.60 / 3.39 | 1.72 / 1.97 | 6.63 / 6.58 | 4.11 / 3.32 | 13.07 / 10.30 | 4.2 | 4.2 | 298 |
| MemGPT | 5.07 / 4.31 | 2.94 / 2.95 | 7.10 / 7.04 | 7.26 / 5.52 | 14.47 / 12.39 | 2.4 | 2.4 | 16,961 |
| **A-Mem** | **12.57 / 9.01** | **27.59 / 25.07** | 7.12 / 7.28 | **17.23 / 13.12** | **27.91 / 25.15** | **1.0** | **1.0** | **1,137** |

**Llama 3.2-1b**

| Method | Single Hop | Multi Hop | Temporal | Open Domain | Adversarial | Rank F1 | Rank BLEU | Tokens |
|---|---|---|---|---|---|---|---|---|
| LoCoMo | 11.25 / 9.18 | 7.38 / 6.82 | 11.90 / 10.38 | 12.86 / 10.50 | 51.89 / 48.27 | 3.4 | 3.4 | 16,910 |
| ReadAgent | 5.96 / 5.12 | 1.93 / 2.30 | 12.46 / 11.17 | 7.75 / 6.03 | 44.64 / 40.15 | 4.6 | 4.6 | 665 |
| MemoryBank | 13.18 / 10.03 | 7.61 / 6.27 | 15.78 / 12.94 | 17.30 / 14.03 | 52.61 / 47.53 | 2.0 | 2.0 | 274 |
| MemGPT | 9.19 / 6.96 | 4.02 / 4.79 | 11.14 / 8.24 | 10.16 / 7.68 | 49.75 / 45.11 | 4.0 | 4.0 | 16,950 |
| **A-Mem** | **19.06 / 11.71** | **17.80 / 10.28** | **17.55 / 14.67** | **28.51 / 24.13** | **58.81 / 54.28** | **1.0** | **1.0** | **1,376** |

**Llama 3.2-3b**

| Method | Single Hop | Multi Hop | Temporal | Open Domain | Adversarial | Rank F1 | Rank BLEU | Tokens |
|---|---|---|---|---|---|---|---|---|
| LoCoMo | 6.88 / 5.77 | 4.37 / 4.40 | 10.65 / 9.29 | 8.37 / 6.93 | 30.25 / 28.46 | 2.8 | 2.8 | 16,910 |
| ReadAgent | 2.47 / 1.78 | 3.01 / 3.01 | 5.57 / 5.22 | 3.25 / 2.51 | 15.78 / 14.01 | 4.2 | 4.2 | 461 |
| MemoryBank | 6.19 / 4.47 | 3.49 / 3.13 | 4.07 / 4.57 | 7.61 / 6.03 | 18.65 / 17.05 | 3.2 | 3.2 | 263 |
| MemGPT | 5.32 / 3.99 | 2.68 / 2.72 | 5.64 / 5.54 | 4.32 / 3.51 | 21.45 / 19.37 | 3.8 | 3.8 | 16,956 |
| **A-Mem** | **17.44 / 11.74** | **26.38 / 19.50** | **12.53 / 11.83** | **28.14 / 23.87** | **42.04 / 40.60** | **1.0** | **1.0** | **1,126** |

> ※ 注：arXiv HTML 版中 Qwen2.5-1.5b 的 ReadAgent 行少一个数值（Temporal 的 BLEU-1），此处以"—"标记，未做补造；如需精确数值请查该论文 PDF 版。

### 4.3 Baselines / 基线

> **LoCoMo** takes a direct approach by leveraging foundation models without memory mechanisms for question answering tasks. For each query, it incorporates the complete preceding conversation and questions into the prompt, evaluating the model's reasoning capabilities.

**LoCoMo** 走直接路线：不使用记忆机制，直接把完整的前序对话与问题拼进提示，考察基座模型的推理能力。

> **ReadAgent** tackles long-context document processing through a sophisticated three-step methodology: it begins with episode pagination to segment content into manageable chunks, followed by memory gisting to distill each page into concise memory representations, and concludes with interactive look-up to retrieve pertinent information as needed.

**ReadAgent** 用三步法处理长上下文文档：先把内容分页（episode pagination）切成可管理的块；再用"记忆要点化"（memory gisting）把每页蒸馏为简洁的记忆表示；最后按需做交互式查阅（interactive look-up）取回相关信息。

> **MemoryBank** introduces an innovative memory management system that maintains and efficiently retrieves historical interactions. The system features a dynamic memory updating mechanism based on the Ebbinghaus Forgetting Curve theory, which intelligently adjusts memory strength according to time and significance. Additionally, it incorporates a user portrait building system that progressively refines its understanding of user personality through continuous interaction analysis.

**MemoryBank** 提出一套创新的记忆管理：维护并高效检索历史交互。其动态记忆更新机制基于**艾宾浩斯遗忘曲线**理论，按时间与重要性智能调整记忆强度。此外还包含用户画像构建系统，通过持续的交互分析逐步精化对用户人格的理解。

> **MemGPT** presents a novel virtual context management system drawing inspiration from traditional operating systems' memory hierarchies. The architecture implements a dual-tier structure: a main context (analogous to RAM) that provides immediate access during LLM inference, and an external context (analogous to disk storage) that maintains information beyond the fixed context window.

**MemGPT** 提出新颖的虚拟上下文管理，灵感来自传统操作系统的内存层级。架构实现双层结构：**主上下文**（类比 RAM）在 LLM 推理时提供即时访问；**外部上下文**（类比磁盘）在固定上下文窗口之外保存信息。

### 4.4 Empirical Results / 实证结果

> In our empirical evaluation, we compared A-MEM with four competitive baselines including LoCoMo, ReadAgent, MemoryBank, and MemGPT on the LoCoMo dataset. For non-GPT foundation models, our A-Mem consistently outperforms all baselines across different categories, demonstrating the effectiveness of our agentic memory approach. For GPT-based models, while LoCoMo and MemGPT show strong performance in certain categories like Open Domain and Adversarial tasks due to their robust pre-trained knowledge in simple fact retrieval, our A-MEM demonstrates superior performance in Multi-Hop tasks achieves at least two times better performance that require complex reasoning chains.

在实证评估中，我们在 LoCoMo 数据集上把 A-MEM 与四个有竞争力的基线（LoCoMo、ReadAgent、MemoryBank、MemGPT）做比较。对非 GPT 基座模型，A-MEM 在各类别上一贯优于所有基线，展示了智能体式记忆方法的有效性。对 GPT 系模型，LoCoMo 与 MemGPT 因预训练知识在简单事实检索上较强，在开放域、对抗性等类别表现不错；而 A-MEM 在需要复杂推理链的**多跳**任务上至少有两倍于它们的表现。

> The effectiveness of A-Mem stems from its novel agentic memory architecture that enables dynamic and structured memory management. Unlike traditional approaches that use static memory operations, our system creates interconnected memory networks through atomic notes with rich contextual descriptions, enabling more effective multi-hop reasoning. The system's ability to dynamically establish connections between memories based on shared attributes and continuously update existing memory descriptions with new contextual information allows it to better capture and utilize the relationships between different pieces of information.

A-Mem 的有效性源自其新颖的智能体式记忆架构，能实现动态、结构化的记忆管理。与使用静态记忆操作的传统方法不同，我们的系统通过带丰富上下文描述的原子卡片构建互联的记忆网络，使多跳推理更有效。系统能依据共享属性动态建立记忆间连接、并用新上下文信息持续更新既有记忆描述，从而更好地捕获与利用不同信息片段之间的关系。

> Notably, A-Mem achieves these improvements while maintaining significantly lower token length requirements compared to LoCoMo and MemGPT (around 1,200-2,500 tokens versus 16,900 tokens) through our selective top-k retrieval mechanism. In conclusion, our empirical results demonstrate that A-Mem successfully combines structured memory organization with dynamic memory evolution, leading to superior performance in complex reasoning tasks while maintaining computational efficiency.

值得注意的是，A-Mem 在取得这些提升的同时，通过选择性 top-$k$ 检索机制把 token 长度需求维持在显著更低的水平（约 1,200–2,500 token，而 LoCoMo 与 MemGPT 约 16,900 token）。总之，实证结果表明 A-Mem 成功地把结构化记忆组织与动态记忆演化结合起来，在复杂推理任务上取得更优表现，同时保持计算效率。

> **Table 2: Ablation study**（原表 2 说明：以 GPT-4o-mini 为基座，对移除特定模块的变体做消融；"w/o" 表示移除；LG = link generation（链接生成），ME = memory evolution（记忆演化）。）

**表 2：消融实验（GPT-4o-mini 基座，F1 / BLEU-1）**

| Method | Single Hop | Multi Hop | Temporal | Open Domain | Adversarial |
|---|---|---|---|---|---|
| w/o LG & ME | 9.65 / 7.09 | 24.55 / 19.48 | 7.77 / 6.70 | 13.28 / 10.30 | 15.32 / 18.02 |
| w/o ME | 21.35 / 15.13 | 31.24 / 27.31 | 10.13 / 10.85 | 39.17 / 34.70 | 44.16 / 45.33 |
| **A-Mem** | **27.02 / 20.09** | **45.85 / 36.67** | **12.14 / 12.00** | **44.65 / 37.06** | **50.03 / 49.47** |

### 4.5 Ablation Study / 消融研究

> To evaluate the effectiveness of the Link Generation (LG) and Memory Evolution (ME) modules, we conduct the ablation study by systematically removing key components of our model. When both LG and ME modules are removed, the system exhibits substantial performance degradation, particularly in Multi Hop reasoning and Open Domain tasks. The system with only LG active (w/o ME) shows intermediate performance levels, maintaining significantly better results than the version without both modules, which demonstrates the fundamental importance of link generation in establishing memory connections. Our full model, A-MEM, consistently achieves the best performance across all evaluation categories, with particularly strong results in complex reasoning tasks.

为评估**链接生成（LG）** 与**记忆演化（ME）** 模块的作用，我们系统性地移除关键组件做消融。当 LG 与 ME 都被移除时，系统性能大幅下降，尤其在多跳推理与开放域任务上。仅保留 LG（w/o ME）时表现居中，显著优于两者都移除的版本，说明链接生成在建立记忆连接上的基础性作用。完整模型 A-MEM 在所有评测类别上一贯最佳，在复杂推理任务上尤为突出。

> These results reveal that while the link generation module serves as a critical foundation for memory organization, the memory evolution module provides essential refinements to the memory structure. The ablation study validates our architectural design choices and highlights the complementary nature of these two modules in creating an effective memory system.

这些结果表明：链接生成模块是记忆组织的关键基础，而记忆演化模块为记忆结构提供必要的精炼。消融研究验证了我们的架构设计选择，也凸显两个模块在构建有效记忆系统时的互补性。

### 4.6 Hyperparameter Analysis / 超参数分析

> We conducted extensive experiments to analyze the impact of the memory retrieval parameter k, which controls the number of relevant memories retrieved for each interaction. As shown in Figure 3, we evaluated performance across different k values (10, 20, 30, 40, 50) on five categories of tasks using GPT-4-mini as our base model. The results reveal an interesting pattern: while increasing k generally leads to improved performance, this improvement gradually plateaus and sometimes slightly decreases at higher values. This trend is particularly evident in Multi Hop and Open Domain tasks. The observation suggests a delicate balance in memory retrieval - while larger k values provide richer historical context for reasoning, they may also introduce noise and challenge the model's capacity to process longer sequences effectively. Our analysis indicates that moderate k values strike an optimal balance between context richness and information processing efficiency.

我们做了大量实验分析记忆检索参数 $k$ 的影响——它控制每次交互检索多少条相关记忆。如图 3 所示，以 GPT-4o-mini 为基座，在五类任务上评测不同 $k$ 值（10、20、30、40、50）。结果呈现一个有趣规律：增大 $k$ 通常会提升表现，但提升会逐渐饱和，在更大取值时甚至略有下降，这一趋势在多跳与开放域任务上尤其明显。观察说明记忆检索存在微妙平衡——更大的 $k$ 提供更丰富的历史上下文，但也可能引入噪声、并挑战模型有效处理更长序列的能力。分析表明中等 $k$ 值在"上下文丰富度"与"信息处理效率"之间达到较优平衡。

> ［图 3］GPT-4o-mini 基座下，记忆检索参数 $k$ 在不同任务类别上的影响。更大的 $k$ 值通常通过提供更丰富的历史上下文来提升性能，但收益在超过一定阈值后递减，提示"上下文丰富度 vs. 有效信息处理"的权衡。这一模式在所有评测类别上一致，说明平衡的上下文检索对最优表现很重要。

### 4.7 Memory Analysis / 记忆分析

> We present the t-SNE visualization in Figure 4 of memory embeddings to demonstrate the structural advantages of our agentic memory system. Analyzing two dialogues sampled from long-term conversations in LoCoMo, we observe that A-Mem (shown in blue) consistently exhibits more coherent clustering patterns compared to the baseline system (shown in red). This structural organization is particularly evident in Dialogue 2, where well-defined clusters emerge in the central region, providing empirical evidence for the effectiveness of our memory evolution mechanism and contextual description generation. In contrast, the baseline memory embeddings display a more dispersed distribution, demonstrating that memories lack structural organization without our link generation and memory evolution components. These visualization results validate that A-Mem can autonomously maintain meaningful memory structures through dynamic evolution and linking mechanisms.

我们给出记忆嵌入的 t-SNE 可视化（图 4），以展示智能体式记忆系统的结构优势。分析从 LoCoMo 长期对话中采样的两段对话，可以看到 A-Mem（蓝色）相较基线（红色）一贯呈现更连贯的聚类形态。这种结构化组织在对话 2 上尤为明显：中心区域出现边界清晰的簇，为记忆演化机制与上下文描述生成的有效性提供了实证。相反，基线的记忆嵌入分布更弥散，说明在没有链接生成与记忆演化组件时记忆缺乏结构组织。这些可视化结果验证了 A-Mem 能通过动态演化与链接机制自主维护有意义的记忆结构。

> ［图 4］记忆嵌入的 t-SNE 可视化：A-Mem（蓝）相比 base memory（红）在不同对话上呈现更有组织的分布。Base Memory 指去掉链接生成与记忆演化后的 A-Mem。

---

## 5 Conclusion / 结论

> In this work, we introduced A-Mem, a novel agentic memory system that enables LLM agents to dynamically organize and evolve their memories without relying on predefined structures. Drawing inspiration from the Zettelkasten method, our system creates an interconnected knowledge network through dynamic indexing and linking mechanisms that adapt to diverse real-world tasks. The system's core architecture features autonomous generation of contextual descriptions for new memories and intelligent establishment of connections with existing memories based on shared attributes. Furthermore, our approach enables continuous evolution of historical memories by incorporating new experiences and developing higher-order attributes through ongoing interactions.

本文提出 A-Mem：一种新颖的智能体式记忆系统，使 LLM 智能体能在不依赖预定义结构的情况下动态组织并演化记忆。受卡片盒笔记法启发，系统通过能适应多样真实任务的动态索引与链接机制，构造互联的知识网络。核心架构包括：为新记忆自主生成上下文描述；基于共享属性智能地建立与既有记忆的连接。此外，我们的方法通过纳入新经验、在持续交互中发展更高阶属性，实现历史记忆的连续演化。

> Through extensive empirical evaluation across six foundation models, we demonstrated that A-Mem achieves superior performance compared to existing state-of-the-art baselines in long-term conversational tasks. Visualization analysis further validates the effectiveness of our memory organization approach. These results suggest that agentic memory systems can significantly enhance LLM agents' ability to utilize long-term knowledge in complex environments.

通过在六个基座模型上的广泛实证评估，我们证明 A-Mem 在长期对话任务上优于现有 SOTA 基线。可视化分析进一步验证了记忆组织方法的有效性。这些结果说明，智能体式记忆系统能显著增强 LLM 智能体在复杂环境中利用长期知识的能力。

## 6 Limitation / 局限

> While our agentic memory system achieves promising results, we acknowledge several areas for potential future exploration. First, although our system dynamically organizes memories, the quality of these organizations may still be influenced by the inherent capabilities of the underlying language models. Different LLMs might generate slightly different contextual descriptions or establish varying connections between memories. Additionally, while our current implementation focuses on text-based interactions, future work could explore extending the system to handle multimodal information, such as images or audio, which could provide richer contextual representations.

尽管我们的智能体式记忆系统取得了有希望的成果，我们承认仍有若干可供未来探索的方向。首先，虽然系统动态组织记忆，但组织质量仍可能受底层语言模型固有能力的影响——不同 LLM 可能生成略有差异的上下文描述，或在记忆间建立不同的连接。其次，当前实现聚焦文本交互，未来工作可探索把系统扩展到多模态信息（如图像、音频），以提供更丰富的上下文表示。

---

## Appendix B.2 Comparison Results / 附录 B.2 补充指标结果

> Our comprehensive evaluation using ROUGE-2, ROUGE-L, METEOR, and SBERT metrics demonstrates that A-Mem achieves superior performance while maintaining remarkable computational efficiency. Through extensive empirical testing across various model sizes and task categories, we have established A-Mem as a more effective approach compared to existing baselines, supported by several compelling findings.

使用 ROUGE-2、ROUGE-L、METEOR 与 SBERT 指标的综合评测表明，A-Mem 在取得更优表现的同时保持了显著的计算效率。通过对多种模型规模与任务类别的广泛实证，我们确立 A-Mem 相对现有基线更为有效，并有以下几项有力发现。

> In our analysis of non-GPT models, specifically Qwen2.5 and Llama 3.2, A-Mem consistently outperforms all baseline approaches across all metrics. The Multi-Hop category showcases particularly striking results, where Qwen2.5-15b with A-Mem achieves a ROUGE-L score of 27.23, dramatically surpassing LoComo's 4.68 and ReadAgent's 2.81 - representing a nearly six-fold improvement. This pattern of superiority extends consistently across METEOR and SBERT scores.

在对非 GPT 模型（具体为 Qwen2.5 与 Llama 3.2）的分析中，A-Mem 在所有指标上一致优于全部基线。多跳类别的结果尤其惊人：Qwen2.5-1.5b 配 A-Mem 的 ROUGE-L 达 27.23，远超 LoCoMo 的 4.68 与 ReadAgent 的 2.81——接近六倍提升。这种优势在 METEOR 与 SBERT 分数上也一致延续。

> When examining GPT-based models, our results reveal an interesting pattern. While LoComo and MemGPT demonstrate strong capabilities in Open Domain and Adversarial tasks, A-Mem shows remarkable superiority in Multi-Hop reasoning tasks. Using GPT-4o-mini, A-Mem achieves a ROUGE-L score of 44.27 in Multi-Hop tasks, more than doubling LoComo's 18.09. This significant advantage maintains consistency across other metrics, with METEOR scores of 23.43 versus 7.61 and SBERT scores of 70.49 versus 52.30.

考察 GPT 系模型时，结果呈现一个有趣规律：LoCoMo 与 MemGPT 在开放域、对抗性任务上较强，而 A-Mem 在多跳推理任务上优势显著。以 GPT-4o-mini 为例，A-Mem 在多跳任务上的 ROUGE-L 为 44.27，是 LoCoMo 18.09 的两倍多。该优势在其他指标上同样一致：METEOR 23.43 vs. 7.61，SBERT 70.49 vs. 52.30。

> The significance of these results is amplified by A-Mem's exceptional computational efficiency. Our approach requires only 1,200-2,500 tokens, compared to the substantial 16,900 tokens needed by LoComo and MemGPT. This efficiency stems from two key architectural innovations: First, our novel agentic memory architecture creates interconnected memory networks through atomic notes with rich contextual descriptions, enabling more effective capture and utilization of information relationships. Second, our selective top-k retrieval mechanism facilitates dynamic memory evolution and structured organization. The effectiveness of these innovations is particularly evident in complex reasoning tasks, as demonstrated by the consistently strong Multi-Hop performance across all evaluation metrics.

这些结果的意义因 A-Mem 极高的计算效率而被放大：我们的方法只需 1,200–2,500 token，而 LoCoMo 与 MemGPT 需要 16,900 token。这一效率源自两项关键架构创新：其一，新的智能体式记忆架构通过带丰富上下文描述的原子卡片构建互联记忆网络，更有效地捕获与利用信息关系；其二，选择性 top-$k$ 检索机制支撑了动态记忆演化与结构化组织。这些创新的效果在复杂推理任务上尤为明显——所有评测指标上的多跳表现一贯强劲。

## Appendix B.4 Hyperparameters setting / 附录 B.4 超参数设置

> All hyperparameter k values are presented in Table 5. For models that have already achieved state-of-the-art (SOTA) performance with k=10, we maintain this value without further tuning.

全部超参数 $k$ 值见表 5。对已用 $k=10$ 达到 SOTA 表现的模型，我们保持该值不再调优。

**表 5：不同模型与类别上的检索 $k$ 值选择**

| Model | Single Hop | Multi Hop | Temporal | Open Domain | Adversarial |
|---|---|---|---|---|---|
| GPT-4o-mini | 40 | 40 | 50 | 50 | 40 |
| GPT-4o | 40 | 40 | 50 | 50 | 40 |
| Qwen2.5-1.5b | 10 | 10 | 10 | 10 | 10 |
| Qwen2.5-3b | 10 | 10 | 50 | 10 | 10 |
| Llama3.2-1b | 10 | 10 | 10 | 10 | 10 |
| Llama3.2-3b | 10 | 20 | 10 | 10 | 10 |

---

## Appendix C Prompt Templates and Examples / 附录 C 提示词模板与示例

> 以下提示词保留英文原文（可直接复制使用），其后为中文说明。

### C.1 Prompt Template of Note Construction / 卡片构建模板 $P_{s1}$

```text
Generate a structured analysis of the following content by:
1. Identifying the most salient keywords (focus on nouns, verbs, and key concepts)
2. Extracting core themes and contextual elements
3. Creating relevant categorical tags
Format the response as a JSON object:
{
    "keywords": [
        // several specific, distinct keywords that capture key concepts and terminology
        // Order from most to least important
        // Don't include keywords that are the name of the speaker or time
        // At least three keywords, but don't be too redundant.
    ],
    "context":
        // one sentence summarizing:
        // - Main topic/domain
        // - Key arguments/points
        // - Intended audience/purpose
    ,
    "tags": [
        // several broad categories/themes for classification
        // Include domain, format, and type tags
        // At least three tags, but don't be too redundant.
    ]
}
Content for analysis:
```

中文要点：要求模型对内容做结构化分析——(1) 抽取最显著的关键词（聚焦名词、动词与核心概念）；(2) 提炼核心主题与上下文要素；(3) 生成相关分类标签。输出 JSON，含 `keywords`（至少 3 个、按重要性降序、不含说话人名与时间）、`context`（一句话概括主题/领域、核心论点、目标受众）、`tags`（至少 3 个，含领域/形式/类型标签）。

### C.2 Prompt Template of Link Generation / 链接生成模板 $P_{s2}$

```text
You are an AI memory evolution agent responsible for managing and evolving a knowledge base.
Analyze the the new memory note according to keywords and context, also with their several nearest neighbors memory.
The new memory context:
{context}
content: {content}
keywords: {keywords}
The nearest neighbors memories:
{nearest_neighbors_memories}
Based on this information, determine:
Should this memory be evolved? Consider its relationships with other memories.
```

中文要点：把模型设定为"AI 记忆演化智能体"，负责管理与演化知识库。给出新记忆的 context / content / keywords 以及若干最近邻记忆，要求判断"这条新记忆是否应被演化"，并考虑它与其他记忆的关系。

### C.3 Prompt Template of Memory Evolution / 记忆演化模板 $P_{s3}$

```text
You are an AI memory evolution agent responsible for managing and evolving a knowledge base.
Analyze the the new memory note according to keywords and context, also with their several nearest neighbors memory.
Make decisions about its evolution.
The new memory context:{context}
content: {content}
keywords: {keywords}
The nearest neighbors memories:{nearest_neighbors_memories}
Based on this information, determine:
1. What specific actions should be taken (strengthen, update_neighbor)?
    1.1 If choose to strengthen the connection, which memory should it be connected to? Can you give the updated tags of this memory?
    1.2 If choose to update neighbor, you can update the context and tags of these memories based on the understanding of these memories.
Tags should be determined by the content of these characteristic of these memories, which can be used to retrieve them later and categorize them.
All the above information should be returned in a list format according to the sequence: [[new_memory],[neighbor_memory_1],...[neighbor_memory_n]]
These actions can be combined.
Return your decision in JSON format with the following structure:
{{
    "should_evolve": true/false,
    "actions": ["strengthen", "merge", "prune"],
    "suggested_connections": ["neighbor_memory_ids"],
    "tags_to_update": ["tag_1",..."tag_n"],
    "new_context_neighborhood": ["new context",...,"new context"],
    "new_tags_neighborhood": [["tag_1",...,"tag_n"],...["tag_1",...,"tag_n"]],
}}
```

中文要点：同样以"AI 记忆演化智能体"身份，要求确定具体动作（strengthen 强化连接 / update_neighbor 更新邻居）；若强化连接，要说明连到哪条记忆并给出更新后的标签；若更新邻居，则可基于对这些记忆的理解更新其 context 与 tags。标签应由这些记忆的内容特征决定，以便日后检索与分类。所有信息按 `[[new_memory],[neighbor_memory_1],...]` 的顺序以列表返回；动作可组合。最终以指定 JSON 结构返回（`should_evolve` / `actions` / `suggested_connections` / `tags_to_update` / `new_context_neighborhood` / `new_tags_neighborhood`）。

### C.4 Examples of Q/A with A-Mem / 问答示例

> Example: Question 686: Which hobby did Dave pick up in October 2023? Prediction: photography. Reference: photography.

示例：问题 686：Dave 在 2023 年 10 月培养了哪项爱好？预测：摄影（photography）。参考答案：摄影。

> talk start time: 10:54 am on 17 November, 2023
> memory content: Speaker Davesays: Hey Calvin, long time no talk! A lot has happened. I've taken up photography and it's been great - been taking pics of the scenery around here which is really cool.
> memory context: The main topic is the speaker's new hobby of photography, highlighting their enjoyment of capturing local scenery, aimed at engaging a friend in conversation about personal experiences.
> memory keywords: ['photography', 'scenery', 'conversation', 'experience', 'hobby']
> memory tags: ['hobby', 'photography', 'personal development', 'conversation', 'leisure']

对话开始时间：2023 年 11 月 17 日上午 10:54
记忆内容：说话人 Dave 说：嘿 Calvin，好久没聊了！发生了很多事。我开始玩摄影了，感觉特别好——一直在拍这附近的风景，真的很酷。
记忆上下文：主要话题是说话人新的摄影爱好，强调其拍摄本地风景的乐趣，意在引起朋友关于个人经历的对话。
记忆关键词：['摄影', '风景', '对话', '经历', '爱好']
记忆标签：['爱好', '摄影', '个人成长', '对话', '休闲']

> talk start time: 6:38 pm on 21 July, 2023
> memory content: Speaker Calvin says: Thanks, Dave! It feels great having my own space to work in. I've been experimenting with different genres lately, pushing myself out of my comfort zone. Adding electronic elements to my songs gives them a fresh vibe. It's been an exciting process of self-discovery and growth!
> memory context: The speaker discusses their creative process in music, highlighting experimentation with genres and the incorporation of electronic elements for personal growth and artistic evolution.
> memory keywords: ['space', 'experimentation', 'genres', 'electronic', 'self-discovery', 'growth']
> memory tags: ['music', 'creativity', 'self-improvement', 'artistic expression']

对话开始时间：2023 年 7 月 21 日下午 6:38
记忆内容：说话人 Calvin 说：谢谢 Dave！拥有自己的创作空间感觉真好。最近我在尝试不同曲风，把自己推出舒适区。给歌曲加入电子元素让它们有了新鲜的气质。这是一段令人兴奋的自我发现与成长过程！
记忆上下文：说话人讨论其音乐创作过程，强调对曲风的实验以及为个人成长与艺术演化而加入电子元素。
记忆关键词：['空间', '实验', '曲风', '电子', '自我发现', '成长']
记忆标签：['音乐', '创造力', '自我提升', '艺术表达']

> 该示例说明：一条记忆的"可检索性"不只来自原文，更来自 LLM 生成的 context / keywords / tags——这正是 A-Mem 与"纯向量切片检索"的核心差别。

---

> 引用本文时请以 arXiv 原文为准：<https://arxiv.org/abs/2502.12110>。本对照本为人工转写，若与原文冲突，以原文为准。
