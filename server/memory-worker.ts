import type { MemoryEvent } from '../src/shared/types.ts';
import type { MemoryStore } from './memory.ts';
import { demoModule } from './modules/demo.ts';
import { focusModule } from './modules/focus.ts';
import { scheduleModule } from './modules/schedule.ts';
import { calendarModule } from './modules/calendar.ts';
import { languageModule } from './modules/language.ts';
import { writingModule } from './modules/writing.ts';
import { planModule } from './modules/plan.ts';
import { FOCUS_CARD_MIN_SEC } from './focus-store.ts';

function payloadOf(event: MemoryEvent): Record<string, unknown> {
  return event.payload && typeof event.payload === 'object'
    ? (event.payload as Record<string, unknown>)
    : {};
}

function minutesOf(seconds: unknown): number {
  return Math.max(1, Math.round((Number(seconds) || 0) / 60));
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** 本地时间戳：11月17日 14:30（模块事件用它，和用户看到的时钟一致）。 */
function localStamp(iso: string): string {
  const at = new Date(iso);
  if (!Number.isFinite(at.getTime())) return '';
  return `${at.getMonth() + 1}月${at.getDate()}日 ${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
}

export function processMemoryEvent(store: MemoryStore, event: MemoryEvent): void {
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
      createdAt: event.occurredAt,
      timeSource: 'event',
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
    const roundIndex = Number(payload.roundIndex) || 0;
    // 同一天两次 25 分钟专注，文本必须能区分：带上这次结束的本地时间。
    const ended = localStamp(event.occurredAt);
    store.addCard({
      namespace: focusModule.namespace,
      module: focusModule.id,
      room: focusModule.rooms[0],
      sharePolicy: focusModule.defaultShare,
      origin: event.id,
      layer: 'semantic',
      kind: 'habit',
      text: `${ended} 完成${roundIndex ? `番茄钟第 ${roundIndex} 轮` : '一次'} ${minutesOf(
        elapsedSec,
      )} 分钟专注${taskTitle ? `（${taskTitle}）` : ''}。`,
      subject: 'user',
      tags: roundIndex ? ['focus', 'pomodoro'] : ['focus'],
      context: roundIndex ? '来自专注模块的番茄钟完成记录' : '来自专注模块的完成记录',
      confidence: 0.9,
      sourceRefs: [event.id],
      createdAt: event.occurredAt,
      timeSource: 'event',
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
      createdAt: event.occurredAt,
      timeSource: 'event',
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
      createdAt: event.occurredAt,
      timeSource: 'event',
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
      createdAt: event.occurredAt,
      timeSource: 'event',
      visibility: 'visible',
      sensitivity: 'normal',
      r18: false,
      status: 'candidate',
    });
    return;
  }

  if (event.module === languageModule.id && event.kind === 'language.weekly') {
    const payload = payloadOf(event);
    const languageName = String(payload.languageName ?? '').trim() === '日语' ? '日语' : '英语';
    const weekStart = String(payload.weekStart ?? '').trim();
    const weekEnd = String(payload.weekEnd ?? '').trim();
    const reviewed = Number(payload.reviewed) || 0;
    const newWords = Number(payload.newWords) || 0;
    const inputs = Number(payload.inputs) || 0;
    const outputs = Number(payload.outputs) || 0;
    const fixes = Number(payload.fixes) || 0;
    const weakCount = Number(payload.weakCount) || 0;
    const accuracy = Math.round((Number(payload.accuracy) || 0) * 100);
    if (!weekStart || !weekEnd) return;
    const text = `${languageName}本周（${weekStart}–${weekEnd}）：复习 ${reviewed} 个、新学 ${newWords} 个、正确率 ${accuracy}%；输入 ${inputs} 段、输出 ${outputs} 次、改 ${fixes} 处；卡点 ${weakCount} 个。`;
    const tag = `lang-week-${weekStart}`;
    const existing = store
      .listCards()
      .find((card) => card.module === languageModule.id && card.tags.includes(tag));
    if (existing) {
      store.updateCard(existing.id, 'edit', { text });
      return;
    }
    store.addCard({
      namespace: languageModule.namespace,
      module: languageModule.id,
      room: languageModule.rooms[0],
      sharePolicy: languageModule.defaultShare,
      origin: event.id,
      layer: 'semantic',
      kind: 'habit',
      text,
      subject: 'user',
      tags: ['language', tag],
      context: '来自外语模块的每周复盘',
      confidence: 0.9,
      sourceRefs: [event.id],
      createdAt: event.occurredAt,
      timeSource: 'event',
      visibility: 'visible',
      sensitivity: 'normal',
      r18: false,
      status: 'candidate',
    });
    return;
  }

  if (event.module === languageModule.id && event.kind === 'language.reviewed') {
    const payload = payloadOf(event);
    const deckName = String(payload.deckName ?? '').trim();
    const languageName = String(payload.languageName ?? '').trim() === '日语' ? '日语' : '英语';
    const deck = String(payload.deck ?? '').trim();
    const day = String(payload.day ?? '').replace(/[^0-9]/g, '');
    const reviewed = Number(payload.reviewed) || 0;
    const newWords = Number(payload.newWords) || 0;
    const streak = Number(payload.streak) || 0;
    if (!deckName || !day) return;
    const text = `${languageName}（${deckName}）：今天复习了 ${reviewed} 个词${
      newWords ? `、新学 ${newWords} 个` : ''
    }，连续 ${streak} 天。`;
    // 同词表同一天只保留一张汇总卡，后续事件更新它的计数而不是堆新卡。
    const tag = `lang-${day}-${deck.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6)}`.slice(0, 20);
    const existing = store
      .listCards()
      .find((card) => card.module === languageModule.id && card.tags.includes(tag));
    if (existing) {
      store.updateCard(existing.id, 'edit', { text });
      return;
    }
    store.addCard({
      namespace: languageModule.namespace,
      module: languageModule.id,
      room: languageModule.rooms[0],
      sharePolicy: languageModule.defaultShare,
      origin: event.id,
      layer: 'semantic',
      kind: 'habit',
      text,
      subject: 'user',
      tags: ['language', tag],
      context: '来自外语词汇模块的每日复习汇总',
      confidence: 0.9,
      sourceRefs: [event.id],
      createdAt: event.occurredAt,
      timeSource: 'event',
      visibility: 'visible',
      sensitivity: 'normal',
      r18: false,
      status: 'candidate',
    });
    return;
  }

  if (event.module === writingModule.id && event.kind === 'writing.daily') {
    const payload = payloadOf(event);
    const projectId = String(payload.projectId ?? '').trim();
    const projectTitle = String(payload.projectTitle ?? '').trim().slice(0, 80);
    const day = String(payload.day ?? '').replace(/[^0-9]/g, '');
    const todayWords = Number(payload.todayWords) || 0;
    const totalWords = Number(payload.totalWords) || 0;
    const streak = Number(payload.streak) || 0;
    const dailyGoal = Number(payload.dailyGoal) || 0;
    if (!projectId || !projectTitle || !day) return;
    const where = [payload.chapterTitle, payload.sceneTitle]
      .map((value) => String(value ?? '').trim())
      .filter(Boolean)
      .join(' / ');
    const text = `写《${projectTitle}》：今天 ${todayWords} 字${
      dailyGoal ? `（目标 ${dailyGoal}）` : ''
    }，当前 ${totalWords} 字，连续 ${streak} 天${where ? `；最近写到「${where}」` : ''}。`;
    const tag = `w-${day.slice(4)}-${projectId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)}`;
    const existing = store
      .listCards()
      .find((card) => card.module === writingModule.id && card.tags.includes(tag));
    if (existing) {
      store.updateCard(existing.id, 'edit', { text });
      return;
    }
    store.addCard({
      namespace: writingModule.namespace,
      module: writingModule.id,
      room: writingModule.rooms[0],
      sharePolicy: writingModule.defaultShare,
      origin: event.id,
      layer: 'semantic',
      kind: 'habit',
      text,
      subject: 'user',
      tags: ['writing', tag],
      context: '来自写作模块的每日字数汇总',
      confidence: 0.9,
      sourceRefs: [event.id],
      createdAt: event.occurredAt,
      timeSource: 'event',
      visibility: 'visible',
      sensitivity: 'normal',
      r18: false,
      status: 'candidate',
    });
    return;
  }

  if (event.module === planModule.id) {
    const payload = payloadOf(event);
    const date = String(payload.date ?? '').slice(0, 10);
    const day = date || localStamp(event.occurredAt).slice(0, 5);
    if (event.kind === 'plan.generated') {
      const brief = String(payload.brief ?? '').trim().slice(0, 160);
      const count = Math.max(0, Number(payload.count) || 0);
      store.addCard({
        namespace: planModule.namespace,
        module: planModule.id,
        room: planModule.rooms[0],
        sharePolicy: planModule.defaultShare,
        origin: event.id,
        layer: 'semantic',
        kind: 'goal',
        text: `${day} 安排了 ${count} 件每日待办${brief ? `：${brief}` : ''}。`,
        subject: 'user',
        tags: ['plan'],
        context: '来自每日计划确认',
        confidence: 0.9,
        sourceRefs: [event.id],
        createdAt: event.occurredAt,
        timeSource: 'event',
        visibility: 'visible',
        sensitivity: 'normal',
        r18: false,
        status: 'active',
      });
      return;
    }
    if (event.kind === 'plan.stage') {
      const goalTitle = String(payload.goalTitle ?? '').trim().slice(0, 80);
      const title = String(payload.title ?? '').trim().slice(0, 60);
      if (!goalTitle || !title) return;
      const phase = payload.phase === 'done' ? 'done' : 'start';
      const index = Math.max(0, Number(payload.index) || 0) + 1;
      const startDate = String(payload.startDate ?? '').slice(0, 10);
      const endDate = String(payload.endDate ?? '').slice(0, 10);
      const focus = String(payload.focus ?? '').trim().slice(0, 160);
      const range = startDate && endDate ? `（${startDate}–${endDate}）` : '';
      store.addCard({
        namespace: planModule.namespace,
        module: planModule.id,
        room: planModule.rooms[0],
        sharePolicy: planModule.defaultShare,
        origin: event.id,
        layer: 'semantic',
        kind: 'goal',
        text:
          phase === 'done'
            ? `完成长期目标「${goalTitle}」的第 ${index} 阶段「${title}」。`
            : `长期目标「${goalTitle}」进入第 ${index} 阶段「${title}」${range}${focus ? `：${focus}` : ''}。`,
        subject: 'user',
        tags: ['plan', 'stage', ...(phase === 'done' ? ['done'] : [])],
        context: '来自长期目标的阶段变化',
        confidence: 0.9,
        sourceRefs: [event.id],
        createdAt: event.occurredAt,
        timeSource: 'event',
        visibility: 'visible',
        sensitivity: 'normal',
        r18: false,
        status: 'active',
      });
      return;
    }
    if (event.kind === 'plan.completed') {
      const title = String(payload.title ?? '').trim().slice(0, 80);
      if (!title) return;
      const type = String(payload.conditionType ?? 'manual');
      const target = Number(payload.conditionTarget) || 0;
      const source = payload.completionSource === 'auto' ? '自动判定' : '手动确认';
      const condition =
        type === 'focus_minutes'
          ? `专注 ${target} 分钟`
          : type === 'language_reviews'
            ? `外语复习 ${target} 张`
            : type === 'language_new'
              ? `外语新词 ${target} 个`
              : '手动完成';
      store.addCard({
        namespace: planModule.namespace,
        module: planModule.id,
        room: planModule.rooms[0],
        sharePolicy: planModule.defaultShare,
        origin: event.id,
        layer: 'semantic',
        kind: 'habit',
        text: `${day} 完成今日计划「${title}」（${condition}，${source}）。`,
        subject: 'user',
        tags: ['plan', 'done'],
        context: '来自每日计划完成',
        confidence: 0.9,
        sourceRefs: [event.id],
        createdAt: event.occurredAt,
        timeSource: 'event',
        visibility: 'visible',
        sensitivity: 'normal',
        r18: false,
        status: 'active',
      });
      return;
    }
    if (event.kind === 'plan.rolled') {
      const title = String(payload.title ?? '').trim().slice(0, 80);
      const count = Math.max(1, Number(payload.count) || 1);
      if (!title) return;
      store.addCard({
        namespace: planModule.namespace,
        module: planModule.id,
        room: planModule.rooms[0],
        sharePolicy: planModule.defaultShare,
        origin: event.id,
        layer: 'semantic',
        kind: 'habit',
        text: `${day} 把未完成的「${title}」顺延到今天（第 ${count} 次）。`,
        subject: 'user',
        tags: ['plan', 'rollover'],
        context: '来自每日计划顺延',
        confidence: 0.85,
        sourceRefs: [event.id],
        createdAt: event.occurredAt,
        timeSource: 'event',
        visibility: 'visible',
        sensitivity: 'normal',
        r18: false,
        status: 'active',
      });
      return;
    }
  }

  throw new Error(`没有注册的事件处理器：${event.module}/${event.kind}`);
}

/**
 * 处理一条 outbox 事件，并把“写卡片 + 标记完成”放进同一事务：
 * 旧实现分两步，标记完成失败会重复生成卡片；已有同 origin 的卡直接补标记，
 * 事务回滚也不会留下“卡片已写、事件仍 pending”的半成品。
 */
export function processEventOnce(store: MemoryStore, event: MemoryEvent): void {
  store.transaction(() => {
    if (store.hasOrigin(event.id)) {
      store.markEventDone(event.id);
      return;
    }
    processMemoryEvent(store, event);
    store.markEventDone(event.id);
  });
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
          processEventOnce(store, event);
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
