# HANDOVER — 会话交接与继续开发指南

> 最后更新：2026-12-04 08:30（Asia/Shanghai）
> 状态：2.131–2.217；最新 2.217（聊天不猜用户在哪/在做什么）。源码/安装版 **2.217**（2026-12-04 08:28 热更新）；`npm test` 340、`test:ui` 99、lint 280；`main` 本地领先未 push；工作区干净（提交后）。
> 用途：上下文重置 / 换新会话时，**先读 §0.0.0（2.217 最新续接）**，再按指针读细节；§0.0.0-old 是 2.202 历史，数据已过时。
> 原则：本文件只做“入口 + 当前状态 + 未完成清单 + 踩坑”；具体实现细节以 `docs/STATUS.md`（2.x 小节）、`docs/DECISIONS.md`、`docs/ARCHITECTURE.md`、`docs/API.md`、`docs/WRITING_MODULE.md` 为准。

---

## 0. 新会话入口（2026-12-04 08:30 交接版）

### 0.0 先看这一条

**当前没有半成品代码**：`main` 本地领先未 push；源码/安装版都到 **2.217**（2.210 页签修复 + 2.211 组名修复 + 2.212 计划 P1 收尾 + 作品随记 + 2.213 专注归属 + 2.214 词汇页/专注绑定/时长跟随 + 2.215 今天进度/专注分组/直勾 + 2.216 进度条重排 + 2.217 不猜用户状态）。`npm test` **340**、`test:ui` **99**、lint **280 文件**、typecheck/build 全过。**新会话先读 §0.0.0（2.217 当前），再读 §0.0.0-old（2.202 历史，数据已过时）与 §0.0.0d（2.201 外语整组）；不要执行历史节里的待办。** `git status` 干净；根目录 `初版图标.png` 不要删。

> 新会话开场可直接发：**“读 docs/HANDOVER.md §0.0.0，按 2.217 继续；P0 已验收、P1 只剩 11（不做）；不要重做 2.202–2.217；未授权不要 push。”**

### 0.0.0 2026-12-04 08:30 最新续接（2.217）

**一句话**：2.216 把“今天进度”侧栏重排成两栏进度后，用户发来一段聊天——AI 把“早课 + 当前时间”推出来的猜测当成事实（“在路上吧，这个点还没进教室”）。2.217 从三处收口：`persona.ts` 能力边界写明“用户在哪/做什么/和谁/心情都不知道，不准用‘吧/应该’当事实；日程只是安排”；`chat-stream.ts` 每轮追加 system 提醒（禁止“你已经/你在/人已经在/在路上/在教室”，并说明“你说呢/猜/？”不是答案）；`calendar-store.contextLine()` 的日程背景直接带“只是安排，不代表用户已经去了或在现场”。真 Key 3 轮实测：抱怨早课 0 次断言位置，追问“你说呢”3/3 回“猜不到”。`npm test` 340（+`tests/persona-prompt.test.mts`）、`test:ui` 99、lint 280、typecheck/build 全过；工作区干净、未 push。

**当前版本 / 运行态**

- 源码/安装版：**2.217**。安装版 `%LOCALAPPDATA%\PersonaHub\app\app`，2026-12-04 08:28 热更新，pid **22592** / port **31022**，旧资源备份 `app.prev-20261204-0828`（更早 `app.prev-20261203-1225`、`-1211`、`-1158`、`app.prev-20261130-1352` 等）；exe 仍是 2.181 图标版本，未重打包 exe。
- 安装版进程/端口可能因用户重启变化；不要盲信上面的 pid/port，先 `Get-Process persona-hub` 与 `data\logs\sidecar.log` 确认，再用实际端口验证。
- 真实数据在 `%LOCALAPPDATA%\PersonaHub\data`，**不要覆盖/重建**；测试用临时复制库（见 §0.7）。2026-12-03 删掉了 12-03 那条重复的“记录今晚入睡时间”（保留已完成的那条），备份 `backups-manual\memory-before-delete-sleep-dupe-20261203040744.sqlite`。
- `main` 本地领先未 push；本轮提交：`4303ff4`（2.216 进度条重排）、`602b114`（2.215 今天进度/专注分组/直勾）、`8229e44`（2.214 修复：词汇页/绑定/时长/去重）、`3460a6f`（专注待办归属）、`9c26709`（P1 收尾）…（更早见 git log）。
- 测试：服务端 **340**（`npm test`）、组件 **99**（`npm run test:ui`）、lint **280 文件 0 告警**；`npm run typecheck`、`npm run build`、`npm run build:app` 通过；安装 renderer 与 `out/renderer` 的 js 资源哈希一致。

**本轮已交付（用户可见）**

1. **2.202 阶段持久化**：`plan_stages` 独立存储；`savePlan` 只替换当天 `plan_items`，不删/改阶段；过期只标 `done`，仍显示可编辑；阶段全结束后可接新阶段，旧 done 不覆盖。
2. **2.203 输入框统一**：计划页“补充今天的情况/今天可用/长期目标/阶段”输入框统一为同一套 padding/边框/背景/focus 样式，仅样式。
3. **2.204 今天页日期标题**：今天页保留日期标题，只隐藏工具栏；标题/日期按今天算，日历页按选中日期。
4. **2.205 “怎么完成”**：今日计划每条未完成项多一行“怎么完成：去哪个房间→点哪里→什么算完成”；新词/复习/专注/手动四类；草稿也显示；已完成/跳过/回池不显示。
5. **2.206 外语按词表分开做**：`startPlan(kind, deck?)` 先按词表过滤 cards/segments，再切 `settings.deck` 进练习页；“今天”页多词表时显示“复习/新词按词表分开做”chip；只改 deck+队列，不重置 cards/reviews/FSRS/完成。
6. **2.207 阶段 AI 直接分**：目标还没有阶段时，阶段编辑器出现“AI 直接分”；`POST /api/plan/goal/stages/generate` 返回 2–4 个可编辑阶段草稿（不写库），确认走 `/api/plan/goal/stages/confirm` → `PlanStore.addStages`；已有 active 阶段拒绝覆盖，最多 6 个；真实模型对小说目标生成 3 阶段、0 warnings（临时库验证，真实库未写）。
7. **2.208 重新安排保留已完成**：`savePlan` 只删当天 `status='open'`；`done/skipped/rolled` 留在当天“已完成 / 已归档（N）”段；重新安排先出草稿，保存才替换未完成；取消不变。
8. **2.209 最近完成归档**：`PlanToday.archive` = 过去 7 天（不含今天）的 done/skipped/rolled，只读最多 50 条；今日计划页折叠“最近完成 / 已归档（过去 7 天）”，带日期/标题/条件/完成来源；没有今天计划时默认展开。昨天完成项不会丢/不会重做。
9. **2.210 写作右栏页签**：`.writing-inspector-tabs` 被 flex 正文挤到 16.67px、active 背景（按钮 27px）溢出面板上沿；加 `flex: 0 0 auto` 固定页签栏，正文在 body 内滚动。浏览器 computed geometry 修复前 parent h=16.67/button h=27，修复后 parent h=35、button y=184。
10. **P1 的【…】说明**：不是功能改动，`docs/JA_CONTENT_REVIEW.md` §3.1 补了词性缩写表（名/形/形动/自动/他动/他动3/副/连体/接续）；聊天里已解释。
11. **2.211 新词待办组名修复**：P0 验收发现今日计划标题“背第一组（7 个）”的条件行显示成“日语 N5 第三组 新词 ≥ 7 个”（用户背完第一组后词表推进到第三组，旧待办被套上当前新组名，“怎么完成”也指错组）。`TodayPlanPanel.groupLabelFor()` 改成按待办自己的 `condition_group` 取组名（先查该词表 `reviewGroups`，否则本地 `groupNumberLabel()` 兜底），服务端/数据不动；`tests/ui/today-plan.test.tsx` +1。
12. **2.212 P1 收尾（四件）**：
    - **跨天历史**：`GET /api/plan/history?from=&to=`（只读、含未完成、≤180 天/500 条、`to ≤ 今天`）；今日计划页“查更早的计划记录”，默认最近 30 天，可改范围；不删不改旧数据。
    - **阶段接着分**：没有 active 阶段（全 done）时也显示“AI 直接分”，提示从“最后一个结束日之后”开始；`generateStageDraft` 提示词/校验起点 = `max(今天, 最后结束日+1)`，早了会被拦下写 warnings。
    - **归档折叠**：当天“已完成 / 已归档（N）”可收起/展开，默认展开，收起后仍显示“已收起 + 展开”。
    - **作品随记**：写作右栏“笔记”页签从占位变成可用面板（`writing_notes` 表、按作品隔离、写/改/删 + 标签 + 日期、删除有确认框、空内容拒绝），删作品一起清。
13. **2.213 专注待办按归属判定（完整版）**：`focus_sessions.plan_item_id` + `FocusSession/FocusStartInput.planItemId`；专注页下拉框新增“今日专注待办”，开始前校验“今天 / open / 专注类”，标题用待办标题；待办已放进日程时自动带上 `taskId`。判定改成 `byPlanItem[item.id] + byTaskId[item.taskId]`，不再用当天总分钟；`PlanToday.progress.byItem` 给页面显示“归属/目标”，“怎么完成”改成“去专注→选今日专注待办·这条”，结束时提示“这一段记在「标题」里了”。没归属的会话只算总时长，旧数据不回填。
14. **2.214 三处体验修复 + 一处数据 bug**：
    - **词汇页瘦身**：“练习 · 词汇”页删掉重复的“今天的三件事”和统计条（待复习/新词/今天学习/连续/正确率），只留计划条 + 复习往期 + 词卡；输入/输出入口在“今天”页的“顺手做一段”。
    - **专注可绑手动待办**：“今日待办”同时列 `focus_minutes` 和 `manual`，选项标注“专注 N 分钟 / 手动”；手动待办结束后弹“要把「…」标记完成吗”，确认才勾。外语类仍不能绑。
    - **修遗留绑定**：本地保存的绑定指向已完成/已删的待办或任务时，自动清空，不再出现“开始专注”报“待办不存在”。
    - **日程时长跟随**：任务表“完成条件=专注满 N 分钟”时，预计时长自动 = N 并禁用；改 N 跟着变。
    - **计划去重**：`savePlan` 丢掉与今天已完成条目同名的草稿；全部同名直接 400，不清空当天未完成（修掉 12-03“记录今晚入睡时间”出现两条同名的问题来源）。
15. **2.215 外语“今天进度” + 专注分组 + 直勾**：
    - **今天侧栏（方案 A）**：复习/新词各一条进度条（已做/今天总量 + 还剩 N）、连续/正确率；分表只列今天有到期或新词的词表（最多 2 行）。
    - **专注待办分组**：「今日专注待办」在前、「今日手动待办」在后；一条待办只出现一次，由 AI 决定条件类型。
    - **手动待办直勾**：绑手动待办专注 ≥60 秒结束后直接调 `completePlanItem` 勾掉并提示；<60 秒只记时间。
    - 数据清理：删掉 12-03 重复的“记录今晚入睡时间”未完成项（保留已完成那条）。
16. **2.216 今天进度重排**：2.215 的进度条误用 `.lang-plan-bar`（词汇页顶部条同名）被覆盖，看着散；改用 `.lang-progress-*`，标题行右侧放“连续/正确率”，两栏进度（复习/新词：已做/总量 + 条 + 还剩），分表改成胶囊（只列还有事的词表）；>900px 两栏、≤900px 单栏。1440/1100/960 宽无溢出。
17. **2.217 不猜用户状态**：`persona.ts` 能力边界 + `chat-stream.ts` 每轮 system 提醒（禁“你已经/你在/人已经在/在路上/在教室”，“你说呢/猜/？”不是答案）+ `calendar-store.contextLine()` 日程背景带“只是安排，不代表用户已经去了或在现场”。真 Key 3 轮：抱怨早课 0 次断言位置，追问“你说呢”3/3 回“猜不到”。

**本轮 P0 验收结果（2026-11-30；在临时数据目录 + headless Edge CDP 上做，真实数据只读复制）**

1. **写作右栏页签**：1440/1366 宽下 6 个页签逐个点，`tabs h=35`、按钮 `h=27`、`gapTop=8 / gapBottom=0`，active 背景完全在栏内；1280 宽右栏改为顶部抽屉（`.writing-workspace.is-inspector-open`），点“规划”打开后 `tabs 35 / button 27`，同样不溢出。2.210 修复确认有效。
2. **今日计划归档**：今天 4 条全部 `done`，页面显示“今天没有未完成的待办；以下是已完成 / 已归档。”+“已完成 / 已归档（4）”，底部“最近完成 / 已归档（过去 7 天） 2”能看到 11-29 的两条。另在临时库直接跑 `PlanStore.savePlan`（模拟“重新安排→保存”）：保存前 `open 0 / done 4`，保存后 `open 1 / done 4`——已完成不消失，只替换 open。
3. **外语按词表**：今天“今天”页出现“复习按词表分开做 + 雅思 2 + 日语 N5 2”（临时库把两张卡改到期才有的多词表场景）；点“日语 N5 2”后右侧词表切到 `ja-n5`、练习页只出日语卡（乗る/のる）；点“雅思 2”后切到 `ielts`、练习页只出英语卡（idol /ˈaɪdəɫ/）。
4. **阶段 AI 直接分**：真实数据里 4 个 active 目标都已有阶段，按钮不出现（符合“已有 active 阶段不显示/不覆盖”）；在临时库删掉小说目标的阶段后，编辑器出现“还没有阶段。可以现在手加，也可以让 AI 直接分。”+“AI 直接分”，点击报“没有配置 API Key，AI 不能拆分阶段”（临时库无 Key；真实库有 Key，但演示模式下同样会报错，不会伪造草稿）。
5. **日程清理（用户要求）**：两条过期提醒（11-12“手机放到床以外”、11-24“23:30 早点躺下”）标记 `done`，`日语小任务（N5）` 删除；现在 `tasks` 里 `open = 0`，日历 13/25 号显示 ✓。清理前已 `VACUUM INTO` 备份到 `%LOCALAPPDATA%\PersonaHub\backups-manual\memory-before-task-cleanup-20261130034731.sqlite`。

**本轮明确承诺的行为（不要回退）**

- **重新安排今天**：只替换未完成（open）；已完成/跳过/回池保留归档；点“重新安排”不保存时不动现有计划。
- **昨天已完成的 plan**：数据一直在 `plan_items`（带 date），不删除、不搬、不重做；2.209 起在“最近完成”里可见；只有 7 天窗口，超过 7 天仍在库但不列出。
- **外语**：词表页一次只做一个词表，跨词表综合队列只属于“今天”；只切 deck/队列，已背完的卡不重背；不做任何学习状态重置。
- **阶段**：阶段永不因次日安排被覆盖；只有 active 阶段阻止新阶段建议；AI 直接分只返回草稿，必须用户确认才写；阶段全 done 后可以“接着分”，新阶段必须从最后一个结束日之后开始。
- **历史**：`/api/plan/history` 只读，不移动、不改状态、不删旧数据；一次最多 180 天/500 条。
- **今日归档**：默认展开，收起只影响显示，数据不动。
- **作品随记**：`writing_notes` 只属于当前作品，删作品一起清；不进正文/导出/全局随记。
- **专注归属**：专注类待办只认绑定了这条待办的会话（`focus_sessions.plan_item_id`，或已放进日程的任务 id）；不绑定/自由专注只算当天总时长，不勾任何待办；旧会话无归属、不补算。
- **写作**：页签栏固定高度，active 背景不再溢出；不改作品/大纲数据。

**用户偏好 / 产品原则（本轮反复确认过的）**

- 计划必须从**用户的真实情况**出发：真实外语容量、真实分组、真实已完成进度；不能写“复习 30 张”这种用户根本没有的数字，也不能说空话。`persona.md` 有“不编数字”规则。
- 长期目标要能**分阶段**、阶段能编辑、能一直显示、不被第二天重新安排覆盖；阶段是结构，不是每日任务。
- 外语单词**按整组**：要背就背第一组/两组/三组，不能从一组中间挑几个；新词/复习都必须整组。
- “今天”是综合计划（可跨词表）；**词表页一次只做一个词表**，不同词表的卡不能混在同一个词表页。
- 已完成/已学过的**不能重做**；重新安排今天只替换未完成，完成记录要归档可见。
- AI 只提议，**用户确认才写库**；没 Key/演示/预算不足要明确报错，不伪造。
- 每条计划要说清“怎么完成”（去哪个房间、点哪里、什么算完成），不要只给标题。

**真实数据事实（截至 2026-11-30 交接；用户可能已继续操作，写前重新查，不要按这些数字写死）**

- `plan_goals` 5 条：4 active（小说告白、学术文章、N5 常用词、入睡时间）+ 1 done（英语主线：雅思）。
- `plan_stages` 7 条：学术 3、N5 2、入睡 2；**小说目标当时还没有阶段**（用户可点“AI 直接分”或手加）；英语主线 done 无阶段。
- 真实库的 AI 直接分测试用的是**临时复制库**，不是真实库；不要以为小说阶段已经写进真实库。
- 写作作品 3 本：灿烂千阳、无名之诗、未命名；不要删除/覆盖。
- 外语真实组：`ja-n5` 已学 18（第一组 8、第二组 10 都已学完，今天新词预算用完、第三组还没开）；`ielts` 已学 30（前三组各 10 已学完）。这些数字会随用户学习变化，必须每次用 `planCapacity()`/真实接口重算，不能写死。
- 今日/昨天 `plan_items` 里已有完成归档；不要为了“清理”删 `done/skipped/rolled`。
- 2026-11-30 12:00 实况：日程 `tasks` **0 条 open**（两条过期提醒标 done、`日语小任务（N5）` 删除，备份在 `backups-manual\memory-before-task-cleanup-20261130034731.sqlite`）；今天 plan 4 条全 done，11-29 两条 done；`writing_notes` 表已建但还没有记录（作品随记是 2.212 才做的）；`focus_sessions.plan_item_id` 2.213 才加，此前 8 段老会话都没有归属。
- 外语：`ja-n5` 已学 18（第一组 8、第二组 10 都已学完，今天新词预算用完、第三组还没开）；`ielts` 已学 30（前三组各 10 已学完）。这些数字会随用户学习变化，必须每次用 `planCapacity()`/真实接口重算，不能写死。

**关键文件地图（改前先看）**

- 计划后端：`server/plan-store.ts`（`normalizePlanDraft/normalizeStageDrafts`、`savePlan` 只删 open、`archive()`、`history()`、`addStages()`、`saveStages` 只认 active、`carryOver` 只搬 open、`attributedFocusMinutes`）；`server/plan-ai.ts`（`generatePlanDraft`、`generateStageDraft`）；`server/routes/plan.ts`（`/api/plan/goal/stages/generate|confirm`、`/api/plan/today`、`/api/plan/history`）。
- 计划前端：`src/renderer/src/components/TodayPlanPanel.tsx`（阶段编辑器/AI 直接分、今日归档段、最近完成、`completionHint`、`stageRowsError`）；`src/shared/types.ts`（`PlanToday.archive`、`PlanStageDraft`、LabApi 方法）；`src/renderer/src/webLab.ts`（两个 stage AI 请求）。
- 外语：`src/renderer/src/components/LanguageRoom.tsx`（`startPlan(kind, deck?)` 过滤+切 deck）；`src/renderer/src/components/language/TodayPanel.tsx`（按词表 chip）；`server/language-store.ts`（`planCapacity`/整组）。
- 写作：`src/renderer/src/components/WritingWorkspace.tsx`（右栏 tabs/`InspectorTab`）；`src/renderer/src/styles/writing.css`（`.writing-inspector-tabs` 的 `flex:0 0 auto`）；`docs/WRITING_MODULE.md`。
- 测试：`tests/plan.test.mts`（阶段/归档/重新安排/跨天历史/接着分）、`tests/ui/today-plan.test.tsx`（AI 分阶段/归档折叠/最近完成/更早历史）、`tests/writing.test.mts`（作品/阅读/随记）、`tests/ui/writing-notes.test.tsx`（作品随记面板）、`tests/ui/language-room.test.tsx`（按词表分开）、`tests/ui/calendar-room.test.tsx`（今天日期）、`tests/http-security.test.mts`（经期日期已动态化）。
- 文档：`docs/STATUS.md` 2.202–2.212、`docs/ARCHITECTURE.md` A54–A64、`docs/DECISIONS.md` D153–D160、`docs/API.md` A10.1、`docs/WRITING_MODULE.md` §17、`docs/JA_CONTENT_REVIEW.md` §3.1。

**下一轮待办（按优先级；新会话从这里开始）**

**P0 验收 / 防回归（2026-11-30 已做 1–4，结果见上一节；只剩 5）**
1. ~~安装版写作右栏页签逐个点~~ 已完成：1440/1366 常驻右栏、1280 抽屉打开后都不溢出。
2. ~~今日计划归档 / 最近完成 / 重新安排保留已完成~~ 已完成：今天 4 条 done；11-29 两条在最近完成；`savePlan` 只替换 open。
3. ~~外语多词表 chip~~ 已完成：雅思/日语 chip 分别进入，右侧词表跟着切，练习页只出该词表卡。
4. ~~阶段 AI 直接分~~ 已完成：有 active 阶段的目标不显示按钮；无阶段目标显示；无 Key/演示模式明确报错，不伪造。
5. 如果用户提交新截图，先判断是**数据/逻辑**还是 **CSS 布局**；CSS 布局可用 Edge headless + CDP 的 computed geometry 复现（见 §0.7 末尾）。

**P1 功能缺口（2026-11-30：6–10、12 已做；只剩 11，用户明确不做）**
6. ~~跨天完整历史页~~ 已完成（2.212）：`GET /api/plan/history?from=&to=` 只读、含未完成、≤180 天/500 条；今日页“查更早的计划记录”，默认 30 天。
7. ~~阶段“接着分”~~ 已完成（2.212）：无 active 阶段（全 done）也显示“AI 直接分”，提示从最后一个结束日之后开始；提示词/校验起点 `max(今天, 最后结束日+1)`。
8. ~~今日归档折叠~~ 已完成（2.212）：当天归档段可收起/展开，默认展开，不默认藏完成记录。
9. ~~写作 notes 页签~~ 已完成（2.212）：`writing_notes` + `WritingNotesPanel`，写/改/删/标签/日期，按作品隔离，删作品一起清。
10. ~~写作其他布局~~ 已完成复核（2.212）：1440 宽下“设定/情节/大纲/阅读/笔记”逐个点，长内容（大纲 scrollHeight 3378）时 `tabs 35 / btn 27`、正文在 body 内滚动，无挤压。
11. **同一词表多组**（用户 2026-11-30 明确不做）：当前综合计划可给多个词表各一组；同一词表多组未预排。若哪天要做，改 `planCapacity`/`plan()` 前先确认真实组容量；这次已解释清楚概念，未动代码。
12. ~~专注多任务归属~~ 已完成（2.213）：`focus_sessions.plan_item_id` + `PlanFacts.focusByPlanItem/focusByTaskId` + `progress.byItem`；E2E 验证“绑定 6 分钟只勾这条 / 不绑定 10 分钟不勾”。
13. ~~时间敏感测试审计~~ 已巡（2.212）：`http-security.test.mts` 的经期预测、`plan.test.mts` 的 AI 阶段/历史都用 `todayKey`/`planDateKey()`/`shiftDateKey()` 动态算；本轮新增测试也全部相对日期。以后遇到“昨天/今天”固定日期断言，先改成相对日期，不要写死。

**已定/已做（不要重做）**

- **外语“今天”右侧浅色框**：用户选了方案 A，2.215 已实现（进度条 + 连续/正确率 + 只列还有事的词表）。
- **“只出单词”审计结论**：查过 `language_reviews`/`language_cards`/计划生成，没有发现“只出单词、不让人做别的”的代码 bug。原因是①“今天的三件事”原来塞在词汇页（2.214 已移除），②AI 计划的非词汇项（写大纲/入睡）是 `manual`；2.214/2.215 让手动待办可绑专注并直接勾，输入/输出入口在“今天”页“顺手做一段”。如果还想让 AI 计划里少一些纯单词、多一些别的目标，需要调计划 prompt（未做）。

**P2 可延后**
14. 真实模型回归：阶段 prompt、计划 prompt 改动后，用临时真实库 + Key 跑一次，记录输出；不要把真实数据写坏。
15. 文档同步：每个版本更新 `STATUS.md`、`HANDOVER.md`、`README.md` 版本/测试数；涉及 API/架构/决策时同步 `API.md`/`ARCHITECTURE.md`/`DECISIONS.md`。

**文档指针（按顺序读）**

- 本文件 §0.0.0（当前）→ §0.0.0-old（2.202 历史，数据看当前节）→ §0.0.0d（2.201 外语整组）。
- `docs/STATUS.md`：2.202–2.214 每个版本的“问题/根因/修复/验证”；最上面是当前版本。
- `docs/ARCHITECTURE.md`：A54–A66（计划真实容量/阶段/外语分组/归档/写作页签/计划 P1/作品随记/专注绑定）。
- `docs/DECISIONS.md`：D153–D160（阶段持久化、外语整组、AI 直接分、归档取舍）。
- `docs/API.md`：§A10.1 计划接口（含 `archive`、`history`、`goal/stages/generate|confirm`）。
- `docs/JA_CONTENT_REVIEW.md` §3.1：词性缩写。
- `docs/WRITING_MODULE.md`：写作模块结构与已知边界（改写作前必读）。
- `README.md`：版本、测试数、快速命令。

**部署 / 热更新（只改 server/renderer 时）**

```powershell
npm run typecheck
npm run lint
npm test
npm run test:ui
npm run build
npm run build:app          # 必须！只 build 不会更新 src-tauri/resources/app
# 停 app → 备份 → 替换 %LOCALAPPDATA%\PersonaHub\app\app → 启动
```

- 2.210 已按此流程验证：安装 CSS 含 `.writing-inspector-tabs{flex:none;...}`；安装 server 含 `archive()` 与 `delete ... status='open'`。
- 替换前备份为 `app.prev-YYYYMMDD-HHmm`；当前备份 `app.prev-20261130-0958`。
- 安装后先看 `sidecar.log` 端口，再 `curl` 首页拿 `assets/index-*.css`，确认新规则真的被服务；不要只看 `out/`。
- exe 未变，不需要重装；改 Tauri 壳/图标才需要重新打包 exe。

**Git / 协作**

- 当前分支 `main`，本地领先未 push；用户未授权 push 时**不要 push**。
- 提交信息用中文说明真实意图；禁止 agent/co-author 署名；用户 GitHub 账号是唯一贡献者。
- 每个逻辑变更一个提交；工作完成后 `git status` 必须干净。
- 不要提交 `.env`、`data`、构建产物、`node_modules`、本地数据库。

**坑 / 硬约束（重复但重要）**

- **不要重置学习状态**：`language_cards`/`language_reviews`/FSRS/计划完成不能为了“修 UI”清空；2.206 只切 deck/队列。
- **不要删已完成**：`savePlan` 只删 `open`；`carryOver` 只搬 `open`；归档只读。
- **不要伪造数字**：计划里“复习 30 张/新词 10 个”必须来自 `planCapacity()`/服务端真实容量；模型写超会被硬校验剔除并写 warnings；`persona.md` 有“不编数字”规则。
- **中文文件不要用 PowerShell `Set-Content`/`Add-Content`**（曾导致乱码）；用 `write`/`edit` 或 Node/Python UTF-8。
- **`npm run build` 后必须 `npm run build:app`**；只 build 会让安装版资源停在旧版本（2.203/2.204 踩过）。
- 布局 bug 用浏览器 computed geometry 验证；happy-dom 不做布局，不能靠 UI 单测覆盖 CSS 高度。
- 测试有日期依赖：经期预测/阶段日期已改成动态；以后不要写死 2026-11-29/30。
- 真实数据只读复制：临时库放 `%TEMP%`，测试完删除；不要用真实库做写测试。

**交接自检命令**

```powershell
git status --short
git log --oneline -10
npm run typecheck
npm run lint
npm test
npm run test:ui
Get-Process persona-hub | Select-Object Id,StartTime
Get-Content (Join-Path $env:LOCALAPPDATA 'PersonaHub\data\logs\sidecar.log') -Tail 5
```

### 0.0.0-old 2026-11-29 06:47（历史：2.202 阶段持久化；数据已过时）

> 以下是 2.202 当时的交接原文，保留作背景；其中“plan_stages 0 条/源码 2.202”等数据已过时，当前数据看上一节。新会话不要从这里开始执行。

**一句话**：用户确认“分阶段后第二天让 AI 重新安排会不会被覆盖、还能不能一直显示/编辑”。答案：**不会覆盖**。阶段存在 `plan_stages`，`savePlan` 只替换当天 `plan_items`，从不删/改阶段；有 active 阶段时模型再给建议会被忽略；过期只标 done，仍显示可编辑。顺手修了“阶段全部结束后新阶段保存被跳过”的不一致。

**当前版本/状态**

- 源码 **2.202**；`npm test` **330**、`test:ui` **89**、lint **277**、typecheck/build 通过；`main` 本地提交未 push。
- 安装版 **2.210**（`%LOCALAPPDATA%\PersonaHub\app`，pid 42924 / port 31961，2026-11-30 09:58 热更新；旧资源备份 `app.prev-20261130-0958`）。
- 真实数据（2.202 当时）：`plan_goals` 4 条（3 active）；`plan_stages` 当时 0 条。**当前实际是 5 goals / 7 stages，见 §0.0.0；不要再用这行数字。** 不要覆盖/重建真实 data。

**2.202 改了什么 / 确认了什么**

- `savePlan` 只 `delete from plan_items where date=?`，从不 update/delete `plan_stages`；`saveStages` 只给没有 active 阶段的目标插入建议，已有阶段一条不动。
- `advanceStages` 过期只标 `done`，不删除；`GET /api/plan/today` 全量返回 `stages`（含 done），目标卡“阶段”一直可见，可改标题/重点/起止日、标完成、删除。
- 修 `saveStages`：原用“有任何阶段”判断，阶段全结束后 `normalizeStageDrafts` 接受新阶段但保存被跳过；改成只看 **active**，旧 done 保留、新阶段接上并回填 stageId。
- 测试：新增“已确认阶段不会被次日重新安排覆盖，仍能显示和编辑”；扩展“阶段到期后接新阶段并保存”；`npm test` 329 → **330**。

**2.203 样式（仅 CSS）**

- 计划页“补充今天的情况/今天可用”那一行的输入框原来没吃到统一输入样式，和“长期目标”输入框不一致；已把 `.plan-generate-row/.plan-note-row/.plan-empty/.plan-goal-form/.plan-stage-form/.plan-draft-stage-row` 的 input 统一为长期目标输入框样式（padding 7/9、1px 边框、radius 8、panel 背景、12px、focus 只换边框色）。字段/布局/宽度不变。

**2.204 今天页日期标题**

- 今天页原来用 `.is-today .calendar-toolbar { display:none }` 把标题和工具一起藏了；改成只隐藏 `.calendar-tools`，保留日期标题。今天页的标题/日期按**今天**计算（与“今日计划 · 日期”一致），日历页仍按选中日期。UI 测试 +1（`test:ui` 90）。

**2.205 计划怎么完成**

- 已保存/草稿的今日计划项增加一行“怎么完成”：新词去外语→今天点“学新词”背完整组；复习去外语→练习→复习往期选整组；专注去专注累计满 N 分钟；手动点右侧“完成”。只加文案，不加跳转按钮；已完成/跳过/回池不显示。

**2.206 外语按词表分开做**

- `startPlan(kind, deck?)` 现在先按词表过滤 planSession 的 cards/segments，再 `saveLanguageSettings({deck})` 切到该词表，最后进练习页；词表页不会再出现别的词表的卡。
- “今天”页大按钮默认做第一个词表；多个词表时显示“复习/新词按词表分开做”的 chip（雅思 10、日语 N5 7）。综合计划仍留在今天。
- 只改 `settings.deck` 与队列，不删/不重置 cards/reviews/FSRS/计划完成；已背完的不会重背。

**2.207 阶段 AI 直接分**

- 阶段编辑器在目标还没有阶段时显示“AI 直接分”；调用 `/api/plan/goal/stages/generate`（2–4 个阶段，从今天、日期不重叠、不超过一年），返回可编辑草稿；确认走 `/api/plan/goal/stages/confirm` → `PlanStore.addStages`。
- 草稿可改标题/重点/起止日、逐条移除；保存前本地校验，服务端再校验；已有 active 阶段不会被覆盖，最多 6 个。
- 真实模型（临时真实库 + Key）：对“一个月内把未命名小说推进到告白”生成 3 个阶段、0 warnings；确认后入库，原目标阶段未动。
- 只写 `plan_stages`，不碰 `plan_items`/外语/复习/FSRS。

**2.208 重新安排保留已完成 + 今日归档**

- `savePlan` 只删 `status='open'` 的当天条目；`done/skipped/rolled` 保留在当天。
- 今日计划 UI：未完成在前，已完成/跳过/回池归到“已完成 / 已归档（N）”段；没有未完成时归档仍显示。
- 明确行为：重新安排只出草稿，保存才替换未完成；已完成不会消失、不会重做；顺延只搬 open。
- 验证：后端“重新安排只替换未完成”、UI“已归档段”各 1 条；`npm test` 332、`test:ui` 92。

**2.209 最近完成归档**

- `PlanToday.archive` = 过去 7 天（不含今天）的 `done/skipped/rolled`，只读；`PlanStore.archive()` 按日期倒序最多 50 条。
- 今日计划页底部折叠“最近完成 / 已归档（过去 7 天）”，显示日期/标题/条件/完成来源；没有今天计划时默认展开。
- 昨天的完成项本来就在 `plan_items`（有 date），只是 UI 不显示；现在能在归档里看到，不会被顺延/重做；超过 7 天仍保留但不列出。

**2.210 写作右栏页签修复**

- `.writing-inspector-tabs` 在 flex column 里被正文挤到 16.67px，按钮实际 27px，active 背景溢出到面板上沿；加 `flex: 0 0 auto` 固定页签栏，正文继续在 body 内滚动。
- 浏览器 computed geometry 修复前 parent h=16.67/button h=27，修复后 parent h=35、button y=184；无逻辑/数据改动。

**历史待办（2.202 当时；已完成/不要重做，当前待办看 §0.0.0）**

1. 用户验收：在目标卡里确认一个阶段 → 第二天点“让 AI 安排今天”（即使模型又给阶段建议）→ 阶段仍是原 id/标题，不重复、不被替换；刷新后仍在。
2. 改阶段标题/结束日 → 刷新后仍是改后的值；过期后卡片显示“已完成”，仍可编辑/删除。
3. 若出现阶段丢失：查 `plan_stages` 表、`sidecar.log` 的 `[plan]` 与 `plan.stage` 事件；`savePlan` 不应触碰阶段表。

**已知边界/坑**

- 阶段不会自动删除，只会过期标 done；同一目标最多 6 个、日期不能重叠。
- 草稿里只能改/移除 AI 建议，新增阶段在目标卡“阶段”里做。
- 多专注任务仍共享当天总分钟；`dailyNew` 是开新组的大小/预算，已有没学完的组会整组续完。

### 0.0.0d 2026-11-29 06:42（历史：2.201 新词一组不拆）

**一句话**：用户澄清“不要在一个组里挑几个词让我背；要背就背第一组/两组/三组，整组约 10 个，不能中途暂停”。2.201 让新词按整组发放和计划（`language_new` 必须等于整组剩余数），不再按权重拆成 8+2；真实模型回归已按“背第二组（10 个）/背第一组（7 个）”输出。

**用户要求**

1. **p1 阶段可编辑**：2.200 已实现（标题/重点/起止日输入框、可移除、本地+服务端校验）。
2. **p2 组不能拆**：新词任务不能写“组里 8 个/2 个”；要背就背整组，可以背 1/2/3 组；语言室“今天”页按整组发。

**当前版本/状态**

- 源码 **2.201**；`npm test` **329**、`test:ui` **89**、lint **277**、typecheck/build 通过；`main` 本地提交未 push。
- 安装版 **2.201**（`%LOCALAPPDATA%\PersonaHub\app`，pid 42500 / port 22462，2026-11-29 06:43 热更新；旧资源备份 `app.prev-20261129-0650`）。
- 真实数据：`ja-n5` 第一组共 8、剩 7；`ielts` 第二组共 10、剩 10；语言计划“新词 17 个（雅思 10、N5 7）”，即两组。**不要覆盖/重建真实 data。**

**2.201 改了什么**

- `plan()` 新词：先整组续完所有没学完的组（跨词表），再用剩余预算开整组新组（每组=dailyNew）；删掉 `allocateByWeight`，不再按权重拆组。
- `newRoom = newGroupRemaining`；`planSession('new')` 整组取卡。
- `language_new` 的 `conditionTarget` 必须等于整组剩余新词数；组内部分被剔除并说明“一组不能拆”；要背两组/三组就多条整组任务。
- 提示词/标题/依据统一“背<第X组>（N 个）”；计划页容量面板按整组显示。
- 真实模型（临时真实库 + Key）：5 条、0 warnings——背雅思第二组 10、复习雅思第一组 10、背 N5 第一组 7、复习 N5 第二组 10、睡前记录。

**下一轮第一件事**

1. 用户验收：安装版 2.201 → 日程 → 今天 → 让 AI 安排今天。外语新词条目应是“背第X组（整组 N 个）”，不应再出现“组里 8 个/2 个”。
2. 如果还看到组内部分：检查草稿 `warnings`/`sidecar.log` 的 `[plan]`；服务端应直接拦下。
3. 观察语言房间“今天”页：新词应整组列出；一组学完才进下一组。

**已知边界/坑**

- `dailyNew` 现在表示“开一个新组的大小/剩余预算”；已有没学完的组必须整组续完，可能超过每日上限。
- 一次计划最多 6 条；要背三组就三条整组任务。
- 多专注任务仍共享当天总分钟；草稿里不能新增阶段（只能改/移除）。

### 0.0.0c 2026-11-29 06:33（历史：2.200 外语按组 + 阶段可编辑）

**一句话**：用户指出计划草稿里的阶段建议只能看不能改，外语的复习和新词都是按“组”来的、旧依据只给总数说明 AI 没看到全部事实。2.200 把外语容量/条件改成按组（新词续组、复习整组），并把阶段建议做成可编辑；真实模型回归通过。

**用户这轮的两点要求**

1. **p1 可编辑**：草稿里“AI 建议把目标拆成这些阶段”现在标题/重点/起止日都能改、能逐条移除；保存前本地校验，服务端确认时再校验。
2. **p2 按组**：新词按“今天这一组/剩余张数”，复习按“复习往期整组”；计划条件带 `condition_group`，复习目标必须等于组总张数且组要已学完；依据显示组名、已学/到期/今天已复习。真实库 N5 第 1 组 8 张（已学 1、剩 7）、第 2 组 10 张已学完；雅思第 1 组 10 张已学完、第 2 组 10 张未学。

**当前版本/状态**

- 源码 **2.200**；`npm test` **329**、`test:ui` **89**、lint **277**、typecheck/build 通过；`main` 本地提交未 push。
- 安装版 **2.200**（`%LOCALAPPDATA%\PersonaHub\app`，pid 7992 / port 41519，2026-11-29 06:34 热更新；旧资源备份 `app.prev-20261129-0640`）；只改了 server/renderer，exe 未变。
- 真实数据：`plan_goals` 4 条（3 active）；`plan_items` 为空（截图是未保存草稿）；外语分组见上。**不要覆盖/重建真实 data。**

**2.200 改了什么**

- `PlanLanguageCapacity` + `reviewGroups`；`openNewGroup()` 找“还有 new 卡的最大组号”，`plan()` 新词预算只能续这一组；`planSession('new')` 续组/开组并写组号（修掉今天页新词不进组）。
- `plan_items.condition_group`；`language_reviews` 必须整组（`learned===total`，target=组总张数），`language_new` 自动带今天组号；`evaluate()` 只数该组今天的复习（含由 new 转学的卡）。
- 提示词/依据/UI 全带组名；计划页容量面板按组列；条目显示组名和分组进度。
- 草稿阶段建议改为输入框 + 移除；`draftStageError()` 本地校验名称/日期/重叠/开始日；确认时服务端再校验。
- 真实模型（临时真实库 + Key，1 次生成）：4 条 + 9 阶段、0 warnings——“复习雅思第一组（10 张）”（group=1）、“学第二组的 8 个新词”（group=2）、学术结构 30 分钟、睡前记录；模型会按组名写标题。

**下一轮第一件事**

1. 用户验收：安装版 2.200 打开日程 → 今天 → 点“让 AI 安排今天”，看草稿阶段能否改、外语条目是否带“第一组/第二组”和分组依据；保存后条目显示分组进度。
2. 如果模型写了“复习 N 张”但没带组：应被拦下并说明“复习往期要按组”；若写了没学完的组，应提示“先把新词学完”。
3. 观察一天：新词是否进入同一组（复习往期能看到）、整组复习是否按组完成。

**已知边界/坑（务必看）**

- 复习只接受已学完的整组；没学完的组要先学新词。
- 每个词表最多 6 个复习组给模型；组更多时旧组可能不在提示词里。
- `newRoom` 只会续最近一组没学完的新词，不会同时开两组。
- 多条 `focus_minutes` 仍共享当天总专注分钟，没有按任务拆归属。
- 阶段建议可编辑，但暂不支持在草稿里“新增”一个阶段（只能在目标卡“阶段”里加，再重新生成/保存）。

### 0.0.0b 2026-11-29 06:10（历史：2.199 计划真实容量 + 阶段）

**一句话**：用户指出“复习 30 张 N5”根本做不到；2.199 把每日计划改成**只用服务端统计的真实容量**，超容量的任务在生成/确认时被剔除并解释，并给长期目标加了**阶段**（当前阶段决定今天做什么）。源码已提交，安装版已在 06:12 热更新到 2.199（pid 42140 / port 24313）；真实模型已回归通过。

**用户这轮的三点要求**

1. 阅读工作区全部更新：已读 README、HANDOVER、STATUS、PLAN_AND_ROOM_CHAT、ARCHITECTURE/API 相关段、计划/外语代码与真实库。
2. 确认 AI 真按用户情况决定今天，不能空话：“绝对不能违反”。已查实 N5 只有 5 张已学卡、663 个未学；旧条件还按“当前选中词表”统计。2.199 按真实容量硬校验，并显示服务端算的“依据”。
3. 引入阶段：`plan_stages` + 每日任务带 `stage_id`；当前阶段按日期判定，过期自动结束；生成时只按当前阶段安排；没阶段的目标由模型建议 2–4 个阶段，确认时一起保存。

**当前版本/状态**

- 源码 **2.199**；`npm test` **326**、`test:ui` **88**、lint **277**、typecheck/build 通过；`main` 本地提交未 push。
- 安装版 **2.199**（`%LOCALAPPDATA%\PersonaHub\app`，pid 42140 / port 24313，2026-11-29 06:12 热更新；旧资源备份 `app.prev-20261129-0630`）；只改了 server/renderer，exe 未变。
- 真实数据：3 条 active 长期目标已在 `plan_goals`（英语主线标 done）；`plan_items` 之前为空（那张截图是未保存草稿）。**不要覆盖/重建真实 data。**
- 真实容量基线（只读查库 + 临时复制冒烟）：`ja-n5` 674 张，learned 5、due 0、new 663、`reviewRoom 5`、`newRoom 2`；`ielts` learned 6、`reviewRoom 6`、`newRoom 8`。

**2.199 改了什么**

- `LanguageStore.planCapacity()` 暴露每个在学词表的真实容量；`plan_items.condition_deck/stage_id` 自动补列；新增条件 `language_new`；外语条件按词表判定（旧条目才退回跨词表总数）。
- `plan-ai.ts` 提示词写入容量/当前阶段/近 7 天完成率；`normalizePlanDraft` 按容量剔除并返回中文 `warnings`；`savePlan` 确认前再校验，做不到就 400；标题里的“N 张”和条件对不上也删。
- `plan_stages` + 阶段 CRUD（`/api/plan/stage/*`）；`advanceStages()` 过期自动 done 并写 `plan.stage` 记忆；没有当前阶段的目标当天不排任务。
- UI：目标显示当前阶段，可展开阶段列表/手动加；计划页有“AI 这次能看到的真实情况”；草稿显示 warnings 和每条“依据”；可填今天可用 30–240 分钟。
- 记忆/聊天：`contextLines()` 给聊天注入当前阶段 + 各词表真实容量，避免聊天里再编数量。

**真实模型回归（2026-11-29 06:11，临时复制真实库 + 用户 Key；2 次生成 + 1 次确认）**

- `POST /api/plan/generate {availableMinutes:120, note:'今天有课，晚上才有两小时'}` → 4 条 + 9 个阶段建议：雅思新词 8（= newRoom 8）、日语 N5 新词 2（= newRoom 2）、学术文章结构精读 60 分钟、睡前记录；`warnings 0`。模型没有写 30 张。
- `POST /api/plan/confirm` → 4 条全部保存，9 个阶段按 3 个目标入库，4 条 `stageId` 全部命中（4/4）。
- 目标已有阶段后再生成：`stages=0`（不重复建议），任务仍按当前阶段，4 条 0 warnings。
- 第一次生成失败是 `maxTokens:1100` 把含 9 个阶段的 JSON 截断；已调到 2000，并在非 JSON 时把前 1200 字写进 `sidecar.log`（不含 Key）。
- 结论：真实模型会按容量收敛（8/2 而不是 30），服务端再兜底；阶段已生效。

**下一轮第一件事**

1. 用户验收：安装版 2.199 打开日程 → “今天”，点“让 AI 安排今天”，看“AI 这次能看到的真实情况”、草稿依据、阶段建议；保存后目标卡应显示当前阶段。
2. 若模型仍写出超容量数字：应看到草稿被拦下的 `warnings`（服务端兜底），并检查 `data/logs/sidecar.log` 是否有 `[plan]` 错误；不要只改提示词。
3. 观察一天：阶段过期是否正确 done、`rooms/plan` 是否出现“进入/完成第 N 阶段”卡。
4. 回归 2.198 的确认卡链路（三条目标已在库，说明当时成功；后续 `create_goal` 仍走确认卡）。

**已知边界/坑（务必看）**

- `reviewRoom` 是“已学卡里今天最多还能复习几张”（含复习往期），不等于“今天到期”；`newRoom` 是 `plan()` 按权重分到的数（日语今天 2），不是 `dailyNew=10`。
- 多条 `focus_minutes` 任务仍共享当天总专注分钟，没有按任务拆归属；这是下一批候选。
- 阶段日期按自然日、结束日包含当天；同一目标阶段不能重叠；一个目标最多 6 个阶段，模型一次最多建议 4 个。
- 计划只在 `GET /api/plan/today` / 生成时推进阶段与顺延；应用没开不会后台跑。
- 2.196 仍处于撤销状态，不要恢复“每轮都发工具”。

### 0.0.0a 2026-11-29 05:45（历史：2.198 工具链路）

**一句话**：8/11 的所有功能已落地；2.194–2.198 在修“AI 说建好了/确认卡不弹”的工具调用链路。2.198 已提交并热更新到安装版（pid 38556 / port 59244），但**还没有用真实模型回归验证 2.198 的文本 XML 解析**；下一轮第一件事就是让用户重试并确认卡片。

**当前版本/状态**

- 版本：**2.198**；`main` 本地领先未 push；工作区干净。
- 基线：`npm test` **320**、`test:ui` **85**、lint **276 文件**、typecheck/build 全过。
- 安装版：`%LOCALAPPDATA%\PersonaHub\app`，进程 **pid 38556**，sidecar 端口 **59244**；资源已含 2.198。最近备份：`app.prev-20261129-0530`（2.197）、`app.prev-20261129-0520`（2.196）、`app.prev-20261129-0510`（2.195 回退前）。
- 真实数据：三本作品、记忆、日程/任务、计划都在 `%LOCALAPPDATA%\PersonaHub\data`；真实库已确认 `plan_items.task_id`、`tasks.condition_type/condition_target/condition_focus_title` 三列存在。**不要覆盖/重建真实 data。**
- 最后提交：`2f7700a`（2.198 代码）、`60e66a2`（2.198 文档）；之前 `4104010`/`86e11d9`（2.197）、`0a5dbc8`（撤销 2.196）。

**本次会话刚完成的 2.191–2.198（不要重做）**

- 2.191：AI 每日待办（`plan_*`）+ 房间聊天 `ChatDock`（不设门槛、同一份聊天、房间 chip）。
- 2.192：房间记忆模型摘要（`memory-rooms` + `/api/memory/rooms[/summarize]`）+ 设置三层记忆视图 + 写作 `WritingAiPanel` 并入抽屉。
- 2.193：抽屉内直接确认 `ActionPanel` + 计划项“放进日程”（`task_id`）。
- 2.194：普通任务完成条件（专注满 N 分钟 / 手动；可限定专注任务名）+ 任务完成/删除联动计划项。
- 2.195：修 `shouldOfferTools`：陈述式提议后的“好/行，就这样吧”也挂工具；“好累”等不挂。
- 2.196：曾改成每轮都带工具，**用户明确否掉**，已 `git revert`（commit `0a5dbc8`）。**不要恢复每轮工具。**
- 2.197：模型仍只说不做时，对“短肯定句 + 上一轮明确提议”发 `tool_choice:'required'` 强制至少一个工具。
- 2.198：模型把调用写成 `<tool_call>{...}</tool_call>` 正文时，服务端解析成行动；强制轮 `bufferContent` 不流 XML；客户端 `stripToolCallMarkup()` 隐藏旧 XML。

**当前正在处理的 bug（最高优先）**

- 用户和 Owl 定三条长期目标（英语主线/日语小任务/作息），AI 口头说“建好了/我提了”，但确认卡不弹；`action_log` 没有 create_goal。
- 已定位：2.195 之前是工具没发；2.197 用真实 Key 复现发现工具已发但模型只回文字，所以加 `required`；2.198 发现 `required` 后模型又把调用写成 `<tool_call>` 文本，已加解析。
- **2.198 尚未真实模型回归**：只跑了单测；用户最后截图仍是 2.197 的 XML 现象。下一轮先让用户重试：

**下一轮第一件事（按顺序）**

1. 让用户在安装版 2.198 里发一句明确的：
   - `就按英语主线建` 或 `好` / `建三条目标`。
2. 观察：
   - 是否出现确认卡；
   - 卡是 `create_goal`（长期目标）还是 `create_task`（任务）；
   - 若没卡，查 `%LOCALAPPDATA%\PersonaHub\data\memory.sqlite` 的 `action_log` 最近记录、sidecar 日志、截图。
3. 若仍不出卡：
   - 用临时真实 Key 环境（见下）复现完整历史；
   - 检查请求是否带 `tool_choice:'required'`、模型返回是原生 `tool_calls`、文本 XML 还是纯文字；
   - 根据实际格式扩展 parser / 调整强制策略；不要靠猜。
4. 若出的是 `create_task` 而不是 `create_goal`：
   - 这是模型自己选了 task；先问用户是否接受任务卡，或把强制轮按上下文限定到 `create_goal`（`tool_choice: {type:'function', function:{name:'create_goal'}}`，需先验证 DeepSeek 是否支持）。
5. 修完后更新 `docs/STATUS.md`、本文件、`docs/DECISIONS.md`，跑 320+ 测试、build、`build:app`、热更新安装版。

**已知边界/坑（务必看）**

- **2.196 已撤销**：不要恢复“每轮都发工具”；当前是 2.195 门控 + 2.197 窄强制。
- 2.197 强制只对“短肯定句（好/行/可以/好，加吧）+ 上一轮明确提议（确认卡/我建/再提/提一次/看卡/卡出…）”生效；“行，就这样吧”这类长肯定句只挂工具、不强制。
- 2.198 parser 支持 `<tool_call>{"name":...}</tool_call>`、arguments 字符串、`due_date`/`dueDate`/`note` 别名、非 JSON `create_task {...}` 外壳、多块；**不覆盖** HTML 转义 `&lt;`、其他 XML 方言、模型伪代码 `create_task({...})`；遇到新格式先加 `tests/tool-text.test.mts` 用例再改。
- 强制轮 `bufferContent` 会牺牲逐字流式（正文结束后一次性出现）；正常轮仍流式。不要为了流式把 XML 重新漏出去。
- 客户端 `stripToolCallMarkup()` 只用于显示兜底；旧 `chat.json` 里可能仍有 XML，不能假设历史干净。
- 模型输出非确定：同一句“好”可能返回原生 tool_calls、文本 XML 或纯文字；不能只靠提示词，必须同时具备门控/强制/解析三层兜底。
- `ActionPanel` 的“最近行动 (3)”是账本最近记录，不代表本轮有新卡；不要把它当成确认卡。
- 房间聊天/写作抽屉的确认卡已可内联；计划项与任务状态单向联动（任务完成→计划项 auto done；计划完成不反向改任务）。

**临时真实 Key 测试法（用完必须删）**

- 复制真实 `config/web-settings.json`、`.env`、`persona.md` 到 `%TEMP%\persona-debug-tools\`（只读复制，不改真实库）。
- 启动 source server：`$env:PORT='4188'; $env:NO_OPEN='1'; $env:PERSONA_DATA_DIR="$env:TEMP\persona-debug-tools"; node --experimental-strip-types --no-warnings server/index.mts`。
- 用 `fetch('http://127.0.0.1:4188/api/chat', {...})` 发完整 history；**不要在日志/文档/聊天里打印 Key**。
- 测完 `Remove-Item` 整个临时目录、停临时服务；不要把 `.env` 或临时 DB 提交。
- 4188 可用；4190 被 fetch 禁用（bad port），不要用 4190。

**未来待办（按优先级）**

1. **当前 bug 收尾**：2.198 真实模型回归；必要时强制到具体工具/扩展 parser。
2. **日程课表/文件导入**（最初要求；目前只能手建任务/日程）。
3. **Windows 系统通知 / 免打扰**（现在用桌宠气泡代替）。
4. **心理咨询模块**（不做诊断；需先设计安全边界/参考书范围/危机处理）。
5. **技能学习模块**（用户定方向 → AI 规划；可复用长期目标/每日计划/房间聊天）。
6. **小游戏**（最初要求，具体玩法定）。
7. **外语**：口语/录音/ASR/发音评分（用户之前说暂不做）；阅读/写作/听力只覆盖雅思/英语；逐句/逐题时间戳、真人音频。
8. **记忆 L3**：洞见/1 跳链接/睡眠整理（目前到 M1+L1）。
9. **写作打磨**：Task 1 实批验收；R18 独立开关（需用户拍板）；三本设定确认（王屹辰瞳色、魏淮安母亲年龄、无名之诗设定）；日语全量校对/重复例句/译名/阅读扩容。
10. **发布**：`main` 未 push；便携包是旧版；只有用户明确授权才 push/打包。

**不要重新做/不要碰**

- 不要重做 2.187–2.198（写作 Task 1、日历定位、番茄钟、经期、随记、记忆默认加入、每日待办、房间聊天、房间摘要、写作合并、抽屉确认、计划进日程、任务条件、计划联动、工具门控/强制/解析）。
- 不要恢复 2.196 每轮工具；不要删 `初版图标.png`；不要重新导入三本小说；不要用废稿替换《未命名》。
- 真实 Key 只在 `.env`；不要提交/回显/截图/写日志。

### 0.0.1 2026-11-29 05:22 当前工作与下一轮摘要（新会话先读）

**结论：8/11 已全部落地，2.194 补任务条件/计划联动，2.195 修门控，2.197 强制确认卡，2.198 解析文本工具调用。** 2.198 已提交、构建并热更新到安装版；2.189–2.197 也在。`git status` 干净。不要重做 2.187–2.198。

#### 刚刚完成的 2.198（文本工具调用兜底）

- 现象：2.197 强制 required 后，模型把调用写成正文 `<tool_call>{"name":"create_task","arguments":{...}}</tool_call>`，界面直接显示 XML，只有“最近行动”没有新卡。
- 修复：`toolCallText.ts` 解析 `<tool_call>`（兼容 arguments 字符串、due_date/note 别名、非 JSON 外壳、多块）；强制工具轮 `bufferContent` 不流 XML，结束解析成 onToolCalls；非强制轮服务端也解析，客户端 `stripToolCallMarkup()` 隐藏旧消息 XML。
- 验证：`tests/tool-text.test.mts` 2 条；`npm test` 318 → **320**、lint 276；typecheck/build 通过；未对真实模型发请求。

#### 刚刚完成的 2.197（强制确认卡：短肯定句后 required）

- 复现：真实 Key + 临时库、完整聊天历史发“好”，`shouldOfferTools` true（工具已发），但模型仍只回“我提了…卡出来了吗？”，没有 tool_calls；不是门控漏发，是模型选择只说不做。
- 修复：`shouldForceToolCall`：短肯定句 + 上一轮明确提议（确认卡/我建/再提/提一次/看卡）时，`streamDeepSeek` 带 `tool_choice:'required'`，强制至少调一个工具；工具仍只提议，确认后执行。
- 实测：完整历史 + 真实 Key 发“好”→ `tool_proposal`（create_goal “英语主线…”），确认卡路径正常。
- 验证：tool-gating 新增 1 条（共 3）；`npm test` 317 → **318**、lint 274；只对明确提议后的短肯定句生效，闲聊/否定不强制。

#### 刚刚完成的 2.195（工具门控修复：确认卡不弹）

- 用户截图：AI 说“建三条…确认卡会弹”，用户“好”后 AI 直接说“建好了”，但没有卡；查 `action_log` 没有 create_goal，说明工具没被发送。
- 根因：`shouldOfferTools` 只在上一条 AI 有问号/“吗/要不要/需要我”时给短肯定句挂工具；上一轮是“确认卡会弹出来”这种陈述，所以“好/行，就这样吧”都没挂工具。
- 修复：短肯定句在上一轮提议（确认卡/我建/要建/帮你建…）或最近 6 条在聊目标/任务/待办/日程/计划时挂工具；“好累/好无聊”不挂；persona 加“没收到工具结果不能说已建好/已创建/已完成/已记住”。
- 验证：`tests/tool-gating.test.mts` 新增 1 条；`npm test` 316 → **317**、lint 274；没有对真实模型发测试请求（避免消耗 Key/预算）。

#### 刚刚完成的 2.194（任务完成条件 + 计划联动）

- `tasks` 新增 `condition_type/condition_target/condition_focus_title`；`FocusStore.todayByTask()` 提供当天各专注任务秒数；`ScheduleStore.evaluateConditions()` 在每次 snapshot 自动完成满足条件的任务，未满足时 UI 勾选框禁用、服务端 update 拒绝。
- 任务条件可限定专注任务名（如“运动”），留空=任意专注；`create_task` 工具支持条件，确认卡预览带“需专注 N 分钟”。
- 计划联动：任务完成 → `PlanStore.completeByTaskId` 自动完成关联计划项；任务删除 → `clearTaskId` 解除关联；计划项放进日程时继承专注条件。单向联动。
- 验证：`tests/task-conditions.test.mts` 2 条 + actions 1 条；`npm test` 313 → **316**、lint 274；API 冒烟 20 分钟计划任务/30 分钟普通任务/删除解绑；CDP 任务卡条件与编辑回填正常。

#### 刚刚完成的 2.193（抽屉内确认行动卡 + 计划项放进日程）

- `ChatDock` 直接渲染 `ActionPanel`（只传 proposed）：确认/取消/删除二次确认都在抽屉里完成，不用跳对话页；下方保留“在对话页看完整账本”。App 仍共用同一份 `actions`/`actionBusy`。
- `plan_items` 新增 `task_id`；`POST /api/plan/item/schedule` 用 `scheduleStore.create` 建任务（标题=待办、备注=brief+备注、`dueAt`=当天 20:00、时长=专注目标或 25 分钟、tag=plan），写回 taskId，重复调用幂等。`TodayPlanPanel` 显示“放进日程/已在日程”。
- 验证：`tests/plan.test.mts` 4 条（新增 taskId 不被覆盖）；`npm test` 312 → **313**；lint 273；API 冒烟任务 20:00 + taskId；CDP 种 proposed 行动后抽屉显示确认卡，点击后任务创建、卡片消失、0 console error；计划页两项显示“已在日程”。

#### 刚刚完成的 2.192（房间记忆模型摘要 + 抽屉房间记忆 + 写作助手并入）

- `memory-rooms.ts`：按 `rooms/*` 分组 active/visible/normal 卡；`GET /api/memory/rooms` 返回 label/count/cards/summary/stale；`POST /api/memory/rooms/summarize {room}` 调模型生成 ≤160 字摘要，缓存 `config/memory-summaries.json`，只送最多 20 条；无 Key/演示/预算不足 400；卡片变化标 stale。
- 设置 → 记忆新增“房间记忆（摘要）”：全局只显示房间摘要，可展开看全部（可改/归档/删）；“已生效”只留 global/*。
- `ChatDock` 打开时显示“他记得这间房的 N 条”，可展开卡片，满足全局摘要/房间全量/房间标签。
- 写作 `WritingAiPanel` 已并入抽屉：写作房间的 AI 页签移除，抽屉里“聊天 / 写作助手”切换，`writingDock` store 同步 projectId/sceneId；仍只读当前场景，不写正文/不进全局聊天。
- 未做：房间内工具确认卡（提示回对话页）。
- 验证：`tests/memory-rooms.test.mts` 3 条；`npm test` 309 → **313**、lint 273；API 冒烟分组 日程 2/随记 1，无 Key 摘要报错。

#### 刚刚完成的 2.191（AI 每日待办 + 房间聊天抽屉）

- 每日计划：`plan_goals/plan_days/plan_items` + `rooms/plan`；AI `create_goal` 确认卡或手动目标；日程房间“今天”页生成草稿（3–5 条，确认才写库）；条件专注/外语/手动；自动判定、手动完成、跳过、顺延 3 次；生成/完成/顺延写记忆；提示词带今日计划摘要。无 Key/演示/预算不足时生成报错，不伪造。
- 房间聊天：`ChatDock` 右侧抽屉，不设门槛、不新增页签；与主聊天共用同一份 messages/startRequest；消息带 `room`，主聊天/抽屉显示房间 chip；`/api/chat` 带房间上下文；有 pending 操作时提示去对话页确认。
- 未做：房间记忆模型摘要（Q7）、写作 `WritingAiPanel` 并入抽屉（Q6）；房间聊天内的工具确认卡还只能回对话页。
- 验证：`npm test` **313**、`test:ui` 85、lint **273**、typecheck/build 通过；headless CDP 实测“今天”页、手动完成、抽屉发消息/演示回复/房间 chip、0 console error。

#### 刚刚完成的 2.190（记忆默认直接加入）

- 用户 2026-11-29 明确：收件箱里的现有记忆全部收下，以后新记忆默认直接加入，不再逐条确认；出问题再说。
- `MemoryStore.addCard` 把 `candidate` 一律落成 `active`；启动时 `autoApproveCandidates()` 收下旧 candidate 并改写 Markdown 文件的 status，避免重建退回。
- 检索/注入过滤不变：sensitive/private/R18 仍不进普通上下文，“active”不等于会到处提。
- 设置 → 记忆文案改为“新记忆默认直接加入”，收件箱只接旧数据/手动待确认；误记仍可改/归档/删。
- `tests/memory-auto-approve.test.mts` 2 条；`npm test` 303 → **305**。

#### 刚刚完成的 2.189（番茄钟 / 经期对话 / 随记入记忆 + 8/11 设计稿）

- **番茄钟**：`focus_sessions` 补 `cycle_id/phase/round_index/pomodoro`（旧库自动补列）；`kind=pomodoro` 参数 25/5/15/4 可改；tick 自动流转（工作→短休→工作，每 4 轮长休），下一段从上一段计划结束时间开始；迟到 >30 秒只收尾并停循环，不补算。统计/记忆只算工作段，休息只落库。专注页第三段“番茄钟”，支持跳过本段/结束循环；跳过不计完成。
- **经期对话**：`update_cycle` 工具（start/end/add/set）+ 确认卡；自然语言日期落成具体 `YYYY-MM-DD`；未来日期/重复/已结束等失败；删除仍去设置；男性或关闭经期不提供工具；账本不回声日期。
- **随记入记忆**：`modules/notes.ts` + `note-memory.ts`，可见非敏感随记保存后串行队列提炼 ≤2 条事实 → `rooms/notes` 候选（2.190 起直接生效）；`note_memory_log` 版本幂等；无 Key/失败回落原文卡；`GET /api/notes/memory/preview` + `POST /backfill`；随记房间“整理旧随记”可预览回填。
- **8/11 设计稿**：`docs/PLAN_AND_ROOM_CHAT.md`：AI 长期目标→每日待办→完成条件→记忆；房间内聊天用右侧抽屉 + 记忆门槛（不做页签），全局记忆只显示房间摘要、房间内显示全部、记忆卡带房间标签。
- **验证**：`npm test` **303**（+14）、`test:ui` **85**、lint **261 文件**、typecheck/build 全过；headless Edge + CDP 番茄钟开始→跳过→结束、随记“整理旧随记”预览，0 console error。
- **安装版**：只改 server/renderer，`build`/`build:app` 后热更新 `app` 资源并重启，exe 不变。

#### 刚刚完成的 2.188（日历切“日/周”按选中日期定位）

- **问题**：月视图里点选任意一天后切“日”永远落在今天——`CalendarRoom` 切视图只调 `changeView(viewType)`，不带日期时 FullCalendar 沿用内部 `currentDate`（初值今天），点选只改了 React 的 `selectedDate`。
- **方案**：新增 `switchView()`，先 `gotoDate(selectedDate)` 再 `changeView()`（同时更新 `currentDate`，之后 prev/next 从选中日算起）；“今天”改走 `goToday()`，先设 `selectedDate = 今天` 再 `today()`。
- **翻页兜底**：`datesSet` 里选中日期不在可见范围（翻月/翻周/切视图）时跟到新范围起点（月 = 当月 1 号、周 = 周一、日 = 当天），右侧当天详情/高亮一起走。
- **验证**：`test:ui` **85**（新增 2 条）；headless Edge + CDP 真实鼠标点击：点 11/24 → 切“日”到 `2026-11-24`（旧版会到 11/27）、翻到 12 月切“日”到 `2026-12-01`、日视图“上一页”到 `2026-11-30`、“今天”回 `2026-11-27`、0 console error。
- **安装版**：只改 renderer，2.188 的 app 资源已热更新并重启，exe 不变。

#### 刚刚完成的 2.187（写作 Task 1 AI 批改）

- Task 1/2 共用四维批改（任务完成/连贯/词汇/语法），`IeltsWritingReview.task` 从 `2` 扩成 `1 | 2`。
- Task 1 的题面是图表页图，模型看不到；system prompt 明确“不要假装看到图表/不要编数字”，默认只评语言、结构、overview 和自洽性，Task Achievement 是保守估计。
- UI 新增「图表信息（可选）」：可粘贴图表标题、趋势、关键数字；`chartNotes` 最长 4000 字，按草稿 key 存 localStorage，填了才核对数据准确性。
- API：`POST /api/ielts/writing/review` 接收 `{ book, test, task: 1|2, text, chartNotes? }`；Task 1 会校验该 Test 有写作页图，Task 2 仍校验题面文字。
- 记录/历史：`IeltsWritingReview` 可带 `chartNotes`；写作页标题/历史列表显示 `Task 1` / `Task 2`；`openReview` 按记录 task 回开。
- 测试：`npm test` **288**（新增 2 条 Task 1 有/无图表信息）、`test:ui` **83**、lint **257 文件**、typecheck/build 全过。
- 安装版：2.187 的 app 资源已热更新并重启，exe 仍是 2.181 图标版本（SHA256 `589EAB191B6DE1085D919E317E966B98411CC63B9A4D4099DA31B8F52F20DC40`）。

#### 接下来做什么（已迁移）

> 这一节是 2.187 时期的旧建议，已过期。**当前续接优先级、当前 bug 下一步、完整待办看 §0.0.0。** 下面内容只作历史记录，不要按它排下一轮。

1. 写作 Task 1 实批验收（2.187 已接，当前不紧急）。
2. 写作 R18 独立开关（需用户拍板，用户之前说先不做）。
3. 三本内容确认（王屹辰瞳色、魏淮安母亲年龄、无名之诗设定）。
4. 日语剩余收尾（全量校对/重复例句/译名/阅读扩容）。
5. 桌面/发布残留（系统通知、NSIS、Tauri 气泡 E2E）；push 需授权。
6. 明确不做/暂停：校园网排查、app updater、写作第三方插件、写作修订 UI、跨作品共享 Codex、日语音频/听力/导入。

#### 容易误判/不要碰

- **不要声称 Task 1 已核对图表数字**：没有 `chartNotes` 时只是语言/结构评估；UI 和文档都要保留这个 caveat。
- **不要把 `IeltsWritingReview.task` 改回 `2`**：旧记录仍按 `task=2` 兼容，新 Task 1 记录必须是 `1`。
- **不要重跑日语 `fill-ja-content.mts --only=all`**：会覆盖已修译文；要补只跑单个 `--only=` 并先备份。
- **不要重新导入三本**，不要用废稿替换《未命名》，不要把结尾篇/番外塞回正文。
- **`THIRD_PARTY_NOTICES.md` 已有日语来源（2.173）**，不要再写“还没写”。
- **图标**：`初版图标.png` 是 2.181 的 1753×1753 红线圆形 + 18% 渐变源图；不要删/替换而不重导出 `src-tauri/icons/` 与 `pet.webp`。
- **测试基线**：320/85/276；`[memory] broken.md: EISDIR` 是既有测试夹具警告，不是失败。
- **2.187 没跑真实 Key 的 Task 1 批改**：只覆盖 prompt/parse 纯函数、typecheck、build 和安装版资源；第一次让用户实批时，确认“未提供图表数据”的 caveat 是否出现。UI 也没有单独的 IeltsWritingPanel 组件测试。

#### 开工验证命令

```powershell
git status --short      # 期望：空
git log --oneline -8    # 最新应为 2.198 交接提交；2.197/2.198 代码见最近提交
npm run typecheck
npm run lint            # 277 文件
npm test                # 333 条
npm run test:ui         # 93 条
npm run build
```

只改 server/renderer 时：`npm run build` + `npm run build:app`，停 app → 替换 `%LOCALAPPDATA%\PersonaHub\app\app` → 正常启动；不要覆盖真实 `data`。

最近八轮（历史，止于 2.157）：
1. **2.131 大管家视角**（`6a456c3`）：聊天提示词能看到其他房间的 active 记忆（`rooms/*`，排除 chat/demo）和最近 8 条主动消息；private/sensitive/R18 仍不注入。
2. **2.132 写作模块设计稿**（`8cd7239`）：书架 + 单作品工作区、项目→卷/章/场景、Codex 分两期、AI 只做评论/头脑风暴。
3. **2.133 写作 Phase 1**（`3b1203d` + `b11a2d8`）：书架、结构树、CodeMirror、自动保存、节拍、规划状态、字数、Markdown/TXT 导出、写作词典。
4. **2.135 安装版验收 + 切作品回显修复**：热更新 `%LOCALAPPDATA%\PersonaHub\app`，多本隔离/自动保存/导出/重启持久化全部实测；修掉“切作品回来正文空白”的 query 缓存问题。
5. **2.136 写作树 UX**：去掉章名前「章」、× 改成 20×20 居中、文案改“多本作品”、章节/场景标题+备注内联编辑（按 id，备注不进正文）。
6. **2.137 聊天顺序修复**：同一毫秒的 user/assistant 重启后会被 id 排反；改为用户先、AI 后，旧 chat.json 自动修复。
7. **2.138 聊天能看到写作元信息**：能力边界补写作房间；聊天提示词注入作品名/字数/场景数（不注入正文），修掉 AI 说“写作模块还没接进来”。
8. **2.139 导入三本 + 规划层**：未命名/灿烂千阳/无名之诗进真实库；Codex、情节线、章/场状态标签、大纲板上线；正文哈希校验 0 mismatch。
9. **2.140 选择支合并 + 顾清和**：6 个一句话分支并回 3 个父场景（灿烂 21 场/11,109 字）；正文/备注统一 `孙闻卿→顾清和`；情节圆点全屏 bug 修复。
10. **2.141 专注模式版心**：编辑器宽度改 CSS 变量，专注 `min(1200px, 88vw)`，接近 Word 版心比例；普通模式仍 860px。
11. **2.142 真专注 + 字号**：专注隐藏房间/书/场景/节拍顶栏，左上浮动退出；选区改深色；字号未选中改全局、选中改范围（`font_ranges` JSON 持久化）。
12. **2.143 本作品搜索**：顶栏「搜索」/`Ctrl+F`，搜章节/场景/梗概/正文；点结果跳场景并选中正文命中处。
13. **2.144 人物澄清 + 版本对比**：曲千羽海蓝眼、王屹辰瞳色待定、魏淮安母亲约 5 岁（待确认）；《未命名》两版对比在桌面「未命名版本对比」。**下一步：每日目标/连续天数、阅读输入，然后 AI 侧栏。**
14. **2.145 目标/阅读**：`writing_projects.daily_goal` + `writing_daily_stats`（本地日、只记正向 delta），顶栏今日/连续；`writing_readings` 阅读输入（在读/摘抄/为什么抄/读后），右栏「阅读」。
15. **2.146 侧栏 AI**：右栏「AI」评论/头脑风暴；上下文只取当前作品/场景 + 节拍 + 相关 Codex；不改正文/不写记忆；真实模型验收通过。
16. **2.147 写作摘要 + 复盘**：`rooms/writing` 每日 candidate（同作品同日一张，只含字数/连续/场名）；全局聊天加今日写作摘要；顶栏「复盘」看 30 天曲线、完成场景/章、目标进度。
17. **2.148 外语/归档**：今天页「顺手做一段」按 `plan.decks`，复盘加 7 天柱图；练习页旧文案清理；聊天归档按文件 mtime/size 缓存解析。
18. **2.149 写作正式对话框**：新建卷/章/场景、改名、作品设置（名/目标/每日目标/**简介**）、每日目标全部换成 `WritingDialogs.tsx` 的对话框；Esc/遮罩/× 可关，Enter 确认；写库仍是异步 action；新增 6 条 UI 测试（`test:ui` 30）。
19. **2.150 跨章/跨卷拖拽**：`reorder` 加可选 `parentId`（章→卷、场→章），服务端校验父级归属并同事务写父列；树里补跨章/跨卷 drop 与 `is-drop-target` 高亮，移动前 flush 保存；新增 1 条服务端 + 5 条 UI 测试（`274 / 35`）。
20. **2.151 书架删除 + 确认框统一**：书架卡片加「删除」，写作 6 处 `window.confirm` 全换 `WritingConfirmDialog`（Esc/遮罩可退、Enter 不误确认）；`useWritingConfirm` 共用状态；新增 6 条 UI 测试（`test:ui` 41）。
21. **2.152 导出对话框**：三格式选择 + `idle/running/done/error` 四态；成功显示文件数与路径、可再导一次，失败框内重试；导出前先 flush 保存；新增 3 条 UI 测试（`test:ui` 44）。
22. **2.153 大纲板拖拽**：抽 `moveWithinList` 公共函数；大纲板场景可拖到别的场景前/章卡末尾，跨章自动带 `parentId`，落点高亮；新增 8 条测试（`test:ui` 52）。
23. **2.154 导出范围**：`WritingExportScope`（整本/当前章/当前场景）；服务端校验归属并按范围过滤，目录与文件名带范围后缀，index 记范围；对话框新增三选；新增 2 条组件测试（`test:ui` 54）。
24. **2.155 AI 流式**：`POST /api/writing/ai/stream`（SSE chunk/done/error）；`completeDeepSeekStream` 复用同一用量记账；面板边收边渲染并支持「停止」；新增 6 条测试（`test:ui` 60）。
25. **2.156 窄屏布局**：右栏抽屉断点 1180 → 1300px；1254 窗口正文从 351px 回到 681px；纯 CSS，测试数不变。
26. **2.157 导出后打开目录**：`POST /api/open-path`（只允许 DATA_DIR 内路径）；导出完成区加「复制路径」「打开文件夹」；新增 1 条组件测试（`test:ui` 61）。

**下一步（按顺序）**：
1. 先读 §0.0.1（当前摘要）、§0.4（当前待办）与 §0.16（日语模块完整交接）。
2. 2.158–2.187 的逐条摘要见 §0.3 表；2.186 是日程结束时间，2.187 是写作 Task 1 批改。
3. 写作 Task 1 已接（2.187），先让用户验收；写作只剩 `R18` 独立开关（需拍板），不要重做已完成的对话框/拖拽/导出/流式/多轮。
4. 三本内容还有待确认项（王屹辰瞳色、魏淮安失去母亲的年龄、无名之诗设定），见 §0.13。

几条别再问/别重复：
- 校园网排查按用户 2026-11-19 指示**暂停**（§0.10 保留现场）。
- 旧 `global/ai` 3 张卡**不恢复注入**（D141）。
- 外语「重置复习进度」已执行（2.128），**不要重复重置**。
- **三本小说不是同一世界观**（用户 2026-11-22 明确）：不做共享 Codex；以后同系列也只能显式复制。
- **用户没写过随记**：写作模块不做旧随记迁移；现有「随记」房间保留。
- **写作不做修订 UI**（用户明确“先不做”）；靠自动保存、每日备份、Markdown 导出兜底。
- **写作不做第三方插件系统**；先复用现有房间/模块模式。

### 0.1 一句话状态

- **产品**：聊天 + 记忆 + 专注 + 日程/日历 + 外语（今天/练习/资料）+ **写作（三本作品 + Codex/情节线/大纲/目标/阅读/复盘/侧栏 AI + 选择支合并/结尾篇/番外）** 可用；心理咨询、技能学习、小游戏未做；外语口语/逐句时间戳未做；写作只剩 R18 独立开关（需拍板）等打磨项。
- **技术**：本地 Node 服务（`server/index.mts` + `routes/`）+ React 渲染层；安装版是 Tauri 2 + 内置 Node sidecar；数据在 `%LOCALAPPDATA%\PersonaHub\data`。
- **记忆**：M0/M1 卡片 + L1 情节（schema v3）；每轮注入有硬上限（core 24 + FTS 3 + 最近 5 + 他说过 3 + 房间 4 + 大管家其他房间 10 + 主动消息 8）；情节注入开关默认关。**P2 已完成（2.159）**：情节可归档/恢复（不进提示词、可恢复），设置里可查重合并/归档候选。
- **写作**：三本已导入——未命名 13 章/37 场/26,809 字、灿烂千阳 **7 章/24 场/17,775 字**（含结尾篇《再见。》《0372》与番外《圣诞快乐》）、无名之诗 3 章/6 场/3,508 字；Codex 21/35/20 条；每本一条主线情节线。`writing_*` 表在 `memory.sqlite`，全部带 `project_id`；不做修订/插件。全局聊天只看作品名/字数/场景数。
- **外语**：英语（四级/日常/雅思 1,625/句式/海南）+ 日语 N5 **674 词**（中文释义 674/674、例句中文 674/674、主题标签 674、振假名）；FSRS-6 调度，默认每天 10 新词；日语练习页已有 **词汇/五十音/汉字/语法/阅读/输入/输出/复盘**；输出可按 N5/N4/N3 选题，语法中文 280/280。
- **最近版本**：2.131 大管家、2.132 写作设计、2.133 写作 Phase 1、2.134 交接刷新、2.135 安装版验收 + 切作品回显修复、2.136 写作树 UX、2.137 聊天顺序修复、2.138 聊天可看写作元信息、2.139 三本导入 + Codex/情节线/大纲、2.140 选择支合并 + 顾清和、2.141 专注版心、2.142 真专注 + 字号、2.143 本作品搜索、2.144 人物澄清 + 版本对比、2.145 目标/阅读、2.146 侧栏 AI、2.147 摘要/复盘、2.148 外语/归档、2.149 写作正式对话框、2.150 跨章/跨卷拖拽、2.151 书架删除/确认框统一、2.152 导出对话框、2.153 大纲板拖拽、2.154 导出范围、2.155 AI 流式、2.156 窄屏布局断点、2.157 导出后打开目录、2.158 灿烂结尾篇/番外导入、2.159 记忆 P2 归档/查重 UI、2.160 称呼与术语修正、2.161 排版偏好、2.162 AI 流式真实 Key 验收、2.163 AI 多轮历史、2.164 聊天归档基准、2.165 FSRS-6、2.166 日语 N5 674 词、2.167 五十音/汉字卡、2.168 N5–N3 语法/分级阅读、2.169 输出分级、2.170 数据补齐 + 默认 10 新词、2.171 交接刷新、2.172 日语 AI 初译抽查与修正、2.173 第三方许可/关于页、2.174 日语主题筛选 UI、2.175 新词两键学习步、2.176 提交图标源图、2.177–2.181 图标裁剪/渐变、2.182 日语补 10 条例句 + 重点抽查、2.183 学习卡到期自动回流、2.184/2.185 桌宠浮动/点击区、2.186 日程提示词结束时间、2.187 写作 Task 1 AI 批改、2.188 日历切视图跟随选中日期、2.189 番茄钟/经期对话/随记入记忆、2.190 记忆默认直接加入、2.191 AI 每日待办 + 房间聊天抽屉、2.192 房间记忆模型摘要/写作助手并入、2.193 抽屉内确认卡/计划项进日程、2.194 任务条件/计划联动、2.195 工具门控修复、2.197 强制确认卡、2.198 文本工具调用兜底。
- **基线（2026-11-29 05:45 实测）**：`npm test` 320 条、`test:ui` 85 条、lint 276 文件 0 告警、typecheck 与 build 通过；`git status` 干净。

### 0.2 开工先跑（2026-11-29 05:22 实测）

```powershell
git status --short      # 期望：空
git log --oneline -8    # 期望：最新为本次交接文档提交
npm run typecheck       # 期望：无 TS 错误
npm run lint            # 期望：Checked 277 files, 0 告警
npm test                # 期望：333 条全过（约 13s）
npm run test:ui         # 期望：93 条全过（22 个文件，maxWorkers=4）
npm run build           # 期望：LanguageRoom 约 542KB
```

**当前数据快照（2026-11-27 21:35，只读/近似；以实际 `data` 为准）**

| 项 | 值 |
|---|---|
| `chat.json` | 最近 200 条（11-21→11-22；具体以文件为准） |
| `chat-archive` | 2026-11.jsonl 约 115KB；模型读不到，只给“加载更早/展开原文” |
| `memories` | 约 167 张卡片；具体分布用只读副本查 |
| `memory_episodes` | 现有 model 纪要；具体条数以只读副本为准 |
| `writing_*` | **三本已导入真实库**（未命名/灿烂千阳/无名之诗，见 §0.15）；不要重新导入；测试作品「验收甲/乙/丙」已删 |
| 关键设置 | `memoryEnabled=true`、`memoryEpisodesEnabled=false`、`chatRetention=200`、`demoMode=false`（真实 Key） |
| schema | v3（`memories.speaker/claim`、`memory_episodes.summary_kind/digest_json`） |

**安装版**：`%LOCALAPPDATA%\PersonaHub\app`，**2026-11-30 12:00 已热更新到 2.211**（pid 6636 / port 20953），资源含新词待办组名修复 + 写作右栏页签修复 + 最近完成归档 + 重新安排保留已完成 + 阶段“AI 直接分” + 外语按词表分开做 + 计划“怎么完成” + 今天页日期标题 + 输入框样式；上一版资源备份 `app.prev-20261130-1200`、`app.prev-20261130-0958`；exe 未变（仍是 2.181 图标版本）；只改 server/renderer 时按 §0.7 热更新。

**关键备份**

- schema v3 前：`data/backups/manual-20261117-1552-before-v3/`
- 旧纪要重算前：`data/backups/manual-20261117T091833-before-episode-recompute/`
- 外语重置前（`VACUUM INTO`）：`data/backups/manual-20261117T095050-before-language-reset/`
- 记忆时间回填（**旧脚本备份的是改后内容**）：`data/backups/memory-timeline-*`；真正改前版本在 `data/backups/auto-2026-11-17/`
- 每日自动备份：`auto-2026-11-18`、`auto-2026-11-19` 等（保留 7 天）
- 写作 Phase 1 未改真实数据；测试/Edge 冒烟都用 `%TEMP%` 数据目录，没写 `%LOCALAPPDATA%`。

### 0.3 最近（11/22–11/27）做了什么

| 版本 | 内容 | 关键文件 |
|---|---|---|
| 2.131 | **大管家视角**：`MemoryStore.householdLines()` 取其他房间 active/normal 卡（每房间最新 2 条 + 当前句子 FTS 命中，最多 10 条）；`ProactiveStore.promptLines()` 取最近 8 条主动消息；`buildSystemPrompt` 新增两段；private/sensitive/R18 仍排除 | `server/memory.ts`、`server/proactive.ts`、`server/persona.ts`、`server/chat-stream.ts`、`tests/memory-prompt.test.mts`、`tests/memory-episodes.test.mts` |
| 2.132 | **写作模块设计稿**：书架 + 单作品工作区；项目→卷/章/场景；场景节拍 + Fixed/Flexible/Undefined；SQLite 主 + Markdown 导出；CodeMirror；完整 Codex 分两期；阅读放“输入”页；AI 只做评论/头脑风暴、只侧栏；不做修订/插件/云同步 | `docs/WRITING_MODULE.md` |
| 2.133 | **写作 Phase 1**：书架（新建/打开/归档/删除）、项目树（拖拽/改名/删除）、CodeMirror + 900ms 自动保存、场景标题/梗概/规划状态/节拍、字数、Markdown 目录/单文件/TXT 导出、写作词典、专注模式；所有 `writing_*` 带 `project_id` | `server/writing-store.ts`、`server/routes/writing.ts`、`src/renderer/src/components/Writing*.tsx`、`src/shared/types.ts`、`src/shared/writing.ts`、`src/renderer/src/styles/writing.css`、`tests/writing.test.mts` |
| 2.134 | **交接刷新（无代码）**：把写作 Phase 1、安装版未更新、Phase 2/3 待办、用户已定边界、新坑写进 HANDOVER §0 | `docs/HANDOVER.md`、`docs/STATUS.md` |
| 2.135 | **安装版验收 + 切作品回显修复**：热更新 `%LOCALAPPDATA%\PersonaHub\app`；三本隔离/自动保存/导出/重启持久化实测通过；作品详情 query 改 `staleTime:0 + gcTime:0`，书架 query 改 `staleTime:0`，修掉“切作品回来正文空白、字数归 0” | `src/renderer/src/components/WritingWorkspace.tsx`、`WritingRoom.tsx`、`docs/STATUS.md`、`docs/HANDOVER.md` |
| 2.136 | **写作树 UX**：删章名前「章」、`.writing-tree-icon.danger` 重置全局 danger 胶囊并 20×20 居中、文案“多本作品”、章节/场景标题+备注内联编辑（`synopsis`，按 id 更新，不进正文）；测试补改名稳定性断言 | `WritingTree.tsx`、`WritingWorkspace.tsx`、`WritingShelf.tsx`、`writing.css`、`tests/writing.test.mts`、`docs/STATUS.md` |
| 2.137 | **聊天顺序修复**：同一毫秒的 user/assistant 在重启后按随机 id 排反；新消息用 `nextChatTimes` 递增时间，加载/归档/保存用“用户先、AI 后 +1ms”稳定排序，旧 `chat.json` 自动修复 | `src/shared/chat-order.ts`、`server/chat-history.ts`、`src/renderer/src/App.tsx`、`tests/chat-history.test.mts`、`docs/STATUS.md` |
| 2.138 | **聊天知道写作房间**：能力边界补写作；`WritingStore.summaryLines()` 只注入作品名/字数/场景数，`chat-stream` 并入模块状态；正文/设定/备注仍不进聊天 | `server/writing-store.ts`、`server/chat-stream.ts`、`server/persona.ts`、`server/index.mts`、`tests/writing.test.mts`、`tests/memory-episodes.test.mts`、`docs/STATUS.md` |
| 2.139 | **三本导入 + Codex/情节线/大纲**：真实库写入未命名 13 章/37 场、灿烂千阳 6 章/27 场、无名之诗 3 章/6 场；Codex 21/35/20 条；新增 codex/plot 表、章/场 status/tags、独立 notes；右栏设定/情节/大纲接真数据；正文哈希 0 mismatch | `server/writing-store.ts`、`server/routes/writing.ts`、`src/shared/types.ts`、`src/renderer/src/components/WritingCodexPanel.tsx`、`WritingPlotPanel.tsx`、`WritingOutlinePanel.tsx`、`src/renderer/src/components/WritingWorkspace.tsx`、`tests/writing.test.mts`、`docs/STATUS.md` |
| 2.140 | **选择支合并 + 顾清和**：删除 6 个单句 A/B 场景，并回 3 个父场景正文（分隔标签+notes）；灿烂 21 场/11,109 字；正文/备注 `孙闻卿→顾清和`；备份/报告在 imports 目录 | 数据变更（无代码表结构）；`docs/STATUS.md`、`docs/HANDOVER.md` |
| 2.141 | **专注模式版心**：编辑器 max-width 改 CSS 变量；专注 `min(1200px, 88vw)`，普通 860px；1536 视口正文 1200 / 窗格 1224 | `src/renderer/src/components/WritingEditor.tsx`、`src/renderer/src/styles/writing.css`、`docs/STATUS.md` |
| 2.142 | **真专注 + 字号**：专注隐藏全部顶栏/节拍，浮动退出；选区深色；未选中改全局字号、选中改范围，`writing_scenes.font_ranges` 持久化，正文仍纯 Markdown | `WritingEditor.tsx`、`WritingWorkspace.tsx`、`server/writing-store.ts`、`src/shared/types.ts`、`writing.css`、`base.css`、`tests/writing.test.mts` |
| 2.143 | **本作品搜索**：顶栏「搜索」/`Ctrl+F`，搜章节/场景/梗概/正文，点结果跳场景并选中正文命中处；纯前端，无新表 | `src/shared/writingSearch.ts`、`WritingWorkspace.tsx`、`WritingEditor.tsx`、`writing.css`、`tests/writing.test.mts` |
| 2.144 | **人物澄清 + 版本对比**：曲千羽海蓝眼、王屹辰瞳色待定、魏淮安母亲约 5 岁（待确认）；《未命名》两版对比文件在桌面「未命名版本对比」 | 数据/Codex 更新，无代码表结构；`docs/STATUS.md` |
| 2.145 | **每日目标 + 阅读输入**：`daily_goal`/`writing_daily_stats`、顶栏今日/连续；`writing_readings` 阅读页签五字段；按 project 隔离 | `server/writing-store.ts`、`routes/writing.ts`、`types.ts`、`webLab.ts`、`WritingWorkspace.tsx`、`WritingReadingPanel.tsx`、`writing.css`、`tests/writing.test.mts` |
| 2.146 | **侧栏 AI**：`POST /api/writing/ai` + `WritingAiPanel`；评论/头脑风暴，只读当前场景/节拍/相关 Codex，不改正文/不写记忆；无 Key/演示/预算错误明确 | `server/writing-ai.ts`、`routes/writing.ts`、`index.mts`、`types.ts`、`webLab.ts`、`WritingAiPanel.tsx`、`WritingWorkspace.tsx`、`writing.css`、`tests/writing.test.mts` |
| 2.147 | **摘要/复盘**：`writing.daily` → `rooms/writing` candidate（同作品同日一张，只含字数/连续/场名）；`summaryLines` 加今日写作；顶栏「复盘」30 天曲线/完成场景/目标 | `server/modules/writing.ts`、`memory-worker.ts`、`writing-store.ts`、`index.mts`、`WritingReviewPanel.tsx`、`WritingWorkspace.tsx`、`writing.css`、`tests/writing.test.mts` |
| 2.148 | **外语/归档**：今天页「顺手做一段」按 `plan.decks`；复盘 7 天柱图；清理练习页旧文案；聊天归档按文件 mtime/size 缓存解析 | `LanguageRoom.tsx`、`ReviewPanel.tsx`、`language.css`、`types.ts`、`language-store.ts`、`chat-history.ts`、`docs/*` |
| 2.149 | **写作正式对话框**：新建卷/章/场景、改名、作品设置（名/目标/每日目标/简介）、每日目标改用 `WritingDialogs.tsx`；Esc/遮罩/× 关闭、Enter 确认、IME 保护；写库仍走异步 action | `WritingDialogs.tsx`（新）、`WritingWorkspace.tsx`、`writing.css`、`tests/ui/writing-dialogs.test.tsx`、`docs/*` |
| 2.150 | **跨章/跨卷拖拽**：`reorder` 加可选 `parentId`，服务端校验父级并同事务写 `sort_order` + 父列；树支持场→章、章→卷/未分卷 drop 与 `is-drop-target` 高亮；移动前 flush 保存 | `types.ts`、`server/writing-store.ts`、`WritingTree.tsx`、`WritingWorkspace.tsx`、`writing.css`、`tests/writing.test.mts`、`tests/ui/writing-tree.test.tsx` |
| 2.151 | **书架删除 + 确认框统一**：卡片加「删除」（归档区也补），写作 6 处 `window.confirm` 换 `WritingConfirmDialog`；`useWritingConfirm` 共用状态；Esc/遮罩可退、Enter 不误确认 | `WritingDialogs.tsx`、`WritingShelf.tsx`、`WritingWorkspace.tsx`、`WritingCodexPanel.tsx`、`WritingPlotPanel.tsx`、`WritingReadingPanel.tsx`、`writing.css`、`tests/ui/writing-dialogs.test.tsx`、`tests/ui/writing-shelf.test.tsx` |
| 2.152 | **导出对话框**：格式三选一 + 导出中/成功/失败四态；成功显示文件数+路径、可再导一次，失败框内重试；导出前先 flush | `WritingDialogs.tsx`、`WritingWorkspace.tsx`、`writing.css`、`tests/ui/writing-export-dialog.test.tsx` |
| 2.153 | **大纲板拖拽**：抽 `src/shared/writingMove.ts` 的 `moveWithinList`（树复用）；大纲板场景可跨章移动/插入排序，落点高亮；章排序仍回树 | `src/shared/writingMove.ts`（新）、`WritingTree.tsx`、`WritingOutlinePanel.tsx`、`WritingWorkspace.tsx`、`writing.css`、`tests/ui/writing-move.test.tsx`、`tests/ui/writing-outline.test.tsx` |
| 2.154 | **导出范围**：`WritingExportScope`（整本/当前章/当前场景）；服务端校验归属、过滤内容、目录与文件名带范围后缀；导出对话框加「导出范围」三选 | `types.ts`、`server/writing-store.ts`、`WritingDialogs.tsx`、`WritingWorkspace.tsx`、`writing.css`、`tests/writing.test.mts`、`tests/ui/writing-export-dialog.test.tsx` |
| 2.155 | **AI 流式**：`POST /api/writing/ai/stream`（SSE chunk/done/error）；`completeDeepSeekStream` 逐块回调 + 同一用量记账；`parseWritingAiStreamLine` + `streamWritingAi` + 面板边收边渲染/停止 | `server/index.mts`、`server/routes/writing.ts`、`src/shared/writingAiStream.ts`（新）、`webLab.ts`、`types.ts`、`WritingAiPanel.tsx`、`tests/ui/writing-ai-stream.test.tsx`、`tests/ui/writing-ai-panel.test.tsx` |
| 2.156 | **窄屏布局**：右栏抽屉断点 1180 → 1300px；≤1300 两栏 + 「规划」抽屉，1254 窗口正文 351 → 681px | `writing.css`、`docs/*` |
| 2.157 | **导出后打开目录**：`POST /api/open-path`（只允许 DATA_DIR 内路径）；导出完成区「复制路径」「打开文件夹」 | `server/index.mts`、`server/routes/data.ts`、`types.ts`、`webLab.ts`、`WritingDialogs.tsx`、`writing.css`、`tests/ui/writing-export-dialog.test.tsx` |
| 2.158 | **灿烂结尾篇/番外导入**：`再见。`、`0372` 进「结尾 未完待续」章（场景顺序 未完待续→再见。→0372）；`圣诞快乐` 作为番外新章；灿烂 7 章/24 场/17,775 字 | 数据变更（无代码）；备份 `manual-2026-11-25T22-38-23-before-ending-import`；`docs/STATUS.md` |
| 2.159 | **记忆 P2**：情节归档/恢复（不进提示词，可恢复）+ 重复候选 UI（保留 A/B、合并、忽略；不自动合并） | `server/memory.ts`、`server/memory-duplicates.ts`（新）、`routes/memory.ts`、`types.ts`、`webLab.ts`、`MemorySettings.tsx`、`tests/memory-duplicates.test.mts`、`tests/ui/memory-p2.test.tsx`、`vitest.config.mts` |
| 2.160 | **称呼/术语**：番外《圣诞快乐》3 处 `闻卿姐→清和姐`；Codex 魏淮安条目改「失去母亲的年龄」 | 数据变更（无代码）；备份 `manual-2026-11-25T23-03-05-before-nickname-codex-fix`；`docs/STATUS.md` |
| 2.161 | **排版偏好**：行距 1.6–2.2、段距（空行倍数）、段首缩进、字体；`localStorage['writing-type-prefs']`，只改显示不写正文 | `src/shared/writingType.ts`（新）、`WritingEditor.tsx`、`writing.css`、`tests/ui/writing-type.test.tsx` |
| 2.162 | **AI 流式真实 Key 验收**：48 chunk、首块 473ms、总 925ms、72 字；用量 ¥0.000448，无真实库写入 | 无代码；`docs/STATUS.md` |
| 2.163 | **AI 多轮历史**：侧栏同一场景可追问；服务端带最近 6 条（截 2000 字/条），面板按场景缓存 8 条、可清空；真实双轮引用上一轮建议 | `types.ts`、`writing-ai.ts`、`WritingAiPanel.tsx`、`writing.css`、`tests/writing.test.mts`、`tests/ui/writing-ai-panel.test.tsx` |
| 2.164 | **聊天归档基准**：`npm run bench:chat-archive` 合成 5k/20k/100k 条，冷 33/83/368ms、热 6.4/5.7/32.4ms、page 4.6/7.1/34.2ms；真实归档仅 712 条 | `scripts/bench-chat-archive.mts`（新）、`package.json`、`docs/STATUS.md` |
| 2.165 | **FSRS-6**：21 权重、动态 decay、同日 short-term stability、难度 linear damping、忘记 S 取长期/短期较小值 | `server/language-srs.ts`、`tests/language-srs.test.mts` |
| 2.166 | **日语 N5 674 词**：OpenJLPT + 日中词库 + Kanjium 词频；中文 85.6%，例句振假名；老库补灌 +617、清 3 旧卡至 674 | `scripts/build-ja-n5.mts`、`server/decks/ja-n5.json`、`language-decks.ts`、`language-store.ts`、`FuriganaText.tsx`、`LanguageRoom.tsx`、`language.css`、`tests/ui/furigana.test.tsx` |
| 2.167 | **五十音 + N5 汉字卡**：平/片假名 46+25、认读/罗马音打字；84 汉字音训读/例词/已认识标记；日语练习页新增两个页签 | `src/shared/kana.ts`、`src/shared/ja-kanji-n5.json`、`KanaPanel.tsx`、`KanjiPanel.tsx`、`LanguageRoom.tsx`、`language.css`、`tests/ui/kana.test.tsx` |
| 2.168 | **N5–N3 语法 + 分级阅读**：280 语法点（中文 62/280，其余 EN）、9 段原创 N5–N3 短文（振假名+中文）；日语练习页新增语法/阅读页签 | `scripts/build-ja-grammar.mts`、`src/shared/ja-grammar-n5n3.json`、`src/shared/ja-reading.ts`、`GrammarPanel.tsx`、`ReadingPanel.tsx`、`LanguageRoom.tsx`、`language.css`、`tests/ui/ja-grammar-reading.test.tsx` |
| 2.169 | **输出分级**：N5/N4/N3 各 8 题（+原 30 通用）；API `level`；OutputPanel 等级选择器；批改按等级要求 | `server/language-output.ts`、`server/routes/language-ai.ts`、`types.ts`、`webLab.ts`、`OutputPanel.tsx`、`language.css`、`tests/language-practice.test.mts` |
| 2.170 | **数据补齐**：词义 674/674、例句中文 664/674、语法中文 280/280、主题标签 674；元数据 v3；默认新词 10 | `scripts/fill-ja-content.mts`、`ja-n5.json`、`ja-grammar-n5n3.json`、`language-store.ts`、`tests/language-store.test.mts` |
| 2.171 | **交接刷新**：补 §0.16 日语模块说明书、未跟踪图标/许可/AI 初译备注；无产品代码改动 | `docs/HANDOVER.md`、`docs/STATUS.md` |
| 2.172 | **日语 AI 初译抽查**：674/664/280 全量结构检查 + 40 词/40 语法抽样；修 6 处 Tatoeba id 泄漏、3 条同音词义、1 条例句误译、46 条语法中文、词性标签；元数据 v3→v4；新增 `ja:audit` 与 3 条数据测试 | `scripts/audit-ja-content.mts`（新）、`ja-n5.json`、`ja-grammar-n5n3.json`、`language-store.ts`、`tests/ja-content.test.mts`（新）、`docs/JA_CONTENT_REVIEW.md`（新） |
| 2.173 | **许可署名 + 关于页**：补 OpenJLPT/Tatoeba/日中词库/Kanjium/JMdict/AI 初译许可；设置新增「关于」页；打包复制 `THIRD_PARTY_NOTICES.md` | `THIRD_PARTY_NOTICES.md`、`AboutSettings.tsx`（新）、`SettingsModal.tsx`、`settings.css`、`build-app-resources.mjs`、`tests/ui/settings-modal.test.tsx` |
| 2.174 | **日语主题筛选 UI**：日语词库右栏主题 chip（计数/过滤/卡片标签/空态/切表清空）；新增 `language-ja.css`；修复 `language.css` 历史 GBK 注释 | `LanguageRoom.tsx`、`styles/language-ja.css`（新）、`styles.css`、`language.css`、`tests/ui/language-room.test.tsx` |
| 2.175 | **新词两键学习步**：新词/learning 只给「还不熟 / 记住了」，不熟 10 分钟后到期、记住 1 天毕业；复习卡保持三键；学习步骤不计复习数/正确率；完成页可刷新学习卡 | `language-srs.ts`、`language-store.ts`、`LanguageRoom.tsx`、`language.css`、`types.ts`、`tests/language-srs.test.mts`、`tests/language-store.test.mts`、`tests/language-practice.test.mts`、`tests/ui/language-room.test.tsx` |
| 2.176 | **提交图标源图**：用户确认根目录 `初版图标.png` 是 app/桌宠图标；提交 2048×2048 源图，README 标注，工作区从此干净 | `初版图标.png`、`README.md`、`docs/STATUS.md`、`docs/HANDOVER.md` |
| 2.177 | **图标裁剪（已回退）**：2048→1408，圆形羽化；用户反馈太丑，2.178 撤销 | `初版图标.png`、`src-tauri/icons/*`、`pet.webp` |
| 2.178 | **恢复原图标**：回退 2.177，恢复 2048 源图与全部派生图标；重编译安装 exe | `初版图标.png`、`src-tauri/icons/*`、`pet.webp`、`docs/*` |
| 2.179 | **按红线圆形裁剪**：以用户红线（1280 图中圆心 639.5,624、半径 547.95）映射到 2048，裁正方形 1753×1753，圆外透明、圆内不变；重导出并安装 | `初版图标.png`、`src-tauri/icons/*`、`pet.webp`、`docs/*` |
| 2.180 | **外缘渐变**：在 2.179 圆内不变的前提下，外缘 10% 半径做径向 smoothstep 渐变，消除深色背景上的硬圆边；重导出并安装 | `初版图标.png`、`src-tauri/icons/*`、`pet.webp`、`docs/*` |
| 2.181 | **再柔一点**：外缘渐变从 10% 加深到 18%，圆内仍不变；重导出并安装 | `初版图标.png`、`src-tauri/icons/*`、`pet.webp`、`docs/*` |
| 2.182 | **日语收尾**：补 10 条无例句（674/674 例句）、修「ここ」等 10 条词义/文案、语法「までに」；元数据 v4→v5；重点抽查 80 词 + 80 语法 | `server/decks/ja-n5.json`、`ja-grammar-n5n3.json`、`language-store.ts`、`tests/ja-content.test.mts`、`tests/language-store.test.mts` |
| 2.183 | **学习卡自动回流**：每 15 秒查 `mode=learning`，把到期卡追加到当前队列尾部；游标之前的重学卡可再追加；纯函数 `appendDueLearningCards` + 测试 | `LanguageRoom.tsx`、`src/shared/languageQueue.ts`（新）、`tests/language-view.test.mts` |
| 2.184 | **桌宠浮动加大**：图片 92%→88%，`translateY(-3px) scale(1.015)`→`translateY(-8px) scale(1.02)`；只改 pet.html，热更新资源 | `src/pet/pet.html`、`docs/*` |
| 2.185 | **桌宠点击区收窄**：`.pet-hit` 80% 圆形 + clip-path，pointer 事件从 shell 移到 hit；透明四角不再点击/拖动 | `src/pet/pet.html`、`docs/*` |
| 2.186 | **日程提示词带结束时间**：`eventTimeText` 输出 `08:00–09:35`；今日摘要和上下文行都改用；新增 1 条测试 | `server/calendar-store.ts`、`tests/calendar.test.mts`、`docs/*` |
| 2.187 | **写作 Task 1 AI 批改**：Task 1/2 共用四维批改；Task 1 明确模型看不到题图，默认只评语言/结构；可选 `chartNotes` 核对数据；新增 2 条测试 | `server/ielts-writing.ts`、`server/ielts-writing-prompts.ts`、`server/routes/ielts.ts`、`IeltsWritingPanel.tsx`、`language.css`、`tests/ielts-writing.test.mts` |
| 2.188 | **日历切视图跟随选中日期**：`switchView` 先 gotoDate 再 changeView；`datesSet` 不在范围时跟到新范围起点；“今天”重置选中日；新增 2 条 UI 测试 | `CalendarRoom.tsx`、`tests/ui/calendar-room.test.tsx` |
| 2.189 | **番茄钟 + 经期对话 + 随记入记忆**：全自动番茄循环/只统计工作段/睡眠停；`update_cycle` 确认卡；可见非敏感随记提炼 `rooms/notes` 候选 + 回填预览；8/11 设计稿 | `server/focus-store.ts`、`server/note-memory.ts`、`server/modules/notes.ts`、`server/actions.ts`、`server/persona.ts`、`FocusRoom.tsx`、`NotesRoom.tsx`、`MemorySettings.tsx`、`docs/PLAN_AND_ROOM_CHAT.md` |
| 2.190 | **记忆默认直接加入**：candidate 写入落成 active；旧 candidate 启动时收下并改文件；收件箱只留旧数据/手动待确认；新增 2 条测试 | `server/memory.ts`、`MemorySettings.tsx`、`tests/memory-auto-approve.test.mts`、`docs/MEMORY.md`、`docs/PLAN_AND_ROOM_CHAT.md` |
| 2.191 | **AI 每日待办 + 房间聊天抽屉**：`plan_*` 表 + 今天页草稿/条件/顺延 + `rooms/plan`；`ChatDock` 常驻抽屉、同一份聊天、房间 chip；未做房间摘要/写作侧栏合并 | `server/plan-store.ts`、`server/plan-ai.ts`、`server/routes/plan.ts`、`server/modules/plan.ts`、`TodayPlanPanel.tsx`、`ChatDock.tsx`、`App.tsx`、`CalendarRoom.tsx`、`tests/plan.test.mts` |
| 2.192 | **房间记忆模型摘要 + 写作助手并入抽屉**：`memory-rooms.ts` + `/api/memory/rooms[/summarize]`；设置全局只显示房间摘要、可展开全部；抽屉显示“他记得这间房 N 条”；写作房间 AI 页签移除，抽屉切“聊天/写作助手”；新增 3 条测试 | `server/memory-rooms.ts`、`server/routes/memory.ts`、`server/index.mts`、`MemorySettings.tsx`、`ChatDock.tsx`、`WritingWorkspace.tsx`、`store/writingDock.ts`、`tests/memory-rooms.test.mts`、`chat-dock.css`、`settings.css` |
| 2.193 | **抽屉内确认行动卡 + 计划项放进日程**：`ChatDock` 渲染 `ActionPanel`；`plan_items.task_id` + `/api/plan/item/schedule` + “放进日程/已在日程”；新增 1 条测试 | `ChatDock.tsx`、`App.tsx`、`server/plan-store.ts`、`server/routes/plan.ts`、`server/index.mts`、`TodayPlanPanel.tsx`、`tests/plan.test.mts`、`chat-dock.css` |
| 2.194 | **任务完成条件 + 计划联动**：`tasks.condition_*` + `FocusStore.todayByTask` + 自动完成/服务端拒绝；任务完成/删除联动计划项；`create_task` 支持条件；新增 3 条测试 | `server/schedule-store.ts`、`server/focus-store.ts`、`server/plan-store.ts`、`server/index.mts`、`server/actions.ts`、`ScheduleRoom.tsx`、`TodayPlanPanel.tsx`、`tests/task-conditions.test.mts`、`tests/actions.test.mts` |
| 2.195 | **工具门控修复**：短肯定句在上一轮提议/最近 6 条目标任务上下文也挂工具；persona 增加“没工具结果不能说已建好”；新增 1 条测试 | `server/chat-stream.ts`、`server/persona.ts`、`tests/tool-gating.test.mts` |
| 2.197 | **强制确认卡**：短肯定句 + 上一轮明确提议时 `tool_choice:'required'`；真实 Key 复现后实测生成 create_goal 提议；新增 1 条测试 | `server/chat-stream.ts`、`tests/tool-gating.test.mts` |
| 2.198 | **文本工具调用兜底**：解析 `<tool_call>`、强制轮 buffer、客户端 strip；新增 2 条测试 | `src/shared/toolCallText.ts`、`server/chat-stream.ts`、`App.tsx`、`ChatDock.tsx`、`tests/tool-text.test.mts` |

> 2.105–2.130 的历史细节见 `docs/STATUS.md` 对应小节；上表保留 2.131–2.198，避免新会话入口过长。


### 0.4 下一步待办（按优先级）

> 日语学习模块 2.165–2.174 已完成（FSRS-6、674 词、五十音、汉字、语法、阅读、输出、数据补齐、AI 初译抽查、第三方署名/关于页、主题筛选）。写作/记忆/外语既有完成项见 §0.3、§0.15、§0.16。下面只列还没做的。

0. ~~先处理未跟踪文件~~ **（已完成 2.176）**：仓库根的 `初版图标.png` 已按用户决定提交；它是 app/桌宠图标源图。**2.177 的激进裁剪已否掉并回退（2.178）；2.179 已按用户手画红线做圆形裁剪：1753×1753，红线外透明、线内不变；2.180 在外缘 10% 半径加径向渐变，2.181 加深到 18%，消除硬圆边。** 不要删；工作区现在干净。
1. **日语收尾（P1/P2，2.172–2.174 已做完主要项）**：
   - **许可署名（已完成 2.173）**：`THIRD_PARTY_NOTICES.md` 已补 OpenJLPT / Tatoeba / Japanese-Chinese-thesaurus / Kanjium / JMdict / AI 初译；设置 → 关于页可见主要来源与链接。
   - **AI 初译抽查（已完成 2.172）**：全量结构检查 + 40 词/40 语法抽样，修了 6 处 Tatoeba id、同音词义、例句误译、46 条语法中文和词性标签；`npm run ja:audit` 可复跑。**仍不是全量人工审校**，详见 [`docs/JA_CONTENT_REVIEW.md`](JA_CONTENT_REVIEW.md)。
   - **主题筛选 UI（已完成 2.174）**：日语词库右栏主题 chip + 计数 + 过滤 + 卡片标签；切词表自动清空。
   - **仍待做**：剩余 634 词/240 语法的全量校对、专有名词译名统一、24 条重复例句拆分、主题粒度；10 条无例句已在 2.182 补完，不急着做。
   - **阅读**：目前 9 段原创 N5–N3；要扩容再写，不引入版权文本。
1.5 **写作 Task 1 真题批改（已完成 2.187）**：Task 1/2 共用四维批改；Task 1 看不到题图，默认只评语言/结构，可选 `chartNotes` 核对数据。剩余可选增强：把 24 套 Task 1 的题面/图表数据逐题文字化，或引入视觉模型；不要让模型猜图表。详见 §0.0.1。
2. **写作 R18 独立开关（需拍板）**：当前沿用全局 `r18Enabled`；用户已明确“只影响侧栏 AI 的评论/头脑风暴语气”，但说过先不做。做时只改 `writing-ai` 提示词，不动正文/记忆。
3. **三本内容待确认**：见 §0.13；王屹辰瞳色、魏淮安失去母亲的年龄约 5 岁、无名之诗游戏名/设定仍未定；《未命名》保持当前版本，不要换废稿。
4. **明确不做 / 暂停**：校园网排查（11-19 暂停）、Windows 计划任务/系统通知、app updater（做好再打）、push（除非明确授权）、写作第三方插件、写作修订 UI、跨作品共享 Codex（三本不是同一世界观）、日语音频/听力/导入（本次范围外）。
5. 旧待办已清：外语三项、聊天归档缓存、提醒投递顺序、记忆 P2。


### 0.5 这次动过的关键位置（按主题查）

- **写作 Phase 1（2.133）**：`server/writing-store.ts`（`writing_projects/parts/chapters/scenes/beats` 表、CRUD、排序、字数、Markdown/TXT 导出）；`server/routes/writing.ts`（`/api/writing/*`）；`server/index.mts`（`new WritingStore(memoryStore, DATA_DIR)` + 路由挂载）；`src/shared/types.ts`（`Writing*` 类型 + `LabApi`）；`src/shared/writing.ts`（`countWritingWords`/`stripMarkdown`/标签）；`src/renderer/src/components/WritingRoom.tsx`（书架/工作区切换）、`WritingShelf.tsx`（书架/新建/归档/首次提示）、`WritingWorkspace.tsx`（工作区/自动保存/节拍/导出/删除）、`WritingTree.tsx`（卷/章/场景树 + 拖拽）、`WritingEditor.tsx`（CodeMirror 6）、`WritingGlossaryPanel.tsx` + `writingGlossary.ts`（写作词典）；`src/renderer/src/styles/writing.css`；`src/renderer/src/App.tsx`（房间栏 + 懒加载）；`src/renderer/src/webLab.ts`（API）；`tests/writing.test.mts`；`docs/WRITING_MODULE.md`。
- **聊天顺序（2.137）**：`src/shared/chat-order.ts`（`compareChatMessages` / `stabilizeChatOrder` / `nextChatTimes`）、`server/chat-history.ts`（加载/归档/保存同序并修 +1ms）、`src/renderer/src/App.tsx`（`mergeMessages`、`startRequest`、天气快捷回复）、`tests/chat-history.test.mts`。
- **聊天看写作（2.138）**：`server/writing-store.ts`（`summaryLines`，只作品名/字数/场景数）、`server/chat-stream.ts`（`stores.writing` 并入 `moduleLines`）、`server/persona.ts`（能力边界 + 模块段“不看正文”）、`server/index.mts`（接线）、`tests/writing.test.mts`/`tests/memory-episodes.test.mts`。
- **三本导入（2.139）**：`server/writing-store.ts`（`writing_codex_*`/`writing_plot*`、章/场 `status/tags/notes`、scene 按 chapter 排序）；`server/routes/writing.ts` + `src/shared/types.ts` + `webLab.ts`（Codex/plot API）；`WritingCodexPanel.tsx`/`WritingPlotPanel.tsx`/`WritingOutlinePanel.tsx` + `WritingWorkspace.tsx`（右栏三页）；导入报告/源备份在 `data/imports/2026-11-24T02-15-55/`，备份在 `data/backups/manual-2026-11-24T02-15-55-before-writing-import/`。
- **搜索（2.143）**：`src/shared/writingSearch.ts`（纯函数）、`WritingWorkspace.tsx` 搜索面板、`WritingEditorHandle.revealText()`；无新表/API。
- **人物澄清（2.144）**：Codex 曲千羽/王屹辰/魏淮安条目；报告 `imports/2026-11-24T02-15-55/codex-clarify-2026-11-24.json`；未命名对比在桌面 `未命名版本对比/`。
- **目标/阅读（2.145）**：`server/writing-store.ts`（`daily_goal`/`writing_daily_stats`/`writing_readings`/`stats`）、`routes/writing.ts`、`types.ts`、`webLab.ts`、`WritingWorkspace.tsx` 顶栏目标 chip、`WritingReadingPanel.tsx`。
- **侧栏 AI（2.146）**：`server/writing-ai.ts`（只组当前场景/相关 Codex）、`routes/writing.ts`（`POST /api/writing/ai`）、`index.mts`（`completeDeepSeek` 接线）、`WritingAiPanel.tsx`、`WritingWorkspace.tsx`（AI 页签）。
- **摘要/复盘（2.147）**：`server/modules/writing.ts`、`memory-worker.ts`（`writing.daily` → candidate）、`writing-store.ts`（`notifySaved`/`summaryLines`）、`WritingReviewPanel.tsx`、`WritingWorkspace.tsx`（复盘按钮）。
- **写作对话框（2.149）**：`src/renderer/src/components/WritingDialogs.tsx`（`DialogFrame`/`WritingTextDialog`/`WritingProjectSettingsDialog`），`WritingWorkspace.tsx`（`WritingDialog` state + 六个入口），`writing.css`（`.writing-dialog*`），`tests/ui/writing-dialogs.test.tsx`。
- **跨章拖拽（2.150）**：`src/shared/types.ts`（`WritingReorderInput.parentId`）、`server/writing-store.ts`（`reorder` 校验父级 + 同事务写父列）、`WritingTree.tsx`（`reorderWithin`/`dropScene`/`dropChapter`/落点高亮）、`WritingWorkspace.tsx`（`reorder` 先 flush）、`writing.css`（`is-drop-target`）、`tests/writing.test.mts`、`tests/ui/writing-tree.test.tsx`。
- **书架删除/确认框（2.151）**：`WritingDialogs.tsx`（`WritingConfirmDialog`/`useWritingConfirm`）、`WritingShelf.tsx`（`deleteMutation` + 卡片/归档区删除入口）、`WritingWorkspace.tsx`（删卷章场/删作品）、`WritingCodexPanel.tsx`/`WritingPlotPanel.tsx`/`WritingReadingPanel.tsx`（删除确认）、`writing.css`（`.writing-confirm-text`/`.writing-project-actions`）、`tests/ui/writing-shelf.test.tsx`。
- **导出对话框（2.152）**：`WritingDialogs.tsx`（`WritingExportDialog`：格式卡 + 四态 + 结果/重试）、`WritingWorkspace.tsx`（更多菜单「导出…」、`exportProject` 返回结果并先 flush）、`writing.css`（`.writing-export-*`）、`tests/ui/writing-export-dialog.test.tsx`。
- **大纲板拖拽（2.153）**：`src/shared/writingMove.ts`（`moveWithinList`，树和大纲共用）、`WritingOutlinePanel.tsx`（场景可拖到场景前/章卡末尾、跨章带 `parentId`、落点高亮）、`WritingTree.tsx`（改用公共函数）、`WritingWorkspace.tsx`（传 `onReorder`）、`writing.css`、`tests/ui/writing-move.test.tsx`、`tests/ui/writing-outline.test.tsx`。
- **导出范围（2.154）**：`types.ts`（`WritingExportScope` + `WritingExportInput.scope`）、`server/writing-store.ts`（校验归属、过滤 parts/chapters/scenes、目录与文件名后缀、index 记范围）、`WritingDialogs.tsx`（范围三选 + `scopeTargets`）、`WritingWorkspace.tsx`（activeChapter/activeScene 传入）、`tests/writing.test.mts`、`tests/ui/writing-export-dialog.test.tsx`。
- **AI 流式（2.155）**：`server/index.mts`（`completeDeepSeekStream`）、`server/routes/writing.ts`（`/api/writing/ai/stream`）、`src/shared/writingAiStream.ts`（`parseWritingAiStreamLine`）、`webLab.ts`（`streamWritingAi`）、`types.ts`（`LabApi`）、`WritingAiPanel.tsx`（逐段渲染 + 停止）。
- **窄屏布局（2.156）**：`writing.css` 的 `@media (max-width: 1300px)`（原 1180）；ARCHITECTURE/WRITING_MODULE 的断点说明同步。
- **导出后打开目录（2.157）**：`server/index.mts`（`openDataPath`）、`server/routes/data.ts`（`POST /api/open-path`）、`types.ts`/`webLab.ts`（`openDataPath`）、`WritingDialogs.tsx`（复制路径/打开文件夹）、`writing.css`（`.writing-export-actions`）、`tests/ui/writing-export-dialog.test.tsx`。
- **记忆 P2（2.159）**：`server/memory.ts`（`setEpisodeStatus`）、`server/memory-duplicates.ts`（`findDuplicateCards`）、`server/routes/memory.ts`（episodes includeArchived + `/status` + `/duplicates`）、`src/shared/types.ts`（`MemoryDuplicatePair`、LabApi）、`webLab.ts`、`MemorySettings.tsx`（归档/恢复、显示已归档、重复候选四操作）、`tests/memory-duplicates.test.mts`、`tests/ui/memory-p2.test.tsx`、`vitest.config.mts`（maxWorkers 4）。
- **称呼/术语（2.160）**：真实库数据变更，无代码；备份 `manual-2026-11-25T23-03-05-before-nickname-codex-fix`。
- **排版偏好（2.161）**：`src/shared/writingType.ts`（`WritingTypePrefs`/`parseWritingType`/`writingTypeCssVars`）、`WritingEditor.tsx`（字号栏「排版」面板 + `localStorage['writing-type-prefs']`）、`writing.css`（`.cm-scroller` 变量、空行 `:has(> br:only-child)`、`text-indent`）、`tests/ui/writing-type.test.tsx`。
- **AI 流式真实 Key 验收（2.162）**：无代码；临时数据目录 + 复制 `data/.env`，一次 review 调用，用量记进临时库。
- **AI 多轮历史（2.163）**：`types.ts`（`WritingAiTurn`/`history`）、`server/writing-ai.ts`（`writingAiHistoryMessages`，最近 6 条/截 2000 字）、`WritingAiPanel.tsx`（场景线程缓存 8 条、气泡、清空、停止保留半句）、`writing.css`（`.writing-ai-thread/-turn`）、`tests/writing.test.mts`、`tests/ui/writing-ai-panel.test.tsx`。
- **聊天归档基准（2.164）**：`scripts/bench-chat-archive.mts` + `package.json` 的 `bench:chat-archive`；合成 5k/20k/100k 条，结论：当前真实 712 条无需优化，10 万级优先加“排序后数组缓存”。
- **FSRS-6（2.165）**：`server/language-srs.ts`（21 权重、`DECAY=-W[20]`、同日 short-term、linear damping）；`tests/language-srs.test.mts`。
- **日语词库（2.166）**：`scripts/build-ja-n5.mts`、`server/decks/ja-n5.json`（674 词；`example` 第一行振假名、第二行中文）、`server/language-decks.ts`（读 JSON）、`server/language-store.ts`（`seedDeck` 对 ja-n5 用 v2 marker）、`src/renderer/src/components/FuriganaText.tsx`、`LanguageRoom.tsx`、`language.css`、`tests/ui/furigana.test.tsx`。
- **五十音/汉字（2.167）**：`src/shared/kana.ts`、`src/shared/ja-kanji-n5.json`、`language/KanaPanel.tsx`、`language/KanjiPanel.tsx`；`LanguageRoom` 的日语页签；`tests/ui/kana.test.tsx`。
- **语法/阅读（2.168）**：`scripts/build-ja-grammar.mts`、`src/shared/ja-grammar-n5n3.json`（280 点）、`src/shared/ja-reading.ts`（9 段原创）、`language/GrammarPanel.tsx`、`language/ReadingPanel.tsx`、`tests/ui/ja-grammar-reading.test.tsx`。
- **输出分级（2.169）**：`server/language-output.ts`（N5/N4/N3 各 8 题 + level 过滤）、`server/routes/language-ai.ts`（`level`）、`types.ts`/`webLab.ts`、`language/OutputPanel.tsx` 等级选择器。
- **数据补齐/抽查（2.170/2.172）**：`scripts/fill-ja-content.mts`（构建时 AI 补译，**运行时不调用**）；`server/language-store.ts` 的 `syncBuiltinMetadata` v2→v3→v4→v5（同步 meaning/example/tags，保留复习状态）；`scripts/audit-ja-content.mts` 只读抽查；默认 `dailyNew=10`；真实配置 `data/config/language.json` 已设 10。
- **日语数据构建注意**：`build-ja-n5.mts`/`build-ja-grammar.mts` 默认用 Node `fetch` 访问 GitHub，在这台机器上可能连接超时；可先用 PowerShell `Invoke-WebRequest` 下载到临时 cache（`n5.json`/`thesaurus.json`/`wikipedia_freq.txt`/`grammar-n5..n3.json`），再传 `--cache-dir=<dir>`。`fill-ja-content.mts` 读 `%LOCALAPPDATA%\PersonaHub\data\.env` 的 `DEEPSEEK_API_KEY`，只在构建时跑。
- **大管家视角（2.131）**：`server/memory.ts`（`householdLines`）、`server/proactive.ts`（`promptLines`）、`server/persona.ts`（两段提示词）、`server/chat-stream.ts`（接线）、`tests/memory-prompt.test.mts`/`tests/memory-episodes.test.mts`。
- **记忆纪要**：`server/memory-episodes.ts`（`buildEpisodeDigestPrompt` / `parseEpisodeDigest` / `validateEpisodeDigest` / `formatEpisodeDigest` / `episodeDraftFromDigest`、`summaryKind/digest`）；`server/routes/memory.ts`（`buildModelEpisodeDraft`、`extractChunk`、按段循环 + `force`、情节列表/原文/删除路由）；`server/memory.ts`（`migrateEpisodeColumns` v3、`insertEpisode`、`formatEpisode`、`splitChatSegments`/`pendingChatSegments`、`get/setExtractCursorAt`、`updateEpisodeDigest`、`episodeById`/`deleteEpisode`）。
- **卡片与注入**：`server/memory.ts`（`speakerOf`/`claimOf`/`normalizeSpeakerClaim`、`promptLines` 三组、`coreCards` 排除他的立场、`crossRoomBriefLines`）；`src/shared/types.ts`（`MemorySpeaker`/`MemoryClaim`/`MemoryEpisodeView`）；`MemorySettings.tsx`（卡片元信息 + 情节纪要一节）。
- **整理触发**：`src/renderer/src/App.tsx`（安静 120 分钟 / 回访补整理、`+1s` 缓冲）；`MemorySettings.tsx`（手动 `force`）。
- **审计修复**：`server/calendar-store.ts`（重复删除守卫、提醒 12h、reminder log 索引）、`server/routes/calendar.ts`（400 兜底）、`server/focus-store.ts`（陈旧 countup 收尾）、`server/scheduled.ts`（带钟点先绝对解析）、`server/language-store.ts`（`seeded:v1:<deck>` 标记）、`server/routes/memory.ts`（id 解码兜底）、`src/renderer/src/App.tsx`（form 同步/停止清占位/保存过滤空消息）、`webLab.ts`（cancel 检查状态）、`LanguageRoom.tsx`（删卡 index / loadQueue catch）、`IeltsWritingPanel.tsx`（草稿失败放回）、`FocusRoom.tsx`（按会话启动秒表）、`CalendarRoom.tsx`（任务事件不可拖）、`scripts/repair-memory-timeline.mts`（先备份后写）、`scripts/verify-package.mjs`（throw 不 exit）。
- **外语三层**：`src/renderer/src/components/language/TodayPanel.tsx`（`TodayPanel`、`LibraryPanel`）；`LanguageRoom.tsx`（`roomTab: today|practice|library`、课程页签常驻、`is-no-side`）；`styles/language.css` 的 `.lang-plan-*`、`.lang-room-*`、`.lang-library`。
- **外语后端**：`server/language-store.ts`（`ensureDeckPlanColumns` 最早、`applyDeckPlanDefaults`、`plan()`、`planSession()`、`setDeckPlan()`、`seedDeck` 标记、FSRS）；`server/routes/language.ts`（`/plan`、`/plan/session`、`/decks/plan`、24 个纯本地路由）；类型 `LanguagePlan.decks`、`LanguageDeck.state/weight`。
- **提醒/网络/时间标签**：`server/schedule-store.ts`（`REMIND_SILENT_AFTER_MS = 12h`）、`server/upstream.ts`（`fetchWithRetry` / `describeUpstreamError`）、`server/time-gap.ts`（`messageTimeLabel`）、`server/chat-stream.ts`（`toHistory`）。
- **维护脚本**：`scripts/recompute-episodes.mts`、`scripts/find-duplicate-cards.mts`、`scripts/reset-language-progress.mts`、`scripts/repair-memory-timeline.mts`、`scripts/verify-package.mjs`。

### 0.6 产品规格（用户拍板的层级，别改回去）

- **今天 = 根**，默认页；词表不是导航，也不在首页出现。
- **练习 = 原界面**：右栏词表下拉 + 词汇/听力/阅读/写作/复盘，位置和逻辑不变。
- **资料 = 只管词表**：在学/暂停/归档 + 新词权重 + 词数，不做题；加词/导入/新建/词条搜索仍在练习页右栏（不重复做第二套入口）。
- 复习、新词是**两条独立任务**；复习按词表分段连续清（**不交错**）；新词按权重用**最大余额法**；课程（EAP/ACW 本周）单独一段、上限 6、不占主预算。
- **权重**：数字越大分到的新词越多（3 比 1 多，5 是上限），只影响新词、不影响复习。
- 课程模式（EAP/ACW）下三个房间页签**常驻**，点任意页签退出课程。
- **写作 = 新房间，书架 + 单作品工作区**：一次只打开一本；左树只显示当前作品；多本作品按 `project_id` 隔离，搜索/导出/AI 不跨作品。
- **写作结构 = 项目→卷/幕→章→场景**；单文档短篇可只用一个场景；场景有节拍（Beat）和 Fixed/Flexible/Undefined 规划状态。
- **写作真相源 = SQLite**（`memory.sqlite` 的 `writing_*`），Markdown/TXT 导出/备份；不做修订 UI；不做第三方插件。
- **写作 AI（Phase 3）**：只做评论/编辑 + 头脑风暴，只侧栏；不续写/不共写/不选中改写；上下文只读当前作品；大管家可读正文但绝不跨作品混。
- **写作 Codex（Phase 2）**：五类 + 关系/外貌/动机/自定义字段 + 场景手动关联；三本不是同一世界观，不做共享 Codex。
- **旧随记不迁移**（用户没写过）；现有「随记」房间保留，写作模块的笔记后续是独立 `project_id` 数据。

### 0.7 环境（重要）

- **仓库**：`C:\Users\6fish\Desktop\AI伙伴`（2026-11-23 确认仍在这里、`main` 干净；写作代码提交 `3b1203d`、文档 `b11a2d8`；本次交接见 `git log -1`）。
- **路径会漂**：11/12 华为“文件搬家”把桌面移到 `D:\HuaweiMoveData\Users\6fish\Desktop\AI伙伴`，11/17 又回 C:。新会话先 `Test-Path <候选>\.git` + `git log -1` 确认；DSH 的 cwd 可能是空壳目录，别在里面改东西。
- **数据**：`%LOCALAPPDATA%\PersonaHub\data`：`memory.sqlite`、`memory\cards\*.md`、`chat.json`、`chat-archive\*.jsonl`、`config\web-settings.json`、`backups\`；写作表 `writing_projects/parts/chapters/scenes/beats` 也在 `memory.sqlite`；写作导出在 `data\exports\writing\<作品名>-<时间>\`（仓库根 `exports/` 已 gitignore）。当前快照见 §0.2。
- **运行安装版**：桌面 `Persona Hub` 快捷方式，或 `%LOCALAPPDATA%\PersonaHub\app\persona-hub.exe`；关闭主窗口只是隐藏，托盘“退出”才结束。当前资源已含 2.133 写作 + 2.135–2.139（2026-11-24 10:20 热更新），App 正常启动。
- **更新安装版（只改 server/renderer，`lib.rs` 未改时走资源热更新）**：

  ```powershell
  npm run build                      # 先构建 renderer（build:app 有新鲜度守卫）
  npm run build:app                  # 复制到 src-tauri\resources\app（源文件不动）
  Get-Process persona-hub | Stop-Process -Force
  # 等 2 秒让 sidecar 自停；然后删除并复制安装目录下的 app 资源
  $install = Join-Path $env:LOCALAPPDATA 'PersonaHub\app'
  Remove-Item -Recurse -Force (Join-Path $install 'app')
  Copy-Item -Recurse -Force 'src-tauri\resources\app' (Join-Path $install 'app')
  Start-Process (Join-Path $install 'persona-hub.exe') -WindowStyle Hidden
  ```

  改了 `src-tauri/src/lib.rs` 才需要 `npm run tauri build -- --no-bundle` + `scripts\install-windows.ps1`（首次 NSIS 构建需联网）。

  **必须确认 `build:app` 成功**：`npm run build` 只更新 `out/renderer`，不会更新 `src-tauri/resources/app`；要先看到 `[build:app] staged ...`，再停 app/复制。2026-11-29 两次热更新只跑了 `build`、漏了 `build:app`，安装版一直停在 2.202，导致“今天页日期标题/输入框样式”改了却没生效；补齐 `build:app` 后才进安装目录。必要时对比 `out/renderer/index.html` 与 `src-tauri/resources/app/renderer/index.html` 的 hash/时间。
- **验证**：`npm run typecheck` / `lint` / `test` / `test:ui` / `build`；打包后 `build:app` + `npm run verify:package`（会起临时 sidecar 检查 health/`/`/pet/bubble`）。写作 UI 可用 headless Edge + CDP 冒烟（新建→输入→自动保存→截图）；临时数据目录，别写真实 `data`。
- **服务**：只监听 `127.0.0.1`；发布版每次启动随机 token（`X-Persona-Token` 或 `?token=`，媒体 URL 用 `apiAssetUrl`）。
- **数据库查询**：app 在跑时不要 `new MemoryStore(dir)`（构造会重建索引、写库），也不要直接开写连接；复制 `memory.sqlite` + `-wal` + `-shm` 三件套到临时目录，用 `new DatabaseSync(..., { readOnly: true })` 查。脚本改数据前先停 app。

### 0.8 坑（这次踩到的，务必避免）

1. **别用 PowerShell 改中文文件**：`Set-Content`/`Add-Content` 会把 UTF-8 写成 GBK 或**写空**（本次 `docs/STATUS.md` 被写空过一次，`git checkout HEAD~1 -- docs/STATUS.md` 才恢复；11/17 下午又用 `Set-Content` 改 `scripts/repair-memory-timeline.mts`，整份中文注释变成乱码，只能 `write` 重写）。改文档/源码只用 `edit`/`write` 工具，或 Node `fs.writeFileSync(..., 'utf8')`。
2. **新测试文件必须加进 `package.json` 的 `test` 脚本**，否则 `npm test` 不跑（`tests/reminder.test.mts` 已加）。
3. **中文 commit message 写文件 + `git commit -F`**；`-m` 带中文偶尔报 `pathspec ... did not match`。
4. **应用运行时别直接写 `memory.sqlite`**（WAL + 锁）：查看用只读连接，修改先退出应用。
5. `Get-Content`/`Select-String` 控制台显示乱码是显示问题，文件本身没事，以 `read` 工具为准。
6. 不 push（除非用户明确授权）、不 force push、不加 co-author、不打印 `.env`/Key。
7. **`$env:TEMP` 每条命令都可能不同**：`pwsh` 每次调用是新的临时目录，脚本路径要用绝对路径，别跨命令依赖 `$env:TEMP\xxx`。
8. **读运行中的 sqlite 会报 sharing violation**：`[System.IO.File]::ReadAllBytes` 会失败；用 `[System.IO.File]::Open($path,'Open','Read','ReadWrite')` 复制 `memory.sqlite` + `-wal` + `-shm` 三件套再用只读连接查。
9. **`scripts/install-windows.ps1` 需要 release exe**：找 `src-tauri\target\release\persona-hub.exe` 或 `%LOCALAPPDATA%\PersonaHub\build\release\persona-hub.exe`；只改 server/renderer 时 exe 不变，脚本会复用旧的（hash 一致就是对的）。安装会先强杀 `persona-hub`，sidecar 2 秒后自停。
10. **`git` 写 `.git/index.lock` 曾被沙箱拒绝**：当时需要一次 `danger-full-access` 升级；现在会话已是 full access，直接 `git add/commit` 即可。
11. **`repair-memory-timeline.mts` 的去重判断**：判断“有没有某行”必须用 `/^createdAt:/m.test(head)`，不能比较 replace 前后字符串——值没变化时 replace 返回原文，会被误判成缺行并**重复追加**（11/17 全库 132 张都中过，已清理）。
12. **PowerShell 没有 heredoc**：`node - <<'EOF'` 不工作；临时脚本先 `write` 到绝对路径再 `node <path>`。
13. **别用 `new MemoryStore` 查运行中的库**：构造函数会 `rebuildFromFiles()`（删/插 memories）和迁移，等于写库。只读统计一律“复制三件套 + `DatabaseSync({readOnly:true})`”。
14. **外语词表只灌一次**：`language_meta('seeded:v1:<deck>')` 是标记，删掉的卡不会被 `seedDeck` 复活。内置词表以后真新增词时，把 `v1` 升成 `v2` 再发版；不要为了让新词出现而删标记（会复活用户删掉的词）。
15. **旧 repair 的备份是“改后”**：`memory-timeline-*` 是旧脚本先写后备份的产物；真正改前的卡片在 `data/backups/auto-2026-11-17/`。脚本已修为先备份后写。
16. **维护脚本一律先 dry-run**：`episodes:recompute` / `language:reset-progress` 默认 dry-run；`--apply` 前先停 app、确认备份路径，跑完再启动。`recompute-episodes` 直连 DeepSeek，不写 `usage_log`（不扣每日预算）。
17. **安装资源顺序**：先 `build` + `build:app`，再停 app，再删/复制安装目录的 `app`；反过来会文件占用/半覆盖。
18. **新增测试文件必须登记** `package.json` 的 `test` 脚本（`test:ui` 是 glob 自动收）；当前基线 **273 / 30**，lint **222 文件**，改动后同步 STATUS/ARCHITECTURE 的数字。
19. **桌面产物不要进仓库**：`deepseek-netdiag-*.txt`、临时 `.mjs`、诊断报告一律放桌面/临时目录；提交前 `git status` 必须干净、无 untracked。
20. **不要对既有大文件跑 `biome format`**：会重排大量无关代码（11/17 `server/index.mts` 踩过，已回滚）；只格式化新建文件。
21. **写作文件名不要只靠大小写区分**：Windows 大小写不敏感，`WritingGlossary.tsx` 和 `writingGlossary.ts` 会互相顶掉（本次 typecheck 报 TS1149）。当前是组件 `WritingGlossaryPanel.tsx` + 数据 `writingGlossary.ts`；新增文件别只改大小写。
22. **写作表在真实 `memory.sqlite` 里**：`WritingStore` 构造会建表；测试/脚本一律用 `%TEMP%` 数据目录，别对运行中的真实库 `new MemoryStore`/`new WritingStore`。导出写 `data/exports/writing/`，仓库根 `exports/` 已 gitignore。
23. **安装版已含写作（2026-11-24）**：`%LOCALAPPDATA%\PersonaHub\app` 已热更新到 2.133 + 2.135–2.139；以后只改 server/renderer 时仍按 §0.7 顺序：`build` → `build:app` → 停 app → 替换 `app` 资源 → 启动；反过来会半覆盖/文件占用。改 `lib.rs` 才需要重编译 exe。
24. **写作已不用 `window.prompt` / `window.confirm`（2.149/2.151）**：新建卷/章/场景、改名、作品设置、每日目标走 `WritingTextDialog` / `WritingProjectSettingsDialog`；归档、删卷/章/场、删作品、删设定/情节线/阅读记录走 `WritingConfirmDialog`（`useWritingConfirm`）。新增写作入口别再加原生 prompt/confirm；写库必须保持异步 action（别改成同步写库）。删节拍仍是场景内直接删；外语还有 2 处 `window.prompt`（词表改名、释义），不属写作范围。
25. **字数口径**：`countWritingWords()` 中文按汉字、英文按词，Markdown 标记剥离；不要改成“空白分词”（中文会变成 0）。场景保存时服务端重算，前端只做即时显示。
26. **写作隔离是 `project_id` 硬约束**：新增 Codex/情节/阅读/目标表也必须带 `project_id`，查询必须带当前作品；不要做“全局作品”默认查询，否则多本会串。三本不是同一世界观，不做共享 Codex。
27. **写作不要顺手做修订/插件/云同步**：用户明确不做修订 UI、不做第三方插件、不做跨设备同步；导出 Markdown/TXT 就是当前迁移手段。
28. **聊天消息不能共用同一个 `createdAt`**：同一毫秒重启后会被随机 id 排反。新消息用 `nextChatTimes` 给 user/assistant 两个递增时间；加载/归档/保存用 `stabilizeChatOrder`（用户先、AI 后，后一条 +1ms）。不要再按 id 给同毫秒兜底。
29. **导入正文必须带校验**：导入前后用 SHA256/字数报告对账；真实库已复核未命名 37 场、灿烂/无名全部 0 mismatch。以后改导入规则先跑临时库，再动真实库。
30. **`synopsis` 和 `notes` 分开**：`synopsis` 是梗概（AI 整理），`notes` 是作者批注/演出指令/待确认；不要再把备注塞进 synopsis。树内编辑表单两个字段都保留。
31. **一句话选择支不要拆独立场景**：2.140 已把 A/B 单句分支并回父场景正文（`——— A/B ———` 分隔）并删除分支场景；导入脚本若再拆，要先合并。
32. **`detail.scenes` 必须按 chapter 顺序再按场内顺序**：只按 `sort_order` 会把不同章的第 1 场混在一起，默认打开的可能是第八章。
33. **窄屏规划面板是抽屉**：≤1300px 右栏 `display:none`，顶部「规划」切换 `.is-inspector-open`，右栏 absolute 360px overlay；不要改回常驻第三列，默认 1100 窗口会把编辑器挤到 270px，1254 窗口实测也会只剩 351px（2.156 把断点从 1180 提到 1300 就是为了这个）。
34. **不要把业务类名写成 `main`**：全局 `.main { display:flex; flex:1 1 auto; height:100% }` 会把任何 `<span class="main">` 拉成横条（2.139 的情节线圆点全屏 bug）。用 `is-main/is-sub` 这类前缀。
35. **专注版心由 CSS 变量控制**：`WritingEditor.tsx` 的 `maxWidth` 是 `var(--writing-editor-max-width, 860px)`；普通模式 860，专注模式在 `.writing-workspace.is-focus` 设 `min(1200px, 88vw)`。不要再写死 860。
36. **CodeMirror 选区颜色必须压过 drawSelection 默认**：`drawSelection()` 默认给 `.cm-selectionBackground` 浅色 `#d7d4f0`；只写 `.cm-selectionBackground` 不够，要 `{ dark: true }` + `&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground` 同等特异性并 `!important`。
37. **字号范围不进正文**：选中字号存 `writing_scenes.font_ranges` JSON（from/to/size），编辑时用 `changes.mapPos` 平移；不要改成 `<span style=...>` 写进 Markdown，否则正文会被污染。
38. **搜索只搜当前详情**：`searchWritingDetail(detail, query)` 只吃当前 `project_id` 的 detail，不建全局索引、不跨作品；点正文命中后 `revealText()` 用原文首次出现位置选中。
39. **每日字数只记正向 delta**：`saveScene` 用新 `word_count` 减旧值，只有 >0 才写 `writing_daily_stats`；本地日 `localDayKey()`，不要用 UTC。导入的历史正文没有统计，避免 26k 字一次算进今天。
40. **阅读输入是独立表**：`writing_readings` 不混进正文/Codex/搜索；改完记得 `deleteProject` 级联删除，按 `project_id` 查询。
41. **写作 AI 只看当前项目/场景**：`buildWritingAiMessages(detail, codex, input)` 只吃当前 `project_id` 的 detail/codex；无 API Key/演示/预算错误要明确报，不能偷偷回退到全局聊天或读其他作品；AI 回复不进 `memory_events`/`rooms/writing`。
42. **写作记忆卡只写汇总**：`writing.daily` payload 只带作品名/字数/连续/目标/章场名；不要塞正文或设定详情。同作品同日用 `w-${MMDD}-${projectId前8}` 标签更新一张 candidate，标签别超过 20 字（addCard 会截断，截断后 `find` 会失配、堆重复卡）。
43. **复盘只统计不评价**：`WritingReviewPanel` 只读 `stats.days` + 场景/章 status；导入旧正文不在每日曲线里，空数据要提示，不要拿总字数伪造曲线。
44. **聊天归档不要每次全量 parse**：`readAllArchive()` 用归档文件 `(name, mtime, size)` 做缓存 key；归档/新文件变化自动失效。翻页/`hasEarlier` 仍会过滤排序，但不再重复读盘解析。
45. **拖拽 `dragstart` 会冒泡到祖先**：场景行的 dragstart 冒到章节行会把 `drag` 覆盖成 `chapter`，跨章拖拽就静默失效；场景/章的 `onDragStart` 必须 `event.stopPropagation()`。`reorder` 传了 `parentId` 才代表移动父级（章→卷、场→章），不传就是纯排序；服务端会拒绝跨作品/非法父级。
28. **聊天消息不能共用同一个 `createdAt`**：同一毫秒重启后会被随机 id 排反。新消息用 `nextChatTimes` 给 user/assistant 两个递增时间；加载/归档/保存用 `stabilizeChatOrder`（用户先、AI 后，后一条 +1ms）。不要再按 id 给同毫秒兜底。

### 0.9 用户偏好（继续遵守）

- **先给方案再改代码**；不要“顺手”改无关的地方；一次一个逻辑变更、小步提交。
- 层级就是：今天（管家）> 练习 / 资料；不要把词表放回导航，也不要在每个词表下再塞一个“今天”。
- 视觉：**单列通栏**、大屏不要切两栏（两栏两版都被否）；别过度留白；说明文字放页签下面，不重复房间名。
- 回答先给结论/原因，再给方案；不要用“已完成 X 项”的机械清单凑数。
- **不恢复旧 `global/ai` 注入**（2026-11-17 明确，D141）；**校园网排查暂停**（2026-11-19）；外语重置已执行（2.128），不要重复。
- 用户在意“记忆别丢要点、别编、可审可删”；也确认过“记忆 token 不用省到极致”，但别把卡片编辑成超长（单卡上限 500 字，正常 30–80 字）。
- 中文 UI/文案；隐私与 R18 硬边界不能松；不要把未实现能力写进聊天承诺。
- **写作**：三本小说不是同一世界观，默认全部隔离；不做共享 Codex；不做修订 UI；不做第三方插件；不做跨设备同步；旧随记没写过、不迁移。
- **写作 AI**：只做评论/编辑 + 头脑风暴，只走侧栏；不续写、不共写、不选中改写；上下文只读当前作品；大管家可读正文但按作品隔离，绝不跨作品混。
- **写作页面**：书架 + 单作品工作区；一次只开一本；不要把三本的树塞进同一个页面；主界面中文，Scrivener/Codex 术语放写作词典。
- 不 push（除非明确授权）、不 force push、不加 co-author、不打印 `.env`/Key。

### 0.10 补充：网络重试 / 时间标签 / 校园网（2026-11-17 收尾）

> **2026-11-19 用户指示：校园网排查暂停**，先专注产品工作。下面保留现场；等用户再提再继续，不要主动开工。

**2.115 网络重试（`server/upstream.ts`）**

- `fetchWithRetry(url, init, { retries: 1, delayMs: 1500 })`：只在 `fetch` 抛网络错误、**还没拿到响应**时重试一次；用户取消立即抛 `AbortError`；401/429 等响应不重试；已出字后的流中断不重试（避免重复输出）。
- `describeUpstreamError`：按 `error.cause.code` 分 DNS（`ENOTFOUND`/`EAI_AGAIN`）、拒绝（`ECONNREFUSED`）、重置（`ECONNRESET`/`EPIPE`）、超时（`ETIMEDOUT`/`UND_ERR_*_TIMEOUT`）、证书（`CERT_*`/`UNABLE_TO_VERIFY_LEAF_SIGNATURE`）、不可达（`ENETUNREACH`/`EHOSTUNREACH`）；**未知码只报“网络请求失败（码）”，不要概括成“被拦截”**（用户 11/17 明确要求）。
- 接入：`chat-stream.ts` 的 `streamDeepSeek`（SSE 错误经 `chatErrorText` 翻译）与 `index.mts` 的 `completeDeepSeek`。
- 测试：`tests/upstream.test.mts` 7 条（文案分诊 / 未知码不甩锅 / 重试成功 / 两次失败标记 / 取消不重试）。

**2.116 时间标签（只给用户消息）**

- `messageTimeLabel(createdAt, now)`：今天 08:54 / 昨天 21:30 / 11 月 15 日 21:03 / 2025 年…；坏时间返回空串。
- `toHistory(history, now)`：最近 20 条里的**用户消息**加 `[标签] ` 前缀；当前用户消息也加。
- **助手消息不加**：实测（补了“回复里不要带标签”的指令后仍然）模型会照抄格式，在回答开头写 `[今天 10:09]`；只给 user 加之后就干净了。
- 提示词：`persona.ts` 的【当前时间】写明“以用户消息前的标签判断昨晚/今早，不要按顺序猜；回复里不要带标签”。
- 测试：`tests/time-gap.test.mts`（标签用例）、`tests/chat-stream.test.mts`（用户带、助手不带、4000 字截断）。
- 成本：约 100 字符/轮（60–80 token），无额外请求。
- 真实效果：合成“昨晚 21:31 下棋 + 今早 08:54/08:56/09:02”历史实调 `deepseek-flash`，回答把 08:54 归“今早”、21:31 归“昨晚”，且没复述标签。

**校园网排查（暂停，等下次样本）**

- 现象（JXL，AP `04:e7:95:b2:f6:39`，内网 `172.22.25.170`）：09:53/09:54 四个 IP 全通、API 200；10:04 四个 IP 全 `Connection refused`（80 也拒）；10:24 三通一拒（`116.196.150.245` 拒）；10:31 又全拒。同期百度/QQ/知乎正常，github 超时。
- 结论：出口到 DeepSeek CDN（腾讯 EdgeOne）的 TCP 被按目的地 RST，时开时关；不是 DNS、不是断网、不是 App（curl 同样失败）。可能是校园行为管理/ACL 的临时拒绝，或校园 NAT 出口 IP 被服务端风控；两种都在学校侧。
- 数据：校园 DNS → `119.188.175.46 / 116.196.150.245`；公共 DNS → `211.97.84.77 / 221.11.190.218`；10:24 公网出口 `121.11.202.38`（海南联通），热点 `220.200.107.170`；`tracert 223.5.5.5` 正常到联通出口，`tracert` DeepSeek 过 `40.40.40.2` 后全超时；`8.8.8.8` DNS 超时属校园常态。
- 工具：源文件 `scripts/diag-deepseek.ps1`；运行副本 `%LOCALAPPDATA%\PersonaHub\diag-deepseek.ps1`；桌面 `DS网络诊断.cmd` 调副本；报告写桌面 `deepseek-netdiag-*.txt`（**不进仓库**）。改脚本后记得重新复制到运行路径。
- 下次失败：跑脚本直到 `== done ==`，对比 `public ip` 是否变化、github 是否也挂；**不要**因此改 App 网络栈。若出现“诊断 401 但 App 仍报错”，才在客户端做“换解析地址重试”。
- 用户侧：热点 / 学校 VPN / 找网络中心报目标 IP 与 RST 现场。
- 候选未做（需用户点头）：App 加“上游 HTTP 代理”设置。

**踩坑**

- 不要对既有大文件跑 `biome format`：11/17 对 `server/index.mts` 跑了一次，重排 100+ 行无关代码，已整体回滚重做；只格式化新建文件。
- 诊断报告是桌面产物，不要 `git add` 进仓库。
- 新增 `tests/*.test.mts` 必须加进 `package.json` 的 `test` 脚本（0.8 第 2 条）。

### 0.11 记忆主体改造（P0–P2 已实现；剩余可选）

> P0 = 2.122、P1 = 2.124、P2 = 2.125–2.127 均已实现；本节规格留作背景，**不要重复实现**。旧 `global/ai` 3 张卡保持不注入（D141）。

#### 0.11.1 为什么改

- 用户指出：**记忆的主体是 AI 本身**（他可以审、可以改、可以删），不是“用户档案”。现在的实现只记“关于用户”的半句。
- 现场症状（用户截图，15:10）：用户问“那当时还说了什么”，他答“我这边只有那一条，别的没存……不给你编”。因为 `memory_episodes` 的摘要**只拼用户消息**，他自己答了什么一个字都没留。
- 用户明确：对话不是独白，他的输出占比不低；有时用户提问、他的解答正是想要的，转头就忘。
- 实测现状（2026-11-17 15:14）：`chat.json`+`chat-archive` 共 454 条消息；`memory_episodes` 24 条，`summary` 全部是用户消息用「；」拼接（`captureEpisodeFromMessages` 里 `filter(role === 'user')`）；`memories` 132 张卡，抽取规则只认“关于用户”。

#### 0.11.2 已拍板的决定（用户原话确认）

1. **记忆主体是 AI**；用户可审/可改/可删。
2. 卡片**只存要点 + 消息 id**，原话留在 `chat-archive`（不逐字进卡）；同时要求**“要保证不漏要点”** → 靠 0.11.4 的机械校验 + 原文可展开。
3. **情节摘要接受调模型**（多花几分钱/次）。
4. 接受纪要变长到 **150–250 字**。

#### 0.11.3 三层结构（“添加到哪”）

| 桶 | 放什么 | 寿命 | 谁看 |
|---|---|---|---|
| `memory/cards` | 事实、约定、他的立场/答复要点 | 长期，可编辑 | 用户（设置→记忆） |
| `memory_episodes` | 每段对话的**双方纪要**（150–250 字） | 中期，可归档 | 用户（暂无 UI） |
| `chat-archive` | 逐字原话 | 永久，只读 | 用户（导出/翻页） |

#### 0.11.4 P0 详细规格（已实现，STATUS 2.122）

> **实现差异**：用户 15:46 补答“他的每一条回复都要一句纪要”，所以 assistant 消息也必须进 `points`，`smalltalk` 取消（提示词不再要求、也不落库）。其余按下列规格完成；`formatEpisodeDigest` 上限 800 字、model 注入放宽到 600 字。

目标：`memory_episodes.summary` 从“用户原话拼接”改成“双方纪要”，**可校验、不漏要点、失败可回退**。

1. **schema v3**（只加列，参照 D132）：`memory_episodes` 加
   - `summary_kind text not null default 'raw'`（`raw` | `model`）
   - `digest_json text not null default '[]'`（结构化要点，原样存）
   位置：`MemoryStore` 建表 SQL + `migrateSchema()` 记 v3。
2. **纯函数放 `server/memory-episodes.ts`**（便于单测）：
   - `buildEpisodeDigestPrompt(messages)` → 给模型的 prompt
   - `parseEpisodeDigest(raw)` → JSON 解析 + 形状校验
   - `validateEpisodeDigest(digest, messages)` → 覆盖校验，返回 `{ ok, missing: string[] }`
   - `formatEpisodeDigest(digest)` → 拼成 150–250 字的人类可读 `summary`
3. **路由**（`server/routes/memory.ts` 的 `/api/memory/extract`，卡片抽取之后）：
   - 用**同一个 `messages` 窗口**（已过 `extractionWindow()` 的 120 分钟空档切分）；窗口太短（<2 条）跳过。
   - 没 Key、`settings.demoMode`、`ctx.budgetBlocked()` → 直接 `raw`（`captureEpisodeFromMessages`）。
   - 否则 `ctx.completeDeepSeek(key, [...], { jsonMode: true, maxTokens: 800, temperature: 0.2, usageKind: 'memory.episode' })`。
   - `parse` + `validate`；`missing` 非空 → 把缺的 id 塞回提示词**重试一次**；仍失败 → `raw` 回退（**宁可丑，不丢、不编**）。
   - 写入：`insertEpisode(draft)` 带 `summaryKind` / `digest`；`hasEpisodeOverlap` 去重逻辑不变。
4. **提示词草稿**（可直接用）：
   ```
   你是“他”的对话纪要员。下面是连续的一段对话，每行是 [id=…] 角色：内容。
   只输出 JSON，不要 markdown：
   {"points":[{"speaker":"user|ai","text":"≤40 字一句","refs":["id1","id2"]}],
    "smalltalk":["id9"],
    "open":"没聊完/待定的事，没有就空串"}
   硬要求：
   - 用户每条消息都必须被至少一条 point 的 refs 覆盖；
   - AI 每条回复也必须被覆盖，纯寒暄/语气词可以只放进 smalltalk；
   - 只写对话里说过的内容，不补充、不推断；refs 必须来自上面出现的 id；
   - 不逐字复述超过 20 字。
   ```
5. **校验规则**（`validateEpisodeDigest`）：
   - `points` 非空；`refs` ⊆ 窗口消息 id；`text` 2–80 字；
   - 每条 **user** 消息至少出现在一个 point 的 refs 里；
   - 每条 **assistant** 消息要么在 refs，要么在 `smalltalk`；
   - 不满足 → 收集 `missing`（给重试用）。
6. **注入**：`MemoryStore.episodePromptLines` 用 `summary`（model 时用 digest 拼），格式 `[纪要 11-16 01:22 | chat] …`；开关仍是 `memoryEpisodesEnabled`（默认关）。
7. **成本/延迟**：约 ¥0.002–0.004/次（输入 2–3k tokens、输出 ≤250 字），整理时多 1–3 秒，不影响聊天；预算不足自动降级。
8. **验收**：
   - `npm test` 全过（新增 ≥6 条：digest 解析、覆盖通过、缺 user、缺 ai、坏 refs、format）；
   - 拿一段真实对话（如 11-16 小说讨论）跑一次，输出 ≤250 字且 user/ai 都有要点；
   - 断 Key / 预算 0 时仍落 `raw` 摘要、不报错；
   - 重启后 `summary_kind` 分布正确（model/raw）。
   - 跑完 `npm run typecheck` / `npm run lint` / `npm run build` + `build:app` + 安装重启（用户要能立刻用）。

#### 0.11.5 P1（已实现 2.124）

> 实现取 AI 侧每轮 ≤3 条；旧 `global/ai` 3 张卡没有 `speaker=ai`，保持 D138 的“不注入”，未自动重归类。P2 未做。

- 卡片加 `speaker: user|ai|both`、`claim: fact|commitment|stance|exchange`（frontmatter + `memories` 列 + 类型）。
- 抽取提示词允许四类；**AI 侧只在这四个信号下生成**：用户明确采纳 / 反复追问同一主题 / 承诺或边界声明 / 用户提问且答案重要。
- 注入分段：【我记得你说过】【我们约定过】【我记得我说过】；AI 侧每轮 ≤2–3 条，只走 FTS/最近，**不进 core**（承诺除外）。
- `global/ai` 的 3 张卡重归类为 `stance`；是否恢复注入要重新跟用户确认。
- 去重：同 `speaker+claim` 且近义 → 合并或标 superseded。
- 验收：AI 侧卡（如“我建议先从写作入手”）能在相关提问时被召回，且不挤 core 名额。

#### 0.11.6 P2（部分已做，剩余可选）

- AI 侧记忆检索降权；被用户推翻时可标 `superseded`，并保留原文对照（“你之前不是这么说的” → 翻原文）。（未做）
- 情节列表 UI（**已做 2.125**：设置 → 记忆底部查看/展开原文/删除）。
- 定期重算旧纪要（**已做 2.126**：`npm run episodes:recompute`，24 条 raw 已全部重算成 model）。
- 情节归档 UI、查重“合并/归档候选”UI（已完成 2.159）。

#### 0.11.7 风险与护栏

- **自我强化**：AI 的话只作“我记得我说过”，不当事实；与当前判断冲突以当前推理为准。
- **成本**：每次整理多一次调用；预算/无 Key 自动 `raw`。
- **复读**：AI 侧每轮限额。
- **用户主权**：卡片/纪要可审可删；原文永远能展开。
- **别越界**：P0 只动 `memory_episodes` + 抽取路由，不动卡片语义、不动 `promptLines` 的 core/最近通道（那是 P1）。

#### 0.11.8 待确认（下次先问用户，别自己定）

1. ~~AI 的**每条回复**都要一句纪要，还是只记“承诺/结论/建议”？~~ **已回答（2026-11-17 15:46）：每条回复都要一句纪要**，寒暄也写；已按此实现。
2. ~~要不要做情节列表 UI？~~ **已做（2.125）**：查看/展开原文/删除；重算旧纪要也已做（2.126）。
3. ~~`global/ai` 那 3 张卡以后是否重新注入？~~ **不做（D141）**：用户 11/17 明确“不用恢复注入”。

#### 0.11.9 大管家视角（2.131，已实现）

- 用户要求：AI 要知道“全部记忆”，包括其他房间的情况和自己代发过的主动消息；定位是“大管家”。
- 实现：`MemoryStore.householdLines()` 取 `rooms/*`（排除 `rooms/chat`、`rooms/demo`）的 active/normal/visible/r18=0 卡；每房间最新 2 条 + 当前句子 FTS 命中的更早卡，最多 10 条；`ProactiveStore.promptLines()` 取最近 8 条主动消息；`buildSystemPrompt` 新增【其他房间的记忆（只作背景）】【你之前主动发过的消息（应用代发）】两段。
- 边界：private/sensitive/R18/candidate/archived/hidden 仍不进普通聊天；`rooms/chat` 仍走原 `promptLines`，不重复。
- 验证：`tests/memory-prompt.test.mts` 新增大管家过滤 + 主动消息 2 条；`npm test` 261→263（后来写作到 267）。
- 写作 Phase 3 接 `rooms/writing` 时，沿用同一原则：只写摘要事件，正文不进 `memory_fts`。

### 0.12 写作模块 Phase 1（2026-11-23，已实现并热更新验收）

> 这是当前新功能的核心交接；详细设计见 `docs/WRITING_MODULE.md`，接口见 `docs/API.md` A11.7，进度见 STATUS 2.133 + 2.135。

**状态**：代码/测试/构建完成并已本地提交；安装版已按 §0.7 热更新，2026-11-23 01:35–01:40 用 headless CDP 验收通过（三本隔离/自动保存/切场景/切作品/导出/重启持久化）。真实 `data` 里仍没有写作作品，验收用的三本和导出目录已删除。三本小说是用户自己的内容，不要在测试里写真实库。

**用户拍板（2026-11-22，不要改回去）**：
- 定位：长篇小说/文学；新房间「写作」；书架 + 单作品工作区。
- 结构：项目→卷/幕→章→场景；支持单文档短篇；场景内节拍 + Fixed/Flexible/Undefined。
- 存储：SQLite 主 + Markdown 导出/备份；不做修订 UI；不做第三方插件；不做云同步。
- Codex：目标范围完整（五类 + 关系/外貌/动机/自定义字段 + 场景关联），但分两期；Phase 1 没做。
- 情节：第一版只做简单情节线（Phase 2）。
- 阅读：放写作模块的「输入」页（Phase 2）。
- AI：只做评论/编辑 + 头脑风暴，只侧栏；上下文当前场景 + 节拍 + 关联人物/地点 + 前情摘要；不做续写/共写/选中改写。
- 隐私：大管家可读正文，但按作品隔离；正文默认不进全局聊天/记忆，摘要事件以后进 `rooms/writing`。
- 旧随记：用户没写过，**不迁移**；现有「随记」房间保留。
- 三本小说**不是同一世界观**：不做共享 Codex；以后同系列只能显式复制。

**已实现**：
- 书架：新建（自动建“第一章/第一场”）、打开、归档/移出、删除（作品“更多”里，二次确认）；卡片显示类型/状态/字数/目标/最近编辑/颜色。
- 工作区：左树卷/章/场景（拖拽同父级排序、改名、删除、加卷/章/场景）；中栏 CodeMirror Markdown；右栏作品信息 + 设定/情节/输入/笔记占位。
- 场景：标题、正文、梗概、规划状态、节拍（增删/勾选完成）、字数。
- 标题/备注（2.136）：章节点标题或编辑入口、场景点 ✎，内联改标题 + 备注（存 `synopsis`）；保存按 `id`，不改父子关系/正文/字数；备注只在树里显示，不进正文和 Markdown 导出。
- 自动保存：900ms 防抖，`scene/save` 只回当前场景；切场景/切作品/离开/删除前 flush；`Ctrl+S` 立即保存。
- 导出：Markdown 目录版（`index.md` + 逐场景文件）、单文件 Markdown、TXT；写 `data/exports/writing/<作品名>-<时间>/`。
- 写作词典：`? 写作词典`，Scrivener/Codex/Beat/Canon/POV/Arc 等大白话解释；书架一次性新手提示。
- 专注模式；作品设置（标题/目标字数）；删除作品。
- 隔离：所有表带 `project_id`；书架/树/搜索/导出都只认当前作品。
- 查询策略（2.135）：作品详情 `staleTime:0 + gcTime:0`，离开工作区即丢快照；书架 `staleTime:0`。不要改回长缓存，否则会再次出现“切作品回来正文空白”。

**数据模型**（`memory.sqlite`）：
- `writing_projects(id,title,kind,status,target_words,color,summary,archived_at,created_at,updated_at)`
- `writing_parts(id,project_id,title,sort_order,...)`
- `writing_chapters(id,project_id,part_id,title,synopsis,sort_order,...)`
- `writing_scenes(id,project_id,chapter_id,title,content_md,synopsis,planning_state,status,word_count,sort_order,...)`
- `writing_beats(id,project_id,scene_id,text,done,sort_order,...)`
- 没有 `writing_notes/codex/plot/reading/sessions` 表；Phase 2 再加，且都必须带 `project_id`。

**API**：`GET /api/writing`；`GET /api/writing/project?id=`；`POST /api/writing/project/{create,update,archive,delete}`；`part|chapter|scene|beat/{create,update,delete}`；`scene/save`；`reorder`；`export`。详见 `docs/API.md` A11.7 和 `src/shared/types.ts` 的 `Writing*`。

**关键文件**：
- `server/writing-store.ts`（869 行，建表/CRUD/排序/导出）
- `server/routes/writing.ts`
- `src/shared/writing.ts`（`countWritingWords`/`stripMarkdown`/标签）
- `src/renderer/src/components/WritingRoom.tsx` / `WritingShelf.tsx` / `WritingWorkspace.tsx` / `WritingTree.tsx` / `WritingEditor.tsx` / `WritingGlossaryPanel.tsx` / `writingGlossary.ts`
- `src/renderer/src/styles/writing.css`（837 行）
- `src/renderer/src/App.tsx`（`View='writing'`、懒加载、nav）
- `src/renderer/src/webLab.ts`（17 个 API 方法）
- `tests/writing.test.mts`（5 条：项目隔离/自动建章/字数/节拍/删除守卫/导出 + Codex/情节/标签隔离）

**验证（2026-11-24 10:25）**：
- `npm test` 273、`test:ui` 24、typecheck、lint（220 文件）、build（WritingRoom 343.39KB）全过。
- 安装版 CDP（2.135）：新建验收甲/乙/丙 → 分别写正文（甲 6+8=14 字，乙/丙各 5 字）→ 900ms 自动保存落库 → 切场景/切作品正文不丢 → 多本树和详情互不串 → 导出 Markdown 目录（`index.md` + 2 个场景文件，内容正确且不含乙/丙）→ 关闭 App 重开，甲仍 14 字/2 场/正文完整。
- 安装版 CDP（2.136）：章名前无「章」、删除键 20×20 flex 居中；章/场标题改名 + 备注保存后重开仍在，正文和 11 字不变，id/父子关系不变；截图见 STATUS 2.136。
- 提示词（2.138）：真实数据摘要为 `写作房间：《无名之诗》3508 字 / 6 场；《灿烂千阳》11109 字 / 21 场；《未命名》26809 字 / 37 场。`；能力边界含写作房间，模块段明确“只有元信息、不能声称看过正文”。
- 2.139 导入：未命名 13/37/26,809、灿烂千阳 6/27/11,059、无名之诗 3/6/3,508；Codex 21/35/20；每本 1 条主线；正文 SHA256 复核 0 mismatch；安装版 CDP 书架/Codex/情节/大纲均通过。
- 2.140 合并：灿烂 6/21/11,109；6 个单句 A/B 场景并回 3 个父场景，正文含全部原 A/B 文本；`孙闻卿→顾清和` 正文/备注残留 0。
- 验收用临时设定/事件/标签已清理；真实库保留三本作品。
- 未跑真实模型；写作侧栏 AI 仍是 Phase 3（全局聊天只看到元信息）。

**已知缺口/风险**：
- 写作 UI 仍没有自动化组件测试；每次改编辑器/查询策略要靠 CDP 或手测回归（验收脚本思路见 STATUS 2.135/2.136/2.139）。
- 新建卷/章/场景、卷改名、作品设置仍用 `window.prompt`，后续换正式对话框（章/场标题/梗概/备注已改为内联表单）。
- 拖拽只支持同一父级；跨章移动场景没做。
- 章字数在 `WritingChapter.wordCount` 里可能滞后（`saveScene` 只回当前场景）；树里已改为按 scenes 求和，但 API 数据本身要等刷新；可在 `flushSave` 里同步。
- 还没有每日目标/连续天数、阅读输入、导出进度；本作品搜索已完成（2.143）；每日备份包含写作表。
- 编辑器 placeholder/activeLine 视觉已调过一次；如仍觉得灰块，去 `WritingEditor.tsx` 的 theme 调。
- 写作数据在 `memory.sqlite`；正文变大后备份/查询会变慢，后续可评估拆 `writing.sqlite`。
- 不要给 `WritingStore` 加“默认作品/全局查询”，否则多本会串。

**下一步**：见 §0.4 的 1–3；先做目标/阅读，再做侧栏 AI。

### 0.13 三本已导入作品（2026-11-24）

| 作品 | 结构 | 字数 | Codex | 正文来源/备注 |
|---|---|---|---|---|
| 未命名 | 13 章 / 37 场 | 26,809 | 21 | 根目录 1–13 章；人名统一 `白意岚/黎舟`；49 条作者批注剥离到 notes；废稿未导入 |
| 灿烂千阳 | 7 章 / 24 场（正片 3 + 番外 4） | 17,775 | 35 | 游戏剧本文本；演出指令/※注释进 notes；3 个选择点的 A/B 单句已并回父场景正文；番外=虹桥/孤儿院/关于名字/圣诞快乐；2.158 结尾篇《再见。》《0372》入「结尾 未完待续」章；原稿 prose 只备份 |
| 无名之诗 | 3 章 / 6 场（随笔） | 3,508 | 20 | 纯粹体/彩蛋/无名之诗进正文；歌谣/随记/档案进 Codex |

- 导入报告/源文件：`%LOCALAPPDATA%\PersonaHub\data\imports\2026-11-24T02-15-55\`；导入前备份：`data\backups\manual-2026-11-24T02-15-55-before-writing-import\`；2.140 合并/改名备份：`manual-2026-11-24T02-48-34-before-branch-merge`、`manual-2026-11-24T02-48-55-before-guqinghe-rename`。
- 正文校验：导入时三本逐场 SHA256/字数报告 0 mismatch；`【背景】/【音乐】/【立绘】/【音效】` 在正文残留 0；`白景岚/白意岗/陆舟` 残留 0；2.140 合并/改名见 `merge-branches.json`/`rename-guqinghe.json`。
- **待确认**：
  - 灿烂千阳：世界观资料已读（源矿/泪晶、Lethe River、Trickster、国际战联/联合国/国际基金会、1–4 队）；孙闻卿已在正文/备注统一为顾清和、番外里「闻卿姐」也统一为「清和姐」（2.160），Codex 留旧名别名；曲千羽瞳色已确认海蓝；王屹辰瞳色待定；**魏淮安失去母亲的年龄**暂记约 5 岁（作者口述，待确认；术语 2.160 已改）；结尾篇 `0372`/`再见。` 已按作者指示放进「结尾 未完待续」章（2.158），`圣诞快乐！` 已作为番外《圣诞快乐》导入。
  - 未命名：第一、二章是否改用废稿更晚版——对比文件在 `C:\Users\6fish\Desktop\未命名版本对比\`（`对比.html` + 当前/废稿/根目录 txt + diff）；法语名 Luxian/Lucien 未统一；B大 vs 巴黎国立高等美术学院；安董/智芯/白景兮身份待确认。
  - 无名之诗：游戏名未定；柳葵梦/韩思细节、原初体/纯粹体/同质体关系、数据之海/梦生空间/禁区关系待补。

### 0.14 新会话检查清单（照这个顺序接手）

- [ ] 读 §0.15（完整快照）、§0.16（日语）、§0.0–§0.5、§0.14；确认 `git status` 为空（图标已提交）、`git log` 与 §0.3 对齐。
- [ ] 跑 §0.2 检查（typecheck / lint / test / test:ui / build）；失败先修再开工。
- [ ] 从 §0.4 选 **1 项**，先给方案再改代码；一次只做一个逻辑变更。
- [ ] 改完：typecheck → lint → test → test:ui → build；涉及渲染再 `build:app` + 按 §0.7 热更新安装版。
- [ ] 更新 `docs/STATUS.md` 新编号 + `ARCHITECTURE`/`API`/`README` 对应处；收尾时更新本文件 §0。
- [ ] 本地 commit（中文写文件 + `git commit -F`）；不 push、不加 co-author；确认无 untracked。
- [ ] 汇报：做了什么、验证结果、未完成风险、备份/回滚路径。

---

### 0.15 2026-11-27 21:35 完整交接快照（上下文丢失时先读这节；2.187 为最新）

#### 当前状态

- 版本：2.187（产品）；写作 Phase 1–3 + 正式对话框 + 跨章/跨卷拖拽 + 书架删除/确认框 + 导出对话框/范围/打开目录 + 大纲板拖拽 + AI 流式/多轮 + 窄屏布局 + 排版偏好 + 外语三项 + 归档缓存 + 灿烂结尾篇/番外 + 记忆 P2 + 称呼/术语 + 聊天归档基准 + FSRS-6 + 日语 N5 674 词 + 五十音/汉字卡 + N5–N3 语法/分级阅读 + 输出分级 + 数据补齐 + 图标裁剪/渐变 + 日程结束时间 + 写作 Task 1 AI 批改。
- 仓库：`main` 本地领先未 push；2.170 代码提交 `43cf5f2`+`90e6a4b`、2.169 代码 `583cec8`、2.168 代码 `44f28a7`；2.172–2.187 见 §0.3。**`git status` 为空**；`初版图标.png` 已提交，是 app/桌宠源图，不要删。
- 安装版：`%LOCALAPPDATA%\PersonaHub\app\persona-hub.exe` 已到 **2.187**（2.182 日语数据 + 2.183 自动回流 + 2.184/2.185 桌宠 + 2.186 日程提示词 + 2.187 写作 Task 1），图标为 2.181 红线圆形渐变；2026-11-26 20:58 构建 exe（SHA256 `589EAB191B6DE1085D919E317E966B98411CC63B9A4D4099DA31B8F52F20DC40`），2026-11-27 热更新 `app` 资源并重启，启动后 `/` 200；真实库已同步 `builtin-metadata-version=5`（674/674 例句）。当前以正常模式运行，无 CDP 端口；具体 PID/端口以 `Get-Process` 和 `data/logs/sidecar.log` 为准。
- 基线：`npm test` **288**、`npm run test:ui` **83**、typecheck、lint **257 文件**、`npm run build` 全过；`LanguageRoom` chunk 约 542KB（以 build 输出为准），`WritingRoom 362.60KB`。测试中 `[memory] broken.md: EISDIR` 是既有测试夹具警告，不是失败。

#### 真实库三本（不要重新导入）

| 作品 | project_id | 结构 | 字数 | Codex | 情节事件 |
|---|---|---|---:|---:|---:|
| 未命名 | `192d93fd-6f08-4115-83e9-5eef7d3f8fea` | 13 章 / 37 场 | 26,809 | 21 | 13 |
| 灿烂千阳 | `9bb61a7c-dcba-4c5f-9ca1-9783d30a7bd1` | 7 章 / 24 场 | 17,775 | 35 | 6 |
| 无名之诗 | `3aeb53dc-a8f9-45ff-9a52-ab2508a20575` | 3 章 / 6 场 | 3,508 | 20 | 3 |

- 当前三本 `daily_goal=0`；`writing_daily_stats` 为空；`writing_readings=0`；`rooms/writing` 测试卡已删；测试字号区间已清空。
- 数据源：`%LOCALAPPDATA%\PersonaHub\data\memory.sqlite`；不要用测试临时目录覆盖真实库。
- 导入备份：`data/backups/manual-2026-11-24T02-15-55-before-writing-import/`；合并/改名备份：`manual-2026-11-24T02-48-34-before-branch-merge`、`manual-2026-11-24T02-48-55-before-guqinghe-rename`；结尾篇/番外导入前备份：`manual-2026-11-25T22-38-23-before-ending-import/`；称呼/术语修正前备份：`manual-2026-11-25T23-03-05-before-nickname-codex-fix/`。
- 导入报告：`data/imports/2026-11-24T02-15-55/`（`report.json`、`merge-branches.json`、`rename-guqinghe.json`、`codex-clarify-2026-11-24.json`）。
- 未命名两版对比：`C:\Users\6fish\Desktop\未命名版本对比\`（`对比.html` + 当前/废稿/根目录 txt + diff）。

#### 三本的内容决定（用户已确认）

- **《未命名》**：保持当前导入版本，**不要换废稿**（用户 2026-11-25 明确“不用，就用现在的”）。已经做人名统一（白景岚/白意岗→白意岚、陆舟→黎舟）和明显作者批注剥离；正文不要重导。
- **《灿烂千阳》**：主正文是游戏剧本；**24 场**（正片 18 + 番外 6）；3 个选择点的 A/B 单句已并回父场景；`孙闻卿→顾清和`、`闻卿姐→清和姐` 已改（2.140/2.160），Codex 留旧名别名。
  - 曲千羽瞳色：**海蓝色**（已确认）。
  - 王屹辰瞳色：**待定**；发色仍红。
  - 魏淮安**失去母亲的年龄**：作者口述“大概 5 岁……？我也忘了”，Codex 记 **约 5 岁（待确认）**，旧 3 岁说保留。
  - 结尾篇：`再见。`、`0372` 已按作者 2026-11-25 指示放进「结尾 未完待续」章（场景顺序：未完待续 → 再见。 → 0372），正文按段落导入。
  - 番外：`圣诞快乐！` 已作为新章《圣诞快乐》放进番外 part（与《虹桥之环》《孤儿院》《关于名字》并列）。
- **《无名之诗》**：游戏名、柳葵梦/韩思细节、原初体/纯粹体/同质体关系等 **待定**；不要擅自补设定。

#### 已实现（写作 / 外语 / 归档）

- 写作：书架/结构树/编辑器（**排版偏好**：行距/段距/缩进/字体）/自动保存/节拍/导出（对话框 + 整本/当前章/当前场范围）/词典；**正式对话框**（新建卷/章/场景、改名、作品设置含简介、每日目标）；**跨章/跨卷拖拽**（场→章、章→卷/未分卷，带落点高亮）；**大纲板可拖场景换章/排序**；**书架删除入口 + 删除/归档确认框**；**AI 侧栏流式（可停止）**；Codex（五类、别名、关系）；情节线/事件；大纲/状态/标签；章场备注；本作品搜索（`Ctrl+F`）；每日目标/连续；阅读输入；复盘页；`rooms/writing` 每日摘要 candidate；全局聊天写作摘要；专注模式；全局/选区字号。
- AI 边界：`POST /api/writing/ai` / `ai/stream` 只组当前 `project_id` 的当前场景正文（≤14k）、章/前场梗概、节拍、场景备注、相关 Codex + 本场最近 6 条对话（每条 ≤2000 字）；`max_tokens=1400`；不写正文/`memory_events`/`rooms/writing`；无 Key/演示/预算用完明确报错；用量 kind=`writing_ai`。
- 记忆：`writing.daily` → `rooms/writing` candidate，同作品同日只更新一张；文本只含作品名/今日字数/总字数/连续/目标/章场名，不含正文。卡片需在 设置 → 记忆收件箱批准，默认 **不会**自动进大管家长期记忆。
- 记忆 P2（2.159）：L1 情节可归档/恢复（`status=archived` 不进提示词/contextPack，可恢复）；设置 → 记忆有「重复候选」：同 speaker+claim 的 bigram Jaccard 候选，可保留 A/B（另一张归档）、合并文本（保留 A + 归档 B）、忽略（本机 localStorage）；**不自动合并**（D141）。
- 外语：今天页「顺手做一段」按 `plan.decks`（IELTS/句式→听/读/写，日语→读/写，英语→听力）；复盘页 7 天复习柱图；练习页旧“今天的三件事”文案已清。日语 N5 674 词（词义/例句中文/主题标签已补）、FSRS-6、五十音/汉字/语法/阅读/输出分级都可用；输入库仍 40 段 N5 假名对话，另有 9 段原创分级阅读。
- 归档：`ChatHistoryStore.readAllArchive()` 按 `(文件名, mtime, size)` 缓存解析；提醒投递顺序已确认为先 append 后 ack，无需再改。
- 日语收尾已完成（2.172–2.174）：AI 初译抽查修正、第三方署名/关于页、主题筛选 UI；2.182 又补了 10 条无例句并做 80 词/80 语法重点抽查。仍未做：写作专用 R18 独立开关（沿用全局）；字号区间导出到 DOCX/HTML（当前只影响编辑器显示）；排版偏好不跨设备、不改正文/导出；AI 多轮历史不持久化（进程退出即清）；重复候选合并固定“保留 A”、忽略列表只在本机；日语全量校对、24 条重复例句、阅读扩容。详见 §0.16.7。
- 写作 Task 1 批改（2.187）：Task 1/2 共用四维批改；Task 1 看不到题图，默认只评语言/结构，可选 `chartNotes` 核对数据；`IeltsWritingReview.task` 已支持 1|2。详见 §0.0.1。

#### 新对话开工顺序

1. 先读 `docs/HANDOVER.md` §0.0.1、§0.15、§0.16、§0.4、§0.14，再读 `docs/STATUS.md` 2.186–2.187。
2. `git status --short`：预期为空；`初版图标.png` 已提交，不要删。`git log --oneline -8` 对齐最新提交。
3. 跑：
   ```powershell
   npm run typecheck
   npm run lint
   npm test
   npm run test:ui
   npm run build
   ```
4. 选一个任务（见 §0.4）；先读 §0.16 和相关 STATUS 小节，不要凭记忆重做。
5. 改完按 typecheck → lint → test → test:ui → build → build:app → 停 app → 替换资源 → 正常启动 的顺序验收。
6. 文档必须同步；本地 commit，**不 push**，不添加 AI co-author。

#### 剩下要做（按优先级）

1. **写作 Task 1 验收（最优先）**：2.187 已接；建议剑 15 Test1 分别试“无图表信息/有图表信息”。若 Task Achievement 仍空泛，下一步补题面/图表数据或视觉模型，不要让模型猜。详见 §0.0.1。
2. **日语收尾（P1/P2）**：署名/关于页、AI 初译抽查、主题筛选、10 条无例句都已完成；剩余全量校对、24 条重复例句、专有名词译名、主题粒度、阅读扩容。详见 §0.16.7。
3. **写作 R18 独立开关（需拍板）**：用户说过先不做；只改 `writing-ai` 提示词，不动正文/记忆。
4. **三本内容待确认**：王屹辰瞳色、魏淮安失去母亲的年龄、无名之诗游戏名/设定；《未命名》不要换废稿。
5. **未跟踪文件**：无；`初版图标.png` 已在 2.176 提交。
6. **明确不做 / 暂停**：校园网排查（11-19 暂停）、Windows 计划任务/系统通知、app updater（做好再打）、push（除非明确授权）、写作第三方插件、写作修订 UI、跨作品共享 Codex（三本不是同一世界观）、日语音频/听力/导入（本次范围外）。
7. 旧待办已清：外语三项、聊天归档缓存、提醒投递顺序、记忆 P2。

#### 容易被后续对话误判的事

- 不要把“导入时的 27 场/11,059 字”当成现在：灿烂已合并 A/B，2.158 又补了结尾篇/番外，当前 **24 场/17,775 字（7 章）**。
- 不要以为“拖动场景到别的章”还是纯前端：2.150 起 `reorder` 带 `parentId`，服务端会写 `chapter_id`/`part_id`；拖拽 `dragstart` 必须在场景/章上 `stopPropagation()`，否则祖先把 drag 覆盖成 chapter。
- 不要以为写作还有原生对话框：2.149/2.151 起写作已无 `window.prompt`/`window.confirm`；删节拍仍是直接删（无确认），外语还有 2 处 prompt。
- 不要再说「闻卿姐」：2.160 起正文/番外统一「清和姐」；Codex 仍保留「孙闻卿」作为顾清和别名。
- 不要把 `reorder` 的 `ids` 当成“只排序”：跨章移动时 `ids` 是**目标章/卷的完整顺序**，移动项已包含在内。
- 不要拿导入原始报告当当前正文哈希：合并/改名后以 `merge-branches.json`/`rename-guqinghe.json` 和真实库为准。
- 不要把 `rooms/writing` 的 candidate 说成已进大管家；需要用户批准。
- 不要重新导入、不要用废稿替换《未命名》、不要把 0372/圣诞快乐/再见塞进正文；用户已明确分类。
- 不要把日语 674 词当成“OpenJLPT 全量”：N5 只有 674；N4–N1 没做，也没有 7,811 全量。词义/例句/语法里有一部分是 **AI 初译**（97 词义/674 例句/218 语法/主题标签），已在 JSON 标“待校对”，不要当成人工审校内容。
- 不要按旧版 60 词/85.6% 中文描述日语现状：2.170 后真实库是 674 张、中文词义 674、例句中文 674、主题 674、`builtin-metadata-version=5`（2.182 起）；`config/language.json` 的 `dailyNew=10`。
- 不要重复跑 `fill-ja-content.mts --only=all`：会再次调模型、覆盖现有译文；要补只跑单个 `--only=` 并先备份。
- `THIRD_PARTY_NOTICES.md` 已写日语来源（2.173），设置 → 关于页可见；不要再当成“还没写”。
- 根目录 `初版图标.png` 已在 2.176 提交、2.179 按红线裁圆（1753×1753）、2.181 外缘 18% 渐变；是 app/桌宠图标源图，不要删，也不要换成别的图而不重新导出 `src-tauri/icons/` 和 `pet.webp`。
- 不要用 PowerShell `Set-Content` 改中文源码/文档（会写坏），用 `edit`/`write` 或 Node `fs.writeFileSync(...,'utf8')`。

---

### 0.16 日语学习模块完整交接（2.165–2.170，2026-11-26）

> 这节是给下一次会话的“日语模块说明书”。2.165–2.170 全部已提交；不要重做已经完成的词库/五十音/汉字/语法/阅读/输出。

#### 0.16.1 用户确认的范围

- 起点：零基础（五十音未学完）；目标：看懂动漫/日剧、旅行/日常、先打基础；不设 JLPT 考试日期。
- 词库：OpenJLPT N5 **674 词**（不是 7,811 全量，也不是 1,500 核心）；中文释义；例句 + 振假名；**不做音频、不做听力、不做导入**。
- 模块：五十音图 + 认读 + 假名打字；N5 汉字卡；N5–N3 语法浏览；N5–N3 分级阅读；输出按等级出题/批改。
- 排序：等级内按频率 + 主题/场景筛选（“1+4”）；**主题筛选 UI 已于 2.174 做完**（日语词库右栏 chip + 过滤 + 计数）。
- 默认每天 **10 个新词**；安装包增量控制在 +10MB 内；许可接受 CC BY-SA/CC BY + NOTICE。
- FSRS：用户在 “FSRS-5 vs FSRS-6” 里拍板 **直接升级 FSRS-6**（不是保持 5）。

#### 0.16.2 数据源与许可（重要）

| 数据 | 用途 | 许可 | 备注 |
|---|---|---|---|
| [OpenJLPT](https://github.com/evanclan/OpenJLPT) N5 vocab/kanji/grammar | 674 词、84 汉字、280 语法点、Tatoeba 例句/振假名 | **CC BY-SA 4.0** | 数据 + 代码同许可；需署名 + 修改后数据同许可 |
| [Japanese-Chinese-thesaurus](https://github.com/lxl66566/Japanese-Chinese-thesaurus) | 中文词义（577/674 原生覆盖） | **Unlicense（公有领域）** | 12,716 条；释义常带词性/读音，已清理 |
| [Kanjium](https://github.com/mifunetoshiro/kanjium) `wikipedia_freq.txt` | N5 内词频排序 | **CC BY-SA 4.0** | 只用了词频；accents 未用 |
| [Tatoeba](https://tatoeba.org/en/downloads) | 日文例句来源（经 OpenJLPT 引入） | **CC BY 2.0 FR**（部分 CC0） | 原 Tatoeba 中文只覆盖 57/664；当前 674 条中文均为构建时 AI 初译 |
| AI 初译（DeepSeek `deepseek-flash`） | 97 条缺中文词义、674 例句中文、218 条语法中文、674 主题标签 | 本项目生成 | **标注“AI 初译，待校对”**；构建时一次，不运行时调用 |

- **合规项（已完成 2.173）**：`THIRD_PARTY_NOTICES.md` 已补上述日语来源与许可，设置 → 关于页也能看到主要来源/链接；CC BY-SA 要求修改后的数据同许可，仓库里的日语 JSON 继续按 CC BY-SA 4.0 提供，分发时保留声明。AI 初译已在 2.172 抽查修正，但仍不是全量人工审校。
- 语料都**不是 JLPT 官方**（官方 2010 后不发布词表/语法表）；JLPT 等级来自 Waller/OpenJLPT 社区整理，只能当近似。

#### 0.16.3 数据文件与构建脚本

- `server/decks/ja-n5.json`（约 225,326 B）：674 词；字段 `lemma/kana/romaji/meaning/example/tags`。
  - `example` 格式：**第一行是 `{汉字|假名}` 振假名的日文，第二行是中文翻译**（674/674 有；原 10 条 OpenJLPT 无例句已在 2.182 手写补齐）；`FuriganaText` 会把第一行渲染成 `<ruby>`，第二行保留为普通文本。
  - `tags`：`ja`, `n5`, 词性（verb/noun/...）, 主题（旅行/日常/校园/工作/情感/自然/食物/其他）。
  - `meaning`：674/674 中文（97 条由 AI 补）；`description` 已写明来源与 AI 初译。
- `src/shared/ja-kanji-n5.json`（约 46KB）：OpenJLPT N5 84 字（音读/训读/英文释义/例词/画数/部首/频度）。
- `src/shared/ja-grammar-n5n3.json`（约 405,185 B）：280 点（N5 81 / N4 98 / N3 101）；`meaningZh` 280/280（62 条来自日中词库，218 条 AI 初译；2.172 修了 46 条明显错误）；`examples[].furigana` 已带。
- `src/shared/ja-reading.ts`：原创 9 段（N5/N4/N3 各 3），正文 `{汉字|假名}`，配中文翻译；不收录版权文本。
- `src/shared/kana.ts`：平/片假名各 46 基本 + 25 浊音/半浊音；罗马音别名判分；认读选项。
- 构建脚本（都提交在 `scripts/`）：
  - `build-ja-n5.mts`：OpenJLPT N5 + 日中词库 + Kanjium 维基词频 → `server/decks/ja-n5.json`。
  - `build-ja-grammar.mts`：OpenJLPT grammar N5–N3 + 日中词库 → `src/shared/ja-grammar-n5n3.json`。
  - `fill-ja-content.mts`：构建时 AI 补译/主题分类；`--only=words|examples|grammar|themes|all`；读 `%LOCALAPPDATA%\PersonaHub\data\.env` 的 `DEEPSEEK_API_KEY`。
  - **网络坑**：Node `fetch` 访问 raw.githubusercontent.com 在这台机器上会 `ConnectTimeoutError`；用 PowerShell `Invoke-WebRequest` 下载到临时 cache，再传 `--cache-dir=<dir>`。所需文件名：`n5.json`、`thesaurus.json`、`wikipedia_freq.txt`、`grammar-n5.json/n4/n3`。

#### 0.16.4 数据库 / 迁移 / 真实现状

- 真实库 `%LOCALAPPDATA%\PersonaHub\data\memory.sqlite`：
  - `language_cards where deck='ja-n5'` = **674** 张（source=builtin）。
  - `meaning` 中文 **674/674**；`example` 含中文 **674/674**；主题 tag **674/674**。
  - `language_meta['builtin-metadata-version'] = 5`（2.182 起；真实库已同步）。
  - `config/language.json`：`language=ja`、`deck=ja-n5`、`dailyNew=10`、`dailyReview=30`、`jaDisplay=kanji`（用户真实设置）。
- 迁移机制：
  - `seedDeck('ja-n5')` 用 `seeded:v2:ja-n5` marker 补灌（2.166 从 60→674，实际 +617，清掉 3 张旧卡）。
  - `syncBuiltinMetadata` 版本 2→3：启动时同步 `phonetic/kana/romaji/tags/meaning/example`，**保留 state/stability/difficulty/reps**；2.170 已在真实库跑过。
  - 新装/新库：`seedDeck` 674 + `syncBuiltinMetadata` v5；不需要手工导入。
- 备份（真实数据改动前）：
  - `data/backups/manual-2026-11-26T04-15-52-before-ja-n5-674/`
  - `data/backups/manual-2026-11-26T05-32-22-before-ja-metadata-v3/`
  - 2.182 只改仓库 JSON 与版本号，不改表结构；真实库下次启动自动 v4→v5。需要回滚时先备份 `memory.sqlite*`，再把 `builtin-metadata-version` 改回 4 并换回旧 JSON。
  - 更早：`manual-2026-11-25T*`（写作/称呼）。
- **不要删 `初版图标.png`**：根目录 523,415 B、2026-10-28；2.176 提交原 2048 图，2.179 按红线裁成 1753×1753，2.181 外缘 18% 渐变，是 app/桌宠图标源图。

#### 0.16.5 UI / API 位置

- 日语练习页签（`isJapanese` 时）：**词汇 / 五十音 / 汉字 / 语法 / 阅读 / 输入 / 输出 / 复盘**。
- 组件：`src/renderer/src/components/language/KanaPanel.tsx`、`KanjiPanel.tsx`、`GrammarPanel.tsx`、`ReadingPanel.tsx`、`OutputPanel.tsx`；`FuriganaText.tsx` 是共享 ruby 渲染；`LanguageRoom.tsx` 负责页签、等级/描述、面板切换。
- 词库 display：`cardFront()` 按 `jaDisplay` 切汉字/假名/罗马音；卡片例句已接 `FuriganaText`。
- 输出分级：`LanguageOutputLevel = 'all'|'N5'|'N4'|'N3'`；`LanguageOutputPrompt.level`；`GET /api/language/output/prompt?level=N5`；`webLab.getLanguageOutputPrompt(language, variant, level)`；批改提示词按 level 约束。
- 不做：日语音频/TTS 按钮、听力页签、Anki/Yomitan 导入。

#### 0.16.6 测试 / 验证（当前值）

- `npm test` **288**；`test:ui` **83**（21 文件，`maxWorkers=4`）；lint **257 文件**；typecheck/build 全过。
- 关键测试：`tests/ja-content.test.mts`（674 词/674 例句/280 语法/主题/振假名，3 条）、`tests/language-srs.test.mts`（FSRS-6 同日）、`tests/language-practice.test.mts`（674 词/输出分级）、`tests/language-store.test.mts`（v5 元数据）、`tests/language-view.test.mts`（到期学习卡合并）、`tests/ui/kana.test.tsx`、`tests/ui/furigana.test.tsx`、`tests/ui/ja-grammar-reading.test.tsx`、`tests/ui/language-room.test.tsx`（主题筛选）、`tests/ui/settings-modal.test.tsx`（关于页）。
- 实测截图（临时目录）：`%TEMP%\ph-dialog-smoke\100-ja-kana.png`、`101-ja-kanji.png`、`110-ja-grammar.png`、`111-ja-reading.png`、`120-ja-output-levels.png`、`121-ja-output-n5.png`。
- 安装版：`%LOCALAPPDATA%\PersonaHub\app` 已到 2.187 代码 + 2.181 图标（资源名以 build 输出为准）。

#### 0.16.7 剩余 / 风险（按优先级）

1. ~~许可署名~~（已完成 2.173）：`THIRD_PARTY_NOTICES.md` + 设置 → 关于页；日语来源/许可/AI 初译均已署名。
2. ~~主题筛选 UI~~（已完成 2.174）：日语词库右栏主题 chip/计数/过滤/卡片标签。
3. **AI 初译已抽查、未全审**（2.172）：40/674 词、40/280 语法；修了明显错误，剩余仍需人工。数据标“待校对”，不要当权威；不要重跑 `fill-ja-content.mts --only=all` 覆盖。
4. ~~10 条无例句~~（已完成 2.182）：OpenJLPT 原数据缺失的 10 条已手写补齐，现为 674/674。
5. **阅读只有 9 段**（P2）：要扩容就继续原创或找可再分发文本，不要用版权文本。
6. **主题分类粒度**（P2）：日常 331 / 其他 155 偏多，后续可细分；不要为此重跑模型。
7. **不做**：音频/听力/导入（用户明确范围外）；JLPT 模拟考、假名手写、笔顺动画都还没做。
8. **图标已提交**：`初版图标.png` 自 2.176 起已跟踪，2.181 为当前源图；工作区应为空，见 0.16.4 最后一条。

#### 0.16.8 新会话接手日语的第一步

1. `git status --short`：应为空（图标已提交）。
2. 跑 typecheck/lint/test/test:ui/build，确认仍是 313/85/273。
3. 读 §0.4 和 `docs/JA_CONTENT_REVIEW.md`；日语署名/抽查/主题筛选已完成，不要重做；全量校对按需再做。
4. 如果要改数据：改构建脚本 + 重新生成 JSON + 真实库迁移（停 app、备份、`seedDeck`/`syncBuiltinMetadata` 或直接 SQL），再 build/hot update。
5. 文档同步 STATUS 新编号 + 本文件 §0；本地 commit，不 push。

### 0.17 新词两键学习步（2.175，2026-11-26）

- **用户拍板**：新词不再用「忘记/模糊/正确」；新词/learning 只给「还不熟 / 记住了」；不熟 10 分钟后再出现（不在本轮立即重塞）；记住了 1 天后第一次复习；复习卡保持三键；所有 `reps=0` 的卡适用（英语/日语/雅思/自定义/海南/加练）；学习步只算今天新学、不计正确率；不加设置项；仍先藏释义、点“显示答案”；今天页的“复习/新词”两个入口保持分开，用户自选顺序。
- **代码**：
  - `server/language-srs.ts`：`GRADUATING_INTERVAL_DAYS=1`；`isNew` / `isLearning` 分支；learning 再点 1 仍 10 分钟且不累计 lapse；`rating=3` 毕业 1 天。
  - `server/language-store.ts`：learning 卡单独查询，不占 `dailyReview` 额度；`GET /api/language/queue?mode=learning` 只取到期 learning 卡；`plan.learning` 给今天页返回学习卡数量和最早到期时间；`planToday/stats/weekly` 把 `state_before in ('new','learning')` 排除出复习数/正确率；`todayNew` 仍按第一次新词评分。
  - `src/renderer/src/components/LanguageRoom.tsx`：`learningMode` 两键；`learningDue` 记录 10 分钟到期时间；`rate(1)` 不再 `next.push`；完成页显示“还有 N 张学习卡，XX:XX 到期”和“刷新学习卡”（客户端多等 1 秒）；到点后 `loadQueue('learning')` 只拉学习卡。
  - `TodayPanel.tsx`：今天页显示 `plan.learning`（待到期学习卡数量和最早时间），不占“新词/复习”两张卡。
  - `src/renderer/src/styles/language.css`：`.lang-rating.is-learning` 两列。
- **测试**：`language-srs.test.mts` 新卡/学习步；`language-store.test.mts` 学习步统计、dailyReview=0 也出现；`language-practice.test.mts` 周报先毕业再复习；`language-room.test.tsx` 新词两键 / 复习三键。`npm test` 288、`test:ui` 83。
- **边界/风险**：学习卡到期后不会自动弹回，要用户点“刷新学习卡”或“重新取一组”；离开房间会丢 `learningDue` 倒计时，但今天页的 `plan.learning` 仍会显示数量和最早时间；复习卡“忘记”也不立即重塞，符合 10 分钟提示但用户可能想马上再考；如要“同一轮立刻重考”需另加开关。

---

---

## 1. 历史快照（2026-11-09，保留）

> 这一节记录上一轮交接时的安装/资源状态，方便对照“哪些已经过期”；当前值见 0.2。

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
- exe 期望 SHA256：`589EAB191B6DE1085D919E317E966B98411CC63B9A4D4099DA31B8F52F20DC40`（2026-11-26 20:58 用 2.181 渐变图标重新构建；只改 server/renderer 时仍走资源热更新）。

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
