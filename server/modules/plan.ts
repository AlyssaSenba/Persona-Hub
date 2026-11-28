import type { MemoryModuleManifest } from '../../src/shared/types.ts';

/** 每日计划模块：只写 rooms/plan 的计划摘要/完成记录，不写具体聊天内容。 */
export const planModule: MemoryModuleManifest = {
  id: 'plan',
  rooms: ['schedule'],
  namespace: 'rooms/plan',
  events: [
    { kind: 'plan.generated', summarize: 'deterministic' },
    { kind: 'plan.completed', summarize: 'deterministic' },
    { kind: 'plan.rolled', summarize: 'deterministic' },
    { kind: 'plan.stage', summarize: 'deterministic' },
  ],
  defaultShare: 'room',
  defaultSensitivity: 'normal',
  allowedReadScopes: ['global/core', 'global/profile', 'rooms/plan'],
  injectionBudget: 400,
  retentionDays: 365,
  probes: [
    '确认今日计划后，rooms/plan 出现“今天安排了 N 件事”的候选卡。',
    '完成一条计划后出现完成卡，带条件与来源（自动/手动）。',
    '顺延超过 3 次的待办不再往后滚，标 rolled。',
  ],
};
