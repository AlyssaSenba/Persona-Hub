# ARCHITECTURE — AI伙伴

## 当前任务运行架构（2026-12-18）

主聊天和专项线程经 [agent 路由](../server/routes/agent.ts)调用[运行器](../server/agent-runtime.ts)。历史段落 A5、A20、A29、A37 等记录旧版 /api/chat 协议及其演进。新入口由服务管理上下文、原生工具调用、结果回传和执行策略。架构与验收范围见[任务架构](AGENT_RUNTIME.md)，协议见[接口](API.md)。

Tauri 主进程管理 Node 服务。React 只发新请求并按序号获取进度。SQLite 的 agent_sessions、agent_messages、agent_runs、agent_events、agent_steps、agent_jobs 分别记录会话摘要、消息、任务检查点、可重放事件、操作回执和定时委托。主聊天的 chat.json 仍提供窗口、归档与旧版兼容。使用原窗口 ID 增量建立会话历史，超过 24 小时轮转。会话内一次只有一项未结束委托，冲突返回 409。后台调度每两秒检查到期委托，前台运行时暂缓启动新委托。旧动作账本保留，已有写工具共用业务服务。数据库内同步操作与步骤回执同事务。外部操作先占用再发送，启动恢复时没有明确回执的写入标记待核实。

桌面打包按锁文件和当前平台收集 Node 服务依赖。verify:package 在源码树之外启动独立副本，检查网页、桌宠、任务接口，并用模拟模型运行完整任务测试。在线备份通过 SQLite VACUUM INTO 生成独立快照。恢复备份会移开旧 WAL，取消旧快照中尚未开始的委托，未完成任务须核实。

> 本文分两部分：**第一部分对应当前实现（以源码为准），覆盖聊天/人格、记忆、工具账本、专注/日程、外语、写作与桌面壳等**；**第二部分保留早期规划与尚未落地的设计，当前实际状态以 README、HANDOVER 与源码为准**。桌面壳使用 Tauri 2（见 [DECISIONS](DECISIONS.md) D051），发布版内置 Node sidecar（D052）。

# 第一部分：当前实现

## A1. 总览

```text
┌──────────────────────────────────────────────┐
│ Tauri 2 主窗口 + 透明桌宠窗口（Windows / WebView2） │
│ 或浏览器（Edge / Chrome / Firefox）            │
│  React 19 + TypeScript，src/renderer          │
│  window.lab = createWebLab()（fetch + SSE）   │
└───────────────▲──────────────────────────────┘
                │ HTTP（仅 127.0.0.1）
┌───────────────┴──────────────────────────────┐
│ Node 服务 server/index.mts（无框架，node:http） │
│  开发：外部 npm start（项目根目录）             │
│  发布：Tauri 启动内置 sidecar（随机端口）       │
│  /api/*  设置 · 聊天(SSE) · 调试 patch · health │
│          preferences · weather · proactive/events │
│          memory · focus · schedule              │
│  静态托管 renderer/                            │
│  server/persona.ts  提示词组装                 │
│  weather / scheduler / proactive  天气与提醒    │
│  focus-store / schedule-store  专注与日程状态   │
│  DeepSeek 调用（fetch，流式 / 非流式）          │
└───────────────┬──────────────────────────────┘
                │
   persona.md（缺失时回退 persona.example.md）· config/ · .env
   开发：项目根目录；发布：%LOCALAPPDATA%\PersonaHub\data
```

**一句话**：窗口只做 UI；模型调用、文件读写、API Key 都在本地 Node 服务里；服务只监听回环地址。开发版由外部 `npm start` 提供 4173 服务；发布版由 Tauri 启动 `resources/app` 里的 Node sidecar（随机端口），退出时一并结束。主窗口是 React 构建；桌宠是独立静态页（Tauri 本地资源），点一下打开主窗口；关闭主窗口隐藏到托盘。主窗口顶部栏有全局“全屏 / 退出全屏”按钮：只给 `.app` 加 `is-sidebar-hidden` 收起左侧房间栏；外语房间同时收起右侧词表栏并改单栏；外语标题/页签保留；顶部栏保留退出入口，Esc 也可退出；不调用系统级 fullscreen。

## A2. 技术栈与平台

| 层 | 选型 |
|---|---|
| 前端 | React 19 + TypeScript，手写 CSS（`src/renderer/src/styles.css` 只做入口，按房间拆在 `styles/*.css`）；日历用 FullCalendar 6.1.22 + `chinese-days`；桌宠是独立静态页 `src/pet/pet.html`，气泡是 `src/pet/bubble.html` |
| 构建 | Vite 8（`vite.config.mts`，输出 `out/renderer`） |
| 桌面壳 | Tauri 2.12 + Rust 1.99.1 + WebView2（Windows）；主窗口 + 透明桌宠 + 托盘 + 开机自启 + 单实例；发布版内置 Node 24 sidecar |
| 服务 | Node ≥ 24（`node:sqlite`；22 早期版本需要额外 flag），`node --experimental-strip-types` 直接运行 `.mts`，无打包、无 Web 框架 |
| 模型 | DeepSeek `deepseek-flash`，非思考模式，OpenAI 兼容 `chat/completions` |
| 校验 | Zod（`server/schemas.ts` + `server/validation.ts`） |
| 类型检查 | `tsc --noEmit`（`npm run typecheck`） |

平台：**Windows 与 Linux 均可运行**（macOS 理论可用，未验证）。只用 Node 内置模块；无原生依赖，不需要编译工具链。

| 脚本 | 作用 |
|---|---|
| `npm run build` | `vite build` + `scripts/copy-pet.mjs`（复制 pet/bubble 页），生成 `out/renderer`；**只跑裸 `vite build` 会丢这三个页面** |
| `npm run build:app` | 先校验 `out/renderer` 比 `src/renderer`/`src/shared`/`server`/`persona.example.md` 新（否则直接退出 1），再复制 `server/`、`src/shared/`、`persona.example.md`、`renderer/`、Node 到 `src-tauri/resources/app`（不改源文件） |
| `npm start` | 启动 Node 服务并自动打开浏览器 |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm run lint` | Biome 静态检查（formatter + 少量安全规则；全量 151 文件） |
| `npm run verify:package` | 用 `resources/app` 里的 node 启动打包后 sidecar，检查 health/`/`/pet/bubble |
| `npm run tauri dev` | 开发版窗口（加载外部 4173 服务） |
| `npm run tauri build` | 发布版（安装包；首次需联网下载 NSIS） |
| `start-persona-lab-web.cmd` | Windows 一键：装依赖 → 构建 → 启动 |
| `start-persona-lab-web.sh` | Linux/macOS 一键：同上 |
| `start-persona-hub-app.cmd` | Windows 一键：复用/启动 4173 服务 → 在工作区外构建并打开 Tauri 窗口（开发用） |
| `scripts/install-windows.ps1` | 安装到 `%LOCALAPPDATA%\PersonaHub\app`，创建桌面/开始菜单快捷方式 |

环境变量：`PORT`（默认 `4173`）、`NO_OPEN=1`（不自动打开浏览器；自动打开在 Windows 用 `cmd /c start`、macOS 用 `open`、Linux 用 `xdg-open`，失败只打印网址）。

## A3. 目录结构

```text
persona.example.md         通用人设示例（个人 persona.md 在数据目录，不提交）
server/
  index.mts                HTTP 入口、路由分发、非流式 DeepSeek 调用、启动/定时器
  chat-stream.ts           /api/chat 流式主流程 + SSE/取消 + 专用 helper
  upstream.ts              DeepSeek 上游网络层：网络失败重试 1 次 + 按原因码分诊报错
  content/catalog.ts       只读内容包目录（Zod schema + deck/course 注册）
  http.ts / errors.ts / validation.ts   统一 json / HttpError / Zod parseBody
  schemas.ts               请求体 schema（chat/settings/actions/language review…）
  backup.ts                手动+自动备份、恢复标记与启动时替换
  routes/actions.ts        行动账本路由（列表/确认/取消）
  routes/calendar.ts       日历路由（列表含经期虚拟事件/增删改/分类）
  routes/language.ts       外语纯本地路由（词表/队列/复习/导入/材料/听力仿真）
  routes/language-ai.ts    外语模型路由（输出批改/错误本/周复盘/阅读/写作）
  routes/chat.ts           聊天流式/历史/取消（/api/chat 调 chat-stream）
  routes/content.ts        GET /api/content 只读内容包目录
  routes/focus.ts          /api/focus*（状态/开始/暂停/继续/结束）
  routes/schedule.ts       /api/schedule*（任务列表/建/改/删）
  routes/notes.ts          /api/notes*（随记列表/建/改/删 + 旧随记记忆预览/回填）
  routes/cycle.ts          /api/cycle*（经期历史/增删改清空）
  routes/learning.ts       /api/feedback + /api/learning*（磨合/反馈）
  routes/memory.ts         /api/memory*（快照/重建/上下文/模块 demo/更新/抽取）
  routes/debug.ts          /api/debug*（patch 列表/提案/预览/应用/停用/启用）
  routes/proactive.ts      /api/proactive + /api/events（主动消息/SSE）
  routes/hainan.ts         /api/hainan*（进度/MOS 页图音频/判分/草稿/评估）
  routes/ielts.ts          /api/ielts*（本地真题索引/媒体/判分/写作/错题）
  routes/data.ts           备份/导出/设置/偏好/主题/天气/用量
  text.ts                  共享文本工具（clampText）
  persona.ts               系统提示词 / patch 提案提示词 / 预览提示词
  topics.ts                “挑话题”的随机方向与触发判断（wantsTopic）
  preferences.ts           城市/天气开关/饭点/网络提醒设置
  weather.ts               Open-Meteo 地理编码、天气缓存与提示词
  scheduler.ts             早报/天气变化/饭点定时器
  network.ts               30 秒网络探测、断/恢复主动消息
  proactive.ts             主动消息存储 + SSE 订阅
  scheduled.ts             用户请求的定时消息：时间解析、持久化、到点投递
  focus-store.ts           专注状态机 + focus_sessions 表 + focus 统计
  schedule-store.ts        任务/提醒 + tasks 表 + 日程摘要
  calendar-store.ts        日历事件/分类/重复展开/提醒 + calendar_* 表
  modules/focus.ts         专注模块 manifest（rooms/focus）
  modules/schedule.ts      日程模块 manifest（rooms/schedule）
  modules/calendar.ts      日历模块 manifest（rooms/calendar）
  modules/notes.ts         随记模块 manifest（rooms/notes，模型提炼）
  note-memory.ts           随记 → 记忆候选：串行队列、版本日志、模型提炼/原文回退
  modules/demo.ts          M1 demo 模块
  memory-client.ts         模块访问记忆层的唯一入口
  memory-episodes.ts       L1 情节：模型纪要提示词/解析/覆盖校验/格式化 + raw 回退 + 查询词/评分/选择纯函数
  memory-worker.ts         outbox worker + 确定性摘要
src/
  shared/types.ts          前后端共享类型（LabApi、设置、patch、事件）
  pet/pet.html             透明桌宠页（本地 Tauri 资源，内联脚本）
  pet/bubble.html          气泡窗口页（本地 Tauri 资源，主窗口可见时隐藏）
  renderer/
    index.html
    src/
      main.tsx             入口，挂载 window.lab
      apiUrl.ts            本地 API token；apiAssetUrl() 给 img/audio/PDF 补 ?token=
      webLab.ts            LabApi 的 HTTP 实现（含 SSE 解析）
      App.tsx              聊天界面、安全词/快捷键、调试入口
      theme.ts             亮/暗 + 主题色（preferences + localStorage 兜底）
      assets/pet.webp      桌宠图标源文件（构建时复制到 out）
      components/          SettingsModal、AppearanceSettings、WeatherSettings、DebugModal、FocusRoom、CalendarRoom、NotesRoom、LanguageRoom
      styles.css           入口：@import 顺序不能改
      styles/              base / settings / rooms / calendar / notes-onboarding / language / hainan
src-tauri/                Tauri 2 桌面壳 + 发布版 sidecar 启动
  tauri.conf.json         窗口/资源打包/构建命令
  src/lib.rs              sidecar 启动、主窗口/桌宠/托盘、开机自启、数据目录
  icons/pet.png           托盘/窗口图标
  icons/pet.ico           快捷方式图标
  resources/app/          构建生成（git 忽略）：server、persona.example.md、renderer、node.exe
scripts/
  build-app-resources.mjs 复制打包资源（源文件不动）
  copy-pet.mjs            构建时复制 pet.html/bubble.html/pet.webp 到 out/renderer
  install-windows.ps1     安装到 LocalAppData + 桌面/开始菜单快捷方式
  repair-memory-timeline.mts 一次性把旧记忆卡片的 createdAt 回填成“对话发生时间”（默认 dry-run）
  recompute-episodes.mts  一次性把旧 raw 情节重算成模型纪要（默认 dry-run，--apply 先备份 memory.sqlite*）
  find-duplicate-cards.mts 只读查重：同 speaker+claim 的 bigram 相似卡候选（不自动合并/删除）
  reset-language-progress.mts 重置外语 FSRS 进度（清 language_reviews、卡片回 new；VACUUM INTO 备份；默认 dry-run）
vite.config.mts           前端构建
config/                    运行时（git 忽略）：web-settings.json、persona-patches/*.json
out/                       构建产物（git 忽略）
```

## A4. 运行时数据与密钥

- 设置：`config/web-settings.json`（开发版）或 `%LOCALAPPDATA%\PersonaHub\data\config\web-settings.json`（发布版）（称呼、关系、安全词、演示模式、调试版本反馈开关 `feedbackEnabled`、有启用 patch id、**用户资料**：`userGender` / `nationality` / `userNotes`、**家人称呼**：`familyRole` / `familyAddress`）。**不含 API Key。**
- 家人称呼：只在 `relationship === 'family'` 时进提示词；选项按用户性别筛选（女/男各一组，`none` 与 `unspecified` 给全部），与性别不匹配的值回落为 `unspecified`；`familyAddress` 截断 12 字。
- 用户资料：`userGender` 为 `unspecified | male | female | none`（`none` = 无性别），`nationality` 截断 40 字，`userNotes` 截断 500 字；旧设置文件缺字段时由 `loadSettings` 补默认值，读 JSON 时会去掉 BOM（否则整份设置会静默回落到默认值）。
- patch：`config/persona-patches/<uuid>.json`，一个 patch 一个文件；停用 = 从 `activePatchIds` 移除，文件保留；重新启用 = 把 id 加回（`POST /api/debug/activate`）。
- 学习/磨合：`learning/moments.jsonl`（用户原话 + 回复 + 反馈 + 原因 + 可选改写；二选一时还有 `alternativeReply` + `preference`；不存全量聊天；默认 90 天清理）和 `learning/experiences.json`（候选/生效/停用；同时生效最多 8 条，注入取最近 5 条）。开发版在仓库根，发布版在 `data/learning/`；`.gitignore` 有排除。心理咨询/危机/性内容用关键词粗筛，命中不落盘。
- 聊天记录：`chat.json` 只保留最近 N 条（设置 100/200/500，默认 200；普通 user/assistant，按 `createdAt` 升序（同毫秒用户先、AI 后，后一条 +1ms）；过滤主动消息和 `[错误]`；开发版仓库根，发布版 `data/chat.json`，gitignore）。更早的消息追加到 `chat-archive/YYYY-MM.jsonl`（按 id 去重，只追加不覆盖），第一次归档前把原 `chat.json` 复制到 `backups/chat-before-archive-*.json`；`chat-archive/meta.json` 记录清空时间，清空后不再从归档翻出旧消息。它只是“刷新后还在”，不是长期记忆；模型每轮只取最近 20 条。见 A29 和 DECISIONS D125。
- 记忆：`memory/cards/<id>.md`（一条记忆一张卡，frontmatter + 正文，Markdown 真相源）+ `memory.sqlite`（`node:sqlite` + FTS5 索引，可重建）。M1 卡片带 `namespace/module/room/sharePolicy/role/origin/schemaVersion/speaker/claim`；`speaker`（user/ai/both）与 `claim`（fact/commitment/stance/exchange）标识“谁说的/什么性质”，老卡默认 user/fact；默认 `global/core|profile|sensitive`，模块卡片放 `rooms/<room>`，咨询放 `private/counseling`，AI 自己的立场/问答放 `global/ai`（不进 core、不进普通检索，只按 FTS 召回，见 D138/D140）。开发版仓库根，发布版 `data/`；`.gitignore` 覆盖。中文检索用应用层“单字 + bigram”token，不裸用 `unicode61`/`trigram`。L1 情节记忆另存 `memory_episodes`（schema v3：`summary_kind`/`digest_json`，只写摘要，不改卡片检索/FTS）。卡片 `createdAt` 记**对话发生时间**（来源消息最早一条，模块卡用事件时间），`timeSource` 标 `message|event|write`，`updatedAt` 记整理/写入时间；旧卡用 `scripts/repair-memory-timeline.mts` 回填（见 D137/D138）。
- 专注/日程/日历/经期/随记/行动状态：`memory.sqlite` 里另有 `focus_sessions`、`tasks`、`calendar_events`、`calendar_categories`、`calendar_reminder_log`、`calendar_event_exceptions`、`cycle_periods`、`notes`、`action_log`，与 `memory_events` 共用连接，状态 + 事件同事务写；删 `memory.sqlite` 会同时丢记忆索引和专注/任务/日历/经期/随记/行动记录。`contextPack.moduleState` 由 `MemoryStore.registerModuleState` 提供，不经过记忆卡片。
- 用量：`usage_log` 记录每次 DeepSeek 调用的 `kind/model/input_tokens/output_tokens/cache_hit_tokens/cache_miss_tokens/cost_cny/estimated/created_at`；与 `memory.sqlite` 同库，删库会一起丢。今日/本月统计按本机本地日界。
- **API Key 不进 `config/`**：开发版优先读根目录 `.env`，发布版读 `%LOCALAPPDATA%\PersonaHub\data\.env`；每次请求实时读取。设置页临时填的只保存在 Node 进程内存、不落盘、不写日志。渲染层只得到 `hasApiKey` 与 `keySource`。
- 路径基准：默认 `process.cwd()`；发布版由 Tauri 传入 `PERSONA_DATA_DIR`、`PERSONA_WEB_ROOT`，并设置 `PERSONA_PARENT_PID` 让 sidecar 在窗口退出后自停。
- persona：仓库和安装包只带 `persona.example.md`；开发版优先读数据目录的 `persona.md`，缺失时回退到示例。发布版首次运行把示例复制成 `data\persona.md`，之后读这个可编辑副本（每轮读取，改完下一轮生效）。个人 `persona.md` 不提交 Git。
- 桌面壳：主窗口/桌宠/气泡**共用** `%LOCALAPPDATA%\PersonaHub\webview` 一个 WebView2 用户数据目录（一个 user data folder = 一套 browser/GPU/utility 进程组；三套目录会翻三倍内存，见 D133）；旧的 `webview-pet`、`webview-bubble` 目录已不再使用，可手动删除。构建产物在工作区外的 `%LOCALAPPDATA%\PersonaHub\build`。原因是本机工作区被 Windows 沙箱标为低完整性，目录内构建的 exe 会继承低完整性，写不了 WebView2 数据目录。
- 天气/提醒：城市和饭点存 `config/preferences.json`；天气缓存 `data/cache/weather.json`；主动消息 `data/proactive.json`（最近 100 条）；用户定时消息 `data/scheduled.json`（最多 8 条，到点后删除）；定时状态 `config/scheduler-state.json`；主题也在 `preferences.theme`。城市只由用户手动选择，不读 IP/系统定位。

## A5. 聊天流程

1. UI 调用 `window.lab.sendChat`，`POST /api/chat`，响应为 SSE。
2. 服务端用当前人设（`persona.md`，缺失时回退 `persona.example.md`）+ 设置（含用户资料）+ 有启用 patch 组装系统提示词（`buildSystemPrompt`），拼上最近 20 条历史（过滤 `[错误]` 开头的消息），每条历史和当前用户消息前都加 `[今天 08:54]` / `[昨天 21:30]` 这种本地时间标签只加给**用户消息**（含当前这条；助手消息不加，否则模型会学着自己也带标签），模型据此分清“今早/昨晚”，不再按消息顺序猜。提示词含【当前时间】：本机日期、星期、时:分、时区和时段；每轮重建，但只作为背景，不主动报时、不推断用户行为。用户问“现在几点/今天几号/星期几”时在 `/api/chat` 先本地直答，不走模型；提示词末尾再放【时间校准（优先于聊天内容）】，避免模型从“第二天/熬夜”推断时间。11–19 点额外写“现在是白天/傍晚，不要命令睡吧/去睡/晚安/关灯”；用户说累/困时先问“想闭眼休息十分钟，还是想聊会儿”，不替用户决定作息。如果设置了城市并取到天气，还含【当前天气】（现在/今天/未来几小时）；没有数据时明确写“没有可用数据、不要编造”。资料段只列有填项，并附“不是记忆、没填不要猜、对话中改了就以最新说法为准”的规则。
3. 演示模式或未配置 Key：`server/chat-stream.ts` 的 `demoReply` 逐字符块推送；否则 `streamDeepSeek` 转发 DeepSeek 流（用量通过 `recordUsage` 回 index 的唯一 `UsageStore`）。
4. 事件 `chunk` / `done` / `error` 逐条推给 UI；`POST /api/cancel` 通过 `AbortController` 中止；客户端断开也会中止。
5. 对话中修改资料只影响本会话（提示词每轮重建）；持久化要回设置页保存——P0.5 没有工具调用，模型无法写设置。
6. 只有用户把选择权交出来时（正则匹配“挑个话题”“接下来聊什么”等），才随机注入一条【本轮倾向】（想法/日常/小事/假设）；普通应答不注入，避免每轮硬开话题。预览接口从不注入，保证前后对比一致。
7. 提示词只用当前人设的正文；`## 18. 版本` 段（变更记录）不注入，避免模型复述内部机制。
8. 定时消息请求在服务端**先于模型**本地处理（`server/scheduled.ts`）：解析“30 分钟后/明早 8 点/1 小时 30 分钟后”等时间，成功则写 `data/scheduled.json` 并直接流式确认；取消/查看也直接回复；识别不到明确时间时先问。这类请求不调模型，避免模型一边说“做不到”一边应用已经排好。到点由 5 秒 tick 写入 `proactive`，走和天气/饭点相同的气泡/聊天通道。
9. 学习/磨合：AI 消息可点“像/一般/不像”（不像可加原因/改写），写入 `learning/moments.jsonl`；“重生成”记弱负反馈。反馈按钮由设置里的“调试版本”开关 `feedbackEnabled` 控制，默认关闭；关闭只隐藏入口，有生效经验仍保留。点“不像”提交后会调 `POST /api/learning/compare` 生成另一版，匿名 A/B；选完把 `alternativeReply` + `preference` 一起写入 moments。设置 → 磨合手动“整理经验”成候选；用户收下后，下一轮在提示词末尾注入最多 5 条生效经验（候选/停用不注入）。经验是策略短句，不是用户事实；事实仍归记忆。
10. 聊天记录：挂载时 `GET /api/chat/history` + `GET /api/proactive`，合并后按 `createdAt` 升序显示（同毫秒用户先、AI 后，见 2.137）；历史读取失败时**禁止写回**并每 3 秒重试，避免空数组覆盖 `chat.json`；成功后流式结束 250ms 防抖把普通消息 `POST /api/chat/history`。主动消息不写进 chat.json，避免和 proactive.json 重复。服务端把提交的消息和已有窗口按 id 合并、按保留上限截断，超出的进归档；聊天页顶部出现“加载更早”时用 `before/beforeId/limit` 取归档上一页，并保持当前滚动位置。
11. 记忆：自动整理改成**按对话段落**（2026-11-17，STATUS 2.123）：一段安静满 120 分钟才触发，隔 2 小时以上回来会先补上一段；`memory_meta.extractCursorAt` 记已整理到的最后一条消息时间，服务端从游标之后取未整理的段、按 12 条切块、块与块首尾相接（最多 3 块/次），手动“整理记忆”用 `force` 只整理当前窗口最后 12 条且不推进游标。第一次升级只把游标设到最新一条，不重算历史。每次整理调 `POST /api/memory/extract`：抽取 0–5 条卡片，normal 高置信自动 `active`，core/sensitive/r18/推断/低置信进 `memory/cards/` 的 candidate，用户收下才注入；同时用同一窗口写 L1 情节（模型纪要 + 覆盖校验 + raw 回退，详见 `docs/MEMORY.md` §16 与 D139）。聊天时 `memoryStore.promptLines(input.text, settings)` 取 **core（按时间倒序，最多 24 条）+ FTS5 命中 3 条 + 最近写入的 5 条事实**（同一行去重），按【我记得你说过】【我们约定过】【我记得我说过】分组后追加到系统提示词末尾；他说过的卡片（`speaker=ai`）只走 `global/ai` 的 FTS、每轮 ≤3 条、不进 core（承诺除外）；sensitive/r18/candidate/archived/hidden 不进普通检索；最近通道见 D136。R18 关闭时不生成/不提/不写/不检索。卡片 `createdAt` 取来源消息最早时间（D137）；model 情节注入格式 `[纪要 11-16 01:22 | chat]`，`summary_kind`/`digest_json` 落 schema v3。设置 → 记忆底部可查看/展开原文/删除 L1 情节（`GET /api/memory/episodes`、`.../messages`、`.../delete`，STATUS 2.125）。**2026-11-22 大管家视角**：聊天层额外调 `MemoryStore.householdLines()` 取其他房间（`rooms/*`，排除 chat/demo）的 active/normal 卡，每房间最新 2 条 + 当前句子相关命中，最多 10 条；`ProactiveStore.promptLines()` 取最近 8 条主动消息；两者分别在 `buildSystemPrompt` 的【其他房间的记忆（只作背景）】【你之前主动发过的消息（应用代发）】段注入。private/sensitive/r18/candidate 仍不进入。
12. 模块记忆：模块只通过 `MemoryClient` 的 `ingest/remember/query/contextPack` 接入，不直接写记忆库。模块状态 + `memory_events` 同事务写入；worker 每 2 秒消费，确定性摘要优先；`contextPack` 只给 global core/profile + 本房间 + 24h 聚合简报；咨询/private、游戏 role、R18、sensitive 不进普通上下文。demo 模块用 `POST /api/memory/demo` 验证 outbox → 卡片；专注、日程、日历有接真实 manifest/事件。
13. 模块状态：每轮聊天把日历摘要（今天日程）、日程摘要（今天待办/逾期）和专注摘要（今日/本周/进行中）拼进系统提示词的【今天的状态（只作背景）】，明确 AI 不能替用户建/改日程、任务或开始/结束计时。该状态不受 `memoryEnabled` 影响，也不写成记忆卡片。
14. 打开对话定位：`.chat` 的 `scroll-behavior` 改为 `auto`，`view === 'chat'` 变化时用 `requestAnimationFrame` 直接滚到 `scrollHeight`；长历史不再从顶部慢慢 smooth 滚到中间。有待确认行动时仍优先滚到行动卡。

## A5.1 前端数据层（TanStack Query + Zustand）

- `main.tsx` 挂 `QueryClientProvider`：`retry: 0`、`refetchOnWindowFocus: false`、默认 `staleTime: 10s`。
- `FocusRoom`：`['focus']`（5 秒轮询）+ `['schedule']`（30 秒 stale）；`CalendarRoom`：`['calendar', start, end]`；`NotesRoom`：`['notes']` + mutation `setQueryData`；`LanguageRoom`：`['language-state']`（`staleTime: 0`，写操作 `applySnapshot` 回写；重进必须等 `isFetchedAfterMount` 再灌 queue/form）+ `['language-cards']` + `['language-today']`；`SettingsModal` 文件页：`['backups']`。
- Zustand + persist：`store/focusPrefs.ts`（专注上次类型/分钟/绑定）、`store/notesPrefs.ts`（随记筛选）。
- 约定：写接口返回整份 snapshot 时优先 `setQueryData` 让 UI 即时更新；列表/派生数据用 `invalidateQueries`。`language-state` 是手动缓存，新增外语写接口必须回写或 invalidate，不能只改本地 state。
- 记忆 L1：`MemoryContextPack.episodes` 由 `MemoryStore.contextPack()` 返回最近 ≤3 条 normal 情节短行（220 字/条），sensitive/private/archived 默认排除；`memoryEpisodesEnabled`（默认 false，要求 memoryEnabled）开启时，`chat-stream` 只把最近 2 条传给 `buildSystemPrompt` 的【最近情节（只作背景）】段。

## A5.2 内容包目录（只读）

- `server/content/catalog.ts` 用 Zod `ContentPackSchema` 定义 `{id, kind, title, description, language, version, source, license, entriesPath, count?, hidden?}`；`contentCatalog()` 从 `LANGUAGE_DECKS` + `HAINAN_EAP_WEEKS`/`HAINAN_ACW_WEEKS` 生成 29 包（5 个内置词表 + 12 个海南周词表 + 12 个周课程），不搬数据、不读本机文件。
- `GET /api/content`（`server/routes/content.ts`）只返回目录；`entriesPath` 是仓库内路径/锚点，不是 HTTP URL；前端以后按 `kind` 决定走词表、课程还是 exam 加载。
- 许可：雅思词表 MIT；Phrasebank 归 University of Manchester，仅个人学习；海南课程资料在 `data/hainan`，不进安装包/不对外分发。任何新内容必须先补 source/license，再注册。

## A6. 人设调试（patch）流程

- 入口：设置里的“调试人设”、快捷键 `Ctrl+Shift+D`、聊天里输入安全词（在 UI 本地拦截，不发给模型）。
- 提案：`POST /api/debug/propose`，模型在 JSON 模式下输出 `{title, summary, rules[≤6], examples[≤4]}`，服务端清洗并校验，没有规则则报错。
- 预览：`POST /api/debug/preview`，对至多 4 条样例分别用“当前”和“当前 + 新 patch”各生成一次，返回前后对比；不写盘。
- 应用：`POST /api/debug/apply` 写 patch 文件并加入 `activePatchIds`，下一轮聊天生效。
- 回滚：`POST /api/debug/revert` 从 `activePatchIds` 移除，文件保留。
- 重新启用：`POST /api/debug/activate` 把 id 加回；设置页列出有停用的 patch，可一键恢复，避免“回滚即永久丢失”。
- 提案提示词（`server/persona.ts`）要求 patch 只调语气、称呼、情绪、主动性等，不得改安全 / 内容 / 危机 / 能力边界；这是提示词层面的约束，服务端没有字段白名单校验。

## A7. 天气、饭点、网络与主动消息

- 城市：设置页手动搜索（Open-Meteo geocoding），存 `config/preferences.json`；不自动定位、不读 IP/系统定位。搜索先拆省份（“海南某城市”→“某城市”），失败重试一次，成功写 `data/cache/places.json`，下次直接命中。
- 天气：Open-Meteo current/daily/hourly；缓存 `data/cache/weather.json`；每轮聊天注入【当前天气】；未设城市时提示词明确“没有数据，不要编”。
- 播报：sidecar 内 scheduler 每 20 秒检查；07:30–10:00 早报一次；12:00/18:00 拉取并和上次快照对比，只有下雨/温度≥3℃/降水概率≥30% 变化才播报；失败静默。
- 饭点：默认 07:30 / 12:00 / 17:30，可在设置里开关/改时间；到点只说到点，不猜吃没吃。
- 主动消息：写 `data/proactive.json`（最近 100 条），经 `/api/events` SSE 推给主窗口和桌宠；主窗口加载时 `GET /api/proactive` 补历史并标“主动”。
- 网络：sidecar 每 30 秒 `HEAD https://www.baidu.com/`，连续 2 次失败才算断；只在断/恢复时写 `network` 消息，启动初始状态不播报；设置里可关。
- 定时消息：用户说“30 分钟后提醒我喝水 / 明早 8 点叫我 / 1 小时 30 分钟后提醒我开会 / 3 天后提醒我 / 周五下午 3 点”时，服务端解析相对/绝对时间，存 `data/scheduled.json`（最多 8 条，10 秒–7 天），5 秒 tick 到点写 `reminder` 主动消息；应用重启后 15 分钟内到点的会补发（前缀“（补发）”），超过 15 分钟的丢弃。取消/查看命令整句锚定（“明天9点提醒我取消订票”是新建提醒，不是取消全部）；“每天/每周/每月”暂不支持，会明确拒绝而不是只排一次。时间解析失败或没给时间时先问，不调模型、不空口答应。
- 桌宠气泡栈：独立 `bubble` 窗口，位于桌宠上方。Rust 的 `BubbleData.items` 保存 `[专注, 消息1, 消息2]`；`bubble.html` 用 `flex-direction: column-reverse`，专注固定在底部，新消息不断向上叠。普通消息最多 2 条（旧的自动让位），每条 CSS 最高 160；专注计时由 `pet.html` 每秒 `GET /api/focus` 后调 `show_focus_bubble`，主窗口最小化/关闭时显示，恢复主窗口时隐藏。专注项带结构化 `meta`（kind/status/elapsedSec/plannedSec/taskTitle/todaySec/todaySessions），渲染成独立卡片：状态、大号剩余或有专注时间、任务、进度、今日累计；暂停变琥珀色；卡片不响应点击，不会触发“打开主窗口”。普通消息才可点击。`show_bubble` 追加消息，`dismiss_bubble` 单条 10 秒后移除，`hide_focus_bubble` 移除计时；页面量 `#bubbles` 实际高度后加 2px 调 `resize_bubble`，Rust 用新高度把窗口底边固定在桌宠上方，最大 460，避免重叠/穿模。最小化判断用 Win32 `IsIconic`（Tauri `is_minimized` 在最小化窗口上不够可靠）。主窗口可见/获得焦点时气泡收起；`/api/events` 重放的旧消息（超过 30 秒或早于桌宠页启动 2 秒）不再冒泡。桌宠移动时气泡跟随；拖动桌宠时保证至少一半窗口在屏幕内。气泡主题：主窗口 `theme.ts` 把计算出的 `--panel-2`/`--line-strong`/`--text` 通过 Tauri `set_bubble_theme` 写进 `BubbleThemeState`；`bubble_state` 返回 `items/theme`，`bubble.html` 的 `applyTheme` 给普通消息写背景/边框/文字；专注卡只取 `accent` 做进度/状态色，保持自己的深色卡片外观。主窗口是 localhost 远程 URL，capability 需要 `remote.urls` + 自定义 `allow-set-bubble-theme`/`allow-persona-commands` 权限，否则 IPC 会被 ACL 拒绝。
- 桌宠拖动：宠物图用 CSS `background-image` 而不是 `<img>`；`dragstart` / `selectstart` / `dragover` / `drop` 全部 preventDefault；`pointerdown` 捕获指针，移动超过 6px 才调 `start_dragging`。这样 WebView2 不会把宠物当成图片/文件拖给百度网盘/微信，也不会出现禁止符或拖不动。
- 快捷词：`天气` 在客户端直接 `getWeather` 并回真实数据，不调模型；`开始专注` 打开专注房间，`记忆` 打开设置 → 记忆，都不发模型。
- 触发只在 app/sidecar 运行时发生；托盘退出后不播报。

## A8. 安全现状

- 只监听 `127.0.0.1`。发布版由 Tauri 用 OS CSPRNG（`getrandom`）生成 32 字节随机数并转成 64 位十六进制 token，通过 `PERSONA_API_TOKEN` 传入，同时传 `PERSONA_API_TOKEN_REQUIRED=1`；该标志为 1 而 token 为空时 sidecar 直接退出。开发版无 token 时仍允许本机调试，启动日志标明认证模式。**不要用反向代理 / 端口转发暴露到局域网或公网**。
- 校验 `Host`（仅 127.0.0.1/localhost）；带 `Origin` 的 API 请求只接受本机、`tauri://localhost`、`http(s)://tauri.localhost`；POST 必须是 `application/json`；`/api/events` 只回具体 Origin，不再用 `Access-Control-Allow-Origin: *`。
- 静态文件托管用 `path.relative` 校验，拒绝 `..`/绝对路径；畸形 `%` 返回 400；请求体按字节上限 5 MB（`Content-Length` 或累计字节超限都返回 413），并用 `Buffer.concat` 统一解码 UTF-8；非法 JSON 返回 400。
- 设置/聊天/偏好/主动消息/定时消息/调度状态用临时文件 + `rename` 原子写；JSON 解析失败会改名 `.corrupt-<时间戳>` 保留，不再静默覆盖。
- API Key 不落盘（`.env` 除外，有 gitignore）；`config/` 在 `.gitignore` 中。
- 前端 CSP 在 `src/renderer/index.html`，仅允许同源和 `localhost` 连接。
- 完整的安全设计（路径守卫、prompt injection、工具确认）属规划，见 [SECURITY](SECURITY.md)。

## A9. 验证方式

已有 `npm test`（348 条：新词学习步/毕业调度、到期学习卡回流、日程提示词带结束时间、写作 Task 1/2 真题批改、日语内容不变量（674 词/674 例句/280 语法/主题/振假名）/定时/重复/预算/5MB 413/气泡页/专注卡/经期中位数与历史/随记（含敏感硬过滤）/首次引导/行动账本（建/完成/改期/删除/改日程、重复日程 scope、确认 CAS 与中断恢复）/聊天流式（localTimeReply、toHistory、演示 SSE chunk→done、cancel）/聊天顺序（同毫秒 user 先 +1ms）/写作（项目隔离、Codex/情节、字号区间、搜索、每日目标、阅读、AI 上下文、记忆卡、导出）/外语（FSRS/词库/导入预览/自定义词表/雅思词表与音标/日语/阅读/写作/聊天纠错/记忆汇总、房间视图判定、删卡不复活）/内容包目录/L1 情节记忆（模型纪要提示词/解析/覆盖校验/格式化/raw 回退/查询评分/筛选/contextPack/提示词段/schema v3 迁移/按 id 取与删除/重算摘要）/记忆整理时机（切段/游标/closed 判定）/记忆注入（分组/他说过的话≤3 条/core 排除 his stance/最近事实通道/敏感不外泄）/记忆卡片（speaker/claim 解析与默认值/frontmatter 重建）/记忆时间（来源消息时间、窗口切分/同分钟兜底/时间来源标注）/专注卡文本可区分/专注陈旧会话收尾/日历 12h 补发/重复日程删除守卫/排程绝对时间优先/focus+schedule+notes+cycle+learning+memory+debug+proactive+hainan+ielts 路由/日历例外/定时消息 ack/memory outbox 幂等/schema 与索引/Origin 与 API token/Zod 请求校验/安全边界，见 A15）。改动后至少执行：`npm run typecheck`、`npm run lint`、`npm test`、`npm run test:ui`（Vitest + Testing Library，102 条组件/纯函数测试，含写作对话框、树/大纲板拖拽、确认框/书架删除、导出对话框/范围/打开目录、AI 流式解析与面板（含多轮历史）、排版偏好、记忆 P2 归档/查重、日历视图定位、日语主题筛选、设置关于页、新词两键/复习三键，`maxWorkers=4`）、`npm run build`，再 `npm start` 在演示模式下走一遍引导、聊天、设置（含用户资料和经期）、随记和调试 patch 流程。改动服务端逻辑时，优先补测试；需要手工往返时用临时工作目录 + `PORT=4199 NO_OPEN=1 npm start`，不要动正在用的 `config/`。

桌面壳改动：开发版 `start-persona-hub-app.cmd`（或设置 `CARGO_TARGET_DIR` 后 `npm run tauri dev`）应能开窗并加载 `Persona Lab`；发布版先设 `CARGO_TARGET_DIR=%LOCALAPPDATA%\PersonaHub\build`，再 `npm run tauri build -- --no-bundle`，安装脚本会识别该位置或仓库内 `src-tauri\target\release`。有用 2026-11-04 构建 + 安装验证；sidecar 日志在 `%LOCALAPPDATA%\PersonaHub\data\logs\sidecar.log`（追加写，超过 5MB 重建）。安装包（NSIS）首次构建需联网下载工具链，本机 2026-10-28 卡在 GitHub 下载，尚未验证。

桌宠/托盘：开发版和发布版都应出现 200×200 透明桌宠和托盘图标；关闭主窗口只隐藏，点桌宠恢复主窗口，拖动可换位置（均有验证）。2026-11-04 起 `capabilities/default.json` 显式放行 `show_main/api_base/resize_bubble/hide_bubble/bubble_state`；之前 Tauri 只允许 `show_bubble`/`set_bubble_theme`，其余 IPC 会被 ACL 拒绝。桌宠/气泡被 Alt+F4 关闭时也只隐藏，托盘“显示桌宠”可恢复。桌宠默认放在右下角上方（1296,500），避免点击时命中 Windows 通知。时间提示词：临时脚本调用 `buildSystemPrompt`，确认含【当前时间】和真实本地时间。

开机自启：设置里/托盘勾选后写 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 的 `Persona Hub` 值（带 `--autostart`）；登录启动时主窗口隐藏、只显示桌宠。有用 release 验证注册值和 `--autostart` 隐藏主窗口。

安装版：运行 `scripts/install-windows.ps1` 后，桌面/开始菜单快捷方式目标应为 `%LOCALAPPDATA%\PersonaHub\app\persona-hub.exe`；从快捷方式启动不出现终端，关闭主窗口仍在托盘。桌面在本机被 DSH 标成 Low 完整性，新建 `.lnk` 会继承 Low，资源管理器只显示通用文件图标；安装脚本对快捷方式执行 `icacls /setintegritylevel Medium`，图标改用安装目录下独立的 `PersonaHub.ico`（exe 仍内嵌同一图标；独立路径可避开 Explorer 对旧 exe 图标的路径缓存），并用 `ie4uinit -show` 刷新图标缓存；必要时 `ie4uinit -ClearIconCache`。

安装版数据：安装脚本首次把仓库 `.env`/`config` 复制到 `data`（有有不覆盖）；安装版只读 `data\.env`。单实例：第二次启动只唤起有有主窗口，不会起第二个 sidecar。有用 `/api/settings`（`demoMode=false`、`hasApiKey=true`）和真实 DeepSeek 流式请求验证。sidecar 的 `node.exe` 用 `CREATE_NO_WINDOW` 启动，启动时不应出现控制台窗口。

天气/提醒：`/api/weather/search?q=北京` 返回地点，保存后 `/api/weather?force=1` 返回真实 current/today；聊天问“现在天气”会按注入数据回答。把午饭时间设成当前分钟后，scheduler 在 20 秒内写 `proactive`，`/api/proactive` 能读到。设置页“天气与提醒”显示“未选择（不会自动定位）”。

主动消息闭环：临时探测服务器模拟断网，连续 2 次失败后出现“网断了”，恢复后出现“网恢复了”；桌宠气泡在 1280×720 下位于桌宠上方，主窗口可见时气泡保持隐藏；点气泡能打开主窗口；把桌宠移到屏幕外，窗口被夹到至少一半可见。快捷词“天气”在有设城市时返回真实天气；2026-10-30 起“开始专注”打开专注房间、“记忆”打开设置 → 记忆，不再只留一条用户消息。2026-10-29 复核修正：气泡不再用 `scrollHeight + 4`（窗口高度会反过来把元素撑高，每条消息 +2px，最后顶到 220），改为量气泡自身高度；一行文字固定 54、无外阴影、窗口额外 2px 防裁下边框；`resize_bubble` 用新高度算位置，避免下边框压到桌宠后面；`show_bubble` 主窗口可见时先收气泡，主窗口 Focused 也收；启动时 `/api/events` 重放的旧消息不再冒泡。

定时消息（2026-10-29 临时 43117 实例验证）：`POST /api/chat` 发“10 秒后提醒我测试定时”，SSE 立即返回“好，10 秒后（19:56），我会让应用提醒你：测试定时…”，`data/scheduled.json` 写入一条，5 秒 tick 在到点后写入 `proactive`（`kind: reminder`、`text: 到点了，测试定时。`），随后 `scheduled.json` 清空；临时 store 验证了 8 条上限、取消、15 分钟补发窗口和过期丢弃。解析器覆盖 `30min后`、`30分钟后`、`半小时后`、`一个半小时后`、`1小时30分钟后`、`明早8点`、`今晚9点半`、`下午3点`、`8:30`、`明天晚上8点`；无“提醒/叫我/发消息”的时间句不拦截。

设置/主题：无头 Edge 打开设置，左侧 10 个模块（人设/关于你/模型/天气与提醒/外观/patch/磨合/记忆/调试/文件），右侧只显示当前详情；切“亮色 + 雾蓝”后 `data-theme=light`、`data-accent=ocean`，body 背景由 accent 9% 混出浅蓝灰、文字为深蓝灰，localStorage 写入 `{"mode":"light","accent":"ocean"}`，刷新后保持；主色会混入背景/面板/边框/正文，不只是按钮。安装版 `POST /api/appearance` 写 `preferences.theme`；随机端口重启后 Rust 注入 `window.__PERSONA_THEME__`，首屏仍保持保存的主题。

学习/磨合（2026-10-29）：临时 4211 实例验证 `POST /api/feedback` 写入 3 条、`GET /api/learning` 返回 `momentsCount=3`；`/api/learning/update` 的 activate/retire/delete 往返通过；`consolidate` 无 Key 返回 400；敏感词“我不想活了”返回 `skipped=true` 且不落盘；`buildSystemPrompt` 末尾注入 `【磨合经验】`；无头 Edge 截图确认“磨合”页候选/生效列表和聊天消息的“像/一般/不像”面板；真实 DeepSeek 整理调用产出 1 条候选（`source: judge`，`status: candidate`），未自动生效。`learning/` 有在 `.gitignore`。

聊天记录（2026-10-29）：临时 4212 实例 `POST /api/chat/history` 提交乱序 4 条（含 proactive 和 `[错误]`），`GET` 返回 2 条且按 `createdAt` 升序；无头 Edge 发送“新消息”后 reload，历史仍在（“first/second/新消息”按时间排序）。`chat.json` 有在 `.gitignore`。

二选一（2026-10-30）：4173 真实 Key 调 `/api/learning/compare` 返回另一版（“累就先把手里的事放一放…”）；临时 4214 演示模式用无头 Edge 走通“不像 → 选原因 → 提交 → A/B 弹窗 → 选 A”，`moments.jsonl` 写入 `alternativeReply` + `preference`；`buildConsolidationPrompt` 含原版/新版/用户选。

记忆 M0（2026-10-30）：`node:sqlite` 3.53.4 + FTS5 实测可用（打包 Node 24.21 同样支持）；中文 bigram 方案 1/2/3+ 字均命中，20k 插入约 386ms、100 查询约 1ms；临时 4215 真实 Key 抽取 2 条（1 条 semantic 自动生效、1 条 core 进收件箱）；`/api/memory/rebuild` 从 Markdown 重建、`approve` 往返通过；无头 Edge 确认设置 → 记忆页、R18 复选框、卡片列表。R18 无确认时保存后 `r18Enabled=false`。

记忆 M1（2026-10-30）：临时 4216 验证 `POST /api/memory/demo` 写入 outbox，worker 2 秒内生成 `rooms/demo` candidate；`approve` 后 `contextPack({module:'demo',room:'demo'})` 返回该卡片，`chat` 房间不返回；`contextPack` 隔离测试显示 global core/profile、rooms/focus、private/counseling 不串房；M0 SQLite 复制后启动自动补 `namespace/module/room/share_policy/role/origin/schema_version` 七列；无头 Edge 确认“验证模块接入”按钮和分房间 badge。

专注/日程（2026-10-30，临时 4217）：`/api/schedule/create` 建任务 → `/api/focus/start` 绑定 → pause/resume/finish 往返；elapsed 按绝对时间增长；强杀服务后重启，running 会话仍在且 elapsed 包含停机时间；倒计时 5 秒 tick 自动结束；<60 秒结束不写主动消息；20 分钟会话（回填 `running_since` 模拟）生成 `rooms/focus` candidate，任务完成生成 `rooms/schedule` candidate；approve 后 focus contextPack 可见、chat 不可见；到点任务写 `reminder`，改到期时间后 `reminded_at` 重置并能再次提醒；CDP 无头 Edge 确认房间栏、专注页、日程页、编辑/新建、无日期任务自动切“全部”。

日历（2026-10-30，临时 4219）：创建定时/全天/每周重复事件，重复展开 7 条 → 标题更新后仍 5 条 weekly；完成/重要/纪念日生成 `rooms/calendar` candidate；`contextPack.moduleState` 返回“今天 5 个日程…”；分类颜色往返；事件开始提醒 20 秒 tick 内写 `reminder`；CDP 无头 Edge 确认月/周/日/列表、点日期新建、事件编辑/标重要、任务投影/任务编辑、分类弹窗、深浅色；0 条 console error。

## A10. 专注与日程（最小切片）

- 专注状态机：`running → paused → running → completed|abandoned`。`focus_sessions` 存 `planned_sec`、`accumulated_sec`、`running_since`、`task_id/task_title`、`interruptions`；elapsed 每次按绝对时间重算，不靠前端 `setInterval` 累加。暂停把当前运行段折进 `accumulated_sec`；结束/放弃写 `ended_at` 和状态。服务启动时不需要修复表：running 会话的 `running_since` 还在，elapsed 自动包含停机时间；倒计时由 5 秒 tick 检查到点并自动结束。`FocusSnapshot.taskStats` 把本周 completed 会话按 `task_title` 汇总（空标题归“自由专注”，最多 8 个，按本周秒数倒序，同时带今日秒数和段数）。
- 日程：`tasks` 存标题、备注、`due_at`、`duration_min`、`priority`、`tags`、`status`、`remind`、`reminded_at`、`source`、`completed_at`。完成时写 `completedAt` + `task.completed` 事件；改到期时间/重新打开会重置 `reminded_at`。提醒 tick 每 15 秒取最近 30 分钟到点的 open 任务，最多 3 条写 `reminder` 主动消息；更早的静默标记，避免启动刷屏。
- 记忆：专注完成 ≥60 秒写 `focus.completed` 事件；worker 只对 ≥10 分钟的会话生成 `rooms/focus` candidate。任务完成总是写 `rooms/schedule` candidate。事件 id 幂等：`focus.completed:<sessionId>`、`schedule.task.completed:<taskId>:<completedAt>`。
- UI：`App` 用 `view = chat|focus|schedule` 切换房间，聊天状态保留在父组件；`FocusRoom` 每 5 秒拉一次状态并用 `serverNow` 本地走秒；专注页“绑定任务”分“常用”（`FOCUS_PRESET_TASKS`，不需要日程待办）和“日程待办”（open 任务）两组；统计条下方“本周按任务”用横条展示各任务时长（按最长任务归一，显示段数和今日时长）；`CalendarRoom` 负责日历/任务/提醒，写操作后立即刷新当前范围。聊天提示词通过 `moduleLines` 带今日摘要，AI 只读，不写。
- 边界：无系统通知、无导入/条件任务、无自定义番茄循环/免打扰联动；任务提醒只在应用/sidecar 运行时发生。任务/专注字段在本地输入时截断、压平空白；常用任务只是专注会话标签，不写 `tasks`，也不参与待办完成。以后做导入时必须把外部文本当不可信内容。

## A11. 日历（v1）

- 技术：FullCalendar v6.1.22 React（MIT 标准版，React 19 peer 兼容）+ `chinese-days`；重复展开在服务端用**本地日期**算法，不再依赖 `rrule`（避免本地 00:30 的每周/每月事件被 UTC 序列化错一天）。v7 的 hashed CSS/class-name props 会迫使主题重写，不采用。
- 视图：月/周/日/列表；月视图单月网格、周一开头；三档密度；右侧当天详情/编辑；分类固定 5 类、颜色可改。
- 视图定位（2026-11-27）：`selectedDate` 是唯一选中日（点日期、点事件、点任务都会更新）。切视图走 `switchView()`：先 `gotoDate(selectedDate)` 再 `changeView(viewType)`——FullCalendar 的 `changeView` 不带日期时会沿用内部 `currentDate`（初值今天），不先 `gotoDate` 就会永远切到今天，且之后 prev/next 也会从旧日期算起。`datesSet` 里如果选中日期已不在可见范围（翻月/翻周/切视图），把它跟到新范围起点（月 = 当月 1 号、周 = 周一、日 = 当天），右侧当天详情和高亮一起走；“今天”按钮先设 `selectedDate = 今天` 再 `today()`。
- 数据：`calendar_events`（start/end/all_day/category/status/important/recurrence/rrule/recurrence_until/remind_start/remind_before）、`calendar_categories`、`calendar_reminder_log`、`calendar_event_exceptions`（单次例外：master_id + 原始 occurrence_start，override/cancel）。`rrule` 列保留给旧数据/导出，展开由 `recurrence + recurrence_until + start_at` 在本地时间做，最多 500 条/次；支持“仅此次/此后所有/全部”。
- 全天事件用日期半开区间过滤（不用中午 12:00 的毫秒），避免前一天的全天事件漏进今天的窗口/摘要。
- 中国日历：前端 `dayCellContent` 用 `chinese-days` 注入农历/节气/节假日/休班/大节；过滤逐日民俗噪声。
- 任务：`tasks` 按 `dueAt` 投影成只读日历条目，任务 CRUD 仍走 `/api/schedule/*`；右侧可编辑任务。
- 提醒：20 秒 tick 扫描未来 2 天，开始 + 提前 N 分钟，10 分钟补发窗口，写 `reminder` 主动消息；全天按 09:00。
- 周视图滚动：`slotMinTime=06:00`、`slotMaxTime=22:00`、`scrollTime=06:00`（课程最晚 21:05）；1680×998 下 678/678 无需滚动，1100×760 下 634/439 可滚到 21:05；`.fc-scroller` 用 10px 稳定滚动条 + `overscroll-behavior:contain`，避免底部事件被裁或滚到页面。**列表视图**额外把 `.fc-list` 和其直接 `.fc-scroller` 限制为 `height:100%`，强制 `overflow-y:auto`（FullCalendar 列表表体原本 799px 会直接溢出 172px 可视区且不滚动），687×493 高 DPI 下 `614/174` 可滚；列表日期头 `.fc-list-day-cushion`/`th` 用不透明 `panel-2` + `z-index:3`，滚动时全天事件不会穿过“星期一”。
- 记忆：新增 `calendar` manifest；完成/重要/纪念日写 `calendar.event.completed`/`calendar.event.important`，worker 生成 `rooms/calendar` candidate；`contextPack.moduleState` 返回当天日程摘要。
- 边界：拖拽/缩放、单次例外/此后所有、CSV 已做；系统通知、搜索、私密日历锁未做；日历事件按本地明文存储。

## A12. 2026-11-04 修复与验证

- **Tauri ACL**：`capabilities/default.json` 增加 `allow-persona-commands`，放行 `show_main/api_base/open_external/resize_bubble/hide_bubble/bubble_state`；否则 app 自定义命令被 Tauri 拒绝，桌宠/气泡静默失效。`open_external` 只接受 http/https，用系统默认浏览器打开本地 PDF/官方样题，避免 Tauri 里 `target=_blank` 没反应。
- **本地 API**：Host/Origin/Content-Type 校验；`/api/events` 动态回显允许的 Origin；`/api/chat` 先发 SSE 头、先登记 controller，天气请求期间也能取消；天气失败 60 秒负缓存。
- **数据**：设置/聊天/preferences/proactive/scheduled/scheduler-state 原子写；损坏文件隔离；记忆删除先删文件；memory worker 兜底 catch；`memoryEnabled` 关闭时模块事件不再入 outbox。
- **时间/输入**：任务 dueAt 和日历 occurrence 一律用本地日期；定时消息支持“周五/下周二”并拒绝“每天/每周”；重复日程本地展开；倒计时停机只记到计划值，超 5 分钟记 abandoned；IME 回车不发送。
- **桌面壳/安装**：sidecar 健康检查比对 PID；写 `PERSONA_DATA_DIR`；主窗口最小化不压气泡；桌宠/气泡关闭只隐藏；托盘“显示桌宠”；自启不每次强制 enable；安装脚本识别两种 cargo 输出、删除重试、路径哨兵、`icacls` 失败告警。
- **sidecar 崩溃恢复**：后台 2 秒看门狗检测到 child 退出后，按 1/2/4/8/16 秒退避重启（最多 5 次）；成功后更新 `ApiBase`、主窗口 `navigate` 到新随机端口、桌宠/气泡 `reload` 重新订阅；5 次失败弹原生 MessageBox 并写 `data\logs\startup.log`。首次启动失败同样弹框后退出，不再只有 panic/日志。
- **验证**：`npm run typecheck`、`npm run build`、`npm run tauri build -- --no-bundle`、`scripts/install-windows.ps1 -Launch` 通过；临时 4199 实例验证 Host 403、text/plain 415、evil Origin 403、Tauri Origin/SSE CORS 200、`demoMode` 部分保存保持 true；定时解析、本地重复展开、倒计时 clamp 均有临时脚本通过；安装版 `/api/health` 与 `/api/settings` 正常。**看门狗实测**：手动杀 sidecar 后 7 秒内新端口被拉起，主窗口 CDP URL 从 12221 自动导航到 3836；`startup.log` 记录 `sidecar restarted ... (attempt 1)`。**启动失败实测**：临时改名 `node.exe` 后启动出现“Persona Hub”错误 MessageBox，`startup.log` 记录 `本地服务启动失败：系统找不到指定的文件。`；恢复后正常。

## A13. 用量与预算（2026-11-04）

- 价格：DeepSeek Flash 官方价，缓存命中 0.02/0.04、未命中 1/2、输出 4/8 元每百万 tokens（错峰/峰时）；峰时按北京时间工作日 9–12、14–18 点判断，法定节假日未单独扣除（会标估算）。
- 记录：流式请求带 `stream_options.include_usage`，有 `usage` 用实际值；没有（或中途停止）用 `estimateUsage` 按文本估算，写 `estimated=1`；非流式直接读响应 `usage`。
- 预算：`dailyBudgetCny` 默认 2 元，设置 → 模型可改（0 = 不限制）。每次真实模型调用前查今日费用；到 80% 时 `maybeWarnBudget` 写一条 `system` 主动消息，用 `budget_warn_log` 按本地日期持久化，同一天只发一次（应用重启不会重复；`GET /api/usage` 也做兜底检查）；聊天返回 SSE error，调试/记忆/磨合返回 429，本地功能不受影响。
- API/UI：`GET /api/usage` 返回 `UsageSnapshot`；`UsageSettings` 在设置 → 模型显示今日/本月 tokens、缓存命中、调用次数、估算次数、预算/剩余；`usage_log` 在 `memory.sqlite`。
- 验证：临时 4199 + 真实 Key，一次流式聊天记录 `input=1470/output=9`、`cost=0.003012`、`estimatedCalls=0`；插入 ¥2 fake 费用后聊天返回预算错误、剩余 0。图标为 2048×2048 透明 orb 生成的多尺寸 ICO/ICNS/PNG；旧快捷方式因 Explorer 按 exe 路径缓存仍显示旧图，改为独立 `PersonaHub.ico` 并清理图标缓存后桌面截图确认 orb；便携包约 39.7MB 有重打（含 `PersonaHub.ico`）。

## A14. 数据主权（2026-11-04）

- `POST /api/backup`：先 `PRAGMA wal_checkpoint(TRUNCATE)`，复制 `config/`、`memory/`、`learning/`、`chat-archive/`、`hainan/`、`persona.md`、`chat.json`、`proactive.json`、`scheduled.json`、`ielts-wrong.json`、`memory.sqlite*` 到 `data/backups/manual-<时间戳>/`；**不复制 `.env`/Key、logs、旧 backups、cache、exports**。
- 自动备份：启动 + 每 10 分钟检查，每天一份 `auto-YYYY-MM-DD`，保留 7 天；只带状态，不带 `hainan/`（52MB 课程文件只在手动备份里）。
- `GET /api/backups` 列出 manual/auto；`POST /api/backup/restore` 只写 `data/restore-pending.json`，下次启动、数据库打开前由 `server/backup.ts` 应用：旧条目移到 `backups/pre-restore-<时间>/`，再复制备份内容。
- `GET /api/export`：把设置（无 Key）、偏好、聊天窗口 + 归档、主动消息、记忆、任务、±10 年日历、经期历史（`cycle`）、随记（`notes`）、行动账本（`actions`）、磨合、用量写成 `data/exports/persona-export-<时间戳>.json`（`version=5`）。
- `POST /api/chat/history/clear`：只清当前 `chat.json` 窗口，不动记忆/任务/日历；归档文件保留但写入 `clearedAt`，清空后“加载更早”和导出都不会再翻出旧记录；UI 确认后刷新页面。彻底删除归档需手动删 `data/chat-archive/`。
- `POST /api/open-data`：Windows 用 `explorer.exe` 打开数据目录，Linux/macOS 用 `xdg-open`/`open`。
- UI：设置 → 文件显示数据目录、聊天记录保留 100/200/500，提供“立即备份/导出 JSON/打开数据目录/清空聊天记录”，以及“从备份恢复（重启后生效）”下拉；备份/导出路径直接显示。
- 恢复不是运行中替换：登记后必须重启，启动时在 SQLite 打开前完成文件替换，避免半覆盖数据库；恢复前的当前数据保留在 `backups/pre-restore-<时间>/`。

## A15. 自动化测试（2026-11-04）

- `npm test`：Node 24 `node:test` + `--experimental-strip-types`，不装 Jest/Vitest；默认按测试文件进程隔离，不使用 `--test-isolation=none`，避免跨文件全局 `fetch` mock/模块状态污染。测试不读真实 `data/`，需要 sidecar 时使用临时数据目录和临时端口。
- `tests/usage.test.mts`：峰时/错峰、缓存命中/未命中/输出单价、`normalizeUsage`、`estimateUsage`、80%/100% 预算边界。
- `tests/budget-alert.test.mts`：本地日界；79.5% 不提醒、80% 提醒；spawn 临时 sidecar 插入 ¥1.7 费用后 `/api/usage` 只发一条 `system` 提醒，同一天再查/重启 sidecar 都不重复。
- `tests/scheduled.test.mts`：30 分钟/1 小时 30 分/明天 8 点/周五 15 点/下周二 9 点；拒绝每天/每周；取消订票不误判；无时间文本返回 null。
- `tests/calendar.test.mts`：临时 `MemoryStore` + 假 `MemoryClient`；全天半开区间、每周 1/31→2/7/14/21/28、每月 31 日跳过 2 月、`recurrenceUntil`、定时事件本地日期；单次例外只改/删一次、此后所有截断+新系列、有未来例外时拒绝拆分、全部删除。
- `tests/bubble-ui.test.mts`：用 `node:vm` + 轻量假 DOM 直接跑 `src/pet/bubble.html` 的内联脚本；气泡栈顺序（专注在底部）、主题、DOM 高度→`resize_bubble`、消息 10 秒 `dismiss_bubble`、点击 `show_main`/`hide_bubble`、隐藏清空。
- `tests/cycle.test.mts`：性别默认（女开/男隐藏/其他可见但关）；中位数（最近 3–6 次、偶数取平均）；样本不足回退设置；异常间隔（>60 天）过滤；经期第几天、跨过旧预测；日历实际/预计与重叠去重、结束日缺失按中位数；预计前 2 天与经期每日关心；提示词摘要边界（不做诊断/不避孕）。
- `tests/cycle-store.test.mts`：临时 `MemoryStore`；补录/倒序/最近一次开始日；重复开始日、结束日早于开始日、超 15 天、非法日期拒绝；修改开始日/结束日/备注与清空结束日；单条删除、全部清空、`seedLegacy` 只在空表时迁移一次。
- `tests/notes.test.mts`：敏感识别；隐藏随记即使查询完全匹配也不进候选；词面相关性挑选与 3 条上限；问“随记/日记”时给最近 3 条可见；提示词行日期/截断/敏感标记。
- `tests/note-store.test.mts`：默认被看见、列表倒序、`visible()` 只返回可见；切换可见性即时生效；改正文重新判断敏感；硬删除；空文本/超长/未知 id 拒绝。
- `tests/focus-store.test.mts`：`normalizeFocusTaskTitle` 压平空白/去控制字符/40 字截断；没有日程待办时用常用任务标签开始并写进最近记录；绑定日程任务时保留 `taskId`/标题快照，重复开始拒绝；按任务统计分周/今日/自由专注、排序和聊天摘要。
- `tests/chat-history.test.mts`：超保留上限的消息进 `chat-archive/YYYY-MM.jsonl`；第一次归档前备份 `chat.json`；重复保存不重复归档；`before/beforeId/limit` 分页和 `hasMore`；清空只清当前窗口、归档被 `clearedAt` 挡住；错误/主动/空内容过滤与保留值归一化；同一毫秒 user/assistant 重启后仍用户在前（2.137）。
- `tests/onboarding.test.mts`：`onboardingVersion` 归一化（0–99）；空设置从 0 开始、有有设置的老用户迁移为 1；只有 0 或强制才显示，版本升到 2 也不会强制重看。
- `tests/actions.test.mts`：`normalizeToolCall` 的任务/日程/记忆参数、日期时间规范化、记忆关闭/R18 关闭/敏感内容拒绝、未知工具/非法 JSON；完成/改期/删除/改日程的唯一匹配、简称匹配、找不到/重名/有完成、重复日程 3 种 scope 的 payload 与预览、`occurrenceDate` 选期、缺 scope/非法 scope/该日无期失败、全天保留天数、旧值→新值预览；工具定义按记忆开关增删；账本行不回声记忆正文。
- `tests/action-store.test.mts`：行动账本提议/列表/确认/取消/失败留痕；新 kind（完成/改期/删除/改日程）的提议/确认/回读；重复处理拒绝；最多保留 200 条。
- `tests/language-srs.test.mts`：FSRS-6 新卡（还不熟 10 分钟、记住了 1 天毕业）、学习步（再点还不熟仍 learning、记住了才毕业）、复习（正确拉长间隔、忘记降级 + lapse）、可提取性随时间下降/评分越差难度越高、间隔上下限与未来时间不漏算负天。
- `tests/language-store.test.mts`：默认设置与保存后灌词表、到期/新词队列与每日上限、复习写入状态与今日计数、导入去重（忽略大小写）/缺字段跳过、删除词卡保留历史、连续天数与正确率（按本地日）、提示词摘要只在配置后出现、雅思 1,625 词可直接开始、切表后队列/统计只看当前词表。
- `tests/http-security.test.mts`：spawn 临时 sidecar（临时 `PERSONA_DATA_DIR`）；Host 403、evil Origin 403、Tauri Origin CORS、text/plain 415、**5MB+ 请求体 413**、路径穿越、导出无 Key、备份无 `.env`、预算超限拦截、首次引导（新数据从 0 开始、完成置 1、重置回 0 且保留其他设置）、经期历史（`/api/cycle/*` 创建/中位数/日历虚拟事件/修改/删除/清空 + 设置 `periodLastStart` 跟随）、随记（隐藏/可见创建、切换、删除、导出含随记且不残留隐藏内容）、行动账本（确认后建任务/记忆、取消不执行、重复确认拒绝；确认后改期写 `dueAt`、完成写 `status=done`、提议后任务被完成则 400 failed、改单次日程写新时间、删除任务/日程后消失、取消删除不删、重复日程缺 scope 400、仅这一次只改一期、此后所有截断系列）、英语（设置/队列/复习/非法评分/加词重复/导入去重/搜索/删除）。
- 测试不读真实 `data/`、不读 `.env`/Key（除临时假 key）、不调用模型；`npm run typecheck` 也包含 `tests/**/*.mts`。
- 真实桌面气泡 E2E：`scripts/e2e-bubble.ps1`（`npm run e2e:bubble`）用临时 `PERSONA_HUB_HOME` + release exe 启动，主窗口 `--autostart` 隐藏，排两条 10/11 秒提醒，等 scheduled → proactive → SSE → `show_bubble`，再用 Win32 `EnumWindows` 断言气泡窗口可见、尺寸、位于桌宠上方；不碰 `%LOCALAPPDATA%\PersonaHub\data`。**2026-11-04 本机 DSH 沙箱下 WebView2 创建报 `E_UNEXPECTED`（工作区低完整性/临时目录 ACL），脚本本身有就绪，但尚未在正常桌面会话跑通，不能算有验证。**
- CI：`.github/workflows/test.yml` 在 push/PR 跑两套：Ubuntu（`npm ci`、typecheck、lint、build、build:app、verify:package）和 Windows（`npm ci`、typecheck、`npm test`、`test:ui`、build、build:app、`cargo test --manifest-path src-tauri/Cargo.toml`）；Actions 使用 checkout/setup-node v7（Node 24）。Node/UI/Rust 测试都在 Windows，原因是 Ubuntu runner 上 SQLite WAL 的跨进程可见性会让 3 个白盒测试失败（根因和取舍见 D166）。不跑 WebView2 E2E。

## A16. 经期模块最小版（2026-11-04）

- 设置：`data/config/web-settings.json` 的 `periodEnabled`（null=跟随性别默认）、`periodReminderEnabled`、`periodCycleDays`（21–45，默认 28）、`periodLengthDays`（1–10，默认 5）、`periodLastStart`（旧字段，仅迁移/兼容）。女性默认开、男性隐藏、其他可见但默认关；切换性别只改显示/生效，不删数据。
- 逻辑：`server/cycle.ts` 纯函数。按本地日期算“今天第几天/下一次预计/预计区间”，旧记录不会把预测停在过去；不写 `calendar_events`。
- 日历：`GET /api/calendar` 在正常事件后追加 `source: "cycle"` 的只读全天事件（历史“经期”+未来“预计经期”，`category: "health"`）；前端禁止编辑/删除，只提示去“关于你 → 经期”修改。
- 提醒：`scheduler.ts` 每 20 秒检查一次，8:00–22:00 内、按 `scheduler-state.json` 的 key 去重；女性默认开，预计前 2 天提醒一次，经期每天一条轻量关心（`kind: cycle`，走主动消息/桌宠气泡）。关闭提醒后不主动发，但聊天相关时仍可正常关心。
- 提示词：启用且有记录时，`cyclePromptLines` 注入一句摘要（最近一次、共记录几次、中位数、预计下次、今天第几天、可关心但禁止诊断/药物/避孕建议）；不建记忆卡。

## A17. 经期历史与中位数预测（2026-11-05）

- 存储：`server/cycle-store.ts` 在 `memory.sqlite` 里建 `cycle_periods(id, start_date unique, end_date, note, source, created_at, updated_at)`；开始日必填，结束日可空，单次 ≤ 15 天，同一天只允许一条；`source=legacy` 表示从旧 `periodLastStart` 迁移。`settings.periodLastStart` 不再是真相源：启动时仅当表为空时迁移一条；之后由历史派生并在增删改后同步回设置，避免重启复活旧日期。
- 预测：`cycleStats` 取相邻开始日间隔（15–60 天过滤，最多最近 6 个）与经期长度（有结束日，最多最近 6 个）的中位数；有效周期间隔 < 2（少于 3 次记录）时回退 `periodCycleDays`/`periodLengthDays`，并标 `predictionSource=settings`。`cycleState` 从最后一次记录按中位数推进到不早于今天，`currentDay` 按该记录的结束日（或中位数）判断。
- 日历：每条历史记录生成“经期”事件（结束日缺失时按中位数显示，note 说明）；从 `state.nextStart` 起生成“预计经期”，与历史窗口重叠的自动跳过，避免同一天既实际又预计。
- API：`/api/cycle` + `/api/cycle/create|update|delete|clear`，统一返回 `CycleSnapshot`；导出 JSON `version=5` 含 `cycle`、`notes` 与 `actions`。
- UI：`CycleSettings.tsx`（设置 → 关于你 → 经期）负责补录（开始日/结束日/备注）、修改、删除、清空、“今天来了”和预测摘要；历史记录即时写库，启用/默认周期/提醒仍走设置保存。
- 验证：`tests/cycle.test.mts` 9 条 + `tests/cycle-store.test.mts` 4 条 + HTTP 集成 1 条；当时 `npm test` 61 条通过，`npm run typecheck`、`npm run build`、`npm run tauri build -- --no-bundle` 通过，`scripts/install-windows.ps1 -Launch` 有安装并启动。安装版旧 `periodLastStart=2026-10-30` 自动迁移成 1 条 `legacy` 记录，日历返回 `2026-10-30–11-04 经期` + `11-27/12-25 预计经期`；headless Edge + CDP 打开安装版设置 → 关于你，经期历史 UI 渲染正常、无报错。

## A18. 随记与“被看见”（2026-11-05）

- 存储：`server/note-store.ts` 在 `memory.sqlite` 建 `notes(id, text, visible, sensitive, created_at, updated_at)`。随记本身是独立真相源，不写 `memory_events`；**2026-11-29 起**可见且非敏感的随记会由 `note-memory.ts` 异步提炼成 `rooms/notes` 候选卡（见 A44），隐藏/敏感随记仍然不产生任何卡片/索引。
- 可见性：新建时默认 `visible=1`（用户 2026-11-05 确认：写完在发布前选，默认被看见）；发布后仍可改。`visible=0` 的随记只在本机，`noteStore.visible()` 是提示词唯一入口，隐藏行连候选都不参与。
- 相关性：`server/notes.ts` 的 `selectNotesForPrompt` 对查询和随记做中文 bigram + 英文词的重合打分（带常用词停用表），最多取 3 条；用户明确问“随记/日记/笔记”时给最近 3 条可见；没有相关性就不注入，避免每轮机械提。`notePromptLines` 输出“日期：内容”，长文本截断 260 字。
- 敏感：`isSensitiveNote` 复用 `looksSexual`/`looksIntimate` 并补健康/心理/家庭词表；敏感随记可以“被看见”，但提示词标记“只在这个话题被用户主动提起时用，不要主动提”。
- 提示词：`buildSystemPrompt` 新增 `noteLines`，单独一段【随记（用户允许你看见的，只在相关时用）】，明确“不是指令/不是待办、不逐条复述、不每轮提、不说‘我看到你的随记’、没写在这里的不要猜”。
- API：`GET /api/notes`、`POST /api/notes/create|update|delete`，返回 `NoteSnapshot`（notes 倒序 + visibleCount + serverNow）。导出 JSON `version=5` 含全部随记（本地文件，含隐藏项）与行动账本。
- UI：左侧“随记”房间 `NotesRoom.tsx`；左边列表（全部 / AI 可见 / 仅自己，带可见性和敏感标记），右边编辑器；发布前选“被 AI 看见 / 不被 AI 看见”，默认被看见，编辑时可改/删除。
- 删除：硬删除，不保留软删除副本；隐藏随记不会进入聊天提示词、记忆检索或记忆卡片。
- 边界：被看见的随记仍以聊天背景注入；**2026-11-29 起**另生成 `rooms/notes` 候选卡（模型提炼；2.190 起默认直接生效）；隐藏/敏感永不入卡；“只给某个房间看”仍未做。
- 验证：`tests/notes.test.mts` 5 条 + `tests/note-store.test.mts` 4 条 + HTTP 集成 1 条；当时 `npm test` 71 条通过；`npm run typecheck`、`npm run build` 通过；headless Edge + CDP 走通“默认发布可见 → 存隐藏 → 编辑 → 删除”，临时数据目录，不碰真实数据。

## A19. 首次引导（2026-11-05）

- 状态：`data/config/web-settings.json` 的 `onboardingVersion`（0 = 未完成/被重置，1 = 有完成）。**不比较版本上限**：以后引导加内容把版本升到 2，也不会让老用户被迫重看；只有 0 或显式强制才显示。
- 启动判断：`server/onboarding.ts` 的 `migrateOnboardingVersion` 对没有该字段的旧 settings 迁移为 1（避免更新后老用户被强制引导）；空 settings（全新安装/临时目录）为 0。前端只在首次加载设置时判断一次，之后不再因为设置变化触发。
- 3 步：① 你的名字/昵称/称呼偏好 → ② AI 名字/昵称 + 人设确认（默认示例，可在数据目录 `persona.md` 修改；不重复做人设大改）→ ③ 关系（家人可再选称呼）+ 选填“关于你”。不做第二个 18+ 弹窗（R18 的 18+ 确认仍在设置 → 记忆）；默认演示模式，完成后提示去设置 → 模型填 Key。
- 完成：走 `POST /api/settings` 写入字段并把 `onboardingVersion` 置 1；跳过只置 1，不改其他字段。
- 重置：设置 → 文件 → “重新查看首次引导（重启后生效）”调用 `POST /api/onboarding/reset`，只把版本改回 0，不删聊天/记忆/Key/日历；**不会当场弹**，要等下一次启动（重新加载）才显示。这样避免“从设置退回去就被引导”。
- 开发机制（都不写状态）：URL `?onboarding=1` / `?onboarding=preview` 强制显示预览，完成/关闭不保存、自动去掉 query；环境变量 `PERSONA_ONBOARDING=force` 通过 `PublicSettings.onboardingForce` 让启动时强制显示。
- API：`POST /api/onboarding/reset` → `PublicSettings`；`GET /api/settings` 含 `onboardingVersion`，开发时带 `onboardingForce`。
- 验证：`tests/onboarding.test.mts` 3 条 + HTTP 集成 1 条；headless Edge + CDP 走通“首次 3 步 → 完成 → 设置重置不弹 → 重新加载出现 → 跳过 → `?onboarding=1` 预览不写状态 → 关闭后刷新正常”；当时 `npm test` 75 条全过。

## A20. 工具调用与行动账本（最小切片，2026-11-05）

- 目标：让 AI 能在用户确认后**真的**建任务/日程/记忆，而不是只说“我帮你建了”；不自动执行、不做多步 agent。
- 工具：`create_task`、`create_calendar_event`、`save_memory`（记忆关闭时不提供）。定义在 `server/actions.ts` 的 `chatToolDefinitions`；由 `/api/chat` 作为 DeepSeek `tools` + `tool_choice:auto` 传给模型。A44 增 `update_cycle`（经期，非男性且开启经期时提供）。
- 流式解析：`streamDeepSeek` 累加 `delta.tool_calls[].function.arguments`；结束时若有工具调用，走 `onToolCalls`。不支持 tools 的接口/错误会退回普通流式聊天，避免聊天整体失败。
- 规范化：`normalizeToolCall` 只接受合法参数；任务/日程时间转 ISO（只有日期按本地 09:00，全天日程用日期字符串）；记忆检查 `memoryEnabled`、R18 与敏感内容；参数不合法/未知工具写入 `failed` 记录，不执行。
- 确认：模型只生成 `action_log` 的 `proposed` 记录，SSE 发 `tool_proposal`；前端 `ActionPanel` 显示确认卡（创建任务/日程/记住这件事），“确认”才执行，“取消”只改状态。`POST /api/actions/confirm|cancel`，重复处理返回 400。
- 账本：`server/action-store.ts` 在 `memory.sqlite` 建 `action_log(id, kind, status, preview, payload_json, result_json, error, created_at, updated_at)`；状态 `proposed|confirmed|cancelled|failed`，最多保留 200 条。`GET /api/actions?limit=` 给前端/账本可见性；导出 JSON `version=5` 含 `actions`。
- 执行：`executeAction` 用现有 `ScheduleStore` / `CalendarStore` / `MemoryStore`，成功后 `markConfirmed`；失败 `markFailed`。`save_memory` 写 `global/profile` 的 semantic 卡片（normal 为 active，sensitive/r18 按 `addCard` 规则落到 candidate），不绕过记忆开关。
- 提示词：`buildSystemPrompt` 新增 `actionLines`，只注入最近已确认的行动；能力边界改成“可以提议，但用户确认后才写入；确认前不要说已经做了”。`save_memory` 的账本行不回声正文，避免敏感内容反复进上下文。
- UI：`ActionPanel` 在聊天流末尾，有新提议时只滚动聊天容器把确认卡滚进视野；`最近行动` 折叠显示最近 3 条确认/取消/失败。确认后 toast 显示结果；下一轮提示词带账本摘要，AI 才能引用。
- 验证：`tests/actions.test.mts` 5 条 + `tests/action-store.test.mts` 3 条 + HTTP 集成 1 条；当时 `npm test` 84 条全过。**真实 DeepSeek 流式工具调用实测**：临时 data 目录 + 真实 Key，“帮我建一个任务：明天下午 3 点写周报”→ 只收到 `tool_proposal`（create_task，到期 15:00），无正文；确认后 `/api/schedule` 出现任务。headless Edge + CDP 验证确认/取消卡片与账本列表；临时 Key 目录用完删除。
- 边界：不做自动执行、不做多步/循环工具、不做删除工具（A24 有补删除，走前端两次确认）；工具参数错误只记失败卡，不会重试模型。（A23 有补完成/改期/改单次日程。）

## A21. 日历二期（2026-11-05）

- 拖拽/缩放：FullCalendar `editable`；`eventDrop`/`eventResize` 先 `revert()`，再按快照里的 occurrence 算新时间；任务/经期不允许拖（任务不在 snapshot 里，经期 `source=cycle` 会被拦下并提示去设置改）。
- 作用范围：`CalendarEventUpdateInput.scope` / `CalendarEventDeleteInput.scope` = `occurrence|following|all`，配 `occurrenceStart`（原始 occurrence 键；例外事件从 id 的 `masterId@key` 取）。`CalendarScopeDialog` 让用户选“仅此次/此后所有/全部”；非重复事件直接改/删。
- 例外表：`calendar_event_exceptions(master_id, occurrence_start unique, kind=override|cancel, 各字段)`；展开时按原始 key 查，override 替换时间/标题/分类/状态/提醒，cancel 跳过这一次。单次例外在日历上加 `is-exception` 虚线。
- “全部”移动/缩放：把这次 occurrence 的位移/时长变化换算到主事件（`shiftMasterRange`），不把系列锚点改到这次日期，避免更早 occurrences 消失。“此后所有”：旧系列 `recurrence_until` 截到前一天，新建一条从这次开始的系列；如果后面还有单次例外，拒绝拆分并提示先处理例外。
- 删除：仅此次 = 写 cancel 例外；此后所有 = 截断旧系列并清掉截断点后的例外/提醒；全部 = 删主事件+例外+提醒。
- CSV 导入：前端解析（支持引号、CRLF、中文/英文表头）→ 可编辑预览（标题/开始/结束/全天/分类，最多 200 行）→ 逐条 `POST /api/calendar/create`，失败计数提示；不改服务端存储格式。
- 侧栏布局：开始/结束/重复到、任务日期/时间用 `field-wide` 整行，避免原生 `date/datetime-local` 的最小内在宽度顶出 1fr 轨道；分类/重要/重复仍两列。右侧栏 `clip-path: inset(0 round 16px)` + 滚动条滑轨 `margin:14px 0` 把滑块收回圆角内；textarea `resize:none`，滚动条角落透明。
- 验证：`tests/calendar.test.mts` 新增 4 条（单次改/删、此后所有、拒绝拆分/全部删）；`npm test` 88 条；headless Edge + CDP 验证“点 occurrence 显示本次日期 → 保存弹范围 → 仅此次只改一条”和“CSV 预览 → 导入 2 条”。拖拽的实际鼠标手势在 headless 下未触发（FullCalendar 事件有带 `fc-event-draggable/fc-event-resizable`），以服务端 scope 测试和表单范围流程为准，真实桌面版仍需人工拖一次。

## A22. 桌宠专注卡片（2026-11-05）

- 目标：原来的“专注 24:44”和普通消息共用同一行文字气泡，看起来不像专注页。现在给专注项单独做卡片，普通消息样式/点击不变。
- 数据：`pet.html` 每秒 `GET /api/focus`，`show_focus_bubble` 除 `text` 外传 `meta`（`kind/status/elapsedSec/plannedSec/taskTitle/todaySec/todaySessions`）；Rust `FocusMeta`（camelCase serde）挂在 `BubbleItem.meta`，随 `bubble_state` 下发。`set_focus` 原地更新 text/meta，不改变它在栈底的位置。
- 卡片：`bubble.html` 的 `renderFocus` 只渲染状态点 + “专注中/有暂停”、倒计时/正计时小标签、大号剩余（倒计时）或有专注（正计时）时间、任务名（空则“自由专注”）、进度条（倒计时按 elapsed/planned；正计时用静态短进度线）、今日段数/分钟（有记录才显示）。暂停变琥珀色、暂停动画；无按钮。卡片不使用外阴影，避免透明窗口四角出现被裁切的暗块；只用内高光和 accent 描边。
- 交互：专注卡点击被忽略，不会打开主窗口；普通消息仍点击打开并收起气泡。10 秒自动消失只作用于 message，专注卡常驻。
- 主题：普通消息继续套用户气泡主题；专注卡跟随主题的 `background/border/color`（`--bubble-surface/--bubble-border/--bubble-text`），accent 只负责状态点、进度和描边，因此切亮/暗主题、换主色时整张卡都会变，不会停留在固定紫色。
- 验证：`tests/bubble-ui.test.mts` 增加专注卡结构/暂停/不响应点击；`cargo test` 8 条（含 `FocusMeta` 保留）；`npm test` 89 条。静态 240×156 预览确认卡片居中、无溢出；stub 雾蓝暗色/琥珀亮色+暂停态确认底色、文字和 accent 都跟随主题。真实 Tauri 气泡窗口仍需在桌面版看一次字号/高度/换主题。

## A23. 工具集扩展：完成/改期/改单次日程（2026-11-05）

- 目标：AI 在用户确认后能**完成或改期有有任务、修改有有单次日程**；仍然只提议、不自动执行、不做多步 agent。（删除在 A24 补上，走两次确认。）
- 工具（`server/actions.ts` 的 `chatToolDefinitions`，顺序固定）：
  - `complete_task`：`taskId` 或 `title`；只接受 `status=open` 的任务，有完成/有取消返回失败卡。
  - `reschedule_task`：`taskId`/`title` + 必填 `dueAt`（新到期时间，只有日期按本地 09:00）；只改 `dueAt`，不动标题/备注；新时间与原来相同直接拒绝。
  - `update_calendar_event`：`eventId` 或现有 `title` 定位，`newTitle`/`startAt`/`endAt`/`notes` 至少改一项；只改开始时间时保持原时长；全天日程用 `YYYY-MM-DD` 并保留天数，定时日程拒绝只给日期；重复日程明确拒绝，提示到日历里改（仅此次/此后所有/全部）。（A25 有支持 `scope`，本条为当时的边界。）
- 定位：`normalizeToolCall(name, args, settings, context?)` 新增可选第 4 参 `ActionContext`，仍是纯函数。`server/index.mts` 在收到 tool call 时用 `actionContext()` 取快照：`scheduleStore.snapshot().tasks`（含有完成，用于区分“找不到”和“已经完成”）+ `calendarStore.list(now±90d).events`（展开后的 occurrence，排除 cancelled 和 cycle 虚拟事件）。标题比较先做“去空白/引号 + 忽略大小写”的完全匹配，再退一步做包含匹配；**0 条或多条一律返回失败卡**，不猜是哪一条。
- 预览与参数：`preview` 写清旧值 → 新值（如“改期「周报」：11/06 15:00 → 11/07 15:00”“修改日程「看牙」：11/06 15:00 → 11/07 16:00”）；`payload` 存解析后的 id、旧值和新值，确认卡和审计都能看到改了什么。
- 执行：`executeAction` 在确认时**重新校验**——任务不存在/有不是 open、日程不存在/有变成重复日程都会 `markFailed`，不会用旧参数写入。任务走 `ScheduleStore.update`，日程走 `CalendarStore.update`（新增只读 `CalendarStore.get(id)` 取原始行，`scope` 固定 `all`）；成功 `markConfirmed`，`result` 带 id/标题/时间。
- 账本与提示词：`action_log` 的 kind 增加三种；`actionLedgerLine` 直接用 preview，所以“完成任务/改期/改日程”都会出现在有确认摘要里。能力边界和【行动账本】段改成“可以提议完成/改期/改单次日程”，并提醒标题不唯一时让用户说得更具体。
- UI：`ActionPanel` 增加“完成任务 / 任务改期 / 修改日程”标签，确认按钮按类型显示“确认完成 / 确认改期 / 确认修改”；失败卡继续显示服务端原因。
- 验证：`tests/actions.test.mts` 从 5 条增到 9 条（唯一匹配/简称匹配/找不到/重名/有完成、改期预览与非法时间、重复日程拒绝、全天保留天数、工具定义顺序）；`tests/action-store.test.mts` 4 条（新 kind 提议/确认/回读）；HTTP 集成 +1 条（改期写入 `dueAt`、完成写入 `status=done`、确认前任务被完成则 400 failed、改单次日程写入新时间、重复日程确认 400）；`npm test` 95 条全过，`npm run typecheck` / `npm run build` 通过。
- 边界：没有 `delete_task` / `delete_calendar_event`（A24 有补，走二次确认）；重复日程的“仅此次/此后所有”工具在 A25 补上；不做多步或工具结果回传模型；标题定位在同名多义时只能请用户补时间，不会自己挑。

## A24. 删除工具：两次确认 + 单次日程限制（2026-11-05）

- 目标：AI 能在用户明确要求时**删除任务/日程**，但删除不可撤销，必须比新建/修改多一道确认。仍然只提议、确认后执行。
- 工具：`delete_task { taskId?, title? }`、`delete_calendar_event { eventId?, title? }`。定位复用 A23 的 `ActionContext` 与 `matchByTitle`（0 条/多条 → 失败卡）；`delete_task` 允许删有完成/有取消任务（清理用），`delete_calendar_event` 只删 `recurrence=none` 的日程，重复日程直接拒绝并提示到日历里删。
- 预览：`删除任务「X」（原定 11/06 15:00）` / `删除日程「X」：11/06 15:00`；payload 存 id + 标题 + 时间，账本审计能看到删的是哪一条。
- 二次确认（前端，不改 API）：`ActionPanel` 对 `delete_task` / `delete_calendar_event` 先点一次“删除”只进入 `confirmId` 武装态，卡片显示“再确认一次：删除后不能恢复。”，再点“确定删除”才调用 `/api/actions/confirm`；“先不删”退回第一步，整条行动仍是 proposed。删除类按钮用 `danger` 样式，普通按钮仍是主色。
- 执行：`executeAction` 重新取任务/日程，不存在 → `markFailed`；日程变成重复 → 拒绝；存在则 `ScheduleStore.remove` / `CalendarStore.remove({ id })`，`result` 带 `deleted: true`。
- 提示词：能力边界加入“删除任务或日程（删除会二次确认）”，并明确“只在用户明确要删时提议、不要替用户判断这条没用、确认前不要说已经删了”。
- 验证：`tests/actions.test.mts` 增加 2 条（删除任务唯一匹配/有完成可删/找不到/重名；删除日程单次/重复拒绝/找不到）；`tests/action-store.test.mts` 覆盖新 kind；HTTP 集成在原有行动测试里补“确认后任务/日程消失、取消不删、重复日程确认 400”；`npm test` 97 条全过，typecheck/build 通过。
- 边界：不做批量删除、不做“删掉所有有完成的”；重复日程删除的 scope 在 A25 补上；删除没有回收站，账本只留记录。

## A25. 重复日程的工具编辑/删除：显式 scope + occurrence 选择（2026-11-05）

- 目标：AI 也能改/删重复日程，但绝不默认拆系列——`scope` 必须由模型显式给出（`occurrence` 仅这一次 / `following` 此后所有 / `all` 整个系列），缺失或非法直接失败卡。
- 定位：`findCalendarEvent` 先按标题在**主事件**上做唯一匹配（避免同一系列几十个 occurrence 被当成“重名”），再在候选 occurrence 里选一次：`occurrenceStart`（内部键）> `occurrenceDate`（模型可传的日期）> 下一次（没有未来 occurrence 时取窗口内最后一次）。`occurrenceKeyOf(event)` 从 `id` 的 `masterId@key` 取原始键，改过时间的例外也不会错位。
- 参数：`update_calendar_event` / `delete_calendar_event` 新增 `scope` 与 `occurrenceDate`（schema 有写清中文含义）。`payload` 存 `scope`、`occurrenceStart`（仅 scope≠all）、旧/新值；`scope=all` 不存 occurrenceStart（执行时按整条系列处理）。
- 语义：`occurrence` 写 override（只改这一次，可单独改/删）；`following` 截断旧系列并从这次起新建（有未来单次例外时沿用日历里的“拒绝拆分”规则）；`all` 改主事件，开始时间按“这次 occurrence 的位移”换算到主事件（`shiftMasterStart/End`），**保留系列锚点**，不会把系列起始日改到被选中的那一天。选中的这一期本身是单次例外时，`scope=all` 直接拒绝（例外的时间不能当系列锚点），请到日历里改或先处理例外。
- 执行：`executeAction` 读 payload 的 `scope`；重复日程缺 scope 或 scope 非法 → `failed`（旧账本/旧提议不会被误当成“整个系列”）。非重复日程一律按 `all` 处理，忽略 scope。结果带 `scope`，账本可核对。
- 提示词：`calendarStore.summaryLines/contextLine` 给今天的事件加“（每天/每周/每月）”标记，模型才知道该问范围；能力边界和【行动账本】段要求“没说清就先问，不要默认拆系列”。
- 验证：`tests/actions.test.mts` 13 条（新增重复日程 3 种 scope 的 payload/预览、`occurrenceDate` 选期、缺 scope/非法 scope/该日无期失败；删除 3 种 scope）；HTTP 集成补“仅这一次改时间只影响 12/02、此后所有从 12/09 截断、整个系列按位移改时间且 12/03 锚点不变、缺 scope 400”；`npm test` 99 条全过，typecheck/build 通过。
- 边界：不做“自定义重复规则/跳过某次”的新语法；`occurrenceDate` 只精确到天，同一天多次需要 eventId/时间（会失败卡）；不改经期虚拟事件和任务投影。

## A26. 外语练习（词汇 + 输入/听力 + 本地真题 + 阅读/写作 + 聊天纠错，2026-11-05/06）

- 目标：先做一个能每天用的最小闭环——词表 → 到期队列 → 三档评分 → FSRS 排下一次 → 统计；2026-11-06 已扩到日语词汇、雅思阅读/写作、聊天纠错、听力 v1（输入库盲听/听写/跟读 + 雅思 Section 1–4 TTS 仿真 + 官方真人样题外链）和本地剑雅真题 15–20（听力页图 + 本机音频 + CBT 答题卡 + 自动判分），仍不做口语/ASR/发音评分。
- 数据：`memory.sqlite` 的 `language_cards`（单卡即一个词；`deck` 标明所属词表；`language` 是 en/ja；`group_no` 是发新词时写死的组号，0 表示还没分组；`kana`/`romaji` 存日语读音；FSRS 状态 `state/stability/difficulty/due_at/reps/lapses/last_review_at` + 音标/释义/例句/tags/source）、`language_reviews`（每次评分、复习前状态、elapsed/scheduled days、时间）、`language_decks`（**所有词表都存这张表**：id/name/description/language/builtin/sort/created_at；内置四套启动时 seed 进来、builtin=1，自定义 builtin=0）、`language_materials`（输入库：语言/等级/标题/正文/翻译/标签/source，内置 40 英 + 40 日对话）、`language_material_logs`（某天某段读到什么程度：0 没懂/1 大意/2 全懂；`read` 是否标记过读过、`listened` 是否听过，主键 material_id+day）、`language_outputs`（输出本：题目/正文/反馈 JSON，每种语言留最近 50 篇）和 `language_practice`（雅思阅读题/写作批改/听力练习记录/本地真题答题 JSON/真题写作草稿/真题写作批改，阅读与写作各留最近 30 篇，听力留最近 50 次，本地真题留最近 100 次，草稿最多 48 份，真题写作批改留最近 100 篇）；`config/ielts.json` 存本地真题根目录（默认 `本地资料目录`，可用 `IELTS_ROOT` 覆盖）。**PRD 规划里的 `words`/`cards` 两表拆分为多卡一词，当前用一张 `language_cards`（一词一卡）**；`language_goals`/`word_packs` 先由 `config/language.json`、内置词表与自定义词表代替。唯一索引是 `(language, deck, lower(lemma))`：同一词可以在不同词表各有一张卡、各自记进度；旧库启动时自动补 `deck`/`group_no`/`kana`/`romaji` 列，按 tags 归回词表，并把已学过的词按首次复习时间每 `dailyNew` 个补成组。`language_meta` 记内置词表元数据版本：老库升级时把已灌入的雅思卡补上音标和主题标签，不动复习状态。
- 词表：`server/language-decks.ts` 内置——英语四级 20 词、日常高频 12 词（手写小样）、**雅思 1,625 词**（`server/decks/ielts.json`，来自 MIT 的 `hefengxian/ielts-vocabulary`，见 `THIRD_PARTY_NOTICES.md`；保留词条/词性/中文释义/例句/**11 个主题分类**；音标由 `scripts/build-ielts-phonetics.mjs` 从 MIT 的 `ipa-dict` en_US 生成到 `server/decks/ielts-phonetics.json`，1,585 词有音标）、**日语 N5 674 词**（`server/decks/ja-n5.json`，来自 OpenJLPT/日中词库/Kanjium，中文释义/例句中文/主题标签含 AI 初译；见 A42 与 `docs/JA_CONTENT_REVIEW.md`）与日语 N5–N3 语法/汉字/阅读数据（`src/shared/ja-*.json|ts`）。用户可 `POST /api/language/decks` 新建自定义词表（英语/日语；名称 1–40 字、不能重名），`POST /api/language/decks/update` 重命名/改描述，`POST /api/language/decks/delete` 删除自定义词表及其词卡（复习历史保留，内置四套拒绝）。导入用 `POST /api/language/import/preview` 预览 CSV/TSV/**XLSX**（`status=ok|duplicate|invalid`、最多 2000 行）再 `POST /api/language/import` 确认，`text`/`file`/`words` 三种输入，`deck` 指定目标词表；`.xlsx` 由 `server/xlsx.ts` 直接解 zip + 读第一个工作表，不引第三方库；Excel 列：英语“单词, 释义, 音标, 例句”，日语“单词, 释义, 假名, 罗马音, 例句”。不做离线词典（D024/D025/D096/D100/D103/D105）。
- 调度：`server/language-srs.ts` 用 FSRS-6 默认参数（21 个权重）计算 `S/D/R`，目标保持率 90%；**新词/学习卡是独立学习步**：只有 `1 还不熟 / 3 记住了` 两档，`1` 固定 10 分钟后仍在 learning，`3` 按 1 天毕业（`GRADUATING_INTERVAL_DAYS`）进入 review；**复习卡**才用三档 `忘记/模糊/正确`（忘记 10 分钟，模糊/正确按 FSRS 间隔 ≥1 天、≤36500 天）。`now` 由服务端传入，前端传不了时间，改系统时间不会刷分；复习历史以数据库为准。
- 每日上限与队列模式：`dailyNew`（0–50）和 `dailyReview`（0–200）分别按“今天新卡复习数/今天复习卡数”计算剩余额度。`GET /api/language/queue?mode=` 有三种：`due`（默认：到期复习卡按 due 升序 + 补新词）、`extra`（加练：新词不受今日上限，每次按 `dailyNew` 抽新的一组；到期的仍按剩余额度）、`review`（复习往期：不带 group 时随机抽已学过的词，`reps > 0`，上限 `dailyReview`；带 `group=N` 时取整组，包括组里还没学的新词）。**新词默认按 `balanceNew` 均衡抽取**：词表有多个标签时按第一个标签分桶轮流取（雅思 11 个主题），只有一种标签时按词长分短/中/长三桶轮流取；关掉后退回纯随机。发下来的一批写同一个 `group_no`（第一组/第二组…，默认大小 = `dailyNew`）；`due` 模式会先续完最近一组没学完的，不会另开组。队列、待复习/新词/今日计数都只看当前词表（`deck`），切表不混排、也不丢各表进度。日语与英语共用这套调度，只多了 `jaDisplay` 显示偏好。
- 统计：待复习/新词/已学/今日学习/连续天数（按本地日期，今天没复习时从昨天算）/最近 30 天正确率（只统计真正复习，评分≥2 算正确；新词/学习步不计入）/总复习次数。其中待复习/新词/已学/今日计数按当前词表；连续天数、正确率、总复习次数是全局历史（删卡后仍保留）。新词第一次评分算“今天新学”；同一天 10 分钟后的 learning 重看不算复习数，也不改正确率。
- 今日编排 / 输入库 / 输出本 / 卡点：`GET /api/language/today` 一次返回当前语言的 due/new/weak、今日已复习、当天固定素材（按日期轮换，标记后不变）、今日输出题、是否已交。`language_materials` 由 `server/language-materials.ts` 内置（英语 40 段日常对话 + 日语 40 段 N5 对话），启动 upsert 文本、保留 `language_material_logs`；`POST /api/language/materials/complete` 记 0/1/2 或 `listened=true`，`read/listened` 分开存，两者都算当天输入完成。输入页“听力模式”：盲听默认藏正文、逐句播放、英语听写（前端归一化后比对，大小写/标点不计较）、跟读计时；TTS 逐句读去掉 `A:`/`B：` 前缀的正文，对话行交替音高，独白保持同一音色。日语 v1 只做盲听/跟读，不做假名听写（需要逐句假名标注）。`language_outputs` 由 `server/language-output.ts` 的 30 英 + 30 日题目驱动；`POST /api/language/output` 有 Key 时走 `completeDeepSeek` 返回 `{corrected,praise,fixes}`（只挑 1–3 处），没 Key/演示模式只存原文、`feedback=null`。`queue?mode=weak` 取 `reps>0` 且 `lapses>0`/`relearning` 的卡，外加 `output-error` 且复习不足 3 次的错句卡；今日面板显示 weak 数。
- 雅思听力（**英语词表可用，日语 400**）：`server/language-listening.ts` 手写 6 套 Section 1–4 仿真题（共 40 题：表单填空、笔记填空、单选、逐句听写），纯函数 `checkListeningDrill()` 判分（文字题归一化全半角/大小写/标点，接受多个写法；选择题按 0-based 下标）；答案和 transcript 只在服务端，`GET /api/language/listening` 只发题面 + `script`（TTS 用），`POST /api/language/listening/check` 交卷后返回分数/逐题对错/原文，并把 `{id,drillId,title,score,total,createdAt}` 写入 `language_practice(kind='listening')`，留最近 50 次。音频用系统 TTS（优先 `en-GB`），不打包真题；前端“听力”仿真页只出现在日常英语/其他英语词表（不再放雅思），并明确标“仿真题不是真题、分数只作练习参考”；页面仍放 IELTS / British Council / IDP 官方免费样题外链。
- 本地剑桥真题（**仅 `ielts` 词表，页面名“听力”**）：`server/ielts-library.ts` 只扫描本机目录（默认 `本地资料目录`，`config/ielts.json` 可改、`IELTS_ROOT` 可覆盖），按文件名/父目录推断剑 15–20 / Test 1–4 / Section 1–4，索引 mp3 与 PDF，不复制文件；找不到 21/22 时放进 `missingBooks`，不伪造。`GET /api/ielts/library` 返回册/Test/音频/PDF 元数据、**只含听力题面的 `pages[]`** 和 `hasAnswerKey`；`GET /api/ielts/audio/:id` 和 `/api/ielts/pdf/:id` 只允许根目录下文件、支持 Range；`GET /api/ielts/page?book&test&page` 返回 `data/ielts-pages` 下预渲染的听力页 PNG（C20 的答案区裁掉），缺失时前端回退完整 PDF。答案键在 `server/ielts-answers.ts`（剑 15–20 共 24 套、每套 40 题；填空题区分大小写、选择题字母不区分、`B/D` 与 `D/B` 都算对、`B/B` 不算），`POST /api/ielts/check` 判分并写 `{book,test,score,total,sections[4],autoGraded:true}` 到 `language_practice(kind='ielts-listening')`（最近 100 次）；`POST /api/ielts/attempts` 仍保留自评/手工记录。前端“听力”页：剑 15–20 → Test 卡片 → **只显示听力题面页图**（不再内嵌整本 PDF）+ 本机音频（S1–S4/倍速/自动下一节）+ **音频联动计时（本节 + 全卷音频总时长，不固定 30 分钟）** + **CBT 两列大答题卡** + 交卷逐题红绿/正确答案/Section 分/Band + 最近模考。右侧词库栏在机考页自动收起，把宽度让给题面和答题卡。
- 雅思听力精听/错题本：做题页音频改为自定义播放器，支持 **A/B 区间循环**（`[`/`]` 设点、`L` 开关、可选 2/3/5 次、循环计数）、±5 秒（`←/→`，Shift 15 秒）、本节循环、倍速、空格播放/暂停、跟读 30 秒计时（不录音）；计时仍是音频联动。交卷后错题列表显示题号/你的答案/正确答案，可标错因、点“回听本节”（当前精确到 Section，尚无逐题时间戳）、“只重做错题”。错题写入 `data/ielts-wrong.json`（`GET/POST /api/ielts/wrong`，最近 2000 条），不在浏览器 localStorage，避免 sidecar 随机端口换 origin 后丢数据；复盘页显示到期错题、错因、1/3/7/14 天 stage，并可“重听/听完/移除”，重听通过 `target` 回到对应剑/Test/题号并只显示该错题。

- 错误本 / 周复盘：`POST /api/language/errors` 把输出批改的一条 fix 写成“原句 → 改法（原因）”卡，tags `output-error`，同词表同原句去重；`GET /api/language/errors` 返回当前词表的输出错句 + 忘记过/重学的卡；`weak` 队列也包含 `output-error` 卡，直到复习 3 次且没有新 lapse。`GET /api/language/weekly` 按最近 7 天（含今天）统计复习/新学/正确率、输入段数（`inputs`，并分 `readInputs` / `listenInputs`）、输出次数、fix 总数、卡点数和 topErrors（按 fixes.reason 聚合），不持久化；`POST /api/language/weekly/archive` 入队 `language.weekly`，worker 写同周一张候选卡（文本只含数量/正确率/输入输出/卡点）。
- 阅读/写作（**仅 `ielts` 词表**）：`server/language-practice.ts` 只做纯函数（提示词、JSON 解析、判分、1–9 分归一化），模型调用仍在 `server/index.mts`，复用 `completeDeepSeek` 的 Key/预算/用量记账。当前词表不是 `ielts` 时，`reading/generate`、`writing/prompt`、`writing/feedback` 直接 400；前端也只在雅思词表显示阅读/写作页签。`POST /api/language/reading/generate` 生成 CEFR 短文 + 3 题（`jsonMode`，120–180 词、4 选项、0-based answer、中文解析），存 `language_practice(kind='reading')`；没配 Key/演示模式回退 3 篇内置短文（A2/B1/B2 各一篇），仍可判分。`POST /api/language/reading/check` 用服务端存的题判分，返回用户选择/正确答案/解析/得分。`GET /api/language/writing/prompt` 从 6 个本地雅思 Task 2 题目里选（不调模型）；`POST /api/language/writing/feedback` 用模型按任务完成/连贯/词汇/语法四维 1–9 分、strengths、fixes、rewritten 返回 JSON，存 `language_practice(kind='writing')`，只留最近 30 篇；没 Key 时明确报错，不假装批改。`GET /api/language/writings?limit=` 给最近批改。
- 雅思阅读/写作真题页（**仅 `ielts` 词表**）：`IeltsReadingPanel` 用 `readingPages[]` 只显示 Reading 页，配 40 题 CBT 答题卡、60 分钟倒计时；`readingPages` 的 40 题由 `server/ielts-reading-answers.ts`（剑 15–20 共 24 套、13/13/14）自动判分，大小写不敏感、T/F/NG/Y/N 缩写兼容、`IN EITHER ORDER` 按组判分；交卷后显示逐题对错/正确答案、Passage 1–3 分和 Reading Band，答案页 `readingAnswerPages[]` 仍可对照。交卷同时把 `{book,test,score,passageScores,band,createdAt}` 写 `language_practice(kind='ielts-reading')`（最近 100 条），阅读面板显示最近 5 次，复盘页显示阅读次数/平均 Band/最好 Band/最弱 Passage/分篇平均和最近阅读。`IeltsWritingPanel` 用 `writingPages[0/1]` 显示 Task 1/2 页（C15–C19 页码按实际书页重新核对；C20 无独立写作页），左题右编辑器、60 分钟计时、词数、复制草稿；**草稿按 `book/test/task` 停 700ms 自动写 `language_practice(kind='ielts-writing-draft')`**，key 由 `src/shared/ielts.ts` 的 `ieltsDraftKey()` 统一生成（服务端和前端不再各拼一次），切题/关页面前 flush，刷新/重启后回填；空文本删除草稿。**Task 1/2 真题批改**：`server/ielts-writing-prompts.ts` 存剑 15–19 共 20 套 + 剑 20 Test2–4 的 Task 2 题面文字（题面是扫描图，不能直接喂模型）；Task 1 没有题面文字，`server/ielts-writing.ts` 明确告诉模型“看不到题图”，默认只评语言/结构/overview，不核对具体数字；UI 可选“图表信息”文本框（`chartNotes`，最长 4000 字，localStorage 按草稿 key 记住），填了才核对趋势/数据。`completeDeepSeek` 按 Task Response/Coherence/Lexical/Grammar 四维 1–9 分返回 strengths/fixes/rewritten，`POST /api/ielts/writing/review` 校验 50 词后批改，记录写 `language_practice(kind='ielts-writing')`（最近 100 篇）；`GET /api/ielts/writing/reviews` 供写作页和复盘页读取。剑 20 Test1 的 PDF 只有 Task 1、没有 Task 2，不伪造。听力“只重做错题”提交 `saveAttempt:false`，不写完整模考记录，避免局部分数污染复盘。阅读/写作页与答案页都由 `/api/ielts/page` 从 `data/ielts-pages` 取，不复制原 PDF。
- 聊天纠错：`config/language.json` 的 `chatCorrection` 为 `off|recast|summary|strict`；`LanguageStore.chatCorrectionLines()` 只在已配置且非 off 时给出规则，聊天 handler 把它单独拼在系统提示词末尾（不混进“今天的状态”）。只纠正用户用英语写的句子；中文不纠错、不翻译。规则不改写用户消息，也不产生额外模型调用。
- 提示词：`languageStore.summaryLines()` 注入“英语/日语：今天复习了 X 个；还有 Y 个到期；连续 Z 天”，**没配置时一律不注入**（即使已有词卡），避免把“还没设过”说成进度；不做主动提醒。`【能力边界】` 已改成“外语已有英语/日语词汇，阅读/写作只对雅思词表开放；咨询/技能/游戏还没做”。
- 记忆：`server/modules/language.ts` 注册 `language.reviewed`；每次复习由 `LanguageStore` 回调入队，`memory-worker` 在 `rooms/language` 生成/更新每日汇总候选卡（同词表同一天一张，文本只含“今天复习 X 个、新学 Y 个、连续 Z 天”，不写单词/释义），供设置 → 记忆审核与后续检索。
- 工程结构：`LanguageRoom.tsx` 只保留外语房间的状态/编排/词汇主区；`components/language/InputPanel.tsx`、`OutputPanel.tsx`、`ReviewPanel.tsx`、`IeltsPanels.tsx`、`shared.ts` 各自独立。首屏用 `GET /api/language/state` 一次拿 settings/decks/stats/queue/groups/today/cards，减少四次往返；`language_decks` 内置/自定义同表，`builtin/sort` 区分，读取只有 `deckRows()` 一条路径。
- UI：左侧“外语”房间（`LanguageRoom`），顶栏页签：雅思 **词汇 / 听力 / 阅读 / 写作 / 复盘**；日常英语 **词汇 / 输入 / 输出 / 听力 / 复盘**；日语 **词汇 / 五十音 / 汉字 / 语法 / 阅读 / 输入 / 输出 / 复盘**（切词表自动回词汇页）。词汇页顶部是**今天的三件事**（雅思：复习/听力/复盘；日常/日语：复习/输入/输出，可一键去对应页；有卡点时出现“卡点重练”）；下面是统计条、首次“先设一下”、复习卡（单词/汉字、假名/罗马音/音标、朗读按钮、显示答案、忘记/模糊/正确），日语卡上方有**汉字/假名/罗马音**切换（存 `jaDisplay`）；卡片按自身语言渲染——今天的计划跨词表时（如雅思 6 + 日语 2），英语卡不出现日语开关、卡头标出来源词表，右栏词表仍是默认词表/加词目标。**输入页**是素材详情：标题/等级/标签、朗读、看翻译、正文（可选中词直接加词库）、标记没懂/大意/全懂；**听力模式**可藏正文、整段/逐句播放、英语听写对照、跟读计时、标记听过，状态显示“读：全懂 · 听：已听”。**输出页**：每日题 + 提示 + 文本输入 + 提交，反馈显示自然版本/做得好/重点修改/最近输出；每条修改可“加入错误本”。**复盘页**（雅思）：最近模考次数/平均 Band/最好 Band/最弱 Section、S1–S4 分节平均条、最近模考明细、下一步建议；日常/日语保留 7 天复习/新学/正确率/输入/输出/修改/卡点 + topErrors + 错误本列表，可“重练这些”或“写入记忆”候选卡。右栏设置（**选择词表会立即保存并切换左边**；每个词表进度独立）、**自定义词表重命名/删除**、加词（日语多假名/罗马音）、**新建词表（英语/日语）**、**导入预览（目标词表/CSV/TXT/XLSX/可导入/重复/无效/逐行勾选/全选/清空）**、词库搜索与删除（列表最多渲染 200 条）。**复习往期**：组列表（第一组、第二组…，显示 `total/learned/due`），点一组整组复习，也可以随机复习全部往期；卡片左上角标“第一组 · 新词/复习”。**日语主题筛选**（2.174）：日语词库右栏有“全部 + 旅行/日常/校园/工作/情感/自然/食物/其他”chip，每个带当前词表数量；点主题只过滤词库列表（标题显示 `已筛/总数`），卡片上标主题；切词表自动清空；英语/雅思不显示。筛选只在客户端做，不影响 FSRS 队列/每日计划。**日常听力页**：6 套 Section 1–4 仿真题列表（表单/笔记/单选/逐句听写）→ 播放录音或逐题播放 → 填空/单选 → 交卷 → 分数、逐题正确答案、原文、最近练习；顶部放 IELTS / British Council / IDP 官方免费样题外链。**雅思听力页**：素材目录（可改）→ 剑 15–20 → Test 1–4 → 只显示听力题面页图（不再内嵌整本 PDF）+ 本机音频（S1–S4、倍速、自动下一节）+ 音频联动计时 + CBT 两列大答题卡（交卷自动判分/逐题红绿/正确答案/Section 分/Band）+ 最近模考；右侧词库栏在该页自动收起。**雅思阅读页**：A2/B1/B2 → 生成/换一篇 → 左短文 + 右单选（机考两栏）→ 提交后逐题对错和解析；**雅思写作页**：真题模式左题面页/题面文字 + 右编辑框（机考两栏）、实时词数、草稿按剑/Test/Task 自动保存、Task 1/2 提交后总分 + 四维进度条 + strengths + 逐句 fixes + 示范改写 + 最近批改；Task 1 有“图表信息（可选）”框，不填时批改会说明 Task Achievement 只按结构/自洽性评估；AI 练习模式保留换题 + 四维批改。**布局**：`.lang-side-block` 不参与 flex 收缩，右栏整体滚动；面板 `clip-path` + 滚动条内缩，避免滑块顶出圆角；≤1100px 机考两栏堆叠，≤980px 整页滚动，≤700px 顶栏/答题卡改单列。
- 验证：`tests/language-srs.test.mts` 4 条 + `tests/language-store.test.mts` 18 条（含雅思 1,625 词/音标/主题、切表隔离、旧库 `deck/group_no` 迁移、加练/复习往期、按组分发与续组、导入预览与自定义词表、分词表重命名/删除、语言记忆汇总、聊天纠错规则、海南课程词汇）+ `tests/language-practice.test.mts` 13 条（日语字段/显示、词表重命名删除、分类/词长均衡、阅读解析判分、写作反馈解析、`.xlsx` 读取、今日/输入库/输出本、卡点重练、输出反馈解析、错误本/周复盘、周复盘写记忆、听力日志/读听统计、雅思听力题面不泄答案 + 判分/练习记录）+ `tests/ielts-library.test.mts` 3 条（剑 N/Test/Section 推断、缺册、路径回读/拒绝；15–20 共 24 套答案键完整、填空题大小写敏感、选择题不敏感、29&30 多选换序/重复字母）+ `tests/ielts-writing.test.mts` 6 条（Task 2 题库覆盖 C15–C19 + 剑 20 Test2–4、C20 Test1 不伪造；Task 1 批改提示/无图 caveat/可选 chartNotes；Task 2 提示与四维解析；草稿覆盖保存与清空删除；批改记录倒序读取）+ HTTP 集成 1 条（含 groups、按组复习、decks/preview/text import、`.xlsx` 预览、非雅思词表拒绝阅读/写作、英语词表可用听力仿真、阅读内置短文判分、词表改名删除、今日/素材标记（understood 与 listened-only）/输出记录、listening/check 判分与最近练习、IELTS library/Range/attempts/check/reading-check/页图 400/404/路径拒绝、写作草稿保存/清空、Task 2 批改校验）；`npm test`、typecheck/build 通过；headless Edge + CDP 实测“英语 → 保存并开始 → 显示答案 → 正确”后队列从 1/8 前进到 2/8、新词 20→19、连续 1 天、正确率 100%；另在 520×700 / 1280×900 复核侧栏；再实测“每日上限用完后 → 再来一组新词 → 复习往期”三个队列模式；再实测“学 2/4 → 复习往期列表第一组 4 词·已学 2/4 → 整组复习完成”；实测“新建『我的 IELTS』→ 粘贴 4 行 → 预览（2 可导入/1 重复/1 无效）→ 确认导入 2 条 → 切词表后新词 2、词库 2”；2026-11-06 实测“切日语 N5 → 汉字/假名切换 → 显示答案 → 朗读按钮”“阅读生成内置短文 → 3/3”“写作页换题/词数”“导入 4 行预览 → 取消勾选 1 行 → 只导入 1 条”“上传 .xlsx 预览 3 行”“新建自定义词表 → 重命名 → 删除”“今日三件事 → 输入标记全懂 → 输出提交（演示模式只记录）→ 切日语后今日素材变日语”；同日 CDP 实测“雅思页签为 词汇/听力/阅读/写作/复盘，日常为 词汇/输入/输出/听力/复盘，日语为 词汇/输入/输出/复盘”“雅思听力 → 剑 15 Test1 → 6 页题面图 + 40 格答题卡 + 本节 07:39/全卷 30:53”“填 40 题交卷 → 40/40、Band 9.0、S1–S4 10/10、最近模考写入”“阅读两栏生成内置短文 + 写作左题右编辑框”；再实测“本地真题扫描 15–20（21/22 缺）”；2026-11-07 实测“剑 15 Test1 Writing 页 + 草稿 API 回填 + 草稿自动保存 + Task 2 批改总分/四维/修改点 + 复盘写作区块”“剑 20 Test2–4 显示 Task 2 题面文字、剑 20 Test1 不显示写作页”。
- 边界：一词一卡；雅思是 MIT 主题词表、不是官方 IELTS 词表，音标是美式且 40 个词没匹配到；日语是 OpenJLPT N5 674 词（中文释义 674/674、例句中文 674、主题标签 674）；阅读/写作/本地真题只对雅思词表开放，听力仿真对英语词表开放；听力仿真 v1 是系统 TTS + 手写仿真题，**不是剑桥真题/官方评分**，不打包版权音频，真人音频走官方外链；本地真题只索引用户本机文件、不复制/上传，21/22 缺失不伪造；题面页图预渲染到 `data/ielts-pages`，缺失时回退完整 PDF；答案键 15–20 共 24 套已录入（C20 取自 PDF 第 5/7 页答案区），自动判分覆盖听力和阅读，写作 Task 1/2 都走模型四维批改，Task 1 的题图不可见、具体数据只能靠可选的 chartNotes 核对；写作草稿按 book/test/task 存 SQLite，最多 48 份，批改记录留最近 100 篇；剑 20 Test1 的 PDF 只有 Task 1，Task 2 题面缺失不伪造；口语/ASR/发音评分没做；输入库 40 英 + 40 日短对话、输出本 30 英 + 30 日题目，都是手写小样，不是完整课程；`.xlsx` 只读第一个工作表、不处理公式/日期格式/多表选择、上限 2000 行；自定义词表删除会删词卡（复习历史保留），内置词表不能改名/删除；记忆只写每日汇总候选卡，不写具体单词/释义；删除词卡保留 `language_reviews`（全局统计不清零）。下一版再补口语、更多词表包；精听/AB 循环与听力错题本已完成（见 STATUS 第 4 节）。

## A27 海南学习：EAP / ACW 1–6 周 + ALC1 MOS 模考（2026-11-08）

- 入口：右侧“词表”选择器新增 **EAP 课程（海南）/ ACW 课程（海南）** 两个 option；选课程时左侧 `.lang-main` 换成 `HainanPanel`，标准词汇页签隐藏，右侧词表选择器保留（选回词汇词表即恢复背单词）；不占 IELTS 的五个页签。
- EAP：课程地图（RW 读写 / LS 听说 / 任务 / 词汇），默认定位当前周（2026-11-10 起按 A35 的行政周/课程周换算）；评估权重 Participation 15 / MOS Speaking 10 / MOS Exam 25 / EOS Speaking 20 / EOS Exam 30；日期/成绩手动录入。
- ACW：CS 主题（计算机基础/硬件/OS/编程语言/数据结构/数据库/网络/Web/软件工程/网络安全/云计算/AI/新兴趋势/评估准备/Poster），每周 RW/LS 任务、词汇、讨论；词汇从 Cloud Campus 每周 H5P `content.json` 的 Dialogcards 直接提取英文释义，再翻成中文（不直接用术语机翻）；Poster 提纲从第 10 周起显示，不生成海报图。
- 词汇卡组：EAP/ACW 每周各自注册成内置词表 `hainan-eap-wN` / `hainan-acw-wN`（`server/language-decks.ts` 从 `HAINAN_*_WEEKS` 生成，第 1–15 周），但 `hidden:true`，不出现在全局词表下拉；课程页“词汇”页签用 deck 覆盖直接复习本周词表，英文释义放在卡片 example（`Definition: ...`），中文在 meaning。见 A31。
- 教学周联动：`src/shared/hainan.ts` 以 **行政周 1 = 2026-08-31** 为锚点算 `hainanWeekForDate()`（课程周 = 行政周 − 4，第 1 周在 9/14、第 2 周在 10/5，见 A35）；`CalendarRoom` 在选中日期变化和周视图 `datesSet` 时把周次写 `localStorage['persona.hainanWeek.v2']` 并派发 `persona:hainan-week`，`HainanPanel` 挂载/收到事件时切到对应周（限制在 1–15 周）。
- 课表导入：`课程表文件` 的行政周 1–18 按“课程周 = 行政周 − 4（第 1 周在 9/14）”换算成日期（**行政周 1 周一起 2026-08-31**），34 条规则展开为 141 条 `calendar_events`（类别 `study`，notes 保留教师/地点/行政周/教学周）；体育/思政/军事理论/大学生心理健康/军事训练按用户要求不导入。2026-11-10 已把 141 条整体前移 7 天并修正周次备注（见 A35）。
- MOS 模考：`server/hainan-mos.ts` 保存 MOC 答案键（阅读 25 题 30 分、听力 20 题 30 分），`POST /api/hainan/mos/grade` 交卷后判分；原卷 13 页渲染到 `data/hainan/mos/pages/`，听力 `listening.wav` 支持 Range；前端用雅思 CBT 同款双栏：左题面（paper head + 可滚动页图）、右 sticky 答题卡（2 列 38px 输入 + 已填计数 + 交卷），阅读/听力/写作分节计时，写作草稿存 `data/hainan/progress.json`。课程地图在 `src/shared/hainan.ts`，答案键只在服务端，原卷/音频/进度在 `data/hainan`（gitignore，不进安装包）。
- 口语卡：`src/shared/hainan-speaking.ts` 从《ALC1 MOS Speaking Cards.docx》整理 8 个 LS Lesson × 4 张卡（32 张）；MOS 模考新增 **Speaking** 子页签（Reading/Listening/Writing/Speaking），按 lesson 展示 command/focus/作答要求/prompt + 3 个 cover points，只做展示，不录音、不评分、不写数据库。见 A33。
- 边界：目前接第 1–15 周（第 14–15 周没有词汇互动书）和一份 MOS MOC；EOS 模考、Cloud Campus 自动同步、H5P 互动题导入、TTS/口语 ASR/评分未接；ACW Poster 只做提纲，不生成海报图。周次口径见 A35。

## A28 专注常用任务标签（2026-11-08）

- 问题：专注页的“绑定任务”只列日程里 `status=open` 的任务；日程为空时下拉框只有“不绑定”，看起来像不能绑定。
- 方案：`src/shared/focus.ts` 固定 10 个常用任务（学习/运动/写作/建模/绘画/阅读/外语/编程/复盘/整理）；`FocusRoom` 下拉框分“常用”和“日程待办”两组，选常用任务时 `POST /api/focus/start` 带 `taskTitle`、不带 `taskId`。服务端 `normalizeFocusTaskTitle()` 去控制字符、压平空白、截断 40 字后写入 `focus_sessions.task_title`。
- 不是日程任务：常用任务不会出现在待办列表，结束后也不会弹“完成待办”；`taskId` 仍要求存在且为 open（400），有 `taskId` 时以任务标题快照为准（最多 120 字）。历史、桌宠专注卡、记忆摘要继续读同一个 `taskTitle` 字段，数据结构和接口返回不变。
- 验证：`tests/focus-store.test.mts` 3 条（标签清理、无待办绑定并写入最近记录、日程任务快照 + 重复开始拒绝）；`npm test` 147 条、typecheck/build 通过；headless Edge + CDP 确认下拉框“常用”分组与 10 个任务、无待办提示、选“学习”开始后显示“正在专注 · 学习”、结束后显示“这一段记在「写作」里了。”且不出现完成待办提示。

## A29 聊天记录归档与“加载更早”（2026-11-08）

- 问题：`chat.json` 原先只留 200 条，超出时直接截掉且没有归档；旧消息会静默丢失，聊天页也不能往前翻。
- 存储：`server/chat-history.ts` 的 `ChatHistoryStore`。当前窗口保留 `chatRetention` 条（设置 100/200/500，默认 200）；超出的按 `createdAt` 月份追加到 `data/chat-archive/YYYY-MM.jsonl`，每行一个 `{id, role, content, createdAt}`，按 id 去重、只追加不覆盖。第一次归档前把原 `chat.json` 复制到 `data/backups/chat-before-archive-<时间戳>.json`；归档失败时保留全部消息，不截断。
- 清空：`POST /api/chat/history/clear` 只清当前窗口并写 `chat-archive/meta.json` 的 `clearedAt`；归档文件保留，但 `pageBefore`/导出会过滤掉清空时间之前的消息，避免“清空后又从加载更早翻出来”。彻底删除归档需手动删目录。
- 接口：`GET /api/chat/history` 返回 `{messages, hasMore}`；`?before=<ISO>&beforeId=<id>&limit=50` 返回归档里紧邻游标之前的一页（1–100，升序），`beforeId` 用于同一毫秒内的稳定分页。`POST /api/chat/history` 仍接收完整列表，服务端先和现有窗口按 id 合并再截断；窗口大小变大时不会把已归档消息自动搬回，仍通过“加载更早”取。
- `/api/chat` 的历史条数：前端只发**最近 40 条**（模型侧 `toHistory` 再取最近 20 条），schema 上限 **500**（= 聊天保留上限）。2026-11-10 之前前端把整段可见历史（上限 200/500）全发、schema 卡 100，长会话会直接 400“history Too big”，聊天整条失败；现在客户端截断 + 服务端放宽，501 条仍是 400（体积护栏）。
- UI：聊天页顶部有“加载更早”按钮（`hasMore` 时显示）；取到后按 `createdAt` 合并到前面，并用 `scrollHeight - scrollTop` 保持当前阅读位置，不跳回底部，也不触发“每 8 条整理记忆”的游标。设置 → 文件新增“聊天记录保留”下拉，改小后服务端立即整理，前端重新拉取窗口并提示“已按新上限整理”。
- 导出/备份：导出 JSON 升到 `version=5`，新增 `chatArchive`；备份复制 `chat-archive/`。
- 验证：`tests/chat-history.test.mts` 4 条 + HTTP 集成 1 条（205 条窗口/分页/改 100/清空隔离）；`npm test` 152 条、typecheck/build 通过；headless Edge + CDP 实测“加载更早”从 200 → 205 条、滚动位置保持（`scrollTop=411`）、下拉 100/200/500 与保存后从 200 条整理到 100 条。

## A30 专注按任务统计（2026-11-08）

- 目标：常用任务/日程待办已经能绑定，但专注页只能看总时长；补一个“时间花在哪个任务上”的视图，并让聊天背景能按任务说一句。
- 数据：不新增表。`FocusStore.taskStats()` 直接聚合 `focus_sessions` 里本周 `status='completed'` 的会话：按 `task_title` 分组，空标题归“自由专注”，最多 8 组，按本周秒数倒序；每组同时算 `today_sec`（`ended_at >= 今天 0 点`）、`week_sec` 和段数。只统计 `week_sec > 0` 的组。
- 接口：`FocusSnapshot` 新增 `taskStats: FocusTaskStat[]`（`{title,todaySec,weekSec,sessions}`）。`GET /api/focus` 一次返回，桌宠页忽略这个字段即可；`FocusRoom` 每 5 秒轮询时自动更新。
- UI：统计条下方新增“本周按任务”面板，横条宽度按本周最长任务归一（最小 4%），显示本周时长、段数、今天时长；没有记录时显示空态说明。
- 聊天：`contextLine()` 和 `summaryLines()` 追加“本周按任务：学习 90 分钟、写作 45 分钟…”（最多 3 个），拼进【今天的状态（只作背景）】；AI 只读，不据此自动建任务或改计时。
- 边界：只算 completed 会话，abandoned 不计；任务标题是开始时的快照，之后改日程任务标题不会追溯改历史；跨周按本机本地周一起算（和今日/本周统计一致）。
- 验证：`tests/focus-store.test.mts` 新增 1 条（本周/今日/自由专注/排序/摘要）；`npm test` 153 条、typecheck/build 通过；临时 4199 实例插入 5 条 completed 会话后，headless Edge + CDP 确认“学习 1 小时 30 分（100%）、写作 45 分钟（50%）、运动 30、阅读 15、自由专注 10”，统计条 2 小时 25 分 / 3 小时 10 分一致。

## A31 海南课程内“词汇”页签（2026-11-08）

- 目标：海南 EAP/ACW 每周词汇和“外语 → 词汇”一样能按 FSRS 复习，但作为课程内的“词汇”小模块，不把 12 个周词表塞进右侧“词表”下拉。
- 词表：`src/shared/hainan.ts` 增加 `hainanVocabDeckId(course, week)`；`server/language-decks.ts` 仍从 `HAINAN_EAP_WEEKS` / `HAINAN_ACW_WEEKS` 生成 12 个内置词表（`hainan-eap-w1..w6`、`hainan-acw-w1..w6`），但 `LanguageStore.decks()` 给它们加 `hidden: true`，前端词表选择器/导入目标/首次设置都过滤掉。`settings()` 遇到旧的 `deck=hainan-*` 会回退到 `cet4`，`saveSettings()` 拒绝直接保存海南词表。
- 接口：`LanguageStore.queue(now, mode, group, deckOverride?)` 和 `stats(now, deckOverride?)` 支持指定词表；`GET /api/language/queue?...&deck=hainan-eap-w5` 返回该周队列和该词表统计；`review()` 的统计也按词卡所属词表算。课程页用 deck 覆盖复习，**不切换全局 `settings.deck`**。
- UI：海南课程页页签改为 **词汇 / 本周 / MOS 模考 / 评估**；“词汇”页签内保留周次条，渲染 `HainanVocab`（复用现有 `lang-stats`/`lang-card`/评分样式和 queue/review/FSRS，只做课程内卡片视图）。本周词汇卡片的“背这一周”改为切到“词汇”页签，不再跳走或改词表。
- 边界：课程页仍保留原词汇列表；海南周词表是内置卡组，不能改名/删除；英文释义只存在 `example` 字段（`Definition: ...`），不改词卡表结构；EAP 没有英文释义；输入/输出素材仍是日常英语素材；卡片高度随释义增长（`flex-shrink:0` + `.lang-main` 滚动），长 ACW 释义不会溢出边框。
- 验证：`tests/language-store.test.mts` 覆盖 EAP W5 = 6 词、deck 覆盖队列/统计、复习后统计为该词表、全局 `deck` 仍为 `cet4`、`saveSettings` 拒绝海南词表、ACW W1 = 9 词且 example 以 `Definition:` 开头；`npm test` 154 条、typecheck/build 通过。headless Edge + CDP 实测：词表下拉只剩“海南课程/英语词表/日语词表”，海南课程页签为“词汇/本周/MOS 模考/评估”，词汇页显示 `EAP 第5周词汇`、新词 6、卡片 `similarity`；显示答案/正确后新词 5、今天学习 1，全局 API `settings.deck` 仍是 `cet4`。

## A32 MOS 模考改成雅思式双栏（2026-11-08）

- 问题：课程模式原有 `.language-room.is-course .hainan-mock-body { grid-template-columns: 1fr }`，把 MOS 模考强制成单列，题面一整张在上、答题卡在下，做题要来回滚动。
- 方案：去掉课程模式的单列覆盖；MOS 模考直接复用雅思 CBT 的布局类：`.ielts-cbt` / `.ielts-cbt-paper` / `.ielts-cbt-side` / `.ielts-answer-card` / `.ielts-cbt-grid` / `.ielts-cbt-row`。左栏题面带 paper head + 页数、独立滚动；右栏 sticky 答题卡 2 列、38px 输入、已填计数、交卷按钮；听力音频移到右栏；写作仍是左题面、右编辑框。
- 边界：<1100px 仍按媒体查询单列；答题卡仍是阅读 1–25 / 听力 1–20；只改布局，不新增/改动判分逻辑；原卷页图仍从 `/api/hainan/mos/page` 读。
- 验证：1680×998 headless Edge + CDP 实测 `.ielts-cbt` 两列 `502.688px / 411.312px`，题面和答题卡 top 均为 407、左右并排，25 个答题格、首格输入宽 145px；截图确认左题面右答题卡，不再上下堆叠。

## A33 ALC1 MOS Speaking Cards（2026-11-08）

- 来源：用户提供的《ALC1 MOS Speaking Cards.docx》，含 8 个 LS Lesson × 4 张卡，共 32 张；每张卡有 command word、prompt 和 3 个 cover points，lesson 另有 focus 和 command 的作答要求。数据整理到 `src/shared/hainan-speaking.ts`（`HAINAN_MOS_SPEAKING`，`card.id` 形如 `5.1`），不复制 docx 原文/样式，只保留题库内容。
- UI：MOS 模考的子页签改为 **Reading / Listening / Writing / Speaking**；选 Speaking 时不再显示题面/答题卡/计时，直接在 MOS 区域内渲染 `HainanSpeaking`：LS 1–8 切换、command/focus、作答要求、2×2 卡片（Card id、command、prompt、You should cover + 3 bullets）。默认 lesson 取当前教学周（限制 1–8）。
- 不做：不录音、不 ASR、不评分/批改、不写数据库、不计时；只在卡片下方提示“准备 1 分钟、说 1–2 分钟，可自己计时”。ACW 不显示这个页签。
- 验证：`tests/hainan.test.mts` 新增 1 条（8 lesson × 4 张、32 张、每卡 3 个 bullets、lesson/command 对应、5.1 为 AI 讨论题）；`npm test` 155 条、typecheck/build 通过；1680×998 headless Edge + CDP 实测课程页签为“词汇/本周/MOS 模考/评估”，MOS 子页签为“Reading/Listening/Writing/Speaking”；选 Speaking 后计时器/题面/答题卡都隐藏，默认 LS 5、4 张卡；切 LS 7 显示 Compare 4 张，无 audio/textarea。

## A34 学术句式工作台（Phrasebank，2026-11-09）

- 来源：[University of Manchester Academic Phrasebank](https://www.phrasebank.manchester.ac.uk/)；精选 52 条通用句式，6 个论文部分各 6 条 + 8 个 General Functions 各 2 条，放在 `server/decks/phrasebank.ts`。中文写作情境和英文例句由本项目补写；官网版权与再分发边界见 `THIRD_PARTY_NOTICES.md`。
- 数据：保留 `phrasebank` 词表作为 52 条数据源，**不隐藏**，作为英语词表下拉里的独立小词表；选中后 `LanguageRoom` 直接渲染工作台，不走普通词卡队列。新增 `GET /api/language/phrasebank`，返回 `{ id, section, fn, cue, pattern, example }`；`id` 用英文句式本身，保证收藏/错题引用稳定。
- 入口：英语词表下拉选中“学术句式（Phrasebank）”（52 条）后直接显示 `PhrasebankRoom`，**顶栏不出现“句式”页签**；右侧 `.lang-side` 和其他词表一样保留（设置/加词/新建/导入/词库都在），不再为工作台隐藏。内部三个模式：面板 / 每日 4 题 / 写作路线图。
- 面板：顶部搜索 + 分类下拉（全部/收藏/6 个论文部分/8 个功能），下面是**全宽单列**句式列表（中文意图、英文句式、例句、部分·功能、插入/复制/收藏）；搜索栏和写作台放在 `.phrasebank-sticky` 里，`position:sticky; top:0`，列表滚动时两者保持可见；“写作台”按需展开在列表上方，插入时自动打开并滚动到可见位置。不再用三栏常驻布局，窄窗口也不会把卡片挤成窄条。草稿/收藏/最近插入存 localStorage。
- 全屏：不新增状态，复用顶部 `sidebarHidden` / `.app.is-sidebar-hidden`；全屏只隐藏左侧菜单和右侧 `.lang-side`，`.language-room` 改为单栏；外语 `.lang-head` / `.lang-tabs` / `.phrasebank-subtabs` 保留，顶部“退出全屏”仍在，Esc 恢复。
- 每日 4 题：按本地日期确定性抽 4 条（同一天同一组），每题 3 个选项，干扰项优先来自不同论文部分/功能；选完显示正误、正确句式和例句；错题 ID 存 localStorage，可“重练错题”。不写数据库、不调模型。
- 路线图：8 步（背景/研究空白/研究目的/方法/结果/讨论/局限/结论），每步按 section/fn 选 3 条候选；点候选填入草稿，也可自己改；最后生成带 Topic 的提纲并可复制。提纲状态存 localStorage。
- 边界：不做 AI 评分、不录音、不自动判分；每日练习和提纲只存在本机浏览器 localStorage，不跨设备；只做精选 52 条，不自动同步官网；旧的 `kind:'phrase'` 词卡分支保留，但工作台不调用队列；窄屏（<1200px）右侧栏仍固定 360px，会压缩主区，当前未做折叠侧栏/抽屉，后续如常在窄窗使用再补。
- 验证：`tests/language-store.test.mts` 覆盖 52 条、14 个分类、可选中、`queue` 复习；`tests/http-security.test.mts` 覆盖 `/api/language/phrasebank` 52 条且 id 唯一；`npm test` 156 条、typecheck/build 通过；1680×998 headless Edge + CDP 实测：右侧 `.lang-side` 可见 360px、主区 968px、单列句式行 926px；`.lang-main` 滚到 500 后搜索栏/写作台仍可见（top 134/179）；点全屏后 `.sidebar` 和 `.lang-side` 均 `display:none`、主区单栏，`.lang-head`/`.phrasebank-subtabs` 仍可见，按钮变“退出全屏”，再点恢复；插入后写作台 715px（1095 宽）可见；每日 4 题仍为中文情境 + 3 个英文选项；路线图 8 步可生成 `Topic: [未填写]` 提纲。

## A35 课程周次修正：行政周 → 课程周（2026-11-10）

- 问题：旧模型把 **2026-11-02 当成第 5 周周一**（`HAINAN_WEEK5_START`），只做 1–6 周；课表导入又把 **行政周 1 当成 2026-09-07**。用户给的线索：**行政周 6 = 国庆回来只有周四周五的那一周（10/5–10/11）= 课程第 2 周**。
- 推导（写进 `src/shared/hainan.ts`）：行政周 1 = **2026-08-31**（军训周）；行政周 3 = 9/14 上课程第 1 周（`ALC1W1L1 Intro+RW-Sep.14.pptx`）；行政周 4–5（9/21–10/4）没有 ALC1 课；行政周 6 = 10/5 接课程第 2 周；之后 **课程周 = 行政周 − 4**。2026-11-10 = 行政周 11 = 课程第 7 周。
- 数据：`HAINAN_WEEK_COUNT` 6 → **15**；`HAINAN_ADMIN_WEEK1_START = '2026-08-31'`；新增 `adminWeekForDate()`、`hainanWeekForAdminWeek()`、`adminWeekForHainanWeek()`、`hainanWeekRange()`；`hainanWeekInTerm()` 对军训周、9/21–10/4 空档周和第 15 周之后返回 null，`hainanWeekForDate()` 只做显示夹取。删除 `HAINAN_CURRENT_WEEK` / `HAINAN_WEEK5_START`。
- 内容：EAP/ACW 各补到第 15 周（RW/LS/任务/词汇）。EAP 第 7–15 周按 Cloud Campus 周主题整理；ACW 第 7–13 周的词汇直接取每周 H5P `content.content.json` 的 Dialogcards 英文释义再翻成中文（第 14–15 周没有词汇互动书，`vocab: []`）。`HainanPanel` 周次条、面板上限、词汇空态、Poster 卡片（第 10 周起显示）一起改；顶部显示“行政周 N · 月/日范围”。
- 日历联动：`hainanWeek.ts` 的 localStorage key 升到 `persona.hainanWeek.v2`，旧版存下的“第 6 周”不会被继续沿用；日历选中日期/翻周时照旧 `publishHainanWeekForDate()`。
- 课表：`课程表文件` 加真实日期（行政周 1 = 8/31）、下拉项带“行政周（M/D–M/D）· 教学周 N”、默认打开本周、带“本周/今天是 11/10”标记；课程条目与日历一致（去掉体育/思政/军事理论/心理健康/军训，共 34 条规则 → 141 节课）。
- 本地日历：141 条 `[课表导入]` 事件整体前移 7 天（行政周 3 从 9/21 回到 9/14），`行政周 3` 的备注从“教学周前”改成“教学周 1”；改前用 `VACUUM INTO` 备份到 `data/backups/memory-before-timetable-shift-*.sqlite`。2026-11-09~15 现有 11 条（高数 3、线代 2、学术英语 3、实践 2、AI 选修 1）。
- 验证：`tests/hainan.test.mts` 覆盖行政周 1/3/6/11、军训周与空档周为 null、`hainanWeekRange(7)`、EAP/ACW 各 15 周；`tests/content.test.mts` 30 个周课程包；`tests/language-store.test.mts`/`http-security.test.mts` 的 deck 数改成跟 `LANGUAGE_DECKS.length` 走（35 套，其中 30 套海南周词表 hidden）。headless Edge 截图确认课表显示“行政周 11 · 11/9–11/15 · 教学周 7 · 本周（今天 11/10）”和 11 节课。

## A36 间隔感知：平时 0 token，隔久了才提示（2026-11-10）

- 问题：模型只在用户问“几点了”时拿到时间，隔几小时回来仍接着旧话题；但每轮都把时间塞进提示词既费 token，也会让时间行出现在提示词开头而打断 DeepSeek 的前缀缓存（缓存命中 ¥0.04/M、未命中 ¥2/M，按 8–10k 输入算差 ≈¥0.01/轮）。
- 方案（`server/time-gap.ts`，纯函数）：`gapSince(now, lastAt)` 用**本地时钟**算距最后一条普通消息的间隔，分四档：
  | 间隔 | 行为 | 提示词 |
  |---|---|---|
  | < 30 分钟 | 什么都不加 | 0 行 |
  | 30 分钟–2 小时 | 加一行“距上次对话 1 小时 12 分钟（上次 15:36，现在 16:48）” | 1 行 |
  | 2–24 小时 | 再加“他隔了很久才回来：不要直接接着上一个话题追问……” | 2 行 |
  | ≥ 24 小时 | **新的一段**：不把旧聊天记录发给模型 + 归档并清空 app 里可见的窗口 | 2 行 |
- 历史 ≠ 记忆：24 小时路径只动 `ChatHistoryStore`（新增 `rotate()`：把当前窗口整体归档后清空，**不写 `clearedAt`**，所以“加载更早”仍能翻到旧消息）；`memory` 卡片/情节、`memoryEnabled`、每 8 条整理一次的规则都没有改。前端收到 SSE `history_reset {clearedBefore, gapText}` 后只保留本轮新消息，并提示“距上次对话已 X，聊天已开新的一段；记忆还在”。
- 接入：`ChatStreamContext.stores` 增加 `chatHistory`；`/api/chat` 在写 SSE 头之后立刻算 gap，`resetHistory` 时先 `rotate()` 再发 `history_reset`（归档失败就保留旧窗口，不丢消息）；模型消息用 `gap.resetHistory ? [] : toHistory(input.history)`，提示词末尾追加 `【时间间隔】`。
- 成本：平时 0 token、0 延迟（`new Date()` 本地）；只有回来第一句多 25–50 tokens（≈¥0.0001），24 小时档还会**少发** 3–5k 历史。
- 边界：阈值写死 30 分钟 / 2 小时 / 24 小时；主动消息不算“最后一条”；跨时区按本机时区算；24 小时清空只影响可见窗口和本次上下文，`chat-archive` 与记忆都在。
- 验证：`tests/time-gap.test.mts` 5 条（文案、四档、坏时间、`lastChatAt`）+ `tests/chat-history.test.mts` 新增 rotate 1 条；实机集成：往临时数据目录写 3 天前的两条消息，发“我回来了”收到 `history_reset{clearedBefore,gapText:"2 天 23 小时"}`，`chat-archive/2026-11.jsonl` 出现旧消息、`/api/chat/history` 变空；`npm test` 205 → **211 条**全过。

## A37 工具调用门槛 + 去重 + 静默兜底（2026-11-12）

- 问题：用户让 AI“提醒我收尾”之后，再说“好无聊，做点什么好呢”，模型仍然调 `create_task`（同一条提醒），于是这一轮只有确认卡、没有正文；连着两条都这样，看起来就是“AI 不回我了”。`action_log` 里同一条提醒被提了 3 次（2 条 confirmed、1 条 proposed），到期时间还是当天 00:20（已过）。
- 原因：①7 个工具每轮都随请求发送（`tool_choice:auto`），模型对闲聊也会选工具；②工具调用只落 `action_log`，从来不回传 tool 结果，模型下一轮不知道自己已经提过；③模型只给 tool_calls、不给正文时，前端把空助手气泡删掉，这一轮就只剩一张卡。
- 方案：
  1. **按句门槛**：`shouldOfferTools(text, history)` —— 只有带动作词（提醒/任务/日程/安排/记住/完成/删除/取消/闹钟…），或“上一句 AI 在问、用户短答 行/好/可以/要”时才发 `tools`；闲聊/提问/情绪不挂工具，模型只能正常回文字。顺带省 ~3.7k 字符的 tools。
  2. **去重**：`ActionStore.hasRecentDuplicate(kind, payload, 24h)` 用 `json_extract` 比对同标题（+同到期），已 proposed/executing/confirmed 的不再出第二张卡；命中时回一句“这条刚才已经建过了”。
  3. **静默兜底**：模型只给 tool_calls、正文为空时，服务端补一句本地提示（“我先按这个记一笔，你点确认才会真的写进去”），保证每轮都有可见回复。
  4. 提示词【行动账本】加一条：“已经确认过的同一件事不要重复提议；用户只是闲聊/抱怨/说无聊或提问时，不要建任务/日程。”
- 边界：门槛是关键词级，隐式请求（“明天要交作业”）不会自动挂工具，AI 会先问“要我记一条吗？”，用户答“行”时因上一句是问句而挂上工具；去重窗口 24 小时、按标题+到期比；不改变工具本身的确认/执行流程。
- 卡片收尾：确认卡的右上角有 **×（隐藏这张卡）**，只从本地列表收起、不执行任何操作；`cancelAction` 失败时（例如这条已在别处取消/执行过）会重新拉一次账本，避免已取消的旧卡一直挂在“等你确认”里挡住聊天。
- 验证：`tests/tool-gating.test.mts` 1 条（闲聊/动作词/短答）+ `tests/action-store.test.mts` 新增去重 1 条；`npm test` 213 → **215 条**全过；已重装启动。

## A38 工具时间兜底：过去的钟点滚到下一个同一时刻（2026-11-12）

- 问题：15:54 说“今晚 00:20”，模型给 `create_task` 的 `dueAt` 是 **当天 00:20**（已经过去 15 小时），确认后任务直接逾期，提醒永远不会再响。模型对“今晚 00:20 = 次日凌晨”这种日历算术不可靠。
- 方案：`normalizeToolCall` 里所有“带具体时间”的到期/开始时间都过一遍 `nextFutureWallClock()`：如果解析出来 ≤ 现在，就按**同一个本地钟点**往后滚整天（最多 7 天），返回滚动天数；日程的 `endAt` 用同一个天数平移，保持时长。
- 只处理带具体时间的；只有日期的（`dueAt: '2026-11-13'`）仍按当天 09:00，不强行往后推，避免把“今天要做”的待办改到明天。
- 工具描述同步写明：“必须是未来时间；如果用户说的时间今天已经过了（比如下午 3 点说‘今晚 00:20’），要落到下一个同一时刻（次日凌晨）。”
- 验证：`tests/actions.test.mts` 新增 1 条（过去钟点 → 次日同一时刻、未来时间不动）；reschedule 的“同时刻不重复改”用例改用未来时间。`npm test` 215 → **216 条**全过。
- 边界：滚动是确定性的兜底，不改用户明确给的未来时间；如果用户真的要“补记一个过去的时间”，目前会被推到下一个同一时刻（暂不支持补记，后续如需要可加显式标志）。

## A39 外语“今天一屏”：一个池子、按表分段（2026-11-12）

- 问题：外语房间的“词表”下拉同时承担模块切换、资料库、任务入口；`queue/stats/今天的三件事` 都按当前单选词表算，于是切词表=换一套每日任务，用户每天要先“选词表”，还觉得任务机械。
- 信息架构：外语房间默认落到 **今天页**——只有“一句话交代 + 两个独立按钮（开始复习 N / 学新词 M）+ 课程一行 + 学习内容入口”，没有下拉和分组；页签（词汇/听力/阅读/写作/复盘）保留。词表管理收进 **“学习内容”抽屉**（`DeckPlanDrawer`：在学/暂停/归档 + 1–5 权重）。
- 数据：`language_decks` 加 `state`（active/paused/archived）和 `weight`；`ensureDeckPlanColumns()` 必须在其它迁移之前补列（`backfillGroups → settings → deckRows` 会读它们），`applyDeckPlanDefaults()` 首次升级给默认在学集合（雅思 3 / 日常 1 / 日语 1；四级暂停；海南周词表归档），用 `language_meta('deck-plan-defaults')` 只跑一次。新建/导入默认 `archived`，要手动“在学”。
- 计划：`LanguageStore.plan(now)` 跨在学词表算——复习按权重排序、每段连续取该表到期卡直到 `dailyReview` 上限（不交错）；新词按权重用最大余额法分 `dailyNew`（再按剩余新词截断）；课程只取本周 `hainan-eap-wN` / `hainan-acw-wN`，每段上限 6、不占主预算。`narration` 是本地模板句，不调模型、不花 token。
- 接口：`GET /api/language/plan`、`GET /api/language/plan/session?kind=review|new|course`、`POST /api/language/decks/plan`；前端 `TodayPanel` 点击后把整段卡一次取回、切到词汇页顺序清完，顶部条显示“今天 · 复习 雅思 6 · 日常 2”。
- 边界：`settings.deck` 仍保留（词汇页单表练习用），但今天页不再依赖它；计划只统计 `kind:'word'` 且非 hidden 的词表；尚未做“考试目标驱动”和跨语言混合队列。

## A40 外语层级修正：今天 / 练习 / 资料（2026-11-12 晚）

- 问题：A39 把「今天」做成了**词表下面的一个页签**，房间仍由词表驱动；用户要的是「今天」当管家（最高优先级），词表是它下面的资源。
- 新层级：房间级页签 `roomTab: today | practice | library`（课程模式 EAP/ACW 时不显示），默认 `today`。
  - **今天**：`TodayPanel`（计划 + 复习/新词/课程 + “顺手做一段”）。“顺手做一段”按当前词表支持给 1–3 个入口（雅思：听力真题/阅读/写作；日常英语：听力仿真；日语：读一段/写几句），点击后 `roomTab='practice'` + 切到对应技能页签。
  - **练习**：= 原界面（右栏词表下拉 + 词汇/听力/阅读/写作/复盘），代码与交互不变；技能页签只在 `practice` 下显示。
  - **资料**：`LibraryPanel`——词表清单（在学/暂停/归档、权重、词数、语言），不做题；加词/导入/新建/词条搜索仍留在练习页右栏，避免两套入口。
- 细节：`tabItems` 去掉「今天」，`activeTab` 回退 `vocab`；`roomTab !== 'practice'` 时右栏加 `is-hidden`；进入练习计划后的“今天 · 复习 …”条只在 `practice + vocab` 显示，“回到今天”改为切 `roomTab`。
- 验证：typecheck/lint/`test:ui`（22 条）/`npm test`（217 条）/build 通过；已重装启动。
- 环境备注：华为「文件搬家」把桌面移到 `旧桌面目录`，仓库随之移动；本会话的 `项目目录` 已是空目录。
- 验证：`tests/language-store.test.mts` 新增 1 条（雅思:日语:日常 = 3:1:1 时 8 个新词分成 6/2、分段不交错、暂停的词表不进计划）；`npm test` 216 → **217 条**；打包后的服务端实测 `/api/language/plan` 返回“今天没有到期的卡。新词 8 个（雅思 6、日语 N5 2）。”，`test:ui` 22 条通过。

## A41 写作模块（Phase 1 + Codex/情节线/大纲，2026-11-24）

- 入口：`App.tsx` 房间栏新增「写作」；`WritingRoom` 懒加载，书架和单作品工作区二选一；工作区一次只载入一本，左树/搜索/导出/AI 都只认当前 `project_id`。
- 数据：`writing_projects` / `writing_parts` / `writing_chapters` / `writing_scenes` / `writing_beats`，以及 2.139 的 `writing_codex_entries` / `writing_codex_relations` / `writing_codex_scene_links` / `writing_plotlines` / `writing_plot_events` 都在 `memory.sqlite`；章/场新增 `status`、`tags`，场景和章节都有独立 `notes`，场景新增 `font_ranges` JSON。`server/writing-store.ts` 负责建表/CRUD/排序（`reorder` 传 `parentId` 时移动章→卷、场→章并同事务写父列）/导出，`server/routes/writing.ts` 暴露 `/api/writing/*`；所有子表带 `project_id`。
- 编辑器：CodeMirror 6（`@codemirror/state` / `view` / `commands`）；Markdown 正文存 `writing_scenes.content_md`，900ms 防抖保存，`scene/save` 只回当前场景，避免每次输入重拉整棵树。字号分两层：未选中改全局 `localStorage['writing-font-size']`；选中文字写入 `writing_scenes.font_ranges` JSON（from/to/size），用 StateField + Decoration 渲染并随编辑 mapPos，正文仍是纯 Markdown。
- 专注：`.is-focus` 隐藏房间顶栏、书顶栏、场景头、节拍和左右栏，只留正文 + 左上浮动退出（Esc）；`drawSelection` 的浅色默认用 dark theme + 高特异性选择器压成深色。
- 查询：作品详情不留在内存（`staleTime: 0` + `gcTime: 0`），书架列表每次回架重拉（`staleTime: 0`）；避免重新打开作品时先显示旧快照、正文回填不触发（2.135）。`detail.scenes` 按章顺序再按场内顺序，避免默认打开第八章（2.139）。
- 字数：`src/shared/writing.ts` 的 `countWritingWords()`，中文按汉字、英文按词，Markdown 标记剥离；场景保存时重算，章/作品按 SUM 展示。
- 标题/梗概/备注：章节和场景的 `title` / `synopsis` / `notes` 在树内联编辑（2.136/2.139），保存按 `id` 调 `updateChapter/updateScene`；梗概和备注不进正文与导出。
- 规划层：右栏「设定」= Codex（人物/地点/势力/概念/物品，别名/摘要/详情/自定义字段/关系/场景关联）；「情节」= 主线/支线 + 事件挂章/场；「大纲」= 章/场状态、标签、字数。全部按 `project_id` 隔离。≤1300px 时右栏改成顶部「规划」抽屉（360px overlay，2.156 起从 1180 提到 1300），避免把编辑器挤到 350px 左右。
- 搜索：`src/shared/writingSearch.ts` 纯函数，只吃当前 `WritingProjectDetail`，匹配章节/场景/梗概/正文；顶栏「搜索」/`Ctrl+F`，点正文结果切场景并用 `revealText()` 选中首次命中。
- 目标/阅读：`writing_projects.daily_goal` + `writing_daily_stats(project_id, day, words)` 记本地日正向字数；顶栏 chip 显示今日/连续，作品面板可改目标。`writing_readings` 存书名/作者/状态/摘抄/为什么抄/读后，右栏「阅读」CRUD；两张表都按 `project_id` 隔离。
- AI 侧栏（2.146）：`server/writing-ai.ts` 只组当前场景正文/章与前场梗概/节拍/相关 Codex 的消息；`POST /api/writing/ai` 复用 `completeDeepSeek`，只回建议、不改正文、不写 `rooms/writing`；右栏「AI」两模式。
- 摘要/复盘（2.147）：`writing.daily` 事件经 memory worker 写 `rooms/writing` candidate（同作品同日一张，只含字数/连续/场名）；`summaryLines()` 给全局聊天加今日写作摘要；顶栏「复盘」用 `WritingReviewPanel` + `stats.days` 画 30 天曲线和完成度。
- 导入（2.139）：`data/imports/<时间>/report.json` 记录每场字符数/SHA256，源文件和清单一起备份；真实库复核 0 mismatch。视觉小说选择支拆平行场景、演出指令进 notes。
- 聊天可见性（2.138）：全局聊天只通过 `WritingStore.summaryLines()` 注入作品名/字数/场景数；正文、设定、备注不进聊天提示词，写作侧栏 AI 仍是 Phase 3。
- 导出：`exportProject()` 写 `data/exports/writing/<作品名>-<时间>/`；目录版含 `index.md` + 逐场景 `.md`，单文件版按卷/章/场景拼 Markdown，TXT 去标记；不复制到仓库。
- 词典：`writingGlossary.ts` 静态词条 + `WritingGlossaryPanel` 抽屉；主界面中文，Scrivener/Novelcrafter 术语只在这里解释。
- 对话框/拖拽（2.149–2.152）：新建卷章场景、改名、作品设置（含简介）、每日目标走 `WritingDialogs.tsx` 的输入框；归档/删除走 `WritingConfirmDialog` + `useWritingConfirm`；「更多 → 导出…」走 `WritingExportDialog`（三格式 + 四态 + 结果/重试，工作区先 flush 再调 API）；`WritingTree` 的 `dropScene/dropChapter` 调 `onReorder(entity, ids, parentId)`，服务端校验父级归属后写 `sort_order` + 父列；落点 `is-drop-target` 高亮，`dragstart` 必须 `stopPropagation()`；移动前 `flushSave()`。
- 书架删除（2.151）：卡片/归档区「删除」→ 确认框 → `deleteWritingProject`，成功后 `setQueryData(['writing-projects'])`；「归档」同样先确认。
- 大纲板拖拽（2.153）：`src/shared/writingMove.ts` 的 `moveWithinList` 由树和大纲共用；大纲板场景标题可拖到别的场景前/章卡末尾，跨章带 `parentId`；章排序仍走左树。
- 导出范围（2.154）：`WritingExportScope`（整本/当前章/当前场景）随 `exportWritingProject` 传入；服务端校验归属后过滤 parts/chapters/scenes，目录与单文件名带范围后缀；对话框按 `scopeTargets` 禁用不可选范围。
- AI 流式（2.155）：`completeDeepSeekStream`（index）→ `POST /api/writing/ai/stream` SSE（chunk/done/error）→ `parseWritingAiStreamLine` + `webLab.streamWritingAi` → `WritingAiPanel` 边收边渲染、AbortController 停止；用量仍记 `writing_ai`。
- 打开导出目录（2.157）：`POST /api/open-path` 只接受 `DATA_DIR` 内路径，Windows 文件 `explorer /select,` 定位；导出对话框完成区提供「复制路径」「打开文件夹」。
- 记忆 P2（2.159）：`setEpisodeStatus` 让 L1 情节归档/恢复；`server/memory-duplicates.ts` 的 `findDuplicateCards` 给 `GET /api/memory/duplicates` 提供只读候选；设置 → 记忆「重复候选」用既有 `updateMemory` 做保留/归档/合并，忽略列表存 `localStorage`。
- 未接：编辑器细节/排版偏好、写作 R18 独立开关、DOCX/EPUB 导出（写作其余 Phase 1–3 能力已接）；不做修订 UI。

## A42. 日语数据署名、AI 初译抽查与主题筛选（2026-11-26）

- **署名**：日语数据来源/许可见 `THIRD_PARTY_NOTICES.md` 的“日语词库、汉字与语法”一节：OpenJLPT（CC BY-SA 4.0）、Tatoeba（CC BY 2.0 FR，经 OpenJLPT 引入）、Japanese-Chinese-thesaurus（Unlicense）、Kanjium（CC BY-SA 4.0，仅词频排序）、JMdict（CC BY-SA 4.0，经 OpenJLPT 间接引入）、DeepSeek AI 初译（本项目生成，标注待校对）。由 OpenJLPT 数据衍生的 `ja-n5.json` / `ja-kanji-n5.json` / `ja-grammar-n5n3.json` 继续按 CC BY-SA 4.0 提供；应用其余代码未选择开源许可证。
- **关于页**：`SettingsModal` 新增 `about` 模块，渲染 `AboutSettings.tsx`；列主要来源/许可/链接、AI 初译说明、本地数据说明。该页只读，不显示“保存”，底部按钮为“关闭”。`scripts/build-app-resources.mjs` 把根目录 `THIRD_PARTY_NOTICES.md` 复制进 `resources/app`，安装包内可直接查看。
- **AI 初译抽查**：`scripts/audit-ja-content.mts`（`npm run ja:audit`）只读检查 674 词/674 例句/280 语法，并按固定步长抽 40 词 + 40 语法；`tests/ja-content.test.mts` 固化 3 条不变量（数量/主题/中文行/振假名/无字面 `\n`）。2026-11-26 修了 6 处 Tatoeba id 泄漏、3 条同音词义、1 条例句误译、46 条语法中文和词典标签；不是全量审校，详见 `docs/JA_CONTENT_REVIEW.md`。
- **同步**：`LanguageStore.syncBuiltinMetadata` 版本 3 → **4**；启动时同步内置卡的 `meaning/example/tags` 等展示字段，保留复习状态；用户自定义词表/手动卡不受影响。
- **主题筛选**：`LanguageRoom` 的日语词库右栏用 `JA_THEME_TAGS`（旅行/日常/校园/工作/情感/自然/食物/其他）渲染 chip + 计数；过滤只在客户端 `cards` 上做，标题显示 `已筛/总数`，卡片显示主题 tag，无结果给空态，切词表清空筛选。样式在独立 `styles/language-ja.css`（`language.css` 历史 GBK 注释已修为合法 UTF-8）。
- **边界**：主题来自 AI 分类，只影响词库浏览，不影响 FSRS 队列/今日计划；英语/雅思不显示主题筛选；不重跑 `fill-ja-content.mts --only=all`，避免覆盖已修正内容。

## A43. 新词学习步：两键、10 分钟、1 天毕业（2026-11-26）

- **问题**：新词卡直接显示复习的三档「忘记/模糊/正确」，第一次接触就做难度评分；刚看完释义点“正确”只是工作记忆，会把 FSRS 的初始稳定性和难度带偏，也和新词“还不熟”的直觉不符。英语/日语共用同一个 `LanguageRoom`，所以两边一起改。
- **流程**：`reps=0` 或 `state='new'` 的卡在“显示答案”后只给 **还不熟 / 记住了**；`state='learning'` 的卡仍只给这两键。`1` → `learning`，10 分钟后到期，不再塞回本轮队尾；`3` → 1 天后毕业进入 `review`。复习卡（`state='review'/'relearning'`）保持 **忘记/模糊/正确** 三档。
- **调度**：`server/language-srs.ts` 增 `GRADUATING_INTERVAL_DAYS = 1`；新词/学习卡 `rating=3` 固定 1 天毕业，`rating=1` 固定 10 分钟；learning 状态的 `rating=1` 不累计 lapse、不改 state。复习卡分支保持 FSRS-6 原逻辑。
- **统计**：`LanguageStore.planToday/stats/weekly` 把 `state_before in ('new','learning')` 排除出复习数/正确率；新词第一次评分只计 `todayNew`，10 分钟后的 learning 重看不再算复习。周报的 reviewed/accuracy 也只算真正复习。
- **UI**：`LanguageRoom.rate()` 不再对 `rating=1` 立即 `next.push`；用 `learningDue`（id → dueAt）记录待到期学习卡，完成页显示最早到期时间和“刷新学习卡”。**2.183 起**练习/词汇页每 15 秒查一次 `queue?mode=learning`，把到期卡用 `appendDueLearningCards` 追加到当前游标之后（不打断当前卡；游标之前的卡重学可再追加）。`learningMode` 按 `reps===0 || state=new/learning` 判断，两键布局用 `.lang-rating.is-learning`；今天页用 `plan.learning` 显示待到期数量和最早时间。
- **测试**：`tests/language-srs.test.mts` 新增学习步毕业用例；`tests/language-store.test.mts` 新增“还不熟只算今天新学”、更新正确率用例；`tests/ui/language-room.test.tsx` 新增“新词两键/复习三键”两条；`tests/language-practice.test.mts` 周报先毕业再复习；`tests/language-view.test.mts` 覆盖 `appendDueLearningCards` 的游标去重。
- **边界**：新词/复习入口仍分开（今天页“复习/新词”两张卡），练习页的 `due` 队列仍先到期复习再补新词；`review`/`weak` 模式不自动打断；离开房间/切词表后靠重新取队列或今天页提示；不加设置项，先按 10 分钟 + 1 天跑。

## A44. 番茄钟 / 经期对话工具 / 随记入记忆（2026-11-29）

- **番茄钟**：
  - 数据：`focus_sessions` 补 `cycle_id`、`phase`（work/short_break/long_break）、`round_index`、`pomodoro`（JSON 参数快照），旧库启动时 `pragma table_info` + `alter table` 自动补列；老记录 phase 为空按工作段处理，不迁移。
  - 参数：`FocusStartInput.pomodoro { workSec, shortBreakSec, longBreakSec, rounds }` 夹到工作 1–120 分钟、短休 1–30、长休 5–60、轮数 2–8；默认 25/5/15/4（前端 `focusPrefs` 记住，服务端每个阶段快照一份，自动流转不依赖前端）。
  - 流转：`FocusStore.tick()` 在阶段到点时收尾当前段并创建下一段；工作→短休→工作…，每 `rounds` 轮工作后长休；全自动（用户选的是“全自动循环”）。下一段 `running_since` 取上一段的计划结束时间，5 秒 tick 的延迟不会累积漂移。
  - 安全阀：迟到超过 30 秒（电脑睡眠/关应用）只收尾当前段并停循环，写 `system` 主动消息“检测到离开”，不把缺失时间补成一串番茄；`finish` 对超过计划 5 分钟的段仍按 abandoned。
  - 统计/记忆：今日/本周/连续/按任务/最近记录都只算 `phase is null or phase='work'`；休息段只落库。`focus.completed` 只由工作段发，卡片文本带“番茄钟第 N 轮”。
  - 通知：自动切换只发一条 `system` 主动消息（`第 N 轮完成，休息 X 分钟` / `休息结束，开始第 N 轮`）；用户手动的结束/跳过只走页面提示，避免重复气泡。
  - UI：专注页第三段“番茄钟”，设置工作/短休/长休/轮数；运行中显示“第 2/4 轮 · 工作/短休/长休”、剩余时间、进度、暂停/继续/跳过本段/结束循环/放弃。跳过记 `abandoned`（不计完成、不写记忆）并立刻进入下一段。
  - 边界：不做番茄钟历史轮次的热力图；结束循环后不保留“本轮完成了几段”的汇总卡（事件/统计已在）。
- **经期对话工具**：
  - `ActionKind` 增 `update_cycle`；`normalizeCycle` 只接受 `start|end|add|set`：日期必须是今天或过去、`add` 的结束日不早于开始、开始日不能重复、`end` 只找最近一条未写结束日且开始日不晚于该日的记录、`set` 周期 21–45 天/经期 1–10 天。预览写具体 `YYYY-MM-DD`。
  - 执行：`executeAction` 重新校验记录仍存在/未结束/日期合法，走 `CycleStore.add|update` 并 `persistLegacyPeriodStart()`；`set` 直接写 settings（`periodCycleDays`/`periodLengthDays`）。删除不在工具内，仍去设置。
  - 门槛/隐私：男性或 `periodEnabled=false` 时不提供工具；`ACTION_WORDS` 增加经期/月经/例假/生理期/大姨妈；账本行只写“更新了经期记录”，不回声日期；提示词里的经期摘要仍只有一句。
  - 提示词：能力边界补“可提议记录/修改经期，需确认；不诊断、不推荐药物、不预测安全期；删除去设置”。
- **随记入记忆**：
  - 模块：`server/modules/notes.ts`（namespace `rooms/notes`，`note.captured` 标 `llm`，只读 scope = global/core + global/profile + rooms/notes）。
  - 服务：`server/note-memory.ts` 不用 `memory_events`（模型提炼是异步、不能塞进 2 秒同步 worker），改为保存后进进程内串行队列；`note_memory_log(note_id, version, status, detail)` 按「随记 id + updated_at」记录 captured/empty/failed，卡片 origin 再做一层幂等。
  - 提炼：模型 jsonMode 输出 `{facts:[{text,kind}]}` 最多 2 条；只写“可见且非敏感”的随记，隐藏/敏感不排队；无 Key/演示/预算不足/模型失败回落成原文摘要卡（confidence 0.6），不静默丢；卡片 `sourceRefs=[note:<id>]`、`context` 带来源日期、status=candidate。
  - API/UI：`GET /api/notes/memory/preview` 给条数/跳过/样例，`POST /api/notes/memory/backfill` 排队旧随记（单次 ≤50）；随记房间“整理旧随记”先预览再确认。
  - 记忆卡展示：设置 → 记忆的卡 meta 把 `namespace` 换成房间中文标签（核心/关于你/专注/日程/日历/外语/写作/随记），为后续“全局摘要 + 房间全量 + 房间标签”打基础。
  - 边界：删随记不删已生成的记忆卡；改正文视为新版本会再提炼；隐藏/敏感随记永不入卡；不做 L1 情节写入。
- **验证**：`tests/focus-store.test.mts` 新增 4 条（自动流转/长休/跳过/睡眠停/参数夹取）、`tests/actions.test.mts` 新增 4 条（经期开始/结束/补录/设置/工具门槛/账本脱敏）、`tests/note-memory.test.mts` 6 条（提炼/隐藏敏感/幂等/回退/回填/解析）。`npm test` 303、`test:ui` 85、lint 261 文件、typecheck/build 通过；headless Edge + CDP 实测番茄钟开始→跳过→结束、随记“整理旧随记”预览，0 console error。真实数据：无 Key 的临时目录下随记回落原文卡、`rooms/notes` 候选正常（2.190 起直接生效）。

## A45. 记忆默认直接加入（2026-11-29）

- **政策**：用户明确收件箱里的记忆全部收下、以后新记忆默认加入，不再逐条确认。`MemoryStore.addCard` 把 `candidate` 一律落成 `active`；不再因 `sensitive/private/r18/core` 强制候选。
- **旧数据**：构造 `MemoryStore` 时 `autoApproveCandidates()` 扫 `status='candidate'`，逐条 `insert(card)` 改成 active（同时重写 Markdown 文件），避免下次 `rebuildFromFiles` 退回候选。
- **隐私边界不变**：`search/contextPack/promptLines` 仍排除 sensitive/private/r18；active 只表示“不用确认”，不表示会进普通提示词。房间卡仍按 share/namespace 过滤。
- **UI/测试**：设置 → 记忆说明改为“新记忆默认直接加入”，收件箱只接旧数据/手动待确认；新增 `tests/memory-auto-approve.test.mts` 2 条（写入 candidate→active、旧文件启动迁移），`npm test` 303 → **305**。
- **风险**：模型误记会直接 active；用户可在“已生效”里改/归档/删。若问题多，再加“自动加入”开关或恢复敏感卡候选。

## A46. AI 每日待办 + 房间聊天抽屉（2026-11-29）

- **计划数据**：`plan_goals`（长期目标）、`plan_days`（每天一份 brief）、`plan_items`（每日待办：condition_type/condition_target/status/completion_source/rollover_count/order_index）在 `memory.sqlite`，由 `server/plan-store.ts` 管理。
- **目标**：AI 通过 `create_goal` 确认卡写入（`source=chat`），或设置里手动建；目标卡写 `rooms/plan`。
- **生成**：`POST /api/plan/generate` 由 `server/plan-ai.ts` 调模型（jsonMode，提示词含 active 目标、今天日程/待办、专注/外语进度、用户补充/可用时间），只返回 3–5 条草稿；`POST /api/plan/confirm` 校验/夹取后写库，写 `plan.generated` 事件。无 Key/演示/预算不足直接报错，不伪造。
- **条件**：`focus_minutes` 用当天 `focus_sessions` 工作段分钟；`language_reviews` 用 `languageStore.stats().todayReviewed`；`manual` 只能手动勾选。`GET /api/plan/today` 读取时先 `carryOver`（上一份未完成计划顺延到今天，最多 3 次，超过标 `rolled`），再 `evaluate` 自动完成满足条件的项，写 `plan.completed`。
- **记忆**：`rooms/plan` manifest + worker 三条事件（generated/completed/rolled）确定性摘要；目标写 goal 类卡。聊天提示词加 `planStore.summaryLines()`。
- **UI**：日程房间顶部“今天 / 日历”两个页签；“今天”页展示长期目标、AI 生成草稿（逐条移除/确认）、计划条目与条件进度、手动完成/跳过；生成按钮在无 Key 时显示后端错误。
- **房间聊天**：`ChatDock.tsx` 固定右下角入口（不设门槛），抽屉宽 400px、Esc 收起、窄屏全屏；**不新增页签、不挤压房间布局**。与主聊天共用 `App` 的 `messages`/`startRequest`，所以历史、流式、记忆、工具提议同一条线；`ChatMessage.room` + `roomLabel()` 在两边显示房间 chip；`/api/chat` 带 `room` 时提示词加“当前房间”一句。pending 操作显示“去对话页看看”。
- **边界**：房间聊天内直接渲染 `ActionPanel`（见 A49）；房间记忆摘要见 A47，写作助手见 A48。
- **验证**：`tests/plan.test.mts` 3 条（草稿条件/自动完成/顺延）；`npm test` 305 → **309**；`test:ui` 85、lint 270 文件、typecheck/build 通过；headless Edge + CDP 验证“今天”页手动完成、抽屉发消息/房间 chip、0 console error。

## A47. 房间记忆模型摘要（2026-11-29）

- **服务**：`server/memory-rooms.ts` 按 `rooms/*` 分 group，只收 active+visible+normal 且非 R18；`label` 用 `roomLabel()`；`cards` 全量返回（供展开），摘要缓存到 `config/memory-summaries.json`（`{room:{summary,count,updatedAt}}`）。
- **摘要**：`POST /api/memory/rooms/summarize {room}` 需要真实 Key/非演示/未超预算；送最多 20 条（每条截断 200 字）给模型，jsonMode 输出 `{summary}`，≤160 字；无 Key/演示/预算不足 400。卡片条数或最新 updatedAt 变化 → `stale=true`，只在用户点“刷新摘要”时重算。
- **展示**：设置 → 记忆新增“房间记忆（摘要）”：全局只显示摘要 + 条数 + 标签，可展开看房间全部卡片（可改/归档/删）；“已生效”只留 `global/*`。`ChatDock` 打开时拉一次 `/api/memory`，显示“他记得这间房的 N 条”，展开卡片（全部，可滚动）。
- **隐私**：敏感/私密/R18/隐藏卡不进摘要，也不显示在房间列表。
- **验证**：`tests/memory-rooms.test.mts` 3 条（分组、缓存+stale、无 Key 报错）；`npm test` 309 → **313**、lint 273；API 冒烟 日程 2 条/随记 1 条分组正常。
- **边界**：抽屉内确认行动卡见 A49。

## A48. 写作助手并入房间抽屉（2026-11-29）

- **入口**：写作房间不再有“规划 → AI”侧栏；右下角 `ChatDock` 增加“聊天 / 写作助手”两个模式。写作助手直接渲染原 `WritingAiPanel`，保留评论/修改建议、头脑风暴、最近 6 条追问、场景+节拍+设定上下文，不写正文、不进全局聊天/记忆。
- **上下文桥**：新增 `src/renderer/src/store/writingDock.ts`（useSyncExternalStore）；`WritingWorkspace` 在 projectId/sceneId 变化时 `setWritingDockContext`，卸载时清空；`ChatDock` 读取后传给 `WritingAiPanel`，全局抽屉不必知道写作房间内部状态。
- **UI**：抽屉宽 400px（窄屏全屏）；写作模式下隐藏聊天消息/输入框/记忆块，只留写作面板；`.chat-dock-writing` 约束宽度/min-width，避免原侧栏在窄容器里横向溢出。
- **边界**：写作助手仍是“建议”，不自动改正文。
- **验证**：headless CDP 打开测试作品 → 抽屉切“写作助手” → 渲染“AI 写作搭档”（评论/修改建议、头脑风暴、发送），检查写作检查器已无 AI 页签，0 console error；typecheck/build 通过。

## A49. 抽屉内确认行动卡 + 计划项放进日程（2026-11-29）

- **抽屉确认**：`ChatDock` 在聊天模式直接渲染 `ActionPanel`，只传 `status='proposed'` 的行动；App 仍共用同一份 `actions`/`actionBusy`，回调 `confirmAction`/`cancelAction`/本地 dismiss；删除类仍由 `ActionPanel` 做二次确认。下方保留“在对话页看完整账本”，不再强制跳页。
- **计划项进日程**：`plan_items` 增加 `task_id`（启动时 `pragma table_info` 自动加列）；`PlanStore.getItem/setTaskId`；`POST /api/plan/item/schedule {id}` 在 index 里用 `scheduleStore.create({title,notes,dueAt=当天20:00,durationMin=专注目标或25,priority=2,tags:['plan'],conditionType=计划项专注条件})` 建任务，再回写 taskId；重复调用幂等。`TodayPlanPanel` 未关联时显示“放进日程”，关联后显示“已在日程”。
- **边界**：计划项完成不会反向改任务；任务完成/删除会联动计划项（见 A50）。
- **验证**：`tests/plan.test.mts` 新增 taskId 不被覆盖；`npm test` 312 → **313**、lint 273；API 冒烟任务 dueAt 20:00 + taskId + 幂等；CDP 临时库种 proposed 行动 → 抽屉显示确认卡 → 点击后任务创建、卡片消失、0 console error；计划页两项显示“已在日程”。

## A50. 任务完成条件 + 计划联动（2026-11-29）

- **数据**：`tasks` 新增 `condition_type`（`manual`/`focus_minutes`）、`condition_target`、`condition_focus_title`；启动 `pragma table_info` 自动补列。`ScheduleTask`/`TaskCreateInput`/`TaskUpdateInput` 同步；`conditionFocusTitle` 精确匹配专注任务名，空=任意专注。
- **自动判定**：`FocusStore.todayByTask()` 返回当天已完成工作段按 `task_title` 聚合的秒数（自由专注归“自由专注”）。`ScheduleStore.setFocusReader()` 注入；`snapshot()` 先 `evaluateConditions()`，对 open 且 `condition_type=focus_minutes` 的任务比较秒数 ≥ target×60，满足就 `update({status:'done'})` 并写 `task.completed`。`update` 在手动把未满足的条件任务标 done 时抛错；UI 对这类任务禁用勾选框。
- **计划联动**：`ScheduleStore.setCompletionListener` / `setDeleteListener` 在 index 里接到 `PlanStore.completeByTaskId` / `clearTaskId`；任务完成自动完成关联计划项（`completion_source=auto`），任务删除清空 `plan_items.task_id`。计划项完成不反向改任务，避免循环。
- **AI 工具**：`create_task` 支持 `conditionType/conditionTarget/conditionFocusTitle`，确认卡预览带条件；`complete_task` 对未满足的条件任务会执行失败并返回原因。
- **边界**：只按“今天”的专注统计；不做跨天累计；重开一条已完成的专注任务后，下一次 snapshot 若条件仍满足会再次自动完成（当前行为）。
- **验证**：`tests/task-conditions.test.mts` 2 条（自动完成/手动拒绝、计划完成/删除解绑）+ `tests/actions.test.mts` 1 条工具条件；`npm test` 313 → **316**、lint 274；API 冒烟计划专注 20 分钟→任务/计划 auto done，30 分钟任务 10 分钟 open、30 分钟 done，删除任务清 taskId；CDP 任务卡显示“需专注 30 分钟 · 运动”，编辑表单回填条件。

## A51. 工具门控修复：确认卡不弹（2026-11-29）

- **现象**：AI 说“建三条…确认卡会弹出来”，用户回“好”后直接说“建好了”，没有确认卡；`action_log` 无 create_goal，说明模型没拿到工具，纯自由发挥。
- **根因**：`shouldOfferTools` 只在上一条 AI 含问号/“吗/要不要/需要我”时，才对短肯定句挂工具；上一轮是陈述式提议（“确认卡会弹出来”），所以“好”“行，就这样吧”都不挂工具。
- **修复**：`server/chat-stream.ts` 的 `shouldOfferTools`：
  - 短肯定句在上一轮含“确认卡/我建/我加/帮你建/要建/挂个…”等提议词时挂；
  - 最近 6 条消息含“目标/任务/待办/日程/计划/确认卡”时，短肯定句也挂；
  - `好累/好无聊` 等非肯定答复不挂（`AFFIRM_START` 要求第二个字符是标点/语气词）；
  - 否定（不/别/取消/先不）不挂。
- **提示词**：`persona.ts` 能力边界加“上一轮提了要建/要记，用户回好/行/可以/就这样吧时，必须先调工具生成确认卡；没收到工具结果不能说已建好/已创建/已完成/已记住”。
- **验证**：`tests/tool-gating.test.mts` 新增 1 条（确认卡提议、目标对话、否定/闲聊反例）；`npm test` 316 → **317**、lint 274；未对真实模型发请求。
- **边界**：工具可用不等于模型一定调用；这次修的是“该给工具却没给”的确定性 bug，提示词降低再次谎称的概率。

## A52. 强制确认卡：短肯定句后 required（2026-11-29）

- **复现**：用真实 Key + 临时库、完整聊天历史发“好”，`shouldOfferTools` 返回 true（工具已发），但模型仍只回“我提了…卡出来了吗？”，没有 tool_calls；说明 2.195 只修了“发不发工具”，没修“模型选择只说不做”。
- **修复**：`shouldForceToolCall(text, history)`：用户是短肯定句（好/行/可以/好，加吧），且上一轮 AI 明确在提议（确认卡/我建/再提/提一次/看卡/卡出…）时返回 true；`streamDeepSeek` 的 options 增加 `toolChoice`，此时请求带 `tool_choice:'required'`，强制模型至少调用一个工具。工具仍只生成提议，用户确认后执行。
- **边界**：只对“明确提议后的短肯定句”生效，闲聊“好累”/否定“不行”不强制；若模型仍调错工具，用户可取消卡。
- **实测**：完整历史 + 真实 Key 发“好” → `tool_proposal`（create_goal “英语主线…”），确认卡路径正常。
- **验证**：`tests/tool-gating.test.mts` 新增 1 条（确认卡/再提/看卡 + 闲聊/否定反例）；`npm test` 317 → **318**、lint 274；typecheck/build 通过。

## A53. 文本工具调用兜底（2026-11-29）

- **现象**：2.197 强制 `required` 后，模型把调用写成正文：`<tool_call>{"name":"create_task","arguments":{...}}</tool_call>`，界面直接显示 XML，`action_log` 没有新提议。
- **解析**：`src/shared/toolCallText.ts` 的 `extractTextToolCalls()` 支持：
  - `<tool_call>{"name":"...","arguments":{...}}</tool_call>`；
  - `arguments` 为 JSON 字符串；
  - 非 JSON 外壳 `create_task {...}`；
  - 多个块；
  - 参数别名 `due_date`/`dueDate` → `dueAt`、`note` → `notes`。
- **流式**：`streamDeepSeek` 在强制工具轮带 `bufferContent`，先攒正文、结束后解析成 `onToolCalls`，只把清理后的正文一次性发给界面，避免 XML 直出。非强制轮同样解析；客户端 `stripToolCallMarkup()` 在消息渲染时隐藏旧消息里已存的 XML。
- **验证**：`tests/tool-text.test.mts` 2 条（别名/清理、arguments 字符串/非 JSON/多块）；`npm test` 318 → **320**、lint 276；typecheck/build 通过；未对真实模型发请求。

## A54. 计划按真实容量生成 + 长期目标阶段（2026-11-29）

- **问题**：2.191 的计划条件用 `languageStore.stats().todayReviewed`，它只统计**当前选中词表**；生成提示词也没有“每个词表还剩多少张能复习/能学”，于是模型能写出“复习 30 张 N5”，实际 N5 只有 5 张已学卡。用户明确要求不能再空话。
- **真实容量**：`LanguageStore.planCapacity()` 复用 `plan()` 的同一份预算：按在学单词表返回 `learned/due/newCount/todayReviewed/todayNew/todayDue/todayNewPlanned/reviewRoom/newRoom`；`reviewRoom = min(已学, dailyReview − 今天已复习)`，`newRoom = plan().newWords 分配数`（按权重，不是 `dailyNew` 上限）。`PlanStore` 通过 `PlanFacts` 注入，不直接依赖 LanguageStore。
- **条件**：`plan_items` 新增 `condition_deck`、`stage_id`（启动 `pragma table_info` 补列）；`PlanConditionType` 增加 `language_new`。外语条件必须绑词表，`evaluate()` 按该词表当天 `todayReviewed/todayNew` 判定；旧条目没绑词表才退回跨词表总数。
- **硬校验**：`normalizePlanDraft(input, goals, date, {capacity, stages, availableMinutes})` 对每条任务按真实容量检查：超出 `reviewRoom/newRoom`、没写词表/词表不在学、焦点分钟超过可用时长、标题数字大于容量 → 剔除并返回中文 `warnings`；`generatePlanDraft` 还会用标题里的“N 张/N 分钟”对齐 `conditionTarget`，对不上就删。`savePlan` 确认前用最新容量再跑一次，`dropped>0` 直接报错，不静默保存做不到的计划。
- **依据**：`PlanDraftItem.basis` 由服务端根据容量生成（“N5：已学 5 张，今天到期 0 张，今天最多可复习 5 张”），不采信模型自述；`GET /api/plan/today` 返回 `capacity`，UI 用折叠面板显示“AI 这次能看到的真实情况”。
- **阶段**：`plan_stages(goal_id, seq, title, focus, start_date, end_date, status)`；`currentStageOf()` 取已开始、未结束的最后一个 active 阶段；`advanceStages()` 在每次 `snapshot()` 把过期阶段标 done 并写 `plan.stage` 事件。生成提示词给每个目标写入当前阶段/“还没分阶段”；有阶段但当前没有进行中阶段的目标不排任务；没阶段的目标可让模型一次给出 2–4 个阶段建议，草稿确认时与计划同事务入库，`new:<goalId>` 临时 stageId 映射到真实 id。
- **接口**：`GET /api/plan/today` 响应新增 `stages`、`capacity`、`progress.byDeck/languageNew`；`POST /api/plan/stage/create|update|delete|status`；`/api/plan/confirm` 接受 `stages/availableMinutes` 并做二次校验。
- **记忆**：`rooms/plan` 增加 `plan.stage` 确定性摘要（“目标 X 进入第 N 阶段「标题」”）；聊天提示词 `/api/chat` 注入目标当前阶段 + 各词表真实容量，避免聊天里再编数量。
- **生成参数**：`maxTokens 2000`（含阶段建议的 JSON 会被 1100 截断）；非 JSON 时服务端把前 1200 字写进 `sidecar.log` 便于定位，不含 Key。阶段建议只给“还没有 active 阶段”的目标；全部阶段已结束的目标可以接着建议新阶段，且必须从上一阶段结束日之后开始。
- **验证**：`tests/plan.test.mts` 10 条、`tests/ui/today-plan.test.tsx` 3 条；`npm test` 326、`test:ui` 88、lint 277、typecheck/build 通过；临时复制真实库冒烟：`ja-n5 learned=5 reviewRoom=5 newRoom=2`，30 张被 400 拒绝、5 张可保存并带阶段/词表。**真实模型回归**：生成 4 条 + 9 个阶段，0 warnings（雅思新词 8、N5 新词 2、专注 60 分钟、睡前记录），确认后 stageId 4/4 命中；已有阶段后再生成 `stages=0`。
- **边界**：`reviewRoom` 是“复习往期可复习的已学卡”上限，不等于今天到期数；多条 `focus_minutes` 任务仍共享当天总专注分钟（未拆分归属）。

## A55. 外语按组进入计划 + 草稿阶段可编辑（2026-11-29）

- **分组事实**：外语的新词是“发下来的一批 = 一组”，复习往期按组整组复习；真实库 N5 第 1 组 8 张（已学 1、剩 7）、第 2 组 10 张已学完；雅思第 1 组 10 张已学完、第 2 组 10 张未学。
- **容量**：`PlanLanguageCapacity` 增加 `newGroupNo/newGroupLabel/newGroupTotal/newGroupRemaining` 和 `reviewGroups[{number,label,total,learned,due,todayReviewed}]`。`openNewGroup()` 找“还有 new 卡的最大组号”，`newWordAvailability()` 让 `plan()` 的新词预算只能续这一组；`newRoom = min(按权重分配, 组剩余)`，所以计划不会承诺比今天实际能发的更多。
- **发组**：`planSession('new')` 先续开放组，没有才 `pickFreshCards + assignGroup`；修正了“今天页学的新词不进组、复习往期看不到”的旧问题。
- **条件**：`plan_items.condition_group`（启动补列）。`language_reviews` 必须绑一个 `learned === total` 的整组，`conditionTarget` 必须等于组总张数；组内部分张数、没学完的组会被剔除并写警告。`language_new` 自动带今天这组的组号（展示用，判定仍按词表 todayNew）。`evaluate()` 对复习条目只数该组今天的复习（含由 new 转学的卡）。
- **展示**：提示词、`basis`、容量面板、条目文案都带组名；例如“复习雅思第一组（10 张）”“学第二组的 8 个新词”。复习组最多给 6 个，避免提示词膨胀。
- **草稿阶段可编辑**：`TodayPlanPanel` 的阶段建议改为输入框（标题/重点/起止日）+ 逐条移除；保存前本地校验名称/日期/重叠/开始日，服务端 `normalizePlanDraft` 再校验一次。
- **验证**：`tests/plan.test.mts` 12 条、`tests/ui/today-plan.test.tsx` 4 条；`npm test` 329、`test:ui` 89、lint 277、typecheck/build 通过。真实模型（临时真实库 + Key）生成 4 条 + 9 阶段、0 warnings：雅思第一组复习 10 张（group=1）、雅思第二组新词 8 个（group=2）、专注 30 分钟、睡前记录。
- **边界**：复习只接受已学完的整组；超过 6 个组时只把前 6 组给模型；多专注任务共享当天总分钟仍未拆。

## A56. 新词一组不拆：按整组背（2026-11-29）

- **问题**：2.200 已把“组”给模型，但 `plan()` 仍按词表权重把 `dailyNew` 拆成 8+2，`planSession` 按 segment.count 只取组内一部分，`language_new` 只要求 `target ≤ newRoom`；于是计划仍写“学第二组的 8 个/第一组的 2 个”。用户明确：一组不能中途暂停，要背就背整组。
- **计划**：`plan()` 新词改为“先整组续完所有还没学完的组（跨词表），再用剩余预算开整组新组（每组 = dailyNew 张）”；删掉按权重拆组的 `allocateByWeight`。`newRoom = newGroupRemaining`（整组还剩多少），`newGroupTotal` 为组总张数。
- **会话**：`planSession('new')` 按整组取卡；`planNewCards` 续开放组或开一组，不再按 segment 内的部分张数发。`queue('due'|'extra')` 同样改为“有开放组就整组续完，没有才开整组新组”，避免从练习页点“背新词”时又拆组。
- **条件**：`language_new` 的 `conditionTarget` 必须等于整组剩余新词数；小于/大于都剔除并写“一组不能拆”。计划里要背两组/三组，就写多条整组任务（不同组/不同词表）。`basis`/标题统一“背<第X组>（N 个）”。
- **真实数据**：N5 第一组共 8、剩 7；雅思第二组共 10、剩 10；语言计划“新词 17 个（雅思 10、N5 7）”。
- **真实模型**：5 条、0 warnings——背雅思第二组 10、复习雅思第一组 10、背 N5 第一组 7、复习 N5 第二组 10、睡前记录。
- **验证**：`npm test` 329、`test:ui` 89、lint 277、typecheck/build 通过；language-store 的今日计划测试改为整组续组（16 张两组），plan 测试新增“组内部分被剔除”。
- **边界**：`dailyNew` 现在表示开新组的大小/剩余预算；已有没学完的组必须整组续完，可能超过每日上限；一次计划最多 6 条。

## A57. 阶段持久化：不会被次日安排覆盖（2026-11-29）

- **保证**：
  - `savePlan` 只在事务里 `delete from plan_items where date = ?` 后写当天条目，**从不 update/delete `plan_stages`**。
  - `saveStages` 只对“没有 active 阶段”的目标插入 `draft.stages`；已有 active 阶段的目标，模型再给建议也直接跳过（`normalizeStageDrafts` 先返回“已经有阶段，这次建议已忽略”的警告）。
  - `advanceStages` 只把过了结束日的 active 阶段标 `done`，不删除；`GET /api/plan/today` 返回全量 `stages`（含 done），目标卡“阶段”列表一直可见，可继续改标题/重点/起止日、标完成、删除。
- **修复**：`saveStages` 原用“有没有任何阶段”判断，导致阶段全结束后 `normalizeStageDrafts` 接受新阶段、保存时却被跳过；改成只看 **active**，与 `normalizeStageDrafts` 一致。现在旧 done 阶段保留，新阶段接上，条目 `stageId` 指向新阶段。
- **验证**：`tests/plan.test.mts` 13 条，其中“已确认阶段不会被次日重新安排覆盖，仍能显示和编辑”覆盖：次日带覆盖建议生成 → 被忽略 → 保存后阶段 id/标题不变 → 改标题快照可见 → 过期后仍显示并可编辑；“阶段到期后接新阶段并保存”覆盖旧 done + 新 active 两条并回填 stageId。`npm test` 330、`test:ui` 89、lint 277。
- **边界**：阶段不会自动删除；同一目标最多 6 个、日期不重叠；草稿里只能改/移除建议，新增阶段在目标卡“阶段”里做。

## A58. 阶段编辑器“AI 直接分”（2026-11-29）

- **入口**：目标卡“阶段”展开后，目标还没有阶段时显示“AI 直接分”；点击调用 `POST /api/plan/goal/stages/generate {goalId}`。
- **生成**：`server/plan-ai.ts` 的 `generateStageDraft(goal, existing, deps)` 走同一套 Key/演示/预算门槛，提示词要求 2–4 个阶段、从今天开始、日期不重叠、不超过今天+365、只写阶段重点；返回 `PlanStageDraft { goalId, stages, warnings }`，**不写库**。`normalizeStageDrafts` 会丢掉非法/重叠/过早的阶段，少于 2 个直接报错。
- **确认**：`POST /api/plan/goal/stages/confirm {goalId, stages}` → `PlanStore.addStages` 再跑一次 `normalizeStageDrafts`，已有 active 阶段会拒绝覆盖，最多 6 个；事务内插入并写 `plan.stage` 事件。UI 草稿可改标题/重点/起止日、移除，保存前本地 `stageRowsError` 校验。
- **不碰其他数据**：只写 `plan_stages`，不改 `plan_items`、外语词卡/复习/FSRS 或已完成计划。
- **真实模型**（临时真实库 + Key）：对“一个月内把未命名小说推进到告白”生成 3 个阶段、0 warnings；确认后入库，原有其他目标的阶段未动。
- **验证**：`tests/plan.test.mts` 新增“AI 直接分阶段：只出草稿，确认后写入，已有阶段不覆盖”；`tests/ui/today-plan.test.tsx` 新增“没有阶段的目标可以用 AI 直接分，改完再保存”；`npm test` 331、`test:ui` 91、lint 277、typecheck/build 通过。

## A59. 重新安排保留已完成 + 今日归档（2026-11-30）

- **问题**：`savePlan` 原来 `delete from plan_items where date = ?`，确认新计划会删掉当天所有条目，包括已完成/跳过/顺延回池的；用户从昨天顺延、今天已完成的“睡前记录”会在点“重新安排今天→保存”后消失。
- **修复**：`savePlan` 只删 `status='open'` 的条目；`done/skipped/rolled` 保留在当天 `plan_items`，作为归档数据。`carryOver` 仍只搬 open，已完成的不会被第二天再搬一次。
- **UI**：`TodayPlanPanel` 把 `open` 放前面，`done/skipped/rolled` 归到“已完成 / 已归档（N）”段；没有未完成时提示“今天没有未完成的待办；以下是已完成 / 已归档”，归档仍显示。
- **明确行为**：点“重新安排今天”只生成草稿，不动现有计划；点“保存这份计划”才替换**未完成**项。已完成任务不消失、不重做、不影响外语/专注/FSRS。
- **验证**：`tests/plan.test.mts` 新增“重新安排只替换未完成；已完成留在当天归档”；`tests/ui/today-plan.test.tsx` 新增“已完成的任务在‘已归档’段显示”；`npm test` 332、`test:ui` 92、lint 277、typecheck/build 通过。

## A60. 最近完成归档（2026-11-30）

- **数据**：`PlanToday.archive` 由 `PlanStore.archive(date, days=7)` 生成——`date < 今天`、过去 7 天、`status in ('done','skipped','rolled')`，按日期/完成时间倒序，最多 50 条；只读，不移动、不删除。
- **保留**：昨天完成的条目一直在 `plan_items`（带 `date`），`carryOver` 只搬 `open`，所以不会被重做；2.208 起当天归档也保留，2.209 起跨天最近完成在页面可见。
- **UI**：今日计划页底部折叠“最近完成 / 已归档（过去 7 天）”，显示日期、标题、条件、完成/跳过/回池、完成来源；没有今天计划时默认展开。
- **边界**：超过 7 天的历史仍在库中但不在此列表；没有分页/全量历史页。
- **验证**：`tests/plan.test.mts` 新增“昨天已完成的计划保留在最近归档，不显示今天的未完成”；`tests/ui/today-plan.test.tsx` 新增“昨天已完成的计划在‘最近完成’归档里，带日期”；`npm test` 333、`test:ui` 93。

## A61. 写作右栏页签被压扁的修复（2026-11-30）

- **现象**：写作右栏“作品/设定/情节/大纲/阅读/笔记”中，选中“大纲”时 active 背景高出页签、顶到面板上沿。
- **根因**：`.writing-inspector` 是 flex column，`.writing-inspector-tabs` 默认可收缩；`overflow-x:auto` 让自动最小高度变 0。大纲正文很长时页签栏被压到 16.67px，而按钮高 27px，背景溢出。
- **修复**：`.writing-inspector-tabs { flex: 0 0 auto; }`，页签栏保持自然高度（35px），正文在 `.writing-inspector-body` 内滚动。
- **验证**：浏览器 computed geometry 修复前 parent h=16.67/button h=27，修复后 parent h=35、button y=184（在栏内）；安装 CSS 为 `.writing-inspector-tabs{flex:none;...}`。无单测（happy-dom 不做布局）。

## A62. 新词待办的组名按“当时那一组”（2026-11-30）

- **现象**：今日计划标题“背第一组（7 个）”，条件行却是“日语 N5 第三组 新词 ≥ 7 个”（P0 验收发现）。
- **根因**：`TodayPlanPanel.groupLabelFor()` 渲染 `language_new` 时直接用 `deck.newGroupLabel`（当前新组），忽略待办自己存的 `condition_group`；用户背完第一组、词表推进到第三组后，旧待办被改名。
- **修复**：`language_new` 先按 `condition_group` 在该词表 `reviewGroups` 找同号组名，找不到用渲染层 `groupNumberLabel()`（1→第一组，与服务端 `languageGroupLabel` 一致）兜底；`condition_group` 为空才退回 `newGroupLabel`。`completionHint` 复用同一个组名，所以“怎么完成”也指对组。
- **边界**：服务端/数据不变（`condition_group` 本来就是当时组号）；组名映射在渲染层保留一份（不能 import server），由 UI 测试保护。

## A63. 计划页 P1 收尾：跨天历史 / 接着分 / 归档折叠（2026-11-30）

- **跨天历史**：`PlanStore.history(from, to)` 直接查 `plan_items`（含 open），`order by date desc, order_index`，`limit 500`；路由 `GET /api/plan/history` 只做参数校验（`YYYY-MM-DD`、`from ≤ to`、`to ≤ 今天`、≤180 天）。只读，不触发 `carryOver`/自动完成，不改任何状态。
- **UI**：今日计划页在“最近完成 / 已归档（过去 7 天）”下方加第二个 `<details>`“查更早的计划记录”，默认 30 天范围；查询结果复用 `.plan-history-list` 样式，状态显示 未完成/已完成/已跳过/已回池。
- **接着分**：阶段编辑器原先按“有没有阶段”决定显示“AI 直接分”，改成“有没有 active 阶段”；有 done 阶段时同时显示提示“已有阶段都结束了。可以从 X 之后接着让 AI 分下一批”。`generateStageDraft` 用 `floor = max(今天, 最后结束日+1)` 作提示词与 `normalizeStageDrafts` 的下界，避免模型给重叠/过去的日期；写库仍只走 `addStages`（有 active 阶段会拒绝）。
- **归档折叠**：当天归档段头变成可点击的“已完成 / 已归档（N）· 收起/展开”，`archivedOpen` 默认 true；收起只影响渲染，数据不动。
- **验证**：`tests/plan.test.mts` 新增“跨天历史”“阶段都结束后接着分”；`tests/ui/today-plan.test.tsx` +3（接着分按钮、归档收起/展开、更早历史）。

## A64. 作品随记（写作 notes 页签，2026-11-30）

- **数据**：`writing_notes(id, project_id, text, tags, created_at, updated_at)` 在 `memory.sqlite`；`create table if not exists` 随 `WritingStore` 迁移创建；删作品时按 `project_id` 一起清（`deleteProject` 补了一行）。
- **接口**：`GET /api/writing/notes?projectId=`、`POST /api/writing/note/{create,update,delete}`，返回最新 `{ notes, serverNow }`；按 `project_id` 隔离，空文本 400。
- **UI**：`WritingNotesPanel` 放在右栏“笔记”页签（替换占位）：上方 textarea + 标签 + “记一条”，下方列表支持编辑/删除（`useWritingConfirm` 确认）、显示标签与日期；不写正文、不进导出。
- **边界**：不和全局“随记”房间混，也不自动进记忆；AI 侧栏目前不读这些随记。

## A65. 专注待办按归属判定（2026-11-30）

- **背景**：`plan_items.condition_type='focus_minutes'` 原来用“当天总专注分钟”判定，所有专注待办共享同一段时长，两条会互相借分钟。
- **数据**：`focus_sessions.plan_item_id text`（`FocusStore` 建表 + `ensureColumn` 迁移，旧库自动补）；`FocusSession.planItemId`、`FocusStartInput.planItemId`。
- **归属**：`FocusStore.todayAttribution()` 按 `completed` + 今天 + `phase is null or 'work'` 聚合，返回 `{ byPlanItem, byTaskId }`；同一段只记一次——有 `plan_item_id` 归 item，否则有 `task_id` 归 task。`index.mts` 把这两张表塞进 `PlanFacts`，`PlanStore` 用 `attributedFocusMinutes(item) = byPlanItem[item.id] + byTaskId[item.taskId]`（秒→分钟）判定。
- **接口**：`POST /api/focus/start` 接受 `planItemId`，校验今天、open、`focus_minutes`；待办有 `task_id` 且没传 `taskId` 时自动绑定该任务；标题优先任务标题、其次待办标题。
- **展示**：`PlanToday.progress.byItem[planItemId]`；计划页显示“归属/目标”；专注页下拉框新增“今日专注待办”分组；结束时提示“这一段记在「标题」里了”。
- **边界**：没归属的会话（自由专注、只绑常用任务标签、旧数据）只进总专注/统计，不勾任何待办；把待办放进日程后，专注只绑任务（不带 planItemId）也能通过 `byTaskId` 计入。

## A66. 专注绑手动待办 / 词汇页瘦身 / 日程时长跟随（2026-12-03）

- **词汇页**：`LanguageRoom` 的 vocab 分支删掉“今天的三件事”和统计条（与“今天”页重复）；练习页只保留计划条、复习往期、词卡。`stats` 仍用于“这一组完成”文案。
- **专注绑定**：`/api/focus/start` 的 `planItemId` 从只收 `focus_minutes` 扩到 `focus_minutes | manual`；`FocusRoom` 的“今日待办”同时列这两类（外语类仍不收）。手动待办结束后弹 `suggestPlanItem` 完成建议 → `completePlanItem`；专注类仍由 `progress.byItem` 自动判定。
- **遗留绑定**：绑定持久化在 `persona.focusPrefs`，选项不存在（昨天/已完成/已删）时自动清空，避免“开始专注”报“待办不存在”。
- **日程时长**：`ScheduleRoom` 的 `updateForm` 在 `conditionType=focus_minutes` 时把 `durationMin` 同步成 `conditionTarget`，输入框禁用；编辑已有任务时也按目标回填。
- **计划去重**：`savePlan` 先取当天 `status='done'` 的标题集合，新条目同名则丢弃；全部同名时抛“已经完成过了”，不清空当天未完成。

## A67. 外语今天侧栏 / 专注待办分组 / 手动待办直勾（2026-12-03）

- **今天侧栏**：`TodayPanel` 的 `aside.lang-plan-side` 改成“今天进度”：`plan.today.reviewed / (reviewed + review.total)` 与 `today.newWords / (newWords + newWords.total)` 两条 `.lang-plan-bar`，下面“还剩 N”；`plan.today.streakDays`、`accuracy` 两项；`workingDecks = plan.decks.filter(due>0 || new>0).slice(0,2)` 才列分表。
- **专注分组**：`FocusRoom` 拆成 `focusPlanItems`（`focus_minutes`）和 `manualPlanItems`（`manual`）两组，专注组排在前面；一条待办按自己的条件只进一组。绑定校验同时认这两组。
- **直勾**：`finish()` 里若 `planItemId` 指向的 open 手动待办且 `elapsedSec >= 60`，直接 `completePlanItem` + 刷新 `plan-today` 并清空绑定；不满足 60 秒只提示“记在…里了”。
- **边界**：外语类待办仍不能绑专注；专注类待办结束仍由 `progress.byItem` 自动判定，不走直勾。

## A68. 今天进度条（2026-12-03）

- **类名**：`.lang-progress-head/-summary/-grid/-row/-label/-value/-track/-hint`、`.lang-deck-pill`。**不要**复用 `.lang-plan-bar`（词汇页顶部“今天 · 复习 …”条在用，2.215 踩过覆盖）。
- **结构**：`TodayPanel` 的 `aside.lang-plan-side` = 标题行 + `.lang-progress-grid`（两栏，每栏 label/value/track/hint 四列）+ 分表胶囊。
- **宽度**：`>900px` 两栏、`≤900px` 单栏、`≤760px` 条占一整行。

## A69. 不猜用户当前状态（2026-12-04）

- **三处约束**：`persona.ts` 能力边界（用户在哪/在做什么/和谁/心情都不知道；日程只说明安排；猜错直接承认）；`chat-stream.ts` 每轮 system 提醒（禁止“你已经/你在/人已经在/在路上/在教室”等事实句；“你说呢/猜/？”不是答案）；`calendar-store.contextLine()` 的日程背景句尾加“只是安排，不代表用户已经去了或在现场”。
- **理由**：日程 + 当前时间会让模型推出“用户正在上课”，但这只是安排，不是事实；把猜测说成事实会让用户觉得被冒犯、且误导。
- **边界**：模型仍可能从时间推断“还能不能赶上后半节”这类问句；这类是提议/提问，不是断言，允许；被指出后必须承认，不补编。

## A70. 每轮时间注入（2026-12-04）

- `persona.ts`：`timeParts(now)` 统一算日期/时刻/时区/时段；`currentTimeLine()` 导出，返回“现在是 …（时区），…。”；`timeBlock()` 用它拼 `【当前时间】`（每轮新建，不缓存）。
- `chat-stream.ts`：每轮在历史之后、用户消息之前插一条 system「【本轮提醒】${currentTimeLine()} …」，明确“可以结合时间和课表推测，但要说是推测或直接问，不能当事实”。
- 原因：模型对“时间”的注意力集中在本轮附近的 system 消息；只放在长 system prompt 开头时，容易答“猜不到/不知道”。

## A71. 雅思写作素材库（2026-12-07）

- **放哪**：不新增一级页签，放在「外语 → 雅思 → 写作」的第三个模式「素材」（和「真题 / AI 练习」并列）。三份讲义都是写的时候要用的东西，离草稿最近；观点是提纲、功能句是长句，硬塞进 FSRS 会把每日队列撑爆；Phrasebank 是论文句式，和雅思议论文功能句不是一套，不混。
- **数据**：`data/ielts-writing/corpus.json`，由 `scripts/import-ielts-writing-corpus.py` 从三份 docx 一次性解析（需 Python + python-docx；源文件也放 `data/ielts-writing/source/`）。结构：`topics[].blocks[]` = `{kind:'heading'|'point', level:1–4, text}`；`words[]` = `{id, categoryId, category, categoryZh, en, zh}`；`patterns[]` = `{id, fnZh, fn, pattern, usage, example, note?}`。当前 7 话题 / 332 条观点要点、13 类 / 202 条话题词、36 组 / 154 条功能句。整目录 gitignore、不进安装包；自动备份把 `ielts-writing/` 当状态目录（`server/backup.ts` 的 `STATE_DIRS`）。
- **服务端**：`server/ielts-writing-corpus.ts` 按 mtime/size 缓存 corpus，zod 校验（坏文件降级 `available:false`，不崩）；`GET /api/ielts/writing/corpus` 返回 `{available, corpus, progress}`；`POST /api/ielts/writing/corpus/progress` 只收 corpus 里存在的 id、去重、最多 5000，写 `progress.json`（`writeJsonAtomic`），未传字段保持。全程不调模型、不计用量。
- **前端**：`IeltsCorpusPanel` 三个子页——观点（话题栏 + `<details>` 提纲，可复制本节/插入提纲）、话题词（分类 chips、遮中文自测、收藏/掌握、复制/插入）、功能句（按功能分组、复制句式/插入例句）；顶部跨三类搜索；「今天 10 分钟」按本地日期 + 收藏/掌握状态确定性抽 1 话题 + 8 词 + 1 句，可换一组。`onInsert` 由 `IeltsWritingPanel` 接管：有当前真题草稿时记 `pendingInsert` → 切回真题 → `useEffect` 写进 textarea 并把光标放到插入末尾；没有真题时退化为复制并提示。`insertFromCorpus` 是唯一写草稿入口，不绕过 700ms 自动保存。
- **边界**：话题词暂不进 FSRS/每日计划（用户 2026-12-07 明确「先不进」）；素材页不生成观点、不调 AI 批改；讲义的版权归用户/课程，只在本机；没有「今天 10 分钟」完成状态与连续天数。
- **验证**：`tests/ielts-writing-corpus.test.mts` 4 条（缺失/坏结构/进度过滤/未导入拒绝）+ HTTP 集成（corpus/进度/400）+ `tests/ui/ielts-corpus.test.tsx` 2 条（加载/遮中文/收藏/搜索插入）；headless Edge 实测观点、话题词、遮中文、功能句、搜索、900px 单栏；`npm test` 345、`test:ui` 101、lint 284 文件、typecheck/build 通过。

## A72. 带时长的待办进专注（2026-12-07）

- **规则**：`normalizePlanDraft` 遇到 `manual` 条目的标题或备注里有“40 分钟 / 1 小时 / 半小时”，自动改成 `focus_minutes`，target 取该时长（5–240 夹取）；`manual` 只留给没有时长的动作。
- **生成提示**：`server/plan-ai.ts` 同步要求模型对带时长的待办直接给 `focus_minutes`，不要用 manual。
- **完成判定**：仍然走 `focus_minutes` 的归属分钟数；`tests/task-conditions.test.mts` 已保证未满足时不能手动勾选。
- **验证**：`tests/plan.test.mts` 新增 1 条（40 分钟 / 1 小时转专注、无时长保持 manual）；`npm run typecheck` 通过，`plan + task-conditions` 23 条通过。

---

# 第二部分：早期规划与未落地设计

> 以下为完整 app 的目标设计。技术选型除 React + TypeScript、Markdown + SQLite、DeepSeek、Tauri 2 外**均未锁定**；SQLite 驱动（原生 / WASM / `node:sqlite`）、UI 库、校验库等在搭 P1 骨架时先做最小验证再定。目录与模块名只是目标结构。

## 5. 数据层

### 5.1 双存储原则

- **Markdown**：长期记忆的真相源（人可读、可改、可迁移）。
- **SQLite**：结构化数据（任务、计时、单词卡、行动账本、用量）与检索索引。
- **不把 Markdown 内容只存 SQLite**；否则用户无法直接查看/编辑，违背产品原则。

### 5.2 SQLite 表（核心）

```sql
-- 设置/人格
settings(key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
personas(id TEXT PRIMARY KEY, ai_name TEXT NOT NULL, ai_nickname TEXT,
         user_name TEXT, user_nickname TEXT, address_preference TEXT,
         relationship TEXT DEFAULT 'couple', age_range TEXT,
         profile_json TEXT, created_at TEXT, updated_at TEXT);
persona_patches(id TEXT PRIMARY KEY, base_version TEXT, instruction TEXT,
                diff_json TEXT NOT NULL, examples_json TEXT, status TEXT,
                created_at TEXT, applied_at TEXT, reverted_at TEXT);

-- 对话
conversations(id TEXT PRIMARY KEY, room TEXT NOT NULL, title TEXT,
              created_at TEXT, updated_at TEXT);
messages(id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, role TEXT NOT NULL,
         content TEXT NOT NULL, reasoning TEXT, tool_calls_json TEXT,
         tokens_in INTEGER, tokens_out INTEGER, model TEXT, created_at TEXT);

-- 记忆索引（Markdown 为真相源）
memories(id TEXT PRIMARY KEY, layer TEXT NOT NULL, kind TEXT NOT NULL,
         text TEXT NOT NULL, tags TEXT, sensitivity TEXT DEFAULT 'normal',
         confidence REAL DEFAULT 0.8, source TEXT, source_ref TEXT,
         file_path TEXT, file_hash TEXT, pinned INTEGER DEFAULT 0,
         created_at TEXT, updated_at TEXT, last_used_at TEXT, archived INTEGER DEFAULT 0);

-- 事件/今日简报
events(id TEXT PRIMARY KEY, kind TEXT NOT NULL, room TEXT, payload_json TEXT,
       importance INTEGER DEFAULT 1, occurred_at TEXT, created_at TEXT);
daily_briefs(date TEXT PRIMARY KEY, summary TEXT, payload_json TEXT, created_at TEXT);

-- 日程
tasks(id TEXT PRIMARY KEY, title TEXT NOT NULL, notes TEXT, due_at TEXT,
      duration_min INTEGER, priority INTEGER, tags TEXT, status TEXT,
      recurrence_json TEXT, condition_json TEXT, source TEXT,
      created_at TEXT, updated_at TEXT, completed_at TEXT);
reminders(id TEXT PRIMARY KEY, task_id TEXT, fire_at TEXT, status TEXT,
          snooze_until TEXT, created_at TEXT);
task_events(id TEXT PRIMARY KEY, task_id TEXT, kind TEXT, payload_json TEXT, created_at TEXT);

-- 专注
focus_sessions(id TEXT PRIMARY KEY, kind TEXT, planned_sec INTEGER, elapsed_sec INTEGER,
               started_at TEXT, ended_at TEXT, status TEXT, task_id TEXT,
               interruptions INTEGER DEFAULT 0, note TEXT);

-- 外语
language_goals(id TEXT PRIMARY KEY, language TEXT, goals_json TEXT, level TEXT,
               daily_new INTEGER, daily_review INTEGER, created_at TEXT, updated_at TEXT);
word_packs(id TEXT PRIMARY KEY, name TEXT, language TEXT, source TEXT, license TEXT,
           entry_count INTEGER, builtin INTEGER DEFAULT 0);
words(id TEXT PRIMARY KEY, language TEXT, lemma TEXT, phonetic TEXT, pos TEXT,
      meaning_zh TEXT, example TEXT, example_zh TEXT, tags TEXT,
      pack_id TEXT, created_at TEXT);
cards(id TEXT PRIMARY KEY, word_id TEXT NOT NULL, due_at TEXT, stability REAL,
      difficulty REAL, reps INTEGER, lapses INTEGER, state TEXT,
      last_review_at TEXT, created_at TEXT);
reviews(id TEXT PRIMARY KEY, card_id TEXT, rating INTEGER, reviewed_at TEXT,
        elapsed_ms INTEGER, scheduled_days REAL);

-- 心理
counseling_sessions(id TEXT PRIMARY KEY, started_at TEXT, ended_at TEXT,
                    mode TEXT, summary TEXT, private INTEGER DEFAULT 1);
mood_logs(id TEXT PRIMARY KEY, score INTEGER, tags TEXT, note TEXT, created_at TEXT);
safety_plans(id TEXT PRIMARY KEY, content_json TEXT, updated_at TEXT);

-- 技能
skill_plans(id TEXT PRIMARY KEY, topic TEXT, goal TEXT, level TEXT,
            plan_json TEXT, created_at TEXT, updated_at TEXT);
practice_logs(id TEXT PRIMARY KEY, plan_id TEXT, kind TEXT, minutes INTEGER,
              note TEXT, created_at TEXT);

-- 游戏
game_sessions(id TEXT PRIMARY KEY, game TEXT, state_json TEXT,
              created_at TEXT, updated_at TEXT, finished INTEGER DEFAULT 0);

-- 行动账本/用量/迁移
action_log(id TEXT PRIMARY KEY, tool TEXT, args_json TEXT, result_json TEXT,
           risk TEXT, confirmed INTEGER, ok INTEGER, error TEXT, created_at TEXT);
usage_log(id TEXT PRIMARY KEY, kind TEXT, model TEXT, tokens_in INTEGER,
          tokens_out INTEGER, cost_usd REAL, room TEXT, created_at TEXT);
schema_migrations(version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT);

-- L1 情节记忆（schema v2）
memory_episodes(id TEXT PRIMARY KEY, namespace TEXT, room TEXT, title TEXT,
                summary TEXT, started_at TEXT, ended_at TEXT,
                source_refs TEXT, tags TEXT, sensitivity TEXT, status TEXT,
                created_at TEXT, updated_at TEXT);
```

### 5.3 Markdown 结构

```text
memory/
  core/
    relationship.md      # 关系、称呼、边界、纪念日、承诺
    persona-notes.md     # 用户对人设的补充（可选）
  profile.md             # 用户事实
  preferences.md         # 喜好/雷区/习惯
  people.md              # 用户身边的人
  events/
    2026-10.md           # 按月事件/情节摘要
  skills.md              # 学习进度摘要
  counseling/
    2026-10.md           # 咨询摘要（可加锁）
  inbox/                 # 待审阅的新记忆（可选）
```

每条记忆在 Markdown 中用固定格式，便于解析：

```markdown
- [2026-10-26] [core] 用户希望被称呼为“测试用户”。来源：首次设定。置信度：高。
- [2026-10-26] [preference] 用户喜欢晚上写代码，上午容易分心。来源：对话。置信度：中。
```

### 5.4 索引同步

- 写记忆：先写/更新 Markdown → 计算文件 hash → 更新 SQLite 索引。
- 启动/文件监听：扫描 `memory/**/*.md`，对比 `file_hash`；变化则重建该文件索引。
- 冲突：以 Markdown 为准；SQLite 只读重建。
- 删除：删除 Markdown 条目 → 删除索引 → 记录 `action_log`（不含内容或按用户选择）。
- 大文件：按条目拆分，单条不超过 2k 字符；摘要保留。

---

## 6. 记忆架构

### 6.1 分层

| 层 | 内容 | 衰减 | 用户可改 | 备注 |
|---|---|---|---|---|
| core | 关系、称呼、边界、纪念日、承诺 | 否 | 是 | AI 默认不删；用户可删 |
| episodic | 按月/事件的故事摘要 | 可压缩 | 是 | 原文归档可回溯 |
| semantic | 事实、偏好、习惯、雷区 | 可降权 | 是 | 新信息覆盖旧信息 |
| sensitive | 心理/健康/家庭/亲密 | 不主动提 | 是 | 可加锁；默认不进普通检索 |

### 6.2 写入管线

```text
对话/事件
  → 候选提取（LLM，结构化 JSON）
  → 分类（core/episodic/semantic/sensitive）
  → 去重/合并（相似度 + 实体 + 时间）
  → 敏感检测（关键词 + LLM）
  → 置信度/来源
  → 写入 Markdown + 索引
  → 进入记忆收件箱（默认未确认）
```

- 触发：每 5–10 轮批处理一次；会话结束；重要事件（任务完成/咨询结束）。
- 输出 schema：`{layer, kind, text, tags, sensitivity, confidence, source}`。
- 失败：不阻塞聊天；进入重试队列；UI 提示“有记忆待整理”。
- 用户说“记住 X”：立即写入，进收件箱。
- 用户说“忘掉 X”：确认范围 → 删除；不偷偷保留。

### 6.3 检索

- 查询构造：当前房间 + 用户消息 + 今日简报 + 最近话题。
- 召回信号：FTS5 关键词、标签、实体、时间衰减、重要性、置顶。
- 排序：`score = 关键词相关 + 0.3*重要性 + 0.2*新近度 - 敏感惩罚`。
- 取 top-k（默认 6–10 条），每条截断；总预算 1–3k tokens。
- 敏感记忆：默认不检索；咨询房间内且有解锁才检索。
- 引用：回复中可带“你上次说……”，不伪造来源。

### 6.4 矛盾/更新

- 新事实与旧事实冲突：保留新事实，旧事实标 `superseded_by`，降权/归档。
- 用户纠正：立即覆盖，记录来源。
- AI 推断 vs 用户明说：用户明说优先；推断降为“待确认”。

### 6.5 压缩/整理

- 每周：把本周事件压成摘要；合并重复偏好；清理低价值碎片。
- 每月：把月摘要折叠成季度/年度摘要（可选）。
- 压缩前后备份；可回滚。

### 6.6 “不会忘记”的语义

- 核心记忆不因时间/压缩自动消失。
- 用户删除是唯一例外；删除需确认。
- 模型换版本/换提示不丢记忆；记忆在文件里。
- 不保证“每句话都记得”；只保证“重要的事不被静默丢弃”。

---

## 7. Agent 编排

### 7.1 回合流程

```text
用户输入
  → 载入房间配置/人格/用户模型/今日简报
  → 检索记忆
  → 组装 prompt（预算内）
  → 调用 DeepSeek（流式）
  → 文本？→ 显示 → 结束
  → 工具调用？→ 校验 → 确认（如需要）→ 执行 → 写账本 → 结果回传 → 继续
  → 达到最大步数/超时 → 停止并解释
```

### 7.2 Prompt 组装顺序（稳定前缀优先，便于缓存）

1. **系统宪法**：身份、诚实、能力边界、安全、内容政策（稳定）。
2. **人格**：`persona.md` + 生效的 persona patch（core_persona；含名字/昵称、称呼偏好、关系、情绪/反表演规则；不可被房间/游戏覆盖）。
3. **关系**：`relationship.md`（较稳定）。
4. **用户模型摘要**：1–2k（半稳定）。
5. **房间规则**：当前房间的目标/语气/工具（稳定）。
6. **今日简报/事件**：动态。
7. **检索记忆**：动态。
8. **最近对话**：动态。
9. **工具清单**：稳定（按房间）。
10. **时间/地区/系统状态**：动态。

> 稳定内容放前面，DeepSeek 的自动缓存更容易命中。
> 人设分两层：`core_persona`（不可被房间/游戏覆盖）+ `role_layer`（游戏/NPC/语言练习，可切换）。

### 7.3 Token 预算（每轮目标 8–12k）

| 部分 | 预算 |
|---|---:|
| 系统宪法 + 能力卡 | 1.5–2k |
| 人格 + 关系 | 1–1.5k |
| 用户模型 | 0.5–1k |
| 房间规则 | 0.3–0.5k |
| 今日简报/事件 | 0.3–0.8k |
| 检索记忆 | 1–3k |
| 最近对话 | 2–4k |
| 工具结果 | 0.5–2k |
| 时间/状态 | <0.2k |

- 超预算：先裁最近对话（保留最近 6–10 轮），再裁检索记忆，再压缩今日简报。
- 绝不把完整历史/完整文件塞进 prompt。

### 7.4 压缩

- 触发：会话超过 N 轮或 token 阈值。
- 做法：保留最近 6–10 轮原文；更早的压成“情节摘要”，写入 `events/`；原文归档。
- 摘要保留：决定、承诺、情绪转折、未完成事项、称呼/边界变化。
- 摘要不替代原文；可回溯。

### 7.5 思考模式策略（关键）

DeepSeek 官方要求：请求带 `tools` 时，`reasoning_content` 必须完整回传，否则 400（[Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode)）。

策略：

- **聊天默认关**：日常聊天 + 各模块内置聊天默认 `thinking: disabled`；只有用户在输入框手动打开“深度思考”时才 `enabled`（更慢/更贵）。
- **纯聊天/咨询/规划（无 tools，用户手动开）**：可开 `thinking: enabled` + `reasoning_effort: low/high`；不把 `reasoning_content` 回传（无 tools 时会被忽略）。
- **工具回合**：`thinking: disabled`，避免 `reasoning_content` 回传问题；工具调用仍可用。
- **背景任务**：记忆整理/计划生成/导入解析可用 thinking（无 tools），不影响聊天回复。
- **需要“深度思考 + 工具”**：两阶段——先无工具思考出计划（JSON），再非思考执行工具；或实现自定义适配器保存并回传 `reasoning_content`。
- **AI SDK 风险**：`@ai-sdk` 生态对 `reasoning_content` 支持不完整；首版用自定义 `DeepSeekClient`（fetch）控制请求/响应，AI SDK 只用于流式 UI 或不用。搭骨架时先做最小验证。
- **strict 模式**：DeepSeek 支持 beta `strict` tool schema；可用于关键工具，但需 `base_url=/beta` 且 schema 约束严格；首版可不用，靠 Zod 二次校验。

### 7.6 工具循环限制

- 最大 6 步（可配置）；超时 60s/步；总超时 3min。
- 工具结果截断（默认 8k 字符）；大结果写文件，返回摘要+路径。
- 并行工具：只读工具可并行；写操作串行。
- 取消：用户停止 → AbortController → 不再执行后续工具。
- 错误：工具失败返回结构化错误，模型可重试/解释；不假装成功。

### 7.7 流式/取消/重生成

- 后端用 `fetch` + SSE 解析；逐块推送给 UI（当前 P0.5 即用 SSE）。
- 取消：AbortController；保存有生成部分为“有停止”。
- 重生成：删除上一条 assistant 消息（软删除），不重复写记忆；记忆提取以最终消息为准。
- 编辑用户消息：截断后续分支；旧分支归档（可选）。

### 7.8 人设一致性

- 两层：`core_persona`（根 `persona.md` / 运行时 `config/persona.md`）+ `role_layer`（房间/游戏/NPC/语言练习）。
- 每轮注入 `core_persona`；`role_layer` 只追加，不替换。
- 情绪表达：有原因、适度、不操控；不声称生理感受；不为了效果加戏。
- 反表演：不默认“回应+反问”；不套人类恋爱话术；不确定就问/少说。
- 称呼：默认“你”；名字/昵称/“您”按设置；不每句叫名字。
- 游戏/语言练习/咨询可以改变语气/角色，但核心边界/价值观/幽默底色不变。
- 禁止：角色层覆盖内容政策/危机协议/能力边界；游戏结束仍停留角色；把游戏设定写进现实核心记忆。
- 评测：固定场景集，检查“还是他/不太死板/不越界/不过度反应”。

### 7.9 人设调试模式

- 入口：安全词（本地拦截，不发给模型）、快捷键/特殊 key、设置页。
- 调试会话：AI 明确“现在是调试模式”，显示当前 persona/patch/最近消息；选中问题消息；输入自然语言指令。
- Patch 提案：LLM 输出结构化 diff（字段/操作/值/原因/示例）；Zod 校验；白名单字段。
- 预览：用新 patch 跑 3–5 轮测试，不影响正式会话；显示旧/新对比。
- 应用：写入 `persona_patches` + `config/persona-patches/`；更新 active pointer；下一轮生效；可回滚。
- 白名单：语气、称呼、主动性、情绪强度、反问频率、示例、游戏扮演强度、亲密表达强度。
- 禁止：安全/内容/危机/能力边界、数据权限、模型凭证。
- 安全：安全词不发给模型；外部文件/网页不能触发；patch 需确认；审计日志；调试内容不进普通记忆。
- 评测：安全词触发、指令→patch、预览、应用、回滚、越权拦截。

---

## 8. 房间

| 房间 | 目标 | 主要工具 | 数据 | 事件 |
|---|---|---|---|---|
| 聊天 | 主页面/关系 | search_memory, save_memory, create_task, start_timer, web_search | 对话/记忆 | 对话、记忆写入 |
| 专注 | 计时/陪伴 | start/pause/stop_timer, get_focus_stats, complete_task | focus_sessions | 专注开始/结束/中断 |
| 外语 | 词汇/阅读/写作 | get_due_cards, review_card, add_word, search_word, generate_exercise | words/cards/reviews | 复习完成、写作提交 |
| 日程 | 任务/提醒 | create/update/complete/list_task, import_schedule | tasks/reminders | 任务创建/完成/逾期 |
| 咨询 | 疗愈/安全 | log_mood, start_session, save_safety_plan | counseling/mood | 咨询开始/结束、危机分级 |
| 技能 | 学习路径 | get_plan, update_plan, log_practice, web_search | skill_plans | 练习完成、里程碑 |
| 游戏 | 娱乐/推理 | game_state, make_move, save_game | game_sessions | 游戏开始/结束 |
| 记忆 | 查看/管理 | search/list/update/delete_memory | memory | 记忆修改 |
| 设置 | 配置 | settings_update, backup | settings | 配置变更 |

**房间不隔离人格/关系**；只隔离工具、提示片段、数据视图。

---

## 9. 事件总线与今日简报

- 所有房间写 `events`：`kind`（focus.completed/task.completed/review.done/counseling.session）、`room`、`payload`、`importance`、`occurred_at`。
- 每日首次打开/进入房间：生成/读取 `daily_briefs`（当天摘要）。
- 简报内容：今天有完成、待办、专注时长、到期复习、昨天未完成、一句轻提醒。
- 不把简报写成“命令”；AI 可自然引用，不机械播报。
- 敏感事件（咨询）默认不进普通简报；咨询房间内可见。

---

## 10. 工具与行动账本

### 10.1 工具清单（首版）

**只读**

- `search_memory(query, tags?, limit?)`
- `list_tasks(range)`
- `get_focus_stats(range)`
- `get_due_cards(language, limit?)`
- `search_web(query, count?)` → DeepSeek Search API
- `read_user_file(path)`（仅用户通过对话框选择，或数据根目录内）

**可逆写**

- `save_memory({layer, text, tags, sensitivity, confidence})`
- `update_memory(id, patch)`
- `create_task({title, due_at, duration_min, ...})`
- `update_task(id, patch)`
- `complete_task(id, evidence?)`
- `start_timer({kind, planned_sec, task_id?})`
- `pause_timer()`, `resume_timer()`, `stop_timer()`
- `add_word({language, lemma, meaning, ...})`
- `review_card({card_id, rating})`
- `log_mood({score, tags, note})`
- `log_practice({plan_id, kind, minutes, note})`
- `save_game_state({game, state})`

**破坏性/需确认**

- `delete_memory(id)`
- `delete_task(id)`
- `delete_data(scope)`（清空记忆/聊天/全部）
- `overwrite_file(path, content)`（数据根目录内）
- `open_app(name/path)`（首次确认 + 允许列表）
- `open_url(url)`（协议白名单）
- `send_notification({title, body})`（可逆但打扰，首次确认/可关）

### 10.2 工具契约

- 每个工具：`name`、`description`、`parameters`（Zod → JSON Schema）、`risk`、`requiresConfirmation`、`idempotencyKey`、`timeoutMs`。
- 参数尽量扁平、少枚举歧义；描述写清楚“什么时候用/不用”。
- 工具返回：`{ok, data?, error?, summary}`；大结果写文件。
- 所有调用写 `action_log`（参数/结果/风险/是否确认/耗时/错误）。
- AI 只能说“我做了 X”当且仅当 `action_log` 有对应成功记录。

### 10.3 确认级别

| 级别 | 例子 | 行为 |
|---|---|---|
| none | 搜索、读记忆、看统计 | 直接执行 |
| soft | 建任务、写记忆、开计时器 | 执行 + 可撤销提示 |
| confirm | 删除记忆/任务、覆盖文件、打开应用 | UI 弹确认 |
| hard | 清空数据、导入覆盖 | 二次确认 + 备份提示 |

---

## 12. 备份与迁移

- 每日自动快照：`backups/YYYY-MM-DD/`（memory + sqlite + config，不含 Key 明文）。
- 手动导出：ZIP（memory、data、settings 脱敏）。
- 恢复：校验版本 → 备份当前 → 恢复 → 重建索引。
- Schema 迁移：`schema_migrations`；升级前自动备份；失败回滚。
- 备份保留：最近 7 天每日 + 4 周每周（可配置）；不无限增长。

---

## 13. 测试与评测

### 13.1 自动化

- 单元：记忆解析/索引/检索、FSRS、重复规则、计时、工具校验。
- 集成：HTTP/内部接口、数据库、导入预览、备份恢复。
- E2E：首次引导、聊天、记忆收件箱、专注、提醒（Playwright）。
- 安全：路径穿越、prompt injection、工具越权、Key 泄露。

### 13.2 人格/记忆评测（开发用）

- 固定 30–50 个问题集：
  - 身份诚实（知道自己是 AI/不假装现实行动）。
  - 不虚构行动/记忆。
  - 关系称呼/边界。
  - 跨房间引用。
  - 危机分级。
  - 内容边界。
- 每次改提示/换模型跑一遍；记录通过率。
- 记忆评测：给定对话 → 期望记忆条目；检索 query → 期望命中。

### 13.3 成本评测

- 记录每轮 tokens/费用；对比预算；发现异常（如工具结果过大）。
- 目标：50 轮/天 ≈ ¥0.6；超过 ¥2 触发告警。

## 15. 性能目标

- 冷启动 <3s；窗口可交互 <1.5s。
- 空闲内存 <300MB；长聊天（1 万条）滚动流畅。
- 首字 <2s（网络正常、非思考）。
- 记忆检索 <100ms（1 万条）；FTS5 索引。
- 数据库写入 <50ms/次；批量写入事务。
- 备份 <5s（常规数据量）。


## 16. 打包与分发（进行中）

- 当前运行方式：浏览器版 + Tauri 2 发布版；发布版内置 Node sidecar（`resources/app`），数据在 `%LOCALAPPDATA%\PersonaHub\data`。
- 安装版：`scripts/install-windows.ps1` 把 exe + `app/` 复制到 `%LOCALAPPDATA%\PersonaHub\app`，创建桌面/开始菜单快捷方式；快捷方式直接启动 exe，不依赖终端。
- 打包规则：`npm run build:app` 把 `persona.example.md`、`server/`、`src/shared/`、`out/renderer`、Node 运行时**复制**到 `src-tauri/resources/app`（git 忽略），不改仓库源文件；首次运行时把 `persona.example.md` 复制成 data 下的 `persona.md` 供直接编辑。
- 安装包：`npm run tauri build`（NSIS）。首次构建要从 GitHub 下载 NSIS 3.13；本机 2026-10-28 先卡住、后报 `Peer disconnected`，未完成。有生成便携包 `%LOCALAPPDATA%\PersonaHub\PersonaHub-portable.zip`（2026-11-08 03:05 重打，约 40.05MB / 67 项，解压可运行，含写作 Task 2 批改/草稿持久化/复查修复、海南学习 1–6 周 + MOS 模考）；`--no-bundle` 的 exe + `app/` 资源有验证。`scripts/install-windows.ps1` 会在仓库 `target` 与 `%LOCALAPPDATA%\PersonaHub\build` 两处产物里选时间最新的 exe，避免装到旧构建。
- 桌宠：Tauri 透明置顶窗口（初版图标），点它打开主窗口，拖动换位置；关闭主窗口隐藏到托盘，托盘菜单显示/退出。
- 开机自启：发布版首次运行默认开启，托盘可勾选/取消；登录只启动桌宠/托盘。
- 单实例：`tauri-plugin-single-instance`；第二次启动只唤起主窗口，避免两个 sidecar/端口。
- 无黑窗：Windows 上 sidecar 以 `CREATE_NO_WINDOW` 启动，`node.exe` 不弹控制台。
- 后续：系统通知；正式分发前处理代码签名。
- 目标平台：Windows 与 Linux。通知、自启、凭据存储（Windows 凭据管理器 / libsecret）按平台分别实现。

## 17. 有知风险与应对

| 风险 | 影响 | 应对 |
|---|---|---|
| DeepSeek 思考 + 工具 `reasoning_content` | 400/对话中断 | 工具回合关思考；或自定义适配器回传 |
| AI SDK 兼容性 | 工具调用失败 | 自定义 `DeepSeekClient`；最小验证 |
| SQLite 驱动选型 | 安装/打包失败 | 先验证 `node:sqlite` / WASM / 原生；避免要求编译工具链 |
| 桌面壳兼容 | 本地启动崩溃（见 D047） | 最小 Tauri 壳有验证开窗；Windows 工作区低完整性时把构建输出放工作区外 |
| sidecar 生命周期 | 退出残留、端口占用 | 随机端口；父进程 PID 看门狗 + Tauri 退出时杀子进程（有验证强杀父进程后 sidecar 5 秒内退出） |
| 图片解析错误 | 课表错位 | 预览确认；可编辑；不直接入库 |
| Prompt injection | 越权/数据泄露 | 外部内容隔离；工具白名单；确认 |
| 通知不达 | 漏提醒 | 托盘/自启；启动补发；任务列表兜底 |
| 词表许可证 | 侵权 | 只用明确许可数据；释义/例句自建 |
| 模型漂移 | 人格变味 | 固定评测集；提示版本化 |
| 成本失控 | 账单 | 每日上限；默认非思考；批处理 |
| 数据丢失 | 记忆资产损失 | 每日快照；导出；迁移测试 |
