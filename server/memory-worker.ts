import type { MemoryEvent } from '../src/shared/types.ts';
import type { MemoryStore } from './memory.ts';
import { demoModule } from './modules/demo.ts';

function processEvent(store: MemoryStore, event: MemoryEvent): void {
  if (event.module === demoModule.id && event.kind === 'demo.note') {
    const payload = (event.payload ?? {}) as { text?: unknown };
    store.addCard({
      namespace: demoModule.namespace,
      module: demoModule.id,
      room: demoModule.rooms[0],
      sharePolicy: demoModule.defaultShare,
      origin: event.id,
      layer: 'semantic',
      kind: 'fact',
      text: String(payload.text ?? 'demo 事件已收到').slice(0, 80),
      subject: 'user',
      tags: ['demo'],
      context: '来自 demo 模块的领域事件',
      confidence: 0.9,
      sourceRefs: [event.id],
      visibility: 'visible',
      sensitivity: 'normal',
      r18: false,
      status: 'candidate',
    });
    return;
  }
  throw new Error(`没有注册的事件处理器：${event.module}/${event.kind}`);
}

/** 轮询 outbox；失败重试，超过 3 次进 dead letter，不阻塞模块。 */
export function startMemoryWorker(store: MemoryStore): () => void {
  let running = false;
  const tick = (): void => {
    if (running) return;
    running = true;
    try {
      const events = store.pendingEvents(10);
      for (const event of events) {
        try {
          processEvent(store, event);
          store.markEventDone(event.id);
        } catch (error) {
          store.markEventFailed(
            event.id,
            error instanceof Error ? error.message : String(error),
          );
        }
      }
    } finally {
      running = false;
    }
  };
  store.pruneEvents();
  const timer = setInterval(tick, 2000);
  tick();
  return () => clearInterval(timer);
}
