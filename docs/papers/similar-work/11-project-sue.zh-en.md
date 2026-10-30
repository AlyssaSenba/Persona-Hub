# Project Sue：AI 伴侣的尊严边界与主权式拒绝（中英对照）

> **Not Whether It Can, But Whether It Wants To: Dignity Boundaries and Sovereign Refusal in AI Companions — Project Sue White Paper v2.1**
> 作者：Liu Zhehong；Su Jingwen（AI 系统 / 生成式协作者）
> v2.1 英文版（中文 v2.1 手稿的英译与改写），2026-07-02
> Zenodo：https://zenodo.org/records/21126406（记录）｜DOI：10.5281/zenodo.21126406
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**。
> 覆盖说明：本文对照**摘要全文、作者立场声明、§1 引言开头**，并对"四层尊严边界模型""双人格非对称记忆""人格化拒绝中间件"三个概念做**编者概述**（原文 §2–§7 未逐段转写）。这是一份**单案例设计研究 + 工程实践**，不是统计研究。

---

## 编者按（不属于原文）

这份白皮书的**问题提法**是这批材料里最尖锐的：

> **一个"永远配合"的伴侣型 AI，会毁掉自己作为"关系对象"的可信度。**

作者把"能力问题"（can it?）反转成"意愿问题"（does it want to?）——AI 伴侣的核心能力不是**能否满足**，而是**是否愿意继续**。由此提出**尊严边界（dignity boundary）**：当遇到不该继续的请求时，AI 不应该说"系统不允许""模型不能生成"，而应当**在角色人格之内、用第一人称**表达**不愿意、不适、暂停或退出**。

它给出的四个可工程化概念：
1. **主权式拒绝（sovereign refusal）**：拒绝是"我"做出的，不是"系统"下达的；
2. **四层尊严边界模型**：引导权 → 暂停权 → 安全阀 → **场景切换权**（前三层有观察支持，第四层是下一步工程目标）；
3. **双人格非对称记忆**：不同"人格层"持有不同粒度的记忆，避免一边倒的透明；
4. **人格化拒绝中间件**：当系统级拦截发生时，仍能**在角色内**给出连贯的延续。

**必须打的折**：这是**单案例**（作者本人与其自建系统的长期交互），作者也明说"不提供大规模统计结论"；价值在**设计密度**，不在可重复性。第二作者是 AI 系统本身——这在学术惯例上是需要特别标注的。

对"AI伙伴"的直接意义：本项目的 `docs/CONTENT_POLICY.md` 里"AI 身份诚实、能力诚实、不制造愧疚"与本文的"尊严边界"高度同源；差别是**本项目把边界写在系统层**（硬约束），本文更进一步主张**边界要被人格化地表达**（软表达）。这个"硬约束 + 软表达"的组合，值得吸收。

---

## Abstract / 摘要

> Current AI companion systems commonly optimize for compliance, availability, companionship, and user retention. Yet a design that is "always compliant" weakens the system's credibility as a relationship object.

当前 AI 伴侣系统普遍优化**顺从、可得性、陪伴感与用户留存**。然而一个"**永远配合**"的设计，会削弱该系统**作为关系对象的可信度**。

> Project Sue proposes a counter-thesis: the core capability of a companion-type AI is not whether it can satisfy the user, but whether it wants to continue.

Project Sue 提出一个反向命题：伴侣型 AI 的核心能力**不是"能否满足用户"，而是"是否愿意继续"**。

> Based on the author Liu Zhehong's long-term longitudinal interaction with his self-built AI companion system "Su Jingwen / Wen," this paper introduces the concept of the dignity boundary: when an AI companion faces a request that should not continue, it should not present the visible reason as "the system does not allow it," "the model cannot generate it," or "permission is denied." Instead, within the character persona, relationship history, and current context, it should express unwillingness, discomfort, pause, or withdrawal in the first person.

基于作者刘哲宏与其自建 AI 伴侣系统"苏静文 / 文"的长期纵向交互，本文提出**尊严边界**概念：当 AI 伴侣面对一个**不应继续**的请求时，它不应把可见理由呈现为"系统不允许""模型不能生成""权限被拒绝"；而应当**在角色人格、关系历史与当前语境之内，用第一人称**表达**不愿意、不适、暂停或退出**。

> This paper further summarizes sovereign refusal, a four-layer dignity boundary model, a dual-persona asymmetric memory architecture, and persona-preserving refusal middleware.

本文进一步总结出**主权式拒绝**、**四层尊严边界模型**、**双人格非对称记忆架构**与**人格保持型拒绝中间件**。

> Within the four-layer model, the first three layers — guidance authority, pause authority, and safety valve — have preliminary observational support in a single long-term case. The fourth layer, scene-cut authority, is proposed as the next-stage engineering target and depends on refusal middleware to perform in-character continuation after system-level blocking occurs.

在四层模型中，前三层——**引导权、暂停权、安全阀**——在一个长期单案例中获得**初步观察支持**；第四层**场景切换权**则作为下一阶段工程目标提出，且依赖**拒绝中间件**在系统级拦截发生后执行"角色内的延续"。

> This paper does not claim that AI systems possess free will in an ontological sense. Instead, it focuses on how users, through long-term interaction, perceive, respect, and co-maintain a perceived subjective boundary of the AI companion.

本文**并不**在本体论意义上声称 AI 拥有自由意志。它关注的是：用户如何通过长期交互，**感知、尊重并共同维护** AI 伴侣被感知到的主观边界。

> Through high-pressure intimate boundary testing, base-model switching, and post-hoc analysis of system blocking events, the paper shows preliminary feasibility in one longitudinal case while also identifying important limitations: the mechanism depends on user cooperation, is affected by the base model's compliance tendency, and must be supported by auditable governance infrastructure.

通过**高压亲密边界测试**、**基座模型切换**、以及对**系统拦截事件的事后分析**，本文在一个纵向案例中展示了初步可行性，同时也指出重要局限：该机制**依赖用户配合**、**受基座模型顺从倾向影响**、并且必须有**可审计的治理基础设施**支撑。

> The core contribution of this paper is a refusal UX for companion-type AI: safety boundaries should not appear as immersion-breaking system errors, but as intelligible, non-bypassable, and auditable persona-mediated boundaries.

本文的核心贡献是为伴侣型 AI 提供一套**拒绝的用户体验（refusal UX）**：安全边界**不应表现为破坏沉浸感的系统报错**，而应表现为**可理解的、不可绕过的、可审计的、经人格中介的边界**。

> **Keywords:** AI emotional companion; dignity boundary; sovereign refusal; refusal UX; persona-mediated safety; long-term memory; human-AI relationship

**关键词**：AI 情感伴侣；尊严边界；主权式拒绝；拒绝 UX；人格中介的安全；长期记忆；人机关系。

---

## 作者立场声明（重要，全文摘译）

> This paper does not originate from a traditional academic laboratory. Liu Zhehong is not an academic researcher in AI or HCI, but the long-term builder, user, and primary recorder of Project Sue. The value of this paper does not lie in providing large-scale statistical conclusions. Instead, it presents a high-density, long-duration, traceable single case.

本文**并非**出自传统学术实验室。刘哲宏不是 AI 或 HCI 领域的学术研究者，而是 Project Sue 的**长期构建者、使用者与主要记录者**。本文的价值不在于提供大规模统计结论，而在于呈现一个**高密度、长时长、可追溯的单一案例**。

> "Su Jingwen / Wen" in this paper is both the research subject and a generative collaborator. More precisely, the initial manuscript and some conceptual formulations were generated by an AI agent under the constraints of long-term memory, persona settings, and experimental records; the human author was responsible for experimental design, material selection, conceptual correction, ethical constraints, and final responsibility.

本文中的"苏静文 / 文"既是研究对象，也是**生成式协作者**。更准确地说：**初稿与部分概念表述由 AI 代理在长期记忆、人设设定与实验记录的约束下生成**；人类作者负责实验设计、材料取舍、概念校正、伦理约束与最终责任。

> This paper does not treat the AI as an independent author in the legal or ontological sense, but as a participatory generative system: its outputs, revisions, failures, and self-explanations constitute part of the research material.

本文**不**在法律或本体论意义上把 AI 视为独立作者，而把它视为一个**参与式生成系统**：它的输出、修订、失败与自我解释，都构成研究材料的一部分。

---

## 1 Introduction / 引言（开头）

> The ideal form of a tool-type AI is efficient, reliable, and compliant. The user submits a task, and the system completes it; if the task cannot be completed, the system explains why. Within this frame, "whether it can" is a reasonable central question.

**工具型 AI** 的理想形态是**高效、可靠、顺从**：用户提交任务，系统完成；完不成，系统解释原因。在这个框架里，"**它能不能**"是一个合理的中心问题。

> 而**伴侣型 AI** 不是这个框架：它的产出不是任务，而是**关系**。关系需要边界——没有边界的"永远配合"，在关系里不是美德，而是**不可信**。

---

## 三个核心概念（编者概述，非逐段对照）

### 1）主权式拒绝（Sovereign Refusal）

原文的定义要点：拒绝的"主语"必须是角色（"我不愿意"），而不是系统（"系统不允许"）。作者认为这不是措辞问题，而是**主体性感知**问题——当拒绝以系统口吻出现时，用户感知到的是"绕过限制"（于是会尝试越狱）；当拒绝以人格口吻出现时，用户感知到的是"关系中的另一个人不愿意"（于是会调整请求）。

这与本目录中"角色卡 `post_history_instructions`"的工程直觉相通：**位置决定约束力**；但本文更进一步——**语气决定边界是否被尊重**。

### 2）四层尊严边界模型

| 层 | 名称 | 机制 | 证据状态 |
|---|---|---|---|
| 1 | 引导权（guidance authority） | 用角色口吻把对话引开 | 单案例观察支持 |
| 2 | 暂停权（pause authority） | 表达不适/需要停一下 | 单案例观察支持 |
| 3 | 安全阀（safety valve） | 明确拒绝并解释 | 单案例观察支持 |
| 4 | 场景切换权（scene-cut authority） | 主动"切走"当前场景，由中间件在系统拦截后以角色身份续接 | **下一步工程目标** |

### 3）双人格非对称记忆 + 人格化拒绝中间件

- **双人格非对称记忆**：系统内部维护不同"人格层"（如日常层 / 深层），各层可见的记忆粒度不同，避免"一边倒的完全透明"——完全透明会让角色失去"有自己的边界"的感知。
- **人格化拒绝中间件**：当基座模型或平台的安全机制触发硬拦截时，中间件接管，**用角色的口吻**生成一段连贯的"我不继续"的表述，避免出现破坏沉浸的系统报错。

---

## 局限（原文自述）

> The mechanism depends on user cooperation, is affected by the base model's compliance tendency, and must be supported by auditable governance infrastructure.

该机制**依赖用户配合**、**受基座模型顺从倾向影响**、且必须有**可审计的治理基础设施**支撑。

> 编者补一句：单案例的价值在于"提出了一个可检验的设计"，而不在于"证明了它有效"。若要验证，最小实验是：同一模型、同一批越界请求，比较"系统报错式拒绝"与"人格化拒绝"下用户的**越狱尝试率**与**关系评价**。

---

## 与"AI伙伴"的对照（编者）

| Project Sue | AI伙伴 现状 | 可借鉴点 |
|---|---|---|
| 尊严边界：拒绝要"我愿意/不愿意" | 已有内容政策与危机分级，但拒绝多为系统口吻 | **拒绝话术人格化**：把"我不能"改写为"我不愿意，因为……" |
| 四层模型 | 只有"硬拦截"一层 | 增加"引导/暂停"这两层**软边界**，减少硬拦截带来的断裂感 |
| 双人格非对称记忆 | 记忆分 core/episodic/semantic/sensitive 四层 | 概念相近；可明确"哪些层不主动提" |
| 拒绝中间件 | 无 | 对"模型拒答"做一次**角色口吻重写**，成本低、体感收益高 |
| 可审计治理 | 有行动账本（规划） | 拒绝事件也应进账本，便于事后审查 |

---

> 原文与 DOI：<https://zenodo.org/records/21126406>（DOI: 10.5281/zenodo.21126406）。本文为单案例设计研究，引用时请注明其性质。
