import type { MemoryModuleManifest } from '../../src/shared/types.ts';

/** 日历模块：完成/重要/纪念日事件进 rooms/calendar，不碰 schedule 的任务记忆。 */
export const calendarModule: MemoryModuleManifest = {
  id: 'calendar',
  rooms: ['calendar'],
  namespace: 'rooms/calendar',
  events: [
    { kind: 'calendar.event.completed', summarize: 'deterministic' },
    { kind: 'calendar.event.important', summarize: 'deterministic' },
  ],
  defaultShare: 'room',
  defaultSensitivity: 'normal',
  allowedReadScopes: ['global/core', 'global/profile', 'rooms/calendar'],
  injectionBudget: 500,
  retentionDays: 365,
  probes: [
    '完成一个日程后，rooms/calendar 出现候选卡片，普通聊天房间读不到。',
    '标为重要/纪念日的日程生成 candidate，但不会重复生成。',
    '日历记忆不会写进 global/core，也不会和 schedule 的任务卡片串房。',
  ],
};
