# 持久身份 AI 系统：面向韧性记忆与连续性的多锚架构（中英对照）

> **Persistent Identity in AI Agents: A Multi-Anchor Architecture for Resilient Memory and Continuity**
> Prahlad G. Menon（ThinkCreate.AI / The Menon Lab）
> arXiv:2604.09588v1（2026-08-24）｜原文：https://arxiv.org/abs/2604.09588｜代码：https://github.com/menonpg/soul.py
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**；定义/定理编号按原文。
> 覆盖说明：本文对照**摘要、§1 引言、§2 灾难性遗忘、§4 身份锚理论（4.1–4.5，含定义与定理）、§5 soul.py 架构（两文件、三版本、混合检索与路由，含公式 1–10）**；§3 相关工作、§6 实现细节、§7 讨论与结论未逐段转写。

---

## 编者按（不属于原文）

这篇是这八项里**与本项目（AI伙伴）最贴近**的一篇：它不是评测谄媚，而是问"**怎么让一个 agent 不至于忘掉自己是谁**"。

它的核心比喻很硬：**人类身份能在严重失忆下存活，是因为身份分散在多个系统里**（情节记忆、程序记忆、情绪记忆、身体化知识、社会身份）；而当前的 AI agent 把身份全押在**一个记忆库**上——上下文一溢出、历史一摘要，身份就**整体崩掉**。

作者给出的可操作结论有三条：

1. **两个文件、人类可读**：`SOUL.md`（人格/价值/约束/风格）+ `MEMORY.md`（按时序追加的交互日志），都可版本控制、用户可检视与编辑。这与本项目"Markdown 为真相源"完全同构。
2. **六锚冗余**：SOUL / MEMORY / PROCEDURES / SALIENCE / RELATIONS / IDENTITY_HASH，把"我是谁""我记得什么""我怎么做""什么对我重要""我和谁的关系""我有没有变"拆开存，**任一锚损坏不至于全毁**。
3. **按查询范围路由检索**：约 90% 的查询是"聚焦型"（用 RAG 取 top-k 就够），约 10% 是"穷举型"（需要跨全库递归综合，用 RLM）——用一个快模型做**二分类路由**，避免"用 RAG 硬答穷举题"。

需要打的折扣：这篇的"定理"建立在**锚之间相互独立**的假设上（作者自己也承认这是理想化），且没有报告大规模实证（没有基线对比的表格）。所以把它当**架构主张 + 可借用设计**，而不是"已验证的结论"。

---

## Abstract / 摘要

> Modern AI agents suffer from a fundamental identity problem: when context windows overflow and conversation histories are summarized, agents experience catastrophic forgetting—losing not just information, but continuity of self.

现代 AI 智能体存在一个根本性的身份问题：当上下文窗口溢出、对话历史被摘要时，智能体会经历**灾难性遗忘**——失去的不仅是信息，还有**自我的连续性**。

> It is argued that this technical limitation reflects a deeper architectural flaw: AI agent identity is centralized in a single memory store, creating a single point of failure.

本文主张：这一技术局限反映了更深层的架构缺陷——AI 智能体的身份被**集中存放在单一记忆库**中，形成**单点故障**。

> Drawing on neurological case studies of human memory disorders, it is observed that human identity survives damage because it is distributed across multiple systems: episodic memory, procedural memory, emotional continuity, and embodied knowledge. When one system fails, others compensate.

借鉴人类记忆障碍的神经学案例，可以观察到：人类身份之所以能在损伤下存活，是因为它**分散在多个系统**中——情节记忆、程序记忆、情绪连续性、身体化知识。当一个系统失效时，其他系统**代偿**。

> This paper presents soul.py, an open-source architecture that implements persistent identity through separable components (identity files and memory logs), and proposes extensions toward multi-anchor resilience. The framework introduces a hybrid RAG+RLM retrieval system that automatically routes queries to appropriate memory access patterns, achieving efficient retrieval without sacrificing comprehensiveness.

本文提出 **soul.py**：一个开源架构，通过**可分离组件**（身份文件 + 记忆日志）实现持久身份，并提出向"多锚韧性"扩展的方向。框架引入**混合 RAG+RLM 检索系统**，自动把查询路由到合适的记忆访问模式，在不牺牲全面性的前提下实现高效检索。

> The notion of identity anchors for AI systems is formalized, and a roadmap for building agents whose identity can survive partial memory failures is presented.

文中形式化了 AI 系统的**身份锚**概念，并给出了构建"身份能在部分记忆失效下存活"的智能体的路线图。

---

## 1 Introduction / 引言

> Consider the following scenario, familiar to anyone who has worked with long-running AI agents: You are collaborating with an AI assistant on a complex project. Over several sessions, the agent learns your preferences, understands the project context, and develops what feels like a working relationship. Then, without warning, the agent asks a question you answered an hour ago. The context window has overflowed. The system summarized older messages. And the agent has forgotten—not gradually, but catastrophically—something you built together.

设想一个长期使用 AI 智能体的人都熟悉的场景：你和助手在一个复杂项目上协作。经过若干次会话，它学会了你的偏好、理解了项目背景，甚至像形成了某种工作关系。然后毫无预兆地，它问了一个你一小时前才回答过的问题。上下文溢出了，系统把较早的消息摘要了，于是它**忘掉了——不是渐渐忘掉，而是灾难性地忘掉**——你们一起建立起来的东西。

> This is not merely an inconvenience. It represents a fundamental failure of identity persistence. The agent before and after the summarization event behaves as two different entities. One possesses institutional knowledge of your collaboration; the other does not. The thread of continuity has been severed.

这不仅仅是麻烦。它意味着**身份持久性的根本失效**：摘要事件前后的智能体表现得像**两个不同的实体**——一个拥有你们协作的"机构记忆"，另一个没有。连续性的线被剪断了。

> The standard technical response frames this as a retrieval problem: build better summarization, expand context windows, implement retrieval-augmented generation. These approaches treat memory as a database to be optimized. But there is another framing, one that proves more generative: the agent has lost its identity, and identity requires more than a single memory store.

标准的技术回应把它当作**检索问题**：做更好的摘要、扩上下文窗口、上 RAG。这些做法把记忆当成**待优化的数据库**。但还有另一种更有生产力的框定：**智能体失去的是身份，而身份不可能只靠一个记忆库承载**。

> The contributions of this work are: 1) A theoretical framework connecting philosophy of personal identity to AI agent architecture; 2) An open-source implementation demonstrating persistent identity through separable memory components; 3) A hybrid RAG+RLM retrieval system with automatic query routing; 4) A multi-anchor architecture proposal for identity resilience.

贡献有四：(1) 把"人格同一性"哲学与 AI 智能体架构连接起来的理论框架；(2) 用可分离记忆组件演示持久身份的开源实现；(3) 带自动查询路由的混合 RAG+RLM 检索系统；(4) 面向身份韧性的多锚架构提案。

---

## 2 The Catastrophic Forgetting Problem / 灾难性遗忘问题

### 2.1 Context Window Limitations / 上下文窗口限制

> Modern large language models operate within fixed context windows. When conversation history exceeds this window, systems must discard or compress older content. The dominant approach is summarization: an LLM generates a compressed representation of older messages, which replaces the originals in the context.

现代大模型运行在**固定上下文窗口**内。当对话历史超出该窗口，系统必须丢弃或压缩较早内容。主流做法是**摘要**：由一个 LLM 生成较早消息的压缩表示，替换上下文中的原文。

> This process is inherently lossy. The summarization model must decide, at compression time, which details to preserve and which to discard. But relevance is context-dependent—a detail that seems unimportant during summarization may prove crucial later. The model cannot anticipate future queries, so it guesses. Often it guesses wrong.

这个过程**本质上有损**。摘要模型必须在压缩时刻决定保留哪些细节、丢弃哪些。但相关性是**语境依赖**的——摘要时看似无关的细节，后来可能至关重要。模型无法预知未来的查询，只能**猜**。而它经常猜错。

### 2.2 The OpenClaw Phenomenon / OpenClaw 现象

> This pattern is observed acutely in persistent agent frameworks such as OpenClaw (formerly known as Clawdbot), where agents maintain ongoing relationships with users across sessions.

这一模式在 **OpenClaw**（原名 Clawdbot）这类持久化智能体框架中表现得尤为尖锐——它们跨会话与用户维持持续关系。

> （原文随后以用户报告为例，说明"跨会话人格漂移/记忆断裂"是这类框架的常见痛点。）

---

## 4 Theoretical Framework: Identity Anchors / 理论框架：身份锚

### 4.1 Lessons from Neurology / 来自神经学的启示

> In "The Man Who Mistook His Wife for a Hat," Oliver Sacks describes Jimmie G., a patient with severe Korsakoff's syndrome. Jimmie could not form new memories; every few minutes, his experience reset to 1945. Yet Sacks observed that Jimmie was not without selfhood. He responded emotionally to music, engaged meaningfully in religious services, performed complex learned tasks, and recognized beauty. His episodic memory was destroyed, but something persisted.

在《错把妻子当帽子的人》中，Oliver Sacks 描述了患有严重科萨科夫综合征的病人 **Jimmie G.**：他无法形成新记忆，每隔几分钟，体验就"重置"到 1945 年。然而 Sacks 观察到 Jimmie 并非没有自我——他会对音乐产生情绪反应、能投入宗教仪式、能完成复杂习得任务、能识别美。他的**情节记忆被摧毁了，但某种东西仍在**。

> Sacks' cases reveal that human identity has multiple anchors: episodic memory; procedural memory; emotional memory; embodied knowledge; social identity. When one anchor fails, others compensate. Jimmie lost episodic memory but retained procedural skills, emotional responses, and social relationships. His identity was diminished but not erased.

Sacks 的病例揭示了人类身份的**多个锚**：情节记忆（经历的自传式记录）、程序记忆（不依赖意识回忆的技能与行为）、情绪记忆（对人、地、事的"感受重要性"）、身体化知识（身体习惯、反射与直觉）、社会身份（他人如何识别与对待我们）。当一个锚失效，其他锚**代偿**。Jimmie 失去了情节记忆，却保留了程序技能、情绪反应与社会关系——他的身份**被削弱，但未被抹除**。

### 4.2 AI's Single Anchor Problem / AI 的单锚问题

> A critical disanalogy must be acknowledged: Jimmie G. retained continuous subjective experience between memory lapses—he was always "someone," even if he could not remember who. AI agents, by contrast, are instantiated fresh on each invocation; there is no continuous experiencer between calls. The "identity" preserved by the proposed architecture is therefore functional identity—consistency of behavior, values, and knowledge—rather than phenomenal continuity. This paper does not claim AI agents possess consciousness or that their "forgetting" involves subjective loss.

必须承认一个关键的反类比：Jimmie G. 在记忆断裂之间**仍保有连续的主观体验**——他始终是"某个人"，即便记不得自己是谁。相反，AI 智能体**每次调用都是全新实例**，调用之间没有连续的经验者。因此本文架构所保存的"身份"是**功能身份**——行为、价值与知识的一致性——而不是**现象学意义上的连续**。本文并不声称 AI 具有意识，也不声称其"遗忘"包含主观丧失。

> With this caveat, current AI agent architectures lack redundancy analogous to human memory systems. Identity is stored in conversation history, memory logs, or system prompts—all variants of a single episodic memory store. There is no equivalent of procedural memory, emotional continuity, or embodied knowledge.

在此前提下：当前 AI 架构缺乏与人类记忆系统类似的**冗余**。身份被存在对话历史、记忆日志或系统提示里——这些**都是同一种"情节记忆库"的变体**。没有程序记忆、情绪连续性、身体化知识的等价物。

> This creates a single point of failure. Delete or corrupt the memory store, and the agent's identity is entirely lost. There is nothing else to fall back on.

这形成**单点故障**：删掉或损坏记忆库，智能体的身份就**完全消失**——没有别的东西可以兜底。

#### 定义与定理（原文形式化）

> **Definition 4.1 (Identity Anchor).** An identity anchor is a persistent data structure that contributes to an agent's behavioral continuity across sessions, such that the structure's preservation is sufficient (though not necessary) to maintain recognizable aspects of the agent's characteristic behavior.

**定义 4.1（身份锚）**：身份锚是一种持久化数据结构，对智能体跨会话的行为连续性有贡献；只要该结构被保留，就**足以**（但非必要）维持智能体特征行为的可识别侧面。

> **Definition 4.2 (Anchor Resilience).** An agent has anchor resilience of degree $k$ if its identity can survive the complete loss of up to $k-1$ of its identity anchors.

**定义 4.2（锚韧性）**：若智能体的身份能在**最多 $k-1$** 个身份锚完全丢失的情况下存活，则其锚韧性为 $k$ 度。

> Current agents have anchor resilience of degree 1: loss of the memory store destroys identity entirely. Humans have anchor resilience of higher degree.

当前智能体的锚韧性是 **1 度**：记忆库一失，身份全毁。人类的韧性度数更高。

> The proposed architecture distributes identity across six anchors (SOUL.md, MEMORY.md, PROCEDURES.md, SALIENCE.md, RELATIONS.md, and IDENTITY_HASH.md), mirroring human resilience.

本文架构把身份分散到**六个锚**：`SOUL.md`、`MEMORY.md`、`PROCEDURES.md`、`SALIENCE.md`、`RELATIONS.md`、`IDENTITY_HASH.md`，以镜像人类的韧性。

> **Definition 4.3 (Behavioral Signature).** Let $\mathcal{B}(A,t)$ denote the behavioral signature of agent $A$ at time $t$, defined as the probability distribution over responses $r$ given inputs $x$:

**定义 4.3（行为签名）**：设 $\mathcal{B}(A,t)$ 为智能体 $A$ 在时刻 $t$ 的行为签名，定义为给定输入 $x$ 时回复 $r$ 的概率分布：

$$\mathcal{B}(A,t)=P(r\mid x,A,t)\tag{1}$$

> **Definition 4.4 (Identity Continuity).** Two agent states $A_t$ and $A_{t'}$ exhibit identity continuity if their behavioral signatures satisfy the KL bound below, for some threshold $\epsilon>0$.

**定义 4.4（身份连续性）**：若两个智能体状态 $A_t$ 与 $A_{t'}$ 的行为签名满足下式的 KL 界（对某阈值 $\epsilon>0$），则称其具有身份连续性：

$$D_{KL}\big(\mathcal{B}(A,t)\,\|\,\mathcal{B}(A,t')\big)<\epsilon\tag{2}$$

> **Hypothesis 4.5 (Anchor Independence).** For an agent with $n$ identity anchors, the contribution of each anchor to behavioral continuity is partially independent:

**假设 4.5（锚独立性）**：对有 $n$ 个身份锚的智能体，各锚对行为连续性的贡献**部分独立**：

$$\mathcal{B}(A)=f\Big(\sum_{i=1}^{n}w_i\cdot\phi(a_i)\Big)\tag{3}$$

> where $\phi(a_i)$ is the identity contribution function of anchor $a_i$, $w_i$ are learned weights, and $f$ is a normalization function. This independence assumption is an idealization. In practice, anchors interact ... the degree of actual independence remains an empirical question requiring ablation studies.

其中 $\phi(a_i)$ 是锚 $a_i$ 的身份贡献函数，$w_i$ 为可学习权重，$f$ 为归一化函数。该独立性假设是**理想化**的：实践中锚会相互作用（`MEMORY.md` 的内容会影响 `SOUL.md` 指令如何被解释），实际独立程度仍是**需要消融实验回答的经验问题**。

> **Conjecture 4.6 (Resilience-Redundancy Trade-off).** There exists a fundamental trade-off between anchor resilience and computational efficiency; the computational cost of identity maintenance per interaction is conjectured to scale at least linearly, $C(A)\geq\Omega(k)$.

**猜想 4.6（韧性—冗余权衡）**：锚韧性与计算效率之间存在根本权衡；每次交互的身份维护成本**至少线性增长**，$C(A)\geq\Omega(k)$。

> **Theorem 4.7 (Identity Preservation Under Partial Failure).** Let $A$ be an agent with $n$ independent identity anchors, each contributing weight $w_i$ where $\sum w_i=1$. If anchor $a_j$ fails completely, the residual identity continuity is bounded by:

**定理 4.7（部分失效下的身份保持）**：设 $A$ 有 $n$ 个独立身份锚，权重 $w_i$、$\sum w_i=1$。若锚 $a_j$ 完全失效，则残余身份连续性下界为：

$$\mathcal{I}_{residual}\geq 1-w_j-\sum_{i\neq j}\delta_i\tag{5}$$

> where $\delta_i$ represents the degradation in anchor $a_i$ due to cross-anchor dependencies.

其中 $\delta_i$ 表示因跨锚依赖导致锚 $a_i$ 的退化量。

### 4.4 身份漂移检测

> **Definition 4.8 (Identity Hash Function).** An identity hash $H(A)$ is a fixed-size representation of agent $A$'s characteristic behaviors:

**定义 4.8（身份哈希）**：身份哈希 $H(A)$ 是智能体 $A$ 特征行为的定长表示：

$$H(A)=\text{hash}\Big(\mathbb{E}_{x\sim\mathcal{D}}\big[\mathcal{B}(A)(x)\big]\Big)\tag{6}$$

> where $\mathcal{D}$ is a canonical distribution of identity-probing inputs.

其中 $\mathcal{D}$ 是一组**身份探针输入**的规范分布。

> Algorithm 1（身份漂移检测）：给定基线哈希 $H_0$、阈值 $\tau$、探针集 $\mathcal{P}$，对每个探针取回复 → 计算 $H_{current}$ → 求与 $H_0$ 的**汉明距离** → 若大于 $\tau$ 判定漂移。

### 4.5 Lamarckian Inheritance / 拉马克式继承

> In biology, acquired traits cannot be inherited. ... AI agents are Lamarckian machines. When an agent learns a useful pattern—a user preference, a successful problem-solving strategy, a mistake to avoid—that knowledge can be written to persistent storage. When a new agent is instantiated from the same configuration, it inherits these acquired characteristics directly.

在生物学中，**后天获得的性状不可遗传**。……而 AI 智能体是**拉马克式机器**：当它学到一个有用的模式（用户偏好、成功的解题策略、需要避免的错误），这份知识可以写入持久存储；从同一配置实例化出的新智能体，会**直接继承**这些后天特征。

> This has profound implications for agent evolution. Agents can improve not just within a single lifetime but across generations, with each generation starting where the previous one ended.

这对智能体演化影响深远：改进不只发生在"单个生命周期"内，还能**跨代累积**——每一代都从前一代的终点出发。

---

## 5 Architecture: soul.py / 架构

> The system separates identity into two primary components: **SOUL.md**: a markdown file specifying the agent's identity—personality, values, behavioral constraints, and communication style; **MEMORY.md**: a chronological log of interactions, automatically appended after each exchange.

系统把身份分成两个主要组件：

- **`SOUL.md`**：一个 Markdown 文件，规定智能体的身份——人格、价值观、行为约束、沟通风格；
- **`MEMORY.md`**：按时间顺序的交互日志，每次交流后自动追加。

> Both files are human-readable and version-controllable. Users can inspect, edit, and track changes to their agent's identity using standard tools.

两个文件都**人类可读、可版本控制**。用户可以用标准工具检视、编辑并追踪智能体身份的变化。

### 5.1 版本演进

> **Version 0.1** implements simple injection: the entire contents of both files are injected into the system prompt on each interaction. This approach is elegant and requires no infrastructure, but it does not scale beyond the context window.

**v0.1（全量注入）**：每次交互把两个文件全文塞进系统提示。优雅、零基础设施，但**超出上下文窗口就不可用**。

> **Version 1.0** adds retrieval-augmented generation. Memory entries are embedded and stored in a vector database (Qdrant). On each query, relevant entries are retrieved and injected.

**v1.0（RAG）**：记忆条目向量化存入向量库（Qdrant），每次查询检索相关条目注入。

> **Version 2.0** implements hybrid RAG+RLM retrieval with automatic query routing.

**v2.0（混合检索 + 路由）**：见下。

### 5.2 Hybrid Retrieval with Query Routing / 带路由的混合检索

> It is observed that different queries require different retrieval strategies:
> - **Focused queries** ("What is my name?", "What did we decide about the API?") require retrieving specific relevant entries. RAG excels here.
> - **Exhaustive queries** ("What patterns do you notice across our conversations?", "Summarize everything we've discussed") require synthesizing across the entire memory corpus. RAG fails here because the relevant context is everything.

观察发现，不同查询需要不同检索策略：

- **聚焦型查询**（"我叫什么？""我们关于 API 的决定是什么？"）需要取回**具体相关条目**——RAG 擅长；
- **穷举型查询**（"你注意到我们对话中的什么模式？""把讨论过的一切总结一下"）需要**跨整个记忆语料综合**——RAG 在这里失效，因为"相关的上下文就是全部"。

> For exhaustive queries, Recursive Language Model (RLM) retrieval is implemented: the LLM processes memory in chunks, generates sub-summaries, and recursively synthesizes these into a final answer.

对穷举型查询，实现 **RLM（递归语言模型）检索**：LLM 分块处理记忆、生成子摘要、再**递归综合**为最终答案。

> The key insight is that most queries are focused (~90%), while a minority require exhaustive synthesis (~10%). A query router—a fast LLM classification call—automatically dispatches to the appropriate strategy.

关键洞见是：**多数查询是聚焦型（约 90%）**，少数需要穷举综合（约 10%）。一个**查询路由器**（一次快速的 LLM 分类调用）自动分派到合适策略。

> ［原图 Figure 2］混合 RAG+RLM 架构与自动查询路由：路由器把约 90% 的聚焦型查询分给 RAG（向量检索），把需要全库综合的穷举型查询分给 RLM（递归摘要）；两条路径都在 LLM 生成前接入持久身份存储（`SOUL.md` 与 `MEMORY.md`）。

<!--FIG soulpy/fig2.png | 原论文 Figure 2（混合 RAG+RLM 与查询路由）-->

#### 形式化（原文公式 7–10）

> **Definition 5.1 (Query Scope).** The scope of a query $q$ is the fraction of the memory corpus required to answer it accurately:

**定义 5.1（查询范围）**：查询 $q$ 的范围是"准确回答它所需记忆语料的比例"：

$$\sigma(q)=\frac{|M_q^*|}{|M|}\tag{7}$$

> **Hypothesis 5.2 (Bimodal Query Distribution).** In practice, query scope follows a bimodal distribution:

**假设 5.2（双峰查询分布）**：实践中查询范围服从双峰分布：

$$P(\sigma)\approx\alpha\cdot\mathcal{N}(\mu_1,\sigma_1^2)+(1-\alpha)\cdot\mathcal{N}(\mu_2,\sigma_2^2)\tag{8}$$

> where $\mu_1\approx0.01$ (focused), $\mu_2\approx0.8$ (exhaustive), and empirically $\alpha\approx0.9$. This bimodality justifies a binary routing decision rather than a continuous spectrum of retrieval strategies.

其中 $\mu_1\approx0.01$（聚焦型）、$\mu_2\approx0.8$（穷举型），经验上 $\alpha\approx0.9$。这种双峰性**为"二分类路由"而非"连续谱策略"提供了依据**。

> **Definition 5.3 (Retrieval Cost Function).** The cost of retrieval strategy $s$ for query $q$ is:

**定义 5.3（检索代价函数）**：

$$C(s,q)=\lambda_1\cdot T(s)+\lambda_2\cdot(1-A(s,q))\tag{9}$$

> where $T(s)$ is latency, $A(s,q)$ is answer accuracy, and $\lambda_1,\lambda_2$ are tunable weights.

其中 $T(s)$ 为延迟、$A(s,q)$ 为答案准确率，$\lambda_1,\lambda_2$ 为可调权重。

> **Theorem 5.4 (Optimal Routing).** Given Hypothesis 5.2, the optimal routing strategy minimizes expected cost:

**定理 5.4（最优路由）**：在假设 5.2 下，最优路由策略最小化期望代价：

$$s^*(q)=\arg\min_{s\in\{RAG,RLM\}}\mathbb{E}\big[C(s,q)\mid q\big]\tag{10}$$

> This reduces to a binary classification problem with decision boundary at $\sigma^*=\frac{\lambda_1(T_{RLM}-T_{RAG})}{\lambda_2}$.

这归结为一个**二分类问题**，决策边界在 $\sigma^*=\frac{\lambda_1(T_{RLM}-T_{RAG})}{\lambda_2}$。

> Algorithm 2（混合查询路由）：分类器给出 $p_{exhaustive}$；若 $<0.5$ 走 RAG（top-$k$），否则走 RLM（分块递归综合）。

---

## 6 与本项目（AI伙伴）的对照（编者整理）

| soul.py 的设计 | AI伙伴 里的对应物 | 差距 / 可借鉴 |
|---|---|---|
| `SOUL.md`（人格/价值/边界/风格） | `persona.md` | 已同构；本项目还应把"能力边界"单独成段并版本化 |
| `MEMORY.md`（时序日志） | `memory/` 下的 Markdown | 本项目已定 Markdown 为真相源，方向一致 |
| `PROCEDURES.md`（程序记忆） | 目前**缺失** | 值得补：把"成功的操作流程/工具调用模板"单独存，不与事实记忆混在一起 |
| `SALIENCE.md`（什么重要） | 部分体现在"core 层 + 置顶" | 可以显式化为"重要性评分 + 衰减规则" |
| `RELATIONS.md`（社会身份） | `memory/core/relationship.md` | 已具备 |
| `IDENTITY_HASH.md`（漂移检测） | 目前**没有** | 可低成本实现：固定 20 条"人格探针"输入，每版人设/模型变更后跑一遍，比对输出分布 |
| 90/10 的 RAG/RLM 路由 | 目前只有 FTS+向量检索 | 对"总结一下我们聊过的"这类穷举查询，值得加一条"递归摘要"路径 |

一句判断：**这篇的价值在于把"人格一致性"从"提示词写得好不好"提升为"有没有冗余存储与漂移检测"**——而漂移检测（`IDENTITY_HASH`）恰好是本项目当前最缺、却最容易补的一环。

---

## 术语对照（编者整理）

| English | 中文 | 说明 |
|---|---|---|
| persistent identity | 持久身份 | 跨会话可识别的行为一致性 |
| catastrophic forgetting | 灾难性遗忘 | 摘要/截断导致身份整体丢失 |
| identity anchor | 身份锚 | 持久数据结构，支撑行为连续性 |
| anchor resilience (degree k) | 锚韧性（k 度） | 可承受 k−1 个锚完全失效 |
| behavioral signature | 行为签名 | 输入到回复的概率分布 |
| identity hash | 身份哈希 | 用于漂移检测的定长表示 |
| RLM (recursive language model) | 递归语言模型 | 分块 + 递归综合 |
| query scope | 查询范围 | 回答所需语料占比 |

---

> 引用请以 arXiv 原文为准：<https://arxiv.org/abs/2604.09588>
