import type {
  CalendarEvent,
  CyclePredictionSource,
  CycleSettings,
  CycleState,
  LabSettings,
  CyclePeriod,
} from '../src/shared/types.ts';

export type { CyclePeriod, CycleSettings, CycleState } from '../src/shared/types.ts';

export type CycleSettingsSource = Pick<
  LabSettings,
  | 'userGender'
  | 'periodEnabled'
  | 'periodReminderEnabled'
  | 'periodCycleDays'
  | 'periodLengthDays'
>;

/** 用于预测的样本上限：最近 6 个周期间隔 / 最近 6 次经期长度。 */
export const CYCLE_SAMPLE_LIMIT = 6;
/** 至少 2 个周期间隔（3 次记录）才用中位数；不够就回退设置里的周期。 */
export const CYCLE_MIN_SAMPLES = 2;
/** 过滤明显不是周期的间隔（漏记/补录错误），避免一次手误毁掉中位数。 */
export const CYCLE_MIN_GAP = 15;
export const CYCLE_MAX_GAP = 60;
/** 单次经期长度上限；超过当作记录错误，回退中位数/设置。 */
export const PERIOD_MAX_DAYS = 15;

export interface CycleStats {
  /** 参与预测的最近周期间隔（天，升序保持记录顺序）。 */
  cycleSamples: number[];
  /** 参与预测的最近经期长度（天）。 */
  periodSamples: number[];
  medianCycleDays: number;
  medianPeriodDays: number;
  cycleSampleCount: number;
  periodSampleCount: number;
  predictionSource: CyclePredictionSource;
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
  };
}

/** 去掉非法/重复开始日，按开始日升序。 */
export function normalizeCyclePeriods(periods: readonly CyclePeriod[]): CyclePeriod[] {
  const byStart = new Map<string, CyclePeriod>();
  for (const period of periods) {
    if (!period || !isDateKey(period.startDate)) continue;
    const endDate =
      isDateKey(period.endDate) && period.endDate >= period.startDate ? period.endDate : '';
    if (byStart.has(period.startDate)) continue;
    byStart.set(period.startDate, { ...period, endDate });
  }
  return [...byStart.values()].sort((a, b) => a.startDate.localeCompare(b.startDate));
}

/** 单次记录的实际经期长度；结束日缺失/异常时用兜底值。 */
export function periodLength(period: CyclePeriod, fallback: number): number {
  if (!isDateKey(period.endDate)) return clampInt(fallback, 1, PERIOD_MAX_DAYS, fallback);
  const length = daysBetween(period.startDate, period.endDate) + 1;
  if (length < 1 || length > PERIOD_MAX_DAYS) return clampInt(fallback, 1, PERIOD_MAX_DAYS, fallback);
  return length;
}

/** 中位数；偶数个样本取中间两个的平均并四舍五入。 */
export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/**
 * 用最近 3–6 次记录的中位数做预测：
 * - 周期 = 相邻开始日间隔的中位数（取最近 6 个；至少 2 个才用，否则回退设置）。
 * - 经期长度 = 有结束日的记录长度的中位数（取最近 6 个；没有就回退设置）。
 * 异常间隔（<15 或 >60 天）视为漏记/手误，不参与中位数。
 */
export function cycleStats(
  settings: CycleSettingsSource,
  periods: readonly CyclePeriod[],
): CycleStats {
  const resolved = resolveCycleSettings(settings);
  const sorted = normalizeCyclePeriods(periods);
  const gaps: number[] = [];
  for (let index = 1; index < sorted.length; index += 1) {
    const gap = daysBetween(sorted[index - 1].startDate, sorted[index].startDate);
    if (gap >= CYCLE_MIN_GAP && gap <= CYCLE_MAX_GAP) gaps.push(gap);
  }
  const cycleSamples = gaps.slice(-CYCLE_SAMPLE_LIMIT);
  const periodSamples = sorted
    .filter((period) => isDateKey(period.endDate))
    .map((period) => periodLength(period, resolved.periodDays))
    .slice(-CYCLE_SAMPLE_LIMIT);
  const useHistory = cycleSamples.length >= CYCLE_MIN_SAMPLES;
  const sampleCycle = median(cycleSamples);
  const samplePeriod = median(periodSamples);
  return {
    cycleSamples,
    periodSamples,
    medianCycleDays: useHistory && sampleCycle !== null ? sampleCycle : resolved.cycleDays,
    medianPeriodDays: samplePeriod !== null ? samplePeriod : resolved.periodDays,
    cycleSampleCount: cycleSamples.length,
    periodSampleCount: periodSamples.length,
    predictionSource: useHistory ? 'history' : 'settings',
  };
}

/** 今天是否在最近一次记录的经期内，以及第几天。 */
function currentCycleDay(
  sorted: readonly CyclePeriod[],
  fallbackPeriodDays: number,
  today: string,
): number | null {
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const period = sorted[index];
    const diff = daysBetween(period.startDate, today);
    if (diff < 0) continue;
    const length = periodLength(period, fallbackPeriodDays);
    return diff < length ? diff + 1 : null;
  }
  return null;
}

export function cycleState(
  settings: CycleSettingsSource,
  periods: readonly CyclePeriod[],
  now = new Date(),
): CycleState {
  const resolved = resolveCycleSettings(settings);
  const stats = cycleStats(settings, periods);
  const sorted = normalizeCyclePeriods(periods);
  const today = dateKey(now);
  const lastStart = sorted.length ? sorted[sorted.length - 1].startDate : null;
  const base: CycleState = {
    ...resolved,
    today,
    lastStart,
    nextStart: null,
    daysUntilNext: null,
    currentDay: null,
    predictedStarts: [],
    medianCycleDays: stats.medianCycleDays,
    medianPeriodDays: stats.medianPeriodDays,
    cycleSampleCount: stats.cycleSampleCount,
    predictionSource: stats.predictionSource,
  };
  if (!resolved.enabled || !lastStart) return base;

  const todayTime = parseKey(today)?.getTime() ?? 0;
  const lastTime = parseKey(lastStart)?.getTime() ?? 0;
  // 用户补录了未来日期：先按这个日期当“下一次”，不往下推。
  let nextStart = lastTime > todayTime ? lastStart : addDays(lastStart, stats.medianCycleDays);
  if (lastTime <= todayTime) {
    // 很久没记录时，按中位数逐周期推进到不早于今天，避免预测停在过去。
    for (let index = 0; index < 200; index += 1) {
      const nextTime = parseKey(nextStart)?.getTime();
      if (nextTime === undefined || nextTime >= todayTime) break;
      nextStart = addDays(nextStart, stats.medianCycleDays);
    }
  }

  const predictedStarts: string[] = [];
  for (let index = 0; index < 12; index += 1) {
    predictedStarts.push(addDays(nextStart, stats.medianCycleDays * index));
  }

  return {
    ...base,
    nextStart,
    daysUntilNext: daysBetween(today, nextStart),
    currentDay: currentCycleDay(sorted, stats.medianPeriodDays, today),
    predictedStarts,
  };
}

function cycleEvent(
  id: string,
  start: string,
  end: string,
  title: string,
  notes: string,
  now: Date,
): CalendarEvent {
  const timestamp = now.toISOString();
  return {
    id,
    masterId: id,
    title,
    notes,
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

function actualPeriodEvent(
  period: CyclePeriod,
  end: string,
  stats: CycleStats,
  now: Date,
): CalendarEvent {
  const notes = isDateKey(period.endDate)
    ? '来自“关于你 → 经期”的历次记录。'
    : `这条记录还没补结束日，暂时按最近中位数 ${stats.medianPeriodDays} 天显示；可到“关于你 → 经期”补上。`;
  return cycleEvent(`cycle:actual:${period.startDate}`, period.startDate, end, '经期', notes, now);
}

function predictedPeriodEvent(start: string, end: string, stats: CycleStats, now: Date): CalendarEvent {
  const basis =
    stats.predictionSource === 'history'
      ? `最近 ${stats.cycleSampleCount} 次中位数 ${stats.medianCycleDays} 天`
      : `记录还不够 3 次，暂按设置的 ${stats.medianCycleDays} 天周期`;
  return cycleEvent(
    `cycle:predicted:${start}`,
    start,
    end,
    '预计经期',
    `根据${basis}估算，日期可能前后差几天；仅供参考，不是诊断，也不能作为避孕依据。`,
    now,
  );
}

/**
 * 日历上的实际/预计经期，不写数据库：
 * - 实际：每条历史记录（结束日缺失时按中位数/设置显示）；
 * - 预计：从“下一次预计开始日”往后推，跳过与历史记录重叠的窗口。
 */
export function cycleCalendarEvents(
  settings: CycleSettingsSource,
  periods: readonly CyclePeriod[],
  rangeStart: string,
  rangeEnd: string,
  now = new Date(),
): CalendarEvent[] {
  const resolved = resolveCycleSettings(settings);
  if (!resolved.enabled) return [];
  const sorted = normalizeCyclePeriods(periods);
  if (!sorted.length) return [];
  const startKey = dateKey(new Date(rangeStart));
  const endKey = dateKey(new Date(rangeEnd));
  if (!startKey || !endKey || endKey <= startKey) return [];

  const stats = cycleStats(settings, sorted);
  const state = cycleState(settings, sorted, now);
  const events: CalendarEvent[] = [];
  const actualWindows: Array<{ start: string; end: string }> = [];

  for (const period of sorted) {
    const end = addDays(period.startDate, periodLength(period, stats.medianPeriodDays));
    actualWindows.push({ start: period.startDate, end });
    if (end > startKey && period.startDate < endKey) {
      events.push(actualPeriodEvent(period, end, stats, now));
    }
  }

  const nextStart = state.nextStart;
  if (!nextStart) return events;
  let cursor = nextStart;
  // 从下一次预计开始日往后推，最多看 200 个周期；只收集与窗口相交的预计经期。
  for (let index = 0; index < 200 && cursor < endKey; index += 1) {
    const end = addDays(cursor, stats.medianPeriodDays);
    const overlapsActual = actualWindows.some((window) => cursor < window.end && end > window.start);
    if (end > startKey && !overlapsActual) {
      events.push(predictedPeriodEvent(cursor, end, stats, now));
    }
    cursor = addDays(cursor, stats.medianCycleDays);
  }
  return events.sort((a, b) => a.startAt.localeCompare(b.startAt));
}

export function cyclePromptLines(
  settings: CycleSettingsSource,
  periods: readonly CyclePeriod[],
  now = new Date(),
): string[] {
  const state = cycleState(settings, periods, now);
  if (!state.visible || !state.enabled) return [];
  if (!state.lastStart) {
    return [
      '【经期】用户开启了经期记录，但还没有补录过经期；不要猜日期，也不要在聊天里报一个不存在的周期。可以提醒用户去“关于你 → 经期”补录。',
    ];
  }
  const stats = cycleStats(settings, periods);
  const cycleText =
    state.predictionSource === 'history'
      ? `周期取最近 ${state.cycleSampleCount} 次中位数 ${state.medianCycleDays} 天`
      : `记录还不够 3 次，暂用设置里的 ${state.medianCycleDays} 天周期`;
  const periodText =
    stats.periodSampleCount > 0
      ? `经期约 ${state.medianPeriodDays} 天（最近记录中位数）`
      : `经期约 ${state.medianPeriodDays} 天（设置）`;
  const phase =
    state.currentDay !== null ? `今天是经期第 ${state.currentDay} 天` : '今天不在经期';
  const next = state.nextStart
    ? `预计下次 ${state.nextStart}（可能前后差几天）`
    : '还没有下次预测';
  return [
    `【经期】最近一次开始 ${state.lastStart}，共记录 ${normalizeCyclePeriods(periods).length} 次；${cycleText}，${periodText}；${next}；${phase}。` +
      (state.reminders
        ? '可以主动关心（例如提醒休息、别太累），但不要做医学诊断、不推荐药物，也不能作为避孕依据；不要提“安全期”。'
        : '用户关闭了经期提醒；不要主动发提醒，聊天相关时可以正常关心。'),
  ];
}

export function cycleReminders(
  settings: CycleSettingsSource,
  periods: readonly CyclePeriod[],
  now = new Date(),
): CycleReminder[] {
  const state = cycleState(settings, periods, now);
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
        text: `${when}经期要来了，提前准备一下。如果已经来了，去“关于你 → 经期”补一条记录。`,
      },
    ];
  }
  return [];
}
