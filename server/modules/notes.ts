import type { MemoryModuleManifest } from '../../src/shared/types.ts';

/**
 * 随记模块：只把“被 AI 看见”且不敏感的随记提炼成 rooms/notes 的候选记忆。
 *
 * 隐藏随记永远不产生事件；敏感随记即使可见也不进记忆（和提示词边界一致）。
 * 提炼由 note-memory 服务用模型做，失败/无 Key 时回落成原文摘要卡，保证不丢。
 */
export const notesModule: MemoryModuleManifest = {
  id: 'notes',
  rooms: ['notes'],
  namespace: 'rooms/notes',
  events: [{ kind: 'note.captured', summarize: 'llm' }],
  defaultShare: 'room',
  defaultSensitivity: 'normal',
  allowedReadScopes: ['global/core', 'global/profile', 'rooms/notes'],
  injectionBudget: 400,
  retentionDays: 365,
  probes: [
    '发布一条“被 AI 看见”的随记后，收件箱出现 rooms/notes 的候选卡。',
    '隐藏随记不产生任何记忆事件/候选卡，删掉也不影响已有记忆。',
    '敏感随记只做聊天背景，不生成候选卡。',
  ],
};

/** 一条随记提炼出的记忆条数上限；超过的丢掉，避免一条随记刷屏。 */
export const NOTE_MEMORY_MAX_FACTS = 2;
/** 回填时单次最多排队多少条，避免一次点下去跑几百次模型。 */
export const NOTE_MEMORY_BACKFILL_LIMIT = 50;

export const NOTE_MEMORY_KINDS = ['fact', 'preference', 'habit', 'goal', 'relationship'] as const;
export type NoteMemoryKind = (typeof NOTE_MEMORY_KINDS)[number];
