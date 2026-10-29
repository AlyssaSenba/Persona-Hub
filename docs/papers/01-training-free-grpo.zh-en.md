# Training-Free GRPO 全文（中英对照）

> **Training-Free Group Relative Policy Optimization**
> Yuzheng Cai, Siqi Cai, Yuchen Shi, Zihan Xu, Lichao Chen, Yulei Qin, Xiaoyu Tan, Gang Li, Zongyi Li, Haojia Lin, Yong Mao, Ke Li, Xing Sun
> 腾讯优图实验室（Tencent Youtu Lab）、复旦大学、厦门大学
> arXiv:2510.08191v1（2025-10-09）｜HTML 版：https://arxiv.org/html/2510.08191v1
> 代码：https://github.com/TencentCloudADP/youtu-agent/tree/training_free_GRPO
>
> 本文是作者对照 arXiv HTML 版逐段转写的中英对照本：**引用块（`>`）为英文原文，紧随其后的常规段落为中文译文**。公式、表格数值、超参数保持原文；原文插图未内嵌（HTML 版图片无法直接转载），图注照译并标注 `［图 N］`。参考文献保留英文原样。文末附有编者按与阅读提示，不属于原文。

---

## 编者按（不属于论文原文）

这篇论文的核心主张可以用一句话概括：**把 GRPO 从"参数空间"搬到"上下文空间"**。它不再更新模型权重，而是维护一个外部"经验库"（ experiential knowledge ），用 GRPO 的多路采样 + 组内相对比较机制，让 LLM 自己"复盘"出一段段自然语言经验，再把经验注入提示词，从而改变模型输出分布。

三个关键设计点值得先记住：

1. **语义优势（semantic advantage）替代数值优势（numerical advantage）**：原版 GRPO 用 `(r_i - mean)/std` 算标量优势去算梯度；这里把同一组 rollout 的摘要交给 LLM，让它用自然语言写出"为什么这条对、那条错"，形成可读的经验条目。
2. **经验库的四类操作**：Add / Delete / Modify / Keep —— 相当于把"梯度更新"换成"对经验库做增删改"。
3. **组内必须同时有成功与失败样本才产出经验**：因为当组内奖励全相同（std=0）时 GRPO 的优势也是 0，此项对应关系被显式保留。

第 4 节的对照实验最能说明这篇论文的立场：参数量化微调会带来"领域专精税"（ReTool 在数学上很强，迁到网页检索只剩 18.3%），而上下文空间的"经验插件"可以同时挂在同一个冻结模型上，按需切换。

---

## Abstract / 摘要

> Recent advances in Large Language Model (LLM) agents have demonstrated their promising general capabilities. However, their performance in specialized real-world domains often degrades due to challenges in effectively integrating external tools and specific prompting strategies. While methods like agentic reinforcement learning have been proposed to address this, they typically rely on costly parameter updates, for example, through a process that uses Supervised Fine-Tuning (SFT) followed by a Reinforcement Learning (RL) phase with Group Relative Policy Optimization (GRPO) to alter the output distribution. However, we argue that LLMs can achieve a similar effect on the output distribution by learning experiential knowledge as a token prior, which is a far more lightweight approach that not only addresses practical data scarcity but also avoids the common issue of overfitting. To this end, we propose Training-Free Group Relative Policy Optimization (Training-Free GRPO), a cost-effective solution that enhances LLM agent performance without any parameter updates.

大语言模型（LLM）智能体近期展现出很强的通用能力。然而在专业化的真实场景中，它们往往表现下滑，原因在于难以有效整合外部工具与特定提示策略。为弥合这一差距，已有工作提出"智能体强化学习"（agentic RL），但这类方法通常依赖昂贵的参数更新——例如先做监督微调（SFT），再用组相对策略优化（GRPO）做强化学习来改变输出分布。我们认为，LLM 也可以通过把"经验知识"学习为一种 **token 先验** 来达到类似的输出分布改变效果；这条路径轻量得多，既缓解了数据稀缺，又规避了常见的过拟合问题。为此我们提出 **Training-Free GRPO（免训练组相对策略优化）**：一种不需要任何参数更新、成本很低的 LLM 智能体性能提升方案。

> Our method leverages the group relative semantic advantage instead of numerical ones within each group of rollouts, iteratively distilling high-quality experiential knowledge during multi-epoch learning on a minimal ground-truth data. Such knowledge serves as the learned token prior, which is seamlessly integrated during LLM API calls to guide model behavior. Experiments on mathematical reasoning and web searching tasks demonstrate that Training-Free GRPO, when applied to DeepSeek-V3.1-Terminus, significantly improves out-of-domain performance.

我们的方法在每一组 rollout 内部使用 **组相对语义优势**（group relative semantic advantage）而不是数值优势，在极少量的有标注数据上做多轮（multi-epoch）学习，迭代地蒸馏出高质量的经验知识。这些知识即"学到的 token 先验"，在调用 LLM API 时无缝注入，用来引导模型行为。在数学推理与网页检索任务上的实验表明：把 Training-Free GRPO 应用到 DeepSeek-V3.1-Terminus 上，可以显著提升其 **域外**（out-of-domain）表现。

> With just a few dozen training samples, Training-Free GRPO outperforms fine-tuned small LLMs with marginal training data and cost.

仅用几十条训练样本，Training-Free GRPO 就以极少的数据与成本超过了微调过的小型 LLM。

> ［图 1］把 Training-Free GRPO 用在纯提示（无工具）与 ReAct（有工具）两种配置上，都能在 AIME 基准上提升 Mean@32（模型为 DeepSeek-V3.1-Terminus）。相比微调一个 32B 模型，它在 671B 模型上消耗的训练数据与成本显著更低，是 RL 方法的高性价比替代。
> Figure 1: Applying Training-Free GRPO on both prompting (without tools) and ReAct [1] (with tools) achieve improved Mean@32 on AIME benchmarks [2] with DeepSeek-V3.1-Terminus [3]. It consumes significantly fewer training data and lower costs on the 671B LLM than fine-tuning a 32B model [4], serving as a cost-effective alternative to RL methods.

---

## 1 Introduction / 引言

> Large Language Models (LLMs) are emerging as powerful general-purpose agents capable of interacting with complex, real-world environments. They have shown remarkable capabilities across a wide range of tasks, including complex problem-solving [4, 5, 6], advanced web research [7, 8, 9, 10], code generation and debugging [11, 12], and proficient computer use [13, 14, 15].

大语言模型正在成为能够与复杂真实环境交互的强大通用智能体，在广泛任务上表现出众：复杂问题求解 [4, 5, 6]、进阶网页调研 [7, 8, 9, 10]、代码生成与调试 [11, 12]，以及熟练的计算机操作 [13, 14, 15]。

> Despite their impressive capabilities, LLM agents often underperform in specialized, real-world domains. These scenarios typically demand the integration of external tools (e.g., calculators, APIs, databases), along with domain-specific task definitions and prompting strategies. Deploying a general-purpose agent out-of-the-box in such settings often results in suboptimal performance due to limited familiarity with domain-specific requirements or insufficient exposure to necessary tools.

尽管能力亮眼，LLM 智能体在专业化的真实领域里常常表现不佳。这类场景通常要求整合外部工具（如计算器、API、数据库），并配合领域特定的任务定义与提示策略。把一个通用智能体"开箱即用"地丢进这种场景，往往会因为不熟悉领域特定要求、或对必需工具的接触不足而表现次优。

> To bridge this gap, agentic training has emerged as a promising strategy to facilitate the adaptation of LLM agents to specific domains and their associated tools [4, 7, 8, 16]. Recent advancements in agentic reinforcement learning (Agentic RL) approaches have employed Group Relative Policy Optimization (GRPO) [17] and its variants [18, 19, 20] to align model behaviors in the parameter space. Although these methods effectively enhance task-specific capabilities, their reliance on tuning LLM parameters poses several practical challenges:

为弥合差距，"智能体训练"成为一种有前景的策略，用以让 LLM 智能体适配特定领域及其工具 [4, 7, 8, 16]。近期智能体强化学习（Agentic RL）的进展采用 GRPO [17] 及其变体 [18, 19, 20]，在**参数空间**中对齐模型行为。这些方法确实有效提升了任务特定能力，但依赖调参也带来若干现实挑战：

> - **Computational Cost**: Even for smaller models, fine-tuning demands substantial computational resources, making it both costly and environmentally unsustainable. For larger models, the costs become prohibitive. Furthermore, fine-tuned models require dedicated deployment and are often limited to specific applications, rendering them inefficient for low-frequency use cases compared to more versatile general-purpose models.

- **算力成本**：即便是小模型，微调也需要可观的算力，既昂贵又不环保；大模型的成本更是不可承受。此外，微调后的模型需要专门部署，且往往只服务于特定应用，对低频使用场景而言，效率远不如更通用的通用模型。

> - **Poor Generalization**: Models optimized via parameter tuning often suffer from unsatisfactory cross-domain generalization, limiting their applicability to narrow tasks. Consequently, multiple specialized models must be deployed to handle a comprehensive set of tasks, significantly increasing system complexity and maintenance overhead.

- **泛化差**：经参数调优的模型往往跨域泛化不佳，只适用于很窄的任务。于是要覆盖一整套任务，就得部署多个专用模型，系统复杂度与运维负担显著上升。

> - **Data Scarcity**: Fine-tuning LLMs typically necessitates large volumes of high-quality, carefully annotated data, which are often scarce and prohibitively expensive to obtain in specialized domains. Additionally, with limited samples, models are highly susceptible to overfitting, leading to poor generalization.

- **数据稀缺**：微调 LLM 通常需要大量高质量、精细标注的数据，而在专业领域这类数据往往稀缺且获取成本高得离谱。样本有限时模型又极易过拟合，进一步恶化泛化。

> - **Diminishing Returns**: The prohibitive training costs usually compel existing approaches to fine-tune smaller LLMs with fewer than 32 billion parameters, due to resource constraints rather than optimal design choices. While larger models would be preferred, the computational expense of fine-tuning necessitates this compromise. Paradoxically, API-based or open-source larger LLMs often deliver better cost-performance ratios through scalability and continuous model updates. However, these general-purpose models underperform in specialized domains where fine-tuning is necessary, creating a cost-performance dilemma.

- **边际收益递减**：高昂的训练成本迫使现有方法只去微调 320 亿参数以下的小模型——这是资源约束下的妥协而非最优设计。人们当然更想要大模型，但微调的算力开销逼出了这个折中。矛盾之处在于：基于 API 的或开源的大模型，借助可扩展性与持续迭代，常常给出更好的性价比；但这些通用模型在"必须微调"的专业领域里又表现不佳，于是形成"性价比两难"。

> Such limitations inherent in parameter tuning motivate a fundamental research question: Is applying RL in parametric space the only viable approach? Can we enhance LLM agent performance in a non-parametric way with lower data and computational costs?

参数调优的这些固有局限引出一个根本性的研究问题：**在参数空间里做 RL 是唯一可行的路径吗？我们能否用非参数的方式、以更低的数据与算力成本提升 LLM 智能体的表现？**

> We answer this question affirmatively by proposing Training-Free Group Relative Policy Optimization (Training-Free GRPO), a novel and efficient method that improves LLM agent behavior in a manner similar to vanilla GRPO, while preserving the original model parameters unchanged.

我们的回答是肯定的：提出 **Training-Free GRPO** —— 一种新颖高效的方法，以类似原版 GRPO 的方式改善 LLM 智能体行为，同时保持原始模型参数不变。

> Our approach is motivated by the insight that LLMs already possess the fundamental capability to adapt to new scenarios, requiring only minimal practice through limited samples to achieve strong performance. Thus, instead of adapting their output distribution through parameter tuning, in-context learning [21] that leverages a lightweight token prior can also encapsulate experiential knowledge learned from a minimal training dataset.

我们的出发点是：LLM 本身已具备适应新场景的基础能力，只需通过有限样本做极少的"练习"就能达到很好的表现。因此，与其通过调参去改变输出分布，不如用**上下文学习** [21] 去承载一种轻量的 token 先验——它同样能封装从极小训练集中学到的经验知识。

> Training-Free GRPO retains the multi-epoch learning mechanism of vanilla GRPO. In each epoch, multiple outputs are generated to deliver a group of rollouts for every query, which helps to explore the policy space and evaluate potential strategies. While vanilla GRPO relies on gradient-based parameter updates to iteratively improve policy performance, Training-Free GRPO eliminates this requirement by employing inference-only operations using LLMs.

Training-Free GRPO 保留了原版 GRPO 的多轮学习机制。每个 epoch 里，对每个 query 生成多条输出，形成一组 rollout，用于探索策略空间、评估潜在策略。原版 GRPO 依赖基于梯度的参数更新来迭代提升策略表现，而 Training-Free GRPO 完全去掉这一要求，改用纯推理的 LLM 操作。

> At each optimization step, rather than calculating a numerical advantage for gradient ascent within each group of rollouts, our method leverages LLMs to introspect on each group and distill a semantic advantage. Such advantage refines external experiential knowledge and guide policy outputs based on evolving contextual priors, thereby achieving policy optimization effects without modifying any model parameters.

在每一步优化中，我们不再在每组 rollout 内计算用于梯度上升的数值优势，而是让 LLM 对每一组做**内省**，蒸馏出一个**语义优势**。该优势用于精炼外部经验知识，并基于不断演化的上下文先验引导策略输出——于是在不修改任何模型参数的前提下，实现了策略优化的效果。

> By evaluating challenging mathematical reasoning and interactive web searching tasks, we demonstrate that our method significantly enhances the performance of frozen policy models such as DeepSeek-V3.1-Terminus [3] with only dozens of training samples. It surpasses fine-tuned 32B models in performance while requiring only a fraction of the computational resources, offering a simple and much more efficient alternative to traditional fine-tuning techniques.

通过在具有挑战性的数学推理与交互式网页检索任务上评估，我们证明：仅用几十条训练样本，本方法就能显著提升 DeepSeek-V3.1-Terminus [3] 这类**冻结**策略模型的性能。它以只占零头的算力超过了微调过的 32B 模型，为传统微调提供了一个简单得多、也高效得多的替代方案。

> Our principal contributions are threefold:

我们的主要贡献有四点（原文写作 threefold，但实际列出四条，此处照录）：

> - **A New Training-Free RL Paradigm**: We introduce Training-Free GRPO, which shifts policy optimization from the parameter space to the context space by leveraging evolving experiential knowledge as token priors without gradient updates.

- **一种全新的免训练 RL 范式**：提出 Training-Free GRPO，把策略优化从参数空间迁移到上下文空间——用不断演化的经验知识充当 token 先验，完全不做梯度更新。

> - **Semantic Group Advantage**: We replace numerical group advantage in vanilla GRPO with semantic group advantage, enabling LLMs to introspect their own rollouts and continuously updating experiential knowledge at multiple optimization steps.

- **语义组优势**：用语义组优势替代原版 GRPO 的数值组优势，使 LLM 能内省自身的 rollout，并在多个优化步上持续更新经验知识。

> - **Data and Computational Efficiency**: Experiments confirm that Training-Free GRPO effectively enhances the performance of a frozen policy with minimal training samples, offering a practical and cost-effective alternative across different domains.

- **数据与算力效率**：实验证实 Training-Free GRPO 能用极少的训练样本有效提升冻结策略的表现，为不同领域提供了一个实用、高性价比的替代方案。

> - **Superior Generalization**: By leaving model parameters frozen and plugging in different token priors, our approach fully preserves the generalization power, eliminating the cost and complexity of deploying multiple fine-tuned specialists.

- **更优的泛化**：模型参数保持冻结、只替换不同的 token 先验，因此完整保留了模型的泛化能力，也免去了部署多个微调专家模型的成本与复杂度。

---

## 2 Training-Free GRPO / 方法

> In this section, we introduce our Training-Free GRPO, a method designed to replicate the alignment benefits of the GRPO algorithm without performing any gradient-based updates to the policy model's parameters.

本节介绍 Training-Free GRPO：它旨在复刻 GRPO 算法带来的对齐收益，但完全不对策略模型参数做任何基于梯度的更新。

> ［图 2］原版 GRPO 与 Training-Free GRPO 的对比。
> Figure 2: Comparison of vanilla GRPO and Training-Free GRPO.
>
> ［图 3］Training-Free GRPO 单步学习的示例。
> Figure 3: Example of a Training-Free GRPO learning step.

> **Vanilla GRPO.** As shown in Figure 2, the vanilla GRPO procedure operates by first generating a group of $G$ outputs $\{o_1,o_2,\dots,o_G\}$ for a given query $q$ using the current policy LLM $\pi_\theta$, i.e., $\pi_\theta(o_i\mid q)$. Each output $o_i$ is then independently scored with a reward model $\mathcal{R}$.

**原版 GRPO。** 如图 2 所示，原版 GRPO 的流程是：先用当前策略 LLM $\pi_\theta$ 对给定 query $q$ 生成一组 $G$ 条输出 $\{o_1,o_2,\dots,o_G\}$，即 $\pi_\theta(o_i\mid q)$；随后用奖励模型 $\mathcal{R}$ 对每条输出 $o_i$ 独立打分。

> Subsequently, with rewards $\mathbf{r}=\{r_1,\dots,r_G\}$, it calculates a group-relative advantage $\hat{A}_i=\frac{r_i-\text{mean}(\mathbf{r})}{\text{std}(\mathbf{r})}$ for each output $o_i$. By combining a KL-divergence penalty against a reference model, it constructs a PPO-clipped objective function $\mathcal{J}_{\text{GRPO}}(\theta)$, which is then maximized to update the LLM parameters $\theta$.

接着，依据奖励 $\mathbf{r}=\{r_1,\dots,r_G\}$，为每条输出 $o_i$ 计算组相对优势 $\hat{A}_i=\frac{r_i-\text{mean}(\mathbf{r})}{\text{std}(\mathbf{r})}$。再结合对参考模型的 KL 散度惩罚，构造 PPO 裁剪目标函数 $\mathcal{J}_{\text{GRPO}}(\theta)$，通过最大化它来更新 LLM 参数 $\theta$。

> Training-Free GRPO repurposes the core logic of this group-based relative evaluation but translates it into a non-parametric, inference-time process. Instead of updating the parameters $\theta$, we leave $\theta$ permanently frozen and maintain an external experiential knowledge $\mathcal{E}$, which is initialized to $\emptyset$.

Training-Free GRPO 沿用了这套"组内相对评估"的核心逻辑，但把它转译成一个非参数化的、推理期进行的过程。我们不更新参数 $\theta$，而是让 $\theta$ 永久冻结，并维护一份外部的**经验知识** $\mathcal{E}$，其初值为空集 $\emptyset$。

> **Rollout and Reward.** As shown in Figure 2, our rollout and reward process mirrors that of GRPO exactly. Given a query $q$, we perform a parallel rollout to generate a group of $G$ outputs $\{o_1,o_2,\dots,o_G\}$ using the LLM. Notably, while GRPO uses the current trainable policy $\pi_\theta$, our policy conditions on the experiential knowledge, $\pi_\theta(o_i|q,\mathcal{E})$. Identical to the standard GRPO setup, we score each output $o_i$ by the reward model $\mathcal{R}$ to obtain a scalar reward $r_i=\mathcal{R}(q,o_i)$.

**Rollout 与奖励。** 如图 2 所示，我们的 rollout 与奖励流程和 GRPO 完全一致。给定 query $q$，并行 rollout 生成一组 $G$ 条输出 $\{o_1,o_2,\dots,o_G\}$。值得注意的差别是：GRPO 用的是当前可训练策略 $\pi_\theta$，而我们的策略以经验知识为条件，即 $\pi_\theta(o_i|q,\mathcal{E})$。与标准 GRPO 设置一致，我们用奖励模型 $\mathcal{R}$ 给每条输出 $o_i$ 打分，得到标量奖励 $r_i=\mathcal{R}(q,o_i)$。

> **Group Advantage Computation.** To provide an optimization direction for policy parameters, vanilla GRPO computes a numerical advantage $\hat{A}_i$ that quantifies each output $o_i$'s relative quality within its group. Similarly, Training-Free GRPO performs an analogous comparison within each group but produces a group relative semantic advantage in the form of natural language experience, as shown in Figure 3.

**组优势计算。** 原版 GRPO 计算数值优势 $\hat{A}_i$，用来量化每条输出 $o_i$ 在其组内的相对质量，从而为策略参数提供优化方向。Training-Free GRPO 同样在组内做比较，但产出的是以自然语言经验形式表达的**组相对语义优势**，如图 3 所示。

> Since $\hat{A}_i=0$ when all $G$ outputs receive identical rewards (i.e., $\text{std}(\mathbf{r})=0$) in vanilla GRPO, we generate such semantic advantages only for groups with both clear winners and losers. Specifically, for each output $o_i$, we first ask the same LLM $\mathcal{M}$ to provide a corresponding summary $s_i=\mathcal{M}(p_{\text{summary}},q,o_i)$ separately, where $p_{\text{summary}}$ is a prompt template that incorporates the query $q$ and output $o_i$ to form a structured summarization request.

在原版 GRPO 中，当 $G$ 条输出奖励完全相同（即 $\text{std}(\mathbf{r})=0$）时 $\hat{A}_i=0$，因此我们只对**同时存在明确赢家与输家**的组生成语义优势。具体地，对每条输出 $o_i$，先让同一个 LLM $\mathcal{M}$ 单独给出对应摘要 $s_i=\mathcal{M}(p_{\text{summary}},q,o_i)$，其中 $p_{\text{summary}}$ 是把 query $q$ 与输出 $o_i$ 组装成结构化摘要请求的提示模板。

> Given the summaries $\{s_1,s_2,\dots,s_G\}$ and the current experiential knowledge $\mathcal{E}$, the LLM $\mathcal{M}$ articulates the reasons for the relative success or failure of the outputs, followed by extracting a concise natural language experience $A_{\text{text}}=\mathcal{M}(p_{\text{extract}},q,s_i,\mathcal{E})$, where $p_{\text{extract}}$ is another prompt template for experience extraction.

在拿到摘要 $\{s_1,s_2,\dots,s_G\}$ 和当前经验知识 $\mathcal{E}$ 之后，LLM $\mathcal{M}$ 阐述这些输出相对成功或失败的原因，随后抽取一条简洁的自然语言经验 $A_{\text{text}}=\mathcal{M}(p_{\text{extract}},q,s_i,\mathcal{E})$，其中 $p_{\text{extract}}$ 是用于经验抽取的另一个提示模板。

> This natural language experience $A_{\text{text}}$ serves as our semantic advantage, functionally equivalent to vanilla GRPO's $\hat{A}_i$, encoding the critical experiential knowledge of what actions lead to high rewards.

这条自然语言经验 $A_{\text{text}}$ 就是我们的语义优势，在功能上等价于原版 GRPO 的 $\hat{A}_i$：它编码了"哪些动作能带来高奖励"这一关键经验知识。

> **Optimization.** Whereas vanilla GRPO updates its model parameters $\theta$ via gradient ascent on $\mathcal{J}_{\text{GRPO}}(\theta)$ computed by all advantages in a single batch, we update our experience library $\mathcal{E}$ using all semantic advantages $A_{\text{text}}$ from the current batch. Specifically, given the existing experiences library $\mathcal{E}$, we prompt the LLM to generate a list of operations based on all these $A_{\text{text}}$, where each operation could be:

**优化。** 原版 GRPO 用单个 batch 内所有优势算出的 $\mathcal{J}_{\text{GRPO}}(\theta)$ 做梯度上升来更新参数 $\theta$；我们则用当前 batch 内所有语义优势 $A_{\text{text}}$ 来更新经验库 $\mathcal{E}$。具体地，给定现有经验库 $\mathcal{E}$，提示 LLM 基于这些 $A_{\text{text}}$ 生成一个操作列表，每个操作可以是：

> - **Add**: Directly append the experience described in $A_{\text{text}}$ to the experience library $\mathcal{E}$.
> - **Delete**: Based on $A_{\text{text}}$, remove a low-quality experience from the experience library $\mathcal{E}$.
> - **Modify**: Refine or improve an existing experience in the experience library $\mathcal{E}$ based on insights from $A_{\text{text}}$.
> - **Keep**: The experience library $\mathcal{E}$ remains unchanged.

- **Add（新增）**：把 $A_{\text{text}}$ 描述的经验直接追加到经验库 $\mathcal{E}$。
- **Delete（删除）**：依据 $A_{\text{text}}$，从经验库 $\mathcal{E}$ 中移除一条低质量经验。
- **Modify（修改）**：依据 $A_{\text{text}}$ 的洞见，精炼或改进 $\mathcal{E}$ 中已有的一条经验。
- **Keep（保持）**：经验库 $\mathcal{E}$ 不变。

> After updating the experience library $\mathcal{E}$, the conditioned policy $\pi_\theta(y|q,\mathcal{E})$ produces a shifted output distribution in subsequent batches or epochs. This mirrors the effect of a GRPO policy update by steering the model towards higher-reward outputs, but achieves this by altering the context rather than the model's fundamental parameters. The frozen base model $\pi_\theta$ acts as a strong prior, ensuring output coherence and providing a built-in stability analogous to the KL-divergence constraint in GRPO that prevents the policy from deviating excessively from $\pi_{\text{ref}}$.

经验库 $\mathcal{E}$ 更新之后，带条件的策略 $\pi_\theta(y|q,\mathcal{E})$ 在后续 batch 或 epoch 中会产出**偏移后的输出分布**。这与 GRPO 策略更新的效果相仿——把模型导向更高奖励的输出——但实现方式是改变上下文，而不是改变模型的基础参数。冻结的基座模型 $\pi_\theta$ 充当强先验，保证输出连贯，并提供一种内建的稳定性，类似于 GRPO 中防止策略过度偏离 $\pi_{\text{ref}}$ 的 KL 约束。

---

## 3 Evaluation / 评测

> To compare Training-Free GRPO with competitive baselines, we conduct comprehensive experiments on both mathematical reasoning and web searching benchmarks.

为与有竞争力的基线比较，我们在数学推理与网页检索两类基准上做了较全面的实验。

### 3.1 Mathematical Reasoning / 数学推理

> **Benchmarks.** We conduct our evaluation on the challenging AIME24 and AIME25 benchmarks [2], which are representative of complex, out-of-domain mathematical reasoning challenges. To ensure robust and statistically reliable results, we evaluate each problem with 32 independent runs and report the average Pass@1 score, which we denote as Mean@32.

**基准。** 我们在具有挑战性的 AIME24 与 AIME25 [2] 上评测，这两个基准是复杂的、**域外**数学推理挑战的代表。为保证结果稳健且统计可靠，每道题独立跑 32 次并报告平均 Pass@1，记为 **Mean@32**。

> **Setup.** We primarily focus on large powerful LLMs that are usually hard and expensive to be fine-tuned in real-world applications, such as DeepSeek-V3.1-Terminus [3]. We include two basic configurations: (1) Direct Prompting without tool use (a text-only input/output process), and (2) ReAct [1] with a code interpreter (CI) tool.

**设置。** 我们主要关注在真实应用中通常难以、也昂贵于微调的大型强模型，如 DeepSeek-V3.1-Terminus [3]。包含两种基础配置：(1) 不使用工具的**直接提示**（纯文本输入输出）；(2) 配合代码解释器（CI）工具的 **ReAct** [1]。

> To apply Training-Free GRPO experiments, we randomly sample 100 problems from the DAPO-Math-17K dataset [19], denoted as DAPO-100. We run the learning process for 3 epochs with a single batch per epoch (i.e., 3 steps), using a temperature of $0.7$ and a group size of $5$ during the learning phase. For out-of-domain evaluation on AIME 2024 and 2025 benchmarks, we use a temperature of $0.3$.

为进行 Training-Free GRPO 实验，我们从 DAPO-Math-17K [19] 中随机采样 100 道题，记为 **DAPO-100**。学习过程跑 3 个 epoch，每个 epoch 只有一个 batch（即 3 步）；学习阶段温度 $0.7$、组大小 $5$。在 AIME 2024/2025 上的域外评测使用温度 $0.3$。

> **Table 1: Mean@32 on AIME 2024 and AIME 2025 benchmarks (%).**

**表 1：AIME 2024 与 AIME 2025 上的 Mean@32（%）。**

| Method / 方法 | Learning Cost / 学习成本 | Training Set / 训练集 | Model | Tool | AIME24 | AIME25 |
|---|---|---|---|---|---|---|
| Direct | - | - | DeepSeek-V3.1-Terminus | - | 68.6 | 52.9 |
| + Training-Free GRPO | ≈$8 | DAPO-100 | DeepSeek-V3.1-Terminus | - | 72.6 (↑4.0) | 54.0 (↑1.1) |
| ReAct [1] | - | - | DeepSeek-V3.1-Terminus | CI | 80.0 | 67.9 |
| + Training-Free GRPO | ≈$18 | DAPO-100 | DeepSeek-V3.1-Terminus | CI | 82.7 (↑2.7) | 73.3 (↑5.4) |
| ReAct [1] | - | - | DeepSeek-V3.2-Exp | CI | 71.0 | 61.8 |
| + Training-Free GRPO | ≈$8 | DAPO-100 | DeepSeek-V3.2-Exp | CI | 73.1 (↑2.1) | 63.2 (↑1.4) |

> ［图 4］使用工具、基座为 DeepSeek-V3.1-Terminus 时，Training-Free GRPO 每一步的统计量。
> Figure 4: Statistics at each Training-Free GRPO step with tool use and DeepSeek-V3.1-Terminus.

> **Main Results.** As illustrated in Table 3, Training-Free GRPO achieves substantial gains in mathematical reasoning, showing a clear advantage in performance across both the tool-use and non-tool-use scenarios. The strong baseline established by DeepSeek-V3.1-Terminus with ReAct [1] yields scores of $80.0\%$ on AIME24 and $67.9\%$ on AIME25. Critically, applying Training-Free GRPO to the frozen DeepSeek-V3.1-Terminus elevates its performance significantly, reaching $82.7\%$ on AIME24 and $73.3\%$ on AIME25. This represents a substantial absolute gain of $+2.7\%$ and $+5.4\%$, respectively, which is achieved with only $100$ out-of-domain training examples and zero gradient updates.

**主要结果。** 如表 3（按：应为表 1，原文此处交叉引用有误）所示，Training-Free GRPO 在数学推理上取得了可观增益，无论是否使用工具都表现出明显优势。DeepSeek-V3.1-Terminus + ReAct [1] 的强基线在 AIME24 上为 $80.0\%$、AIME25 上为 $67.9\%$。关键在于，把 Training-Free GRPO 用于冻结的 DeepSeek-V3.1-Terminus 后性能显著提升，达到 AIME24 $82.7\%$、AIME25 $73.3\%$，即绝对提升 $+2.7\%$ 与 $+5.4\%$；而这只用了 $100$ 条域外训练样本、零次梯度更新。

> This performance surpasses various state-of-the-art RL methods like ReTool [4] and AFM [16] trained on 32B LLMs (see Table 3), which typically require thousands of training examples and incur costs exceeding $\$10,000$. In contrast, Training-Free GRPO utilizes only $100$ data points with an approximate cost of $\$18$.

这一表现超过了 ReTool [4]、AFM [16] 等在 32B LLM 上训练的多种 SOTA RL 方法（见表 3）——它们通常需要数千条训练样本，成本超过 $\$10,000$。相比之下，Training-Free GRPO 只用 $100$ 条数据，成本约 $\$18$。

> Such outcome suggests that in real-world applications, guiding a powerful but frozen model through context-space optimization is more effective and efficient than exhaustively fine-tuning a less capable model in parameter space.

这一结果说明：在真实应用中，通过**上下文空间优化**去引导一个强大但冻结的模型，比在参数空间里反复微调一个能力较弱的模型，既更有效也更经济。

> For quantitative evaluation and learned experiences of Training-Free GRPO, please refer to Appendices A and C, respectively.

关于 Training-Free GRPO 的定量评估与学到的经验，请分别参见附录 A 与附录 C。

> **Learning Dynamics.** As shown in Figure 4, during the 3-step learning process, we observe a steady and significant improvement in Mean@5 on the training set. Concurrently, the Mean@32 performance on both AIME24 and AIME25 also improves with each step, demonstrating that the learned experiences from only $100$ problems generalize effectively and the necessity of multi-step learning. Also, the average number of tool calls decreases during both training and out-of-domain evaluation on AIME benchmarks. This suggests that Training-Free GRPO not only encourages correct reasoning and action, but also teaches the agent to use tools more efficiently and judiciously. The learned experiential knowledge helps the agent to discover some shortcuts and avoid erroneous or redundant tool calls, validating the effectiveness of our semantic advantage guided optimization.

**学习动态。** 如图 4 所示，在 3 步学习过程中，训练集上的 Mean@5 稳步且显著提升；同时 AIME24 与 AIME25 上的 Mean@32 也逐步提升，说明仅从 $100$ 道题学到的经验能有效泛化，也说明多步学习的必要性。此外，训练过程与 AIME 域外评测中的平均工具调用次数都在下降。这表明 Training-Free GRPO 不仅鼓励正确的推理与动作，还教会智能体更高效、更审慎地使用工具：学到的经验帮助智能体发现一些捷径、避开错误或冗余的工具调用，验证了语义优势引导优化的有效性。

> **Table 2: Ablation study on DeepSeek-V3.1-Terminus (Mean@32, %).**

**表 2：DeepSeek-V3.1-Terminus 上的消融实验（Mean@32，%）。**

| Method / 方法 | Training Set | AIME24 | AIME25 |
|---|---|---|---|
| ReAct [1] | - | 80.0 | 67.9 |
| ReAct [1] + Directly Generated Experiences | - | 79.8 | 67.3 |
| ReAct [1] + Training-Free GRPO (w/o ground truths) | DAPO-100 | 80.7 | 68.9 |
| ReAct [1] + Training-Free GRPO (w/o group computation) | DAPO-100 | 80.4 | 69.3 |
| ReAct [1] + Training-Free GRPO | DAPO-100 | 82.7 | 73.3 |

> **Table 3: Mean@32 with smaller LLMs on AIME 2024 and AIME 2025 benchmarks (%).**

**表 3：较小 LLM 在 AIME 2024/2025 上的 Mean@32（%）。**

| Method / 方法 | Learning Cost | Model | Tool | AIME24 | AIME25 |
|---|---|---|---|---|---|
| ReAct [1] | - | Qwen2.5-32B-Instruct | CI | 29.6 | 23.1 |
| ZeroTIR [5] | ≈$20,000 | Qwen2.5-32B-Instruct | CI | 56.7 | 33.3 |
| SimpleTIR [6] | ≈$20,000 | Qwen2.5-32B-Instruct | CI | 59.9 | 49.2 |
| ReTool [4] | ≈$10,000 | Qwen2.5-32B-Instruct | CI | 67.0 | 49.3 |
| AFM [16] | ≈$10,000 | Qwen2.5-32B-Instruct | CI | 66.7 | 59.8 |
| ReAct [1] | - | Qwen3-32B (Non-Thinking) | CI | 29.1 | 19.5 |
| + Training-Free GRPO | ≈$4 | Qwen3-32B (Non-Thinking) | CI | 33.5 (↑4.4) | 25.4 (↑5.9) |
| ReAct [1] | - | Qwen2.5-72B-Instruct | CI | 13.5 | 9.6 |
| + Training-Free GRPO | ≈$3 | Qwen2.5-72B-Instruct | CI | 14.9 (↑1.4) | 11.4 (↑1.8) |
| ReAct [1] | - | DeepSeek-V3.1-Terminus | CI | 80.0 | 67.9 |
| + Training-Free GRPO | ≈$18 | DeepSeek-V3.1-Terminus | CI | 82.7 (↑2.7) | 73.3 (↑5.4) |

> **Effectiveness of Learned Experiences.** In Table 2, we also include the ReAct enhanced with the experiences directly generated by DeepSeek-V3.1-Terminus, matching the quantity learned from Training-Free GRPO. However, such directly generated experiences fail to improve the performance, highlighting the effectiveness of learned experiential knowledge from Training-Free GRPO.

**学到经验的有效性。** 表 2 中还包含一个"用 DeepSeek-V3.1-Terminus 直接生成经验"的 ReAct 变体，其经验条数与 Training-Free GRPO 学到的相当。但这类直接生成的经验并未带来提升，反衬出 Training-Free GRPO 学到的经验知识的有效性。

> **Robustness to Reward Signal.** Table 2 also presents a variant of Training-Free GRPO, where the ground truth answers are not provided during learning process. In such cases, the semantic advantage is directly obtained by comparing the rollouts within each group, where the LLM can only rely on implicit majority voting, self-discrimination and self-reflection to optimize the experiences. Although it does not surpass the default version with ground truths, Training-Free GRPO still achieves an impressive results of 80.7% on AIME24 and 68.9% on AIME25. It shows the robustness and applicability to domains where ground truths are scarce or unavailable, further broadening its practical utility.

**对奖励信号的鲁棒性。** 表 2 还给出一个"学习过程中不提供真值答案"的变体。此时语义优势直接来自组内 rollout 之间的比较，LLM 只能依靠隐式的多数投票、自我判别与自我反思来优化经验。尽管未超过带真值的默认版本，它仍在 AIME24 上取得 80.7%、AIME25 上 68.9% 的成绩。这体现了该方法在真值稀缺或不可得领域的鲁棒性与适用性，进一步拓宽了实用价值。

> **Removing Group Computation.** We also remove the group computation by setting the group size of $1$ in Training-Free GRPO, where the LLM can only distill semantic advantage from the single rollout of each query. The results in Table 2 show that it significantly harm the performance comparing with the default group size of $5$. It confirms the necessity of group relative computation, which enables the LLM to compare different trajectories within each group for better semantic advantage and experience optimization.

**去掉组计算。** 我们还把组大小设为 $1$ 来去掉组计算——此时 LLM 只能从每个 query 的单条 rollout 中蒸馏语义优势。表 2 显示，与默认组大小 $5$ 相比这显著损害了性能，证实了组相对计算的必要性：它使 LLM 能在组内比较不同轨迹，从而得到更好的语义优势与经验优化。

> **Applicability to Different Model Sizes.** By applying Training-Free GRPO on smaller LLMs, specifically Qwen3-32B [22] and Qwen2.5-72B-Instruct [23] with DAPO-100 dataset, we observe consistent improvements on the out-of-domain AIME benchmarks in Table 3. Training-Free GRPO requires significantly fewer data and much lower learning cost, contrasting sharply with recent RL methods like ZeroTIR [5], SimpleTIR [6], ReTool [4], and AFM [16], which often necessitate thousands of data points and substantial computational resources for parameter tuning. Furthermore, powered by larger models like DeepSeek-V3.1-Terminus, our approach achieves much higher Mean@32 on AIME benchmarks than all RL-trained models, while only incurring about $\$18$ for the learning process.

**对不同模型规模的适用性。** 把 Training-Free GRPO 用于更小的 LLM，特别是 Qwen3-32B [22] 与 Qwen2.5-72B-Instruct [23]（数据为 DAPO-100），我们在域外 AIME 基准上看到一致的提升（表 3）。相比 ZeroTIR [5]、SimpleTIR [6]、ReTool [4]、AFM [16] 等近期 RL 方法（通常需要数千条数据与可观的算力来做参数调优），Training-Free GRPO 所需数据与学习成本都显著更低。此外，借助 DeepSeek-V3.1-Terminus 这类更大的模型，我们的方法在 AIME 上取得了远高于所有 RL 训练模型的 Mean@32，而学习过程只花约 $\$18$。

### 3.2 Web Searching / 网页检索

> **Table 4: Pass@1 on WebWalkerQA (%).**

**表 4：WebWalkerQA 上的 Pass@1（%）。**

| Method / 方法 | Training Set | Model | pass@1 |
|---|---|---|---|
| ReAct [1] | - | DeepSeek-V3.1-Terminus | 63.2 |
| + Training-Free GRPO | AFM-100 | DeepSeek-V3.1-Terminus | 67.8 (↑4.6) |

> In this section, we evaluate the effectiveness of Training-Free GRPO in addressing web searching tasks by leveraging minimal experiential data to enhance agent behavior.

本节评估 Training-Free GRPO 在网页检索任务上的效果——用极少的经验数据来增强智能体行为。

> **Datasets.** For training, we constructed a minimal training set by randomly sampling 100 queries from the AFM (Chain-of-Agents) web interaction RL dataset [16], denoted as AFM-100. AFM provides high-quality, multi-turn interactions between agents and web environments, collected via reinforcement learning in realistic browsing scenarios. For evaluation, we employ WebWalkerQA benchmark [24], a widely-used dataset for assessing web agent performance. Its tasks require understanding both natural language instructions and complex web page structures, making it a rigorous evaluation framework for generalist agents.

**数据集。** 训练方面，我们从 AFM（Chain-of-Agents）网页交互 RL 数据集 [16] 中随机采样 100 条 query 构建极简训练集，记为 **AFM-100**。AFM 提供了智能体与网页环境之间高质量的多轮交互，是在真实浏览场景下通过强化学习采集的。评测方面使用 **WebWalkerQA** [24]——评估网页智能体表现时广泛使用的数据集，其任务要求同时理解自然语言指令与复杂网页结构，是对通用智能体的严格评测框架。

> **Methods.** Our proposed Training-Free GRPO is applied to DeepSeek-V3.1-Terminus without any gradient-based updates. We perform 3 epochs of training-free optimization with a group size of $G=3$. The temperature settings follow those used in prior mathematical experiments.

**方法。** 我们把 Training-Free GRPO 应用于 DeepSeek-V3.1-Terminus，不做任何梯度更新。执行 3 个 epoch 的免训练优化，组大小 $G=3$；温度设置与此前数学实验一致。

> **Main Results.** We evaluate the effectiveness of our proposed Training-Free GRPO method on the WebWalkerQA benchmark. As shown in Table 4, our method achieves a pass@1 score of 67.8% using DeepSeek-V3.1-Terminus, a significant improvement over the baseline of 63.2%. This result indicates that our approach effectively steers model behavior by leveraging learned experiential knowledge, surpassing the capabilities of static prompting ReAct strategy.

**主要结果。** 在 WebWalkerQA 上，我们的方法配合 DeepSeek-V3.1-Terminus 取得 pass@1 = 67.8%，相比基线 63.2% 有显著提升。这说明该方法能借助学到的经验知识有效引导模型行为，超越静态提示的 ReAct 策略。

> **Table 5: Ablation results on WebWalkerQA subset (%).**

**表 5：WebWalkerQA 子集上的消融结果（%）。**

| Method / 方法 | Training Set | Model | pass@1 | pass@3 |
|---|---|---|---|---|
| ReAct [1] | - | QwQ-32B | 27.5 | 43.1 |
| ReAct [1] + Training-Free GRPO | AFM-100 | QwQ-32B | 25.5 | 45.1 |
| ReAct [1] | - | DeepSeek-V3.1-Terminus | 66.7 | 74.5 |
| ReAct [1] + Directly Generated Experiences | AFM-100 | DeepSeek-V3.1-Terminus | 64.7 | 76.5 |
| ReAct [1] + Training-Free GRPO (w/o ground truths) | AFM-100 | DeepSeek-V3.1-Terminus | 66.7 | 78.4 |
| ReAct [1] + Training-Free GRPO | AFM-100 | DeepSeek-V3.1-Terminus | 68.6 | 78.4 |

> **Ablation.** We conduct ablation studies on a stratified random sample of 51 instances from the WebWalkerQA test set, where the sampling is proportionally stratified by difficulty level to ensure balanced representation across different levels of complexity. All ablated models are evaluated after 2 epochs of experience optimization. The results are summarized in Table 5.

**消融。** 我们从 WebWalkerQA 测试集中分层随机抽取 51 个实例做消融，抽样按难度级别成比例分层，以保证不同复杂度层次的均衡代表性。所有消融模型都在 2 个 epoch 的经验优化后评测，结果汇总于表 5。

> Using directly generated experiences slightly degrades over ReAct (64.7% vs. 66.7% pass@1), confirming that mere in-context examples without proper optimization may not yield gains. Training-Free GRPO without ground truth maintains the same pass@1 as ReAct (66.7%) but improves pass@3 to 78.4%, demonstrating that relative reward evaluation can enhance consistency even without ground truth. The full Training-Free GRPO achieves the best performance (68.6% pass@1 and 78.4% pass@3), highlighting the importance of combining ground truth guidance with semantic advantage and experience optimization.

直接用生成经验比 ReAct 略有下降（pass@1 64.7% vs. 66.7%），证实"仅把示例塞进上下文、不做恰当优化"可能毫无收益。不带真值的 Training-Free GRPO 保持与 ReAct 相同的 pass@1（66.7%），但把 pass@3 提到 78.4%，说明即便没有真值，相对奖励评估也能提升一致性。完整的 Training-Free GRPO 表现最佳（pass@1 68.6%、pass@3 78.4%），凸显了"真值引导 + 语义优势 + 经验优化"三者结合的重要性。

> Applying Training-Free GRPO to QwQ-32B [25] yields only 25.5% pass@1, significantly lower than the 66.7% achieved with DeepSeek-V3.1-Terminus, and even underperforming its own ReAct baseline (27.5%). This may suggest that the effectiveness of our method is dependent on the underlying model's reasoning and tool-use capabilities in complex tool use scenarios, indicating that model capability is a prerequisite for effective experience-based optimization.

把 Training-Free GRPO 用于 QwQ-32B [25] 只得到 25.5% pass@1，显著低于 DeepSeek-V3.1-Terminus 的 66.7%，甚至低于它自己的 ReAct 基线（27.5%）。这或许说明：在复杂工具使用场景中，本方法的效果依赖基座模型的推理与工具使用能力——模型能力是"基于经验优化"能奏效的前提。

---

## 4 Comparing RL Learning on Context Space and Parameter Space / 上下文空间与参数空间上的 RL 学习对比

### 4.1 Cross-domain Transfer Analysis / 跨域迁移分析

> **Table 6: Cross-domain transferability (Averaged pass@1, %).**

**表 6：跨域可迁移性（平均 pass@1，%）。**

| Method / 方法 | Learned Domain / 学习领域 | AIME24 | AIME25 | WebWalker |
|---|---|---|---|---|
| ReAct [1] (Qwen2.5-32B-Instruct) | - | 29.6 | 23.1 | 31.9 |
| ReTool [4] (Qwen2.5-32B-Instruct) | Math | 67.0 | 49.3 | 18.3 |
| MiroThinker [10] (Qwen3-32B) | Web | 43.5 | 36.8 | 53.6 |
| Training-Free GRPO (DeepSeek-V3.1-Terminus) | Math / Web | 82.7 | 73.3 | 67.8 |

> A critical strength of Training-Free GRPO lies in its ability to achieve strong performance across diverse domains without suffering from the domain specialization trade-off observed in parameter-tuned methods. As demonstrated in Table 6, we observe the unsatisfactory performance when domain-specialized models are transferred to different domains. For instance, ReTool [4] specifically trained on mathematical reasoning tasks, achieves competitive performance on AIME24 and AIME25 within its specialized domain. However, when transferred to web searching tasks on WebWalker, its performance drops dramatically to only $18.3\%$, which is much lower than ReAct [1] without fine-tuning. Similarly, though optimized for web interactions, MiroThinker [10] significantly underperforms ReTool that is trained in the math domain on the AIME benchmarks. Such phenomenon highlights that parameter-based specialization narrows the model's capabilities to excel in the training domain at the expense of generalizability. In contrast, Training-Free GRPO applied to the frozen LLM achieves state-of-the-art performance in both domains simultaneously by simply plugging in domain-specific learned experiences.

Training-Free GRPO 的一个关键优势是：它能在多个领域同时取得强表现，而不会像参数调优方法那样遭遇"领域专精权衡"。如表 6 所示，把领域专精模型迁移到其他领域时表现并不理想。比如 ReTool [4] 专门在数学推理任务上训练，在其专精领域 AIME24/25 上有竞争力；但迁到 WebWalker 的网页检索任务后性能骤降到仅 $18.3\%$，远低于未微调的 ReAct [1]。反过来，MiroThinker [10] 虽针对网页交互优化，却在 AIME 基准上显著不如在数学领域训练的 ReTool。这一现象说明：基于参数的特化让模型在训练领域变强的同时，牺牲了泛化性。相反，用于冻结 LLM 的 Training-Free GRPO 只需挂上领域特定的经验，就能在两个领域同时达到领先水平。

> Such cross-domain robustness makes Training-Free GRPO particularly valuable for real-world applications where agents must operate in multifaceted environments with diverse requirements.

这种跨域鲁棒性让 Training-Free GRPO 对真实应用尤为可贵——智能体往往必须在需求多样的复合环境中工作。

### 4.2 Computational Costs / 算力成本

> As shown in Figure 1, we further analyze the economic benefits of Training-Free GRPO by comparing its computational costs with a vanilla RL training approach, specifically ReTool [4], on mathematical problem-solving tasks. This comparison highlights the practical benefits of our method in scenarios characterized by limited data, constrained budgets, or volatile inference demand.

如图 1 所示，我们进一步分析 Training-Free GRPO 的经济性：在数学习题求解任务上，把它的算力成本与常规 RL 训练（具体为 ReTool [4]）做对比。这一比较凸显了本方法在"数据有限、预算受限、推理需求波动"场景下的实际优势。

> **Training Cost.** By replicating the training process of ReTool [4] on Qwen2.5-32B-Instruct [23], we find that it requires approximately 20,000 $\times$ GPU hours with the rental price of $0.5 per GPU hour, resulting in the total training expense amounts to roughly $10,000. In contrast, Training-Free GRPO, when applied to DeepSeek-V3.1-Terminus, achieves superior performance on the AIME benchmarks (Table 3) while requiring only minimal costs.

**训练成本。** 我们在 Qwen2.5-32B-Instruct [23] 上复现 ReTool [4] 的训练过程，发现它大约需要 20,000 GPU·小时；按每 GPU·小时 $0.5 的租价计算，训练总开销约 $10,000。相比之下，Training-Free GRPO 用于 DeepSeek-V3.1-Terminus 时，在 AIME 基准上取得更优表现（表 3），而成本极低。

> It requires only $3$ training steps over $100$ samples completed within $6$ hours, which consumes 38M input tokens and 6.6M output tokens, amounting to a total cost of approximately $18 based on the official DeepSeek AI pricing. Most of the input tokens qualify for the lower cache hit pricing with ReAct framework, as each processing step typically involves reusing extensive prior context.

它只需在 $100$ 条样本上跑 $3$ 个训练步，6 小时内完成；消耗 3800 万输入 token 与 660 万输出 token，按 DeepSeek 官方定价总计约 $18。由于 ReAct 框架下每一步通常都在复用大量前序上下文，大部分输入 token 可享受更低的缓存命中价格。

> **Inference Cost.** Deploying a trained model like ReTool-32B entails significant fixed infrastructure costs. In a typical serving setup with 4 $\times$ GPUs at the price of $0.5 per GPU-hour, vLLM-based batching requests can process about 400 problems per hour from the AIME benchmarks. The inference cost per problem averages $0.005. While this per-instance cost is relatively low, it presupposes continuous GPU availability, which becomes inefficient under fluctuating or low request volumes. In contrast, Training-Free GRPO incurs a token-based cost.

**推理成本。** 部署 ReTool-32B 这类训练好的模型意味着可观的固定基础设施成本。典型服务配置为 4 × GPU、每 GPU·小时 $0.5，基于 vLLM 的批量请求每小时可处理约 400 道 AIME 题目，平均每题推理成本 $0.005。单看单例成本很低，但它预设了 GPU 持续可用——在请求量波动或偏低时会变得不经济。相反，Training-Free GRPO 的成本是按 token 计的。

> On average, each request consumes 60K input tokens and 8K output tokens, totaling about $0.02 per problem with cache hit pricing for reused contexts. Although per-query inference with a large API-based model is more expensive than with a dedicated small model, many real-world applications, particularly specialized or low-traffic services, experience irregular and modest usage patterns. In such cases, maintaining a dedicated GPU cluster is economically unjustifiable. By leveraging the shared, on-demand infrastructure of large model services like DeepSeek, Training-Free GRPO eliminates fixed serving overhead and aligns costs directly with actual usage. This pay-as-you-go model is distinctly advantageous in settings where demand is unpredictable or sparse.

平均而言，每次请求消耗 60K 输入 token 与 8K 输出 token，在复用上下文享受缓存命中价格的情况下，每题总计约 $0.02。虽然用基于 API 的大模型做逐 query 推理比用专用小模型更贵，但许多真实应用——尤其是专业化的或低流量服务——其用量本就不规则、不饱和。在这种情形下，维护一套专用 GPU 集群在经济上无法自证合理。借助 DeepSeek 这类大模型服务共享的按需基础设施，Training-Free GRPO 消除了固定服务开销，让成本与真实用量直接挂钩。在需求不可预测或稀疏的场景中，这种按量付费模式具有明显优势。

---

## 5 Related Work / 相关工作

> **LLM Agents.** By leveraging external tools, Large Language Models (LLMs) can overcome inherent limitations, such as lacking real-time knowledge and precise computation. This has spurred the development of LLM agents that interleave reasoning with actions. Foundational frameworks like ReAct [1] prompt LLMs to generate explicit chain-of-thought (CoT) and actionable steps, enabling dynamic planning through tool use. Furthermore, Toolformer [26] demonstrates that LLMs can learn to self-supervise the invocation of APIs via parameter fine-tuning. Building on these principles, subsequent research has produced sophisticated single- and multi-agent systems, such as MetaGPT [27], CodeAct [28], and OWL [29], which significantly enhance the quality of planning, action execution, and tool integration.

**LLM 智能体。** 借助外部工具，LLM 可以克服自身固有局限，例如缺乏实时知识与精确计算能力。这推动了"推理与动作交替"的 LLM 智能体的发展。ReAct [1] 这类奠基性框架提示 LLM 生成显式的思维链（CoT）与可执行步骤，从而通过工具使用实现动态规划。Toolformer [26] 进一步表明，LLM 可以通过参数微调自学 API 的调用。在这些原则之上，后续研究产出了复杂的单智能体与多智能体系统，如 MetaGPT [27]、CodeAct [28]、OWL [29]，显著提升了规划、动作执行与工具整合的质量。

> **Reinforcement Learning.** Reinforcement learning (RL) has proven highly effective for aligning LLMs with complex and long-horizon goals. Foundational algorithms like Proximal Policy Optimization (PPO) [30] employ a policy model for generation and a separate critic model to estimate token-level value. Group Relative Policy Optimization (GRPO) [17] eliminates the need for a critic by estimating advantages directly from groups of responses. Recent research try to apply RL to transform LLMs from passive generators into autonomous agents that learn through environmental interaction. GiGPO [31] implements a two-level grouping mechanism for trajectories, enabling precise credit assignment at both the episode and individual step levels. ReTool [4] uses PPO to train an agent to interleave natural language with code execution for mathematical reasoning. Chain-of-Agents [16] facilitates multi-agent collaboration within a single model by using dynamic, context-aware activation of specialized tool and role-playing agents. Furthermore, Tongyi Deep Research [7] introduces synthetic data generation pipeline and conduct customized on-policy agentic RL framework.

**强化学习。** RL 已被证明在把 LLM 对齐到复杂、长时程目标上非常有效。PPO [30] 这类基础算法用一个策略模型负责生成、另用一个独立的 critic 模型估计 token 级价值。GRPO [17] 直接从一组回答中估计优势，从而免去了 critic。近期研究尝试用 RL 把 LLM 从被动生成器转变为通过环境交互学习的自主智能体。GiGPO [31] 对轨迹实现两级分组机制，使回合级与单步级的信用分配都更精确。ReTool [4] 用 PPO 训练智能体在数学推理中交替使用自然语言与代码执行。Chain-of-Agents [16] 通过在单个模型内动态、上下文感知地激活专用工具智能体与角色扮演智能体，实现多智能体协作。此外，通义 Deep Research [7] 引入了合成数据生成流水线，并构建了定制的 on-policy 智能体 RL 框架。

> However, such parameter-updating approaches result in prohibitive computational cost, which typically restricts application to LLMs with fewer than 32B parameters. Moreover, they only achieve diminishing returns compared to simply using larger, more powerful frozen LLMs. In contrast, our proposed Training-Free GRPO method seeks to achieve comparable or even better performance on state-of-the-art LLMs without any parameter updates, drastically reducing both data and computational requirements.

然而这类参数更新方法带来难以承受的算力成本，通常只能用于 320 亿参数以下的 LLM；而且与"直接用更大更强的冻结 LLM"相比，它们的收益是递减的。相反，我们提出的 Training-Free GRPO 力求在无需任何参数更新的前提下，在 SOTA LLM 上取得相当甚至更好的表现，同时大幅降低数据与算力需求。

> **Training-Free Methods.** A parallel line of research aims to improve LLM behavior at inference time without updating model weights. The general approach is in-context learning (ICL) [21], which leverages external or self-generated demonstrations within a prompt to induce desired behaviors. More recent methods introduce iterative refinement mechanisms. Self-Refine [32] generates an initial output and then uses the same LLM to provide verbal feedback for subsequent revisions. Similarly, Reflexion [33] incorporates an external feedback signal to prompt the model for reflection and a new attempt. In-context reinforcement learning (ICRL) [34, 35] demonstrates that LLMs can learn from scalar reward signals by receiving prompts containing their past outputs and associated feedback. TextGrad [15] proposes a more general framework, treating optimization as a process of back-propagating textual feedback through a structured computation graph.

**免训练方法。** 另一条并行研究路线旨在推理期改善 LLM 行为而不更新权重。总思路是上下文学习（ICL）[21]：在提示中利用外部或自生成的示例来诱导期望行为。较新的方法引入了迭代改进机制。Self-Refine [32] 先生成初始输出，再用同一个 LLM 给出自然语言反馈以做后续修订。类似地，Reflexion [33] 引入外部反馈信号，促使模型反思并重新尝试。上下文强化学习（ICRL）[34, 35] 表明，LLM 能通过接收包含既往输出与相关反馈的提示，从标量奖励信号中学习。TextGrad [15] 提出更通用的框架，把优化视为"让文本反馈在结构化计算图上反向传播"的过程。

> A key characteristic of these methods is their focus on iterative, within-sample improvement for a single query. In contrast, our Training-Free GRPO more closely mirrors traditional RL by learning from a separate dataset across multiple epochs to iteratively refine a shared, high-quality experience library for out-of-domain queries. Furthermore, given each query, unlike self-critique or context updates for a single trajectory, our method explicitly compares multiple rollouts per query for a semantic advantage to compare different trajectories in each group, which has been confirmed effective in Section 3.1.

这些方法的共同特点是为**单个 query** 做迭代式的样本内改进。相比之下，Training-Free GRPO 更贴近传统 RL：它从一个独立数据集出发，跨多个 epoch 学习，迭代地精炼一个共享的高质量经验库，用于域外 query。此外，对每个 query，我们的方法不像自我批评或针对单条轨迹的上下文更新那样只看一条轨迹，而是显式比较多条 rollout 以得到语义优势，从而在组内对比不同轨迹——其有效性已在 3.1 节得到确认。

> Specifically in the context for optimizing agent systems, Agent KB [36] constructs a shared, hierarchical knowledge base to enable the reuse of problem-solving experiences across tasks. Unlike the complex reason-retrieve-refine process of Agent KB, Training-Free GRPO simply injects the learned experiences into the prompt. Moreover, Agent KB relies on hand-crafted examples and employs an off-policy learning paradigm only once by collecting trajectories in the different way of online inference. In contrast, our Training-Free GRPO uses a consistent pipeline and more closely mirrors on-policy RL with multi-epoch learning.

具体到智能体系统的优化，Agent KB [36] 构建共享的分层知识库，以便跨任务复用问题求解经验。与 Agent KB 复杂的"推理—检索—精炼"流程不同，Training-Free GRPO 只是把学到的经验注入提示词。此外，Agent KB 依赖手工构造的示例，只通过一次与在线推理方式不同的轨迹收集来做 off-policy 学习；而我们的 Training-Free GRPO 使用一致的流水线，更贴近带多轮学习的 on-policy RL。

---

## 6 Conclusion / 结论

> In this paper, we introduced Training-Free GRPO, a novel paradigm that shifts RL policy optimization from the parameter space to the context space. By leveraging group-based rollouts to iteratively distill a semantic advantage into an evolving experiential knowledge which serves as the token prior, our method successfully steers the output distribution of a frozen LLM agent, achieving significant performance gains in specialized domains. Experiments demonstrate that Training-Free GRPO not only surmounts the practical challenges of data scarcity and high computational cost but also outperforms traditional parameter-tuning methods. Our work establishes a new, highly efficient pathway for adapting powerful LLM agents, making advanced agentic capabilities more accessible and practical for real-world applications.

本文提出 Training-Free GRPO：一种把 RL 策略优化从参数空间迁移到上下文空间的新范式。借助基于组的 rollout 迭代地把语义优势蒸馏进不断演化的经验知识（充当 token 先验），本方法成功引导了**冻结** LLM 智能体的输出分布，在专业领域取得显著性能增益。实验表明，Training-Free GRPO 不仅克服了数据稀缺与高算力的现实挑战，还优于传统的参数调优方法。我们的工作为适配强大的 LLM 智能体开辟了一条极其高效的新路径，使先进的智能体能力在真实应用中更易获得、更具实用性。

---

## Contributions / 作者贡献

> Authors: Yuzheng Cai¹,²*, Siqi Cai¹*, Yuchen Shi¹*, Zihan Xu¹*, Lichao Chen¹,³, Yulei Qin¹, Xiaoyu Tan¹, Gang Li¹, Zongyi Li¹, Haojia Lin¹, Yong Mao¹, Ke Li¹, Xing Sun¹
> Affiliations: ¹ Tencent Youtu Lab, ² Fudan University, ³ Xiamen University
> *Equal Contributions: Yuzheng Cai, Siqi Cai, Yuchen Shi, Zihan Xu

作者：蔡宇征¹,²*、蔡思奇¹*、史雨辰¹*、徐子涵¹*、陈力超¹,³、秦月磊¹、谭晓宇¹、李刚¹、李宗毅¹、林浩嘉¹、毛勇¹、柯力¹、孙星¹
单位：¹ 腾讯优图实验室，² 复旦大学，³ 厦门大学
*同等贡献：蔡宇征、蔡思奇、史雨辰、徐子涵

---

## References / 参考文献

> 参考文献保留英文原样（标题不译），以便检索原文。

1. Shunyu Yao, Jeffrey Zhao, Dian Yu, Nan Du, Izhak Shafran, Karthik Narasimhan, Yuan Cao. *ReAct: Synergizing reasoning and acting in language models.* ICLR, 2023.
2. AIME. *AIME problems and solutions*, 2025. https://artofproblemsolving.com/wiki/index.php/AIME_Problems_and_Solutions
3. DeepSeek-AI. *DeepSeek-V3 technical report*, 2024. arXiv:2412.19437
4. Jiazhan Feng, Shijue Huang, Xingwei Qu, Ge Zhang, Yujia Qin, Baoquan Zhong, Chengquan Jiang, Jinxin Chi, Wanjun Zhong. *ReTool: Reinforcement learning for strategic tool use in LLMs.* arXiv:2504.11536, 2025.
5. Xinji Mai, Haotian Xu, Weinong Wang, Jian Hu, Yingying Zhang, Wenqiang Zhang, et al. *Agent RL scaling law: Agent RL with spontaneous code execution for mathematical problem solving.* arXiv:2505.07773, 2025.
6. Zhenghai Xue, Longtao Zheng, Qian Liu, Yingru Li, Xiaosen Zheng, Zejun Ma, Bo An. *SimpleTIR: End-to-end reinforcement learning for multi-turn tool-integrated reasoning.* arXiv:2509.02479, 2025.
7. Tongyi DeepResearch Team. *Tongyi-DeepResearch.* https://github.com/Alibaba-NLP/DeepResearch, 2025.
8. Zhengwei Tao, Jialong Wu, Wenbiao Yin, Junkai Zhang, Baixuan Li, Haiyang Shen, Kuan Li, Liwen Zhang, Xinyu Wang, Yong Jiang, et al. *WebShaper: Agentically data synthesizing via information-seeking formalization.* arXiv:2507.15061, 2025.
9. Bowen Jin, Hansi Zeng, Zhenrui Yue, Jinsung Yoon, Sercan Arik, Dong Wang, Hamed Zamani, Jiawei Han. *Search-R1: Training LLMs to reason and leverage search engines with reinforcement learning.* arXiv:2503.09516, 2025.
10. MiroMind AI Team. *MiroThinker: An open-source agentic model series trained for deep research and complex, long-horizon problem solving.* https://github.com/MiroMindAI/MiroThinker, 2025.
11. Kechi Zhang, Jia Li, Ge Li, Xianjie Shi, Zhi Jin. *CodeAgent: Enhancing code generation with tool-integrated agent systems for real-world repo-level coding challenges.* arXiv:2401.07339, 2024.
12. Dong Huang, Jie M Zhang, Michael Luck, Qingwen Bu, Yuhao Qing, Heming Cui. *AgentCoder: Multi-agent-based code generation with iterative testing and optimisation.* arXiv:2312.13010, 2023.
13. Shuai Wang, Weiwen Liu, Jingxuan Chen, Yuqi Zhou, Weinan Gan, Xingshan Zeng, Yuhan Che, Shuai Yu, Xinlong Hao, Kun Shao, et al. *GUI agents with foundation models: A comprehensive survey.* arXiv:2411.04890, 2024.
14. Junyang Wang, Haiyang Xu, Haitao Jia, Xi Zhang, Ming Yan, Weizhou Shen, Ji Zhang, Fei Huang, Jitao Sang. *Mobile-Agent-v2: Mobile device operation assistant with effective navigation via multi-agent collaboration.* NeurIPS 37:2686–2710, 2024.
15. Mert Yuksekgonul, Federico Bianchi, Joseph Boen, Sheng Liu, Pan Lu, Zhi Huang, Carlos Guestrin, James Zou. *Optimizing generative AI by backpropagating language model feedback.* Nature 639(8055):609–616, 2025.
16. Weizhen Li, Jianbo Lin, Zhuosong Jiang, Jingyi Cao, Xinpeng Liu, Jiayu Zhang, Zhenqiang Huang, Qianben Chen, Weichen Sun, Qiexiang Wang, et al. *Chain-of-Agents: End-to-end agent foundation models via multi-agent distillation and agentic RL.* 2025. arXiv:2508.13167
17. Zhihong Shao, Peiyi Wang, Qihao Zhu, Runxin Xu, Junxiao Song, Xiao Bi, Haowei Zhang, Mingchuan Zhang, YK Li, Yang Wu, et al. *DeepSeekMath: Pushing the limits of mathematical reasoning in open language models.* arXiv:2402.03300, 2024.
18. Zichen Liu, Changyu Chen, Wenjun Li, Penghui Qi, Tianyu Pang, Chao Du, Wee Sun Lee, Min Lin. *Understanding R1-Zero-like training: A critical perspective.* arXiv:2503.20783, 2025.
19. Qiying Yu, Zheng Zhang, Ruofei Zhu, Yufeng Yuan, Xiaochen Zuo, Yu Yue, Weinan Dai, Tiantian Fan, Gaohong Liu, Lingjun Liu, et al. *DAPO: An open-source LLM reinforcement learning system at scale.* arXiv:2503.14476, 2025.
20. Chujie Zheng, Shixuan Liu, Mingze Li, Xiong-Hui Chen, Bowen Yu, Chang Gao, Kai Dang, Yuqiong Liu, Rui Men, An Yang, et al. *Group Sequence Policy Optimization.* arXiv:2507.18071, 2025.
21. Tom Brown, Benjamin Mann, Nick Ryder, Melanie Subbiah, Jared D Kaplan, Prafulla Dhariwal, Arvind Neelakantan, Pranav Shyam, Girish Sastry, Amanda Askell, et al. *Language models are few-shot learners.* NeurIPS 33:1877–1901, 2020.
22. An Yang, Anfeng Li, Baosong Yang, Beichen Zhang, Binyuan Hui, Bo Zheng, Bowen Yu, Chang Gao, Chengen Huang, Chenxu Lv, et al. *Qwen3 technical report.* arXiv:2505.09388, 2025.
23. An Yang, Baosong Yang, Beichen Zhang, Binyuan Hui, Bo Zheng, Bowen Yu, Chengyuan Li, Dayiheng Liu, Fei Huang, Haoran Wei, et al. *Qwen2.5 technical report.* 2025. arXiv:2412.15115
24. Jialong Wu, Wenbiao Yin, Yong Jiang, Zhenglin Wang, Zekun Xi, Runnan Fang, Linhai Zhang, Yulan He, Deyu Zhou, Pengjun Xie, Fei Huang. *WebWalker: Benchmarking LLMs in web traversal.* 2025. arXiv:2501.07572
25. Qwen Team. *QwQ-32B: Embracing the power of reinforcement learning*, March 2025. https://qwenlm.github.io/blog/qwq-32b/
26. Timo Schick, Jane Dwivedi-Yu, Roberto Dessì, Roberta Raileanu, Maria Lomeli, Luke Zettlemoyer, Nicola Cancedda, Thomas Scialom. *Toolformer: Language models can teach themselves to use tools.* arXiv:2302.04761, 2023.
27. Sirui Hong, Mingchen Zhuge, Jonathan Chen, Xiawu Zheng, Yuheng Cheng, Ceyao Zhang, Jinlin Wang, Zili Wang, Steven Ka Shing Yau, Zijuan Lin, et al. *MetaGPT: Meta programming for a multi-agent collaborative framework.* ICLR, 2024.
28. Xingyao Wang, Yangyi Chen, Lifan Yuan, Yizhe Zhang, Yunzhu Li, Hao Peng, Heng Ji. *Executable code actions elicit better LLM agents.* ICML, 2024.
29. Mengkang Hu, Yuhang Zhou, Wendong Fan, Yuzhou Nie, Bowei Xia, Tao Sun, Ziyu Ye, Zhaoxuan Jin, Yingru Li, Qiguang Chen, et al. *OWL: Optimized workforce learning for general multi-agent assistance in real-world task automation*, 2025. arXiv:2505.23885
30. John Schulman, Filip Wolski, Prafulla Dhariwal, Alec Radford, Oleg Klimov. *Proximal policy optimization algorithms.* arXiv:1707.06347, 2017.
31. Lang Feng, Zhenghai Xue, Tingcong Liu, Bo An. *Group-in-group policy optimization for LLM agent training.* arXiv:2505.10978, 2025.
32. Aman Madaan, Niket Tandon, Prakhar Gupta, Skyler Hallinan, Luyu Gao, Sarah Wiegreffe, Uri Alon, Nouha Dziri, Shrimai Prabhumoye, Yiming Yang, et al. *Self-Refine: Iterative refinement with self-feedback.* NeurIPS 36:46534–46594, 2023.
33. Noah Shinn, Federico Cassano, Ashwin Gopinath, Karthik Narasimhan, Shunyu Yao. *Reflexion: Language agents with verbal reinforcement learning.* NeurIPS 36:8634–8652, 2023.
34. Kefan Song, Amir Moeini, Peng Wang, Lei Gong, Rohan Chandra, Yanjun Qi, Shangtong Zhang. *Reward is enough: LLMs are in-context reinforcement learners.* arXiv:2506.06303, 2025.
35. Giovanni Monea, Antoine Bosselut, Kianté Brantley, Yoav Artzi. *LLMs are in-context reinforcement learners.* 2024.
36. Xiangru Tang, Tianrui Qin, Tianhao Peng, Ziyang Zhou, Daniel Shao, Tingting Du, Xinming Wei, Peng Xia, Fang Wu, He Zhu, et al. *Agent KB: Leveraging cross-domain experience for agentic problem solving.* arXiv:2507.06229, 2025.

---

## Appendix A Case Study / 附录 A 案例研究

> On math reasoning and web searching scenarios, we provide examples illustrating how Training-Free GRPO enhances ReAct [1] with DeepSeek-V3.1-Terminus and corresponding tools.

在数学推理与网页检索两个场景上，我们给出示例，说明 Training-Free GRPO 如何增强 ReAct [1]（基座 DeepSeek-V3.1-Terminus，配相应工具）。

### A.1 Experience-Guided Tool-Integrated Math Reasoning / 经验引导的工具整合数学推理

> We consider a geometric configuration with two rectangles $ABCD$ and $EFGH$ where $D,E,C,F$ are collinear in that order, and $A,D,H,G$ are concyclic. Given $BC=16$, $AB=107$, $FG=17$, $EF=184$, the task is to determine $CE$.

考虑一个几何构型：两个矩形 $ABCD$ 与 $EFGH$，其中 $D,E,C,F$ 依次共线，且 $A,D,H,G$ 四点共圆。已知 $BC=16$、$AB=107$、$FG=17$、$EF=184$，求 $CE$。

#### 无经验时的轨迹（原文 Figure 5）

> **Question.** Rectangles $ABCD$ and $EFGH$ are drawn such that $D,E,C,F$ are collinear. Also, $A,D,H,G$ all lie on a circle. If $BC=16$, $AB=107$, $FG=17$, and $EF=184$, what is the length of $CE$?

**题目。** 矩形 $ABCD$ 与 $EFGH$ 的放置满足：$D,E,C,F$ 共线，且 $A,D,H,G$ 四点共圆。若 $BC=16$、$AB=107$、$FG=17$、$EF=184$，则 $CE$ 的长度是多少？

> **[Agent]** I'll place point $D$ at the origin $(0,0)$ and use a horizontal line for $D,E,C,F$. For rectangle $ABCD$, set $A=(0,16)$, $B=(107,16)$, $C=(107,0)$, $D=(0,0)$.

**[智能体]** 我把点 $D$ 置于原点 $(0,0)$，并让 $D,E,C,F$ 落在一条水平线上。对矩形 $ABCD$，取 $A=(0,16)$、$B=(107,16)$、$C=(107,0)$、$D=(0,0)$。

> **[Tool]** Set coordinates accordingly.

**[工具]** 按此设置坐标。

> **[Agent]** Because $EFGH$ is a rectangle with $EF$ horizontal and $FG=17$, set $F=(x_f,0)$, $E=(x_f-184,0)$, and initially set $G=(x_f,+17)$, $H=(x_f-184,+17)$.

**[智能体]** 由于 $EFGH$ 是矩形、$EF$ 水平且 $FG=17$，取 $F=(x_f,0)$、$E=(x_f-184,0)$，并先设 $G=(x_f,+17)$、$H=(x_f-184,+17)$。

> **[Agent]** Impose concyclicity of $A(0,16),D(0,0),G(x_f,17),H(x_f-184,17)$ using the 4-point determinant condition, derive an equation in $x_f$.

**[智能体]** 用四点行列式条件对 $A(0,16),D(0,0),G(x_f,17),H(x_f-184,17)$ 施加共圆约束，导出关于 $x_f$ 的方程。

> **[Tool]** Solve the resulting quadratic for $x_f$; obtain $x_f\approx 184.092$ and thus $x_e=x_f-184\approx 0.092$.

**[工具]** 解所得二次方程，得 $x_f\approx 184.092$，于是 $x_e=x_f-184\approx 0.092$。

> **[Agent]** Compute $CE=|107-x_e|\approx 106.9076$.

**[智能体]** 计算 $CE=|107-x_e|\approx 106.9076$。

> **[Agent]** Swap point orderings ($D$–$C$–$E$–$F$, $E$–$D$–$C$–$F$) and re-derive. At one point, use an angle-sine relation and get $x_e(x_e+184)=17$ leading to $x_e=-92+\sqrt{8481}\approx 0.0923$, hence $CE\approx 106.9076$.

**[智能体]** 交换点的顺序（$D$–$C$–$E$–$F$、$E$–$D$–$C$–$F$）重新推导。其间用了一个正弦关系，得到 $x_e(x_e+184)=17$，从而 $x_e=-92+\sqrt{8481}\approx 0.0923$，于是 $CE\approx 106.9076$。

> **[Agent]** Present an "exact form" $CE=199-\sqrt{8481}$ as the final answer.

**[智能体]** 以"精确形式" $CE=199-\sqrt{8481}$ 作为最终答案。

> **Outcome** — Incorrect: $CE\approx 106.9076$ (reported as $199-\sqrt{8481}$).

**结果** —— 错误：$CE\approx 106.9076$（被写成 $199-\sqrt{8481}$）。

> **Baseline (without experiences).** As shown in Figure 5, the unassisted agent initializes a coordinate system with $D=(0,0)$ and models $ABCD$ as axis-aligned. For $EFGH$, it places $E=(x_f-184,0)$, $F=(x_f,0)$ and, critically, sets $G=(x_f,+17)$, $H=(x_f-184,+17)$, i.e., with a positive vertical orientation for the short side. It then enforces the four-point concyclicity of $A(0,16)$, $D(0,0)$, $G$, $H$ via a determinant condition and solves for $x_f$, yielding $x_f\approx 184.092$ and consequently $x_e=x_f-184\approx 0.092$. From this, it reports $CE\approx 106.9076$ and an "exact" expression $199-\sqrt{8481}$.

**基线（无经验）。** 如图 5 所示，无辅助的智能体以 $D=(0,0)$ 建系，并把 $ABCD$ 视为轴对齐。对 $EFGH$，它取 $E=(x_f-184,0)$、$F=(x_f,0)$，并且在关键处令 $G=(x_f,+17)$、$H=(x_f-184,+17)$——即把短边正向朝上。随后它用行列式条件强制 $A(0,16)$、$D(0,0)$、$G$、$H$ 四点共圆并解出 $x_f$，得 $x_f\approx 184.092$，进而 $x_e=x_f-184\approx 0.092$；据此报告 $CE\approx 106.9076$，并给出"精确"表达式 $199-\sqrt{8481}$。

> This trajectory exhibits three systemic issues: (i) misinterpretation of the vertical orientation (wrong sign for the $y$-coordinates of $G,H$), (ii) inconsistent handling of the order $D$–$E$–$C$–$F$ and the lack of a unified parameterization for segment relations, and (iii) absence of systematic, comprehensive post-solution verification—i.e., no integrated check that the final coordinates simultaneously satisfy rectangle dimensions. These issues lead to an incorrect cyclic constraint (e.g., an intermediate relation of the form $x(x+184)=17$) and acceptance of a spurious solution without full geometric verification. Note that although $CE\approx 106.91$ lies within $0<CE<107$, this alone does not validate the solution; the critical failure was the lack of holistic consistency checks across all problem constraints.

这条轨迹暴露出三个系统性问题：(i) 对竖直方向的误判（$G,H$ 的 $y$ 坐标符号错误）；(ii) 对 $D$–$E$–$C$–$F$ 顺序的处理不一致，缺少统一的线段关系参数化；(iii) 缺少系统、全面的**解后验证**——即没有一致性地检查最终坐标是否同时满足矩形尺寸。这些问题导致错误的共圆约束（例如中间出现 $x(x+184)=17$ 形式的关系），并在未做完整几何验证的情况下接受了伪解。注意：虽然 $CE\approx 106.91$ 落在 $0<CE<107$ 内，但仅此并不足以验证答案；真正的失败在于缺少对全部题目约束的整体一致性检查。

#### 有经验时的轨迹（原文 Figure 6）

> **Experiences (节选)**

**经验（节选）**

> [1] When solving geometry problems with intersections, validate solutions lie within bounded regions or segments, not on extensions, to avoid extraneous answers.

[1] 处理含交点的几何题时，要验证解落在有界区域或线段内，而不是落在延长线上，以避免多余解。

> [7] When solving geometry with constraints (e.g., trapezoids), validate all conditions: parallel sides via slopes, convexity via cross products, to avoid extraneous solutions.

[7] 解带约束的几何题（如梯形）时，要验证所有条件：用斜率验平行、用叉积验凸性，以避免多余解。

> [29] When constructing points on line extensions, carefully interpret directional phrases like "beyond B".

[29] 在延长线上构造点时，要仔细解读"在 B 之外"这类方向性表述。

> [37] In geometry problems with points on sides of a triangle and given segment lengths, first determine all three side lengths by summing the appropriate segments. For example, if points on AB, AC, BC are given with AM, MB, AN, NC, BP, PC, then AB = AM + MB, AC = AN + NC, BC = BP + PC. This ensures the triangle is consistently defined before coordinate placement or area calculations.

[37] 当题目给出三角形各边上的点及线段长度时，先用线段相加定出三条边长。例如 AB、AC、BC 上的点分别给出 AM、MB、AN、NC、BP、PC，则 AB = AM + MB、AC = AN + NC、BC = BP + PC。这样在放坐标或算面积之前，三角形就被一致地定义好了。

> **[Agent]** Fix the order $D$–$E$–$C$–$F$ on a horizontal line. Set $CE=x$ with the segment constraint $0<x<107$. (By [G29],[G1])

**[智能体]** 在水平线上固定顺序 $D$–$E$–$C$–$F$，令 $CE=x$，并施加线段约束 $0<x<107$。（依据 [G29]、[G1]）

> **[Tool]** Record relations: $DE=107-x$ and $CF=184-x$ (from [G37]).

**[工具]** 记录关系：$DE=107-x$、$CF=184-x$（来自 [G37]）。

> **[Tool]** Place $D=(0,0)$, $E=(107-x,0)$, $C=(107,0)$, $F=(291-x,0)$, ensuring $EF=184$.

**[工具]** 置 $D=(0,0)$、$E=(107-x,0)$、$C=(107,0)$、$F=(291-x,0)$，保证 $EF=184$。

> **[Agent]** Choose the vertical orientation consistently: since $A=(0,16)$ and $D=(0,0)$, set the short side $FG=17$ downward, i.e., $H=(107-x,-17)$ and $G=(291-x,-17)$. (This corrects the sign error in the no-experience path)

**[智能体]** 一致地选择竖直方向：由于 $A=(0,16)$、$D=(0,0)$，令短边 $FG=17$ 朝下，即 $H=(107-x,-17)$、$G=(291-x,-17)$。（这修正了无经验路径中的符号错误）

> **[Agent]** Impose concyclicity using the circle equation $x^2+y^2+Dx+Ey+F=0$. With $A(0,16)$ and $D(0,0)$, get $F=0$, $E=-16$.

**[智能体]** 用圆方程 $x^2+y^2+Dx+Ey+F=0$ 施加共圆约束。代入 $A(0,16)$、$D(0,0)$ 得 $F=0$、$E=-16$。

> **[Tool]** Substitute $H(107-x,-17)$ and $G(291-x,-17)$ to obtain two equations. Subtract to eliminate constants and get $D=2x-398$.

**[工具]** 代入 $H(107-x,-17)$ 与 $G(291-x,-17)$ 得两个方程，相减消去常数项得 $D=2x-398$。

> **[Agent]** Substitute back to get the quadratic $x^2-398x+30576=0$.

**[智能体]** 回代得到二次方程 $x^2-398x+30576=0$。

> **[Tool]** Compute the discriminant: $398^2-4\cdot 30576=36100=190^2$. Roots: $x=294$ and $x=104$.

**[工具]** 计算判别式：$398^2-4\cdot 30576=36100=190^2$。根为 $x=294$ 与 $x=104$。

> **[Agent]** Apply the segment constraint $0<x<107$ to discard $x=294$ and select $x=104$ (by [G1])

**[智能体]** 用线段约束 $0<x<107$ 排除 $x=294$，选取 $x=104$。（依据 [G1]）

> **[Agent]** (Full verification by [G7]) $DE=107-104=3$, $CF=184-104=80$, $EF=184$, $FG=17$. The circle $x^2+y^2-190x-16y=0$ passes through $A=(0,16),D=(0,0),H=(3,-17),G=(187,-17)$. All constraints satisfied.

**[智能体]** （依据 [G7] 做完整验证）$DE=107-104=3$、$CF=184-104=80$、$EF=184$、$FG=17$。圆 $x^2+y^2-190x-16y=0$ 经过 $A=(0,16)$、$D=(0,0)$、$H=(3,-17)$、$G=(187,-17)$。所有约束满足。

> **Outcome** — Correct: $CE=104$.

**结果** —— 正确：$CE=104$。

> **Enhanced (With Experiences).** Refer to Figure 6, with a curated experience pool, the agent follows a structured pipeline:

**增强版（带经验）。** 如图 6，在精心整理的经验池引导下，智能体遵循一条结构化流程：

> - Directional ordering ([29]) and boundedness validation ([1]): It fixes the order $D$–$E$–$C$–$F$ on a line and sets $CE=x$ with $0<x<107$, ensuring $E$ lies on segment $DC$ and $F$ lies beyond $C$.

- **方向排序（[29]）与有界性验证（[1]）**：在一条直线上固定顺序 $D$–$E$–$C$–$F$，令 $CE=x$ 且 $0<x<107$，确保 $E$ 落在段 $DC$ 上、$F$ 落在 $C$ 之外。

> - Segment-addition parameterization ([37]): It uses $DE+EC=DC=AB=107$ and $EC+CF=EF=184$ to obtain $DE=107-x$, $CF=184-x$, and places $D=(0,0)$, $E=(107-x,0)$, $C=(107,0)$, $F=(291-x,0)$.

- **线段相加参数化（[37]）**：用 $DE+EC=DC=AB=107$ 与 $EC+CF=EF=184$ 得到 $DE=107-x$、$CF=184-x$，并置 $D=(0,0)$、$E=(107-x,0)$、$C=(107,0)$、$F=(291-x,0)$。

> - Consistent vertical orientation and cyclic modeling: Noting $A=(0,16)$, $D=(0,0)$, it orients the short side downward ($FG=17$) so $H=(107-x,-17)$, $G=(291-x,-17)$. Using the circle equation ... reduces to the quadratic $x^2-398x+30576=0$, with discriminant $398^2-4\cdot 30576=36100=190^2$ and roots $x=104,\,294$.

- **一致的竖直方向与共圆建模**：注意到 $A=(0,16)$、$D=(0,0)$，它把短边朝下（$FG=17$），于是 $H=(107-x,-17)$、$G=(291-x,-17)$。用圆方程 …… 化简为二次方程 $x^2-398x+30576=0$，判别式 $398^2-4\cdot 30576=36100=190^2$，根为 $x=104,\,294$。

> - Root selection and full verification ([1], [7]): Applying $0<x<107$ filters out $x=294$, selecting $x=104$. The agent then verifies all constraints: $DE=107-104=3$, $CF=184-104=80$, $EF=184$, $FG=17$, and confirms that the circle $x^2+y^2-190x-16y=0$ passes through $A=(0,16)$, $D=(0,0)$, $H=(3,-17)$, $G=(187,-17)$.

- **选根与完整验证（[1]、[7]）**：用 $0<x<107$ 滤掉 $x=294$，选 $x=104$。随后验证所有约束：$DE=107-104=3$、$CF=184-104=80$、$EF=184$、$FG=17$，并确认圆 $x^2+y^2-190x-16y=0$ 经过 $A=(0,16)$、$D=(0,0)$、$H=(3,-17)$、$G=(187,-17)$。

> **Comparative Analysis.** This case reveals a clear causal link between experience-guided behaviors and correctness. Experience [29] eliminates directional ambiguity and enforces the correct collinearity order, directly addressing the baseline's misplacement of $G,H$. Experience [37] induces a clean single-variable parameterization ($DE=107-x$, $CF=184-x$), which simplifies the cyclic constraint to a solvable quadratic. Experience [1] imposes a necessary boundedness filter ($0<x<107$) to discard extraneous roots. Finally, experience [7] mandates comprehensive post-solution verification (rectangle dimensions, collinearity, concyclicity), preventing acceptance of spurious solutions.

**对比分析。** 这个案例清楚显示了"经验引导的行为"与"答案正确性"之间的因果链。经验 [29] 消除了方向歧义、强制了正确的共线顺序，直接针对基线把 $G,H$ 放错的问题。经验 [37] 诱导出干净的单变量参数化（$DE=107-x$、$CF=184-x$），把共圆约束化简为可解的二次方程。经验 [1] 施加了必要的有界性过滤（$0<x<107$）以剔除多余根。最后经验 [7] 强制做全面的解后验证（矩形尺寸、共线性、共圆性），阻止接受伪解。

> Compared to the unassisted trajectory, the experience-informed reasoning corrects the vertical orientation, resolves ordering and parameterization inconsistencies, and installs principled validation gates. This case demonstrates the positive impact of integrating domain-specific experiences on reliability and accuracy in tool-integrated mathematical reasoning.

与无辅助轨迹相比，经验引导的推理修正了竖直方向、解决了排序与参数化的不一致，并安装了有原则的验证关卡。该案例展示了在工具整合的数学推理中引入领域经验对可靠性与准确性的正面作用。

### A.2 Experience-Guided Web Searching / 经验引导的网页检索

> We consider a web searching task from WebWalkerQA: quantify 2024 rewards for (i) creators in the Creator Program (weekly amount), and (ii) players in the Play-2-Airdrop during Private Beta 4 (total pool and duration).

考虑 WebWalkerQA 的一道网页检索题：量化 2024 年的两类奖励——(i) Creator Program 中创作者的奖励（每周额度）；(ii) Private Beta 4 期间参与 Play-2-Airdrop 的玩家奖励（总池与时长）。

> **Baseline (without experiences).** As summarized in Figure 7, the unassisted agent issues multiple broad searches and relies heavily on result snippets and third-party summaries, delaying clicks into authoritative pages. It eventually opens the PB4 registration post to confirm "Play-2-Airdrop Campaign: 200,000 ILV over six months," but continues to scan snippets for the Creator Program value without opening the relevant official post. Connection errors to one official page cause the agent to revert to broad searches rather than alternative primary-source strategies (e.g., site-specific queries or adjacent official posts). The trajectory remains incomplete: it reports the Play-2-Airdrop figure but fails to confirm the Creator Program's "100 ILV weekly" from an official source, yielding an incorrect/incomplete answer.

**基线（无经验）。** 如图 7 概括，无辅助的智能体反复做宽泛搜索，严重依赖结果摘要与第三方转述，迟迟不点进权威页面。它最终打开了 PB4 报名帖，确认了"Play-2-Airdrop 活动：200,000 ILV，历时六个月"，但随后仍只在摘要层反复扫描 Creator Program 的数值，而不去打开相关官方帖。因某个官方页面连接失败，它退回宽泛搜索，而不是改用其他一手来源策略（例如站内定向查询或临近的官方帖）。轨迹始终不完整：它报出了 Play-2-Airdrop 的数字，却未能从官方来源确认 Creator Program 的"每周 100 ILV"，最终给出错误/不完整的答案。

> **Enhanced (With Experiences).** Refer to Figure 8. With a curated experience pool, the agent follows a disciplined pipeline: (1) prioritize official sources ([14], [4]) and open the PB4 overview and registration posts to extract the "200,000 ILV over six months" and Testnet/Mainnet allocation structure; (2) refine search terms to target formal titles ([2], [12], [1]) and open "The Illuvium Creator Program Is Getting An Upgrade!"; (3) extract the exact line "The prize pool of 100 ILV tokens awaits participating Creators each week," and (4) synthesize both verified statements into a complete answer aligned with the question requirements ([25]). This results in the correct, fully supported output: creators earn 100 ILV weekly; players have a 200,000 ILV pool distributed over six months in PB4's Play-2-Airdrop.

**增强版（带经验）。** 见图 8。在精心整理的经验池引导下，智能体遵循一条有纪律的流程：(1) 优先官方来源（[14]、[4]），打开 PB4 总览与报名帖，提取"200,000 ILV / 六个月"以及 Testnet/Mainnet 的配额结构；(2) 把检索词精炼到正式标题（[2]、[12]、[1]），打开 "The Illuvium Creator Program Is Getting An Upgrade!"；(3) 从原文精确摘出"The prize pool of 100 ILV tokens awaits participating Creators each week"；(4) 把两条已核实陈述综合成符合题目要求的完整答案（[25]）。最终得到正确、证据完整的输出：创作者每周 100 ILV；玩家在 PB4 的 Play-2-Airdrop 中共享 200,000 ILV、分六个月发放。

> **Comparative Analysis.** Experience-guided behaviors directly address baseline deficiencies: primary source prioritization ([14], [4]) removes reliance on snippets and third-party coverage; document identification ([1]) and iterative refinement ([2], [12]) ensure the agent locates and opens the exact Creator Program post; partial match evaluation ([25]) steers the agent to confirm numerical claims at their authoritative origin. In contrast, the baseline wastes context on searches without content acquisition, leaves critical values unverified, and produces an incomplete answer.

**对比分析。** 经验引导的行为直接针对基线的缺陷：一手来源优先（[14]、[4]）消除了对摘要与第三方内容的依赖；文档识别（[1]）与迭代精炼（[2]、[12]）确保智能体定位并打开正确的 Creator Program 官方帖；部分匹配评估（[25]）引导智能体回到权威源头核实数值主张。相反，基线把上下文浪费在"只搜不读"上，让关键数值长期未经验证，最终给出不完整答案。

> 原文 Figure 7、Figure 8 还给出了完整的逐步轨迹日志（搜索词、打开链接、抽取内容、Outcome）。其结构与 A.1 的轨迹一致：`[Agent]` 表示模型发言，`[Tool]` 表示工具返回；Outcome 行给出最终答案与正误。

---

## Appendix B Prompts / 附录 B 提示词

> In this appendix, we provide the prompts used in math reasoning tasks. Figures 9 and 10 present the prompts for solving math tasks. Figures 11 and 12 are used in group relative semantic advantage. Figure 13 works for optimizing the experiential knowledge $\mathcal{E}$.

本附录给出数学推理任务中使用的提示词。图 9、图 10 是求解数学题用的提示词；图 11、图 12 用于组相对语义优势；图 13 用于优化经验知识 $\mathcal{E}$。

> 以下提示词保留英文原文（可直接复制使用），其后附中文说明与译文要点。

### B.1 System Prompt for ReAct in Math Reasoning（原文 Figure 9）

````text
Solve the following problem step by step. You now have the ability to selectively write
executable Python code to enhance your reasoning process, e.g., calculating numbers and
verifying math computations. Never directly just printing your semantic reasoning in Python.
The Python code will be executed by an external sandbox, and the output (returned as a dict
with the message in the "message" field) can be returned to aid your reasoning and help you
arrive at the final answer. The Python code should be complete scripts, including necessary
imports.
Each code snippet is wrapped with
```python
code snippet
```.
The last part of your final response should be in the following format:
<answer>
\boxed{The final answer goes here.}
</answer>
````

中文要点：逐步解题；可以按需编写可执行的 Python 代码来辅助推理（如算数、验证计算），但**不要**把纯语义推理直接 print 出来；代码由外部沙箱执行，结果以 dict 形式（`message` 字段）返回；代码必须是完整脚本、含必要 import；每段代码用"三重反引号 + python"包裹；最终回复末尾必须是 `<answer>\boxed{最终答案}</answer>` 格式。

### B.2 Prompt for Involving Experiential Knowledge $\mathcal{E}$（原文 Figure 10）

```text
Please solve the problem:
{problem}

When solving problems, you MUST first carefully read and understand the helpful instructions
and experiences:
{experiences}
```

中文要点：先给出题目 `{problem}`；再用 `{experiences}` 注入经验库，并要求模型**必须**先仔细阅读、理解这些有用指示与经验，然后解题。

### B.3 Prompt for Trajectory Summarization in Group Advantage Computation（原文 Figure 11）

```text
An agent system may be provided with some experiences, and then it produces the following
trajectory to solve the given problem. Please summarize the trajectory step-by-step:
1. For each step, describe what action is being taken, and which experience has been used in
   this step.
2. Given the grading of this rollout and the correct answer, identify and explain any steps
   that represent detours, errors, or backtracking, highlighting why they might have occurred
   and what their impact was on the trajectory's progress.
3. Maintain all the core outcome of each step, even if it was part of a flawed process.

<trajectory>
{trajectory}
</trajectory>
<evaluation>
{whethe the answer is correct or not}
</evaluation>
<groundtruth>
{the ground truth answer}
</groundtruth>

Only return the trajectory summary of each step, e.g.,
1. what happened in the first step and the core outcomes
2. what happened in the second step and the core outcomes
3. ...
```

中文要点：给定一条轨迹、评分结果与真值，要求模型逐步摘要：(1) 每步在做什么动作、用了哪条经验；(2) 结合评分与正确答案，指出并解释哪些步骤是绕路、错误或回溯，为何发生、对推进有何影响；(3) 即便过程有缺陷，也要保留每步的核心产出。只输出逐步摘要。

### B.4 Prompt for Group Advantage Computation（原文 Figure 12）

````text
An agent system is provided with a set of experiences and has tried to solve the problem
multiple times with both successful and wrong solutions. Review these problem-solving attempts
and extract generalizable experiences. Follow these steps:
1. Trajectory Analysis:
   - For successful steps: Identify key correct decisions and insights
   - For errors: Pinpoint where and why the reasoning went wrong
   - Note any important patterns or strategies used/missed
   - Review why some trajectories fail? Is there any existing experiences are missed, or
     experiences do not provide enough guidance?
2. Update Existing Experiences
   - Some trajectories may be correct and others may be wrong, you should ensure there are
     experiences can help to run correctly
   - You have three options: [modify, add, delete]
     * modify: You can modify current experiences to make it helpful
     * add: You can introduce new experiences to improve future performance
     * delete: You can delete existing experiences
   - You can update at most {max number of operations} clear, generalizable lessons for this case
   - Before updating each experience, you need to:
     * Specify when it would be most relevant
     * List key problem features that make this experience applicable
     * Identify similar problem patterns where this advice applies
3. Requirements for each experience that is modified or added.
   - Begin with general background with several words in the experience
   - Focus on strategic thinking patterns, not specific calculations
   - Emphasize decision points that could apply to similar problems
Please provide reasoning in details under the guidance of the above 3 steps.
After the step-by-step reasoning, you will finish by returning in this JSON format as follows:
```json
[
  {
    "option": "modify",
    "experience": "the modified experience",
    "modified_from": "G17"
  },
  {
    "option": "add",
    "experience": "the added experience"
  },
  {
    "option": "delete",
    "delete_id": "the deleted experience ID"
  }
]
```
Note that your updated experiences may not need to cover all the options. You can only use one
type of updates or choose to remain all experiences unchanged.

<problem>
{problem}
</problem>
<trajectories>
{ G summarized trajectories in the same group}
</trajectories>
<groundtruth>
{answer}
</groundtruth>
<experience>
{experiences}
</experience>
````

中文要点：给定同一题的一组（$G$ 条）已摘要轨迹、真值、现有经验库，要求模型：(1) 分析轨迹——成功步的关键正确决策与洞见、错误步的出错位置与原因、用/漏用的重要模式与策略、以及"为什么有些轨迹失败、是否有经验缺失或经验指导不足"；(2) 更新经验——最多 `{max number of operations}` 条清晰且可泛化的经验，可选 modify / add / delete；每条经验更新前要说明"何时最相关、哪些题目特征使其适用、哪些相似题型可用"；(3) 经验写作要求——以若干词的通用背景开头、聚焦策略性思维而非具体计算、强调可迁移到同类题的决策点。最终以 JSON 数组返回操作列表。

### B.5 Prompt for the Optimization Step（原文 Figure 13）

````text
An agent system is provided with a set of experiences and has tried to solve the problem
multiple times. From the reflections, some suggestions on the existing experiences have been
posed. Your task is to collect and think for the final experience revision plan. Each final
experience must satisfy the following requirements
1. It must be clear, generalizable lessons for this case, with no more than 32 words
2. Begin with general background with several words in the experience
3. Focus on strategic thinking patterns, not specific calculations
4. Emphasize decision points that could apply to similar problems
5. Avoid repeating saying similar experience in multiple different experiences

<experience>
{experiences}
</experience>
<suggested_updates>
{all group advantage in current batch}
</suggested_updates>
Please provide reasoning in each of the suggestions, and think for how to update existing
experiences
You have three update options: [modify, merge, delete]
- modify: You can modify current experiences to make it helpful
- merge: You can merge some similar experiences into a more general forms to reduce duplication
- delete: You can delete an experience
After generating the step-by-step reasoning, you need to give the final experience revision
details by returning in this JSON format as follows:
```json
[
  {
    "option": "modify",
    "experience": "the modified experience",
    "modified_from": "G17"
  },
  {
    "option": "merge",
    "experience": "the merged experience",
    "merged_from": ["C1", "C3", "S4"]
  },
  {
    "option": "delete",
    "delete_id": "the deleted experience ID"
  }
]
```
Note that your updated experiences may not need to cover all the options. You can only use one
type of updates or choose to remain all experiences unchanged.
````

中文要点：这是"优化步"——把同一 batch 内所有语义优势（`suggested_updates`）汇总，让模型思考最终的修订计划。每条最终经验必须满足：不超过 32 词、以通用背景开头、聚焦策略思维、强调可迁移的决策点、避免多条经验重复说同一件事。操作类型为 modify / merge / delete，其中 merge 至少需要 2 个来源 id。最终以 JSON 数组返回。

> 注意 B.4 与 B.5 的差别：B.4 是"组优势计算"（从一组轨迹中提炼语义优势），B.5 是"优化步"（把一个 batch 内所有语义优势合并成对经验库的最终修订方案，多了 merge 操作、多了 32 词长度限制）。

---

## Appendix C Examples of Learned Experiences / 附录 C 学到的经验示例

> In this appendix, we provide some examples in Figure 14, which are extracted from 48 learned experiences by Training-Free GRPO with tool use in Math Reasoning.

本附录给出图 14 中的若干示例，它们摘自 Training-Free GRPO（数学推理、使用工具）学到的 48 条经验。

> [1]. When solving geometry problems with intersections, validate solutions lie within bounded regions or segments, not on extensions, to avoid extraneous answers.

[1] 处理含交点的几何题时，验证解落在有界区域或线段内，而非落在延长线上，以避免多余解。

> [2]. When multiple locations are described relative to a common point using compass directions (e.g., southwest, southeast), analyze the angle between these directions. Southwest and southeast from the same point form a 90° angle, suggesting a right triangle configuration. This insight often allows using the Pythagorean theorem rather than more complex coordinate geometry approaches.

[2] 当若干位置以相对同一参考点的方位（如西南、东南）描述时，分析这些方位之间的夹角。同一参考点的西南与东南构成 90° 角，提示直角三角形构型。这一洞见常常让你用勾股定理，而不是更复杂的解析几何。

> [3]. When scoring systems reward consecutive successes, analyze whether bonuses are additive or replace base scores. Test small examples to resolve ambiguity.

[3] 当计分系统对连续成功给奖励时，先判断奖励是**叠加**在基础分之上还是**替换**基础分。用小例子试算来消除歧义。

> [10]. When using mathematical invariants to prove impossibility, always validate them against known achievable states or small cases. If an invariant suggests a state is unreachable but you can construct a valid sequence reaching it, re-examine your invariant analysis - you may have made an error in the mathematical reasoning or the invariant may not be preserved as claimed.

[10] 用数学不变量证明"不可能"时，务必用已知可达状态或小规模情形校验该不变量。若不变量声称某状态不可达，而你却能构造出到达它的合法序列，就重新检查不变量分析——要么数学推理有误，要么该不变量并不像你声称的那样被保持。

> [11]. When solving 'smallest prime' problems involving divisibility of large expressions like geometric series, first handle primes 2 and 3 as special cases. Then systematically check primes in ascending order using multiplicative order properties: for prime p > 3, p divides the sum if the multiplicative order of the base modulo p divides the exponent in the closed form. This avoids unnecessary direct computation of huge numbers.

[11] 解"最小质数"类问题（涉及等比数列这类大表达式的整除性）时，先把 2 和 3 作为特例处理；再用乘法阶性质按升序系统检验质数：对 p > 3，若底数模 p 的乘法阶整除闭式中的指数，则 p 整除该和式。这样可避免对大数做不必要的直接计算。

> [12]. For expected extreme statistics in combinatorial problems, use direct enumeration for small sizes. For larger problems, develop combinatorial counting methods instead of expectation formulas.

[12] 组合问题中求极值统计量的期望时，小规模直接枚举；规模较大时，开发组合计数方法，而不是套期望公式。

> [21]. For complex polynomials with real parameters, separate real and imaginary parts to find when real roots exist or all are non-real.

[21] 对含实参数的复多项式，分离实部与虚部，以确定何时存在实根、何时全为非实根。

> [22]. For right triangles with symmetric points on a circle, assume equal y-coordinates and opposite x to simplify area maximization.

[22] 对圆上取对称点的直角三角形，可假设 y 坐标相等、x 坐标相反，以简化面积最大化。

> [32]. For points on concentric circles, collinearity along a ray minimizes the circumradius to half the max-min radius difference.

[32] 对同心圆上的点，沿同一条射线共线可使外接圆半径最小，最小值为最大与最小半径差的一半。

> [33]. In state transition problems with additive operations, consider binary representation invariants. The number of 1's often determines extremal states or transition possibilities.

[33] 在带加法操作的状态转移问题中，考虑二进制表示的守恒量（不变量）。1 的个数常常决定极值状态或可达转移。

> 原文 Figure 14 共列 48 条经验中的 11 条（编号 1、2、3、10、11、12、21、22、32、33 等），其余以省略号略去。

---

## 附：术语对照（编者整理）

| 英文 | 中文 | 说明 |
|---|---|---|
| Training-Free GRPO | 免训练组相对策略优化 | 本文方法，不改参数只改上下文 |
| semantic advantage | 语义优势 | 用自然语言写出的组内相对优势 |
| numerical advantage | 数值优势 | 原版 GRPO 的 $(r_i-\text{mean})/\text{std}$ |
| token prior | token 先验 | 经验库在提示词中起的作用 |
| experiential knowledge ($\mathcal{E}$) | 经验知识（库） | 外部维护、可增删改的经验集合 |
| rollout | 轨迹采样 / 多路采样 | 对同一 query 生成多条输出 |
| group size | 组大小 | 每个 query 采样的条数 $G$ |
| Mean@32 | 32 次均值 | 每题独立跑 32 次取平均 Pass@1 |
| out-of-domain (OOD) | 域外 | 训练集之外的评测集 |
| multi-epoch learning | 多轮学习 | 对同一小数据集反复过若干遍 |

> 引用本文时请以 arXiv 原文为准：<https://arxiv.org/abs/2510.08191>。本对照本为人工转写，若与原文冲突，以原文为准。

