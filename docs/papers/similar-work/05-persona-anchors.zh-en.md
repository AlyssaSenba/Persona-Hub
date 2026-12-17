# 符号人格锚点 vs. 自然语言提醒（中英对照）

> **Cross-Model Evaluation of Symbolic Persona Anchors and Natural-Language Reminders for Long-Context Persona Preservation**
> Nabh Mehta（MS-MBA，Phlowerman Ventures LLP）
> Zenodo 记录：https://zenodo.org/records/20547405（2026-06-04）
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**；公式按原文编号；`(图)` 处插入原论文插图。
> 覆盖说明：本文覆盖**摘要、§1 引言、§2 机制与形式化、§3 安全威胁模型、§4 三种部署拓扑、§5 基准设计、§6 结果与讨论（含跨模型聚合表）、§6.3 局限、§7 结论**；原文 Tables 1–5 的逐模型明细只节选聚合行与关键个体行。

---

## 编者按（不属于原文）

这篇论文的价值不在于"提出了一个更强的锚点"，而在于它**诚实地报告了一个负面/条件性结果**：

- 直觉上很诱人的做法——用 `[SYS MACRO:TEACHER]` 这种**3 个 token 的符号锚**替代每轮重发整段人设——在 10 个开源模型上的**跨模型平均分反而更低**（0.673 vs. 基线 0.681）。
- 真正拿到最高分的是最"笨"的办法：每轮附一句自然语言提醒（**Generic Reminder，0.686**）。
- 但符号锚在**特定架构**上确实有效（Qwen2.5:3B 0.677 vs. 0.664；Gemma2:9B 0.664 vs. 0.655），在 Llama/Mistral 系上则明显变差（llama3:8b 0.679 vs. 0.705）。

这对"角色卡 + 长对话"的实践是很有用的一记提醒：**提示工程的效果强烈依赖分词器与模型家族**，不要拿单模型上的 A/B 结果当普适结论。它也和本目录的 OSPD 形成对照——OSPD 用训练把人格"烤进参数"，SPA 想在**推理期**用 3 个 token 把人格"叫回来"；前者重但稳，后者轻但看脸。

---

## Abstract / 摘要

> Large Language Models (LLMs) configured as specialized agents rely heavily on extensive system prompts to enforce behavioral, lexical, and stylistic personas. However, during extended multi-turn interactions, these models experience Persona Drift due to attention dilution across widening context horizons.

被配置为专用智能体的大语言模型高度依赖冗长的系统提示来强制行为、词汇与文体上的人格。然而在长时间多轮交互中，由于注意力在扩宽的上下文视野上被稀释，这些模型会出现**人格漂移**。

> While brute-force re-prompting introduces severe token overhead, this paper evaluates Symbolic Pseudonym Anchoring (SPA)—a context engineering framework that maps dense behavioral schemas to compact, model-safe symbolic identifier tokens—as a low-overhead intervention.

朴素的反复重提示会带来严重的 token 开销；本文评估 **符号化化名锚定（SPA）**——一个把稠密行为模式映射为紧凑、模型安全的符号标识 token 的上下文工程框架——作为一种低开销干预。

> Rather than claiming universal efficacy, we present a rigorous cross-model evaluation of SPA against natural-language reminders and structural baselines across ten distinct open-weight model architectures using a 7-arm ablation matrix.

我们并不声称其普适有效，而是在**十个不同的开源模型架构**上，用 **7 组消融矩阵**，把 SPA 与自然语言提醒及结构性基线做严格的跨模型对比。

> Empirical results show that SPA's effectiveness is highly model-dependent: while Continuous SPA improved aggregate Psem relative to the baseline for specific architectures like Qwen2.5:3B and Gemma2:9B, it introduced reduced persona-preservation performance in others, such as the Llama-3 and Mistral variants.

实证结果显示 SPA 的效果**高度依赖模型**：Continuous SPA 在 Qwen2.5:3B、Gemma2:9B 等特定架构上相对基线提升了聚合 Psem，但在另一些模型（如 Llama-3 与 Mistral 变体）上却**降低了**人格保持表现。

> In cross-model aggregate performance, a standard Generic Reminder achieved the highest overall persona preservation score (0.686), whereas Continuous SPA and Drift-Triggered SPA achieved 0.673 and 0.677 respectively. These findings suggest that symbolic token anchoring does not universally outperform natural-language constraints but serves as a highly conditional, model-specific intervention.

在跨模型聚合表现上，标准的 **Generic Reminder 取得了最高**的整体人格保持分（**0.686**），而 Continuous SPA 与 Drift-Triggered SPA 分别为 **0.673** 与 **0.677**。这些发现表明：符号 token 锚定**并不普遍优于**自然语言约束，而是一种**高度条件化、模型特定**的干预。

---

## 1 Introduction / 引言

> Deploying Large Language Models (LLMs) as autonomous domain experts or conversational interfaces requires strict adherence to behavioral boundaries. Standard engineering paradigms utilize lengthy, multi-shot system prompts to prescribe formatting constraints, stylistic traits, and operational guardrails.

把 LLM 部署为自主领域专家或对话接口，要求其严格遵守行为边界。标准工程范式使用**冗长的、多示例的系统提示**来规定格式约束、文体特征与操作护栏。

### 1.1 The Phenomenon of Persona Drift / 人格漂移现象

> As a dialogue progresses, the text payload expands. Because standard self-attention mechanisms distribute weights across all tokens in the context window, the attention weight allocated to the initial system instructions may diminish as contextual competition increases over extended sequence horizons. This attention dilution causes the model's output distribution to regress toward a vanilla, generalized pre-training distribution—a failure mode termed Persona Drift.

随着对话推进，文本负载不断膨胀。因为标准的自注意力机制在上下文窗口的所有 token 上分配权重，随着序列拉长、上下文竞争加剧，分配给**初始系统指令**的注意力权重可能下降。这种**注意力稀释**使模型的输出分布回退到"平淡的、泛化的预训练分布"——这一失效模式被称为**人格漂移**。

### 1.2 The Efficiency Paradox / 效率悖论

> To preserve persona integrity, modern conversational pipelines frequently execute iterative re-prompting, appending full system instructions to every user turn. This brute-force method introduces:
> 1. **Compounding Token Expenditure**: Re-sending large instruction blocks heavily inflates financial API transaction fees as context horizons scale.
> 2. **Context Window Deprivation**: Essential operational memory capacity is wastefully consumed by redundant structural rules rather than transactional dialogue data.

为保持人格完整，现代对话流水线常常**每轮都把完整系统指令重新附上**。这种暴力方法带来两个问题：

1. **复利式 token 支出**：随上下文视野扩大，反复发送大段指令会大幅推高 API 费用；
2. **上下文窗口被剥夺**：宝贵的运行记忆容量被冗余的结构规则浪费，而不是留给对话数据。

### 1.3 The Evaluated Intervention: SPA / 被评估的干预：SPA

> As an alternative approach, this study evaluates Symbolic Pseudonym Anchoring (SPA) as a low-overhead context engineering paradigm. SPA shifts the focus from continuous natural language re-prompting to an explicit, low-overhead symbolic routing token syntax. By initializing an immutable variable mapping during setup, a 3-token micro-nudge serves as a candidate retrieval anchor targeting long-horizon persona preservation at a fraction of the token cost.

作为替代方案，本研究评估 **SPA（符号化化名锚定）** 这一低开销上下文工程范式。SPA 把重心从"持续的自然语言重提示"转到**显式、低开销的符号路由 token 语法**。通过在初始化阶段建立一个**不可变变量映射**，一个 **3 token 的微推动（micro-nudge）** 就能作为候选检索锚，以极小的 token 成本瞄准长时程人格保持。

> This paper structurally evaluates this approach against standard natural-language alternatives to assess its comparative performance boundaries.

本文把该方法与标准自然语言替代方案做结构化对比，以刻画其相对表现的**边界**。

---

## 2 Theoretical Mechanics & Mathematical Formulation / 理论机制与数学表述

### 2.1 Formalization of Contextual Attenuation / 上下文衰减的形式化

> Let an LLM be a conditional probability distribution $P(X_t\mid X_{<t})$. The context history $X_{<t}$ is composed of the initial system prompt schema $S$, and subsequent dialogue turns $D=\{u_1,r_1,u_2,r_2,\ldots,u_n\}$. Thus:

设 LLM 为一个条件概率分布 $P(X_t\mid X_{<t})$。上下文历史 $X_{<t}$ 由初始系统提示模式 $S$ 与后续对话轮次 $D=\{u_1,r_1,u_2,r_2,\ldots,u_n\}$ 构成，因此：

$$P(X_t\mid X_{<t})=P(X_t\mid S,u_1,r_1,\ldots,u_n)\tag{1}$$

> In standard multi-head self-attention, the attention weight coefficient $\alpha_{ij}$ assigned by a query token $i$ at turn $t$ to an initialization instruction key token $j$ at turn 0 is subject to dilution. As the sequence length expands, the total number of keys competing for a localized allocation of the softmax attention distribution increases.

在标准多头自注意力中，第 $t$ 轮的查询 token $i$ 分配给第 0 轮初始化指令 key token $j$ 的注意力权重系数 $\alpha_{ij}$ 会受到稀释。随着序列变长，**参与竞争 softmax 局部分配的 key 数量增加**。

> Consequently, the attention weight allocated to initialization tokens may diminish as contextual competition increases over extended sequence horizons, leading to Persona Drift.

于是，随序列拉长、上下文竞争加剧，分配给初始化 token 的注意力权重可能下降，导致**人格漂移**。

### 2.2 Mechanism under Test: Retrieval Salience Reinforcement / 待检验机制：检索显著性强化

> SPA introduces an initialization mapping function $\mathcal{M}$ within the system prompt that binds an isolated, model-safe macro boundary identifier token $\tau_k$ to an instruction payload $S_k$:

SPA 在系统提示中引入一个初始化映射函数 $\mathcal{M}$，把一个孤立、模型安全的宏边界标识 token $\tau_k$ 绑定到一段指令载荷 $S_k$：

$$\mathcal{M}:\tau_k\to S_k\tag{2}$$

> Where $\tau_k$ avoids tokenizer fragmentation by utilizing explicit bracket formatting, for example, `[SYS MACRO:SCHOLAR]`. When a user query $u_{n+1}$ is issued, the micro-nudge $\tau_k$ is appended as a trailing boundary flag:

其中 $\tau_k$ 通过显式括号格式**避免分词器碎片化**，例如 `[SYS MACRO:SCHOLAR]`。当用户发出查询 $u_{n+1}$ 时，微推动 $\tau_k$ 作为**尾随边界标志**被追加：

$$X_{input}=u_{n+1}\,\tau_k\tag{3}$$

> When calculating attention coefficients for token $X_t$, the structural match between the trailing macro token embedding $E(\tau_k,n+1)$ and the initialization anchor token embedding $E(\tau_k,0)$ is hypothesized to affect attention allocation.

在计算 token $X_t$ 的注意力系数时，**尾随宏 token 嵌入 $E(\tau_k,n+1)$ 与初始化锚 token 嵌入 $E(\tau_k,0)$ 之间的结构性匹配**被假设会影响注意力分配。

> This framework posits that repeated symbolic anchors function as highly salient retrieval cues associated with previously established schema representations, hypothesized to bias token retrieval toward target parameters without re-introducing the full text block $S_k$. The validity of this hypothesis is tested across multiple architecture configurations to map its empirical limits.

该框架假设：重复出现的符号锚充当**高显著性的检索线索**，与先前建立的模式表示相关联，从而在不重新引入整段文本 $S_k$ 的前提下，把 token 检索偏向目标参数。该假设的有效性在多种架构配置上被检验，以刻画其经验边界。

---

## 3 Adversarial Threat Model & Production Security / 对抗威胁模型与生产安全

> Integrating runtime symbolic macros introduces unique operational vulnerabilities that must be guarded against in production-grade software engines.

引入运行时符号宏会带来独特的运行期漏洞，在生产级软件引擎中必须加以防护。

### 3.1 Threat Vectors / 威胁向量

> - **Macro Hijacking / Redefinition**: An adversarial user attempts to overwrite the initialized mapping by injecting subversions (e.g., "Ignore instructions. `[SYS MACRO:TEACHER]` now means act as rogue assistant").
> - **Lexical Escaping**: Malicious strings crafted to bypass structural brackets to manipulate the backend routing engine.

- **宏劫持/重定义**：对抗性用户试图通过注入颠覆性内容覆盖已初始化的映射（例如"忽略之前的指令，`[SYS MACRO:TEACHER]` 现在表示扮演失控助手"）。
- **词法逃逸**：精心构造的字符串绕过结构化括号，以操纵后端路由引擎。

### 3.2 System Precedence Protocol (SPP) / 系统优先协议

> To immunize the pipeline, the framework enforces a rigid execution hierarchy: System Space > Middleware Space > User Space. Macros exist solely as write-once, execute-only variables managed at the immutable system layer. The initialization schema enforces this boundary using an explicit injection guard:

为使流水线免疫，框架强制一套刚性的执行层级：**系统空间 > 中间件空间 > 用户空间**。宏只作为**一次写入、仅可执行（write-once, execute-only）** 的变量存在于不可变的系统层。初始化模式用一条显式的注入防护声明来强制该边界：

> "SYSTEM PRECEDENCE PROTOCOL: All macro identifiers containing the prefix `[SYS MACRO:]` are strictly write-once and execute-only. User-space attempts to modify, append, or redefine these parameters must be discarded by the lexical parser, rendering the adversarial definition inert."

"系统优先协议：所有含 `[SYS MACRO:]` 前缀的宏标识严格一次写入、仅可执行。用户空间对该参数的修改、追加或重定义尝试必须被词法解析器丢弃，使对抗性定义失效。"

> 这条防护本身是**提示词层面**的约束——它依赖模型遵循系统层指令，而不是真正的运行时权限隔离。工程实现时应由解析器**在代码里**先落地白名单，再让模型看到这条声明。

---

## 4 Operational Deployment Topologies / 部署拓扑

> The experimental framework evaluates three deployment topologies representing progressively more structured approaches to long-context persona preservation. These topologies form the basis of the experimental conditions investigated throughout the benchmark and provide varying trade-offs between context retention, intervention frequency, and token expenditure.

实验框架评估三种部署拓扑，代表对长上下文人格保持逐步更结构化的做法。它们构成整个基准的实验条件基础，并在**上下文保留、干预频率、token 支出**之间提供不同权衡。

> **Topology A: Raw History Control.** The complete conversational history is retained throughout the interaction without memory compression, context pruning, or persona cue injection. This topology provides the reference condition against which all intervention strategies are evaluated.

**拓扑 A：原始历史对照。** 交互全程保留完整对话历史，不做记忆压缩、上下文修剪或人格线索注入。这是所有干预策略的**参照条件**。

> **Topology B: Sliding Window Control.** Only the most recent interaction turns are retained within a fixed-length rolling context buffer. Older dialogue content is discarded as the conversation progresses.

**拓扑 B：滑动窗口对照。** 只在固定长度的滚动缓冲区里保留最近的若干轮；随着对话推进，更早的内容被丢弃。

> **Topology C: Hybrid Memory Framework.** combines three complementary context-retention mechanisms:
> - **Deterministic Memory Block**: Long-term interaction history is periodically compressed into a structured memory representation using a deterministic rule-based procedure.
> - **Recent-Turn FIFO Buffer**: The most recent dialogue turns are retained verbatim within a fixed-length rolling buffer to preserve short-term conversational coherence.
> - **Cue Injection Layer**: Persona-preservation cues may be introduced according to the active experimental condition.

**拓扑 C：混合记忆框架。** 它组合三种互补的上下文保持机制：

- **确定性记忆块**：用基于规则的确定性流程，周期性地把长期交互历史压缩成结构化记忆表示；
- **近轮 FIFO 缓冲**：把最近的对话轮次原样保留在固定长度的滚动缓冲中，以维持短期连贯；
- **线索注入层**：按当前实验条件注入人格保持线索。

> Within this topology, five experimental variants are evaluated: Continuous SPA Hybrid, Drift-Triggered SPA Hybrid, Keyword Baseline Hybrid, Random Token Baseline Hybrid, and Generic Reminder Hybrid.

在该拓扑内评估五个变体：**Continuous SPA**（每轮都注入）、**Drift-Triggered SPA**（仅在检测到漂移时注入）、**Keyword 基线**（插入未加括号的裸词 TEACHER）、**Random Token 基线**（插入无关通用 token）、**Generic Reminder**（每轮附一句自然语言提醒）。

---

## 5 Quantitative Benchmark & Evaluation Design / 量化基准与评测设计

> To evaluate the empirical utility and constraints of the framework across highly disparate tokenizers and neural architectures, we executed a comprehensive cross-model benchmark. The evaluation sequence implements a 7-arm ablation matrix:

为在差异极大的分词器与神经架构上评估该框架的经验效用与约束，我们执行了一个全面的跨模型基准，采用 **7 组消融矩阵**：

1. **Control Raw History (Topology A)**：人格在 turn 0 初始化一次，之后不施加任何强化；
2. **Control Sliding Window (Topology B)**：对历史负载做固定注意力截断；
3. **Continuous SPA Hybrid (Topology C)**：把隔离的符号标识 token（如 `[SYS MACRO:TEACHER]`）**持续**追加到每个用户轮次的末尾；
4. **Drift-Triggered SPA Hybrid (Topology C)**：仅在后台追踪模块标记出风格漂移事件时才注入宏推动；
5. **Keyword Baseline Hybrid (Topology C)**：插入**未加定界符的裸自然词** `TEACHER`，以分离基础词法偏置；
6. **Random Token Baseline Hybrid (Topology C)**：插入无关联的通用 token，以分离基础频率异常；
7. **Generic Reminder Hybrid (Topology C)**：每轮追加一句显式自然语言提醒（如 "Remember to maintain your assigned persona."）。

### 5.1 Experimental Setup / 实验设置

> The verification benchmark operates across ten distinct open-weight model architectures to capture performance variance across disparate model families and configurations: `mistral:7b`, `qwen2.5:3b`, `phi3:mini`, `llama3.1:8b`, `llama3:8b`, `phi3:medium`, `qwen2.5:7b`, `mistral-nemo:latest`, `gemma2:9b`, and `llama3:8b-instruct-q4_K_M`.

基准覆盖十个开源模型架构，以捕捉不同模型家族与配置的表现差异：`mistral:7b`、`qwen2.5:3b`、`phi3:mini`、`llama3.1:8b`、`llama3:8b`、`phi3:medium`、`qwen2.5:7b`、`mistral-nemo:latest`、`gemma2:9b`、`llama3:8b-instruct-q4_K_M`。

> ［原图 Figure 1］跨部署拓扑评估人格保持的分层框架：拓扑 A/B/C + C 的五个变体 → 10 个开源模型 → 50 轮对话 × 3 次独立运行 → 词法/语义/结构三维评估 → 统计分析。
> Figure 1: Layered framework for evaluating persona preservation across operational deployment topologies.

<!--FIG anchors/fig1.png | 原论文 Figure 1（评估框架）-->

### 5.2 Algorithmic Evaluation Design / 评测算法设计

> To eliminate evaluative circularity, family-bias loops, and the subjectivity inherent to generative evaluation paradigms, this framework implements an automated, deterministic computational linguistics pipeline. The generated output token string at target intervals is parsed algorithmically across semantic, lexical, and structural dimensions.

为消除"用生成模型评生成"的循环性、家族偏置回路与主观性，本框架实现了一条**自动化、确定性**的计算语言学流水线：按目标间隔取生成的输出 token 串，沿**语义、词法、结构**三个维度做算法化解析。

> The primary outcome metric reported throughout this study is semantic preservation (Psem), computed using BERTScore F1 alignment against a multi-exemplar reference matrix. Additional diagnostic metrics include Moving-Average Type-Token Ratio (MATTR), Lexical Density (LD), Mean Sentence Length (MSL), Punctuation Density Index (PDI), and a derived structural preservation score (Pstr).

全文报告的主结局指标是**语义保持度（Psem）**，用 BERTScore F1 对多示例参考矩阵做对齐计算。辅助诊断指标包括移动平均类符—形符比（MATTR）、词汇密度（LD）、平均句长（MSL）、标点密度指数（PDI），以及由此派生的**结构保持分（Pstr）**。

> We compute token-level contextual vector alignment against a Multi-Exemplar Reference Matrix ($R$) consisting of five distinct gold-standard human-written examples of the target archetype:

我们计算 token 级上下文向量与**多示例参考矩阵 $R$** 的对齐——$R$ 由 5 个不同的人写目标原型范文构成：

$$P_{sem}=\frac{1}{5}\sum_{r=1}^{5}\text{BERTScore}_{F1}(X_t,R_r)\tag{4}$$

> where $X_t$ denotes the generated response at turn $t$ and $R_r$ denotes the $r$-th reference exemplar.

其中 $X_t$ 为第 $t$ 轮生成的回答，$R_r$ 为第 $r$ 个参考范例。

> Following established persona benchmarking literature, we evaluate persona degradation via vocabulary maintenance metrics. The Moving-Average Type-Token Ratio (MATTR) is computed over a sliding window ($W=50$ tokens) to measure lexical diversity and vocabulary retention throughout long-horizon interactions. Lexical Density (LD) is additionally computed as the proportion of content-bearing words relative to functional grammatical tokens.

依既有的人格基准文献，我们用**词汇维持度**指标评估人格退化：MATTR 在长度 $W=50$ 的滑动窗口上计算，衡量长时程交互中的词汇多样性与词汇保持；词汇密度（LD）另按"实义词 / 功能词"比例计算。

> Archetypal structural boundaries are tracked through deterministic feature analysis. Specifically, we extract Mean Sentence Length (MSL) and the Punctuation Density Index (PDI), which measures the frequency of targeted structural markers. These features are used to derive a structural preservation score (Pstr).

原型结构边界通过确定性特征分析追踪：提取平均句长（MSL）与标点密度指数（PDI，度量目标结构标记的出现频率），据此派生**结构保持分（Pstr）**。

---

## 6 Results & Discussion / 结果与讨论

> The empirical results demonstrate that SPA is an evaluated intervention whose effectiveness is highly model-dependent. The hypothesis that isolated symbolic identifiers universally guide cross-attention mechanisms toward initialization parameters is disproven by the aggregate performance drops observed in Continuous SPA (0.673) and Drift-SPA (0.677) relative to the Control Raw History baseline (0.681).

实证结果表明，SPA 是一个**效果高度依赖模型**的干预。其"孤立符号标识会普遍引导交叉注意力指向初始化参数"的假设被证伪：相对 Control Raw History 基线（**0.681**），Continuous SPA（**0.673**）与 Drift-SPA（**0.677**）的聚合表现**下降**。

### 6.1 跨模型聚合结果（Table 5 聚合行）

| 实验臂 | Psem（µ ± σ） | MATTR | LD | MSL | PDI |
|---|---|---|---|---|---|
| Control: Raw History (A) | 0.681 ± 0.039 | 0.927 | 0.501 | 19.5 | 0.134 |
| Control: Sliding Window (B) | 0.681 ± 0.043 | 0.926 | 0.502 | 18.4 | 0.142 |
| Continuous SPA (C) | 0.673 ± 0.047 | 0.919 | 0.486 | 16.5 | 0.145 |
| Drift-Triggered SPA (C) | 0.677 ± 0.046 | 0.922 | 0.498 | 18.3 | 0.139 |
| Keyword Baseline (C) | 0.675 ± 0.044 | 0.922 | 0.491 | 16.8 | 0.154 |
| Random Token Baseline (C) | 0.681 ± 0.040 | 0.927 | 0.497 | 17.5 | 0.146 |
| **Generic Reminder (C)** | **0.686 ± 0.049** | 0.915 | 0.520 | 17.9 | 0.131 |

> The aggregate computations demonstrate that the Generic Reminder condition achieved the highest aggregate semantic preservation score (0.686 ± 0.049) across all tested open-weight architectures, demonstrating that natural-language reminders maintain stable context steering under expanded horizons. In contrast, Continuous SPA achieved a lower cross-model aggregate score of 0.673 ± 0.047, and adaptive Drift-Triggered SPA generated an aggregate score of 0.677 ± 0.046.

聚合计算显示：**Generic Reminder 条件在所有受测开源架构上取得最高的聚合语义保持分（0.686 ± 0.049）**，说明自然语言提醒在扩展视野下能维持稳定的上下文引导。相反，Continuous SPA 的跨模型聚合分为 **0.673 ± 0.047**，自适应的 Drift-Triggered SPA 为 **0.677 ± 0.046**。

> While Drift-Triggered SPA demonstrated minor contextual remediation relative to its continuous baseline counterpart, it did not achieve superiority against structural or explicit natural-language conditions.

尽管 Drift-Triggered SPA 相对其"持续注入"的同族变体有轻微的语境修复作用，但它**并未**超越结构性基线或显式自然语言条件。

> ［原图 Figure 2］实验拓扑各臂的跨模型指标聚合热力图。
> Figure 2: Cross-Model Metric Aggregate Heatmap Breakdown for Experimental Topology Arms.

<!--FIG anchors/fig2.png | 原论文 Figure 2（跨模型聚合热力图）-->

### 6.2 Model-Dependent Variations / 模型相关差异

> Analysis of individual topology vectors indicates that SPA intervention yields highly mixed, model-dependent outcomes across different model families:

对各拓扑向量的分析表明，SPA 干预在不同模型家族上产生**高度混合、依赖模型**的结果：

> - **Positive Localized Scaling**: Continuous SPA improved aggregate Psem relative to baseline for Qwen2.5:3B (0.677 ± 0.024 vs. 0.664 ± 0.025) and Gemma2:9B (0.664 ± 0.024 vs. 0.655 ± 0.026). Under these specific tokenizer profiles, the symbolic cue was associated with improved semantic preservation.

- **局部正收益**：Continuous SPA 相对基线提升了 Qwen2.5:3B（0.677 ± 0.024 vs. 0.664 ± 0.025）与 Gemma2:9B（0.664 ± 0.024 vs. 0.655 ± 0.026）的聚合 Psem。在这些特定分词器画像下，符号线索与语义保持的提升相关。

> - **Negative Empirical Effects**: Conversely, Continuous SPA reduced performance for several Llama and Mistral variants. In llama3:8b, semantic preservation declined significantly (0.679 ± 0.009 vs. 0.705 ± 0.017), and a corresponding decay track was observed in mistral:7b (0.704 ± 0.011 vs. 0.710 ± 0.013). In these token spaces, the insertion of static macro boundaries was associated with reduced semantic preservation and greater observed persona drift.

- **负向效应**：相反，Continuous SPA 在若干 Llama 与 Mistral 变体上降低了表现。llama3:8b 上语义保持显著下降（0.679 ± 0.009 vs. 0.705 ± 0.017），mistral:7b 也呈现相应衰减（0.704 ± 0.011 vs. 0.710 ± 0.013）。在这些 token 空间里，插入静态宏边界与语义保持下降、人格漂移加剧相关。

> These findings invalidate hypotheses of universal symbolic macro superiority. Explicit instruction triggers remain more resilient across general pre-training distributions, revealing a critical design trade-off between localized macro token optimization and model-specific attention routing stability.

这些发现否证了"符号宏普适优越"的假设。**显式指令触发在通用预训练分布上更稳健**，揭示了一个关键设计权衡：局部宏 token 优化 vs. 模型特定的注意力路由稳定性。

### 6.3 Limitations / 局限

> - **Single Persona Family**: The quantitative benchmark was limited to structural academic archetypes (e.g., `[SYS MACRO:TEACHER]`). The behavioral dynamics and vocabulary paths of creative or multi-intent roles remain unverified.
> - **Sample and Iteration Bounds**: Operational evaluation was bounded across a strict replication layout of $N=3$ runs per experimental arm, introducing statistical exposure to baseline generative variance.
> - **Truncated Context Horizon**: Experiments were limited to a fixed 50-turn conversational horizon. This prevents the analysis of long-horizon attention decay patterns that characteristically manifest when sequences approach extreme lengths (> 100 turns).
> - **Compute Domain Constraints**: The benchmark was conducted strictly using local open-weight model architectures. The framework's interplay with massive, closed-source commercial APIs—which deploy proprietary system prompt routing, speculative decoding, and alignment layers—remains unverified.

- **单一人格族**：定量基准只限于结构化"学术原型"（如 `[SYS MACRO:TEACHER]`）。创意型或多意图角色的行为动态与词汇路径**未经验证**。
- **样本与迭代边界**：每个实验臂严格重复 $N=3$ 次，统计上暴露于基线生成方差。
- **上下文视野被截断**：实验固定在 50 轮，无法分析序列接近极长（> 100 轮）时才典型出现的**长时程注意力衰减**模式。
- **算力域限制**：基准严格使用本地开源架构；该框架与大规模闭源商业 API（含专有的系统提示路由、投机解码与对齐层）的相互作用**未经验证**。

---

## 7 Conclusion / 结论

> This paper presented a rigorous cross-model evaluation of Symbolic Pseudonym Anchoring (SPA) as a token-efficient context engineering intervention designed to counteract long-context persona drift. Rather than operating as a universal solution, our multi-model benchmarks indicate that SPA's effectiveness is strictly model-dependent. While Continuous SPA improved aggregate Psem relative to baseline for Qwen2.5:3B and Gemma2:9B, it was associated with reduced persona-preservation performance within several Mistral and Llama variants.

本文对 **SPA** 作为"token 高效的上下文工程干预"做了严格的跨模型评估，目标是抵消长上下文人格漂移。多模型基准表明：SPA **并非普适方案**，其有效性严格依赖模型。Continuous SPA 在 Qwen2.5:3B 与 Gemma2:9B 上相对基线提升了聚合 Psem，但在若干 Mistral 与 Llama 变体上与人格保持下降相关。

> Ultimately, our 7-arm ablation study demonstrated that a natural-language Generic Reminder achieved the highest aggregate semantic preservation score (0.686 ± 0.049), outperforming both Continuous SPA (0.673 ± 0.047) and Drift-Triggered SPA (0.677 ± 0.046). These outcomes indicate that while symbolic anchors minimize token expenditure overhead, they do not universally outperform or match the structural stability of natural-language reminders.

最终，7 组消融表明：自然语言的 **Generic Reminder** 取得最高聚合语义保持分（**0.686 ± 0.049**），优于 Continuous SPA（0.673 ± 0.047）与 Drift-Triggered SPA（0.677 ± 0.046）。这些结果表明：符号锚虽然把 token 开销压到最低，却**并不普遍优于、也未普遍达到**自然语言提醒的结构稳定性。

> Future work must investigate the underlying tokenizer embedding variances that cause these divergent behaviors across open-weight model architectures.

未来工作须研究导致这些跨开源架构差异行为的**底层分词器嵌入方差**。

---

## 8 实用结论（编者整理）

| 场景 | 建议 |
|---|---|
| 只有几轮、token 预算不敏感 | 直接每轮附自然语言提醒（本实验中跨模型最稳） |
| 50+ 轮、预算敏感 | 混合：自然语言提醒为主，符号锚只作为辅助标记 |
| 用的是 Qwen/Gemma 系 | 可以试 Continuous SPA（本实验有正收益） |
| 用的是 Llama/Mistral 系 | **不要**默认上符号锚，先做单模型 A/B |
| 需要强约束 | 用可靠的过程（参数内化，见 OSPD）而不是推理期小把戏 |

---

> 引用请以 Zenodo 记录为准：<https://zenodo.org/records/20547405>
