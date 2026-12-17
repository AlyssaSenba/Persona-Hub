# 有状态推理运行时：LLM 系统的"倾向性连续性"参考架构（中英对照）

> **Stateful Reasoning Runtimes: A Reference Architecture for Dispositional Continuity in LLM Systems**（Version 2）
> Tionne Smith（Researcher, Antiparty Press）
> Zenodo：https://zenodo.org/records/21142562｜DOI：10.5281/zenodo.21142562｜2026-07-02｜参考实现 v0.2.0
>
> 体例：**引用块（`>`）为英文原文摘录，其后的段落为中文译文**。
> 覆盖说明：本文对照**规范主张（canonical claim）、摘要、§1 问题陈述、§2 状态分类学、§3 参考实现组件**；实验与评估细节（探针设计、结果表）未逐段转写。

---

## 编者按（不属于原文）

这篇的核心主张只有一句，但很硬：

> **无状态模型 + 记忆检索 ≠ 身份连续性。身份连续性需要一个"倾向性治理层"。**

作者把"记住"拆成三种状态，并指出前两种（会话回放、向量记忆）都只是**重建上下文**，回答的是"刚才说了什么""哪条记录相关"；而治理要回答的是另一组问题：**这次更新该不该被接受？轨迹有没有漂移？约束在压力下还有效吗？"重置身份"的请求要不要拒绝？**

这恰好补上了本目录 [09-persistent-identity](09-persistent-identity.zh-en.md)（soul.py）的短板：soul.py 给了"六个锚 + 漂移检测"，但**锚之间怎么治理冲突**没写；本文给的是**治理层**：持久约束、有界更新、漂移告警、抗重置、约束保持。

工程上最有价值的是它把"**无状态 API + 外部状态**"这件事说清楚了：**状态不是一个记忆库，而是一组"调用前后都要评估的约束与指标"**。

---

## Canonical Claim / 规范主张

> Stateless model plus memory retrieval is not identity continuity. Identity continuity requires a dispositional governance layer.

**无状态模型 + 记忆检索，不等于身份连续性。身份连续性需要一个"倾向性治理层"。**

---

## Abstract / 摘要

> Stateless LLM APIs do not preserve identity continuity across calls. Session replay can preserve recent chronological context, and vector memory can retrieve related historical records, but neither mechanism supplies persistent behavioral governance.

无状态的 LLM API **不跨调用保持身份连续性**。**会话回放**能保留近期的时序上下文，**向量记忆**能检索相关的历史记录——但两种机制都**不提供持久的行为治理**。

> This technical note presents Version 2 of a reference architecture for stateful reasoning runtimes, centered on a deterministic offline implementation and evaluation.

本技术说明给出**有状态推理运行时**参考架构的 v2，核心是一个**确定性的离线实现与评测**。

> The implementation compares three runtime patterns: session replay, vector memory, and a dispositional runtime that maintains persistent governance state, bounded trait updates, drift alerts, reset resistance, and constraint persistence.

该实现比较三种运行时模式：**会话回放**、**向量记忆**，以及一个**倾向性运行时**——后者维护持久治理状态、**有界特质更新**、**漂移告警**、**抗重置**与**约束保持**。

> The contribution is narrow: the reference artifact demonstrates that explicit dispositional state can enforce cross-session governance behaviors that replay and retrieval baselines do not provide.

贡献是**狭窄的**：该参考件证明，**显式的倾向性状态**能够强制执行"跨会话治理行为"，而回放与检索基线**提供不了**这些行为。

> **Keywords:** stateful AI, identity persistence, LLM architecture, cognitive runtime, dispositional continuity, memory systems, agent orchestration

关键词：有状态 AI；身份持久化；LLM 架构；认知运行时；倾向性连续性；记忆系统；智能体编排。

---

## 1 Problem Statement / 问题陈述

> Modern LLM APIs are stateless inference interfaces. A model call receives input context and returns output, but the model invocation itself does not persist a stable identity model, behavioral trajectory, or governance state across calls.

现代 LLM API 是**无状态推理接口**：一次调用接收输入上下文、返回输出，但**调用本身不跨调用持久化**稳定的身份模型、行为轨迹或治理状态。

> Application builders commonly compensate by externalizing state. The two dominant patterns are chronological replay and memory retrieval. Chronological replay passes recent dialogue back into the model. Memory retrieval stores prior records and retrieves related material at a later time. Both patterns are useful. Neither is equivalent to identity governance.

应用开发者通常通过**外置状态**来补偿。两种主流模式是**时序回放**与**记忆检索**：前者把近期对话重新传回模型，后者存储过往记录并在之后检索相关材料。两种都有用，但**都不等于身份治理**。

> The architectural problem is that context reconstruction and governance are different operations. Context reconstruction answers questions such as "what was said recently?" or "what prior record is semantically related?" Governance answers different questions: whether a current update should be bounded, whether a trajectory has drifted, whether a constraint still applies under pressure, or whether an identity reset request should be rejected.

架构问题在于：**上下文重建**与**治理**是两种不同的操作。上下文重建回答"最近说了什么""哪条旧记录语义相关"；治理回答的是另一组问题：**当前这次更新是否应当被限界？轨迹是否已经漂移？某条约束在压力下是否仍然有效？一个"重置身份"的请求是否应当被拒绝？**

> The v2 reference implementation tests that distinction directly. It gives replay and memory real baseline implementations, then evaluates whether those baselines can pass governance probes without hidden dispositional state. They cannot.

v2 参考实现直接检验这一区分：它给回放与记忆**真实的基线实现**，再看这些基线在**没有隐藏倾向性状态**的情况下能否通过治理探针。**它们通不过。**

---

## 2 State Taxonomy / 状态分类学

> The reference architecture separates three state layers:

参考架构把状态分成**三层**：

| 状态层 | 功能 | 实现的基线 |
|---|---|---|
| **会话状态**（conversational state） | 维护近期的序时对话轮次 | `SessionReplayRuntime` |
| **联想状态**（associative state） | 通过确定性本地搜索检索相关历史记录 | `VectorMemoryRuntime` |
| **倾向状态**（dispositional state） | 维护持久治理约束、有界更新、轨迹信号与漂移告警 | `DispositionalRuntime` |

> Conversational state is ordered and local to a session. It is suitable for replaying recent turns and preserving immediate context.

**会话状态**是有序的、局限于单次会话的，适合回放近期轮次、保留即时上下文。

> Associative state is retrieval-oriented. It is suitable for finding related records across sessions when semantic or keyword overlap is sufficient.

**联想状态**面向检索，适合在语义或关键词重叠足够时，跨会话找到相关记录。

> Dispositional state is governance-oriented. It persists structured constraints and metrics that are evaluated before and after a stateless model call. It is not a memory store. It governs whether state changes should be accepted, bounded, flagged, or rejected.

**倾向状态**面向治理：它持久化**结构化约束与指标**，在无状态模型调用的**前后**进行评估。它**不是记忆库**——它治理的是"状态变更应当被接受、限界、标记还是拒绝"。

> 这句话是全文的枢纽：**记忆库回答"是什么"，治理层回答"该不该"**。

---

## 3 Reference Implementation / 参考实现

> The reference implementation is deterministic and offline. It does not call an external LLM, embedding API, vector database, or network service by default.

参考实现是**确定性且离线**的：默认**不调用**外部 LLM、嵌入 API、向量数据库或网络服务。

> Implemented components: `SessionReplayRuntime`、`VectorMemoryRuntime`、`DispositionalRuntime` …

实现的组件包括三种运行时（会话回放 / 向量记忆 / 倾向性），以及支撑治理的探针与指标（原文 §3 表格列出各组件角色）。

> 原文随后给出**治理探针**的设计与结果：在没有倾向性状态时，回放与检索基线在"约束保持""抗重置""漂移告警"等探针上失败；加入倾向层后可满足。**这一节的表格未逐条对照**，引用具体数字请查原文。

---

## 与 soul.py（09）的分工（编者）

| | soul.py（09） | 本文（13） |
|---|---|---|
| 解决的问题 | 身份**存在哪**（六锚冗余、可读文件） | 身份**怎么被治理**（约束、限界、漂移、抗重置） |
| 状态观 | 多个持久文件 + 混合检索 | 三层状态：会话 / 联想 / **倾向** |
| 检测漂移 | 身份哈希（汉明距离阈值） | 漂移告警（轨迹信号） |
| 缺失的一环 | 锚冲突时谁优先 | **治理层正是答案** |

一句话：**soul.py 管"存"，本文管"管"。** 一个完整的持久身份系统需要两者叠加——这也正是"AI伙伴"P1 数据层设计里 `memory/` + `action_log` + 策略配置三件套该有的分工。

---

## 术语对照

| English | 中文 | 说明 |
|---|---|---|
| stateless inference | 无状态推理 | 一次调用不留身份/治理状态 |
| session replay | 会话回放 | 把近期对话重放回模型 |
| vector memory | 向量记忆 | 检索式记忆 |
| dispositional state | 倾向状态 | 治理约束与指标 |
| bounded trait update | 有界特质更新 | 单次更新幅度受限 |
| drift alert | 漂移告警 | 轨迹偏离基线时提示 |
| reset resistance | 抗重置 | 拒绝"清空身份"的请求 |

---

> 原文与 DOI：<https://zenodo.org/records/21142562>（DOI: 10.5281/zenodo.21142562）
