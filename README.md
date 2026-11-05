# AI伙伴

> 一个住在你电脑里的、记得你、有边界的 AI 伙伴。

## 当前状态

**P0.5 人设调试器 + 记忆 M0/M1 + 专注/日程最小切片 + 日历 + 经期历史/中位数预测已可运行；外语、咨询、技能、游戏等其余模块仍在设计/未做。**

- 已实现：本地 Node 服务 + 浏览器界面的独立人设调试器（聊天、设置、安全词、patch 预览/回滚、用户资料字段），Windows / Linux 通用。
- 已实现（Windows）：Tauri 2 桌面壳 + 内置 Node sidecar + 透明桌宠 + 托盘 + 开机自启；发布版自包含，数据在 `%LOCALAPPDATA%\PersonaHub\data`；开发版仍复用外部 4173 服务。
- 已实现：天气（手动选城市、Open-Meteo、早报/变化播报）和饭点提醒；设置页可改城市与时间。
- 已实现：天气/饭点/网络主动消息走同一条通道；桌宠气泡（主窗口打开时不弹，避免盖住页面）；连续来两条消息会向上叠成气泡栈，不互相覆盖；聊天里说“30 分钟后提醒我喝水”会由应用安排一条定时消息，到点冒泡/进聊天记录；`天气`、`开始专注`、`记忆` 快捷词。
- 已实现：磨合（Phase 0）——设置 → 调试 → 打开“调试版本”后，AI 消息可点“像/一般/不像”（不像可加原因/改写；提交后会再生成一版，匿名 A/B）；设置 → 磨合手动“整理经验”，候选经你收下才注入；学习时刻默认 90 天清理，敏感内容不落盘。
- 已实现：聊天记录刷新后还在（本地 `chat.json`，最多 200 条；主动消息另存，按时间合并）。
- 已实现：时间/日期问题本地直接答（“现在几点/今天几号/星期几”），不靠模型从聊天内容推断；提示词末尾重复【时间校准】，避免把“第二天/熬夜”误当成凌晨。
- 已实现：记忆 M0 + M1 内核（`memory/cards/` Markdown 卡片 + `memory.sqlite` FTS5 索引；收件箱收下才注入；sensitive/R18 过滤；R18 默认关闭；namespace + `memory_events` outbox + `MemoryClient` + demo 模块）。
- 已实现：专注模块——正计时/倒计时、暂停/继续/结束/放弃、绑定任务、今日/本周统计、连续天数、重启恢复；完成 10 分钟以上会生成 `rooms/focus` 记忆候选。倒计时到点自动结束，并推送一条主动消息。**最小化或关闭主界面后，桌宠上方会常驻一条计时气泡；期间来的消息显示在计时气泡上方。**
- 已实现：日程模块——任务增删改查、今天/本周/全部/已完成视图、优先级、预计时长、到点提醒（走主动消息/桌宠气泡）、逾期标记；完成任务生成 `rooms/schedule` 记忆候选。绑定任务专注结束后会问要不要完成任务，不自动勾选。
- 已实现：日历——FullCalendar v6 月/周/日/列表，单月网格、周一开头；农历/24 节气/法定节假日/调休“休/班”/传统节日；三档事件密度；右侧当天详情、事件编辑、任务投影与任务编辑；固定 5 类分类颜色可改；点击日期新建；事件开始/提前 10 分钟提醒；完成/重要/纪念日生成 `rooms/calendar` 记忆候选。
- 已实现：经期历史 + 中位数预测——设置 → 关于你 → 经期；女性默认开、男性隐藏、其他可见但默认关；每次经期一条记录（开始日必填、结束日可后补、可写备注），支持补录/修改/删除/清空；旧版“最近一次开始日”启动时自动迁移。预测用最近 3–6 个周期间隔和经期长度的中位数（不足 3 次回退设置），日历只读显示历史“经期”和未来“预计经期”，预计与历史重叠自动跳过；“今天来了”和清除；预计前 2 天和经期每天主动提醒/关心（可关，走桌宠气泡/聊天）；不诊断、不推荐药物、不作为避孕依据。
- 已实现：聊天会看到今天的日程、待办和专注摘要（只作背景，不机械播报）；快捷词“开始专注”直接打开专注，“记忆”打开设置 → 记忆。
- 已实现：桌宠气泡跟随主窗口亮/暗/主色（不再固定棕色）；应用图标为紫色发光 orb（2026-11-04 替换，含 16–256 px ICO 和 macOS ICNS）；桌面快捷方式用独立的 `PersonaHub.ico`（exe 内嵌同一图标，避免 Explorer 缓存旧 exe 图标），安装脚本会修 DSH 桌面 Low 完整性导致的通用文件图标。
- 已实现：设置页左模块/右详情；亮/暗主题 + 6 个预设主色，即时预览、本地记住。
- 已实现：用量与预算——`usage_log` 记录每次 DeepSeek 调用的输入/输出/缓存 tokens 和估算费用；今日/本月用量在设置 → 模型显示；每日预算默认 ¥2，达到 80% 发一条桌宠提醒，达到后拒绝模型调用（本地功能不受影响），可在设置里改。
- 已实现：数据主权——设置 → 文件里可“立即备份”（`data/backups/`，不含 `.env`/Key/日志）、导出 JSON（聊天/记忆/任务/日程/日历/设置，不含 Key）、打开数据目录、清空聊天记录（不动记忆）。
- 已实现：自动化测试 61 条（`npm test`）——定时解析、重复展开/全天半开区间、峰谷价/缓存/80%/100% 预算、80% 提醒同一本地日只发一次（重启不重复）、5MB 请求体 413、桌面气泡页渲染/自动消失/点击、经期中位数预测/性别默认/提醒/历史增删改与旧数据迁移、Host/Origin/Content-Type/路径穿越/导出不含 Key；用临时数据目录，不读真实聊天/记忆/Key，不调模型。
- 已修复（2026-11-04）：Tauri 自定义命令 ACL（桌宠/气泡）、本地 API 的 Host/Origin/Content-Type 校验、运行时 JSON 原子写入、聊天历史加载失败保护、中文输入法回车、任务/日历 UTC 日期切片、重复日程改为本地日期展开、倒计时停机 clamp、定时消息命令误判、安装脚本路径/删除重试；**sidecar 崩溃会自动重启并重载主窗口/桌宠/气泡，启动失败会弹原生错误框并写 `data\logs\startup.log`**。桌面目录的 Low 完整性是 DSH 沙箱残留，不属于应用安装脚本；需要用 `icacls` 手工恢复。
- 未实现：外语、心理、技能、游戏等完整模块；日历的拖拽/缩放、单次重复例外、CSV 导入，Windows 系统通知（目前用桌宠气泡代替），日程的导入/重复/条件任务/月历视图、专注的自定义番茄循环/免打扰联动；记忆只到 M1 内核，L1 情节/L3 洞见/1 跳链接/睡眠整理还没做。
- 文档：PRD、架构、记忆、安全、内容政策、成本、决策、调研都已定稿到当前版本。

- 原始需求：见根目录 `初步要求.txt`
- 用户资料调查需求：见根目录 `关于用户.txt`
- 整理后的最终要求：见 [`docs/PRD.md`](docs/PRD.md)
- 已定决策与理由：见 [`docs/DECISIONS.md`](docs/DECISIONS.md)

## 快速运行

需要 Node.js ≥ 24 和 npm，以及一个现代浏览器（`node:sqlite` 在 Node 22 早期版本需要额外 flag，未做兼容验证）。

### 一键启动

- **Windows**：双击 [`start-persona-lab-web.cmd`](start-persona-lab-web.cmd)。
- **Linux / macOS**：运行 `./start-persona-lab-web.sh`。

脚本会按需安装依赖、构建前端、启动本地服务并打开：

```text
http://127.0.0.1:4173
```

### 手动启动

```bash
npm install
npm run build
npm start          # 没有图形界面时手动访问上面的地址
```

Windows PowerShell 里把 `npm` 换成 `npm.cmd`。可用环境变量 `PORT`（默认 4173）改端口，`NO_OPEN=1` 不自动打开浏览器。

### 桌面壳（Windows）

需要 Rust 1.99+、Visual Studio 生成工具 2022（MSVC）和 WebView2 运行时；本项目不要求 Docker。

**安装成普通 app（日常用这个）**：

```powershell
$env:CARGO_TARGET_DIR = "$env:LOCALAPPDATA\PersonaHub\build"
npm run tauri build -- --no-bundle
powershell -ExecutionPolicy Bypass -File scripts/install-windows.ps1 -Launch
```

- 安装到 `%LOCALAPPDATA%\PersonaHub\app`，创建**桌面快捷方式**和**开始菜单快捷方式**；以后双击快捷方式即可，不需要终端。
- 首次安装会把仓库里的 `.env` 和 `config/` 复制到 `%LOCALAPPDATA%\PersonaHub\data`（已有数据不覆盖）；所以 Key 在仓库 `.env` 里也能直接用。
- 关闭主窗口 = 隐藏到托盘；托盘菜单“退出”才真正结束；开机自启指向安装后的 exe。
- 更新：重新构建后重跑 `scripts/install-windows.ps1`。

**开发版**（只给开发用；关终端会结束）：

1. 先启动本地服务：`npm start`（或让下面的脚本自动启动）。
2. 双击 [`start-persona-hub-app.cmd`](start-persona-hub-app.cmd)，或手动 `npm run tauri dev`。

**发布版**（自带 Node sidecar，不需要外部服务）：

```bash
npm run tauri build                 # 生成安装包
npm run tauri build -- --no-bundle  # 只生成 exe（同目录需要 app\ 资源）
```

- `%LOCALAPPDATA%\PersonaHub\PersonaHub-portable.zip` 已更新为 2026-11-05 构建（约 39.8MB，含经期历史/中位数预测、日历、用量预算、看门狗）；解压运行 `persona-hub.exe`。注意它仍使用 `%LOCALAPPDATA%\PersonaHub\data`，不是完全绿色版。
- 窗口加载 `http://127.0.0.1:<随机端口>`，该服务由 app 自己启动，退出时一起结束。
- 桌宠：透明置顶小窗（初版图标），点它打开/聚焦聊天，拖动可以换位置；拖动只走窗口移动，不会变成图片/文件拖拽，不会触发百度网盘或微信的“拖拽接收”。关闭主窗口只是**隐藏到托盘**，托盘菜单可“显示对话”或“退出”。
- 开机自启动：发布版首次运行默认开启；托盘菜单勾选/取消；登录启动只显示桌宠和托盘，不弹主窗口。
- 天气与提醒：设置 → “天气与提醒”里**手动搜索城市**（不自动定位）；可开关天气/播报/网络提醒，改早饭/午饭/晚饭时间。城市为空时不会请求天气，也不会编。
- 桌宠气泡：主窗口关掉/隐藏时，天气、饭点、断网/恢复会从桌宠上方冒泡；点气泡打开主窗口。现在是气泡栈：专注计时固定在底部，普通消息最多 2 条向上叠；一行文字时气泡本体 54 高、文字垂直居中，多行按内容增高（每条最高 160，窗口最高约 460）；窗口额外留 2px 透明余量，保证 1px 下边框不被裁掉；气泡离屏幕工作区边缘至少 12px，不显示外阴影；主窗口打开/获得焦点时不弹并收起，消息只进聊天记录。
- 定时消息：聊天里说“30 分钟后提醒我喝水”“明早 8 点叫我”这类话，应用会直接确认并排一条定时消息（10 秒–7 天，最多 8 条）；到点走主动消息通道，主窗口关着冒泡、开着进聊天记录。说“取消定时消息”可全部取消，“查看定时消息”可列出来。
- 专注/日程：左侧房间栏切换。专注支持正计时/倒计时、暂停/继续/结束/放弃、绑定任务和今日/本周统计；倒计时到点自动结束，关掉页面或重启后按绝对时间恢复。日程支持任务增删改查、优先级、预计时长、今天/本周/全部/已完成视图；到点提醒走主动消息/桌宠气泡，应用没开时不会补发（Windows 系统通知未接）。
- 日历：日程房间里默认月视图，可切周/日/列表；单月网格、周一开头；农历、24 节气、法定节假日/调休“休/班”和传统节日；三档事件密度；右侧当天详情、日程编辑、任务投影和任务编辑；固定 5 类分类颜色可改；点击日期新建；事件开始/提前 10 分钟提醒；完成/重要/纪念日会进记忆收件箱。
- 设置：左边选模块、右边改细节；外观可切亮/暗和 6 个主色，主色会带动整页背景/面板/边框/文字，即时生效并记住。
- 首次运行把 `persona.md` 复制到 `%LOCALAPPDATA%\PersonaHub\data\persona.md`；直接改这个文件，下一轮聊天生效，不用重新打包。更新已有安装版的人设时，把仓库 `persona.md` 手动复制到 `data\persona.md`（已有 data 不会被覆盖）。
- 设置、patch 在 `data\config\`；Key 可放 `data\.env`，或在设置页临时填；日志在 `data\logs\sidecar.log`。
- 打包时**只复制、不改源文件**：`persona.md`、`server/`、`src/shared/`、`out/renderer` 和 Node 运行时会复制到 `src-tauri/resources/app`（已 gitignore），仓库里的源文件保持可编辑。

> 本机注意：工作区目录被 Windows 沙箱标为低完整性，窗口可执行文件若在目录内构建会继承低完整性、无法写 WebView2 数据目录。`start-persona-hub-app.cmd` 和发布构建都把产物放到 `%LOCALAPPDATA%\PersonaHub\build`，绕开这个问题。

- 服务只监听 `127.0.0.1`，没有鉴权，不要暴露到局域网 / 公网。
- 浏览器版 API Key 优先从根目录 `.env` 实时读取；发布版从 `data\.env` 读取。设置页临时填的只保存在 Node 进程内存，**不落盘**。
- 关闭浏览器版/开发版的命令行窗口（或 `Ctrl+C`）= 关闭服务；安装版从快捷方式启动，不受终端影响。
- 其他脚本：`npm run typecheck` 做类型检查，`npm test` 跑 61 条单元/HTTP/气泡页/经期测试（定时、重复、预算、5MB 413、经期中位数与历史、安全边界；不读真实数据、不调模型），`npm run build:app` 只做打包资源复制；Windows 上提供 `scripts/e2e-bubble.ps1`（`npm run e2e:bubble`）用于真实 Tauri 桌宠气泡 E2E，需要 release exe、WebView2 和正常桌面会话；它用临时数据目录，不碰 `%LOCALAPPDATA%` 的真实数据。

### 首次设置

- 首次打开：点“设置”，填 AI 名字、称呼、关系，保存。
- 可选“关于你”：国籍/所在地、性别（可填“无性别”）、特殊注意事项；只用来调语气和分寸，不填也行。对话里说的下一轮生效，要长期保留回设置保存。
- 关系选“家人”后，可以再设“他该叫你什么”（按性别给选项；性别不填或“无性别”时给全部）。它只改称呼，不改关系。
- 接真实模型（推荐）：浏览器版把 `DEEPSEEK_API_KEY=...` 写进根目录 `.env`；桌面发布版写进 `%LOCALAPPDATA%\PersonaHub\data\.env`。服务端每次请求实时读取，改完不用重启；`.env` 已 gitignore。也可以设置页临时填 Key（仅本次 Node 内存），`.env` 优先。
- 调人设：点“调试人设”，或按 `Ctrl+Shift+D`；也可以设置一个安全词，在聊天里输入它打开。
- 当前范围：聊天/人设/磨合/记忆 M0 + M1 内核/专注/日程最小切片/日历/经期历史 + 中位数预测已做；外语、心理咨询、技能、游戏，以及日历拖拽、重复单次例外、CSV 导入、日程导入/重复/条件任务还没做；Windows 系统通知未接，提醒目前走桌宠气泡。

## 这是什么

这不是“一个聊天机器人 + 六个功能页”，而是：

> **一个固定人格的本地伙伴 + 一套它能调用的生活工具。**

功能是“房间”，AI 只有一个。记忆是它的“人生”，工具是它的“手脚”，提示词是它的“性格与边界”。

它明确知道自己是 AI、运行在这台电脑里；它可以有情绪色彩和态度，但不会假装有现实身体、不会虚构“我为你做了什么”、不会承诺做不到的事。

## 核心原则

1. **一个灵魂，多个房间**
   日常聊天、专注、外语、日程、心理咨询、技能学习、小游戏共享同一份人格、关系和长期记忆；不同房间只切换工具和上下文重点。

2. **记忆可见、可改、可删**
   长期记忆以 Markdown 文件保存在工作区，用户可以直接查看和编辑；SQLite 只做检索索引。AI 自动写入，但写入内容进入“记忆收件箱”，可审阅、修改、撤销。

3. **能力诚实，不假承诺**
   所有“我做了什么”必须来自真实的工具调用记录（行动账本）。能力卡明确列出能做什么、不能做什么、哪些操作需要确认。

4. **上下文有预算**
   不把 1M 上下文塞满；每轮只带高信号内容，旧对话压缩归档，按需检索。目标是把“聊久了变笨、变贵”变成“有边界、可检测、可修正”。

5. **渐进式设定**
   首次启动只设 3 件事：你的称呼、AI 的名字/性别/性格、关系。其他模块先标“待设定”，点进去再设。

6. **温暖但不操控**
   可以有情绪、有偏好、有不同意见；不制造愧疚、不威胁、不鼓励用户疏远现实关系。

## 已锁定的关键决策（摘要）

| 维度 | 决策 |
|---|---|
| 使用范围 | 只给自己用；Windows + Linux |
| 形态 | 普通窗口 + 可收起侧边栏；纯文字 + 暖色房间/夜灯/纸质氛围；不做立绘/桌宠/语音 |
| 伙伴数量 | 单伙伴；数据结构预留多角色 |
| 人设 | `persona.md` v0.9（男/成熟/冷静/高智/外冷内热/21–27/情侣）；语气规则已合并，毒舌默认关闭，句子须完整、问句带问号、不每轮开话题 |
| 称呼 | 名字在应用内设置；可选 AI 昵称；用户可设名字/昵称/“你/您” |
| 关系/内容 | 当前人设关系为情侣（可改）；恋爱/暧昧/更亲密可以；不直接描写性行为；首次启动 18+ 确认 |
| 模型 | DeepSeek `deepseek-flash`；聊天默认不深度思考，high 手动开；背景任务可单独高 |
| 记忆 | Markdown 真相源 + SQLite 索引；自动写入 + 收件箱；心理咨询敏感内容不主动提 |
| 数据 | 工作区 `data/`、`memory/`、`config/`、`backups/`；私密内容不进 Git；API Key 优先从 `.env` 实时读取，设置页填的仅内存 |
| 成本 | 每日模型预算默认 ¥2（设置 → 模型可改，0 = 不限制）；用量页显示今日/本月 tokens 与估算费用；先充 ¥20 试水 |
| 提醒 | 托盘常驻 + 开机自启 + 桌宠气泡（Windows 系统通知未接）；免打扰时闲聊静默，硬提醒仍响 |
| 主动 | 频率可选：1–2 次/天、2–3 次/天、60–90 分钟、约 30 分钟、自定义；默认 2–3 次/天，带安静时段/降频 |
| 调试 | 安全词/快捷键打开；自然语言 → patch → 预览 → 应用/回滚；不能关闭安全边界 |
| 咨询 | CBT / ACT / 人本 / 正念 / 混合；不诊断、不替代专业帮助；危机 0–3 级；中国大陆 12356 |
| 技能 | 编程 / 塔罗 / 游戏开发；首版不执行代码，只给代码、讲解、审查 |
| 游戏 | 文字冒险、故事接龙、文字图寻、海龟汤、AI 二十问、五子棋；游戏中保持核心人设，角色层可切换 |

完整决策见 [`docs/DECISIONS.md`](docs/DECISIONS.md)。

## 技术栈

**当前已实现**

- **前端**：React 19 + TypeScript + Vite 8，手写 CSS；日历用 FullCalendar 6.1.22（MIT 标准版）
- **日历数据**：`chinese-days`（农历/节气/法定节假日/调休）+ 服务端本地日期重复展开（不再依赖 `rrule` 的 UTC 序列化）
- **后端**：Node ≥ 24 内置 `node:http`，无框架、无原生依赖；直接运行 `.mts`
- **桌面壳**：Tauri 2.12 + Rust 1.99；发布版内置 Node 24 sidecar（自带前端的 Node 运行时），Windows 用 WebView2；开发版复用外部服务
- **模型**：DeepSeek `deepseek-flash`（OpenAI 兼容接口，流式 SSE）
- **平台**：Windows、Linux（macOS 理论可用，未验证）

**计划（P1+，均未锁定，搭骨架前先做最小验证）**

- 桌面能力：桌宠气泡已接；Windows 系统通知未接；托盘/开机自启已接。
- 数据：Markdown（记忆真相源）+ SQLite（结构化数据与索引，驱动待验证）
- UI：Tailwind CSS + shadcn/ui + Motion；状态：Zustand
- 编排：Vercel AI SDK + 自建 DeepSeek 适配层
- 校验：Zod

详见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)。

## 数据放在哪

运行数据放在项目根目录（启动服务时的工作目录）：

```text
Persona-Hub/
  config/        运行时配置（web-settings、persona-patches、preferences、autostart；不含 Key）
  learning/      磨合数据（moments.jsonl、experiences.json；gitignored）
  memory/        记忆卡片（cards/*.md，Markdown 真相源；gitignored）
  memory.sqlite  记忆索引 + 专注/日程/日历/经期历史状态表（node:sqlite + FTS5；gitignored）
  chat.json      聊天记录（最多 200 条；gitignored）
  .env           本地密钥（gitignored）
  .env.example   密钥模板（可提交）
  persona.md     人设（只读；应用读取它作为核心人设）
  docs/          文档
  server/        Node 服务
  src/           前端与共享类型
  src-tauri/     Tauri 2 桌面壳（Rust；发布版带 Node sidecar）
  out/           构建产物
```

桌面壳开发构建输出放在工作区外（脚本默认 `%LOCALAPPDATA%\PersonaHub\build`），不会进 Git。

发布版还会在系统里写 **一个** 根目录 `%LOCALAPPDATA%\PersonaHub`：

```text
PersonaHub/
  build/     Rust 构建产物（开发/打包）
  data/      发布版运行数据：persona.md、config/、learning/、memory/、memory.sqlite、chat.json、.env、logs/、cache/、proactive.json、scheduled.json
  webview/   WebView2 缓存（主窗口）
  webview-pet/ 桌宠 WebView2 缓存
```

`data/persona.md` 是首次运行从包内复制出来的可编辑副本；改它下一轮生效。`data/config/` 和 `data/.env` 同理，不会回写仓库。天气城市/饭点在 `data/config/preferences.json`，天气缓存 `data/cache/weather.json`，主动消息 `data/proactive.json`，用户定时消息 `data/scheduled.json`。

当前已有 `memory/`（Markdown 卡片）+ `memory.sqlite`（FTS5 + outbox + `focus_sessions`/`tasks`/`calendar_events`/`calendar_categories`/`cycle_periods` 模块状态表）；P1+ 再增加更多模块状态、`backups/`、导出/清空。专注/任务/日历/经期历史在 `memory.sqlite` 里，和 `memory_events` 共用连接，才能把“状态 + 事件”写进同一事务；删掉 `memory.sqlite` 会同时丢记忆索引和专注/任务/日历/经期状态。
`config/`、`data/`、`memory/`、`learning/`、`chat.json`、`backups/`、`out/`、`.env` 已在 `.gitignore` 中排除，避免隐私进入 Git。

## 成本

DeepSeek Flash 很便宜；按正常使用（每天 20–50 轮），约 **¥0.24–0.62/天**。¥2/天是“保险丝”，不是目标花费。

详细估算、省钱设计和降级策略见 [`docs/COST.md`](docs/COST.md)。

## 文档导航

| 文档 | 内容 |
|---|---|
| [`docs/PRD.md`](docs/PRD.md) | 产品需求、模块功能、验收标准、路线图 |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | 当前实现架构；规划中的数据层、记忆、Agent 编排、工具 |
| [`docs/API.md`](docs/API.md) | 当前本地 HTTP 接口；规划中的工具契约、错误码 |
| [`docs/MEMORY.md`](docs/MEMORY.md) | 记忆分层、写入、召回、冲突、删除、评测 |
| [`docs/MEMORY_MODULES.md`](docs/MEMORY_MODULES.md) | 新模块接入记忆层：namespace、manifest、outbox、contextPack、隐私 |
| [`docs/SECURITY.md`](docs/SECURITY.md) | 威胁模型、权限、prompt injection、密钥、隐私 |
| [`docs/CONTENT_POLICY.md`](docs/CONTENT_POLICY.md) | AI 身份、亲密边界、危机协议、依赖防护 |
| [`docs/COST.md`](docs/COST.md) | 价格、场景估算、预算、降级策略 |
| [`persona.md`](persona.md) | 人设 v0.9（男/成熟/冷静/高智/外冷内热/21–27/情侣），4 个调试 patch 已合并，并补语句完整性、标点与“只在被交付选择权时开话题” |
| [`docs/PERSONA_TEMPLATE.md`](docs/PERSONA_TEMPLATE.md) | 人设模板（用于后续补充/改版） |
| [`docs/QUICK_START.md`](docs/QUICK_START.md) | 小白术语、API Key 教程、运行方式、FAQ |
| [`docs/STATUS.md`](docs/STATUS.md) | 当前进度、下一步、交接备注 |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | 决策记录与理由 |
| [`docs/RESEARCH.md`](docs/RESEARCH.md) | 社区调研、参考项目、采纳/拒绝的理由 |

## 路线图

- **P0 设计定稿（已完成）**：PRD、架构、数据模型、记忆策略、安全与内容边界。
- **P0.5 人设调试器（已实现）**：先单独调性格，不含完整模块；调顺后再进 P1。
- **P0.5+ 桌面壳（进行中）**：Tauri 2 + Node sidecar 已能独立跑；桌宠/气泡/托盘/开机自启已接，气泡状态与页面已有自动化测试，另有 Windows 真实 E2E 脚本 `npm run e2e:bubble`（需正常桌面会话，DSH 沙箱下 WebView2 尚未跑通）；下一步补安装包与 Windows 系统通知（当前用桌宠气泡）。
- **P1 可运行垂直切片（部分完成）**：聊天、记忆 M0/M1、专注最小版、日程/日历最小版已能跑；首次引导、日历拖拽/重复例外/CSV、日程导入/重复/条件任务、专注番茄循环、行动账本仍待做。
- **P2 学习与规划**：外语练习、技能学习、更完整的日程与条件任务。
- **P3 深度模块**：心理咨询、小游戏、桌宠/立绘、语音、环境音等。

## 给第一次接触这个项目的人

- 不需要游戏引擎（Unity/Unreal）；当前是本地 Node 服务 + 浏览器，之后会做成桌面应用。
- 不需要一上来上 LangChain/LangGraph；“智能体”本质是“模型 → 工具调用 → 应用执行 → 结果回传”的循环。
- 不需要先学完所有技术；按 [`docs/QUICK_START.md`](docs/QUICK_START.md) 的术语表开始即可。

## 许可

当前为个人自用项目，未选择开源许可证。若后续开源或分发，需要先处理：Live2D/字体/音频/词表/棋类引擎等第三方资源的许可证，以及心理模块的合规与免责声明。
