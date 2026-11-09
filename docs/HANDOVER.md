# HANDOVER — 会话交接与继续开发指南

> 最后更新：2026-11-09 23:10（Asia/Shanghai）
> 用途：上下文重置 / 换新会话时，**先读这一份**，再按里面的指针去读细节文档。
> 原则：本文件只做“入口 + 当前状态 + 未完成清单 + 踩坑”，具体实现细节以 `docs/STATUS.md`（2.x 小节）、`docs/DECISIONS.md`、`docs/ARCHITECTURE.md`、`docs/API.md` 为准。

---

## 0. 新会话 5 分钟恢复清单

1. 读 `AGENTS.md`、`README.md`、本文件、`docs/STATUS.md` 的 **0.0** 和 **2.56–2.78**、`docs/DECISIONS.md` 的 **D132/D133**。
2. 确认工作区与提交：
   ```powershell
   git status --short
   git log --oneline -5
   git rev-list --count origin/main..main
   ```
   期望：工作区干净；`main` 本地领先、**未 push**（截至 2026-11-10 00:40 为 328 个提交）。
3. 跑一遍基线（约 1 分钟）：
   ```powershell
   npm run typecheck
   npm run lint
   npm test          # 190 条服务端测试
   npm run test:ui   # 15 条组件测试（Vitest + Testing Library）
   ```
4. 读第 5 节的“未完成清单”，挑一项；按“一个逻辑变更一个 commit”推进，**不 push**。
5. 如果目标 goal 处于 `blocked / round-limit`，见第 2 节恢复方法（需要用户明确说“继续”）。

---

## 1. 当前快照（2026-11-09 23:10）

| 项 | 状态 |
|---|---|
| 分支 | `main`，本地领先 `origin/main` **328** 个提交，**未 push**，工作区干净 |
| 最新提交 | 本轮 P0–P5（`git log -1`；路由拆分 + 组件测试 + L1 可选注入/回归） |
| 服务端测试 | `npm test` **205 条全过**（约 8–15 秒；含 chat-stream 4 + content 3 + memory-episodes 7 + 路由回归 4） |
| 组件测试 | `npm run test:ui` **19 条全过**（action-panel 3 + api-url 2 + notes-room 4 + language-room 3 + settings-modal 3 + calendar-room 2 + memory-settings 2） |
| 静态检查 | `npm run lint` **0 告警**（最近一次 184 文件；以命令输出为准） |
| 构建 | `npm run build` 通过；主包约 **357KB**（房间已懒加载；P1 后 +10KB） |
| 打包烟测 | `npm run build:app && npm run verify:package` 通过 |
| 安装版 exe | `%LOCALAPPDATA%\PersonaHub\app\persona-hub.exe`，**2026-11-09 18:40**，SHA256 `7F740A51D596DB2DA7296FA3822A7BC983DFCCAF7791A7B4A672821E3DC5FAF9`（`lib.rs` 自 18:40 后未改，exe 没变） |
| 安装版资源 | `%LOCALAPPDATA%\PersonaHub\app\app`，**2026-11-09 22:52**（已包含 2.78 媒体 token 修复、routes/data、routes/chat、routes/language-ai 等） |
| 便携包 | `%LOCALAPPDATA%\PersonaHub\PersonaHub-portable.zip`，**2026-11-09 20:15**，923 项 / 41,703,587 字节 —— **已落后于安装版资源**（缺 2.78 及之后改动），分发前需重打 |
| 运行中 | `persona-hub` 进程（22:55 启动，资源 22:52），三个窗口：主窗 / 桌宠 / 气泡 |
| CI | `.github/workflows/test.yml` 已含 lint/build/build:app/verify/test/test:ui + Windows/Rust job；**尚未在 GitHub 跑过（未 push）** |
| 目标 goal | `goal-3d86de19-9688-42b0-b786-0d2c67f6b317`，revision 5，**blocked（round-limit，16/16 轮用满），disarmed**；新一轮需用户说“继续”后恢复（见第 2 节） |

> 注意：`index.mts` 当前约 **1.6k 行**（从 3,339 降下来）；除 `/api/health` 外 API 都已拆到 `server/routes/`，`/api/chat` 流式主流程在 `chat-stream.ts`。`index.mts` 现在主要是启动、静态服务、host/token/CORS、DB/store 初始化、`completeDeepSeek`、`serveLocalFile` 等基础层。

---

## 2. 目标与轮次（重要）

当前 goal：

- id：`goal-3d86de19-9688-42b0-b786-0d2c67f6b317`
- objective：继续按 D132 推进剩余项（自动备份/恢复、拆 chat/language/calendar 路由、Query/Zustand 铺开、组件测试与 Biome、content pack 与记忆 L1；每批 typecheck/test/build 验证并本地提交，不 push；安装版/便携包在里程碑重建）。
- 状态：`blocked`，`blockedReason.code = round-limit`（配置上限 16 轮已用满），activation `disarmed`。

**恢复方法（需要用户当下明确说“继续”或“恢复目标”）**：

1. `get_goal` 拿到最新 `id/revision`；
2. `update_goal`，`action: "edit"`，同一 objective、把 `maxGoalRounds` 调大（例如 40）——`edit` 需要直接的人类请求；
3. `update_goal`，`action: "resume"`；
4. 之后每轮按本文件第 5 节推进。

如果用户不想继续旧 goal，也可以直接 `create_goal` 新目标；但**不要**在未获授权时 push / 重建安装包 / 改发布流程。

---

## 3. 已完成的工作（按主题，细节见 STATUS）

| 主题 | 内容 | STATUS |
|---|---|---|
| 高危 bug | 定时消息先写后 ack、静态文件流错误处理、忘记队列封顶、`build:app` 新鲜度守卫、FSRS Good、日历提前提醒窗口、海南教学周 1–6、outbox 事务+origin 幂等、行动确认 CAS/中断恢复、随记敏感硬过滤、记忆重建单文件失败、Origin 收紧、SQLite PRAGMA/迁移/索引 | 2.57–2.62 |
| 数据主权 | 手动/自动每日备份（保留 7 天；自动不带 52MB 海南）、备份范围补全（海南/雅思错题/聊天归档）、设置里“恢复（重启后生效）”、启动时在 DB 打开前替换、旧数据留 `pre-restore-*` | 2.68 |
| 基础模块 | `http.ts` / `errors.ts` / `validation.ts` / `schemas.ts`（Zod）/ `text.ts`；路由依赖注入模式 | 2.63–2.64 |
| 路由拆分 | `routes/actions.ts`、`calendar.ts`、`language.ts`（24 纯本地）、`language-ai.ts`（12 模型）、`chat.ts`（流式/历史/取消）、`data.ts`；`server/chat-stream.ts` 承接 `/api/chat` 主流程 | 2.71–2.80 |
| 前端架构 | TanStack Query：`FocusRoom`、`CalendarRoom`、`NotesRoom`、`LanguageRoom`、设置文件页备份；Zustand persist：`focusPrefs` + `notesPrefs`；房间 `React.lazy`（主包约 357KB）；按房间拆 CSS | 2.65–2.66, 2.69, 2.72, 2.80 |
| 内存 | 主窗/桌宠/气泡共享一个 WebView2 用户数据目录：安装版约 1.15GB → **752.7MB**，WebView2 998.6→560.4MB | 2.67 |
| 工程化 | Biome 2.6.6（基础规则、0 告警）、`scripts/verify-package.mjs` 打包烟测、CI（lint/build/verify/Windows/Rust/TZ）、Vitest + happy-dom + Testing Library（5 条 UI 测试） | 2.70, 2.77 |
| 发布版媒体 401 | `<img>/<audio>/PDF` 不能带 header：新增 `src/renderer/src/apiUrl.ts` 的 `apiAssetUrl()`（query token），海南/雅思所有媒体统一走它；安装版 CDP 实测 7 页图 + 音频正常 | 2.78 |

**最近的提交（便于 `git log` 对照）**：

```
bb3504a 修复: 发布版海南 MOS/雅思媒体 URL 补 API token
72ec208 文档: 记录组件测试落地
a0e457d 测试: 接入 Vitest + Testing Library, 首个 ActionPanel 组件测试
1868425 文档: 记录 data 路由拆分
f8b2aeb 架构: 拆出 data/settings 路由(13 个)
5b35a17 文档: 记录 chat 历史路由拆分
7b06f2c 架构: 拆出 chat 历史/取消路由
75f094f 架构: 拆出 language-ai 路由, 外语 32 个路由全部拆完
f55ce32 文档: 记录 language-ai 路由拆分
```

---

## 4. 当前架构地图

### 4.1 服务端（`server/`）

```
index.mts                 入口：静态服务、host/origin/token、路由分发、启动/定时器
chat-stream.ts            /api/chat 流式主流程 + SSE/取消 + 专用 helper（ctx 注入）
http.ts                   json(res, status, body)
errors.ts                 HttpError
validation.ts             parseBody(schema, body)
schemas.ts                Zod：chat send、settings、chat history、language review、action confirm/cancel
backup.ts                 备份/自动备份/恢复标记/启动时替换
text.ts                   clampText
routes/actions.ts         /api/actions*（列表/确认/取消），依赖注入 actionStore/readBody/executeAction
routes/calendar.ts        /api/calendar*（含经期虚拟事件）
routes/language.ts        24 个纯本地外语路由
routes/language-ai.ts     12 个模型/提示词外语路由（output/errors/weekly/reading/writing）
routes/chat.ts            /api/chat（流式）、/api/chat/history、/chat/history/clear、/api/cancel
routes/content.ts         GET /api/content
routes/focus.ts           /api/focus*（状态/开始/暂停/继续/结束）
routes/schedule.ts        /api/schedule*（任务列表/建/改/删）
routes/notes.ts           /api/notes*（随记列表/建/改/删）
routes/cycle.ts           /api/cycle*（经期历史/增删改清空）
routes/learning.ts        /api/feedback + /api/learning*
routes/memory.ts          /api/memory*（快照/重建/上下文/demo/更新/抽取）
routes/debug.ts           /api/debug*（patch 列表/提案/预览/应用/停用/启用）
routes/proactive.ts       /api/proactive + /api/events（主动消息/SSE）
routes/hainan.ts          /api/hainan*（进度/MOS 页图音频/判分/草稿/评估）
routes/ielts.ts           /api/ielts*（本地真题索引/媒体/判分/写作/错题）
routes/data.ts            备份/导出/设置/偏好/主题/天气/用量（13 个）
```

**路由拆分约定**（新拆一组时照抄）：

```ts
export interface XxxRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  /* 需要什么注入什么，不要在新文件里 import index.mts */
}
export async function handleXxxRoute(
  ctx: XxxRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (!p.startsWith('/api/xxx')) return false;
  if (method === 'GET' && p === '/api/xxx') { json(res, 200, ...); return true; }
  return false;
}
```

index 里在合适位置：
```ts
if (await handleXxxRoute({ ...依赖 }, req, res, url)) return;
```

### 4.2 渲染层（`src/renderer/src/`）

- `App.tsx`：房间懒加载（`React.lazy` + `Suspense`），聊天同步加载。
- `main.tsx`：`QueryClientProvider`（retry 0、不随窗口聚焦重拉、staleTime 10s）。
- `FocusRoom.tsx`：`useQuery(['focus'])` 5s / `['schedule']` 30s stale + `setQueryData`；Zustand `store/focusPrefs.ts`。
- `CalendarRoom.tsx`：`useQuery(['calendar', startISO, endISO])`，`schedule` 共用 `['schedule']`；`datesSet` 只在范围变化时 `setRange`（避免 React #185）。
- `NotesRoom.tsx`：`useQuery(['notes'])` + `useMutation`（发布/编辑/删除直接 `setQueryData`）；筛选偏好 `store/notesPrefs.ts`。
- `LanguageRoom.tsx`：`useQuery(['language-state'])`（`staleTime: 0`，写操作 `applySnapshot` 回写，重进会重拉）+ `['language-cards']` + `['language-today']`；queue/groups/form 仍本地，首次数据用 `hydratedRef` 灌入。
- `SettingsModal.tsx`：文件页 `['backups']` + 备份/恢复 mutation；主设置表单仍由 App 管。
- `webLab.ts`：所有 `fetch` 带 `X-Persona-Token`；`apiUrl.ts` 的 `apiAssetUrl()` 专供 `<img>/<audio>/PDF`（**新增媒体 URL 必须用它**）。
- `styles.css` 只是 `@import` 入口，实际样式在 `styles/*.css`。

### 4.3 测试

- 服务端：`tests/*.test.mts`，用 `node --experimental-strip-types --test`，**文件列表硬编码在 `package.json` 的 `test` 脚本里**——新增服务端测试必须把文件追加进这个列表。
- 组件：`tests/ui/*.test.tsx`，由 `vitest.config.mts` 的 glob 自动收（`tests/ui/**/*.test.tsx`），`tests/ui/setup.ts` 显式 `afterEach(cleanup)`。
- 断言：**不要用 `toBeInTheDocument()`**（jest-dom 的 vitest 类型增强在 tsc 下没生效），用 `toBeTruthy()` / `toBeNull()`；`jest-dom` 包仍装着，可后续单独修类型。

---

## 5. 接下来做什么（优先级从高到低）

### P0 — `/api/chat` 流式主流程拆出（已完成，STATUS 2.79）

- **位置**：`server/chat-stream.ts`（`handleChatStream` + `ChatStreamContext`），路由在 `server/routes/chat.ts`。
- **依赖清单**：`controllers`、`scheduledStore`、`loadSettings`、`resolveApiKey`、`getPersonaText`、`loadPreferences`、`ensureWeather`、`activePatches`、`stores`（learning/memory/calendar/schedule/focus/language/cycle/note/action）、`budgetBlocked`、`budgetError`、`actionContext`、`recordUsage`。
- **验收**：`tests/chat-stream.test.mts` 4 条（localTimeReply/toHistory/演示 SSE/cancel）；`npm test` 190 条；typecheck/lint/build/build:app/verify:package 通过；安装版本轮未重建。
- **风险**：SSE 的 `res.on('close')`/`try-finally` 生命周期、`recordUsage` 必须回 index 的唯一 UsageStore、工具确认卡需要真 Key 才能回归。

### P1 — TanStack Query / Zustand 继续铺开（已完成，STATUS 2.80）

1. **NotesRoom（已完成）**：`useQuery(['notes'])` + mutation + `setQueryData`；筛选偏好 Zustand `notesPrefs`。
2. **LanguageRoom（已完成首屏/写回 + 回归）**：`['language-state']`（`staleTime: 0`，写操作 `applySnapshot` 回写；重进等 `isFetchedAfterMount` 再灌 queue/form）+ cards/today 独立查询；3 条组件测试（保存切雅思、评分、重进重拉）。
3. **设置页（部分完成）**：文件页备份列表/备份/恢复已迁 Query；主设置表单仍由 App 的 settings/form 管，未改成全局 query（避免 onboardingVersion 缓存争议，后续单独评估）。
- **剩余**：Settings 主表单 query 化待评估；LanguageRoom 的 Phrasebank/海南分支仍靠 headless。

### P2 — content pack（已完成只读目录，STATUS 2.82）

- **新增** `server/content/catalog.ts`（Zod `ContentPackSchema`）+ `server/routes/content.ts`（`GET /api/content`）。
- **范围**：5 个内置词表 + 12 个海南周词表（`hidden:true`）+ 12 个 EAP/ACW 周课程 = 29 包；只登记 `source/license/entriesPath`，不搬数据、不读 `data/ielts-pages`/`data/hainan`。
- **许可**：雅思 MIT；Phrasebank University of Manchester（个人学习）；海南课程资料仅本机。新增内容必须先补 source/license。
- **剩余**：前端还没接 catalog；`entriesPath` 是仓库路径/锚点，不是 HTTP URL。下一步可做“按 kind 加载”或继续 P3。

### P3 — 记忆 L1（第一/二阶段完成，STATUS 2.83–2.84）

- **已完成**：`memory_episodes` 表 + schema v2；`server/memory-episodes.ts` 校验/中文 bigram/评分/敏感过滤/capture 纯函数；`MemoryStore.insertEpisode/episodes/searchEpisodes/hasEpisodeOverlap`。`/api/memory/extract` 成功后写一条本地情节摘要（只用户普通消息、≤600 字、窗口重叠跳过、sensitive 标记）；`MemoryExtractResult` 增加可选 `episodeId`。`contextPack.episodes` 返回最近 ≤3 条 normal 短行；设置 `memoryEpisodesEnabled`（默认 false，且 memoryEnabled 必须为 true）开启后只注入最近 2 条 normal 到提示词。
- **未接**：用户查看/删除 UI、模型改写摘要。
- **下一步**：保持默认关；如要默认开，先做注入前后对比/检索评测（敏感不召回、过期不召回、一次性闲聊不记），再决定。

### P4 — 剩余路由拆分（已完成，STATUS 2.86–2.93）

- **已完成**：`focus`、`schedule`、`notes`、`cycle`、`learning`、`memory`、`debug`、`proactive/events`、`hainan`、`ielts`；`index.mts` 2,437 → **1,589 行**。
- **剩余**：只有 `/api/health` 故意留在 index；其余 API 都已拆到 `server/routes/`。
- 下一步回到 **P5 工程化**：组件测试补齐（CalendarRoom/Settings）、Biome format 全仓、a11y/hooks 规则分批；或评估 L1 `contextPack` 是否注入提示词。

`index.mts` 里剩余路由组（粗略计数，`Select-String` 复核）：

```
/api/ielts 18、/api/hainan 7、/api/memory 6、/api/debug 6、/api/focus 5、
/api/cycle 5、/api/schedule 4、/api/learning 4、/api/notes 4、
/api/feedback 1、/api/proactive 1、/api/events 1（`/api/chat` 已拆到 chat-stream）
```

推荐顺序：`focus`/`schedule`/`notes`/`cycle`（纯 store + 少量 settings）→ `memory`（需 memoryStore/settings/模型）→ `hainan`/`ielts`（文件/媒体/索引，依赖多）→ `debug`（persona patch，最后）。
每拆一组都要：typecheck/lint/test/build/verify:package，并检查 index 里不再使用的 import。

### P5 — 工程化收尾

- **已完成**：SettingsModal 文件页 3 条 + CalendarRoom 2 条 + MemorySettings 2 条组件测试，`test:ui` 19 条；`buildSystemPrompt` 情节段也有 1 条回归。
- **React a11y/hooks 规则**：Biome 目前只开 5 条安全规则；开 `recommended` 有约 54 个历史错误（button 键盘事件、autoFocus、数组 index key、hooks 依赖等）。建议按文件分批修，修完再逐步开规则，不要一次全开导致 CI 红。
- **全仓 `biome format`**：`format:check` 目前会报大量历史格式差异；单独一个 commit 做，避免混进功能提交。
- **更多组件测试**：
  - `LanguageRoom`：已有 3 条（保存切雅思、评分、重进重拉）；Phrasebank/海南分支仍可补。
  - `CalendarRoom`：翻月两次后标题/请求 key 正确（2.72 回归）。
  - `SettingsModal`：备份列表 + “恢复（重启后生效）”提示。
- **CI**：目前只有本地验证；push 后要盯 Ubuntu 的 `build:app/verify:package` 和 Windows job 是否绿。

### P6 — 发布/安装（里程碑再做）

- 便携包 **20:15 已过期**：先按第 6.4 节重打，再分发。
- NSIS 安装包尚未验证（首次构建要联网下载工具链，之前卡在 GitHub 下载）。
- Windows 系统通知、气泡 E2E 复验、可选“完全绿色”数据目录仍在收尾列表（STATUS 4.3）。

---

## 6. 验证、构建、安装、便携包

### 6.1 基线

```powershell
npm run typecheck
npm run lint
npm test
npm run test:ui
npm run build
npm run build:app
npm run verify:package
```

`build:app` 有新鲜度守卫：`out/renderer` 必须比 `src/renderer`、`src/shared`、`server`、`persona.md` 新，否则直接退出 1；所以先 `npm run build`。

### 6.2 开发模式

```powershell
npm start                      # Node sidecar（默认端口见 server/index.mts）
start-persona-hub-app.cmd       # Tauri 开发壳（会连外部 4173 服务）
```

临时数据目录 + 不自动开浏览器（避免污染真实数据）：

```powershell
$env:PERSONA_DATA_DIR = Join-Path $env:TEMP 'ph-test'
$env:PORT = '4199'; $env:NO_OPEN = '1'
npm start
```

### 6.3 重建安装版

```powershell
$env:CARGO_TARGET_DIR = Join-Path $env:LOCALAPPDATA 'PersonaHub\build'
$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
npm run tauri build -- --no-bundle
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-windows.ps1 -Launch
```

- **如果 `lib.rs` 没改**（只改 server/renderer），可以走“资源热更新”而不编译 exe：
  ```powershell
  Get-Process persona-hub -ErrorAction SilentlyContinue | Stop-Process -Force
  # 注意先 build + build:app
  $install = Join-Path $env:LOCALAPPDATA 'PersonaHub\app'
  Remove-Item -Recurse -Force (Join-Path $install 'app')
  Copy-Item -Recurse -Force 'src-tauri\resources\app' (Join-Path $install 'app')
  Start-Process (Join-Path $install 'persona-hub.exe') -WindowStyle Hidden
  ```
  这也适用于 `npm run tauri build` 卡在 `Compiling persona-hub` 的情况（实测 rustc 可能长时间无进展）。
- exe 期望 SHA256：`7F740A51D596DB2DA7296FA3822A7BC983DFCCAF7791A7B4A672821E3DC5FAF9`（18:40 构建，lib.rs 未改前不要期待它变化）。

### 6.4 重打便携包（20:15 那份已过期）

```powershell
$stage = Join-Path $env:TEMP 'ph-portable-stage'
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Path $stage | Out-Null
Copy-Item -Recurse -Force 'src-tauri\resources\app' (Join-Path $stage 'app')
$install = Join-Path $env:LOCALAPPDATA 'PersonaHub\app'
Copy-Item -Force (Join-Path $install 'persona-hub.exe') $stage
Copy-Item -Force (Join-Path $install 'PersonaHub.ico') $stage
Copy-Item -Force (Join-Path $install 'pet.ico') $stage
$zip = Join-Path $env:LOCALAPPDATA 'PersonaHub\PersonaHub-portable.zip'
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -CompressionLevel Optimal -Force
Remove-Item -Recurse -Force $stage
```

- 便携包仍使用 `%LOCALAPPDATA%\PersonaHub\data`，不是完全绿色版。
- 不要把 `data/hainan`（约 52MB 版权文件）打进包。

### 6.5 安装版 token / CDP 冒烟

- 主窗/桌宠/气泡都注入 `window.__PERSONA_API_TOKEN__`（32 位）。
- 带 `X-Persona-Token` 请求 `/api/settings` → 200；不带 → 401；桌宠 `/api/focus` 同理。
- 媒体 URL 必须带 `?token=`（`apiAssetUrl`），否则安装版 401 / 裂图。
- headless 验证套路：`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>` 启安装版，`fetch http://127.0.0.1:<port>/json/list` 找 page，用 CDP `Runtime.evaluate`；临时数据目录 + `PERSONA_API_TOKEN` 可做开发版等价测试。

---

## 7. 环境 / 踩坑（必读）

1. **不要在 PowerShell 里用 `Set-Content` 改源码**：会把 UTF-8 中文写成 GBK/乱码（本会话踩过两次，一次 `routes/language-ai.ts`、一次 `tests/ui/action-panel.test.tsx`）。改源码只用 `edit`/`write` 工具，或 Node `fs.writeFileSync(path, text, 'utf8')`。`Get-Content` 在控制台显示乱码不代表文件坏，**以 `read` 工具为准**。
2. **npm 新依赖**：直连 registry 多次卡住（vitest/testing-library 卡了 3 次）；用国内镜像可解：
   ```powershell
   npm install -D <pkg> --registry=https://registry.npmmirror.com --no-audit --no-fund
   ```
   装完检查 `git status` 只改 `package.json` + `package-lock.json`。
3. **`npm run typecheck` 偶尔卡住**（node 进程低 CPU、>7 分钟）：终止本次启动的 node 子进程再重跑；不要等它自己好。
4. **`cargo build` 可能卡在 `Compiling persona-hub`**（rustc 长时间无进展）：可终止后走 6.3 的“资源热更新”；不要反复重试浪费时间。
5. **安装资源前必须停 app**：`Get-Process persona-hub | Stop-Process`，否则文件占用/半覆盖。
6. **测试冷知识**：`node:sqlite` 在 Node 24 导出的是 `DatabaseSync` 不是 `Database`；服务端测试用临时目录，别读真实 `data/`。
7. **旧 WebView2 配置目录**：`webview-pet`、`webview-bubble` 旧缓存约 140MB，确认 app 已改用共享 `webview` 后可手动删，不影响数据。
8. **备份/恢复**：备份是复制 sqlite + `-wal` + `-shm`，不是 `VACUUM INTO`，运行中做备份可能拿到近似一致快照；恢复要重启，旧数据在 `backups/pre-restore-<stamp>/`。
9. **媒体 URL**：任何 `<img>/<audio>/<video>/<a href>` 指向 `/api/...` 都必须 `apiAssetUrl()`；`fetch` 才用 `authHeaders()`。
10. **UI 测试 cleanup**：`globals:false` 时必须 `afterEach(cleanup)`，否则 DOM 跨用例累积导致 `getByText` 找到多个。
11. **goal 轮次**：round-limit 后 goal 会 blocked/disarmed，必须用户明确说继续再 edit+resume。
12. **提交纪律**：本地 commit、不 push；提交信息写真实意图；不要把构建产物/`out/`/`node_modules`/`.env`/`data/` 提交；贡献者只署用户本人，**不要加 co-author**。

---

## 8. 数据与本地状态

- 数据根：`%LOCALAPPDATA%\PersonaHub\data`
  - `config/`（settings、偏好、scheduler state、API Key）
  - `memory/`（Markdown 卡片）+ `memory.sqlite*`
  - `chat.json`、`chat-archive/`
  - `learning/`、`notes/`、`cycle`、`calendar` 等
  - `hainan/`：海南课程 PDF/音频（私有大文件，gitignore，不进安装包）
  - `backups/`：`manual-*`、`auto-YYYY-MM-DD`（保留 7 天）、`pre-restore-*`
  - `exports/`、`logs/`（`sidecar.log`，>5MB 重建）
- 真实 API Key 在 `.env` 或设置里；**不要读取/提交/写进文档**。
- 安装版 `PERSONA_DATA_DIR` 由 Tauri 注入；便携包也用同一数据目录。
- 当前机器真实数据不要删；测试一律用 `PERSONA_DATA_DIR` 临时目录。

---

## 9. 用户偏好与边界（务必遵守）

- 用户要求：**中等重构、小步走**；每批 `typecheck/test/build` 验证并本地提交；**不 push**（除非用户明确授权）；安装版/便携包在里程碑再重建。
- 用户明确说过：“现在还没开发好，打安装包以后每次更新还要变，我想的是做好了之后再打 updater”；不要主动做 updater。
- 功能问题先修 bug；新功能要等用户确认（“bug 修完了再问”）。
- 不要引入大依赖/框架（Hono/ORM 已否决；已装：Zod、TanStack Query、Zustand、Biome、Vitest 系列）。
- 中文 UI/文案；隐私与 R18 硬边界不能松；不要把未实现能力写进聊天承诺。
- 文档必须随代码更新（STATUS 新增编号小节 + ARCHITECTURE/API/README 对应处）。

---

## 10. 已知遗留风险 / 次要审计项（未验证先别改）

- **content pack 未开始**：词表/课程数据仍分散在 `server/decks/*`、`server/hainan*.ts`、`src/shared/hainan.ts`；先设计只读 catalog，再谈迁移。
- **记忆 L1 第一/二阶段已做**：`memory_episodes` + 纯函数/Store + extract 后本地摘要（STATUS 2.83–2.84）；contextPack 注入、用户 UI 仍未接。
- **IELTS/海南路径**：`D:\BaiduNetdiskDownload` 默认路径是机器相关的（README/代码已有）；雅思“15–20”与部分文档“15–22”存在口径差，动手前用 `server/ielts-library.ts` 实际扫描逻辑核对。
- **index.mts 剩余路由**：IELTS/Hainan 依赖多、`/api/chat` 未拆；拆的时候注意 SSE/媒体/文件流。
- **Biome a11y/hooks**：约 54 个历史错误（按钮键盘可达性、autoFocus、数组 index key、hooks 依赖、嵌套 hook 等），未修；不要一次开全量规则。
- **全仓格式化**：未执行；`format:check` 会报大量差异。
- **组件测试覆盖**：ActionPanel + apiUrl + NotesRoom + LanguageRoom + SettingsModal files + CalendarRoom（FullCalendar mock）。
- **CI**：未 push，GitHub Actions 从未真正跑过；push 后先看 Ubuntu + Windows job。
- **便携包 20:15 过期**；NSIS 安装包未验证；Windows 通知/气泡 E2E/绿色版仍在收尾。
- **次要架构重复**：时间/日期工具、雅思 book 列表、练习 kind 注册、海南 JSON 存储等仍有多处重复（审计里提过，未动）；改前先 grep 确认调用面。

---

## 11. 文档与代码索引

```
AGENTS.md                 开发规范（先读）
README.md                 功能总览与当前状态
docs/STATUS.md            0.0 最新交接 + 2.56–2.78 逐条变更 + 3 注意事项 + 4 收尾项
docs/DECISIONS.md         D132（方向）/ D133（共享 WebView2）等决策
docs/ARCHITECTURE.md      A1–A15 架构、模块、路由、测试、构建约定
docs/API.md               所有 /api 路由与请求/响应
docs/MEMORY.md            M0/M1/L1 记忆设计
docs/SECURITY.md          Host/Origin/token/隐私边界
docs/QUICK_START.md       启动/环境
docs/HANDOVER.md          本文件
server/index.mts          入口 + 剩余路由
server/chat-stream.ts     /api/chat 流式主流程
server/memory-episodes.ts L1 情节记忆纯函数
server/content/catalog.ts 只读内容包目录
server/routes/content.ts  GET /api/content
server/routes/*.ts        已拆路由（actions/calendar/language/language-ai/chat/content/focus/schedule/notes/cycle/learning/memory/debug/proactive/hainan/ielts/data）
server/backup.ts          备份/恢复
src/renderer/src/apiUrl.ts  媒体 URL token
src/renderer/src/components/CalendarRoom.tsx / FocusRoom.tsx / LanguageRoom.tsx / NotesRoom.tsx
src/renderer/src/store/focusPrefs.ts
vitest.config.mts + tests/ui/
scripts/verify-package.mjs
scripts/install-windows.ps1
```

---

## 12. 交接检查清单（新会话动手前）

- [ ] `git status` 干净；`git log -5` 与第 1 节一致；没有意外 untracked。
- [ ] `npm run typecheck` / `npm run lint` / `npm test` / `npm run test:ui` 全绿（或已知失败原因）。
- [ ] 读第 5 节选中的任务，确认涉及文件与依赖；先读对应 STATUS 小节和代码。
- [ ] 改完：typecheck → lint → test → test:ui（如涉及 UI）→ build → build:app → verify:package。
- [ ] 文档更新（STATUS 新小节编号 + ARCHITECTURE/API/README 如涉及）。
- [ ] 本地 commit（一个逻辑一个提交），**不 push**；向用户汇报验证结果与未完成风险。
