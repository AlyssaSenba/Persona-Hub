# STATUS — 当前进度、下一步与交接备注

> 更新时间：2026-10-28（最新：完成 Tauri / WebView2 启动排查；人设 v0.9 + 家人称呼 + 用户资料 + patch 可重新启用）
> 分支：`main`（`082b68a` 已推送并与 `origin/main` 同步；本次状态更新尚未 push）
> 当前可用形态：P0.5 Persona Lab 浏览器版（Node + Vite + React）；Tauri 工具链可用，app 尚未落地

## 1. 已完成

### 1.1 产品与文档

- 已整理 PRD、架构、API、记忆、安全、内容政策、成本、决策、调研、人设模板等文档。
- 已确定 P0.5 范围：只调聊天语气/称呼/情绪/主动性，不做记忆、日程、专注、外语、咨询、游戏。
- 人设 v0.9：男性、21–27、家人/情侣等关系由设置决定、成熟冷静高智、外冷内热；名字在应用内设置。v0.3 把 4 个调试 patch 的语气规则并进正文（少二选一反问、降反驳感、身份自述、反幻觉须点明），撒娇示例去掉二选一，毒舌默认关闭；v0.4 补语句完整性（主谓宾齐全、虚词不省、不写半截句、发前默读）；v0.5 补标点（疑问句带“？”、不要“问句＋句号”）和“被问到动机不编造”；v0.6/v0.7 放开“挑话题”的提问方式；v0.8 改为随机挑一种方向（想法/日常/小事/假设）并禁止宣告式开场；v0.9 修正为“只在用户交出选择权时才开话题”，普通应答只接住。
- 已写入情绪表达边界：可以因用户产生情绪，但不能“演”、不能假装人类、不能虚构做过的事。
- 已拉取 GitHub 上协作者的 3 个提交，并把本地 `.env` 相关提交 rebase 到远程最新之上。

### 1.2 P0.5 Persona Lab

- 本地 Node 服务 + 浏览器界面；服务只监听 `127.0.0.1:4173`。
- 聊天（SSE 流式）、设置、安全词、`Ctrl+Shift+D` 调试入口。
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
- 人设 v0.9 已生效：4 个调试 patch 全部停用（文件保留），规则并入 `persona.md` 正文与提示词的【表达校准】段；v0.4 语句完整性，v0.5 标点与“不编造自己动机”，v0.6–v0.9 挑话题随机选方向、不每轮开题。设置页“persona patch”分组会列出已停用的 patch，可一键重新启用（`POST /api/debug/activate`）。
- 家人称呼：关系为“家人”时设置页出现“他该叫你什么”子选项（妈妈/爸爸/姐姐/哥哥/妹妹/弟弟/女儿/儿子/自定义），选项按用户性别筛选，性别不填或“无性别”时给全部；接进提示词的称呼规则，与性别不匹配的旧值会被服务端回落为“不指定”。家人模式下 `{{RELATIONSHIP}}` 与 persona 表格不再写死“情侣”。

### 1.3 本机 Tauri 2 工具链（只装工具，没有生成 Tauri 项目）

- Tauri CLI：`2.12.4`，用户级全局 PATH。
- Rust：`1.99.1`；Cargo：`1.99.1`；toolchain：`stable-x86_64-pc-windows-msvc`。
- MSVC：Visual Studio 生成工具 2022（用户目录安装）。
- Windows SDK：`10.0.26100.0`。
- WebView2：当前 `156.0.4314.50`（机器上仍保留 `155.0.4283.62`）。
- PowerShell `CurrentUser` 执行策略已设为 `RemoteSigned`，否则 `tauri.ps1` 会被拦截。
- `tauri info` 当前环境项全绿；**仓库里没有保留 `src-tauri`，没有安装 `@tauri-apps/api`，没有落地 Tauri app**。
- 2026-10-28 凌晨做过临时最小 Tauri 壳诊断；测试结束后已删除，工作区恢复干净。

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
- `git status`：干净；历史上唯一的未跟踪文件 `关于用户.txt` 已作为需求来源提交。

### 1.5 Tauri / WebView2 启动问题排查（2026-10-28）

- 现象：原项目 `tauri dev` 在创建窗口阶段报 `Failed to setup app: 拒绝访问 (os error 5)`；换自定义 `dataDirectory` 也一样。
- 测试矩阵（临时最小壳，均非仓库内文件）：
  - ASCII 路径：✅ 开窗
  - 中文路径 + 新 identifier：✅ 开窗
  - 原 identifier `com.personahub.app`：✅ 开窗
  - 自定义 `dataDirectory`：✅ 开窗
  - `capabilities/default.json`：✅ 开窗
  - `bundle.active + icon`：✅ 开窗
  - `tauri dev` + `devUrl: http://127.0.0.1:4173`：✅ 开窗
- 结论：**不是管理员权限，也不是中文路径、identifier、dataDirectory、capabilities、bundle 配置本身**。最可能是第一次失败（当时带 `tauri-plugin-log`）留下 WebView2 残留锁，叠加当晚 WebView2 `155 → 156` 更新；全新最小壳无残留时可正常开窗。
- 旁证：账户 `a` 的 SID 正确映射到 `C:\Users\6fish`；`%LOCALAPPDATA%` ACL 正常；Controlled Folder Access 关闭；WebView2 文件 ACL 正常；没有 Defender 拦截事件；画图可正常开窗。
- 清理：临时诊断 app、target、临时 WebView2 数据目录均已删除；仓库没有 `src-tauri`。

## 2. 接下来要做的任务

### 2.1 先做最小 Tauri app，再在 app 端验证 v0.9（当前优先级）

- 先只做“能开窗口”的最小壳，不接完整 UI；确认窗口出现后，再加载现有 `http://127.0.0.1:4173` 或静态 `out/renderer`。
- 建议的干净启动参数：
  - dev 使用独立 identifier，例如 `com.personahub.app.dev`；
  - `dataDirectory` 放 `%LOCALAPPDATA%\PersonaHub\WebView2`，不要放 `%TEMP%`；
  - 不要在 setup 里接 `tauri-plugin-log`，先让窗口跑通；
  - 不用管理员权限运行。
- 如果再次 `access denied`：先杀残留 `app.exe` / 对应 `msedgewebview2.exe`，再重开；必要时重启一次，检查 WebView2 是否正在更新。
- 窗口正常后，在 app 端做 7 个探针：你是谁 / 你是男的女的 / 你是真人吗 / 你哄哄我 / 你刚才是不是编的 / 夸他一句 / 你挑个话题。
- 重点看：还有没有“A 还是 B”式反问、“别……/不然呢/这还用问”、“我是被调出来的角色”、顺着编却不点明；病句、漏虚词、半截句、问句用句号；以及“挑话题”时是否总用同一种开场。
- 追问“你刚才为什么那样说”时，看它会不会编“我故意的”这类动机。
- 哪条退化：设置 → persona patch → 已停用 → 重新启用对应 patch 再对比；如果是规则写法问题，改 `persona.md` 出 v1.0。一次只改一处。

### 2.2 用户资料调查（来自 `关于用户.txt`）

- P0.5 已完成最小可用版本：设置页“关于你”三分栏（国籍/性别/特殊注意事项）+ 系统提示词接入，见 1.2。
- 仍待 P1：首次引导里的资料调查（必填/选填分组、可跳过）、对话中改资料自动写回设置（需要工具调用/记忆）、字段清洗与迁移策略。
- `关于用户.txt` 继续作为需求来源保留，并入 P1 引导设计后可以移进 `docs/`。

### 2.3 最终桌面 app（已进入准备阶段）

- 第 1 步：最小 Tauri 壳只开窗口，确认 WebView2 正常；这一步通过后再做功能。
- 第 2 步：把外部 Node 后端变成 app 内置后端，二选一：
  - Rust 后端重写设置/人设/patch/DeepSeek 调用；
  - 或 Node 作为 sidecar，复用现有 `server/` 逻辑。
- 第 3 步：接托盘、系统通知、开机自启、全局快捷键。
- 浏览器版可以保留为 dev/preview；app 版和浏览器版共用同一套前端，不要复制两套 UI。
- 正式分发前处理代码签名；本地未签名构建仍可能触发 SmartScreen/Defender。

### 2.4 P1 完整 app

- 首次引导 + 用户资料调查。
- 记忆：Markdown 真相源 + SQLite 索引、写入/召回/删除、敏感内容隔离。
- 专注：正计时/倒计时/自定义番茄钟。
- 外语：多语言、目标、词表、英语聊天（不做 AI 语音）。
- 日程：文件导入、提醒、条件任务。
- 心理咨询：基于书籍、非诊断、危机分级。
- 技能学习、小游戏。
- 统一人格、关系、记忆跨房间共享；控制上下文预算。

## 3. 注意与备注

- **Key 安全**：真实 Key 只在 `.env`；不要提交、不要回显、不要截图、不要写进日志。若怀疑泄露，去 DeepSeek 平台撤销重发。应用层能保证不回显/不下发前端/不进 Git；聊天记录和系统日志不在应用控制内。
- **不要重新引入 Electron**：这台 Windows 11 26200 上本地未签名 dev Electron 连 `--version` 都返回 `STATUS_BREAKPOINT`；DSH 能跑是因为它是签名成品、自带运行时。最终桌面壳用 Tauri 或正式签名方案。
- **Tauri 只装了工具链**：`tauri info` 绿不等于已有 app；仓库当前没有 `src-tauri`。临时诊断壳已删除，明天重建时先验证窗口，不要直接堆完整功能。
- **Tauri `access denied` 不是管理员权限问题**：最小壳在普通权限下能开窗；不要用管理员权限跑。若复现，优先清理残留 `app.exe` / `msedgewebview2.exe`，再用独立 dev identifier 和 LocalAppData 下的 `dataDirectory` 重试。
- **app 端可以调人设**：Tauri 窗口加载的是同一个 UI/API；设置、安全词、patch 预览/应用/回滚都在 app 端可用。唯一的前提是窗口能正常启动。
- **服务安全**：只监听 `127.0.0.1`，没有鉴权；不要暴露到局域网/公网。
- **Git**：`082b68a` 已推送并与 `origin/main` 同步；本次状态文档更新尚未 push。远程 SSH 22 端口被阻断，HTTPS 可用；不要 force push。
- **PATH**：Tauri CLI 在 `C:\Users\6fish\AppData\Roaming\npm\nodejs`；Cargo 在 `%USERPROFILE%\.cargo\bin`。已运行中的 DSH 终端可能不会自动刷新，新开终端生效。
- **`.env` 优先级**：`.env` 高于设置页临时 Key；改 `.env` 后下一次请求生效，不用重启服务。
- **P0.5 边界**：没有记忆/日程/专注/外语/咨询/游戏；不要把这些模块的未实现能力写进聊天承诺。
- **工作区清洁**：`.env`、`config/`、`out/`、`node_modules/` 等已忽略；提交前检查 `git status`。
