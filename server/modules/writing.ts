import type { MemoryModuleManifest } from '../../src/shared/types.ts';

/** 写作模块：只写 rooms/writing 的每日汇总，不写正文、不写具体句子。 */
export const writingModule: MemoryModuleManifest = {
  id: 'writing',
  rooms: ['writing'],
  namespace: 'rooms/writing',
  events: [{ kind: 'writing.daily', summarize: 'deterministic' }],
  defaultShare: 'room',
  defaultSensitivity: 'normal',
  allowedReadScopes: ['global/core', 'global/profile', 'rooms/writing'],
  injectionBudget: 300,
  retentionDays: 365,
  probes: [
    '写正文后，rooms/writing 出现“今天写了 N 字”的候选卡片。',
    '同一作品同一天多次保存只更新一张汇总卡，不堆重复卡。',
    '写作记忆只写字数/连续天数，不写正文、不写进 global/core。',
  ],
};
