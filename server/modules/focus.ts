import type { MemoryModuleManifest } from '../../src/shared/types.ts';

/** 专注模块：只写 rooms/focus，完成事件由 worker 做确定性摘要。 */
export const focusModule: MemoryModuleManifest = {
  id: 'focus',
  rooms: ['focus'],
  namespace: 'rooms/focus',
  events: [{ kind: 'focus.completed', summarize: 'deterministic' }],
  defaultShare: 'room',
  defaultSensitivity: 'normal',
  allowedReadScopes: ['global/core', 'global/profile', 'rooms/focus'],
  injectionBudget: 500,
  retentionDays: 180,
  probes: [
    '完成一次 25 分钟专注后，rooms/focus 出现候选卡片，普通聊天房间读不到。',
    '不足 10 分钟的专注只记事件，不生成记忆卡片，避免收件箱被碎片塞满。',
    '专注卡片不会写进 global/core；跨房间只出现“专注 N 次”的聚合简报。',
  ],
};
