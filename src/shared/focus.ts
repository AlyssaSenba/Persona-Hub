/**
 * 专注页内置的常用任务。
 *
 * 它们只是会话标签，不是日程待办：不需要先在日程里建任务也能绑定，
 * 结束后只留在专注历史和统计里，不会自动出现在待办列表。
 * 想绑定自己的待办时，仍从下拉框的“日程待办”分组里选。
 */
export const FOCUS_PRESET_TASKS = [
  '学习',
  '运动',
  '写作',
  '建模',
  '绘画',
  '阅读',
  '外语',
  '编程',
  '复盘',
  '整理',
] as const;

export type FocusPresetTask = (typeof FOCUS_PRESET_TASKS)[number];
