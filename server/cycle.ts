import type { CalendarEvent, LabSettings } from '../src/shared/types.ts';

export type CycleSettingsSource = Pick<
  LabSettings,
  | 'userGender'
  | 'periodEnabled'
  | 'periodReminderEnabled'
  | 'periodCycleDays'
  | 'periodLengthDays'
  | 'periodLastStart'
>;

export interface CycleSettings {
  /** 男性隐藏入口；女/其他可见。 */
  visible: boolean;
  enabled: boolean;
  reminders: boolean;
  cycleDays: number;
  periodDays: number;
  /** YYYY-MM-DD；空字符串表示待设定。 */
  lastStart: string;
}

export interface CycleState extends CycleSettings {
  today: string;
  /** 下一次预计开始日；没有最近一次记录时为 null。 */
  nextStart: string | null;
  daysUntilNext: number | null;
  /** 今天在经期内的第几天（1 开始）；不在经期为 null。 */
  currentDay: number | null;
  predictedStarts: string[];
}

export interface CycleReminder {
  kind: 'before' | 'care';
  /** 用于 scheduler-state 去重。 */
  key: string;
  text: string;
}

export function isDateKey(value: unknown): value is string {
  const text = String(value ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T12:00:00`);
  return Number.isFinite(date.getTime()) && dateKey(date) === text;
}

export function dateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseKey(value: string): Date | null {
  if (!isDateKey(value)) return null;
  return new Date(`${value}T12:00:00`);
}

function addDays(value: string, days: number): string {
  const date = parseKey(value);
  if (!date) return value;
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

/** 返回 b - a 的天数；用本地中午避免夏令时/时区把日期切错。 */
export function daysBetween(a: string, b: string): number {
  const start = parseKey(a);
  const end = parseKey(b);
  if (!start || !end) return 0;
  return Math.round((end.getTime() - start.getTime()) / 86400000);
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

/**
 * 开关默认值：女默认开，男隐藏且关闭，其他可见但默认关。
 * null 表示“跟随性别默认”，用户手动勾选后存 true/false。
 */
export function resolveCycleSettings(settings: CycleSettingsSource): CycleSettings {
  const visible = settings.userGender !== 'male';
  const autoEnabled = settings.userGender === 'female';
  const enabled = visible && (settings.periodEnabled ?? autoEnabled);
  return {
    visible,
    enabled,
    reminders: enabled && (settings.periodReminderEnabled ?? autoEnabled),
    cycleDays: clampInt(settings.periodCycleDays, 21, 45, 28),
    periodDays: clampInt(settings.periodLengthDays, 1, 10, 5),
    lastStart: isDateKey(settings.periodLastStart) ? settings.periodLastStart : '',
  };
}

export function cycleState(settings: CycleSettingsSource, now = new Date()): CycleState {
  const resolved = resolveCycleSettings(settings);
  const today = dateKey(now);
  const base: CycleState = {
    ...resolved,
    today,
    nextStart: null,
    daysUntilNext: null,
    currentDay: null,
    predictedStarts: [],
  };
  if (!resolved.enabled || !resolved.lastStart) return base;

  const todayDate = parseKey(today);
  const startDate = parseKey(resolved.lastStart);
  if (!todayDate || !startDate) return base;

  const diff = daysBetween(resolved.lastStart, today);
  const currentDay = diff >= 0 && diff < resolved.periodDays ? diff + 1 : null;

  let nextStart = addDays(resolved.lastStart, resolved.cycleDays);
  if (diff < 0) {
    // 用户填了未来日期：先按这个日期当“下一次”，不往下推。
    nextStart = resolved.lastStart;
  } else {
    // 历史记录可能很久没更新，逐周期推进到不早于今天，避免预测停在过去。
    for (let index = 0; index < 200; index += 1) {
      const nextDate = parseKey(nextStart);
      if (!nextDate || nextDate.getTime() >= todayDate.getTime()) break;
      nextStart = addDays(nextStart, resolved.cycleDays);
    }
  }

  const predictedStarts: string[] = [];
  for (let index = 0; index < 12; index += 1) {
    predictedStarts.push(addDays(nextStart, resolved.cycleDays * index));
  }

  return {
    ...base,
    nextStart,
    daysUntilNext: daysBetween(today, nextStart),
    currentDay,
    predictedStarts,
  };
}

function cycleEvent(
  start: string,
  title: string,
  kind: 'actual' | 'predicted',
  now: Date,
): CalendarEvent {
  const end = addDays(start, 1);
  const timestamp = now.toISOString();
  return {
    id: `cycle:${kind}:${start}`,
    masterId: `cycle:${kind}:${start}`,
    title,
    notes:
      kind === 'actual'
        ? '来自“关于你 → 经期”的记录。'
        : '根据“关于你 → 经期”设置估算，日期可能前后差几天；仅供参考，不是诊断，也不能作为避孕依据。',
    startAt: start,
    endAt: end,
    occurrenceStart: start,
    occurrenceEnd: end,
    allDay: true,
    category: 'health',
    status: 'planned',
    important: false,
    recurrence: 'none',
    rrule: null,
    recurrenceUntil: null,
    remindStart: false,
    remindBefore: 0,
    source: 'cycle',
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

/** 实际经期事件（最近一次开始日 + 经期天数），结束日是半开区间。 */
function actualPeriod(start: string, periodDays: number, now: Date): CalendarEvent {
  const event = cycleEvent(start, '经期', 'actual', now);
  event.endAt = addDays(start, periodDays);
  event.occurrenceEnd = event.endAt;
  return event;
}

/** 日历上的预计/实际经期，不写数据库；只在启用且设置了最近一次开始日时生成。 */
export function cycleCalendarEvents(
  settings: CycleSettingsSource,
  rangeStart: string,
  rangeEnd: string,
  now = new Date(),
): CalendarEvent[] {
  const state = cycleState(settings, now);
  if (!state.enabled || !state.lastStart) return [];
  const startKey = dateKey(new Date(rangeStart));
  const endKey = dateKey(new Date(rangeEnd));
  if (!startKey || !endKey || endKey <= startKey) return [];

  const events: CalendarEvent[] = [];
  const actual = actualPeriod(state.lastStart, state.periodDays, now);
  if (actual.endAt > startKey && actual.startAt < endKey) events.push(actual);

  let cursor = addDays(state.lastStart, state.cycleDays);
  // 从最近一次记录往后推，最多看 200 个周期；只收集与窗口相交的预计经期。
  for (let index = 0; index < 200 && cursor < endKey; index += 1) {
    const end = addDays(cursor, state.periodDays);
    if (end > startKey) {
      const event = cycleEvent(cursor, '预计经期', 'predicted', now);
      event.endAt = end;
      event.occurrenceEnd = end;
      events.push(event);
    }
    cursor = addDays(cursor, state.cycleDays);
  }
  return events.sort((a, b) => a.startAt.localeCompare(b.startAt));
}

export function cyclePromptLines(
  settings: CycleSettingsSource,
  now = new Date(),
): string[] {
  const state = cycleState(settings, now);
  if (!state.visible || !state.enabled) return [];
  if (!state.lastStart) {
    return [
      '【经期】用户开启了经期记录，但还没有设置“最近一次开始日”；不要猜日期，也不要在聊天里报一个不存在的周期。可以提醒用户去“关于你 → 经期”补上。',
    ];
  }
  const phase =
    state.currentDay !== null
      ? `今天是经期第 ${state.currentDay} 天`
      : '今天不在经期';
  const next = state.nextStart
    ? `预计下次 ${state.nextStart}（可能前后差几天）`
    : '还没有下次预测';
  return [
    `【经期】最近一次开始 ${state.lastStart}，周期 ${state.cycleDays} 天，经期 ${state.periodDays} 天；${next}；${phase}。` +
      (state.reminders
        ? '可以主动关心（例如提醒休息、别太累），但不要做医学诊断、不推荐药物，也不能作为避孕依据；不要提“安全期”。'
        : '用户关闭了经期提醒；不要主动发提醒，聊天相关时可以正常关心。'),
  ];
}

export function cycleReminders(
  settings: CycleSettingsSource,
  now = new Date(),
): CycleReminder[] {
  const state = cycleState(settings, now);
  if (!state.enabled || !state.reminders || !state.lastStart) return [];

  if (state.currentDay !== null) {
    const day = state.currentDay;
    const text =
      day === 1
        ? '经期第 1 天。先别硬撑，能歇就歇一会儿；需要我陪你待会儿吗？'
        : `经期第 ${day} 天。今天也别太累，记得休息。`;
    return [{ kind: 'care', key: `cycle:care:${state.today}`, text }];
  }

  if (state.daysUntilNext === 2 || state.daysUntilNext === 0) {
    const when = state.daysUntilNext === 0 ? '预计今天' : '预计这两天';
    return [
      {
        kind: 'before',
        key: `cycle:before:${state.nextStart}`,
        text: `${when}经期要来了，提前准备一下。如果已经来了，去“关于你 → 经期”把最近一次改成今天。`,
      },
    ];
  }
  return [];
}
