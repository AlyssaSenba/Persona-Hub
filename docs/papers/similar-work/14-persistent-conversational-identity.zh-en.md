# 持久对话身份：作为一等运行时状态（中英对照）

> **Persistent Conversational Identity as First-Class Runtime State**
> You-An Lin（Independent Researcher）
> Zenodo：https://zenodo.org/records/23171351｜DOI：10.5281/zenodo.23171351｜2026-10-05（v1）
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**。
> 覆盖说明：本文对照**摘要全文**，并据原文 §1 引言与 CRP（Compiled Resident Projection）架构描述做要点摘译；完整形式化、评测细节（六次预注册会话、18 轮测试组）与讨论未逐段转写。

---

## 编者按（不属于原文）

这篇与 [09 soul.py](09-persistent-identity.zh-en.md)、[13 Stateful Runtimes](13-stateful-runtimes.zh-en.md) 构成"持久身份三连"，但它的**抽象层次最高**，而且给了一个很关键的反直觉结论：

> **"显式缺席（state = unbound, fallback = omit）"与"根本不表示（不设这个槽位）"，在生成模型的行为上并不等价。**

也就是说：你在人设里写一个字段并标注"未绑定则省略"，模型仍会**把那个槽位补全出来**（unsupported identity-surface completion）；而**彻底删掉这个槽位**（strict omission）之后，失败就不出现了。作者用六次全新隔离运行、跨三种 Move 类验证了这一点。

这条对做产品的人极其有用：**"留空"不等于"没有"**。如果你的字段表里有"称呼""语气签名""角色标签"这类槽位，即使填的是"未设置"，模型也会倾向于**把它编出来**——这解释了很多人设"莫名多出一层腔调"的现象。

它给出的架构叫 **CRP（Compiled Resident Projection）**：把稳定的 Resident 语义**编译**成可复用产物，**只在源变化时重编译**（而不是每轮重编），支持显式绑定与 fail-closed 加载，并把"构造材料"与"运行时状态"分开。

---

## Abstract / 摘要

> Long-running conversational agents can fail in a way users notice even when individual answers remain technically competent: the agent becomes less recognizably itself.

长时运行的对话智能体可能出现一种**即使每条回答都技术上过关、用户仍会察觉**的失效：**它变得不那么像它自己了**。

> Persona fidelity weakens, generic assistant cadence reappears, stale interaction rules resurface, and accumulated history begins to blur the distinction between who the agent is, what happened before, and what matters only for the current task.

人格保真度减弱，**通用助手的腔调**重新浮现，**陈旧的交互规则**再次出现，而累积的历史开始**模糊三件事的界线**：这个智能体**是谁**、**之前发生了什么**、以及**什么只对当前任务重要**。

> Recent long-dialogue evaluations document persona-fidelity degradation over extended interaction, particularly when models must sustain both task performance and role consistency.

近期的长对话评测记录了长时交互中的人格保真退化，尤其是当模型**必须同时维持任务表现与角色一致性**时。

> We argue that part of this problem is architectural. Persistent conversational identity is usually represented as prompt text, retrieved memory, accumulated chat history, or some combination of the three. None of these representations gives identity its own lifecycle.

我们主张，这个问题**有一部分是架构性的**。持久对话身份通常被表示为**提示文本、检索记忆、累积聊天历史**，或三者的某种组合。**这些表示都没有给身份一个自己的生命周期**。

> We instead treat persistent conversational identity as first-class managed runtime state: an explicit state object with its own representation, version, loading semantics, invalidation conditions, transfer boundary, and verification surface.

我们改为把持久对话身份当作**一等受管运行时状态**：一个显式的状态对象，拥有自己的**表示、版本、加载语义、失效条件、迁移边界与验证面**。

> This abstraction separates four state classes that are frequently collapsed in prompt-centric systems: construction source, runtime identity, continuity state, and turn-local context.

这一抽象把在"提示中心"系统里**经常被混为一谈**的四类状态分开：**构造来源、运行时身份、连续性状态、轮次局部上下文**。

> The separation yields three design consequences. First, a new user turn is not an identity revision. Second, new history does not automatically become identity. Third, the representation of identity is itself behaviorally consequential because a generative model consumes state as conditioning, not merely as deterministic configuration.

这种分离带来三个设计推论：

1. **一个新的用户轮次不等于一次身份修订**；
2. **新的历史不会自动成为身份**；
3. **身份的"表示形式"本身就有行为后果**——因为生成模型是把状态当作**条件**来消费的，而不只是当作确定性的配置。

> The strongest representation-level evidence came from a retained ablation in which identity dimensions such as `relationship_address`, `self_role_label`, and `signature_mannerism` remained explicitly present with `state = unbound` and `fallback = omit`. Under high-expression isolation, unsupported identity-surface completion still appeared.

最强的"表示层面"证据来自一个保留下来的消融：当 `relationship_address`（关系称呼）、`self_role_label`（自我角色标签）、`signature_mannerism`（签名式小动作）这些身份维度**被显式保留**、且标注为 `state = unbound`、`fallback = omit` 时，在"高表达隔离"条件下，**仍然出现了"无支撑的身份表面补全"**（unsupported identity-surface completion）——即模型自己把空槽编了出来。

> A redesign that removed irrelevant ontology slots entirely—strict omission—avoided the motivating failure across six fresh-isolation runs spanning three different Move classes. The result motivates a general principle for LLM systems: explicit absence and non-representation cannot be assumed to be behaviorally equivalent.

而一次**彻底移除无关本体槽位**（strict omission，严格省略）的重新设计，在**六次全新隔离运行、跨三种不同 Move 类**中**都避免了**那个初始失败。该结果引出 LLM 系统的一条一般原则：**"显式缺席"与"不作表示"不能被假定为行为等价。**

> To show that the state abstraction is implementable, we present the Compiled Resident Projection (CRP) as a reference runtime architecture. CRP compiles stable Resident semantics into a reusable artifact, recompiles on source change rather than user turns, supports explicit binding and fail-closed loading, separates construction material from runtime state, and permits bounded migration with continuity kept distinct.

为证明该状态抽象可实现，我们提出 **CRP（Compiled Resident Projection，编译式常驻投影）** 作为参考运行时架构。CRP 把稳定的 Resident 语义**编译**成可复用产物；**在源变化时重编译，而不是在用户轮次时重编**；支持**显式绑定**与 **fail-closed 加载**；把**构造材料**与**运行时状态**分开；并允许**有界迁移**、同时保持"连续性"的独立。

> A separate preregistered six-session sanity check compared a semantically matched monolithic prompt and a managed runtime on GPT-5.6 Sol High. Both reached ceiling on the 18-turn battery, establishing short-horizon behavioral parity rather than superiority.

另有一项**预注册的六次会话语义检查**：在 GPT-5.6 Sol High 上，比较"语义匹配的单体提示"与"受管运行时"。两者在 **18 轮测试组**上都**触顶**，这说明的是**短时程的行为等价**，而不是谁更优。

> The contribution is therefore not "a better persona prompt." It is a different systems abstraction: persistent identity should be managed as persistent state. CRP is one implementation of that abstraction.

因此贡献**不是"一个更好的人设提示词"**，而是**一种不同的系统抽象**：持久身份应当被当作**持久状态**来管理。CRP 只是该抽象的一种实现。

---

## 三个推论为什么重要（编者）

| 推论 | 常见做法（错） | 本文主张（对） |
|---|---|---|
| 新轮次 ≠ 身份修订 | 用户说一句"你以后叫我 X"，直接改写人设文本 | 先生成**候选修订**，经**绑定/校验**才进入运行时身份 |
| 新历史 ≠ 身份 | 把聊天记录全塞进上下文，认为模型自会"记得自己是谁" | 历史是**连续性状态**，与**运行时身份**分开存、分开加载 |
| 表示本身有行为后果 | 字段留空 + "未设置则忽略" | **删除槽位**（strict omission）比"留空并声明忽略"更干净 |

第三条最反直觉，也最容易验证：拿同一人设，做成两版——A 版保留 `称呼` 槽位但填空，B 版删掉该槽位——各跑 20 轮，看模型是否会"自动补出"称呼。

---

## CRP 的四个设计选择（编者摘译）

1. **编译而非每轮拼接**：稳定语义编译成产物，只在源变化时重编 → 降低每轮 token 与不确定性。
2. **显式绑定 + fail-closed**：绑定失败就**拒绝加载**，而不是"用默认值凑合"（默认值正是"无支撑补全"的温床）。
3. **构造材料 ≠ 运行时状态**：原始人设、访谈记录、修订历史属于"构造来源"；运行时只加载投影后的状态。
4. **有界迁移**：模型换代/上下文压缩时，迁移是**有界且可验证**的，且"连续性"单独度量（不把"迁移成功"等同于"还是同一个人格"）。

---

## 与 09 / 13 的分工（编者）

| 文档 | 回答的问题 | 关键词 |
|---|---|---|
| [09 soul.py](09-persistent-identity.zh-en.md) | 身份**存在哪**？ | 六锚、SOUL.md/MEMORY.md、RAG+RLM 路由 |
| [13 Stateful Runtimes](13-stateful-runtimes.zh-en.md) | 身份**怎么被治理**？ | 三层状态、治理探针、抗重置 |
| **本文** | 身份**怎样成为一等状态**？ | 四类状态分离、CRP、strict omission |

对本项目（AI伙伴）最直接的一条落地建议：**把 `persona.md` 当作"构造来源"，另存一份"编译后的运行时身份"**，每轮只加载后者；并且在人设 schema 里**删掉暂时用不到的槽位**，而不是留空并声明"忽略"。

---

## 术语对照

| English | 中文 | 说明 |
|---|---|---|
| first-class runtime state | 一等运行时状态 | 有生命周期、版本、失效条件 |
| construction source | 构造来源 | 原始人设/访谈/修订 |
| runtime identity | 运行时身份 | 实际加载的身份投影 |
| continuity state | 连续性状态 | 历史与关系积累 |
| turn-local context | 轮次局部上下文 | 只对本轮有效 |
| strict omission | 严格省略 | 删槽位而非留空 |
| unsupported identity-surface completion | 无支撑身份表面补全 | 模型把空槽编出来 |
| CRP | 编译式常驻投影 | 参考运行时架构 |

---

> 原文与 DOI：<https://zenodo.org/records/23171351>（DOI: 10.5281/zenodo.23171351）
