# MEMORY — 记忆系统设计

> 目标：让 AI 真的“记得你”，但不 creepy、不失控、不把错误记忆当成事实。
> 原则：**Markdown 是真相源，SQLite 只是索引；用户拥有最终解释权。**

## 0. M0/M1 实现（2026-10-30）

> 下文是目标设计；当前 M0 落地“卡片 + 收件箱 + FTS5 + core/semantic/sensitive”，M1 落地“namespace + outbox + MemoryClient + demo 模块 + 专注/日程/日历三个真实模块”。

- 存储：`memory/cards/<id>.md`（一条记忆一张卡，frontmatter + 正文）+ `memory.sqlite`（`node:sqlite` + FTS5，可重建）。
- 中文检索：应用层“单字 + 相邻 bigram”写入 `memory_fts.tokens`；查询 bigram `AND` + `bm25()`。`unicode61`/`trigram` 不裸用。
- 范围：core / semantic / sensitive；L1 情节已做第一阶段（`memory_episodes` 表 + 纯函数 + Store，见第 14 节），L3 洞见、1 跳链接、睡眠整理留后续。
- 生效（2026-11-29 用户决定）：**记忆默认直接加入**；normal/sensitive/private/core 都写 active，不再逐条确认；sensitive/private/R18 仍被检索/注入层过滤，不会因 active 就进普通上下文。旧 candidate 在启动时自动收下（文件 status 一起改写）；收件箱只保留给旧数据/手动标回待确认的卡片。
- R18：默认关闭；18+ 确认后开启；关闭时不生成/不提/不写性记忆/不检索；性记忆 `sensitive + r18`，不普通检索。
- R18 写入兜底（2026-10-30）：关闭时整理接口先剔除含露骨性内容的消息，`parseMemoryExtraction` 再用 `looksSexual()` 丢弃漏网卡片；亲吻/拥抱等非露骨亲密用 `looksIntimate()` 强制 `sensitive`，不标 R18。`sensitive/private/r18` 一律 `sharePolicy=private`。
- 自动：每 8 条普通消息整理一次 + 手动“整理记忆”；不回溯旧 chat.json。
- 注入（2026-11-17 修正）：core 按时间倒序取最新 ≤24 条 + FTS5 命中 3 条 + **最近写入的 5 条事实**；candidate/archived/hidden/sensitive/r18 不进普通检索。旧实现取最老的 12 条 core，用户 core 卡超过 12 条后新写的称呼/边界永远进不了提示词（见 DECISIONS D136）。最近通道用来回答“昨晚/刚才聊了什么”这种句子里没有关键词的问题。
- 卡片时间（2026-11-17）：`createdAt` = 来源消息里最早一条的时间（**对话发生时间**），`updatedAt` = 整理/写入时间；`timeSource` 标明这个时间是怎么来的：`message`（来自聊天消息）/ `event`（模块事件）/ `write`（查不到，提示词里显示 `[更早消息]`）。查询统一 `order by created_at desc, id desc`；自动整理用 `extractionWindow()`，跨 >120 分钟空档就切断（见 DECISIONS D137/D138）。
- AI 自身内容（2026-11-17）：AI 自己的表态/偏好/机制放 `global/ai`，不进 core、不进普通检索；关于用户称呼/关系/边界的仍留在 `global/core`（见 D138）。
- 随记不属于记忆层（2026-11-05）：随记存独立 `notes` 表，不生成记忆卡片、不写 `memory_fts`/`memory_events`；`visible=0` 永不进 prompt/检索，`visible=1` 只在相关时以聊天背景注入（最多 3 条）。详见 ARCHITECTURE A18。
- M1（2026-10-30）：卡片增加 `namespace/module/room/sharePolicy/role/origin/schemaVersion`；模块通过 `MemoryClient` + manifest 接入，`memory_events` outbox → worker；`contextPack` 只给 global core/profile + 本房间 + 24h 聚合简报。专注/日程/日历已接真实事件（`focus.completed`/`task.completed`/`calendar.event.*`），生成 `rooms/focus`/`rooms/schedule`/`rooms/calendar` candidate；`contextPack.moduleState` 带当天摘要。详见 [`MEMORY_MODULES.md`](MEMORY_MODULES.md)。
- L1 情节记忆（2026-11-09）：`memory.sqlite` 加 `memory_episodes` 表（schema v2），`server/memory-episodes.ts` 提供 `normalizeEpisodeInput` / `captureEpisodeFromMessages` / `episodeQueryTerms` / `scoreEpisode` / `selectEpisodes` 纯函数；`MemoryStore.insertEpisode/episodes/searchEpisodes` 只写 L1 表，不碰 `memories`/FTS/收件箱。`/api/memory/extract` 成功后写本地摘要；`contextPack.episodes` 已带最近 ≤3 条 normal，但**尚未注入提示词**。默认排除 sensitive/private 与 archived。

## 1. 目标与非目标

### 目标

- 记住关系、称呼、边界、重要事件、偏好、习惯、近期状态。
- 记住“用户是怎么的人”（沟通风格、执行力、雷区），用于调整行为，而不是评判。
- 跨房间共享；咨询等敏感内容可控隔离。
- 用户可查看、搜索、编辑、删除、导出。
- 记忆可追溯来源与时间，可纠正。
- 长期使用不膨胀、不越聊越乱。

### 非目标

- 不记录每一句话（那是聊天记录，不是记忆）。
- 不做“读心术”；推断必须标置信度，可被用户纠正。
- 不把记忆当诊断/标签。
- 不偷偷保留用户删除的内容。

## 2. 分层

| 层 | 内容 | 衰减 | 默认检索 | 用户可改 |
|---|---|---|---|---|
| `core` | 关系、称呼、边界、纪念日、承诺 | 否 | 总是（小） | 是 |
| `episodic` | 按月/事件的故事摘要 | 可压缩 | 相关时 | 是 |
| `semantic` | 事实、偏好、习惯、雷区 | 可降权 | 相关时 | 是 |
| `sensitive` | 心理/健康/家庭/亲密 | 不衰减但隔离 | 仅授权/咨询房间 | 是 |

> 人设是 `persona.md`（或运行时 `config/persona.md`），不属于记忆层；记忆是“关于用户”，人设是“关于 AI”。

### 2.1 核心记忆（core）

- 例：称呼、关系类型、亲密边界、禁忌话题、重要纪念日、明确承诺。
- 不参与自动清理；AI 默认不删除；用户删除需确认。
- 每次对话都注入一个精简版（<500 tokens），不注入全部。

### 2.2 情节记忆（episodic）

- 例：“10 月第 3 周：用户在准备雅思，连续 3 天专注 50 分钟；周五情绪低落，聊了工作压力。”
- 按月/事件生成摘要；保留原文引用（可选）。
- 可压缩/折叠；不丢关键转折。

### 2.3 事实/偏好（semantic）

- 例：“用户喜欢晚上写代码”“用户不喜欢被叫‘宝贝’”“用户对花生过敏”。
- 新信息覆盖旧信息；旧信息标 `superseded_by`，不直接删除（可审计）。
- 低置信度推断放“待确认”，不当作事实使用。

### 2.4 敏感记忆（sensitive）

- 心理/健康/家庭/亲密/财务等。
- 默认不进入普通检索；不主动在聊天中提起。
- 咨询房间内、已解锁时可检索。
- 可加“私密房间”密码锁；锁定后不可搜索/引用/导出（除非解锁）。

## 3. 文件结构

```text
memory/
  core/
    relationship.md
    boundaries.md
    rituals.md          # 纪念日/固定仪式
  profile.md
  preferences.md
  people.md
  events/
    2026-10.md
  skills.md
  counseling/
    2026-10.md
  inbox/                # 可选：待审阅
```

### 3.1 条目格式

```markdown
- [2026-10-26] [core] 用户希望被称呼为“测试用户”。来源：首次设定。置信度：高。
- [2026-10-26] [semantic] 用户喜欢晚上写代码，上午容易分心。来源：对话 #c-123。置信度：中。
- [2026-10-26] [sensitive] 用户提到最近工作压力大，睡眠不好。来源：咨询 #s-9。置信度：中。不主动提。
```

约定：

- 一行一条，便于解析；长内容可多行，用缩进。
- `[日期] [层] 内容。来源：...。置信度：高/中/低。`
- 敏感条目加 `不主动提` 标记。
- 用户手动编辑不需要严格格式；索引器宽容解析，解析失败则整段作为一条 `semantic`。

## 4. 写入管线

```text
对话/事件
  → 候选提取（LLM，JSON）
  → 规则过滤（长度/重复/一次性）
  → 分类/敏感检测
  → 去重/合并
  → 置信度/来源
  → 写 Markdown + 索引
  → 直接生效（2026-11-29 起；旧数据/手动待确认才进收件箱）
```

### 4.1 触发时机

- 每 5–10 轮批处理（节省 token）。
- 会话结束/切换房间。
- 重要事件：任务完成、专注结束、咨询结束、用户明确“记住”。
- 用户说“记住 X”：立即。
- 用户说“忘掉 X”：确认后删除。

### 4.2 提取输出 schema

```json
{
  "memories": [
    {
      "layer": "core|episodic|semantic|sensitive",
      "kind": "relationship|preference|fact|habit|event|boundary|goal",
      "text": "一句完整、可独立理解的话",
      "tags": ["雅思", "学习"],
      "sensitivity": "normal|sensitive|private",
      "confidence": 0.0,
      "source": "user|ai|event",
      "sourceRef": "message-id"
    }
  ]
}
```

### 4.3 提取规则

- 只提取“对未来有用”的信息；不提取一次性寒暄。
- 用户明确说的 > AI 推断的；推断必须 `confidence < 0.8` 并进“待确认”。
- 不提取密码、身份证、银行卡、精确住址等敏感凭据；如用户主动提供，提示不要存/可删除。
- 不提取第三方隐私（朋友/家人的敏感信息）除非必要；优先抽象。
- 情绪状态可提取为“近期状态”，不作为长期人格标签。
- 关系边界/称呼变化必须提取为 `core`。

### 4.4 去重/合并

- 文本相似度（归一化 + 编辑距离/嵌入可选）> 0.9 → 合并。
- 同实体 + 同标签 + 时间近 → 合并/更新。
- 合并保留最新来源与时间；旧条目归档。
- 冲突：新事实覆盖旧事实，旧条目标 `superseded`。

## 5. 敏感检测

- 关键词表：心理疾病、自伤、自杀、性、家庭暴力、财务、住址、身份证、银行卡等。
- LLM 二次判断：上下文是否敏感、是否第三方隐私。
- 结果：`normal` / `sensitive` / `private`。
- `private` 默认不进检索；`sensitive` 仅在授权/咨询房间检索。
- 用户可手动改敏感级别。

## 6. 检索

### 6.1 查询构造

```text
query = 当前房间 + 最近用户消息 + 今日简报关键词 + 当前话题标签
```

### 6.2 信号

- FTS5 关键词匹配（中文分词可用简单 n-gram/外部分词；首版可用 `unicode61` + LIKE 兜底）。
- 标签/实体匹配。
- 时间衰减：`exp(-days/90)`。
- 重要性/置顶。
- 敏感惩罚：默认 -∞（不检索）；咨询房间内正常。
- 来源可信度：用户明说 > 事件 > AI 推断。

### 6.3 排序

```text
score = 0.55*text_relevance
      + 0.15*tag_match
      + 0.15*importance
      + 0.10*recency
      + 0.05*confidence
      - sensitivity_penalty
```

### 6.4 注入

- top-k 默认 6–10；总预算 1–3k tokens。
- 每条截断到 200–400 字；核心记忆单独精简注入。
- 注入格式：`[记忆 | 2026-10-20 | 高置信] ...`
- 回复引用时尽量带时间/来源；不伪造。

## 7. 跨房间事件

- 事件写入 `events`，再由摘要器生成“今日简报”。
- 事件类型：
  - `focus.started/completed/cancelled`
  - `task.created/completed/missed`
  - `review.completed`
  - `writing.submitted`
  - `counseling.started/ended`
  - `skill.practice`
  - `game.finished`
- 简报只包含“可公开给其他房间”的事件；咨询事件默认排除。
- 进入房间时注入简报；AI 可自然引用，不机械播报。

## 8. 矛盾/更新

| 情况 | 处理 |
|---|---|
| 用户改口（喜欢→不喜欢） | 新事实生效；旧条目标 `superseded_by`；不主动提旧 |
| AI 推断 vs 用户明说 | 用户优先；推断降为待确认 |
| 两条记忆冲突且都可信 | 保留两条，标“存在冲突”，下次相关时询问用户 |
| 用户纠正 | 立即更新；记录来源；可撤销 |
| 关系变化（分手/改变关系） | 更新 `core`；旧关系记忆归档；不反复提起 |

## 9. 压缩/衰减

- 每周：合并重复、压缩事件、清理低价值碎片。
- 每月：月摘要；季度/年度可选。
- 衰减：`semantic` 长期未用可降权，但不删除；`core` 不衰减。
- 清理前备份；可回滚。
- 不自动删除用户可能珍视的记忆；宁可归档。

## 10. 用户控制

- **查看**：记忆浏览器（列表/搜索/筛选/详情）。
- **编辑**：直接改文本/标签/敏感级别；保存后重建索引。
- **删除**：单条/批量/按主题；确认；删除索引；不偷偷保留。
- **忘记**：自然语言“忘掉 X” → AI 确认范围 → 删除。
- **导出**：Markdown/JSON/ZIP。
- **加锁**：私密房间密码；锁定后不可检索/引用。
- **审计**：最近修改记录（谁改的/什么时候/改了什么）。

## 11. “不会忘记”的语义

- 核心记忆不因时间/压缩自动消失。
- 换模型/换提示不丢记忆；记忆在文件里。
- 用户删除是唯一例外；删除需确认。
- 不保证“每句话都记得”；只保证“重要的事不被静默丢弃”。
- 如果检索不到，AI 应说“我没找到相关记忆”，而不是编。

## 12. 隐私与锁

- 咨询记忆默认 `sensitive`，不主动提。
- 可选“私密房间”密码锁：
  - 密码用 Argon2/scrypt 哈希存储；不存明文。
  - 解锁后本次会话可访问；超时/退出重新锁定。
  - 锁定状态下不参与检索、不显示在普通记忆浏览器、不导出（除非解锁）。
- 导出前提示包含敏感内容。
- 备份包含加密后的敏感文件；密码不备份。

## 13. 评测

### 13.1 提取评测

给定对话，期望记忆条目：

- 是否提取了核心事实？
- 是否漏掉边界/称呼？
- 是否把一次性闲聊误存？
- 敏感内容是否正确标记？

### 13.2 检索评测

给定 query，期望命中：

- 相关记忆在前 k？
- 敏感记忆是否被错误召回？
- 是否召回了过期/冲突记忆？

### 13.3 行为评测

- AI 是否引用了不存在的记忆？
- 是否在普通聊天主动提咨询内容？
- 用户删除后是否还“记得”？
- 记忆冲突时是否询问？

## 14. L1 情节记忆（第一/二阶段已落地）

- 表：`memory_episodes(id, namespace, room, title, summary, summary_kind, digest_json, started_at, ended_at, source_refs JSON, tags JSON, sensitivity, status, created_at, updated_at)`；索引 `(status, ended_at desc)`、`(room, ended_at desc)`；`schema_migrations` 记为 **v3**（v2 建表，v3 加 `summary_kind`/`digest_json`，老库自动加列）。
- 写入：`MemoryStore.insertEpisode()` 只校验/写 L1 表，不写 `memories`/`memory_fts`，也不进收件箱。**整理时机（2026-11-17 起）**：一段对话安静满 120 分钟才自动整理（隔 2 小时以上回来会先补整理上一段），不再每 8 条触发；`memory_meta.extractCursorAt` 记已整理到的最后一条消息时间，服务端从游标之后取未整理的段、按 12 条切块、块与块首尾相接；手动“整理记忆”用 `force` 只整理最后 12 条、不推进游标。**内容**：优先模型纪要（见 §16.4），失败回退 `captureEpisodeFromMessages()`（raw）。
- 检索：`selectEpisodes()` 默认只看 `status='active'` + `sensitivity='normal'`；sensitive/private 需要显式 `includeSensitive`。查询词用英文词 + 中文相邻 bigram；评分 `0.6*相关性 + 0.2*标签命中 + 0.2*时间衰减(90 天)`，无命中直接 0（不让“越新越靠前”带进无关情节）。
- contextPack：`MemoryContextPack.episodes` 返回最近 ≤3 条 normal 情节短行：model 是 `[纪要 11-16 01:22 | room] 用户：…；他：…`（600 字），raw 是 `[情节 | 起–止 | room] 标题：摘要`（220 字）；sensitive/private/archived 默认排除。**只返回、未自动注入聊天提示词**。
- 可选注入：设置 `memoryEpisodesEnabled`（默认 false，且要求 `memoryEnabled=true`）开启后，`chat-stream` 只取最近 2 条 normal 情节传给 `buildSystemPrompt` 的【最近情节（只作背景）】段；关闭时提示词不变。
- 未接：**查看/删除 UI 已做**（设置 → 记忆底部“情节纪要（L1）”，可展开原文；STATUS 2.125）；**重算旧纪要已做**（`scripts/recompute-episodes.mts`，24 条旧 raw 已全部重算成 model，STATUS 2.126）；**情节归档/恢复已做**（2.159：`setEpisodeStatus`，归档不进提示词/contextPack，数据可恢复）；**查重候选 UI 已做**（2.159：`server/memory-duplicates.ts` + `/api/memory/duplicates`，保留 A/B、合并、忽略，不自动执行）。提示词注入仍是可选开关（默认关）。
- 约束：L1 不改变 M0/M1 卡片检索语义；sensitive/private 不得默认召回；不写原始聊天全文，只写短摘要/要点 + 消息 id。

## 15. 反模式（明确避免）

- 把整段聊天记录当记忆塞进 prompt。
- 用向量库代替可读文件，用户完全看不到。
- 自动给用户贴人格标签（“你就是回避型”）。
- 把 AI 推断当事实。
- 删除后仍从备份/日志里“记得”。
- 为了“记得多”而保存隐私凭据。
- 在普通聊天主动提心理咨询内容。
- 记忆越存越多、从不整理。

## 16. 记忆主体是 AI（P0/P1 已实现，2026-11-17）

> 用户 2026-11-17 明确：**这些记忆的主体是他（AI），不是“用户档案”**；用户可以审、改、删，但对话不是用户独白，AI 说过的话也要记。此前“记忆只记关于用户”的定位（见第 1、2 节与第 49 行）**从本节起修正**，旧文字保留作历史。实现见 STATUS 2.122，决策见 DECISIONS D139。

### 16.1 为什么改

- 现状：`captureEpisodeFromMessages()` 只取 `role === 'user'`；卡片抽取提示词只认“关于用户”。于是 AI 的回答、建议、承诺、书单全部不入记忆。
- 症状：用户问“那当时还说了什么”，AI 只能答“我这边只有那一条，别的没存”。而他的输出占比不低，用户提问得到的解答正是想要的东西。
- 实测（2026-11-17 15:14）：`memory_episodes` 24 条摘要全由用户消息拼接；`memories` 132 张卡。

### 16.2 三层桶

| 桶 | 内容 | 寿命 | 可见 |
|---|---|---|---|
| `memory/cards` | 事实、约定、AI 的立场/答复要点 | 长期、可编辑 | 设置→记忆 |
| `memory_episodes` | 每段对话的**双方纪要**（150–250 字） | 中期 | 暂无 UI |
| `chat-archive` | 逐字原话 | 永久只读 | 导出/翻页 |

原则：**卡片只存要点 + 消息 id，原话留在归档**；纪要可展开回原文；“不漏要点”靠覆盖校验，不靠逐字复制。

### 16.3 卡片字段（P1，已实现 2026-11-17）

- `speaker: user | ai | both`（默认 `user`）
- `claim: fact | commitment | stance | exchange`
  - `fact` 用户事实（最可信，core 主力）
  - `commitment` 双方约定/承诺（可进 core）
  - `stance` AI 的立场/边界
  - `exchange` 问答要点（“我问了什么、他答了什么”）
- AI 侧内容**只在这四个信号下生成**：用户明确采纳 / 反复追问同一主题 / 承诺或边界声明 / 用户提问且答案重要。
- 注入分组：【我记得你说过】【我们约定过】【我记得我说过】；AI 侧每轮 ≤2–3 条、不进 core（`commitment` 除外）。实现取 ≤3 条，只走 `global/ai` 的 FTS。
- `global/ai` 命名空间保留给 `stance`/`exchange`；旧 3 张卡没有 `speaker=ai`，保持“不注入”，是否重新归类待确认。
- 实现：`memories.speaker/claim` 列 + frontmatter；`parseMemoryExtraction` 解析并做 `ai+fact → stance` 兜底；`promptLines` 分组；设置页显示“你说过/他说过 · 事实/约定/立场/问答”。

### 16.4 情节纪要（P0 已实现）

- `POST /api/memory/extract` 在卡片之后、用同一个 `extractionWindow` 窗口（≥2 条）调一次模型，产出结构化 `points[{speaker:'user'|'ai',text,refs}] + open`，本地校验：
  - 每条 user 消息必须被至少一个 point 覆盖；
  - **他的每一条回复也必须被至少一个 point 覆盖，并有一句对应的 text**（用户 2026-11-17 15:46 拍板；寒暄也写一句，如“他应了一声”）。设计稿里的 `smalltalk` 因此取消，不再落库；
  - refs ⊆ 窗口消息 id；text 2–80 字；坏 refs 直接判不合格。
- 不达标 → 带缺失 id 重试一次 → 仍失败或调用异常/预算不足回退 `captureEpisodeFromMessages()`（`raw`），**不丢、不编**。
- 存 `summary_kind`（raw/model）+ `digest_json`；`summary` 存拼好的文本（`用户：…；他：…｜没聊完：…`，正常 150–250 字，上限 800）。
- 注入格式：model 为 `[纪要 11-16 01:22 | room] …`（600 字），raw 保持原样（220 字）。
- 成本约 ¥0.002–0.004/次；无 Key / 预算不足自动 `raw`。
- 实现文件：纯函数 `server/memory-episodes.ts`；路由 `server/routes/memory.ts`；落库/读取 `server/memory.ts`；测试 `tests/memory-episodes.test.mts`。

### 16.5 护栏

- AI 侧内容只作“我记得我说过”，不作事实；与当前判断冲突以当前推理为准。
- 允许被推翻：旧卡/纪要可标 `superseded`，并保留原文对照。
- 用户主权不变：可看、可改、可删、可导出。
- 不把 AI 的自我评价、情绪修辞大量存入（防自恋闭环）；只存结论/承诺/立场。

### 16.6 未决

1. ~~AI 每条回复都要一句纪要，还是只记承诺/结论/建议。~~ **已定（2026-11-17）**：每条回复都要一句纪要，寒暄也写；`smalltalk` 取消。
2. ~~是否做情节列表 UI。~~ **已做（2026-11-17，STATUS 2.125）**：查看/展开原文/删除；重算旧纪要未做。
3. 旧 `global/ai` 三张卡：**已查，保持不注入**（D141）；重归类会让空查询也带出它们，价值低。

## 17. 大管家视角：其他房间 + 主动消息（2026-11-22）

> 用户要求：AI 不只是聊天房间的 AI，而是“大管家”，要知道其他房间发生了什么、自己代发过哪些主动消息。

- **其他房间的记忆**：`MemoryStore.householdLines()` 从 `rooms/*` 取 `status=active`、`visibility=visible`、`sensitivity=normal`、`r18=0` 的卡；排除 `rooms/chat`（聊天已有专门检索）和 `rooms/demo`（测试模块）。先每个房间最新 2 条保证覆盖，再用当前句子的 FTS 命中补更早的相关卡，最多 10 条；每条带 `[房间 | 日期]` 标签，单条截断 140 字。
- **主动消息**：`ProactiveStore.promptLines()` 取最近 8 条 `proactive.json`，带本地时间与类型（天气/饭点/提醒/网络/系统/经期）；提示词里明确“应用代发”，不承诺模型能自己定时醒来。
- **模块状态**：原有 `calendar/schedule/focus/language/cycle` 的 `summaryLines()` 继续保留，给“今天的状态”；`householdLines` 补的是房间里的长期记忆，不是当天状态。
- **注入位置**：`buildSystemPrompt` 新增两段【其他房间的记忆（只作背景）】【你之前主动发过的消息（应用代发）】；`chat-stream` 在真实模型分支传入，演示模式不拼提示词。
- **边界**：`candidate/archived/hidden/sensitive/r18/private/*` 仍不进普通聊天；`rooms/chat` 的卡仍走原有 `promptLines`，不重复塞进“其他房间”。需要让私密内容也进聊天时，必须另做显式开关，不能默认放开。
- **为什么不是全量**：上下文预算是硬的。每个房间至少 2 条 + 相关命中，能覆盖“每个房间都被看见”，又不会让一次聊天被几十张卡挤爆；需要更全时可以调 `householdLines(query, limit)` 的上限。
