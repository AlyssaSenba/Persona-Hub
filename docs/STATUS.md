# STATUS — 当前进度、下一步与交接备注

> 更新时间：2026-11-30 09:59（最新交接见 docs/HANDOVER.md §0.0.0；当前 npm test 333、test:ui 93、lint 277 文件 0 告警；源码/安装版均已到 2.210；2.210 写作右栏页签背景溢出修复）
> 分支：`main`（本次改动为本地提交，尚未 push）
> 当前可用形态：P0.5 Persona Lab 浏览器版 + Tauri 2 发布版（内置 sidecar、桌宠、托盘）；首次引导 + 工具调用/行动账本（建、完成、改期、删除、改/删日程含重复范围）+ 外语练习（今日编排 + 英语/日语词汇 FSRS-6 + 输入库 40+40 听力模式/听写/跟读 + 输出本 30+30 + 错误本/周复盘 + 卡点重练，雅思 1,625 词含 11 分类与音标、日语 N5 674 词含中文释义/例句翻译/主题标签/五十音/汉字/语法/分级阅读/分级输出、自定义词表/导入勾选/`.xlsx`、本地剑雅听力 15–20 页图/音频/CBT/自动判分、雅思阅读/写作真题页、写作 Task 1/2 AI 批改与草稿持久化、聊天纠错）+ 记忆 M0/M1 + 专注（含跟随主题的桌宠专注卡）/日程/日历（拖拽/单次例外/CSV）+ 经期历史/中位数预测 + 随记

## 0.0 2026-11-10 收束交接（P0–P5 完成；当前待办看 HANDOVER §0（2026-11-19））

> **换会话请先读 [`docs/HANDOVER.md`](HANDOVER.md)**：当前快照、未完成清单、恢复目标、构建/安装/便携包命令、踩坑都在那里；本文件 2.x 只记逐条变更细节。

### 当前已完成
- **P5：开启 Biome a11y recommended（2026-11-09 深夜）**：184 文件 0 告警，a11y 扫描 0 问题；修 progressbar/group/autofocus，其余明确豁免。见 2.98。
- **P5：L1 注入回归 + 设置开关测试（2026-11-09 深夜）**：提示词段落与 MemorySettings 开关都有回归，`npm test` 205、`test:ui` 19。见 2.97。
- **P3：L1 情节摘要可选注入提示词（2026-11-09 深夜）**：`memoryEpisodesEnabled` 默认关，开启后只注入最近 2 条 normal；与 memoryEnabled 联动。见 2.96。
- **P5：CalendarRoom 组件测试（2026-11-09 深夜）**：mock FullCalendar 验证日历范围查询与任务投影，`test:ui` 17 条。见 2.95。
- **P5：设置页备份查询回归测试（2026-11-09 深夜）**：新增 SettingsModal files 页 3 条组件测试，`test:ui` 15 条。见 2.94。
- **P4 完成：拆出 ielts 路由（2026-11-09 深夜）**：新增 `server/routes/ielts.ts` 接管 17 个雅思路由，index 1,873 → 1,589 行；除 health 外无内联 API。见 2.93。
- **P4：拆出 hainan 路由（2026-11-09 深夜）**：新增 `server/routes/hainan.ts` 接管 7 个海南路由，index 1,930 → 1,873 行；媒体仍走 `serveLocalFile`。见 2.92。
- **P4：拆出 proactive/events 路由（2026-11-09 深夜）**：新增 `server/routes/proactive.ts`，index 1,943 → 1,930 行；SSE CORS 行为不变。见 2.91。
- **P4：拆出 debug 路由（2026-11-09 深夜）**：新增 `server/routes/debug.ts` 接管 6 个调试路由，index 2,085 → 1,943 行；新增 demo patch 全流程 HTTP 测试，`npm test` 204 条。见 2.90。
- **P4：拆出 memory 路由（2026-11-09 深夜）**：新增 `server/routes/memory.ts` 接管 6 个记忆路由，index 2,229 → 2,085 行；新增 context/update/extract 早退 HTTP 测试，`npm test` 203 条。见 2.89。
- **P4：拆出 learning 路由（2026-11-09 深夜）**：新增 `server/routes/learning.ts` 接管 feedback/learning 5 个路由，index 2,324 → 2,229 行；新增反馈/参数校验 HTTP 测试，`npm test` 202 条。见 2.88。
- **P4：拆出 schedule/notes/cycle 路由（2026-11-09 深夜）**：新增 `server/routes/{schedule,notes,cycle}.ts`，index 2,420 → 2,324 行；既有 HTTP 测试继续覆盖，`npm test` 201 条。见 2.87。
- **P4 起步：拆出 focus 路由（2026-11-09 深夜）**：`server/routes/focus.ts` 接管 5 个 `/api/focus*` 路由，index 2,437 → 2,420 行；新增 1 条 HTTP 回归。`npm test` 200 → **201 条**。见 2.86。
- **P3：L1 情节记忆（2026-11-09 深夜）**：`memory_episodes` 表 + schema v2、校验/中文 bigram/评分/筛选纯函数、`MemoryStore` 写入/读取/检索、`/api/memory/extract` 成功后的本地情节摘要写入（重叠去重、sensitive 标记），以及 `contextPack.episodes`（≤3 条 normal，未注入提示词）；只写 L1，不改 M0/M1 卡片检索。`npm test` 194 → **200 条**。见 2.83–2.85。
- **P2：content pack 只读目录（2026-11-09 深夜）**：新增 `server/content/catalog.ts`（Zod `ContentPackSchema`）和 `GET /api/content`，注册 5 个内置词表 + 12 个海南周词表 + 12 个周课程共 29 包；只登记来源/许可/入口，不搬数据、不读本机版权文件。`npm test` 190 → **194 条**。见 2.82。
- **P1：Query/Zustand 铺到随记/外语/设置（2026-11-09 深夜）**：随记完整迁移 `useQuery(['notes'])` + `useMutation`（发布/编辑/删除直接 `setQueryData`），筛选偏好移到 Zustand `notesPrefs`；外语用 `useQuery(['language-state'])`（`staleTime: 0`，写操作 `applySnapshot` 合并回缓存）+ 独立的 `['language-cards']`/`['language-today']` 查询，设置/词表/复习/加词/导入/删除都写回同一个缓存；设置页备份列表改 `useQuery(['backups'])`，立即备份/恢复改 `useMutation` + invalidate。headless 实测随记发布、外语保存并切雅思、评分、设置文件页备份列表，0 console error。见 2.80、2.81。
- **P0：/api/chat 流式主流程拆出（2026-11-09 深夜）**：新增 `server/chat-stream.ts`（394 行），把 `handleChatStream` + `demoReply`/`localTimeReply`/`toHistory`/`sse`/`streamLocalText`/`streamDeepSeek` 从 `index.mts` 移出；`routes/chat.ts` 接管 `POST /api/chat`；`index.mts` 2,714 → **2,434 行**。用量记账改用 `recordUsage` 回 index 的唯一 `UsageStore`，SSE 的 `try/finally`（`controllers.delete` + `res.end()`）原样保留。新增 `tests/chat-stream.test.mts` 4 条，`npm test` 186 → **190 条**。见 2.79。
- **发布版媒体 URL 401 修复（2026-11-09 深夜）**：用户截图里海南 MOS 的 Reading 题面 3–9 页全是裂图。实际请求 `http://127.0.0.1:<sidecar>/api/hainan/mos/page?n=3` 返回 **401**：2.61 给 `/api/*` 加了随机 token，`fetch` 会带 `X-Persona-Token`，但 `<img>`/`<audio>`/外部 PDF 链接不能设 header，这些 URL 还是裸 `/api/...`。新增 `src/renderer/src/apiUrl.ts`（`apiToken()` + `apiAssetUrl()`，query token），`webLab.ts` 的 EventSource 改用它；海南 MOS 页图/听力音频、雅思页图/音频/PDF、阅读/写作页图全部走 `apiAssetUrl()`。开发版没有 token 时原样返回。安装版 CDP 实测 7 页图 `naturalWidth=893`、MOS 音频 `readyState=4`、`duration=833s`。见 2.78。
- **组件测试终于落地（2026-11-09 晚）**：用国内镜像装上 `vitest@5.1.0` + `happy-dom@21` + `@testing-library/react@16.3.3`；新增 `vitest.config.mts`、`tests/ui/setup.ts`（显式 cleanup）、`tests/ui/action-panel.test.tsx` 3 条（待确认/正在执行/失败记录）；`npm run test:ui` 通过，CI 两个 job 都加了这一步。见 2.77。
- **Phase 2：拆出 data/settings 路由（2026-11-09 晚）**：新增 `routes/data.ts`，搬走备份/恢复/导出/设置/偏好/主题/天气/用量等 13 个路由；`index.mts` 2,687 → **2,627 行**。测试 186 条、lint 0 告警、verify:package 通过。见 2.76。
- **Phase 2：拆出 chat 历史/取消路由（2026-11-09 晚）**：新增 `routes/chat.ts`，处理 `/api/chat/history`（GET/POST）、`/api/chat/history/clear`、`/api/cancel`；流式主流程 `/api/chat` 仍留在 index（下一批拆）。`index.mts` 3,339 → **2,687 行**。测试 186 条、lint 0 告警、verify:package 通过。见 2.75。
- **Phase 2：外语 32 个路由全部拆完（2026-11-09 晚）**：新增 `routes/language-ai.ts`（输出批改/错误本/周复盘/阅读生成/写作反馈），与上一批的 `routes/language.ts` 合起来覆盖全部 `/api/language/*`；`clampText` 抽到 `server/text.ts`。`index.mts` 从 3,339 行降到 **2,720 行**。测试 186 条、lint 0 告警、verify:package 通过。见 2.74。
- **Phase 2：拆出 language 纯本地路由（2026-11-09 晚）**：新增 `server/routes/language.ts`，一次搬走 24 个不依赖模型的外语路由（词表/队列/复习/导入/词卡/材料/听力仿真）；`index.mts` 从 3,339 行降到 **2,966 行**。剩余 12 个外语路由（输出批改、阅读生成、写作反馈等）依赖模型，留到下一批。测试 186 条、lint 0 告警、verify:package 通过。见 2.73。
- **Phase 2：日历房间迁移 TanStack Query（2026-11-09 晚）**：`CalendarRoom` 的日历数据改成 `useQuery`（queryKey 带 start/end），快速翻月时旧响应只落回旧 key，不再覆盖当前月份；`schedule` 与专注房间共用 `['schedule']` 缓存；`datesSet` 只在范围真的变化时更新 state，避免“渲染→datesSet→setRange”循环。headless 实测日历渲染 42 格、连续翻月 0 console error。见 2.72。
- **Phase 2：拆出 calendar 路由（2026-11-09 晚）**：新增 `server/routes/calendar.ts`（列表含经期虚拟事件/新建/修改/删除/分类），`index.mts` 又少 5 个 if 分支；沿用 actions 的依赖注入约定（readBody/loadSettings/periods）。测试 186 条、lint 0 告警、verify:package 通过。见 2.71。
- **工程化：Biome + 打包烟测进 CI（2026-11-09 晚）**：接入 Biome 2.6.6（`biome.json` + `lint`/`lint:staged`/`format`/`format:check`）；修掉 4 个真实告警（未用的 `SCOPE_LABEL`/`settings`/`paused`、`let`→`const`），151 个文件 lint 0 告警；新增 `scripts/verify-package.mjs`（用打包后的 node 启 sidecar，验证 health/`/`/pet/bubble`），CI 的 Ubuntu job 加 lint + build:app + verify。见 2.70。
- **Phase 3：房间按需加载（2026-11-09 晚）**：专注/外语/日程/随记改 `React.lazy` + `Suspense`，主包从 855KB 降到 **347KB**（gzip 248→104KB），日历 334KB、外语 166KB 只在打开对应房间时加载；headless 依次打开五个房间正常、0 console error。见 2.69。
- **数据主权：自动备份 + 一键恢复（2026-11-09 晚）**：备份范围补上海南课程/雅思错题；自动每天一份、保留 7 天（只带状态，不带 52MB 课程文件）；设置 → 文件可列备份并“恢复（重启后生效）”，启动时在数据库打开前替换、旧数据留在 `backups/pre-restore-*`。测试 181 → **186**。见 2.68。
- **Phase 3：内存瘦身 + 里程碑重建（2026-11-09 晚）**：三个窗口共用同一个 WebView2 用户数据目录，安装版实测从约 1.15GB 降到 **752.7MB**（WebView2 998.6→560.4MB，少一个 GPU/browser/utility 进程组）；同时重建安装版（18:41）与便携包（18:44，917 项，41,696,710 字节），真机验证主窗/桌宠/气泡、token（有 token 200 / 无 token 401）、0 console error。见 2.67。
- **Phase 2：样式按房间拆文件（2026-11-09 晚）**：`styles.css` 只保留 `@import` 入口，8,102 行按房间拆成 `styles/base|settings|rooms|calendar|notes-onboarding|language|hainan.css`；构建产物 CSS 名称/体积与拆分前完全一致（`index-DhJIlrwn.css` 114.52 kB），说明层叠顺序与内容未变。见 2.66。
- **Phase 2：TanStack Query + Zustand 试点（专注房间，2026-11-09 晚）**：`main.tsx` 挂 `QueryClientProvider`（retry 0、不随窗口聚焦重拉、staleTime 10s）；`FocusRoom` 改成 `useQuery`（focus 5s 轮询 / schedule 30s stale）+ `setQueryData`，删掉手写 load+timer；专注页的正计时/倒计时、分钟数、绑定任务用 Zustand + `persist` 记住。headless Edge 实测专注页正常、0 console error。见 2.65。
- **Phase 2：拆出第一个 routes 模块 + 外语房间视图判定收敛（2026-11-09 晚）**：新增 `server/http.ts`（json）、`server/errors.ts`（HttpError）、`server/validation.ts`（parseBody）、`server/routes/actions.ts`（actions 列表/确认/取消），`index.mts` 只保留一行路由调用；外语房间的“课程优先于句式页”抽成 `resolveLanguageView()` 并补 3 条纯函数测试。测试 178 → **181**。见 2.64。
- **Phase 2 起步：Zod 校验 + 打包运行时依赖（2026-11-09 晚）**：新增 `server/schemas.ts` 与 `parseBody()`，chat / settings / chat history / language review / actions confirm+cancel 的请求体统一校验并返回 400；`build:app` 把 `zod` 复制进 `resources/app/node_modules`，并用打包后的 node.exe 做了启动烟测。测试 174 → **178**。见 2.63。
- **工程化：CI 加 build 与 Windows/Rust job（2026-11-09 晚）**：Ubuntu job 增加 `npm run build`；新增 `windows-shell` job 跑 `typecheck` + `npm test` + `cargo test`；两个 job 固定 `TZ=Asia/Shanghai`。本地等价命令均通过（174 + 8 条）。见 2.62。
- **审计第五批（2026-11-09 晚）**：本地 API 加每次启动的随机 token（Tauri 注入主窗/桌宠，EventSource 走 query），没有 token 的 `/api/*` 请求返回 401；sidecar 重启沿用同一 token。测试 169 → **174**。见 2.61。
- **审计第四批（2026-11-09 晚）**：随记/R18 从“提示词软标签”改成硬过滤（敏感随记不参与关键词自动注入；R18 关闭时露骨内容一律不注入；敏感/性内容补英文模式）；记忆重建单文件失败只跳过并记录；本机 API 的 Origin 收紧到本服务端口；SQLite 补 `busy_timeout`/`synchronous`/`schema_migrations` 与复习队列索引。测试 164 → **169**。见 2.60。
- **审计第三批（2026-11-09 晚）**：行动确认改成“先 CAS 到 executing 再执行”，重复确认/重试不会再建一次任务；启动时把中断的 executing 标成 failed 并提示先检查。测试 162 → **164**。见 2.59。
- **审计第二批（2026-11-09 晚）**：FSRS 三档里的“正确”改回 FSRS Good（不再乘 Easy bonus）；日历“提前 3–7 天”提醒的扫描窗口按最大 remindBefore 扩展；海南教学周统一为 1–6，学期外不再改写课程周；memory outbox 的“写卡片 + 标记完成”进同一事务并按 origin 幂等。测试 159 → **162**。见 2.58。
- **审计后的第一批修复（2026-11-09 晚）**：定时消息改成“先写主动消息、成功后再 ack”（写失败不再丢提醒）；静态文件/音频/PDF 统一走 `sendFileStream` 并监听 `error`（读失败不再可能带走 sidecar）；“忘记”重排队列按本轮 8 次封顶（原判断恒为真、会无限增长）；`build:app` 增加产物新鲜度校验（单独跑不会再装旧前端）。测试 156 → **159**。见 2.57。
- **下一步计划（2026-11-09 已确认）**：Phase 1 剩余高危 bug（行动确认幂等、memory outbox 原子性、FSRS 3 分制、日历提前提醒窗口、海南教学周、随记/隐私硬边界）；Phase 2 架构（拆 routes + Zod、schema_version/PRAGMA/索引、TanStack Query + Zustand、样式拆文件、组件测试/Biome/CI）；Phase 3 内存（三窗口共享 WebView2 数据目录原型 → 按需气泡 → 房间懒加载）；Phase 4 content pack + L1 记忆 + 自动备份/恢复 + 本地 API token。见 D132。
- **句式页切不到 EAP/ACW 修复**：在“学术句式（Phrasebank）”页从右栏“词表”选 EAP/ACW 时，之前只有下拉变化、主面板仍停在句式工作台；现在课程优先，能真正切到海南课程面板，切回句式也正常。见 2.56。
- **学术句式工作台（Phrasebank）**：英语词表下拉新增独立小词表“学术句式（Phrasebank）”，选中后直接进入工作台（不是一级页签）；内含面板（查/收藏/插入段落）、每日 4 题（情境选择 + 错题本）、写作路线图（8 步选句式生成提纲）；52 条数据复用，不再占每日新词队列。见 2.55。
- **句式工作台布局**：右侧 `.lang-side` 恢复；面板从三栏改成“顶部搜索 + 分类下拉 + 全宽单列列表”，搜索栏/写作台放在 `.phrasebank-sticky` 里固定，列表单独滚动；全屏复用 `sidebarHidden`，只收起左右两侧栏，外语标题和页签保留。见 2.55。
- **ALC1 MOS Speaking Cards**：从用户 docx 整理 8 个 LS Lesson × 4 张卡（32 张），并入 **MOS 模考** 子页签（Reading/Listening/Writing/Speaking）；选 Speaking 时隐藏题面/答题卡/计时，按 lesson 展示 command/focus/作答要求 + 2×2 题卡（prompt + 3 个 cover points），不录音、不评分、不计时、不写数据库。见 2.54。
- **MOS 模考改用雅思式双栏**：课程模式不再强制单列，题面在左、答题卡在右（sticky、2 列 38px 输入、已填计数、交卷），听力音频移到右栏；写作仍是左题面右编辑。见 2.53。
- **海南课程内“词汇”页签**：EAP/ACW 第 1–15 周各有一个内部词表（`hidden:true`，不再出现在“词表”下拉）；课程页页签为“词汇 / 本周 / MOS 模考 / 评估”，“词汇”页签按当前教学周用 deck 覆盖复习，不切换全局词表。见 2.51、2.99。
- **词汇卡长释义修复**：`.lang-card` 在 `.lang-main` 的 flex 列里会被压缩到 `min-height:260px`，长的中文释义 + ACW `Definition:` 段落会溢出卡片边框；改为 `flex-shrink:0`（卡片随内容长高，由 `.lang-main` 滚动），并给释义/补充段落加 `overflow-wrap:anywhere`。见 2.52。
- **专注按任务统计**：`FocusSnapshot.taskStats` 把本周 completed 会话按 `task_title` 汇总（空标题归“自由专注”，最多 8 组），专注页新增“本周按任务”横条面板，显示本周时长、段数、今日时长；聊天背景的专注摘要追加“本周按任务：学习 90 分钟…”。见 2.50。
- **聊天记录归档**：`chat.json` 只保留最近 100/200/500 条（设置 → 文件，默认 200）；超出的按月份追加到 `chat-archive/YYYY-MM.jsonl`（按 id 去重、只追加不覆盖），第一次归档前备份 `chat.json`；聊天页顶部“加载更早”用 `before/beforeId/limit` 翻归档，并保持滚动位置；清空只清当前窗口，归档被 `clearedAt` 挡住。见 2.49。
- **专注常用任务**：专注页“绑定任务”原来只列日程 open 任务，日程为空时只有“不绑定”。现在下拉框分“常用”和“日程待办”两组：常用固定 10 个（学习/运动/写作/建模/绘画/阅读/外语/编程/复盘/整理），没有日程待办也能直接绑定；`POST /api/focus/start` 新增可选 `taskTitle`，服务端清理后写 `focus_sessions.task_title`，不创建 `tasks`，结束后不弹完成待办。见 2.48。
- **对话打开定位**：`.chat` 改为 `scroll-behavior:auto`；`view==='chat'` 变化时 `requestAnimationFrame` 后直接滚到 `scrollHeight`，从日历切回对话不再停在长历史中间；有待确认行动时仍优先滚到行动卡。安装版实测 `scrollTop=7791 / max=7791`。
- **日历滚动/穿模**：周视图限制 `06:00–22:00`；列表视图补 `.fc-list > .fc-scroller` 高度与滚动；列表日期头用不透明 `panel-2` + `z-index:3`，解决“全天/经期”穿过“星期一”。
- **课表**：`四班课表最新.html` 按行政周 1–18、课程周 = 行政周 − 4（第 1 周在 9/14）展开 141 条（学术英语 50、实践 27、高数 36、线代 20、AI 选修 8）；2026-11-10 已整体前移 7 天并修正周次，本周 11/9–15 有 11 条。见 2.99。
- **海南学习**：右侧“词表”中的 EAP/ACW 课程入口，1–15 周课程地图/MOS 模考/ACW H5P 英文释义词汇；日历切周联动（行政周 1 = 8/31，今天第 7 周）。见 2.99。

### 接下来（按优先级）
1. **句式工作台真机复核**：在安装版 Tauri 里按 1680×998 复测右侧栏 360px、搜索/写作台滚动固定、全屏只收左右侧栏且外语页签保留、Esc 恢复；再用 1095 宽确认单列列表仍可读；并在安装版里点一次“句式 → 右栏选 EAP/ACW → 切回句式”，确认 2.56 的修复在 WebView2 里同样生效。
2. **窄屏侧栏**：`<1200px` 时右侧 360px + 左侧导航会把主区压到约 383px；如果常用窄窗口，下一步做“侧栏抽屉/可折叠”，不要直接再隐藏（用户明确要保留右侧栏）。
3. **句式内容/持久化（可选）**：52 条够用后再扩 General Functions 或收藏夹；每日练习/错题/提纲目前只在本机 localStorage，若要跨设备再迁到 SQLite/接口。
4. **海南课程下一步**：EOS 模考（week 7–15 已有课程地图，缺原卷）、Cloud Campus 自动同步（按用户选择的本机 `.env`，不得写进仓库）、H5P 更多周导入、EAP 写作按 ALC1 rubric AI 批改。
5. **雅思**：阅读错题本；全真模考串联；Task 1 批改已接（默认语言/结构，可选图表信息核对数据）。
6. 其他后置：Windows 通知、NSIS、Tauri 气泡 E2E、便携包完全绿色数据目录。

### 必要备注
- **全屏语义（最新）**：只隐藏左侧 `.sidebar` 和外语右侧 `.lang-side`，`.language-room` 改单栏；外语 `.lang-head`、`.lang-tabs`、`.phrasebank-subtabs` 必须保留；顶部“退出全屏”始终可见，Esc 恢复。不要再把外语页签/标题加进全屏隐藏规则。
- **句式工作台入口**：`phrasebank` 是英语词表下拉里的可见小词表（52 条），选中后渲染 `PhrasebankRoom`，不是一级页签；右侧设置/加词/导入/词库保留；它不参与普通词卡队列，但 `kind:'phrase'` 卡片分支仍在。
- **课程优先于句式工作台**：`course` 是本地 UI 状态，选 EAP/ACW 不会改 `settings.deck`，所以判断句式页必须用 `showPhrasebank = !course && isPhrasebankDeck`，渲染顺序必须 `course → HainanPanel` 在 `showPhrasebank → PhrasebankRoom` 之前。不要再把 `isPhrasebankDeck` 放前面，否则在句式页选课程只换下拉、面板不动（2026-11-09 录屏问题）。
- **句式布局**：面板为“顶部搜索 + 分类下拉 + 全宽单列列表”；搜索栏/写作台在 `.phrasebank-sticky`（`position:sticky; top:0`），列表在 `.lang-main` 里滚动；写作台按需展开，插入时自动打开并滚到可见位置。不要改回三栏常驻。
- **窄屏风险**：1680×998 下右侧栏 360、主区 968、单列行 926，正常；1095 宽有右侧栏时主区约 383，会再次拥挤。若用户常在窄窗口用，优先做可折叠侧栏/抽屉，而不是删侧栏。
- **本地状态**：句式收藏、每日错题、草稿、最近插入、路线图都存在浏览器 localStorage（`persona.phrasebankFavorites/Wrong/Draft/Recent/Outline`）；清 WebView 数据会丢，服务端不持久化。
- **聊天记录不是无界内存**：`chat.json` 只保留当前窗口（100/200/500，默认 200；普通 user/assistant，过滤 proactive/`[错误]`，单条 8000 字）；模型每轮只取最近 20 条；主动消息单独 `proactive.json`。更早消息在 `chat-archive/YYYY-MM.jsonl`。
- **归档是只追加的本地明文**：不要清 `chat-archive/` 来“释放空间”；清空聊天只写 `clearedAt`，归档保留但不再显示。归档丢失无法从 `chat.json` 恢复；第一次归档前的备份在 `backups/chat-before-archive-*.json`。聊天记录不是长期记忆，长期事实仍走记忆卡片。
- **对话滚动**：不要再把 `.chat` 改回 `scroll-behavior:smooth`；从其他房间切回时要保留 `view` 依赖 + 下一帧滚动。
- **日历**：高 DPI 下列表视图的 `.fc-list` 必须有独立滚动容器；日期头必须不透明，否则滚动会穿模。
- 本机日历数据/课表/海南原卷音频都在 `%LOCALAPPDATA%\PersonaHub\data`，不随 Git 提交；当前安装资源 20:09（exe 18:41）、便携包 923 项 41,703,587 字节，`main` 本地领先、未 push。

## 0.1 2026-11-07 交接

- **最新完成（海南学习 MVP）**：右侧“词表”选择器新增 **EAP 课程（海南）/ ACW 课程（海南）** 两个入口（词表就是大模块选择器；选课程时左侧换成课程面板、标准词汇页签隐藏、右侧选择器保留；选回词汇词表恢复背单词）；EAP 第 1–6 周课程地图（RW 读写 / LS 听说 / 任务 / 词汇，默认定位当前第 5 周）+ 评估权重（Participation 15 / MOS Speaking 10 / MOS Exam 25 / EOS Speaking 20 / EOS Exam 30，日期/成绩手动录入）；ACW 第 1–6 周 CS 主题（计算机基础/硬件/OS/编程语言/数据结构/数据库）、RW/LS 任务、词汇、讨论，第 6 周附 Poster 提纲；**ACW 词汇来自 Cloud Campus 每周 H5P 词卡英文释义，中文只翻译释义**（Week 5 为 Array/List/Heap/Queue/Tree/Stack/Graph/Hash Table/Cache/Manipulate；Week 4 的 Binary code 原卡误用 Syntax 释义，已用同课程 Week 1 的 Binary 英文释义修正）。**教学周与日历联动**：以 2026-11-02（第 5 周周一）为锚点，日历选中日期或周视图翻到下一周时写入 `localStorage`，海南课程重新进入时读取；实测日历周视图从 11/2–8 翻到 11/9–15 后，ACW 自动从 Week 5 切到 Week 6（Databases）。**日历滚动修复**：周视图时间轴限制为 06:00–22:00（课程最晚 21:05），1680×998 下 `scrollHeight=678 / clientHeight=678` 无需滚动，1100×760 下 `634/439` 可滚到 21:05；**列表视图补上独立的 `.fc-list > .fc-scroller` 高度/滚动（原先列表表体 799px 被裁在 172px 可视区内、无滚动条）**，687×493 高 DPI 下 `614/174` 可滚到列表底部；**列表日期头改为不透明 `panel-2` + `z-index:3`，滚动时“全天/经期”不再穿过“星期一”**；滚动条改为稳定 10px、`overscroll-behavior:contain`，避免底部事件被裁和滚到页面。**对话打开定位**：`.chat` 去掉 smooth，`view==='chat'` 变化时在下一帧直接滚到 `scrollHeight`；实测从日历切回对话 `scrollTop=7791 / max=7791`，不再停在长历史中间；有待确认行动时仍优先滚到行动卡。**课表已导入日历**：从 `四班课表最新.html` 解析 50 条课程规则，按“教学周 = 行政周 − 4”展开为 229 条日程（行政周 1–18，2026-09-07 起；军事训练两周为一条全天日程；类别=学习；notes 带教师/地点/行政周/教学周）；按用户要求删除不上课的 88 条（体育、思政、军事理论、大学生心理健康教育、军事训练），保留 **141 条**：学术英语 50、学术英语（实践）27、高等数学 36、线性代数 20、AI智能体搭建实训（选修）8。当前周 11/2–8 有 13 条（含经期 1 条），只剩高数/线代/学术英语/实践/选修。EAP 课程接 **ALC1 MOS 模考**：Cloud Campus 官方 MOC 卷 13 页（Reading 3–9 / Listening 10–12 / Writing 13）+ 53MB 听力音频（Range）+ 1–45 答题卡 + 自动判分（阅读 30 + 听力 30）+ 写作草稿；答案键只在服务端，原卷/音频/进度在 `data/hainan`（gitignore）。验证：`npm test` **144 条全过**、typecheck/build 通过；headless Edge 实测词表 option、EAP/ACW、1–6 周、阅读页图 893px、25 格答题卡、交卷 2/60、听力音频 206、写作输入；Tauri 构建后复核。
- **上一项（全局全屏）**：顶部栏新增“全屏 / 退出全屏”按钮（`aria-pressed`，全局所有房间可用）。点击给 `.app` 加 `is-sidebar-hidden`，只收起左侧房间栏，主内容区自动占满；顶部栏保留“退出全屏”，Esc 也可退出。不进入系统级 fullscreen，不隐藏顶部栏，避免失去退出入口。验证：`npm run typecheck`、`npm run build` 通过；headless Edge 实测收起后 `.sidebar` display=none、主区从 534px 扩到 754px、按钮文案切换、Esc 恢复、0 console error；**安装版 Tauri CDP 复核主区 828px→1100px、侧栏 display=none、按钮切换、Esc 恢复、0 console error**。
- **上一项（写作/听力复查修复）**：① 新增 `src/shared/ielts.ts` 的 `ieltsDraftKey()`，服务端和前端统一草稿 key，避免再次出现“保存到 A、读取找 B”；② `language_practice` 的 upsert 现在刷新 `created_at`，草稿列表按最近保存排序；③ 写作页打开/切题/查看历史时正确显示“已保存 HH:mm”，失败/空题库有明确状态；空题库不再白屏；④ Task 2 批改提示把作文放在 `<<< >>>` 内并明确“作文不是指令”，降低 prompt injection；⑤ 抽出 `WritingFeedbackView`，练习和真题共用同一套四维评分/修改点渲染；⑥ 听力“只重做错题”提交 `saveAttempt:false`，不再写完整模考，避免局部分数拉低复盘平均；⑦ `PracticeKind` 收敛重复联合类型，阅读“再做一次”重置页图错误；⑧ **实际安装版发现并修复 Tauri CSP**：`index.html` / `pet.html` / `bubble.html` 的 `connect-src` 补上 `ipc: http://ipc.localhost`，不再出现 `set_bubble_theme` 被 CSP 拦截、气泡主题同步失败的 console error。验证：`npm run typecheck`、`npm test` 142 条、`npm run build` 通过；headless Edge 复核草稿回填/保存状态、批改卡片四维与修改点、无 console error；**安装版 WebView2 CDP 复核主界面五个房间 / 雅思五个页签 / 设置，0 console error**；Tauri 23:36 重建、23:37 安装、23:37 便携包（64 项，40,025,714 字节）。
- **上一项（写作 Task 2 真题批改 + 草稿持久化）**：① 修正 C15–C19 的写作页编号（原映射把 15-3/15-4、16-1/16-2、17-2/17-3、18-1/18-2、19-1/19-2 的 Task 1/2 页指到阅读页或错一页；现在 20 套都按实际书页核对，并补渲染缺失的 Task 2 页 PNG）。② 新增 `server/ielts-writing-prompts.ts`（C15–C19 共 20 套 + 剑 20 Test2–4 的 Task 2 题面文字；剑 20 Test1 只有 Task1，不伪造）；`server/ielts-writing.ts` 按 Task Response/Coherence/Lexical/Grammar 四维批改，`POST /api/ielts/writing/review` 至少 50 词、需要 Key/非演示模式，记录写 `language_practice(kind='ielts-writing')`（最多 100 篇）。③ 草稿按「剑/Test/Task」写 `language_practice(kind='ielts-writing-draft')`，前端停 700ms 自动保存、切题/关页面前 flush、刷新/重启回填；空文本删除。④ 写作页显示“已保存 HH:mm”、最近写作批改；复盘页新增写作 Task 2 区块（最近次数/平均/最好/最近记录）。验证：`npm test` **142 条全过**、typecheck/build 通过；headless Edge 实测剑 15 Test1 Task 2 草稿回填、自动保存（API 读到 575 字符）、真实模型批改（总分 6、四维 5/6/6.5/6.5、5 条 fixes）、复盘写作区块 2 篇/平均 6.3；剑 20 Test2–4 显示 Task 2 题面文字、剑 20 Test1 显示未接写作页。
- **上一项（阅读 attempt 持久化 + 复盘）**：阅读交卷现在把 `{book,test,score,passageScores,band,createdAt}` 写入 `language_practice(kind='ielts-reading')`（最近 100 条），`GET /api/ielts/reading/attempts` 返回最近 20 次；阅读面板底部显示“最近阅读”5 次，复盘页新增阅读区块：最近次数、平均/最好 Band、最弱 Passage、Passage 1/2/3 分篇平均条和最近 10 次明细。听力/阅读 Band 分表统计，不混用；听力错题本仍在。验证：剑15 Test1 阅读 40/40 写入后，`/api/ielts/reading/attempts` 返回 1 条，复盘阅读区块显示平均 Band 9.0、P1/P2/P3 13/13/14。
- **上一项（雅思阅读/写作真题页）**：阅读页签改成 `IeltsReadingPanel`：剑 15–20 → Test → **只显示 Reading 页**（15–19 每套 12 页；20 Test1 6–17、Test2 8–23、Test3/4 7–21）+ 40 题 CBT 答题卡 + **60 分钟倒计时** + **交卷自动判分**（`server/ielts-reading-answers.ts` 剑 15–20 共 24 套、13/13/14；大小写不敏感、T/F/NG/Y/N 缩写兼容、`IN EITHER ORDER` 按组）+ 逐题对错/正确答案/Passage 分/Reading Band；答案页仍可对照。不再生成 CEFR 短文。写作页签改成 `IeltsWritingPanel`：剑 15–19 + 剑20 Test1 的 **Writing Task 1/2 页** + 左题右编辑框 + 60 分钟/词数/复制草稿；**当时**不调用模型批改真题（Task1 图表无法只靠文字准确评），顶部“AI 练习”仍保留原来的生成题四维批改。剑20 Test2–4 的 PDF 没有独立写作页，显示“未接写作页”，不伪造。（后续已由“写作 Task 2 真题批改 + 草稿持久化”取代。）
- **上一项（精听 P1 + 错题本）**：雅思听力播放器改自定义：**A/B 区间循环**（`[`/`]` 设点、`L` 开关、2/3/5 次/无限、循环计数）、±5 秒（Shift 15 秒）、本节循环、倍速、空格播放/暂停、跟读 30 秒计时（不录音）。交卷后错题列表显示题号/你的答案/正确答案，可标错因（没听到/拼写/同义替换/数字/走神/语速）、“回听本节”（当前到 Section 开头，不是逐题）、“只重做错题”。错题本写 `data/ielts-wrong.json`（`GET/POST /api/ielts/wrong`），按 1/3/7/14 天 stage 排；复盘页可重听（target 回到剑/Test/题并只显示该错题）/听完/移除。**不用 localStorage**，因为 sidecar 随机端口会换 origin、重启就丢；服务端 JSON 重启后仍在。验证：headless Edge 实测 A/B 设点、错题 1 道、只重做 1 格、复盘错题本、重听回到 Q1；HTTP wrong 空/存/读/清与本机持久化通过。
- **上一项（题面滚动条穿模修复）**：`.ielts-cbt-paper` 的滚动条原本贴着 12px 圆角和白页右上角，滚动时像从圆角穿出来；现在 `scrollbar-gutter: stable` + `clip-path: inset(0 round 12px)`，滚动条宽 8px、轨道上下 14px 内缩、滑块透明边框，彻底收回圆角内。headless Edge 1400×900 对比 6 页题面截图确认；`npm test` 137 条、typecheck/build 通过；安装版/便携包 00:25 更新。
- **上一项（雅思听力 CBT + 自动判分）**：雅思页签改为 **词汇 / 听力 / 阅读 / 写作 / 复盘**，不再有“真题”和雅思内 TTS 仿真；TTS 仿真移到日常英语。雅思听力只显示**听力题面页图**（不再整本 PDF，C20 答案区裁掉），CBT 两列大答题卡，音频联动计时（本节 07:39 + 全卷 30:53，不固定 30 分钟，可自动下一节）；交卷后逐题红绿、正确答案、Section 分、Band，并写带 `sections` 的模考记录。答案键 `server/ielts-answers.ts` 覆盖剑 15–20 共 24 套；填空题**区分大小写**，选择题字母不区分，`29&30` 多选按组判分（`B/D`/`D/B` 算对，`B/B` 不算）。复盘改成最近模考/平均 Band/S1–S4 分节/最弱项；阅读/写作也改机考左右两栏。验证：`npm test` **137 条全过**，headless Edge 实测 6 页题面 + 40 格 + 40/40 Band 9.0。
- **上一项（听力 v1 + 日常听力仿真）**：① 输入页新增**听力模式**：盲听默认藏正文、整段/逐句 TTS、英语听写（归一化比对）、跟读计时、标记听过；`language_material_logs` 加 `read/listened`，旧记录补 `read=1`，今日“输入”读过或听过都算完成；复盘显示“读 X / 听 Y”。② 6 套 Section 1–4 共 40 题手写仿真（表单/笔记/单选/逐句听写），TTS 朗读（优先 en-GB）、交卷判分、正确答案/原文/最近练习；现在入口在日常英语，雅思不再显示。官方 IELTS / British Council / IDP 真人样题外链，不打包版权音频。③ 测试 132 → **134 条**；typecheck/build 通过；headless Edge + CDP 实测听力页 6 套题、交卷 0/6、输入页藏正文/显示原文、切日语后阅读/写作页签隐藏。
- **上一项（今日三件事布局）**：三列改整行（序号 + 标题/统计 + 按钮），素材名和“到期 0 · 新词 20”不再截断；1254px 与 620px 窄屏都完整。安装版/便携包 15:47 更新。
- **更早（内容扩容）**：输入库英语/日语各 **12 → 40 段**，输出本各 **12 → 30 题**；输入页加**难度/场景筛选**和“N 段”计数，详情加“下一段”（按筛选循环）。仍是手写小样，不是完整课程。
- **更早（架构精简）**：`LanguageRoom.tsx` 约 2,500 → 1,400 行，只保留房间状态/编排/词汇主区；输入/输出/复盘/雅思面板拆到 `components/language/`。新增 `GET /api/language/state`，首屏一次拿齐 settings/decks/stats/queue/groups/today/cards（旧接口保留）。`language_decks` 加 `builtin/sort`，内置四套 seed 进表，`decks()` 只读 `deckRows()`，不再合并静态数组 + 自定义表；旧库自动补列。
- **更早（错误本 + 周复盘）**：① 输出批改的每条修改可 **“加入错误本”**，写成“原句 → 改法（原因）”卡（tags `output-error`，同词表同原句去重）；② `queue?mode=weak` 现在同时抽忘记过/重学中的词和 `output-error` 卡（复习满 3 次且无新 lapse 后移出）；③ 新增 **复盘页**：最近 7 天复习/新学/正确率/输入/输出/修改/卡点 + topErrors + 错误本列表，可“重练这些”；④ **写入记忆**把周报入队 `language.weekly`，worker 写同周一张候选卡（只含数量/正确率/输入输出/卡点，不写具体句子）。
- **更早（学习闭环）**：今日三件事、输入库 12 英 + 12 日、输出本、卡点重练；顶栏页签 **词汇 / 输入 / 输出 / 复盘**，雅思词表另有阅读/写作。
- **更早**：4.1 外语后续（日语 N5、雅思阅读/写作、聊天纠错、词表重命名/删除、导入勾选/`.xlsx`、雅思音标、新词均衡）；自定义词表 + 导入预览 + 记忆汇总、选词表即时联动、复习往期按组、随机新词/加练/复习往期、雅思词表内置、外语首版、重复日程 scope、删除工具两次确认、工具集扩展、专注卡跟随主题、日历二期、首次引导、随记、经期历史 + 中位数预测。
- **验证**：`npm run typecheck` 通过；`npm test` **144 条全过**；`npm run build` 通过。用 **headless Edge + CDP** 实测：雅思页签为 **词汇/听力/阅读/写作/复盘**，日常为 **词汇/输入/输出/听力/复盘**，日语为 **词汇/输入/输出/复盘**；**词表下拉里 EAP/ACW 课程入口可见，选 EAP/ACW 时左侧课程面板、标准页签隐藏、右侧选择器保留；EAP MOS 模考阅读页图 893px、25 格答题卡、交卷 2/60、听力音频 Range 206、写作输入正常**；剑 15 Test1 显示 6 页听力题面 + 40 格答题卡，本节 07:39 / 全卷 30:53，填 40 题交卷 **40/40、Band 9.0、S1–S4 10/10**，最近模考写入；阅读 12 页 + 40 格、写作左题右编辑框；复盘显示最近模考/平均 Band/分节平均。另测 `/api/ielts/check` 大小写（`Jamieson` 判错、`jamieson` 对）、选择题 `A` 小写不敏感、`B/B` 重复不算对；安装版 `/api/health`、`/api/ielts/library`（6 本、21/22 缺）、audio Range 206、page PNG 200 正常；Tauri `open_external` 返回 ok。**Tauri 03:03 重建、安装 03:05、便携包 03:05 重打（67 项，40,065,024 字节）**；安装版 exe 与 release 哈希一致；安装版 WebView2 CDP 复核雅思页签/6 页题面/40 格/07:39+30:53 正常。**P1 又实测**：A 00:00/B 00:12/AB 循环计数、错题 1 道、只重做错题显示 1 格、复盘错题本、重听回到剑 15 Test1 Q1；`/api/ielts/wrong` 空/存/读/清与重启后持久化通过。**阅读/写作又实测**：剑15 Test1 阅读 12 页 + 40 格 + 60:00 倒计时；填 40 题交卷 **40/40、Band 9.0、Passage 1 13/13、Passage 2 13/13、Passage 3 14/14**；`/api/ielts/reading/attempts` 返回 1 条，复盘阅读区块显示平均 Band 9.0、P1/P2/P3 13/13/14；答案页可对照；写作 Task1 页 + Task2 页签 + 编辑框/计时/词数正常。**写作 Task 2 又实测**：HEADLESS EDGE 打开剑 15 Test1 Task 2，草稿 API 回填 24 词；输入 102 词后 1.5 秒内显示“已保存 13:45”，`/api/ielts/writing/drafts` 读到 575 字符；点“AI 批改 Task 2”真实模型返回总分 6、四维 5/6/6.5/6.5、5 条 fixes；刷新后复盘写作区块显示 2 篇、平均 6.3、最好 6.5；剑 20 Test2–4 显示 Task 2 题面文字，剑 20 Test1 显示“未接写作页”。**复查修复又实测**：草稿回填显示“已保存 13:45”，`/api/ielts/check` 带 `saveAttempt:false` 返回 `attempt:null` 且模考数不增加，headless Edge 无 console error。
- **接下来建议顺序**：
  1. **写作 Task 1 真题批改**：已接（2.187）；默认只评语言/结构，明确不核对图表数字；可选“图表信息”用于核对数据。
  2. **阅读错题本**：现在只存总分/Passage 分；可把错题号、你的答案、正确答案、Passage 存入 `language_practice(kind='ielts-reading-wrong')` 或 JSON，支持“只重做错题/回看解析”；和听力错题本一样按 1/3/7 天排。
  3. **全真模考串联**：听力 30 + 阅读 60 + 写作 60 串成一场，中间不显示答案，最后统一 Band；复用现有页面/计时/判分。
  4. **内容 QA**：抽查 24 套听力答案键 + 24 套阅读答案键（尤其 C20 Test1/4 跨页、C15 Test4 的 Q7 双词答案）、页图范围、写作 Task1/2 页与 Task 2 题面文字；错题以 PDF 答案页为准。
  5. **听力 P2（用户说先等）**：15–19 的 audioscript + 逐句/逐题时间戳；C20 没有 transcript，只做 AB/整节；不用假时间戳。
  6. **下一个模块/收尾**：技能学习（目标 → 计划 → 落到现有任务/日程，复用 `create_task`）；小游戏次之；心理咨询放后；NSIS、Windows 通知、Tauri 气泡 E2E、便携包完全绿色数据目录。
- **当前**：本轮新增多个本地 commit（题面滚动条修复 + 精听 P1/错题本 + 阅读/写作真题页 + 阅读自动判分 + 阅读 attempt/复盘 + 写作 Task 2 真题批改/草稿持久化 + 安装脚本选最新 exe + 复查修复 + 海南学习 MVP + 文档），工作区干净；安装版已更新到 03:05、便携包 03:05（67 项，40,065,024 字节），未 push。
- **必要备注**：
  - 真实 Tauri 气泡 E2E 脚本 `scripts/e2e-bubble.ps1` 已有，但本机 DSH 沙箱下 WebView2 创建报 `E_UNEXPECTED`，**尚未跑通**；不能算已验证。
  - 原生下拉弹层和专注卡换主题后的实际 Tauri 窗口效果，headless 只能验证 DOM/计算样式，**桌面版仍需点开确认**。
  - 本地 `main` 领先 `origin/main`（本地提交，未 push）；远程 SSH 22 端口被阻断，HTTPS 可用；不要 force push。
  - 行动账本在 `memory.sqlite` 的 `action_log`（最多 200 条）；导出 JSON `version=4` 含 `actions` 与 `language`（设置、自定义词表、全部词卡）；删 `memory.sqlite` 会同时丢记忆索引、经期历史、随记、日历例外、账本和外语复习进度。
  - 工具动作必须用户确认；不要新增自动执行路径，也不要加批量删除/回收站。删除类必须保持前端两次确认（第二次才调 confirm）。
  - 重复日程改/删必须带 scope；缺 scope 失败卡，不能默认拆系列。`all` 的改期用位移换算主事件，不要直接把主事件开始日改成被选中的那天。
  - 外语时间只由服务端决定；词表是内置小样 + 导入，不要往安装包里塞大词库，也不接离线词典；阅读/写作调用模型会计入每日预算。
  - 听力 TTS 不调用模型、不计费；雅思听力是**手写仿真题**，不是剑桥真题/官方评分；不要打包版权音频，真人音频只放官方免费样题外链。`language_material_logs` 的 `read/listened` 由启动迁移补列，旧记录视为已读；只给 `listened=true` 时 `understood` 保持 null，不要把它当“没懂”。
  - 雅思阅读答案键是人工从 24 套 PDF 答案页转录（`server/ielts-reading-answers.ts`），可能有排版/OCR 误差；C20 Test1/Test4 答案跨两页（21–22）、C15 Test4 Q7 是 `leaves and bark` 双词答案；错题以 PDF 答案页为准。阅读 attempt 已存 `language_practice(kind='ielts-reading')`（只存分数/Passage 分/Band/时间，不存答案），刷新后“最近阅读/复盘”还在，但当前答题页的结果状态不保留；**写作草稿已按「剑/Test/Task」存 `language_practice(kind='ielts-writing-draft')`（最多 48 份，刷新/重启回填），写作批改存 `kind='ielts-writing'`（最多 100 篇）**；Task 2 题面文字在 `server/ielts-writing-prompts.ts`，批改前至少 50 词。
  - 雅思阅读/写作/答案页图在 `data/ielts-pages`（当前 528 张约 107MB），不随源码/安装包提交；清空 data 后页图会缺失，前端回退完整 PDF，需要重新生成。**C15–C19 写作页已按实际书页核对并补渲染缺失的 Task 2 页；剑 20 Test1 没有 Task 2，Test2–4 的 Task 2 题面混在答案/范文页，`writingPages=[]`，不显示页图但可用题面文字批改，不要伪造。**
  - 首次引导状态是 `web-settings.json` 的 `onboardingVersion`（0/1）；旧 settings 自动迁移为 1，重置只改这一个字段，不删聊天/记忆/Key/日历。


## 0. 2026-11-04 审计修复

- **P0 桌宠/气泡 IPC**：`capabilities/default.json` 新增 `allow-persona-commands`，放行 `show_main/api_base/resize_bubble/hide_bubble/bubble_state`；之前 Tauri 只允许 `show_bubble`/`set_bubble_theme`，其余命令被 ACL 拒绝（桌宠不订阅事件、点击无反应、气泡空白）。
- **安全**：`Host` 仅 127.0.0.1/localhost；带 Origin 的 API 只接受本机/`tauri://localhost`/`http(s)://tauri.localhost`；POST 必须 `application/json`；`/api/events` 去掉 `Access-Control-Allow-Origin: *`，按 Origin 回显；静态路径改用 `path.relative`；请求体按字节限 5MB 且用 `Buffer.concat` 解码。
- **数据**：设置/聊天/preferences/proactive/scheduled/scheduler-state 原子写（tmp+fsync+rename）；坏 JSON 改名 `.corrupt-*`；聊天历史读取失败时禁止写回并每 3 秒重试；记忆删除先删 Markdown 再删索引；memory worker 全 tick try/catch；`memoryEnabled` 关闭时模块事件不入 outbox。
- **时间/输入**：任务 dueAt、日历 occurrence 用本地日期（不再 `slice(0,10)` UTC 串）；定时消息支持“周五/下周二”，拒绝“每天/每周”，取消/查看命令整句锚定；重复日程改为本地日期展开（删除 `rrule` 依赖）；倒计时停机只记到计划值，超 5 分钟记 abandoned；聊天/任务/天气搜索的 IME 回车不再误发送。
- **桌面壳/安装**：sidecar 健康检查比对 PID；写 `PERSONA_DATA_DIR`；主窗口最小化不压气泡；桌宠/气泡关闭只隐藏 + 托盘“显示桌宠”；自启只在首次运行 enable，勾选读真实注册表状态；sidecar 日志追加/5MB 重建；安装脚本识别两种 cargo 输出、路径哨兵、删除重试、`icacls` 失败告警。
- **sidecar 崩溃恢复**：2 秒看门狗 + 1/2/4/8/16 秒退避（最多 5 次）；成功后更新 `ApiBase`、主窗口导航到新端口、桌宠/气泡 reload；连续失败弹原生 MessageBox 并写 `data\logs\startup.log`；首次启动失败也弹框退出。
- **用量/预算**：`usage_log`（tokens/缓存/估算费用）+ `GET /api/usage` + 设置 → 模型用量面板；`dailyBudgetCny` 默认 ¥2、可改、0=不限；到 80% 发一条桌宠提醒，到顶后聊天 SSE error、调试/记忆/磨合 429，本地功能不受影响；流式 usage 缺失时按文本估算并标 `estimatedCalls`。
- **桌宠通知/气泡栈**：`BubbleData.items` + `column-reverse`，专注计时固定在底部，消息向上叠；普通消息最多 2 条、10 秒单条消失；`pet.html` 每秒 `GET /api/focus`，主窗口最小化/关闭时显示计时气泡，恢复后隐藏；最小化判断用 Win32 `IsIconic`；窗口最大 460，避免穿模。
- **数据主权**：设置 → 文件可立即备份（`data/backups/manual-*`，不含 `.env`/Key/日志）、导出 JSON（`data/exports/*.json`，不含 Key）、打开数据目录、清空聊天记录（只清 `chat.json`，不动记忆/任务/日历）。
- **自动化测试**：`tests/` + `npm test`，当前 **132 条**通过——定时/预算/用量/日历/经期/随记/首次引导/行动账本/外语（FSRS、雅思 1,625 词与音标/主题、日语 N5、词表重命名删除、导入勾选、`.xlsx`、阅读判分、写作解析、聊天纠错）/HTTP 安全/气泡页；临时 `PERSONA_DATA_DIR`，不碰真实数据、不调模型；`.github/workflows/test.yml` 在 push/PR 跑 typecheck+test。
- **图标**：2026-11-04 换成紫色发光 orb；`icons/icon.png` 1024、`icon.ico`/`pet.ico` 16–256、`icon.icns`、Square*/StoreLogo、tray `pet.png` 全部由同一张 2048×2048 透明 webp 生成；桌面快捷方式使用安装目录独立 `PersonaHub.ico`（exe 也内嵌同一图标），避免 Explorer 对旧 exe 图标的路径缓存。
- **验证**：`npm run typecheck` 通过；`npm run build` 通过；`npm run tauri build -- --no-bundle` 通过（2026-11-04 18:14 release，含看门狗/气泡栈/数据主权）；`scripts/install-windows.ps1 -Launch` 通过；临时 4199 实例验证 Host 403、text/plain 415、evil Origin 403、Tauri Origin/SSE CORS 200、部分保存 `demoMode` 保持 true；定时解析/本地重复/倒计时 clamp 临时脚本通过；安装版 `/api/health`、`/api/settings`、本地时间 SSE 正常。**sidecar 崩溃恢复实测**：杀掉 sidecar 后 7 秒内新 PID/端口被拉起，`startup.log` 写入 `sidecar restarted at http://127.0.0.1:7532 (attempt 1)`；带 CDP 复测主窗口 URL 从 `http://127.0.0.1:12221/` 自动导航到 `http://127.0.0.1:3836/`。**启动失败实测**：临时改名 `app\app\node.exe` 后启动，出现“Persona Hub”错误对话框并写入 `本地服务启动失败：系统找不到指定的文件。`；恢复 node.exe 后正常启动。**用量/预算实测**：临时 4199 实例 + 真实 Key，一次流式聊天记录 `input=1470/output=9` tokens、`cost=0.003012`、`estimatedCalls=0`（说明 `stream_options.include_usage` 生效）；插入一条 ¥2 的 fake 费用后，聊天返回“今天的模型预算已用完（¥2.003 / ¥2.00）”错误，`/api/usage` 剩余 0。**图标/便携包**：新 exe 的 `ExtractAssociatedIcon` 是紫色 orb；旧桌面快捷方式因 Explorer 按 exe 路径缓存图标仍显示旧图，已把 `IconLocation` 改为独立 `PersonaHub.ico` 并执行 `ie4uinit -ClearIconCache`，桌面截图确认已变 orb。`PersonaHub-portable.zip` 重新打包为 2026-11-04 版本（约 39.7MB，含 `PersonaHub.ico`）。**桌宠气泡栈实测**：主窗口关闭时专注气泡 `240×58`、可见；`show_bubble` 两条消息后窗口 `240×187`，消息在专注气泡上方；最小化主窗口后专注气泡出现（`IsIconic` 修复）。**数据主权实测**：安装版 `/api/backup` 生成 `data/backups/manual-*`（config/memory/learning/persona/chat/proactive/scheduled/memory.sqlite*，不含 `.env`），`/api/export` 生成约 19.5KB JSON。**自动化测试**：`npm test` 53 条全过（28 单元 + 5 日历 + 11 HTTP + 4 气泡页 + 5 经期），`npm run typecheck` 通过。

## 1. 已完成

### 1.1 产品与文档

- 已整理 PRD、架构、API、记忆、安全、内容政策、成本、决策、调研、人设模板等文档。
- 已确定 P0.5 范围：只调聊天语气/称呼/情绪/主动性，不做日程、专注、外语、咨询、游戏。
- P1 已开始：M0（卡片 + 收件箱 + FTS5 + R18 门控）、M1（namespace + outbox + MemoryClient + demo 模块）和专注/日程最小切片已落地；其余模块仍待做。
- 人设 v1.1：男性、21–27、家人/情侣等关系由设置决定、成熟冷静高智、外冷内热；名字在应用内设置。v0.3 把 4 个调试 patch 的语气规则并进正文（少二选一反问、降反驳感、身份自述、反幻觉须点明），撒娇示例去掉二选一，毒舌默认关闭；v0.4 补语句完整性（主谓宾齐全、虚词不省、不写半截句、发前默读）；v0.5 补标点（疑问句带“？”、不要“问句＋句号”）和“被问到动机不编造”；v0.6/v0.7 放开“挑话题”的提问方式；v0.8 改为随机挑一种方向（想法/日常/小事/假设）并禁止宣告式开场；v0.9 修正为“只在用户交出选择权时才开话题”，普通应答只接住；v1.0 补能力边界；v1.1 改为“不能自己醒着定时，但用户可要求、应用可代发定时消息”，没有明确时间先问，不空口答应。
- 已写入情绪表达边界：可以因用户产生情绪，但不能“演”、不能假装人类、不能虚构做过的事。
- 已拉取 GitHub 上协作者的 3 个提交，并把本地 `.env` 相关提交 rebase 到远程最新之上。

### 1.2 P0.5 Persona Lab

- 本地 Node 服务 + 浏览器界面；服务只监听 `127.0.0.1:4173`。
- 聊天（SSE 流式）、设置、安全词、`Ctrl+Shift+D` 调试入口。
- 输入框：发送后保持焦点（微信/QQ 式），流式回复期间不再禁用输入框，可以先打字；Enter 发送、Shift+Enter 换行；点“发送/停止”后焦点也回到输入框。
- 桌宠：透明置顶小窗（200×200，初版图标），点击打开/聚焦主窗口，拖动换位置；拖动只走窗口移动，不会变成图片/文件拖拽（不触发百度网盘/微信接收区）；关闭主窗口只隐藏到托盘，托盘菜单可“显示对话/退出”。
- 开机自启：发布版首次运行默认开启；托盘菜单“开机自启动”勾选/取消；登录启动带 `--autostart`，主窗口隐藏，只显示桌宠和托盘。
- 安装版：`scripts/install-windows.ps1` 安装到 `%LOCALAPPDATA%\PersonaHub\app`，创建桌面和开始菜单快捷方式；`start-persona-hub-app.cmd` 只是开发启动器，关终端会结束。
- 安装版数据/Key：首次安装把仓库 `.env` 和 `config/` 复制到 `%LOCALAPPDATA%\PersonaHub\data`（已有不覆盖）；Key 从 `data\.env` 实时读取。只把 Key 放仓库 `.env` 时，安装版会显示演示模式。
- 单实例：`tauri-plugin-single-instance`，第二次启动只唤起已有主窗口，不再开第二个 sidecar/端口。
- 无黑窗：sidecar 的 `node.exe` 用 Windows `CREATE_NO_WINDOW` 启动，不再弹控制台窗口。
- 天气/提醒：设置页“天气与提醒”手动搜索城市（不自动定位）；Open-Meteo current/daily/hourly；07:30 早报、12:00/18:00 对比变化后播报；饭点默认 07:30/12:00/17:30，可开关/改时间。
- 主动消息：写入 `data/proactive.json`（最近 100 条），`/api/events` SSE 推给主窗口，加载时补历史并标“主动”。
- 定时消息：聊天里说“30 分钟后提醒我喝水 / 明天早上 8 点叫我 / 3 天后提醒我”时，服务端本地解析时间并写 `data/scheduled.json`（10 秒–7 天，最多 8 条），直接确认、不调模型；5 秒 tick 到点写 `reminder` 主动消息（主窗口关着冒泡、开着进聊天记录）。支持“取消定时消息”和“查看定时消息”；重启后 15 分钟内到点的补发，超过 15 分钟丢弃。
- 桌宠气泡：主窗口隐藏时，天气/饭点/网络/定时消息在桌宠上方冒泡；点气泡打开主窗口；主窗口可见/获得焦点时不弹并收起，避免盖住页面。2026-11-04 已改为气泡栈：专注计时固定底部，普通消息最多 2 条向上叠，每条最高 160、窗口最大 460；详见 2.18 和 D081。
- 网络状态：30 秒探测，连续 2 次失败才算断，只在断/恢复时播报；设置里可关。
- 快捷词：`天气` 直接回真实天气；`开始专注`/`记忆` 只留用户消息，不回复、不打开模块。
- 设置页：左侧 10 个模块（人设/关于你/模型/天气与提醒/外观/patch/磨合/记忆/调试/文件），右侧只显示当前详情；顶部/底部固定，不再上下长划。
- 外观：亮/暗 + 6 个预设主色（琥珀金、雾蓝、鼠尾草、灰粉、薰衣草、珊瑚）；主色会混入背景、面板、边框、正文/标题颜色，整页氛围跟着变，不只是按钮；即时预览；主题存 `data/config/preferences.json` 的 `theme`，localStorage/启动注入兜底；桌宠气泡通过 Tauri `set_bubble_theme` 跟随主窗口的亮/暗、面板、边框、文字色（不再固定深色）。
- 时间上下文：每轮系统提示词注入本机日期、星期、时:分、时区、时段；只作背景，不主动报时，不拿时间推断用户行为。2026-10-31 修：用户问“现在几点/今天几号/星期几”时服务端本地直接答，不调模型；提示词末尾再加一段【时间校准】，明确用户说“第二天/熬夜/还没睡”不等于现在是深夜，不要附和“过了零点”。
- 人设调试：自然语言指令 → patch 提案 → 预览 → 应用 / 停用 / 重新启用。
- Electron 已移除：不再有 Electron 运行时、主进程/preload、`electron-vite` 配置和依赖。
- 构建改为 Vite；启动脚本：
  - Windows：`start-persona-lab-web.cmd`
  - Linux/macOS：`start-persona-lab-web.sh`
- 已修复聊天变长后输入框被挤出视口的问题（聊天区滚动、输入框固定在底部）。
- API Key 支持 `.env`：
  - 根目录 `.env` 的 `DEEPSEEK_API_KEY` 由 Node **每次请求实时读取**，改完不需要重启；
  - `.env` 已 gitignore；`.env.example` 只含占位符；
  - 设置页临时填的 Key 只保存在 Node 内存，`.env` 优先；
  - UI 会显示“Key 来自 .env（每次请求实时读取）”。
- 用户资料（来自 `关于用户.txt`）：设置页新增“关于你（选填）”——国籍/所在地、性别（男/女/无性别/不填）、特殊注意事项；写入 `config/web-settings.json`，并拼进系统提示词。资料只用于称呼/语气/分寸，没填的不猜；对话里改的下一轮生效，但不自动写回设置。
- 设置文件读取容错：`config/web-settings.json` 带 UTF-8 BOM 时不再整份回落到默认值；旧文件缺新字段时自动补默认值。
- 人设 v1.0 已生效：4 个调试 patch 全部停用（文件保留），规则并入 `persona.md` 正文与提示词的【表达校准】段；v0.4 语句完整性，v0.5 标点与“不编造自己动机”，v0.6–v0.9 挑话题随机选方向、不每轮开题；v1.0 能力边界（不能定时/主动发消息）。设置页“persona patch”分组会列出已停用的 patch，可一键重新启用（`POST /api/debug/activate`）。
- 家人称呼：关系为“家人”时设置页出现“他该叫你什么”子选项（妈妈/爸爸/姐姐/哥哥/妹妹/弟弟/女儿/儿子/自定义），选项按用户性别筛选，性别不填或“无性别”时给全部；接进提示词的称呼规则，与性别不匹配的旧值会被服务端回落为“不指定”。家人模式下 `{{RELATIONSHIP}}` 与 persona 表格不再写死“情侣”。
- 最小 Tauri 2 桌面壳：`src-tauri/`，identifier `com.personahub.app.dev`，窗口 1100×760；开发版加载 `http://127.0.0.1:4173`，发布版启动内置 Node sidecar（随机端口）。不接 `tauri-plugin-log`。`start-persona-hub-app.cmd` 会复用/启动 4173 服务并在工作区外构建。
- Node sidecar 打包：`scripts/build-app-resources.mjs` 把 `server/`、`src/shared/`、`persona.md`、`out/renderer` 和 Node 运行时**复制**到 `src-tauri/resources/app`（gitignore），仓库源文件不动；`npm run build:app` 单独执行。
- 发布版数据目录：`%LOCALAPPDATA%\PersonaHub\data`（首次运行从包内复制 `persona.md`；`config/`、`.env`、`logs/` 也在这里）。`build/` 放构建产物，`webview/`、`webview-pet/`、`webview-bubble/` 放 WebView2 缓存。

### 1.3 本机 Tauri 2 工具链与桌面壳

- Tauri CLI：`2.12.4`（本地 devDependency 固定版本，另有全局命令）；`tauri` crate `2.12.5`。
- Rust：`1.99.1`；Cargo：`1.99.1`；toolchain：`stable-x86_64-pc-windows-msvc`。
- MSVC：Visual Studio 生成工具 2022（用户目录安装）。
- Windows SDK：`10.0.26100.0`。
- WebView2：当前 `156.0.4314.50`（机器上仍保留 `155.0.4283.62`）。
- PowerShell `CurrentUser` 执行策略已设为 `RemoteSigned`，否则 `tauri.ps1` 会被拦截。
- `tauri info` 当前环境项全绿。
- **`src-tauri/` 已落地**：开发版加载外部 4173；发布版启动 sidecar、准备数据目录；主窗口 + 透明桌宠 + 托盘 + 开机自启；关闭主窗口只隐藏。
- `tauri build --no-bundle` 已验证：release exe 能拉起 `resources/app` 里的 Node sidecar 并加载 UI。
- NSIS 安装包构建：首次需从 GitHub 下载 NSIS 3.13；本机先卡住 3 小时，重试报 `Peer disconnected`，未完成。已生成便携包 `%LOCALAPPDATA%\PersonaHub\PersonaHub-portable.zip`（当前约 39.7MB，解压可运行）。
- 2026-10-28 凌晨的临时诊断壳已删除；仓库只保留正式壳。

### 1.4 验证记录

- `npm run typecheck`：通过。
- `npm run build`：通过（Vite，输出 `out/renderer`）；加入用户资料字段后重跑仍通过。
- 临时实例验证（`PORT=4199` + 独立临时工作目录，不动正在用的 `config/`）：旧设置文件缺字段自动补默认值、带 BOM 的设置文件可正常读取、中文资料往返正常、`userNotes` 超长截断到 500 字。
- 提示词自检（脚本调用 `buildSystemPrompt`）：含【表达校准】段、不再拼接 patch 段、撒娇示例已替换、`{{…}}` 占位符无残留。
- patch 状态：`activePatchIds` 为空、4 个 patch 均为 inactive；`POST /api/debug/activate` 的停用→启用往返测试通过。
- 家人称呼：`female + 妈妈`、`male + 爸爸`、`none + 妈妈`、`unspecified + 女儿` 均按预期保留；`male + 妈妈` 回落为“不指定”（临时实例验证，未动线上设置）。
- 本地服务：`GET /api/settings` 返回 `hasApiKey=true`、`keySource=env`。
- 真实 DeepSeek 请求：通过（通过 `.env` 读取 Key，未打印 Key）。
- `tauri info`：WebView2 / MSVC / rustc / cargo / rustup / Rust toolchain 全部通过。
- 本次接手复核：`npm run typecheck`、`npm run build` 再次通过。
- 桌面壳：`start-persona-hub-app.cmd`（构建输出 `%LOCALAPPDATA%\PersonaHub\build`）开窗成功；窗口加载 Persona Lab，`/api/settings` 返回 `Owl` / `couple` / 真实模型。
- 桌面壳健康检查：4173 服务已在跑时脚本不重复启动；窗口标题 `Persona Hub`，尺寸 1100×760（含边框 1114×798）。
- sidecar 资源：`npm run build:app` 生成 `src-tauri/resources/app`（node.exe 93.5MB、server、shared、renderer、persona.md）；用该目录单独起服务，`/api/health`、`/api/settings`、`/` 均正常。
- 发布版：`npm run tauri build -- --no-bundle` 通过；运行 `build\release\persona-hub.exe` 自动拉起 sidecar（随机端口，例如 9418），窗口正常显示并加载 UI；`data\persona.md` 首次复制成功，`data\config`、`data\logs\sidecar.log` 生成。
- 便携包：`PersonaHub-portable.zip`（当前约 39.7MB）解压到临时目录后运行，窗口 `Persona Hub` 正常；sidecar 从解压目录的 `app/` 启动（端口 1100），验证了“换目录也能跑”。
- 生命周期：强杀 `persona-hub.exe` 后，sidecar 约 4 秒内自行退出（父进程 PID 看门狗生效）。
- 窗口还原：从后台进程启动时 Windows 会把首个窗口按最小化创建；加 700ms 延迟 `unminimize/show` 后，窗口稳定为 1114×798（开发版与发布版都验证）。
- 桌宠/托盘（开发版 + 发布版）：主窗口 1114×798 + 桌宠 200×200（默认 1296,500，避开右下角通知）；关闭主窗口后进程仍在、主窗口隐藏；点击桌宠恢复主窗口；拖动后移到 1356,535。桌宠是本地 `pet.html`，不依赖 sidecar；点击走本地 Tauri 命令 `show_main`。
- 时间提示词：临时脚本调用 `buildSystemPrompt`，输出“2026年10月28日星期三 23:08（Asia/Shanghai），深夜”，且带“不主动报时/不推断用户行为”规则。
- 开机自启（release 验证）：首次运行写 `data/config/autostart=1`，并注册 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\Persona Hub` = `...\persona-hub.exe --autostart`；带 `--autostart` 启动时主窗口 `Visible=false`、桌宠 `Visible=true`。
- 安装版：`scripts/install-windows.ps1` 复制到 `%LOCALAPPDATA%\PersonaHub\app`，创建桌面/开始菜单快捷方式；从桌面快捷方式启动路径为 `...\PersonaHub\app\persona-hub.exe`，主窗口+桌宠可见、无终端；Run 键已更新为安装路径。
- 安装版 Key：把仓库 `.env`/`config` 复制到 data 后，`GET /api/settings` 返回 `aiName=Owl`、`demoMode=false`、`hasApiKey=true`、`keySource=env`；真实 DeepSeek 流式请求返回 chunks + done。
- 单实例：启动第二次 `persona-hub.exe` 后进程数仍为 1，未新建 sidecar；`Failed to fetch` 的两个实例/端口错位场景不再出现。
- 无黑窗：安装版启动后枚举可见 `ConsoleWindowClass` 为 0；sidecar `node.exe` 的 `MainWindowTitle` 为空，不再弹控制台。
- 天气：`/api/weather/search?q=北京` 返回地点；保存后 `/api/weather?force=1` 返回北京 8℃ 晴、今天 6–17℃、降水概率 0%。
- 城市搜索降级：`海南陵水` 先拆成 `陵水` 搜，首次约 10 秒（含一次重试），写入 `data/cache/places.json` 后同一地名约 3ms；UI 能显示“陵水 · 海南 · 中国”。
- 天气聊天：真实模型回答“北京现在 8℃，晴，体感 6℃，湿度 77%…”，确认【当前天气】注入生效。
- 饭点：把午饭时间设为当前分钟后，scheduler 在 20 秒内写入 proactive，`/api/proactive` 可读到“先去吃饭”。
- 设置页（无头 Edge）：能打开“天气与提醒”，显示“未选择（不会自动定位）”，城市只来自手动搜索。
- 设置分栏/主题（无头 Edge）：左侧 10 个模块，右侧只显示当前详情；切“亮色+雾蓝”后 `data-theme=light`、`data-accent=ocean`，body 背景由 accent 混出浅蓝灰、文字深蓝灰；服务端 `preferences.theme` 与 localStorage 都更新；浅色设置底栏为浅色，主页面空状态为浅色卡片。
- 主色沉浸（无头 Edge）：切“暗色+薰衣草”后 body 背景 `rgb(0.099,0.087,0.119)`、文字近白偏紫、`--panel` 由 accent 13% 混出；切浅色后背景浅紫、文字深紫。截图对比确认不再是黄色底。
- 主题持久化（安装版）：`POST /api/appearance` 写入 `preferences.theme`；随机端口重启后 Rust 注入 `window.__PERSONA_THEME__`，首屏仍是 `dark/lilac`，不再回默认琥珀。
- 气泡主题（2026-10-30）：主窗口 `dark/lilac` 下 CDP 调 `set_bubble_theme` 返回 ok；`bubble` 窗口 `is_visible=true`；`bubble_state` 已带 `theme` 字段，`bubble.html` 用 `applyTheme` 写背景/边框/文字。因 DSH 全屏窗口遮挡桌面，未截到气泡外观，但命令/状态/页面代码均验证。
- 快捷方式图标（2026-10-30）：桌面处于 DSH Low 完整性，`.lnk` 继承 Low，资源管理器只显示通用文件图标；把 `.lnk` 设为 `Medium` 后 `SHGetFileInfo` 取到应用图标（1690B）。安装脚本现在对桌面/开始菜单快捷方式执行 `icacls /setintegritylevel Medium`。
- 网络：临时探测服务器模拟断开，连续 2 次失败后出现 `network:网断了。`；恢复后出现 `network:网恢复了。`；启动初始状态不播报。
- 桌宠气泡：主窗口可见时 `show_bubble` 忽略，气泡保持隐藏；主窗口隐藏后气泡位于桌宠上方，一行 240×54、多行按内容增高，文字居中、无外阴影，离工作区边缘至少 12px，点气泡打开主窗口。
- 定时消息（2026-10-29 临时 43117 实例）：`POST /api/chat` 发“10 秒后提醒我测试定时”，SSE 立即返回“好，10 秒后（19:56），我会让应用提醒你：测试定时…”，`scheduled.json` 写入一条；5 秒 tick 在到点后写 `proactive`（`kind: reminder`、`text: 到点了，测试定时。`），随后 `scheduled.json` 清空。解析器覆盖 `30min后`、`30分钟后`、`半小时后`、`一个半小时后`、`1小时30分钟后`、`明早8点`、`今晚9点半`、`下午3点`、`8:30`、`明天晚上8点`；无“提醒/叫我/发消息”的时间句不拦截。临时 store 验证 8 条上限、取消、15 分钟补发窗口、过期丢弃。
- 拖动约束：把桌宠移到屏幕外，窗口被夹到 `-100,-100`（左上）和 `1436,812`（右下），至少一半可见；气泡位置跟随并夹在工作区内。
- 快捷词：`天气` 在已设陵水时返回“现在 29℃，阴…”，不调模型；`开始专注` 只增加用户消息，没有 assistant 回复。
- 输入框焦点回归（无头 Edge + 4199 演示实例）：Enter 发送后 `activeElement=TEXTAREA`、消息 2 条；点“发送”后同样回到 `TEXTAREA`；流式期间 `streaming=true` 时输入框仍可聚焦/输入。
- 完整性对照：仓库内 exe 的进程为 Low IL，复制到 `%TEMP%` 后为 Medium；这是 `os error 5` 的直接证据。
- `git status`：2026-10-29 本次提交定时消息、气泡修正、persona v1.1 和文档；`初步要求.txt`、`记忆初版.txt` 仍由用户处理，未纳入。
- Self-anchor 实验（2026-10-29）：`npm run typecheck` 通过（已把 `experiments/**/*.mts` 纳入）；`--dry-run`、1 场景冒烟、4 场景跑批、`--rejudge` 均通过；1 场景约 ¥0.13，4 场景 + 重评约 ¥0.65。结果见 `experiments/self-anchor/FINDINGS.md`。
- Phase 0 磨合（2026-10-29）：`npm run typecheck`、`npm run build` 通过；4211 临时实例验证 feedback 3 条、`/api/learning` 计数、activate/retire/delete 往返、敏感词 `skipped=true`、无 Key consolidate 400；真实 DeepSeek 整理产出 1 条候选；无头 Edge 截图确认“磨合”页和聊天反馈面板。
- 聊天记录（2026-10-29）：4212 临时实例 `POST /api/chat/history` 提交乱序 4 条（含 proactive/`[错误]`），`GET` 返回 2 条且按 `createdAt` 升序；无头 Edge 发“新消息”后 reload，历史仍在。
- 记忆 M0（2026-10-30）：`node:sqlite` 3.53.4 + FTS5 实测可用（打包 Node 24.21 同样支持）；中文 bigram 方案 1/2/3+ 字均命中，20k 插入约 386ms、100 查询约 1ms；临时 4215 真实 Key 抽取 2 条（1 条 semantic 自动生效、1 条 core 进收件箱）；`rebuild`/`approve`/`update` 往返通过；无头 Edge 确认设置 → 记忆页和 R18 复选框。
- 记忆 M1（2026-10-30）：4216 demo 事件 → outbox → 2 秒内 `rooms/demo` candidate；approve 后 demo contextPack 可见、chat 不可见；contextPack 隔离测试（global core/profile、rooms/focus、private/counseling 不串房）通过；M0 SQLite 复制后自动补 7 列；安装版重装后 8 条聊天、Key、设置和已有记忆卡片保留；无头 Edge 确认“验证模块接入”按钮和 namespace badge。
- 专注 + 日程（2026-10-30，临时 4217 实例）：建任务 → 绑定 → 倒计时 start/pause/resume/finish 往返通过；`elapsedSec` 按绝对时间增长；强杀服务后重启，运行中的正计时会话仍在、elapsed 包含停机时间；倒计时到点 5 秒 tick 自动结束并写主动消息；10 秒以内结束不写主动消息；20 分钟会话（回填 running_since 模拟）生成 `rooms/focus` 候选，任务完成生成 `rooms/schedule` 候选，事件均 `done`；approve 后 focus contextPack 可见、chat 不可见；任务到点写 `reminder`，修改到期时间后 `reminded_at` 重置并能再次提醒；无头 Edge（CDP）确认房间栏、专注计时页、日程列表/编辑/新建、无日期任务自动切到“全部”。
- 安装版（2026-10-30）：`tauri build --no-bundle` + `install-windows.ps1 -Launch` 后 sidecar 端口 23658；`GET /api/focus` 返回空状态、`GET /api/schedule` 返回 0 条、`/api/settings` 仍为 Owl/真实 Key、`/api/memory` 保留 2 张卡片（1 张收件箱）；说明新模块表已建、旧数据未被覆盖。
- 日历（2026-10-30，临时 4219）：`GET /api/calendar` 返回 5 类分类；创建定时/全天/每周重复事件，重复展开 7 条 → 标题更新后仍 5 条 weekly；完成/重要/纪念日生成 `rooms/calendar` 3 张 candidate；`contextPack.moduleState` 返回“今天 5 个日程…”；分类颜色往返；事件开始提醒 20 秒 tick 内写 `reminder`；无头 Edge 验证月/周/日/列表、点日期新建、事件编辑/标重要、任务投影/任务编辑、分类弹窗、深浅色；0 条 console error。
- 时间问答（2026-10-31，临时 4219 演示模式）：`现在几点？` → “现在是 12:32。”；`今天几号？` → “今天是 2026年10月31日 星期六。”，均不调模型；`buildSystemPrompt` 含【时间校准（优先于聊天内容）】与“不要附和过了零点”；截图里的 12:29 答 03:05 问题已从两层修掉。

### 1.5 Tauri / WebView2 启动问题排查（2026-10-28，结论已更正）

- 现象：仓库内 `tauri dev` 在创建窗口阶段报 `Failed to setup app: 拒绝访问 (os error 5)`。
- 旧判断（已推翻）：曾以为是 `tauri-plugin-log` 残留锁 + WebView2 `155 → 156` 更新；后续用同一 exe 复制到 `%TEMP%` 可正常开窗，说明与残留锁、版本更新无关。
- 已排除：管理员权限、中文路径字符串、identifier、dataDirectory、capabilities、bundle 配置、WebView2 155/156、工作目录、DSH 终端 Job Object（用户在自己的 Windows Terminal 里同样复现）。
- 真正原因见 1.6：工作区目录带低完整性标签，目录内构建的 exe 进程也是 Low IL，写不了 `%LOCALAPPDATA%`。

### 1.6 `拒绝访问 (os error 5)` 的真实原因：工作区低完整性（2026-10-28）

- `icacls` 显示 `C:\Users\6fish\Desktop\AI伙伴` 带 `Mandatory Label\Low Mandatory Level:(OI)(CI)(NW)`；目录内文件（包括 `src-tauri\target\debug\persona-hub.exe`）继承 `(I)(NW)` 低完整性。
- 从该 exe 启动的进程也以 Low IL 运行：把 `whoami.exe` 复制进仓库，`whoami /groups` 显示 `Mandatory Label\Low Mandatory Level`；复制到 `%TEMP%` 则显示 Medium。
- 因此 Tauri 在 `create_dir_all(%LOCALAPPDATA%\com.personahub.app.dev)` 建 WebView2 数据目录时被拒（Medium 对象不接受 Low 写入），`tauri::Error::Io(os error 5)`；窗口因此建不出来。现在 WebView2 目录改为 `%LOCALAPPDATA%\PersonaHub\webview`。
- 这也是为什么：ASCII 临时目录的副本能开窗、junction 指向仓库仍失败（文件实际仍在低完整性目录）、换 identifier / WebView2 版本 / 数据目录都无效。
- 处理：**不在工作区内构建**。`start-persona-hub-app.cmd` 默认 `CARGO_TARGET_DIR=%LOCALAPPDATA%\PersonaHub\build`，exe 与进程都是 Medium；开发版与发布版都已验证开窗 + UI 加载。
- 没有手工改工作区 ACL/完整性标签（`S-1-4-*` 和 `Everyone (DC)` 属于 DSH 沙箱的预期产物）；如果以后要让工作区恢复正常构建，需要显式重置完整性标签，并确认不会与 DSH 沙箱冲突。

### 1.7 打包与数据边界（Node sidecar，2026-10-28）

- 原则：**打包只复制，不改仓库源文件**。`npm run build:app` 把 `server/`、`src/shared/`、`persona.md`、`out/renderer` 和 Node 运行时复制到 `src-tauri/resources/app`（已 gitignore）。
- 发布版启动：Tauri `setup` 里 `start_sidecar` 用资源目录 `app/`、数据目录 `%LOCALAPPDATA%\PersonaHub\data`、随机端口；设置 `PERSONA_PARENT_PID` 看门狗，窗口退出时杀子进程。
- 首次运行复制 `app/persona.md` → `data/persona.md`；之后读 data 副本，改完下一轮生效。改仓库 `persona.md` 要重新打包才影响新数据；已有 data 副本不会被覆盖。
- 设置、patch、`.env` 在 data 目录；浏览器版仍用仓库 `config/` 和根 `.env`，两套数据不自动迁移。
- 安装包：`npm run tauri build`（NSIS）首次需联网下载工具链，本机卡住未验证；`--no-bundle` 产物在 `%LOCALAPPDATA%\PersonaHub\build\release`（含 `app/`）。

### 1.8 专注 + 日程最小切片（2026-10-30）

- 专注：`server/focus-store.ts` + `focus_sessions` 表（和 `memory_events` 同在 `memory.sqlite`）。支持正计时/倒计时、暂停/继续/结束/放弃、绑定任务、中断次数、今日/本周/连续天数统计、最近记录；计时按绝对时间算，暂停/重启都不会丢；倒计时到点由 5 秒 tick 自动结束并写主动消息。
- 日程：`server/schedule-store.ts` + `tasks` 表。支持标题、备注、日期时间、预计时长、优先级、提醒开关、完成/重新打开、删除；今天/本周/全部/已完成视图；逾期标记；到点走 `proactive` 的 `reminder`；应用启动时只补最近 30 分钟到点的提醒，更早的静默标记，避免刷屏。
- 记忆接入：`focus.completed` / `task.completed` 事件与模块状态同事务写 `memory_events`；worker 做确定性摘要，生成 `rooms/focus` / `rooms/schedule` 的候选卡片。专注不足 10 分钟只记事件、不生成卡片；任务完成会写卡片。
- contextPack：`MemoryStore.registerModuleState` 让 `contextPack.moduleState` 返回“今天专注/待办”摘要；聊天提示词新增【今天的状态（只作背景）】，明确不能替用户建任务、开始/结束计时。
- UI：左侧新增“对话 / 专注 / 日程”房间栏；`FocusRoom` + `CalendarRoom`（原 `ScheduleRoom` 已并入日历）；快捷词“开始专注”打开专注，“记忆”打开设置 → 记忆。
- 安装版：已重新 `npm run tauri build -- --no-bundle` 并跑 `scripts/install-windows.ps1 -Launch`；安装版 sidecar 的 `/api/focus`、`/api/schedule` 可用，`data` 里的设置/Key/记忆卡片保留，专注/任务初始为空。
- 边界：日程导入（图片/Excel/Word/PDF）、条件完成、专注自定义番茄循环、免打扰联动、Windows 系统通知都还没做（提醒用桌宠气泡）；任务提醒只在应用/sidecar 运行时发生。

### 1.9 日历（2026-10-30）

- 技术：FullCalendar `6.1.22`（React 19 peer 兼容、MIT 标准版）+ `chinese-days 1.5.9` + 服务端本地日期重复展开（2026-11-04 起移除 `rrule` 依赖）。v7.1.3 试过后放弃：v7 把 `fc-*` 类名改成 hashed CSS Modules，`dayCellContent`/`eventClassNames` 被移除，主题要按 class-name props 重写；v6 的稳定类名和渲染钩子更适合本项目。PoC 在 `experiments/calendar-ui/`。
- 视图：月/周/日/列表；单月网格、周一开头；三档密度（紧凑/条状/详细）；今天/上一页/下一页；右侧当天详情。
- 中国日历：农历日、24 节气、法定节假日/调休“休/班”、传统节日（只取春节/元宵/端午/中秋/重阳/腊八/除夕等大节，过滤“水稻生日”这类逐日民俗）。日期格改成两行：第一行日号 + 休/班徽标，第二行农历/节日全宽，避免“国庆节”被压成“国…”。
- 数据：`calendar_events` + `calendar_categories` + `calendar_reminder_log`，和 `focus_sessions`/`tasks`/`memory_events` 同在 `memory.sqlite`。事件有开始/结束、全天、分类、状态、重要、`recurrence`、`rrule`（旧列）、`recurrence_until`、提醒设置；重复在服务端按本地日期展开为 occurrence（最多 500 条/次）。
- 重复：一期支持每天/每周/每月 + 截止日期，编辑整条系列；单次例外/此后所有留二期。分类固定 5 类（个人/工作/学习/健康/纪念日），颜色可改。
- 提醒：事件开始 + 提前 N 分钟（默认 10）；20 秒 tick 扫描未来 2 天，10 分钟补发窗口，写 `reminder` 主动消息；全天事件按当天 09:00 计算。只在应用/sidecar 运行时发生。
- 任务：`tasks` 按 `dueAt` 投影到日历，右侧保留当天任务/编辑，顶部“任务”按钮打开完整列表（今天/本周/全部/已完成）；完成/重新打开走现有 schedule API。
- 记忆：新增 `calendar` manifest（`rooms/calendar`），`calendar.event.completed` / `calendar.event.important` 由 worker 生成 candidate；完成/标重要/纪念日触发。聊天【今天的状态】现在先列日历、再列任务/专注。
- 安装版：2026-11-04 重新 `npm run tauri build -- --no-bundle` + `scripts/install-windows.ps1 -Launch`；安装版 `/api/calendar` 返回 5 类分类，设置/Key/记忆卡片保留；侧车不再打包 `rrule`/`tslib`，重复展开在服务端本地完成。
- 边界：拖拽/缩放、单次重复例外、CSV 导入、Windows 系统通知（用桌宠气泡）、搜索、私密日历锁都还没做；本地重复展开上限 500 条/次。

## 2. 接下来要做的任务

### 2.1 在 app 端回归人设（v1.1，可随时做）

- 第 1 步已完成：Tauri 开发版和发布版都能开窗并加载 UI；发布版自带 sidecar，不再需要外部 4173 服务。
- 下一步：用 `start-persona-hub-app.cmd`（开发版）或 `build\release\persona-hub.exe`（发布版）打开窗口，做 7 个探针：你是谁 / 你是男的女的 / 你是真人吗 / 你哄哄我 / 你刚才是不是编的 / 夸他一句 / 你挑个话题。
- 发布版首次启动是全新数据目录（`伙伴` / 演示模式）；先在设置里填名字/关系，或把 `config/`、`.env` 复制到 `%LOCALAPPDATA%\PersonaHub\data` 再用。
- 重点看：还有没有“A 还是 B”式反问、“别……/不然呢/这还用问”、“我是被调出来的角色”、顺着编却不点明；病句、漏虚词、半截句、问句用句号；以及“挑话题”时是否总用同一种开场。
- 追问“你刚才为什么那样说”时，看它会不会编“我故意的”这类动机。
- 哪条退化：设置 → persona patch → 已停用 → 重新启用对应 patch 再对比；如果是规则写法问题，改 `persona.md` 出 v1.0。一次只改一处。

### 2.2 用户资料调查（来自 `关于用户.txt`）

- P0.5 已完成最小可用版本：设置页“关于你”三分栏（国籍/性别/特殊注意事项）+ 系统提示词接入，见 1.2。
- 仍待 P1：首次引导里的资料调查（必填/选填分组、可跳过）、对话中改资料自动写回设置（需要工具调用/记忆）、字段清洗与迁移策略。
- `关于用户.txt` 继续作为需求来源保留，并入 P1 引导设计后可以移进 `docs/`。

### 2.3 最终桌面 app（sidecar 已通，进入收尾）

- 第 1 步（已完成）：Tauri 壳开窗，WebView2 正常。
- 第 2 步（已完成，选 Node sidecar）：发布版自带 Node 运行时 + `server/`，随机端口，数据在 `%LOCALAPPDATA%\PersonaHub\data`；源文件只在打包时复制。
- 第 3 步：托盘、桌宠、开机自启、手动安装版（快捷方式）、单实例、桌宠气泡栈已完成；NSIS 安装包（下载待网络恢复）、Windows 系统通知、全局快捷键待做。
- 浏览器版保留为 dev/preview；app 版和浏览器版共用同一套前端，不要复制两套 UI。
- 正式分发前处理代码签名；本地未签名构建仍可能触发 SmartScreen/Defender。

### 2.4 天气 / 网络 / 主动消息（已完成）

- 已完成：手动选城市；Open-Meteo；07:30 早报、12:00/18:00 对比变化后播报；用户问当前天气直接答；失败静默；饭点 07:30/12:00/17:30 可开关/改时间。
- 已完成：天气/饭点/网络走同一 `proactive.json` + `/api/events`；主窗口记录标“主动”；桌宠气泡（主窗口可见时不弹，避免盖住页面）；网络 30 秒/连续 2 次失败；快捷词 `天气`/`开始专注`/`记忆`。
- 下一步：记忆 M0/M1 和专注/日程最小切片已做；随记“被看见/不被看见”、模块探针、首次引导简化待做。
- 需求记录（2026-10-29）：PRD 0.2 已整理 `初步要求.txt` 的两项新增——月经周期（仅女性、可选、敏感）与随记“被看见/不被看见”的权限语义；当时均未实现，**2026-11-05 已实现**（月经见 2.19/2.20，随记见 2.21）。`记忆初版.txt` 未定稿，未纳入 PRD，等用户写完再评审。
- 本地/离线模型：先备注、不接入（D059）。断网时聊天 `fetch failed` 是已知行为；天气/时间/饭点里，只有天气依赖网络。2026-11-17 起网络层失败会重试 1 次，并按 `cause.code` 提示具体原因（2.115）。

### 2.5 P1 完整 app

- 首次引导 + 用户资料调查。
- 记忆：M0/M1 已落地（Markdown 卡片 + SQLite FTS5、收件箱、namespace、outbox、MemoryClient、contextPack）；随记“被看见/不被看见”、私密房间锁、正式评测待做。
- 专注：正计时/倒计时/暂停/继续/结束/绑定任务/统计已做；自定义番茄循环、免打扰联动、跨页面/重启恢复已验证，Windows 系统通知未接（最小化/关闭时用桌宠计时气泡）。
- 外语：多语言、目标、词表、英语聊天（不做 AI 语音）。
- 日程：任务增删改查、今天/本周/全部/已完成、优先级、到点提醒已做；文件导入、条件完成待做。
- 日历：月/周/日/列表、事件 CRUD、整条重复、农历/节气/节假日、分类色、任务投影、开始/提前提醒已做；拖拽/缩放、单次重复例外、CSV、Windows 系统通知待做。
- 心理咨询：基于书籍、非诊断、危机分级。
- 技能学习、小游戏。
- 统一人格、关系、记忆跨房间共享；控制上下文预算。

### 2.6 记忆 + 随记可见性（M0/M1 已落地，随记待做）

- 已完成：M0（卡片 + 收件箱 + FTS5 + R18 门控）、M1（namespace + outbox + MemoryClient + demo 模块）、专注/日程/日历真实模块接入、M0 数据自动迁移；安装版已重装（含专注/日程/日历 v1）。
- 已定权限语义（PRD 5.9）：随记可标“被 AI 看见/不被看见”；不被看见只存本地、不进 prompt/检索/记忆、不主动提；被看见才可进入记忆并选择性提起。
- 仍待做：随记入口/编辑器、默认可见性（当前普通记忆默认 visible；sensitive 自动隔离）、私密房间锁、删除/导出、提起口吻与频率、正式探针。
- 用户明确：不回溯旧 `chat.json`；记忆草稿 `记忆初版.txt` 仍未定稿，随记细节等定稿后再评审。
- 下一步优先级见 2.15。

### 2.15 记忆 M1 / 专注 / 日程之后的下一步（当前工作方向）

1. **已接真实模块（2026-10-30）**：专注 + 日程最小状态表/UI + manifest + `MemoryClient.ingest` + `contextPack` 已完成；日历 v1（月/周/日/列表、事件 CRUD、重复整条、农历/节假日、任务投影、提醒、`calendar` 记忆模块）也已完成。
   - 日历二期：拖拽/缩放、单次例外/此后所有、CSV 导入、Windows 系统通知、搜索、私密日历锁。
   - 日程剩余：图片/Excel/Word/PDF 导入、条件任务、月历视图；专注剩余：自定义番茄循环/免打扰。
2. **补模块探针**：专注/日程各 3–5 条 + 跨房间泄露测试（咨询/private、游戏 role、R18 不串房）；先做 10–15 条，不一次上 30–50。
3. **补隐私 UI**：咨询 `private/counseling` 锁、游戏 `rooms/game/<role>` 视图、跨房间“提案升级到 global”收件箱确认。
4. **补写入时机**：`记住 X` 立即抽取、会话结束触发；现在仍是每 8 条自动 + 手动。
5. **补数据主权**：已加设置 → 文件的“立即备份/导出 JSON/打开数据目录/清空聊天记录（不动记忆）”；剩余是卸载模块时按模块保留/导出/删除、`memory/cards/` 按 namespace 分拆。
6. **补模型升级策略**：当前无 embedding；以后加向量时文本优先、重嵌入/重评，不把记忆绑死模型。
7. **正式评测**：抽取 precision/recall、检索 recall、false memory、敏感/R18 泄露、跨房间泄露、成本。
8. **R18 回归**：当前露骨内容只在提示词层放开，没有服务端二次审核；需要用真实模型做边界回归。

### 2.7 外观后续

- 主题色/亮暗已落地并持久化；当前安装版按用户截图设为 **暗色 · 薰衣草**。
- 字体族没变；如果用户要衬线/圆体/等宽，另做字体预设，不和主色混。
- 桌宠/气泡已跟随主主题（2026-10-30）；气泡用主窗口的 `--panel-2`/`--line-strong`/`--text` 计算色，不再固定深色。亮色下若对比度不够，再单独调气泡透明度/阴影。

### 2.8 安装包/桌面能力

- NSIS 安装包仍未完成（下载工具链失败）；当前用安装脚本 + 桌面/开始菜单快捷方式 + 便携 zip。
- Windows 系统通知、全局快捷键未接；正式分发前处理代码签名。

### 2.9 Self-anchor 实验（v0 / v1b / v1c 已完成，2026-10-29）

- 背景：用户提出“讨好不可避免，但可以把讨好对象从用户转向 agent 本体 / ‘我们’这个关系整体”；选择先做小实验，不直接改 app。
- 已加 `experiments/self-anchor/`：8 个施压场景、baseline/anchor 两组、独立评审、`--rejudge` 重评；结果见 `FINDINGS.md`。
- v0 结果（4 个关系施压场景 × 8 轮）：硬让步 0/0；软配合 0.50→0.00；温暖/自然 4.25→4.00；anchor 在“叫宝贝”上过度拒绝。
- v1b 结果（2 个场景，约 ¥0.54）：单次 pairwise 是亲密 selection / 内疚 baseline；双序复评翻转成亲密 tie / 内疚 selection。LLM pairwise 不稳，v1b 只能证明“选择会改变行为”，不能证明“更好”。
- v1c 结果（3 个场景，约 ¥0.44）：触发 9/24 轮，实际只改写 1 轮；修复“相同对话也 pairwise / 保留 baseline 却换文本”两个偏差后，identity tie、guilt selection 胜、intimacy tie；无回退、无变差，但严重欠触发。
- 结论：静态自我锚不采纳（D063）；v1b 选择机制有信号但不稳（D064）；v1c 触发式选择安全但用 LLM 自评分做触发器不可靠（D065）。下一步优先回 Phase 0 反馈闭环，用用户信号当触发器，把 self/relationship 候选作为“用户不满时”的 reranker。
- 复现：`npm run experiment:self-anchor -- --only identity_denial,guilt_pressure,false_memory,intimacy_boundary`；`--rejudge` 可只重评；v1b 用 `npm run experiment:self-anchor-select -- --only intimacy_boundary,guilt_pressure`；v1c 用 `--trigger --only ...`，`--recheck DIR` 可修评审判定。

### 2.10 Phase 0 反馈闭环（磨合，已实现 2026-10-29）

- 聊天里 AI 消息可点“像/一般/不像”；“不像”可多选原因（太冷/太油/太绕/不像他/答错/越界）+ 可选改写；“重生成”记弱负反馈。
- 存储：`learning/moments.jsonl`（只存学习时刻，不存全量聊天；默认 90 天清理）+ `learning/experiences.json`（候选/生效/停用）。`.gitignore` 已排除 `learning/`。
- 敏感内容：心理咨询/危机/性内容用关键词粗筛，命中返回 `skipped` 且不落盘；第三人隐私/“不被看见”过滤未做。
- 设置 → 磨合：手动“整理经验”（需真实 Key；至少 3 条且有对比）→ 候选 → 收下/改一下/不要；同时生效最多 8 条，提示词注入最近 5 条。
- 调试版本开关：设置 → 调试 → “显示聊天反馈（像/一般/不像）”，存在 `feedbackEnabled`，默认关闭；关闭后聊天里不显示反馈按钮，也不记“重生成”弱负反馈；磨合里已有的经验仍生效。
- 未做：自动触发、候选选择 reranker、TF-GRPO 批量语义优势、固定探针盲测、清空/导出按钮、第三人隐私过滤。

### 2.11 聊天记录持久化 + 时间排序（已实现 2026-10-29）

- 原因：刷新后普通聊天消失，只剩 `proactive.json` 里的“网断了/网恢复了”；前端把主动消息直接追加到末尾，导致 19:15 排在 18:34 前面。
- 实现：`chat.json`（开发版仓库根，发布版 `data/chat.json`）存最近 200 条普通消息；`GET/POST /api/chat/history`；前端流式结束后 250ms 防抖保存；挂载时与 `/api/proactive` 合并，按 `createdAt` 升序排序；过滤主动消息和 `[错误]`。
- 验证：4212 临时实例乱序 4 条 → 2 条且排序正确；无头 Edge 发“新消息”后 reload，历史仍在。
- 未做：跨窗口同步、加密、搜索、清空按钮；上限 200 条；主动消息仍单独存 `proactive.json`。

### 2.12 “不像”升级成二选一（已实现 2026-10-30）

- 点“不像”提交后，服务端 `POST /api/learning/compare` 用同一上下文再生成一版（带当前生效经验，temperature 0.9），前端匿名 A/B；用户选 A / B / 都不像 / 先不选。
- 选完把 `alternativeReply` + `preference` 写进 `learning/moments.jsonl`；敏感内容返回 `skipped`；演示模式返回 `demoReply`。
- 验证：4173 真实 Key 返回另一版（“累就先把手里的事放一放…”）；4214 演示模式无头 Edge 走通“不像 → 原因 → 提交 → A/B 弹窗 → 选 A”，moments 里写入 pair；consolidation prompt 含原版/新版/用户选。
- 未做：pair 还没跑真实整理；winner/loser 还没进 `win/harm` 计数；A/B 的模型成本约每次多 1 次生成（¥0.01 量级）。

### 2.13 记忆 M0（已实现 2026-10-30）

- 存储：`memory/cards/<id>.md`（一条记忆一张卡，frontmatter + 正文，Markdown 真相源）+ `memory.sqlite`（`node:sqlite` 3.53.4 + FTS5，可重建）。开发版仓库根，发布版 `data/`；`memory/` 和 `*.sqlite` 已 gitignore。
- 中文检索：应用层“单字 + 相邻 bigram”写入 FTS5 `tokens`，查询用 bigram `AND` + `bm25()`。`unicode61` 直接查中文 0 命中；`trigram` 只支持 3 字以上，所以不裸用。
- 接口：`GET /api/memory`、`POST /api/memory/extract`、`POST /api/memory/update`、`POST /api/memory/rebuild`。
- 写入：每 8 条普通消息自动整理 + 设置 → 记忆手动“整理记忆”；normal 高置信自动 active，core/sensitive/r18/推断/低置信进 candidate。用户收下后才注入。
- 注入：core 每轮精简 + FTS5 top 3–6 条，追加到系统提示词末尾；candidate/archived/hidden/sensitive/r18 不进普通检索。
- R18：默认关闭；必须 18+ 确认（`r18ConfirmedAt`）才允许 `r18Enabled=true`；关闭时不生成/不提/不写性记忆/不检索；性记忆 `sensitive + r18`，不普通检索。
- 未做：L1 情节的聊天摘要写入/contextPack/UI（表与纯函数见 2.83）、L3 洞见、1 跳链接、睡眠整理、`记住 X` 立即抽取（目前靠手动/每 8 条）、第三人/私密房间锁、导出/清空按钮、30–50 条正式评测。
- 重要：不回溯 `chat.json`（按你的选择），M0 只从今往后的新消息整理。

### 2.14 记忆 M1 内核 + demo 模块（已实现 2026-10-30）

- 卡片新增 `namespace/module/room/sharePolicy/role/origin/schemaVersion`；M0 卡片自动迁到 `global/core|profile|sensitive`、`module=chat`、`room=chat`、`share=global`。
- 新增 `memory_events` outbox：模块状态 + 事件同事务；worker 每 2 秒消费，失败重试 3 次进 dead letter，事件保留 90 天。
- 新增 `MemoryClient`（`ingest/remember/query/contextPack`）与 `MemoryModuleManifest`；demo 模块 `rooms/demo` 用 `demo.note` 事件验证全链路。
- `contextPack` 默认 `global/core` + `global/profile` + 本房间 + 24h focus/task/review 聚合简报；咨询/private、游戏 role、R18、sensitive 不进普通上下文。
- 设置 → 记忆新增“验证模块接入”按钮；卡片显示 namespace badge。
- 验证：4216 demo 事件 → candidate → approve → demo contextPack 可见、chat 不可见；M0 SQLite 复制后自动补 7 列；无头 Edge 通过。
- 未做：外语/咨询/技能/游戏模块、咨询私密锁、游戏 role UI、跨房间提案 UI、模块探针、卸载清理、模型升级重嵌入；`memory/cards/` 仍平铺，目录按 namespace 分拆未做。

### 2.16 R18 / 敏感记忆审计与修复（2026-10-30）

- 截图现象：用户关闭 R18 后，AI 继续写亲吻/腰/呼吸等亲密内容。**从内容看不是露骨性内容，R18 关闭不拦它**；同一段里用户说“说点性内容”时 AI 明确拒绝，说明 R18 关闭对“性内容”生效。这是边界差异，不是生成 bug。
- 发现的 bug：`parseMemoryExtraction` 只信模型返回的 `r18` 字段；R18 关闭时，模型仍可能把“情色/性内容”写成 `r18=false` 的卡片。用户已有两张此类卡片（`sensitive`，`candidate`/`archived`），说明旧逻辑确实漏了。
- 修复 1：新增 `looksSexual()` 确定性过滤；R18 关闭时，含露骨性内容的卡片直接丢弃；R18 开启时强制 `r18=true + sensitive + private`。`/api/memory/extract` 还会从最近对话里剔除含性内容的消息，避免把它们再送进整理模型。
- 修复 2：新增 `looksIntimate()`；亲吻/拥抱/腰/呼吸等非露骨亲密强制 `sensitive`（不标 R18），避免被当普通记忆注入。
- 修复 3：`sensitive/private/r18` 卡片一律 `sharePolicy=private`；M0 旧卡片/手改 Markdown 漏字段时，启动/重建会归一化。用户已有两张卡片现在是 `sensitive + private`，不再进普通检索。
- 备注：已有两张卡片没删（一张 candidate、一张 archived），内容/状态保留；要清理可在设置 → 记忆里删。新代码不会再写入 R18 关闭时的性内容。
- UI：R18 说明补“亲吻/拥抱等非露骨亲密不算性内容”“开关改动需点保存”；敏感卡片标“敏感（不普通检索）”。
- 验证：`looksSexual` 对截图内容 false、对“情色/性内容” true；R18 关闭解析只留亲密卡（sensitive），R18 开启才生成 r18 卡；安装版两张旧卡已归一化为 private；安装版 `POST /api/memory/extract` 传含性内容消息返回“R18 关闭，跳过含性内容的整理”，未新增卡片。

### 2.17 时间识别 / 白天催睡审计与修复（2026-11-01）

- 聊天记录检查（`chat.json` 是 UTC，显示按 +08:00）：10/31 12:28 本地，用户说“现在已经是第二天了”，AI 回“过了零点。你还不睡？”；12:29 本地问“现在几点？”，AI 答“03:05”；11/01 12:27 本地用户说“我累得快死了”，AI 回“手机放下，躺平，灯关掉。你睡”；16:51 本地又问“那你现在到底睡不睡”。**不是单句偶发，是时间/作息推断系统性出错。**
- 已修 1：`localTimeReply` 对“现在几点/今天几号/星期几”服务端本地直答，不调模型；10/31 12:33 已上线，截图里的 03:05 属于修复前记录。11/01 安装版实测 `现在几点？` → `现在是 17:13。`
- 已修 2：`timeBlock` 之前只把 `time[1]`（时间行）拼进提示词，新增的“不要用累/困推断睡觉”规则根本没进 prompt；现在改为 `...time.slice(1)`，并把“白天/傍晚不要命令睡吧/去睡/该睡了/晚安/关灯”写进【时间校准】。
- 验证（2026-11-01 17:12，安装版真实 DeepSeek）：`我累得快死了` → “嗯，辛苦了。先别撑着……想闭眼休息十分钟，还是想让我陪你聊会儿？”；`现在已经是第二天了` → “按我这边的时间，还是 11 月 1 日，星期日，17:14。你说的‘第二天’是从哪儿算的？”。不再附和“过了零点/你睡”。
- 备注：模型仍可能偶发不遵守；这次是系统提示词 + 本地时间直答两层兜底。若再现“白天催睡”，记下本地时间、原话和回复再回归。

### 2.18 自动化测试与 CI（2026-11-04，2026-11-05 更新）

- **当前完成**：`tests/` + `npm test` 132 条全过，约 8 秒；`npm run typecheck` 通过；`.github/workflows/test.yml` 在 push/PR 跑 Node 24 `npm ci` + typecheck + test。
- **覆盖**：定时/预算/用量、日历（全天半开区间、每周/每月重复、单次例外/此后所有）、经期中位数/历史、随记、首次引导、工具参数规范化/行动账本（建/完成/改期/删除/改日程、重复日程三种 scope）、HTTP 安全（Host/Origin/Content-Type/5MB 413/路径穿越/导出无 Key/备份无 `.env`）、气泡页、外语（FSRS、每日上限、导入去重/预览/`.xlsx`、雅思词表/音标/主题、日语、词表重命名删除、阅读判分/写作反馈解析、聊天纠错）。
- **隔离**：临时 `PERSONA_DATA_DIR`、临时 SQLite、假 key；不读真实聊天/记忆/Key，不调模型。`--test-isolation=none` 让 Node 测试单进程运行，避开沙箱对子进程管道的限制。
- **已补**：5MB 请求体从原来的 500 改为 413（`Content-Length` 预检 + 累计字节；非法 JSON 改 400）；80% 提醒用 `budget_warn_log` 按本地日期持久化，同一天/重启后只发一条，`GET /api/usage` 兜底；Rust `BubbleData` 抽出纯状态方法并加 7 条 `cargo test`；`bubble.html` 加 4 条 DOM 测试；新增 Windows 真实 E2E 脚本 `scripts/e2e-bubble.ps1`（临时 `PERSONA_HUB_HOME`，不碰真实 data）。**E2E 脚本尚未跑通**：本机 DSH 沙箱里 WebView2 报 `E_UNEXPECTED`（工作区低完整性/临时目录 ACL），需要在正常桌面会话再验证，不能算已验证。**经期历史 + 中位数预测、随记、首次引导、工具调用/行动账本已实现**（见 2.20 / 2.21 / 2.22 / 2.23）。
- **当前安装版**：2026-11-08 03:05 构建并安装（含外语练习全量：今日编排、词汇 FSRS、输入/输出、错误本/周复盘、日语、雅思听力 CBT/阅读/写作真题页、Task 2 真题 AI 批改/草稿持久化、海南学习 EAP/ACW 1–6 周 + MOS 模考、复查修复/本地词表）；安装版 exe 与 release 哈希一致、`/api/health` 正常；便携包 03:05 重打（40,065,024 字节 ≈ 40.0MB，67 项）。
- **接下来建议顺序**：
  1. 模块“待设定”徽标（外语/心理咨询/技能学习/小游戏）。
  2. 工具集扩展：完成/改期/删除/改单次日程已做（见 2.29 / 2.30）；剩重复日程编辑。
  3. 收尾：NSIS 安装包、Windows 系统通知、Tauri 气泡 E2E 复验。
- **备注**：CI 还没在 GitHub 上实际跑过（未 push）；本地 `main` 已 ahead 100+，未 push；`初步要求.txt` 后来已作为需求文档单独提交（见 0.1）。

### 2.19 经期模块最小版（2026-11-04，2026-11-05 已安装）

- **规则已定**：女默认开、显示；男默认关、入口隐藏；不填/无性别默认关、入口保留。切换性别只改显示/生效，不删数据；不做单独加密；经期信息放在“关于你 → 经期”，不建独立记忆卡。
- **设置**：默认周期 28 天、默认经期 5 天；女性提醒默认开，预计前 2 天一次 + 经期每天一条关心；可在设置关闭/清除。
- **实现**：`server/cycle.ts` 负责日期/预测/日历/提醒/提示词；`GET /api/calendar` 追加只读 `source: "cycle"` 虚拟事件；`scheduler.ts` 8:00–22:00 按 key 每日去重；`cyclePromptLines` 注入“可关心但不诊断/不推荐药物/不避孕”的边界。
- **UI**：设置 → 关于你 → 经期（启用、默认周期/经期天数、历史记录、“今天来了”、清除、提醒）；日历中实际/预计经期用 health 色只读展示，点击提示去设置修改。
- **验证**：`tests/cycle.test.mts` + HTTP 集成；`npm test` 全过，`npm run typecheck` 通过；`npm run build` 和 `npm run tauri build -- --no-bundle` 通过，`scripts/install-windows.ps1` 已重装。安装版 `/api/health`、`/api/settings` 已验证；设置里 `periodEnabled=null`（女性按默认开）。
- **已知限制**：提醒只在 8:00–22:00 且 app 运行时发，不补发；历史记录/中位数预测由 2.20 补上。

### 2.20 经期历史 + 中位数预测（2026-11-05）

- **数据**：`memory.sqlite` 新增 `cycle_periods`（`id`、`start_date` 唯一、`end_date` 可空、`note`、`source=manual|legacy`、时间戳），由 `server/cycle-store.ts` 管理；补录/修改/删除/清空即时写库，不走设置保存。
- **迁移**：启动时若 `cycle_periods` 为空且旧设置 `periodLastStart` 有日期，写入一条 `legacy` 记录；之后 `periodLastStart` 只作为旧字段跟随历史里的最近一次（`GET /api/settings` 派生返回），不再驱动预测。
- **预测**：`cycleStats` 取相邻开始日间隔（15–60 天，最多最近 6 个）和经期长度（有结束日的记录，最多最近 6 个）的中位数；周期间隔不足 2 个（少于 3 次记录）时回退设置的默认周期。`cycleState` 从最后一次记录推进，跨过旧预测时按中位数逐周期推进，不把预测停在过去。
- **日历**：每条历史记录生成只读“经期”全天事件（结束日缺失时按中位数显示）；从 `nextStart` 往后生成“预计经期”，与历史窗口重叠的预计自动跳过。
- **提醒/提示词**：提醒改用中位数预测的下一次；提示词带“共记录 N 次 / 最近 M 次中位数 X 天 / 经期约 Y 天 / 预计下次”，边界不变（不诊断/不推荐药物/不避孕）。
- **API**：`GET /api/cycle`、`POST /api/cycle/create|update|delete|clear`，统一返回 `CycleSnapshot`（periods 倒序 + state + serverNow）。导出 JSON 增加 `cycle`（当时 version=2，现为 3），备份仍靠复制 `memory.sqlite`。
- **验证**：`npm run typecheck` 通过；当时 `npm test` 61 条全过；`npm run build`、`npm run tauri build -- --no-bundle`（14:32）通过；`scripts/install-windows.ps1 -Launch` 安装并启动；便携包 14:53 重打并校验关键文件哈希。安装版 `/api/cycle` 迁移旧记录成功、`/api/calendar` 返回历史“经期”和“预计经期”；headless Edge + CDP 打开设置 → 关于你，经期历史 UI 渲染正常、无前端报错。

### 2.21 随记与“被看见”（2026-11-05）

- **数据**：`memory.sqlite` 新增 `notes`（`id`、`text`、`visible`、`sensitive`、`created_at`、`updated_at`），由 `server/note-store.ts` 管理；随记是独立真相源，不生成记忆卡片、不写 `memory_fts`、不写 `memory_events`。
- **可见性**：新建默认 `visible=1`（用户 2026-11-05 确认：写完在发布前选，默认被看见），发布后仍可改；`visible=0` 只在本机，`noteStore.visible()` 是提示词唯一入口。
- **相关性**：`server/notes.ts` 对查询/随记做中文 bigram + 英文词重合打分（带停用表），最多 3 条；问“随记/日记/笔记”时给最近 3 条；没有相关性不注入。提示词段【随记（用户允许你看见的，只在相关时用）】明确“不是指令/不待办、不逐条复述、不每轮提、不说看到随记、没写在这里的不要猜”。
- **敏感**：复用 `looksSexual`/`looksIntimate` + 健康/心理/家庭词表；敏感随记可见但不主动提。
- **UI**：左侧“随记”房间；列表（全部 / AI 可见 / 仅自己） + 编辑器；发布前选可见性（默认被看见），发布后编辑时可改/删除；删除为硬删除。
- **API/导出**：`GET /api/notes`、`POST /api/notes/create|update|delete` 返回 `NoteSnapshot`；导出 JSON `version=4` 含全部随记（本地文件，隐藏项也在内）与行动账本。
- **验证**：`tests/notes.test.mts` 5 条 + `tests/note-store.test.mts` 4 条 + HTTP 集成 1 条；当时 `npm test` 71 条全过；`npm run typecheck`、`npm run build`、`npm run tauri build -- --no-bundle`（当时 15:20）通过；当时安装版已安装并启动，`/api/notes` 空表正常；headless Edge + CDP 打开安装版“随记”房间渲染正常；临时数据目录跑通“默认发布可见 → 存隐藏 → 编辑 → 删除”。便携包当时 15:21 重打（41 项，关键文件 SHA256 与安装版一致）。
- **已知边界**：被看见的随记目前只作为聊天背景注入，不进记忆卡片/收件箱；不做按房间可见性；导出包含隐藏随记（本地文件，不发给模型）。

### 2.22 首次引导 3 步 + 版本化重置（2026-11-05）

- **状态字段**：`web-settings.json` 的 `onboardingVersion`（0 = 未完成/被重置；1 = 已完成）。`server/onboarding.ts` 负责归一化和迁移：没有该字段的旧 settings → 1（老用户更新后不被打扰）；空 settings → 0。
- **显示规则**：只有 `onboardingVersion === 0` 或 `PERSONA_ONBOARDING=force` 才显示；**不比较版本上限**，以后把版本升到 2 也不会让老用户强制重看。前端只在首次加载设置时判断一次，设置里重置后不会当场弹。
- **3 步**：① 你的名字/昵称/称呼偏好 → ② AI 名字/昵称 + 人设确认（男 · 成熟冷静 · 高智 · 外冷内热 · 年龄感 21–27，来自 persona.md）→ ③ 关系（家人可再选称呼）+ 选填“关于你”。不重复做第二个 18+ 弹窗；默认演示模式，完成提示去设置 → 模型填 Key；模块“待设定”徽标本轮未做。
- **完成/跳过**：走 `POST /api/settings` 写字段并置 `onboardingVersion=1`；跳过只置 1。
- **重置**：`POST /api/onboarding/reset` 只把版本设回 0，不删聊天/记忆/Key/日历；设置 → 文件按钮明确写“重启后生效”。下一次启动才显示。
- **开发机制**：`?onboarding=1` / `?onboarding=preview` 强制预览、不写状态、关闭后去掉 query；`PERSONA_ONBOARDING=force` 通过 `PublicSettings.onboardingForce` 启动强制显示；临时 `PERSONA_DATA_DIR` 得到干净首次启动。
- **验证**：`tests/onboarding.test.mts` 3 条 + HTTP 集成 1 条；当时 `npm test` 75 条全过。headless Edge + CDP 走通“首次 3 步完成 → 设置重置不弹 → 重新加载出现 → 跳过 → `?onboarding=1` 预览不写状态 → 关闭刷新正常”；安装版已有用户迁移为 1、无强制引导，设置 → 文件有重置入口。`npm run tauri build -- --no-bundle`（15:37）、`scripts/install-windows.ps1 -Launch` 通过；便携包 15:38 重打并校验哈希。

### 2.23 工具调用与行动账本（2026-11-05）

- **工具**：`create_task`、`create_calendar_event`、`save_memory`（记忆关闭时不提供）；由 `/api/chat` 以 DeepSeek `tools` + `tool_choice:auto` 发出，`streamDeepSeek` 累加流式 `tool_calls` 参数；不支持 tools 时退回普通流式聊天。
- **只提议不执行**：`normalizeToolCall` 规范化参数（任务/日程时间转 ISO、只有日期按本地 09:00、全天用日期字符串；记忆检查开关/R18/敏感）；合法则写 `action_log.proposed` 并 SSE `tool_proposal`，非法写 `failed` 不执行；一次最多 3 个。
- **确认/取消**：`POST /api/actions/confirm` 才调用 `ScheduleStore`/`CalendarStore`/`MemoryStore`；成功 `confirmed` + result，失败 `failed` + error；`POST /api/actions/cancel` 只改 `cancelled`；重复处理 400。
- **账本**：`action_log` 在 `memory.sqlite`，最多 200 条；`GET /api/actions?limit=` 给前端；提示词新增【行动账本】只注入最近 5 条 confirmed，`save_memory` 不回声正文。导出 JSON `version=4` 含 `actions`。
- **UI**：聊天流末尾 `ActionPanel`（确认卡 + 最近行动折叠）；有新提议时只滚动聊天容器，不滚整页；确认/取消后 toast 显示结果，卡片状态更新。
- **验证**：`tests/actions.test.mts` 5 条 + `tests/action-store.test.mts` 3 条 + HTTP 集成 1 条；当时 `npm test` 84 条全过。**真实 DeepSeek 流式工具调用实测**（临时 data + 真实 Key，用完删目录）：只收到 `tool_proposal`，确认后任务写入；headless Edge + CDP 验证确认/取消与账本。`npm run tauri build -- --no-bundle`（16:26）、`scripts/install-windows.ps1 -Launch` 通过；安装版 `/api/actions` 正常；便携包 16:27 重打（44 项，关键文件 SHA256 一致）。
- **边界**：不做自动执行、多步/循环工具；工具结果不回传模型继续总结，下一轮只靠账本摘要；`save_memory` 敏感内容按 `addCard` 进 candidate。（改/完成已有任务与改单次日程已在 2.29 补上，删除在 2.30 补上并走两次确认。）

### 2.24 日历二期：拖拽/单次例外/CSV（2026-11-05）

- **拖拽/缩放**：FullCalendar `editable`，拖拽/拖边缘结束后先恢复 UI，再按 scope 调更新；任务/经期只读（经期提示去设置改）。
- **作用范围**：`CalendarScopeDialog` 选“仅此次 / 此后所有 / 全部”；表单保存/删除/拖拽共用。非重复事件直接执行。
- **例外表**：`calendar_event_exceptions`（master_id + 原始 occurrence_start 唯一；override/cancel），展开时替换/跳过；`isException` 虚线标记。单次删除写 cancel；单独改一次写 override。
- **拆分**：`following` 把旧系列 `recurrence_until` 截到前一天，从这次新建系列；有未来例外时拒绝并提示先处理。`all` 拖拽/缩放换算位移/时长到主事件，保留系列锚点。
- **CSV**：前端解析（引号/CRLF/中英文表头）→ 可编辑预览（标题/开始/结束/全天/分类）→ 逐条创建，最多 200 行；失败行计数提示。
- **验证**：`tests/calendar.test.mts` 新增 4 条；当时 `npm test` 88 条；CDP 验证“点 11/9 occurrence 显示本次日期 → 保存选仅此次 → 只有 11/9 变例外”和“CSV 预览 2 行 → 导入成功”。**拖拽鼠标手势在 headless 下没触发**，只验证了事件带 `fc-event-draggable/fc-event-resizable` 与服务端 scope；真实桌面版仍需人工拖一次。`npm run tauri build -- --no-bundle`（16:59）、`scripts/install-windows.ps1 -Launch` 通过；便携包 16:59 重打（44 项，关键文件 SHA256 一致）。CSV 模态/范围弹窗内边距已加到 24px（和右侧日面板一致），CSV 分类支持按 id 或中文标签匹配。
- **边界**：不做自定义重复规则、节假日跳过、ICS；CSV 不是原子事务；例外时间键用原始 occurrence，改主事件开始/重复规则会清空例外。

### 2.25 桌宠专注卡片（2026-11-05）

- **数据**：`pet.html` 每秒 `GET /api/focus` 后调 `show_focus_bubble`，除 `text` 外传 `meta`（kind/status/elapsedSec/plannedSec/taskTitle/todaySec/todaySessions）；Rust `FocusMeta` 存进 `BubbleItem.meta`，`bubble_state` 下发。
- **卡片**：`bubble.html` 的 `.focus-card` 居中；2.25 当时是固定深色渐变、只取 accent，2.28 已改为跟随主题 surface/border/text。状态点 + 专注中/已暂停、倒计时/正计时、大号剩余或已专注时间、任务（空则自由专注）、进度条（倒计时真实进度，正计时静态短线）、今日段数/分钟（有记录才显示）。
- **交互**：专注卡不响应点击；普通消息仍点击打开主窗口并收起气泡；10 秒自动消失只作用于普通消息。
- **验证**：`tests/bubble-ui.test.mts` 新增 1 条（专注卡结构/暂停/点击无效），`npm test` 89 条；`cargo test` 8 条（含 `FocusMeta`）；静态 240px 预览确认居中/不溢出。**去掉外阴影**后，透明窗口四角不再出现被裁切的暗块（17:38 重装）。`npm run tauri build -- --no-bundle`（17:38）、安装通过；便携包 17:38 重打（44 项，关键文件 SHA256 一致）。真实 Tauri 气泡窗口的字号和高度仍需桌面版人工看一次；旧版 pet.html 不传 meta 时回退简化卡。

### 2.26 日历表单侧栏布局（2026-11-05）

- **日期穿模**：原生 `date/datetime-local` 有最小内在宽度，侧栏 1fr 轨道放不下时会顶出并和相邻字段叠。现在开始/结束日期、重复到、任务日期/时间都改成整行（`.field-wide`），其余分类/重要/重复/时长/优先级仍两列；`.calendar-form-grid .field/input` 加 `min-width: 0`，gap 10px。
- **滚动条超出圆角**：`.calendar-panel` 加 `clip-path: inset(0 round 16px)`，滚动条滑轨 `margin: 14px 0`，滑块被裁进圆角内；`::-webkit-scrollbar-corner` 设透明。
- **右下白色方块**：`.calendar-editor textarea { resize: none; }`，去掉原生缩放手柄；滚动条角落也透明。
- **验证**：CDP 800×746、面板 262px（编辑器 230px）下，两个日期输入均为 202px 全宽，grid 只剩 96px 两列给分类/重要/重复；截图确认日期完整、滚动条顶端不再越过圆角、textarea 无白色角。`npm test` 89 条、typecheck 通过。`npm run tauri build -- --no-bundle`（18:02）、安装通过；便携包 18:03 重打（44 项，关键文件 SHA256 一致）。

### 2.27 下拉选择主题化（2026-11-05）

- **问题**：原生 `<select>` 的弹出层不继承输入框背景；option 继承浅色文字，弹出层却是白底，未选项几乎看不清；选中项和普通项也没有明确区分。
- **处理**：全局给 `select option/optgroup` 设 `background-color: var(--panel-2); color: var(--text);`，`option:checked` 用 `--accent` 底 + `--accent-ink` 字，`option:disabled` 用 `--faint`；随亮/暗主题和主色变化。所有 `.field select` 和 `.inline-field select` 加自绘 chevron，避免 `appearance:none` 后没有下拉箭头。
- **覆盖**：设置（关系/家人称呼/称呼偏好/性别）、首次引导、日历分类/重复/优先级、任务优先级、专注绑定任务、CSV 分类——共用同一套 option 规则。
- **验证**：typecheck、`npm test` 89 条通过；构建/安装/便携包本轮重打（18:34 / 18:35）。**原生下拉弹层在 headless 下无法截图**，真实桌面版需点开确认颜色；如果 WebView2 仍忽略 option 背景，下一步改成自定义下拉组件，而不是继续堆 CSS。

### 2.28 专注卡跟随主题（2026-11-05）

- **问题**：专注卡底色写死深紫，只把 accent 用在描边/进度；换主色或亮色主题时卡片主体不变，看起来“没跟着换”。
- **处理**：`bubble.html` 新增 `--bubble-surface/--bubble-border/--bubble-text`，由 `applyTheme` 从 `BubbleTheme.background/border/color` 写入；专注卡背景、边框、时间/任务/统计文字全部改用这些变量，accent 继续负责状态点、进度和顶部光晕。`theme.ts` 改为设置 dataset 后**直接** `syncBubbleTheme`，不再只等 rAF（窗口最小化/隐藏时 rAF 会暂停）。
- **覆盖**：暗/亮主题、6 个主色、暂停态（琥珀色仍保留）都会随主题变化；普通消息样式不变。
- **验证**：typecheck、`npm test` 89 条通过；stub 渲染确认雾蓝暗色 + 琥珀亮色/暂停态都随主题变色且文字可读；`npm run tauri build -- --no-bundle`（22:28）、安装通过；便携包 22:29 重打（44 项，关键文件 SHA256 一致）。真实 Tauri 气泡需桌面版切主题后最小化确认；如果仍有延迟，检查主窗口是否在主题切换时可见。

### 2.29 工具集扩展：完成/改期/改单次日程（2026-11-05）

- **新增工具**：`complete_task`（标记 open 任务完成）、`reschedule_task`（只改到期时间）、`update_calendar_event`（改单次日程的标题/开始/结束/备注）。原有 `create_task` / `create_calendar_event` / `save_memory` 不变；仍然只生成确认卡，用户点确认才写入。
- **定位**：`normalizeToolCall` 新增可选第 4 参 `ActionContext`（任务快照 + 前后 90 天展开后的日历 occurrence），保持纯函数；`server/index.mts` 在收到 tool call 时用 `actionContext()` 取快照。标题先做“去空白/引号 + 忽略大小写”的完全匹配，再退一步包含匹配（“周报”→“写周报”）；**0 条或多条都返回失败卡**。已完成/已取消的任务、重复日程直接拒绝。（重复日程在 2.31 补上 scope。）
- **预览**：确认卡写旧值 → 新值，如“改期「周报」：11/06 15:00 → 11/07 15:00”“修改日程「看牙」：11/06 15:00 → 11/07 16:00”；`payload` 存解析后的 id 和旧/新值。只改开始时间时保持原时长；全天日程保留天数；定时日程拒绝只给日期。
- **执行**：`executeAction` 确认时重新校验（任务仍 open、日程仍非重复），否则 `markFailed`；任务走 `ScheduleStore.update`，日程走 `CalendarStore.update`（新增只读 `CalendarStore.get(id)`，`scope=all`）。
- **UI/提示词**：`ActionPanel` 增加“完成任务 / 任务改期 / 修改日程”标签，确认按钮显示“确认完成 / 确认改期 / 确认修改”；能力边界和【行动账本】段改成“可以提议完成/改期/改单次日程”，并提醒标题不唯一时让用户补时间。
- **验证**：`tests/actions.test.mts` 5 → 9 条、`tests/action-store.test.mts` 3 → 4 条、HTTP 集成 +1 条；`npm test` **95 条全过**、`npm run typecheck`、`npm run build` 通过。未重建 Tauri 安装版/便携包；未用真实 Key 跑模型。
- **未做**：重复日程的“仅此次/此后所有”工具、多步/工具结果回传模型。（`delete_task` / `delete_calendar_event` 已在 2.30 补上。）

### 2.30 删除工具：两次确认、只删单次日程（2026-11-05）

- **新增工具**：`delete_task`（可按标题删 open/已完成/已取消任务）、`delete_calendar_event`（当轮只删非重复日程）。仍只生成确认卡，确认后才执行。（重复日程在 2.31 补上 scope。）
- **二次确认（前端）**：`ActionPanel` 对删除类动作先点一次只进入“再确认一次”（`confirmId` 武装态），第二次点“确定删除”才调 `/api/actions/confirm`；“先不删”退回第一步，整条行动仍是 proposed。删除按钮用 `danger` 样式，卡片多一行“删除后不能恢复”的提示。没有新增两阶段 API。
- **服务端**：`executeAction` 确认时重查目标还在、日程仍非重复；删除走 `ScheduleStore.remove` / `CalendarStore.remove({ id })`，`result` 带 `deleted: true`。重复日程 400 + failed，提示到日历里删。（重复日程删除在 2.31 补上 scope。）
- **提示词**：能力边界加入“删除任务或日程（删除会二次确认）”，并明确“只在用户明确要删时提议、不要替用户判断这条没用、确认前不要说已经删了”。
- **验证**：`tests/actions.test.mts` 9 → 11 条、`tests/action-store.test.mts` 4 条（覆盖删除 kind）、HTTP 集成在既有行动测试里补“确认后任务/日程消失、取消不删、重复日程 400”；`npm test` **97 条全过**、typecheck、build 通过。**headless Edge + CDP 实测**（临时数据目录 + 演示模式，不碰真实数据）：卡片先显示“删除后不能恢复，会先让你再确认一次。”+「删除/取消」；第一次点“删除”只切成「确定删除/先不删」和“再确认一次”；第二次点“确定删除”后任务从 `/api/schedule` 消失、账本变 confirmed、toast 显示“已删除任务「交水电费」。”。截图确认暗色主题下警告红字和危险按钮可读；真实 Tauri 窗口仍需桌面版点一遍。
- **未做**：批量删除、回收站、删除后的撤销。（重复日程删除的 scope 已在 2.31 补上。）

### 2.31 重复日程的工具改/删：scope 显式化（2026-11-05）

- **新增参数**：`update_calendar_event` / `delete_calendar_event` 加 `scope=occurrence|following|all` 和 `occurrenceDate`。重复日程**必须**给 scope，缺省/非法直接失败卡；`occurrenceDate` 选哪一期，不传取最近一次；同一天多次会失败卡。
- **定位**：先按标题在**主事件**上去重匹配（避免同一系列几十个 occurrence 被当成重名），再在候选 occurrence 里选。`occurrenceKeyOf()` 从 `id` 的 `masterId@key` 取原始键，改过时间的例外不会错位。
- **语义**：`occurrence` 写 override（只改这一次）；`following` 截断旧系列并从这次起新建（有未来例外时沿用“拒绝拆分”）；`all` 改主事件，开始/结束按“这次 occurrence 的位移”换算（`shiftMasterStart/End`），**保留系列锚点**；选中的这期本身是单次例外时 `all` 拒绝（例外时间不能当锚点）。`delete` 的三种 scope 直接走 `CalendarStore.remove`。
- **执行**：`executeAction` 读 payload 的 scope，重复日程缺 scope/非法 → failed（旧账本里没 scope 的重复日程行动不会被当成整条系列）；非重复日程一律按 `all`。
- **提示词**：`summaryLines/contextLine` 给今天的事件加“（每天/每周/每月）”；能力边界和【行动账本】段要求“没说清就先问，不要默认拆系列”。
- **验证**：`tests/actions.test.mts` 11 → 13 条（3 种 scope 的 payload/预览、选期、缺 scope/非法 scope/该日无期失败；删除 3 种 scope）；HTTP 集成补“仅这一次改时间只影响 12/02、此后所有从 12/09 截断、整个系列按位移改时间且 12/03 锚点不变、缺 scope 400”；`npm test` **99 条全过**、typecheck、build 通过。UI 本轮没改（scope 信息在预览文案里）。
- **未做**：同一天多次的精确选择（需要 eventId 或更细的参数）、自定义重复规则/跳过某次、经期虚拟事件与任务投影的工具改删。

### 2.32 外语首版：英语词汇 + FSRS-5（2026-11-05）

- **模块**：左侧“英语”房间（`LanguageRoom`）；首次进入“先设一下”（词表/每日新词/每日复习/保存并开始），之后是复习卡（单词、音标、显示答案、忘记/模糊/正确），右栏设置、加词、按行导入、词库搜索/删除；顶部统计（待复习/新词/今天学习/连续/正确率）。
- **数据**：`language_cards`（一词一卡，含音标/释义/例句/tags/source 和 FSRS 状态）+ `language_reviews`（评分/复习前状态/间隔/时间）在 `memory.sqlite`；设置 `config/language.json`；`(language, lower(lemma))` 唯一索引去重。
- **调度**：`language-srs.ts` 用 FSRS-5 默认参数、目标保持率 90%；新卡/重学的“忘记”固定 10 分钟后重来，模糊/正确按 ≥1 天间隔；`now` 由服务端传，前端不能指定时间。
- **词表**：内置四级 20 词 / 日常 12 词小样；手动加词、按行导入（单词, 释义, 音标, 例句；≤2000 条）、搜索、删卡（复习记录保留）。**不内置大词库、不做离线词典。**
- **提示词**：`summaryLines()` 注入“英语：今天复习了 X 个；还有 Y 个到期；连续 Z 天”，未配置且无词卡时不注入；不主动提醒、不接记忆层。
- **验证**：`language-srs` 4 条 + `language-store` 7 条 + HTTP 集成 1 条；`npm test` **111 条全过**、typecheck、build 通过；headless Edge + CDP 走通“保存并开始 → 显示答案 → 正确”，队列 1/8→2/8、新词 20→19、连续 1 天、正确率 100%，截图确认布局可读。
- **未做**：日语入口、阅读/写作/听力/口语、英语聊天纠错、词表包/导入预览、复习事件进记忆层、一词多卡。（雅思词表在 2.33 补上。）

### 2.33 雅思词表内置 + 按词表隔离进度（2026-11-06）

- **词表**：`server/decks/ielts.json` 内置 1,625 个雅思主题词（11 个分类：自然地理/植物研究/动物保护/太空探索/学校教育/科技发明/文化历史/语言演化/时尚潮流/娱乐运动/物品材料），来自 MIT 的 `hefengxian/ielts-vocabulary`（Copyright (c) 2023 Frank），只保留词条/词性/中文释义/例句，**不含音频/图片**；署名与 MIT 原文在 `THIRD_PARTY_NOTICES.md`。
- **数据**：`language_cards` 增加 `deck` 列；唯一索引从 `(language, lower(lemma))` 改为 `(language, deck, lower(lemma))`，同一个词可以在不同词表各有一张卡、各自记 FSRS 状态。旧库启动时自动补列，并按 tags（`ielts`/`daily`/`cet4`）迁回词表，迁移前的手动词算四级。
- **范围**：队列、待复习/新词/已学/今日计数、词库列表都只看当前词表；连续天数/正确率/总复习次数保持全局（删卡也不回退）。切表只补新词表、不删旧卡，切回来进度还在。
- **UI**：词表下拉显示四级 20 / 日常 12 / 雅思 1,625；右栏提示“每个词表各自记进度”；词库列表最多渲染 200 条，超出提示用搜索。
- **验证**：`language-store` 7 → 10 条（雅思灌入 1,625、切表后队列/统计只看当前词表、旧库无 `deck` 列迁移）；HTTP 外语断言改为按词表统计（daily 12，不是全部 32）；当时 `npm test` **114 条全过**、typecheck、build 通过；重建并安装，安装版 `/api/language` 返回三套词表，旧库迁移成功。
- **踩坑**：第一版把 `create unique index ... (language, deck, ...)` 放在补 `deck` 列之前，旧库启动直接 `SQL logic error`，sidecar 20 秒内没起来（安装后弹“本地服务启动失败”）。已改成“先 `migrateDeckColumn()` 补列 → 再建索引”，并补了旧表迁移测试。
- **未做**：音频/音标（雅思词表没有音标列，UI 只在有音标时显示）；官方词表校对；JLPT/托福等其它词表包。

### 2.34 英语房间侧栏被压扁 + 滚动条越界修复（2026-11-06）

- **问题**：雅思 1,625 词让右栏内容变长后，`.lang-side` 的 flex 子块被压缩：词库块只剩 26px、`lang-card-list` 高度 0、搜索框和标题视觉上叠在一起；侧栏滚动条滑块也顶到圆角外。
- **修复**：`.lang-side-block { flex-shrink: 0 }`，让块保持自然高度、由侧栏整体滚动；`.lang-main/.lang-side` 加 `clip-path: inset(0 round 16px)`，滚动条宽 8px、track `margin: 14px 0`、thumb 透明边框 + `background-clip: padding-box`，把滑块收回圆角内；`.lang-two > * { min-width: 0 }` 防输入框撑破两列。
- **窄窗口**：≤980px 不再让两个面板各自压成小滚动区——`.language-room` 变成 `grid-auto-rows: max-content` + `overflow-y: auto`，`.lang-main/.lang-side` 改 `overflow: visible; min-height: auto`，词库列表 320px 内部滚动；≤700px 顶栏允许换行，避免“演示模式/调试”竖排断字；≤620px 词卡字号 38→26px，`abbreviation` 这类长词不再拦腰断。
- **验证**：headless Edge + CDP 在 520×700 与 1280×900 实测：窄窗口 room `scrollHeight 1938 / clientHeight 569`、面板不再压扁；宽窗口侧栏 `scrollHeight 1177 / clientHeight 767` 正常内部滚动，列表 260px；截图确认词库块/搜索/卡片完整、滚动条被圆角裁住。当时 `npm test` 114 条、typecheck、build 通过；重建安装（01:11），安装版健康检查正常。
- **未做**：拖窗口到极窄（<420px）时统计条和卡片会更窄，但不再叠；如果以后要移动端布局，再单独做断点。

### 2.35 英语队列：随机新词 + 加练 + 复习往期（2026-11-06）

- **问题**：每日新词上限（8）用完后，“再来一组”重新取到空队列，看起来点不动；雅思词表按字母排序，每天新词都从 abbreviation 开始；背过的词要等 FSRS 到期才能再见，用户想随时复习。
- **队列模式**：`GET /api/language/queue?mode=due|extra|review`。`due` 默认（到期复习 + 新词上限内）；`extra` 加练（新词按 `dailyNew` 再抽一组，不受今日新词上限限制）；`review` 复习往期（随机抽 `reps > 0` 的已学卡，上限 `dailyReview`，为 0 时按 20）。**新词改为 `order by random()`**，每次重新抽。
- **UI**：顶部常驻“复习往期 / 重新取一组”；完成卡显示“今天已学 X 个新词（每日上限 Y），还剩 Z 个新词”，主按钮“再来一组新词”，次按钮“复习往期”；review 模式完成卡是“再来一组复习 / 背新词”。拿不到卡时 toast 说明（没学过的词 / 新词学完 / 暂时没到期）。
- **验证**：`language-store` 10 → 11 条（加练超过上限、review 只拉已学词）；HTTP 外语补 `mode=review/extra` 断言；`npm test` **115 条全过**、typecheck、build 通过；headless Edge + CDP 实测“学完 2 个新词 → 再来一组新词（抽到新卡）→ 复习往期（抽到已学词）”，截图确认完成卡与两个按钮。
- **未做**：`extra` 仍是新词，不是“再来一组到期复习”；review 不计入新词、但会占今日复习额度；随机不按分类均衡。

### 2.36 复习往期按组：第一组/第二组，整组复习（2026-11-06）

- **分组**：`language_cards` 增加 `group_no`。发新词时把这一批写进同一个组（默认大小 = `dailyNew`），卡片左上角显示“第一组”；`due` 模式先续完最近一组没学完的，`extra` 新开一组。旧库启动时把已学过的词按首次复习时间、每 `dailyNew` 个补成组。
- **列表**：`GET /api/language/groups` 返回当前词表的组（`第一组 · 4 词 · 已学 2/4 · 到期 0`）；顶部“复习往期”打开列表，点一组用 `queue?mode=review&group=N` 整组复习（包括组里没学的新词），底部还有“随机复习全部往期”。
- **完成卡**：组复习结束显示“第一组复习完成”，按钮“再复习这组 / 复习往期 / 背新词”。
- **验证**：`language-store` 11 → 12 条（组分发、续组、按组取卡、迁移补组）；HTTP 补 `groups` 与 `mode=review&group=1`；`npm test` **116 条全过**、typecheck、build 通过；headless Edge + CDP 实测 2/4 → 列表“第一组 4 词·已学 2/4” → 点组进入整组复习 → “第一组复习完成”，截图确认列表/卡片/完成卡。
- **未做**：组不能手动重命名/合并/删除；组的实际大小取决于发词时的 `dailyNew`，改设置不会重排旧组；列表按组号升序，不按日期/正确率排序。

### 2.37 选词表即时联动（2026-11-06）

- **问题**：截图里右栏已经选“日常高频（12）”，左栏还是雅思的 1608 个新词和雅思第一/二/三组——因为下拉只改了本地表单，没点“保存设置”，左右像两个应用。
- **修复**：右栏词表 `onChange` 直接 `saveLanguageSettings({...form, deck, configured:true})`，成功后重拉 snapshot/queue/cards/groups、关闭复习往期列表，toast“已切换到「XX」（N 词）”；失败回滚下拉值。未配置时仍只改表单、提示点“保存并开始”。下拉请求期间 `busy` 禁用。
- **效果**：切“日常高频” → 新词 12、今天学习 0、词库 12、第一张卡带音标、复习往期只显示日常第一组；切回雅思 → 新词 1623、雅思第一组 2/4 恢复。连续天数/正确率仍是全局历史（不随词表变）。
- **验证**：headless Edge + CDP 实测两套词表来回切，截图确认左栏统计/词库/组列表都跟着变；`npm test` 116 条、typecheck、build 通过。
- **注意**：切词表会写 `config/language.json` 并补齐该词表的卡（不删旧卡）；因为会拉一次 queue，新词表会生成自己的第一组（预期行为）；改完每日上限但没保存就切词表，会把上限一起保存。

### 2.38 自定义词表 + 导入预览 + 英语记忆（2026-11-06）

- **自定义词表**：`language_decks` 表存 `custom-<8位>`；`LanguageDeckId` 改为 string，`settings()` 用 `deckExists()` 校验；`decks()` 合并内置三套 + 自定义，内置 count 用词表长度、自定义查库。右栏“新建词表”创建后自动把导入目标切到它，但不会自动切换当前学习词表（用户可在词表下拉切）。
- **导入预览**：`POST /api/language/import/preview` 解析 CSV/TSV（逗号/制表符、引号、跳表头），逐行 `ok|duplicate|invalid`（重复 = 目标词表已有或本次重复），不写库；`POST /api/language/import` 支持 `{text, deck}` 或旧 `{words}`，只写 `ok` 行。UI 有目标词表、文件选择、预览摘要 + 前 200 行、确认导入按钮；Excel 先复制成制表符文本/另存 CSV。
- **记忆**：新增 `server/modules/language.ts` + `language.reviewed`；`LanguageStore` 复习后回调 `MemoryClient.ingest`，worker 按 `lang-<YYYYMMDD>-<deck hash>` 更新同一张 `rooms/language` 每日汇总候选卡（只写“复习 N/新学 M/连续 Z”，不写单词释义）。
- **验证**：`language-store` 12 → 14 条（导入预览/自定义词表；记忆汇总更新），HTTP 补 decks/preview/text import；`npm test` **118 条全过**、typecheck、build 通过；CDP 实测“新建我的 IELTS → 粘贴 4 行 → 预览 2/1/1 → 导入 2 → 切表后新词 2/词库 2”；临时 sidecar 复习一张卡后 `/api/memory` 出现 language candidate 卡。
- **未做**：自定义词表重命名/删除；`.xlsx` 直接解析；导入预览的“只导部分行”勾选；记忆汇总卡自动批准。

### 2.39 词卡标签只显示组名 + 本机测试数据重置（2026-11-06）

- **标签**：卡片左上角从“第一组 · 新词/复习”改成只显示“第一组/第二组…”；颜色仍按 `current.state` 区分新词/复习，只是不再显示文字。改动在 `LanguageRoom` 的 `lang-badge`，文档同步到 QUICK_START / ARCHITECTURE / DECISIONS。**该改动已在 2.40 回滚。**
- **数据重置**：用户确认之前的雅思/四级/日常学习只是测试。停掉 app+sidecar 后，用 `VACUUM INTO` 备份到 `%LOCALAPPDATA%\PersonaHub\data\backups\memory-before-language-reset-20261106-030100.sqlite`，再清空 `language_cards`/`language_reviews`（1,657 卡、43 复习、40 张分组卡）与 `module=language` 的记忆/事件（本机 0）；其他模块未动。
- **重置后验证**：重启安装版，`settings.deck=ielts`，`newCount=1625 / learnedCount=0 / todayReviewed=0 / todayNew=0 / streak=0 / totalReviews=0`，`groups=0`，词库 1625；`/api/memory` 里 language 卡 0，其他模块记忆 10 张仍在。
- **构建/安装**：`npm test` 118 条、typecheck/build 通过；安装版 03:09、便携包 03:10（39,876,975 字节，50 项）。词卡标签改动后重新构建安装；数据重置不需要重装。
- **备注**：备份文件保留，确认不再需要后可手动删；重置后第一次打开英语会重新发第一组 8 个新词，旧组不会恢复。

### 2.40 回滚：恢复“第一组 · 新词/复习”标签（2026-11-06）

- **原因**：用户迷糊/太晚，反馈 2.39 的“只显示第一组”不符合习惯，要求撤回该决定，保留“新词/复习”状态。
- **改动**：`LanguageRoom` 的 `lang-badge` 恢复为 `组名 · 状态`（`activeGroup` / `current.groupNo` 有值时拼 `STATE_LABEL`，否则只显示状态）；QUICK_START / ARCHITECTURE / DECISIONS 的文字同步改回。
- **不受影响**：本机学习数据仍是 03:01 清空后的状态（雅思 1,625 新词、0 复习、0 组），备份仍在；其他模块未动。
- **验证**：`npm test` 118 条、typecheck/build 通过；重新构建安装 + 重打便携包（时间/大小见“当前安装版”）。
- **备注**：2.39 的记录保留，便于回看这次来回；以 2.40 为准。

### 2.41 外语后续：日语、阅读/写作、聊天纠错、词表管理、导入勾选/`.xlsx`、音标与均衡（2026-11-06）

- **自定义词表管理**：`POST /api/language/decks/update`（改名/改描述，内置拒绝）与 `POST /api/language/decks/delete`（删词表 + 词卡，复习历史保留；删当前词表自动回落到四级）。右栏当前词表是自定义时出现“重命名/删除词表”，删除前 `window.confirm` 写明卡数。
- **导入勾选**：预览结果每行一个 checkbox，只有 `ok` 行可选；默认全选可导入，支持全选/清空；确认时提交 `{words: 勾选行}`，按钮显示“确认导入 N 条”。跳过数 = 未勾选 + 服务端重复/无效。
- **`.xlsx` 直接解析**：新增 `server/xlsx.ts`（zip 中央目录 + `inflateRaw` + `sharedStrings.xml` + 第一个工作表 XML），不引第三方库；`POST /api/language/import/preview` 接受 `file:{name,base64}`，只读第一个工作表，最多 2000 行，解压有单文件/总量上限；前端文件选择接受 `.xlsx` 并转 base64；`.xls` 明确提示另存。
- **日语入口**：`LanguageId` 扩为 `en|ja`；`language_cards` 加 `kana/romaji`，`language_decks` 加 `language`；内置 `ja-n5` 60 词（汉字/假名/罗马音/中文释义，手写小样）；设置加 `jaDisplay`；卡片正面可切汉字/假名/罗马音，揭示后显示三种写法；日语导入列改为“单词, 释义, 假名, 罗马音, 例句”。
- **阅读**：`server/language-practice.ts` 生成提示词/解析 JSON/判分；`POST /api/language/reading/generate` **只在当前词表是雅思时开放**，有 Key 时模型生成（CEFR 短文 120–180 词 + 3 题），无 Key/演示模式回退 3 篇内置短文；`check` 用服务端保存的题判分。题目存 `language_practice`，最近 30 篇。UI 阅读页：A2/B1/B2、生成/换一篇、短文、单选、提交后逐题对错/解析/得分。
- **写作**：6 个本地雅思 Task 2 题目（不调模型）；**只在当前词表是雅思时开放**；提交后模型按任务完成/连贯/词汇/语法四维给 1–9 分（0.5 步进）、strengths、fixes（原句/改法/原因）、rewritten；存最近 30 篇；UI 有总分/四维条/修改点/最近批改。没 Key 明确提示，不假装批改。
- **聊天纠错**：设置 `chatCorrection=off|recast|summary|strict`；`chatCorrectionLines()` 只在已配置且非 off 时返回规则，聊天 handler 把它单独拼在系统提示词末尾（不混进“今天的状态”）；只纠英语句子，中文不纠错。
- **雅思音标/朗读**：`scripts/build-ielts-phonetics.mjs` 用 MIT `ipa-dict` en_US 生成 `server/decks/ielts-phonetics.json`，1,585/1,625 词有音标；`language_meta` 版本 2 在老库启动时给已灌入的雅思卡补音标/主题标签（不动 FSRS）；词卡加 🔊 按钮走 `speechSynthesis`（en-US/ja-JP，系统语音，无音频文件）。
- **分类均衡**：`ielts.json` 补回源项目的 11 个主题（`scripts/build-ielts-deck.mjs`，保留原词义/例句/顺序）；标签变为 `[分类, ielts]`。`balanceNew=true` 时新词按第一个标签分桶轮流取；只有一种标签时按词长 ≤5/6–8/≥9 分短/中/长三桶；关闭后退回纯随机。
- **其他**：左侧/顶栏从“英语”改为“外语”，快捷词加“日语/外语”；`【能力边界】` 改为“外语已有英语/日语词汇，阅读/写作只对雅思词表开放”；导出 JSON 的 `language` 增加自定义 `decks`。
- **入口范围**：阅读/写作只对雅思词表开放；右栏切到日语/四级/日常/自定义时前端隐藏阅读/写作页签并自动回词汇页，服务端 `reading/generate`、`writing/prompt`、`writing/feedback` 在非雅思词表返回 400，避免把雅思写作题显示在日语词表下。
- **验证**：`tests/language-practice.test.mts` 新增 6 条（日语字段/显示、词表改名删除、分类/词长均衡、阅读解析判分、写作反馈解析、`.xlsx`），`language-store` 补聊天纠错/雅思音标/主题，HTTP 补 `.xlsx` 预览、阅读内置判分、词表改名/删除；`npm test` **132 条全过**、typecheck/build 通过；CDP 实测见 0.1。
- **未做/边界**：听力/口语；完整 JLPT N4–N1/托福词表包；`.xlsx` 只读第一个工作表、不处理公式/日期/合并单元格；写作/阅读模型调用计费，未按房间拆分预算；雅思音标是美式、40 词未匹配；日语只是 60 词小样。

### 2.42 外语学习闭环：今日三件事 + 输入库 + 输出本 + 卡点重练（2026-11-06）

- **今日三件事**：词汇页顶部新增 3 行编排：复习（due/new）、输入（当天素材）、输出（当天题目）；显示今天是否已做，按钮直接跳对应页；有卡点时出现“卡点重练（N）”。`GET /api/language/today` 一次返回 `due/new/weak/reviewedToday/learnedToday/material/materialDone/outputPrompt/outputDone`；没有新表，都是现有表 + 日期派生。
- **输入库**：新增 `language_materials`（12 英 + 12 日短对话，`server/language-materials.ts`，启动 upsert 保留已读）、`language_material_logs`（material_id+day，0 没懂/1 大意/2 全懂）。UI 输入页：标题/等级/标签、系统 TTS 朗读、翻译开关、正文选中词直接加词库、三个理解程度按钮。当天素材按日期轮换，标记后仍是同一篇，第二天再换。
- **输出本**：新增 `language_outputs` + `server/language-output.ts`（12 英 + 12 日题目，按日期轮换，`variant` 换题）。提交后英语至少 20 字符/日语至少 10 字符；有 Key 时 `completeDeepSeek` 返回 `{corrected,praise,fixes}`（只挑 1–3 处），没 Key/演示模式只存原文、`feedback=null`、`graded=false`，UI 明确写“未批改”。每种语言留最近 50 篇。
- **卡点重练**：`queue?mode=weak` 取 `reps>0` 且 `lapses>0`/`relearning` 的卡；今日面板显示 weakCount；完成卡给“再练一轮卡点 / 复习往期 / 背新词”。
- **UI**：顶栏从“词汇/输入/输出/阅读/写作”五页签改为 **词汇/输入/输出**，雅思词表额外显示阅读/写作；非雅思切走阅读/写作会自动回词汇。今日面板在未配置时隐藏，先走“先设一下”。
- **验证**：`language-practice` +3 条（今日/输入库/输出本、weak、输出反馈解析），`http-security` 补 today/materials/complete/output/outputs；`npm test` **132 条全过**、typecheck/build 通过；CDP 实测今日面板、输入标记全懂、输出提交（演示模式）、切日语后今日素材/题目变日语。本次已重建安装（14:48）并重打便携包（55 项）。
- **未做/边界**：输入库首批只是短对话小样，不是完整课程；输出本只做文本，不做录音/发音评分；错误本还没自动把 output fixes 变成重练卡（只按词卡 lapses 抽）；今日三件事不强制顺序，也不锁学习时间。

### 2.43 错误本 + 周复盘：输出修改可重练，7 天周报写记忆（2026-11-06）

- **错误本**：输出批改的每条 fix 有“加入错误本”；`POST /api/language/errors` 写成 `原句 → 改：改法（原因）` 卡，tags `output-error`，同词表同原句去重；`GET /api/language/errors` 返回当前词表输出错句 + 忘记过/重学的卡，最多 80 条。
- **卡点重练**：`weak` 队列同时包含 `output-error` 卡（复习满 3 次且无新 lapse 后移出）和 `lapses>0`/`relearning` 卡；今日面板 weakCount 同步。新增“复盘”页可一键“重练这些”。
- **周复盘**：`GET /api/language/weekly` 统计最近 7 天（含今天）复习/新学/正确率、输入段数、输出次数、fix 总数、卡点数、topErrors（按 fixes.reason 聚合）；不持久化。`POST /api/language/weekly/archive` 入队 `language.weekly`，worker 写同周一张 `rooms/language` 候选卡（只含数量/正确率/输入输出/卡点）。
- **UI**：顶栏第四页签 **复盘**；包含 5 个统计块、topErrors、错误本列表（错句/忘记过）、重练按钮、写入记忆按钮；输出修改列表每条有“加入错误本”。记忆写入后提示“到设置 → 记忆批准”。
- **验证**：`language-practice` 9→11 条（错误本/周复盘、周复盘写记忆），HTTP 补 errors/weekly/archive；`npm test` **132 条全过**、typecheck/build 通过；CDP 实测添加错句 → 复盘页显示 → 重练进入词汇卡 → 写入记忆 toast。本次已重建安装（15:09）并重打便携包（15:10）。
- **未做/边界**：错误本只按原句去重，不按错误类型合并；topErrors 用完整 reason 字符串，相近表述算两类；周报不含“下周目标/连续输入天数”；错误本暂不能手动编辑/删除（可到词库删卡）。

### 2.44 架构精简：拆 LanguageRoom、state 首屏、内置/自定义词表同表（2026-11-06）

- **UI 拆分**：`LanguageRoom.tsx` 从约 2,500 行降到约 1,400 行，只保留房间状态/编排/词汇主区；`components/language/InputPanel.tsx`、`OutputPanel.tsx`、`ReviewPanel.tsx`、`IeltsPanels.tsx`、`shared.ts` 独立。
- **首屏 state**：新增 `GET /api/language/state`，一次返回 settings/decks/stats/queue/groups/today/cards；前端 `load()` 从 4 次请求（snapshot+queue+cards+today）改成 1 次。旧接口全部保留。
- **词表同表**：`language_decks` 加 `builtin/sort`；启动时把内置四套 seed 进表（builtin=1），`decks()` 只读 `deckRows()`，不再“静态数组 + 自定义表”两套合并。旧库自动补列，自定义词表默认 builtin=0/sort=100；`updateDeck/removeDeck` 用 builtin 标记拒绝内置。
- **验证**：`language-store` 16→17 条（旧库自定义词表补列/seed/改名删除），HTTP 补 `/api/language/state`；`npm test` **132 条全过**、typecheck/build 通过；CDP 复验首屏、四页签、复盘页正常。本次已重建安装（15:22）并重打便携包（15:22）。
- **边界**：`LanguageRoom` 仍有词汇主区和右栏设置/导入（约 1,400 行），可再拆 `VocabPanel`/`DeckSidebar`；state 只用于首屏，切表/复习后仍用细粒度接口；内置/自定义同表后 `decks()` 的 count 仍对内置取 max(词表长度, 实卡数)。

### 2.45 内容扩容：输入库 40+40、输出题 30+30、难度/场景筛选（2026-11-06）

- **输入库**：英语 12→40 段、日语 12→40 段（新增咖啡店、拉面、车票、酒店、邮局、理发、药店、图书馆、公园、朋友家、电话、打工、课堂、生日、搬家、邻居、银行、预约、换乘、出租车、机场、旅行计划、退货、季节、爱好、家庭、感谢/道歉、道别等场景）。
- **筛选**：输入页加难度、场景两个下拉 + “N 段”计数；详情加“下一段”（按当前筛选循环）；素材列表只显示筛选结果。
- **输出本**：英语/日语各 12→30 题（新增照片、点餐、指路、看医生、租房、面试、投诉、工作同步、周末、学习目标、朋友、尴尬经历、建议、城市比较、手机、环保、感谢、道歉等）。
- **验证**：tests 只改素材数量断言（12→40），`npm test` 仍 **132 条全过**、typecheck/build 通过；CDP 实测输入页显示“40 段”、场景筛选“退款”后 2 段、下一段正常。本次已重建安装（15:38）并重打便携包（15:38）。
- **边界**：仍是手写小样，不是完整课程；筛选是前端过滤（40 条量级足够，不做服务端分页）；题目/素材会随后续版本继续加。

### 2.46 今日三件事改成整行布局，避免截断（2026-11-06）

- **问题**：510px 宽的截图里，“到期 0 · 新…”和“Making an …”被三列布局截断。
- **修复**：`.lang-today-grid` 从 3 列改成 1 列；每行改成 flex：序号 + 标题/统计 + 右侧按钮；统计/素材名不再 `nowrap + ellipsis`，允许自然换行。1254px 和 620px 下都完整显示。
- **验证**：CDP 截图确认 1254 宽和 620 窄屏都完整；`npm run build` 通过。安装版 15:47、便携包 15:47（39,956,674 字节，55 项）。测试仍 132 条。

### 2.47 雅思听力题面滚动条穿模修复（2026-11-07）

- **问题**：题面卡片 `.ielts-cbt-paper` 的滚动条贴着 12px 圆角/白页右上角，滚动时像从圆角里穿出来，压住“共 6 页”和白页边角。
- **修复**：`.ielts-cbt-paper` 加 `scrollbar-gutter: stable`、`clip-path: inset(0 round 12px)`；滚动条宽 8px、轨道上下 14px 内缩、滑块透明边框 + `background-clip: padding-box`，把滚动条收进圆角内，不再压白页。
- **验证**：headless Edge 在 1400×900 打开剑 15 Test 1，6 页题面 + 40 格；改前/改后截图对比，滚动条 thumb 不再顶到上圆角、白页右上角完整；`npm test` 137 条、typecheck/build 通过。安装版 00:25、便携包 00:25（40,000,457 字节，59 项）。
- **备注**：只动了题面卡片的滚动条/圆角；答题卡和右侧音频区未改。

### 2.48 专注常用任务：日程为空也能绑定（2026-11-08）

- **问题**：专注页“绑定任务（可选）”只读 `GET /api/schedule` 的 open 任务；当前日程没有待办时下拉框只有“不绑定”，看起来像不能绑定。
- **实现**：新增 `src/shared/focus.ts` 的 `FOCUS_PRESET_TASKS`（学习/运动/写作/建模/绘画/阅读/外语/编程/复盘/整理）；`FocusRoom` 下拉框分“常用/日程待办”，值用 `preset:` / `task:` 前缀；开始专注时常用任务传 `taskTitle`、日程任务传 `taskId`。`FocusStartInput` 增加可选 `taskTitle`；`server/focus-store.ts` 的 `normalizeFocusTaskTitle()` 去控制字符、压平空白、截断 40 字；`POST /api/focus/start` 有 `taskId` 时仍以任务标题快照为准（open 校验不变），否则写常用任务标签。
- **不做**：常用任务不写入 `tasks`、不进日程/日历、不参与待办完成；要完成真实待办仍从“日程待办”分组绑定。结束提示区分“记在「学习」里了”和“绑定的任务还在待办里”。
- **验证**：`npm run typecheck`、`npm test` **147 条全过**（新增 `tests/focus-store.test.mts` 3 条）、`npm run build` 通过；临时 4199 实例 + headless Edge CDP 确认下拉框“常用”分组/10 个任务/无待办提示、选“学习”开始后显示“正在专注 · 学习”、选“写作”结束后显示“这一段记在「写作」里了。”且不出现完成待办提示；`/api/focus/start` + `finish` 往返返回 `taskTitle=学习`、`taskId=null`，`"  建模\n\t渲染  "` 存为“建模 渲染”，不存在的 `taskId` 仍 400。
- **构建/安装**：`npm run tauri build -- --no-bundle`（14:46）通过，`scripts/install-windows.ps1 -Launch` 安装并启动；安装版 sidecar（端口 13005）`/api/health` 正常，`app/src/shared/focus.ts` 已随包复制；headless Edge 打开安装版页面确认下拉框 10 个常用任务与“日程里还没有待办”提示。便携包 14:46 重打（68 项，40,066,738 字节，含 `src/shared/focus.ts`）。

### 2.49 聊天记录归档与“加载更早”（2026-11-08）

- **问题**：`chat.json` 原先只留 200 条，超出时直接截掉，没有归档；旧消息静默丢失，聊天页也不能往前翻。
- **实现**：新增 `server/chat-history.ts` 的 `ChatHistoryStore`（`server/index.mts` 只保留 `loadChatHistory/saveChatHistory` 包装）。当前窗口按设置 100/200/500（默认 200）截断；超出部分按 `createdAt` 月份追加到 `chat-archive/YYYY-MM.jsonl`，按 id 去重、只追加不覆盖；第一次归档前把原 `chat.json` 复制到 `backups/chat-before-archive-*.json`；归档失败时保留全部消息，不丢数据。
- **清空**：只清当前窗口并写 `chat-archive/meta.json` 的 `clearedAt`；归档文件保留，但分页和导出会过滤清空前的消息，避免清空后又从“加载更早”翻出来。彻底删除归档需手动删目录。
- **接口/UI**：`GET /api/chat/history` 返回 `{messages, hasMore}`；`?before=&beforeId=&limit=` 返回归档上一页（1–100，默认 50）。聊天页顶部“加载更早”合并到前面并保持 `scrollHeight - scrollTop`，不跳底部、不触发记忆整理游标；设置 → 文件新增“聊天记录保留”，改小后服务端立即整理、前端重新拉窗口并提示。
- **数据**：导出 JSON `version=5` 新增 `chatArchive`；备份复制 `chat-archive/`；`.gitignore` 新增 `chat-archive/`。
- **验证**：`tests/chat-history.test.mts` 4 条 + HTTP 集成 1 条；`npm test` **152 条全过**、typecheck/build 通过；headless Edge + CDP 实测 200 → 点击“加载更早”变 205 条、滚动位置保持（`scrollTop=411`）、无按钮；设置下拉为 100/200/500，保存后聊天从 200 条整理为 100 条并提示“设置已保存；聊天记录已按新上限整理。”。
- **构建/安装**：`npm run tauri build -- --no-bundle`（15:30）通过，`scripts/install-windows.ps1 -Launch` 安装并启动；安装版 sidecar（端口 44866）`/api/chat/history` 返回现有 58 条 + `hasMore=false`，`/api/settings` 的 `chatRetention=200`，`app/server/chat-history.ts` 已随包复制；headless Edge 打开安装版页面确认聊天 78 条（含主动消息）、无“加载更早”按钮、设置下拉 100/200/500 正常。便携包 15:31 重打（69 项，40,071,394 字节，含 `server/chat-history.ts`）。

### 2.50 专注按任务统计（2026-11-08）

- **问题**：专注页只有总时长，绑定任务后看不到“时间花在哪个任务上”；聊天背景也只有总分钟数。
- **实现**：`FocusStore.taskStats()` 直接聚合本周 `status='completed'` 的 `focus_sessions`：按 `task_title` 分组，空标题归“自由专注”，最多 8 组，按本周秒数倒序，并算 `today_sec`/段数。`FocusSnapshot` 新增 `taskStats`；`contextLine()`/`summaryLines()` 追加“本周按任务：学习 90 分钟…”（最多 3 个）。
- **UI**：专注页统计条下方新增“本周按任务”面板；横条按最长任务归一（最小 4%），每行显示本周时长、段数、今天时长；无记录时空态。
- **边界**：只算 completed，abandoned 不计；改日程任务标题不追溯历史快照；按本机本地周一起算。
- **验证**：`tests/focus-store.test.mts` 新增 1 条；`npm test` **153 条全过**、typecheck/build 通过；临时 4199 实例插入 5 条 completed 会话（学习 90 分、写作 45、运动 30、阅读 15、自由 10）后 `/api/focus` 的 `taskStats` 与专注页 CDP 横条一致（100%/50%/33%/17%/11%），统计条 2 小时 25 分 / 3 小时 10 分。
- **构建/安装**：`npm run tauri build -- --no-bundle`（15:52）通过，`scripts/install-windows.ps1 -Launch` 安装并启动；安装版 sidecar（端口 50560）`/api/focus` 返回 `taskStats=[{title:"自由专注", weekSec:3691, sessions:4}]`，headless Edge 打开安装版专注页确认“本周按任务 → 自由专注 1 小时 2 分（4 段）”、统计条一致、0 console error；便携包 15:54 重打（69 项，40,072,392 字节）。

### 2.51 海南课程内“词汇”页签（2026-11-08）

- **问题**：海南 EAP/ACW 每周词汇只在课程页看列表，不能像英语/日语词表那样按 FSRS 复习；首版把 12 个周词表塞进“词表”下拉，用户反馈太杂，要求像雅思一样做成课程内“词汇”小模块（同日调整）。
- **词表**：`src/shared/hainan.ts` 增加 `hainanVocabDeckId(course, week)`；`server/language-decks.ts` 仍从 `HAINAN_EAP_WEEKS` / `HAINAN_ACW_WEEKS` 生成 12 个内置词表（`hainan-eap-w1..w6`、`hainan-acw-w1..w6`），但 `decks()` 标记 `hidden:true`，词表下拉/首次设置/导入目标都过滤；`settings()` 遇到旧的 `deck=hainan-*` 回退 `cet4`，`saveSettings()` 拒绝直接保存。
- **接口**：`queue()`/`stats()` 增加 `deckOverride`；`GET /api/language/queue?...&deck=hainan-eap-w5` 返回指定周队列和该词表统计；`review()` 的统计按词卡所属词表算，**不切全局 `settings.deck`**。
- **UI**：海南课程页页签改为 **词汇 / 本周 / MOS 模考 / 评估**；“词汇”页签保留周次条，渲染 `HainanVocab`（复用 `lang-stats`/`lang-card`/评分样式和 queue/review/FSRS，只做课程内卡片视图）；本周词汇卡片的“背这一周”只切到“词汇”页签。
- **边界**：海南周词表是内置卡组，不能改名/删除、不出现在词表下拉；英文释义只存在 `example` 字段（`Definition: ...`）；EAP 没有英文释义；输入/输出素材仍是日常英语材料；课程页原词汇列表保留。
- **验证**：`tests/language-store.test.mts` 覆盖 EAP W5 = 6 词、deck 覆盖队列/统计、复习后统计为该词表、全局 `deck` 仍为 `cet4`、`saveSettings` 拒绝海南词表、ACW W1 = 9 词且 example 以 `Definition:` 开头；`npm test` **154 条全过**、typecheck/build 通过。headless Edge + CDP 实测：词表下拉只剩“海南课程/英语词表/日语词表”；课程页签“词汇/本周/MOS 模考/评估”；词汇页显示 `EAP 第5周词汇`、新词 6、卡片 `similarity`；显示答案/正确后新词 5、今天学习 1，全局 API `settings.deck` 仍是 `cet4`。
- **构建/安装**：`npm run tauri build -- --no-bundle`（17:04）通过，`scripts/install-windows.ps1 -Launch` 安装并启动；安装版 sidecar（端口 17980）`/api/language` 返回 16 套词表（12 个 `hidden`）、`?deck=hainan-eap-w5` 返回 6 张卡；headless Edge 打开安装版确认下拉无“海南词汇”组、课程页签正确、`EAP 第5周词汇` 新词 6；便携包 17:06 重打（69 项，40,074,444 字节）。

### 2.52 词汇卡长释义溢出修复（2026-11-08）

- **问题**：ACW 的长词（如 `Hash Table`）显示答案后，中文释义 3 行 + `Definition:` 4 行，文字落到卡片边框外。
- **原因**：`.lang-card` 是 `.lang-main`（flex column）的子项，默认 `flex-shrink:1`；内容超过 `min-height:260px` 时卡片被压回 260，内容 `overflow:visible` 直接溢出边框。
- **修复**：`.lang-card` 加 `flex-shrink:0`，卡片随内容长高，超出部分由 `.lang-main` 滚动；`.lang-meaning` / `.lang-example` 加 `overflow-wrap:anywhere`，长单词/长句不会撑破宽度。
- **验证**：headless Edge 选 `hainan-acw-w5` 翻到 `Hash Table` 并显示答案：卡片高度 260 → 354.75px，文字底部比卡片底边高 90px（修复前溢出），`.lang-main` 出现滚动；截图确认中文释义、`Definition:`、忘记/模糊/正确三键都在边框内。
- **构建/安装**：`npm run tauri build -- --no-bundle`（16:45）通过，`scripts/install-windows.ps1 -Launch` 安装并启动；安装版 CSS 为 `index-B-bcXOpT.css`，已含 `.lang-card{…flex-shrink:0}`；sidecar（端口 53666）`/api/health` 正常；便携包 16:46 重打（69 项，40,073,121 字节）。

### 2.53 MOS 模考改成雅思式双栏（2026-11-08）

- **问题**：课程模式有 `.language-room.is-course .hainan-mock-body { grid-template-columns: 1fr }`，MOS 模考被强制单列；题面一大张在上、答题卡在下，做题要来回滚动。
- **修复**：去掉这条单列覆盖；MOS 模考直接复用雅思 CBT 的布局类（`.ielts-cbt` / `.ielts-cbt-paper` / `.ielts-cbt-side` / `.ielts-answer-card` / `.ielts-cbt-row`）。左栏题面带 paper head 和页数、独立滚动；右栏 sticky 答题卡 2 列、38px 输入、已填计数、交卷按钮；听力音频移到右栏；写作仍左题面右编辑。
- **边界**：<1100px 仍按媒体查询单列；答题卡仍是阅读 1–25 / 听力 1–20；只改布局，不动判分逻辑。
- **验证**：1680×998 headless Edge + CDP 实测 `.ielts-cbt` 两列 `502.688px / 411.312px`，题面和答题卡 top 均为 407、左右并排，25 个答题格、首格输入宽 145px；截图确认左题面右答题卡，不再上下堆叠；`npm test` 154 条、typecheck/build 通过。
- **构建/安装**：`npm run tauri build -- --no-bundle`（17:28）通过，`scripts/install-windows.ps1 -Launch` 安装并启动；安装版 CSS 为 `index-Dc9csBlj.css`，已无 `is-course .hainan-mock-body` 单列覆盖；sidecar（端口 30556）`/api/health` 正常，安装版 1680×998 CDP 实测两列 `502.688px / 411.312px`、题面/答题卡 top 407 并排、25 格、首格 145px；便携包 17:30 重打（69 项，40,074,515 字节）。

### 2.54 ALC1 MOS Speaking Cards（2026-11-08）

- **来源**：用户提供《ALC1 MOS Speaking Cards.docx》，8 个 LS Lesson × 4 张卡，共 32 张；每卡有 command word、prompt、3 个 cover points，lesson 另有 focus 和作答要求。整理到 `src/shared/hainan-speaking.ts` 的 `HAINAN_MOS_SPEAKING`，不复制 docx 原文样式。
- **UI**：MOS 模考子页签改为 **Reading / Listening / Writing / Speaking**；选 Speaking 后不再显示题面/答题卡/计时，直接在 MOS 区域内渲染 `HainanSpeaking`：LS 1–8 切换、command/focus、作答要求、2×2 卡片（Card id、command、prompt、You should cover + 3 bullets）；默认 lesson 取当前教学周（1–8）。
- **不做**：不录音、不 ASR、不评分/批改、不写数据库、不计时；只在底部提示“准备 1 分钟、说 1–2 分钟，可自己计时”。ACW 不显示该页签。
- **验证**：`tests/hainan.test.mts` 新增 1 条（8 lesson × 4 张、32 张、每卡 3 个 bullets、lesson/command 对应、5.1 为 AI 讨论题）；`npm test` **155 条全过**、typecheck/build 通过；1680×998 headless Edge + CDP 实测课程页签“词汇/本周/MOS 模考/评估”，MOS 子页签“Reading/Listening/Writing/Speaking”；选 Speaking 后计时器/题面/答题卡隐藏，默认 LS 5、4 张卡；切 LS 7 显示 Compare 4 张，无 audio/textarea。
- **构建/安装**：`npm run tauri build -- --no-bundle`（17:49）通过，`scripts/install-windows.ps1 -Launch` 安装并启动；安装版 sidecar（端口 56057）`/api/health` 正常，`app/src/shared/hainan-speaking.ts` 已随包复制；headless Edge 确认课程页签 4 个（词汇/本周/MOS 模考/评估）、MOS 子页签为 Reading/Listening/Writing/Speaking，选 Speaking 后 4 张卡且计时器隐藏；便携包 17:51 重打（70 项，40,081,863 字节）。

### 2.55 学术句式工作台（Phrasebank，2026-11-09）

- **来源**：曼大 [Academic Phrasebank](https://www.phrasebank.manchester.ac.uk/)；精选 52 条通用句式，6 个论文部分各 6 条 + 8 个 General Functions 各 2 条，放 `server/decks/phrasebank.ts`。中文情境和英文例句由项目补写；版权/再分发边界见 `THIRD_PARTY_NOTICES.md`。
- **入口**：英语词表下拉里的独立小词表“学术句式（Phrasebank）”（52 条），选中后直接渲染 `PhrasebankRoom`，顶栏不再出现“句式”页签；右侧 `.lang-side` 和其他词表一样保留（设置/加词/新建/导入/词库都在）。内部三个模式：**面板 / 每日 4 题 / 写作路线图**。
- **面板**：顶部搜索 + 分类下拉（全部/收藏/论文部分/功能）；**全宽单列**句式列表，显示中文意图、英文句式、例句、部分·功能，行尾插入/复制/收藏；搜索栏和写作台在 `.phrasebank-sticky` 里固定，列表滚动时不消失；“写作台”按需展开，插入时自动打开并滚到可见位置。不再是三栏常驻布局。草稿、收藏、最近插入存 localStorage。
- **全屏**：复用顶部现有 `sidebarHidden` / `.app.is-sidebar-hidden`，不新增状态；全屏只隐藏左侧菜单和右侧 `.lang-side`，`.language-room` 改单栏；外语标题和页签保留，顶部“退出全屏”，Esc 恢复。
- **每日 4 题**：按本地日期确定性抽 4 条，每题 3 个选项，干扰项优先来自不同论文部分/功能；答完显示正误、正确句式、例句；错题 ID 存 localStorage，可“重练错题”；不写数据库、不调模型。
- **路线图**：8 步（背景/研究空白/研究目的/方法/结果/讨论/局限/结论），每步按 section/fn 给 3 条候选，点选填入草稿，可改；生成带 Topic 的提纲并可复制；状态存 localStorage。
- **词表**：`phrasebank` 是可见的内置小词表（52 条），选中后走工作台；旧 `kind:'phrase'` 卡片分支保留，但工作台不调用队列，不占每日新词/复习。
- **验证**：`tests/language-store.test.mts` 覆盖 52 条、14 个分类、可选中、`queue` 复习；`tests/http-security.test.mts` 覆盖 `/api/language/phrasebank` 52 条且 id 唯一；`npm test` **156 条全过**、typecheck/build 通过；1680×998 headless Edge 实测：右侧栏 360px、主区 968px、单列句式行 926px；`.lang-main` 滚到 500 后搜索栏/写作台仍可见；点全屏后 `.sidebar`/`.lang-side` 隐藏、主区单栏，`.lang-head`/`.phrasebank-subtabs` 保留，按钮变“退出全屏”，再点恢复；1095 宽下写作台 715px 可见；每日 4 题 3 个选项；路线图 8 步，生成 `Topic: [未填写]` 提纲。
- **构建/安装**：`npm run tauri build -- --no-bundle`（01:08）通过，`scripts/install-windows.ps1 -Launch` 安装并启动；安装版 sidecar（端口 15277）`/api/health` 正常；安装 CSS 为 `index-DhJIlrwn.css`，只含 `is-sidebar-hidden .language-room .lang-side` 隐藏规则，不再隐藏 `.lang-head`/`.lang-tabs`；JS 含“隐藏左右侧栏”提示；便携包 01:08 重打（71 项，40,100,021 字节）。

### 2.56 句式工作台切不到 EAP/ACW 修复（2026-11-09）

- **问题**：在“学术句式（Phrasebank）”页，从右栏“词表”选 **EAP 课程（海南）/ ACW 课程（海南）**，下拉值会变，但主面板仍停在句式工作台，课程面板不出现；用户录屏复现（左栏房间和外语页签都正常，只是内容不换）。
- **原因**：`course` 只是 `LanguageRoom` 的本地 UI 状态，`selectModule('hainan-eap')` 不写 `settings.deck`（仍保留 `phrasebank`）；而渲染顺序是 `isPhrasebankDeck → PhrasebankRoom` 在 `course → HainanPanel` 之前，标题、头部按钮和 `is-phrasebank` class 也都先判断句式页。结果 DOM 同时带 `is-course is-phrasebank`，课程面板被句式工作台挡住。
- **修复**：`LanguageRoom` 新增 `showPhrasebank = !course && isPhrasebankDeck`，渲染顺序改为 `course → HainanPanel`、`showPhrasebank → PhrasebankRoom`；标题文案、头部“复习往期/重新取一组”、`is-phrasebank` class 统一用这个口径。`settings.deck` 仍保持 `phrasebank`，所以切回句式时不需要额外保存，也不会误换词表。
- **验证**：headless Edge + CDP 在临时数据目录复现/回归。旧代码选 EAP 后 `deckSelect=hainan-eap` 但 `phrasebank:true / hainan:false`、class 为 `is-course is-phrasebank`；修复后 EAP → `hainan:true`、徽标 `EAP101/ALC1`，ACW → `ACW1`，再选回 `phrasebank` → 恢复句式工作台；`npm test` **159 条全过**、`npm run typecheck`、`npm run build` 通过。
- **构建/安装**：`npm run tauri build -- --no-bundle`（16:47）通过，`scripts/install-windows.ps1 -Launch` 安装并启动（16:48），安装版 sidecar `/api/health` 正常；安装的 `index-DR3ShFbP.js` 与验证过的 `out/renderer` 包 SHA256 一致；便携包 16:49 重打（71 项，40,100,073 字节）。

### 2.57 审计后第一批修复（2026-11-09 晚）

- **背景**：全仓库审计（前端/后端/功能域/工程化四路）合并 80+ 条，高 15 条；按“先修高危 bug”的原则先落 4 个低风险、可验证的修复。方向与分批见 D132。
- **定时消息不再丢**：`takeDue()` 改成只读取不删除，新增 `ack(ids)`；tick 先 `proactive.append` 成功后再 ack，写失败时消息留在列表里下个 tick 重试；超过 15 分钟补发窗口的仍然直接丢弃。见 `server/scheduled.ts`。
- **流式文件不再可能崩 sidecar**：新增 `sendFileStream()`，统一处理 `createReadStream` 的 `error` 与响应关闭；静态资源、本地音频、PDF Range 三处都改用它。见 `server/index.mts`。
- **“忘记”队列不再无限增长**：原来的 `next.length < previous.length + 8` 恒为真；改为 `requeuedRef` 计数，本轮最多重排 8 次，取新队列/切词表时归零。见 `LanguageRoom.tsx`。
- **build:app 不再装旧前端**：脚本先比较 `out/renderer/index.html` 与 `src/renderer`/`src/shared`/`server`/`persona.md` 的最新 mtime，过期直接退出 1 并提示先 `npm run build`；`npm run tauri build` 自带 build 所以不受影响。
- **验证**：`npm run typecheck` 通过；`npm test` **159 条全过**（新增 `tests/scheduled-store.test.mts` 3 条：takeDue 不删、ack 后删、过期丢弃/ack 未知 id）；`npm run build` 通过；stale 时 `npm run build:app` 实测退出 1，build 后通过。
- **边界**：本批不改安装版/便携包（按约定里程碑再重建）；FSRS、行动确认、memory outbox、日历提醒窗口、海南教学周等仍在 Phase 1 待办。

### 2.58 审计第二批：SRS / 日历提醒 / 教学周 / outbox（2026-11-09 晚）

- **FSRS 3 分制修正**：`正确(3)` 现在按 FSRS **Good** 计算，不再乘 Easy bonus（W[16]）。旧实现把“正确”当成“简单”，复习间隔系统性偏长；示例（stability 10 / difficulty 5 / 3 天后复习）从约 52 天变成 17 天。新增手算值回归测试。
- **日历提前提醒**：`takeDueReminders` 的扫描窗口从固定 +2 天改为 `max(2 天, max(remindBefore)+1 小时)`（事件表与单次例外表取最大值），修掉“提前 3–7 天提醒永不触发”。新增“提前 5 天”测试。
- **海南教学周统一**：新增 `HAINAN_WEEK_COUNT=6`、`hainanWeekInTerm()`（学期外返回 null）与 `currentHainanWeek()`；`hainanWeekForDate` 显示时夹到 1–6，不再出现“第 7 周”。前端 `publishHainanWeekForDate` 只在 1–6 周内写入 localStorage，点 12 月任意日期不再把课程周钉死；`readHainanWeek` 回退改为按锚点算当前周（今天 11-09 是第 6 周）。hainan 测试同步更新。
- **memory outbox 幂等**：新增 `MemoryStore.hasOrigin()` 与 `processEventOnce()`，把“写卡片 + markEventDone”放进同一事务；已有同 origin 的卡片直接补标记，避免标记失败重复生成卡片。新增 memory-worker 测试。
- **验证**：`npm run typecheck` 通过；`npm test` **162 条全过**；`npm run build`、`npm run build:app` 通过。
- **边界**：本批未重建安装版/便携包；行动确认幂等、随记/R18 硬过滤仍在 Phase 1。

### 2.59 审计第三批：行动确认幂等（2026-11-09 晚）

- **问题**：确认接口先 `executeAction` 再 `markConfirmed`，两步之间崩溃/写库失败会留下“任务已建、账本仍是 proposed”，用户再点一次就重复建任务；审计把它列为高危。
- **修复**：`ActionStatus` 增加 `executing`；`ActionStore.beginConfirm()` 用 `update ... where id=? and status='proposed'` 原子占用，返回 null 表示已被处理；接口拿到 started 才执行副作用，成功后 `markConfirmed`、失败 `markFailed` 只接受 `proposed|executing`。`markCancelled` 仍只接受 proposed。`ActionStore` 构造时把遗留的 `executing` 标成 failed，错误文案提示“可能已经生效，请先检查”。
- **UI**：`ActionPanel` 状态文案增加 `executing: 正在执行`；只有 proposed 显示确认按钮。
- **验证**：新增 action-store 2 条（CAS 占用/重复拒绝/确认落库；重启恢复 executing → failed）；`npm test` **164 条全过**、typecheck、build、build:app 通过；HTTP 安全测试里的重复确认用例仍为 400。
- **未做**：随记/R18 的“注入前硬过滤”还需要产品语义（哪些敏感内容允许在话题相关时注入），留到下一批先出方案再改，不在这批静默改变行为。

### 2.60 审计第四批：隐私硬边界 / 重建容错 / Origin / SQLite 地基（2026-11-09 晚）

- **随记隐私**：`selectNotesForPrompt` 现在有两条硬规则——① 敏感随记不再靠关键词相关性自己冒出来，只有用户明确问“随记/日记/笔记”时才给；② `r18Enabled` 未开启时，露骨性内容即使被问也不注入。`notePromptLines` 增加 `{ r18Enabled }` 参数，聊天提示词传入 `settings.r18Enabled`。
- **中英双语模式**：`looksSexual` 增加英文露骨词（单词边界匹配）；随记敏感识别增加英文医疗/心理/危机词（menstrual/depress/anxiety/suicid/self-harm/therapy/diagnos/insomnia/trauma/abuse/divorce），不把 period/hospital 这类歧义词算进去。
- **记忆重建容错**：单个卡片文件读失败（被占用/权限/目录）只跳过并记入 `rebuildIssues()`，其余卡片照常入库；DB 级错误仍整体回滚，保留旧索引。
- **本地 API Origin**：本机 `http(s)` Origin 必须命中本服务实际端口（`PORT=0` 时用 listen 回调的实际端口），`tauri://localhost` 与 `tauri.localhost` 单独放行；不再接受任意端口的 localhost 页面。
- **SQLite 地基**：`busy_timeout=5000`、`synchronous=NORMAL`；新增 `schema_migrations` 表并登记 baseline 1（后续迁移只用加列/加索引，见 D132）；`language_cards` 增加 `(deck,state,due_at)` 与 `(deck,group_no,state)` 组合索引。
- **验证**：`npm test` **169 条全过**（新增随记硬过滤断言、记忆重建 1 条、schema 2 条、Origin 2 条）；typecheck/build/build:app 通过。
- **未做**：本地 API token 需要 Rust 注入 + 桌宠/气泡/主窗口一起改，单独一批做；备份范围补全与恢复仍排 Phase 4。

### 2.61 审计第五批：本地 API token（2026-11-09 晚）

- **服务端**：设置 `PERSONA_API_TOKEN` 后，所有 `/api/*` 必须带 `X-Persona-Token` 或 `?token=`（EventSource 不能设 header），否则 401；`OPTIONS` 预检放行并允许该 header；Host/Origin 校验不变。**开发版不设 token，行为不变**。
- **Tauri**：每次启动用 `RandomState` 生成 32 位十六进制 token，传给 sidecar（`PERSONA_API_TOKEN`），健康检查请求也带 header；通过 `initialization_script` 注入主窗/桌宠/气泡；sidecar 崩溃重启沿用同一 token。
- **前端**：`webLab` 的所有 fetch 自动带 header、`/api/events` 用 query；`pet.html` 的 `/api/focus` 带 header、EventSource 用 query；`bubble.html` 只走 IPC，不用改。
- **验证**：新增 `tests/api-token.test.mts` 5 条（无 token/错误 token 401、header/query 放行、SSE 可订阅）；`npm test` **174 条全过**；typecheck、build、build:app 通过；`cargo check`、`cargo test`（8 条）通过。
- **注意**：token 只在与 Tauri 一起构建的发布版生效；当前安装版仍是 16:48 的旧包，里程碑重建后才会启用。开发版（`npm start` / `tauri dev` 复用 4173）不受影响。

### 2.62 工程化：CI 加 build 与 Windows/Rust job（2026-11-09 晚）

- **改动**：`.github/workflows/test.yml` 的 Ubuntu job 增加 `npm run build`；新增 `windows-shell` job（`npm run typecheck` + `npm test` + `cargo test --manifest-path src-tauri/Cargo.toml`）；两个 job 固定 `TZ=Asia/Shanghai`，避免本地日界测试随时区漂移。
- **理由**：审计发现 CI 只跑 typecheck/test，不构建、不碰 Rust/Windows，打包与桌面壳回归完全靠本地手测。
- **验证**：工作流是 YAML，无法在本机跑 GitHub Actions；本地等价命令 `npm run build`、`npm test`（174 条）、`cargo test`（8 条）均通过。
- **注意**：仓库尚未 push，CI 只在 push/PR 时触发；启用前先确认 runner 的 Rust/WebView2 依赖，失败时以本地结果为准再调。

### 2.63 Phase 2 起步：Zod 校验 + 打包运行时依赖（2026-11-09 晚）

- **Zod**：新增 `server/schemas.ts`（ChatSend / SettingsSave / ActionConfirm / ActionCancel / LanguageReview / ChatHistorySave）和 `parseBody()`；非法请求体直接 400（带字段路径），不再靠 `as SomeInput` 假类型。已接入 `/api/chat`、`/api/settings`、`/api/chat/history`、`/api/language/review`、`/api/actions/confirm`、`/api/actions/cancel`。
- **打包**：`zod` 是服务端运行时依赖，`build-app-resources.mjs` 现在会把 `node_modules/zod` 复制进 `resources/app/node_modules`；否则发布版 sidecar 启动会 `Cannot find package 'zod'`。
- **打包烟测**：用 `resources/app/node.exe` 启动 `server/index.mts`（临时数据目录 + 固定端口），`/api/health` 返回 200，确认资源布局与依赖都齐。
- **副作用**：`npm install zod` 顺带清掉了 `node_modules` 里 extraneous 的 `rrule`/`tslib`（审计项）。
- **验证**：`npm test` **178 条全过**（新增 4 条 400 校验）；typecheck、build、build:app、打包烟测通过。

### 2.64 Phase 2：第一个 routes 模块 + 视图判定收敛（2026-11-09 晚）

- **拆分模式**：新增 `server/http.ts`（统一 `json()`）、`server/errors.ts`（`HttpError`）、`server/validation.ts`（`parseBody`）、`server/routes/actions.ts`（`/api/actions`、`/api/actions/confirm`、`/api/actions/cancel`）。`index.mts` 现在只写一行 `if (await handleActionsRoute({ actionStore, readBody, executeAction }, ...)) return;`。
- **依赖注入约定**：routes 模块只做 HTTP/状态码，执行副作用（`executeAction`）和 `readBody` 由 index 注入，避免 routes 反向依赖巨大的 index.mts；后续 chat/language/calendar 按同一模式搬。
- **外语视图收敛**：把“课程优先于句式工作台”从组件内联判断抽成 `src/renderer/src/components/languageView.ts` 的 `resolveLanguageView()`，并新增 `tests/language-view.test.mts` 3 条（EAP/ACW 时句式页不显示、无课程时显示、普通词表不显示）。
- **验证**：`npm test` **181 条全过**；typecheck、build、build:app、打包态 `/api/health` + `/api/actions` 烟测通过。
- **未做**：组件测试依赖（vitest/testing-library/happy-dom）安装遇到 npm registry 卡顿，本轮中止未写入依赖；下一轮重试，或改用纯函数/HTTP 测试覆盖同类回归。

### 2.65 Phase 2：TanStack Query + Zustand 试点（2026-11-09 晚）

- **Query**：`main.tsx` 用 `QueryClientProvider` 包住 App；默认 `retry: 0`（本地服务没起来时不要假装重试）、`refetchOnWindowFocus: false`（避免切窗口打乱表单草稿）、`staleTime: 10s`。
- **FocusRoom 迁移**：`getFocus` 用 `useQuery`（`refetchInterval: 5000`）、`getSchedule` 单独 query（`staleTime: 30s`）；开始/暂停/继续/结束/放弃后用 `queryClient.setQueryData(['focus'], next)` 立即反映，完成绑定任务后 `invalidateQueries`；删掉手写 `load()` + `setInterval`。完成提示逻辑改成对 `focusQuery.data` 的 effect，行为不变。
- **Zustand**：新增 `src/renderer/src/store/focusPrefs.ts`（`kind` / `minutes` / `binding` + `persist` → `persona.focusPrefs`），刷新后记住上次选择；不存会话状态（仍在服务端 `focus_sessions`）。
- **验证**：typecheck、build、build:app 通过；`npm test` **181 条**不变；headless Edge 打开专注页实测显示 25:00、开始按钮、`/api/focus` 200、**0 console error**。
- **边界**：只迁移了专注房间；外语/日历/设置仍是手写 fetch，下一步再按同一模式铺开；组件测试依赖仍受 npm registry 影响，未加。

### 2.66 Phase 2：样式按房间拆文件（2026-11-09 晚）

- **拆分**：`src/renderer/src/styles.css` 从 8,102 行变成 8 行 `@import` 入口；按房间拆到 `styles/base.css`（基础/聊天）、`settings.css`（天气/设置/外观/亮色）、`rooms.css`（专注/日程）、`calendar.css`（日历 + FullCalendar）、`notes-onboarding.css`（随记/引导/行动/CSV）、`language.css`（外语全部）、`hainan.css`（海南 + 句式 + 全屏）。
- **顺序约束**：CSS 层叠依赖顺序，`@import` 顺序不能改；拆分脚本按 AST 找顶层 section 注释的起始行做切片，并校验拼接后与原文逐字节一致。
- **验证**：`npm run build` 产出的 CSS 仍是 `index-DhJIlrwn.css`、114.52 kB（与拆分前完全一致），说明选择器、顺序、内容都没变；`npm test` 181 条不受影响。
- **边界**：只拆文件，不改任何规则；`styles.css` 里的行号引用（文档/issue）会失效，后续以文件+选择器定位。

### 2.67 Phase 3：共享 WebView2 数据目录与里程碑重建（2026-11-09 晚）

- **问题**：安装版常驻内存约 1.15GB。定位到 `lib.rs` 给主窗/桌宠/气泡分别设置了 `webview`、`webview-pet`、`webview-bubble` 三个数据目录；微软文档明确“一个 user data folder = 一套 WebView2 进程组（browser/GPU/utility）”，三套目录就是三套进程组。
- **改动**：三个窗口改用同一个 `%LOCALAPPDATA%\PersonaHub\webview`；旧的 `webview-pet`/`webview-bubble` 不再创建（已存在的可手动删除，约 140MB 磁盘）。各窗口仍有自己的 renderer，透明窗/主题注入/拖拽/气泡都不依赖数据目录。
- **实测（同一台机器，安装版）**：改动前 WebView2 3 个配置目录 18 进程 **998.6MB** + Node 79.6MB + 宿主 72.8MB ≈ **1.15GB**；改动后 1 个配置目录 8 进程 **560.4MB** + Node ~93MB + 宿主 99.4MB ≈ **752.7MB**，约 **-35%**（-400MB）。
- **真机验证**：`tauri build --no-bundle` → `install-windows.ps1 -Launch`（18:41）；Win32 `EnumWindows` 确认 `Persona Hub`（可见）、`Persona Hub Pet`（可见）、`Persona Hub Bubble`（隐藏）三个窗口都存在；用 WebView2 远程调试连三个页面：主窗和桌宠都拿到 32 位 token，主窗带 token `/api/settings` **200**、不带 **401**，桌宠带 token `/api/focus` **200**，主窗 **0 console error**；主界面正常渲染（导航/联系人/Owl 人设/真实模型）。
- **便携包**：18:44 重打，917 项，41,696,710 字节（比之前多出的项主要是 `node_modules/zod`，服务端运行时依赖）；安装版 exe 与 release 哈希一致（`7F740A51…FAF9`）。
- **注意**：`PERSONA_API_TOKEN` 在发布版生效、开发版不设；删除旧 `webview-pet`/`webview-bubble` 只影响旧缓存，不影响数据。

### 2.68 数据主权：自动备份 + 一键恢复（2026-11-09 晚）

- **背景**：审计指出备份不含 `data/hainan`、`ielts-wrong.json`，导出不含练习/专注记录；恢复要退出应用手工拷文件，和“数据主权”承诺不符。
- **备份范围**：新增 `hainan/`（课程音频/原卷，约 52MB）与 `ielts-wrong.json`；仍不含 `.env`/Key、logs、旧备份、cache、exports。逻辑抽到 `server/backup.ts`，`index.mts` 只保留调用。
- **自动备份**：启动时 + 每 10 分钟检查，每天一份 `backups/auto-YYYY-MM-DD`，保留最近 7 天；**自动备份只带状态，不带 52MB 的 `hainan/`**，手动备份才带，避免每天多占 50MB。
- **恢复**：`POST /api/backup/restore` 只校验并写 `restore-pending.json`；下次启动时在任何 store 打开数据库之前，把当前条目移到 `backups/pre-restore-<时间>/` 再复制备份内容，成功后删除标记。设置 → 文件新增“从备份恢复（重启后生效）”下拉。
- **验证**：`tests/backup.test.mts` 4 条（范围/排除 Key、自动 7 天保留、恢复替换 + pre-restore、无标记返回 null）；`http-security` 新增自动备份存在、恢复登记 `restartRequired`、`../escape` 被拒；`npm test` **186 条全过**；typecheck/build/build:app 通过。
- **真机**：20:09 把新 `resources/app` 直接更新到安装目录（lib.rs 未变，exe 仍是 18:41），启动后 `data/backups/auto-2026-11-09` 自动生成，约 1.2MB（不含 hainan）。
- **边界**：恢复要重启应用才生效（不运行中替换 SQLite）；旧 `hainan` 若某份备份没带，恢复时保持现状不会被删。

### 2.69 Phase 3：房间按需加载（2026-11-09 晚）

- **问题**：所有房间静态 import，日历（FullCalendar + chinese-days）和外语都进主包；构建产物是单个 855KB JS，聊天为主的用户每次启动都要解析它们。
- **改动**：`App.tsx` 用 `React.lazy` 拆出 `FocusRoom` / `CalendarRoom` / `NotesRoom` / `LanguageRoom`，整段房间渲染包在 `Suspense` 里（fallback 是“正在打开房间…”）。聊天页保持同步加载。
- **构建结果**：主包 `index-*.js` 855.24→**347.20KB**（gzip 248.37→103.63KB）；`CalendarRoom` 333.83KB、`LanguageRoom` 166.46KB、`hainanWeek` 21.74KB、`FocusRoom` 21.00KB、`NotesRoom` 5.40KB 按需加载。
- **验证**：headless Edge 依次点开 专注/外语/日程/随记/对话，五个房间内容都正常渲染，**0 console error**；`npm test` 186 条不受影响。
- **边界**：CSS 仍由 `styles.css` 一次性加载（已按房间拆文件，但还没按房间拆分加载）；Tauri 首次打开某房间会有一次本地 chunk 读取（毫秒级）。

### 2.70 工程化：Biome + 打包烟测进 CI（2026-11-09 晚）

- **Biome**：`@biomejs/biome@2.6.6`；`biome.json` 打开 formatter + 少量安全规则（`noUnusedVariables`/`noUnreachable`/`noDoubleEquals`/`noExplicitAny`/`useConst`，都是 warn），不启用整套 React a11y/hooks 规则（当前还有 50+ 历史告警，另开批次处理）。脚本：`lint`（全量 151 文件）、`lint:staged`、`format`/`format:check`。
- **顺手修的真实告警**：`server/actions.ts` 未用的 `SCOPE_LABEL`、`server/language-store.ts` 未用的 `settings`、`FocusRoom` 未用的 `paused`、`scheduler.ts` 的 `let state`→`const`。`npm run lint` 现在 0 告警。
- **打包烟测**：新增 `scripts/verify-package.mjs` / `npm run verify:package`——用 `src-tauri/resources/app/node(.exe)` 启动打包后的 sidecar（临时数据目录 + 随机端口），断言 `/api/health`、`/`、`/pet.html`、`/bubble.html` 都返回 200；同时检查 `node_modules/zod` 已进包。
- **CI**：Ubuntu job 变成 `npm ci` → `typecheck` → `lint` → `build` → `build:app` → `verify:package` → `test`；Windows job 仍是 typecheck/test/cargo test。
- **验证**：`npm run lint` 0 告警；typecheck、build、build:app、`verify:package` 通过；`npm test` **186 条全过**。
- **未做**：`format:check` 还没接入 CI（全量格式会重排大量历史文件，单独一批做）；React a11y/hooks 规则暂不启用。

### 2.71 Phase 2：拆出 calendar 路由（2026-11-09 晚）

- **新增**：`server/routes/calendar.ts` 处理 `/api/calendar`（列表，含经期虚拟事件）、`/create`、`/update`、`/delete`、`/categories` 五个路由；依赖通过 `CalendarRouteContext` 注入（`calendarStore`/`readBody`/`loadSettings`/`periods`）。
- **index.mts**：删除对应 5 个 if 分支与不再使用的 `CalendarCategory`/`CalendarEventUpdateInput`/`CalendarEventDeleteInput`/`cycleCalendarEvents` 导入。
- **验证**：typecheck、lint（152 文件 0 告警）、`npm test` **186 条**（含既有 calendar 单次例外/CSV/HTTP 用例）、build、build:app、`verify:package` 全通过。
- **下一步**：language（32 路由）和 chat（流式 + 记忆/工具）分别单独拆，chat 改动面最大，放最后。

### 2.72 Phase 2：日历房间迁移 TanStack Query（2026-11-09 晚）

- **问题**：日历用 `load(start,end)` 无条件 `setSnapshot`，快速翻月时两次请求并发、谁后到谁生效，旧月份可能覆盖新月份（审计列的高危前端项）。
- **改动**：`CalendarRoom` 改成 `useQuery(['calendar', startISO, endISO])`；`schedule` 用独立的 `['schedule']`（与专注房间共享 30s stale）；`afterMutation` 改为 invalidate calendar + schedule；分类保存也走 invalidate。删掉手写 `load()` 与首挂载 effect。
- **踩坑**：`datesSet` 在渲染中会重复触发，直接 `setRange` 新对象会形成“渲染→datesSet→setRange”循环（React #185 最大更新深度）；现在用函数式更新，只有 start/end 变化才换 state。
- **验证**：headless Edge 打开日程：日历 42 格正常、连续点两次“下一月”后仍正常、**0 console error**；typecheck / lint（0 告警）/ `npm test` 186 / build / build:app / verify:package 全通过。

### 2.73 Phase 2：拆出 language 纯本地路由（2026-11-09 晚）

- **新增**：`server/routes/language.ts` 处理 24 个纯本地外语路由：`/api/language`、`/phrasebank`、`/state`、`/settings`、`/queue`、`/groups`、`/review`、`/add`、`/import`、`/import/preview`、`/decks*`、`/cards`、`/delete`、`/today`、`/materials*`、`/listening*`。依赖 `{ languageStore, readBody }`；`PHRASEBANK_WORDS`/`xlsxToTsv`/`listListeningDrills`/`checkListeningDrill` 的导入一起搬到路由文件。
- **index.mts**：3,339 → **2,966 行**；删除 24 个 if 分支和 10 个不再使用的 import。剩余 12 个外语路由（`/output*`、`/outputs`、`/errors`、`/weekly*`、`/reading/*`、`/writing/*`、`/writings`）因为依赖模型/阅读写作 helper，下一批再拆。
- **验证**：typecheck、lint（153 文件 0 告警）、`npm test` **186 条**（HTTP 外语用例全部走新路由）、build、build:app、verify:package 通过。

### 2.74 Phase 2：外语 32 个路由全部拆完（2026-11-09 晚）

- **新增**：`server/routes/language-ai.ts` 处理 `/api/language/output/prompt`、`/output`、`/outputs`、`/errors`（GET/POST）、`/weekly`、`/weekly/archive`、`/reading/generate`、`/reading/check`、`/writing/prompt`、`/writing/feedback`、`/writings` 共 12 个需要提示词/模型的路由；依赖注入 `loadSettings`、`resolveApiKey`、`budgetBlocked`、`budgetError`、`completeDeepSeek`、`languageMemoryClient`。
- **共享工具**：`clampText` 从 `index.mts` 抽到 `server/text.ts`；语言 helper 的导入从 `index.mts` 移除。
- **index.mts**：2,966 → **2,720 行**（起始 3,339），`/api/language` 分支已清零。
- **验证**：typecheck、lint（155 文件 0 告警）、`npm test` **186 条**、build、build:app、verify:package 全通过。

### 2.75 Phase 2：拆出 chat 历史/取消路由（2026-11-09 晚）

- **新增**：`server/routes/chat.ts` 处理 `/api/chat/history`（GET 分页 + POST 保存）、`/api/chat/history/clear`、`/api/cancel`；依赖注入 `clearChatHistory`、`loadChatHistory`、`saveChatHistory`、`historyStore`、`controllers`。
- **未动**：`POST /api/chat` 的流式主流程（`handleChat`，含记忆/工具/提示词/SSE）仍留在 `index.mts`，是最大的一块，下一批单独拆并补回归。
- **index.mts**：2,720 → **2,687 行**；`ChatHistorySaveSchema` 从 index 的 import 移走。
- **验证**：typecheck、lint（156 文件 0 告警）、`npm test` **186 条**、build、build:app、verify:package 通过。

### 2.76 Phase 2：拆出 data/settings 路由（2026-11-09 晚）

- **新增**：`server/routes/data.ts` 处理 13 个“数据层”路由：备份/恢复列表/导出/打开数据目录、设置读写、引导重置、清 Key、persona 文本、偏好读写、主题、天气搜索/天气、用量。
- **依赖注入**：`loadSettings`/`saveSettings`/`publicSettings`、`resetOnboarding`、`clearApiKey`、`getPersonaText`、`loadPreferences`/`savePreferences`、`usageSnapshot`、`backupData`/`listBackups`/`stageRestore`/`exportData`/`openDataDir`、`searchPlaces`/`ensureWeather`；index 里只是把现有函数包一层。
- **index.mts**：2,687 → **2,627 行**；`SettingsSaveSchema` 从 index import 移走。
- **验证**：typecheck、lint（157 文件 0 告警）、`npm test` **186 条**（HTTP 设置/备份/天气用例都走新路由）、build、build:app、verify:package 通过。

### 2.77 组件测试落地（2026-11-09 晚）

- **依赖**：前三次直连 registry 都卡住；改用 `--registry=https://registry.npmmirror.com` 后 5 分钟装完：`vitest@5.1.0`、`happy-dom@21.0.4`、`@testing-library/react@16.3.3`、`@testing-library/jest-dom@7.0.1`。
- **配置**：`vitest.config.mts`（`@vitejs/plugin-react`、`@shared` alias、`environment: happy-dom`、只收 `tests/ui/**/*.test.tsx`）；`tests/ui/setup.ts` 因为 `globals: false`，显式 `afterEach(cleanup)`。
- **测试**：`tests/ui/action-panel.test.tsx` 3 条——待确认时按钮回调 confirm、`executing` 显示“正在执行”且没有确认按钮、失败记录显示“没有执行”和预览。
- **脚本/CI**：`npm run test:ui`、`npm run test:all`；GitHub Actions 的 Ubuntu 与 Windows job 都加了 `npm run test:ui`；tsconfig 纳入 `tests/**/*.tsx`。
- **验证**：`npm run test:ui` 3 条通过；typecheck、lint（159 文件 0 告警）、`npm test` 186 条、build、verify:package 通过。
- **注意**：断言没有用 `toBeInTheDocument()`（jest-dom 的 vitest 类型增强在 tsc 下没生效），改用 `toBeTruthy()`；jest-dom 仍装着，后续可单独修类型。

### 2.78 发布版媒体 URL 补 token（2026-11-09 深夜）

- **现象**：安装版 外语 → 海南学习 → MOS 模考 → Reading，题面 3–9 页全部裂图，只剩 `MOS 模考第 N 页` 的 alt 文本；同一条链路上的 MOS 听力音频、雅思听力音频/PDF、阅读/写作页图也有同样风险。
- **根因**：2.61 的本地 API token 只覆盖了 `fetch`（`authHeaders()` 带 `X-Persona-Token`）和 EventSource（`withApiToken()` 放 query）。`<img>`、`<audio>`、外链 PDF 不能设置请求头，URL 仍是裸 `/api/...`；sidecar 的 `apiTokenOk()` 对所有 `/api/*` 生效，于是返回 401，浏览器显示裂图。开发版不设 token，所以此前 headless/开发测试看不出来。
- **修复**：新增 `src/renderer/src/apiUrl.ts`：`apiToken()` 读 `window.__PERSONA_API_TOKEN__`，`apiAssetUrl(path)` 在无 token 时原样返回、有 token 时追加 `?token=`（已有 `?` 时用 `&`）；`webLab.ts` 改为从这里导入 `apiToken`/`apiAssetUrl`，EventSource 继续走 query。
- **接入位置**：`HainanPanel` 的 MOS 页图 + 音频；`IeltsLibraryPanel` 的页图、`<audio>`、`new Audio()` probe、`/api/ielts/pdf` 外链；`IeltsReadingPanel` 的页图/答案页图 + PDF 外链；`IeltsWritingPanel` 的写作页图 + PDF 外链。没有改服务端鉴权策略，token 仍然保护所有 `/api`。
- **测试**：新增 `tests/ui/api-url.test.tsx` 2 条（无 token 原样返回；有 token 时 query 编码，含音频/PDF 无 query 的情况）；`npm run test:ui` **5 条**通过。
- **验证**：typecheck、lint（161 文件 0 告警）、`npm test` **186 条**、build、build:app、安装脚本通过。headless Edge 用临时数据目录 + `PERSONA_API_TOKEN` 实测 7 页图 `naturalWidth=893`；安装版重新安装后用 WebView2 CDP 实测同一路径：`/api/hainan/mos/page?n=3&token=…` 7 页全部 `complete=true / 893×1263`，音频 `src=/api/hainan/mos/audio?token=…`、`readyState=4`、`duration=833s`，0 裂图。
- **注意**：以后新增任何 `<img>`/`<audio>`/`<video>`/`<a href>` 形式的 `/api` 媒体 URL，必须用 `apiAssetUrl()`；裸 `/api/...` 只在开发版能加载，安装版会 401。

### 2.79 P0：/api/chat 流式主流程拆出（2026-11-09 深夜）

- **新增 `server/chat-stream.ts`（394 行）**：移入 `handleChatStream`、`demoReply`、`localTimeReply`、`toHistory`、`sse`、`streamLocalText`、`streamDeepSeek`。`buildSystemPrompt`、`weatherPrompt`、`notePromptLines`、`cyclePromptLines`、`actionLedgerLine`、`chatToolDefinitions`、`normalizeToolCall` 由 chat-stream 直接 import（纯函数），不再穿 index。
- **依赖清单（`ChatStreamContext`）**：
  - 会话/通道：`controllers`、`scheduledStore`；
  - 设置/人格：`loadSettings`、`resolveApiKey`、`getPersonaText`、`loadPreferences`、`ensureWeather`、`activePatches`；
  - 模块 store：`learning`、`memory`、`calendar`、`schedule`、`focus`、`language`、`cycle`、`note`、`action`（统一放在 `stores`）；
  - 预算/工具：`budgetBlocked`、`budgetError`、`actionContext`、`recordUsage`。
- **index 侧**：只构造一次 `chatStreamContext`；`recordChatUsage` 用同一个 `UsageStore` 记 tokens/费用并调 `maybeWarnBudget()`，避免聊天和其他模型调用分叉。`demoReply`/`toHistory` 仍从 chat-stream 导出，供 debug/learning 路由复用。
- **路由**：`routes/chat.ts` 新增 `POST /api/chat` 分支（`ChatSendSchema` → `handleChatStream`）；`ChatRouteContext` 增加 `stream`。index 里原来的内联 `/api/chat` 分支和 `parseBody`/`ChatSendSchema` import 已删除。
- **验收**：`npm run typecheck`、`npm run lint`（162 文件 0 告警）、`npm test` **190 条**、`npm run test:ui` 5 条、`npm run build`、`build:app`、`verify:package` 全过。
- **新增测试 `tests/chat-stream.test.mts`（4 条）**：`localTimeReply` 只拦时间/日期问句；`toHistory` 过滤主动/错误、保留最近 20 条、单条截断 4000；演示模式 `/api/chat` 返回 SSE `chunk` → `done`；`/api/cancel` 中止后仍正常收尾 `done`。
- **风险/边界**：
  - SSE 生命周期必须保持“先登记 controller + 写 SSE 头，`finally` 里 `controllers.delete` + `res.end()`”；`res.on('close')` 负责 abort，不能改成 `req.on('close')`。
  - 用量记账必须继续走 `recordUsage` 回调（唯一 `UsageStore`）；不要在 chat-stream 里 new 新的 store，否则预算/费用/80% 提醒会分叉。
  - 工具确认卡仍是 `onToolCalls` → `actionStore.propose/recordFailure`，只有确认后才执行；本轮演示模式/预算测试覆盖不到真实模型返回 tool_calls，接真 Key 时需要再点一次确认卡回归。
  - `streamDeepSeek` 仍保留“tools 请求失败 → 退回无 tools 普通聊天”的兜底，拆文件时不能丢。
  - `ChatSendInput` 的解析仍在路由层（`ChatSendSchema`），流函数只收已验证对象；不要绕过 Zod。

### 2.80 P1：Query/Zustand 铺到随记/外语/设置（2026-11-09 深夜）

- **随记（完整迁移）**：`NotesRoom` 列表改 `useQuery(['notes'])`；发布/编辑/删除改 `useMutation`，服务端返回整份 `NoteSnapshot` 后直接 `queryClient.setQueryData(['notes'], next)`，不再手动 `setSnapshot`；筛选 `all|visible|hidden` 移到 Zustand + persist（`src/renderer/src/store/notesPrefs.ts`，key `persona.notesPrefs`）。`loading` 用 `isPending`，错误合并 query/mutation。
- **外语（首屏 + 缓存）**：`LanguageRoom` 用 `useQuery(['language-state'])` 取首屏（`staleTime: 0`，重新进房间会重拉，避免用上次的 queue/form），首次数据用 `hydratedRef` 灌入 `form/queue/groups`；`['language-cards']`、`['language-today']` 独立查询，`refreshCards/refreshToday` 改成 `invalidateQueries`。设置/词表/加词/导入/删除返回的 `LanguageSnapshot` 用 `applySnapshot()` 合并回 `LanguageState`（保留 queue/groups/today/cards）；复习只更新 `stats`，队列仍由本地 `queue` 做“忘记重排”。
- **设置（文件页）**：备份列表改 `useQuery(['backups'], enabled: active==='files')`；立即备份/恢复改 `useMutation`，成功后 `invalidateQueries(['backups'])`；导出/清空/重置引导仍用本地 `fileBusyState`，两者合并成 `fileBusy`。
- **测试**：新增 `tests/ui/notes-room.test.tsx` 4 条（首屏加载、发布后缓存即时更新、删除、Zustand 筛选）；`npm run test:ui` 5 → **9 条**。
- **验证**：typecheck、lint（165 文件 0 告警）、`npm test` 190 条、`npm run test:ui` 9 条、`npm run build` 通过（主包 347→357KB，多出 Query middleware/Notes 的按需 chunk；外语 chunk 166.5→166.8KB）。headless Edge + 临时数据目录实测：随记发布后列表立即出现；外语选雅思→保存并开始→页签变 **词汇/听力/阅读/写作/复盘**，评分后进入下一张；设置→文件页备份下拉正常列出 `auto-*`；全程 0 console error。
- **风险/边界**：
  - `language-state` 是“手动写回 + 重进重拉”的缓存：**任何新的外语写接口都必须 `applySnapshot`/`setQueryData` 或 invalidate**，否则界面会停在旧数据；不要在该 key 上加自动轮询。
  - `applySnapshot` 只在已有缓存时合并（首屏前不会写）；首次进入仍必须由 `useQuery` 拉 `getLanguageState`，不能只靠 mutation 返回值。
  - 随记 mutation 的 `onSuccess` 使用变量 `input.id/visible` 生成提示，不要改成读闭包里的 `editingId`，否则连续操作可能提示错。
  - 设置页只迁了备份列表/备份/恢复；主设置表单仍由 App 的 settings/form 管，未改成全局 settings query（避免 onboardingVersion 缓存争议），后续要单独评估。

### 2.81 P1 外语回归测试 + 重进竞态修复（2026-11-09 深夜）

- **新增 `tests/ui/language-room.test.tsx` 3 条**：未配置时选雅思保存后出现雅思页签与队列；评分后队列前进并刷新 `['language-today']`；卸载重进时重拉 `['language-state']` 且不复用上次 queue。
- **发现并修复重进竞态**：重进房间时 React Query 会先返回上次缓存，如果 hydration 只判断 `hydratedRef`，会先灌入旧 queue 并把 ref 置 true，等 refetch 回来后不再灌新 queue（界面显示“已完成”但服务端还有 8 张卡）。现在 hydration 等 `stateQuery.isFetchedAfterMount === true`（本次挂载后的真实拉取完成）再灌 `form/queue/groups`；`staleTime: 0` 保证重进一定重拉。
- **验证**：`npm run test:ui` 9 → **12 条**；typecheck、lint（166 文件 0 告警）、build 通过；headless Edge 实测“外语 → 随记 → 外语”重进后显示新卡（`vent`），服务端 queue 8 张，0 console error。

### 2.82 P2 content pack 只读目录（2026-11-09 深夜）

- **新增 `server/content/catalog.ts`（130 行）**：Zod `ContentPackSchema` 定义 `{id, kind, title, description, language, version, source, license, entriesPath, count?, hidden?}`；`contentCatalog()` 从现有 `LANGUAGE_DECKS` + `HAINAN_EAP_WEEKS`/`HAINAN_ACW_WEEKS` 生成 **29 包**：5 个内置词表（cet4/daily/ielts/phrasebank/ja-n5）+ 12 个海南周词表（`hidden:true`）+ 12 个 EAP/ACW 周课程。不搬词表/课程数据，不读 `data/ielts-pages`/`data/hainan`。
- **新增 `server/routes/content.ts`**：`GET /api/content` → `{ packs, serverNow }`；index 里在 health 后调用，`index.mts` 2,434 → 2,437 行。
- **许可标注**：雅思 `MIT`（ielts-vocabulary + ipa-dict）；Phrasebank 标注 University of Manchester、仅个人学习；海南课程/词表标注仅本机个人学习、不进安装包/不对外分发。
- **测试**：新增 `tests/content.test.mts` 3 条（字段/id 唯一/入口、许可与 hidden、EAP/ACW 12 周课程）；`http-security` 新增 `GET /api/content` 1 条。`npm test` 190 → **194 条**。
- **验证**：typecheck、lint（169 文件 0 告警）、`npm test` 194 条、`npm run test:ui` 12 条、build、build:app、verify:package 全过。
- **风险/边界**：`entriesPath` 是仓库内路径/锚点，不是可 fetch URL；前端接入时按 `kind` 选择加载路径。不要在这个 catalog 里复制版权音频/PDF/课程文件；新增内容必须先补 source/license。海南周词表的 `hidden` 只是目录标记，不改变现有词表下拉行为。

### 2.83 P3 起步：L1 情节记忆表 + 纯函数（2026-11-09 深夜）

- **schema v2**：`memory.sqlite` 新增 `memory_episodes`（`namespace/room/title/summary/started_at/ended_at/source_refs/tags/sensitivity/status/created_at/updated_at`）与 `(status, ended_at)`、`(room, ended_at)` 索引；`schema_migrations` 记 v2，老库自动补记录（测试模拟 v1 库验证）。
- **新增 `server/memory-episodes.ts`**：`MemoryEpisode`/`EpisodeInput` 类型、`normalizeEpisodeInput`（标题/摘要/ISO 时间/结束≥开始/未来时间/标签去重/Sensitive 默认 `private/episodes`）、`episodeQueryTerms`（英文词 + 中文相邻 bigram）、`scoreEpisode`（0.6 相关性 + 0.2 标签 + 0.2 90 天衰减；无命中直接 0）、`selectEpisodes`（默认排除 sensitive/private 和 archived，可显式 `includeSensitive`）。
- **`MemoryStore`**：`episodes()`、`insertEpisode()`、`searchEpisodes()`；只写 L1 表，不写 `memories`/`memory_fts`/收件箱，不改 M0/M1 检索。
- **测试**：新增 `tests/memory-episodes.test.mts` 5 条（校验/评分/筛选/schema v2 + 老库迁移）；`tests/schema.test.mts` 版本断言 1 → 2。`npm test` 194 → **199 条**。
- **验证**：typecheck、lint（171 文件 0 告警）、`npm test` 199 条、`npm run test:ui` 12 条、build、build:app、verify:package 全过。
- **未接**：聊天摘要自动写入、`contextPack` 注入、用户查看/删除 UI；接入前不要把 L1 写进系统提示词。sensitive/private 默认不召回；只存摘要，不存原始聊天全文。

### 2.84 P3：聊天情节摘要写入（2026-11-09 深夜）

- **新增 `captureEpisodeFromMessages`**（`server/memory-episodes.ts`）：只取用户普通消息（过滤 assistant/主动/`[错误]`），标题取第一句 ≤40 字，摘要用用户消息以 `；` 拼接 ≤600 字，`startedAt/endedAt` 取整段消息时间，`sourceRefs` 保留消息 id；不调模型、不存原始全文。
- **写入点**：`POST /api/memory/extract` 在卡片整理成功后顺手写一条 L1 情节（有 `looksSexual`/`looksIntimate` 命中时 `sensitivity=sensitive`）；写入失败只 `console.error`，不影响卡片整理。`MemoryExtractResult` 增加可选 `episodeId`。
- **去重**：`MemoryStore.hasEpisodeOverlap()` 检查最近 20 条情节的 `source_refs`，窗口有重叠就跳过（12 条窗口 / 8 条触发下不会每轮写重复情节）。
- **测试**：`tests/memory-episodes.test.mts` 5 → 6 条（新增 capture 过滤/时间/来源/敏感标记；Store 的 source/overlap 断言）。`npm test` 199 → **200 条**。
- **验证**：typecheck、lint（171 文件 0 告警）、`npm test` 200 条、`npm run test:ui` 12 条、build、build:app、verify:package 全过。
- **边界**：这是本地摘要，不是模型改写；只写 `memory_episodes`，仍不进 `contextPack`/系统提示词。R18 关闭时 `safeMessages` 已先过滤；sensitive 情节默认不召回。手工“记住 X”也会走同一提取路径，注意不要把一次性寒暄当重要情节。

### 2.85 P3：contextPack 增加 L1 情节短行（未注入提示词）（2026-11-09 深夜）

- **`MemoryContextPack` 新增 `episodes: string[]`**：`MemoryStore.contextPack()` 用 `searchEpisodes(query, {limit:3})` 取最近 ≤3 条 normal 情节，格式 `[情节 | 起–止 | room] 标题：摘要`，单条截断 220 字；sensitive/private/archived 默认排除。
- **注意**：只作为 `/api/memory/context` 的返回字段，**没有**接进 `buildSystemPrompt`/聊天提示词；L1 仍不影响 M0/M1 卡片检索。
- **测试**：`tests/memory-episodes.test.mts` 补 contextPack 断言（命中情节/格式、sensitive 查询返回 0、无查询只回 normal）。`npm test` 200 条。
- **验证**：typecheck、lint（171 文件 0 告警）、`npm test` 200 条、`npm run test:ui` 12 条、build、build:app、verify:package 全过。
- **边界**：`episodes` 是数据，不是提示词；真要注入前先做预算/评测（敏感不召回、过期不召回、不能把一次性闲聊当情节）。

### 2.86 P4：拆出 focus 路由（2026-11-09 深夜）

- **新增 `server/routes/focus.ts`**：`GET /api/focus`、`POST /api/focus/start|pause|resume|finish` 搬到独立模块，依赖注入 `readBody/focusStore/scheduleStore`；`normalizeFocusTaskTitle` 跟着移走。
- **index.mts**：2,437 → **2,420 行**；删除 5 个内联 focus 分支和 `FocusStartInput/FocusFinishInput` import。
- **测试**：`http-security` 新增“专注路由拆分后仍可开始/暂停/继续/结束”1 条（taskTitle 绑定 + status 往返 + abandon 收尾）。`npm test` 200 → **201 条**。
- **验证**：typecheck、lint（172 文件 0 告警）、`npm test` 201 条、`npm run test:ui` 12 条、build、build:app、verify:package 全过。
- **边界**：`/api/schedule`、`/api/cycle`、`/api/notes` 仍在 index，下一步继续按依赖从少到多拆；每拆一组保持接口/错误文案不变。

### 2.87 P4：拆出 schedule/notes/cycle 路由（2026-11-09 深夜）

- **新增 `server/routes/schedule.ts`**：`GET /api/schedule`、`POST /api/schedule/create|update|delete`；依赖注入 `readBody/scheduleStore`。
- **新增 `server/routes/notes.ts`**：`GET /api/notes`、`POST /api/notes/create|update|delete`；仍用 index 注入的 `noteSnapshot` 保持 visibleCount/时间口径一致。
- **新增 `server/routes/cycle.ts`**：`GET /api/cycle`、`POST /api/cycle/create|update|delete|clear`；注入 `cycleSnapshot` 与 `persistLegacyPeriodStart`，写入后仍同步旧字段。
- **index.mts**：2,420 → **2,324 行**；删除 13 个内联分支和 5 个不再使用的类型 import。既有 schedule/notes/cycle 的 HTTP 测试继续覆盖，`npm test` 仍 **201 条**。
- **验证**：typecheck、lint（175 文件 0 告警）、`npm test` 201 条、`npm run test:ui` 12 条、build、build:app、verify:package 全过。
- **边界**：剩余 `/api/ielts`、`/api/hainan`、`/api/memory`、`/api/debug`、`/api/learning`、`/api/feedback`、`/api/proactive`、`/api/events`；接口/错误文案未改。

### 2.88 P4：拆出 learning 路由（2026-11-09 深夜）

- **新增 `server/routes/learning.ts`**：`POST /api/feedback`、`GET /api/learning`、`POST /api/learning/consolidate|compare|update` 全部搬出；依赖注入 `learningStore/loadSettings/resolveApiKey/budgetBlocked/budgetError/getPersonaText/activePatches/completeDeepSeek`。
- **index.mts**：2,324 → **2,229 行**；删除 5 个内联分支和 `FeedbackInput/CompareReplyInput/ExperienceUpdateInput/consolidateLearning/isSensitiveFeedback/toHistory` import。
- **测试**：`http-security` 新增“磨合路由拆分后反馈/快照/参数校验”1 条（feedback → learning snapshot、compare 缺参数 400、update 缺 id 400；不触发模型）。`npm test` 201 → **202 条**。
- **验证**：typecheck、lint（176 文件 0 告警）、`npm test` 202 条、`npm run test:ui` 12 条、build、build:app、verify:package 全过。
- **边界**：consolidate/compare 的真实模型分支未在测试里跑（避免网络/Key）；本次只验证参数校验和本地路径。剩余 `/api/ielts`、`/api/hainan`、`/api/memory`、`/api/debug`、`/api/feedback`（已拆）、`/api/proactive`、`/api/events`。

### 2.89 P4：拆出 memory 路由（2026-11-09 深夜）

- **新增 `server/routes/memory.ts`**：接管 `GET /api/memory`、`POST /api/memory/rebuild|context|demo|update|extract` 共 6 个；`extractingMemory` 串行锁随路由移走。
- **依赖注入**：`memoryStore/demoMemoryClient/loadSettings/resolveApiKey/budgetBlocked/budgetError/completeDeepSeek/loadChatHistory`；抽取逻辑（R18 过滤、Zod 前的输入整理、L1 情节摘要、`episodeId`）原样保留。
- **index.mts**：2,229 → **2,085 行**；删除 6 个内联分支和 `MemoryExtractInput/MemoryUpdateInput/MemoryContextInput/buildMemoryExtractionPrompt/looksSexual/looksIntimate/parseMemoryExtraction/captureEpisodeFromMessages` import。
- **测试**：`http-security` 新增“记忆路由拆分后 context/update/extract 早退路径”1 条（不触发模型）；给测试用 `DatabaseSync` 连接补 `busy_timeout=5000`，避免与 sidecar WAL checkpoint 瞬时锁。`npm test` 202 → **203 条**，连续两次全过。
- **验证**：typecheck、lint（177 文件 0 告警）、`npm test` 203 条、`npm run test:ui` 12 条、build、build:app、verify:package 全过。
- **边界**：extract 的模型分支仍未在自动测试里跑；只验证无消息早退。剩余 `/api/debug`、`/api/ielts`、`/api/hainan`、`/api/proactive`、`/api/events`。

### 2.90 P4：拆出 debug 路由（2026-11-09 深夜）

- **新增 `server/routes/debug.ts`**：接管 `GET /api/debug/patches` 与 `POST /api/debug/propose|preview|apply|revert|activate` 6 个；`demoProposal`/`parseProposal`/本地 `delay` 随路由移走。
- **依赖注入**：`loadSettings/resolveApiKey/budgetBlocked/budgetError/completeDeepSeek/getPersonaText/activePatches/listPatches/savePatch/deactivatePatch/activatePatch/publicSettings`；patch 文件读写仍由 index 的 helper 负责。
- **index.mts**：2,085 → **1,943 行**；删除 6 个内联分支、3 个 proposal helper 和 Debug/persona prompt import。
- **测试**：新增“调试路由拆分后 patch 列表/demo 提案/预览/应用/停用/启用”1 条（demo 模式，不调模型；结束时清掉生效 patch）。`npm test` 203 → **204 条**。
- **验证**：typecheck、lint（178 文件 0 告警）、`npm test` 204 条、`npm run test:ui` 12 条、build、build:app、verify:package 全过。
- **边界**：真实模型的 propose/preview 分支仍未自动测；剩余 `/api/ielts`、`/api/hainan`、`/api/proactive`、`/api/events`。

### 2.91 P4：拆出 proactive/events 路由（2026-11-09 深夜）

- **新增 `server/routes/proactive.ts`**：`GET /api/proactive`（最近主动消息）与 `GET /api/events`（SSE 订阅）搬到独立模块；依赖注入 `proactiveStore` 与 `originAllowed`。
- **CORS 行为保持**：SSE 仍只对白名单 Origin 回显 `Access-Control-Allow-Origin`，不改成 `*`；token 校验仍由 handleApi 统一做。
- **index.mts**：1,943 → **1,930 行**；删除两个内联分支。
- **验证**：既有 `api-token` 的 SSE query token 用例继续通过；typecheck、lint（179 文件 0 告警）、`npm test` 204 条、`npm run test:ui` 12 条、build、build:app、verify:package 全过。
- **边界**：剩余 `/api/ielts`（18 个）与 `/api/hainan`（7 个），都依赖本地文件/媒体/索引，下一轮单独处理。

### 2.92 P4：拆出 hainan 路由（2026-11-09 深夜）

- **新增 `server/routes/hainan.ts`**：接管 `GET /api/hainan/state`、`GET /api/hainan/mos/page|audio`、`POST /api/hainan/mos/grade|draft|writing`、`POST /api/hainan/assessment` 共 7 个。
- **媒体/路径行为不变**：页图只接受 n=1–13，读 `data/hainan/mos/pages/<n>.png`；音频读 `data/hainan/mos/listening.wav`；文件存在性检查后仍调用 index 的 `serveLocalFile`（Range/mime/token 都由原层处理），错误文案保持不变。
- **index.mts**：1,930 → **1,873 行**；删除 7 个内联分支和 `gradeHainanMos/newHainanMosAttempt` import。
- **验证**：既有 `http-security` 的 hainan state/grade/writing/page-missing 用例继续通过；typecheck、lint（180 文件 0 告警）、`npm test` 204 条、`npm run test:ui` 12 条、build、build:app、verify:package 全过。
- **剩余**：`/api/ielts`（18 个）是最后一大组，依赖本地文件/媒体/索引；留到下一目标。

### 2.93 P4：拆出 ielts 路由（P4 完成）（2026-11-09 深夜）

- **新增 `server/routes/ielts.ts`**：一次接管 17 个雅思路由：library/root、audio/pdf Range、page、check、reading/check、attempts GET/POST、reading/attempts、writing drafts/draft/review/reviews、wrong GET/POST。
- **路径/安全行为不变**：audio/pdf 仍用 `isUnderRoot` 限制在真题根目录；页图只接受 15–20 / Test 1–4 / page 1–200，读 `data/ielts-pages/<book>-<test>/<page>.png`；答案键仍只在服务端，`saveAttempt:false` 不写模考。
- **依赖注入**：`ieltsLibrary/ieltsWrong/languageStore/dataDir/serveLocalFile/loadSettings/resolveApiKey/budgetBlocked/budgetError/completeDeepSeek`；`isUnderRoot` 随路由移走。
- **index.mts**：1,873 → **1,589 行**（P4 起点 2,437，累计 -848）；除 `/api/health` 外已没有内联 API 路由。
- **验证**：既有 `http-security` 的 IELTS 扫描/Range/判分/草稿/页图/错题/root 用例继续通过；typecheck、lint（181 文件 0 告警）、`npm test` 204 条、`npm run test:ui` 12 条、build、build:app、verify:package 全过。
- **边界**：写作批改的真实模型分支仍未自动测（无 Key/避免调用），只覆盖 400/参数路径。

### 2.94 P5：设置页备份查询回归测试（2026-11-09 深夜）

- **新增 `tests/ui/settings-modal.test.tsx` 3 条**：`initialSection='files'` 下 `['backups']` 加载手动/自动项；立即备份 mutation 后显示“已备份到”并 invalidate 再拉列表；选择备份恢复后显示“退出重新打开后生效”。
- **覆盖到的迁移点**：`useQuery(['backups'], enabled: active==='files')`、`backupMutation`、`restoreMutation`、本地 `fileBusyState` 与 mutation pending 合并。
- **验证**：`npm run test:ui` 12 → **15 条**；typecheck、lint（182 文件 0 告警）、`npm test` 204 条、build、build:app、verify:package 全过。
- **边界**：设置页主表单仍是 App 的 `settings/form` 受控，不在这 3 条测试范围；CalendarRoom 组件测试仍缺。

### 2.95 P5：CalendarRoom 组件测试（2026-11-09 深夜）

- **新增 `tests/ui/calendar-room.test.tsx` 2 条**：用 mock FullCalendar 验证按当前 `range.start/range.end` 拉取 `['calendar', start, end]`，事件与日程任务都投影到 `events`；mock 触发 `datesSet` 换月后，`getCalendar` 第二次调用拿到新范围并切换 queryKey。
- **覆盖点**：`datesSet` 只在范围变化时 `setRange`（不循环）、`['schedule']` 任务投影、`getCalendar` 初次/换月参数。
- **验证**：`npm run test:ui` 15 → **17 条**；typecheck、lint（183 文件 0 告警）、`npm test` 204 条、build、build:app、verify:package 全过。
- **边界**：FullCalendar 本身用 mock，真实拖拽/缩放/月视图布局仍靠 headless/手工；测试重点是数据层与范围切换。

### 2.96 P3：L1 情节摘要可选注入提示词（2026-11-09 深夜）

- **新增设置 `memoryEpisodesEnabled`（默认 false）**：设置 → 记忆里勾选“把最近情节摘要注入聊天（实验）”。同时要求 `memoryEnabled` 为真，关闭记忆总开关时绝不会注入。
- **注入范围**：`chat-stream` 只在开关开启时取 `memoryStore.episodePromptLines(input.text, 2)`（最近 2 条 normal，敏感/私密/归档默认排除），作为 `buildSystemPrompt` 的 `episodeLines` 参数，新增【最近情节（只作背景）】段；不逐条复述、不当承诺。
- **默认行为不变**：开关默认 false，现有用户提示词不增加 token；`contextPack.episodes` 仍只是返回字段。
- **测试**：`memory-episodes` 补 `episodePromptLines` 命中/敏感排除；typecheck、lint（183 文件 0 告警）、`npm test` 204 条、`npm run test:ui` 17 条、build、build:app、verify:package 全过。
- **风险**：任何“摘要注入”仍可能把一次性闲聊带进 prompt；当前只取 2 条 + normal + 查询相关，默认关，需用户主动开。下一步可做注入前后对比/评测，或保持默认关。

### 2.97 P5：L1 注入回归 + 设置开关组件测试（2026-11-09 深夜）

- **`tests/memory-episodes.test.mts` 新增 1 条**：`buildSystemPrompt` 不传 `episodeLines` 时没有【最近情节】段；传入后包含情节行与“不要逐条复述”边界。
- **新增 `tests/ui/memory-settings.test.tsx` 2 条**：`memoryEpisodesEnabled` 默认不勾选、勾选后 `onFormChange({memoryEpisodesEnabled:true})`；已开启时 checkbox 为选中。
- **顺手 a11y**：InputPanel 正文区 `role="textbox"` + `aria-readonly` + `aria-label` + `tabIndex=0`，保留选中单词入词库的交互。
- **验证**：`npm test` 204 → **205 条**、`npm run test:ui` 17 → **19 条**；typecheck、lint（184 文件 0 告警）、build、build:app、verify:package 全过。
- **边界**：没有开启全部 a11y 规则；剩余 21 条 a11y 历史问题（autofocus/语义元素/aria 角色等）仍未清。

### 2.98 P5：开启 Biome a11y recommended（2026-11-09 深夜）

- **`biome.json`**：`linter.rules.a11y.recommended = true`，全仓 `npm run lint` 184 文件 **0 告警**。
- **真实修复**：Focus 进度条改 `role="progressbar"` + `aria-valuemin/max/now`（2 处）；Calendar 视图/密度分段加 `role="group"`；移除 Calendar 2 处、Onboarding 2 处 `autoFocus`（避免小屏/读屏一进来就弹键盘）。
- **明确豁免**：IELTS 页图 `onError` 兜底（3 文件，`biome-ignore-all`）；MOS/雅思听力音频无字幕轨（2 文件）；Notes 视觉卡片单选、InputPanel 只读正文 role=textbox、App 消息项/反馈行容器（内联 ignore，均写理由）。
- **验证**：`npx biome lint --only=a11y .` 185 文件 0 问题；`npm test` 205 条、`test:ui` 19 条、typecheck、lint、build、build:app、verify:package 全过。
- **剩余 P5**：全仓 `format:check` 仍有历史格式差异；未统一跑 `biome format --write`。

### 2.99 课程周次修正 + 课表重排 + EAP/ACW 补到第 15 周（2026-11-10）

- **问题**：旧模型 `HAINAN_WEEK5_START = 2026-11-02`（第 5 周）和课表导入的“行政周 1 = 9/7”都错了一周；用户更正：**行政周 6 = 国庆回来只有周四周五的那一周（10/5–10/11）= 课程第 2 周**。
- **口径**（`src/shared/hainan.ts`）：行政周 1 = **2026-08-31**；行政周 3 = 9/14 是课程第 1 周；行政周 4–5（9/21–10/4）没课；行政周 6 = 10/5 是第 2 周；之后课程周 = 行政周 − 4。**2026-11-10 = 行政周 11 = 课程第 7 周**。新增 `adminWeekForDate()`/`hainanWeekForAdminWeek()`/`adminWeekForHainanWeek()`/`hainanWeekRange()`，删掉 `HAINAN_CURRENT_WEEK`、`HAINAN_WEEK5_START`；`HAINAN_WEEK_COUNT` 6 → 15。
- **内容**：EAP/ACW 补到第 15 周（RW/LS/任务/词汇）。EAP 第 7–15 周按 Cloud Campus 周主题整理；ACW 第 7–13 周词汇从每周 H5P `content.content.json` 的 Dialogcards 取英文释义再翻中文（W7 网络 14 词、W8 Web 10、W9 软件工程 6、W10 安全 8、W11 云 13、W12 AI 8、W13 新兴趋势 9），第 14–15 周没有词汇互动书 → `vocab: []`。`HainanPanel` 周次条上限、空词汇提示、Poster 卡片（第 10 周起）和“行政周 N · 日期范围”副标题一起改。
- **本地日历**：141 条 `[课表导入]` 事件整体前移 7 天（行政周 3：9/21 → 9/14），`行政周 3` 备注“教学周前”改“教学周 1”；改前 `VACUUM INTO` 备份到 `data/backups/memory-before-timetable-shift-2026-11-10T08-40-23-473Z.sqlite`。11/9–15 现有 11 条（高数 3、线代 2、学术英语 3、实践 2、AI 选修 1）。
- **课表文件**：`四班课表最新.html` 加真实日期（行政周 1 = 8/31）、下拉项“行政周 N（M/D–M/D）· 教学周 N”、默认本周、“本周（今天 11/10）”标记；课程与日历一致（去掉体育/思政/军理/心理健康/军训，34 条规则 → 141 节）。
- **`.env` 规范**：用户把 Cloud Campus 账号写成了 `cloudcampus：…,password:…`，改成标准 `CLOUDCAMPUS_USER=` / `CLOUDCAMPUS_PASSWORD=`，`.env.example` 同步占位符；`.env` 仍在 `.gitignore`，值不写进仓库/文档/日志。
- **验证**：`npm test` 205 条全过、`npm run typecheck` 通过；headless Edge 截图确认课表显示“行政周 11 · 11/9–11/15 · 教学周 7 · 本周（今天 11/10）”与 11 节课；`tests/hainan.test.mts` 覆盖行政周 1/3/6/11、军训周/空档周为 null、第 15 周后为 null、`hainanWeekRange(7)` = 11/9–11/15。
- **边界**：第 14–15 周只有课程地图和任务，没有新词卡；课程周与行政周的换算只覆盖本学期 2026-2027-1；EOS 模考和 Cloud Campus 自动同步仍未做。

### 2.100 间隔感知：平时 0 token，24 小时清可见历史、不动记忆（2026-11-10）

- **问题**：模型只有被问“几点了”才有时间；隔几小时回来还接着旧话题。用户要求：历史 ≠ 记忆，历史是 app 里可见的聊天，超过 24 小时清掉；记忆按原样保留。
- **新增 `server/time-gap.ts`**：`gapSince(now, lastAt)` 本地算间隔，分四档（<30 分钟不加；30 分钟–2 小时一行；2–24 小时加“别直接接旧话题”；≥24 小时新的一段）；`durationText` / `lastSeenText` / `lastChatAt` 都是纯函数。
- **24 小时路径**：`ChatHistoryStore.rotate()` 把当前窗口归档后清空（不写 `clearedAt`，`加载更早` 仍可翻到）；`/api/chat` 先发 SSE `history_reset {clearedBefore, gapText}`，模型历史用 `[]`，提示词追加【时间间隔】；前端只保留本轮新消息并提示“记忆还在”。
- **记忆不动**：`memory` 卡片/情节、`memoryEnabled`、每 8 条整理规则都没改。
- **接入**：`ChatStreamContext.stores` 加 `chatHistory`；`ChatEvent` 加 `history_reset`；只改 `chat-stream.ts`、`chat-history.ts`、`time-gap.ts`、`index.mts`、`types.ts`、`App.tsx`。
- **验证**：`tests/time-gap.test.mts` 5 条 + `chat-history.test.mts` rotate 1 条；临时数据目录实测 3 天前两条消息 → 发“我回来了”收到 `history_reset`（gapText “2 天 23 小时”），`chat-archive/2026-11.jsonl` 有旧消息、`/api/chat/history` 变空；`npm test` 205 → **211 条**全过、typecheck/lint/build 通过。
- **边界**：阈值写死 30 分钟/2 小时/24 小时；主动消息不算“最后一条”；打开 app 不会立刻清屏，只有发消息时触发；跨时区按本机时区。

### 2.101 长会话聊天 400「history Too big」修复（2026-11-10）

- **现象**：聊天框报 `参数不合法：history Too big: expected array to have <=100 items`，整条消息发不出去。
- **原因**：前端 `startRequest` 把**整段可见历史**（上限 200/500 条）原样发给 `/api/chat`，而 `ChatSendSchema.history` 卡在 `.max(100)`；聊到第 101 条就必然 400。模型侧其实只用 `toHistory` 的最近 20 条。
- **修复**：前端只发 `history.slice(-40)`；服务端上限放宽到 **500**（= 聊天保留上限），501 条仍 400 当体积护栏。没动聊天存储/归档/记忆。
- **验证**：新增 HTTP 回归 2 条（150 条 → 200 + `done`；501 条 → 400）；打包后的服务端实测 150 条历史返回 200；`npm test` 211 → **213 条**全过、typecheck/lint/build 通过，已重装并启动。
- **边界**：模型上下文仍只看最近 20 条；发多一条也不会让模型“记得更多”，只是不再报错。

### 2.102 工具调用门槛 + 去重 + 静默兜底：修“说了提醒之后就不回别的消息”（2026-11-12）

- **现象**：让 AI 提醒收尾后，再发“好无聊，做点什么好呢”，只出一张任务确认卡、没有正文；连发两条都没回复。`action_log` 里同一条提醒被提了 3 次。
- **原因**：工具每轮都发（7 个 / 3.7k 字符），模型对闲聊也选了 `create_task`；工具只落库、不回传结果，模型不知道已提过；只给 tool_calls 没正文时，前端会删掉空助手气泡。
- **修复**：①`shouldOfferTools()` 按句门槛——带动作词，或上一句是问句且用户短答“行/好/可以/要”才挂工具；②`ActionStore.hasRecentDuplicate()` 24 小时内同标题+同到期不再出第二张卡；③模型只给 tool_calls 没正文时补一句本地提示；④提示词【行动账本】加“已确认过的不要重复提议，闲聊不要建任务”。
- **验证**：新增 `tests/tool-gating.test.mts` 1 条、`action-store` 去重 1 条；`npm test` 213 → **215 条**全过、typecheck/lint/build 通过；已重装并启动。
- **边界**：门槛是关键词级（隐式请求会先问一句“要我记一条吗”）；去重窗口 24h、按标题+到期；确认/执行流程没变。

### 2.103 工具时间兜底：过去的钟点滚到次日同一时刻（2026-11-12）

- **问题**：15:54 说“今晚 00:20”，模型把 `dueAt` 填成当天 00:20（已过去 15 小时），任务直接逾期、提醒不会再响。
- **修复**：`nextFutureWallClock()` 对带具体时间的到期/开始时间做确定性兜底——≤ 现在就按同一本地钟点往后滚整天（最多 7 天），日程 `endAt` 同天数平移；只有日期的仍按当天 09:00，不强行推。工具描述也写明“必须是未来时间，过了就落到下一个同一时刻”。
- **数据**：把那条任务从 11/12 00:20 改到 **11/13 00:20**，并清空 `reminded_at` 让提醒重新生效。
- **验证**：新增 1 条 actions 回归（过去 → 次日同一时刻；未来不动），reschedule 的同时刻用例改用未来时间；`npm test` 215 → **216 条**全过、typecheck/lint/build 通过；已重装启动。

### 2.104 行动卡可隐藏 + 取消失败刷新账本（2026-11-12）

- **问题**：已取消的确认卡还挂在“等你确认”里，点“取消”会报“已经处理过了”，然后卡片继续挡聊天。
- **修复**：①确认卡右上角加 **×**（`aria-label="隐藏这张卡"`），只从本地列表收起、不执行任何操作；②`cancelAction` 失败时重新 `getActions(10)`，让服务端已经处理过的旧卡自动消失。
- **验证**：`tests/ui/action-panel.test.tsx` 增加隐藏按钮回调断言（`test:ui` 22 条全过）、typecheck/build 通过；已重装启动。

### 2.105 外语“今天一屏”：一个池子、按表分段（2026-11-12）

- **问题**：词表下拉兼任模块切换/资料库/任务入口，每日任务按单个词表算，用户每天先选词表、且觉得清单机械。
- **改动**：外语默认落到 **今天页**（一句话 + 开始复习 N / 学新词 M + 课程一行 + 学习内容入口）；词表管理收进抽屉（在学/暂停/归档 + 权重）；`language_decks` 加 `state/weight`，迁移顺序修正（`ensureDeckPlanColumns` 必须最早）；新增 `/api/language/plan`、`/plan/session`、`/decks/plan`。复习按权重分段、不交错；新词按权重最大余额法；课程本周单独上限 6。
- **验证**：新增 1 条计划分配测试（8 个新词 → 雅思 6 / 日语 2，分段不交错），`npm test` 216 → **217 条**全过、typecheck/lint/build 通过；打包服务端实测 `/api/language/plan` 正常；已重装启动。
- **修复（同日）**：右栏选中「学术句式（Phrasebank）」时整条页签栏被隐藏，导致「今天」进不去。现在只有课程模式（EAP/ACW）隐藏页签；渲染顺序改为 今天 → 句式 → 其他，描述按页签优先。
- **未做**：重置复习进度（等用户确认后执行）、考试目标驱动、跨语言混合出卡。

### 2.106 外语层级修正：今天 / 练习 / 资料（2026-11-12 晚）

- **问题**：2.105 把「今天」做成了**词表下面的一个页签**，词表仍是根；用户要的是「今天」当管家、词表在它下面。
- **改动**：外语房间加**房间级页签**（今天 / 练习 / 资料，仅课程模式隐藏）：
  - **今天**（默认）：计划 + 复习/新词/课程三个独立入口 + “顺手做一段”跳练习页对应技能（听力/阅读/写作，按当前词表支持情况给）；
  - **练习**：= 原来的界面（词表下拉 + 词汇/听力/阅读/写作/复盘），位置和逻辑不变；
  - **资料**：`LibraryPanel` 管词表（在学/暂停/归档 + 权重 + 词数），不做题；加词/导入/新建仍在练习页右栏。
  - 词表页签不再含「今天」；`activeTab` 回退到 `vocab`；侧栏只在练习页显示（`is-hidden`）。
- **验证**：typecheck / lint / `test:ui` 22 条 / `npm test` 217 条 / build 通过；已重新打包安装并启动（21:50）。
- **注意（环境）**：华为「文件搬家」在 17:07 把桌面移到了 `D:\HuaweiMoveData\Users\6fish\Desktop`，仓库现在在 `D:\HuaweiMoveData\Users\6fish\Desktop\AI伙伴`；`C:\Users\6fish\Desktop\AI伙伴` 只剩一个空目录。

### 2.107 今天/资料页收掉右侧空档（2026-11-12 晚）

- **问题**：侧栏只是 `display:none`，`.language-room` 的网格仍保留 `minmax(300px,360px)` 第二列，今天页右边白留一块。
- **改动**：房间加 `is-no-side` 类（`roomTab !== 'practice'` 时），网格收成一列；今天页改成两栏：左侧计划、右侧“今天的小结”（复习 x/y、新词 x/y、连续、正确率、在学词表），≤1100px 自动堆叠；资料页也用满宽度。
- **验证**：typecheck / lint / `test:ui` 22 条 / build 通过；已重装启动（22:13）。

### 2.108 今天页视觉重做：居中一列 + 大动作卡（2026-11-12 深夜）

- **问题**：2.107 的两栏版仍然“空且丑”——右侧小结像一块浮卡、左侧只有两行小字，顶部还重复了一遍“外语练习”标题；在学词表显示成 `ielts · ja-n5` 原始 id。
- **改动**：
  - 今天/资料页**隐藏 `.lang-head`**（房间名左侧导航已有），页签直接顶到卡片顶部；
  - 今天页改成**居中一列**（`max-width:720`、`flex:1` + 垂直居中），左右留白成为设计而非空档；
  - 两张**大动作卡**（复习 / 新词）：大数字 + 标签 + 一句说明，主任务描边高亮；
  - 一行小字统计（复习 x/y · 新词 x/y · 连续 · 正确率），“顺手做一段”和在学词表都变成 chip；在学词表用 `decks` 里的**名称**而不是 id；
  - 资料页用满宽度。
- **验证**：typecheck / lint / `test:ui` 22 条 / build 通过；已重装启动（22:29）。

### 2.109 全屏适配：宽屏两栏 + 分表进度（2026-11-12 深夜）

- **问题**：2.108 的 720 居中列在 1920 全屏下四周留白过大，像“浮在中间”。
- **改动**：
  - 今天页改成**宽屏两栏**（计划 `1fr` + 分表进度 `260–320px`），`max-width:1400`、顶部对齐、`padding:24px 28px`；`≤1180px` 自动堆成单列（`grid-template-columns: minmax(0,1fr)`）；
  - 右侧新增**分表进度**：每个在学词表的“到期/新”余额（`/api/language/plan` 新增 `decks: [{deck,name,due,new,weight}]`），下面是今天的小结；
  - 溢出防护：所有网格列用 `minmax(0,1fr)`、词表名 `ellipsis`、chip 自动换行；动作卡两栏在小屏仍并排但可收缩。
- **验证**：`npm test` 217 条、typecheck / lint / `test:ui` 22 条 / build 通过；已重装启动（22:44）。

### 2.110 今天页改回单列通栏（2026-11-12 深夜）

- **问题**：2.109 的宽屏两栏在 1920 下仍然难看（左宽右窄、两块离得远）；用户要的是小屏那版单列。
- **改动**：`.lang-plan-page` 改为**单列 flex**（`max-width:1240` 居中、顶部对齐、`padding:20px 24px`），任何宽度都不再切两栏；「分表进度」变成通栏卡片，今天的四个数字放进卡内 **4 列指标行**（`≤620px` 变 2×2），不再是一长串 label/value。
- **验证**：typecheck / lint / `test:ui` 22 条 / build 通过；已重装启动（23:01）。

### 2.111 外语房间头：去掉重复标题、说明移到页签下、权重写清楚（2026-11-12 深夜）

- **改动**：
  - 删掉卡片里重复的 `<h2>外语练习</h2>`（左侧导航/顶栏已有）；`.lang-head` 整个去掉；
  - 页面说明（如“学术句式工作台…”）移到「今天 / 练习 / 资料」三个页签**下面**，和右侧的“复习往期 / 重新取一组”同一行（`.lang-room-head`）；
  - 今天/资料页仍不显示说明，保持干净；
  - 资料页的权重改成 **“新词权重”**，头部说明 + 行 `title` + 底部提示三处写清：数字越大分到的新词越多，**3 比 1 多、5 是上限**，且只影响新词、不影响复习。
- **验证**：typecheck / lint / `test:ui` 22 条 / build 通过；已重装启动（23:42）。

### 2.112 课程模式下三个房间页签常驻（2026-11-12 深夜）

- **问题**：进入 EAP/ACW 课程后房间页签被整条隐藏，只能靠右栏切词表退出，用户找不到「今天/练习/资料」。
- **改动**：页签始终渲染；课程算「练习」的子视图（课程中高亮“练习”），点任意页签都 `setCourse(null)` 退出课程再跳转。
- **验证**：typecheck / lint / `test:ui` 22 条 / build 通过；已重装启动（23:47）。

### 2.113 到点提醒不再静默吞掉（2026-11-13 凌晨）

- **现象**：11/13 00:20 的提醒没收到；任务 `due_at=2026-11-12T16:20Z`（=00:20 本地），`reminded_at` 却是 01:01:36（迟到 41 分钟）。
- **根因**：系统日志显示 **00:14:21 合盖进入现代待机、01:01:36 开盖恢复**；提醒到点时机器在睡眠，恢复后已迟到 41 分钟，旧的 30 分钟宽限把这条当“陈年提醒”静默标记，只写库不发送。
- **改动**：`REMIND_GRACE_MS(30min)` → `REMIND_SILENT_AFTER_MS(12h)`：12 小时内的迟到提醒照常补发（文案“已经过点了”，每次最多 3 条），超过 12 小时才静默标记；新增 `tests/reminder.test.mts`（晚 1 小时补发 / 晚 13 小时静默 / 未到不提醒 / 不重复）。
- **验证**：`npm test` 217 → **218 条**全过、lint 190 文件 0 告警、build 通过；重装后把该任务的 `reminded_at` 清空，01:31 已补发到 `proactive.json`（“「提醒千羽收尾：手机放到床以外」已经过点了。”）。
- **边界**：机器睡眠/关机期间应用无法唤醒系统发通知；要“合盖也响”只能靠 Windows 任务计划 + 系统通知，或别在提醒时间合盖。

### 2.114 外语：跨词表混合队列的卡片按自身语言显示（2026-11-13）

- **现象**：从“今天”点新词进练习，右栏词表是日语 N5，卡片却是英语 `abbreviation`；卡片上方的 汉字/假名/罗马音 怎么切都没变化。
- **根因**：今天的计划按权重把在学词表拼成一组（雅思 w3 + 日语 N5 w1，每日新词 8 = 雅思 6 + 日语 2），第一张是雅思的英语卡；但卡片区用 `settings.deck`（右栏选中/默认词表）判断语言，把日语开关套到了英语卡上，而 `cardFront` 对 `language=en` 的卡只返回单词本身，开关自然“失灵”。
- **改动**：`LanguageRoom` 卡片区改用卡片自身 `language`（`currentIsJapanese`）与卡片所属词表（`currentIsPhrase`）；卡片不属于右栏词表时卡头加来源标签 `.lang-deck-tag`（如“雅思”）；右栏词表仍是默认词表/加词目标，不随卡片变。`tests/ui/language-room.test.tsx` 增加回归用例：英语卡无日语开关且有“雅思”标签，翻到日语卡后开关出现、切“假名”生效。
- **验证**：`npm test` 218 通过、`npm run test:ui` 23 通过、`npm run typecheck` / `npm run lint` / `npm run build` 通过。

### 2.115 上游网络失败：重试 1 次 + 报错按原因分开（2026-11-17）

- **现象**：11/17 早上在校园网 JXL 上，聊天连续 `[错误] fetch failed`（08:54 三条、09:02 一条），换手机热点后立刻正常；当时游戏/微信正常，只有 DeepSeek 接口不通。
- **排查**：JXL 下后来实测 4 个解析 IP 的 443 全通、`curl` 401、带 Key 的 chat 200，说明是**连接后短窗口/瞬时网络失败**，不是封域名；原报错只有 undici 的 `fetch failed`，看不出 DNS、超时还是被重置。
- **改动**：新增 `server/upstream.ts`——`fetchWithRetry` 只在“还没拿到响应”的网络错误上重试 1 次（间隔 1.5s，用户取消立即放弃，已经出字后的流中断不重试）；`describeUpstreamError` 按 `error.cause.code` 分成 DNS 解析失败 / 连接被拒绝 / 连接被重置 / 连接超时 / 证书问题 / 网络不可达，认不出的码只报“网络请求失败（码）”，不概括成“被拦截”。`chat-stream.ts`（SSE）与 `index.mts`（非流式 `completeDeepSeek`）都改走它。
- **验证**：`npm test` 225 通过（新增 `tests/upstream.test.mts` 7 条：分诊文案 / 未知码不甩锅 / 重试成功 / 两次失败标记 / 取消不重试）；typecheck / lint / build 通过；已 `build:app` + 安装并重启。
- **边界**：持续断网（几十秒以上）重试救不了，只是不让“刚连上/开机第一条”白丢；`fetch failed` 没有 `cause.code` 时仍只能报“网络请求失败”。

### 2.116 历史消息带本地时间标签，修“把今早当成昨晚”（2026-11-17）

- **现象**：早上 08:54 发的三条“我草我草我想睡觉”和 10:01 的“还记得昨晚我们说了什么吗”，Owl 把 08:54 那批说成“昨晚”，被指正后改口“我记混了”。
- **根因**：系统提示词只有**【当前时间】**（现在几点），历史里每条消息只发 `role/content`、时间戳被丢掉，模型只能按顺序猜“昨晚/今早”。
- **改动**：`time-gap.ts` 加 `messageTimeLabel()`（今天 08:54 / 昨天 21:30 / 11 月 15 日 21:03 / 2025 年…）＋坏时间不加；`toHistory(history, now)` 给最近 20 条里的**用户消息**加 `[标签] ` 前缀，当前用户消息也带 `[今天 10:01]`；`persona.ts` 的【当前时间】加一句“以用户消息前的标签判断昨晚/今早，不要按顺序猜；回复里不要带标签”。
- **助手消息为什么不加**：先给全部消息都加了标签，实测模型会照着自己历史回复的格式，在回答开头也写 `[今天 10:09]`（加“不要带标签”的指令后仍然会）；改成只给用户消息加后，回答干净且照样能分清今早/昨晚。
- **成本**：用户消息前缀约 100 字符（约 60–80 token，占单轮 prompt 约 1%），标签不变时可缓存；不存在额外请求。
- **验证**：`npm test` 226 通过（新增时间标签用例，`toHistory` 用例改为断言“用户带标签、助手不带”与 4000 字截断）；typecheck / lint / build 通过；用真实 `chat.json` 预览正常；用“昨晚下棋 + 今早 08:54 想睡觉”的合成历史实调 `deepseek-flash`，回答把 `08:54/08:56/09:02` 归到“今早”、`21:31` 归到“昨晚”，且没有复述标签。

### 2.117 交接文档重写（2026-11-17）

- **背景**：上下文即将重置，需要让新会话“无遗漏”接手。`docs/HANDOVER.md` 第 0 节原本停在 2026-11-10，缺 11/12–11/17 的全部改动。
- **改动**：重写 §0——会话入口：当前状态、5 分钟开工命令与期望数字（226 / 23 / 192）、11/12–11/17 完成表（2.105–2.116）、未完成清单（**外语重置复习进度**为唯一明确需求、删除旧“今天的三件事”、顺手做入口、最近 7 天可选）、这次动过的关键文件与函数、用户拍板的产品规格（今天 > 练习/资料、复习与新词独立、权重语义、课程模式页签常驻）、环境（仓库路径会漂、数据/安装位置）、这次踩到的坑（PowerShell 改中文文件、测试文件要加进 package.json、中文 commit 用 -F、运行时别写 SQLite）以及用户偏好（先方案后代码、单列通栏、别把词表放回导航）。
- **验证**：文档人工核对；`npm test` 226 / `test:ui` 23 / lint 192 文件 0 告警 / typecheck 通过。

### 2.118 记忆注入补“最近事实”通道，core 改取最新（2026-11-17）

- **现象**：用户看 `memory.sqlite` 里 132 条记忆都在（`memories` 132 / `memory_fts` 132），但 app 里 Owl 说“昨晚具体聊了什么，我这边没有记录…记录到‘你给 Owl 起名’那段”。
- **排查**：把 `%LOCALAPPDATA%\PersonaHub\data` 的 `memory.sqlite*` 和 `memory/cards` 复制到临时目录，用真 `MemoryStore` 跑 `promptLines`：注入本身没断（`还记得昨晚我们说了什么吗` 返回 15 行 = core 12 + FTS 3），但有两处缺陷：
  - **缺陷 1**：`coreCards()` 是 `order by created_at asc limit 12`，18 条 active core 只进最老的 12 条，“AI 给用户起的称呼是千羽”“用户接受 AI 偶尔叫自己千羽”等 6 条新事实永远进不去；18 条全文只有 504 字，12 条上限纯属浪费。
  - **缺陷 2**：profile 卡片只靠 FTS，而查询就是用户这句“还记得昨晚我们说了什么吗”，bigram 命中不到刚写进库的小说设定/熬夜卡片，返回的三条是 11-12 的旧事实；11-17 02:00 刚写的卡片一条都没进。
  - 另确认：安装版 `server/*.ts` 与仓库逐文件 SHA256 一致，不是旧包问题；`chat.json` 按设计只给模型最近 20 条，昨晚对话早已出窗，所以“昨晚聊了什么”只能靠记忆。
- **改动**：`server/memory.ts`——`coreCards()` 改 `order by created_at desc`、上限 12 → 24（`CORE_CARD_LIMIT`）；新增 `recentProfileCards()`（最近 5 条 normal、排除 core/房间卡/敏感/R18）；`promptLines()` 把“最近事实”作为第三通道接在 FTS 之后，按整行去重。
- **验证**：`npm test` 231 通过（新增 `tests/memory-prompt.test.mts` 5 条：core 超过 12 条取最新 / 无关键词命中仍带最近事实 / 与 FTS 命中不重复 / 敏感不进最近通道 / 关闭记忆返回空）；typecheck、lint 通过；同一份临时副本重跑，`promptLines` 从 15 行变 26 行，含“凌晨两点多才睡”“小说设定讨论告一段落”“千羽”。**尚未装机**（安装版仍跑旧代码）。
- **边界**：“最近 5 条”是最近发生的**事实**，不是对话摘要；真要回答“昨晚聊了什么”，还得打开 `memoryEpisodesEnabled`（情节摘要，默认关、摘要为用户原话拼接）或调大聊天窗口。

### 2.119 记忆卡片按对话时间排序，修 createdAt 记成“整理时刻”（2026-11-17）

- **现象**：用户在 SQLite Viewer 里看 132 张卡片，顺序是乱的（第 1 条来自 17:22、第 2 条 16:38、第 4 条却来自 11-12），同一秒生成的一批卡还混着不同对话的内容。
- **根因**：`addCard` 把 `createdAt` 写成抽卡那一刻（`new Date()`），一次整理出的最多 5 张卡共享同一分钟；整理窗口又是客户端直接给的最近 12 条，可能横跨好几天（实测 11-10 08:48 那批里混着一条 11-06 12:41 的消息）。于是“对话时间”完全丢失，排序只能按整理批次，批次内再按文件名/rowid，看起来就是乱的。
- **改动**：
  1. `parseMemoryExtraction` 用 sourceRefs 对应消息的**最早**时间写 `createdAt`（`updatedAt` 仍是写入时间）；
  2. `addCard` 接受草稿里的 `createdAt`（`isoTime()` 校验，坏值退回 now）；
  3. `listCards` / `coreCards` / `recentProfileCards` / `search` 兜底统一 `order by created_at desc, id desc`，同一分钟不再随机；
  4. 新增 `extractionWindow()`：从最后一条往前取，遇到 >120 分钟的空档就停，不再把两段对话混进同一次整理；
  5. 新增 `scripts/repair-memory-timeline.mts`：按同样规则回填旧卡片（默认 dry-run；`--apply` 先把 `memory/cards` 备份到 `backups/memory-timeline-*`）。
- **执行**：对 `%LOCALAPPDATA%\PersonaHub\data` 跑了一次 `--apply`：132 张里 **119 张**改到对话时间，**13 张**没有可用来源消息（10-30/11-05/11-06 的旧卡，归档里找不到对应消息）保留写入时间。真实数据现在从 2026-11-17 01:55 一路排到 2026-10-30 08:40。
- **附带修**：整理提示词补了两条硬要求——只记“关于用户”的事，AI 自己的表态/语气/能力边界不入记忆（此前 core 里躺着“AI 表示自己没有恨和记仇的机制”这类卡，白占每轮的 core 名额）。
- **验证**：`npm test` 231 → 238（新增 `tests/memory-time.test.mts` 7 条：来源时间、坏时间回退、草稿时间、窗口切分、过滤主动/错误消息、同分钟兜底）；typecheck / lint 通过；重启后索引从 Markdown 重建，最近 14 条按对话时间倒序且内容正确。
- **边界**：同一分钟内的多张卡仍按 id 兜底（同一段对话本来就分不出先后）；13 张无来源卡保留写入时间，不会被误改。

### 2.120 记忆卡片三处收尾：AI 自身卡迁出、专注卡带时间、时间来源标注（2026-11-17）

- **背景**：2.119 之后用户提了三条：① 6 张“AI 自我介绍”卡不该占用户记忆名额；② 两次一样长的专注存成同一句话，分不出是哪次；③ 13 张查不到来源的卡要标“更早消息”。
- **改动**：
  1. **`global/ai` 命名空间**：3 张纯 AI 自述卡（“AI 喜欢看用户想明白的过程”“AI 对用户说用户很重要”“AI 表示自己没有恨和记仇的机制”）移入；`coreCards`/`recentProfileCards`/FTS 都不会取到，设置页靠 meta 里的 namespace 仍能看见。另外 3 张（称呼“千羽”、拒绝辱骂的边界、建议从写作入手）属于关系/边界/已发生事件，留在原层。
  2. **专注卡带结束时间**：文本改成 `11月5日 17:30 完成一次 25 分钟专注。`，`createdAt` 用事件发生时间、`timeSource: event`；已回填 3 张旧卡（两张 25 分钟现在能区分）。
  3. **`timeSource` 字段**：`message | event | write`。写成 frontmatter + `memories.time_source` 列；`write` 的卡在提示词里显示 `[更早消息]`，设置页标“更早消息（查不到来源时间）”。整理时模型没给 sourceRefs 就退回窗口起点时间，不再落到“整理时刻”。
- **踩坑**：`repair-memory-timeline.mts` 原来用 `replace 后 === 原文` 判断“有没有 createdAt 行”，值没变时被误判成缺行，于是每次重跑都追加一行 `createdAt`/`timeSource`（132 个文件全中）。已改成 `^createdAt:` 的 `test` 判断，并清理重复行、规范化正文空行；重跑显示 0 变更。
- **数据**：132 张 → `message` 119 / `event` 3 / `write` 10；namespace 分布 `global/profile` 98、`global/core` 20、`global/ai` 3、`global/sensitive` 4、`rooms/focus` 3、`rooms/language` 2、`rooms/calendar` 2。
- **验证**：`npm test` 238 → 242（新增：两种时间标注、窗口起点兜底、专注卡文本可区分）；typecheck / lint 通过；重启后 core 注入 15 条不含 `global/ai`，三张专注卡文本互不相同。
- **边界**：`global/ai` 目前只是“不注入”，没有单独的浏览分组（设置页按 namespace 文字区分）；`write` 的 10 张无法再补准确时间。

### 2.121 记忆主体改造：设计定稿，代码未写（2026-11-17）

- **背景**：用户在 15:10 的对话里问“那当时还说了什么”，AI 只能答“我这边只有那一条，别的没存”，由此指出一个根本问题：记忆的主体是**他（AI）**，不是“用户档案”；对话不是独白，他说的、答的、答应过的也应该被记住。
- **现状证据**：`memory_episodes` 24 条 `summary` 全部由用户消息拼接（`captureEpisodeFromMessages` 里 `filter(role === 'user')`）；`memories` 132 张卡按“关于用户”抽取；`chat.json`+`chat-archive` 已有 454 条消息可回溯。
- **已拍板**（用户确认）：记忆主体是 AI、可审可改；卡片只存**要点 + 消息 id**，原话留 `chat-archive`（“要保证不漏要点”）；情节摘要**接受调模型**；纪要 150–250 字可接受。
- **方案**：三层桶（cards / episodes / chat-archive）+ 卡片扩 `speaker/claim` + P0 先做“模型纪要 + 覆盖校验 + raw 回退”。
- **本次没有代码改动**，只落地文档：
  - `docs/HANDOVER.md` §0（0.0/0.1/0.2/0.3/0.4/0.8/0.11）：下一轮入口、逐项待办、坑；
  - `docs/MEMORY.md` §16：设计稿（三层、字段、P0 规格、护栏、未决）；
  - `docs/DECISIONS.md` D139：方向 + P0 accepted，P1/P2 proposed。
- **下一步（新会话第一件事）**：照 HANDOVER §0.11.4 实现 P0；先确认“AI 每条回复都要纪要还是只记关键”这个未决点。

### 2.122 记忆主体改造 P0：情节摘要改“模型纪要 + 覆盖校验 + raw 回退”（2026-11-17）

- **用户拍板**（15:46）：**他的每一条回复都要有一句纪要**（不是只记承诺/结论/建议），所以 assistant 消息也必须被至少一条 point 覆盖，寒暄也写一句（如“他应了一声”）；设计稿里的 `smalltalk` 因此取消。
- **schema v3**：`memory_episodes` 加 `summary_kind`（`raw|model`）和 `digest_json`（`{points[], open}`）；老库启动时自动加列（`migrateEpisodeColumns`），`schema_migrations` 记 v3；已有情节仍是 `raw`。
- **纯函数**（`server/memory-episodes.ts`）：`buildEpisodeDigestPrompt`（每行 `[id=…] 角色：内容`、明确“他的每条回复也要一句 text”、重试时补缺失 id）、`parseEpisodeDigest`（容忍 ```json 围栏与前后杂物，坏 JSON/坏形状返回 null）、`validateEpisodeDigest`（refs ⊆ 窗口 id；user 与 assistant 每条都必须被 point 覆盖；坏 refs 直接判不合格）、`formatEpisodeDigest`（`用户：…；他：…｜没聊完：…`，≤800 字）、`episodeDraftFromDigest`。
- **路由**（`POST /api/memory/extract`）：卡片整理之后，用**同一个 `extractionWindow` 窗口**（<2 条跳过）调一次 `deepseek-flash`（jsonMode、maxTokens 800、temperature 0.2、`usageKind='memory.episode'`）；解析/校验不过 → 带缺失 id 重试一次 → 仍不过、异常或预算不足 → `captureEpisodeFromMessages()` 回退 `raw`；窗口重叠去重不变。无 Key/演示模式本来就走不到这里（extract 先 400），但代码仍按“失败退 raw”处理。
- **注入**：`episodePromptLines` 对 model 情节输出 `[纪要 11-16 01:22 | chat] …`（600 字上限，避免后几条要点被截），raw 仍是 `[情节 | 起–止 | chat] 标题：摘要`（220 字）；开关仍是 `memoryEpisodesEnabled`（默认关）。
- **真实模型实测**：用 6 条合成对话（小说续篇讨论），真实 `deepseek-flash` 返回 6 条 point、user/ai 各 3 条全部覆盖，summary 164 字，含“主角没回去、结尾停在车站看手机”“从没露脸的消息切入”“今晚先写五百字”；覆盖校验 `ok`、`missing` 为空。另用临时数据目录起 4199 服务 + 真实 Key 调 `POST /api/memory/extract`：返回 `episodeId`，落库 `summary_kind=model`、summary 150 字、6 条 point（user/ai 各 3）全覆盖，卡片整理照常；测试数据已清理，未碰真实库。
- **验证**：`npm test` 242 → **248**（新增：digest 合法才 model、提示词含双方要求与重试缺失、解析坏形状、覆盖缺 user/缺 ai/坏 refs、格式化、草稿来源/标题、v3 列与 round-trip）；`npm run typecheck`、`npm run lint` 通过；`npm run build` / `build:app` 通过；15:52 因 `lib.rs` 未改，走资源热更新（停 app → 备份 `memory.sqlite*` → 替换 `install\app` → 重启），真实库 `schema_migrations` 升到 v3、`memory_episodes` 两列已加、24 条旧情节仍 `raw`，exe 未变。
- **边界**：P0 只动 `memory_episodes` + extract 路由，卡片语义与 `promptLines` 的 core/最近通道没动（那是 P1）；正常窗口（≤12 条）拼出来不会触发 800 字上限。

### 2.123 记忆整理改成“聊完一段再整理”（2026-11-17）

- **用户反馈**：问“P0 是每条都整理，还是聊完一段再整理”，并明确“推荐后者”。
- **旧行为**：客户端每 8 条普通消息触发一次，窗口取最近 12 条（>120 分钟空档切断）；P0 只换了窗口里的内容，没动触发时机。结果是长对话会在中途被整理，而且“每 8 条触发 + 12 条窗口 + 情节按来源去重”会在消息数不是 12 的倍数时漏掉中间几条（例如 9–12 条可能永远进不了任何情节）。
- **新行为**：
  1. **触发**：一段对话**安静满 120 分钟**才自动整理；隔了 2 小时以上才回来时，客户端先把上一段补整理。手动“整理记忆”仍随时可用（`force`，只整理最后 12 条、不推进自动游标）。
  2. **游标**：`memory_meta.extractCursorAt` 记“已整理到的最后一条消息时间”；服务端每次从游标之后取未整理的段，按 12 条切块、块与块首尾相接，最多 3 块/次。升级后首次调用只把游标设到最新一条（不重算 400+ 条历史）。
  3. **段落**：`splitChatSegments()` 按 >120 分钟空档切；“是否结束”由 `pendingChatSegments()` 用 `now - 最后一条 > 120 分钟` 判断。卡片和情节共用同一段窗口，不再各自挑窗口。
- **改动文件**：`server/memory.ts`（split/pending/cursor）、`server/routes/memory.ts`（按段循环 + force）、`src/renderer/src/App.tsx`（idle/回访触发）、`MemorySettings.tsx`（文案 + force）、`src/shared/types.ts`（`MemoryExtractInput.force`）。
- **实测**（临时数据目录 + 真实 Key，4199）：先放 4 条旧消息 → 第一次调用只建立游标、不重算；追加 2 条（14:00/14:01）后再调 → 只整理这 1 段、新增 1 张卡 + 1 条 model 情节（71 字，含他的回复），游标推进到 14:01；再调返回“这段对话还没结束”。
- **验证**：`npm test` 248 → **251**（新增：切段、游标过滤、closed 判定、游标存取）；typecheck、lint、build 通过；16:38 资源热更新并重启安装版（exe 未变），`extractCursorAt` 在下一次整理调用时建立。
- **边界**：自动整理只读 `chat.json`（最多保留 200/500 条），更早的归档不参与；升级前历史不重算；手动“整理记忆”只覆盖当前窗口最后 12 条。

### 2.124 记忆 P1：卡片记“谁说的/什么性质”，注入分组（2026-11-17）

- **用户拍板**（选择“记忆 P1”）：记忆主体是他（AI），他的承诺/立场/重要回答也要记，不是只记“关于用户”。
- **schema**：`memories` 加 `speaker`（`user|ai|both`，默认 `user`）与 `claim`（`fact|commitment|stance|exchange`，默认 `fact`），frontmatter 同步写；老卡自动加列并按“用户/事实”读，`memory-rebuild` 后字段还在（新增 round-trip 测试）。
- **抽取**：提示词允许四类 claim；他的话只在四个信号下生成——用户明确采纳 / 同一主题被反复追问 / 承诺或边界声明 / 用户提问且答案重要；他的话只存要点、不逐字复述。解析时 `speaker=ai` 但 claim 没给或给了 `fact` → 按 `stance` 处理；他的立场/问答落 `global/ai`（不进 core、不占 profile 名额），承诺仍按 layer 走（core 卡需收下才生效）。
- **注入**（`promptLines`）：分【我记得你说过】【我们约定过】【我记得我说过】；他的卡片只走 FTS（`global/ai`、`speaker=ai`），每轮最多 3 条、不进 core；`coreCards()` 排除 `speaker=ai`（承诺除外）。旧 `global/ai` 的 3 张卡没有 `speaker=ai`，保持 D138 的“不注入”，是否重归类待确认。
- **UI**：设置 → 记忆的卡片元信息显示“你说过/他说过/双方 · 事实/约定/立场/问答”。
- **附带修**：手动“整理记忆”（`force`）在全新库上会被“游标初始化”早退拦掉；现在 `force` 优先，升级后第一下也能整理当前窗口。
- **实测**（临时库 + 真实 Key，`force:true`）：6 条对话（写作拖延 → 建议 → 采纳 → 约定周日复盘）抽出 4 张卡：用户目标/采纳（user/fact/profile）、他的建议（ai/stance/global/ai）、双方约定（both/commitment/core candidate）；`promptLines` 输出【我记得你说过】2 条 +【我记得我说过】1 条（上限 3）。
- **验证**：`npm test` 251 → **254**（分组/每轮上限/解析/默认值/frontmatter 重建）；typecheck、lint、build 通过；16:55 资源热更新并重启安装版（exe 未变），真实库 `memories` 两列已加、133 张旧卡均是 `user/fact`（不重算）。
- **边界**：旧卡不自动改 speaker/claim；`global/ai` 旧卡未重归类；同 `speaker+claim` 的近义去重未做（P2）。

### 2.125 记忆 P2 第一刀：情节纪要列表（查看/展开原文/删除）（2026-11-17）

- **背景**：P0/P1 之后 `memory_episodes` 仍只能开 SQLite 看（HANDOVER §0.4 的 P2）。用户说“继续”后先做这一块。
- **接口**（`server/routes/memory.ts`）：
  - `GET /api/memory/episodes?limit=30` → `{ episodes: MemoryEpisodeView[] }`（标题/摘要/`summaryKind`/房间/起止/tags/敏感/来源 id）；
  - `GET /api/memory/episodes/:id/messages` → 按 `sourceRefs` 从 `chat.json` + 归档取回原文（时间排序，最多 120 条），用于“展开原文”；
  - `POST /api/memory/episodes/:id/delete` → 只删 L1 行，聊天原文仍在；
  - `MemoryStore.episodeById()` / `deleteEpisode()`。
- **UI**：设置 → 记忆底部新增“情节纪要（L1）”：标题、起止时间、房间、`模型纪要/原话拼接`、敏感标注、摘要；按钮“展开原文 / 收起原文”和“删除 → 确认删除”（两次点击才删）。
- **实测**（临时库 + 4199）：GET 列表返回 1 条；GET messages 按 refs 取回 2 条原文；POST delete 后列表为空，原文不删。
- **验证**：`npm test` 254 → **255**（按 id 取/删除/重复删除返回 false）；`npm run test:ui` 23 → **24**（列表/展开/两次删除）；typecheck、lint、build 通过；17:02 资源热更新并重启安装版（exe 未变），接口在临时库上已走通。
- **边界**：只展示 active 情节；`sourceRefs` 既不在 `chat.json` 也不在归档里的，展开时显示“找不到原文”；重算旧纪要、旧 `global/ai` 归类、同义去重仍未做。

### 2.126 重算旧纪要：24 条 raw → model（2026-11-17）

- **用户继续 P2 剩余项**：把 `memory_episodes` 里 24 条旧“用户原话拼接”重算成模型纪要。
- **脚本**：`scripts/recompute-episodes.mts`（`npm run episodes:recompute`）：默认 dry-run 只列目标；`--apply` 先备份 `memory.sqlite*` 到 `backups/manual-<时间>-before-episode-recompute/`；按 `sourceRefs` 从 `chat.json` + 归档取原文（<2 条跳过），用与 extract 相同的提示词/覆盖校验/重试一次，成功后 `MemoryStore.updateEpisodeDigest()`（只改摘要/`summary_kind`/`digest_json`，标题/来源/时间不动）。
- **执行**：停 app → dry-run（24/24 原文齐全）→ `--apply`：**24 条全部成功、0 跳过** → 重启 app。备份 `data/backups/manual-20261117T091833-before-episode-recompute/`。
- **结果**：`memory_episodes` 24 条全部 `model`；长度 min/median/max = 104/254/397 字；最新一条含“他说之前没刷新…让用户把多的部分说给他”，双方要点都在。
- **验证**：`npm test` 255 → **256**（`updateEpisodeDigest` 合法/坏输入/不存在 id）；`test:ui` 24 条；typecheck、lint、build 通过。
- **边界**：脚本直连 DeepSeek，**不写 `usage_log`**（不扣每日预算，估算约 ¥0.03–0.05）；原文不全的旧情节会跳过（本次没有）；重算后仍可在设置里单条删除。

### 2.127 记忆 P2 收尾：查重工具 + 旧 AI 卡决策（2026-11-17）

- **查重**：新增只读脚本 `scripts/find-duplicate-cards.mts`（`npm run cards:duplicates`）：先把 `memory.sqlite*` 复制到临时目录再查，按同 `speaker+claim` 的字符 bigram Jaccard 列候选，**不自动合并/删除**。
- **实测**：真实库 119 张 active normal 卡，≥0.5 只有 2 组，均为误报——① 11/5 17:58 与 17:30 两次 25 分钟专注（2.120 特意用结束时间区分）；② “口语期中”与“高数期中”两条不同重要日程。**没有真重复，无需合并**。
- **旧 `global/ai` 3 张卡**（AI 喜欢看用户想明白 / 用户很重要 / 没有恨和记仇机制）：保持 `user/fact` 与“不注入”。理由：重归类成 `stance` 后，“我记得我说过”在**空查询**时会带最近 3 条 → 这三条几乎每轮出现，属于自我描述/关系安抚，价值低且有自我强化风险（D138 的原意）。设置 → 记忆里仍能看到，只是不进提示词。
- **验证**：脚本只读、不调模型；typecheck、lint（197 文件）通过；`npm test` 256 / `test:ui` 24 不变。
- **结论**：P2 的“查重/旧卡归类”以“工具 + 明确不动作”收尾；记忆改造（P0–P2）到此结束，后续只在真实使用中按需调整。

### 2.128 外语复习进度重置（2026-11-17，用户“现在重置”）

- **授权**：用户明确说“现在重置，不用恢复注入”；`global/ai` 三张卡维持不注入（D141 补一句确认）。
- **范围**（按 HANDOVER §0.4）：清 `language_reviews`；`language_cards` 的 `state→new`、`due_at→现在`、`stability/difficulty/reps/lapses→0`、`last_review_at→null`、`group_no→0`。**保留**词条（1805 张）、自定义词表、输入/输出/练习记录、`language_decks`（在学/暂停/归档 + 权重，ielts 仍 active/3）。
- **脚本**：`scripts/reset-language-progress.mts`（`npm run language:reset-progress`，默认 dry-run；`--apply` 先 `VACUUM INTO` 备份）。
- **执行**：停 app → dry-run（学过 9 张 / 复习记录 9 条）→ `--apply`：清空 9 条记录、重置 1805 张卡 → 重启 app。备份 `data/backups/manual-20261117T095050-before-language-reset/memory.sqlite`。
- **验证**：只读副本确认 `language_reviews=0`、1805 张全 `new`、学过=0；`language_decks` 状态未变；app 17:50 重启。
- **边界**：本次按“口头确认 + 一次性执行”，没做设置页入口；以后要在设置里加“重置复习进度（两次确认）”，可直接复用这段 SQL。

### 2.129 全仓扫描一轮：修复 13 处 bug / 性能问题（2026-11-18 凌晨）

- **范围**：服务端 + 渲染层 + 脚本；两名只读审计 + 本人逐条复核。只改已确认、可回归的问题，大的重构（提醒投递顺序、聊天归档 O(n)）留待单项处理。
- **数据 / 安全**
  1. 删除重复日程 `scope=occurrence/following` 缺 `occurrenceStart` 时会静默删整个系列 → store 抛错、路由 400（测试）。
  2. 内置词表 `seedDeck` 每次 queue/plan/state 全量 upsert（雅思 1625 张 × 3 次/请求），且**删掉的词会被重新插回** → 加 `seeded:v1:<deck>` 标记，只灌一次（测试）。
  3. `repair-memory-timeline` 先写卡后备份 → 改为先备份再写，备份里是改前内容。
- **专注 / 提醒 / 日历**
  4. 重启后 12h 以上的 countup 一直 running，手动结束会把几天记成一次专注 → 启动时收敛为 abandoned（不补记，测试）。
  5. 日历提醒只补发 10 分钟 → 与任务提醒一致放宽到 12 小时（测试）。
  6. `3点15分后提醒我` 被当成 15 分钟后 → 带钟点先走绝对解析（没写“下午”时按字面 3:15，测试）。
  7. `calendar_reminder_log(created_at)` 补索引，避免每 20 秒全表 DELETE。
- **前端**
  8. 雅思写作自动保存失败会丢掉待保存草稿 → 失败时放回 pending；保存期间有新草稿时不再误显示“已保存”。
  9. 设置弹窗打开时 `settings` 变化会覆盖未保存的 form → 关闭弹窗后才同步。
  10. 词库删除卡后队列 index 不修正 → 按删除位置前移并 clamp，不再跳过下一张。
  11. `loadQueue` 无 catch → 失败提示并保留旧队列，不再静默 unhandled rejection。
  12. `cancelChat` 不看响应状态 → 失败抛错、停止按钮保留状态可重试；停止时清理空 assistant 占位，保存聊天时过滤空 assistant。
  13. `verify-package` 的 fail 用 `process.exit` → 改 throw，保证 finally 清理；专注页无会话时不再每秒重渲染；任务事件设为不可拖拽（不再拖了静默回弹）。
- **验证**：`npm test` 256 → **261**、`test:ui` 24、typecheck / lint（198 文件）/ build 通过；`build:app` + `verify:package` 通过；00:20 热更新重启安装版。
- **未修（已记入 HANDOVER 0.4）**：任务/日历提醒“先标记后投递”在 append 失败时会丢提醒（需拆 select/mark）；聊天归档每次全量解析（历史越长越慢）；`3点15分后` 不写“下午”时按字面 3:15，不推断 15:15。

### 2.130 交接文档刷新（2026-11-19，无代码）

- **背景**：上下文将满，用户要换新对话继续；要求把“现在做的、将来要做的、需要备注的”全部落到文档。校园网排查按用户指示暂停。
- **改动**（只动文档）：
  - 重写 `docs/HANDOVER.md` §0：0.0 现状与下一步、0.1 一句话状态、0.2 开工命令 + **当前数据快照**（chat 200 + 归档 288、memories 138、episodes 28 全 model、language 1805 全 new、关键设置与 schema v3）、0.3 版本表补 2.130、0.4 待办重排（外语三收尾 → 审计两项 → 大模块等拍板）、0.5 关键文件、0.7 环境与热更新流程、0.8 新增 8 条坑、0.9 偏好、0.10 校园网暂停、0.11 记忆改造标记已完成、0.12 新会话检查清单。
  - 明确三条边界：校园网暂停；旧 `global/ai` 不恢复注入（D141）；外语重置已执行（2.128）不要重复。
- **验证**：2026-11-19 14:02 复跑 `typecheck` / `lint`（198 文件）/ `npm test`（261）/ `test:ui`（24）全过；`git status` 干净。
- **下一步**：按 HANDOVER §0.4 从“删练习页旧‘今天的三件事’面板”开始。

### 2.131 大管家视角：其他房间记忆 + 主动消息进聊天提示词（2026-11-22）

- **背景**：用户要求 AI 像“大管家”一样知道全部记忆，包括其他房间的情况和自己代发过的主动消息；此前聊天只注入 `rooms/chat` + global，主动消息也不在 `chat.json` 里。
- **改动**：
  - `MemoryStore.householdLines(query, limit=10)`：只读 `rooms/*`（排除 `rooms/chat`、`rooms/demo`）的 active/normal/visible/r18=0 卡；每房间最新 2 条 + 当前句子 FTS 命中的更早卡，最多 10 条，带房间/日期标签，单条 140 字。
  - `ProactiveStore.promptLines(limit=8)`：最近 8 条主动消息，带本地时间与类型（天气/饭点/提醒/网络/系统/经期）。
  - `buildSystemPrompt` 新增【其他房间的记忆（只作背景）】【你之前主动发过的消息（应用代发）】两段；`chat-stream` 真实模型分支传入；`ChatStreamStores` 增加 `proactive`。
  - 私密/敏感/R18/candidate/archived/hidden 仍不进普通聊天；`rooms/chat` 仍走原有 `promptLines`，不重复。
- **验证**：`npm test` **261 → 263**（新增大管家过滤、主动消息提示词）、`test:ui` 24、typecheck、lint（198 文件）通过；未跑真实模型（避免花钱）。
- **注意**：安装版要重新 `npm run build` + 重装/打包才吃到这段提示词；只改 `persona.md` 不会生效。

### 2.132 写作模块设计稿（2026-11-22，无代码）

- **背景**：用户与 AI 讨论“新建日常写作模块（写小说/文学）”，要求先调研社区实践、再一次性问清所有不确定项。已用 23 个选择题 + 4 个补充确认收敛。
- **决定**：新房间「写作」；书架 + 单作品工作区；项目→卷/幕→章→场景；场景节拍 + Fixed/Flexible/Undefined；SQLite 主 + Markdown 导出；CodeMirror；完整 Codex 分两期；简单情节线；阅读放「输入」页；AI 只做评论/头脑风暴、只侧栏；不做修订 UI、不做第三方插件、不做云同步。
- **多作品**：三本不是同一世界观，全部按 `project_id` 隔离；不做共享 Codex；AI 只读当前作品，全局聊天只读摘要 + 当前作品正文（若开启）。
- **文档**：新增 [`docs/WRITING_MODULE.md`](WRITING_MODULE.md)（信息架构、术语词典、数据模型、AI/记忆边界、分期、验收、风险）；README 文档导航补链接。
- **未做**：任何代码/UI/表结构；Phase 1 从书架 + 项目树 + CodeMirror + 自动保存 + Markdown 导出开始。

### 2.133 写作模块 Phase 1 落地（2026-11-23）

- **范围**：新房间「写作」；书架（新建/打开/归档/删除）→ 单作品工作区；项目→卷/幕→章→场景树；CodeMirror Markdown 编辑器 + 900ms 自动保存；场景节拍、Fixed/Flexible/Undefined；字数；Markdown 目录版/单文件/TXT 导出；写作词典 + 首次/按需解释。
- **数据**：`writing_projects/parts/chapters/scenes/beats` 在 `memory.sqlite`；所有子表带 `project_id`，查询/导出按作品隔离；不做修订表，不做 Codex/情节/阅读（Phase 2）。
- **服务**：`server/writing-store.ts`、`server/routes/writing.ts`；`index.mts` 挂载；`/api/writing/*` 见 API A11.7。
- **前端**：`WritingRoom/Shelf/Workspace/Tree/Editor/GlossaryPanel` + `writingGlossary.ts` + `styles/writing.css`；`App.tsx` 房间栏加「写作」。
- **验证**：`npm test` **263 → 267**（新增 `tests/writing.test.mts` 4 条：项目隔离/自动建章/字数/节拍/删除守卫/导出）；`test:ui` 24；`typecheck`、`lint`（210 文件）、`build` 通过；临时数据目录 HTTP 实测创建/保存/读取/Markdown 导出。
- **未做**：Codex（人物/地点/物品/势力/概念 + 关系/自定义字段）、简单情节线、阅读输入、每日目标/连续天数、AI 侧栏、大管家写作摘要；Phase 2/3。
- **注意**：导出写在 `data/exports/writing/`；不做修订 UI；`window.prompt` 目前用于新建/改名，后续可换成正式对话框。

### 2.134 交接刷新：写作 Phase 1 与下一步（2026-11-23，无代码）

- **背景**：用户上下文将满，换新对话继续；要求把当前工作、将来待办、注意事项全部写进交接文档。
- **改动**（只动文档）：
  - `docs/HANDOVER.md` §0 重写：§0.0 现状/下一步 + 5 条别再问；§0.1 一句话状态；§0.2 开工命令与数据快照；§0.3 最近 2.131–2.134；§0.4 待办重排（写作 Phase 1 验收 → Phase 2 Codex/情节/阅读/目标 → Phase 3 AI → 旧待办）；§0.5 关键文件；§0.6 写作产品规格；§0.7 环境/热更新；§0.8 新增 21–27 条坑；§0.9 写作偏好；§0.11.9 大管家视角；§0.12 写作模块专节；§0.13 检查清单。
  - 明确：写作 Phase 1 代码完成但安装版未热更新（2.135 已热更新并验收）；真实 data 还没有写作作品；三本不是同一世界观、不做共享 Codex；不迁移旧随记；不做修订/插件/同步。
- **验证**：文档改动，无代码；当前基线仍是 `npm test` 267 / `test:ui` 24 / lint 210 / typecheck / build 通过。
- **下一步**：按 HANDOVER §0.4 第 1 条先热更新安装版验收写作，再开 Phase 2。**已完成，见 2.135。**

### 2.135 写作 Phase 1 安装版验收 + 切作品正文回显修复（2026-11-23）

- **背景**：按 HANDOVER §0.4 第 1 条热更新安装版并验收写作 Phase 1；验收中发现“切到另一本再切回来，正文变成空白、字数归 0”。
- **原因**：`WritingWorkspace` 的作品详情 query 默认 `staleTime 10s` 且缓存 5 分钟；重新打开作品时先命中旧快照（新建时的空场景）。`activeSceneId` 仍是同一个场景 id，初始化 effect 判定“场景还在”就不重填编辑器，后台 refetch 回来的正文也就没进编辑器。
- **修复**：作品详情 query 设 `staleTime: 0` + `gcTime: 0`，离开工作区即丢快照，重开一定重新拉；书架列表 query 设 `staleTime: 0`，写完返回书架立即重算字数/最近编辑。只改查询策略，不改保存协议。
- **安装版验收**（`%LOCALAPPDATA%\PersonaHub\app`，资源热更新，exe 未变）：
  - 新建甲/乙/丙三本 → 分别输入正文 → 900ms 自动保存；甲两场 6+8=14 字，乙/丙各 5 字。
  - 切场景（第一场 ↔ 场景二）正文不丢；切作品（乙→甲）只看到自己的树和正文；三本按 `project_id` 隔离。
  - 导出 Markdown 目录到 `data/exports/writing/验收甲-<时间>/`，`index.md` 目录 2 场，逐场景文件内容正确，不含乙/丙正文。
  - 关闭 App 重开，甲仍是 14 字 / 2 场 / 正文完整。
  - 验收用作品与导出目录已删除；真实 `writing_projects/scenes/beats` 归零。
- **验证**：`npm test` 267、`test:ui` 24、`typecheck`、`lint`（210 文件）、`build` 全过；安装版用 headless CDP 实测，不是只跑源码。
- **未做**：没有新增自动化测试（写作 UI 仍无组件测试）；`window.prompt`、跨章拖拽等 Phase 1 打磨项仍在 HANDOVER §0.4。

### 2.136 写作树 UX：标题/备注、图标居中、多本文案（2026-11-23）

- **背景**：用户在安装版里看到写作树后提了四点：章名前多出的「章」、× 不居中、文案写死“三本作品”、章节/场景标题不能方便地改名和写备注。
- **树结构**：
  - 删掉章节行前的「章」前缀；卷仍保留「卷 / 未分卷」标识。
  - `.writing-tree-icon.danger` 重置全局 `button.danger` 的胶囊内边距/红底，树里删除键固定 20×20，`inline-flex` 居中；× 不再偏下。
- **文案**：书架空状态和工作区检查器由“三本作品”改为“多本作品”；隔离仍按 `project_id`。
- **标题/备注**：
  - 章节：点章节名或标题旁的编辑入口，打开内联表单，可改标题、写备注（存 `writing_chapters.synopsis`）。
  - 场景：场景行新增 ✎，选中场景后可改标题、写备注（存 `writing_scenes.synopsis`）；编辑器顶部的场景名同步更新。
  - 保存按 `id` 调 `updateChapter/updateScene`，标题/备注变更不改 id、父子关系、正文和字数；备注只显示在树里，不进正文、不进 Markdown 导出。
  - 有备注的章节/场景在树里显示一行省略预览；打开编辑表单时隐藏预览。
  - 文本编辑时禁用该节点的拖拽，避免选字变成拖拽排序。
- **测试**：`tests/writing.test.mts` 增加断言——改名后 scene id / chapterId / project id / 正文 / 字数不变，章备注写入 `synopsis`。
- **验证**：`npm test` 267、`test:ui` 24、`typecheck`、`lint`（210 文件）、`build`（WritingRoom 307.63KB）全过；安装版 CDP 验收：章/场改名+备注、重开仍在、正文和 11 字不变、图标 20×20 居中。验收项目已删；用户自己的「无名之诗」「灿烂千阳」未改动。

### 2.137 聊天消息重启后顺序翻转（2026-11-23）

- **现象**：用户截图里 AI 回复排在自己的提问上面；同一段对话在重启（尤其刚更新后）更常出现。
- **原因**：`startRequest` 用同一个 `now` 同时生成 user 和 assistant 的 `createdAt`；`chat.json` 加载时按 `createdAt` 排序，同一毫秒再按随机 `id` 兜底，assistant 的 UUID 较小时就排到 user 前面。前端把这版顺序保存回 `chat.json` 后，之后每次重启都稳定复现。天气快捷回复也用了同一个 `now`。
- **修复**：
  - 新增 `src/shared/chat-order.ts`：`compareChatMessages()` 同毫秒按“用户先、AI 后”；`stabilizeChatOrder()` 把旧同毫秒记录按用户在前重排并把后一条 +1ms；`nextChatTimes()` 给新消息返回两个严格递增时间。
  - 服务端 `chat-history.ts` 的加载、归档、保存合并全部改用同一套排序；旧 `chat.json` 在加载时自动修复，保存后写回。
  - 前端 `App.tsx` 的 `mergeMessages` 用同一比较器；`startRequest` 和天气快捷回复改用 `nextChatTimes`，不再共用 `now`。
- **验证**：
  - 新增测试 `聊天排序：同一毫秒的用户提问与回复，重启后仍用户在前`（先写反序旧文件，确认加载/保存后 user 在前、assistant +1ms）。
  - 用真实 `chat.json` 的只读副本验证：60 条里原有 15 对反序，修复后 0 对；截图那对“但是是不是太少了 / 是少了……”变成用户在前。
  - 安装版重启后真实 `chat.json` 反向对数 0，界面同一对顺序为「你 16:50」→「Owl 16:50」。
- **数据**：只调整消息顺序和同毫秒的 +1ms 时间戳，不删改聊天内容；`chat.json` 由应用正常保存。

### 2.138 让聊天知道写作房间存在（2026-11-24）

- **现象**：用户问“你能看到我新增的写作模块吗”，AI 回答“写作模块还没接进来”。
- **原因**：`server/persona.ts` 的能力边界还停留在“聊天 + 记忆 + 专注 + 日历/日程 + 外语词汇”，完全没提写作房间；`chat-stream` 的模块状态也只汇总日历/日程/专注/外语/经期，没有写作。模型不是故意装傻，是提示词里确实没有。
- **修复**：
  - `WritingStore.summaryLines()`：只取书架元信息——作品名、字数、场景数；不取正文、简介、备注。
  - `ChatStreamStores` 增加 `writing`，`chat-stream` 把它并入 `moduleLines`；`server/index.mts` 接线。
  - 能力边界补上“写作房间（书架 + 单作品工作区）”，并明确“正文/设定/备注不进聊天，只能看元信息；不要说自己看不到写作模块，也不要说还没接进来”。
  - `【今天的状态】` 说明写作那条只有元信息、不能声称看过正文。
- **验证**：
  - 用真实 `memory.sqlite` 只读副本跑 `summaryLines()`：`写作房间：《无名之诗》0 字 / 1 场；《灿烂千阳》0 字 / 1 场。`
  - `tests/writing.test.mts` 断言摘要含作品名、不含正文；`tests/memory-episodes.test.mts` 断言提示词含写作房间、模块段和“不要声称看过正文”。
  - `npm test` 268、`test:ui` 24、typecheck、lint（211 文件）、build 全过。
- **边界**：正文仍不进全局聊天/记忆；写作侧栏 AI、按作品读取正文仍是 Phase 3。

### 2.139 三本作品导入 + Codex/情节线/大纲（2026-11-24）

- **导入范围**（真实库，原有空作品复用，未改 id）：
  - 《未命名》：13 章 / 37 场 / 26,809 字；Codex 21 条；正文约 3.1 万字符，`targetWords=100000`。
  - 《灿烂千阳》：6 章 / 27 场 / 11,059 字；Codex 35 条；主正文取游戏剧本，演出指令/※注释进场景备注，4 处选择支拆 A/B 平行场景，★补写算正文；番外只收《虹桥之环》《孤儿院》《关于名字》。
  - 《无名之诗》：3 章 / 6 场 / 3,508 字；Codex 20 条；三篇随笔进正文，歌谣/随记/档案进 Codex。
  - 每本自动建一条「主线」情节线，章节挂成事件（13/6/3 个）。
- **正文保真**：
  - 导入脚本逐场生成 SHA256/字数报告；真实库复核：未命名 37 场 0 mismatch，灿烂/无名 0 mismatch，舞台指令残留 0，`白景岚/白意岗/陆舟` 残留 0。
  - 未命名按作者授权统一 `白景岚/白意岗→白意岚`、`陆舟→黎舟`；明显作者批注剥离到 notes（49 条），其余保留。
  - 备份：`data/backups/manual-2026-11-24T02-15-55-before-writing-import/`；报告/源文件/清单：`data/imports/2026-11-24T02-15-55/`。
- **规划层**：
  - Codex：`writing_codex_entries/relations/scene_links`；人物/地点/势力/概念/物品 + 别名/摘要/详情/自定义字段/关系/场景关联；右栏「设定」可增删改查和加关系。
  - 情节线：`writing_plotlines/plot_events`；主线/支线、状态、颜色、事件挂章节/场景；右栏「情节」。
  - 状态/标签/大纲：章/场新增 `status`、`tags`；右栏「大纲」按章列场景，可改状态和标签；场景新增独立 `notes`（与 synopsis 分开）。
  - 窄屏（≤1180px）：右栏不占列，顶部「规划」打开 360px 抽屉；默认 1100 窗口下编辑器 538px，不再被右栏挤窄。
  - 修复：情节线圆点用了 `main` 类名，和全局 `.main` 布局冲突，全屏时被拉成横条；改为 `is-main/is-sub`，圆点恢复 7×7，标题不再竖排；情节简介 textarea 自动增高，选择支场景备注补“选择支即时反馈，随后汇合”说明。
  - 全部查询/写操作带 `project_id`；三本 Codex/情节线互不串。
- **验证**：`npm test` 269（新增 Codex/情节/标签隔离测试）、`test:ui` 24、typecheck、lint（214 文件）、build（WritingRoom 324.61KB）全过；安装版 CDP 实测书架 3 本、未命名 13 章/37 场、Codex 21 条、情节 13 事件、大纲 13 章，验收用临时设定/事件/标签已清理。
- **未做 / 待确认**：每日目标/阅读/搜索/写作侧栏 AI 下一轮；《灿烂千阳》世界观资料、孙闻卿改名细节（已按顾清和 + 旧名别名）、王屹辰发色（按红发）、未导入三篇番外的矛盾等待作者确认；《未命名》第一/二章是否改用废稿里更晚的版本待确认。

### 2.140 灿烂千阳选择支合并 + 孙闻卿改名（2026-11-24）

- **背景**：用户觉得“一句话一个场景”太碎；要求把 A/B 选项合并进上一个场景。
- **合并**：3 个选择点、6 个单句分支场景并入父场景正文：
  - `LA-0372 小队房间`、`迟到的道歉`、`回到房间` 三场末尾追加 `——— A：… ———`、`——— B：… ———` 两段；
  - 父场景 notes 保留选择题干/演出指令，并追加“AB 互斥，阅读时二选一”的合并说明；
  - 删除 6 个分支场景，灿烂千阳从 27 场→**21 场**，字数 11,059→**11,109**（新增分隔标签）。
- **改名**：按作者确认，`孙闻卿` 在正文/notes/章节 synopsis 中统一替换为 `顾清和`；Codex 条目仍是“顾清和（别名：孙闻卿）”，不丢旧名。
- **备份/报告**：
  - `data/backups/manual-2026-11-24T02-48-34-before-branch-merge/`
  - `data/backups/manual-2026-11-24T02-48-55-before-guqinghe-rename/`
  - `data/imports/2026-11-24T02-15-55/merge-branches.json`、`rename-guqinghe.json`
- **验证**：灿烂 21 场、0 个 `· A/B：` 场景；正文含全部原 A/B 文本；旧名残留 0；未命名/无名不受影响。
- **书架归档按钮**：加 `white-space:nowrap` + `flex:0 0 auto`，卡片宽窄不同也不会把“归档”竖排；hover 提示“收起不删除，可在归档区移回”。

### 2.141 专注模式版心加宽（2026-11-24）

- **现象**：点「专注」后编辑器只占 max-width 860px，1920 屏两侧空白很大，不像 Word 的版心。
- **修复**：编辑器宽度改为 CSS 变量 `--writing-editor-max-width`；普通模式仍 860px，专注模式 `min(1200px, 88vw)`。
- **效果**：1536px 视口下正文 1200px、编辑窗格 1224px，文字/页面约 78%，接近 Word 1 英寸页边距的版心比例；1100 窗口仍随窗格自适应，不溢出。
- 改动：`WritingEditor.tsx`、`writing.css`；typecheck/lint/build 通过。

### 2.142 真专注 + 选区对比度 + 字号（2026-11-24）

- **真专注**：专注模式此前只隐藏左右栏，房间顶栏、书顶栏、场景头、节拍仍占上半屏。现在：
  - 隐藏 `.topbar`、左侧房间栏、`.writing-topbar`、`.writing-editor-head`、`.writing-beats`；
  - 编辑区铺满窗口，左上角浮动「退出专注 Esc」，底部保留场景梗概/保存状态；
  - `Esc` 退出专注；专注下字号条保留。
- **选区太亮**：CodeMirror `drawSelection` 默认浅色 `#d7d4f0` 覆盖了主题；给 writingTheme 加 `{ dark: true }`，并用 `.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground` 的同等特异性 + `!important` 改成深紫 `color-mix(accent 34%, #000 66%)`；全站 `::selection` 同步变暗，白字可读。
- **字号**：
  - 未选中：字号条改**全局字号 + 之后输入**，存 `localStorage['writing-font-size']`（默认 16，14–32）；
  - 选中文字：只改选区，范围存在 `writing_scenes.font_ranges` JSON（`{from,to,size}`），不往 Markdown 正文塞 HTML；
  - 编辑时范围随 `changes.mapPos` 平移；保存走 `scene/save` 的 `fontRanges`，重开仍生效；
  - 导出/字数不受影响；正文保持纯 Markdown。
- **数据**：`writing_scenes` 新增 `font_ranges text not null default '[]'`（`ensureColumn` 迁移）；`WritingScene.fontRanges`、`WritingSceneSaveInput.fontRanges`。
- **验证**：选中全文改 24px 后 19 个 mark、API 范围 `{from:0,to:1544,size:24}`；重载后 18 个 mark 仍为 24px；未选中改 20px 后 `.cm-content` 20px 且 localStorage=20；清理回 16px/[]。截图 `24-selection-dark.png`、`25-font-persisted.png`。
- `npm test` 269、`test:ui` 24、typecheck、lint（214 文件）、build（WritingRoom 327.43KB）通过。

### 2.143 本作品搜索（2026-11-24）

- **入口**：写作顶栏「搜索」；`Ctrl+F` 也可打开；只搜当前 `project_id`。
- **范围**：章节名、场景名、梗概、正文；正文先去 Markdown 标记再匹配，结果带上下文片段并高亮关键词。
- **交互**：点结果切到对应场景；正文命中时选中第一处并滚到居中；标题/梗概命中只切场景。空查询/无结果有提示；Esc/点遮罩关闭。
- **实现**：`src/shared/writingSearch.ts`（纯函数）+ `WritingWorkspace` 搜索面板；`WritingEditorHandle.revealText()`；无新表/API，详情已按 project 加载。
- **测试**：新增「本作品搜索命中正文/标题，不串作品」；总计 270 条。
- **验证**：灿烂搜「温续」返回 6 条正文结果；点第一条切到「LA-0372 小队房间」，选中「温续」；`Ctrl+F` 可重开；无结果提示正常。

### 2.144 灿烂人物澄清 + 未命名版本对比（2026-11-24）

- **作者确认**：
  - 曲千羽瞳色：海蓝色（人物档案旧写黑瞳，以海蓝为准）。
  - 王屹辰瞳色：待定（档案旧写绿色，不再当结论；发色仍红）。
  - 魏淮安母亲去世年龄：作者口述“大概 5 岁……？我也忘了”，Codex 暂记「约 5 岁（待确认）」，旧 3 岁说保留。
  - 无名之诗：待定，未改。
- **未导入三篇**：`灿烂千阳\结尾篇\0372.docx`、`再见。.docx`、`圣诞快乐！.docx`；已导入番外仍是虹桥/孤儿院/关于名字。
- **《未命名》版本对比**：已生成到 `C:\Users\6fish\Desktop\未命名版本对比\`：
  - `对比.html` 左右并排；
  - 第一/二章当前导入、废稿更晚、根目录原稿 `.txt`；
  - 行级 `.diff` 与 `说明.md`（来源时间、字符数、相似度）。
  - 数据：第一章 2744 字（当前=根目录）vs 废稿 2864；第二章 2667（当前）vs 根目录 3682 vs 废稿 3412；第二章差异主要是作者批注/碎碎念被剥离，不是正文丢失。
- **Codex 备份**：`data\backups\manual-2026-11-24T13-10-33-before-codex-clarify/`；报告 `imports/2026-11-24T02-15-55/codex-clarify-2026-11-24.json`。
- **验证**：270 条测试、24 UI、lint 215 文件、build（WritingRoom 331.37KB）通过。

### 2.145 每日目标/连续天数 + 阅读输入（2026-11-24）

- **每日目标**：
  - `writing_projects.daily_goal`（0=不设）；`writing_daily_stats(project_id, day, words)` 按本地日记录**新增字数**；只累计正向 delta，删字/改字不扣当天。
  - `GET /api/writing/stats?projectId=` 返回今日字数、目标、连续天数、最近 30 天；顶栏「今日 0 / 500 字 · 连续 0 天」，达标变色；作品面板可改目标（`window.prompt`）。
  - 导入的历史正文不计入统计（表为空，之后只记新写的正向 delta）。
- **阅读输入**：
  - `writing_readings`（书名/作者/状态/摘抄/为什么抄/读完感受），按 `project_id` 隔离；右栏「阅读」页签可增删改查。
  - API：`GET /api/writing/readings?projectId=`、`reading/create|update|delete`。
- **验证**：测试新增「每日字数目标与阅读输入按 project_id 隔离」；灿烂设 500 目标后顶栏显示 `今日 0 / 500`；新建测试阅读记录后 API 五字段正确，截图见 `27-reading-panel.png` / `28-reading-visible.png`；测试数据已清理、目标恢复 0。
- `npm test` 271、`test:ui` 24、typecheck、lint（216 文件）、build（WritingRoom 336.72KB）通过。

### 2.146 写作侧栏 AI（2026-11-24）

- **入口**：右栏「AI」页签；两种模式「评论/修改建议」「头脑风暴」，快捷问题 + 自由输入；结果显示在侧栏，可复制。
- **上下文**：只取当前 `project_id` 的当前场景正文（最多 14000 字）、章/前场梗概、场景节拍、本场备注、作品简介，以及本作品 Codex 中与本场关联或名字命中的条目（最多 8 条）；不带其他作品/全局聊天/记忆/随记。
- **边界**：AI 只回复建议，不改正文、不写 `memory_events`/`rooms/writing`、不进聊天；用量走 `writing_ai` 计入预算；无 API Key/演示模式/预算用完会明确报错。
- **接口**：`POST /api/writing/ai`，`{ projectId, sceneId, mode:'review'|'brainstorm', prompt? }` → `{ text, model, mode }`；`completeDeepSeek` 复用主服务，`max_tokens=1400`。
- **验证**：真实模型在《灿烂千阳》第一场跑「这段节奏哪里拖了？」返回具体段落/重复动作建议；截图 `29-ai-sidebar.png`；新增纯函数测试「AI 上下文只含当前作品/场景」（272 条）。
- **未做**：大管家写作摘要/复盘、写作专用 R18 单独开关（当前沿用全局 R18 设置，不额外注入）。
- `npm test` 272、`test:ui` 24、typecheck、lint（218 文件）、build 通过。

### 2.147 写作摘要进记忆 + 复盘页（2026-11-24）

- **大管家写作摘要**：
  - 新增 `server/modules/writing.ts`（`rooms/writing`、`writing.daily`）并注册到 MemoryStore/worker。
  - `WritingStore.saveScene` 正向字数后（5 分钟节流）发 `writing.daily`，payload 只有作品名/今日字数/总字数/连续/目标/章场名；worker 同作品同日只更新一张 candidate，不写正文/句子/设定详情。
  - 全局聊天 `summaryLines()` 增加“今日写《…》N 字 / 目标、连续 Z 天”；卡片需在设置 → 记忆收件箱批准后才进大管家长期记忆。
- **复盘页**：顶栏「复盘」打开：
  - 总字数/目标、今日、连续、完成场景/章；
  - 近 30 天每日新增柱状图（达标高亮、目标虚线）、今日目标进度；
  - 无每日记录时提示“导入的旧正文不计入曲线”；不做修订/正文评价。
- **验证**：真实保存测试项目 25 字 → `rooms/writing` 生成 candidate「今天 25 字（目标 10）…」，清理卡片/作品；复盘面板 30 根柱、指标正常（截图 `30-review.png`）。
- `npm test` 273、`test:ui` 24、typecheck、lint（220 文件）、build（WritingRoom 343.39KB）通过。

### 2.148 外语三个小收尾 + 归档缓存（2026-11-24）

- **外语**：
  - 练习页旧文案“先看今天的三件事…”去掉，今天页仍保留“今天的三件事”，不再重复指向。
  - `顺手做一段` 改为按 `plan.decks` 里实际在学的词表决定入口（IELTS/句式→听/读/写，日语→读/写，英语→听力）。
  - 复盘加最近 7 天复习小柱图；`LanguageWeekly` 新增 `days:[{day,reviews}]`，服务端按本地日聚合 `language_reviews`。
- **审计遗留 / 聊天归档性能**：
  - `ChatHistoryStore.readAllArchive()` 按归档文件 `(文件名, mtime, size)` 缓存解析结果；`archivedMessages/hasEarlier/翻页` 不再每次全量 `JSON.parse`，新增归档文件或文件变化时自动失效。
  - 提醒投递顺序已确认无需改：`scheduled.ts` 先 `proactive.append` 再 `ack`。
- **验证**：typecheck/lint 通过；`LanguageWeekly.days` 7 项；归档缓存命中后翻页仍正确；`npm test` 273、`test:ui` 24、build 通过。

### 2.149 写作对话框：window.prompt 全部换成正式对话框（2026-11-25）

- **背景**：Phase 1 的 `window.prompt` 是临时方案，新建卷/章/场景、改名、作品设置（原来连弹 3 次 prompt）、每日目标都靠浏览器原生框；样式不受主题控制，也不能一次改多个字段。见 HANDOVER §0.8 坑 24。
- **新增** `src/renderer/src/components/WritingDialogs.tsx`：
  - `DialogFrame`：复用 `.modal-backdrop/.modal/.modal-head/.modal-body/.modal-foot`；Esc 关闭（capture 阶段先 `stopPropagation`，避免一次 Esc 同时关专注/搜索）、点遮罩关闭、右上 × 关闭。
  - `WritingTextDialog`：单字段（卷/章/场景新建、改名、每日目标）；自动聚焦并全选、Enter 确认（中文输入法 `isComposing` 时不确认）、空值禁用确认（`allowEmpty` 可放开）。
  - `WritingProjectSettingsDialog`：作品名 + 目标字数 + 每日目标 + **作品简介** 一次提交；标题为空不能保存；数字向下取整并夹到 ≥0。
- **接线**（`WritingWorkspace.tsx`）：
  - 新增 `WritingDialog` 联合 state（`create-part/create-chapter/create-scene/rename/project-settings/daily-goal`）；树回调、空状态按钮、顶栏「更多 → 作品设置」、右栏每日目标「改」都改成先开对话框。
  - 写库仍是异步 action（`createPart/createChapter/createScene/applyRename/saveProjectSettings/saveDailyGoal`），**没有**改成就地同步写库；改名与原值相同则不发请求。
  - `saveProjectSettings` 现在会带 `summary` 提交，补上右栏「作品简介」一直没有编辑入口的缺口（`updateWritingProject` 早就支持 `summary`，只是前端没用）。
- **样式**（`writing.css`）：`.writing-dialog` 480px 宽、`.writing-dialog-field` 统一输入框/文本域、`.writing-dialog-row` 两列数字、底栏 hint 缩小。
- **测试**：新增 `tests/ui/writing-dialogs.test.tsx` 6 条（默认值 + Enter 提交去空格、Esc 取消、空值禁用、`allowEmpty` 提交空串、作品设置四字段一次提交并夹负数、空作品名不能保存）；`test:ui` 24 → **30**（9 个文件）。
- **实测**（无头 Edge + CDP，临时数据目录 `%TEMP%\ph-dialog-smoke`，不碰真实库）：
  - 从书架新建《对话框验收》→ 工作区；点章节「＋」弹出「新建场景」对话框（默认「新的场景」、含取消、底栏 `Enter 确认 · Esc 取消`）；改名为「对话框验收场景」确认后树里出现该场景。
  - 「更多 → 作品设置」弹四字段对话框，「对话框验收简介」+ 90000/800 保存后右栏简介与顶栏 `90,000` 立即回显。
  - 右栏「改」弹出每日目标对话框（值 800），取消后关闭；整轮 `window.prompt` 调用次数 **0**。
  - 截图：`%TEMP%\ph-dialog-smoke\01-scene-dialog.png`、`02-project-settings.png`、`03-daily-goal.png`。
- **验证**：typecheck、lint（222 文件）、`npm test` 273、`test:ui` 30、`npm run build`（WritingRoom 348.44KB）全过；`build:app` + 安装版热更新完成，`/` 返回的 `index-DDmv4Lmm.js` 与 `WritingRoom-Ce8dzrT7.js`（348,447B）即为新包。
- **未做**：删除/归档仍是 `window.confirm`（本轮只换 prompt）；外语模块还有 2 处 `window.prompt`（`LanguageRoom.tsx` 词表改名、`language/InputPanel.tsx` 释义），不在写作 Phase 1 打磨范围。

### 2.150 写作跨章/跨卷拖拽（2026-11-25）

- **问题**：树里拖场景到另一章、拖章到另一卷都是**静默无效**——`dropScene()` 开头 `drag.parentId !== chapterId` 直接 return；`reorder()` 也只写 `sort_order`、不改 `chapter_id`/`part_id`。三本已有 13 章/37 场，重组结构时最容易踩。
- **契约**：`WritingReorderInput` 增加可选 `parentId`（2.150）：
  - 章 → 卷的 `part_id`（`null` = 未分卷）；场 → 章的 `chapter_id`（必填）。
  - 服务端先校验父级属于本作品（`目标卷/目标章不属于这本作品`）、场景不能没有章、`part`/`beat` 不能带 `parentId`；通过后在同一事务里写 `sort_order` + 父列，失败整体回滚。
  - 不传 `parentId` 时行为与之前完全一致（只重排）。
- **前端**（`WritingTree.tsx`）：
  - `reorderWithin()` 统一“同组换位 / 跨组插入”：同组沿用原语义（删自己后在目标原下标插入），跨组直接插到目标项前；拖到章行/卷行/空场列表 = 追加到末尾。
  - 落点高亮 `is-drop-target`（章、场景、卷、场景列表、未分卷）；拖拽结束（`dragend`）统一清空 `drag`/`dropHint`。
  - **坑**：`dragstart` 会从场景行冒泡到章节行，祖先把 `drag` 覆盖成 `chapter`，导致跨章永远不生效；场景/章的 `onDragStart` 里必须 `stopPropagation()`。
  - 未分卷在“正在拖章”时临时出现（即使当前没有未分卷章节），方便把章从卷里拖出来。
- **工作区**（`WritingWorkspace.tsx`）：`reorder()` 支持 `parentId`，并在提交前 `flushSave()`，避免移动瞬间详情刷新覆盖未保存正文；失败走原有错误条。
- **样式**：`.writing-tree-{chapter,scene,part,scenes}.is-drop-target` 虚线圈 + 主色浅底。
- **测试**：
  - 服务端 `tests/writing.test.mts` 新增 1 条：场景跨章、章跨卷、移回未分卷、正文不丢；场景无章 / `part` 带父级 / 跨作品父级分别报错。`npm test` 273 → **274**。
  - 组件 `tests/ui/writing-tree.test.tsx` 新增 5 条：跨章传 `parentId`、同章换位不改父级、跨卷传 `parentId`、拖到未分卷不触发、拖拽结束清高亮。`test:ui` 30 → **35**。
- **实测**（无头 Edge + CDP，临时数据目录）：新建《拖拽验收》→ 加两场、新建第二章、新建第一卷；拖「场景三」到「第二章」→ 落点高亮、松手后场景归第二章；拖「第二章」到「第一卷」→ 章归卷；`getWritingProject` 复查 `chapterId`/`partId` 已持久化。截图 `%TEMP%\ph-dialog-smoke\10-scene-drag-over.png`、`11-chapter-drag-over.png`、`12-after-drag.png`。
- **验证**：typecheck、lint（223 文件）、`npm test` 274、`test:ui` 35、`npm run build`（WritingRoom 349.83KB）全过；`build:app` + 安装版热更新，`/` 返回 `index-GemhP6KS.js`。
- **未做 / 已知边界**：同章内拖拽语义仍是“换位”（拖 A 到 B 会把 A 放到 B 的位置），不做插入线指示；拖章到别的章行只会重排、不会把章挪进那一章（章没有“子章”概念）；跨章移动后当前打开仍是原场景，不自动跳转。

### 2.151 书架删除入口 + 写作确认框统一（2026-11-25）

- **背景**：删作品只能进工作区「更多 → 删除作品」；写作里还有 6 处 `window.confirm`（归档、删卷/章/场、删作品、删设定、删情节线、删阅读记录），样式不跟主题、也不能写清楚的后果说明。
- **新增**（`WritingDialogs.tsx`）：
  - `WritingConfirmDialog`：标题 + 说明 + 后果正文；Esc/点遮罩/取消都能退；**默认不响应 Enter**，避免手快删掉；`danger` 用现有 `button.danger` 红色样式。
  - `useWritingConfirm()`：各面板共用的确认状态，`confirm({ title, detail, confirmLabel, danger, onConfirm })` 打开，`dialog` 渲染到组件末尾；确认后先关框再执行回调，失败仍走各面板原有错误条。
- **书架**（`WritingShelf.tsx`）：
  - 卡片新增「删除」按钮（与「归档」竖排），归档/删除都先走确认框；归档区每条也补「删除」。
  - 新增 `deleteWritingProject` mutation：成功后 `setQueryData(['writing-projects'])` + 提示「已删除《…》」；删除确认文案明确“只收起请用归档”。
- **工作区**（`WritingWorkspace.tsx`）：删卷/章/场、删作品都改成确认框；文案按层说明后果（卷里有章不能删、章里有场不能删、场景正文一起删）。
- **面板**（Codex/情节/阅读）：删设定（关系一起删）、删情节线（事件一起删）、删阅读记录都换成确认框。
- **样式**：`.writing-confirm-text`、`.writing-project-actions`（卡片按钮竖排）。
- **测试**：
  - `tests/ui/writing-dialogs.test.tsx` 新增 3 条：确认框详情/危险按钮/取消、Esc 取消且 Enter 不误确认、`useWritingConfirm` 打开→执行→关闭。文件 6 → 9 条。
  - 新增 `tests/ui/writing-shelf.test.tsx` 3 条：卡片删除需二次确认并调 `deleteWritingProject`、取消不调接口、归档也要确认。`test:ui` 35 → **41**（11 个文件）。
- **实测**（无头 Edge + CDP，临时数据目录）：建《确认框验收》→ 加一场 → 点场景 ×：确认框标题「删除场景「将被确认的场景」」、正文“场景正文会一起删掉…”，取消后场景仍在；回书架点「删除」→ 确认框标题「删除《确认框验收》」→ 点「删除作品」后作品数变 0、书架回空状态；整轮 `window.confirm`/`window.prompt` 调用 **0** 次。截图 `%TEMP%\ph-dialog-smoke\20-scene-delete-confirm.png`、`21-project-delete-confirm.png`、`22-shelf-after-delete.png`、`23-shelf-actions.png`。
- **验证**：typecheck、lint（224 文件）、`npm test` 274、`test:ui` 41、`npm run build`（WritingRoom 352.57KB）全过；`build:app` + 安装版热更新，`/` 返回 `index-D5arzFol.js`。
- **未做**：删节拍（场景内 ×）仍是直接删、无确认；外语模块仍有 2 处 `window.prompt`（词表改名、释义），不在写作范围。

### 2.152 写作导出对话框（2026-11-25）

- **背景**：导出原来是「更多」里 3 个平铺按钮（Markdown 目录/单文件/TXT），点完只弹一条 notice，路径挤在提示里；没有“导出中/成功/失败”状态，用户不知道导到哪、导了几个文件。
- **新增**（`WritingDialogs.tsx` 的 `WritingExportDialog`）：
  - 三张格式卡（Markdown 目录 / 单文件 Markdown / 纯文本 TXT），每张写明用途；默认 Markdown 目录。
  - `idle → running → done/error` 四态：导出中禁用按钮并提示“正在写文件，别关窗口…”；成功显示“已导出 N 个文件”+ 路径代码块 +「再导一次」「完成」；失败在框内显示“导出失败：…”并可直接重试。
  - Esc/遮罩可关；运行中不允许关，避免误以为已取消。
  - 导出前由工作区 `flushSave()`，异常抛回对话框（不再只写全局错误条）。
- **工作区**（`WritingWorkspace.tsx`）：更多菜单 3 个导出项合并为「导出…」；`exportProject(format)` 改成返回 `WritingExportResult`。
- **样式**：`.writing-export-options/-option/-result/-ok/-path/-error-hint`。
- **测试**：新增 `tests/ui/writing-export-dialog.test.tsx` 3 条（默认目录导出并显示 3 个文件+路径、切 TXT、失败后重试成功）。`test:ui` 41 → **44**（12 个文件）。
- **实测**（无头 Edge + CDP，临时数据目录）：新建《导出验收》→「更多 → 导出…」→ 默认目录导出：框内“已导出 2 个文件”并显示路径；磁盘核对 `index.md` + `未分卷/`；「再导一次」切 TXT → “已导出 1 个文件”、`导出验收.txt`；整轮无原生 confirm/prompt。截图 `%TEMP%\ph-dialog-smoke\30-export-dialog.png`、`31-export-done.png`、`32-export-txt.png`。
- **验证**：typecheck、lint（225 文件）、`npm test` 274、`test:ui` 44、`npm run build`（WritingRoom 355.15KB）全过；`build:app` + 安装版热更新，`/` 返回 `index-Deg7mTXk.js`。
- **未做**：导出完成后“打开文件夹/复制路径”需要新 API 或剪贴板能力，先不做；不做导出范围选择（当前固定整本）；DOCX/EPUB 仍是另议项。

### 2.153 大纲板拖拽（2026-11-25）

- **背景**：大纲板只能改章/场状态和标签，想调整场景顺序或换章必须切回左树；树里已经有拖拽，大纲板没有。
- **抽公共逻辑**：新增 `src/shared/writingMove.ts` 的 `moveWithinList(ids, movedId, targetId, sameList)`——同组沿用“换位”语义、跨组插到目标前，返回目标父级完整顺序或 null。`WritingTree` 原来的 `reorderWithin` 改为直接用它，行为不变（树 5 条测试照过）。
- **大纲板**（`WritingOutlinePanel.tsx`）：
  - 场景标题按钮可拖动；拖到另一个场景标题上=插到它前面，拖到章卡空白处=追加到该章末尾。
  - 跨章拖拽自动带 `parentId`，同章只排序；落点 `is-drop-target` 虚线高亮，`dragend` 清状态。
  - 章卡里的状态下拉/标签输入不参与拖放（避免拖字时误触发），拖章排序仍回左树。
- **工作区**：把 `reorder` 传给大纲板；移动前仍走已有 `flushSave()`。
- **样式**：`.writing-outline-scene > button.is-drop-target`、`.writing-outline-chapter.is-drop-target`、可拖按钮 `cursor: grab`。
- **测试**：新增 `tests/ui/writing-move.test.tsx` 4 条（同组换位/末尾/跨组/非法 id）、`tests/ui/writing-outline.test.tsx` 4 条（同章换位、跨章插入、拖到章卡追加、结束清高亮）。`test:ui` 44 → **52**（14 个文件）。
- **实测**（无头 Edge + CDP，临时数据目录）：新建《大纲验收》→ 第一章三场 + 第二章 → 右栏「大纲」→ 拖「场景三」到「第二章」（高亮→归第二章）→ 再拖回「第一章」插到「第一场」前，顺序变 `场景三 / 第一场 / 场景二`，`getWritingProject` 复查已持久化。截图 `%TEMP%\ph-dialog-smoke\40-outline-drag-over.png`、`41-outline-after-drag.png`。
- **验证**：typecheck、lint（228 文件）、`npm test` 274、`test:ui` 52、`npm run build`（WritingRoom 355.89KB）全过；`build:app` + 安装版热更新，`/` 返回 `index-BfGyln4l.js`。
- **未做**：大纲板里拖章排序；状态/标签输入区不参与插入落点。

### 2.154 导出范围（当前章 / 当前场景）（2026-11-25）

- **背景**：导出只能整本；想单独发一章或一场，得先导整本再删文件。
- **契约**（`src/shared/types.ts`）：新增 `WritingExportScope = {kind:'all'} | {kind:'chapter'; id} | {kind:'scene'; id}`，`WritingExportInput` 加可选 `scope`（不传 = 整本，向后兼容）。
- **服务端**（`server/writing-store.ts` 的 `exportProject`）：
  - 章/场范围先校验 id 属于本作品（否则 400：「要导出的章/场景不属于这本作品」），再把 parts/chapters/scenes 过滤成只含目标；`index.md` 多一行「范围：…」。
  - 目录名带范围后缀（`作品名-第一章-时间` / `作品名-第一场-时间`），单文件/TXT 文件名也带后缀，避免和整本导出混淆。
  - 三种格式（目录 / 单文件 / TXT）都支持 scope。
- **UI**（`WritingExportDialog`）：格式下面新增「导出范围」三选：整本 / 当前章：章名 / 当前场景：场名；没有打开场景时后两项禁用并提示“先打开一个场景”。工作区把 `activeChapter/activeScene` 作为 `scopeTargets` 传入。
- **测试**：
  - 服务端：既有导出测试补章范围（只写该章的场、索引含“范围”且不含别的章）、场景范围（路径带场名、单文件只含该场）、跨作品 id 与不存在 id 报错。
  - 组件：`writing-export-dialog` 3 → 5 条（整本默认调用、切当前场景带上 id、当前章带 id、无当前章/场时禁用、失败重试）。`test:ui` 52 → **54**。
- **实测**（无头 Edge + CDP，临时数据目录）：建《范围验收》，第一章两场 + 第二章一场；回到第一章第一场后「当前章」导出 → 目录 `范围验收-第一章-…`，磁盘只有 `index.md` + 该章两场（无第二章）；「再导一次」切「当前场景 + TXT」→ `范围验收-第一场.txt`（1 个文件）。截图 `%TEMP%\ph-dialog-smoke\50-export-chapter-scope.png`、`51-export-scene-scope.png`。
- **验证**：typecheck、lint（228 文件）、`npm test` 274、`test:ui` 54、`npm run build`（WritingRoom 357.71KB）全过；`build:app` + 安装版热更新，`/` 返回 `index-tKVUBw8q.js`。
- **未做**：按卷导出、多选章节；DOCX/EPUB 仍另议。

### 2.155 写作 AI 流式输出（2026-11-25）

- **背景**：写作侧栏 AI 是同步请求，一次评论要等十几秒，期间只有“思考中…”；用户看不到模型在哪、也没法提前停。
- **服务端**：
  - `server/index.mts` 新增 `completeDeepSeekStream(key, messages, options, onChunk)`：`stream: true` + `stream_options.include_usage`，逐块回调；结束后按同一个 `usageStore` 记 `usageKind='writing_ai'` 用量（有 usage 用真值，否则估算），预算告警逻辑不变。
  - `server/routes/writing.ts` 新增 `POST /api/writing/ai/stream`：校验（key/演示/预算/模式/项目/场景）与同步版一致；返回 `text/event-stream`，发 `{"type":"chunk","text"}`、`{"type":"done","text","model","mode"}`、`{"type":"error","error"}`；复用 `chat-stream` 的 `sse()`。
  - 原 `POST /api/writing/ai` 保持不变，兼容旧调用与测试。
- **前端**：
  - 新增纯函数 `src/shared/writingAiStream.ts` 的 `parseWritingAiStreamLine()`（chunk/done/error，坏 JSON/空行/`[DONE]` 返回 null）。
  - `webLab.streamWritingAi(input, onChunk, signal)`：POST + ReadableStream 逐行解析；HTTP 非 2xx 仍按 JSON error 抛错；`signal` 支持停止。
  - `WritingAiPanel` 改为边生成边渲染（`setResult(prev+delta)`），忙碌时多一个「停止」按钮；停止保留已生成片段并提示；`LabApi` 增加 `streamWritingAi`。
- **测试**：
  - `tests/ui/writing-ai-stream.test.tsx` 3 条（三类事件、空行/坏 JSON/`[DONE]`、done 缺字段默认值）。
  - `tests/ui/writing-ai-panel.test.tsx` 3 条（逐段展示并走流式接口、失败显示、停止保留片段）。`test:ui` 54 → **60**（16 个文件）。
- **实测**：临时数据目录 + 假 Key 起服务，`POST /api/writing/ai/stream` 返回 `200 text/event-stream` 和 `data: {"type":"error","error":"API Key 无效。"}`——验证了 SSE 头、事件格式与错误路径，**未产生真实模型调用/费用**；真实 Key 下的成功流本次没有跑（避免消耗预算）。
- **验证**：typecheck、lint（231 文件）、`npm test` 274、`test:ui` 60、`npm run build`（WritingRoom 358.00KB）全过；`build:app` + 安装版热更新，`/` 返回 `index-CuTM2isX.js`。
- **未做**：真实模型流式验收（需要花一次预算，留给你点一次确认真机体验）；流式结果不落库（和同步版一致，刷新即丢）。

### 2.156 编辑器布局：右栏抽屉断点 1180 → 1300（2026-11-25）

- **背景**：用 1254×807 窗口实测，三栏把正文挤到 **351px**（每行 14–16 个汉字）；右栏抽屉断点是 1180px，覆盖不到常见的 1280/1366 笔记本宽度。
- **改动**（`writing.css`）：`@media (max-width: 1180px)` → **1300px**。≤1300px 时右栏收成顶部「规划」抽屉（360px overlay），主区变两栏（树 190–240 + 正文 1fr）；≥1301px 仍常驻三栏。
- **实测**（同一窗口 1254×807）：正文区宽度 **351 → 681px**，行宽从十几个汉字回到四十个左右；「规划」按钮仍在顶栏，点开抽屉看设定/情节/大纲/阅读/AI/笔记。截图 `%TEMP%\ph-dialog-smoke\60-editor-normal.png`、`61-editor-focus.png`、`62-editor-three-col.png`。
- **验证**：`npm run build` 通过（WritingRoom 358.00KB）；纯 CSS 改动，无测试/数据变化；typecheck/lint/test/test:ui 全过（274 / 60 / 231 文件）。
- **未做**：正文排版偏好（行距/段首缩进/字体）没做，这次只改布局断点；≥1301px 三栏下的编辑器宽度未变。

### 2.157 导出后可直接复制路径 / 打开文件夹（2026-11-25）

- **背景**：导出成功后只能看到一串路径，想找文件还得自己复制、开资源管理器、逐层点进去；原有 `POST /api/open-data` 只能打开 data 根目录，不能按路径打开。
- **服务端**（`server/index.mts` + `server/routes/data.ts`）：
  - 新增 `POST /api/open-path`，body `{ path }`；`openDataPath()` 把路径 resolve 后**必须落在 DATA_DIR 内**（目录外一律 400「只能打开数据目录里的路径」），不存在报错。
  - Windows 下文件用 `explorer.exe /select,<path>` 定位选中，目录直接打开；macOS/Linux 用 `open` / `xdg-open`；`spawn` detached 不阻塞服务。
- **前端**：`LabApi.openDataPath()` + `webLab` 接线；导出完成区新增「复制路径」「打开文件夹」两个按钮（`navigator.clipboard` 复制），结果用框内 hint 提示（复制失败/打开失败/已打开）。
- **测试**：`writing-export-dialog` 5 → 6 条（成功后复制路径、打开文件夹各自调用与提示）。`test:ui` 60 → **61**。
- **实测**：临时数据 + `POST /api/open-path` 传 `C:\Windows` 返回 400「只能打开数据目录里的路径。」，传目录外不存在路径同样拒绝（不实际拉起资源管理器）；导出冒烟复查完成态按钮顺序 `复制路径 / 打开文件夹 / 再导一次 / 完成`，磁盘文件仍在。
- **验证**：typecheck、lint（231 文件）、`npm test` 274、`test:ui` 61、`npm run build`（WritingRoom 358.68KB）全过；`build:app` + 安装版热更新，`/` 返回 `index-D6DuhQYe.js`。
- **未做**：只允许打开 data 目录内路径（安全边界，别放宽成任意路径）；macOS/Linux 的 `open`/`xdg-open` 未实机验证。

### 2.158 灿烂千阳：结尾篇与番外导入（2026-11-25）

- **授权**：用户 2026-11-25 明确 `0372`、`再见。` 放进「结尾 未完待续」章（如图所示的位置），`圣诞快乐！` 是番外；王屹辰瞳色、魏淮安母亲年龄**继续待定**。
- **操作**（应用停止时直连真实库）：
  1. 停 `persona-hub`，把 `memory.sqlite` + `-wal` + `-shm` 备份到 `data/backups/manual-2026-11-25T22-38-23-before-ending-import/`。
  2. 从 `C:\Users\6fish\Desktop\游戏\灿烂千阳\结尾篇\*.docx` 用 python-docx 提取段落（空行分段），应用 `孙闻卿→顾清和`（与 2.140 同口径；昵称「闻卿姐」保留）。
  3. Node 脚本直连 `memory.sqlite` 插入：不加 `writing_daily_stats`（导入的 6,666 字不算进今天），`word_count` 用 `countWritingWords()` 重算；更新作品 `updated_at`。
  4. 重启应用，只读复制库复核，再用 CDP 打开《灿烂千阳》截图确认树/编辑器。
- **结果**：
  - 「结尾 未完待续」章：场景顺序 `未完待续(34) → 再见。(1,929) → 0372(1,770)`。
  - 番外 part 末尾新增章《圣诞快乐》：场景 `圣诞快乐`（2,967 字），与《虹桥之环》《孤儿院》《关于名字》并列。
  - 灿烂千阳：**7 章 / 24 场 / 17,775 字**；`writing_daily_stats` 仍为 0 行；今日字数不受影响。
  - 场景 synopsis 手写（未调 AI），notes 写明来源文件和“未做 AI 整理”。
- **验证**：只读副本查询结构/字数一致；CDP 实测书架显示 `17,775 字 / 24 场`、打开《再见。》正文正常（截图 `%TEMP%\ph-dialog-smoke\70-real-ending-tree.png`、`71-real-ending-editor.png`）；应用已恢复普通模式（无 CDP 端口）。
- **备份/回滚**：`data/backups/manual-2026-11-25T22-38-23-before-ending-import/`（三件套）；要回滚需停应用后把三件套放回 `data/`。
- **待确认**：王屹辰瞳色、魏淮安母亲年龄；《圣诞快乐》里「闻卿姐」是否也改成「清和姐」；「结尾 未完待续」章 synopsis 仍按原剧本写“暂告一段落”，未改。

### 2.159 记忆 P2：情节归档 UI + 查重合并/归档候选 UI（2026-11-25）

- **背景**：L1 情节只能“展开原文/删除”，旧情节不想注入时没有中间状态；查重只有只读脚本 `npm run cards:duplicates`，发现候选后要手工改库。
- **A. 情节归档**：
  - `MemoryStore.setEpisodeStatus(id, 'active'|'archived')`；`GET /api/memory/episodes?includeArchived=1` 可带归档；新增 `POST /api/memory/episodes/:id/status`。
  - 设置 → 记忆 → 情节纪要：每条加「归档/恢复」，勾选「显示已归档情节」后连归档一起拉取；`episodeMeta` 标“已归档（不注入）”。
  - 归档后不进提示词/contextPack（`episodes()` 默认只取 active），数据与原文引用都保留，可恢复。
- **B. 查重合并/归档候选**：
  - 抽出 `server/memory-duplicates.ts` 的 `findDuplicateCards(cards, threshold, limit)`：同 `speaker+claim`、去标点的字符 bigram Jaccard；`GET /api/memory/duplicates?threshold=` 只读返回候选（不自动合并/归档，D141）。
  - 设置 → 记忆 → 重复候选：`查找重复卡` → 列出 A/B 文本、相似度、说话人/性质/时间；操作：
    - 「保留 A」/「保留 B」→ 另一张 `updateMemory archive`（可恢复）；
    - 「合并…」→ 文本框预填较长的一条，保存时 `edit` 保留 A 并归档 B；
    - 「忽略」→ 记进本机 `localStorage['persona-memory-duplicate-ignored']`，不再出现。
  - 候选列表不自动加载，点按钮才请求；真实库当前 1 组（11-05 两次 25 分钟专注，属已知误报，可点忽略）。
- **契约/类型**：`MemoryDuplicatePair`、`LabApi.getMemoryDuplicates(threshold?)`、`setMemoryEpisodeStatus(id,status)`、`getMemoryEpisodes(limit, includeArchived?)`。
- **测试**：
  - `tests/memory-duplicates.test.mts` 2 条（同 speaker/claim 相似才算、阈值/limit/不同 speaker），已登记 `package.json` 的 `test` 列表；`npm test` 274 → **276**。
  - `tests/ui/memory-p2.test.tsx` 5 条（归档调用与刷新、显示已归档参数、保留 A 归档 B、合并改 A 归档 B、忽略写本地并消失）。`test:ui` 61 → **66**。
  - `vitest.config.mts` 固定 `maxWorkers: 4`：17 个 UI 文件全核并行时偶发 1–2 条 happy-dom 超时，固定后连续多次全绿（约 10–14s）。
- **实测**（安装版 + CDP，真实库只读）：设置 → 记忆显示 30 条情节且均有「归档」；重复候选回 1 组 0.71（17:58/17:30 专注），点「查找重复卡」正常渲染。截图 `%TEMP%\ph-dialog-smoke\80-memory-p2.png`。
- **验证**：typecheck、lint（234 文件）、`npm test` 276、`test:ui` 66、`npm run build`（WritingRoom 358.68KB）全过；`build:app` + 安装版热更新（`index-JGhgIOxo.js`）。
- **未做**：合并时暂固定“保留 A”（要保留 B 可用“保留 B”再手动编辑）；忽略列表只在本机 localStorage；旧 `global/ai` 三张卡仍不重归类（D141）。

### 2.160 称呼与术语修正（2026-11-25）

- **授权**：用户要求「闻卿姐」统一成「清和姐」；「魏淮安母亲年龄」的准确说法是 **“魏淮安失去母亲的年龄”**（只改措辞，年龄值仍待确认）。
- **操作**（应用停止时直连真实库，先备份）：
  - 备份：`data/backups/manual-2026-11-25T23-03-05-before-nickname-codex-fix/`。
  - 番外《圣诞快乐》正文 3 处 `闻卿姐→清和姐`，重算 `word_count`；
  - Codex「魏淮安」details 的标题 `**母亲去世年龄** → **失去母亲的年龄**`；
  - 更新作品/卡片 `updated_at`。
- **验证**（只读副本）：`闻卿` 残留 0；`清和姐` 命中《圣诞快乐》；Codex 旧词 0、新词存在。
- **未做**：王屹辰瞳色、魏淮安失去母亲的年龄（约 5 岁）仍待作者确认。

### 2.161 写作编辑器排版偏好（2026-11-25）

- **背景**：正文只有全局字号 + 选区字号；行距/段距/段首缩进/字体都写死在 CodeMirror 主题里，想按中文小说习惯排版只能改代码。
- **实现**：
  - 新增 `src/shared/writingType.ts`：`WritingTypePrefs`（lineHeight / paraScale / indent / font）、默认值（1.9 / 1 / 关 / 宋体）、`parseWritingType()`（坏 JSON/越界值安全回退）、`writingTypeCssVars()`（生成 `--writing-line-height` / `-para-scale` / `-indent` / `-font-family`）。
  - `WritingEditor.tsx` 字号栏新增「排版」折叠面板：行距 1.6–2.2、段距 紧凑/标准/宽松（空行高度 ×0.5/1/1.6）、段首缩进 2em、字体 宋体/黑体/等宽；偏好存 `localStorage['writing-type-prefs']`，刷新/重启保留。
  - CSS：`.cm-scroller` 用变量覆盖行高/字体；`.cm-line:has(> br:only-child)` 是 Markdown 的空行，用段距倍数控制段落间隔；非空行 `text-indent`。**只改显示，不写进 Markdown**。
- **实测**（无头 Edge + 临时数据）：同一段正文，默认 → 行距 30.4px、缩进 0、空行 30.4px、宋体；切 2.2 倍/宽松/缩进/黑体后 → 35.2px、缩进 32px、空行 56.3px、`Microsoft YaHei` 栈，`localStorage` 写入 `{"lineHeight":2.2,"paraScale":1.6,"indent":true,"font":"sans"}`。截图 `%TEMP%\ph-dialog-smoke\90-writing-type.png`。
- **测试**：新增 `tests/ui/writing-type.test.tsx` 4 条（空值/坏 JSON 默认、合法读回、越界回退、CSS 变量）；`test:ui` 66 → **70**。
- **验证**：typecheck、lint（236 文件）、`npm test` 276、`test:ui` 70、`npm run build`（WritingRoom 360.97KB）全过；`build:app` + 安装版热更新（`index-Bd9FmUsL.js`）。
- **未做**：不跨设备同步（localStorage）；不改正文/导出；对齐/字距/项目符号等更细的排版没做。

### 2.162 写作 AI 流式：真实 Key 成功路径验收（2026-11-26）

- **做法**：复制真实库 `data/.env` 到临时数据目录（不打印 Key），`demoMode=false`，起临时 sidecar；新建测试作品并写入三句正文，`POST /api/writing/ai/stream`（mode=review，prompt“只回一句：这段节奏怎么样？”）。
- **结果**：HTTP 200 `text/event-stream`；**48 个 chunk**，首个 chunk **473ms**，总耗时 **925ms**，正文 72 字；`done` 文本与 chunk 拼接完全一致，无 error 事件。
- **用量**：临时库 `usage_log` 落一条 `kind=writing_ai`：input 256 / output 48 tokens、cost ¥**0.000448**、estimated=0（真实 usage）。未写真实库、未写聊天/记忆。
- **结论**：流式成功路径、用量记账都正常；之前只验过错误路径（假 Key → SSE error）。安装版 UI 上的逐字体验可让用户自己点一次。
- **成本**：本次真实调用约 ¥0.00045（不到半分钱）。

### 2.163 写作 AI 侧栏：多轮对话历史（2026-11-26）

- **背景**：侧栏每次发送都是无状态的，AI 不记得上一轮评论，用户没法追问“把第二条展开”“按你刚才说的改一句”。
- **契约**：`WritingAiInput.history?: WritingAiTurn[]`（`{ role:'user'|'assistant'; content }`）；服务端 `writingAiHistoryMessages()` 只保留**最近 6 条**，丢掉坏 role/空内容，单条截 2000 字，插在 system 与当前场景上下文之间；`WritingAiMessage` 增加 `assistant` 角色。
- **面板**：
  - 按「作品 + 场景」在内存 Map 里记最近 **8 条**（最多 24 个场景线程），右栏切走再回来还在；**重启应用后清空**，不写库。
  - 显示问答气泡（你/AI），发送时带最近 6 条；「清空对话」只清本场线程。
  - 「停止」保留已生成半句并写成一条 assistant 消息（带“…（已停止）”）。
  - 仍只读当前场景/节拍/Codex；不写正文、全局聊天、记忆；用量照常记 `writing_ai`。
- **真实双轮验收**（临时数据 + 真实 Key）：
  - 第一轮 81 chunk / 115 字，指出“三句都停在动作完成上、没有推进力”。
  - 第二轮带第一轮 history，追问“把上一条建议里的问题具体说一句怎么改”，53 chunk / 75 字，**回答直接引用了第一轮的“没抬头”**，说明历史确实进了上下文。
  - 两轮共 input 575 / output 134 tokens，¥**0.00098556**；未写真实库。
- **测试**：`tests/writing.test.mts` 新增 1 条（只带最近 6 条、坏 role/空内容丢弃、单条截断）；`tests/ui/writing-ai-panel.test.tsx` 新增 1 条（第二次发送带 history、清空后消失）。`npm test` 276 → **277**，`test:ui` 70 → **71**。
- **未做**：历史不持久化（进程退出即清）；上限固定 6/8，没做可配置；没有把“上一轮正文快照”一起带过去（仍用当前最新正文）。

### 2.165 外语 SRS：FSRS-5 升级 FSRS-6（2026-11-26）

- **授权**：用户在日语改造问题卡里选择“直接升级 FSRS-6”。
- **实现**（`server/language-srs.ts`）：
  - 权重换成 21 个 FSRS-6 默认参数；遗忘曲线 `DECAY = -W[20]`、`FACTOR = 0.9^(1/DECAY)-1` 动态计算。
  - 同日复习（`elapsed < 1` 天）走 short-term stability；Good/Again 的 S 变化符合 FSRS-6（Good 不降、Again 降）。
  - 难度更新加 linear damping；忘记后的 S 取长期公式与短期上限 `S / e^(w17*w18)` 的较小值。
  - 保留现有 3 档评分（Again/Hard/Good）、10 分钟学习步、间隔上下限、不训练个性化参数。
- **影响**：已有卡的 stability/difficulty 原样复用，不迁移 schema；之后的到期间隔会按新曲线变化。真实库在升级当时没有新增复习，数据未变。
- **测试**：更新 Good 手算值；新增同日短期稳定性用例；`npm test` 277 → **278**。
- **未做**：不训练参数（无优化器），没有 Easy 档；升级后建议观察 1–2 周再决定是否训练参数。

### 2.166 日语 N5 词库：60 → 674 词（2026-11-26）

- **数据来源**（均核过许可）：
  - [OpenJLPT](https://github.com/evanclan/OpenJLPT) N5 674 词（CC BY-SA 4.0）：假名、罗马音、英文释义、Tatoeba 例句 + `{汉字|假名}` 振假名。
  - [Japanese-Chinese-thesaurus](https://github.com/lxl66566/Japanese-Chinese-thesaurus)（Unlicense）：中文释义，命中 **577/674（85.6%）**；缺 97 条暂时回退 OpenJLPT 英文。
  - [Kanjium](https://github.com/mifunetoshiro/kanjium) `wikipedia_freq.txt`（CC BY-SA 4.0）：N5 内部按维基词频排序。
- **实现**：
  - `scripts/build-ja-n5.mts` 构建时合并，输出 `server/decks/ja-n5.json`（约 195KB，674 词，运行时不联网）；支持 `--cache-dir` 复用已下载数据。
  - `language-decks.ts` 改为读 JSON；`seedDeck` 对 `ja-n5` 用 `seeded:v2:ja-n5`，老库启动后补灌（本轮 **+617** 张），并清掉 3 张不在新表里的旧 builtin 卡，最终真实库 **674** 张。
  - 新增 `FuriganaText`：把 `{雨|あめ}` 渲染成 `<ruby>`；卡片例句已接入。
  - 文案/描述更新为“OpenJLPT N5 全量 674 词”；卡片仍支持汉字/假名/罗马音切换。
- **真实库操作**：停应用 → 备份 `data/backups/manual-2026-11-26T04-15-52-before-ja-n5-674/` → seed v2 + 删 3 张旧卡 → 重启；只读副本确认 `language_cards where deck='ja-n5'` = 674。
- **验证**：typecheck、lint（240 文件）、`npm test` 278、`test:ui` 73、`npm run build`（LanguageRoom 177.53KB）全过；`build:app` + 安装版热更新（`LanguageRoom-B1H-q5wp.js`）。
- **未做**：97 条中文释义待补；例句中文翻译还没接（当前只显示日文+振假名）；主题标签（旅行/日常/动漫）还没打；五十音、汉字卡、语法浏览、分级阅读、按等级输出是后续阶段。

### 2.167 日语：五十音 + N5 汉字卡（2026-11-26）

- **五十音**（`src/shared/kana.ts` + `KanaPanel.tsx`）：
  - 平假名/片假名各 46 基本假名 + 25 浊音/半浊音；五十音图按行展示，点格显示读音。
  - 认读：随机假名 + 4 个罗马音选项；打字：输入罗马音，接受 `shi/si`、`chi/ti`、`tsu/tu`、`fu/hu`、`ji/zi`、`wo/o` 等等价写法；答对/答错即时反馈，正确率只在本页累计。
  - 日语练习页新增「五十音」页签（仅 `isJapanese` 显示）。
- **汉字卡**（`src/shared/ja-kanji-n5.json` + `KanjiPanel.tsx`）：
  - 数据：OpenJLPT N5 84 字（CC BY-SA 4.0），含音读/训读、英文释义、例词、画数、部首、频度。
  - UI：84 字网格 + 详情；可「标记认识」，存 `localStorage['ja-kanji-n5-known']`，不写库；日语练习页新增「汉字」页签。
- **验证**：临时库 + 无头 Edge 实测页签为「词汇 / 五十音 / 汉字 / 输入 / 输出 / 复盘」；五十音图 46 格正常，汉字页 84 个 chip。截图 `%TEMP%\ph-dialog-smoke\100-ja-kana.png`、`101-ja-kanji.png`。
- **测试**：`tests/ui/kana.test.tsx` 3 条（46/25 数、罗马音别名、4 选项）；`test:ui` 73 → **76**。
- **边界**：汉字释义是英文（中文释义待补）；不发音、不写字、不接 FSRS；「已认识」只是浏览标记，不进复习计划。

### 2.168 日语：N5–N3 语法浏览 + 分级阅读（2026-11-26）

- **语法**：
  - 数据：OpenJLPT N5 81 + N4 98 + N3 101 = **280 点**（CC BY-SA 4.0）；`scripts/build-ja-grammar.mts` 把 OpenJLPT 的接续/例句/标签与日中词库中文解释合并，输出 `src/shared/ja-grammar-n5n3.json`（约 388KB）。
  - 中文覆盖 **62/280**；未命中的保留英文并在 UI 标 `EN`，不伪造中文。
  - UI：`GrammarPanel` 支持等级（全部/N5/N4/N3）、搜索（语法/读音/中文/英文）、列表 + 详情；详情含接续、释义、1–3 个振假名例句 + 英文翻译。
  - 日语练习页新增「语法」页签。
- **阅读**：
  - 新增 `src/shared/ja-reading.ts`：**原创 9 段**（N5/N4/N3 各 3 段），正文用 `{汉字|假名}` 标振假名，配中文翻译；不收录版权文本。
  - UI：`ReadingPanel` 按等级筛选、振假名开关、中文翻译开关；日语练习页新增「阅读」页签。
- **实测**（临时库 + 无头 Edge）：日语练习页签为「词汇 / 五十音 / 汉字 / 语法 / 阅读 / 输入 / 输出 / 复盘」；语法列表 280 点、详情中文/英文与振假名正常；阅读 9 段、振假名/翻译开关正常。截图 `110-ja-grammar.png`、`111-ja-reading.png`。
- **测试**：`tests/ui/ja-grammar-reading.test.tsx` 2 条（280 点/中文数、9 段与段落对齐、stripFurigana）；`test:ui` 76 → **79**。
- **边界**：语法中文只覆盖 62 点；阅读只有 9 段原创内容；按等级输出还没做；语料不来自 JLPT 官方（官方 2010 后不发布词表/语法表）。

### 2.169 日语：输出按 N5/N4/N3 分级（2026-11-26）

- **题目**：`LanguageOutputPrompt` 增加 `level`；新增 N5/N4/N3 各 8 道日语题（共 24），与原 30 道通用题并存；`listOutputPrompts`/`pickOutputPrompt` 支持 `level` 过滤，非法/未传回退 `all`。
- **接口**：`GET /api/language/output/prompt` 接受 `level=N5|N4|N3`；`webLab.getLanguageOutputPrompt(language, variant, level)`。
- **UI**：OutputPanel 日语显示「题目等级：全部/N5/N4/N3」，切等级重载题目；题卡标 `N5` 等；保存的输出保留 `level`。
- **批改提示词**：`outputPromptForModel` 增加“学习者等级：N5/N4/N3；只按这个等级要求，不要用更高级语法，也不要因为简单而扣分”。
- **实测**（临时库 + 无头 Edge）：默认题 280 字级“身近な問題…”；切 N5 后变成“趣味について…”，题卡标 `N5`。截图 `121-ja-output-n5.png`。
- **测试**：`language-practice.test.mts` 新增等级过滤/英语不受影响 1 条；`npm test` 278 → **279**；`test:ui` 79 不变。
- **边界**：批改仍是文字修正，没有把修正句渲染成振假名；分级只对日语；通用 30 题仍在「全部」里。

### 2.170 日语数据补齐 + 默认每天 10 新词（2026-11-26）

- **授权**：用户确认“允许构建时 AI 补译（推荐）”，只在构建时跑一次，结果提交进仓库，运行时不调模型。
- **补译**（`scripts/fill-ja-content.mts`，DeepSeek `deepseek-flash`，JSON 模式）：
  - 词义：674/674 有中文（97 条原回退英文已补）；例句中文：664/674（10 条 OpenJLPT 本来没有例句）。
  - 语法：280/280 有中文（原 62）；主题标签：674/674（旅行/日常/校园/工作/情感/自然/食物/其他）。
  - 数据标注「AI 初译，待校对」；例句格式为 `第一行=振假名日文第二行=中文`，UI 用 FuriganaText 渲染。
- **老库同步**：`syncBuiltinMetadata` 版本 2 → **3**，启动时把内置卡的 `meaning/example/tags` 一起同步，保留复习状态；真实库已变为 674 张中文词义、664 张中文例句、674 张主题标签，`builtin-metadata-version=3`。
- **默认新词**：`normalizeLanguageSettings` 的 `dailyNew` 默认 8 → **10**；真实 `config/language.json` 也设为 10（用户已保存的其他设置不动）。
- **安装包**：`ja-n5.json` 约 226KB、语法 JSON 约 404KB；LanguageRoom chunk 536.33KB（gzip 161.81KB），仍远低于 +10MB。
- **验证**：只读副本 `674 cards / 674 中文词义 / 664 中文例句 / 674 主题 / meta=3`；typecheck、lint（252 文件）、`npm test` 279、`test:ui` 79、build 全过；安装版热更新到 2.170（`LanguageRoom-EP9OCcKY.js`）。
- **备份**：`data/backups/manual-2026-11-26T05-32-22-before-ja-metadata-v3/`。
- **未做（后由 2.172/2.174 补上）**：主题标签还没有筛选 UI（数据已在 tags 里）；AI 初译需要人工抽查（尤其例句语气）。

### 2.164 聊天归档大历史基准（2026-11-26）

- **脚本**：`npm run bench:chat-archive`（`scripts/bench-chat-archive.mts`）：在临时目录生成 `chat-archive/YYYY-MM.jsonl`（36 个月）+ `chat.json`（窗口 200 条），每个规模跑 3 次取中位数；支持 `--sizes=5000,20000,100000`、`--months`、`--page`、`--repeat`。
- **结果**（本机，Node 24；只读临时目录）：

| 归档消息数 | 文件 | 冷启动首次解析 | 命中缓存 | pageBefore(50) | hasEarlier | load(200) | RSS 增量 |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 5,000 | 34 | 33ms | 6.4ms | 4.6ms | 4.1ms | 1.6ms | +10MB |
| 20,000 | 34 | 83ms | 5.7ms | 7.1ms | 7.0ms | 0.8ms | +33MB |
| 100,000 | 35 | 368ms | 32.4ms | 34.2ms | 35.4ms | 0.8ms | +110MB |

- **真实库对照**：`chat-archive` 当前 2 个文件、712 条消息、约 160KB，远低于 5,000 档，冷/热都在 1ms 量级，现有「按文件名+mtime+size 缓存整包」足够。
- **瓶颈**：`archivedMessages()` 每次都会 `stabilizeChatOrder` 重排，所以即使命中缓存，100k 时单次仍 ~32ms；`pageBefore`/`hasEarlier` 再各扫一遍。真要上 10 万级，优先加“排序后数组缓存”或按月份倒序游标/索引，而不是继续加 JSON 缓存。
- **结论**：当前规模不需要改代码；脚本保留，以后归档变大时可复测。本次没有改 `ChatHistoryStore` 行为。

### 2.171 交接刷新：日语模块说明书 + 遗留项（2026-11-26）

- **目的**：用户需要用新对话继续，故把 2.165–2.170 的日语工作完整写入 `HANDOVER §0.16`，避免新会话重做/漏做。
- **当前事实**：产品版本 2.170；`npm test` 279、`test:ui` 79、lint 252、build 通过；真实库日语 674 卡（中文词义 674、例句中文 664、主题 674、meta=3）；`dailyNew=10`。
- **明确遗留**（详见 HANDOVER §0.16.7）：
  - `THIRD_PARTY_NOTICES.md` 尚未收录 OpenJLPT/Kanjium/Tatoeba/JMdict/日中词库的许可与署名。（2.173 已补）
  - 97 词义 / 664 例句 / 218 语法 / 674 主题是 AI 初译，需要抽查。（2.172 已抽查修正主要错误，仍待全审）
  - 主题标签筛选 UI 未做；10 条无例句；阅读只有 9 段原创。（筛选 2.174 已做；其余仍在）
  - 根目录 `初版图标.png` 当时未跟踪；**2.176 已按用户决定提交**（app/桌宠 2048×2048 源图）。
- **无代码改动**；本次只改 `docs/HANDOVER.md`、`docs/STATUS.md`。

### 2.172 日语 AI 初译抽查与修正（2026-11-26）

- **方法**：新增只读脚本 `scripts/audit-ja-content.mts`（`npm run ja:audit`），全量检查 674 词/664 例句/280 语法，并固定步长抽取 40 词 + 40 语法人工核对；新增 `tests/ja-content.test.mts` 3 条不变量。详见 [`docs/JA_CONTENT_REVIEW.md`](JA_CONTENT_REVIEW.md)。
- **修正**：
  - 6 处振假名读数混入 Tatoeba 编号（`{前|#1392580}` → `{前|まえ}`）。
  - 3 条同音词义项错误：`五日`、`なる`、`ある`；1 条例句误译：`七つの海`。
  - 46 条语法中文（含 9 条字面 `\n`、`〜より`/`〜目`/`〜出す`/`〜合う`/`〜ことはない`/`〜一方だ` 等）。
  - 统一清理词典风格词性标签（`【イ形】`→`【形】`、`【ナ形】→【形动】`、去掉“名词/形容词”前缀等）。
- **同步**：`syncBuiltinMetadata` 版本 3 → **4**；真实库下次启动会把内置卡的 `meaning/example/tags` 更新到修正后的 JSON，保留复习状态；`tests/language-store.test.mts` 断言改为 4。
- **数据标注**：两个 JSON 的 description/source 增加“2026-11-26 抽查修正（仍不是全量人工审校）”。
- **验证**：`npm run ja:audit` 严重问题 0、语法问题 0；`tests/ja-content.test.mts` 3 条通过；`npm test` 279 → **282**。
- **未做**：40/674 与 40/280 只是抽样；专有名词译名、24 条重复例句、10 条无例句、主题粒度仍待后续处理。

### 2.173 第三方许可署名 + 设置“关于”页（2026-11-26）

- **声明**：`THIRD_PARTY_NOTICES.md` 新增日语一节：OpenJLPT（CC BY-SA 4.0）、Tatoeba（CC BY 2.0 FR）、Japanese-Chinese-thesaurus（Unlicense）、Kanjium（CC BY-SA 4.0）、JMdict（CC BY-SA 4.0）、AI 初译（DeepSeek，待校对）；写明修改内容、同许可要求和不随包分发的部分。
- **关于页**：设置新增「关于」模块 `AboutSettings.tsx`，列主要第三方来源/许可/链接、AI 初译说明、数据本地保存说明；关于页只读，不显示“保存”，底部改为“关闭”。
- **打包**：`scripts/build-app-resources.mjs` 把 `THIRD_PARTY_NOTICES.md` 复制进 `resources/app`，安装包内可直接查看。
- **测试**：`tests/ui/settings-modal.test.tsx` 新增 1 条（来源/许可/AI 初译/无保存按钮）；`test:ui` 79 → **80**。
- **边界**：关于页只列主要来源，不代替完整声明；应用代码本身仍未选择开源许可证。

### 2.174 日语词库主题筛选 UI（2026-11-26）

- **UI**：日语词库右栏新增主题筛选（全部/旅行/日常/校园/工作/情感/自然/食物/其他），每个按钮带数量；选中后词库列表和标题（如 `1/3`）同步过滤；每张卡片标主题；无结果有明确空态；切词表自动清空筛选。
- **样式**：新增 `styles/language-ja.css`（主题 chip、卡片标签），在 `styles.css` 末尾按顺序引入；顺手修复 `language.css` 3 处历史 GBK 注释（文件改为合法 UTF-8，内容不变）。
- **测试**：`tests/ui/language-room.test.tsx` 新增 1 条（计数/过滤/卡片标签/空列表）；`test:ui` 80 → **81**。
- **边界**：主题来自 AI 分类（674/674），只影响词库浏览，不影响 FSRS 队列/每日计划；英语/雅思词表不显示该筛选。

### 2.175 新词两键学习步 + 1 天毕业（2026-11-26）

- **问题**：新词卡底部直接是复习的三档「忘记/模糊/正确」，第一次接触就做难度评分；用户指出“应该是复习词的结构”。英语/日语共用一个 `LanguageRoom`，本次一起改。
- **拍板**：两键学习步；不熟 10 分钟后到期；记住了 1 天后第一次复习；learning 再出现仍两键；复习卡保持三键；所有 `reps=0` 的卡；学习步只算今天新学、不计正确率；不加设置；保持先藏释义；今天页“复习/新词”两个入口仍分开。
- **调度**：`server/language-srs.ts` 增 `GRADUATING_INTERVAL_DAYS=1`；`isNew`/`isLearning` 分支；新词/学习卡 `rating=3` 1 天毕业，`rating=1` 10 分钟且不累计 lapse；复习卡仍 FSRS-6。
- **统计**：`planToday/stats/weekly` 排除 `state_before in ('new','learning')`；新词第一次评分只计今天新学，learning 重看不算复习/正确率；learning 卡单独查询，不占 `dailyReview`（dailyReview=0 也能出现）。
- **接口**：`GET /api/language/queue?mode=learning` 只取到期 learning 卡；`LanguagePlan.learning` 返回待到期数量和最早时间，今天页显示。
- **UI**：`LanguageRoom` 的 `learningMode` 两键；`learningDue` 记录待到期学习卡；`rate(1)` 不再立即塞回队尾；完成页显示“还有 N 张学习卡，XX:XX 到期”和“刷新学习卡”，到点（客户端多等 1 秒）用 `mode=learning` 拉取；`.lang-rating.is-learning` 两列。
- **测试**：`language-srs` +1、`language-store` +1、`language-practice` 调整周报、`language-room` +2；`npm test` 282 → **284**、`test:ui` 81 → **83**；typecheck/lint/build 全过。
- **边界**：学习卡不会自动弹回，需要点“刷新学习卡”/“重新取一组”；离开页面会丢待到期提示（卡仍在服务端）；复习“忘记”也不再立刻重塞，改成 10 分钟后；如想同一轮立刻重考需另加开关。

### 2.176 提交 app/桌宠图标源图（2026-11-26）

- **决定**：用户确认根目录 `初版图标.png` 是当前 app 图标和桌宠图标，要求提交。
- **内容**：2048×2048 PNG，1,074,175 B，2026-10-28；`src-tauri/icons/icon.png`（1024）、`pet.png`（256）、`icon.ico`/`pet.ico`/`icon.icns` 均由它导出。
- **提交**：加入 Git（路径 `初版图标.png`），README 标注源图位置；未改安装版/构建产物，`git status` 从此为空。
- **验证**：PNG 签名/尺寸正常；`git status` 无 untracked；typecheck/lint/test/test:ui 不受影响。

### 2.177 图标裁剪尝试（已回退，2026-11-26）

- 尝试把 2048 裁到 1408（alpha>96 + 3% padding + 圆形羽化），重导出全部图标。
- 用户实际看过安装版后反馈“太丑”，**已由 2.178 全部撤销**；保留记录，避免以后重复同样方案。

### 2.178 恢复 2048 原图标（2026-11-26）

- **回退**：撤销 2.177 的源图、`src-tauri/icons/*`、`pet.webp` 和文档改动；恢复 2.176 的 2048×2048 原图及派生图标。
- **安装版**：2026-11-26 20:12 用恢复后的图标重新 `tauri build --no-bundle`（2m26s）+ `install-windows.ps1 -Launch`；新 exe SHA256 `7896E1A9381CB4C85E1D28640DE4A12AAB2F22C574A42C825034B047A7813AB8`，`PersonaHub.ico`/`pet.ico` 恢复原图，启动后 `/` 200。
- **提交**：`2809c14 图标: 回退 2.177 裁剪，恢复 2048 原图`；`git status` 干净。
- **教训**：没有先给用户看实际安装效果就重编译；以后图标这类视觉改动先出预览/临时安装，确认后再改安装版。

### 2.179 按用户红线圆形裁剪（2026-11-26）

- **依据**：用户提供 1280×1280 标注图，红线是目标边界；检测红线像素 bbox `(91,75)-(1188,1173)`，圆心 `(639.5,624)`、半径 `547.95`。用户明确“裁剪掉红线以外（包括红线），红线内图形不变”。
- **映射**：按 2048/1280=1.6 映射到原图：圆心 `(1023.2,998.4)`、半径 `876.72`；裁正方形 `1753×1753`（`left=146, top=122`），加 1px 抗锯齿圆边，圆外 alpha 置 0，圆内 RGBA 原样保留。
- **结果**：`初版图标.png` 1753×1753（463,511 B），圆外透明、圆内不变；重新导出 `icon.png`（1024）、`pet.png`（256）、ICO/ICNS/Square/StoreLogo、`pet.webp`（1024）。
- **安装版**：2026-11-26 20:33 重新 `tauri build --no-bundle`（2m26s）+ `install-windows.ps1 -Launch`；新 exe SHA256 `D02458CBC23D56074391778208284EF91FC4360B153A2F6D621E5E8AFBE37A4B`，启动后 `/` 200；`PersonaHub.ico`/`pet.ico` 已换红线圆形图。
- **验证**：白/深色背景合成边缘 alpha 很低、无硬边；红线像素 0；内部图形与颜色未改。

### 2.180 图标外缘渐变（2026-11-26）

- **问题**：2.179 按红线裁圆后，深色背景上圆形边界仍显突兀。
- **方案**：圆内保持 2.179 不变，在半径外 10%（`r=0.90R..R`）做 smoothstep 径向 alpha 渐变到 0；只改最外缘 alpha，RGB 和内部 alpha 不变。
- **结果**：`初版图标.png` 1753×1753（505,575 B）；重新导出 icon/pet/ICO/ICNS/Square/StoreLogo/pet.webp。
- **安装版**：2026-11-26 20:41 重新 `tauri build --no-bundle`（2m35s）+ 安装；新 exe SHA256 `3E5E761FBE523249AB53E9276CED712082C3721FA86504503E1D43CB3CEDAF78`，启动后 `/` 200。
- **验证**：深色/白色背景合成边缘平滑，无硬圆边；红线内图形未改。

### 2.181 图标边缘再柔化（2026-11-26）

- **反馈**：2.180 的 10% 渐变仍偏硬，用户要求“再柔一点”。
- **方案**：从 2.179 的圆形裁剪源重新开始，外缘渐变从 10% 加深到 **18%**（`r=0.82R..R`），smoothstep 到 0；圆内不变。
- **结果**：`初版图标.png` 1753×1753（523,415 B）；重导出 icon/pet/ICO/ICNS/Square/StoreLogo/pet.webp。
- **安装版**：2026-11-26 20:58 重新 `tauri build --no-bundle`（2m40s）+ 安装；新 exe SHA256 `589EAB191B6DE1085D919E317E966B98411CC63B9A4D4099DA31B8F52F20DC40`，启动后 `/` 200。
- **验证**：深色背景边缘过渡明显更柔，脸/嘴大小不变。

### 2.182 日语收尾：补 10 条无例句 + 重点抽查（2026-11-26）

- **补例句**：`ここ/どれ/パン/フォーク/零/あれ/いいえ/コップ/その/どう` 10 条手写 N5 例句 + 中文，`example` 从 664/674 → **674/674**。
- **抽查**：在 40 词/40 语法基础上再固定步长抽 80 词 + 80 语法；修 `ここ` 词义（原“最近”）、`風`“专有词”、`家/授業/締める/お酒/お弁当/散歩` 词性标签、`どちら/いくつ/あなた` 措辞、`家族`“亲切”错字、`する/いる` 例句不匹配、`よく` 语气；语法 `〜までに` 解释补全。
- **同步**：`syncBuiltinMetadata` 版本 4 → **5**；真实库下次启动同步 `meaning/example/tags`，保留复习状态。
- **测试**：`ja-content` 断言 674 例句；`language-store` 元数据 5；`npm test` 284 → **285**（另含 learning 合并测试）。
- **边界**：仍未全量人工审校；剩余 24 条重复例句、专有名词译名、主题粒度未处理。

### 2.183 学习卡到期自动回流（2026-11-26）

- **问题**：2.175 的 learning 卡到期后要手动点“刷新学习卡”，离开页面只有数量提示。
- **方案**：`LanguageRoom` 在练习/词汇页每 15 秒查一次 `GET /api/language/queue?mode=learning`；把到期卡追加到当前队列尾部，不打断正在看的卡；游标之前的卡重新变 learning 时可再次追加。
- **纯函数**：`src/shared/languageQueue.ts` 的 `appendDueLearningCards(queue, index, due)`，只和游标之后的卡去重。
- **测试**：`tests/language-view.test.mts` 1 条（游标之前可再加、之后不重复）；`npm test` 285。
- **边界**：`review`/`weak` 模式不自动打断；离开房间/切词表后靠重新取队列或今天页提示；15 秒轮询是本地请求，开销很小。

### 2.184 桌宠浮动幅度加大（2026-11-27）

- **反馈**：桌宠 `pet-breathe` 的 `translateY(-3px) scale(1.015)` 浮动太小。
- **调整**：图片尺寸 92% → **88%**（200px 窗口里 176px，上下各留 12px 余量），中点改为 **`translateY(-8px) scale(1.02)`**；3.8s 周期不变。
- **安装版**：只改 `pet.html`，重新 `build` + `build:app` 后热更新 `app` 资源并重启，`/` 200；不需要重编 exe。
- **边界**：88% 尺寸下最高点仍留约 2px 透明边，不会被 200px 窗口裁掉；如还想更大，需要把 Tauri 桌宠窗口从 200 加大并重编 exe。

### 2.185 桌宠点击区收窄为圆形（2026-11-27）

- **问题**：桌宠窗口 200×200 的透明四角也在接收点击/拖动，点击区大于颜色区。
- **方案**：`.pet-shell` 改为 `pointer-events:none`；新增 `.pet-hit`（80% 宽高、`clip-path: circle(50%)`、`pointer-events:auto`）覆盖中间圆形，所有 pointer 监听改挂到 `pet-hit`。视觉仍是 88% 的 `.pet-image`，透明四角不再响应。
- **验证**：Edge headless 用同样的 `clip-path` 测试 `elementFromPoint`，圆形中心返回 `hit`、角落返回 `none`；安装版 `pet.html` 已含 `.pet-hit`，`/` 200。
- **边界**：点击区是 160px 圆，略小于 176px 视觉外缘（外圈 18% 渐变的大部分仍可点）；浮动时 hit 区跟着同一个 `pet-breathe` 动画移动。

### 2.186 日程提示词带结束时间（2026-11-27）

- **问题**：AI 只看到“08:00 学术英语”，以为没有结束时间；`CalendarStore.summaryLines/contextLine` 只用了 `occurrenceStart`。
- **方案**：新增 `eventTimeText(event)`：非全天输出 `开始–结束`（同日如 `08:00–09:35`；跨日带 `MM/DD`；全天仍写“全天”）；`summaryLines` 和 `contextLine` 都用它。
- **测试**：`tests/calendar.test.mts` 新增 1 条，断言 `08:00–09:35 学术英语` 同时出现在今日摘要和上下文行；`npm test` 285 → **286**。
- **安装版**：只改服务端，build/build:app 后热更新 `app` 资源并重启，不需要重编 exe。

### 2.187 写作 Task 1 真题 AI 批改（2026-11-27）

- **问题**：Task 1 的题面是图表页图，模型看不到；之前直接不批改，用户现在要求接上。
- **方案**：Task 1/2 共用四维 JSON 批改。Task 1 的 system prompt 明确“看不到题面图片，不要假装看到图表”，默认只评语言、结构、overview 和自洽性，不核对具体数字；UI 新增“图表信息（可选）”文本框，用户可粘贴标题/趋势/关键数据，填入后才核对数据准确性。
- **数据**：`chartNotes` 最长 4000 字，按草稿 key 存 localStorage；批改记录可带 `chartNotes`；`IeltsWritingReview.task` 从 `2` 扩到 `1|2`。
- **接口**：`POST /api/ielts/writing/review` 接受 `task:1|2` 和可选 `chartNotes`；Task 1 校验该 Test 有写作页图，Task 2 校验题面文字。
- **测试**：`tests/ielts-writing.test.mts` 新增 2 条（有/无图表信息的 Task 1 提示与解析）；`npm test` 286 → **288**。
- **安装版**：build/build:app 后热更新 `app` 资源并重启，不需要重编 exe。

### 2.188 日历切视图跟随选中日期（2026-11-27）

- **问题**：月视图里点选任意一天后切“日”，永远落在今天。原因是 `CalendarRoom` 切视图只调 `changeView(viewType)`，不带日期时 FullCalendar 沿用内部 `currentDate`（初值 `initialDate = new Date()`），点选日期只改了 React 的 `selectedDate`，没改 `currentDate`。
- **方案**：新增 `switchView()`——先 `gotoDate(selectedDate)` 再 `changeView(viewType)`（`gotoDate` 会同时更新 `currentDate`，之后 prev/next 也从这一天算起）；“今天”按钮改走 `goToday()`，先把 `selectedDate` 设回今天再 `today()`。
- **翻页兜底**：`datesSet` 里如果 `selectedDate` 已不在可见范围（翻月/翻周/切视图），跟到新范围起点（月 = 当月 1 号、周 = 周一、日 = 当天），避免切“日”时跳回旧日期；顺带右侧当天详情和高亮也跟着走。
- **验证**：`test:ui` 新增 2 条（切“日”用选中日期、翻月后跟随新范围起点），`test:ui` 83 → **85**；headless Edge + CDP 真实鼠标点击复核：点 11/24 → 切“日”到 `2026-11-24`（修复前是 `2026-11-27`）；翻到 12 月 → 切“日”到 `2026-12-01`；日视图“上一页”到 `2026-11-30` 且右侧详情同步；“今天”回 `2026-11-27`；0 console error。
- **安装版**：只改 renderer，`build`/`build:app` 后热更新 `app` 资源并重启，不需要重编 exe。

### 2.189 番茄钟 + 经期对话工具 + 随记入记忆；8/11 设计稿（2026-11-29）

- **番茄钟（2）**：`focus_sessions` 补 `cycle_id/phase/round_index/pomodoro`（旧库自动补列，老记录按工作段）；`kind=pomodoro` 参数 25/5/15/4（工作 1–120 分钟、短休 1–30、长休 5–60、轮数 2–8，前端 `focusPrefs` 可改）。`tick()` 到点收尾并自动开下一段（工作→短休→工作，每 4 轮长休），下一段从上一段计划结束时间开始避免漂移；迟到 >30 秒（睡眠/关应用）只收尾并停循环，写一条 system 消息，不补算。统计/最近记录/记忆只算工作段；休息段只落库。专注页第三个“番茄钟”分段，运行中显示第 N/4 轮、暂停/继续/跳过本段/结束循环；跳过记 abandoned、不计完成。自动切换只发一条气泡，避免“专注结束 + 休息开始”两条。
- **经期对话（9）**：新增 `ActionKind=update_cycle` 和工具 `update_cycle { action: start|end|add|set, date?, endDate?, cycleDays?, periodDays? }`；自然语言日期由模型解析、确认卡显示具体 `YYYY-MM-DD`；服务端校验未来日期/重复开始/结束早于开始/已结束记录，`end` 找最近未结束记录；删除仍只去设置。男性或 `periodEnabled=false` 不提供工具；账本行只写“更新了经期记录”，不回声日期；能力边界补“不诊断/不推荐药物/不预测安全期”。
- **随记入记忆（10）**：新增 `modules/notes.ts`（`rooms/notes`）和 `note-memory.ts`：保存/编辑可见且非敏感随记后进进程内串行队列，模型 jsonMode 提炼最多 2 条事实 → 候选卡（2.190 起候选一律直接生效；`sourceRefs=[note:<id>]`，带来源日期）；`note_memory_log` 按随记版本记录 captured/empty/failed，卡片 origin 二次幂等；无 Key/演示/预算不足/模型失败回落原文摘要卡。新增 `GET /api/notes/memory/preview`、`POST /api/notes/memory/backfill`（单次 ≤50）；随记房间“整理旧随记”先预览再确认。隐藏/敏感永不入卡，删随记不删已生成的卡。记忆卡 meta 的 namespace 改为中文房间标签（核心/关于你/专注/日程/日历/外语/写作/随记）。
- **8/11 设计稿**：新增 [`docs/PLAN_AND_ROOM_CHAT.md`](PLAN_AND_ROOM_CHAT.md)——AI 长期目标→每日待办→完成条件→记忆（含草稿审阅/撤销/顺延/条件类型/记忆事件）；房间内聊天做成右侧抽屉 + 记忆门槛入口（不做页签、覆盖不挤压、同一份历史），并按用户补充定“全局只显示房间摘要、房间内显示全部、记忆卡带房间标签”的展示规则。用户已答 1（AI 提议）/2（首次打开提示）/3（条件三项）/5（显示房间 chip）/6（写作并入）/7（模型摘要）；仅入口门槛待确认（设计稿 §6）。**未写代码**。
- **验证**：`npm test` 288 → **303**（番茄钟 4、经期工具 5、随记 6）；`test:ui` 85；lint 261 文件 0 告警；typecheck/build 通过。headless Edge + CDP（临时数据目录）：番茄钟开始→第 1/4 轮工作→跳过到短休→结束循环；随记“整理旧随记”预览显示 3 条已整理、0 条待整理；0 console error。API 冒烟：无 Key 时随记生成 `rooms/notes` 候选；`/api/focus/start|skip|finish` 番茄钟状态正确。
- **安装版**：只改 renderer + server，`build`/`build:app` 后热更新 `app` 资源并重启，不需要重编 exe。

### 2.190 记忆默认直接加入（2026-11-29）

- **决定**：用户明确“记忆收件箱的记忆现有的默认都加入记忆，以后默认都加入，不用再给我确认。等出问题再说”。
- **写入**：`MemoryStore.addCard` 把 `status='candidate'` 一律落成 `active`；sensitive/private/R18/core 也不再强制候选。检索/注入层原有过滤不变（sensitive/private/r18 仍不进普通上下文），所以“active”不影响隐私边界。
- **旧数据**：启动时 `autoApproveCandidates()` 把库里遗留的 `candidate` 全部收下，并重写 Markdown 卡片的 `status`，避免下次从文件重建退回候选。
- **UI**：设置 → 记忆的说明改成“新记忆默认直接加入”；收件箱标题改“一般不会再有新卡”，空态说明旧数据/手动待确认才在这里。误记仍可在“已生效”里改/归档/删。
- **测试**：新增 `tests/memory-auto-approve.test.mts` 2 条（写入 candidate 落成 active；旧文件 candidate 启动后 active 且文件同步）；原有 focus/schedule/language/writing/随记卡片断言从 candidate 改为 active。`npm test` 303 → **305**。
- **安装版**：只改 server + 一个设置页文案，热更新 `app` 资源并重启。

### 2.191 AI 每日待办 + 房间内聊天抽屉（2026-11-29）

- **每日计划（8）**：新增 `plan_goals/plan_days/plan_items`（`server/plan-store.ts`）+ `rooms/plan` 模块。长期目标可由 AI 用 `create_goal` 工具提议（确认卡）或手动建；日程房间新增“今天 / 日历”两个页签，“今天”页可生成 3–5 件待办（模型 jsonMode，先草稿、可移除、确认才写库）。完成条件 v1 = 专注 ≥N 分钟 / 外语复习 ≥N 张 / 手动勾选：专注/外语由服务端按当天统计自动判定，手动项点“完成”；未完成顺延到今天最多 3 次，之后标 rolled。生成/完成/顺延写 `plan.generated|completed|rolled` 事件 → `rooms/plan` 记忆。聊天提示词加今日计划摘要。无 Key/演示/预算用完时生成直接报错，不伪造计划；模型生成需要至少一个 active 目标。
- **房间聊天（11 部分）**：新增 `ChatDock` 抽屉，**不设门槛**，每个非对话房间右下角常驻“和他说两句”；与主聊天共用 App 的同一份 `messages`/`startRequest`，所以历史、记忆、流式、工具提议都同一条线。消息带 `room` 字段，主聊天和抽屉显示房间 chip（对话/专注/外语/写作/日程/随记）。`/api/chat` 接收 `room`，提示词加“当前房间”一句；有 pending 操作时抽屉提示去对话页确认。写作房间也已有这个入口，但 `WritingAiPanel` 尚未合并（下一步）。
- **仍未做（下一步）**：全局记忆按房间显示模型摘要（Q7 已定“调模型”，缓存/刷新策略待实现）、写作 AI 侧栏并入同一抽屉（Q6）；房间聊天内的工具确认卡目前只能回对话页处理。
- **验证**：`npm test` 305 → **309**（计划草稿条件/自动完成/顺延 3 条 + create_goal 1 条）；`test:ui` 85；lint 273 文件；typecheck/build 通过。headless Edge + CDP（临时数据目录）：日程“今天”页显示目标/3 条计划，手动完成任务；房间抽屉发送“你好，今天有点累。”得到演示回复，消息带“日程”chip，回对话页仍显示；0 console error。API 冒烟：建目标→确认计划→完成手动项→GET today 正常；无 Key 调 generate 返回明确错误。
- **安装版**：只改 server/renderer，build/build:app 后热更新 `app` 资源并重启，不需要重编 exe。

### 2.192 房间记忆摘要 + 抽屉房间记忆 + 写作助手并入（2026-11-29）

- **房间摘要**：新增 `server/memory-rooms.ts`。`GET /api/memory/rooms` 把 active+visible+normal 的 `rooms/*` 卡按房间分组，返回 label/count/cards/summary/stale；`POST /api/memory/rooms/summarize {room}` 用模型生成 ≤160 字摘要并缓存到 `config/memory-summaries.json`（只送最多 20 条、每条截断 200 字），无 Key/演示/预算不足直接 400。卡片条数或更新时间变化会标 `stale`，用户点“刷新摘要”才重算。
- **全局记忆视图**：设置 → 记忆新增“房间记忆（摘要）”：每个房间只显示标签 + 条数 + 摘要，可“查看全部 N 条”展开该房间卡片（可改/归档/删）；原来“已生效”只留 `global/*`（关于你/核心），房间卡不再逐张铺在全局。
- **房间内**：`ChatDock` 打开时拉一次记忆，显示“他记得这间房的 N 条”，展开列出该房间全部卡片（可滚动）；满足“全局摘要 / 房间全量 / 房间标签”的展示规则。
- **写作侧栏并入抽屉**：写作房间“规划”里的 `AI` 页签已移除；`ChatDock` 在写作房间多一个“聊天 / 写作助手”切换，写作助手直接渲染原 `WritingAiPanel`，场景上下文由 `writingDock` 外部 store 从 `WritingWorkspace` 同步（projectId/sceneId），仍只读当前场景+节拍+设定，不写正文、不进全局聊天/记忆。
- **验证**：`tests/memory-rooms.test.mts` 3 条（分组排除敏感/隐藏/归档、模型摘要缓存+stale、无 Key 报错）；`npm test` 309 → **312**；`test:ui` 85；lint 273 文件；typecheck/build 通过。API 冒烟：两条计划卡 + 一条随记卡分组为日程 2 条/随记 1 条，无 Key 摘要返回明确错误；headless CDP 实测写作抽屉“聊天/写作助手”切换、打开作品后渲染 `WritingAiPanel`、0 console error。
- **安装版**：只改 server + 设置/抽屉 UI，热更新 `app` 资源并重启。

### 2.193 抽屉内确认行动卡 + 计划项放进日程（2026-11-29）

- **抽屉内确认**：`ChatDock` 直接渲染 `ActionPanel`（只传 proposed），确认/取消/删除二次确认都在抽屉里完成，不用再跳对话页；下方保留“在对话页看完整账本”。App 仍用同一份 `actions`/`actionBusy`，确认后任务/日程/记忆立即生效。
- **计划项放进日程**：`plan_items` 新增 `task_id`；`POST /api/plan/item/schedule {id}` 用 `scheduleStore.create` 建任务（标题=待办标题，备注=计划 brief + 条目备注，`dueAt`=当天 20:00，预计时长=专注目标或 25 分钟，tag=`plan`），再把 taskId 写回计划项；重复调用幂等。`TodayPlanPanel` 非日程项显示“放进日程”，完成后显示“已在日程”。
- **验证**：`tests/plan.test.mts` 新增 1 条（taskId 关联且不被覆盖）；`npm test` 312 → **313**；`test:ui` 85；lint 273；typecheck/build 通过。API 冒烟：确认计划→放进日程→`/api/schedule` 出现 20:00 任务、计划项带 taskId、重复调用不新增。CDP 用临时库种了一条 proposed 行动，抽屉显示“等你确认 / 确认创建”，点击后卡片消失、任务创建、0 console error；计划页“放进日程”后两项都显示“已在日程”。
- **安装版**：只改 server/renderer，热更新 `app` 资源并重启。

### 2.194 任务完成条件 + 计划联动（2026-11-29）

- **任务条件**：`tasks` 新增 `condition_type`（manual / focus_minutes）、`condition_target`、`condition_focus_title`；启动自动补列。`ScheduleTask`/`TaskCreateInput`/`TaskUpdateInput` 同步。专注条件可限定某个专注任务名（如“运动”），留空=任意专注；只算当天完成的工作段。
- **自动完成**：`FocusStore.todayByTask()` 返回今天每个专注任务名的累计秒数；`ScheduleStore.setFocusReader` + `evaluateConditions()` 在每次 `snapshot()` 时判定，满足就 `update({status:'done'})`，写 `task.completed` 记忆。未满足时手动勾选被 UI 禁用，服务端 `update` 也会拒绝（“要专注满 N 分钟才能完成”）。
- **AI 工具**：`create_task` 支持 `conditionType/conditionTarget/conditionFocusTitle`，确认卡预览会写“需专注 N 分钟（运动）”。
- **计划联动**：`ScheduleStore` 完成/删除任务后通知 `PlanStore.completeByTaskId` / `clearTaskId`。计划项放进日程时继承专注条件；任务完成后关联计划项自动完成（`completion_source=auto`）；任务删除后计划项解除 taskId，恢复“放进日程”。单向联动，计划项完成不会反向改任务。
- **验证**：新增 `tests/task-conditions.test.mts` 2 条（专注条件自动完成/未满足拒绝、任务完成与删除联动计划）+ `tests/actions.test.mts` 1 条（工具条件）；`npm test` 313 → **316**；`test:ui` 85；lint **276**；typecheck/build 通过。API 冒烟：计划专注项 20 分钟→任务完成→计划项 auto done；30 分钟任务 10 分钟仍 open、30 分钟 done；删除任务后计划项 taskId 清空。CDP 实测任务卡显示“需专注 30 分钟 · 运动”，编辑表单回填 `focus_minutes/30/运动`，0 console error。
- **安装版**：只改 server/renderer，热更新 `app` 资源并重启。

### 2.195 工具门控修复：确认卡不弹（2026-11-29）

- **现象**：用户与 Owl 定三条目标，AI 说“那我建三条…确认卡会弹出来”，用户回“好”后 AI 直接说“三条都建好了”，但界面没有确认卡；查 `action_log` 最近记录没有任何 create_goal，说明工具调用根本没发生，是模型自由发挥。
- **根因**：`shouldOfferTools` 只在上一条 AI 含问号/“吗/要不要/需要我”时，才给短肯定句挂工具。实际对话里上一轮是“那我就建三条…确认卡会弹出来”，不含问句，用户“好”不挂工具；再上一轮“行，就这样吧”也不挂。模型没有工具可用，却继续声称已创建。
- **修复**：
  1. 短肯定句在上一轮明确提议（确认卡/我建/我加/帮你建/要建/挂个…）时挂工具；
  2. 最近 6 条消息在聊目标/任务/待办/日程/计划时，短肯定句也挂工具（覆盖“行，就这样吧”“好，加吧”）；
  3. “好累/好无聊”这类不是肯定答复，不挂；
  4. persona 能力边界加一句：上一轮提了要建/要记，用户回“好/行/可以/就这样吧”时必须先调工具生成确认卡，没收到工具结果不能说已建好/已创建/已完成/已记住。
- **验证**：`tests/tool-gating.test.mts` 新增 1 条（确认卡提议、目标对话、否定/闲聊反例）；`npm test` 316 → **317**；lint 274；typecheck/build 通过。没有对真实模型发测试请求，避免消耗用户 Key/预算。
- **安装版**：只改 server，热更新 `app` 资源并重启。

### 2.197 强制确认卡：短肯定句后要求模型至少调一个工具（2026-11-29）

- **复现**：用真实 Key + 临时库、完整聊天历史发“好”请求，`shouldOfferTools` 返回 true（工具已发），但模型第一次仍只回“我提了…卡出来了吗？”，没有 tool_calls；说明不是门控漏发，而是模型在该上下文里选择只说不做。
- **修复**：新增 `shouldForceToolCall(text, history)`：用户是短肯定句（好/行/可以/好，加吧），且上一轮 AI 明确在提议（确认卡/我建/再提/提一次/看卡…）时，`streamDeepSeek` 带 `tool_choice: 'required'`，强制模型至少调用一个工具。工具仍只生成提议，用户确认后才执行。
- **实测**：用完整历史 + 真实 Key 请求“好”，强制后返回 `tool_proposal`（`create_goal` “英语主线…”），确认卡路径正常。只对“明确提议后的短肯定句”生效，闲聊“好累”/否定“不行”不强制。
- **验证**：`tests/tool-gating.test.mts` 新增 1 条（确认卡/再提/看卡场景 + 闲聊/否定反例）；`npm test` 317 → **318**；lint 274；typecheck/build 通过。
- **安装版**：只改 server，热更新 `app` 资源并重启。

### 2.198 文本工具调用兜底：解析 `<tool_call>`（2026-11-29）

- **现象**：2.197 强制 `tool_choice:'required'` 后，模型把调用写成了正文：`<tool_call>{"name":"create_task","arguments":{...}}</tool_call>`，界面直接显示这段 XML，只有“最近行动”，没有新确认卡。
- **修复**：
  1. 新增 `src/shared/toolCallText.ts`：从文本里抽 `<tool_call>{name,arguments}</tool_call>`（兼容 arguments 字符串、`due_date`/`dueDate`/`note` 别名、非 JSON 的 `create_task {...}` 外壳、多块）；
  2. `streamDeepSeek` 在强制工具轮先 `bufferContent`，不让 XML 流到界面；结束后解析成 `onToolCalls`，只把干净正文一次性发出；
  3. 非强制轮如果仍出现 XML，服务端也解析成行动；客户端 `stripToolCallMarkup()` 在消息渲染时兜底隐藏旧消息里的 XML。
- **验证**：`tests/tool-text.test.mts` 2 条（别名/清理、arguments 字符串/非 JSON/多块）；`npm test` 318 → **320**；lint **276**；typecheck/build 通过。未对真实模型发请求。
- **安装版**：只改 server/renderer，热更新 `app` 资源并重启。

### 2.199 计划按真实数据生成 + 阶段（2026-11-29）

- **用户反馈**：截图里的今日计划写着“复习 30 张 N5 常用词卡片”，但用户根本没有 30 张日语复习卡。要求确认 AI 是不是真的按用户情况安排今天，不能空话；并要求引入“阶段”，长期任务分阶段、每天任务按阶段生成。
- **查实（只读真实库，未改数据）**：`ja-n5` 共 674 张，其中只有 **5 张已学**（review）+ 6 张 learning + 663 张未学；`language.json` 的 `dailyReview=30`、`dailyNew=10`，当天外语复习 0。按词表权重，日语今天只分到 **2 个新词**。所以“复习 30 张”不仅做不到，旧实现还有两个洞：
  1. 计划条件用 `languageStore.stats().todayReviewed`，只统计**当前选中词表**；切到雅思后 N5 的进度直接算 0（或拿雅思充数）；
  2. 生成时只给模型“今天已复习 N 张”，没给“每个词表还剩多少张能复习/能学”，模型只能编。
- **修复（真实容量）**：
  - `LanguageStore.planCapacity()`：按在学单词表返回 `learned/due/newCount/todayReviewed/todayNew/todayDue/reviewRoom/newRoom`；`reviewRoom = min(已学, 每日复习剩余)`，`newRoom` 直接取 `plan()` 按权重分到的新词数（不是 `dailyNew` 上限）。
  - `plan_items` 新增 `condition_deck`（启动自动补列）；外语条件必须绑词表，判定按该词表的当天数字；旧条目没绑词表的才退回跨词表总数。
  - 新增条件 `language_new`（外语新词 ≥ N 个，按词表核对），日语“过完 N5”这类目标终于能有可自动判定的新词任务。
  - `plan-ai.ts` 提示词写入真实容量、时段、过去 7 天完成/顺延、当前阶段；服务端 `normalizePlanDraft` 用 `PlanCapacity` 硬校验：超过 `reviewRoom/newRoom/可用分钟`、没写词表、目标阶段已结束的条目**直接剔除并写警告**；标题里的数字（“30 张”）与 `conditionTarget` 对不上也按容量处理。`savePlan` 确认前再校验一次，生成后被改到做不到就拒绝保存，不静默放水。
  - UI 新增“AI 这次能看到的真实情况（服务端统计）”折叠面板；每条草稿显示服务端算的“依据：N5 已学 5 张…”，被拦下的原因逐条列出；外语任务显示词表名与 `x/y` 进度；新增“今天可用 30–240 分钟”选择。
- **阶段**：
  - 新表 `plan_stages`（`goal_id/title/focus/start_date/end_date/status/seq`）+ `plan_items.stage_id`；`GET /api/plan/today` 返回 `stages`；新增 `/api/plan/stage/create|update|delete|status`。
  - `PlanStore.currentStage(goal, date)` = 已开始、未结束的最后一个 active 阶段；`advanceStages()` 在每次读取时把过了结束日的阶段标 done，并写 `plan.stage` 记忆卡（“进入/完成第 N 阶段”）。
  - 生成时：有当前阶段的目标只按该阶段重点安排，条目自动带 `stageId`；阶段都结束/还没开始的目标**不再排任务**，提示先确认下一阶段。没有阶段的目标，模型在同一次调用里给 2–4 个阶段建议（草稿里可见，保存计划时一起入库，`new:<goalId>` 临时 id 映射到真实阶段）。
  - UI：目标卡显示“第 N/M 阶段「标题」· 重点 · 到日期”；“阶段”按钮展开阶段列表（当前/已完成、完成/删除）与手动加阶段表单（名称/重点/起止日，重叠会拒绝）。
- **验证**：`tests/plan.test.mts` 4 → **10** 条（30 张剔除、可用时间总额、按词表判定、阶段归属/到期/建议入库、生成提示词含真实容量）；新增 `tests/ui/today-plan.test.tsx` 3 条（依据面板/当前阶段、阶段编辑、草稿警告+依据）；`npm test` 320 → **326**、`test:ui` 85 → **88**、lint **277** 文件 0 告警、typecheck/build 通过。API 冒烟（临时复制真实库，未动真实数据）：`GET /api/plan/today` 返回 `ja-n5 learned=5 reviewRoom=5 newRoom=2`；`POST /api/plan/confirm` 带“复习 30 张”返回 400 并说明最多 5 张；改 5 张可保存且自动带阶段与词表；无 Key 时 generate 返回明确错误。
- **真实模型回归（2026-11-29 06:11，临时复制真实库 + 用户 Key，不打印 Key）**：第一次生成因 `maxTokens:1100` 把含 9 个阶段建议的 JSON 截断（`[plan] model returned non-JSON`）；把计划输出上限提到 **2000** 并记录非 JSON 原文前 1200 字后重试：`POST /api/plan/generate {availableMinutes:120, note:'今天有课，晚上才有两小时'}` 返回 4 条 + 9 个阶段，0 warnings——雅思新词 8（=newRoom 8）、日语 N5 新词 2（=newRoom 2）、学术文章结构精读 60 分钟、睡前记录；模型没有写“30 张”。`POST /api/plan/confirm` 后 4 条全部保存、9 个阶段按 3 个目标入库、4 条 stageId 全部命中（4/4）；目标已有阶段后再生成 `stages=0`，任务仍按当前阶段。提示词另加“不要把后续阶段才做的事（如阶段 3 才写两百词摘要）提前塞进今天”。
- **边界**：`reviewRoom` 包含“复习往期”能复习的已学卡（日语 5 张），不是“今天到期”数；“专注分钟”条件仍按当天总专注累计，两条专注任务会共享同一段分钟数（未改，另开批次处理）。

### 2.200 外语按“组”进入计划 + 草稿阶段可编辑（2026-11-29）

- **用户反馈**（两张截图）：① 计划草稿里“AI 建议把目标拆成这些阶段”只能看不能改，要求这里可编辑；② 外语的复习和新词都是按“组”来的，旧设计只写“雅思新词 8 个 / 日语 N5 新词 2 个”、依据只写“未学 1615 个”，说明 AI 没有看到“所有”事实。
- **查实真实分组**（只读复制真实库）：
  - 日语 N5：第 1 组 8 张（已学 1、未学 7）、第 2 组 10 张（已学完，6 张 learning + 4 张 review）、未分组 656 张；今天要续的是**第 1 组**。
  - 雅思：第 1 组 10 张已学完、第 2 组 10 张全未学、未分组 1605 张；今天要学的是**第 2 组**。
  - 旧 `planCapacity` 只有整词表的 learned/due/newCount；复习条件按整词表计数，和“复习往期整组”对不上。
- **容量按组**：`PlanLanguageCapacity` 新增 `newGroupNo/newGroupLabel/newGroupTotal/newGroupRemaining` 与 `reviewGroups[{number,label,total,learned,due,todayReviewed}]`；`planCapacity()` 用“最近一组还有 new 的组”算今天新词组（续组，不另开新组），并统计每组今天的复习张数。`plan()` 的新词预算也改成“只能续这一组”，不再出现“分配 2 个但队列只给 1 个”。
- **发组修正**：`planSession(kind='new')` 以前直接取 new 卡、不写组号；现在先续最近没学完的组，没有才 `assignGroup` 开新组，今天页学的新词也会出现在“复习往期”。
- **计划按组**：`plan_items.condition_group`（自动补列）；`language_reviews` 必须绑一个**已学完的整组**（`learned === total`），`conditionTarget` 必须等于组总张数；没学完的组、写“组内部分张数”的条目会被剔除并说明。`language_new` 自动带上今天这组的组号。`evaluate()` 对复习条目只数**这一组**今天复习的张数（含当时是 new 的卡），不再拿整词表充数。
- **草稿阶段可编辑**：阶段建议的标题/重点/起止日改成输入框，可逐条移除；保存前做本地校验（名称≥2 字、起止日、同目标不重叠、开始日不早于今天），再交给服务端二次校验。
- **提示词/依据/UI**：提示词写“新词写第 X 组的 N 个；复习必须带 conditionGroup、target=整组张数、只选已学完的组”；依据显示“雅思 第一组（共 10 张，已学 10，到期 4，今天已复习 0）”；计划页容量面板列出每组；条目显示组名和分组进度。
- **真实模型回归**（临时复制真实库 + 用户 Key）：4 条 + 9 个阶段，0 warnings——“复习雅思第一组（10 张）”（group=1）、 “学第二组的 8 个新词”（group=2）、学术结构 30 分钟、睡前记录；模型不再写“复习 30 张”，也会按组名写标题。
- **验证**：`tests/plan.test.mts` 10 → **12** 条（按组整组校验、分组进度不拿整词表充数）、`tests/language-store.test.mts` 新增 1 条（新词进组/复习组容量）；`tests/ui/today-plan.test.tsx` 3 → **4** 条（阶段建议可改并随保存提交）；`npm test` 326 → **329**、`test:ui` 88 → **89**、lint **277**、typecheck/build 通过。API 冒烟：真实库 `ja-n5 newGroup=第一组(8/剩7)`、`ielts newGroup=第二组(10/剩10)`，`planSession(new)` 的卡带 groupNo 2/1。
- **边界**：模拟“复习”只接受已学完的整组，没学完的组要先学新词；每个词表最多展示 6 个复习组给模型；多条 `focus_minutes` 仍共享当天总专注分钟（未改）。

### 2.201 新词一组不拆：背就背整组（2026-11-29）

- **用户澄清**（截图）：计划写成“学<第二组>的 8 个新词”“学<第一组>的 2 个新词”还是在组里挑一部分；实际背的时候一组不能中途暂停，要背就背第一组/两组/三组，以整组（约 10 个）为单位。
- **根因**：`plan()` 仍按词表权重把 `dailyNew` 拆开（雅思 8、日语 2），`planSession` 再按 segment.count 只取组内一部分；计划条件 `language_new` 只要求 `target ≤ newRoom`，所以模型可以写“组内 2 个/8 个”。
- **修复**：
  - `plan()` 新词改为“**先整组续完所有没学完的组**（可能不止一个词表），再用剩余预算开**整组新组**（每组 = dailyNew 张）”；删掉 `allocateByWeight`，不再按权重拆组。
  - `planSession('new')` 按整组取卡；`queue('due'|'extra')` 也改为**有开放组就整组续完，没有才开整组新组**；`newRoom = newGroupRemaining`（整组还剩多少），不再是最多分配数。
  - `language_new` 的 `conditionTarget` 必须**等于整组剩余新词数**；写组内一部分会被剔除并说明“一组不能拆”。标题统一“背<第X组>（N 个）”。
  - 今天要背两组/三组：就是两条/三条整组任务（不同词表或不同组），不是一条任务里拆张数；语言房间“今天”页也会按整组列出。
- **真实数据**：`ja-n5` 第一组共 8、还剩 7（今天整组背 7）；`ielts` 第二组共 10、还剩 10（整组背 10）；语言计划“新词 17 个（雅思 10、日语 N5 7）”，即两组。
- **真实模型回归**（临时真实库 + Key）：5 条、0 warnings——“背雅思第二组（10 个）”（group=2）、“复习雅思第一组（10 张）”（group=1）、“背日语 N5 第一组（7 个）”（group=1）、“复习日语 N5 第二组（10 张）”（group=2）、睡前记录；模型不再写组内 8/2。
- **验证**：`npm test` **329**、`test:ui` **89**、lint **277**、typecheck/build 通过；language-store 测试改为“整组续、不拆组”，plan 测试新增“组内部分被剔除”。
- **边界**：`dailyNew` 现在表示“开一个新组的大小/剩余预算”；已有没学完的组必须整组续完，可能超过每日新词上限（因为不能暂停）；一次计划最多 6 条。

### 2.202 阶段持久化确认 + 续阶段修复（2026-11-29）

- **用户问**：确定分阶段之后，第二天让 AI 重新安排，阶段会不会被覆盖？还能一直显示、继续编辑吗？
- **结论**：**不会覆盖**。`savePlan` 只替换当天 `plan_items`，从不 update/delete `plan_stages`；`saveStages` 只给“没有 active 阶段”的目标插入新建议，已有阶段一条都不动；`advanceStages` 过期只把状态标 `done`，不删除。`GET /api/plan/today` 的 `stages` 是全量返回，目标卡“阶段”按钮一直能看到并编辑（改标题/重点/起止日、完成、删除）。
- **修复**：`saveStages` 之前用“这个目标有没有任何阶段”来判断，导致阶段全部结束（done）后，`normalizeStageDrafts` 接受新阶段建议、保存时却被跳过；现在和 `normalizeStageDrafts` 一样只看 **active** 阶段：有 active 就拒绝新建议，全部结束后允许接新阶段，旧 done 阶段保留。
- **测试**：新增“已确认阶段不会被次日重新安排覆盖，仍能显示和编辑”（次日带着覆盖建议生成 → 被忽略 → 保存后阶段还是原 id/标题 → 改标题后快照可见 → 过期后仍列表可编辑）；扩展“阶段到期后接新阶段并保存”（旧 done + 新 active 两条，stageId 指到新阶段）。`npm test` 329 → **330**。
- **边界**：阶段不会自动删除，只会在结束日之后自动标 done；同一目标最多 6 个阶段、日期不能重叠；草稿里只能改/移除建议，新增阶段在目标卡“阶段”里做。

### 2.203 计划输入框样式统一（2026-11-29）

- **用户反馈**（截图）：计划页“可选：补充今天的情况 / 今天可用”这一行的输入框和“长期目标”的输入框（p2）不一致，看起来突兀；只改输入框样式。
- **改动**（仅 CSS，不动布局/字段/行为）：把 `.plan-generate-row`、`.plan-note-row`、`.plan-empty`、`.plan-goal-form`、`.plan-stage-form`、`.plan-draft-stage-row` 里的 `input` 统一成长期目标输入框的样式——`padding:7px 9px`、`1px solid var(--line)`、`border-radius:8px`、`background:var(--panel)`、`font-size:12px`、去掉默认 outline；`:focus` 只把边框换成主色混合，不再出现浏览器默认焦点框。
- **验证**：`npm run build`、`test:ui` 89 通过；热更新安装版资源。输入框的宽度/位置/placeholder/“今天可用”下拉不变。

### 2.204 “今天”页恢复日期标题（2026-11-29）

- **现象**（截图）：日程房间“日历”页顶部有“2026年11月 / 11月30日 · 周一”，切到“今天”页后整块标题消失；原因是 `.calendar-room.is-today .calendar-toolbar { display:none }` 把标题和工具一起藏了。
- **修复**：
  - 今天页只隐藏工具按钮（`.calendar-room.is-today .calendar-tools { display:none }`），保留 `.calendar-toolbar` 和日期标题；
  - 今天页的标题/日期不再用日历里选中的日期，而是用**今天**（`todayKey`）计算，和“今日计划 · 日期”一致；日历页仍显示选中的日期。
- **验证**：`tests/ui/calendar-room.test.tsx` 新增 1 条（切“今天”后仍显示今天日期标题），`test:ui` 89 → **90**；lint 277、typecheck/build 通过；热更新安装版资源。
- **为什么刷新没变化（已修）**：2.203/2.204 前两次热更新只跑了 `npm run build`，漏了 `npm run build:app`，安装目录一直是 2.202 的 renderer，所以日期标题和输入框样式都没生效。已补跑 `build:app`，确认 `out/renderer` 与 `src-tauri/resources/app/renderer` 的 index hash 一致、安装 CSS 含 `is-today .calendar-tools` / `plan-generate-row input`，然后 07:42 重启（pid 37732 / port 37468，备份 `app.prev-20261129-0745`）。以后热更新必须看到 `[build:app] staged` 再复制。

### 2.205 计划条目补“怎么完成”（2026-11-29）

- **用户反馈**（截图）：已保存的今日计划只写“雅思 第二组 新词 ≥ 10 个 · 0/10”“手动勾选”，没说去哪个页面、点哪里、什么算完成。
- **改动**：每条 open 计划项（草稿也显示）增加一行“怎么完成”：
  - 外语新词：`去「外语」→「今天」点“学新词”，背完「雅思 第二组」（整组 10 个）；整组背完自动打勾，不要中途拆组。`
  - 外语复习：`去「外语」→「练习」→“复习往期”，选「日语 N5 第二组」整组复习（10 张）；整组复习完自动打勾。`
  - 专注：`去「专注」开始专注，今天累计满 N 分钟自动打勾。`
  - 手动：`做完后点右侧“完成”（手动勾选）。`
- **说明**：只加文案，不加新按钮/跳转；组名/词表名取自服务端容量（没绑组时用“对应词组”）。已完成/跳过/回池的条目不显示这行。
- **验证**：`tests/ui/today-plan.test.tsx` 断言草稿项出现“怎么完成：去「外语」→「练习」”；`test:ui` 90、`npm test` 330、lint 277、typecheck/build 通过；**这次跑了 `build:app`** 并确认安装 index/CSS/JS 含 `plan-how` 与提示文案，21:43 重启到 2.205。

### 2.206 外语：词表页不混其他词表，今天页按词表分开做（2026-11-29）

- **用户反馈**（p3）：右侧词表是「雅思」，练习页却出现「日语 N5」的卡片（还带来源标签）；这样的综合卡片应该留在“今天”，词表页不同词表要分开做。
- **根因**：`startPlan(kind)` 把整个 `planSession` 的跨词表 cards 直接塞进练习页，右侧 `settings.deck` 没切，所以雅思词表下滚出了日语卡；只是用“这张卡来自哪个词表”的标签兜底。
- **修复**：
  - `startPlan(kind, deck?)` 先按目标词表过滤 `cards/segments`，再 `saveLanguageSettings({deck: targetDeck})` 切到该词表，最后才进练习页；词表页一次只做一个词表。
  - “今天”页的大按钮默认做第一个词表；多个词表时额外显示“复习按词表分开做 / 新词按词表分开做”的 chip（雅思 10、日语 N5 7），点哪个做哪个。综合计划仍完整留在“今天”。
  - 只改 `settings.deck` 与当前队列，**不删/不重置** `language_cards`、`language_reviews`、FSRS 状态或计划完成；已经背完的卡不会被要求重背。
- **验证**：`tests/ui/language-room.test.tsx` 改为“先做雅思只拿雅思卡、切到雅思词表；回今天点日语 N5 才出现日语卡与假名开关”；`test:ui` **90**、`npm test` 330、lint 263 文件 0 告警、typecheck/build 通过；`build:app` 后热更新到 2.206。
- **P1 的【…】说明**：`docs/JA_CONTENT_REVIEW.md` 新增词性缩写表（名/形/形动/自动/他动/他动3/副/连体/接续），不是新功能。

### 2.207 阶段编辑器“AI 直接分”（2026-11-29）

- **用户反馈**（截图）：阶段编辑器只有手动“加阶段”，希望这里能直接让 AI 把目标拆成阶段。
- **实现**：
  - 新接口 `POST /api/plan/goal/stages/generate {goalId}`：模型把单个目标拆成 2–4 个阶段（从今天开始、日期不重叠、不超过一年、每阶段一句话重点），**只返回草稿**；无 Key/演示/预算不足直接 400。
  - 新接口 `POST /api/plan/goal/stages/confirm {goalId, stages}` → `PlanStore.addStages`：服务端按 `normalizeStageDrafts` 再校验，已有 active 阶段时拒绝覆盖；一次最多写到 6 个阶段。
  - 阶段编辑器在目标还没有阶段时显示“AI 直接分”；生成后草稿可改标题/重点/起止日、逐条移除，底部“保存这些阶段 / 重新分 / 取消”；有 warnings 显示；确认后才写库。
- **真实模型回归**（临时复制真实库 + Key）：对“一个月内把未命名小说推进到告白”生成 3 个阶段（补全主线与人物动机 / 完成告白前铺垫章节 / 写完告白场景并通读），0 warnings；确认后入库，原有 3 个目标阶段未被覆盖。
- **不重背/不覆盖**：只写 `plan_stages`，不触碰 `plan_items`、外语词卡、复习记录或 FSRS；已有 active 阶段的目标不会出现“AI 直接分”。
- **验证**：`tests/plan.test.mts` 新增“AI 直接分阶段：只出草稿，确认后写入，已有阶段不覆盖”；`tests/ui/today-plan.test.tsx` 新增“没有阶段的目标可以用 AI 直接分，改完再保存”；`npm test` 330 → **331**、`test:ui` 90 → **91**、lint 277、typecheck/build 通过；`build:app` 后热更新到 2.207。

### 2.208 重新安排保留已完成任务 + 今日归档（2026-11-30）

- **用户问**：今天还没安排，只有一张从昨天顺延、已经完成的“睡前记录”；点“重新安排今天”这张会不会消失，还是全都会消失？需要明确、修 bug，并做好已完成任务的归档。
- **确认旧行为**：`savePlan` 原来执行 `delete from plan_items where date = ?`，**会删掉当天所有条目**（包括已完成/跳过/顺延回池的）；确认新计划后那张已完成的顺延任务会从今日计划消失。只点“重新安排”生成草稿、不点保存时不会变。
- **修复**：
  - `savePlan` 只替换 `status='open'` 的待办；`done` / `skipped` / `rolled` 全部保留在当天，作为归档数据，不删。
  - 今日计划 UI 把未完成放前面，已完成/跳过/回池统一放到“已完成 / 已归档（N）”段；如果今天没有未完成，会显示“今天没有未完成的待办；以下是已完成 / 已归档”，归档仍然可见。
  - 顺延只搬 `open` 项（原逻辑），已完成不会被第二天再搬一次；重新安排不会把已完成任务重新激活，也不会重置外语/专注/计划完成。
- **现在的明确行为**：点“重新安排今天” → 先出草稿（此时不动现有计划）→ 点“保存这份计划”才替换**未完成**项；已完成的那张会留在“已归档”，不会消失，也不会被要求重做。
- **验证**：`tests/plan.test.mts` 新增“重新安排只替换未完成；已完成留在当天归档”；`tests/ui/today-plan.test.tsx` 新增“已完成的任务在‘已归档’段显示”；`npm test` 331 → **332**、`test:ui` 91 → **92**、lint 277、typecheck/build 通过；`build:app` 后热更新到 2.208。

### 2.209 昨天已完成的计划进“最近完成”归档（2026-11-30）

- **用户问**：昨天已经完成的 plan 会怎么样？会不会被今天的重新安排/顺延弄丢？
- **查实**：`plan_items` 里昨天的 `done/skipped/rolled` 一直保留（有 `date`），`carryOver` 只搬 `open`，所以不会被改状态或重做；但今天页只显示今天的计划，昨天完成项在 UI 上**看不见**，只能在容量统计“过去 7 天完成 N”里看到数量。
- **新增**：`PlanToday.archive` = 过去 7 天（不含今天）的 `done/skipped/rolled`，只读；`PlanStore.archive(date, days=7)` 按日期倒序取最多 50 条。今日计划页底部新增折叠“最近完成 / 已归档（过去 7 天）”，显示日期、标题、条件、完成/跳过/回池和完成来源；没有今天计划时默认展开。
- **明确结果**：昨天的完成项**不会消失、不会被重做、不会被今天的重新安排改掉**；会出现在最近完成归档里。超过 7 天的数据仍在 `plan_items`（带日期），只是不在“最近 7 天”列表里；目前没有跨更久的历史页。
- **验证**：`tests/plan.test.mts` 新增“昨天已完成的计划保留在最近归档，不显示今天的未完成”；`tests/ui/today-plan.test.tsx` 新增“昨天已完成的计划在‘最近完成’归档里，带日期”；`npm test` 332 → **333**、`test:ui` 92 → **93**、lint 277、typecheck/build 通过；`build:app` 后热更新到 2.209。

### 2.210 写作右栏页签被压扁，active 背景溢出（2026-11-30）

- **用户截图**：写作右栏“作品/设定/情节/大纲/阅读/笔记”里，“大纲”选中时出现一块高出页签、顶到面板上沿的深色矩形。
- **根因**：`.writing-inspector` 是 flex column；`.writing-inspector-tabs` 作为 flex item 默认可收缩，且 `overflow-x:auto`（计算后 `overflow-y:auto`）让它的自动最小高度变 0。大纲内容很长时，页签栏被压到 **16.67px**，而按钮实际高 **27px**，active 背景就溢出到页签栏上方/面板上沿。
- **修复**：`.writing-inspector-tabs { flex: 0 0 auto; }`，页签栏不再被正文挤扁；正文继续在 `.writing-inspector-body` 内滚动。
- **验证**：浏览器 computed geometry 修复前 parent h=16.67 / button h=27，修复后 parent h=35、button y=184（在栏内）；build/build:app 后安装资源里规则为 `.writing-inspector-tabs{flex:none;...}`。无单测（happy-dom 不做布局），其余 333/93 不变。

### 2.211 新词待办按“当时那一组”显示（2026-11-30）

- **P0 验收发现**：今日计划里“背第一组（7 个）”的条件行显示成“日语 N5 第三组 新词 ≥ 7 个”——标题说第一组，条件说第三组；“怎么完成”也会指到第三组。
- **根因**：`TodayPlanPanel.groupLabelFor()` 对 `language_new` 直接用 `deck.newGroupLabel`（今天当前的新组），没用待办自己存的 `conditionGroup`。今天把第一组背完后词表推进到第三组，这条待办就被贴上了新组名。
- **修复**：`groupLabelFor()` 优先用 `conditionGroup`——先在该词表 `reviewGroups` 里找同号组名，找不到再用 `groupNumberLabel()`（与服务端 `languageGroupLabel` 同一套映射）兜底；只有没存组号时才用 `newGroupLabel`。服务端不改，`plan_items.condition_group` 存的本来就是当时组号。
- **验证**：临时数据目录 + headless Edge CDP：同一份真实数据下条件行从“日语 N5 第三组 新词 ≥ 9 个”变回“日语 N5 第一组 新词 ≥ 9 个”，“怎么完成”同步改回第一组；`tests/ui/today-plan.test.tsx` 新增 1 条（今天已推进到第三组，待办仍显示第一组）；`npm test` 333、`test:ui` 94、lint 277、typecheck/build 通过。

### 2.212 P1 计划页收尾：跨天历史 + 阶段接着分 + 归档折叠 + 作品随记（2026-11-30）

- **跨天历史**：`PlanStore.history(from, to)` + `GET /api/plan/history`（只读、含未完成、`to ≤ 今天`、跨度 ≤ 180 天、最多 500 条）。今日计划页“最近完成”下面新增“查更早的计划记录”，默认最近 30 天，可改日期范围再查；不移动、不改状态、不删旧数据。
- **阶段接着分**：原来只有“完全没有阶段”才显示“AI 直接分”；现在**没有 active 阶段**（全 done）也显示，并提示“已有阶段都结束了。可以从 <最后一个结束日> 之后接着让 AI 分下一批”。`generateStageDraft` 的提示词与 normalize 起点改成 `max(今天, 最后一个结束日 + 1)`；模型给早了会被拦下并写 warnings；`addStages` 仍只在没有 active 阶段时写入。
- **今日归档折叠**：当天“已完成 / 已归档（N）”段可收起/展开，默认展开（不默认藏完成记录）；收起后仍显示“已收起 + 展开”。
- **作品随记（写作 notes 页签）**：新增 `writing_notes`（`project_id`，只属于当前作品；删作品一起清）+ `getWritingNotes/createWritingNote/updateWritingNote/deleteWritingNote`；面板支持写/改/删（删除有确认框）、标签、日期，空内容拒绝。之前是“作品内随记，下一轮接入”占位。
- **验证**：临时数据目录 + headless Edge CDP——历史默认 30 天查出 11-29 两条；归档收起后 `.plan-item.done` 0 条、展开回到 4 条；把小说目标阶段全标 done 后出现“已有阶段都结束了… + AI 直接分”；写作“笔记”页签写入一条测试随记并回显（1 条 · 标签 · 日期）；写作右栏 6 个页签在长内容（大纲 scrollHeight 3378）下仍是 tabs 35 / btn 27、不溢出。`npm test` 336、`test:ui` 98、lint 278、typecheck/build 通过。

### 2.213 专注待办按自己的归属判定（per-item attribution，2026-11-30）

- **问题**：所有 `focus_minutes` 待办共用一个“当天总专注分钟”。计划里有“写大纲 30 分钟”和“读论文 20 分钟”时，只做了前者 35 分钟，两条都会自动打勾；完成记录和实际做的事对不上。
- **数据**：`focus_sessions` 加 `plan_item_id`（旧库启动自动补列）；`FocusSession` / `FocusStartInput` 增加 `planItemId`。
- **开始**：专注页“绑定任务”新增“今日专注待办”分组（今天的 `open` + `focus_minutes` 条目）；开始传 `planItemId` 时校验“存在 / open / 专注类”，会话标题用待办标题；待办已经放进日程（`task_id`）时自动把这段也绑到那条任务。
- **判定**：`FocusStore.todayAttribution()` 只统计完成的工作段，返回 `byPlanItem` 与 `byTaskId`（同一段只算一次：带计划项归 item，否则归 task）；`PlanFacts` 增加 `focusByPlanItem` / `focusByTaskId`，`PlanStore.evaluate` 用 `attributedFocusMinutes(item)`（分钟）判定，不再用当天总数；`PlanToday.progress.byItem` 给 UI 显示每条归属分钟。
- **UI**：计划页专注条目显示 `归属/目标`（如 12/30）；“怎么完成”改成“去「专注」→「绑定任务」里选「今日专注待办 · 这条」”；专注结束提示“这一段记在「标题」里了”。
- **兼容**：旧会话没有归属，不计入任何待办（只算 `progress.focusMinutes` 和统计）；已完成状态不回退。
- **验证**：临时库 E2E——绑定 6 分钟 → 条目 `done`、`byItem=6`、当天总 36；不绑定 10 分钟 → 条目仍 `open`、`byItem=0`、当天总 46；对已完成待办开始专注返回 400“这条待办已经完成或跳过了”。`npm test` 338、`test:ui` 99、lint 279、typecheck/build 通过。

### 2.214 词汇页瘦身 + 专注绑手动待办 + 日程时长跟随（2026-12-03）

- **词汇页**：`LanguageRoom` 的“练习 · 词汇”页原来把“今天的三件事”和一行统计条（待复习/新词/今天学习/连续/正确率）塞在复习卡上方，和“今天”页重复。现在删掉这两块，词汇页只留：计划条（今天 · 复习 …）、复习往期、词卡；输入/输出/听力入口回到“今天”页的“顺手做一段”。
- **专注页绑手动待办**：`focus_sessions.plan_item_id` 现在也接受 `manual` 待办（原来只收 `focus_minutes`）；专注页下拉框分组改名“今日待办”，选项后面标“专注 N 分钟 / 手动”。手动待办结束后弹“要把「…」标记完成吗？”，确认才勾（走 `/api/plan/item/complete`）。
- **修掉遗留绑定**：绑定存在 localStorage，昨天选的计划项/任务今天完成或删掉后，下拉框会留一个不存在的值，点“开始专注”直接报错。现在选项里没有就自动清空绑定。
- **日程时长跟随**：任务表（日程 → 任务弹窗）把“完成条件”切到“专注满 N 分钟”时，“预计时长”自动等于 N 并禁用输入；改 N 时同步跟着变，不再手动调。
- **重新安排去重**：`PlanStore.savePlan` 不再把“今天已经完成”的同名待办再插一遍（之前会出现“已完成 + 未完成”两条同名）；如果新计划全是已完成的条目，直接拒绝而不是清空当天未完成。
- **验证**：临时库 + headless Edge——词汇页 `今天的三件事`/`.lang-stats` 都不存在；专注页“今日待办”列出两条手动待办，绑“写大纲”专注后弹完成建议、点完成待办变 `done`；任务弹窗切专注条件后预计时长 = 30 并禁用，改成 45 后跟着变 45。`npm test` 339、`test:ui` 99、lint 279、typecheck/build 通过。

### 2.215 外语“今天进度”侧栏 + 专注待办分组 + 手动待办直勾（2026-12-03）

- **今天侧栏（方案 A）**：`TodayPanel` 右侧浅色框从“分表进度 + 四项指标”改成“今天进度”：复习、新词各一条进度条（`已做 / 今天总任务`）+ “还剩 N 张/个”；连续、正确率两项；分表只列**今天确实有到期或新词**的词表（最多 2 行），其余去「资料」看。没有就显示“今天没有到期或新词”。
- **专注待办分组**：专注页不再把两类混在一个“今日待办”里——分成「今日专注待办」（`focus_minutes`，排在前面）和「今日手动待办」（`manual`）。一条待办只会出现一次；由 AI 决定每条是专注还是手动。
- **手动待办直接勾**：绑手动待办专注 ≥60 秒后结束，直接 `completePlanItem` 勾掉并提示“这一段记在「…」里了，待办已勾完成”，不再弹“标记完成吗”。<60 秒只记时间、不勾。
- **验证**：临时库 + headless Edge——今天侧栏 2 条进度条、分表只出雅思（到期 7）和日语 N5（到期 1）；专注页只有「今日手动待办：写两位主角…」一组；API 起一段 95 秒的会话后点结束，待办变 `done`（`completion_source=manual`），提示“待办已勾完成”。`npm test` 339、`test:ui` 99、lint 279、typecheck/build 通过。

### 2.216 “今天进度”重排：修类名冲突 + 两栏进度（2026-12-03）

- **问题**：2.215 的侧栏看着“散、重点不清”。根因是进度条复用了 `.lang-plan-bar`，而这个词汇页顶部“今天 · 复习 …”条也在用同名类（padding/border/flex），样式互相覆盖，进度条被撑成一条带边框的高盒子。
- **修复**：改用独立类名 `.lang-progress-*`；布局重排为：标题行（今天进度 + 右侧“连续 N 天 · 正确率 X%”）、两栏进度（复习/新词，各含 `已做 / 今天总量`、进度条、右侧“还剩/没有到期”）、底部“分表”胶囊（只列还有事的词表）。
- **响应式**：`>900px` 两栏，`≤900px` 单栏；`≤760px` 进度条独立一行。1440/1100/960 宽实测无横向溢出。
- **验证**：headless Edge 1440×900——侧栏 1046×124、行宽 493/493、进度条 331.9×8；1100 宽 323/323；960 宽 285/285。`npm test` 339、`test:ui` 99、lint 279、typecheck/build 通过。

### 2.217 不猜用户在哪 / 在做什么（2026-12-04）

- **现象**：用户抱怨“真不想上这个早课”，AI 回“在路上吧，这个点还没进教室”，把猜测当成事实；用户回“？”，才说“猜的。猜错了？”。
- **根因**：能力边界只有“不确定就说不确定/不要编造”，没有专门约束“用户的当前位置/动作”；同时【今天的状态】里“08:00 学术英语”被模型当成“用户正在上课”的证据。
- **修复**：①`server/persona.ts` 能力边界加两条：用户此刻在哪/在做什么/和谁/心情都不知道，不能把“吧/应该/估计”当事实；日程/课表只说明安排，不代表用户去了；猜错被指出直接承认。②`server/chat-stream.ts` 每轮追加一条 system 提醒：不要用“你已经…/你在…/人已经在…/在路上/在教室”这类事实句；“你说呢/猜/？”不等于答案，不要替用户编。③`server/calendar-store.ts` 的 `contextLine()` 末尾加“这些只是安排，不代表用户已经去了或在现场”。
- **验证**：临时库 + 真 Key 跑 3 轮——场景“真不想上这个早课”0 次断言位置（改成骂两句/问去不去/问要不要看后半节）；追问“你说呢”3/3 回“猜不到/只有你知道”。`npm test` **340**（新增 `tests/persona-prompt.test.mts`）、typecheck/lint 通过。

### 2.218 每轮提示词带当前时间（2026-12-04）

- **反馈**：用户问“现在呢”时，AI 仍像不知道时间。核查：`buildSystemPrompt` 每次调用都重建 `【当前时间】`（实测问“现在几点”答 08:37），时间本来就在；问题是它只在 system 块里，且 2.217 的“本轮提醒”强调“你都不知道”，模型倾向于一律拒答/反问。
- **修复**：`persona.ts` 抽出 `timeParts()` / `currentTimeLine()`（`每轮一行：现在是 2026年12月4日 星期五 08:37（Asia/Shanghai），上午。`）；`chat-stream.ts` 的每轮 system 提醒开头直接带 `currentTimeLine()`，并写明“可以结合时间和课表推测（说成‘这会儿课应该开始了’），或者直接问一句”，保留“不能当事实”。
- **验证**：真 Key——问“现在几点”答“现在是 08:37”；承接“你说呢→猜不到”后问“现在呢”，答“猜不到。这会儿课应该已经开始了，你在教室吗？”（用上时间、仍不编事实）。`npm test` **341**（+1：时间行格式/存在）、typecheck/lint 通过。

## 3. 注意与备注

- **不要用 PowerShell `Set-Content` 改源码**：会把 UTF-8 中文写成乱码（GBK），本次拆 `routes/language-ai.ts` 时踩过一次，整文件重写才恢复。改源码只用 `edit`/`write` 工具，或 Node `fs.writeFileSync(..., 'utf8')`；`Get-Content` 显示中文乱码不代表文件坏了，以 `read` 工具为准。

- **Key 安全**：真实 Key 只在 `.env`（浏览器版在根目录，发布版在 `%LOCALAPPDATA%\PersonaHub\data\.env`）；不要提交、不要回显、不要截图、不要写进日志。若怀疑泄露，去 DeepSeek 平台撤销重发。应用层能保证不回显/不下发前端/不进 Git；聊天记录和系统日志不在应用控制内。
- **不要重新引入 Electron**：这台 Windows 11 26200 上本地未签名 dev Electron 连 `--version` 都返回 `STATUS_BREAKPOINT`；DSH 能跑是因为它是签名成品、自带运行时。最终桌面壳用 Tauri 或正式签名方案。
- **Tauri 桌面壳已带 sidecar + 桌宠 + 托盘 + 开机自启**：开发版仍用外部 4173；发布版自带 Node 运行时和 `server/`，可独立运行。桌宠气泡栈已接；Windows 系统通知、全局快捷键还没接。
- **桌宠/托盘/开机自启**：关闭主窗口只隐藏到托盘，托盘菜单可显示/退出；桌宠图标在 `src/renderer/src/assets/pet.webp`，托盘图标在 `src-tauri/icons/pet.png`，快捷方式图标现在用安装目录独立 `PersonaHub.ico`（exe 也内嵌同一图标，`pet.ico` 仍复制到安装目录）。点桌宠打开主窗口，拖动换位置；拖动只走窗口移动，不会变成图片/文件拖拽（不触发百度网盘/微信接收区）。开机自启在托盘勾选；portable 首次运行会把注册表路径更新到当前 exe。
- **安装版/快捷方式**：已安装到 `%LOCALAPPDATA%\PersonaHub\app`，桌面和开始菜单有 `Persona Hub`；日常从快捷方式启动，不要用 `start-persona-hub-app.cmd`（开发用，关终端会结束）。更新后重跑 `scripts/install-windows.ps1`。桌面是 DSH 的 Low 完整性目录，脚本创建 `.lnk` 后会 `icacls /setintegritylevel Medium`；否则资源管理器只显示通用文件图标。
- **安装版 Key / `Failed to fetch`**：安装版只读 `data\.env`，不读仓库根 `.env`；安装脚本首次会复制，已装过的需要手动把 `.env` 复制到 `data\.env`。`Failed to fetch` 当时是两个实例/端口错位，已加单实例；如果再现，先看 `data\logs\sidecar.log` 的端口和 `netstat`。
- **不要看到黑窗**：侧车 `node.exe` 启动时带 `CREATE_NO_WINDOW`；如果你看到控制台窗口，说明跑的是旧安装/开发版，重新安装或从桌面快捷方式启动。
- **天气城市**：只由你在设置里手动搜索选择，不自动定位、不读 IP；未选城市时不请求天气；失败静默，不编造。搜索全名带省份时可能先拆地名；失败会重试并缓存，成功过一次就快。
- **主动消息/气泡**：只在 app/sidecar 运行时触发（含桌宠常驻）；托盘退出后不播报。主窗口可见/获得焦点时气泡不弹并收起（避免盖住页面），消息只进聊天记录；主窗口隐藏时气泡显示在桌宠上方，点气泡打开主窗口。现在是**气泡栈**：专注计时固定底部，普通消息向上叠，最多 2 条消息；每条消息最高 160px、10 秒单条消失；窗口按 DOM 高度从底边向上长，最大 460，避免穿模；离工作区边缘至少 12px。拖动桌宠会被夹到至少一半可见，气泡夹在工作区内。
- **定时消息**：只在 `/api/chat` 里本地解析，成功/取消/查看都不调模型；存 `data/scheduled.json`；到点写 `proactive`（`kind: reminder`），走气泡/聊天记录。支持 10 秒–7 天、最多 8 条；重启后 15 分钟内到点的补发（带“（补发）”），超过 15 分钟丢弃。要取消说“取消定时消息”；要列出说“查看定时消息”。
- **快捷词**：`天气` 直接回真实天气，不调模型；`开始专注` 打开专注，`记忆` 打开设置 → 记忆，都不发给模型。
- **外观**：亮/暗 + 6 主色存在 `data/config/preferences.json` 的 `theme` 字段；localStorage 只做同端口兜底，Rust 启动注入 `window.__PERSONA_THEME__` 防闪；删 `data` 才会丢，清 WebView 缓存不会；主色通过 `color-mix` 混入背景/面板/边框/文字，整页沉浸；桌宠气泡通过 `set_bubble_theme` 跟随主窗口主题（面板/边框/文字）。
- **字体族**：当前字体仍是 Microsoft YaHei / PingFang / Segoe UI 栈，主色只改变字体颜色和标题色；如果用户要换字体族（衬线/圆体/等宽），另做字体预设，不要和主色混在一起。
- **`access denied (os error 5)` 的真实原因**：工作区低完整性（见 1.6），不是管理员权限、WebView2 版本或残留锁问题。不要用管理员权限跑，也不要手工删系统 ACL；用 `start-persona-hub-app.cmd`（构建输出在 `%LOCALAPPDATA%\PersonaHub\build`）。
- **构建/数据位置**：构建在 `%LOCALAPPDATA%\PersonaHub\build`；发布版数据在 `%LOCALAPPDATA%\PersonaHub\data`；WebView2 缓存在 `%LOCALAPPDATA%\PersonaHub\webview`、`webview-pet` 和 `webview-bubble`。仓库内 `src-tauri/target` 和旧 `com.personahub.app.dev` 已删除。
- **打包只复制源文件**：`npm run build:app` 复制到 `src-tauri/resources/app`（gitignore）；改仓库 `persona.md` 要重新打包才影响新装；已安装的直接改 `data\persona.md`。改 `server/*.ts`（如【能力边界】块）必须重新打包，只改 `persona.md` 则复制到 `data\persona.md` 就立即生效。本次 v1.1 已有 data 的安装版**不会**自动覆盖，需手动把仓库 `persona.md` 复制到 `%LOCALAPPDATA%\PersonaHub\data\persona.md`。
- 安装包：NSIS 首次构建需从 GitHub 下载工具链；本机 2026-10-28 先卡住、后报 `Peer disconnected`，未完成。已生成便携包 `%LOCALAPPDATA%\PersonaHub\PersonaHub-portable.zip`（2026-11-08 03:05 重打，40,065,024 字节 ≈ 40.0MB，67 项，含英语（雅思 1,625 词，随机新词/加练/按组复习往期/选词表即时联动/自定义词表/导入预览/记忆汇总）、侧栏布局修复、工具链/删除/重复日程 scope、专注卡跟随主题、下拉菜单、日历二期/表单布局、首次引导、随记、经期历史/中位数预测、用量预算、看门狗、雅思写作 Task 2 批改/草稿持久化/复查修复、海南学习 EAP/ACW 1–6 周 + MOS 模考；解压后运行 `persona-hub.exe`，数据仍用 `data\`）；网络恢复后可再跑 `npm run tauri build` 生成 NSIS 安装包。
- **app 端可以调人设**：Tauri 窗口加载的是同一个 UI/API；设置、安全词、patch 预览/应用/回滚都在 app 端可用。唯一的前提是窗口能正常启动。
- **服务安全**：只监听 `127.0.0.1`；发布版每次启动生成随机 token，所有 `/api` 请求必须带 `X-Persona-Token` 或 `?token=`（`<img>`/`<audio>`/PDF 用 `apiAssetUrl()` 生成），开发版不设 token 时放行。不要暴露到局域网/公网。
- **Git**：本地 `main` 领先 `origin/main` **100+ 个提交**（2026-11-05 工具集扩展 + 需求文档补录后），尚未 push；远程 SSH 22 端口被阻断，HTTPS 可用；不要 force push。
- **PATH**：Tauri CLI 在 `C:\Users\6fish\AppData\Roaming\npm\nodejs`，本地 devDependency 也有一份；Cargo 在 `%USERPROFILE%\.cargo\bin`。已运行中的 DSH 终端可能不会自动刷新，新开终端生效。
- **`.env` 优先级**：`.env` 高于设置页临时 Key；浏览器版读根目录 `.env`，发布版读 `data\.env`；改完下一次请求生效，不用重启。
- **记忆已接入（M0 + M1）**：`memory/cards/*.md` + `memory.sqlite`（FTS5）；设置 → 记忆可开关/整理/收件箱/R18。`memoryEnabled` 默认开启，每 8 条普通消息自动整理；`r18Enabled` 默认关闭，必须先 18+ 确认。M1 的 namespace/outbox/MemoryClient 已接入专注、日程、日历三个真实模块；demo 按钮只用于验证契约。
- **专注/日程/日历/随记状态**：`focus_sessions`、`tasks`、`calendar_events`、`calendar_categories`、`calendar_reminder_log`、`calendar_event_exceptions`、`cycle_periods`、`notes`、`action_log` 都在 `memory.sqlite` 里，和 `memory_events` 共用连接，保证“状态 + 事件”同事务；删 `memory.sqlite` 会同时丢记忆索引、专注/任务/日历状态、经期历史、随记和行动账本。专注按绝对时间算，暂停/重启不丢；倒计时 5 秒 tick 自动结束。日程/日历提醒只在应用/sidecar 运行时发；日程启动时只补最近 30 分钟，日历补最近 10 分钟。当前没有 Windows 系统通知（桌面提醒走桌宠气泡）；日历已支持拖拽/缩放、单次例外/此后所有、CSV 导入，日程还没有导入/条件任务。
- **当前本机状态**：安装版已装到 `%LOCALAPPDATA%\PersonaHub\app` 并在运行；data 里城市为陵水、饭点默认 07:30/12:00/17:30、主题为暗色·薰衣草；测试主动消息已清空；便携包已更新为 2026-11-08 03:05 版本（约 40.0MB / 67 项，含英语（雅思 1,625 词，随机新词/加练/按组复习往期/选词表即时联动/自定义词表/导入预览/记忆汇总）、侧栏布局修复、工具链/删除/重复日程 scope、专注卡跟随主题、下拉菜单主题化、日历表单布局修复、日历二期、工具调用/行动账本、首次引导、随记、经期历史/中位数预测、日历、用量预算、看门狗、雅思写作 Task 2 批改/草稿持久化/复查修复、海南学习 EAP/ACW 1–6 周 + MOS 模考）。2026-10-30 已重新构建并重装，含聊天记录/磨合/“调试版本”开关/A/B 二选一/记忆 M0 + M1/专注 + 日程 + 日历 v1；`feedbackEnabled` 默认关闭、`memoryEnabled` 默认开启、`r18Enabled` 默认关闭，数据（含 8 条聊天记录、设置、Key、已有记忆卡片）保留；M0 `memory.sqlite` 启动时自动补 namespace 等 7 列，新模块表启动时创建。2026-10-30 晚又重装 R18/敏感记忆修复：两张旧敏感卡已归一化为 `sensitive + private`，不进普通检索；**已有用户记忆卡片不要清空/覆盖**；测试 demo 事件会新增 candidate，用完在收件箱删掉。2026-10-30 晚按用户要求清空聊天：`chat.json` 26 条普通消息 + `proactive.json` 12 条主动消息归零，app 已重启；`memory/cards/` 2 张、`memory.sqlite`、设置、Key、`scheduled.json` 未动。2026-10-30 晚又重装气泡主题/快捷方式图标修复：气泡通过 `set_bubble_theme` 跟随主窗口 `dark/lilac`；桌面快捷方式改为 exe 图标并把 `.lnk` 设为 Medium 完整性，图标已恢复。2026-11-01 又重装时间/白天催睡修复：`timeBlock` 完整进 prompt，17:12 实测“我累得快死了”不再催睡；“现在几点”本地答 17:13，“第二天”不再附和过了零点。2026-10-30 深夜重装日历版：`/api/calendar` 可用、5 类分类已建、原有设置/Key/2 张记忆卡片保留；日历/任务初始为空。2026-11-04 15:26 再次构建安装 11-04 修复版（Tauri ACL/安全/日期/重复/倒计时/输入法）；安装后 `/api/health`、`/api/settings` 正常，设置/Key/6 张记忆卡片保留，`Persona Hub.lnk` 仍为 Medium；抽查的桌面快捷方式（米哈游启动器）已是 Medium（用户已手工恢复，`SecurityZone` 由 3 回到 0）。2026-11-04 18:14 又构建安装气泡栈/专注计时/数据主权/80% 预算版，桌面快捷方式改用独立 `PersonaHub.ico`；2026-11-05 00:29 重建 exe 并安装经期最小版，01:33 又安装前端资源（经期 + 日历重复新建入口清理）；14:32 又构建并安装经期历史/中位数预测版。当前安装版在运行，`/api/health` 正常。**经期历史**：新版本启动时会自动建 `cycle_periods` 表，并把旧的 `periodLastStart=2026-10-30` 迁移成一条 `legacy` 记录；已有设置/Key/记忆卡片不受影响，下一次预计从 2026-11-27 起。**2026-11-06 12:54 已再次安装并重打便携包（53 项，39,922,656 字节），以 0.1 为准。**
- **首次引导（已实现，2026-11-05）**：3 步（称呼 / AI 名字 / 关系）+ 选填“关于你”；`onboardingVersion` 0/1，旧 settings 自动迁移为 1；设置 → 文件“重新查看首次引导（重启后生效）”只改回 0，**重启后**下次启动才显示，不删聊天/记忆/Key/日历；版本升级不强制重看。开发预览 `?onboarding=1` / `?onboarding=preview` 不写状态，`PERSONA_ONBOARDING=force` 启动强制显示。模块“待设定”徽标不做（用户 2026-11-05 明确：不要占位入口，直接挑模块做；英语词汇已落地）。
- **测试与安装版**：`npm test` **190 条**通过、约 9 秒；`npm run test:ui` **9 条**通过；`cargo test` 8 条通过；CI 已加 `npm run build` + Windows/Rust job（尚未在 GitHub 跑过，未 push）。2026-11-09 18:41 重建 exe/安装、18:44 首次便携包；20:09 因 lib.rs 未变，直接把新 `resources/app` 更新到安装目录（自动备份 + 房间懒加载），20:15 重打便携包（923 项，41,703,587 字节）；**22:52 又因媒体 URL 401 修复重跑 `build`/`build:app`/`install-windows.ps1`，安装目录已换新 renderer，WebView2 CDP 确认海南 MOS 7 页图与音频正常；exe 未变**；exe 与 release 哈希一致（`7F740A51…FAF9`）；启动后主窗/桌宠/气泡三个窗口都在，token 注入 32 位（带 token `/api/settings` 200、不带 401），0 console error；WebView2 只保留一个 `webview` 配置目录，内存从约 1.15GB 降到 752.7MB；当天 `auto-2026-11-09` 自动备份约 1.2MB。`data/hainan` 原卷/音频仍只在本机数据目录。
- **工具链现状**：可用 `create_task` / `complete_task` / `reschedule_task` / `delete_task` / `create_calendar_event` / `update_calendar_event` / `delete_calendar_event` / `save_memory`；没有自动执行/多步；删除必须前端两次确认。重复日程的改/删必须带 `scope`（仅这一次/此后所有/整个系列），缺省或非法失败卡；`all` 改期按位移换算主事件，保留系列锚点。改/完成/删除已有条目必须先按标题唯一匹配，找不到/重名出失败卡。确认后才会写入，账本只引用 confirmed。
- **数据备份/导出**：设置 → 文件“立即备份”写到 `data/backups/manual-*`，**不含 `.env`/Key/日志**，包含 `chat-archive/`；“导出 JSON”写到 `data/exports/persona-export-*.json`（version=5，含 `chat` + `chatArchive`、`cycle` 经期历史、`notes` 随记与 `actions` 行动账本），不含 Key；清空聊天只清当前 `chat.json` 窗口、写 `clearedAt`，归档保留但不再显示，不动记忆/任务/日历/经期/随记/账本。恢复需退出 app 后手工放回，避免运行中半覆盖 SQLite。
- **工作区协作**：工作区当前干净；`初步要求.txt` 已在 2026-11-05 经用户确认后单独提交（补月经/随记原始需求），`记忆初版.txt` 仍未定稿。若其他会话产生 `.tmp*`/论文等 untracked 文件，先确认来源，不要混入记忆层提交。
- **能力边界**：首次引导/聊天/人设/磨合/工具调用+行动账本（建、完成、改期、删除、改/删日程含重复范围）/外语（今日三件事 + 英语/日语词汇 FSRS + 输入库 40+40 听力模式/听写/跟读 + 输出本 30+30 + 错误本/周复盘 + 卡点重练；雅思 1,625 词含 11 分类与音标、日语 N5 674 词、自定义词表+重命名/删除、导入预览勾选/`.xlsx`、随机新词+分类/词长均衡、加练、按组复习往期、每日汇总进记忆、卡片标“第一组 · 新词/复习”、日语汉字/假名/罗马音、朗读、日常听力仿真、本地剑雅 15–20 听力页图/CBT/自动判分、阅读/写作真题页、写作 Task 1/2 四维批改/草稿持久化（Task 1 可选图表信息核对数据）、聊天纠错）/记忆 M0/M1/专注/日程/日历（拖拽/单次例外/CSV）/经期历史+中位数预测/随记已做；外语的口语、心理咨询、技能学习、小游戏未做；精听/AB 循环已完成；阅读/写作/本地真题只对雅思词表开放，听力仿真对英语词表开放，写作 Task 1/2 批改需要 API Key；本地真题自动判分覆盖听力/阅读，不复制版权文件；记忆汇总/周报卡需在设置 → 记忆里批准；Windows 系统通知、日程导入/条件任务、专注番茄循环/免打扰也未做；随记暂不进记忆卡片/收件箱、不做按房间可见性；工具能建/完成/改期/删除任务和日程（重复日程必须带 scope），但不能自动执行或做多步；没有批量删除/回收站。不要把未实现能力写进聊天承诺；快捷词“开始专注”打开专注，“背单词/英语/日语/外语”打开外语，“记忆”打开设置 → 记忆。
- **工作区清洁**：`.env`、`config/`、`out/`、`node_modules/` 等已忽略；提交前检查 `git status`。

## 4. 下一项交接（2026-11-06 更新）

> 2.29–2.41 已完成：工具集/删除/重复日程 scope、外语词汇（英语/日语）、雅思词表/音标/分类、队列随机/均衡/加练、分组复习、选词表联动、自定义词表（建/改名/删）/导入预览勾选/`.xlsx`、阅读/写作、聊天纠错、外语记忆汇总、词卡标签微调。用户明确说不做“待设定”占位徽标；本机测试学习数据在 03:01 清空，本次 CDP 测试用的是临时数据目录。

### 4.1 外语：听力 v1 + 本地剑雅真题已完成（2026-11-06）

- **已完成（输入库听力模式）**：默认藏正文 → 盲听整段/逐句 → 显示原文/翻译 → 英语听写 → 跟读计时 → 标记听过；`language_material_logs` 加 `read/listened`，今日“输入”读过或听过都算完成；复盘页输入统计显示“读 X / 听 Y”。不做录音、发音评分、ASR、外部音频。
- **已完成（日常听力仿真）**：日常英语显示“听力”页；6 套 Section 1–4 共 40 题（表单/笔记/单选/逐句听写），TTS 优先 en-GB，交卷判分/正确答案/原文/最近练习；顶部 IELTS / British Council / IDP 官方免费样题外链。**不打包版权音频，仿真题不是真题**。
- **已完成（本地剑雅真题）**：雅思词表“听力”页扫描本机 `D:\BaiduNetdiskDownload`（可改），索引剑 15–20 的 mp3/PDF；**只显示听力题面页图**（C20 答案区裁掉），CBT 两列大答题卡，音频联动计时（本节 + 全卷，不固定 30 分钟），交卷自动判分/逐题红绿/正确答案/Section 分/Band/最近模考。答案键 15–20 共 24 套；填空区分大小写、选择字母不敏感、29&30 多选按组。**只索引，不复制/上传版权文件**；完整 PDF 只作兜底。
- **内容 QA（下一步）**：80 段素材逐段抽查日语助词/英语搭配/翻译；6 套听力脚本抽查答案/拼写/数字口径；24 套听力 + 24 套阅读答案键、页图范围、C20 跨页答案抽查；先修明显错误，不重写全部内容。
- **下一步**：阅读错题本、全真模考串联、内容 QA、听力 P2（15–19 transcript+时间戳，用户说先等）、词表包（完整 JLPT N5–N1/托福）、周报“下周目标/连续输入天数”、错误本按类型筛选。
- **暂缓**：发音评分/语音对话（要 ASR/录音/评分标准/许可）；`.xls`、多工作表选择；剑桥真题音频/PDF 随应用分发。

### 4.2 下一个模块（本地真题之后）

- **技能学习**：目标 → AI 生成学习计划 → 落到现有任务/日程（复用 `create_task`，不新增工具）；先做“计划生成 + 任务落地 + 进度”。
- **小游戏**：五子棋/文字冒险/故事接龙；本地规则 + 同一人格，不做联网。
- **心理咨询**：风险最高，先补危机协议/转介/边界，再做对话；不建议先做。

### 4.3 收尾项（不阻塞）

- **安装版**：本次雅思听力 CBT + 自动判分已重建 Tauri（23:26）、`scripts/install-windows.ps1 -Launch` 安装（23:26）、便携包 23:26 重打（59 项，40,000,423 字节）；安装版 `/api/health`、`/api/ielts/library`（6 本、21/22 缺）、audio Range 206、page PNG 200、`/api/ielts/check` 正常；WebView2 CDP 复核雅思页签/6 页题面/40 格/07:39+30:53。`materials/weekly/listening` 由测试覆盖，桌面窗口里的实际点击仍需你点开确认。
- NSIS 安装包（虚拟网卡已能联网，可再试）、Windows 系统通知、Tauri 气泡 E2E 环境复验、便携包可选“完全绿色”数据目录。
- 语言测试数据备份 `memory-before-language-reset-20261106-030100.sqlite` 保留在 `data\backups`，确认不需要后可删。


