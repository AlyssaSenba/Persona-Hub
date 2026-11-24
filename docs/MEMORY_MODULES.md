# MEMORY_MODULES — 新模块接入记忆层

> 结论：**记忆层是内核，模块是客户端。** 新模块只做三件事：声明 manifest、发领域事件、读 contextPack。
> 模块状态留在自己的表里；记忆层只存蒸馏后的卡片。模块不直接写 `memory/` 或 `memory.sqlite`。

## 1. 三平面

```text
模块平面（focus/schedule/language/counseling/skills/game/chat）
  自己的 SQLite 表 + 领域逻辑
  只发事件、读 contextPack
        │ domain events
记忆平面（memory_events outbox → 抽取/摘要 → 卡片/链接 → 收件箱）
  Markdown 真相 + SQLite FTS5
        │ contextPack(module, query)
上下文平面（global core + 本房间 + 跨房间简报 + 模块状态 + 预算）
```

## 2. 命名空间

```text
global/core                关系、称呼、边界、承诺
global/profile             用户事实/偏好
global/sensitive           敏感但全局（仍过滤）
rooms/focus                专注
rooms/schedule             日程
rooms/language/en          英语
rooms/language/ja          日语
rooms/writing              写作
rooms/skills               技能
rooms/game/<role>          游戏角色/设定
private/counseling         咨询（锁定）
rooms/demo                 M1 demo
```

- `namespace` 与路径一致；`module` 是模块 id，`room` 是房间 id（`language:en`）。
- `sharePolicy`：`global`（所有房间可读，写入需用户确认）、`room`（本房间）、`private`（解锁后）。
- `role` 只用于游戏；`origin` 指回模块记录/事件；`schemaVersion` 用于迁移。

## 3. Module manifest

```ts
interface MemoryModuleManifest {
  id: string;
  rooms: string[];
  namespace: string;
  events: Array<{ kind: string; summarize: 'deterministic' | 'llm' | 'none' }>;
  defaultShare: 'global' | 'room' | 'private';
  defaultSensitivity: 'normal' | 'sensitive' | 'private';
  allowedReadScopes: string[];
  injectionBudget: number;
  retentionDays: number;
  privacy?: { lock?: boolean; r18?: boolean };
  probes: string[];
}
```

demo 模块：`server/modules/demo.ts`，`namespace=rooms/demo`，事件 `demo.note`。

## 4. MemoryClient

```ts
memory.ingest(event)                  // 领域事件，异步
memory.remember(draft, source)        // 明确“记住这个”
memory.query({ module, query, scope })
memory.contextPack({ module, query }) // 给 prompt 用的组合包
```

模块不直接写库；`MemoryClient` 负责补 module/namespace/room/sharePolicy。

## 5. 事件 outbox

- 模块写自己的状态 + `memory_events` 在**同一事务**。
- 事件 id 幂等：`<module>.<kind>:<recordId>`；重复插入忽略。
- worker 每 2 秒消费；失败重试 3 次进 dead letter；不阻塞模块。
- 事件保留 90 天；卡片长期。

```ts
interface MemoryEvent {
  id: string; module: string; kind: string; namespace: string;
  occurredAt: string; payload: unknown;
  status: 'pending' | 'done' | 'failed' | 'dead';
  attempts: number; lastError?: string; createdAt: string;
}
```

## 6. contextPack

```ts
interface MemoryContextPack {
  globalCore: string[];       // ≤300 tokens
  globalProfile: string[];    // ≤300
  roomMemory: string[];       // 3–6 条，≤600
  crossRoomBrief: string[];   // 24h 聚合，≤200
  moduleState: string;        // 模块自己提供的紧凑状态
  totalBudget: number;
}
```

- 默认读取 `global/core`、`global/profile`、本房间。
- 跨房间只给聚合简报（专注/任务/复习次数），不给原文。
- 咨询/private、游戏 role、R18、第三人、hidden 不出现。
- 模块状态由模块 provider 提供，不经过记忆卡片。

## 7. 每个模块的边界

| 模块 | 模块状态（自己存） | 记忆卡片 | 默认 share |
|---|---|---|---|
| 专注 | session、计时、打断 | “喜欢 50 分钟块；下午更容易分心” | room |
| 日程 | 任务、截止、重复 | “难任务放上午；周五容易拖” | room |
| 日历 | 事件、分类、提醒、重复 | “完成/重要/纪念日事件”摘要 | room |
| 外语 | 单词卡、FSRS、复习、输入/听力、阅读/写作记录 | 每日汇总（复习 N/新学 M/连续 Z）+ 周复盘（输入/输出/修改/卡点）；“听力学情/易混词”进记忆待做（当前只统计读/听段数） | room |
| 写作 | 章节/场景/字数/状态 | 每日汇总（今天写 N 字、当前总字数、连续 Z 天、最近写到哪场）；**不写正文/句子/设定详情** | room |
| 咨询 | 原文、情绪日志、安全计划 | “触发点/应对/边界”摘要 | private |
| 技能 | 计划、练习、里程碑 | “先看例子再练；每周 3 次” | room |
| 游戏 | 局面、角色状态 | “游戏内设定/角色关系” | game |
| 聊天 | 消息 | core/profile/episodic | global |
| 桌宠/语音 | 互动偏好、作息 | “喜欢轻提醒，不喜欢突然出声” | room |

**不写进记忆**：计时 tick、每张单词卡、游戏每帧、咨询原文。

## 8. 隐私

- 咨询：`private/counseling`，锁；只存 summary，原文留咨询模块；普通检索 `-∞`。
- 游戏：`rooms/game/<role>`；永不写 core；明确“记住这个设定”才提案升级。
- R18：沿用 `r18`；只在开启 + 私密上下文可用。
- 第三人：`subject=third_party`；默认抽象，不存具体身份/联系方式/住址。
- hidden：永不进 prompt/索引；模块也不能绕过。
- global 写入只能提案，收件箱确认；模块不能直接改 core。

## 9. 迁移

1. `memories` 加 `namespace/module/room/share_policy/role/origin/schema_version`。
2. M0 卡片：`global/core|profile|sensitive`、`module=chat`、`room=chat`、`share=global`。
3. 现有 `memory/cards/` 保持平铺 + frontmatter；目录按 namespace 分拆留到需要时（先保证兼容）。
4. 加 `memory_events`、`memory_modules`；模块状态表按需加。
5. 不回溯旧模块数据；新事件从安装后开始。

## 10. 新模块接入清单

1. 写 manifest。
2. 定义模块状态表。
3. 定义 1–3 个领域事件 + 确定性摘要。
4. 注入 `MemoryClient`，不直接写记忆库。
5. 加模块记忆 UI（筛选/收件箱分组）。
6. 加 3–5 条模块探针 + 跨房间泄露测试。
7. 注册到 registry。
8. 默认开关 + 卸载时保留/导出/删除。

## 11. 当前 M1 范围

- 已做：namespace 字段、M0 迁移、`memory_events` outbox、worker、manifest、`MemoryClient`、demo 模块、`contextPack`、设置页“验证模块接入”；专注/日程/日历/外语四个真实模块（`focus.completed`/`task.completed`/`calendar.event.*`/`language.reviewed`/`language.weekly` + `contextPack.moduleState`）；写作每日汇总（2.147：`writing.daily`，`rooms/writing`，同作品同日只更新一张候选卡，不写正文）。外语只写每日/每周汇总候选卡，不写单词、句子或释义。
- 已验证：demo 事件 → 2 秒内 `rooms/demo` candidate；approve 后 demo contextPack 可见、chat 不可见；global/core、global/profile、rooms/focus、private/counseling 不串房；M0 SQLite 自动补 7 列；安装版已重装且已有卡片保留；专注/任务/日历完成或重要 → candidate；calendar contextPack 可见、chat 不可见；外语复习 → `rooms/language` 同日同词表只更新一张汇总卡（英语/日语前缀不同）；周复盘 → 同周一张候选卡（含输入/输出/修改/卡点）；写作每日保存 → `rooms/writing` 同作品同日只更新一张候选卡（只含字数/连续/场名，不含正文）。
- 未做：咨询/技能/游戏模块、咨询私密锁、游戏 role UI、跨房间提案 UI、模块探针、卸载清理、模型升级重嵌入；`memory/cards/` 仍平铺；日程导入/条件任务仍待做。外语汇总卡仍是 candidate，需要在设置 → 记忆里批准。

## 12. 接下来（按优先级）

1. **已接专注 + 日程 + 日历（2026-10-30）**：`focus_sessions`/`tasks`/`calendar_events` 状态表、UI、manifest、完成/重要事件、确定性摘要、`contextPack.moduleState` 已完成；下一步补模块探针和跨房间泄露测试。
2. **模块探针**：每模块 3–5 条 + 跨房间泄露（咨询/private、游戏 role、R18）。
3. **隐私 UI**：咨询锁、游戏 role 视图、跨房间“提案升级到 global”收件箱。
4. **写入时机**：`记住 X` 立即抽取、会话结束触发；现在每 8 条自动 + 手动。
5. **数据主权**：导出/清空/卸载模块保留/导出/删除。
6. **模型升级**：文本优先；加 embedding 后重嵌入/重评。
7. **正式评测**：抽取 precision/recall、检索 recall、false memory、敏感/R18 泄露、成本。

## 13. 备注

- M1 的 `memory_events` 与卡片索引都在 `memory.sqlite`；Markdown 仍是卡片真相源。
- worker 现在处理 demo、focus、schedule、calendar 四类事件；真实模块的 LLM 摘要器未接，确定性摘要优先。
- demo 事件和专注/任务/日历完成、重要都只生成 candidate；收下后才进 contextPack；测试完可在收件箱删掉。
- 咨询/private、游戏 role、R18、sensitive 不进普通 contextPack；R18 露骨内容目前只在提示词层放开，没有服务端二次审核。
- R18 关闭时，整理接口先剔除含露骨性内容的消息，`looksSexual()` 再兜底丢弃漏网性卡片；非露骨亲密用 `looksIntimate()` 标 `sensitive`，不标 R18。`sensitive/private/r18` 一律 `sharePolicy=private`。
- `contextPack.moduleState` 通过 `MemoryStore.registerModuleState` 注入当天日程/专注/待办摘要；这是模块状态，不是记忆卡片，不受 `memoryEnabled` 影响。
- 不回溯旧聊天/旧模块数据；新模块从安装后的新事件开始。

## 14. 聊天层的大管家视角（2026-11-22）

- `contextPack` 是“模块读自己房间”的接口；聊天层另外有 `MemoryStore.householdLines()`，让聊天 AI 看到其他房间的长期记忆，不需要模块主动推送。
- `householdLines` 只读 `rooms/*`（排除 `rooms/chat`、`rooms/demo`）的 active/normal/visible/r18=0 卡；每房间最新 2 条 + 当前句子相关命中的更早卡，最多 10 条。
- 主动消息不属于任何模块，由 `ProactiveStore.promptLines()` 直接给聊天提示词最近 8 条；它们不进 `chat.json`，所以不会被当成普通历史。
- 这两段只影响聊天提示词，不改变 `contextPack` 的房间隔离；模块仍然只能读 global core/profile + 自己的房间。
- 私密/敏感/R18 仍不进入聊天层；需要放开时必须先做显式开关和 UI 警告。
