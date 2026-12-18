# API — 本地 HTTP 接口与工具契约

## 会话和任务接口（当前默认）

以下请求同样使用本地应用认证，另带 `X-Persona-Client: 1` 和 JSON 请求体。会话 ID 进行 URL 编码。主聊为 `main`，专项线程为 `writing:<作品 ID>`、`practice:<练习 ID>`、`private:<临时 ID>`。后台线程由服务内部分配。字段见[共享类型](../src/shared/agent.ts)，输入校验见[路由](../server/routes/agent.ts)。

| 方法与路径 | 输入和响应 |
|---|---|
| GET /api/sessions/:id | messages、hasMore、run 快照 |
| POST /api/sessions/:id/runs | requestId、text，可选 room、context、replaceFrom。返回 AgentRun。同请求重发返回原任务，编号复用、同会话并发返回 409。重新生成禁用工具 |
| POST /api/sessions/:id/clear | 停止并清理线程，保留请求摘要防重放 |
| GET /api/runs/:id/events?after=0 | 返回最新 run 与大于指定序号的 events。流式正文从 run.text 读取，轮询断线不取消运行 |
| POST /api/runs/:id/cancel | 取消后续步骤，返回当前状态 |
| POST /api/runs/:id/resume | waiting 传 approve=true，paused 可补充 text。unknown 拒绝重放 |
| GET、POST /api/agent/settings | 读写 mode 和 connections，返回连接状态。模式为 trust、ask、disabled |
| POST /api/agent/tools | 测试已启用的连接并列举工具，禁用模式拒绝 |
| POST /api/agent/authorize、/api/agent/disconnect | 按 id 登录或断开 |
| GET /api/agent/jobs、POST /api/agent/jobs/cancel | 读取最近委托、按 id 停止 |

状态包括 queued、running、waiting、paused、unknown、completed、partial、failed、cancelled。后文 /api/chat、/api/actions 仅供兼容旧调用方与遗留确认卡。

> 本文分两部分：**第一部分是当前已实现的本地 HTTP 接口（以 `server/index.mts` 与 `src/shared/types.ts` 为准）**；**第二部分保留早期规划（工具契约、错误码、确认流程的补充设计，尚未全部实现）**。
> 服务只监听 `127.0.0.1`；发布版每次启动用 OS CSPRNG 生成随机 token，所有 `/api` 请求要带 `X-Persona-Token`（或 `?token=`）；发布版传 `PERSONA_API_TOKEN_REQUIRED=1`，缺少 token 时拒绝启动。开发版不设置 token 时放行。不是对外 API。

# 第一部分：当前实现

## A1. 约定

- 基址：`http://127.0.0.1:4173`（`PORT` 环境变量可改；发布版 sidecar 用随机端口，由 Tauri 传入 `PORT`）。
- 请求与响应均为 JSON（UTF-8），响应带 `Cache-Control: no-store`；请求体按**字节**上限 5 MB，超过返回 `413`。
- 出错：HTTP 4xx/5xx，body 为 `{ "error": string }`；非法 JSON `400`，非 JSON POST `415`，未知路径 `404`。
- 安全：只接受 `Host: 127.0.0.1` / `localhost`；带 `Origin` 的 API 请求只接受本机、`tauri://localhost`、`http(s)://tauri.localhost`；POST 必须是 `application/json`（否则 415）。`/api/events` 只回显允许的 Origin，不再使用 `*`。
- 本地 API token：发布版由 Tauri 用 OS CSPRNG 生成随机 token 并通过 `PERSONA_API_TOKEN` 传给 sidecar，同时传 `PERSONA_API_TOKEN_REQUIRED=1`；缺少 token 时 sidecar 拒绝启动。设置 token 后 `/api/*`（含 `/api/health`）没有 token 返回 401；开发版未设置时直接放行。普通 `fetch` 用 `X-Persona-Token`；EventSource、`<img>`、`<audio>`、`<a>` 等不能设置请求头的场景用 `?token=`，前端统一走 `src/renderer/src/apiUrl.ts` 的 `apiAssetUrl()`，不要手写裸媒体 URL。
- 静态资源（`/`、`/assets/*`、`/pet/*`）不需要 token；只有 `/api/*` 需要。
- 前端通过 `window.lab`（`LabApi`，定义在 `src/shared/types.ts`）调用，由 `src/renderer/src/webLab.ts` 实现为下列 HTTP 请求。
- `GET /api/settings` 等接口见 A2；`/api/content` 是只读内容包目录，不读 `data/ielts-pages`、`data/hainan`，也不返回文件内容。
- 媒体/文件：`/api/ielts/page`、`/api/ielts/audio`、`/api/ielts/pdf`、`/api/hainan/mos/page`、`/api/hainan/mos/audio` 在发布版都要 token（见站点前文）。
- API Key 只经 `POST /api/settings` 进入服务进程内存，任何响应都不返回 Key，只返回 `hasApiKey` 与 `keySource`。

## A2. 接口一览

| 方法 | 路径 | `LabApi` 方法 | 请求 | 响应 |
|---|---|---|---|---|
| GET | `/api/settings` | `getSettings` | — | `PublicSettings` |
| GET | `/api/usage` | `getUsage` | — | `UsageSnapshot`（今日/本月 tokens、估算费用、预算/剩余） |
| POST | `/api/backup` | `backupData` | — | `BackupResult`（`data/backups/manual-*`，含海南课程/雅思错题，不含 `.env`/Key） |
| GET | `/api/backups` | `listBackups` | — | `{ backups: BackupEntry[] }`（`manual-*` / `auto-*`，按时间倒序） |
| POST | `/api/backup/restore` | `restoreBackup` | `{ name }` | `{ ok, name, requestedAt, restartRequired: true }`（只登记；下次启动替换文件） |
| GET | `/api/export` | `exportData` | — | `ExportResult`（`data/exports/*.json`，不含 Key） |
| POST | `/api/chat/history/clear` | `clearChatHistory` | — | `{ ok: true }`（只清 chat.json） |
| POST | `/api/open-data` | `openDataDir` | — | `{ ok: true }`（打开数据目录） |
| GET | `/api/health` | — | — | `{ ok: true, pid }`（sidecar 就绪探测；发布版同样要 token） |
| GET | `/api/content` | — | — | `{ packs: ContentPack[], serverNow }`（只读内容包目录；`id/kind/title/description/language/version/source/license/entriesPath/count/hidden`） |
| POST | `/api/settings` | `saveSettings` | `SettingsSaveInput`（可含 `apiKey`） | `PublicSettings` |
| POST | `/api/clear-key` | `clearApiKey` | — | `PublicSettings` |
| GET | `/api/persona` | `getPersona` | — | `{ text, path }`（读取数据目录 `persona.md`；缺失时回退到 `persona.example.md`） |
| POST | `/api/chat` | `sendChat` | `ChatSendInput` | SSE 流 |
| POST | `/api/cancel` | `cancelChat` | `{ requestId }` | `{ cancelled }` |
| GET | `/api/chat/history` | `getChatHistory` | — | `ChatHistoryResponse` |
| POST | `/api/chat/history` | `saveChatHistory` | `ChatHistorySaveInput` | `{ ok, count }` |
| POST | `/api/feedback` | `sendFeedback` | `FeedbackInput` | `FeedbackResult`（敏感内容返回 `skipped`） |
| GET | `/api/learning` | `getLearning` | — | `LearningSnapshot` |
| POST | `/api/learning/consolidate` | `consolidateLearning` | — | `LearningConsolidateResult` |
| POST | `/api/learning/compare` | `compareReply` | `CompareReplyInput` | `CompareReplyResult` |
| POST | `/api/learning/update` | `updateExperience` | `ExperienceUpdateInput` | `LearningSnapshot` |
| GET | `/api/memory` | `getMemory` | — | `MemorySnapshot` |
| GET | `/api/memory/episodes` | `getMemoryEpisodes` | `?limit=30&includeArchived=1` | `{ episodes: MemoryEpisodeView[] }` |
| GET | `/api/memory/episodes/:id/messages` | `getMemoryEpisodeMessages` | — | `{ id, messages: ChatMessage[] }` |
| POST | `/api/memory/episodes/:id/delete` | `deleteMemoryEpisode` | — | `{ ok: true }` |
| POST | `/api/memory/episodes/:id/status` | `setMemoryEpisodeStatus` | `{ status: 'active'|'archived' }` | `{ ok: true, status }` |
| GET | `/api/memory/rooms` | `getMemoryRooms` | — | `MemoryRoomsResponse`（房间 label/count/cards/摘要/stale） |
| POST | `/api/memory/rooms/summarize` | `summarizeMemoryRoom` | `{ room }` | `MemoryRoomOverview`（模型摘要，缓存 config） |
| GET | `/api/memory/duplicates` | `getMemoryDuplicates` | `?threshold=0.55` | `{ pairs: MemoryDuplicatePair[] }`（只读候选） |
| POST | `/api/memory/extract` | `extractMemory` | `MemoryExtractInput` | `MemoryExtractResult` |
| POST | `/api/memory/update` | `updateMemory` | `MemoryUpdateInput` | `MemorySnapshot` |
| POST | `/api/memory/rebuild` | `rebuildMemory` | — | `MemorySnapshot` |
| POST | `/api/memory/context` | `getMemoryContext` | `MemoryContextInput` | `MemoryContextPack` |
| POST | `/api/memory/demo` | `demoMemoryEvent` | `{ text?: string }` | `{ eventId }` |
| GET | `/api/focus` | `getFocus` | — | `FocusSnapshot` |
| POST | `/api/focus/start` | `startFocus` | `FocusStartInput` | `FocusSnapshot` |
| POST | `/api/focus/pause` | `pauseFocus` | — | `FocusSnapshot` |
| POST | `/api/focus/resume` | `resumeFocus` | — | `FocusSnapshot` |
| POST | `/api/focus/finish` | `finishFocus` | `FocusFinishInput` | `FocusFinishResult` |
| POST | `/api/focus/skip` | `skipFocusPhase` | — | `FocusSnapshot`（番茄钟：跳过当前阶段，不计完成） |
| GET | `/api/plan/today` | `getPlanToday` | — | `PlanToday`（今日计划 + 目标/阶段 + 真实容量 + 进度） |
| GET | `/api/plan/history?from=&to=` | `getPlanHistory` | — | `PlanItem[]`（只读跨天记录，含未完成，最多 180 天/500 条） |
| POST | `/api/plan/generate` | `generatePlan` | `PlanGenerateInput` | `PlanDraft`（只生成草稿，不写库；含 warnings/basis/capacity） |
| POST | `/api/plan/confirm` | `confirmPlan` | `PlanDraft` | `PlanToday`（按最新容量二次校验） |
| POST | `/api/plan/item/complete` | `completePlanItem` | `{ id }` | `PlanToday` |
| POST | `/api/plan/item/skip` | `skipPlanItem` | `{ id }` | `PlanToday` |
| POST | `/api/plan/item/schedule` | `schedulePlanItem` | `{ id }` | `PlanToday`（生成当天 20:00 日程任务并回写 taskId） |
| POST | `/api/plan/goal/create` | `createPlanGoal` | `PlanGoalInput` | `PlanToday` |
| POST | `/api/plan/goal/status` | `setPlanGoalStatus` | `{ id, status }` | `PlanToday` |
| POST | `/api/plan/stage/create` | `createPlanStage` | `PlanStageInput` | `PlanToday` |
| POST | `/api/plan/stage/update` | `updatePlanStage` | `PlanStageUpdateInput` | `PlanToday` |
| POST | `/api/plan/stage/delete` | `deletePlanStage` | `{ id }` | `PlanToday` |
| POST | `/api/plan/stage/status` | `setPlanStageStatus` | `{ id, status }` | `PlanToday` |
| GET | `/api/schedule` | `getSchedule` | — | `ScheduleSnapshot` |
| POST | `/api/schedule/create` | `createTask` | `TaskCreateInput` | `ScheduleSnapshot` |
| POST | `/api/schedule/update` | `updateTask` | `TaskUpdateInput` | `ScheduleSnapshot` |
| POST | `/api/schedule/delete` | `deleteTask` | `{ id }` | `ScheduleSnapshot` |
| GET | `/api/calendar?start=&end=` | `getCalendar` | ISO 时间范围 | `CalendarSnapshot` |
| POST | `/api/calendar/create` | `createCalendarEvent` | `CalendarEventInput` | `CalendarEvent` |
| POST | `/api/calendar/update` | `updateCalendarEvent` | `CalendarEventUpdateInput` | `CalendarEvent` |
| POST | `/api/calendar/delete` | `deleteCalendarEvent` | `CalendarEventDeleteInput` | `{ ok: true }` |
| POST | `/api/calendar/categories` | `saveCalendarCategories` | `{ categories }` | `CalendarCategory[]` |
| GET | `/api/cycle` | `getCycle` | — | `CycleSnapshot`（经期历史 + 预测状态） |
| POST | `/api/cycle/create` | `createCyclePeriod` | `CyclePeriodInput` | `CycleSnapshot` |
| POST | `/api/cycle/update` | `updateCyclePeriod` | `CyclePeriodUpdateInput` | `CycleSnapshot` |
| POST | `/api/cycle/delete` | `deleteCyclePeriod` | `{ id }` | `CycleSnapshot` |
| POST | `/api/cycle/clear` | `clearCyclePeriods` | — | `CycleSnapshot` |
| GET | `/api/notes` | `getNotes` | — | `NoteSnapshot`（随记列表 + 可见数） |
| POST | `/api/notes/create` | `createNote` | `NoteCreateInput` | `NoteSnapshot` |
| POST | `/api/notes/update` | `updateNote` | `NoteUpdateInput` | `NoteSnapshot` |
| POST | `/api/notes/delete` | `deleteNote` | `{ id }` | `NoteSnapshot` |
| GET | `/api/notes/memory/preview` | `previewNoteMemory` | — | `NoteMemoryPreview`（旧随记可整理条数/已整理/敏感跳过/前 3 条样例） |
| POST | `/api/notes/memory/backfill` | `backfillNoteMemory` | — | `NoteMemoryBackfillResult`（排队条数 + 跳过条数） |
| GET | `/api/writing` | `getWritingProjects` | — | `WritingSnapshot`（书架，含归档） |
| GET | `/api/writing/project?id=` | `getWritingProject` | 作品 id | `WritingProjectDetail`（项目 + 卷/章/场景/节拍） |
| POST | `/api/writing/project/create` | `createWritingProject` | `WritingProjectCreateInput` | `WritingProjectDetail`（自动建第一章/第一场） |
| POST | `/api/writing/project/update` | `updateWritingProject` | `WritingProjectUpdateInput` | `WritingProjectDetail` |
| POST | `/api/writing/project/archive` | `archiveWritingProject` | `{ id, archived }` | `WritingSnapshot` |
| POST | `/api/writing/project/delete` | `deleteWritingProject` | `{ id }` | `WritingSnapshot` |
| POST | `/api/writing/part/create` / `update` / `delete` | `createWritingPart` 等 | 见类型 | `WritingProjectDetail` |
| POST | `/api/writing/chapter/create` / `update` / `delete` | `createWritingChapter` 等 | 见类型 | `WritingProjectDetail` |
| POST | `/api/writing/scene/create` / `update` / `delete` | `createWritingScene` 等 | 见类型 | `WritingProjectDetail` |
| POST | `/api/writing/scene/save` | `saveWritingScene` | `{ id, contentMd }` | `WritingScene`（只回当前场景，供自动保存） |
| POST | `/api/writing/beat/create` / `update` / `delete` | `createWritingBeat` 等 | 见类型 | `WritingProjectDetail` |
| POST | `/api/writing/reorder` | `reorderWriting` | `{ projectId, entity, ids, parentId? }` | `WritingProjectDetail` |
| POST | `/api/writing/export` | `exportWritingProject` | `{ projectId, format, scope? }` | `WritingExportResult`（写入 `data/exports/writing/`） |
| POST | `/api/onboarding/reset` | `resetOnboarding` | — | `PublicSettings`（只把 `onboardingVersion` 设回 0） |
| GET | `/api/actions?limit=` | `getActions` | — | `ActionSnapshot`（行动账本） |
| POST | `/api/actions/confirm` | `confirmAction` | `{ id }` | `ActionConfirmResult`（确认后才执行） |
| POST | `/api/actions/cancel` | `cancelAction` | `{ id }` | `ActionSnapshot` |
| GET | `/api/proactive` | `getProactive` | — | `{ messages: ProactiveMessage[] }`（默认最近 20 条，`?limit=1..100`） |
| GET | `/api/events` | `onProactiveEvent` | — | SSE；`data: <ProactiveMessage>`，新主动消息实时推送 |
| GET | `/api/preferences` | `getPreferences` | — | `AppPreferences`（城市、天气开关、饭点） |
| POST | `/api/preferences` | `savePreferences` | `AppPreferences` | `AppPreferences` |
| POST | `/api/appearance` | `saveAppearance` | `{mode, accent}` | `ThemeSettings`（写 `preferences.theme`，保留城市/饭点） |
| GET | `/api/weather/search` | `searchPlaces` | `?q=城市` | `{ places: WeatherPlace[] }`（Open-Meteo 地理编码） |
| GET | `/api/weather` | `getWeather` | `?force=1` 可选 | `{ report: WeatherReport \| null }`（未设城市/关闭天气时为 null） |
| GET | `/api/debug/patches` | `listPatches` | — | `PersonaPatch[]`（新→旧） |
| POST | `/api/debug/propose` | `proposePatch` | `DebugProposeInput` | `PersonaPatchProposal` |
| POST | `/api/debug/preview` | `previewPatch` | `DebugPreviewInput` | `PreviewResult` |
| POST | `/api/debug/apply` | `applyPatch` | `DebugApplyInput` | `{ patch, settings, patches }` |
| POST | `/api/debug/revert` | `revertPatch` | `DebugRevertInput` | `{ settings, patches }` |
| POST | `/api/debug/activate` | `activatePatch` | `DebugRevertInput` | `{ settings, patches }` |

其余路径返回前端静态文件（`out/renderer`，找不到的路径回退到 `index.html`）。

## A3. 聊天 SSE

`POST /api/chat` 返回 `text/event-stream`，每条为 `data: <json>\n\n`：

```json
{ "type": "chunk", "text": "…" }
{ "type": "done" }
{ "type": "error", "error": "…" }
```

- 服务端事件不带 `requestId`，`webLab.ts` 在转成 `ChatEvent` 时补上。
- `/api/events` 是独立的主动消息 SSE：连接后先收到 `: connected`，再重放最后一条，之后每条 `data: <ProactiveMessage>`；主窗口和桌宠气泡都订阅同一条流。`kind` 当前有 `weather` / `meal` / `network` / `reminder` / `system` / `cycle`（经期提醒与关心）。
- 网络状态每 30 秒探测一次，连续 2 次失败才算断；只在断/恢复时写 `network` 主动消息；`networkNotify=false` 时不写。启动时的初始状态不播报。
- 时间/日期问题（“现在几点/今天几号/星期几/什么时间”）在 `/api/chat` 内本地直接答，不调用模型；避免模型从“第二天/熬夜”之类聊天内容推断时间。系统提示词末尾另有【时间校准】，重复真实时间并禁止附和“过了零点”。
- 定时消息也在 `/api/chat` 内处理，不是独立接口：服务端先解析用户这句话里的时间（相对/绝对，10 秒–7 天，最多 8 条待发；支持“明早8点”“周五下午3点”“下周二上午10点”），成功则写 `data/scheduled.json` 并直接走 SSE 确认，**不调用模型**；取消/查看命令整句锚定（“明天9点提醒我取消订票”是新建提醒，不是取消全部）；“每天/每周/每月”会明确说暂不支持，避免只响一次。到点由 sidecar 的 5 秒 tick 写入 `proactive`（`kind: reminder`），再走同一条 `/api/events` 气泡通道。识别不到明确时间时只问“几分钟后/几点”，不排消息。
- 桌宠气泡是独立的 `bubble` 窗口，不通过 HTTP 拉数据；Rust 的 `show_bubble` / `resize_bubble` / `hide_bubble` 命令由桌宠页调用，气泡页用 `bubble_state` 轮询新消息。主窗口可见时 `show_bubble` 直接收起气泡，主窗口获得焦点时也会收起，避免盖住页面。一行文字时气泡本体 54 高、文字居中；页面量自身内容后 `resize_bubble` 增高到最多 218，另加 2px 窗口余量防裁下边框；Rust 按新高度定位，可见底边离桌宠约 6px，离工作区边缘至少 12px。
- `/api/preferences` 的 `theme` 字段保存亮/暗+主色；`POST /api/appearance` 只改主题、不重置城市/饭点。安装版 sidecar 端口每次随机，因此主题不能只靠 localStorage；启动时 Rust 会把 `theme` 注入 `window.__PERSONA_THEME__`，首屏直接用保存的主题。
- 天气城市只由用户在设置里手动搜索选择；服务端不读 IP 或系统定位。未选城市时不请求天气。
- `/api/weather/search` 对“海南某城市”这种省份+地名会先拆出“某城市”搜索；单次失败自动重试一次；成功结果写入 `data/cache/places.json`，同一地名下次直接命中缓存。
- 预算：每次真实 DeepSeek 调用前检查今日估算费用；达到 `dailyBudgetCny` 时聊天返回 SSE `error`（“今天的模型预算已用完…”），调试/记忆/磨合接口返回 429；本地时间、天气、专注、日程、日历、设置不受影响。达到 80% 时写一条 `system` 主动消息，`budget_warn_log` 按本地日期去重，同一天只发一次（`GET /api/usage` 也会兜底检查，重启不重复）。用量写入 `usage_log`；流式接口没有 `usage` 时按文本估算并标记 `estimatedCalls`。
- 价格按 DeepSeek Flash 官方峰谷价估算（缓存命中 0.02/0.04、未命中 1/2、输出 4/8 元每百万 tokens）；峰时为北京时间工作日 9–12、14–18 点，法定节假日未单独扣除，可能差一档。
- 演示模式（`demoMode` 为真或未配置 Key）由本地关键词回复，不访问网络，也不计入用量。
- 否则调用 DeepSeek `chat/completions`（`deepseek-flash`，`stream: true`，`thinking: disabled`，`max_tokens: 1200`，`temperature: 0.7`）。
- 历史只取最近 20 条，过滤空消息、`proactive` 主动消息和以 `[错误]` 开头的消息；每条截断 4000 字。
- 取消：`POST /api/cancel` 或客户端断开连接，都会中止上游请求，随后发送 `done`。

## A4. 核心类型

```ts
type AddressPreference = 'you' | 'name' | 'nickname' | 'formal';
type Relationship = 'couple' | 'friend' | 'family' | 'mentor' | 'custom';
type UserGender = 'unspecified' | 'male' | 'female' | 'none';
type FamilyRole =
  | 'unspecified' | 'mother' | 'father'
  | 'elder_sister' | 'elder_brother'
  | 'younger_sister' | 'younger_brother'
  | 'daughter' | 'son' | 'custom';

interface LabSettings {
  aiName: string; aiNickname: string;
  userName: string; userNickname: string;
  userGender: UserGender;      // none = 无性别；unspecified = 没填
  nationality: string;         // 截断 40 字
  userNotes: string;           // 特殊注意事项，截断 500 字
  addressPreference: AddressPreference;
  relationship: Relationship;
  familyRole: FamilyRole;      // 仅 family 生效；与性别不匹配时回落 unspecified
  familyAddress: string;       // 自定义称呼，截断 12 字
  safeWord: string;
  demoMode: boolean;
  feedbackEnabled: boolean;    // 调试版本：显示“像/一般/不像”；关闭只隐藏入口
  memoryEnabled: boolean;      // 记忆总开关；关闭后不抽取/不检索/不注入
  memoryEpisodesEnabled: boolean; // 实验：把最近 ≤2 条 normal 情节注入聊天提示词；默认 false，且要求 memoryEnabled=true
  r18Enabled: boolean;         // R18 模式；默认 false，必须有 r18ConfirmedAt
  r18ConfirmedAt: string;      // 18+ 确认时间；空字符串表示未确认
  dailyBudgetCny: number;      // 每日模型预算（元）；0 = 不限制
  onboardingVersion: number;   // 0 = 未完成/被重置，需要首次引导；1 = 已完成；版本升级不会强制重看
  periodEnabled: boolean | null;        // null = 跟随性别默认（女开，其他关）；男性隐藏
  periodReminderEnabled: boolean | null; // null = 跟随性别默认
  periodCycleDays: number;              // 兜底周期 21–45，默认 28；历史够 3 次后改用中位数
  periodLengthDays: number;             // 兜底经期 1–10，默认 5
  periodLastStart: string;              // 旧字段：GET 时返回历史里的最近一次开始日；不驱动预测
  activePatchIds: string[];
}
interface PublicSettings extends LabSettings {
  hasApiKey: boolean;
  keySource: 'env' | 'memory' | 'none';
  onboardingForce?: boolean;   // 仅开发：PERSONA_ONBOARDING=force
}
interface UsageTotals {
  calls: number; estimatedCalls: number;
  inputTokens: number; outputTokens: number;
  cacheHitTokens: number; cacheMissTokens: number;
  costCny: number;
}
interface UsageSnapshot {
  today: UsageTotals; month: UsageTotals;
  budgetCny: number; remainingCny: number; serverNow: string;
}
// 运行时允许部分字段（缺省沿用当前值）；类型保持完整，避免前端表单到处可选。
interface SettingsSaveInput extends LabSettings { apiKey?: string }

interface ChatSendInput { requestId: string; text: string; history: ChatMessage[]; room?: string }
interface ChatHistorySaveInput { messages: ChatMessage[] }
interface ChatHistoryQuery {
  before?: string;             // 当前最早一条的 createdAt
  beforeId?: string;           // 同一毫秒内的稳定分页
  limit?: number;              // 1–100，默认 50
}
interface ChatHistoryResponse {
  messages: ChatMessage[];
  hasMore?: boolean;           // 归档里还有更早的
}
type ChatEvent =
  | { requestId: string; type: 'chunk'; text: string }
  | { requestId: string; type: 'done' }
  | { requestId: string; type: 'error'; error: string }
  | { requestId: string; type: 'tool_proposal'; actions: ActionRecord[] };

type ActionKind =
  | 'create_task' | 'complete_task' | 'reschedule_task' | 'delete_task'
  | 'create_calendar_event' | 'update_calendar_event' | 'delete_calendar_event'
  | 'save_memory' | 'update_cycle' | 'create_goal' | 'unknown';
type ActionStatus = 'proposed' | 'executing' | 'interrupted' | 'confirmed' | 'cancelled' | 'failed';
interface ActionRecord {
  id: string; kind: ActionKind; status: ActionStatus;
  preview: string;                      // 给用户看的预览
  payload: Record<string, unknown>;     // 规范化后的工具参数，只由服务端执行
  result: Record<string, unknown> | null;
  error: string;
  createdAt: string; updatedAt: string;
}
interface ActionSnapshot { actions: ActionRecord[]; serverNow: string }
interface ActionConfirmResult { action: ActionRecord; message: string }

interface PersonaPatchProposal { title: string; summary: string; rules: string[]; examples: string[] }
interface PersonaPatch extends PersonaPatchProposal {
  id: string; instruction: string; createdAt: string; active: boolean;
}

interface ProactiveMessage {
  id: string;
  kind: 'weather' | 'meal' | 'network' | 'reminder' | 'system' | 'cycle';
  text: string;
  createdAt: string;
}

type FeedbackSignal = 'like' | 'neutral' | 'dislike' | 'regenerate' | 'edit';

interface FeedbackInput {
  userText: string; reply: string; signal: FeedbackSignal;
  reasonTags?: string[]; userEdit?: string;
  alternativeReply?: string;
  preference?: 'original' | 'alternative' | 'neither';
}

interface FeedbackResult {
  moment?: LearningMoment;
  skipped?: boolean;            // 命中敏感内容粗筛，不落盘
  reason?: string;              // 目前是 'sensitive'
}

interface LearningMoment {
  id: string; createdAt: string;
  userText: string; reply: string;
  signal: FeedbackSignal; reasonTags: string[];
  userEdit?: string;
  alternativeReply?: string;                       // 二选一的另一版
  preference?: 'original' | 'alternative' | 'neither';
}

interface CompareReplyInput {
  userText: string; reply: string; history: ChatMessage[];
}
interface CompareReplyResult {
  alternative?: string;
  skipped?: boolean; reason?: string; demo?: boolean;
}

type ExperienceZone = 'golden' | 'warning' | 'preference';
type ExperienceStage = 'checkin' | 'comfort' | 'plan' | 'repair' | 'playful' | 'closing';
type ExperienceStatus = 'candidate' | 'active' | 'retired';

interface LearningExperience {
  id: string; text: string;
  zone: ExperienceZone; stage: ExperienceStage;
  trigger: string; evidence: number; win: number; harm: number;
  status: ExperienceStatus;
  source: 'user' | 'judge';
  provenance: string[];
  createdAt: string; updatedAt: string;
}

interface LearningSnapshot {
  experiences: LearningExperience[];
  momentsCount: number;
  activeCount: number;
}

interface ExperienceUpdateInput {
  id: string;
  action: 'activate' | 'retire' | 'delete' | 'edit';
  text?: string;
}

type MemoryLayer = 'core' | 'episodic' | 'semantic' | 'sensitive';
type MemoryKind = 'relationship' | 'preference' | 'fact' | 'habit' | 'boundary' | 'goal';
type MemoryStatus = 'active' | 'candidate' | 'archived';
type MemoryVisibility = 'visible' | 'hidden';
type MemorySensitivity = 'normal' | 'sensitive' | 'private';
type MemorySpeaker = 'user' | 'ai' | 'both';           // 谁说的（默认 user）
type MemoryClaim = 'fact' | 'commitment' | 'stance' | 'exchange'; // 性质（默认 fact）

interface MemoryCard {
  id: string;
  namespace: string;          // global/core | global/profile | global/ai | rooms/focus | private/counseling
  module: string;             // focus / language / chat ...
  room: string;               // language:en ...
  sharePolicy: 'global' | 'room' | 'private';
  role?: string;              // 游戏角色
  origin?: string;            // 模块事件/来源 id
  schemaVersion: number;
  layer: MemoryLayer; kind: MemoryKind; text: string;
  subject: 'user' | 'third_party' | 'shared';
  speaker: MemorySpeaker; claim: MemoryClaim;
  tags: string[]; context: string; confidence: number;
  sourceRefs: string[];
  visibility: MemoryVisibility; sensitivity: MemorySensitivity;
  r18: boolean; status: MemoryStatus;
  createdAt: string; updatedAt: string;
}

interface MemoryContextInput {
  module: string;
  query: string;
  room?: string;
}

interface MemoryEpisodeView {
  id: string; title: string; summary: string;
  summaryKind: 'raw' | 'model';
  room: string; startedAt: string; endedAt: string;
  tags: string[]; sensitivity: MemorySensitivity;
  status: 'active' | 'archived'; sourceRefs: string[];
}

interface MemoryContextPack {
  globalCore: string[];
  globalProfile: string[];
  roomMemory: string[];
  episodes: string[];       // L1 情节短行；model 为 `[纪要 MM-DD HH:mm | room] 用户：…；他：…`，raw 为 `[情节 | 起–止 | room]`；默认只含 normal，尚未注入聊天提示词
  crossRoomBrief: string[];
  moduleState: string;
  totalBudget: number;
}

interface MemoryEvent {
  id: string; module: string; kind: string; namespace: string;
  occurredAt: string; payload: unknown;
  status: 'pending' | 'done' | 'failed' | 'dead';
  attempts: number; lastError?: string; createdAt: string;
}

interface MemorySnapshot {
  cards: MemoryCard[];
  inboxCount: number;
  activeCount: number;
  lastExtractAt?: string;
}

interface MemoryExtractInput {
  messages?: ChatMessage[];
  instruction?: string;
}

interface MemoryExtractResult {
  added: number;
  cards: MemoryCard[];
  message: string;
  episodeId?: string;   // L1 情节写入成功时存在（model 纪要或 raw 回退）
}

interface MemoryUpdateInput {
  id: string;
  action: 'approve' | 'reject' | 'archive' | 'delete' | 'edit';
  text?: string;
  visibility?: MemoryVisibility;
  sensitivity?: MemorySensitivity;
}

type FocusKind = 'countup' | 'countdown';
type FocusSessionStatus = 'running' | 'paused' | 'completed' | 'abandoned';

interface FocusSession {
  id: string;
  kind: FocusKind;
  plannedSec: number;          // 倒计时目标；正计时为 0
  accumulatedSec: number;      // 不含当前运行段
  runningSince: string | null;
  elapsedSec: number;          // 服务端算好的总秒数
  startedAt: string;
  endedAt: string | null;
  status: FocusSessionStatus;
  taskId?: string;
  taskTitle?: string;
  interruptions: number;
  note: string;
  createdAt: string;
  updatedAt: string;
}

interface FocusStats {
  todaySec: number; weekSec: number;
  todaySessions: number; weekSessions: number;
  streakDays: number; totalSessions: number;
}

/** 专注按任务汇总；没有绑定任务的会话归到“自由专注”。 */
interface FocusTaskStat {
  title: string;
  todaySec: number;
  weekSec: number;
  sessions: number;
}

interface FocusSnapshot {
  active: FocusSession | null;
  recent: FocusSession[];
  stats: FocusStats;
  taskStats: FocusTaskStat[]; // 本周有完成记录的任务，按 weekSec 倒序，最多 8 个
  serverNow: string;           // 前端用它计算运行中的 elapsed
}

interface FocusStartInput {
  kind: FocusKind;
  plannedSec?: number;         // 倒计时 10 秒–4 小时
  taskId?: string;             // 必须是 open 任务
  taskTitle?: string;          // 没有日程任务时的标签（常用任务），最多 40 字
}
interface FocusFinishInput { abandon?: boolean; note?: string }
interface FocusFinishResult { state: FocusSnapshot; finished: FocusSession | null }

type TaskStatus = 'open' | 'done' | 'cancelled';
type TaskPriority = 0 | 1 | 2 | 3;
type TaskConditionType = 'manual' | 'focus_minutes';

interface ScheduleTask {
  id: string; title: string; notes: string;
  dueAt: string | null; durationMin: number;
  priority: TaskPriority; tags: string[];
  status: TaskStatus;
  conditionType: TaskConditionType;
  conditionTarget: number;
  conditionFocusTitle: string; // 空=任意专注
  remind: boolean; remindedAt: string | null;
  source: 'manual' | 'import' | 'chat';
  createdAt: string; updatedAt: string; completedAt: string | null;
}
interface ScheduleSnapshot { tasks: ScheduleTask[]; serverNow: string }
interface TaskCreateInput {
  title: string; notes?: string; dueAt?: string | null;
  durationMin?: number; priority?: TaskPriority;
  tags?: string[]; remind?: boolean;
  conditionType?: TaskConditionType;
  conditionTarget?: number;
  conditionFocusTitle?: string;
}
interface TaskUpdateInput extends Partial<TaskCreateInput> {
  id: string; status?: TaskStatus;
}

// 条件任务：status=done 前服务端会检查 condition 是否满足；
// focus_minutes 只统计当天完成的工作段，conditionFocusTitle 精确匹配专注任务名。

type CalendarStatus = 'planned' | 'done' | 'cancelled';
type CalendarRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';

interface CalendarCategory {
  id: string; label: string; color: string; sort: number;
}

interface CalendarEvent {
  id: string; masterId: string;
  title: string; notes: string;
  startAt: string; endAt: string;         // 定时 ISO；全天 YYYY-MM-DD
  occurrenceStart: string; occurrenceEnd: string;
  allDay: boolean; category: string;
  status: CalendarStatus; important: boolean;
  recurrence: CalendarRecurrence; rrule: string | null;  // 旧字段，不参与展开
  recurrenceUntil: string | null;
  remindStart: boolean; remindBefore: number;
  source: 'manual' | 'task' | 'cycle'; taskId?: string;
  isException?: boolean;                // 单次例外（只影响这一次）
  createdAt: string; updatedAt: string;
}

interface CalendarSnapshot {
  events: CalendarEvent[]; categories: CalendarCategory[];
  start: string; end: string; serverNow: string;
}

interface CalendarEventInput {
  title: string; notes?: string;
  startAt: string; endAt: string; allDay?: boolean;
  category?: string; important?: boolean;
  recurrence?: CalendarRecurrence; recurrenceUntil?: string | null;
  remindStart?: boolean; remindBefore?: number;
}

interface CalendarEventUpdateInput extends Partial<CalendarEventInput> {
  id: string; status?: CalendarStatus;
  scope?: 'occurrence' | 'following' | 'all';   // 默认 all
  occurrenceStart?: string;                     // occurrence/following 必填：原始 occurrence 键
}
interface CalendarEventDeleteInput {
  id: string;
  scope?: 'occurrence' | 'following' | 'all';
  occurrenceStart?: string;
}

// 经期历史：一次经期一条记录；开始日必填，结束日可后补。
interface CyclePeriod {
  id: string;
  startDate: string;                    // YYYY-MM-DD
  endDate: string;                      // 经期最后一天（含当天）；空字符串 = 未记录
  note: string;                         // 截断 200 字
  source: 'manual' | 'legacy';          // legacy = 从旧版 periodLastStart 迁移
  createdAt: string; updatedAt: string;
}
interface CyclePeriodInput { startDate: string; endDate?: string; note?: string }
interface CyclePeriodUpdateInput {
  id: string; startDate?: string;
  endDate?: string | null;              // null / 空字符串 = 清空结束日
  note?: string;
}
interface CycleState {
  visible: boolean; enabled: boolean; reminders: boolean;
  cycleDays: number; periodDays: number;        // 兜底值
  today: string;
  lastStart: string | null; nextStart: string | null;
  daysUntilNext: number | null;
  currentDay: number | null;                    // 今天经期第几天；不在经期 null
  predictedStarts: string[];                    // 从 nextStart 起 12 个
  medianCycleDays: number; medianPeriodDays: number;
  cycleSampleCount: number;                     // 有效周期间隔样本数
  predictionSource: 'history' | 'settings';     // 不足 3 次记录时为 settings
}
interface CycleSnapshot {
  periods: CyclePeriod[];               // 按开始日倒序（最新在前）
  state: CycleState;
  serverNow: string;
}

// 随记：文本是唯一内容；visible 决定 AI 能否在相关时读到。
interface Note {
  id: string;
  text: string;                         // 1–4000 字；保留换行
  visible: boolean;                     // true = 被 AI 看见；false = 只存在本机
  sensitive: boolean;                   // 自动识别；即使可见也不主动提
  createdAt: string; updatedAt: string;
}
interface NoteCreateInput { text: string; visible?: boolean }   // 新建默认 visible=true
interface NoteUpdateInput { id: string; text?: string; visible?: boolean }
interface NoteSnapshot {
  notes: Note[];                        // 按创建时间倒序
  visibleCount: number;
  serverNow: string;
}
```

其余类型（`ChatMessage`、`PreviewSample`、`PreviewResult`、`Debug*Input`）见 `src/shared/types.ts`。

## A5. 调试接口的行为

- `propose`：DeepSeek JSON 模式（`max_tokens: 900`，`temperature: 0.4`）；服务端清洗，`rules` 至多 6 条、`examples` 至多 4 条；没有规则时报错。演示模式返回固定的演示提案。
- `preview`：`samples` 至多取 4 条；每条各生成“当前”和“套用提案后”两份回复；不写盘。
- `apply`：写 `config/persona-patches/<uuid>.json`（`rules` 至多 12 条、`examples` 至多 6 条），并加入 `activePatchIds`。
- `revert`：仅从 `activePatchIds` 移除，patch 文件保留。
- `activate`：把已停用 patch 的 id 加回 `activePatchIds`；文件不存在则忽略，不报错。与 `revert` 对称，用于“停用后反悔”。
- 设置文件 `config/web-settings.json` 不含 API Key。

## A6. 用户资料字段

- `userGender`：`unspecified`（不填）/ `male` / `female` / `none`（无性别）；未知值回落为 `unspecified`。
- `nationality`：自由文本，服务端截断 40 字；`userNotes`（特殊注意事项）截断 500 字。
- 保存：`POST /api/settings` 提交 `SettingsSaveInput`，缺省字段沿用当前值（包括 `demoMode`）；`relationship`/`addressPreference` 走白名单，非法值回落默认；只写 `config/web-settings.json`，不含 Key。读取失败时不要提交部分字段，否则会以默认值覆盖。
- 生效：系统提示词每轮重建，保存后下一轮聊天立即生效；对话里临时改的说法只在本轮会话内生效，**不会自动写回设置**（P0.5 没有工具调用）。
- 兼容：旧设置文件缺少这些字段时补默认值；JSON 带 UTF-8 BOM 也能正常读取。
- 家人称呼：`familyRole` 只在 `relationship === 'family'` 时生效。`female` 接受妈妈/姐姐/妹妹/女儿，`male` 接受爸爸/哥哥/弟弟/儿子，`none` / `unspecified` 接受全部，另有 `custom` + `familyAddress`；与性别不匹配的值在 `loadSettings` / `saveSettings` 时回落为 `unspecified`。

## A7. 学习 / 磨合接口（Phase 0）

- `POST /api/feedback`：写 `learning/moments.jsonl`。只接受 `userText` + `reply` + `signal`；`reasonTags` 最多 6 个，`userEdit` 可选；二选一时带 `alternativeReply` + `preference`。心理咨询/危机/性内容用关键词粗筛，命中返回 `{ skipped: true, reason: 'sensitive' }`，不落盘。第三人隐私/“不被看见”过滤尚未实现。
- `POST /api/learning/compare`：给“不像”生成一条候选回复。同一上下文重写（带当前生效经验，temperature 0.9），不写盘；敏感内容返回 `skipped`；演示模式返回 `demoReply` 并带 `demo: true`。
- `GET /api/learning`：返回 `LearningSnapshot`（经验列表、学习时刻数、生效数）。
- `POST /api/learning/consolidate`：需要真实 Key；至少 3 条学习时刻，且必须有对比（非全 `like`）；调用 DeepSeek JSON 模式，产 0–3 条候选经验（≤60 字、带 zone/stage/trigger/provenance），写入 `learning/experiences.json` 的 `candidate`。**不会自动生效。**
- `POST /api/learning/update`：`activate` / `retire` / `delete` / `edit`。同时生效最多 8 条；`edit` 只改文本，不改变状态。
- 注入：`buildSystemPrompt` 末尾追加 `【磨合经验（只在相关时用）】`，只取生效经验最近 5 条；不注入候选/停用。
- 存储：开发版在仓库根 `learning/`；发布版在 `data/learning/`；都在 `.gitignore` 中。学习时刻默认 90 天清理（启动/每天第一次写入时 prune）。
- 成本：一次整理约几十条时刻 + 1 次 JSON 调用；按 Flash 价约几分钱，具体以账单为准。

## A8. 聊天记录（本地持久化）

- `GET /api/chat/history` → `{ messages: ChatMessage[], hasMore: boolean }`（当前窗口）；`GET /api/chat/history?before=<ISO>&beforeId=<id>&limit=50` → 归档里紧邻游标之前的一页（升序，1–100，默认 50，`hasMore` 表示前面还有）。
- `POST /api/chat/history` 接收完整消息列表：服务端先和现有窗口按 id 合并、按保留上限（100/200/500，默认 200）截断，超出的按月份追加到 `chat-archive/YYYY-MM.jsonl` 后返回 `{ ok, count }`。窗口上限改大不会自动把归档搬回，仍走“加载更早”。
- 只存 `user` / `assistant`、非 `proactive`、非 `[错误]` 开头的消息；`createdAt` 统一成 ISO 升序，超长内容截断 8000 字。归档按 id 去重，只追加不覆盖；第一次归档前把原 `chat.json` 备份到 `backups/chat-before-archive-*.json`。
- 模型上下文只取最近 20 条（`toHistory().slice(-20)`），所以窗口条数不是全部发给模型；主动消息另存 `proactive.json`。
- 文件：开发版仓库根 `chat.json` + `chat-archive/`，发布版 `data/` 下同名目录，均已 `.gitignore`；不是长期记忆，只是“刷新后还在”。
- 主动消息仍存 `proactive.json`；前端加载时把两者按 `createdAt` 合并排序，避免“网断了/网恢复了”倒序。
- 前端在流式结束后 250ms 防抖保存；保存失败不影响当前聊天。聊天页有“加载更早”时用上面的分页参数取归档，并保持滚动位置。
- `POST /api/chat/history/clear` 只清当前窗口，不动记忆/任务/日历；归档文件保留，但 `chat-archive/meta.json` 写入 `clearedAt`，之后分页和导出都过滤清空前的消息。UI 清空后刷新页面。

### A8.1 备份 / 导出

- `POST /api/backup`：先 checkpoint SQLite WAL，再把 `config/`、`memory/`、`learning/`、`chat-archive/`、`hainan/`、`persona.md`、`chat.json`、`proactive.json`、`scheduled.json`、`ielts-wrong.json`、`memory.sqlite*` 复制到 `data/backups/manual-<时间戳>/`；**不含 `.env`/Key、logs、旧备份、cache、exports**。返回 `{ path, createdAt, files }`。
- `GET /api/backups`：列 `data/backups/` 下的 `manual-*` 与 `auto-*`，返回 `{ backups: [{ name, kind, createdAt, bytes }] }`。
- `POST /api/backup/restore`：只做参数校验并写 `data/restore-pending.json`，返回 `restartRequired: true`；下次 sidecar/应用启动、数据库打开之前，`server/backup.ts` 把当前条目移到 `data/backups/pre-restore-<时间>/`，再复制备份内容，成功后删除请求标记。
- **自动备份**：启动时和每 10 分钟检查一次，每天最多一份 `auto-YYYY-MM-DD`，只保留最近 7 天；自动备份只带状态（config/memory/learning/chat-archive/chat/sqlite/ielts-wrong），**不带 52MB 的 `hainan/`**（手动备份才带）。
- `GET /api/export`：把设置（无 Key）、偏好、聊天窗口与归档（`chat` + `chatArchive`）、主动消息、记忆卡片、任务、日历（前后 10 年）、经期历史（`cycle`）、随记（`notes`）、英语设置与词卡（`language`）、行动账本（`actions`）、磨合、用量写成 `data/exports/persona-export-<时间戳>.json`（`version=5`）；返回 `{ path, createdAt, bytes }`。
- `POST /api/open-data`：Windows `explorer.exe`，Linux `xdg-open`，macOS `open`；返回 `{ ok: true }`。
- `POST /api/open-path`（2.157）：body `{ path }`，只允许 `DATA_DIR` 内的路径（目录外 400「只能打开数据目录里的路径」，不存在 400「路径不存在」）；Windows 文件用 `explorer /select,` 定位，目录直接打开；返回 `{ ok: true, path: 规范化后的绝对路径 }`。给写作导出结果、备份目录用。
- 备份/导出都是本地文件，不经过网络；恢复必须在重启前登记，避免运行中半覆盖 SQLite。

## A9. 记忆接口（M0 + M1 内核）

- 真相源：`memory/cards/<id>.md`（一条记忆一张卡，frontmatter + 正文）；索引：`memory.sqlite`（`node:sqlite` + FTS5）。开发版在仓库根，发布版在 `data/`；`.gitignore` 覆盖 `memory/` 和 `*.sqlite`。
- 中文检索：应用层把中文切成“单字 + 相邻 bigram”，写入 `memory_fts.tokens`；查询用 bigram `AND` + `bm25()`。`unicode61` 直接查中文不命中，`trigram` 只支持 3 字以上，所以不要裸用。
- `GET /api/memory`：返回 `MemorySnapshot`（卡片、收件箱数、生效数、上次抽取时间）；2026-11-29 起新卡默认 active，`inboxCount` 通常为 0。
- `POST /api/memory/extract`：需要真实 Key；body 可带 `messages`（服务端会与 `chat.json` 按 id 合并）、`instruction`（用户明确“记住…”）或 `force`（手动整理）。**自动整理按对话段落**（2026-11-17）：一段安静满 120 分钟才处理；`memory_meta.extractCursorAt` 记已整理到的最后一条消息时间，服务端从游标之后取未整理的段、按 12 条切块、块与块首尾相接（最多 3 块/次）；第一次升级只把游标设到最新一条。`force` 只整理当前窗口最后 12 条、不推进游标。抽取 0–5 条：normal 且高置信自动 `active`；core/sensitive/r18/推断/低置信进 `candidate`。R18 关闭时不抽取性内容。每个窗口同时落一条 L1 情节：优先调 `deepseek-flash`（jsonMode、max_tokens 800）产出 `points[{speaker,text,refs}] + open`，本地校验“每条 user 与 assistant 消息都被至少一条 point 覆盖”，不达标带缺失 id 重试一次，仍失败/无 Key/预算不足/调用异常回退 `captureEpisodeFromMessages()`（只取用户原话拼接）。落库 `memory_episodes.summary_kind='model'|'raw'` + `digest_json`；返回可选 `episodeId`；L1 写入失败不影响卡片整理。
- `POST /api/memory/update`：`approve` / `reject` / `archive` / `delete` / `edit`；`edit` 改正文，`visibility` / `sensitivity` 可一起改。
- `GET /api/memory/episodes?limit=30`：L1 情节列表（默认只返回 active，`includeArchived=1` 连归档一起），字段见 `MemoryEpisodeView`（标题/摘要/`summaryKind`/房间/起止/tags/敏感/状态/来源 id）。
- `GET /api/memory/episodes/:id/messages`：按 `sourceRefs` 从 `chat.json` + 归档里取回原文（按时间排序，最多 120 条），用于“展开原文”；找不到的 id 静默跳过。
- `POST /api/memory/episodes/:id/delete`：只删 `memory_episodes` 里这一行；聊天原文仍在 `chat.json`/归档。不存在返回 404。
- `POST /api/memory/episodes/:id/status`：`{ status: 'active'|'archived' }`；归档后不进提示词/contextPack，可恢复；不存在 404。
- `GET /api/memory/rooms`：按 `rooms/*` 分组 active/visible/normal 卡，返回 `{ rooms: MemoryRoomOverview[] }`；`summary` 来自 `config/memory-summaries.json`，卡片条数/更新时间变化时 `stale=true`。
- `POST /api/memory/rooms/summarize { room }`：需要真实 Key/非演示/未超预算；把该房间最多 20 条记忆送模型，生成 ≤160 字摘要并缓存；无 Key/演示/预算不足返回 400。敏感/隐藏/私密卡不进摘要。
- `GET /api/memory/duplicates?threshold=0.55`：只读查重候选，同一 `speaker+claim` 下按去标点字符 bigram Jaccard 计算，返回 `{ pairs: MemoryDuplicatePair[] }`（含 score 与两张卡）；不自动合并/归档（D141）。忽略列表由前端存在 `localStorage`。
- `POST /api/memory/rebuild`：按 Markdown 重建 SQLite/FTS；用户手改卡片后点“重新索引”。
- 注入：`buildSystemPrompt` 末尾追加 `【记忆（只在相关时用）】`；core 每轮精简，其他按 FTS5 + 标签取 3–6 条；`sensitive`/`r18`/`archived`/`hidden` 不进普通；2026-11-29 起 `candidate` 写入也会直接变 `active`（旧 candidate 启动时自动收下，见 A45）检索。
- 自动抽取：前端每 8 条普通消息触发一次；失败静默，不打断聊天。
- R18：`r18Enabled` 默认 false；必须有 `r18ConfirmedAt` 才生效；关闭时不生成、不主动提、不写性记忆、不检索；性记忆 `sensitivity=sensitive` + `r18=true`，不进普通检索。
- R18 写入过滤（2026-10-30 修）：关闭时 `/api/memory/extract` 先剔除含露骨性内容的最近消息，再交给整理模型；`parseMemoryExtraction` 用 `looksSexual()` 再兜底，避免模型把性内容标成 `r18=false` 混进来。非露骨亲密（亲吻/拥抱/腰/呼吸）用 `looksIntimate()` 强制 `sensitive`，但不标 R18。`sensitive/private/r18` 卡片一律 `sharePolicy=private`。
- **M1 命名空间**：卡片多 `namespace/module/room/sharePolicy/role/origin/schemaVersion`；M0 卡片迁移为 `global/core|profile|sensitive`、`module=chat`、`room=chat`、`share=global`。`contextPack` 默认只取 `global/core` + `global/profile` + 本房间，再拼 24h 的 focus/task/review 简报；咨询/private、游戏 role、sensitive/r18 不进普通上下文。
- **M1 outbox**：模块写自己的状态 + `memory_events` 同事务；worker 每 2 秒消费，失败重试 3 次进 dead letter，事件保留 90 天。
- **M1 契约**：模块只通过 `MemoryClient` 的 `ingest/remember/query/contextPack` 访问记忆层，不直接写 `memory/` 或 `memory.sqlite`；manifest 定义 namespace/events/read-scope/budget/privacy/probes。当前 demo 模块 `rooms/demo`，`POST /api/memory/demo` 验证 outbox → 卡片；`POST /api/memory/context` 返回 `MemoryContextPack`，其中 `episodes` 是 L1 最近 ≤3 条 normal 情节短行（sensitive/private 默认排除），目前只返回、不注入聊天提示词。
- 模块状态注入：每轮聊天把 `calendarStore.summaryLines()` + `scheduleStore.summaryLines()` + `focusStore.summaryLines()` 拼进系统提示词的【今天的状态（只作背景）】；专注摘要会带“本周按任务：学习 90 分钟…”（最多 3 个）。这些不是记忆卡片，不受 `memoryEnabled` 开关影响。任务/日程标题会截断/压平空白，作为本地数据注入，不是外部网页内容。

## A10. 专注与日程接口

- 存储：`focus_sessions`、`tasks` 和 `memory_events` 都在 `memory.sqlite`；模块状态 + 事件用同一连接、同一事务写，模块不直接写 `memory/cards/`。
- 专注：
  - `POST /api/focus/start`：`kind=countdown` 时 `plannedSec` 夹到 10 秒–4 小时，`countup` 时忽略；已有 running/paused 会话返回 400；`taskId` 必须指向 open 任务，服务端会把任务标题快照进会话。没有对应日程任务时可传 `taskTitle`（专注页内置的常用任务），服务端去控制字符/压平空白后最多保留 40 字，只作为会话标签写进 `task_title`，不会创建或完成 `tasks`；同时传 `taskId` 时以任务标题为准。
  - **按待办归属（2.213 / 2.215）**：可传 `planItemId`，指向今天一条 `open` 的今日待办，类型只收 `focus_minutes` 或 `manual`（外语类不收）；服务端写 `focus_sessions.plan_item_id`，并用待办标题作会话标题（优先任务标题）。这条待办已放进日程（`task_id`）且没显式传 `taskId` 时，会自动把这段专注也绑到那条任务；已完成 / 外语类 / 不存在的 id 一律 400。手动待办不参与 `byItem` 自动判定；专注页在会话 ≥60 秒结束后直接调 `/api/plan/item/complete` 勾掉（<60 秒只记时间）。`GET /api/focus` 的每个 session 带 `planItemId`；`GET /api/plan/today` 的 `progress.byItem[planItemId]` 是这条待办实际归属的分钟数（只对 `focus_minutes` 生效），`progress.focusMinutes` 仍是当天总专注。
  - 番茄钟（`kind=pomodoro`）：`pomodoro { workSec, shortBreakSec, longBreakSec, rounds }` 会夹到工作 1–120 分钟、短休 1–30、长休 5–60、轮数 2–8，并快照进每个阶段行（`cycle_id` / `phase` / `round_index` / `pomodoro` 四列，旧库启动时自动补列）。工作→短休→工作自动流转，每 `rounds` 轮工作后长休，然后开始新一轮。`GET /api/focus` 的 `pomodoro` 返回当前阶段、轮次和已完成工作段数；**统计/最近记录/记忆只算 `phase=work`**，休息段只落库。
  - 自动流转由 5 秒 tick 推进；下一阶段从上一阶段的计划结束时间开始（不因 tick 晚几秒漂移）。迟到超过 30 秒（电脑睡眠、应用被关掉）只收尾当前段并停止循环，写一条 `system` 主动消息，不补算缺失时间。
  - `POST /api/focus/skip`：番茄钟专用，当前阶段记 `abandoned`（不计完成、不写记忆），立刻进入下一阶段；普通专注调用返回 400。
  - `POST /api/focus/pause`：把当前运行段折进 `accumulatedSec`，`interruptions+1`，状态变 `paused`。
  - `POST /api/focus/resume`：重新写 `runningSince`；elapsed 仍按绝对时间算。
  - `POST /api/focus/finish`：`abandon=true` 记 `abandoned`，否则 `completed`；倒计时记录时长夹到 `plannedSec`，超过计划 5 分钟自动记 `abandoned`（关机一夜不会再记成 1440 分钟）；工作段 elapsed ≥ 60 秒会写 `focus.completed` 事件（不足 10 分钟只记事件，不生成卡片）。倒计时到点（含暂停在 00:00）由 5 秒 tick 自动结算，并写一条 `system` 主动消息；番茄钟的到点/阶段切换由 tick 统一发一条，避免重复气泡。
  - `GET /api/focus`：返回 active、最近 8 条（只含工作段）、今日/本周统计（只算工作段）、连续天数、累计段数、`taskStats`（本周按任务/自由专注汇总，含今日时长与段数）、进行中的番茄状态 `pomodoro`；`elapsedSec` 已含当前运行段。桌宠页每秒轮询此接口（允许 Origin），据此显示/隐藏专注计时气泡。
- 日程：
  - `POST /api/schedule/create`：标题必填，截断 120 字；`dueAt` 接受 ISO/可解析时间，空值表示没定时间；`durationMin` 0–1440；`priority` 0–3；`remind` 默认开。
  - `POST /api/schedule/update`：部分字段更新；`status` 变 `done` 时写 `completedAt` 和 `task.completed` 事件，重复完成不重复写；到期时间/提醒开关变化会重置 `remindedAt`，重新打开任务也会重置。
  - `POST /api/schedule/delete`：直接删任务，不删已经生成的记忆卡片。
  - `GET /api/schedule`：返回最多 500 条，open 在前、按到期时间升序；`serverNow` 供前端计算逾期。
  - 提醒：15 秒 tick 取最近 30 分钟内到点、`remind=1`、未提醒的 open 任务，最多 3 条，写 `reminder` 主动消息；更早的静默标记，避免启动刷屏。
- 记忆事件：`focus.completed`、`task.completed` 由 `server/memory-worker.ts` 做确定性摘要，生成 `rooms/focus` / `rooms/schedule` 记忆卡（默认 active）；`contextPack.moduleState` 返回当天专注/待办摘要。
- 聊天提示词：`buildSystemPrompt` 的【今天的状态（只作背景）】只读展示；AI 可以通过确认卡建任务/日程/记忆，也可以完成/改期已有任务、修改单次日程，但不会自动执行（见 A11.4），确认前不能说“已经帮你安排了”。

## A10.1 每日计划接口（2026-11-29，2.199 起按真实容量 + 阶段）

- 存储：`plan_goals`、`plan_stages`、`plan_days`、`plan_items` 在 `memory.sqlite`；`plan_items` 有 `condition_type`（focus_minutes / language_reviews / language_new / manual）、`condition_target`、`condition_deck`、`condition_group`、`stage_id`、`status`（open/done/skipped/rolled）、`completion_source`、`rollover_count`、`order_index`。
- 真实容量：`PlanToday.capacity` 由 `LanguageStore.planCapacity()` + 当天专注/近 7 天计划统计组成；每个在学词表给 `learned/due/newCount/todayReviewed/todayNew/todayDue/todayNewPlanned/reviewRoom/newRoom`，以及**按组**的 `newGroupNo/newGroupLabel/newGroupTotal/newGroupRemaining` 和 `reviewGroups[{number,label,total,learned,due,todayReviewed}]`。`newRoom = newGroupRemaining`：一组不拆，今天要背就背整组；已有没学完的组会先整组续完，剩余预算才开整组新组（每组=dailyNew）。
- `GET /api/plan/today` → `PlanToday`：今日计划 + 目标 + `stages` + `capacity` + `progress {focusMinutes, languageReviews, languageNew, byDeck}` + `archive`（过去 7 天不含今天的 `done/skipped/rolled`，只读，最多 50 条）；读取时先 `advanceStages`（过期阶段标 done）、把上一份未完成计划顺延到今天（最多 3 次，之后 `rolled`），再按当天专注/外语统计自动完成满足条件的项。外语复习条目只按自己的 `condition_deck + condition_group` 判定；旧条目没绑组才退回跨词表总数。
- `GET /api/plan/history?from=&to=`（2.212）：只读跨天记录，返回 `PlanItem[]`（含 `open`），按日期倒序、当天按 `order_index`；`from/to` 必须是 `YYYY-MM-DD`，`from ≤ to`、`to ≤ 今天`、跨度 ≤ 180 天，最多 500 条，否则 400。不移动/不改状态；更早的数据仍在库。
- `POST /api/plan/generate`：需要真实 Key、非演示、未超预算、至少一个 active 目标；提示词带真实容量（含每组的总张数/已学/到期/今天已复习）、当前阶段、近 7 天完成/顺延、今天的日程/待办；模型输出 3–5 条草稿 + 可选的 2–4 个阶段建议，**只返回不写库**。服务端按容量硬校验：外语没写词表、新词 target 不等于整组剩余、复习不是“已学完的整组”或 target 不等于组总张数、专注超过可用分钟、目标当前没有进行中阶段、标题数字大于/小于条件 → 剔除并返回 `warnings`；全部不成立直接 400。无 Key/演示/预算不足也直接 400。
- `POST /api/plan/confirm`：按**最新**容量再校验一次（`dropped>0` 直接 400，不静默保存），然后同事务写入阶段建议与当天条目、写 `plan.generated`；草稿里的阶段建议可以在 UI 里改标题/重点/起止日或移除，服务端会重新校验日期与重叠。同一天再次确认**只替换 `status='open'` 的条目**，`done/skipped/rolled` 保留为当天归档。2.214 起，新草稿里与今天**已完成**条目同名的会被丢掉（避免“已完成 + 未完成”两条同名）；如果全部同名直接 400“已经完成过了”，不清空当天未完成。
- `POST /api/plan/stage/create|update|delete|status`：阶段 CRUD；一个目标最多 6 个阶段，同一目标日期不能重叠；`status` 只有 active/done。阶段日期过了会在下次读取时自动标 done 并写 `plan.stage` 事件。**阶段是持久数据**：`/api/plan/confirm` 只替换当天 `plan_items`，从不删/改 `plan_stages`；有 active 阶段的目标再收到阶段建议会忽略；标 done 的阶段仍全量返回、可继续编辑/删除。
- `POST /api/plan/goal/stages/generate {goalId}`：用模型给单个目标拆 2–4 个阶段（从今天开始、日期不重叠、不超过一年），**只返回草稿** `{ goalId, stages, warnings }`，不写库；无 Key/演示/预算不足 400。目标已有阶段但全部 done 时（2.212）也允许接着分：提示词和校验起点改成 `max(今天, 最后一个阶段结束日 + 1)`，早于这个日期的建议会被拦下并写进 `warnings`。
- `POST /api/plan/goal/stages/confirm {goalId, stages}`：服务端用 `normalizeStageDrafts` 再校验后一次性写入；已有 active 阶段会拒绝覆盖，最多 6 个；写 `plan.stage` 事件。
- `POST /api/plan/item/schedule`：把计划项放进日程；建 `dueAt=当天 20:00` 的任务（时长=专注目标或 25 分钟，tag=plan），回写 `plan_items.task_id`；重复调用幂等。
- `POST /api/plan/item/complete|skip`：手动完成/跳过；自动完成只由 GET 的 evaluate 触发（`completion_source=auto`）。只有 `manual` 条件的条目在 UI 显示“完成”按钮，避免绕过专注/外语条件。**专注类条目（2.213）只按 `focus_sessions.plan_item_id`（没有则按已放进日程的 `task_id`）归属的分钟数判定**，不再拿当天总专注顶；没归属的会话只计入 `progress.focusMinutes`。
- `POST /api/plan/goal/create|status`：手动建目标/改 active-done-paused；AI 侧走 `create_goal` 确认卡（见 A11.4）。
- 记忆：`plan.generated|completed|rolled|stage` 由 worker 生成 `rooms/plan` 卡片（默认 active）；长期目标写 goal 类卡。

## A11. 日历接口

- 技术：FullCalendar v6.1.22 React（月/周/日/列表）+ `chinese-days`（农历/节气/节假日）+ 服务端本地日期重复展开（不再用 `rrule` 的 UTC 序列化）。v7 因 hashed CSS / render hook 改名不采用。
- 存储：`calendar_events`、`calendar_categories`、`calendar_reminder_log`、`calendar_event_exceptions` 与 `memory_events` 同在 `memory.sqlite`；事件/分类 + 事件 outbox 同事务。
- `GET /api/calendar?start=&end=`：按范围展开重复事件，返回 `CalendarSnapshot`（events/categories/serverNow）。定时事件为 ISO，全天事件为 `YYYY-MM-DD`；`occurrenceStart/End` 是本次实例，`masterId` 指回系列；单次例外带 `isException: true`（时间/标题等可能已被改）。启用经期且有历史记录时，会在 `events` 里追加 `source: "cycle"` 的虚拟事件（历史记录“经期”+ 未来“预计经期”，`category: "health"`，只读，不写 `calendar_events`）；见 A11.1。
- `POST /api/calendar/create`：标题必填；定时事件用 ISO/本地可解析时间，全天用日期；`category` 必须是 5 类之一；`recurrence` 为 `none|daily|weekly|monthly`，`recurrenceUntil` 为结束日期；`remindStart` 默认 true，`remindBefore` 默认 10。分类为纪念日或 `important=true` 时写 `calendar.event.important`。
- `POST /api/calendar/update`：部分更新；`status=done` 写 `calendar.event.completed`，`important` 从 false→true 写 `calendar.event.important`；改开始/重复规则会更新 `recurrence`/`recurrenceUntil`（`rrule` 列保留旧值/导出，不参与展开）。`scope=occurrence` 写单次例外（需 `occurrenceStart`），`scope=following` 截断旧系列并从这次新建，`scope=all`（默认）改整条系列；单次例外只改自己。
- `POST /api/calendar/delete`：`scope=all` 删主事件+例外+提醒日志；`occurrence` 写取消例外；`following` 截断旧系列并清掉截断点后的例外/提醒。已生成记忆卡片不删。
- `POST /api/calendar/categories`：只允许改 5 个固定分类的 label/color；颜色为 `#rrggbb`。
- 重复展开：服务端按 `recurrence` + `start_at` + `recurrence_until` 在**本地日历时间**展开，最多 500 条/次；全天事件按日期半开区间过滤，`focus/task` 事件不受影响。旧数据的 `rrule` 列不参与展开。
- 提醒：20 秒 tick 扫描未来 2 天；事件开始和提前 N 分钟各一条，10 分钟补发窗口；全天事件按当天 09:00 计算；写 `reminder` 主动消息。只在应用/sidecar 运行时发生。
- 记忆：`calendar.event.completed` / `calendar.event.important` 由 worker 生成 `rooms/calendar` 记忆卡（默认 active）；`contextPack.moduleState` 返回当天日程摘要。
- 任务投影：前端把 `tasks` 的 `dueAt` 映射成只读日历条目，任务完成/编辑仍走 `/api/schedule/*`；后端不把任务写入 `calendar_events`。

## A11.1 经期历史与中位数预测接口

- 存储：`cycle_periods`（`id`、`start_date` 唯一、`end_date` 可空、`note`、`source=manual|legacy`、时间戳）在 `memory.sqlite`，由 `server/cycle-store.ts` 管理；与记忆索引共用连接。旧版 `periodLastStart` 只在 `cycle_periods` 为空时迁移成一条 `legacy` 记录。
- `GET /api/cycle` → `CycleSnapshot`：`periods` 按开始日倒序；`state` 是 `CycleState`（下次预计、今天第几天、中位数、样本数、预测来源）。
- `POST /api/cycle/create`：`startDate` 必填（YYYY-MM-DD，2000–2100）；`endDate` 可留空，填了必须 ≥ 开始日且单次 ≤ 15 天；同一天只能有一条记录（400）；`note` 截断 200 字。返回最新的 `CycleSnapshot`。
- `POST /api/cycle/update`：`id` 必填；只传要改的字段；`endDate=null` 或空字符串表示清空结束日；改开始日同样校验唯一性。返回 `CycleSnapshot`。
- `POST /api/cycle/delete`：删除单条；`POST /api/cycle/clear` 清空全部。两者都会把设置的 `periodLastStart` 同步成剩余记录里的最近一次（空则清掉），避免重启后旧日期又被迁移回来。
- 预测：`cycleStats` 取相邻开始日间隔（15–60 天，最多最近 6 个）和经期长度（有结束日的记录，最多最近 6 个）的中位数；周期间隔不足 2 个（少于 3 次记录）时回退 `periodCycleDays`，并在 `predictionSource` 里标 `settings`。`cycleState` 从最后一次记录按中位数逐周期推进到不早于今天。
- 日历：每条历史记录生成只读“经期”事件（结束日缺失时按中位数显示）；从 `state.nextStart` 往后生成“预计经期”，与历史窗口重叠的预计自动跳过。`source: "cycle"`，不写 `calendar_events`。
- 提醒与提示词：`scheduler.ts` 用同一份中位数预测，预计前 2 天 + 经期每天一条（8:00–22:00，按 key 每日去重）；提示词只注入一句摘要（共记录 N 次 / 最近 M 次中位数 / 预计下次 / 今天第几天）+ 边界（不诊断、不推荐药物、不作为避孕依据）。不建记忆卡。
- 导出：`GET /api/export` 的 JSON `version=5`，含 `cycle: CycleSnapshot`、`notes: NoteSnapshot`、`language: { settings, cards }` 与 `actions: ActionSnapshot`；备份靠复制 `memory.sqlite`。

## A11.2 随记接口

- 存储：`notes`（`id`、`text`、`visible`、`sensitive`、`created_at`、`updated_at`）在 `memory.sqlite`，由 `server/note-store.ts` 管理。进记忆不走 `memory_events`：`server/note-memory.ts` 在保存后把“可见且非敏感”的随记排进进程内串行队列，调模型提炼 1–2 条事实进 `rooms/notes` 候选卡；`note_memory_log` 按「随记 id + updated_at」记录 captured/empty/failed，避免重复调模型。
- `GET /api/notes` → `NoteSnapshot`：`notes` 按创建时间倒序（本地界面会看到隐藏随记）；`visibleCount` 是其中 `visible=true` 的数量。
- `POST /api/notes/create`：`text` 必填（1–4000 字）；`visible` 默认 `true`（用户 2026-11-05 确认：发布前可改，默认被看见）；`sensitive` 由服务端按健康/心理/家庭/亲密词表自动判断，客户端不能直接写。保存后异步排队提炼，不阻塞响应。
- `POST /api/notes/update`：`id` 必填；可改 `text` / `visible`；改正文会重新判断敏感；正文变更视为新版本、会重新提炼；隐藏/敏感版本不产生卡片。返回最新 `NoteSnapshot`。
- `POST /api/notes/delete`：硬删除随记本身，不删之前已经生成的记忆卡片（那些是“当时说过的事”）。
- `GET /api/notes/memory/preview` → `NoteMemoryPreview`：总条数、可见数、可整理数、已整理数、待整理数、失败数、敏感/隐藏跳过数、前 3 条样例；不调模型、不写卡。
- `POST /api/notes/memory/backfill` → `{ queued, skipped, serverNow }`：把还没处理过的可见非敏感旧随记排进队列（单次最多 50 条）。回填生成的卡默认直接生效（2026-11-29 起不再逐条确认）；误记可在设置 → 记忆的“已生效”里改/归档/删。
- 提炼：模型输出 `{facts:[{text,kind}]}`，最多 2 条；无 Key/演示模式/预算用完/模型失败时回落成“随记原文摘要卡”（confidence 0.6），不会静默丢。卡片 `sourceRefs` 带 `note:<id>`，`context` 写来源日期。
- 注入：只从 `visible=1` 里按查询词面相关性挑最多 3 条（用户问“随记/日记/笔记”时给最近 3 条），放进【随记（用户允许你看见的，只在相关时用）】；没有相关性就不注入。`sensitive=1` 的行会标“不要主动提”。
- 导出：`GET /api/export` 的 `version=5` 里含 `notes`（本地文件，隐藏项也在内；不会发给模型）、`language`（设置与词卡）与 `actions`。

## A11.3 首次引导状态

- `LabSettings.onboardingVersion`：0 = 未完成/被重置（启动时显示引导），1 = 已完成。**不比较当前版本上限**：以后把版本升到 2 也不会强制老用户重看；只有 0 或显式强制才显示。
- `GET /api/settings` 返回 `onboardingVersion`；开发环境 `PERSONA_ONBOARDING=force` 时还返回 `onboardingForce: true`（启动强制显示）。
- `POST /api/onboarding/reset`：只把 `onboardingVersion` 设回 0，不删聊天/记忆/Key/日历；返回 `PublicSettings`。前端不会当场弹，必须下一次启动（重新加载）才显示。
- 完成/跳过：走 `POST /api/settings`，把填好的字段和 `onboardingVersion=1` 一起保存。
- 迁移：没有该字段的旧 settings 视为已完成（1）；空 settings（全新安装/临时目录）为 0。

## A11.4 工具调用与行动账本

- 工具：`create_task`、`complete_task`、`reschedule_task`、`delete_task`、`create_calendar_event`、`update_calendar_event`、`delete_calendar_event`、`save_memory`（记忆关闭时不提供）、`update_cycle`（经期未开启/男性时不提供）、`create_goal`（长期目标）。`/api/chat` 作为 DeepSeek `tools` + `tool_choice:auto` 发出；模型只生成提议，不会写数据。工具只在带动作词（提醒/任务/日程/经期…）或上一句在问、用户短答时才随请求发送。
- 变更类工具的参数：`complete_task { taskId?, title? }`、`reschedule_task { taskId?, title?, dueAt }`、`delete_task { taskId?, title? }`、`update_calendar_event { eventId?, title?, newTitle?, startAt?, endAt?, notes?, scope?, occurrenceDate? }`、`delete_calendar_event { eventId?, title?, scope?, occurrenceDate? }`。`title` 是**现有**任务/日程标题（可用简称），服务端按当前快照找唯一匹配；0 条或多条都写 `failed`，不猜。
- 经期工具：`update_cycle { action: start|end|add|set, date?, endDate?, cycleDays?, periodDays? }`。`start`/`add` 记录开始（add 可带结束日），`end` 找最近一条未写结束日、开始日不晚于该日期的记录并写结束日，`set` 只改周期/经期天数（21–45 / 1–10 天）。未来日期、重复开始日、结束早于开始、已结束的记录再次结束都返回失败卡；删除不在工具范围，必须到“设置 → 关于你 → 经期”。确认卡显示具体 `YYYY-MM-DD`。
- 重复日程：`scope` 必须是 `occurrence`（仅这一次）/ `following`（此后所有）/ `all`（整个系列），**缺省或非法直接失败卡**；`occurrenceDate` 可选（YYYY-MM-DD），用来选哪一期，不传取最近一次。`update` 的 `all` 按“这次 occurrence 的位移”换算到主事件，保留系列锚点；`following` 遇到后面已有单次例外会 400。
- 删除的二次确认在前端：`delete_task` / `delete_calendar_event` 的确认卡第一次只进入“再确认一次”（按钮变“确定删除”），再点才调用 `POST /api/actions/confirm`；服务端不知道也不需要一个单独的两阶段接口。
- SSE：`/api/chat` 的 `ChatEvent` 新增 `{ type: 'tool_proposal', actions: ActionRecord[] }`；正文流结束后、`done` 之前发送。
- `GET /api/actions?limit=1..100` → `ActionSnapshot`：`action_log` 里的提议/执行中/中断/确认/取消/失败记录，最新在前；前端“最近行动”只显示最近 3 条。
- `POST /api/actions/confirm`：`id` 必须存在且 `status=proposed`；按 kind 执行 `ScheduleStore.create` / `ScheduleStore.update`（完成 = `status=done`，改期 = `dueAt`）/ `ScheduleStore.remove` / `CalendarStore.create` / `CalendarStore.update`（`scope` 原样传，重复日程缺 scope 直接 failed）/ `CalendarStore.remove`（`scope` + `occurrenceStart`）/ `MemoryStore.addCard` / `CycleStore.add|update`（经期；同时把 settings 的 `periodLastStart` 同步成最近一次）或写 settings（改周期/经期天数），成功写 `confirmed` + `result`，失败写 `failed` + `error`。执行前会重新校验：任务必须还存在（改期/完成还要求 `status=open`），日程必须还存在；重复日程的 action payload 必须带合法 `scope`，否则 400 + failed；经期记录必须还在、未结束、日期合法。重复确认/取消返回 400。返回 `{ action, message }`。
- `POST /api/actions/cancel`：只把 `proposed` 改成 `cancelled`，不执行；返回最新 `ActionSnapshot`。
- 参数规范化：任务/日程时间转 ISO（只有日期按本地 09:00，全天日程用日期字符串）；`reschedule_task` 的新时间与原来相同直接拒绝；`update_calendar_event` 至少改一项，只改开始时间时保持原时长，定时日程拒绝只给日期；`save_memory` 检查 `memoryEnabled`、R18 与敏感内容；非法 JSON/未知工具写 `failed` 记录，不执行。
- 预览/账本：`preview` 写旧值 → 新值（改期、改日程、完成都带目标标题）；`payload` 存解析后的 id 和旧/新值，只由服务端执行。
- 账本上限 200 条；提示词只注入最近 5 条 `confirmed`（`save_memory` 只写“保存了一条记忆”，不回声正文；`update_cycle` 只写“更新了经期记录”，不回声日期）。
- 中断恢复：服务启动时把遗留 `executing` 改为 `interrupted`；`interrupted` 不能被确认/取消/重放，重复提议检查（24h，同 kind + 同标题/到期）把它算作最近一次。没有自动重试或完整幂等协议。
- 导出：`version=5` 含 `actions`。

## A11.5 日历二期：拖拽/单次例外/CSV

- 拖拽/缩放：FullCalendar `editable`；`eventDrop`/`eventResize` 先恢复 UI，再按 `scope` 调 `/api/calendar/update`。任务/经期只读（经期由设置生成）。
- 作用范围：`CalendarScopeDialog` 选“仅此次 / 此后所有 / 全部”；非重复事件直接执行。“全部”移动/缩放会把位移换算到主事件，不丢更早的 occurrences。
- 例外：`calendar_event_exceptions`（master_id + 原始 occurrence_start 唯一；override/cancel）；展开时 override 替换时间/字段、cancel 跳过。`isException: true` 的 occurrence 在 UI 用虚线标记。
- 限制：“此后所有”遇到后面有单次例外会 400（先处理例外）；不做“仅此次”之外的更复杂规则。
- CSV 导入：纯前端解析 + 可编辑预览（最多 200 行），确认后逐条 `POST /api/calendar/create`；没有新增批量接口。
- 验证：`tests/calendar.test.mts` 新增 4 条；`npm test` 88 条；CDP 验证单次例外与 CSV 预览/导入。

## A11.6 外语（英语/日语词汇 + 输入/听力 + 本地真题 + 阅读/写作，2026-11-05/06）

- `GET /api/language` → `LanguageSnapshot`：`{ settings, decks, stats, serverNow }`。`settings` 读 `config/language.json`（默认 `deck=cet4, dailyNew=8, dailyReview=30, showPhonetic=true, configured=false, jaDisplay=kanji, chatCorrection=off, balanceNew=true`）；`decks` 内置 17 套：`cet4`（20 词）、`daily`（12 词）、`ielts`（1,625 词，11 个主题分类 + 1,585 词音标）、`phrasebank`（52 条学术句式，`kind:"phrase"`，作为英语词表下拉里的独立小词表；选中后前端直接进入句式工作台，不跑普通词卡队列）、`ja-n5`（674 词，`language=ja`；词义/例句/主题标签含 AI 初译，主题标签为 `旅行/日常/校园/工作/情感/自然/食物/其他`），以及海南 `hainan-eap-w1..w6` / `hainan-acw-w1..w6`（每周 6–13 词，`hidden:true`，不在词表下拉里显示，只从海南课程页“词汇”进入；中文释义在 `meaning`，ACW 的 H5P 英文释义在 `example` 的 `Definition:` 段），再加自定义词表。`LanguageDeck.kind` 为 `"word" | "phrase"`。GET 时会把当前词表灌入 `language_cards`（`insert or ignore`，不覆盖已有进度）。
- `GET /api/language/phrasebank` → `{ phrases: Array<{ id, section, fn, cue, pattern, example }> }`：52 条学术句式，`id` 是英文句式本身，`section` 是论文部分、`fn` 是写作功能；给“句式”工作台的面板/每日 4 题/路线图用，不涉及 FSRS 队列。
- `GET /api/language/state` → `LanguageState`：在 snapshot 基础上一次返回 `queue`（due）、`groups`、`today`、`cards`（当前词表），供房间首屏一次加载；旧接口保留。
- `POST /api/language/settings`：body `LanguageSettings`（`deck` 必须是存在的词表；`language` 由词表决定，服务端强制 `configured=true`；`jaDisplay=kanji|kana|romaji`；`chatCorrection=off|recast|summary|strict`；`balanceNew` 布尔）；返回最新 `LanguageSnapshot`。海南周词表不能作为当前词表（请在课程“词汇”页用）；`phrasebank` 可以选中，前端会显示句式工作台而不是词卡。切换词表只补该词表，不删旧词；各词表进度独立保存。
- `GET /api/language/queue?mode=due|extra|review|weak|learning&group=&deck=` → `{ cards, stats, serverNow }`：默认只取**当前词表**的卡；带 `deck=` 时按指定词表取队列和统计（海南课程“词汇”页签用它，不切换全局 `settings.deck`）。`learning` 只取到期（10 分钟学习步）的 `state='learning'` 卡，不占 `dailyReview`，也不混入新词。
  - `due`（默认）：先取到期的 `learning` 卡（不占复习额度），再取到期复习卡（`state not in ('new','learning') and due_at <= now`，按 due 升序，上限 = `dailyReview - 今日复习数`），最后取新词。新词**一组不拆**：有没学完的组就整组续完；没有时只在今天还没学新词时开一整组（`dailyNew` 张）。
  - `extra`（加练）：有没学完的组也整组续完；没有时开一整组（不受今日上限）。
  - `review`（复习往期）：不带 `group` 时随机抽 `reps > 0` 的已学卡（上限 `dailyReview`，为 0 时按 20）；带 `group=N` 时取第 N 组的**全部卡片**（包括还没学的新词），用于整组复习。
  - `weak`（卡点重练）：只取 `reps > 0` 且 `lapses > 0` 或 `state='relearning'` 的卡，按 lapses 降序、上限 `dailyReview`（为 0 时按 20）；没有卡点时返回空数组。
  - 新词顺序：`balanceNew=true` 时按第一个标签分桶轮流取（雅思 11 个主题）；只有一种标签时按词长短/中/长分桶；`false` 时纯随机。每次点“重新取一组”会重新抽。
- `GET /api/language/groups` → `{ groups, serverNow }`：当前词表的组列表，每组包含 `number / label（第一组…）/ deck / total / learned / due`；按组号升序。
- `POST /api/language/review`：`{ cardId, rating }`，`rating` 只能是 `1（忘记/还不熟）/ 2（模糊）/ 3（正确/记住了）`。新词和 `learning` 状态是**学习步**：`1` → 10 分钟后仍在 learning，`3` → 1 天后毕业进入 review；复习卡仍走 FSRS-6（忘记 +10 分钟、模糊/正确按间隔），写 `language_reviews`，返回 `{ card, stats, scheduledDays }`；非法评分/未知卡 400。**时间由服务端决定，请求里没有时间字段。**
  - 学习步的评分只算“今天新学”，不计入复习数/正确率；`stats.accuracy` 只统计真正复习（`state_before` 不是 `new`/`learning`）。
- `POST /api/language/add`：`{ lemma, meaning, kana?, romaji?, phonetic?, example?, tags? }`；重复（忽略大小写）或空字段 400；返回最新 `LanguageSnapshot`。日语卡可以不带假名/罗马音，但 UI 会按当前词表语言显示对应输入框。
- `POST /api/language/decks`：`{ name, description?, language? }`；新建自定义词表（名称 1–40 字、不能重名；`language=en|ja`，默认 en），返回 `{ deck, snapshot }`。自定义词表 id 形如 `custom-xxxxxxxx`。
- `POST /api/language/decks/update`：`{ id, name?, description? }`；只允许自定义词表，名称仍去重；返回 `{ deck, snapshot }`。内置词表（含海南周词表）400。
- `POST /api/language/decks/delete`：`{ id }`；只允许自定义词表；删除该词表及其词卡（复习历史保留，全局统计不回退）；如果删的是当前词表，设置落回 `cet4`；返回最新 `LanguageSnapshot`。内置 400。
- `POST /api/language/import/preview`：`{ text? , deck?, file?: { name, base64 } }`；解析粘贴/上传的 CSV/TSV 或 `.xlsx`（逗号/制表符分隔；英语列：单词, 释义, 音标, 例句；日语列：单词, 释义, 假名, 罗马音, 例句；自动跳过表头），**不写库**，返回 `{ deck, deckName, rows, summary }`。每行 `status=ok|duplicate|invalid`（重复包括词表已有和本次重复；缺单词/释义为 invalid），最多 2000 行；`.xlsx` 只读第一个工作表、不处理公式/日期格式，文件 base64 上限约 4MB（body 5MB）。
- `POST /api/language/import`：`{ words?: LanguageAddInput[], text?: string, deck? }`；`text` 与 `words` 二选一（`words` 用于前端勾选部分行后提交）；`deck` 默认当前词表；最多 2000 条，重复/缺字段跳过；返回 `{ added, skipped, snapshot }`。`text` 会先走同样的解析/去重规则，只导入 `ok` 行。
- `GET /api/language/cards?query=` → `{ cards, serverNow }`：只返回**当前词表**的卡（空查询返回全部），按单词/释义/假名/罗马音过滤，用于词库列表。每张卡带 `tags`；日语词库的主题筛选由前端按 `tags` 里的主题标签（旅行/日常/校园/工作/情感/自然/食物/其他）过滤，不新增接口，也不影响队列。
- `POST /api/language/delete`：`{ id }`；只删词卡，保留 `language_reviews`（全局统计历史不清零）；返回最新 `LanguageSnapshot`。
- `POST /api/language/reading/generate`：`{ level?: A2|B1|B2 }` → `{ exercise }`（`title/passage/questions[{prompt,options,answer,explanation}]/source`）。**只有当前词表是 `ielts` 时才开放，否则 400**；有 Key 且非演示模式时调用模型（JSON 模式），否则回退 3 篇内置短文（`source=builtin`）。题目存 `language_practice(kind='reading')`，最近 30 篇。
- `POST /api/language/reading/check`：`{ id, answers: Array<number|null> }` → `{ exercise, score, total, items[{prompt,options,answer,chosen,correct,explanation}] }`；题不存在 404。判分只按服务端保存的题，切词表后仍可回看已生成的题。
- `GET /api/language/writing/prompt?topic=` → `{ prompt: { id,title,prompt,tips,minWords } }`；6 个本地雅思 Task 2 题目，不调模型；**只有 `deck=ielts` 时开放**，否则 400。
- `POST /api/language/writing/feedback`：`{ text, prompt? }` → `{ feedback }`；body 至少 40 字；**只有 `deck=ielts` 时开放**；需要 API Key 且非演示模式（否则 400 明确提示），调用模型返回四维 1–9 分、strengths、fixes、rewritten，存 `language_practice(kind='writing')`（最近 30 篇）。
- `GET /api/language/writings?limit=` → `{ writings }`：最近批改（默认 5，最多 20）。
- `GET /api/language/today` → `LanguageToday`：`{ language, dueCount, newCount, weakCount, reviewedToday, learnedToday, material, materialDone, outputPrompt, outputDone, serverNow }`。当天素材按日期轮换、标记后保持同一篇；`outputDone` 只算当前语言今天的输出。
- `GET /api/language/materials?language=en|ja` → `{ materials }`：当前语言的输入库素材（内置英语 40 / 日语 40 段短对话），含 `body/translation/tags/understood（0 没懂/1 大意/2 全懂，null 表示今天没标记）/read（今天是否标记过读过）/listened（今天是否听过）`。
- `POST /api/language/materials/complete`：`{ id, understood?: 0|1|2, listened?: boolean }` → `{ material }`；按本地日期写 `language_material_logs`（同一天重复标记会覆盖）。`understood` 与 `listened` 至少给一个；只给 `listened=true` 时 `read=false`、`understood=null`，今天输入仍算完成；两个都给时分别写 `read=1` 与 `listened=1`。不写词卡。
- `GET /api/language/listening` → `{ drills, attempts, serverNow }`：**英语词表（含 daily/cet4/ielts）可用，日语 400**；`drills` 是 6 套 Section 1–4 仿真题（`id/title/section/kind/instruction/script/questions[{id,prompt,options?,hint?}]/tips`，不含答案和 `transcript`；`script` 只用于 TTS，UI 交卷前不展示），`attempts` 是最近 10 次练习。仿真入口现在放日常英语；雅思听力入口只放本地真题。
- `POST /api/language/listening/check`：`{ drillId, answers: Record<questionId,string> }` → `{ result, attempt }`。文字题忽略大小写/全半角/标点/空格，可接受多个答案；选择题 `answers` 传选项下标字符串（`"0"`–`"3"`）。`result` 含 `score/total/items[{given,expected,correct}]/transcript`；`attempt` 写入 `language_practice(kind='listening')`，留最近 50 次。未知 drillId 400。
- `GET /api/ielts/library?refresh=1` → `{ root, books, missingBooks, scannedAt }`：扫描本机真题目录（默认 `本地资料目录`，`config/ielts.json` 可改，`IELTS_ROOT` 可覆盖），按文件名推断剑 15–20 / Test 1–4 / Section 1–4；`books[].tests[]` 含 `id/book/test/pdfId/pdfName/pdfSize/pages[]/readingPages[]/writingPages[]/readingAnswerPages[]/writingPromptTask2/writingTitleTask2/hasAnswerKey/hasReadingAnswerKey/sections[{id,section,fileName,size}]`；`pages[]` 是听力题面页，`readingPages[]` 是阅读页，`writingPages[]` 是 [Task 1 页, Task 2 页]（C15–C19 按实际书页核对；剑 20 Test1 无 Task 2，剑 20 Test2–4 题面混在答案/范文页，均为空），`writingPromptTask2` 是 Task 2 题面文字（剑 15–19 共 20 套 + 剑 20 Test2–4；剑 20 Test1 为空），`readingAnswerPages[]` 是阅读答案页，`hasAnswerKey` 表示听力能否自动判分，`hasReadingAnswerKey` 表示阅读能否自动判分。找不到的册进 `missingBooks`，不伪造。不复制文件。
- `POST /api/ielts/root`：`{ root }` → 最新 `IeltsLibrarySnapshot`；目录不存在/不是文件夹 400；保存到 `config/ielts.json` 后立即重扫。
- `GET /api/ielts/audio/:id`：流式返回本机 mp3；支持 `Range`（206），只允许根目录下文件。`GET /api/ielts/pdf/:id` 同理返回 PDF（`application/pdf`），供完整 PDF 兜底。二者在发布版里也要 token：前端用 `apiAssetUrl()` 生成 `?token=` 的 URL，`<audio>` / 外部 PDF 链接都用它。
- `GET /api/ielts/page?book=15&test=1&page=12`：返回该页 PNG（`data/ielts-pages/<book>-<test>/<page>.png`，听力/阅读/写作/答案页共用），不复制原 PDF；页码不在 15–20/1–4/1–200 内 400，页图未生成 404。C20 第 5/6 页的答案部分已裁掉（听力）。发布版里 `<img src>` 必须由 `apiAssetUrl()` 补 token，否则 401。
- `POST /api/ielts/check`：`{ book, test, answers: Record<number,string>, saveAttempt?: boolean }` → `{ result, attempt: IeltsAttempt | null }`。答案键来自 `server/ielts-answers.ts`（剑 15–20 共 24 套、每套 40 题）。填空题**区分大小写**，选择题字母不区分；`10/ten`、`grass(es)` 等按 `;` 分隔的可接受写法匹配；`29&30` / `17&18` 这类 `IN EITHER ORDER` 多选按组判分，两个空必须各填一个不同字母，`B/D` 或 `D/B` 都算对、`B/B` 不算。`result` 含 `score/total/sectionScores[4]/band/items[{number,given,expected,correct}]`；默认写一条 `autoGraded=true` 的 attempt，`saveAttempt:false`（只重做错题）时返回 `attempt:null` 且不写模考记录。
- `POST /api/ielts/reading/check`：`{ book, test, answers: Record<number,string> }` → `{ result, attempt }`。答案键来自 `server/ielts-reading-answers.ts`（剑 15–20 共 24 套、每套 40 题，按 Passage 1/2/3 分 13/13/14）。阅读**大小写不敏感**；`T/F/NG`、`Y/N` 接受缩写或全称；`;` 分隔多写法；`23&24`/`25&26` 等 `IN EITHER ORDER` 按组判分，两个空必须不同字母。`result` 含 `score/total/sectionScores[3]/band/items[{number,given,expected,correct}]`；`attempt` 写 `language_practice(kind='ielts-reading')`，含 `id/book/test/score/total/passageScores[3]/band/createdAt`，不存answers。
- `GET /api/ielts/reading/attempts` → `{ attempts }`：最近 20 次阅读模考（最多保留 100 次），供阅读面板“最近阅读”和复盘页使用。
- `GET /api/ielts/writing/drafts` → `{ drafts }`：真题写作草稿，按 `book/test/task` 最多 48 份；每条 `{ key, book, test, task, text, updatedAt }`，`key` 形如 `ielts-draft-15-1-2`。
- `POST /api/ielts/writing/draft`：`{ book, test, task: 1|2, text }` → `{ draft }`；按 `book/test/task` upsert，文本为空（trim 后）则删除该条并返回 `{ draft: null }`；`text` 最长 20,000 字。前端停 700ms 自动保存，切题/关页面前 flush。
- `POST /api/ielts/writing/review`：`{ book, test, task: 1|2, text, chartNotes? }` → `{ review }`；至少 50 个英文单词；需要 API Key 且非演示模式（否则 400），每日预算拦截 429。Task 2 题面来自 `server/ielts-writing-prompts.ts`（C15–C19 共 20 套 + C20 Test2–4）；Task 1 校验该 Test 有写作页图，模型看不到题图，`chartNotes`（最长 4000 字）可选，用于核对图表趋势/数字。模型返回四维 1–9 分/strengths/fixes/rewritten，记录写 `language_practice(kind='ielts-writing')`，最多保留 100 篇。`review` 含 `{ id, book, test, task, promptTitle, prompt, text, wordCount, scores{task,coherence,lexical,grammar}, overall, strengths[], fixes[], rewritten, chartNotes?, createdAt }`。
- `GET /api/ielts/writing/reviews?limit=` → `{ reviews }`：最近写作批改（默认 20，最多 50），供写作页“最近写作批改”和复盘页写作区块使用。
- `GET /api/ielts/writing/corpus` → `{ available, corpus, progress }`：雅思写作素材（话题观点 / 话题词 / 功能句）与收藏/掌握进度。`corpus` 为 `{ version, source, updatedAt, topics[], words[], patterns[] }`；`topics[].blocks[]` 是 `{ kind:'heading'|'point', level:1–4, text }` 的带层级行，`words[]` 是 `{ id, categoryId, category, categoryZh, en, zh }`，`patterns[]` 是 `{ id, fnZh, fn, pattern, usage, example, note? }`。只读本机 `DATA_DIR/ielts-writing/corpus.json`，没有文件时返回 `available:false`（200），不调模型。
- `POST /api/ielts/writing/corpus/progress`：`{ favorites?: string[], mastered?: string[] }` → `{ progress }`；只收当前 corpus 里存在的 word/pattern id，去重、最多 5000 个；未传的字段保持不变。写 `DATA_DIR/ielts-writing/progress.json`（原子写）；素材未导入时 400。`progress` 含 `{ favorites[], mastered[], updatedAt }`。
- `POST /api/ielts/attempts`：`{ book, test, score, note?, sections?, autoGraded? }` → `{ attempt }`；`score` 0–40，`sections` 为四个 Section 各对几题（0–10），写入 `language_practice(kind='ielts-listening')`，留最近 100 次。`GET /api/ielts/attempts` → `{ attempts }` 最近 20 次（`book/test/score/total/note/sections?/autoGraded?/createdAt`）。
- `GET /api/ielts/wrong` → `{ wrongs }`；`POST /api/ielts/wrong`：`{ wrongs: IeltsWrongQuestion[] }` → `{ wrongs }`，覆盖保存到 `data/ielts-wrong.json`（最多 2000 条，原子写；故意用文件而不是浏览器 localStorage，避免 sidecar 随机端口导致 origin 变化后丢错题本）。错题字段 `key/book/test/number/section/given/expected/reason/stage/dueAt/createdAt/lastSeenAt`；`reason` 为 `没听到|拼写|同义替换|数字|走神|语速`；`stage` 0–3 对应 1/3/7/14 天复习。
- `GET /api/hainan/state` → `{ attempts, draft, writingText, assessments }`：海南课程本地进度；`attempts` 是 MOS 模考（最近 50 次），`writingText` 是 MOS 写作草稿，`assessments[id]` 存 `{date,score}`。数据在 `data/hainan/progress.json`，原子写，不进 Git。
- `GET /api/hainan/mos/page?n=3`：返回 MOS MOC 卷的第 n 页 PNG（`data/hainan/mos/pages/<n>.png`，n 1–13），缺失 404；不复制 Word/PDF 原件。发布版里 `<img src>` 必须由 `apiAssetUrl()` 补 token。
- `GET /api/hainan/mos/audio`：返回 MOS 听力音频（`data/hainan/mos/listening.wav`，约 53MB），支持 Range；缺失 404。发布版里 `<audio src>` 同样要由 `apiAssetUrl()` 补 token。
- `POST /api/hainan/mos/grade`：`{ reading: Record<number,string>, listening: Record<number,string> }` → `{ result, attempt }`。阅读 25 题（Q1–15/16–20 每题 1 分、Q21–25 每题 2 分）和听力 20 题（Q1–10 每题 1 分、Q11–20 每题 2 分）自动判分；TFNG 接受 `T/F/NG` 缩写，填空忽略大小写/首尾标点。`result` 含 `readingScore/readingTotal/listeningScore/listeningTotal/total/totalPossible=60/readingItems/listeningItems`，并写一条 `HainanMosAttempt`。
- `POST /api/hainan/mos/draft`、`POST /api/hainan/mos/writing`：`{ text }` → `{ state }`，分别保存 Poster/通用草稿和 MOS 写作草稿（最多 20,000 字）。
- `POST /api/hainan/assessment`：`{ id, date?, score? }` → `{ state }`，保存 EAP 评估的日期/成绩（如 `mos-exam`）。
- `GET /api/content` → `{ packs, serverNow }`：只读内容包目录。每包 `{ id, kind: 'deck'|'phrasebank'|'course'|'exam', title, description, language, version, source, license, entriesPath, count?, hidden? }`；当前注册 5 个内置词表 + 12 个海南周词表（`hidden:true`）+ 12 个 EAP/ACW 周课程，共 29 包。`entriesPath` 是仓库内路径/锚点，不是可 fetch 的 URL；本接口不读 `data/ielts-pages`/`data/hainan`，也不复制版权内容。
- `GET /api/language/output/prompt?language=en|ja&variant=` → `{ prompt }`：30 英 + 30 日输出题，按日期轮换；`variant` 用于“换一题”。
- `POST /api/language/output`：`{ language?, prompt?, text }` → `{ output, graded }`；英语至少 20 字符、日语至少 10 字符。有 Key 且非演示模式时调用模型返回 `{ corrected, praise[], fixes[] }`（只挑 1–3 处），存 `language_outputs`；没 Key/演示模式只存原文、`feedback=null`、`graded=false`，不假装批改。
- `GET /api/language/outputs?language=en|ja&limit=` → `{ outputs }`：最近输出（默认 5，最多 50）。
- `POST /api/language/errors`：`{ original, suggestion, reason? }` → `{ card, existed }`；把输出批改的一条 fix 写成“原句 → 改法（原因）”卡，tags `output-error`，同词表同原句去重。
- `GET /api/language/errors` → `{ errors: Array<{ kind: 'output'|'weak', card }> }`：当前词表的输出错句 + 忘记过/重学的卡，最多 80 条。
- `GET /api/language/weekly?language=en|ja` → `LanguageWeekly`：最近 7 天（含今天）的 `days:[{day,reviews}]`、`reviewed/newWords/accuracy/inputs/readInputs/listenInputs/outputs/fixes/weakCount/topErrors`，不持久化。
- `POST /api/language/weekly/archive` → `{ saved, message }`：把当前语言周报入队 `language.weekly`，worker 在 `rooms/language` 生成/更新同周一张卡（默认 active）。
- 数据：`language_cards` / `language_reviews` / `language_decks` / `language_materials` / `language_material_logs` / `language_outputs` / `language_practice` / `language_meta` 在 `memory.sqlite`；`language_decks` 现在包含内置 + 自定义（`builtin/sort` 区分），`language_cards.deck` 标明词表、`language_cards.language` 是 en/ja、`kana/romaji` 存日语读音，唯一索引是 `(language, deck, lower(lemma))`；设置 `config/language.json`；雅思词表 `server/decks/ielts.json`（MIT，11 分类）和音标 `server/decks/ielts-phonetics.json`（MIT ipa-dict，见 `THIRD_PARTY_NOTICES.md`）；日语 `server/decks/ja-n5.json`（674 词，OpenJLPT/日中词库/Kanjium + AI 初译；许可与署名见 `THIRD_PARTY_NOTICES.md` 与 `docs/JA_CONTENT_REVIEW.md`）。`language_meta` 的内置元数据版本 2.182 起为 **5**，启动时同步内置卡的 `meaning/example/tags` 等展示字段，保留复习状态。听力仿真题和判分在 `server/language-listening.ts`，答案/transcript 只留服务端；练习记录在 `language_practice(kind='listening')`。本地真题索引/流式文件/页图范围在 `server/ielts-library.ts`，答案键在 `server/ielts-answers.ts`（剑 15–20 共 24 套；个人学习用，不随音频/PDF 分发），答题记录在 `language_practice(kind='ielts-listening')`，写作草稿在 `language_practice(kind='ielts-writing-draft')`（最多 48 份），写作批改在 `language_practice(kind='ielts-writing')`（最近 100 篇），根目录在 `config/ielts.json`（默认 `本地资料目录`，`IELTS_ROOT` 可覆盖）；只读本机文件，不复制/不上传。**写作素材**在 `data/ielts-writing/corpus.json`（话题观点/话题词/功能句）和 `progress.json`（收藏/掌握），原始讲义放 `data/ielts-writing/source/`；整个目录不进 Git、不进安装包，自动备份会带 `ielts-writing/`。听力/阅读/写作题面页图生成到 `data/ielts-pages/<book>-<test>/<page>.png`（C20 答案区已裁掉），缺失时前端回退“完整 PDF”。**海南课程**：`data/hainan/progress.json`（MOS 模考/写作草稿/评估）、`data/hainan/mos/pages/<n>.png`、`data/hainan/mos/listening.wav`；`src/shared/hainan.ts` 只放课程地图和词汇，答案键在 `server/hainan-mos.ts`，原卷/音频不提交 Git。**记忆层**：每次复习会向 `rooms/language` 入队 `language.reviewed`，worker 生成/更新“英语（雅思）：今天复习 N 个、新学 M 个、连续 Z 天”的候选卡（同词表同一天只保留一张，不写具体单词/释义）；日语写“日语（日语 N5）”。周复盘 `language.weekly` 写同周一张候选卡（复习/输入/输出/修改/卡点，不写具体句子）。提示词只加一行今日进度（`languageStore.summaryLines()`）+ 可选聊天纠错规则（`chatCorrectionLines()`）；导出 JSON 的 `language` 含设置、自定义词表和全部词卡。

## A11.7 写作接口（Phase 1 + 规划层）

- 存储：`writing_projects` / `writing_parts` / `writing_chapters` / `writing_scenes` / `writing_beats`，以及 `writing_codex_entries` / `writing_codex_relations` / `writing_codex_scene_links` / `writing_plotlines` / `writing_plot_events` / `writing_readings` / `writing_daily_stats` 在 `memory.sqlite`，由 `server/writing-store.ts` 管理；场景表含 `font_ranges` JSON；作品表含 `daily_goal`；所有子表带 `project_id`，查询/导出都按当前作品隔离。不做修订表。
- 书架：`GET /api/writing` 返回 `{ projects, serverNow }`，含归档作品；`projects[].wordCount/sceneCount` 由场景汇总，`dailyGoal` 是每日目标（0=不设）。
- 打开作品：`GET /api/writing/project?id=` 返回 `{ project, parts, chapters, scenes, beats, serverNow }`；`scenes[].contentMd` 是正文 Markdown，`wordCount` 由服务端按中文汉字 + 英文词计算；章/场带 `status`、`tags`，场景/章节带独立 `notes`，场景带 `fontRanges`（`{from,to,size}`，正文之外的区间字号）。`detail.scenes` 按章顺序再按场内顺序。
- 新建/设置作品：`POST /api/writing/project/create` 与 `project/update` 接受 `dailyGoal`；`update` 会返回完整 detail。
- 结构：`part|chapter|scene|beat` 的 `create/update/delete` 都返回最新 `WritingProjectDetail`；删除卷前不能有章节、删除章前不能有场景，否则 400。`chapter|scene/update` 接受 `status`、`tags`，场景还接受 `planningState`、`notes`。
- 自动保存：`POST /api/writing/scene/save`，`{ id, contentMd, fontRanges? }`，只更新正文/字数/区间字号并返回 `WritingScene`；前端 900ms 防抖，切场景/切作品/离开时 flush。不传 `fontRanges` 时保留原值。正向字数同时累计 `writing_daily_stats`，并触发 `writing.daily` 事件（`rooms/writing` candidate，只含字数/连续/场名）。
- 排序/移动：`POST /api/writing/reorder`，`{ projectId, entity: 'part'|'chapter'|'scene'|'beat', ids, parentId? }`；`ids` 是目标父级下的完整顺序，服务端重写 `sort_order`。传 `parentId` 表示移动父级（2.150）：章 → 卷的 `partId`（`null` = 未分卷），场 → 章的 `chapterId`（必填）；服务端校验父级属于本作品，`part`/`beat` 不接受 `parentId`，与 `sort_order` 同事务写入；不传 `parentId` 时只排序。前端拖拽移动前会先 flush 当前场景保存。
- 导出：`POST /api/writing/export`，`{ projectId, format: 'markdown-dir'|'markdown-single'|'txt', scope? }`，写到 `data/exports/writing/<作品名>[-范围]-<时间>/`，返回 `{ path, files, format }`；目录版含 `index.md` 和逐场景文件，单文件版按卷/章/场景拼 Markdown，TXT 去 Markdown 标记。`scope`（2.154）可选 `{kind:'all'} | {kind:'chapter', id} | {kind:'scene', id}`，章/场必须属于本作品，否则 400；范围导出只写目标章/场，目录与单文件名带范围后缀，`index.md` 多一行「范围」。`notes`/Codex/情节线/字号区间不进导出。
- 搜索：前端 `searchWritingDetail(detail, query)` 只吃已加载的当前作品详情，无独立 API；匹配章节/场景/梗概/正文，点结果切场景并 `revealText()`。
- 每日目标：`GET /api/writing/stats?projectId=` 返回 `{ projectId, dailyGoal, today, todayWords, todayGoalMet, streak, days:[{day,words,goalMet}] }`；`saveScene` 只把正向字数 delta 写 `writing_daily_stats`（本地日），导入历史正文不补记。
- 阅读输入：`GET /api/writing/readings?projectId=` 返回 `{ readings, serverNow }`；`reading/create|update|delete` 维护 `{ title, author, status:'reading'|'done'|'paused', excerpt, why, reflection }`，均返回最新 snapshot；按 `project_id` 隔离。
- 作品随记（2.212）：`GET /api/writing/notes?projectId=` 返回 `{ notes, serverNow }`；`note/create|update|delete` 维护 `{ text, tags }`，均返回最新 snapshot；`writing_notes` 按 `project_id` 隔离，删作品时一起清，空内容 400。只属于当前作品，不和全局“随记”房间混。
- 写作侧栏 AI：`POST /api/writing/ai`，`{ projectId, sceneId, mode:'review'|'brainstorm', prompt?, history? }` → `{ text, model:'deepseek-flash', mode }`。`history` 是 `{ role:'user'|'assistant', content }[]`，服务端只取最近 6 条、每条截 2000 字，插在 system 与当前场景上下文之间（2.163）。服务端只组当前作品/场景、章/前场梗概、节拍、场景备注、相关 Codex；需真实 API Key、非演示模式、预算未用完；用量 kind=`writing_ai`，不写聊天/记忆。
- 写作侧栏 AI 流式（2.155）：`POST /api/writing/ai/stream`，body 同上；返回 `text/event-stream`，事件为 `data: {"type":"chunk","text":"…"}`、`data: {"type":"done","text":"全文","model":"deepseek-flash","mode":"…"}`、`data: {"type":"error","error":"…"}`。校验与同步版一致；上游报错也走 SSE error，HTTP 状态已是 200。用量仍记 `writing_ai`（有 usage 用真值，否则估算）。
- Codex：
  - `GET /api/writing/codex?projectId=` 返回 `{ entries, relations, links, serverNow }`。
  - `POST /api/writing/codex/entry/{create,update,delete}`：`{ projectId?, kind?: 'character'|'location'|'item'|'faction'|'concept', name, aliases?, summary?, details?, custom? }`；均返回最新 snapshot。
  - `POST /api/writing/codex/relation/{create,update,delete}`：`{ projectId, fromId, toId, kind?, description? }`，两端必须同一作品。
  - `POST /api/writing/codex/{link,unlink}`：`{ projectId, entryId, sceneId, role?: 'pov'|'mentioned' }` / `{ id }`。
- 情节线：
  - `GET /api/writing/plot?projectId=` 返回 `{ plotlines, events, serverNow }`。
  - `POST /api/writing/plotline/{create,update,delete}`：`{ projectId, title, kind?: 'main'|'sub', status?, color?, summary? }` / `{ id, ... }` / `{ id }`（删线级联事件）。
  - `POST /api/writing/plot-event/{create,update,delete}`：`{ projectId, plotlineId, chapterId?, sceneId?, title, summary?, status? }`；章/场必须同一作品。
- 事件/记忆：Phase 1 不写 `memory_events`/`rooms/writing`，避免把正文带进聊天；Phase 3 再接摘要事件。
- 聊天提示词（2.138）：只把 `WritingStore.summaryLines()` 的作品名/字数/场景数并入模块状态，不读正文/设定/备注。
- 导入（2.139）：一次性脚本写 `data/imports/<时间>/report.json`（逐场字数/SHA256）+ 源文件/清单备份；导入前 `data/backups/manual-*-before-writing-import/`。

---

# 第二部分：早期规划（尚未全部实现）

> 以下是完整 app 的目标契约。传输层（HTTP / 桌面壳 IPC）待 P1 定；若有内部通道，一律采用“类型 + Zod 校验、白名单、`Result<T>` 返回”的约定。

## 3. 工具契约

Agent 工具使用 JSON Schema；后端用 Zod 再校验。示例：

### 3.1 `save_memory`

```json
{
  "name": "save_memory",
  "description": "保存一条关于用户的长期记忆。只在用户明确表达事实/偏好/边界时使用；不要保存一次性闲聊。",
  "parameters": {
    "type": "object",
    "properties": {
      "layer": { "type": "string", "enum": ["core", "episodic", "semantic", "sensitive"] },
      "text": { "type": "string", "description": "一句完整、可独立理解的话" },
      "tags": { "type": "array", "items": { "type": "string" } },
      "sensitivity": { "type": "string", "enum": ["normal", "sensitive", "private"] },
      "confidence": { "type": "number", "minimum": 0, "maximum": 1 }
    },
    "required": ["layer", "text", "sensitivity", "confidence"],
    "additionalProperties": false
  },
  "risk": "soft",
  "requiresConfirmation": false
}
```

### 3.2 `create_task`

```json
{
  "name": "create_task",
  "description": "创建一个待办。用户没有明确确认要排进日程时，不要调用；先问。",
  "parameters": {
    "type": "object",
    "properties": {
      "title": { "type": "string" },
      "dueAt": { "type": "string", "description": "ISO 8601；没有明确日期则省略" },
      "durationMin": { "type": "integer", "minimum": 5, "maximum": 720 },
      "priority": { "type": "integer", "minimum": 0, "maximum": 3 },
      "condition": {
        "type": "object",
        "properties": {
          "kind": { "type": "string", "enum": ["manual", "focus", "ai-confirm"] },
          "minutes": { "type": "integer" }
        },
        "required": ["kind"],
        "additionalProperties": false
      }
    },
    "required": ["title"],
    "additionalProperties": false
  },
  "risk": "soft",
  "requiresConfirmation": false
}
```

### 3.3 `start_timer`

```json
{
  "name": "start_timer",
  "description": "开始专注计时。若已有进行中的计时，先询问是否结束。",
  "parameters": {
    "type": "object",
    "properties": {
      "kind": { "type": "string", "enum": ["up", "down", "pomodoro"] },
      "plannedSec": { "type": "integer", "minimum": 60, "maximum": 14400 },
      "taskId": { "type": "string" }
    },
    "required": ["kind"],
    "additionalProperties": false
  },
  "risk": "soft",
  "requiresConfirmation": false
}
```

### 3.4 `search_web`

```json
{
  "name": "search_web",
  "description": "联网搜索。只在需要最新信息/资源/例句时使用；回复中必须给出链接。",
  "parameters": {
    "type": "object",
    "properties": {
      "query": { "type": "string", "maxLength": 128 },
      "count": { "type": "integer", "minimum": 1, "maximum": 10 }
    },
    "required": ["query"],
    "additionalProperties": false
  },
  "risk": "none",
  "requiresConfirmation": false
}
```

### 3.5 `delete_memory`

```json
{
  "name": "delete_memory",
  "description": "删除一条记忆。必须用户明确要求；执行前必须确认。",
  "parameters": {
    "type": "object",
    "properties": { "id": { "type": "string" } },
    "required": ["id"],
    "additionalProperties": false
  },
  "risk": "hard",
  "requiresConfirmation": true
}
```

### 3.6 工具注册表规则

- 工具描述必须写：何时用、何时不用、失败怎么办。
- 工具名唯一、动词开头、参数扁平。
- 同一功能不要暴露多个重叠工具。
- 工具结果：`{ ok, summary, data?, error? }`；`summary` 给模型看，`data` 给 UI。
- 工具超时/重试：只读可重试 1 次；写操作不自动重试（避免重复）。
- 工具幂等：`idempotencyKey = requestId + tool + argsHash`；写操作记录。

## 4. 错误码

| 码 | 含义 | 用户提示 | 可重试 |
|---|---|---|---|
| `AUTH_MISSING` | 未配置 Key | 去设置里填 API Key，或先用演示模式 | 否 |
| `AUTH_INVALID` | Key 无效 | Key 无效/已撤销，请重新生成 | 否 |
| `BALANCE_EMPTY` | 余额不足 | 去 DeepSeek 平台充值 | 否 |
| `RATE_LIMIT` | 限流 | 稍后再试 | 是 |
| `NETWORK` | 网络失败 | 检查网络/代理 | 是 |
| `TIMEOUT` | 超时 | 重试/简化请求 | 是 |
| `BUDGET_EXCEEDED` | 超过每日上限 | 提高上限或明天再试；本地功能可用（当前由 `/api/usage` + `dailyBudgetCny` 实现，聊天走 SSE error，其余接口 429） | 否 |
| `VALIDATION` | 参数不合法 | 这是程序问题；记录日志 | 否 |
| `TOOL_DENIED` | 工具被拒绝 | 用户拒绝/权限不足 | 否 |
| `CONFIRM_REQUIRED` | 需要确认 | 弹确认框 | 是（确认后） |
| `PATH_DENIED` | 路径越权 | 只能访问数据目录/已选文件 | 否 |
| `CONTENT_BLOCKED` | 内容边界 | 说明边界，提供替代 | 否 |
| `CRISIS` | 危机协议触发 | 显示求助资源 | 否 |
| `INTERNAL` | 未知错误 | 记录日志；重启试试 | 视情况 |

## 5. 确认流程

```text
模型请求危险工具
  → 后端生成 confirmId + ConfirmationRequest
  → 前端弹窗（标题/说明/影响/参数摘要）
  → 用户批准/拒绝
  → 后端执行/拒绝
  → 写 action_log（confirmed=true/false）
  → 结果回传模型
```

`ConfirmationRequest`：

```ts
interface ConfirmationRequest {
  confirmId: string;
  title: string;
  description: string;
  risk: 'soft' | 'confirm' | 'hard';
  preview?: string;        // 参数摘要，不含敏感值
  rememberable?: boolean;  // 是否允许“以后都允许”
}
```


## 6. 安全要求（规划）

- 所有入口做 Zod 校验；未知字段拒绝。
- 文件操作只接受数据根目录内的相对路径，或用户通过系统文件对话框选择的路径（保存临时授权）。
- 路径规范化后必须仍在允许根目录内；拒绝 `..`、符号链接逃逸、UNC 异常路径（Windows）。
- 不向前端暴露 `fs`、`child_process` 等原始能力。
- 外链协议白名单：`https:`、`http:`（可选）、`mailto:`；拒绝 `file:`、`javascript:`。
- 日志脱敏：API Key、Authorization、cookie、用户私密内容（咨询）不进普通日志。

## 7. 版本与兼容

- 接口不兼容变更时递增 `apiVersion`。
- 工具 schema 变更：保留旧字段至少一个版本；必要时迁移。
- 数据库 schema 变更：见 ARCHITECTURE 的迁移策略。
