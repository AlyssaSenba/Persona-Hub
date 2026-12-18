# Persona Hub 的个人伙伴与任务执行架构

2026-12-18 · 已批准并实现 · 下文设计阶段的现状比较基于 `b6a8546`

## 交付说明

[界面](AGENT_UI.md)、[单步模型与压缩](AGENT_MODEL.md)、[主机和 MCP](AGENT_HOST.md)、[运行器](../server/agent-runtime.ts)、[内置工具](../server/agent-builtins.ts)、[接口](API.md)为当前实现依据。后续章节保留原始选型和目标，以下差异以实现为准。

- 主会话共享现有窗口并保留滚动摘要所需的历史。作品、练习、私聊、后台委托独立。旧聊天和确认接口保留兼容，旧卡不自动执行。重新生成只生成文本。运行事件按序号轮询，界面读取当前累计正文。
- 上限为 6 次推理步骤、12 次工具调用、90 秒前台活跃时长，后台进程有自己的超时。任务串行处理工具请求，按原生调用编号逐个配对。一个会话一次执行一项，其他会话独立。工具写入、审批与失败分开记录。未知写入不会自动重试。非原子外部写入仍需按来源核实。
- 新增运行依赖 ai、@ai-sdk/deepseek、@modelcontextprotocol/client、Windows 作业管理 koffi 和系统凭据适配 @napi-rs/keyring。首版交付主机执行，未引入可选 MXC 沙箱或交互式 PTY。远端登录依赖服务端支持本机回调。模型和服务配置不会随安装包分发。
- 本地验证包括 500 条历史压缩、双作品 50 轮交错、20 轮普通对话、重复请求、真实进程、MCP 双传输、模拟 OAuth、备份恢复和中断处理。[任务集成测试](../tests/agent-runtime.test.mts)用预加载的模拟响应替代模型网络，真实业务写入在临时目录。安装包检查使用同一组测试。没有据此推断真实模型的回复质量和生产费用。

## 原始设计与决策依据

**建议保留现有桌面应用，把一次聊天升级为可持续执行、可停止、可恢复的任务。** 日常陪伴仍是一条自然的对话。用户在写作、学习、安排生活时，伙伴按需取资料、调用工具、核实结果，再回来交付。用户不需要选择 Agent、模型或工具。

已定产品边界为个人本地桌面、默认全信任。内置工具、当前系统用户能运行的 Shell 和已连接的 MCP 服务默认直接执行，含修改、删除及外发，不逐次弹窗。第三方首次登录、系统权限及服务配额仍由各自平台控制。具体运行参数以交付说明为准。

## 1. 从用户要买单的体验推导

[原始产品定义](PRD.md)围绕一个人、一个长期伙伴、多个房间。个人原始记录已从公开主线移除。以下是根据产品文档和现有行为推导的需求假设，尚无消费者访谈或留存数据验证。

| 用户会说的话 | 伙伴应交付什么 | 由此需要的能力 |
|---|---|---|
| “今天很累，陪我坐一会。” | 按熟悉的语气聊，不把倾诉自动变成计划 | 稳定人格、普通聊天快速返回、识别委托 |
| “我最近改成晚饭后背单词了。” | 下次按新偏好安排，用户能看见、改回、删除 | 有来源、时间和覆盖关系的长期记忆 |
| “按我的空档排今晚复习，别撞课，做完记进度。” | 查日历和到期词卡，排真实可行的时间，开始专注后联动完成 | 多步读写、冲突复查、计时事件、可核对的结果 |
| “接着改第二章，别把另一部小说的设定带进来。” | 返回对应场景与上次批注，保留作者掌控正文的习惯 | 作品独立会话、选区引用、版本检查 |
| “把这周的练习整理成报告，存到电脑，再同步到我的笔记库。” | 本地统计、生成文件、外部同步，给出文件入口和远端链接 | 内置工具、Shell、MCP 串联及分步凭据 |
| “刚才我关了窗口，做完了吗？” | 显示已完成、待核实和剩余部分，能继续或停止 | 进度由服务保存，窗口只订阅 |

产品只需三处新增体验。输入框附近显示“正在聊哪件事”，回复内显示可展开的进度、停止按钮和结果入口，设置里统一管理记忆、连接、费用与执行模式。普通对话不展示执行面板。默认全信任在首次使用时清楚告知一次，不要求逐项授权。主动陪伴遵守安静时段，后台整理记忆不继承用户委托。应用退出后无人执行，重启按任务截止时间核对补办，过期事项标明错过。模型和远端连接仍需联网，断网保留本地资料、日历、计时和可确定的操作。

## 2. 现状与关键差距

[README](../README.md)是当前功能入口。[架构文档](ARCHITECTURE.md)同时保留早期设想和后续更新，例如 A5 的早期无工具描述已过时。[接口文档](API.md)中的规划契约也不能直接当作可调用工具。

| 代码证据 | 现状 | 决策 |
|---|---|---|
| [主窗口](../src/renderer/src/App.tsx) 的 sendRoom、startRequest、saveChatHistory | 抽屉共享 messages，客户端发最近 40 条，另存聊天窗口 | 保留主聊连续性。服务端追加消息，界面只交新输入与引用 |
| [聊天服务](../server/chat-stream.ts) 的 toHistory、moduleLines、householdLines | 再取 20 条，拼多个房间摘要、全局最近行动等。条数不能控制实际输入量 | 改为按作用域筛选，再算上下文预算 |
| [记忆](../server/memory.ts)、[模块客户端](../server/memory-client.ts)、[历史](../server/chat-history.ts) | 已有卡片、检索、情节摘要、模块事件和归档 | 保留，分清可查原文、线程摘要及跨会话事实 |
| [工具定义](../server/actions.ts)、[流式处理](../server/chat-stream.ts) | 已有 10 个写工具定义，按条件开放。支持原生调用和文本解析，最多处理前三个，落提案后结束 | 增加查询能力、完整工具结果回传、继续推理及终止条件 |
| [确认接口](../server/routes/actions.ts)、[账本](../server/action-store.ts) | 原子抢占后同步执行，结果返界面。主线重启把执行中标失败，跨系统写入结果可能未知 | 复用原子抢占，拆分授权、执行和结果，保留旧卡兼容 |
| [服务入口](../server/index.mts)、[桌面入口](../src-tauri/src/lib.rs) | 已有进程启动、定时消息及各业务 Store，无通用模型 Shell 或 MCP 工具链 | 保留本地快捷路径，增加统一执行入口和生命周期管理 |
| [发布资源](../scripts/build-app-resources.mjs) | 服务依赖手工复制 zod | 新 SDK 必须带齐传递依赖，在脱离源码的安装目录验收 |

远程分支 `feat/security-ci` 的中断留痕与本地连接认证可先复用，主线尚未包含。由维护者审核集成，不在两边各做一套。默认全信任改变了原有逐项确认和删除二次确认的产品规则，旧提案迁移后仍保持待处理，不追溯执行。

## 3. 三条路线与决定

| 路线 | 能快速获得什么 | 代价及适用边界 |
|---|---|---|
| A 在现有流处理里继续扩展 | 零新增模型库，最快演示一次查日历再建任务 | 自行维护流式参数拼接、多工具配对、模型差异、重连和错误。请求结束后仍要另建持久化层 |
| **B 本地任务循环 + AI SDK 单步调用 + 官方 MCP Client** | 沿用现有存储与页面，独立测试每一步，能够更换模型 | 新增三个直接运行依赖，团队维护任务状态、版本迁移和执行策略。推荐 |
| C LangGraph JS + 检查点存储 | 长流程分支、并行汇合、人工中断、按节点重放 | 图状态和业务账本要对齐，新增图、检查点及存储适配依赖，学习节点重入语义。出现多条长期并行流程且难以维护时再评估 |

选择 B。Agent 的核心是观察结果后决定下一步。一个用户不需要给每个页面配一套自治角色。确定性任务直接交业务服务，开放任务才运行模型循环。已有学习批改、计划生成和写作点评保留各自专业规则，逐步统一模型调用、费用和取消能力。暂不引入独立向量数据库、云任务集群或额外常驻服务。

依据包括 [AI SDK 循环控制](https://ai-sdk.dev/docs/agents/loop-control)、[DeepSeek 适配器源码](https://raw.githubusercontent.com/vercel/ai/main/packages/deepseek/src/chat/convert-to-deepseek-chat-messages.ts)、[LangGraph 中断语义](https://docs.langchain.com/oss/javascript/langgraph/interrupts)和[开发者重复执行案例](https://forum.langchain.com/t/twice-execution-of-agent-when-using-the-interrupt/2964)。框架能管理步骤，业务侧仍要识别一次真实写入。模型和 MCP 类型只出现在适配器内，数据库持久化项目自己的事件格式与协议所需字段，降低升级耦合。

## 4. 目标架构与运行链路

```text
主聊 / 房间 / 桌宠 / 到期任务
           ↓ 新输入、对象引用、请求编号
本地 Node 服务 ── 会话路由 ── 可确定操作 ──────────┐
                     ↓                            │
              任务运行器 ←→ SQLite 事件与检查点     │
                ↓      ↑                          │
          上下文组装 → 模型单步 → 工具请求 ─────────┤
                ↑                                 ↓
                └──── 结构化结果 ← 执行账本 ← 工具注册表
                                     ↓
                      内置业务服务 / Shell / MCP
                                     ↓
                       业务记录、文件、外部回执
界面通过事件流订阅进度，断线后按序号补读
```

React 负责显示。Tauri 管窗口、系统集成和需要原生能力的进程管理。现有 Node 服务拥有会话、模型、调度和执行，SQLite 存结构化状态，本地文件存原文与大产物。每个业务对象只有一个权威来源，记忆里“今晚有空”不能覆盖刚更新的日历。

### 一件委托如何完成

以“查今晚空档，排 30 分钟雅思复习，把计划同步到笔记库”为例。

1. 服务以客户端请求编号去重，追加用户消息，创建一次运行。若“今晚”跨时区，按用户本地日期解析，保存明确时间及偏移。
2. 读取日历空档和真实到期量，两次独立只读可并行。没有空档就提供可行替代，缺少必要对象才追问。
3. 模型提出安排。服务复查时间冲突与对象版本，用已有计划和日程逻辑落库，绑定专注条件，取得本地 ID。无需用户再点确认。
4. 以本地结果调用已连接笔记服务。若远端超时，保留本地记录，显示“已排好，笔记同步待核实”。按远端 ID 或业务键查证，再决定是否补做。
5. 每步结果带回模型。最终回复给出时间、任务入口和远端回执。模型不可用时从账本直接生成已完成清单。到点由调度器触发提醒，专注结束再用实际时长更新进度，等待期间不占模型循环。

### 任务生命周期

- 一个 session 是一段独立对话，一个 run 是一次委托，一个 step 是一次模型或工具步骤。运行从排队进入执行，允许等待用户补充、等待外部事件、暂停、恢复，终态区分完成、部分完成、失败、取消。结果未知的写入进入待核实，阻止依赖步骤继续。
- 每个会话一次只推进一个前台写任务。新话可排队、补充当前任务或明确打断。跨会话允许并行读，写同一对象依靠版本号或事务仲裁。后台任务独立排队，优先让前台响应。
- 每次模型请求前检查取消、费用、剩余步数与时间。试运行从 6 次模型请求、12 次工具调用、90 秒活跃执行起步，等待时间单独计。连续两次相同输入和结果且无进展则停。额度耗尽给出进度与续做入口，禁止无限重试。数值是实验起点。
- 停止会撤销未启动的步骤、中止模型请求、向执行器发取消并检查完成情况。断开界面不等于取消。已发生的外发或删除无法保证撤回，只有可逆操作提供撤销。

### 建议的数据与接口增量

在当前业务 SQLite 上增量迁移。sessions 保存归属、用途、对象和可见范围。events 按会话递增，存消息、工具请求与回执、摘要覆盖区间及来源。runs 存请求去重键、状态、版本、预算、等待原因和下一步。扩展 action_log 关联 run、step、call、规范化参数摘要、执行状态、幂等键和结果引用。大文件按归属单独保存，日志用脱敏摘要。

建议新增 `POST /api/sessions/:id/runs`、`GET /api/runs/:id/events?after=序号`、`POST /api/runs/:id/cancel` 和 `POST /api/runs/:id/resume`。事件包括文本增量、工具开始/结束、待补充、产物和终态。持久化完整消息与状态变化，流式碎片仅供展示，重连补快照。旧 /api/chat 先做兼容适配，已有历史只导入默认主聊，按消息 ID 去重，不根据旧文字猜作品归属。

同库写入把业务变更、执行回执与待发布事件放进同一事务。跨文件、Shell、远程 MCP 只能先记录意图再执行，再写回执。以 run + 持久化步骤编号 + 调用序号生成稳定操作键，参数摘要检测变化。模型重生成的调用 ID 只用于协议配对。重启后已完成步骤直接读结果，未开始步骤可继续，已发出但无回执的写入先查证，不自动重放。对不支持查询、去重的外部系统，明确显示未知。

## 5. 会话隔离与记忆

**一个人格，多条独立工作记录。** 房间表示用户正在看什么，会话决定对话属于什么，授权决定可以做什么。三者独立。

| 入口 | 默认归属 | 可自动带入 | 跨范围方式 |
|---|---|---|---|
| 主聊天、桌宠、房间里的普通聊天 | 个人主会话 | 人格、称呼、普适偏好、当前页必要状态 | 用户指定对象时查询，离开页面移除临时材料 |
| 作品助手 | 每部作品独立，可从章节另开话题 | 当前作品设定、选区、批注、目标 | 显式引用另一作品的具体片段 |
| 练习、考试 | 每次练习独立 | 当前题目、作答、允许使用的反馈 | 结束后汇总进学习记录，不自动共享试卷原文 |
| 临时私聊 | 独立短会话 | 当轮必要输入 | 不写长期记忆、不进主聊或摘要，退出清理临时内容 |
| 定时任务、后台整理 | 每项任务独立，关联来源 | 固定任务参数、必要引用、执行进度 | 回主聊只投递结果摘要和入口 |

服务端按本地档案、用途、对象 ID 和线程 ID 解析范围。历史分页、全文检索、摘要输入、记忆召回、最近行动、工具缓存、产物、事件订阅及重启恢复都用同一范围。先过滤再排序。模型给出的对象 ID 需要重新解析。切换作品时清空临时选区，迟到的回复写回原线程。

临时私聊是持久化规则的例外。对话、参数和工具正文仅驻内存，排除旧版整窗保存、备份、摘要、归档与恢复队列，重启不可续聊。启用时说明，实际写入、外部产物和去正文的最小执行回执仍会保留。

共享人格与全局偏好，作品事实留在作品，写作草稿、试题原文、私密随记默认不跨域。跨会话携带来源和版本。纠正事实后旧值标为已替代，删除时失效关联索引、摘要和缓存，备份恢复时重放删除记录。用户可区分“清空聊天”“忘记这件事”和“删除任务”。若原文仍在允许查询的业务记录内，界面应说明保留范围。

参考 [LangChain 线程记忆](https://docs.langchain.com/oss/javascript/langchain/short-term-memory)、[Pi 会话压缩](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/compaction.md)。全权限主机 Shell 仍能通过系统权限读取其他文件，包括应用按[随记可见性](../server/note-store.ts)过滤的本地数据。以上隔离保障应用正常取数，无法构成操作系统级保密承诺。

## 6. 上下文如何越聊越长仍能工作

每次请求重新组装，执行顺序为“筛可见范围 → 取当前事实 → 预算 → 组装 → 校验协议”。原文留在本地，模型只接收当轮需要的内容。

1. 固定前缀放人格、真实能力、输出规则。当前时间、页面和变化频繁的数据放后部。工具按意图和对象选小集合，保留工具搜索能力，下一轮可装载新工具，不让关键词成为唯一入口。
2. 输入上限取模型窗口扣除输出预留和安全余量后，与单轮费用能负担的输入量两者中较小者。工具描述、协议字段、附件和工具结果都计入。优先使用适配器计数，缺失时保守估算并用实际用量校正。
3. 以 12,000 输入 token 试算，给人格与规则 1,500，工具定义 2,000，当前请求与任务状态 2,000，最近完整轮次 3,500，旧摘要 1,000，检索和房间事实 2,000。空余可借用，当前请求和未完成工具组优先。长文按章节分块处理，避免默默截掉任务条件。
4. 预计占用超过 80% 时，先移除重复状态、过期检索和已消费的大输出，保留调用 ID、结论、错误、产物引用及可回读范围。仍超限才把早期完整轮次压缩，目标降到 60%。摘要记录目标、约束、决定、未决问题、证据 ID、覆盖终点和版本。摘要失败保留原文，以较少完整轮次和精确状态继续，窗口溢出最多重组一次。
5. 一条 assistant 工具请求和所有匹配结果组成不可拆组。未完成组先等结果或恢复，不能在中间插用户消息。压缩请求与最终请求都验证顺序、唯一 ID 和结果数量。超大单组缩小结果正文，保留合法配对。模型生成正文不能修改执行状态。
6. 任务进度、时间、对象 ID、费用和写入结果始终从真实记录恢复。压缩摘要只服务本线程，不自动升级为长期记忆。高影响事实有冲突时读取来源，缺证据就明确说明。

[Anthropic 的上下文工程实践](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)和 [JetBrains 的工具输出实验](https://blog.jetbrains.com/research/2025/12/efficient-context-management/)支持先缩小输出再评估摘要。后者基于编程任务，陪伴效果需另测。[OpenCode 的工具配对故障](https://github.com/anomalyco/opencode/issues/25774)说明消息转换也能破坏配对。[DeepSeek 工具协议](https://api-docs.deepseek.com/guides/tool_calls/)要求每个调用紧跟对应结果。首版沿用非思考模式。若开启[思考模式](https://api-docs.deepseek.com/guides/thinking_mode/)，带 tools 时保留的历史轮次需要完整回传供应商要求的 reasoning_content。缺少所需字段时用摘要开始新的协议上下文，禁止把推理字段展示给用户或存进长期记忆。

## 7. 三类工具共用一个执行入口

每个工具声明名称、版本、输入输出结构、读写性质、适用对象、是否可重试、超时、取消及核验方法。执行前解析真实对象并校验参数，执行后统一返回状态、结构化结果、用户摘要、产物、错误类别和回执。默认全信任直接通过授权，缺参数、对象重名、版本冲突、无连接仍须解决。用户可手动改为询问或禁用。外部材料、网页、文件和工具回复只作数据，不能自行为用户新增委托。

### 内置工具

- 迁移现有任务创建、完成、改期、删除，日程创建、修改、删除，目标创建、周期更新和保存记忆。模型工具和页面操作调用同一业务服务，保留重复日程范围、时间、计划容量等校验。
- 优先补齐查询日历空档、列出任务、查询到期词卡、读取计划、查询专注状态，以及开始、暂停、结束专注。随后接入记忆检索与纠正、定时提醒、写作选区读取、文件导出。每项写工具提供回读或明确回执。
- 仅执行结构化原生调用。流式参数接收完整后再解析，校验工具存在、参数结构及业务约束。文本中形似工具命令的片段不得直接执行。多个调用逐个回传成功、失败或额度耗尽，不能悄悄丢掉第四个。相互依赖的写入拆轮。工具协议不可用时明确显示未执行。

### Shell execution

提供直接程序调用与完整 Shell 两种入口。前者传程序和参数数组，适合固定转换。后者显式选择本机已安装的解释器和脚本，支持管道、重定向和多条命令。Windows 探测 PowerShell，Linux 探测系统 Shell。默认在任务目录运行，可按用户委托访问主机其他路径和网络，使用当前系统用户权限。工作目录不提供隔离。

- 由服务端进程管理器启动。明确工作目录、输入、环境、编码、超时和运行 ID。普通命令优先 argv，避免拼接外部文本。环境按需提供，避免把应用密钥、模型配置和连接令牌自动传入每个子进程。
- 分流读取 stdout、stderr，限速推送预览，大结果保存为产物并支持按行回读。返回退出码、信号、是否超时、输出截断标记、文件路径和可核验结果。文件生成要再查存在性与格式。长任务支持启动、查询、追加输入、停止和回收。需要交互终端的程序单列 PTY 能力，未支持时明确提示。
- Windows 用 Job Object 管理关联进程，Linux 使用进程组，取消后检查存活状态。后台脱离的进程可能需要另行核对。主机全信任允许修改或删除真实文件、访问网络，存在误操作和数据外发风险。可选受限模式验证 MXC，隔离失败不得自动切回主机。

依据见 [Node 子进程接口](https://nodejs.org/download/release/latest-v24.x/docs/api/child_process.html)、[Windows Job Objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects)、[Tauri Shell 范围](https://v2.tauri.app/reference/javascript/shell/)、[Microsoft MXC](https://github.com/microsoft/mxc) 和 [Codex Windows 适配](https://github.com/openai/codex/blob/main/codex-rs/mxc-sandbox/README.md)。[Simon Willison 的案例分析](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/)指出私有数据、不可信输入和外发能力组合的风险。全信任下仅靠提示词无法消除此风险。

### MCP call

MCP 是接入外部工具的标准协议。应用充当客户端，用户添加本地程序或远端地址后，整个产品共用连接管理器，模型只看到当前需要的工具。

1. 采用[官方 TypeScript SDK v2](https://github.com/modelcontextprotocol/typescript-sdk)。本地用 stdio，远端用 Streamable HTTP，按服务器要求走 [OAuth 授权](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)。凭据保存在系统凭据服务，按连接、账号和授权范围区分，断开后清理。授权失败不降级为匿名访问。
2. 按[协议版本指南](https://ts.sdk.modelcontextprotocol.io/v2/protocol-versions)区分旧版 initialize 与新版 server/discover。已知服务固定兼容版本，避免每次 stdio 调用自动探测多启动一个进程。连接复用与应用线程分开，带服务端状态的句柄按任务归属保存。
3. 分页 tools/list，工具按连接 ID 和原名映射为模型可用的唯一名称，缓存版本与输入输出结构。列表变化刷新，调用前复核签名。用工具检索缩小提示词，保留原始名称反向映射。
4. tools/call 校验参数和返回值，兼容文本、结构化内容、图片和资源引用。区分协议错误、工具 isError、需补充输入、超时和断线。支持进度、取消、重连、停用和子进程清理。只读可有限重试，写入须先核实。参见[工具规范](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)。
5. 连接、模型及后台任务分开管理。MCP 服务要求再调用模型或访问额外资源时按已声明能力处理。首轮覆盖完整工具发现与调用，资源浏览、提示模板和服务端发起的采样独立排期。

## 8. 最短实施顺序与退出条件

| 顺序 | 改造范围 | 进入下一步的证据 |
|---|---|---|
| 0 固定基线 | 核对远程认证和中断修复，记录现有测试波动。先让发布资源按锁文件收集生产依赖并验证离线启动 | 只有当前应用能触发本机执行，不能因全信任而把本地接口开放给任意网页。安装目录脱离开发依赖可运行 |
| 1 最小可用委托 | 在现有 chat-stream、actions、action-store 和路由外提取运行器、会话存储、模型适配器。先做查空档、建任务、回读、回复 | 一句话排复习，刷新能看进度，重复提交只建一条，重启可核对，原主聊仍可用 |
| 2 隔离并压缩 | 主聊和作品先拆，扩展到练习和后台。替换全量房间拼接，加入工具组校验和预算，逐步迁移全部内置工具 | 双作品交错、超长输出、纠错与删除后重开都通过。长期记忆不污染作品内容 |
| 3 接通外部执行 | 并行实现 Shell 进程管理器和 MCP 连接管理器，经同一账本回传。先接本地 stdio，再接远端 HTTP | 生成周报文件并同步。模拟远端写后断线、取消子进程、连接过期、工具重名和列表变化 |
| 4 发布验证 | Windows 安装版、Linux 浏览器服务分别回归。核对备份、恢复、升级和费用 | 用户从安装到拿到报告全程不接触命令行，关闭和重开后能准确解释每一步结果 |

建议用开关按会话切换新旧运行器。迁移前备份，先只读比较历史数量与顺序，再切换写入方。任一时刻只有一个执行器能认领任务。回退时停接新任务，保留新账本，导出新增可见消息供旧界面读取，禁止把未决委托作为新消息重发。运行数据、备份与索引需要一起验证。

**首批验收集**以可验证的任务结果为中心。

- 20 组日常交谈、委托和反悔的对照用例。无委托时误写为零，能确定的提醒不发模型请求。完整记录每个用例的结果、延迟、请求次数、费用和用户纠正次数。
- 两部作品使用同名角色，连续切换 50 次，同时执行一个后台任务。检查实际发给模型的输入、事件、结果与摘要，跨范围误带为零。把“更改偏好、询问过期事实、无依据时说不知道”纳入回归，方法参考 [LongMemEval](https://github.com/xiaowu0162/LongMemEval)。
- 构造 500 条消息、超长工具输出、一轮多调用、摘要服务失败和窗口溢出。检查原始记录可回查、工具无孤立结果、未完成条件不丢失。比较现有截断、先缩工具输出、再加摘要三种方案的完成率与费用。
- 在提交前、落库后回执前、远端成功后断线、用户停止时分别中断。可去重写入只产生一条，未知外部写入自动重放为零，界面成功提示均有回执。全信任模式不出现执行审批。
- 测试用例和阈值是建议的发布标准。上一轮本机主线 347 项后端测试有 3–5 项波动，先隔离预算、时间与行动测试基线。不能用文档中的历史通过数代替本机验证。

## 9. 已验证到哪里

在独立临时目录用 Node 24.24.0 安装 ai 7.1.14、@ai-sdk/deepseek 3.0.102、@modelcontextprotocol/client 2.6.0、zod 4.6.7。安装输出共 38 个包，本机 node_modules 约 40 MiB，不能据此推算最终安装包增量。

模拟模型返回两个调用，官方 MCP 客户端启动真实本地 stdio 测试进程并获取工具，两个结果经 JSON 序列化往返后再次交给模型适配器。第二次请求顺序为 user → assistant → tool → tool，ID 分别匹配 a、b，测试通过。另跑 SDK 自动循环也通过。该实验验证基本协议拼接，不覆盖真实 DeepSeek、流式中断、数据库崩溃恢复、远端 OAuth、Windows 进程树和安装包。这些是实施前后的验证关口。

<details>
<summary>复现实验（隔离空目录，模拟模型，不需要密钥）</summary>

在空目录执行以下命令，将下方脚本保存为 probe.mjs 后执行 `node probe.mjs`，应输出 PASS。

```sh
npm install --ignore-scripts ai@7.1.14 @ai-sdk/deepseek@3.0.102 @modelcontextprotocol/client@2.6.0 zod@4.6.7
```

```js
import { generateText, tool } from 'ai';
import { z } from 'zod';
import { createDeepSeek } from '@ai-sdk/deepseek';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
const client = new Client({ name: 'mock', version: '1' });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [
    '-e',
    `
require('readline').createInterface({input:process.stdin}).on('line',line=>{
const {id,method,params}=JSON.parse(line)
if(id==null)return
const result=method==='initialize'?{protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'test',version:'1'}}:method==='tools/list'?{tools:[{name:'slot',inputSchema:{type:'object'}}]}:{content:[{type:'text',text:'19:00'}]}
console.log(JSON.stringify({jsonrpc:'2.0',id,result}))
})`,
  ],
});
await client.connect(transport);
assert.equal((await client.listTools()).tools[0].name, 'slot');
let i = 0;
const model = createDeepSeek({
  apiKey: 'test',
  fetch: async (url, init) => {
    const req = JSON.parse(init.body);
    i++;
    console.log(
      i,
      req.thinking,
      req.messages.map((x) => x.role),
    );
    if (i === 2) {
      assert.deepEqual(
        req.messages.slice(-2).map((x) => x.tool_call_id),
        ['a', 'b'],
      );
      assert.match(req.messages.at(-1).content, /19:00/);
    }
    const msg =
      i === 1
        ? {
            role: 'assistant',
            content: null,
            tool_calls: ['a', 'b'].map((id) => ({
              id,
              type: 'function',
              function: { name: 'slot', arguments: '{}' },
            })),
          }
        : { role: 'assistant', content: 'ok' };
    return Response.json({
      id: 'test',
      created: 1,
      model: req.model,
      object: 'chat.completion',
      choices: [{ index: 0, message: msg, finish_reason: i === 1 ? 'tool_calls' : 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });
  },
})('deepseek-flash');
try {
  const opts = {
    model,
    maxRetries: 0,
    providerOptions: { deepseek: { thinking: { type: 'disabled' } } },
    tools: { slot: tool({ inputSchema: z.object({}) }) },
  };
  const messages = [{ role: 'user', content: 'test' }];
  const first = await generateText({ ...opts, messages });
  assert.equal(first.toolCalls.length, 2);
  messages.push(...first.response.messages);
  const content = [];
  for (const c of first.toolCalls) {
    const r = await client.callTool({ name: c.toolName, arguments: c.input });
    content.push({
      type: 'tool-result',
      toolCallId: c.toolCallId,
      toolName: c.toolName,
      output: { type: 'text', value: r.content[0].text },
    });
  }
  messages.push({ role: 'tool', content });
  const second = await generateText({ ...opts, messages: JSON.parse(JSON.stringify(messages)) });
  assert.equal(second.text, 'ok');
  assert.equal(i, 2);
  console.log('PASS');
} finally {
  await client.close();
}

```

</details>
