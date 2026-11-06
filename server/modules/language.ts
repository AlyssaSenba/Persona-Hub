import type { MemoryModuleManifest } from '../../src/shared/types.ts';

/** 外语词汇模块：只写 rooms/language 的每日复习汇总，不写具体单词/释义。 */
export const languageModule: MemoryModuleManifest = {
  id: 'language',
  rooms: ['language'],
  namespace: 'rooms/language',
  events: [
    { kind: 'language.reviewed', summarize: 'deterministic' },
    { kind: 'language.weekly', summarize: 'deterministic' },
  ],
  defaultShare: 'room',
  defaultSensitivity: 'normal',
  allowedReadScopes: ['global/core', 'global/profile', 'rooms/language'],
  injectionBudget: 400,
  retentionDays: 180,
  probes: [
    '复习英语或日语词汇后，rooms/language 出现“今天复习 N 个词”的候选卡片。',
    '同一词表同一天多次复习只更新一张每日汇总卡片，不堆重复卡片。',
    '外语记忆卡片只写汇总，不写具体单词/释义，也不写进 global/core。',
  ],
};
