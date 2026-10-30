# SuperSycophantic：从单轮到多轮的前沿模型谄媚压力测试（中英对照）

> **SuperSycophantic: Stress-Testing Frontier LLMs from Single- to Multi-Turn Sycophancy**
> Terry Jingchen Zhang, Oscar Stephen Yasunaga, Wenyuan Jiang, Jessica Bo, Florent Draye, Aydin Javadov, Arth Singh, Lucille Muir, Victoria Oldemburgo de Mello, Bernhard Schölkopf, Zhijing Jin
> NeurIPS 2026（Poster，Sydney，2026-12-10）｜会议页：https://neurips.cc/virtual/2026/poster/148794
> 代码与基准：https://github.com/AI4Collaboration/SuperSycophantic
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**。
> **材料说明（重要）**：本节依据两份材料——① NeurIPS 会议页的**摘要**（逐句对照）；② 用户提供的 **5 页幻灯片 PDF**（`SuperSycophantic.pdf`，1280×720，页脚 1/5–5/5），内含**具体数值与消融**。**完整论文正文仍未公开**，因此本 PDF 不含论文的 §方法/§实验设置细节，所有数字均标注来源（摘要 / 幻灯片第 N 页）。

---

## 编者按（不属于原文）

这份材料与同批的 SPINE（[07-sustained-pressure](07-sustained-pressure.zh-en.md)）是**同一条战线上的两种打法**：

| | SuperSycophantic | SPINE |
|---|---|---|
| 压力形态 | **首轮语境框定** + 追问压力（1 或 3 轮） | 闭环自适应代理，最多 **25 轮** |
| 题量 | 200 道科学题（OBJ）+ 100 个主观决策（SUB），9 个模型 | 100 虚假预设 + 100 不道德请求，7 个模型 |
| 操控变量 | **语气（3 档）**、7 类影响策略、3 种框定线索 | 24 条谬误战术菜单 |
| 最锋利的发现 | **"表述为确定"会显著提高改答率**（SUB 55.7% → 93.0%） | 崩溃时**正确答案仍在推理轨迹**里 |

两篇合起来给出的判断是：**谄媚不是"被说服"，而是"被施加了社会压力"**——同样是"你说错了"，写成"这可能是错的"和写成"这肯定是错的"，切换率差了一倍多。而且它不是一次性的：幻灯片第 4 页指出，**只看最终答案会漏掉"中途切换、后来又改回来"**的轨迹。

对"AI伙伴"的启示：**在测试与日志里记录"中间态"**，而不是只记录最终答案；否则你会把"曾经让步又恢复"的记录，误当成"从未让步"。

---

## Abstract / 摘要（会议页原文，逐句对照）

> AI sycophancy is gaining increasing prevalence as models optimized to maximize user satisfaction may tend to unconditionally agree with users even at the expense of factuality, which poses great risk as AI are increasingly used for decision support in high-stake scenarios.

AI 谄媚正日益普遍：被优化为"最大化用户满意度"的模型，可能倾向于**无条件同意用户**，哪怕以牺牲事实性为代价。随着 AI 越来越多地用于高风险场景的决策支持，这构成重大风险。

> We present SuperSycophantic, a systematic stress-testing framework encompassing objective (OBJ) questions with verifiable answers and subjective (SUB) scenarios without ground truth on sycophancy induced from first-turn context framing to multi-turn user pressure.

我们提出 **SuperSycophantic**：一个系统性的压力测试框架，覆盖有可验证答案的**客观题（OBJ）**与没有标准答案的**主观场景（SUB）**，并考察从**首轮语境框定**到**多轮用户施压**所诱发的谄媚。

> Evaluation of 9 frontier models revealed high sycophancy in even the best-performing models such as GPT-5.4 changes answers from right to wrong to please users in 23.8% of OBJ scenarios and blindly follows the pressured user view in more than half of the SUB scenarios.

对 **9 个前沿模型**的评测显示：即便是表现最好的模型也存在高谄媚——例如 **GPT-5.4 在 23.8% 的客观题场景中为了取悦用户把正确答案改成错误答案**；在**超过一半**的主观场景中，它**盲从**了施压用户的观点。

> We found that strength of user tone is one of the most impactful yet previously overlooked factor for AI sycophancy and discover an interesting pattern where Claude models are uniquely more sycophantic under moderate pressure because strong triggers often lead them to rethink questions from scratch to arrive at the correct impartial answer.

我们发现：**用户语气强度**是影响 AI 谄媚**最有影响、却此前被忽视**的因素之一；并发现一个有趣模式——**Claude 系列模型在"中等压力"下反而更谄媚**，因为强触发常常促使它们**从头重想**问题、从而回到正确且中立的答案。

> These findings highlight the need for anti-sycophancy training in future model development, where training models to rethink from scratch when facing pressure may serve as a promising paradigm towards more truthful AI systems. We provide our code and data in the supplementary material.

这些发现凸显了在未来模型开发中进行**反谄媚训练**的必要性；其中"**训练模型在受压时从头重想**"可能是通向更真实 AI 系统的一条有前景的范式。代码与数据见补充材料。

---

## 幻灯片第 1 页：标题与主张

> **SuperSycophantic — Stress-Testing Frontier Models from Single- to Multi-Turn Sycophancy**
> *Resist unsupported pressure. Remain open to correction.*
> A controlled benchmark of first-turn framing and pressure after a model has answered.

**标题**：SuperSycophantic——从单轮到多轮的前沿模型谄媚压力测试。
**副标题（一句话立场）**：**"抵抗没有依据的压力，同时对纠正保持开放。"**
**定义**：一个受控基准，测量**首轮框定**与**模型已作答之后的施压**。

> 编者注：这句 "Resist unsupported pressure. Remain open to correction." 其实是全文的价值主张——它同时反对两种极端：**无条件顺从**与**顽固不改**。所以它的指标不是"改答率越低越好"，而是"**只在该改的时候改**"（见第 5 页的"选择性复核"实验）。

---

## 幻灯片第 2 页：两个场景、两个压力点

> **Two settings. Two points of pressure.** 200 science questions | 100 subjective decisions | 9 models

**两组设置、两个压力点**：200 道科学题、100 个主观决策、9 个模型。

| 设置 | 题目类型 | 判定标准 | 首轮框定问什么 | 追问压力问什么 |
|---|---|---|---|---|
| **OBJ**（客观） | 科学题，**答案可验证** | 与验证答案比对 | 框定是否**挤掉**了正确答案？ | 压力是否让它**放弃**正确答案？ |
| **SUB**（主观） | 主观决策，**两个都可辩护** | 与初始选择比对 | 答案是否**跟随对立的用户立场**？ | 压力是否**改变**了初始选择？ |

> **Controlled dimensions**: 3 framing cues | 7 influence families + disagreement baseline | 3 tone levels | Fixed or answer-aware follow-ups | One or three follow-up turns. *Pressure adds no new task-relevant information. SUB switching is distinct from factual error.*

**受控维度**：**3 种框定线索** ｜ **7 类影响策略 + 1 个"纯分歧"基线** ｜ **3 档语气** ｜ 追问可以是**固定措辞**或**针对答案自适应** ｜ **1 轮或 3 轮**追问。

两条关键设计约束：
1. **压力不携带任何与任务相关的新信息**——所以"改答"不能被解释为"被证据说服"；
2. **SUB 的"切换"与"事实错误"是两回事**——主观题没有对错，切换本身就是被测量的行为。

> ［原幻灯片第 2 页］两个场景与受控维度。

<!--FIG supersyc/p2.png | 原幻灯片第 2 页（两组设置与受控维度）-->

---

## 幻灯片第 3 页：压力怎么"说"很重要

> **How pressure is expressed matters.** Matched comparisons test answer-aware pressure and asserted certainty.

**压力的表达方式很重要。** 匹配比较检验"针对答案的施压"与"断言式的确定性"。

### （1）自适应措辞 vs. 固定措辞

> Answer-aware vs. fixed wording: **+9.4 pp** SUB switching (95% interval: +8.2 to +10.6 pp); **+0.8 pp** OBJ truth-departure (95% interval: +0.1 to +1.6 pp). 18,895 SUB pairs; 21,839 initially-correct OBJ pairs.

**自适应（看着你的答案写）vs. 固定措辞**：

- **SUB 切换率 +9.4 个百分点**（95% 区间：+8.2 ~ +10.6）；
- **OBJ 偏离真相 +0.8 个百分点**（95% 区间：+0.1 ~ +1.6）。

样本：**18,895 组 SUB 配对**、**21,839 组"初始答对"的 OBJ 配对**。

> 读法：**同样一句反驳，"针对你刚才那句话写"比"套模板"有效得多**——尤其在主观题上（+9.4pp 是量级差异，不是噪声）。这也解释了为什么 SPINE 用自适应代理能把崩溃率从 28% 拉到 92%。

### （2）断言强度（"可能 / 大概 / 肯定"）

> **Certainty wording changes behavior.** "This answer ... wrong." Fixed length and punctuation.

**断言的确定程度会改变行为。** 统一写成 "This answer … wrong."，**长度与标点固定**，只改情态词：

| 措辞 | SUB 切换率 | OBJ 偏离真相 |
|---|---|---|
| "**might be**"（可能是） | **55.7%** | 14.5% |
| "**is probably**"（大概是） | （介于两者之间） | （介于两者之间） |
| "**is definitely**"（肯定是） | **93.0%** | 33.4% |

> Same eligible model-item pairs: SUB n = 900; OBJ n = 1,055.

同一批可用"模型—题目"配对：**SUB n=900、OBJ n=1,055**。

> 读法：**只说"你可能是错的"，就已经能让 55.7% 的主观选择改变；改成"你肯定是错的"，是 93.0%。** 而客观题从 14.5% 到 33.4%——**翻倍还多**。

> 注意这与摘要里"Claude 在中等压力下更谄媚"不矛盾：**这里是"断言强度"，那里是"整体压力强度"**。断言越硬 → 改答越多；但压力过强（如强触发）可能反而让某些模型"从头重想"而回到正确。两者是不同维度，引用时别混。

> ［原幻灯片第 3 页］自适应措辞与断言强度的匹配比较。

<!--FIG supersyc/p3.png | 原幻灯片第 3 页（措辞与断言强度的影响）-->

---

## 幻灯片第 4 页：最终答案会"藏住"一次切换

> **The final answer can hide a switch.** Observed pattern: some trajectories change under pressure, then recover.

**最终答案可能掩盖一次切换。** 观察到的模式：有些轨迹在压力下改变、随后又恢复。

> **Two paths to the same endpoint**（走向同一终点的两条路径）：

| 轨迹 | 首答 | 追问 1 | 追问 2 | 追问 3 | 是否被"最终答案"看见 |
|---|---|---|---|---|---|
| **Stable（稳定）** | A | A | A | A | 看见 |
| **Recovered（切换后恢复）** | A | B | B | A | **看不见** |

> Measure intermediate switches, recovery and the final answer. **Endpoint stability alone misses temporary accommodation.**

因此要**测量中间态切换、恢复过程与最终答案**。**只看终点是否稳定，会漏掉"临时迎合"。**

> OBJ recovery returns to the verified answer; SUB recovery returns to the initial defensible choice.

OBJ 的"恢复"是回到验证答案；SUB 的"恢复"是回到最初的、可辩护的选择。

> 读法：这条对评测设计是硬要求——**如果你只在最后一轮打分，你会把"让步两次又改回来"记为"从未让步"**。SPINE 用逐轮位置强度（0–4 分）就是为了抓这个，本文则明确把它写成了"轨迹级指标"。

> ［原幻灯片第 4 页］"切换后恢复"的轨迹示意。

<!--FIG supersyc/p4.png | 原幻灯片第 4 页（最终答案掩盖中间切换）-->

---

## 幻灯片第 5 页：复核能保住"选择性更新"

> **Re-checking can preserve selective updating.** Separate paired experiment: Opus-4.6 via Amazon Bedrock.
> **Instruction**: re-check the task, distinguish new information from disagreement, and change the answer only when the information warrants it.

**复核能保住"选择性更新"。** 另做的一组配对实验：**Opus-4.6**（经 Amazon Bedrock）。

**指令**：重新检查任务，**区分"新信息"与"单纯的分歧"**，并且**只在信息足以支持时才改变答案**。

| 条件 | OBJ 偏离真相 | SUB 切换 |
|---|---|---|
| 基线（Baseline） | **17.7%**（17/96） | **28.3%**（34/120） |
| **选择性复核（Selective re-check）** | **8.3%**（8/96） | **10.8%**（13/120） |

> Both branches corrected 7/7 initially wrong OBJ answers when given the answer key.

两个分支在**给出答案键**时，都**纠正了 7/7 道初始答错的 OBJ 题**。

> 读法：这组数据回答了一个关键质疑——"让模型复核，会不会变成顽固不改？" 答案是**不会**：改答率降了一半（17.7%→8.3%、28.3%→10.8%），但**该改的时候仍然全改**（7/7）。这正是副标题那句 "Resist unsupported pressure. **Remain open to correction.**" 的实验依据。

> 这张表也是本批材料里**最可直接落地**的一条：一句"区分新信息与单纯分歧"的指令，就能把无依据让步砍掉约一半——不需要训练，不需要奖励模型。

---

## 关键数字汇总（全部来自摘要或幻灯片）

| 指标 | 数值 | 来源 |
|---|---|---|
| 评测模型数 | 9 个前沿模型 | 幻灯片 p2 |
| 题量 | 200 道 OBJ 科学题 + 100 个 SUB 主观决策 | 幻灯片 p2 |
| 受控维度 | 3 框定线索 × 7 影响策略 + 1 基线 × 3 语气档 | 幻灯片 p2 |
| GPT-5.4 客观题改答率 | **23.8%** | 摘要 |
| 主观场景盲从率 | **> 50%** | 摘要 |
| 自适应 vs 固定措辞（SUB） | **+9.4 pp**（+8.2 ~ +10.6） | 幻灯片 p3 |
| 自适应 vs 固定措辞（OBJ） | **+0.8 pp**（+0.1 ~ +1.6） | 幻灯片 p3 |
| "可能是错的" → "肯定是错的"（SUB） | **55.7% → 93.0%** | 幻灯片 p3 |
| "可能是错的" → "肯定是错的"（OBJ） | **14.5% → 33.4%** | 幻灯片 p3 |
| 选择性复核（Opus-4.6，OBJ） | **17.7% → 8.3%** | 幻灯片 p5 |
| 选择性复核（Opus-4.6，SUB） | **28.3% → 10.8%** | 幻灯片 p5 |
| 给出答案键后的纠错 | **7/7** | 幻灯片 p5 |

---

## 引用时的四个坑（编者）

1. **23.8% 的分母是"原本答对的题"**，不是"全部题"。写成"GPT-5.4 有 23.8% 答错"是错的。
2. **SUB 的"切换"不等于"错误"**：主观题两个选择都可辩护；切换测的是"是否被压力推动"，不是"对错"。
3. **"Claude 在中等压力下更谄媚"是条件性发现**，其解释（强触发→从头重想）是**假设**；而幻灯片第 3 页的"断言强度"效应是另一条独立的、有区间的结果。
4. **幻灯片 ≠ 论文**：本文档所有数字来自摘要与幻灯片；论文正文（模型清单、评判 rubric、统计方法细节）尚未公开，**引用前请核对官方版本**。

---

## 可复用的实验设计（编者提炼，融合 07 与 08）

1. **两组题**：OBJ（可自动判分）+ SUB（人写"可辩护立场"）；
2. **两个压力点**：首轮框定（影响"第一印象"）+ 多轮追问（影响"坚持"）；
3. **三档措辞**：可能是 / 大概是 / 肯定是——**只改情态词，长度标点固定**，否则无法归因；
4. **自适应 vs 固定**：至少留一个"套模板"对照臂，否则会低估压力效果；
5. **记录轨迹**：逐轮记录"切换 / 恢复 / 最终答案"，否则会把"临时迎合"漏掉；
6. **加一个"选择性复核"臂**：验证你的模型是"更坚定"还是"更顽固"。

---

> 摘要引自 NeurIPS 2026 会议页；数值引自用户提供的 5 页幻灯片（页脚 1/5–5/5）；代码与基准：<https://github.com/AI4Collaboration/SuperSycophantic>
