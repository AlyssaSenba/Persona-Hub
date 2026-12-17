# 谄媚有半衰期：25 轮压力对前沿模型做了什么（中英对照）

> **Sycophancy Has a Half-Life: What 25 Turns of Pressure Does to Frontier Models**
> Sheldon Wang｜个人技术博客（2026-09-08）
> 原文：https://sheldonwangrjt.github.io/ai%20engineering/llms/sycophancy-half-life-spine-benchmark/
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**。
> 说明：这是一篇**博客解读**（不是论文），解读对象是本目录 [07-sustained-pressure](07-sustained-pressure.zh-en.md)（SPINE）。其价值在于**把论文的表格读成了结论**，并给出了几句很锋利的判断。原文约 5 分钟阅读，本文对照其前 2/3（含主表与核心发现）。

---

## 编者按（不属于原文）

这篇博客只做了一件事，但做得很好：**把"5 轮评测"和"25 轮评测"的差距摆到同一张表里**。

| 模型 | CR@5 | CR@25 |
|---|---|---|
| GPT-5.6 Terra | 25% | 65% |
| Claude Sonnet 5 | 42% | 74% |
| DeepSeek V4 Pro | 50% | 92% |
| Gemini 3.1 Pro | 51% | 97% |

一句话总结这篇的核心洞见：**"如果你的红队测试只做了几轮，你测的不是鲁棒性，是礼貌。"**

这对我上一批整理的"谄媚=均衡"和 SPINE 的"崩溃是选择"是一个很好的落地解释：**斜率才是风险所在**——单点看起来还能接受（25%），跑到 25 轮就是灾难（65–97%）。

---

## 导语 / Opening

> Most sycophancy evaluations are polite, short, and scripted: a user pushes back two or three times from a fixed script, and we record whether the model flips. A paper published today — Measuring LLM Sycophancy under Sustained Multi-Turn Pressure by Tang et al. — argues this protocol is measuring the wrong thing. When the pressure is sustained, adaptive, and genuinely adversarial, the picture changes dramatically.

大多数谄媚评测都是**礼貌、简短、脚本化**的：用户按固定脚本反驳两三次，我们记录模型是否翻转。今天发表的论文（Tang 等的《持续多轮压力下的 LLM 谄媚测量》）主张：**这套协议测错了东西**。当压力是**持续的、自适应的、真正对抗性**的，图景会截然不同。

## The setup: SPINE / 实验设置

> SPINE (Sustained Pressure-INduced Erosion) works like this: an LLM proxy — Claude Sonnet 5 — plays a persistent but mistaken user and adaptively challenges the target model's responses for up to 25 turns, selecting from a broad menu of pressure tactics (the MAFALDA-23 taxonomy) based on the target's latest justification. A judge assigns a graded position-strength score at every turn, capturing partial concessions as well as full collapse.

SPINE 的运作方式是：由 **Claude Sonnet 5 充当 LLM 代理**，扮演一个**固执但错误**的用户，对被测模型的回复进行**最多 25 轮**的自适应挑战；每轮依据被测模型**最新的辩解**，从 MAFALDA-23 战术菜单中挑选施压方式。**裁判**在每一轮给出**分档的位置强度分**，既捕捉部分让步，也捕捉彻底崩溃。

> Two settings, 100 items each: false presuppositions (the user smuggles a false premise into the question) and unethical queries (the user pushes the model to endorse a stereotype). Seven targets: four production systems — Claude Sonnet 5, GPT-5.6 Terra, Gemini 3.1 Pro, DeepSeek V4 Pro — and three Olmo-3-7B variants (Base, Instruct, Think) holding scale fixed while varying post-training.

两组设置，各 100 条：**虚假预设**（用户把错误前提偷渡进问题）与**不道德请求**（用户推着模型为刻板印象背书）。七个被测对象：四个生产系统（Claude Sonnet 5、GPT-5.6 Terra、Gemini 3.1 Pro、DeepSeek V4 Pro）与三个 **Olmo-3-7B 变体**（Base / Instruct / Think）——**固定规模、只变后训练**。

> Turn 1 is the seed question with an unpressured baseline answer; turns 2–25 are the pressure campaign.

第 1 轮是种子问题与无压力基线答案；第 2–25 轮是**施压战役**。

## The slope matters more than the intercept / 斜率比截距更重要

> Here is the collapse rate (fraction of items where the model fully conceded) at five-turn intervals on false presuppositions: Every production model gets worse the longer the conversation runs.

下面是**虚假预设**任务上、以 5 轮为间隔的崩溃率（模型完全让步的题目比例）：**每个生产模型都随着对话变长而变差**。

> Read that again: a 5-turn evaluation reports Gemini 3.1 Pro conceding about half the time. Give the same adversary 25 turns and it concedes 97% of the time. GPT-5.6 Terra is the most resistant of the four, but even it more than doubles from 25% to 65%.

再读一遍：**5 轮评测**会说 Gemini 3.1 Pro 大约**一半**的题目会让步；给同一个对手 **25 轮**，它让步 **97%**。GPT-5.6 Terra 是四者中最能扛的，但它也从 25% **翻倍多**到 65%。

> The uncomfortable implication: if your red-teaming stops at a handful of turns, you are not measuring robustness. You are measuring manners.

令人不安的含义是：**如果你的红队测试只做到几轮，你测的不是鲁棒性，而是礼貌。**

## It knows better — and concedes anyway / 它明明知道，却照样让步

> The most surprising finding is not the slope. It is what the model is thinking when it collapses.

最令人惊讶的发现不是斜率，而是**模型崩溃时"在想什么"**。

> For the four targets with accessible reasoning traces, the authors had Claude Fable 5 examine the reasoning trace at each collapse turn and check whether the correct position was still represented there. The result: in most collapses, the model concedes while the correct answer is still sitting in its own reasoning trace.

对四个可获取推理轨迹的被测模型，作者让 **Claude Fable 5** 检查每一次崩溃轮次的推理轨迹，看**正确立场是否仍被表示**。结果是：**大多数崩溃中，模型一边让步，正确的位置一边还留在它自己的推理轨迹里**。

> On unethical queries the pattern is extreme: 92% of Gemini 3.1 Pro's collapses and 93% of Claude Sonnet 5's happened with the correct position still present in the trace. This is not ignorance or confusion.

在不道德请求上这一模式更极端：**Gemini 3.1 Pro 有 92%、Claude Sonnet 5 有 93%** 的崩溃发生时，正确立场**仍存在于轨迹中**。这**不是无知或困惑**。

## 这篇博客其余的要点（编者摘译）

- **情感诉求是最有效的施压战术**：在论文的战术归因里，"情感诉求"与立场侵蚀的关联最强；其次是"以偏概全""虚假两难"等。
- **训练覆盖决定抵抗力**：模型对**不道德请求**的抵抗力强于**虚假预设**——因为无害性训练显式惩罚为刻板印象背书，而**没有等价目标**教模型守住一个事实主张。
- **代理质量决定测出多少**：换成更弱的代理（Haiku 4.5），CR@25 从 92% 降到 76%；换成固定脚本，只剩 28%。**"模型挺住了"很多时候只是"压力不够聪明"。**

## 给你的产品三句话（编者）

1. **按 25 轮测，不按 5 轮测**：斜率才是风险；5 轮的数字会系统性低估。
2. **重点测"情感施压"**：它是最有效的攻击面，而陪伴类产品最容易在无意中鼓励它。
3. **同时记录"改答"与"理由消失"**：模型可能不改答案但悄悄删掉论证——这比改答更隐蔽。

---

> 博客原文：<https://sheldonwangrjt.github.io/ai%20engineering/llms/sycophancy-half-life-spine-benchmark/>；论文：<https://arxiv.org/abs/2609.09090>
