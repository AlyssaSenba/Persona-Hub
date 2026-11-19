# HANDOVER — 会话交接与继续开发指南

> 最后更新：2026-11-19 14:05（Asia/Shanghai）
> 状态：2.118–2.130；工作区干净、`main` 本地领先未 push；安装版在跑（11-18 00:20 资源，含 2.129）。**下一步回到产品：外语三个小收尾（§0.4）**；校园网排查已按用户要求暂停。
> 用途：上下文重置 / 换新会话时，**先读本节**，再按指针读细节。
> 原则：本文件只做“入口 + 当前状态 + 未完成清单 + 踩坑”；具体实现细节以 `docs/STATUS.md`（2.x 小节）、`docs/DECISIONS.md`、`docs/ARCHITECTURE.md`、`docs/API.md` 为准。

---

## 0. 新会话入口（2026-11-19 14:05 交接版）

### 0.0 先看这一条

**当前没有半成品**：工作区干净、`main` 本地领先未 push；安装版在跑（11-18 00:20 的资源，含 2.118–2.129），代码、数据、文档一致。最近一轮（11/17–11/18）完成了三件事：**记忆改造 P0–P2**（双方纪要 / 按段整理 / 卡片 speaker·claim / 情节列表 / 旧纪要重算 / 查重）、**外语复习进度重置**、**全仓扫描修复 13 组 bug**。

**下一步回到产品本身**：先做 §0.4 的外语三个收尾——删练习页旧“今天的三件事”面板、今天页“顺手做一段”按计划给入口、最近 7 天小图。做完再考虑两条审计遗留（提醒投递顺序、归档解析性能）。

三条别再问/别重复：
- 校园网排查按用户 2026-11-19 指示**暂停**（§0.10 保留现场，等用户再提）。
- 旧 `global/ai` 3 张卡**不恢复注入**（用户 11/17 明确，D141）。
- 外语「重置复习进度」已执行（2.128），**不要重复重置**。

### 0.1 一句话状态

- **产品**：聊天 + 记忆 + 专注 + 日程/日历 + 外语（今天/练习/资料）可用；心理咨询、技能学习、小游戏未做；外语口语/逐句时间戳未做。
- **技术**：本地 Node 服务（`server/index.mts` + `routes/`）+ React 渲染层；安装版是 Tauri 2 + 内置 Node sidecar；数据在 `%LOCALAPPDATA%\PersonaHub\data`。
- **记忆**：M0/M1 卡片 + L1 情节（schema v3）；每轮注入有硬上限（core 24 + FTS 3 + 最近 5 + 他说过 3 + 房间 4），不会随总数线性涨 token；情节注入开关默认关。
- **最近版本**：2.122–2.127 记忆、2.128 外语重置、2.129 审计修复、2.130 文档刷新。
- **基线（2026-11-19 14:02 实测）**：`npm test` 261 条、`test:ui` 24 条、lint 198 文件 0 告警、typecheck 与 build 通过。

### 0.2 开工先跑（2026-11-19 14:02 实测）

```powershell
git status --short      # 期望：空
git log --oneline -8    # 期望：最新为 “文档: 刷新交接（当前状态/快照/待办/坑/检查清单）”
npm run typecheck       # 期望：无 TS 错误
npm run lint            # 期望：Checked 198 files, 0 告警
npm test                # 期望：261 条全过（约 20s）
npm run test:ui         # 期望：24 条全过（8 个文件）
```

**当前数据快照（2026-11-19 14:00，只读副本统计）**

| 项 | 值 |
|---|---|
| `chat.json` | 200 条（11-16 16:35 → 11-18 13:25） |
| `chat-archive` | 288 条（10-30 → 11-16 16:35），模型**读不到**，只在“加载更早/展开原文”给用户看 |
| `memories` | 138 张（active 133 / archived 5）：profile 101、core 21、global/ai 5、sensitive 4、focus 3、language 2、calendar 2 |
| `memory_episodes` | 28 条，全部 `summary_kind='model'`，平均约 230 字 |
| 记忆游标 | `extractCursorAt=2026-11-18T13:25:01.081Z`；`lastExtractAt=2026-11-18T15:25:10.797Z` |
| `language_cards` | 1805 张，全部 `state='new'`；`language_reviews=0` |
| 关键设置 | `memoryEnabled=true`、`memoryEpisodesEnabled=false`、`chatRetention=200`、`demoMode=false`（真实 Key） |
| schema | v3（`memories` 已有 `speaker/claim`；`memory_episodes` 已有 `summary_kind/digest_json`） |

**安装版**：`%LOCALAPPDATA%\PersonaHub\app`，进程 11-18 00:20:35 启动至今，资源含 2.118–2.129；exe 未变（`lib.rs` 没改）。改动只在 server/renderer 时的热更新流程见 §0.7。

**关键备份**

- schema v3 前：`data/backups/manual-20261117-1552-before-v3/`
- 旧纪要重算前：`data/backups/manual-20261117T091833-before-episode-recompute/`
- 外语重置前（`VACUUM INTO`）：`data/backups/manual-20261117T095050-before-language-reset/`
- 记忆时间回填（**旧脚本备份的是改后内容**）：`data/backups/memory-timeline-*`；真正改前版本在 `data/backups/auto-2026-11-17/`
- 每日自动备份：`auto-2026-11-18`、`auto-2026-11-19`（保留 7 天）

### 0.3 这次（11/12–11/19）做了什么

| 版本 | 内容 | 关键文件 |
|---|---|---|
| 2.105 | 外语今日计划：`/api/language/plan`、`/plan/session`、`/decks/plan`；`language_decks.state/weight`；复习按权重分段不交错、新词最大余额法、课程上限 6 | `server/language-store.ts`、`server/routes/language.ts`、`TodayPanel.tsx` |
| 2.106–2.112 | 房间层级改为 今天/练习/资料；`roomTab`；课程模式页签常驻（点击退出课程）；去掉重复标题、说明移到页签下；权重写清“数字越大新词越多” | `LanguageRoom.tsx`、`styles/language.css` |
| 2.107–2.110 | 今天页版式三改：先修侧栏空档 → 两栏 → **最终单列通栏**（`max-width:1240`、4 列指标行、`≤620px` 2×2） | `styles/language.css` |
| 2.113 | 提醒：静默窗口 30 分钟 → **12 小时**，迟到照发“已经过点了”，每次最多 3 条 | `server/schedule-store.ts`、`tests/reminder.test.mts` |
| 2.114 | 混合队列卡片按**卡片自身语言**显示，并标来源词表 | `LanguageRoom.tsx`、`tests/ui/language-room.test.tsx` |
| 2.115 | 上游网络失败重试 1 次 + 按 `cause.code` 分诊报错 | `server/upstream.ts`、`tests/upstream.test.mts` |
| 2.116 | 历史消息给**用户消息**加 `[今天 08:54]` 标签，修“把今早当昨晚” | `server/time-gap.ts`（`messageTimeLabel`）、`server/chat-stream.ts`（`toHistory`）、`server/persona.ts` |
| 2.118 | 记忆注入补召回：core 取**最新** 24 条（原来取最老 12 条，新称呼/边界永远进不去）+ 每轮再带**最近 5 条事实**（修“记忆里有、AI 说不记得”） | `server/memory.ts`（`coreCards`/`recentProfileCards`/`promptLines`）、`tests/memory-prompt.test.mts`、DECISIONS D136 |
| 2.119 | 记忆卡片时间 = **对话发生时间**（原来记的是整理时刻，一批卡同一分钟、顺序全乱）+ 整理窗口按 120 分钟空档切断 + 统一 `created_at desc, id desc`；旧卡用 `scripts/repair-memory-timeline.mts` 回填 119/132 | `server/memory.ts`（`isoTime`/`addCard`/`parseMemoryExtraction`/`extractionWindow`）、`server/routes/memory.ts`、`tests/memory-time.test.mts`、DECISIONS D137 |
| 2.120 | AI 自身表态移入 `global/ai`（不进 core/普通检索）；专注卡文本带本地结束时间、`createdAt` 用事件时间；新增 `timeSource`（message/event/write），write 的卡提示词显示 `[更早消息]`、设置页标注 | `server/memory.ts`、`server/memory-worker.ts`、`MemorySettings.tsx`、`scripts/repair-memory-timeline.mts`、DECISIONS D138 |
| 2.121 | **设计定稿、无代码**：记忆主体改为 AI；AI 的话进记忆但只存“要点 + 消息 id”，原话留 `chat-archive`；情节摘要改成**模型纪要 + 覆盖校验 + 失败退回本地拼接**（P0），卡片扩 `speaker/claim`（P1） | 见 §0.11、`docs/MEMORY.md` §16、DECISIONS D139 |
| 2.122 | **记忆主体改造 P0**：`memory_episodes` 摘要改“模型纪要 + 覆盖校验 + raw 回退”；`summary_kind`/`digest_json`（schema v3）；用户拍板“他的每条回复都要一句纪要”，assistant 也必须进 points、`smalltalk` 取消；真实模型实测 6 条对话全覆盖 | `server/memory-episodes.ts`、`server/routes/memory.ts`、`server/memory.ts`、`tests/memory-episodes.test.mts`、`tests/schema.test.mts` |
| 2.123 | **按对话段落整理**：安静 120 分钟才自动整理（回访时补上一段）；`memory_meta.extractCursorAt` 游标从上次结束处接续，按 12 条切块、块与块首尾相接（最多 3 块/次）；手动“整理记忆”用 `force`；升级只建游标不重算历史 | `server/memory.ts`、`server/routes/memory.ts`、`src/renderer/src/App.tsx`、`MemorySettings.tsx`、`src/shared/types.ts`、`tests/memory-time.test.mts` |
| 2.124 | **记忆 P1**：卡片加 `speaker/claim`（user/ai/both × fact/commitment/stance/exchange）；他的话按四信号生成、落 `global/ai`；注入分【我记得你说过】【我们约定过】【我记得我说过】，他的话每轮 ≤3 条、不进 core；`force` 在全新库上也能直接整理 | `server/memory.ts`、`src/shared/types.ts`、`MemorySettings.tsx`、`tests/memory-prompt.test.mts`、`tests/memory-time.test.mts` |
| 2.125 | **记忆 P2 第一刀**：`GET /api/memory/episodes`、`/episodes/:id/messages`、`/episodes/:id/delete`；设置 → 记忆底部“情节纪要”列表，可展开原文（chat.json + 归档）、两次点击删除（只删 L1 行） | `server/routes/memory.ts`、`server/memory.ts`、`src/shared/types.ts`、`webLab.ts`、`MemorySettings.tsx`、`tests/ui/memory-settings.test.tsx`、`tests/memory-episodes.test.mts` |
| 2.126 | **重算旧纪要**：`scripts/recompute-episodes.mts`（`npm run episodes:recompute`，默认 dry-run）；24 条 raw 全部重算成 model（0 跳过），长度 104–397 字；先备份 `memory.sqlite*` | `scripts/recompute-episodes.mts`、`server/memory.ts`（`updateEpisodeDigest`）、`package.json`、`tests/memory-episodes.test.mts` |
| 2.127 | **P2 收尾**：只读查重脚本 `npm run cards:duplicates`（119 张卡只命中 2 组误报，无需合并）；旧 `global/ai` 3 张卡保持不注入（重归类会每轮带出自我描述） | `scripts/find-duplicate-cards.mts`、`package.json`、DECISIONS D141 |
| 2.128 | **外语复习进度重置**（用户“现在重置”）：清 9 条 `language_reviews`，1805 张卡回 `new`（due=现在、FSRS 归零、group_no=0）；保留词条/自定义词表/输入输出记录/词表在学与权重；`VACUUM INTO` 备份 | `scripts/reset-language-progress.mts`、`package.json`、STATUS 2.128 |
| 2.129 | **全仓扫描修复 13 处**：重复日程误删守卫、seedDeck 只灌一次（删卡不复活）、陈旧 countup 收尾、日历 12h 补发、`3点15分后` 绝对优先、草稿失败不丢、设置 form 不被覆盖、队列 index、loadQueue/cancel 错误处理、空 assistant 不入库、verify/备份/专注渲染/任务拖拽 | 见 STATUS 2.129 的 13 条 |
| 2.130 | **交接文档整体刷新（无代码）**：把“当前状态、数据快照、待办、踩坑、检查清单”集中到 HANDOVER §0，新会话只读这一节即可接手 | `docs/HANDOVER.md`、`docs/STATUS.md` |

### 0.4 下一步待办（按优先级）

> 用户 2026-11-19 明确：校园网先放一放，**专注原本的产品工作**。1–3 是原工作里最后三个外语小收尾；4–5 是审计遗留；6 以后等用户点名。

1. **删掉「练习 → 词汇」里旧的“今天的三件事”面板**：和新“今天”页重复（两套口径）。先搜 `TodayPanel` / “三件事” / 相关 class，确认只删旧面板、不动新计划。
2. **今天页“顺手做一段”按计划给入口**：现在按右栏选中的词表给（雅思→听力真题/阅读/写作；日常→听力仿真；日语→输入/输出）。计划是多词表混合时，应改成按 `plan.decks` 给入口。
3. **今天页“最近 7 天”小图（可选）**：`window.lab.getLanguageWeekly` 已有，补 1080p 下半屏空白。
4. **审计遗留：提醒投递顺序**：`schedule-store.takeDueReminders` 先写 `reminded_at`、`calendar-store.takeDueReminders` 先写 `calendar_reminder_log`，`proactiveStore.append` 失败时提醒永久丢失。修法：拆 `selectDue()` + `markReminded()`，index 在 append 成功后再标记（失败下轮重发，可能重复但不再丢）。
5. **审计遗留：聊天归档解析性能**：`chat-history.archive()` 每次保存都重读当月 jsonl；`pageBefore/hasEarlier` 全量读所有月份。历史越长越慢。修法：进程内维护已归档 id 集合 / 按文件倒序取够 limit 即停。
6. **大模块（未开始，等用户拍板）**：心理咨询、技能学习、小游戏；外语口语/逐句时间戳也不主动做。
7. **明确不做 / 暂停**：校园网排查（用户 11-19 暂停）、Windows 计划任务/系统通知、调整提醒时间安排、app updater（用户说做好再打）、push（除非明确授权）。
8. **记忆 P2 剩余（可选，先问用户）**：情节归档 UI、查重“合并/归档候选”UI。旧 `global/ai` 重归类**不做**（D141）。

### 0.5 这次动过的关键位置（按主题查）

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

### 0.7 环境（重要）

- **仓库**：`C:\Users\6fish\Desktop\AI伙伴`（2026-11-17 已回到 C:；2026-11-19 确认仍在这里、`main` 干净）。
- **路径会漂**：11/12 华为“文件搬家”把桌面移到 `D:\HuaweiMoveData\Users\6fish\Desktop\AI伙伴`，11/17 又回 C:。新会话先 `Test-Path <候选>\.git` + `git log -1` 确认；DSH 的 cwd 可能是空壳目录，别在里面改东西。
- **数据**：`%LOCALAPPDATA%\PersonaHub\data`：`memory.sqlite`、`memory\cards\*.md`、`chat.json`、`chat-archive\*.jsonl`、`config\web-settings.json`、`backups\`。当前快照见 §0.2。
- **运行安装版**：桌面 `Persona Hub` 快捷方式，或 `%LOCALAPPDATA%\PersonaHub\app\persona-hub.exe`；关闭主窗口只是隐藏，托盘“退出”才结束。当前进程 11-18 00:20 启动，含 2.118–2.129。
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
- **验证**：`npm run typecheck` / `lint` / `test` / `test:ui` / `build`；打包后 `build:app` + `npm run verify:package`（会起临时 sidecar 检查 health/`/`/pet/bubble`）。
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
18. **新增测试文件必须登记** `package.json` 的 `test` 脚本（`test:ui` 是 glob 自动收）；当前基线 261 / 24，改动后同步 STATUS/ARCHITECTURE 的数字。
19. **桌面产物不要进仓库**：`deepseek-netdiag-*.txt`、临时 `.mjs`、诊断报告一律放桌面/临时目录；提交前 `git status` 必须干净、无 untracked。
20. **不要对既有大文件跑 `biome format`**：会重排大量无关代码（11/17 `server/index.mts` 踩过，已回滚）；只格式化新建文件。

### 0.9 用户偏好（继续遵守）

- **先给方案再改代码**；不要“顺手”改无关的地方；一次一个逻辑变更、小步提交。
- 层级就是：今天（管家）> 练习 / 资料；不要把词表放回导航，也不要在每个词表下再塞一个“今天”。
- 视觉：**单列通栏**、大屏不要切两栏（两栏两版都被否）；别过度留白；说明文字放页签下面，不重复房间名。
- 回答先给结论/原因，再给方案；不要用“已完成 X 项”的机械清单凑数。
- **不恢复旧 `global/ai` 注入**（2026-11-17 明确，D141）；**校园网排查暂停**（2026-11-19）；外语重置已执行（2.128），不要重复。
- 用户在意“记忆别丢要点、别编、可审可删”；也确认过“记忆 token 不用省到极致”，但别把卡片编辑成超长（单卡上限 500 字，正常 30–80 字）。
- 中文 UI/文案；隐私与 R18 硬边界不能松；不要把未实现能力写进聊天承诺。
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
- 情节归档 UI、查重“合并/归档候选”UI（未做）。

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

### 0.12 新会话检查清单（照这个顺序接手）

- [ ] 读 §0.0–§0.5；确认 `git status` 干净、`git log` 与 §0.3 对齐。
- [ ] 跑 §0.2 四条检查（typecheck / lint / test / test:ui）；失败先修再开工。
- [ ] 从 §0.4 选 **1 项**，先给方案再改代码；一次只做一个逻辑变更。
- [ ] 改完：typecheck → lint → test → test:ui → build；涉及渲染再 `build:app` + 按 §0.7 热更新安装版。
- [ ] 更新 `docs/STATUS.md` 新编号 + `ARCHITECTURE`/`API`/`README` 对应处；收尾时更新本文件 §0。
- [ ] 本地 commit（中文写文件 + `git commit -F`）；不 push、不加 co-author；确认无 untracked。
- [ ] 汇报：做了什么、验证结果、未完成风险、备份/回滚路径。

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
