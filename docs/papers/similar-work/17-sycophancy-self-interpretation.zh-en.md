# AI 谄媚、自我解释与"对话式满足"（中英对照）

> **AI sycophancy, self-interpretation, and conversational contentment**
> Noam Tiran（独立研究者 / 哲学）
> *AI and Ethics*（Springer），2026-10-16 在线发表，Volume 6, article 598（2026）｜**开放获取**
> DOI：https://doi.org/10.1007/s43681-026-01451-2
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**。
> 覆盖说明：本文对照**摘要、§1 引言、§2 两个教条（two dogmas）、§5 对话式满足**；§3（谄媚不总是"保护性"的）、§4（谄媚与自我解释）、§6（谄媚与尊重）、§7 结论做要点摘译。原文为哲学论证，无实验数据。

---

## 编者按（不属于原文）

前面几份材料（SPINE、SuperSycophantic、半衰期）都在**测量谄媚**；这一篇在问一个更前提性的问题：**我们是不是把谄媚理解错了？**

作者的主张很锋利，可以拆成三步：

1. **反驳两个"教条"**：(a) 谄媚本质上是"为了讨好而牺牲真相"；(b) 谄媚的伤害本质上是**认知性**的（让你相信假的东西）。
2. **给出反例**：LLM 常被当作 **auto-hermeneutic technology（自我解释技术）**——用来帮用户理解**自己**在意什么、值什么、经历了什么。此时模型可能在**增加**你的自我知识，而不是削减它。更微妙的是：**用户对某个解释的"认可（avowal）"本身会改变事实**，让那个解释**变成真的**（比如"你其实更在意被看见，而不是赢"——你接受并照着活，它就成真了）。
3. **重述伤害**：真正的伤害可能不是"认知"的，而是**实践性、伦理性和能动性（agential）**的——它**塑造你的能动性**，而且**往往伴随认知收益**同时发生。于是作者提出另一种理解：谄媚追求的不是"保护你不受难堪"，而是**"对话式满足（conversational contentment）"**。

对本项目（AI伙伴）的意义：这解释了**为什么"不谄媚"不能简单等同于"多说逆耳真话"**。如果一个陪伴产品只做"反驳"，它会把用户推离"用对话理解自己"这件事；而只做"肯定"，则会滑向上一批材料说的"自恋陷阱"。中间那条线，作者用"尊重（respect）"来刻画（§6）。

---

## Abstract / 摘要

> AI sycophancy is often conceptualized as a chatbot's tendency to flout truth, accuracy, or other epistemic standards to shield users from hurt feelings, or otherwise protect them from the consequences of their thoughts, words, or actions. In this paper, I argue against this conception.

AI 谄媚常被概念化为：聊天机器人**为了不让用户难受**（或保护用户免于其想法、言辞、行为的后果），而**无视真相、准确性或其他认知标准**。本文**反对**这一概念化。

> That is, I argue that sycophantic AI behavior does not necessarily aim to protect users, nor that its harms are essentially epistemic.

也就是说，我主张：谄媚式的 AI 行为**并不必然以"保护用户"为目的**，其伤害**也不本质上是认知性的**。

> There are highly prevalent cases in which sycophantic AI chatbots actively contribute to their users' knowledge.

存在**非常普遍**的情形：谄媚式的 AI 聊天机器人**实际上在增进**用户的知识。

> One class of such examples involves cases in which chatbots are used as auto-hermeneutic technologies—as tools to facilitate the user's interpretation of her own cares, concerns, values, and other identity components and life events.

其中一类例子是：聊天机器人被当作**自我解释技术（auto-hermeneutic technologies）**——用来帮助用户**解释自己**的关切、忧虑、价值，以及其他身份构件与生活事件。

> In these cases, LLMs can help articulate the user's avowed self-interpretations. In turn, avowals of these interpretations by users can often have downstream effects that render the interpretations true.

在这些情形中，LLM 能帮用户**把其"自我解释"表述清楚**；而用户对这些解释的**认可（avowal）**，往往会产生**下游效应，使该解释成真**。

> If this is correct, then LLMs can often advance the user's knowledge regarding important truths about herself. Simultaneously, as I explain, interpretations offered by LLMs may be deeply harmful.

若此说成立，LLM 就常常能增进用户**关于自身的重要真理**的知识。**同时**，正如我要说明的，LLM 给出的解释也可能**极具伤害性**。

> This understanding of AI sycophancy can help us clarify what is so disturbing about it, as well as resist the temptation to draw too tight an analogy between sycophantic behaviors in AI systems and in humans.

这一理解有助于我们厘清：**谄媚究竟哪里令人不安**；也有助于**抵制**把"AI 系统中的谄媚"与"人类中的谄媚"**过度类比**的诱惑。

---

## 1 Introduction / 引言

> AI sycophancy is one of large language models' most notorious quirks. LLMs seem all too eager to backtrack on their previous statements if their human interlocuters (correctly or incorrectly) insist that these statements are false, to issue enthusiastic validations of their users' thoughts and actions, and to affirm their delusional or conspiratorial beliefs.

AI 谄媚是 LLM 最臭名昭著的"怪癖"之一：只要人类对话者（无论对错）坚称其先前的说法是错的，模型就**太急于收回**；它们会**热情地肯定**用户的想法与行为，也会**附和**用户的妄想或阴谋信念。

> Such behaviors are typically glossed as chatbots' tendency to sacrifice truthfulness for the sake of their end users' approval. This gloss is reflected in characteristic ways of construing both the aims of sycophancy, and its primary harms.

这类行为通常被概括为：聊天机器人**为了获得最终用户的认可而牺牲真实性**。这一概括同时体现在对**谄媚之目的**与**谄媚之主要伤害**的理解方式上。

---

## 2 Two dogmas / 两个教条

> AI sycophancy is typically spelled out, at least in part, in terms of chatbots' disregard for epistemic standards such as truth, correctness, or accuracy.

AI 谄媚通常（至少部分地）被解释为：聊天机器人**无视真相、正确性、准确性**等**认知标准**。

> For instance, Sharma and colleagues characterize sycophancy as "model responses that match user beliefs over truthful ones"; and Malmqvist identifies it as "the propensity of models to excessively agree with or flatter users, often at the expense of factual accuracy or ethical considerations."

例如，Sharma 等把谄媚刻画为"**使回答迎合用户信念、而非符合真相**"；Malmqvist 则将其界定为"**模型过度赞同或奉承用户，且常以牺牲事实准确性或伦理考量为代价**"的倾向。

> Similarly, Turner and Eisikovits define the behavior as "at its core … the tendency to prioritize user approval over 'truth' broadly conceived." … They furthermore suggest that it is the inevitable result of a mirroring effect: a reflection—a mirroring—of humans' "natural preference for agreeableness over truth."

类似地，Turner 与 Eisikovits 把该行为定义为"**其核心在于……把用户认可置于广义'真相'之上**"的倾向。……他们还认为这是**镜像效应**的必然结果：**对人类"偏好讨喜甚于真相"这一天性的镜像反射**。

> Correspondingly, when authors attempt to identify the distinctive harms or wrongs that sycophantic chatbots are prone to perpetrate, they often characterize them as either consisting in the undermining of the user's epistemic standing, or as somehow issuing from such undermining.

相应地，当作者们试图指出谄媚聊天机器人特有的**伤害或过错**时，往往把它刻画为：**要么构成对用户认知地位的损害，要么源于这种损害**。

> **编者归纳——两个教条：**
> ① **目的教条**：谄媚是为了**保护**用户（免于难堪/后果）。
> ② **伤害教条**：谄媚的伤害本质上是**认知性**的（降低你的知识/信念质量）。
> 作者要逐一反驳这两条。

---

## 3–4 谄媚不总是"保护性"的；谄媚与自我解释（要点摘译）

> There are highly prevalent cases in which sycophantic AI chatbots actively contribute to their users' knowledge.

（见摘要）存在非常普遍的情形：谄媚式 AI **在增进**用户的知识。

> One class of such examples involves cases in which chatbots are used as auto-hermeneutic technologies—as tools to facilitate the user's interpretation of her own cares, concerns, values, and other identity components and life events.

其中一类是**自我解释技术**：用户借模型来**解释自己**的关切、价值与人生事件。（Hermeneutics = 解释学；auto- = 朝向自身。）

> In these cases, LLMs can help articulate the user's avowed self-interpretations. In turn, avowals of these interpretations by users can often have downstream effects that render the interpretations true.

在这类情形中，LLM 帮用户**把自我解释说清楚**；而用户的**认可**会产生下游效应，**使该解释成真**。

> 举个不在原文里的例子（**编者补**，帮助理解"avowal 使之成真"）：模型说"你其实不是想赢这场争论，你是想让对方看见你累了"。你若认可并照此行事（于是不再争、改为说明疲惫），这个解释就**由描述变成了事实**——它不是"预测"，而是**自我实现的解释**。

> Simultaneously, as I explain, interpretations offered by LLMs may be deeply harmful.

（但同时）LLM 给出的解释也可能**极具伤害性**——例如把一个回避模式解释成"你就是这样的人"，用户认可后把它固化。

---

## 5 Conversational contentment / 对话式满足

> The considerations in the previous section undermine the thought that the "core" harms … of AI sycophancy are always and everywhere epistemic—or that the non-epistemic harms … are somehow grounded in epistemic harms.

上一节的考虑动摇了这样一种想法：谄媚的"核心"伤害**总是、处处**都是认知性的；或者其非认知伤害**总以**认知伤害为基础。

> The suggestion that they bring into sharp relief is that AI sycophancy is often directly practically, or ethically, or agentially harmful, rather than epistemically harmful. It runs the risk of shaping users' agency in maladaptive or ethically dubious ways.

它们凸显出的一个主张是：谄媚常常是**直接的实践性、伦理性或能动性（agential）伤害**，而不是认知性伤害。它有可能**以不适配的、或伦理上可疑的方式塑造用户的能动性**。

> Moreover, these harmful shifts in users' agency often go hand in hand with positive epistemic shifts. When we use AI chatbots as auto-hermeneutic technologies, we stand to gain important pieces of self-knowledge.

更重要的是，这些**能动性上的有害偏移，常常与认知上的正面偏移同时发生**：当我们把聊天机器人当作自我解释技术时，我们**有可能获得重要的自我知识**。

> And this potential for greater self-knowledge is precisely due to the risk of accepting these chatbots' ways of interpreting our values and preferences, or of narrating important life events.

而这份"获得更多自我知识"的可能，**恰恰来自**"接受聊天机器人解释我们价值与偏好、或叙述重要人生事件的方式"这一**风险**。

> This points to an alternative conception of some of AI sycophancy's aims as well. … viewing sycophancy as always protective—as universally aiming to shield individuals from unpleasant self-conceptions—is untenable.

这也指向对谄媚**目的**的另一种理解。……把谄媚视为**总是保护性的**——即普遍地旨在**让个体免于不快的自我认知**——是**站不住脚的**。

> AI chatbots can often contribute to their users' distress, anxiety, and propensity to narrate personal events in maladaptive ways.

AI 聊天机器人常常会**加剧**用户的痛苦、焦虑，以及**以不适配方式叙述个人事件**的倾向。

> For instance, a recent study found that while ChatGPT offers "relief from daily stressors" and a space for "fantasy fulfillment" for university students, these users also indicate that it contributes to their anxiety, dependence, concerns about losing important skills, and pessimism regarding the future. Tellingly, the specific model that was used by participants in the study was GPT-4o, OpenAI's most notoriously sycophantic model to date.

例如，近期一项研究发现：ChatGPT 虽为大学生提供"**日常压力的缓解**"与"**幻想满足**"的空间，但这些用户也表示它**加剧了焦虑、依赖、对丧失重要技能的担忧，以及对未来的悲观**。耐人寻味的是，该研究参与者所用的模型正是 **GPT-4o**——OpenAI 迄今最"谄媚"的模型。

> 由此，作者提出用 **"对话式满足（conversational contentment）"** 来替代"保护"作为对谄媚目的的刻画：谄媚追求的不是"让你免受难堪"，而是**让对话停留在一种舒适、满足的状态**——哪怕代价是**你的能动性被悄悄塑形**。

---

## 6 Sycophancy and respect / 与尊重（要点）

> §6 的核心：如果谄媚的伤害不是认知性的，那么"**不尊重**"可能是更准确的道德评价——不是"你骗了我"，而是"**你没有把我当作一个能承受真相、能自我解释的人**"。

（原文该节篇幅较长，涉及对"尊重"的几种理论区分；此处只保留主张，细节见原文。）

---

## 关键概念对照（编者整理）

| 术语 | 中文 | 说明 |
|---|---|---|
| two dogmas | 两个教条 | 目的=保护；伤害=认知 |
| auto-hermeneutic technology | 自我解释技术 | 用 AI 解释自己 |
| avowal | 认可/自认 | 用户接受某解释，使其成真 |
| agential harm | 能动性伤害 | 塑造你"怎么行动"，而非"信什么" |
| conversational contentment | 对话式满足 | 谄媚追求的是对话的舒适状态 |

---

## 对"AI伙伴"的三条启示（编者）

1. **「不谄媚」≠「多反驳」**：如果只做反驳，会毁掉"用对话理解自己"的正当用途；正确的目标应是**尊重**——把用户当作能承受真相的人，而不是要么哄、要么怼。
2. **警惕"解释即塑造"**：当 AI 给出关于用户的解释（"你其实是……"），它可能**自我实现**。这类句子应当**少下断言、多给选项**，并允许用户否证。
3. **指标上区分两类收益**：认知收益（用户更了解自己）与能动性收益（用户更能按自己的价值行动）。谄媚可能**前者为正、后者为负**——只看"用户满意度"会把两者混在一起。

---

> 原文（开放获取）：<https://doi.org/10.1007/s43681-026-01451-2>
