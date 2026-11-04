import type { MemoryEvent } from '../src/shared/types.ts';
import type { MemoryStore } from './memory.ts';
import { demoModule } from './modules/demo.ts';
import { focusModule } from './modules/focus.ts';
import { scheduleModule } from './modules/schedule.ts';
import { calendarModule } from './modules/calendar.ts';
import { FOCUS_CARD_MIN_SEC } from './focus-store.ts';

function payloadOf(event: MemoryEvent): Record<string, unknown> {
  return event.payload && typeof event.payload === 'object'
    ? (event.payload as Record<string, unknown>)
    : {};
}

function minutesOf(seconds: unknown): number {
  return Math.max(1, Math.round((Number(seconds) || 0) / 60));
}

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

  if (event.module === focusModule.id && event.kind === 'focus.completed') {
    const payload = payloadOf(event);
    const elapsedSec = Number(payload.elapsedSec) || 0;
    // 碎片专注只保留在事件/统计里，不进收件箱。
    if (elapsedSec < FOCUS_CARD_MIN_SEC) return;
    const taskTitle = String(payload.taskTitle ?? '').trim();
    store.addCard({
      namespace: focusModule.namespace,
      module: focusModule.id,
      room: focusModule.rooms[0],
      sharePolicy: focusModule.defaultShare,
      origin: event.id,
      layer: 'semantic',
      kind: 'habit',
      text: `完成一次 ${minutesOf(elapsedSec)} 分钟专注${taskTitle ? `（${taskTitle}）` : ''}。`,
      subject: 'user',
      tags: ['focus'],
      context: '来自专注模块的完成记录',
      confidence: 0.9,
      sourceRefs: [event.id],
      visibility: 'visible',
      sensitivity: 'normal',
      r18: false,
      status: 'candidate',
    });
    return;
  }

  if (event.module === scheduleModule.id && event.kind === 'task.completed') {
    const payload = payloadOf(event);
    const title = String(payload.title ?? '').trim().slice(0, 120);
    if (!title) return;
    const dueAt = String(payload.dueAt ?? '');
    const due = dueAt && Number.isFinite(Date.parse(dueAt)) ? new Date(dueAt) : null;
    const dueLine = due
      ? `（原定 ${due.toLocaleString('zh-CN', {
          month: 'numeric',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })}）`
      : '';
    store.addCard({
      namespace: scheduleModule.namespace,
      module: scheduleModule.id,
      room: scheduleModule.rooms[0],
      sharePolicy: scheduleModule.defaultShare,
      origin: event.id,
      layer: 'semantic',
      kind: 'fact',
      text: `完成任务「${title}」${dueLine}。`,
      subject: 'user',
      tags: ['task', 'schedule'],
      context: '来自日程模块的完成记录',
      confidence: 0.9,
      sourceRefs: [event.id],
      visibility: 'visible',
      sensitivity: 'normal',
      r18: false,
      status: 'candidate',
    });
    return;
  }

  if (event.module === calendarModule.id && event.kind === 'calendar.event.completed') {
    const payload = payloadOf(event);
    const title = String(payload.title ?? '').trim().slice(0, 120);
    if (!title) return;
    store.addCard({
      namespace: calendarModule.namespace,
      module: calendarModule.id,
      room: calendarModule.rooms[0],
      sharePolicy: calendarModule.defaultShare,
      origin: event.id,
      layer: 'episodic',
      kind: 'fact',
      text: `完成日程「${title}」。`,
      subject: 'user',
      tags: ['calendar', 'event'],
      context: '来自日历模块的完成记录',
      confidence: 0.9,
      sourceRefs: [event.id],
      visibility: 'visible',
      sensitivity: 'normal',
      r18: false,
      status: 'candidate',
    });
    return;
  }

  if (event.module === calendarModule.id && event.kind === 'calendar.event.important') {
    const payload = payloadOf(event);
    const title = String(payload.title ?? '').trim().slice(0, 120);
    if (!title) return;
    const anniversary = payload.reason === 'anniversary';
    store.addCard({
      namespace: calendarModule.namespace,
      module: calendarModule.id,
      room: calendarModule.rooms[0],
      sharePolicy: calendarModule.defaultShare,
      origin: event.id,
      layer: 'episodic',
      kind: 'fact',
      text: `${anniversary ? '纪念日' : '重要日程'}「${title}」。`,
      subject: 'user',
      tags: ['calendar', anniversary ? 'anniversary' : 'important'],
      context: '来自日历模块的重要标记',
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
export function startMemoryWorker(
  store: MemoryStore,
  isEnabled: () => boolean = () => true,
): () => void {
  let running = false;
  const tick = (): void => {
    if (running) return;
    // 关闭记忆时保留 outbox，不消费也不生成候选；重新打开后继续处理。
    if (!isEnabled()) return;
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
    } catch (error) {
      // SQLITE_BUSY / 磁盘满 / 路径被占用时不能把异常抛出 interval，
      // 否则 Node 会按 uncaughtException 直接结束整个 sidecar。
      console.error('[memory-worker] tick failed:', error);
    } finally {
      running = false;
    }
  };
  try {
    store.pruneEvents();
  } catch (error) {
    console.error('[memory-worker] prune failed:', error);
  }
  const timer = setInterval(tick, 2000);
  tick();
  return () => clearInterval(timer);
}
