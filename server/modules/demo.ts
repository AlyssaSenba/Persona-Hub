import type { MemoryModuleManifest } from '../../src/shared/types.ts';

/**
 * M1 的 demo 模块：只为验证 manifest → event → outbox → worker → card → contextPack。
 * 真实模块（focus/schedule/language/...）按同一契约接入。
 */
export const demoModule: MemoryModuleManifest = {
  id: 'demo',
  rooms: ['demo'],
  namespace: 'rooms/demo',
  events: [{ kind: 'demo.note', summarize: 'deterministic' }],
  defaultShare: 'room',
  defaultSensitivity: 'normal',
  allowedReadScopes: ['global/core', 'global/profile', 'rooms/demo'],
  injectionBudget: 400,
  retentionDays: 90,
  probes: ['demo 事件只进 rooms/demo，不进 global；候选收下后才注入。'],
};
