# HANDOVER — 会话交接与继续开发指南

> 最后更新：2026-11-10 01:05（Asia/Shanghai）
> 状态：上一轮目标已 **complete**（15/15 轮，`goal-0cb376b6-773d-4893-be18-b3b844d4a0cb`）；新会话从这里开始，不要恢复旧 goal。
> 用途：上下文重置 / 换新会话时，**先读本节**，再按指针读细节。
> 原则：本文件只做“入口 + 当前状态 + 未完成清单 + 踩坑”；具体实现细节以 `docs/STATUS.md`（2.x 小节）、`docs/DECISIONS.md`、`docs/ARCHITECTURE.md`、`docs/API.md` 为准。

---

## 0. 新会话入口（2026-11-10 01:05 收束版）

### 0.1 一句话状态

P0–P4 已全部完成，P5 的组件测试与 a11y 已落地；`server/index.mts` 只剩 `/api/health` 一个内联 API，其余路由都在 `server/routes/`。当前**唯一明确的 P5 遗留**是全仓 `biome format`。所有改动已本地提交，**未 push**。

### 0.2 5 分钟开工（先跑，别先改）

```powershell
git status --short          # 期望：空
git log --oneline -5
git rev-list --count origin/main..main
npm run typecheck
npm run lint                # 期望：184 文件 0 告警（a11y.recommended 已开）
npm test                    # 期望：205 条全过
npm run test:ui             # 期望：19 条全过
```

如果只是继续做小改动，不必先跑 complete build；提交前至少跑 typecheck/lint/test/test:ui，涉及渲染层再跑 build。

### 0.3 本会话已完成（P0–P5）

| 阶段 | 结果 | 关键文件 / 测试 |
|---|---|---|
| P0 | `/api/chat` 流式主流程拆出 | `server/chat-stream.ts`、`server/routes/chat.ts`、`tests/chat-stream.test.mts`（4 条） |
| P1 | TanStack Query + Zustand 铺到随记/外语/设置文件页 | `NotesRoom.tsx`、`LanguageRoom.tsx`、`SettingsModal.tsx`、`store/notesPrefs.ts`；UI 测试覆盖 |
| P2 | content pack 只读目录 | `server/content/catalog.ts`、`server/routes/content.ts`、`tests/content.test.mts`（3 条） |
| P3 | L1 情节记忆 + 可选注入 | `server/memory-episodes.ts`、`server/memory.ts`（schema v2）、`memoryEpisodesEnabled`（默认 false）、`tests/memory-episodes.test.mts`（7 条） |
| P4 | 全部主要路由拆分（除 health） | `server/routes/{actions,calendar,language,language-ai,chat,content,focus,schedule,notes,cycle,learning,memory,debug,proactive,hainan,ielts,data}.ts`；`index.mts` 2,437 → 1,594 行 |
| P5 | 组件测试 + a11y | SettingsModal 3、CalendarRoom 2、MemorySettings 2；`biome.json` 开 `a11y.recommended`，全仓 0 告警 |

关键数字：`npm test` **205**、`npm run test:ui` **19**、lint **184 文件 0 告警**、`index.mts` **1,594 行**。

### 0.4 下一会话待办（按优先级）

1. **全仓格式化（唯一明确 P5 遗留）**
   - 现状：`npm run format:check` 会报大量历史格式差异；功能提交里没有混入全仓格式化。
   - 做法：单独一个 commit，先 `npm run format`（即 `biome format --write src server tests scripts`），再跑 `npm run typecheck && npm run lint && npm test && npm run test:ui && npm run build && npm run build:app && npm run verify:package`。
   - 注意：diff 可能很大，必须单独提交，不要和功能改动混在一起；不要格式化 `out/`、`src-tauri/resources/`、`node_modules/`、`data/`。

2. **L1 情节注入评测（功能已可用，默认关）**
   - 当前：`memoryEpisodesEnabled` 默认 false；只有同时 `memoryEnabled=true` 才注入；最多 2 条 `normal`，敏感/私密/归档默认排除；提示词在 `buildSystemPrompt` 的【最近情节（只作背景）】段。
   - 需要评估：敏感不召回、过期情节不召回、一次性闲聊不记、查询相关度、token 预算、是否值得默认开。
   - 涉及文件：`server/memory-episodes.ts`、`server/memory.ts`、`server/chat-stream.ts`、`server/persona.ts`、`MemorySettings.tsx`；测试 `tests/memory-episodes.test.mts`、`tests/ui/memory-settings.test.tsx`。
   - 不要在没有评测/用户确认时把默认值改成 true。

3. **真实模型分支手工回归（自动测试不调模型）**
   - `/api/chat` 真实 DeepSeek 流式、取消、工具确认卡；`/api/ielts/writing/review` 模型 JSON 批改；`/api/memory/extract` 的 L1 写入与 `episodeId`；`/api/debug/propose|preview`。
   - 用临时 `PERSONA_DATA_DIR` + `NO_OPEN=1`；只有用户明确授权才可用真实 Key。不要读/提交真实 `data/`、`.env`。
   - 自动测试只覆盖演示/早退/参数分支；502/JSON 解析失败、真实 SSE 仍靠手工。

4. **Settings 主表单是否 Query 化（P1 唯一未完成点）**
   - 文件页备份已 Query 化；主设置表单仍由 `App.tsx` 的 `settings/form` 受控。
   - 若迁移，先评估 `onboardingVersion` 缓存、保存后 form 回填、首次引导重置；现有 `tests/ui/settings-modal.test.tsx` 只覆盖文件页。

5. **安装版 / 便携包（里程碑再做，不要现在主动重建）**
   - 当前 staged 资源 `src-tauri/resources/app` 是 **2026-11-10 00:42**，已包含全部最新代码。
   - 已安装 `%LOCALAPPDATA%\PersonaHub\app\app` 仍是 **2026-11-09 22:52**，落后；exe 仍是 **18:40**（`lib.rs` 未改，exe 不需要变）。
   - 便携包 `%LOCALAPPDATA%\PersonaHub\PersonaHub-portable.zip` 仍是 **20:15**，已过期。
   - 重建命令见第 6.3/6.4 节；复制前先停 `persona-hub` 进程；不要在未获用户同意时重建/分发。

6. **CI / push**
   - 本地领先 `origin/main` 约 330 个提交，**未 push**；GitHub Actions 从未真正跑过。
   - 只有用户明确授权才能 push；push 后先看 Ubuntu 的 `build:app/verify:package` 和 Windows/Rust job。
   - NSIS 安装包仍未验证。

7. **a11y 豁免复核**
   - 现在 `a11y.recommended` 已开且 0 告警；但有几处 `biome-ignore`：
     - IELTS 页图 `onError`（3 个文件，加载失败兜底，不是交互）
     - MOS/雅思听力 `<audio>` 无字幕轨（2 个文件）
     - Notes 视觉卡片单选、InputPanel 只读正文 `role=textbox`、App 消息项/反馈行容器
   - 如果以后要更严格，优先补真实字幕/把视觉单选换成原生 radio；不要直接删豁免。

8. **已知架构重复（未动）**
   - 时间/日期工具、雅思 book 列表、练习 kind 注册、海南 JSON 存储仍有多处重复；改前先 grep 调用面，别顺手重构。

9. **文档**
   - `docs/STATUS.md` 最新到 **2.98**；`docs/API.md` 已补 `memoryEpisodesEnabled`；`docs/MEMORY.md` 已写 L1 可选注入；`docs/ARCHITECTURE.md` 已写路由/测试/a11y。
   - 每次功能提交同步更新 STATUS 对应小节；不要只改代码不改文档。

### 0.5 不能破坏的约定（重要）

1. **不 push**：除非用户当下明确授权；Agent 只做本地 commit。
2. **一个逻辑变更一个 commit**；提交信息写真实意图，不写 `update`/`fix`/`misc`；不加 co-author。
3. **媒体 URL**：任何 `<img>/<audio>/<video>/<a href>` 指向 `/api/...` 都必须用 `src/renderer/src/apiUrl.ts` 的 `apiAssetUrl()`（query token）；`fetch` 才用 `authHeaders()`。否则安装版 401/裂图。
4. **路由拆分约定**：`handleXxxRoute(ctx, req, res, url): Promise<boolean>`；依赖通过 ctx 注入，不要在新文件 import `index.mts`；路径/错误文案保持原样；`/api/health` 故意留在 index。
5. **聊天用量**：`chat-stream` 的 `recordUsage` 必须回调 index 的唯一 UsageStore，不要在模块里 new；预算/Key 校验顺序不要改。
6. **L1 敏感边界**：`memoryEpisodesEnabled` 必须与 `memoryEnabled` 同时为真才注入；默认 false；只取 normal、最多 2 条；不要把 sensitive/private/archived 放进提示词。
7. **服务端测试文件列表硬编码**在 `package.json` 的 `test` 脚本里；新增 `tests/*.test.mts` 必须把它加进列表，否则 `npm test` 不会跑。
8. **UI 测试**：`tests/ui/**/*.test.tsx` 由 Vitest glob 自动收；断言用 `toBeTruthy()` / `toBeNull()`，不要用 `toBeInTheDocument()`（类型增强没生效）。
9. **SQLite**：Node 24 导出 `DatabaseSync` 不是 `Database`；测试用临时数据目录；schema v2 迁移是 additive，不要降级/重建真实库。
10. **PowerShell 不要用 `Set-Content` 改源码**（会把 UTF-8 中文写成 GBK/乱码）；用 `edit`/`write` 工具或 Node `fs.writeFileSync(path, text, 'utf8')`。`Get-Content` 在控制台乱码不代表文件坏，以 `read` 工具为准。
11. **a11y**：`biome.json` 已开 `a11y.recommended`，新组件必须过；确需豁免时写 `biome-ignore` + 具体理由，不要全局关规则。
12. **安装/发布**：安装版/便携包只在里程碑重建；不要主动改 updater/发布流程；不要提交 `out/`、`data/`、`.env`、构建产物。

### 0.6 当前精确快照（2026-11-10 01:05）

| 项 | 状态 |
|---|---|
| 分支 | `main`，本地领先 `origin/main` 约 **330** 个提交，**未 push**，工作区干净 |
| 最新提交 | 本次收束文档提交（以 `git log -1` 为准；上一代码提交 `92d1b90`） |
| 服务端测试 | `npm test` **205 条全过** |
| 组件测试 | `npm run test:ui` **19 条全过**（7 个文件） |
| 静态检查 | `npm run lint` **0 告警**（184 文件，含 a11y.recommended） |
| 主包 | `npm run build` 通过；主包约 357KB，房间已懒加载 |
| 打包烟测 | `npm run build:app && npm run verify:package` 通过（staged 资源 00:42） |
| 已安装 exe | `%LOCALAPPDATA%\PersonaHub\app\persona-hub.exe`，**2026-11-09 18:40**，SHA256 `7F740A51D596DB2DA7296FA3822A7BC983DFCCAF7791A7B4A672821E3DC5FAF9` |
| 已安装资源 | `%LOCALAPPDATA%\PersonaHub\app\app`，**2026-11-09 22:52**（落后于 staged 00:42） |
| 便携包 | `%LOCALAPPDATA%\PersonaHub\PersonaHub-portable.zip`，**2026-11-09 20:15**，41,703,587 字节（已过期） |
| 运行中 | `persona-hub` 进程（22:55 启动，资源 22:52） |
| CI | `.github/workflows/test.yml` 含 lint/build/build:app/verify/test/test:ui + Windows/Rust；**未 push，从未在 GitHub 跑过** |
| 旧 goal | `goal-0cb376b6-773d-4893-be18-b3b844d4a0cb`，revision 5，**complete**，disarmed；不要恢复，新会话如需长跑请 `create_goal` 新目标 |

> `index.mts` 当前 **1,594 行**；除 `/api/health` 外 API 都在 `server/routes/`，`/api/chat` 主流程在 `server/chat-stream.ts`。`index.mts` 现在主要是启动、静态服务、host/token/CORS、DB/store 初始化、`completeDeepSeek`、`serveLocalFile`。

### 0.7 阅读顺序

1. `AGENTS.md` → `README.md` → 本节 → `docs/STATUS.md` 的 2.79–2.98。
2. 具体改动看 `docs/ARCHITECTURE.md`（路由/测试/a11y）、`docs/API.md`（settings 字段）、`docs/MEMORY.md`（L1）。
3. 第 5 节是历史路线图，状态以本节为准；第 10 节是历史风险清单，当前真实风险以 0.4 为准。

---

## 1. 历史快照（2026-11-09，保留）

> 这一节记录上一轮交接时的安装/资源状态，方便对照“哪些已经过期”；当前值见 0.6。

| 项 | 当时状态 |
|---|---|
| 分支 | `main`，本地领先、未 push，工作区干净 |
| 最新提交 | P0–P5 收束期 |
| 服务端测试 | 205 条 |
| 组件测试 | 19 条 |
| 静态检查 | 184 文件 0 告警 |
| 安装版 exe | 2026-11-09 18:40，未变 |
| 安装版资源 | 2026-11-09 22:52 |
| 便携包 | 2026-11-09 20:15 |
| 旧 goal | 上一轮已 complete，不再自动继续 |

---

## 2. 目标与轮次（历史）

上一轮 goal：

- id：`goal-0cb376b6-773d-4893-be18-b3b844d4a0cb`
- 状态：`complete`（15/15 轮），activation `disarmed`。
- 结果：P0 chat-stream、P1 Query/Zustand、P2 content、P3 L1、P4 路由拆分、P5 组件测试/a11y 均已完成。

新会话**不要** resume 这个 goal；如需要长跑，先 `create_goal` 新目标，再按 0.4 的待办推进。只有用户明确说“继续/恢复目标”时，才对**当前新 goal**使用 edit+resume。

如果用户不想开新 goal，也可以按 0.4 逐项做；但**不要**在未获授权时 push / 重建安装包 / 改发布流程。


## 3. 已完成的工作（按主题，细节见 STATUS）

| 主题 | 内容 | STATUS |
|---|---|---|
| 高危 bug | 定时消息先写后 ack、静态文件流错误处理、忘记队列封顶、`build:app` 新鲜度守卫、FSRS Good、日历提前提醒窗口、海南教学周 1–6、outbox 事务+origin 幂等、行动确认 CAS/中断恢复、随记敏感硬过滤、记忆重建单文件失败、Origin 收紧、SQLite PRAGMA/迁移/索引 | 2.57–2.62 |
| 数据主权 | 手动/自动每日备份（保留 7 天；自动不带 52MB 海南）、备份范围补全（海南/雅思错题/聊天归档）、设置里“恢复（重启后生效）”、启动时在 DB 打开前替换、旧数据留 `pre-restore-*` | 2.68 |
| 基础模块 | `http.ts` / `errors.ts` / `validation.ts` / `schemas.ts`（Zod）/ `text.ts`；路由依赖注入模式 | 2.63–2.64 |
| 路由拆分 | `routes/actions.ts`、`calendar.ts`、`language.ts`（24 纯本地）、`language-ai.ts`（12 模型）、`chat.ts`、`data.ts`、`focus/schedule/notes/cycle/learning/memory/debug/proactive/hainan/ielts`；除 `/api/health` 外全部拆完，`index.mts` 1,594 行 | 2.71–2.93 |
| 前端架构 | TanStack Query：`FocusRoom`、`CalendarRoom`、`NotesRoom`、`LanguageRoom`、设置文件页备份；Zustand persist：`focusPrefs` + `notesPrefs`；房间 `React.lazy`（主包约 357KB）；按房间拆 CSS | 2.65–2.66, 2.69, 2.72, 2.80 |
| 内存 | 主窗/桌宠/气泡共享一个 WebView2 用户数据目录：安装版约 1.15GB → **752.7MB**，WebView2 998.6→560.4MB | 2.67 |
| 工程化 | Biome 2.6.6（基础规则 + `a11y.recommended`，184 文件 0 告警）、`scripts/verify-package.mjs` 打包烟测、CI（lint/build/verify/Windows/Rust/TZ）、Vitest + happy-dom + Testing Library（19 条 UI 测试） | 2.70, 2.77, 2.94–2.98 |
| 发布版媒体 401 | `<img>/<audio>/PDF` 不能带 header：新增 `src/renderer/src/apiUrl.ts` 的 `apiAssetUrl()`（query token），海南/雅思所有媒体统一走它；安装版 CDP 实测 7 页图 + 音频正常 | 2.78 |

**最近的提交（便于 `git log` 对照）**：

```
92d1b90 文档: 更新 a11y 交接快照
76e724b 工程: 开启 Biome a11y recommended 并清零历史告警
6755a55 测试: 补 L1 提示词段与记忆开关回归
666f74a 架构: 拆出 ielts 路由
de51e92 架构: 拆出 hainan 路由
864f036 架构: 拆出 proactive/events 路由
9f09d55 架构: 拆出 debug 路由
014f8f7 架构: 拆出 memory 路由
c4b605a 架构: 拆出 learning 路由
dcba8f2 文档: 更新 CalendarRoom 组件测试交接快照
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

## 5. 接下来做什么（历史路线图，2026-11-09；当前待办看 0.4）

> 这一节记录当时的优先级与“已完成”标记，其中不少条目现在已经完成；不要把这里的旧状态当成未完成项。当前真实待办、验收和风险以 **0.4/0.5** 为准。

### P0 — `/api/chat` 流式主流程拆出（已完成，STATUS 2.79）

- **位置**：`server/chat-stream.ts`（`handleChatStream` + `ChatStreamContext`），路由在 `server/routes/chat.ts`。
- **依赖清单**：`controllers`、`scheduledStore`、`loadSettings`、`resolveApiKey`、`getPersonaText`、`loadPreferences`、`ensureWeather`、`activePatches`、`stores`（learning/memory/calendar/schedule/focus/language/cycle/note/action）、`budgetBlocked`、`budgetError`、`actionContext`、`recordUsage`。
- **验收**：`tests/chat-stream.test.mts` 4 条（localTimeReply/toHistory/演示 SSE/cancel）；当时 `npm test` 190 条（当前 205）；typecheck/lint/build/build:app/verify:package 通过；安装版本轮未重建。
- **风险**：SSE 的 `res.on('close')`/`try-finally` 生命周期、`recordUsage` 必须回 index 的唯一 UsageStore、工具确认卡需要真 Key 才能回归。

### P1 — TanStack Query / Zustand 继续铺开（已完成，STATUS 2.80）

1. **NotesRoom（已完成）**：`useQuery(['notes'])` + mutation + `setQueryData`；筛选偏好 Zustand `notesPrefs`。
2. **LanguageRoom（已完成首屏/写回 + 回归）**：`['language-state']`（`staleTime: 0`，写操作 `applySnapshot` 回写；重进等 `isFetchedAfterMount` 再灌 queue/form）+ cards/today 独立查询；3 条组件测试（保存切雅思、评分、重进重拉）。
3. **设置页（部分完成）**：文件页备份列表/备份/恢复已迁 Query；主设置表单仍由 App 的 settings/form 管，未改成全局 query（避免 onboardingVersion 缓存争议，后续单独评估）。
- **剩余**：Settings 主表单 query 化待评估；LanguageRoom 的 Phrasebank/海南分支仍靠 headless。

### P2 — content pack（已完成只读目录，STATUS 2.82）

- **新增** `server/content/catalog.ts`（Zod `ContentPackSchema`）+ `server/routes/content.ts`（`GET /api/content`）。
- **范围**：5 个内置词表 + 30 个海南周词表（`hidden:true`）+ 30 个 EAP/ACW 周课程 = 65 包（2026-11-10 从 1–6 周扩到 1–15 周，见 STATUS 2.99）；只登记 `source/license/entriesPath`，不搬数据、不读 `data/ielts-pages`/`data/hainan`。
- **许可**：雅思 MIT；Phrasebank University of Manchester（个人学习）；海南课程资料仅本机。新增内容必须先补 source/license。
- **剩余**：前端还没接 catalog；`entriesPath` 是仓库路径/锚点，不是 HTTP URL。下一步可做“按 kind 加载”或继续 P3。

### P3 — 记忆 L1（第一/二阶段完成，STATUS 2.83–2.84）

- **已完成**：`memory_episodes` 表 + schema v2；`server/memory-episodes.ts` 校验/中文 bigram/评分/敏感过滤/capture 纯函数；`MemoryStore.insertEpisode/episodes/searchEpisodes/hasEpisodeOverlap`。`/api/memory/extract` 成功后写一条本地情节摘要（只用户普通消息、≤600 字、窗口重叠跳过、sensitive 标记）；`MemoryExtractResult` 增加可选 `episodeId`。`contextPack.episodes` 返回最近 ≤3 条 normal 短行；设置 `memoryEpisodesEnabled`（默认 false，且 memoryEnabled 必须为 true）开启后只注入最近 2 条 normal 到提示词。
- **未接**：用户查看/删除 UI、模型改写摘要。
- **下一步**：保持默认关；如要默认开，先做注入前后对比/检索评测（敏感不召回、过期不召回、一次性闲聊不记），再决定。

### P4 — 剩余路由拆分（已完成，STATUS 2.86–2.93）

- **已完成**：`focus`、`schedule`、`notes`、`cycle`、`learning`、`memory`、`debug`、`proactive/events`、`hainan`、`ielts`；`index.mts` 2,437 → **1,594 行**。
- **剩余**：只有 `/api/health` 故意留在 index；其余 API 都已拆到 `server/routes/`。
- 下一步回到 **P5 工程化**：组件测试补齐（CalendarRoom/Settings）、Biome format 全仓、a11y/hooks 规则分批；或评估 L1 `contextPack` 是否注入提示词。

> 当时的“剩余路由组”清单（ielts/hainan/memory/debug/focus/cycle/schedule/learning/notes/feedback/proactive/events）已经全部拆完，保留这句话只作历史对照；不要再按旧清单去 index 找这些路由。

### P5 — 工程化收尾

- **已完成**：SettingsModal 文件页 3 条 + CalendarRoom 2 条 + MemorySettings 2 条组件测试，`test:ui` 19 条；`buildSystemPrompt` 情节段也有 1 条回归。
- **React a11y**：已开 `a11y.recommended`，全仓 184 文件 0 告警；修 Focus progressbar/Calendar group、去掉 4 处 autoFocus，页图 onError/无字幕音频等写了理由豁免。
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

## 10. 已知遗留风险 / 次要审计项（历史清单；当前风险看 0.4）

> 以下是 2026-11-09 的审计记录，部分条目已经完成（如 content pack、L1、路由拆分、a11y）；不要按这里的旧状态直接开工，先对照 0.3/0.4。

- **content pack 已完成只读目录**：词表/课程数据仍分散在 `server/decks/*`、`server/hainan*.ts`、`src/shared/hainan.ts`；catalog 只登记来源/入口，未迁移数据。
- **记忆 L1 第一/二阶段已做**：`memory_episodes` + 纯函数/Store + extract 后本地摘要（STATUS 2.83–2.84）；contextPack 注入、用户 UI 仍未接。
- **IELTS/海南路径**：`D:\BaiduNetdiskDownload` 默认路径是机器相关的（README/代码已有）；雅思“15–20”与部分文档“15–22”存在口径差，动手前用 `server/ielts-library.ts` 实际扫描逻辑核对。
- **index.mts 剩余路由**：IELTS/Hainan 依赖多、`/api/chat` 未拆；拆的时候注意 SSE/媒体/文件流。
- **Biome a11y/hooks**：a11y.recommended 已开并清零；hooks/format 仍按文件分批，未一次性开全量规则。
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
