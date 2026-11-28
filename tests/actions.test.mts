import assert from 'node:assert/strict';
import test from 'node:test';
import type { CalendarEvent, CyclePeriod, LabSettings, ScheduleTask } from '../src/shared/types.ts';
import {
  actionLedgerLine,
  chatToolDefinitions,
  normalizeToolCall,
  type ActionContext,
} from '../server/actions.ts';

function settings(overrides: Partial<LabSettings> = {}): LabSettings {
  return { memoryEnabled: true, r18Enabled: false, ...overrides } as unknown as LabSettings;
}

function task(overrides: Partial<ScheduleTask> = {}): ScheduleTask {
  return {
    id: 'task-1',
    title: '写周报',
    notes: '',
    dueAt: '2026-11-06T07:00:00.000Z',
    durationMin: 30,
    priority: 0,
    tags: [],
    status: 'open',
    conditionType: 'manual',
    conditionTarget: 0,
    conditionFocusTitle: '',
    remind: true,
    remindedAt: null,
    source: 'manual',
    createdAt: '2026-11-05T00:00:00.000Z',
    updatedAt: '2026-11-05T00:00:00.000Z',
    completedAt: null,
    ...overrides,
  };
}

function event(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'event-1@2026-11-06T07:00:00.000Z',
    masterId: 'event-1',
    title: '看牙',
    notes: '',
    startAt: '2026-11-06T07:00:00.000Z',
    endAt: '2026-11-06T08:00:00.000Z',
    occurrenceStart: '2026-11-06T07:00:00.000Z',
    occurrenceEnd: '2026-11-06T08:00:00.000Z',
    allDay: false,
    category: 'health',
    status: 'planned',
    important: false,
    recurrence: 'none',
    rrule: null,
    recurrenceUntil: null,
    remindStart: true,
    remindBefore: 10,
    source: 'manual',
    createdAt: '2026-11-05T00:00:00.000Z',
    updatedAt: '2026-11-05T00:00:00.000Z',
    ...overrides,
  };
}

function context(tasks: ScheduleTask[] = [], events: CalendarEvent[] = []): ActionContext {
  return { tasks, events, periods: [] };
}

/** 每周系列的一期：主事件锚点不变，occurrenceStart 随日期变。 */
function weekly(day: string): CalendarEvent {
  const start = `${day}T07:00:00.000Z`;
  return event({
    id: `event-1@${start}`,
    recurrence: 'weekly',
    startAt: '2026-11-02T07:00:00.000Z',
    endAt: '2026-11-02T08:00:00.000Z',
    occurrenceStart: start,
    occurrenceEnd: `${day}T08:00:00.000Z`,
  });
}

const WEEKLY = [weekly('2026-11-02'), weekly('2026-11-09'), weekly('2026-11-16')];

test('create_task：标题必填，日期时间规范化，预览可读', () => {
  const ok = normalizeToolCall(
    'create_task',
    JSON.stringify({ title: '写周报', dueAt: '2026-11-06', priority: 2, durationMin: 30 }),
    settings(),
  );
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(ok.draft.kind, 'create_task');
  assert.match(ok.draft.preview, /写周报/);
  const payload = ok.draft.payload as { dueAt: string; priority: number; title: string };
  assert.equal(payload.title, '写周报');
  assert.equal(payload.priority, 2);
  // 只有日期时按本地 09:00 处理；用同样构造方式比较，避免依赖时区。
  assert.equal(payload.dueAt, new Date('2026-11-06T09:00:00').toISOString());

  const missing = normalizeToolCall('create_task', '{}', settings());
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.match(missing.error, /标题/);

  const badTime = normalizeToolCall(
    'create_task',
    JSON.stringify({ title: '写周报', dueAt: '下周某天' }),
    settings(),
  );
  assert.equal(badTime.ok, false);
  if (!badTime.ok) assert.match(badTime.error, /时间/);
});

test('complete_task：唯一匹配才提议，找不到/重名/已完成都进失败卡', () => {
  const exact = normalizeToolCall(
    'complete_task',
    JSON.stringify({ title: '写周报' }),
    settings(),
    context([task()]),
  );
  assert.equal(exact.ok, true);
  if (!exact.ok) return;
  assert.equal(exact.draft.kind, 'complete_task');
  assert.equal(exact.draft.payload.taskId, 'task-1');
  assert.match(exact.draft.preview, /完成任务「写周报」/);
  assert.match(exact.draft.preview, /原定/);

  // 用户口头只说“周报”，用包含关系匹配到唯一任务。
  const shorthand = normalizeToolCall(
    'complete_task',
    JSON.stringify({ title: '周报' }),
    settings(),
    context([task()]),
  );
  assert.equal(shorthand.ok, true);

  const missing = normalizeToolCall(
    'complete_task',
    JSON.stringify({ title: '交水电费' }),
    settings(),
    context([task()]),
  );
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.kind, 'complete_task');
    assert.match(missing.error, /没找到/);
  }

  const many = normalizeToolCall(
    'complete_task',
    JSON.stringify({ title: '周报' }),
    settings(),
    context([task(), task({ id: 'task-2' })]),
  );
  assert.equal(many.ok, false);
  if (!many.ok) assert.match(many.error, /好几件/);

  // 旧的同名任务已完成的，不要把它算成重名。
  const mixed = normalizeToolCall(
    'complete_task',
    JSON.stringify({ title: '写周报' }),
    settings(),
    context([task(), task({ id: 'task-old', status: 'done' })]),
  );
  assert.equal(mixed.ok, true);
  if (mixed.ok) assert.equal(mixed.draft.payload.taskId, 'task-1');

  const done = normalizeToolCall(
    'complete_task',
    JSON.stringify({ title: '写周报' }),
    settings(),
    context([task({ status: 'done' })]),
  );
  assert.equal(done.ok, false);
  if (!done.ok) assert.match(done.error, /已经完成/);

  // 没有快照时不能凭空猜是哪条任务。
  const noContext = normalizeToolCall('complete_task', JSON.stringify({ title: '写周报' }), settings());
  assert.equal(noContext.ok, false);
});

test('reschedule_task：只改到期时间，预览是旧值 → 新值', () => {
  const ok = normalizeToolCall(
    'reschedule_task',
    JSON.stringify({ title: '周报', dueAt: '2026-12-07T15:00:00+08:00' }),
    settings(),
    context([task()]),
  );
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(ok.draft.kind, 'reschedule_task');
  const payload = ok.draft.payload as { taskId: string; fromDueAt: string; toDueAt: string };
  assert.equal(payload.taskId, 'task-1');
  assert.equal(payload.fromDueAt, '2026-11-06T07:00:00.000Z');
  assert.equal(payload.toDueAt, '2026-12-07T07:00:00.000Z');
  assert.match(ok.draft.preview, /→/);
  assert.match(ok.draft.preview, /周报/);

  const noTime = normalizeToolCall(
    'reschedule_task',
    JSON.stringify({ title: '周报' }),
    settings(),
    context([task()]),
  );
  assert.equal(noTime.ok, false);
  if (!noTime.ok) assert.match(noTime.error, /新时间/);

  const invalid = normalizeToolCall(
    'reschedule_task',
    JSON.stringify({ title: '周报', dueAt: '下周某天' }),
    settings(),
    context([task()]),
  );
  assert.equal(invalid.ok, false);

  const sameFutureDue = new Date(Date.now() + 3 * 24 * 3600_000).toISOString();
  const same = normalizeToolCall(
    'reschedule_task',
    JSON.stringify({ title: '周报', dueAt: sameFutureDue }),
    settings(),
    context([task({ dueAt: sameFutureDue })]),
  );
  assert.equal(same.ok, false);
  if (!same.ok) assert.match(same.error, /一样/);

  // 只给日期时按本地 09:00 处理，和 create_task 一致。
  const dateOnlyTask = normalizeToolCall(
    'reschedule_task',
    JSON.stringify({ title: '周报', dueAt: '2026-11-08' }),
    settings(),
    context([task()]),
  );
  assert.equal(dateOnlyTask.ok, true);
  if (dateOnlyTask.ok) {
    assert.equal(
      dateOnlyTask.draft.payload.toDueAt,
      new Date('2026-11-08T09:00:00').toISOString(),
    );
  }
});

test('create_calendar_event：全天/定时分开处理，缺开始时间拒绝', () => {
  const timed = normalizeToolCall(
    'create_calendar_event',
    JSON.stringify({
      title: '看牙',
      startAt: '2026-11-06T15:00:00+08:00',
      endAt: '2026-11-06T16:00:00+08:00',
      category: 'health',
    }),
    settings(),
  );
  assert.equal(timed.ok, true);
  if (timed.ok) {
    const payload = timed.draft.payload as { allDay: boolean; startAt: string; category: string };
    assert.equal(payload.allDay, false);
    assert.equal(payload.category, 'health');
    assert.match(payload.startAt, /T07:00:00.000Z/);
    assert.match(timed.draft.preview, /看牙/);
  }

  const allDay = normalizeToolCall(
    'create_calendar_event',
    JSON.stringify({ title: '纪念日', startAt: '2026-11-07' }),
    settings(),
  );
  assert.equal(allDay.ok, true);
  if (allDay.ok) {
    const payload = allDay.draft.payload as { allDay: boolean; startAt: string };
    assert.equal(payload.allDay, true);
    assert.equal(payload.startAt, '2026-11-07');
  }

  const missing = normalizeToolCall('create_calendar_event', JSON.stringify({ title: '看牙' }), settings());
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.match(missing.error, /开始时间/);
});

test('update_calendar_event：改单次日程保留时长，重复日程缺范围时拒绝', () => {
  const moved = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({ title: '看牙', startAt: '2026-11-07T16:00:00+08:00' }),
    settings(),
    context([], [event()]),
  );
  assert.equal(moved.ok, true);
  if (!moved.ok) return;
  assert.equal(moved.draft.kind, 'update_calendar_event');
  const payload = moved.draft.payload as {
    eventId: string;
    startAt: string;
    endAt: string;
    oldStartAt: string;
  };
  assert.equal(payload.eventId, 'event-1');
  assert.equal(payload.oldStartAt, '2026-11-06T07:00:00.000Z');
  assert.equal(payload.startAt, '2026-11-07T08:00:00.000Z');
  // 只改开始时间时保持原来的 1 小时。
  assert.equal(payload.endAt, '2026-11-07T09:00:00.000Z');
  assert.match(moved.draft.preview, /看牙/);
  assert.match(moved.draft.preview, /→/);

  const renamed = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({ title: '看牙', newTitle: '复诊' }),
    settings(),
    context([], [event()]),
  );
  assert.equal(renamed.ok, true);
  if (renamed.ok) {
    assert.equal(renamed.draft.payload.newTitle, '复诊');
    assert.match(renamed.draft.preview, /复诊/);
  }

  const recurring = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({ title: '看牙', startAt: '2026-11-07T16:00:00+08:00' }),
    settings(),
    context([], [event({ recurrence: 'weekly' })]),
  );
  assert.equal(recurring.ok, false);
  if (!recurring.ok) assert.match(recurring.error, /重复日程/);

  const nothing = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({ title: '看牙' }),
    settings(),
    context([], [event()]),
  );
  assert.equal(nothing.ok, false);
  if (!nothing.ok) assert.match(nothing.error, /没有要改/);

  const missing = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({ title: '复诊', startAt: '2026-11-07T16:00:00+08:00' }),
    settings(),
    context([], [event()]),
  );
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.match(missing.error, /没找到/);

  // 定时日程不能只给日期，避免悄悄落到 00:00 或 09:00。
  const dateOnly = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({ title: '看牙', startAt: '2026-11-07' }),
    settings(),
    context([], [event()]),
  );
  assert.equal(dateOnly.ok, false);

  // 改成同名/原时间等于没改，不生成空确认卡。
  const sameTitle = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({ title: '看牙', newTitle: '看牙' }),
    settings(),
    context([], [event()]),
  );
  assert.equal(sameTitle.ok, false);
  if (!sameTitle.ok) assert.match(sameTitle.error, /没有要改/);

  const sameStart = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({ title: '看牙', startAt: '2026-11-06T15:00:00+08:00' }),
    settings(),
    context([], [event()]),
  );
  assert.equal(sameStart.ok, false);
  if (!sameStart.ok) assert.match(sameStart.error, /没有要改/);
});

test('update_calendar_event：全天日程用日期字符串并保留天数', () => {
  const allDay = event({
    allDay: true,
    startAt: '2026-11-06',
    endAt: '2026-11-07',
    occurrenceStart: '2026-11-06',
    occurrenceEnd: '2026-11-07',
  });
  const moved = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({ title: '看牙', startAt: '2026-12-24' }),
    settings(),
    context([], [allDay]),
  );
  assert.equal(moved.ok, true);
  if (!moved.ok) return;
  assert.equal(moved.draft.payload.startAt, '2026-12-24');
  assert.equal(moved.draft.payload.endAt, '2026-12-25');
  assert.match(moved.draft.preview, /全天/);
});

test('delete_task：唯一匹配才提议删除，已完成任务也可清理', () => {
  const ok = normalizeToolCall(
    'delete_task',
    JSON.stringify({ title: '周报' }),
    settings(),
    context([task()]),
  );
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(ok.draft.kind, 'delete_task');
  assert.equal(ok.draft.payload.taskId, 'task-1');
  assert.match(ok.draft.preview, /删除任务「写周报」/);
  assert.match(ok.draft.preview, /原定/);

  const done = normalizeToolCall(
    'delete_task',
    JSON.stringify({ title: '写周报' }),
    settings(),
    context([task({ status: 'done' })]),
  );
  assert.equal(done.ok, true);

  const missing = normalizeToolCall(
    'delete_task',
    JSON.stringify({ title: '交水电费' }),
    settings(),
    context([task()]),
  );
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.match(missing.error, /没找到/);

  const many = normalizeToolCall(
    'delete_task',
    JSON.stringify({ title: '周报' }),
    settings(),
    context([task(), task({ id: 'task-2' })]),
  );
  assert.equal(many.ok, false);
  if (!many.ok) assert.match(many.error, /好几件/);
});

test('delete_calendar_event：单次直接删，重复日程缺范围时拒绝', () => {
  const ok = normalizeToolCall(
    'delete_calendar_event',
    JSON.stringify({ title: '看牙' }),
    settings(),
    context([], [event()]),
  );
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(ok.draft.kind, 'delete_calendar_event');
  assert.equal(ok.draft.payload.eventId, 'event-1');
  assert.match(ok.draft.preview, /删除日程「看牙」/);

  const recurring = normalizeToolCall(
    'delete_calendar_event',
    JSON.stringify({ title: '看牙' }),
    settings(),
    context([], [event({ recurrence: 'weekly' })]),
  );
  assert.equal(recurring.ok, false);
  if (!recurring.ok) assert.match(recurring.error, /重复日程/);

  const missing = normalizeToolCall(
    'delete_calendar_event',
    JSON.stringify({ title: '复诊' }),
    settings(),
    context([], [event()]),
  );
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.match(missing.error, /没找到/);
});

test('重复日程：范围必须显式给出，仅这一次/此后所有/整个系列分别写对 payload', () => {
  // 没给 scope：失败卡，不默认拆系列。
  const noScope = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({ title: '看牙', startAt: '2026-11-09T16:00:00+08:00' }),
    settings(),
    context([], WEEKLY),
  );
  assert.equal(noScope.ok, false);
  if (!noScope.ok) assert.match(noScope.error, /重复日程/);

  const badScope = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({ title: '看牙', startAt: '2026-11-09T16:00:00+08:00', scope: 'some' }),
    settings(),
    context([], WEEKLY),
  );
  assert.equal(badScope.ok, false);
  if (!badScope.ok) assert.match(badScope.error, /scope/);

  // 仅这一次：payload 用这次 occurrence 的原始键 + 新的绝对时间。
  const occurrence = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({
      title: '看牙',
      occurrenceDate: '2026-11-09',
      startAt: '2026-11-09T16:00:00+08:00',
      scope: 'occurrence',
    }),
    settings(),
    context([], WEEKLY),
  );
  assert.equal(occurrence.ok, true);
  if (!occurrence.ok) return;
  assert.equal(occurrence.draft.payload.scope, 'occurrence');
  assert.equal(occurrence.draft.payload.occurrenceStart, '2026-11-09T07:00:00.000Z');
  assert.equal(occurrence.draft.payload.startAt, '2026-11-09T08:00:00.000Z');
  assert.equal(occurrence.draft.payload.endAt, '2026-11-09T09:00:00.000Z');
  assert.match(occurrence.draft.preview, /仅这一次/);
  assert.match(occurrence.draft.preview, /11\/09/);

  // 此后所有：新系列从这次开始。
  const following = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({
      title: '看牙',
      occurrenceDate: '2026-11-09',
      startAt: '2026-11-09T16:00:00+08:00',
      scope: 'following',
    }),
    settings(),
    context([], WEEKLY),
  );
  assert.equal(following.ok, true);
  if (following.ok) {
    assert.equal(following.draft.payload.scope, 'following');
    assert.equal(following.draft.payload.occurrenceStart, '2026-11-09T07:00:00.000Z');
    assert.equal(following.draft.payload.startAt, '2026-11-09T08:00:00.000Z');
    assert.match(following.draft.preview, /此后所有/);
  }

  // 整个系列：按位移换算到主事件，系列锚点（11/02）不变。
  const all = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({
      title: '看牙',
      occurrenceDate: '2026-11-09',
      startAt: '2026-11-09T16:00:00+08:00',
      scope: 'all',
    }),
    settings(),
    context([], WEEKLY),
  );
  assert.equal(all.ok, true);
  if (all.ok) {
    assert.equal(all.draft.payload.scope, 'all');
    assert.equal(all.draft.payload.startAt, '2026-11-02T08:00:00.000Z');
    assert.equal(all.draft.payload.endAt, '2026-11-02T09:00:00.000Z');
    assert.match(all.draft.preview, /整个系列/);
  }

  // 指定的日期没有这一期。
  const missingDay = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({ title: '看牙', occurrenceDate: '2026-11-10', scope: 'occurrence', startAt: '2026-11-10T16:00:00+08:00' }),
    settings(),
    context([], WEEKLY),
  );
  assert.equal(missingDay.ok, false);
  if (!missingDay.ok) assert.match(missingDay.error, /没有日程/);

  // 选中的是单次例外时，不按“整个系列”改（避免拿例外时间当系列锚点）。
  const exceptionAll = normalizeToolCall(
    'update_calendar_event',
    JSON.stringify({
      title: '看牙',
      occurrenceDate: '2026-11-09',
      startAt: '2026-11-09T16:00:00+08:00',
      scope: 'all',
    }),
    settings(),
    context([], [weekly('2026-11-02'), { ...weekly('2026-11-09'), isException: true }]),
  );
  assert.equal(exceptionAll.ok, false);
  if (!exceptionAll.ok) assert.match(exceptionAll.error, /单次例外/);
});

test('重复日程：删除同样按 scope 写清范围', () => {
  const occurrence = normalizeToolCall(
    'delete_calendar_event',
    JSON.stringify({ title: '看牙', occurrenceDate: '2026-11-09', scope: 'occurrence' }),
    settings(),
    context([], WEEKLY),
  );
  assert.equal(occurrence.ok, true);
  if (!occurrence.ok) return;
  assert.equal(occurrence.draft.payload.scope, 'occurrence');
  assert.equal(occurrence.draft.payload.occurrenceStart, '2026-11-09T07:00:00.000Z');
  assert.match(occurrence.draft.preview, /仅这一次/);

  const following = normalizeToolCall(
    'delete_calendar_event',
    JSON.stringify({ title: '看牙', occurrenceDate: '2026-11-09', scope: 'following' }),
    settings(),
    context([], WEEKLY),
  );
  assert.equal(following.ok, true);
  if (following.ok) assert.match(following.draft.preview, /此后所有/);

  const all = normalizeToolCall(
    'delete_calendar_event',
    JSON.stringify({ title: '看牙', scope: 'all' }),
    settings(),
    context([], WEEKLY),
  );
  assert.equal(all.ok, true);
  if (all.ok) {
    assert.match(all.draft.preview, /整个系列/);
    assert.match(all.draft.preview, /每周/);
    assert.equal(all.draft.payload.occurrenceStart, undefined);
  }

  // 没有 scope：拒绝，不默认删整条系列。
  const noScope = normalizeToolCall(
    'delete_calendar_event',
    JSON.stringify({ title: '看牙' }),
    settings(),
    context([], WEEKLY),
  );
  assert.equal(noScope.ok, false);
  if (!noScope.ok) assert.match(noScope.error, /重复日程/);
});

test('save_memory：记忆关闭/R18 关闭/敏感内容分别处理', () => {
  const normal = normalizeToolCall(
    'save_memory',
    JSON.stringify({ text: '用户喜欢草莓', kind: 'preference', tags: ['食物'] }),
    settings(),
  );
  assert.equal(normal.ok, true);
  if (normal.ok) {
    assert.equal(normal.draft.payload.sensitivity, 'normal');
    assert.equal(normal.draft.payload.kind, 'preference');
    assert.match(normal.draft.preview, /草莓/);
  }

  const disabled = normalizeToolCall(
    'save_memory',
    JSON.stringify({ text: '用户喜欢草莓' }),
    settings({ memoryEnabled: false }),
  );
  assert.equal(disabled.ok, false);
  if (!disabled.ok) assert.match(disabled.error, /记忆已关闭/);

  const sexual = '想和你做爱';
  const r18Off = normalizeToolCall('save_memory', JSON.stringify({ text: sexual }), settings());
  assert.equal(r18Off.ok, false);
  if (!r18Off.ok) assert.match(r18Off.error, /R18/);

  const r18On = normalizeToolCall(
    'save_memory',
    JSON.stringify({ text: sexual }),
    settings({ r18Enabled: true }),
  );
  assert.equal(r18On.ok, true);
  if (r18On.ok) {
    assert.equal(r18On.draft.payload.r18, true);
    assert.equal(r18On.draft.payload.sensitivity, 'sensitive');
  }
});

test('未知工具/非法 JSON 记录为失败而不是执行', () => {
  const unknown = normalizeToolCall('delete_everything', '{}', settings());
  assert.equal(unknown.ok, false);
  if (!unknown.ok) {
    assert.equal(unknown.kind, 'unknown');
    assert.match(unknown.error, /未知工具/);
  }
  const broken = normalizeToolCall('create_task', '{"title":', settings());
  assert.equal(broken.ok, false);
  if (!broken.ok) {
    assert.equal(broken.kind, 'create_task');
    assert.match(broken.error, /JSON/);
  }
  const brokenKnown = normalizeToolCall('complete_task', '{"title":', settings());
  assert.equal(brokenKnown.ok, false);
  if (!brokenKnown.ok) assert.equal(brokenKnown.kind, 'complete_task');
});

test('工具定义：记忆关闭时不提供 save_memory；账本行不回声记忆正文', () => {
  const withMemory = chatToolDefinitions(settings()) as Array<{ function?: { name?: string } }>;
  const withoutMemory = chatToolDefinitions(settings({ memoryEnabled: false })) as Array<{
    function?: { name?: string };
  }>;
  assert.deepEqual(
    withMemory.map((tool) => tool.function?.name),
    [
      'create_task',
      'complete_task',
      'reschedule_task',
      'delete_task',
      'create_calendar_event',
      'update_calendar_event',
      'delete_calendar_event',
      'create_goal',
      'save_memory',
    ],
  );
  assert.deepEqual(
    withoutMemory.map((tool) => tool.function?.name),
    [
      'create_task',
      'complete_task',
      'reschedule_task',
      'delete_task',
      'create_calendar_event',
      'update_calendar_event',
      'delete_calendar_event',
      'create_goal',
    ],
  );

  const line = actionLedgerLine({
    kind: 'save_memory',
    preview: '记住：用户喜欢草莓',
    createdAt: '2026-11-05T08:00:00.000Z',
    payload: { text: '用户喜欢草莓' },
  });
  assert.doesNotMatch(line, /草莓/);
  assert.match(line, /记忆/);

  const doneLine = actionLedgerLine({
    kind: 'complete_task',
    preview: '完成任务「写周报」',
    createdAt: '2026-11-05T08:00:00.000Z',
    payload: {},
  });
  assert.match(doneLine, /完成任务「写周报」/);
  assert.match(doneLine, /已确认/);
});

test('工具时间：过去的具体钟点滚到下一个同一时刻（“今晚 00:20”不会落到今天已过的 00:20）', () => {
  const context = { tasks: [], events: [] } as unknown as ActionContext;
  const past = new Date(Date.now() - 5 * 3600_000);
  const pastIso = `${past.getFullYear()}-${String(past.getMonth() + 1).padStart(2, '0')}-${String(past.getDate()).padStart(2, '0')}T${String(past.getHours()).padStart(2, '0')}:${String(past.getMinutes()).padStart(2, '0')}:00`;

  const result = normalizeToolCall('create_task', JSON.stringify({ title: '提醒收尾', dueAt: pastIso }), settings(), context);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const due = new Date(String(result.draft.payload.dueAt));
  assert.ok(due.getTime() > Date.now(), 'dueAt 应该在将来');
  // 钟点保持不变（本地时:分一致），只是往后滚了整天。
  assert.equal(due.getHours(), past.getHours());
  assert.equal(due.getMinutes(), past.getMinutes());
  assert.ok(due.getTime() - past.getTime() >= 20 * 3600_000);

  // 未来时间不动。
  const future = new Date(Date.now() + 6 * 3600_000);
  const futureIso = future.toISOString();
  const kept = normalizeToolCall('create_task', JSON.stringify({ title: '提醒收尾', dueAt: futureIso }), settings(), context);
  assert.equal(kept.ok, true);
  if (!kept.ok) return;
  assert.equal(kept.draft.payload.dueAt, futureIso);
});


function dayKey(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const pad = (part: number): string => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function period(overrides: Partial<CyclePeriod> = {}): CyclePeriod {
  return {
    id: 'p1',
    startDate: dayKey(-5),
    endDate: '',
    note: '',
    source: 'manual',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

test('update_cycle：开始/结束/补录的日期校验与预览', () => {
  const start = normalizeToolCall(
    'update_cycle',
    JSON.stringify({ action: 'start', date: dayKey(-1) }),
    settings(),
    { tasks: [], events: [], periods: [] },
  );
  assert.equal(start.ok, true);
  if (start.ok) {
    assert.match(start.draft.preview, new RegExp(dayKey(-1)));
    assert.equal(start.draft.payload.action, 'start');
    assert.equal(start.draft.payload.startDate, dayKey(-1));
  }

  const duplicate = normalizeToolCall(
    'update_cycle',
    JSON.stringify({ action: 'start', date: dayKey(-5) }),
    settings(),
    { tasks: [], events: [], periods: [period()] },
  );
  assert.equal(duplicate.ok, false);

  const future = normalizeToolCall(
    'update_cycle',
    JSON.stringify({ action: 'start', date: dayKey(1) }),
    settings(),
    { tasks: [], events: [], periods: [] },
  );
  assert.equal(future.ok, false);

  const backfill = normalizeToolCall(
    'update_cycle',
    JSON.stringify({ action: 'add', date: dayKey(-10), endDate: dayKey(-7) }),
    settings(),
    { tasks: [], events: [], periods: [] },
  );
  assert.equal(backfill.ok, true);
  if (backfill.ok) {
    assert.equal(backfill.draft.payload.endDate, dayKey(-7));
  }

  const badEnd = normalizeToolCall(
    'update_cycle',
    JSON.stringify({ action: 'add', date: dayKey(-10), endDate: dayKey(-12) }),
    settings(),
    { tasks: [], events: [], periods: [] },
  );
  assert.equal(badEnd.ok, false);
});

test('update_cycle：结束找最近一条未结束记录，没有就失败', () => {
  const context = {
    tasks: [],
    events: [],
    periods: [period({ id: 'old', startDate: dayKey(-30), endDate: dayKey(-26) }), period({ id: 'open', startDate: dayKey(-4) })],
  };
  const ended = normalizeToolCall(
    'update_cycle',
    JSON.stringify({ action: 'end', date: dayKey(-1) }),
    settings(),
    context,
  );
  assert.equal(ended.ok, true);
  if (ended.ok) {
    assert.equal(ended.draft.payload.periodId, 'open');
    assert.match(ended.draft.preview, new RegExp(dayKey(-4)));
    assert.match(ended.draft.preview, new RegExp(dayKey(-1)));
  }

  const none = normalizeToolCall(
    'update_cycle',
    JSON.stringify({ action: 'end', date: dayKey(-1) }),
    settings(),
    { tasks: [], events: [], periods: [period({ endDate: dayKey(-2) })] },
  );
  assert.equal(none.ok, false);
});

test('update_cycle：改周期/经期天数，越界拒绝；男性不提供该工具', () => {
  const set = normalizeToolCall(
    'update_cycle',
    JSON.stringify({ action: 'set', cycleDays: 33, periodDays: 6 }),
    settings(),
    { tasks: [], events: [], periods: [] },
  );
  assert.equal(set.ok, true);
  if (set.ok) {
    assert.equal(set.draft.payload.cycleDays, 33);
    assert.equal(set.draft.payload.periodDays, 6);
    assert.match(set.draft.preview, /33 天/);
  }

  const tooLong = normalizeToolCall(
    'update_cycle',
    JSON.stringify({ action: 'set', cycleDays: 60 }),
    settings(),
    { tasks: [], events: [], periods: [] },
  );
  assert.equal(tooLong.ok, false);

  const femaleTools = chatToolDefinitions(settings({ userGender: 'female' }));
  const maleTools = chatToolDefinitions(settings({ userGender: 'male' }));
  const disabledTools = chatToolDefinitions(
    settings({ userGender: 'female', periodEnabled: false }),
  );
  const has = (tools: unknown[]): boolean =>
    tools.some((tool) => (tool as { function?: { name?: string } }).function?.name === 'update_cycle');
  assert.equal(has(femaleTools), true);
  assert.equal(has(maleTools), false);
  assert.equal(has(disabledTools), false, '用户关掉经期后不再提供工具');
});

test('行动账本：经期只写一句“更新了经期记录”，不回声日期', () => {
  const line = actionLedgerLine({
    kind: 'update_cycle',
    preview: '记录经期：2026-10-01 开始',
    createdAt: '2026-11-05T08:00:00.000Z',
    payload: { action: 'start', startDate: '2026-10-01' },
  });
  assert.match(line, /更新了经期记录/);
  assert.equal(line.includes('2026-10-01'), false);
  assert.equal(line.includes('记录经期'), false);
});

test('create_goal：长期目标标题必填，预览带期限', () => {
  const ok = normalizeToolCall(
    'create_goal',
    JSON.stringify({ title: '三个月内考到雅思 6.5', why: '想申请交换', horizon: 'long' }),
    settings(),
  );
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.draft.kind, 'create_goal');
    assert.match(ok.draft.preview, /雅思 6\.5/);
    assert.equal(ok.draft.payload.horizon, 'long');
  }
  const missing = normalizeToolCall(
    'create_goal',
    JSON.stringify({ title: ' ' }),
    settings(),
  );
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.kind, 'create_goal');
});

test('create_task：可带专注完成条件', () => {
  const result = normalizeToolCall(
    'create_task',
    JSON.stringify({
      title: '运动',
      conditionType: 'focus_minutes',
      conditionTarget: 30,
      conditionFocusTitle: '运动',
    }),
    settings(),
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.draft.payload.conditionType, 'focus_minutes');
    assert.equal(result.draft.payload.conditionTarget, 30);
    assert.match(result.draft.preview, /需专注 30 分钟/);
  }
});
