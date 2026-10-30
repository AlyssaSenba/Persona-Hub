import type { MemoryModuleManifest } from '../../src/shared/types.ts';

/** 日程模块：任务状态在 tasks 表；完成时写 task.completed 事件。 */
export const scheduleModule: MemoryModuleManifest = {
  id: 'schedule',
  rooms: ['schedule'],
  namespace: 'rooms/schedule',
  events: [{ kind: 'task.completed', summarize: 'deterministic' }],
  defaultShare: 'room',
  defaultSensitivity: 'normal',
  allowedReadScopes: ['global/core', 'global/profile', 'rooms/schedule'],
  injectionBudget: 500,
  retentionDays: 180,
  probes: [
    '完成任务后，rooms/schedule 出现一条候选卡片，普通聊天房间读不到。',
    '任务只完成一次；重复点完成不会重复写事件。',
    '任务卡片不会写进 global/core；跨房间只出现“任务 N 次”的聚合简报。',
  ],
};
