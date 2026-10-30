# 日历 UI / FullCalendar PoC

> 这是设计验证，不是正式接入。正式实现前先看这里的结论。

## 文件

- `layouts.html`：三种日程房间布局，顶部按钮切 A/B/C。
  - A：日历 + 右侧当天详情/任务（已选）
  - B：全宽月历 + 底部任务抽屉
  - C：日历/任务双标签
- `fullcalendar-poc.html`：FullCalendar **6.1.22** + `chinese-days` 的可运行 PoC。
  - 月/周/日/列表切换
  - 周一开头、单月网格
  - 农历、24 节气、法定节假日/调休“休/班”、传统节日
  - 三档事件密度（紧凑/条状/详细）
  - 点日期更新右侧详情；点事件切换日期
  - 事件分类颜色：工作/健康/个人/游戏/家庭

打开方式：直接双击 HTML，或在目录里起一个静态服务器（PoC 依赖 CDN 的 FullCalendar / chinese-days）。

## PoC 结论

### FullCalendar v7.1.3：暂不采用

- v7 把内置 `fc-*` 类名改成了 CSS Modules/hashed 类名，原有 `.fc-daygrid-day`、`.fc-daygrid-event` 这类选择器全部失效；官方迁移文档要求把所有 CSS 改成 settings 里的 `dayCellClass` / `rowEventClass` / `eventClass` 等 class-name props。
- `dayCellContent` 和 `eventClassNames` 在 v7 被移除/改名，现有 v6 示例不能直接迁移；需要重新学一套 theme/render-hook API。
- 结果：v7 不是“改 CSS 就能像 iOS”，而是“重写一套主题”；对当前项目不划算。

### FullCalendar v6.1.22：可用

- `@fullcalendar/react@6.1.22` 的 peerDependencies 已声明 React 19 支持。
- 标准版 MIT，月/周/日/列表、拖拽、事件溢出、RRULE 插件都在免费包；不需要付费 timeline/resource。
- 稳定 `fc-*` 类名 + `dayCellContent` + `eventClassNames`，用现有 CSS 变量就能压成暖色主题。
- `chinese-days` 提供 `getLunarDate` / `getDayDetail` / `getSolarTerms` / `getLunarFestivals`，月视图的农历/节气/休班/节日一次接完。
- PoC 在 1100×760 和 1440×1000 下都能放下 A 布局；事件条、右侧详情、分类色正常。

### 建议

1. 正式接入用 **FullCalendar v6.1.22**（不是 v7）。
2. 保留 `chinese-days`，但传统节日只取春节/元宵/端午/中秋/重阳/腊八/除夕等大节，过滤“水稻生日”这类逐日民俗，避免日期格被噪声占满。
3. 月视图用 `dayCellContent` 注入“日号 + 农历/节日 + 休班 badge”；事件用 `eventContent` 自绘，CSS 覆盖掉 FullCalendar 默认的实色事件条。
4. 周/日/列表视图也需要单独补一套 CSS；PoC 只验证了结构和切换，视觉还没压到最终水平。
