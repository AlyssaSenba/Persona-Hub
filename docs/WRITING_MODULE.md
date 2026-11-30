# WRITING_MODULE — 写作模块设计（v0.1）

> 状态：**Phase 1–3（含侧栏 AI、写作摘要、复盘）已实现（2026-11-24）**。日期：2026-11-22，更新 2026-11-24。
> 依据：用户 2026-11-22 的 23 个选择 + 4 个补充确认；2026-11-24 三本导入与规划层扩展。
> 关联：[PRD](PRD.md)、[ARCHITECTURE](ARCHITECTURE.md)、[MEMORY](MEMORY.md)、[MEMORY_MODULES](MEMORY_MODULES.md)、[STATUS](STATUS.md)。

## 0. 一句话

新增一个 **「写作」房间**：书架选作品，工作区一次只打开一本；左边是这本作品的结构树，中间是正文编辑器，右边按需打开设定、情节、输入、笔记、AI。**作品之间数据、搜索、AI、导出全部隔离**；不做第三方插件，不做修订 UI，不把多本小说混在一起。

## 1. 目标与非目标

### 目标

- 日常写小说/文学：新建作品 → 卷/章/场景 → 写正文 → 自动保存 → 导出 Markdown。
- 多作品：书架管理，现在就有多本，以后更多；工作区一次只开一本。
- 小说需要的基本结构：卷/幕、章、场景、节拍、场景规划状态、人物/地点/物品/势力/概念、简单情节线。
- 阅读作为「输入」的一部分：在读、摘抄（为什么抄）、读完感受。
- AI 只在侧栏做**评论/编辑**和**头脑风暴**；不自动续写、不改正文。
- 本地优先：SQLite 是真相源，Markdown 可导出/备份；断网可用。
- 页面简洁：不把「输入/酝酿/产出/回看」做成四个并列大模块，而是同一个工作区里的视图/页签。

### 非目标（第一版明确不做）

- 剧本/screenplay（slugline、页数估算）。
- 论文/引用管理、LaTeX、学术导出。
- 多人协作、云同步、账号。
- 移动端/iOS。
- 第三方插件系统。
- 修订历史 UI（用户明确“先不做”；只保留自动保存、备份、Markdown 导出）。
- 自动续写、自动改写正文、AI 自动执行。
- 复杂时间线/关系图谱/情节洞检测。
- 导入 Scrivener/DOCX（导出先做；导入后续再评估）。

## 2. 已定决策

| 问题 | 决定 |
|---|---|
| 定位 | 长篇小说/文学为主 |
| 入口 | 新房间「写作」 |
| MVP | 结构 + 编辑器 + 自动保存 |
| 和随记 | 原计划迁移；用户确认**没写过随记**，因此不做迁移，现有「随记」房间保留 |
| 结构 | 项目 → 卷/幕 → 章 → 场景；支持单文档短篇 |
| 大纲 | 场景内“节拍”+ 可选大纲板 |
| 规划状态 | Fixed / Flexible / Undefined |
| 真相源 | SQLite 主 + Markdown 自动导出/备份 |
| 修订 | 先不做 UI |
| 字数 | 字数 + 每日目标/连续天数 |
| 导出 | Markdown/TXT |
| Codex | 目标范围完整；分两期落地 |
| Codex 深度 | 关系、外貌、动机、自定义字段 |
| 情节 | 第一版简单情节线 |
| 编辑器 | Markdown/纯文本 CodeMirror |
| AI 角色 | 评论/编辑 + 头脑风暴（不做续写/共写/选中改写） |
| AI 上下文 | 当前场景 + 大纲/节拍 + 关联人物/地点 + 前情摘要 |
| AI 边界 | 允许大管家读正文，但按作品隔离 |
| AI 触发 | 只侧栏聊天 |
| 插件 | 先用内部房间/模块，不做第三方插件 |
| 顺序 | 结构+编辑器+保存（含 Markdown 导出）→ 人物/阅读 → AI/复盘；修订不做 |
| 翻译器 | 独立模块，以后做 |

## 3. 信息架构

### 3.1 书架（Library）

书架是写作房间的默认页，只负责“选作品”，不展示任何作品的章节树。

```text
写作
├─ 搜索作品
├─ 新建作品
├─ 作品卡（多本小说 + 以后更多）
│   ├─ 书名
│   ├─ 类型/状态
│   ├─ 当前字数 / 目标字数
│   ├─ 最近编辑
│   └─ 颜色/图标
└─ 归档（折叠）
```

- 作品卡按“最近编辑”排序，可置顶。
- 新建作品：书名、类型（小说/短篇/散文）、目标字数（可选）、颜色；默认空白模板。
- 归档不是删除；删除要二次确认，且先备份。
- 卡片右侧「归档」「删除」两个入口（2.151 起），归档区每条也能删除；删除确认框会写明“正文/章节/节拍/设定/阅读都会删掉、不能撤销，只收起请用归档”。
- 书架不显示“所有作品的场景树”；要看结构就打开一本。

### 3.2 工作区（Workspace）

```text
顶栏：← 书架    《作品名》    [切换作品 ▾]    [搜索本作品]    [AI]    [更多]
左栏：本作品的 卷/幕 → 章 → 场景 树（可折叠、可拖拽，支持跨章/跨卷移动）
中栏：场景标题 + 规划状态 + 节拍 + 正文编辑器
右栏：设定 | 情节 | 大纲 | 输入 | 笔记 | AI（按需切换；大纲板可拖场景换章/排序）
底栏：场景/章/作品字数 · 今日目标 · 保存状态
```

- **一次只载入一本作品**；切换作品 = 整体换工作区，不是在一个树里混三本。
- 左栏只显示当前作品；看不到别的作品，天然不混。
- 右栏是页签，不是四个并列房间；“输入/酝酿/产出/回看”映射到这些页签和编辑器。
- 专注模式：隐藏左右栏，只留正文；Esc 退出。
- 空状态：没有作品 → 新建；作品没有场景 → “新建第一章/第一个场景”。
- 新建卷/章/场景、改名、作品设置（作品名/目标字数/每日目标/作品简介）、每日目标都用正式对话框（`WritingDialogs.tsx`，2.149），不再 `window.prompt`；Esc/遮罩/× 关闭，Enter 确认。

### 3.3 四区怎么落

| 四区 | 落在哪 |
|---|---|
| 输入 | 右栏「输入」页：在读、摘抄、为什么抄、读完感受 |
| 酝酿 | 右栏「笔记」+「设定」+ 场景「节拍」/可选「大纲」板 |
| 产出 | 中栏正文编辑器 |
| 回看 | 底栏字数/目标 + 右栏「复盘」（后续）+ 导出 |

**不做四个并列大模块**；否则每个都半成品，页面也会变重。

## 4. 页面简洁原则

1. **一次只开一本作品**：书架与工作区分开，工作区不出现“全部作品”的树。
2. **三栏 + 页签**：左树、中编辑器、右检查器；高级内容折叠。
3. **渐进披露**：人物卡先显示名称/别名/简介/标签；关系、外貌、动机、自定义字段放“更多字段”。
4. **首屏先能写**：新建作品后直接落到第一个场景，不先弹一堆设置。
5. **主界面只用中文**：英文/Scrivener 术语放词典和悬浮解释。
6. **少即是多**：顶栏只保留书架、作品切换、搜索、AI、更多；导入/导出/作品设置/归档放“更多”。

## 5. 写作词典（术语解释）

### 5.1 原则

- 主界面用大白话：作品、卷/幕、章、场景、节拍、设定、情节线、草稿、导出。
- 英文/其他软件术语只在**词典**和**悬浮解释**里出现，不进入主按钮。
- 第一次进入写作房间时，用 3 步引导：作品 → 章 → 场景/节拍；每步一句话。
- 每个面板标题旁一个 `?`，点开直接定位到对应词条。
- 设置里可关“新手提示”；关掉后只保留 `?` 入口。

### 5.2 术语对照表

| 界面用词 | 大白话 | 别的软件叫 |
|---|---|---|
| 作品 | 一本小说/一个写作项目 | Project |
| 卷/幕 | 大段落，可跳过 | Part / Act |
| 章 | 章节 | Chapter |
| 场景 | 一个连续时间、地点的小段；写作的最小单元 | Scene |
| 节拍 | 场景里发生的一件事/一个转折；写作提示卡 | Beat |
| 设定库 | 人物、地点、物品、势力、概念的总称 | Codex |
| 人物卡 | 这个人的外貌、动机、关系 | Character |
| 地点卡 | 这个地方长什么样、谁在这里 | Location |
| 情节线 | 主线/支线 | Plotline |
| 时间线 | 事件先后顺序 | Timeline |
| 草稿 | 正在写的版本 | Draft |
| 快照 | 某一刻的备份 | Snapshot |
| 导出 | 生成 Markdown/TXT 成稿 | Compile / Export |
| 文稿树 | 左边那棵目录树 | Binder（Scrivener） |
| 卡片墙 | 场景卡片视图 | Corkboard（Scrivener） |
| 大纲表 | 表格形式的大纲 | Outliner（Scrivener） |
| 检查器 | 右边详情面板 | Inspector（Scrivener） |
| 正典/既定事实 | 已经定下、不能随便改的设定 | Canon |
| 视角 | 这一段是谁的眼睛在看 | POV |
| 人物弧线 | 这个人物从头到尾的变化 | Character arc |
| 梗概 | 一段话讲清这一章/场景发生什么 | Synopsis |

### 5.3 实现

- 词典数据放 `src/renderer/src/writing/glossary.ts`（静态，不进数据库）。
- 字段：`term`、`aliases`（英文/Scrivener/Novelcrafter）、`plain`（大白话）、`here`（我们这里对应什么）、`example`。
- 搜索：按 term/alias 过滤；点击词条展开。
- 不做后端接口；不占记忆/提示词。

## 6. 多作品隔离

### 6.1 数据

- 所有写作表都带 `project_id`；所有查询必须带当前 `project_id`。
- 唯一约束用 `(project_id, ...)`，例如 `(project_id, chapter_id, sort_order)`。
- 不允许“默认作品”或“全局作品”查询；API 路径必须带项目 id。
- 删除/归档作品时按 `project_id` 级联；删除前备份。

### 6.2 AI

- 写作房间的 AI 只读**当前作品**。
- 全局聊天的大管家：
  - 默认只读各作品的**摘要**（书名、类型、字数、最近场景、人物名单）；
  - 正文只读**当前打开的那本**，且用户已开启“大管家可读正文”；
  - **永远不把 A 的正文带进 B 的上下文**；摘要必须带作品名标签。
- 不在写作房间之外自动加载整本小说。

### 6.3 搜索

- 默认“搜索本作品”。
- “搜索全部作品”是显式按钮，结果必须标注作品名；点击后跳到对应作品。
- 不做“全部作品混合列表”作为默认视图。

### 6.4 导出

- 一次只导出一本作品；文件名带作品名与日期。
- 不提供“全部作品合并导出”。

### 6.5 系列/共享宇宙

- 当前三本**不是同一世界观**，因此不做共享 Codex。
- 以后若同系列：显式“复制设定到另一本”或“只读共享”；默认不共享，避免 A 的人物跑进 B。

## 7. 数据模型

数据库：**复用 `memory.sqlite`**（与专注/任务/日历/外语/随记一致），新增 `writing_*` 表；备份时随 `memory.sqlite` 一起走。写作数据变大后再评估拆 `writing.sqlite`。

### 7.1 表

```sql
writing_projects(
  id text primary key,
  title text not null,
  kind text not null,              -- novel | short | essay
  status text not null,            -- drafting | revising | done | archived
  target_words integer not null default 0,
  daily_goal integer not null default 0,
  color text not null default '',
  summary text not null default '',
  created_at text not null,
  updated_at text not null,
  archived_at text
)

writing_parts(
  id text primary key,
  project_id text not null,
  title text not null,
  sort_order real not null,
  created_at text not null,
  updated_at text not null
)

writing_chapters(
  id text primary key,
  project_id text not null,
  part_id text,
  title text not null,
  synopsis text not null default '',   -- 梗概（AI 整理）
  notes text not null default '',      -- 作者备注/演出指令，不进正文
  status text not null default 'draft',
  tags text not null default '[]',
  sort_order real not null,
  created_at text not null,
  updated_at text not null
)

writing_scenes(
  id text primary key,
  project_id text not null,
  chapter_id text not null,
  title text not null,
  content_md text not null default '',
  synopsis text not null default '',
  notes text not null default '',
  planning_state text not null default 'flexible', -- fixed | flexible | undefined
  status text not null default 'draft',
  tags text not null default '[]',
  font_ranges text not null default '[]', -- JSON [{from,to,size}]，区间字号，不进正文
  word_count integer not null default 0,
  sort_order real not null,
  created_at text not null,
  updated_at text not null
)

writing_beats(
  id text primary key,
  project_id text not null,
  scene_id text not null,
  text text not null,
  done integer not null default 0,
  sort_order real not null,
  created_at text not null,
  updated_at text not null
)

writing_daily_stats(
  project_id text not null,
  day text not null,                -- 本地 YYYY-MM-DD
  words integer not null default 0,  -- 当天正向新增字数
  updated_at text not null,
  primary key(project_id, day)
)

writing_readings(
  id text primary key,
  project_id text not null,
  title text not null,
  author text not null default '',
  status text not null default 'reading', -- reading | done | paused
  excerpt text not null default '',
  why text not null default '',
  reflection text not null default '',
  created_at text not null,
  updated_at text not null
)
```

Codex：

```sql
writing_codex_entries(
  id text primary key,
  project_id text not null,
  kind text not null,              -- character | location | item | faction | concept
  name text not null,
  aliases text not null default '[]', -- JSON array
  summary text not null default '',
  details text not null default '',    -- 外貌/动机/背景/服装/武器
  custom text not null default '{}',   -- JSON object
  sort_order real not null,
  created_at text not null,
  updated_at text not null
)

writing_codex_relations(
  id text primary key,
  project_id text not null,
  from_id text not null,
  to_id text not null,
  kind text not null default '',
  description text not null default '',
  created_at text not null,
  updated_at text not null
)

writing_codex_scene_links(
  id text primary key,
  project_id text not null,
  entry_id text not null,
  scene_id text not null,
  role text not null default 'mentioned', -- pov | mentioned
  created_at text not null
)
```

情节线：

```sql
writing_plotlines(
  id text primary key,
  project_id text not null,
  title text not null,
  kind text not null default 'main', -- main | sub
  status text not null default 'active',
  color text not null default '',
  summary text not null default '',
  sort_order real not null,
  created_at text not null,
  updated_at text not null
)

writing_plot_events(
  id text primary key,
  project_id text not null,
  plotline_id text not null,
  scene_id text,
  title text not null,
  description text not null default '',
  sort_order real not null,
  created_at text not null,
  updated_at text not null
)
```

笔记/阅读/目标：

```sql
writing_notes(
  id text primary key,
  project_id text not null,
  text text not null,
  tags text not null default '',
  created_at text not null,
  updated_at text not null
)

writing_reading_items(
  id text primary key,
  project_id text not null,
  title text not null,
  author text not null default '',
  status text not null default 'reading', -- want | reading | finished | dropped
  progress text not null default '',
  rating integer,
  finished_thoughts text not null default '',
  created_at text not null,
  updated_at text not null
)

writing_excerpts(
  id text primary key,
  project_id text not null,
  reading_item_id text,
  text text not null,
  why text not null default '',
  locator text not null default '',
  tags text not null default '',
  created_at text not null,
  updated_at text not null
)

writing_sessions(
  id text primary key,
  project_id text not null,
  local_date text not null,          -- YYYY-MM-DD
  words_added integer not null default 0,
  started_at text not null,
  ended_at text,
  created_at text not null
)
```

索引：

- `(project_id, sort_order)` for parts/chapters/scenes/beats/plotlines.
- `(project_id, chapter_id, sort_order)` for scenes.
- `(project_id, type, name)` for codex.
- `(project_id, local_date)` for sessions.
- FTS5 见 §7.2。

### 7.2 搜索

- 建 `writing_fts(project_id unindexed, kind, ref_id, title, body, tokens, tokenize='unicode61')`。
- 写入时用与记忆层相同的中文 bigram 思路生成 `tokens`，查询用 bigram AND/OR；避免 `unicode61` 对中文整段失效。
- 所有查询 `where project_id = ?`；默认当前作品。
- 重建：`POST /api/writing/search/rebuild` 或启动时按需。
- 不把 `content_md` 全量复制进 FTS；只索引 `title + synopsis + content_plain` 的截断文本，控制体积。

### 7.3 字数

- 中文按汉字计数，英文按单词计数，数字/标点不计；`countWritingWords(text)` 纯函数，前后端共用。
- 场景保存时重算 `word_count`；章/卷/作品字数用 SUM 查询，不写冗余列（或缓存到 `writing_*` 的 `word_count`，按需）。
- 目标/连续天数按本地日期计算，和现有打卡逻辑一致。

## 8. 编辑器与自动保存

- 编辑器：CodeMirror 6，Markdown/纯文本；`markdown()` 语言包可选，先不做复杂语法高亮。
- 自动保存：停止输入 800–1200ms 写一次 SQLite；切场景/切作品/关窗前 flush。
- 保存状态：底栏“已保存/保存中/保存失败”。
- 大文档：CodeMirror 视口渲染；不要每次输入全量重渲染 React 树。
- 快捷键：`Ctrl+S` 立即保存；`Ctrl+Shift+F` 专注模式；`Esc` 退出专注。
- 排版偏好（2.161）：字号栏「排版」面板调行距（1.6–2.2）、段距（空行 0.5/1/1.6 倍）、段首缩进 2em、字体（宋体/黑体/等宽）；存 `localStorage['writing-type-prefs']`，只改显示、不改 Markdown/导出。
- 不做富文本；不做内联批注/修订。

## 9. Codex（设定库）

### 9.1 类型

- 人物 character
- 地点 location
- 物品 item
- 势力 faction
- 概念 concept
- 以后可自定义类型；第一版固定五类。

### 9.2 字段

- 通用：名称、别名、简介、描述、标签、自定义字段（JSON）。
- 人物：外貌、性格、动机、背景、人物弧线。
- 地点：外观、氛围、位置、相关人物。
- 物品：外观、用途、来历。
- 势力：目标、成员、关系。
- 概念：定义、规则、边界。

### 9.3 关系与场景

- 关系：A → B，类型（亲属/朋友/敌人/上下级/其他），描述；双向可选。
- 场景关联：手动把设定挂到场景；`role=pov` 或 `mentioned`。
- 第一版不做自动提及检测；后续用名字/别名做非 AI 扫描。
- 设定详情显示“出现在哪些场景”，可跳转。

### 9.4 UI

- 右栏「设定」：类型筛选 + 搜索 + 列表 + 详情表单。
- 详情表单分“基本信息 / 人物/地点字段 / 关系 / 出场场景 / 自定义字段”，默认只展开基本信息。
- 新建设定：输入名称 + 类型即可，其他字段后补。

## 10. 情节线（第一版简单）

- 情节线：标题、主线/支线、状态（进行中/已解决/搁置）、颜色、简介。
- 事件：标题、描述、关联场景（可选）、排序。
- UI：右栏「情节」列表 + 选中详情；不做时间线/关系图/自动检测。
- 写作时只作为背景，不强制每场景挂情节。

## 11. 阅读输入

- 右栏「输入」页，属于当前作品；不放全局阅读。
- 在读：书名、作者、状态（想读/在读/读完/弃读）、进度、评分。
- 摘抄：原文、为什么抄、页码/位置、标签；可关联设定或场景。
- 读完感受：一段话；可一键“收进笔记/随记”。
- 不做划线/OCR/网页抓取；手动输入。

## 12. 字数与目标

- 场景/章/作品的字数实时显示。
- 每日目标：作品级目标字数（默认 500，可关 0）；按本地日期统计净增字数。
- 连续天数：达到目标的连续天数；断一天重置。
- 会话统计：本次打开写了多少字；切作品/关窗结束。
- 不做排行榜/社交/推送。

## 13. Markdown 导出与备份

### 13.1 导出

- 一次导出当前作品。
- 目录：`data/exports/writing/<作品名>-<YYYYMMDD-HHmm>/`。
- 文件：
  - `index.md`：作品名、作者、简介、章节目录。
  - `01-卷名/01-章名/01-场景名.md` 或 `chapters/01-章名.md`（按结构）。
  - 每个场景保留标题、规划状态、正文；节拍默认不导出（避免把提示写进正文），可在导出选项里包含。
- 也支持单文件 `作品名.md`（章节用 `#`/`##` 分隔），方便复制。
- TXT：纯正文，无 Markdown 标记。
- 入口（2.152）：顶栏「更多 → 导出…」打开对话框选格式；导出中/成功/失败都有明确状态，成功给路径与文件数，失败可重试；导出前先保存当前场景。
- 范围（2.154）：导出对话框可选「整本 / 当前章 / 当前场景」；范围导出只写目标章/场，目录与单文件名带范围后缀，`index.md` 记「范围」，跨作品 id 直接报错。
- 完成后（2.157）：「复制路径」「打开文件夹」；`POST /api/open-path` 只允许打开 `DATA_DIR` 内的路径（文件用资源管理器定位），不提供任意路径打开。

### 13.2 备份

- 自动保存写 SQLite；现有每日备份已包含 `memory.sqlite`。
- 每日一次 Markdown 快照（按作品），保留最近 7 份；不是修订 UI，只是保险。
- 手动“立即备份”沿用现有备份；导出目录不进 Git。

## 14. AI 设计

### 14.1 角色

只做两件事：

1. **评论/编辑**：指出节奏、逻辑、人物一致性、视角、重复用词；引用原文；不改正文。
2. **头脑风暴**：给方向、设定、桥段、标题、冲突选项；由用户挑。

不做：续写、共写、自动改写、自动保存建议、自动执行任务。

### 14.2 上下文

写作房间 AI 只读当前作品：

```text
项目信息（书名/类型/目标/简介）
当前场景：标题、规划状态、正文（截断到预算）
当前场景节拍
当前章/前一场的摘要（不是全文）
关联的 Codex 条目（人物/地点/物品）
当前情节线（只给标题/状态，不给全部事件）
```

- 不把整本小说塞进去；不做全项目 RAG（第一版）。
- 不读其他作品；不读全局聊天/其他房间。
- 用户可手动勾选“把这段/这个设定也给它看”，但默认关闭。
- Phase 1 全局聊天只注入书架元信息（作品名/字数/场景数），不注入正文/设定/备注；写作侧栏 AI 是 Phase 3。

### 14.3 提示词边界

- “你是写作评论者，不是代笔；不要改写正文，只给具体意见。”
- “引用原文时只引用短句；不确定就说不确定。”
- “不要替用户决定剧情；给选项和理由。”
- “不要把其他作品的人物/设定带进来。”
- `R18` 单独开关；写作正文默认不进全局聊天/主动消息。

### 14.4 大管家读取规则

用户允许大管家读正文，但按作品隔离：

- 写作房间：当前作品全文（受 token 预算）。
- 全局聊天：各作品**摘要** + 当前打开作品的正文（仅当“可读正文”开启）；其他作品只有摘要。
- 记忆层：只写摘要/事件（如“完成 800 字”“新建作品”），**不把正文写进记忆卡片**；正文只在实时上下文里用。
- 搜索：默认当前作品；全局搜索显式。

## 15. 记忆层接入

- 新模块 manifest：
  - `id: 'writing'`
  - `namespace: 'rooms/writing'`
  - `events: writing.session`, `writing.scene.completed`, `writing.project.created`
  - `defaultShare: 'room'`
  - `defaultSensitivity: 'normal'`
- 事件只写摘要：作品名、场景名、字数、状态；不写正文。
- 大管家视角的 `householdLines()` 会看到 `rooms/writing` 的摘要卡，不会看到正文。
- 写作正文不写 `memory_fts`；避免正文进入普通聊天检索。
- 以后若要“写作项目记忆”（人物/设定摘要），单独设计，不混进用户生活记忆。

## 16. 实施分期

### Phase 1 — 能写（优先）**已完成（2026-11-23）**

- 书架：项目卡、新建/打开/归档/删除（二次确认）。
- 工作区：项目→卷/章/场景树、拖拽排序、添加/重命名/删除。
- 编辑器：CodeMirror、Markdown、自动保存、保存状态。
- 场景：标题、正文、简介、规划状态、节拍（增删改/完成）。
- 字数：场景/章/作品；底栏显示。
- 导出：Markdown/TXT（目录版 + 单文件）。
- 词典：静态词条 + `?` 抽屉 + 首次引导。
- 隔离：所有查询/导出带 `project_id`；测试多本不串。

实现文件：
- `src/shared/writing.ts`（字数/标签/纯文本工具）
- `src/shared/types.ts`（`Writing*` 类型 + `LabApi`）
- `server/writing-store.ts`（表/CRUD/排序/导出）
- `server/routes/writing.ts`（HTTP）
- `server/index.mts`（挂载）
- `src/renderer/src/components/WritingRoom.tsx` / `WritingShelf.tsx` / `WritingWorkspace.tsx` / `WritingTree.tsx` / `WritingEditor.tsx` / `WritingGlossaryPanel.tsx` / `writingGlossary.ts`
- `src/renderer/src/styles/writing.css`
- `tests/writing.test.mts`

### Phase 2a — Codex/情节线/大纲 **已完成（2026-11-24）**

- Codex：人物/地点/势力/概念/物品五类；别名、摘要、详情、自定义 JSON、关系、场景关联；右栏「设定」。
- 情节线：主线/支线、状态、颜色、简介；事件挂章节/场景；右栏「情节」。
- 大纲：章/场状态、标签、字数；右栏「大纲」按章列出场景。
- 窄屏：≤1300px 右栏改成顶部「规划」360px 抽屉，不挤编辑器（2.156 从 1180 提到 1300，1254 窗口正文从 351px 回到 681px）；宽屏常驻右栏。
- 专注：隐藏房间/书/场景/节拍顶栏与左右栏，左上浮动退出；字号条保留。
- 字号：未选中改全局（localStorage，默认 16，14–32）；选中文字改 `font_ranges` 区间（正文不改）。
- 搜索：顶栏「搜索」/`Ctrl+F`，只搜当前作品的章节/场景/梗概/正文；正文命中跳场景并选中首次出现。
- 导入：三本作品已进真实库，逐场 SHA256 报告 0 mismatch；`data/imports/2026-11-24T02-15-55/`。视觉小说的单句选择支已并回父场景正文（`——— A/B ———` 分隔），不再单独占场。

### Phase 2b — 目标/阅读（已完成 2.145）

- 阅读输入：在读/摘抄/为什么抄/读完感受；`writing_readings`，右栏「阅读」。
- 每日目标/连续天数：`daily_goal` + `writing_daily_stats`（本地日、正向 delta），顶栏今日/连续。
- 本作品搜索已完成（2.143，章节/场景/梗概/正文；Codex 搜索仍在「设定」页）。

### Phase 1 打磨 — 正式对话框（已完成 2.149）

- 新建卷/章/场景、改名、每日目标用单字段对话框；作品设置一次改作品名/目标字数/每日目标/作品简介（原来连弹 3 次 prompt，且没有简介入口）。
- Esc / 点遮罩 / 右上 × 关闭；Enter 确认（中文输入法组词时不提交）；空标题禁用确认；数字取整并夹到 ≥0。
- 写库仍走异步 action，不在对话框里同步写库；组件 `WritingDialogs.tsx`，样式 `.writing-dialog*`，测试 `tests/ui/writing-dialogs.test.tsx`。
- 删除/归档仍是 `window.confirm`；外语的 2 处 `window.prompt` 不在本模块范围。

### Phase 1 打磨 — 跨章/跨卷拖拽（已完成 2.150）

- 场拖到另一章（或章行/空场列表）= 移进该章；章拖到另一卷或「未分卷」= 换父级；同组内仍按原“换位”语义排序。
- `POST /api/writing/reorder` 的 `WritingReorderInput` 新增可选 `parentId`：章的 `partId`（null = 未分卷）、场的 `chapterId`；服务端校验父级属于本作品，同事务写 `sort_order` + 父列，不传则只排序。
- 树里落点虚线高亮（章/场景/卷/未分卷/空场列表）；拖拽结束统一清状态；移动前前端先 `flushSave()`，避免详情刷新覆盖未保存正文。
- 注意：`dragstart` 必须 `stopPropagation()`，否则场景行的事件冒泡到章节行会把 drag 类型覆盖成 chapter。
- 测试：`tests/writing.test.mts`（跨章/跨卷/移回未分卷/非法父级）、`tests/ui/writing-tree.test.tsx`（5 条拖拽参数与高亮）。

### Phase 1 打磨 — 书架删除 + 确认框统一（已完成 2.151）

- 书架卡片加「删除」（归档区每条也有）；删除/归档都先弹确认框，成功后直接更新 `['writing-projects']` 缓存。
- 写作 6 处 `window.confirm` 全部换成 `WritingConfirmDialog`：归档、删卷/章/场、删作品、删设定、删情节线、删阅读记录。
- 确认框：标题 + 说明 + 后果正文；Esc / 点遮罩 / 取消都能退；**默认不响应 Enter**，避免手快；危险按钮用 `button.danger`。
- `useWritingConfirm()` 在 `WritingDialogs.tsx`，各面板共用；确认后先关框再执行回调，失败仍走各自错误条。
- 测试：`tests/ui/writing-dialogs.test.tsx`（3 条确认框/钩子）、`tests/ui/writing-shelf.test.tsx`（3 条删除/取消/归档）。
- 未做：删节拍仍是场景内直接删、无确认。

### Phase 1 打磨 — 导出对话框（已完成 2.152）

- 「更多 → 导出…」打开对话框：Markdown 目录 / 单文件 Markdown / 纯文本 TXT 三张格式卡（各写用途），默认目录。
- 四态：`idle → running → done/error`；成功显示“已导出 N 个文件”+ 落盘路径 +「再导一次」「完成」；失败框内显示原因并可重试；运行中禁用按钮、不允许关闭。
- 导出前工作区先 `flushSave()`；异常抛回对话框，不再只写全局错误条。
- 测试：`tests/ui/writing-export-dialog.test.tsx` 3 条（默认目录、切 TXT、失败重试）。
- 未做：打开文件夹/复制路径（需新 API 或剪贴板能力）、导出范围选择、DOCX/EPUB。

### Phase 1 打磨 — 大纲板拖拽（已完成 2.153）

- 大纲板里的场景标题可拖动：拖到另一个场景标题上=插到它前面；拖到章卡空白=追加到该章；跨章自动带 `parentId`，落点虚线高亮。
- 公共逻辑抽到 `src/shared/writingMove.ts` 的 `moveWithinList(ids, movedId, targetId, sameList)`：同组换位、跨组插到目标前；树和大纲共用（树行为不变）。
- 章排序仍回左树；大纲板的状态/标签输入不参与拖放落点。
- 测试：`tests/ui/writing-move.test.tsx`（4 条）、`tests/ui/writing-outline.test.tsx`（4 条）。

### Phase 1 打磨 — 导出范围（已完成 2.154）

- 导出对话框除格式外可选范围：整本 / 当前章 / 当前场景；没有打开场景时后两项禁用。
- 服务端按 `WritingExportScope` 校验章/场归属并过滤内容；目录与单文件名带范围后缀，`index.md` 多一行「范围」。
- 测试：服务端导出测试补章/场景范围与跨作品报错；组件 `writing-export-dialog` 3 → 5 条。

### Phase 1 打磨 — 导出后打开目录（已完成 2.157）

- 导出完成区加「复制路径」「打开文件夹」；`POST /api/open-path` 只接受数据目录内路径，Windows 文件用 `explorer /select,` 定位。
- 测试：`writing-export-dialog` 5 → 6 条（复制/打开调用与提示）。

### Phase 1 打磨 — 编辑器排版偏好（已完成 2.161）

- 「排版」面板：行距、段距（Markdown 空行高度倍数）、段首缩进、字体；偏好存 localStorage，只改显示。
- 实现：`src/shared/writingType.ts`（解析/回退/CSS 变量）+ `WritingEditor.tsx` + `writing.css`（`.cm-scroller`、`:has(> br:only-child)` 空行、`text-indent`）。
- 测试：`tests/ui/writing-type.test.tsx` 4 条。

### Phase 3 — AI/复盘

- AI 侧栏：评论/编辑、头脑风暴；上下文按 §14.2。**已完成（2.146）**：当前场景正文 + 章/前场梗概 + 节拍 + 本作品相关 Codex；不写正文/记忆。
- AI 流式（2.155）：`POST /api/writing/ai/stream` 边生成边推送，面板逐段渲染、可「停止」；用量仍记 `writing_ai`；同步接口保留。
- AI 多轮历史（2.163）：同一场景可以追问；发送时带最近 6 条（每条截 2000 字），面板按「作品+场景」在内存记 8 条、最多 24 个场景线程，可「清空对话」；重启应用清空，不写库。
- 聊天归档基准（2.164）：`npm run bench:chat-archive` 只读临时目录合成 5k/20k/100k 条测解析/分页；真实库 712 条，无需优化。
- 大管家摘要：`rooms/writing` 记忆卡、全局聊天摘要。**已完成（2.147）**：每日 candidate + `summaryLines` 今日写作。
- 复盘页：字数曲线、完成场景数、目标达成；**已完成（2.147）**，不做修订。
- 导出增强（DOCX/PDF/EPUB）另议。

## 17. 验收标准

1. 新建多本作品，分别写场景；任一作品的树/搜索/导出/AI 都看不到其他作品的内容。
2. 输入自动保存；切场景、切作品、关窗再开，正文和光标位置不丢（光标位置可后置）。
3. 场景/章/作品字数随输入更新；每日目标按本地日期累计（已完成 2.145）。
4. 场景节拍、规划状态可增删改；Codex、情节线、大纲状态/标签可用（2.139）。
5. 导出 Markdown 目录版和单文件版，内容/章节顺序正确。
6. 词典能搜到 Scrivener 术语，并用大白话解释。
7. 全局聊天只看到作品名/字数/场景数，不读正文/设定/备注；写作侧栏 AI 只看当前场景并在侧栏回复（2.146）。
8. 旧「随记」房间不受影响；写作模块的笔记只属于当前作品（2.212 已接：`writing_notes` + 右栏“笔记”面板，写/改/删、标签、日期；不写正文、不进导出）。
9. `npm test` / `typecheck` / `lint` / `build` 通过；新增项目隔离/自动保存/字数/导出/Codex/情节测试。
10. 导入正文逐场 SHA256 对账 0 mismatch；失败时从 `data/backups/manual-*-before-writing-import/` 恢复。

## 18. 风险与未决

- **范围**：Phase 1 已包含结构+编辑器+保存+导出；2026-11-24 已补 Codex/情节线/状态标签/大纲、搜索、目标/阅读、侧栏 AI。大管家摘要/复盘、R18 单独开关仍未做。
- **Codex 完整度**：五类 + 自定义字段 + 关系是“完整”的下限；关系图/自动提及/时间线不做；场景关联 API 已有，右栏暂未做单独关联面板。
- **不做修订**：用户明确不要 UI；用每日备份 + Markdown 快照兜底，改坏了只能从备份恢复。
- **同一 SQLite**：写作正文会让 `memory.sqlite` 变大；备份/导出已覆盖，后续可拆 `writing.sqlite`。
- **CodeMirror 依赖**：新增 `@codemirror/*` 包；需评估 bundle 体积和 Tauri WebView2 兼容。
- **中文分词**：FTS5 用应用层 bigram，不裸用 `unicode61`；和记忆层保持一致。
- **三本不是同一世界观**：不做共享 Codex；以后同系列要显式复制/共享。
- **旧随记**：用户没写过，不迁移；以后若产生旧数据，再补迁移向导（收件箱 → 分配）。
- **全局大管家**：允许读正文但按作品隔离；如果以后要“跨作品比较”，需要单独设计，默认不做。
