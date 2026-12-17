# SPPO：用自博弈偏好优化对齐语言模型（中英对照）

> **Self-Play Preference Optimization for Language Model Alignment**
> Yue Wu\*, Zhiqing Sun\*, Huizhuo Yuan\*, Kaixuan Ji, Yiming Yang, Quanquan Gu（UCLA / CMU）
> arXiv:2405.00675v5（2024-10-04）｜原文：https://arxiv.org/abs/2405.00675｜代码：https://github.com/uclaml/SPPO
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**；公式按原文编号。
> 覆盖说明：本文对照**摘要、§1 引言、§2 预备（偏好模型 vs 偏好概率）、§4 方法（4.1–4.4，含 SPPO 目标与算法 1）**，以及**主要实验结果**；§3、§5 的工程细节与附录未逐段转写。

---

## 编者按（不属于原文）

把这篇放进"自我博弈"这一栏，是因为它把"对齐"从**拟合一个奖励标量**改写成**求解一个二人零和（更准确说：常和）博弈的纳什均衡**：

- 传统 RLHF 用 Bradley–Terry 把偏好压成一个标量奖励 → 假设偏好是**可传递、理性**的；但人不是。
- SPPO 直接对**偏好概率** $P(y\succ y'\mid x)$ 建模（成对比较的胜率），把策略当作博弈的一方，**自己和自己对打**（self-play），用迭代的方式逼近均衡。
- 关键工程结果：**只用 60k 条 prompt（没有回答）**、**不用 GPT-4 之类的外部监督**、配一个 **0.4B 的偏好模型 PairRM**，从 Mistral-7B-Instruct 训出 **AlpacaEval 2.0 长度控制胜率 28.53%**；从 Llama-3-8B-Instruct 出发达到 **38.77%**。

对本目录其他材料的连接：第 07/08 两篇讲"模型在压力下放弃正确答案"，SPPO 这一支则试图**从训练目标上**解决"对齐到谁的偏好"；而 PRIME / TF-GRPO 那一支（`docs/papers/01`、`02`）试图**完全绕开训练**。三者是同一问题的三种代价曲线。

---

## Abstract / 摘要

> Standard reinforcement learning from human feedback (RLHF) approaches relying on parametric models like the Bradley-Terry model fall short in capturing the intransitivity and irrationality in human preferences.

依赖 Bradley–Terry 这类**参数化模型**的标准 RLHF 方法，**无法刻画人类偏好中的不可传递性（intransitivity）与非理性**。

> Recent advancements suggest that directly working with preference probabilities can yield a more accurate reflection of human preferences, enabling more flexible and accurate language model alignment.

近期进展表明：**直接以偏好概率为对象**，能更准确地反映人类偏好，从而实现更灵活、更准确的语言模型对齐。

> In this paper, we propose a self-play-based method for language model alignment, which treats the problem as a constant-sum two-player game aimed at identifying the Nash equilibrium policy.

本文提出一种**基于自博弈**的对齐方法：把问题视为一个**常和二人博弈**，目标是找出**纳什均衡策略**。

> Our approach, dubbed Self-Play Preference Optimization (SPPO), utilizes iterative policy updates to provably approximate the Nash equilibrium.

我们把该方法称为 **Self-Play Preference Optimization（SPPO）**，它通过**迭代的策略更新**，**可证明地**逼近纳什均衡。

> Additionally, we propose a new SPPO objective which is both strongly motivated by theory and is simple and effective in practice.

此外，我们提出一个新的 **SPPO 目标函数**：它**有很强的理论依据**，同时在实践中**简单有效**。

> In our experiments, using only 60k prompts (without responses) from the UltraFeedback dataset and without any prompt augmentation, by leveraging a pre-trained preference model PairRM with only 0.4B parameters, SPPO can obtain a model from fine-tuning Mistral-7B-Instruct-v0.2 that achieves the state-of-the-art length-controlled win-rate of 28.53% against GPT-4-Turbo on AlpacaEval 2.0.

实验中，**仅使用 UltraFeedback 的 60k 条 prompt（不含回答）**、**不做任何 prompt 增广**，借助一个**只有 0.4B 参数**的预训练偏好模型 **PairRM**，SPPO 微调 **Mistral-7B-Instruct-v0.2** 得到的模型，在 **AlpacaEval 2.0** 上对 GPT-4-Turbo 取得**长度控制胜率 28.53%** 的 SOTA。

> It also outperforms the (iterative) DPO and IPO on MT-Bench, Arena-Hard, and the Open LLM Leaderboard. Starting from a stronger base model Llama-3-8B-Instruct, we are able to achieve a length-controlled win rate of 38.77%.

它在 **MT-Bench、Arena-Hard 与 Open LLM Leaderboard** 上也优于（迭代式）DPO 与 IPO。从更强的基座 **Llama-3-8B-Instruct** 出发，长度控制胜率达到 **38.77%**。

> Notably, the strong performance of SPPO is achieved without additional external supervision (e.g., responses, preferences, etc.) from GPT-4 or other stronger language models.

值得注意的是，SPPO 的强表现**不需要**来自 GPT-4 或其他更强模型的**额外外部监督**（如回答、偏好等）。

---

## 1 Introduction / 引言（要点）

> RLHF … has led to significant empirical success in fine-tuning … However … these models encounter challenges in tasks requiring high levels of reliability, safety, and ethical alignment.

RLHF 在微调上取得了显著的经验成功。……然而，在要求高可靠、安全与伦理对齐的任务上，这些模型仍面临挑战。

> 引言的核心动机（编者归纳）：**RLHF 的瓶颈在"奖励模型"这一层**——它把复杂的偏好压成一个标量，既丢掉了偏好的不可传递性，也让后续优化受限于这个"已冻结的近似"。

---

## 2 预备：从"偏好模型"到"偏好概率"（要点）

> 原文对比了两条路线：
> - **参数化偏好模型**（Bradley–Terry）：$P(y_w\succ y_l\mid x)=\sigma\big(r(y_w)-r(y_l)\big)$ ——用一个标量差解释偏好，天然假设**传递性**。
> - **偏好概率/胜率**：直接建模 $P(y\succ \pi\mid x)$ ——不要求存在一个全局一致的标量奖励。

这一区别正是 SPPO 的出发点：**只要你能问"这条回答比那批回答更好的概率是多少"，就能做优化**，不必先拟合一个奖励函数。

---

## 4 Method / 方法

### 4.1 把对齐写成常和二人博弈

> 原文把对齐问题写成：策略与"对手"（自身的历史版本 / 参考策略）对打，目标是最大化**胜率** $P(y\succ \pi_t\mid x)$，并在 KL 约束下更新。均衡点满足"任何一方都无法通过单方面改变策略提高胜率"。

### 4.2 SPPO 算法（Algorithm 1）

> **Algorithm 1** 的每轮 $t$：
> 1. 采样 $x\sim\mathcal{X}$，由当前策略生成 $K$ 条回答 $y_{1:K}\sim\pi_t(\cdot\mid x)$；
> 2. 用偏好模型给**两两胜率** $P(y_k\succ y_{k'}\mid x)$ 打分（共 $O(K^2)$ 次查询）；
> 3. 构造数据集 $\mathcal{D}_t=\{(x_i,y_i,\hat P(y_i\succ\pi_t\mid x_i))\}$；
> 4. 按式 (4.7) 更新 $\theta$。

> ［原文要点］In each round $t$, Algorithm 1 will first generate $K$ responses … Then, the preference oracle $P$ will be queried to calculate the win rate among the $K$ responses … One straightforward design choice is to include all $K$ responses into $D_t$ and each $\hat P(y_i\succ\pi_t\mid x)$ is estimated by comparing $y_i$ to all $K$ responses.

每轮先生成 $K$ 条回答；再由偏好"神谕" $P$ 计算这 $K$ 条之间的胜率；一个直接的设计是把全部 $K$ 条都放进 $\mathcal{D}_t$，并用 $y_i$ 与其余 $K$ 条的比较来估计 $\hat P(y_i\succ\pi_t\mid x)$。

### 4.3 SPPO 目标（式 4.7）

$$\theta_{t+1}=\arg\min_{\theta}\ \mathbb{E}_{(x,y,\hat P)\sim\mathcal{D}_t}\left[\left(\log\frac{\pi_\theta(y\mid x)}{\pi_t(y\mid x)}-\eta\Big(\hat P(y\succ\pi_t\mid x)-\tfrac12\Big)\right)^{2}\right]\tag{4.7}$$

> Intuitively, if a tie occurs (i.e., $P(y\succ\pi_t\mid x)=1/2$), we prefer the model does not update weight at $y$. If $y$ wins over $\pi_t$ on average (i.e., $P>1/2$), then we increase the probability density at $y$ to employ the advantage of $y$ over $\pi_t$.

直观上：若打平（$P=1/2$），我们希望模型在 $y$ 上**不更新**；若 $y$ 平均上**赢过** $\pi_t$（$P>1/2$），就**提高** $y$ 处的概率密度，以利用 $y$ 相对 $\pi_t$ 的优势。

> 用一句话概括这个损失：**"把对数概率比的偏移量，回归到 $\eta(P-\frac12)$ 这个目标上"**——胜率高于 1/2 就往上推，低于就往下压，等于 1/2 就不动。

### 4.4 与策略梯度的联系（为什么它"像 PG 但更稳"）

> While SPPO is derived from the iterative framework for two-player games, the square loss in the SPPO objective (4.4) provides an alternative interpretation for SPPO as a semi-online variant of policy gradient method … The difference from standard policy gradient is that it collects samples from $\pi_{\theta_t}$ at the start of iteration $t$, rather than perform on-policy sampling at each gradient step.

SPPO 虽源自二人博弈的迭代框架，但其平方损失可被解释为**策略梯度的半在线（semi-online）变体**：与标准策略梯度的差别在于，它在第 $t$ 轮**开始时**从 $\pi_{\theta_t}$ 采一批样本，而不是在每个梯度步都做 on-policy 采样。

> … the win rate $P(y\succ\pi_{\theta_t}\mid x)$ is exactly the reward SPPO aims to maximize, and $\eta^{-1}\log Z_{\pi_{\theta_t}}(x)$ is in fact the best possible baseline—the (soft) value function. When the value function is not available in practice, it can be replaced by any constant baseline to reduce the variance … We choose $1/2$ as a good approximation.

……**胜率 $P$ 就是 SPPO 要最大化的奖励**；而 $\eta^{-1}\log Z$ 实际上是最优基线——（软）价值函数。实践中拿不到价值函数时，可用任意常数基线降方差，**作者选 $1/2$** 作为良好近似。

> 这句话解释了为什么这个目标"简单却有效"：**它把"需要 critic/价值网络"的部分换成了一个常数 1/2**，于是不需要 PPO 的裁剪、TRPO 的 Hessian，也不需要维护 Q-critic/V-critic/actor 多组件。

---

## 5 主要结果

| 设置 | 结果 |
|---|---|
| 基座 Mistral-7B-Instruct-v0.2 | AlpacaEval 2.0 **长度控制胜率 28.53%**（对 GPT-4-Turbo） |
| 基座 Llama-3-8B-Instruct | 长度控制胜率 **38.77%** |
| 数据 | UltraFeedback **60k prompts（无回答）**，无 prompt 增广 |
| 偏好模型 | **PairRM，0.4B** 参数 |
| 外部监督 | **无**（不需要 GPT-4 的回答/偏好） |
| 对比 | 在 MT-Bench、Arena-Hard、Open LLM Leaderboard 上优于（迭代）DPO 与 IPO |

> 这组数字的关键在于**"输入极简"**：只有 prompt、没有参考答案、没有强模型蒸馏——**偏好信号完全来自一个 0.4B 的成对比较模型**。这对"没有大模型预算"的团队意义很大。

---

## 术语对照

| English | 中文 | 说明 |
|---|---|---|
| preference probability / win rate | 偏好概率 / 胜率 | $P(y\succ y'\mid x)$ |
| constant-sum two-player game | 常和二人博弈 | 一方所得即另一方所失（和固定） |
| Nash equilibrium | 纳什均衡 | 单方无法靠改变策略获益 |
| self-play | 自博弈 | 策略与自身历史版本对打 |
| semi-online policy gradient | 半在线策略梯度 | 每轮开始采样一次 |
| baseline | 基线 | 用于降方差，此处取 1/2 |
| Bradley–Terry | BT 模型 | 把偏好压成标量差 |

---

## 对"AI伙伴"的启示（编者）

1. **如果要做偏好对齐**，不必先训奖励模型：只要有**成对比较**的能力（哪怕来自一个小模型），SPPO 的目标就能直接用；
2. **"打平就不动"** 这个性质很重要——它天然抑制"过度优化"（对抗 reward hacking 的一种结构性保险）；
3. 但它仍然是**训练**路线：需要 GPU、需要重训。若目标是"不改参数、只改上下文"，应回到本目录 `01 TF-GRPO` / `02 PRIME` 那条线。

---

> 引用请以 arXiv 原文为准：<https://arxiv.org/abs/2405.00675>；代码：<https://github.com/uclaml/SPPO>
