import type {
  ActionKind,
  CalendarEditScope,
  CalendarEvent,
  CalendarEventInput,
  CyclePeriod,
  LabSettings,
  PlanGoalInput,
  ScheduleTask,
  TaskCreateInput,
} from '../src/shared/types.ts';
import { looksIntimate, looksSexual } from './memory.ts';

export interface ActionDraft {
  kind: ActionKind;
  preview: string;
  payload: Record<string, unknown>;
}

/**
 * 定位“已有任务/日程”的快照。`normalizeToolCall` 保持纯函数，只读这份快照，
 * 不直接访问存储；找不到或匹配到多条时一律返回失败卡，不猜。
 */
export interface ActionContext {
  /** 全部任务（含已完成/已取消），用于区分“找不到”和“已经完成”。 */
  tasks: ScheduleTask[];
  /** 展开后的日历 occurrence；重复日程按 master 去重后再选具体一期。 */
  events: CalendarEvent[];
  /** 经期历史；用于确认“结束哪一次”“补录是否重复”。 */
  periods: CyclePeriod[];
}

export type ToolCallNormalize =
  | { ok: true; draft: ActionDraft }
  | { ok: false; kind: ActionKind; error: string };

const CALENDAR_CATEGORIES = ['personal', 'work', 'study', 'health', 'anniversary'];
const MEMORY_KINDS = ['relationship', 'preference', 'fact', 'habit', 'boundary', 'goal'];
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** 日期/时间参数：日期保留 YYYY-MM-DD（全天），其余转 ISO；无效返回 null。 */
function normalizeWhen(value: unknown): { iso: string; dateOnly: boolean } | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (DATE_ONLY.test(raw)) return { iso: raw, dateOnly: true };
  const timestamp = Date.parse(raw);
  if (!Number.isFinite(timestamp)) return null;
  return { iso: new Date(timestamp).toISOString(), dateOnly: false };
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** 全天事件在本地日期上加减天，不用 toISOString()（会按 UTC 偏移落到前一天）。 */
function addDateDays(value: string, days: number): string {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dateGap(start: string, end: string): number {
  const from = new Date(`${start}T12:00:00`).getTime();
  const to = new Date(`${end}T12:00:00`).getTime();
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.round((to - from) / 86400000);
}

/**
 * 模型常把“今晚 00:20”算成今天 00:20（15:00 说这句话时已经过去）。
 * 到期/开始时间必须是未来：过去的时间按同一个本地钟点往后滚整天，直到晚于现在（最多 7 天）。
 * 返回滚动的天数，调用方用它把结束时间一起平移。
 */
function nextFutureWallClock(iso: string, now = new Date()): { iso: string; days: number } {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return { iso, days: 0 };
  let days = 0;
  while (date.getTime() <= now.getTime() && days < 7) {
    date.setDate(date.getDate() + 1);
    days += 1;
  }
  return { iso: date.toISOString(), days };
}

/** 标题比较键：去空白/引号、忽略大小写，容忍用户口头的简体说法。 */
function titleKey(value: string): string {
  return String(value ?? '')
    .replace(/[\s\u3000]+/g, '')
    .replace(/[“”‘’"'「」『』《》]/g, '')
    .toLowerCase();
}

type TitleMatch<T> = { item: T } | { reason: 'none' | 'many' };

/**
 * 先找完全同名，再退一步找“包含”关系；只有唯一命中才算数。
 * 0 条或多条都交给调用方返回失败卡，让用户补全，不猜是哪一条。
 */
function matchByTitle<T>(items: T[], titleOf: (item: T) => string, query: string): TitleMatch<T> {
  const key = titleKey(query);
  if (!key) return { reason: 'none' };
  const exact = items.filter((item) => titleKey(titleOf(item)) === key);
  if (exact.length === 1) return { item: exact[0] };
  if (exact.length > 1) return { reason: 'many' };
  const loose = items.filter((item) => {
    const itemKey = titleKey(titleOf(item));
    return itemKey.length >= 2 && (itemKey.includes(key) || key.includes(itemKey));
  });
  if (loose.length === 1) return { item: loose[0] };
  return { reason: loose.length > 1 ? 'many' : 'none' };
}

function taskStatusLabel(status: ScheduleTask['status']): string {
  return status === 'done' ? '已经完成' : '已经取消';
}

function findTask(
  context: ActionContext | undefined,
  args: Record<string, unknown>,
): { task: ScheduleTask } | { error: string } {
  const tasks = context?.tasks ?? [];
  const id = text(args.taskId, 64);
  if (id) {
    const byId = tasks.find((task) => task.id === id);
    return byId ? { task: byId } : { error: '找不到这件任务，可能在提议前已经被删掉了。' };
  }
  const title = text(args.title, 120);
  if (!title) return { error: '需要指定是哪件任务（传 taskId 或标题）。' };
  // 先只看未完成任务：同名旧任务已经完成时，不应把新任务也变成“重名”。
  const open = tasks.filter((task) => task.status === 'open');
  const openMatch = matchByTitle(open, (task) => task.title, title);
  if ('item' in openMatch) return { task: openMatch.item };
  if (openMatch.reason === 'many') {
    return { error: `有好几件没完成的任务都对得上「${title}」，请说得更具体（比如带上时间）。` };
  }
  const closed = tasks.filter((task) => task.status !== 'open');
  const closedMatch = matchByTitle(closed, (task) => task.title, title);
  if ('item' in closedMatch) return { task: closedMatch.item };
  return { error: `没找到叫「${title}」的任务。` };
}

function whenLabel(value: string, allDay: boolean): string {
  if (allDay) return `${value.slice(5, 7)}/${value.slice(8, 10)} 全天`;
  return formatDateTime(value);
}

function normalizeCompleteTask(
  args: Record<string, unknown>,
  context: ActionContext | undefined,
): ToolCallNormalize {
  const found = findTask(context, args);
  if ('error' in found) return { ok: false, kind: 'complete_task', error: found.error };
  const task = found.task;
  if (task.status !== 'open') {
    return { ok: false, kind: 'complete_task', error: `「${task.title}」${taskStatusLabel(task.status)}了。` };
  }
  return {
    ok: true,
    draft: {
      kind: 'complete_task',
      preview: `完成任务「${task.title}」${
        task.dueAt ? `（原定 ${formatDateTime(task.dueAt)}）` : '（没定时间）'
      }`,
      payload: { taskId: task.id, title: task.title, dueAt: task.dueAt },
    },
  };
}

function normalizeRescheduleTask(
  args: Record<string, unknown>,
  context: ActionContext | undefined,
): ToolCallNormalize {
  const found = findTask(context, args);
  if ('error' in found) return { ok: false, kind: 'reschedule_task', error: found.error };
  const task = found.task;
  if (task.status !== 'open') {
    return { ok: false, kind: 'reschedule_task', error: `「${task.title}」${taskStatusLabel(task.status)}了，不能再改期。` };
  }
  if (!String(args.dueAt ?? '').trim()) {
    return { ok: false, kind: 'reschedule_task', error: '改期需要一个新时间。' };
  }
  const when = normalizeWhen(args.dueAt);
  if (!when) return { ok: false, kind: 'reschedule_task', error: '新的到期时间无法识别。' };
  // 只有日期时按当天 09:00 处理，和 create_task 一致。
  const dueAt = when.dateOnly
    ? new Date(`${when.iso}T09:00:00`).toISOString()
    : nextFutureWallClock(when.iso).iso;
  if (dueAt === task.dueAt) {
    return { ok: false, kind: 'reschedule_task', error: '新时间和原来一样，没有需要改的。' };
  }
  return {
    ok: true,
    draft: {
      kind: 'reschedule_task',
      preview: `改期「${task.title}」：${
        task.dueAt ? formatDateTime(task.dueAt) : '没定时间'
      } → ${formatDateTime(dueAt)}`,
      payload: { taskId: task.id, title: task.title, fromDueAt: task.dueAt, toDueAt: dueAt },
    },
  };
}

const EDIT_SCOPES: CalendarEditScope[] = ['occurrence', 'following', 'all'];

/** 例外事件 id 里存的是原始 occurrence 键；改过时间后 occurrenceStart 会变。 */
function occurrenceKeyOf(event: CalendarEvent): string {
  const prefix = `${event.masterId}@`;
  return event.id.startsWith(prefix) ? event.id.slice(prefix.length) : event.occurrenceStart;
}

function localDateKey(value: string): string {
  if (DATE_ONLY.test(value)) return value;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value.slice(0, 10);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function recurrenceLabel(event: CalendarEvent): string {
  if (event.recurrence === 'daily') return '每天';
  if (event.recurrence === 'weekly') return '每周';
  if (event.recurrence === 'monthly') return '每月';
  return '';
}

/** 重复日程选哪一次：显式键 > 日期 > 下一次（没有未来 occurrence 时取窗口内最后一次）。 */
function pickOccurrence(
  candidates: CalendarEvent[],
  args: Record<string, unknown>,
): { event: CalendarEvent } | { error: string } {
  const wantedKey = text(args.occurrenceStart, 64);
  if (wantedKey) {
    const found = candidates.find(
      (event) => occurrenceKeyOf(event) === wantedKey || event.occurrenceStart === wantedKey,
    );
    return found
      ? { event: found }
      : { error: '这个系列里找不到这一次；请在日历里选范围，或带上具体日期。' };
  }
  const wantedDate = text(args.occurrenceDate, 40);
  if (wantedDate) {
    const day = localDateKey(wantedDate);
    const matches = candidates.filter((event) => localDateKey(event.occurrenceStart) === day);
    if (matches.length === 1) return { event: matches[0] };
    if (!matches.length) return { error: `这个系列在 ${day} 没有日程。` };
    return { error: `${day} 有不止一次，请带上具体时间，或到日历里选范围。` };
  }
  const now = Date.now();
  const upcoming = candidates.filter((event) => Date.parse(event.occurrenceStart) >= now - 60_000);
  const chosen = upcoming[0] ?? candidates[candidates.length - 1];
  return chosen ? { event: chosen } : { error: '找不到这个日程。' };
}

/** 重复日程的范围必须由模型显式给出，不能默认拆系列。 */
function resolveScope(
  event: CalendarEvent,
  args: Record<string, unknown>,
): { scope: CalendarEditScope } | { error: string } {
  if (event.recurrence === 'none') return { scope: 'all' };
  const raw = String(args.scope ?? '').trim();
  if (!raw) {
    return {
      error: `「${event.title}」是重复日程，请说明范围：仅这一次（occurrence）/ 此后所有（following）/ 整个系列（all）。`,
    };
  }
  if (!EDIT_SCOPES.includes(raw as CalendarEditScope)) {
    return { error: 'scope 只能是 occurrence / following / all。' };
  }
  return { scope: raw as CalendarEditScope };
}

function findCalendarEvent(
  context: ActionContext | undefined,
  args: Record<string, unknown>,
): { event: CalendarEvent } | { error: string } {
  const events = (context?.events ?? []).filter(
    (event) => event.status !== 'cancelled' && event.source !== 'cycle',
  );
  const id = text(args.eventId, 64);
  let candidates: CalendarEvent[];
  if (id) {
    candidates = events.filter((event) => event.masterId === id || event.id === id);
    if (!candidates.length) return { error: '找不到这个日程，可能在提议前已经被删掉了。' };
  } else {
    const title = text(args.title, 120);
    if (!title) return { error: '需要指定是哪个日程（传 eventId 或现有标题）。' };
    // 重复日程会有很多同名 occurrence；先按 master 去重（优先取非例外的），再选具体哪一次。
    const masters = new Map<string, CalendarEvent>();
    for (const event of events) {
      const current = masters.get(event.masterId);
      if (!current || (current.isException && !event.isException)) {
        masters.set(event.masterId, event);
      }
    }
    const match = matchByTitle([...masters.values()], (event) => event.title, title);
    if ('reason' in match) {
      return {
        error:
          match.reason === 'many'
            ? `有好几个日程都对得上「${title}」，请说得更具体（比如带上日期/时间）。`
            : `没找到叫「${title}」的日程。`,
      };
    }
    candidates = events.filter((event) => event.masterId === match.item.masterId);
  }
  return pickOccurrence(candidates, args);
}

/** “整个系列”：把这次 occurrence 的位移换算到主事件，保留系列锚点。 */
function shiftMasterStart(event: CalendarEvent, newOccurrenceStart: string): string {
  if (event.allDay) {
    return addDateDays(
      event.startAt.slice(0, 10),
      dateGap(event.occurrenceStart.slice(0, 10), newOccurrenceStart.slice(0, 10)),
    );
  }
  return new Date(
    Date.parse(event.startAt) + (Date.parse(newOccurrenceStart) - Date.parse(event.occurrenceStart)),
  ).toISOString();
}

function shiftMasterEnd(event: CalendarEvent, newOccurrenceEnd: string): string {
  if (event.allDay) {
    return addDateDays(
      event.endAt.slice(0, 10),
      dateGap(event.occurrenceEnd.slice(0, 10), newOccurrenceEnd.slice(0, 10)),
    );
  }
  return new Date(
    Date.parse(event.endAt) + (Date.parse(newOccurrenceEnd) - Date.parse(event.occurrenceEnd)),
  ).toISOString();
}

function normalizeCalendarUpdate(
  args: Record<string, unknown>,
  context: ActionContext | undefined,
): ToolCallNormalize {
  const found = findCalendarEvent(context, args);
  if ('error' in found) return { ok: false, kind: 'update_calendar_event', error: found.error };
  const event = found.event;
  const scopeResult = resolveScope(event, args);
  if ('error' in scopeResult) {
    return { ok: false, kind: 'update_calendar_event', error: scopeResult.error };
  }
  const scope = scopeResult.scope;
  const series = event.recurrence !== 'none';
  if (series && scope === 'all' && event.isException) {
    return {
      ok: false,
      kind: 'update_calendar_event',
      error: '选中的这一次是单次例外；要改整个系列请到日历里选“全部”，或先处理例外。',
    };
  }
  const scopeLabel = !series
    ? ''
    : scope === 'all'
      ? '（整个系列）'
      : scope === 'occurrence'
        ? `（仅这一次 · ${whenLabel(event.occurrenceStart, event.allDay)}）`
        : `（此后所有 · 从 ${whenLabel(event.occurrenceStart, event.allDay)} 起）`;

  let startAt = event.occurrenceStart;
  let endAt = event.occurrenceEnd;
  let startChanged = false;
  let endChanged = false;
  let notesChanged = false;
  let newTitle: string | undefined;

  if (args.startAt !== undefined && String(args.startAt).trim()) {
    const when = normalizeWhen(args.startAt);
    if (!when) return { ok: false, kind: 'update_calendar_event', error: '新的开始时间无法识别。' };
    if (event.allDay) {
      startAt = when.iso.slice(0, 10);
    } else if (when.dateOnly) {
      return {
        ok: false,
        kind: 'update_calendar_event',
        error: '这是定时日程，新的开始时间要带具体时间（几点）。',
      };
    } else {
      startAt = when.iso;
    }
    startChanged = true;
  }

  if (args.endAt !== undefined && String(args.endAt).trim()) {
    const when = normalizeWhen(args.endAt);
    if (!when) return { ok: false, kind: 'update_calendar_event', error: '新的结束时间无法识别。' };
    if (event.allDay) {
      endAt = when.iso.slice(0, 10);
    } else if (when.dateOnly) {
      return {
        ok: false,
        kind: 'update_calendar_event',
        error: '这是定时日程，新的结束时间要带具体时间（几点）。',
      };
    } else {
      endAt = when.iso;
    }
    endChanged = true;
  } else if (startChanged) {
    // 只改开始时间时保持原时长，避免日程被悄悄压成零长度。
    if (event.allDay) {
      const span = Math.max(1, dateGap(event.occurrenceStart.slice(0, 10), event.occurrenceEnd.slice(0, 10)));
      endAt = addDateDays(startAt.slice(0, 10), span);
    } else {
      const durationMs = Math.max(60000, Date.parse(event.occurrenceEnd) - Date.parse(event.occurrenceStart));
      endAt = new Date(Date.parse(startAt) + durationMs).toISOString();
    }
    endChanged = true;
  }

  if (args.notes !== undefined) {
    notesChanged = true;
  }

  // 传了和原来相同的值不算“改动”。
  if (startChanged && startAt === event.occurrenceStart) startChanged = false;
  if (endChanged && endAt === event.occurrenceEnd) endChanged = false;

  if (args.newTitle !== undefined && String(args.newTitle).trim()) {
    newTitle = text(args.newTitle, 120);
    if (!newTitle) {
      return { ok: false, kind: 'update_calendar_event', error: '新标题不能为空。' };
    }
    // 改成同名等于没改，避免出现一张空的确认卡。
    if (newTitle === event.title) newTitle = undefined;
  }

  if (!startChanged && !endChanged && !notesChanged && newTitle === undefined) {
    return {
      ok: false,
      kind: 'update_calendar_event',
      error: '没有要改的内容（标题/开始/结束/备注至少要改一项）。',
    };
  }

  if (event.allDay) {
    if (dateGap(startAt.slice(0, 10), endAt.slice(0, 10)) < 1) {
      return { ok: false, kind: 'update_calendar_event', error: '全天日程的结束日期要晚于开始日期。' };
    }
  } else if (Date.parse(endAt) <= Date.parse(startAt)) {
    return { ok: false, kind: 'update_calendar_event', error: '结束时间要晚于开始时间。' };
  }

  const changes: string[] = [];
  if (newTitle !== undefined) {
    changes.push(`标题「${event.title}」→「${newTitle}」`);
  }
  if (startChanged) {
    changes.push(`${whenLabel(event.occurrenceStart, event.allDay)} → ${whenLabel(startAt, event.allDay)}`);
  } else if (endChanged) {
    changes.push(`结束 ${whenLabel(event.occurrenceEnd, event.allDay)} → ${whenLabel(endAt, event.allDay)}`);
  }
  if (notesChanged) changes.push('备注已更新');

  const payload: Record<string, unknown> = {
    eventId: event.masterId,
    title: event.title,
    scope,
    oldStartAt: event.occurrenceStart,
    oldEndAt: event.occurrenceEnd,
    allDay: event.allDay,
  };
  if (series && scope !== 'all') payload.occurrenceStart = occurrenceKeyOf(event);
  if (newTitle !== undefined) payload.newTitle = newTitle;
  if (notesChanged) payload.notes = text(args.notes, 2000);
  if (series && scope === 'all') {
    // “整个系列”按这次 occurrence 的位移换算到主事件，保留系列锚点。
    if (startChanged) payload.startAt = shiftMasterStart(event, startAt);
    if (endChanged) payload.endAt = shiftMasterEnd(event, endAt);
  } else {
    if (startChanged) payload.startAt = startAt;
    if (endChanged) payload.endAt = endAt;
  }

  return {
    ok: true,
    draft: {
      kind: 'update_calendar_event',
      preview: `修改日程「${event.title}」${scopeLabel}：${changes.join('；')}`,
      payload,
    },
  };
}

function normalizeDeleteTask(
  args: Record<string, unknown>,
  context: ActionContext | undefined,
): ToolCallNormalize {
  const found = findTask(context, args);
  if ('error' in found) return { ok: false, kind: 'delete_task', error: found.error };
  const task = found.task;
  return {
    ok: true,
    draft: {
      kind: 'delete_task',
      preview: `删除任务「${task.title}」${
        task.dueAt ? `（原定 ${formatDateTime(task.dueAt)}）` : '（没定时间）'
      }`,
      payload: { taskId: task.id, title: task.title, dueAt: task.dueAt },
    },
  };
}

function normalizeDeleteCalendarEvent(
  args: Record<string, unknown>,
  context: ActionContext | undefined,
): ToolCallNormalize {
  const found = findCalendarEvent(context, args);
  if ('error' in found) return { ok: false, kind: 'delete_calendar_event', error: found.error };
  const event = found.event;
  const scopeResult = resolveScope(event, args);
  if ('error' in scopeResult) {
    return { ok: false, kind: 'delete_calendar_event', error: scopeResult.error };
  }
  const scope = scopeResult.scope;
  const series = event.recurrence !== 'none';
  const when = whenLabel(event.occurrenceStart, event.allDay);
  const repeat = recurrenceLabel(event);
  const scopeLabel = !series
    ? ''
    : scope === 'occurrence'
      ? `（仅这一次 · ${when}）`
      : scope === 'following'
        ? `（此后所有 · 从 ${when} 起${repeat ? `，${repeat}` : ''}）`
        : `（整个系列 · ${repeat ? `${repeat} ` : ''}从 ${when} 起）`;
  return {
    ok: true,
    draft: {
      kind: 'delete_calendar_event',
      preview: `删除日程「${event.title}」${scopeLabel}${series ? '' : `：${when}`}`,
      payload: {
        eventId: event.masterId,
        title: event.title,
        scope,
        allDay: event.allDay,
        ...(series && scope !== 'all' ? { occurrenceStart: occurrenceKeyOf(event) } : {}),
      },
    },
  };
}

const TOOL_KINDS: ActionKind[] = [
  'create_task',
  'complete_task',
  'reschedule_task',
  'delete_task',
  'create_calendar_event',
  'update_calendar_event',
  'delete_calendar_event',
  'save_memory',
  'update_cycle',
  'create_goal',
];

function unknownTool(name: string): ToolCallNormalize {
  return { ok: false, kind: 'unknown', error: `模型调用了未知工具：${name}` };
}

function normalizeTask(args: Record<string, unknown>): ToolCallNormalize {
  const title = text(args.title, 120);
  if (!title) return { ok: false, kind: 'create_task', error: '任务缺少标题。' };
  let dueAt: string | null = null;
  if (args.dueAt !== undefined && args.dueAt !== null && String(args.dueAt).trim()) {
    const when = normalizeWhen(args.dueAt);
    if (!when) return { ok: false, kind: 'create_task', error: '任务时间无法识别。' };
    // 只有日期时按当天 09:00 处理，避免落到 UTC 零点；带具体时间的过去钟点按“第二天同一时刻”滚。
    dueAt = when.dateOnly
      ? new Date(`${when.iso}T09:00:00`).toISOString()
      : nextFutureWallClock(when.iso).iso;
  }
  const conditionType = args.conditionType === 'focus_minutes' ? 'focus_minutes' : 'manual';
  const conditionTarget =
    conditionType === 'focus_minutes' ? clampInt(args.conditionTarget, 1, 720, 30) : 0;
  const conditionFocusTitle =
    conditionType === 'focus_minutes' ? text(args.conditionFocusTitle, 40) : '';
  const payload: TaskCreateInput = {
    title,
    notes: text(args.notes, 1000),
    dueAt,
    durationMin: clampInt(args.durationMin, 0, 1440, 0),
    priority: clampInt(args.priority, 0, 3, 0) as TaskCreateInput['priority'],
    remind: true,
    conditionType,
    conditionTarget,
    conditionFocusTitle,
  };
  return {
    ok: true,
    draft: {
      kind: 'create_task',
      preview: `创建任务「${title}」${dueAt ? `，到期 ${formatDateTime(dueAt)}` : '（没定时间）'}${conditionType === 'focus_minutes' ? `，需专注 ${conditionTarget} 分钟${conditionFocusTitle ? `（${conditionFocusTitle}）` : ''}` : ''}`,
      payload: payload as unknown as Record<string, unknown>,
    },
  };
}

function normalizeCalendar(args: Record<string, unknown>): ToolCallNormalize {
  const title = text(args.title, 120);
  if (!title) return { ok: false, kind: 'create_calendar_event', error: '日程缺少标题。' };
  const start = normalizeWhen(args.startAt);
  if (!start) return { ok: false, kind: 'create_calendar_event', error: '日程开始时间无效。' };
  const allDay = Boolean(args.allDay) || start.dateOnly;
  const category = CALENDAR_CATEGORIES.includes(String(args.category ?? ''))
    ? String(args.category)
    : 'personal';
  let startAt = start.iso;
  let rollDays = 0;
  if (!allDay) {
    // “今晚 00:20”这种已经过去的钟点，滚到下一个同一时刻（次日凌晨）。
    const rolled = nextFutureWallClock(start.iso);
    startAt = rolled.iso;
    rollDays = rolled.days;
  }
  let endAt: string | undefined;
  if (allDay) {
    // 全天事件用日期字符串；结束日按半开区间 +1 天由 CalendarStore 兜底。
    startAt = start.iso.slice(0, 10);
    if (args.endAt) {
      const end = normalizeWhen(args.endAt);
      if (!end) return { ok: false, kind: 'create_calendar_event', error: '日程结束时间无效。' };
      endAt = end.iso.slice(0, 10);
    }
  } else {
    if (args.endAt) {
      const end = normalizeWhen(args.endAt);
      if (!end || end.dateOnly) {
        return { ok: false, kind: 'create_calendar_event', error: '日程结束时间需要带具体时间。' };
      }
      const endDate = new Date(end.iso);
      endDate.setDate(endDate.getDate() + rollDays);
      endAt = endDate.toISOString();
    }
  }
  const payload: CalendarEventInput = {
    title,
    notes: text(args.notes, 2000),
    startAt,
    endAt: endAt ?? startAt,
    allDay,
    category,
    remindStart: true,
    remindBefore: 10,
  };
  return {
    ok: true,
    draft: {
      kind: 'create_calendar_event',
      preview: `创建日程「${title}」，${allDay ? `${startAt} 全天` : formatDateTime(startAt)}`,
      payload: payload as unknown as Record<string, unknown>,
    },
  };
}

function normalizeMemory(args: Record<string, unknown>, settings: LabSettings): ToolCallNormalize {
  if (!settings.memoryEnabled) {
    return { ok: false, kind: 'save_memory', error: '记忆已关闭，不能保存记忆。' };
  }
  const content = text(args.text, 500);
  if (content.length < 2) return { ok: false, kind: 'save_memory', error: '记忆内容太短。' };
  const sexual = looksSexual(content);
  if (sexual && !settings.r18Enabled) {
    return { ok: false, kind: 'save_memory', error: 'R18 未开启，不能保存这类记忆。' };
  }
  const kind = MEMORY_KINDS.includes(String(args.kind ?? ''))
    ? String(args.kind)
    : 'fact';
  const tags = Array.isArray(args.tags)
    ? [...new Set(args.tags.map((tag) => text(tag, 20)).filter(Boolean))].slice(0, 6)
    : [];
  const sensitivity = sexual || looksIntimate(content) ? 'sensitive' : 'normal';
  return {
    ok: true,
    draft: {
      kind: 'save_memory',
      preview: `记住：${content.slice(0, 80)}${content.length > 80 ? '…' : ''}`,
      payload: {
        text: content,
        kind,
        tags,
        sensitivity,
        r18: sexual && settings.r18Enabled,
      },
    },
  };
}

/** 本地日期键（YYYY-MM-DD）；带时间的输入按本地日历日算，非法返回 null。 */
function parseLocalDateKey(value: unknown): string | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (DATE_ONLY.test(raw)) {
    const date = new Date(`${raw}T12:00:00`);
    if (!Number.isFinite(date.getTime())) return null;
    return raw;
  }
  const timestamp = Date.parse(raw);
  if (!Number.isFinite(timestamp)) return null;
  const date = new Date(timestamp);
  const pad = (part: number): string => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function todayKey(): string {
  return parseLocalDateKey(new Date()) ?? '';
}

/**
 * 经期：开始/结束/补录/改周期设置。
 *
 * 删除故意不做——删除是破坏性操作，保留在“设置 → 关于你 → 经期”；
 * 这里所有动作都只生成确认卡，用户点确认后才由 executeAction 写入。
 */
function normalizeCycle(args: Record<string, unknown>, context?: ActionContext): ToolCallNormalize {
  const action = String(args.action ?? '').trim();
  const today = todayKey();
  const periods = context?.periods ?? [];

  if (action === 'set') {
    const cycleRaw = args.cycleDays === undefined ? null : Number(args.cycleDays);
    const periodRaw = args.periodDays === undefined ? null : Number(args.periodDays);
    const cycleDays = cycleRaw === null ? null : Math.round(cycleRaw);
    const periodDays = periodRaw === null ? null : Math.round(periodRaw);
    if (cycleDays === null && periodDays === null) {
      return { ok: false, kind: 'update_cycle', error: '要说明改周期天数还是经期天数。' };
    }
    if (cycleDays !== null && (!Number.isFinite(cycleDays) || cycleDays < 21 || cycleDays > 45)) {
      return { ok: false, kind: 'update_cycle', error: '周期长度需要在 21–45 天之间。' };
    }
    if (periodDays !== null && (!Number.isFinite(periodDays) || periodDays < 1 || periodDays > 10)) {
      return { ok: false, kind: 'update_cycle', error: '经期持续天数需要在 1–10 天之间。' };
    }
    const parts: string[] = [];
    if (cycleDays !== null) parts.push(`周期 ${cycleDays} 天`);
    if (periodDays !== null) parts.push(`经期 ${periodDays} 天`);
    return {
      ok: true,
      draft: {
        kind: 'update_cycle',
        preview: `调整经期设置：${parts.join('、')}`,
        payload: {
          action: 'set',
          ...(cycleDays !== null ? { cycleDays } : {}),
          ...(periodDays !== null ? { periodDays } : {}),
        },
      },
    };
  }

  if (action !== 'start' && action !== 'end' && action !== 'add') {
    return { ok: false, kind: 'update_cycle', error: '经期操作只支持开始/结束/补录/改设置。' };
  }
  const date = parseLocalDateKey(args.date);
  if (!date) {
    return { ok: false, kind: 'update_cycle', error: '经期日期无法识别，需要具体年月日。' };
  }
  if (today && date > today) {
    return { ok: false, kind: 'update_cycle', error: '不能记录未来的经期日期。' };
  }

  if (action === 'start' || action === 'add') {
    if (periods.some((period) => period.startDate === date)) {
      return {
        ok: false,
        kind: 'update_cycle',
        error: `${date} 已经有一条经期记录了，不用重复记。`,
      };
    }
    let endDate: string | undefined;
    if (action === 'add' && args.endDate !== undefined && args.endDate !== null) {
      const parsed = parseLocalDateKey(args.endDate);
      if (!parsed) {
        return { ok: false, kind: 'update_cycle', error: '经期结束日期无法识别。' };
      }
      if (parsed < date) {
        return { ok: false, kind: 'update_cycle', error: '结束日期不能早于开始日期。' };
      }
      if (today && parsed > today) {
        return { ok: false, kind: 'update_cycle', error: '不能记录未来的经期日期。' };
      }
      endDate = parsed;
    }
    return {
      ok: true,
      draft: {
        kind: 'update_cycle',
        preview:
          action === 'start'
            ? `记录经期：${date} 开始`
            : `补录经期：${date}${endDate ? ` – ${endDate}` : ' 开始（结束日未填）'}`,
        payload: {
          action,
          startDate: date,
          ...(endDate ? { endDate } : {}),
        },
      },
    };
  }

  // end：找最近一条还没写结束日、且开始日不晚于这次的记录。
  const open = periods
    .filter((period) => !period.endDate && period.startDate <= date)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  if (!open) {
    return {
      ok: false,
      kind: 'update_cycle',
      error: '没有找到还没结束的经期记录；先记“今天来了”，或到设置里补录。',
    };
  }
  return {
    ok: true,
    draft: {
      kind: 'update_cycle',
      preview: `结束经期：${open.startDate} – ${date}`,
      payload: {
        action: 'end',
        periodId: open.id,
        startDate: open.startDate,
        endDate: date,
      },
    },
  };
}

/** 长期目标：只在用户明确要定长期计划/目标时提议，确认后写入 plan_goals。 */
function normalizeGoal(args: Record<string, unknown>): ToolCallNormalize {
  const title = text(args.title, 80);
  if (title.length < 2) {
    return { ok: false, kind: 'create_goal', error: '长期目标至少要有 2 个字。' };
  }
  const horizon = text(args.horizon, 20) || 'week';
  const payload: PlanGoalInput = {
    title,
    why: text(args.why, 300),
    horizon,
  };
  return {
    ok: true,
    draft: {
      kind: 'create_goal',
      preview: `新建长期目标「${title}」，期限 ${horizon}`,
      payload: payload as unknown as Record<string, unknown>,
    },
  };
}

/** 把模型返回的 tool call 参数规范化；不合法就拒绝，不会写入任何数据。 */
export function normalizeToolCall(
  name: string,
  argumentsJson: string,
  settings: LabSettings,
  context?: ActionContext,
): ToolCallNormalize {
  let parsed: unknown;
  try {
    parsed = JSON.parse(argumentsJson || '{}');
  } catch {
    const kind: ActionKind = TOOL_KINDS.includes(name as ActionKind)
      ? (name as ActionKind)
      : 'unknown';
    return { ok: false, kind, error: '工具参数不是合法 JSON。' };
  }
  const args = asRecord(parsed);
  if (name === 'create_task') return normalizeTask(args);
  if (name === 'complete_task') return normalizeCompleteTask(args, context);
  if (name === 'reschedule_task') return normalizeRescheduleTask(args, context);
  if (name === 'delete_task') return normalizeDeleteTask(args, context);
  if (name === 'create_calendar_event') return normalizeCalendar(args);
  if (name === 'update_calendar_event') return normalizeCalendarUpdate(args, context);
  if (name === 'delete_calendar_event') return normalizeDeleteCalendarEvent(args, context);
  if (name === 'save_memory') return normalizeMemory(args, settings);
  if (name === 'update_cycle') return normalizeCycle(args, context);
  if (name === 'create_goal') return normalizeGoal(args);
  return unknownTool(name);
}

/** 给 DeepSeek 的工具定义；记忆关闭时不提供 save_memory。 */
export function chatToolDefinitions(settings: LabSettings): unknown[] {
  const tools: unknown[] = [
    {
      type: 'function',
      function: {
        name: 'create_task',
        description:
          '在日程里新建一个待办任务。只在用户明确要求或同意时调用；调用后用户还需要在聊天里点确认，不会立即创建。如果已有同名任务，只是想改时间或标记完成，用 reschedule_task / complete_task，不要重复新建。',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', description: '任务标题，简短具体' },
            dueAt: {
              type: 'string',
              description:
                'ISO 8601 时间（带时区或本地时间）；只有日期也可以。没有明确时间就省略。必须是未来时间：如果用户说的时间今天已经过了（比如下午 3 点说“今晚 00:20”），要落到下一个同一时刻（次日凌晨）。',
            },
            durationMin: { type: 'integer', minimum: 0, maximum: 1440 },
            priority: { type: 'integer', minimum: 0, maximum: 3, description: '0 普通，3 最高' },
            conditionType: {
              type: 'string',
              enum: ['manual', 'focus_minutes'],
              description: '完成条件：manual 手动勾选；focus_minutes 需专注满 N 分钟',
            },
            conditionTarget: {
              type: 'integer',
              minimum: 1,
              maximum: 720,
              description: 'conditionType=focus_minutes 时需要的专注分钟数',
            },
            conditionFocusTitle: {
              type: 'string',
              description: '只统计这个专注任务名的分钟数；留空=任意专注',
            },
            notes: { type: 'string' },
          },
          required: ['title'],
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'complete_task',
        description:
          '把一件还没完成的任务标记为完成。只在用户明确说做完了/帮他勾掉时调用；调用后需要用户确认，不会立即完成。任务用标题定位；找不到或重名会返回失败卡。',
        parameters: {
          type: 'object',
          properties: {
            taskId: { type: 'string', description: '任务 id；已知才传，通常用 title 就行' },
            title: {
              type: 'string',
              description: '任务标题，可以用用户说的简称（如“周报”）；会有唯一匹配才执行',
            },
          },
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'reschedule_task',
        description:
          '修改一件已有待办任务的到期时间。只在用户要求“挪到/改到/推迟到某个时间”时调用；只改到期时间，不动标题和备注；调用后需要用户确认。不要用 create_task 另建一条。',
        parameters: {
          type: 'object',
          properties: {
            taskId: { type: 'string', description: '任务 id；已知才传，通常用 title 就行' },
            title: { type: 'string', description: '现有任务标题，可用简称；会有唯一匹配才执行' },
            dueAt: {
              type: 'string',
              description: '新的到期时间（ISO 8601 或 YYYY-MM-DD）；必须能从用户的话里确定',
            },
          },
          required: ['dueAt'],
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'delete_task',
        description:
          '删除一件已有待办任务。只在用户明确要求删除/删掉这条时调用；删除不可撤销，用户还要在确认卡上再点一次“确定删除”才会真的删。不要为了“整理”而主动提议删除。',
        parameters: {
          type: 'object',
          properties: {
            taskId: { type: 'string', description: '任务 id；已知才传，通常用 title 就行' },
            title: { type: 'string', description: '现有任务标题，可用简称；会有唯一匹配才执行' },
          },
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'create_calendar_event',
        description:
          '在日历里新建一个日程/事件。只在用户明确要求或同意时调用；调用后需要用户确认，不会立即创建。要改已有日程用 update_calendar_event。',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            startAt: { type: 'string', description: 'ISO 8601 时间；全天事件用 YYYY-MM-DD' },
            endAt: { type: 'string', description: '可选；全天用 YYYY-MM-DD，定时事件用 ISO' },
            allDay: { type: 'boolean' },
            category: {
              type: 'string',
              enum: CALENDAR_CATEGORIES,
            },
            notes: { type: 'string' },
          },
          required: ['title', 'startAt'],
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'update_calendar_event',
        description:
          '修改一个已有的日程：改标题、开始/结束时间或备注。只在用户要求改已有日程时调用；调用后需要用户确认。重复日程必须在 scope 里说明是仅这一次 / 此后所有 / 整个系列，不能默认拆系列。',
        parameters: {
          type: 'object',
          properties: {
            eventId: { type: 'string', description: '日程 id；已知才传，通常用 title 定位' },
            title: { type: 'string', description: '要改的那个日程的现有标题（用于定位）' },
            newTitle: { type: 'string', description: '改后的标题；不改就不传' },
            startAt: { type: 'string', description: '新的开始时间；全天日程用 YYYY-MM-DD，定时日程要带时间' },
            endAt: { type: 'string', description: '可选；不传就保持原时长' },
            notes: { type: 'string', description: '新的备注；不改就不传' },
            scope: {
              type: 'string',
              enum: ['occurrence', 'following', 'all'],
              description: '重复日程必填：仅这一次 / 此后所有 / 整个系列；单次日程可省略',
            },
            occurrenceDate: {
              type: 'string',
              description: '重复日程可选：要改的是哪一天（YYYY-MM-DD）；不传取最近一次',
            },
          },
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'delete_calendar_event',
        description:
          '删除一个已有的日程。只在用户明确要求删除这条日程时调用；删除不可撤销，用户还要在确认卡上再点一次“确定删除”才会真的删。重复日程必须在 scope 里说明是仅这一次 / 此后所有 / 整个系列。',
        parameters: {
          type: 'object',
          properties: {
            eventId: { type: 'string', description: '日程 id；已知才传，通常用 title 定位' },
            title: { type: 'string', description: '要删的那个日程的现有标题（用于定位）' },
            scope: {
              type: 'string',
              enum: ['occurrence', 'following', 'all'],
              description: '重复日程必填：仅这一次 / 此后所有 / 整个系列；单次日程可省略',
            },
            occurrenceDate: {
              type: 'string',
              description: '重复日程可选：要删的是哪一天（YYYY-MM-DD）；不传取最近一次',
            },
          },
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'create_goal',
        description:
          '新建一个长期目标（例如“三个月内考到雅思 6.5”“写完一本十万字的小说”）。只在用户明确说要定长期目标/长期计划时调用；一次任务、今天的待办不要用这个。调用后需要用户确认，不会立即写入。',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', description: '目标标题，简短具体，2–80 字' },
            why: { type: 'string', description: '为什么想做/完成标准，可选，最多 300 字' },
            horizon: {
              type: 'string',
              description: '期限：week / month / long，也可以写“三个月内”等短文本',
            },
          },
          required: ['title'],
          additionalProperties: false,
        },
      },
    },
  ];
  const cycleEnabled =
    settings.userGender !== 'male' &&
    (settings.periodEnabled ?? settings.userGender === 'female');
  if (cycleEnabled) {
    tools.push({
      type: 'function',
      function: {
        name: 'update_cycle',
        description:
          '记录或修改用户的经期（月经）历史与周期设置。只在用户明确说“今天来了/结束了/周期改成 X 天/补录上次”时调用；调用后需要用户确认，不会立即写入。删除经期记录不在工具范围内，请让用户到“设置 → 关于你 → 经期”操作。不做医学诊断、不推荐药物、不预测安全期。',
        parameters: {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              enum: ['start', 'end', 'add', 'set'],
              description:
                'start=今天/某天来了；end=这次经期结束；add=补录一段历史；set=改周期或经期天数（不写历史）',
            },
            date: {
              type: 'string',
              description: '开始/结束/补录的日期（YYYY-MM-DD）；end 用结束当天。必须是今天或过去。',
            },
            endDate: {
              type: 'string',
              description: '补录（action=add）时可选：结束日期（YYYY-MM-DD）',
            },
            cycleDays: {
              type: 'integer',
              minimum: 21,
              maximum: 45,
              description: 'action=set 时：周期长度（天）',
            },
            periodDays: {
              type: 'integer',
              minimum: 1,
              maximum: 10,
              description: 'action=set 时：经期持续（天）',
            },
          },
          required: ['action'],
          additionalProperties: false,
        },
      },
    });
  }
  if (settings.memoryEnabled) {
    tools.push({
      type: 'function',
      function: {
        name: 'save_memory',
        description:
          '保存一条关于用户的长期记忆。只在用户明确说“记住……”或同意保存时调用；调用后需要用户确认。不要保存一次性闲聊。',
        parameters: {
          type: 'object',
          properties: {
            text: { type: 'string', description: '一句完整、可独立理解的话' },
            kind: { type: 'string', enum: MEMORY_KINDS },
            tags: { type: 'array', items: { type: 'string' } },
          },
          required: ['text'],
          additionalProperties: false,
        },
      },
    });
  }
  return tools;
}

/** 行动账本注入提示词的一行；记忆不回声正文，避免敏感内容反复进上下文。 */
export function actionLedgerLine(action: {
  kind: ActionKind;
  preview: string;
  createdAt: string;
  payload: Record<string, unknown>;
}): string {
  const date = action.createdAt.slice(0, 16).replace('T', ' ');
  if (action.kind === 'save_memory') return `${date} 保存了一条记忆（已确认）`;
  // 经期日期不重复进账本行：提示词里已经有经期模块的一句摘要，避免敏感信息反复出现。
  if (action.kind === 'update_cycle') return `${date} 更新了经期记录（已确认）`;
  return `${date} ${action.preview}（已确认）`;
}
