import { randomUUID } from 'node:crypto';
import type {
  CalendarCategory,
  CalendarEditScope,
  CalendarEvent,
  CalendarEventDeleteInput,
  CalendarEventInput,
  CalendarEventUpdateInput,
  CalendarRecurrence,
  CalendarSnapshot,
  CalendarStatus,
} from '../src/shared/types.ts';
import type { MemoryStore } from './memory.ts';
import type { MemoryClient } from './memory-client.ts';

interface CalendarRow {
  id: string;
  title: string;
  notes: string;
  start_at: string;
  end_at: string;
  all_day: number;
  category: string;
  status: string;
  important: number;
  recurrence: string;
  rrule: string | null;
  recurrence_until: string | null;
  remind_start: number;
  remind_before: number;
  source: string;
  task_id: string | null;
  created_at: string;
  updated_at: string;
}

/** 单次例外：override = 这次改成另一份内容/时间；cancel = 这次不出现。 */
interface ExceptionRow {
  id: string;
  master_id: string;
  occurrence_start: string;
  kind: string;
  title: string | null;
  notes: string | null;
  start_at: string | null;
  end_at: string | null;
  all_day: number | null;
  category: string | null;
  status: string | null;
  important: number | null;
  remind_start: number | null;
  remind_before: number | null;
  created_at: string;
  updated_at: string;
}

const DEFAULT_CATEGORIES: CalendarCategory[] = [
  { id: 'personal', label: '个人', color: '#b09ccf', sort: 0 },
  { id: 'work', label: '工作', color: '#8bb0cc', sort: 1 },
  { id: 'study', label: '学习', color: '#e0a96d', sort: 2 },
  { id: 'health', label: '健康', color: '#9ec9a8', sort: 3 },
  { id: 'anniversary', label: '纪念日', color: '#d29fa3', sort: 4 },
];

const RECURRENCES: CalendarRecurrence[] = ['none', 'daily', 'weekly', 'monthly'];
const STATUSES: CalendarStatus[] = ['planned', 'done', 'cancelled'];
const COLORS = /^#[0-9a-f]{6}$/i;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function dateOnly(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function isDateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function startOfDay(date = new Date()): Date {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function endOfDay(date = new Date()): Date {
  const next = startOfDay(date);
  next.setDate(next.getDate() + 1);
  return next;
}

function addDays(value: string, days: number): string {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return dateOnly(date);
}

function dayDiff(start: string, end: string): number {
  const a = new Date(`${start}T12:00:00`);
  const b = new Date(`${end}T12:00:00`);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function parseAllDay(value: string): Date {
  return new Date(`${value.slice(0, 10)}T12:00:00`);
}

function normalizeDate(value: unknown, fallback: string): string {
  const text = String(value ?? '').trim();
  if (isDateOnly(text)) return text;
  const timestamp = Date.parse(text);
  return Number.isFinite(timestamp) ? dateOnly(new Date(timestamp)) : fallback;
}

function normalizeStart(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (isDateOnly(text)) return text;
  const timestamp = Date.parse(text);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : '';
}

function normalizeEnd(value: unknown, startAt: string, allDay: boolean): string {
  const text = String(value ?? '').trim();
  if (allDay) {
    const startDate = startAt.slice(0, 10);
    const endDate = normalizeDate(text, startDate);
    return dayDiff(startDate, endDate) >= 1 ? endDate : addDays(startDate, 1);
  }
  const startTime = Date.parse(startAt);
  const endTime = Date.parse(text);
  if (Number.isFinite(endTime) && endTime > startTime) return new Date(endTime).toISOString();
  return new Date(startTime + 60 * 60 * 1000).toISOString();
}

function normalizeRecurrence(value: unknown): CalendarRecurrence {
  return RECURRENCES.includes(value as CalendarRecurrence)
    ? (value as CalendarRecurrence)
    : 'none';
}

function normalizeStatus(value: unknown, fallback: CalendarStatus): CalendarStatus {
  return STATUSES.includes(value as CalendarStatus) ? (value as CalendarStatus) : fallback;
}

function timeText(value: string, allDay: boolean): string {
  if (allDay) return '全天';
  const date = new Date(value);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 提示词里的日程时间必须带结束时间，否则模型会把“上到 9:35”记成只有 08:00。 */
function eventTimeText(event: CalendarEvent): string {
  if (event.allDay) return '全天';
  const start = new Date(event.occurrenceStart);
  const end = new Date(event.occurrenceEnd);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    return timeText(event.occurrenceStart, event.allDay);
  }
  const sameDay = start.toDateString() === end.toDateString();
  const endTime = `${pad(end.getHours())}:${pad(end.getMinutes())}`;
  return sameDay
    ? `${timeText(event.occurrenceStart, false)}–${endTime}`
    : `${timeText(event.occurrenceStart, false)}–${pad(end.getMonth() + 1)}/${pad(end.getDate())} ${endTime}`;
}

/** 提示词里标出重复节奏，模型才知道改/删时要问“哪一段”。 */
function recurrenceText(recurrence: CalendarRecurrence): string {
  if (recurrence === 'daily') return '每天';
  if (recurrence === 'weekly') return '每周';
  if (recurrence === 'monthly') return '每月';
  return '';
}

export class CalendarStore {
  private readonly memory: MemoryStore;
  private readonly client: MemoryClient;

  constructor(memory: MemoryStore, client: MemoryClient) {
    this.memory = memory;
    this.client = client;
    this.memory.connection.exec(`
      create table if not exists calendar_events(
        id text primary key,
        title text not null,
        notes text not null default '',
        start_at text not null,
        end_at text not null,
        all_day integer not null default 0,
        category text not null default 'personal',
        status text not null default 'planned',
        important integer not null default 0,
        recurrence text not null default 'none',
        rrule text,
        recurrence_until text,
        remind_start integer not null default 1,
        remind_before integer not null default 10,
        source text not null default 'manual',
        task_id text,
        created_at text not null,
        updated_at text not null
      );
      create index if not exists calendar_events_start on calendar_events(start_at);
      create table if not exists calendar_categories(
        id text primary key,
        label text not null,
        color text not null,
        sort integer not null default 0
      );
      create table if not exists calendar_reminder_log(
        event_id text not null,
        occurrence_start text not null,
        kind text not null,
        created_at text not null,
        primary key(event_id, occurrence_start, kind)
      );
      create index if not exists calendar_reminder_log_time
        on calendar_reminder_log(created_at);
      create table if not exists calendar_event_exceptions(
        id text primary key,
        master_id text not null,
        occurrence_start text not null,
        kind text not null,
        title text,
        notes text,
        start_at text,
        end_at text,
        all_day integer,
        category text,
        status text,
        important integer,
        remind_start integer,
        remind_before integer,
        created_at text not null,
        updated_at text not null
      );
      create unique index if not exists calendar_exceptions_key
        on calendar_event_exceptions(master_id, occurrence_start);
    `);
    this.seedCategories();
  }

  private seedCategories(): void {
    const count = this.memory.connection
      .prepare('select count(*) as count from calendar_categories')
      .get() as { count?: number };
    if (Number(count.count) > 0) return;
    const insert = this.memory.connection.prepare(
      'insert into calendar_categories(id, label, color, sort) values (?, ?, ?, ?)',
    );
    for (const category of DEFAULT_CATEGORIES) {
      insert.run(category.id, category.label, category.color, category.sort);
    }
  }

  categories(): CalendarCategory[] {
    const rows = this.memory.connection
      .prepare('select * from calendar_categories order by sort asc, id asc')
      .all() as unknown as Array<{ id: string; label: string; color: string; sort: number }>;
    return rows.map((row) => ({
      id: row.id,
      label: row.label,
      color: row.color,
      sort: Number(row.sort) || 0,
    }));
  }

  private categoryExists(id: string): boolean {
    return this.categories().some((category) => category.id === id);
  }

  saveCategories(input: CalendarCategory[]): CalendarCategory[] {
    const current = new Map(this.categories().map((category) => [category.id, category]));
    const update = this.memory.connection.prepare(
      'update calendar_categories set label = ?, color = ?, sort = ? where id = ?',
    );
    this.memory.transaction(() => {
      for (const item of input) {
        const existing = current.get(String(item.id));
        if (!existing) continue;
        const label = String(item.label ?? existing.label).trim().slice(0, 20) || existing.label;
        const color = COLORS.test(String(item.color ?? '')) ? String(item.color) : existing.color;
        update.run(label, color, existing.sort, existing.id);
      }
    });
    return this.categories();
  }

  private rowToEvent(row: CalendarRow): CalendarEvent {
    const allDay = Boolean(row.all_day);
    const recurrence = normalizeRecurrence(row.recurrence);
    return {
      id: row.id,
      masterId: row.id,
      title: row.title,
      notes: row.notes ?? '',
      startAt: row.start_at,
      endAt: row.end_at,
      occurrenceStart: row.start_at,
      occurrenceEnd: row.end_at,
      allDay,
      category: row.category || 'personal',
      status: normalizeStatus(row.status, 'planned'),
      important: Boolean(row.important),
      recurrence,
      rrule: row.rrule,
      recurrenceUntil: row.recurrence_until,
      remindStart: Boolean(row.remind_start),
      remindBefore: Math.max(0, Math.min(10080, Number(row.remind_before) || 0)),
      source: row.source === 'task' ? 'task' : 'manual',
      taskId: row.task_id ?? undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private getRow(id: string): CalendarRow | null {
    const row = this.memory.connection
      .prepare('select * from calendar_events where id = ?')
      .get(id) as unknown as CalendarRow | undefined;
    return row ?? null;
  }

  /** 按主事件 id 取一条原始日程（未展开）；工具确认时用它重新校验。 */
  get(id: string): CalendarEvent | null {
    const row = this.getRow(String(id ?? ''));
    return row ? this.rowToEvent(row) : null;
  }

  private occurrenceId(rowId: string, occurrenceStart: string): string {
    return `${rowId}@${occurrenceStart}`;
  }

  private exceptionMap(): Map<string, ExceptionRow> {
    const rows = this.memory.connection
      .prepare('select * from calendar_event_exceptions')
      .all() as unknown as ExceptionRow[];
    return new Map(rows.map((row) => [`${row.master_id}|${row.occurrence_start}`, row]));
  }

  private exceptionFor(masterId: string, occurrenceStart: string): ExceptionRow | null {
    const row = this.memory.connection
      .prepare(
        'select * from calendar_event_exceptions where master_id = ? and occurrence_start = ?',
      )
      .get(masterId, occurrenceStart) as unknown as ExceptionRow | undefined;
    return row ?? null;
  }

  /**
   * 重复展开在本地日历时间上做，不经过 rrule 的 UTC 序列化。
   * 否则本地 00:30 的每周/每月事件会被 RRule 当成前一天的 UTC 时刻，
   * 复发日整体错一天（本机 +08:00 实测：周日 00:30 的每周事件会落到周一）。
   */
  private expandRow(
    row: CalendarRow,
    rangeStart: Date,
    rangeEnd: Date,
    exceptions: Map<string, ExceptionRow> = new Map(),
  ): CalendarEvent[] {
    const allDay = Boolean(row.all_day);
    const durationDays = allDay
      ? Math.max(1, dayDiff(row.start_at.slice(0, 10), row.end_at.slice(0, 10)))
      : 0;
    const durationMs = allDay ? 0 : Math.max(60000, Date.parse(row.end_at) - Date.parse(row.start_at));
    const start = allDay ? parseAllDay(row.start_at) : new Date(row.start_at);
    if (!Number.isFinite(start.getTime())) return [];
    const events: CalendarEvent[] = [];
    const rangeStartDay = new Date(`${dateOnly(rangeStart)}T00:00:00`).getTime();
    const rangeEndDay = new Date(`${dateOnly(rangeEnd)}T00:00:00`).getTime();

    const push = (occurrenceStart: Date): void => {
      // 原始 occurrence 键（例外表按这个键匹配，不随 override 改时间而变）。
      const startValue = allDay ? dateOnly(occurrenceStart) : occurrenceStart.toISOString();
      const endValue = allDay
        ? addDays(startValue, durationDays)
        : new Date(occurrenceStart.getTime() + durationMs).toISOString();
      const exception = exceptions.get(`${row.id}|${startValue}`);
      if (exception?.kind === 'cancel') return;
      const override = exception?.kind === 'override' ? exception : null;
      const eventAllDay = override ? Boolean(override.all_day) : allDay;
      const eventStart = override?.start_at || startValue;
      const eventEnd = override?.end_at || endValue;
      if (eventAllDay) {
        const startDay = new Date(`${eventStart.slice(0, 10)}T00:00:00`).getTime();
        const endDay = new Date(`${eventEnd.slice(0, 10)}T00:00:00`).getTime();
        // 全天事件按“日期半开区间”比较，不能用中午 12:00 的毫秒；
        // 否则前一天的全天事件会漏进今天的窗口。
        if (endDay <= rangeStartDay || startDay >= rangeEndDay) return;
      } else if (Date.parse(eventEnd) <= rangeStart.getTime() || Date.parse(eventStart) >= rangeEnd.getTime()) {
        return;
      }
      const event = this.rowToEvent(row);
      event.id = this.occurrenceId(row.id, startValue);
      event.occurrenceStart = eventStart;
      event.occurrenceEnd = eventEnd;
      if (override) {
        event.isException = true;
        event.startAt = eventStart;
        event.endAt = eventEnd;
        event.allDay = eventAllDay;
        event.title = override.title || event.title;
        event.notes = override.notes ?? event.notes;
        event.category = override.category || event.category;
        event.status = normalizeStatus(override.status, event.status);
        event.important = Boolean(override.important);
        event.remindStart = Boolean(override.remind_start);
        event.remindBefore = Math.max(0, Math.min(10080, Number(override.remind_before) || 0));
      }
      events.push(event);
    };

    const recurrence = normalizeRecurrence(row.recurrence);
    if (recurrence === 'none') {
      push(start);
      return events;
    }

    const until =
      row.recurrence_until && isDateOnly(row.recurrence_until)
        ? new Date(`${row.recurrence_until}T23:59:59.999`).getTime()
        : null;
    const cap = 500;

    if (recurrence === 'monthly') {
      const monthDiff =
        (rangeStart.getFullYear() - start.getFullYear()) * 12 +
        (rangeStart.getMonth() - start.getMonth());
      const first = Math.max(0, monthDiff - 2);
      for (let index = first; index < first + 600 && events.length < cap; index += 1) {
        const date = new Date(
          start.getFullYear(),
          start.getMonth() + index,
          start.getDate(),
          start.getHours(),
          start.getMinutes(),
          start.getSeconds(),
          start.getMilliseconds(),
        );
        // 2 月没有 31 日：跳过这个月，不要被 Date 自动滚到下个月。
        if (date.getDate() !== start.getDate()) continue;
        if (until !== null && date.getTime() > until) break;
        if (date.getTime() > rangeEnd.getTime()) break;
        push(date);
      }
      return events;
    }

    const stepDays = recurrence === 'weekly' ? 7 : 1;
    const cursor = new Date(start);
    const diffDays = Math.floor((rangeStart.getTime() - start.getTime()) / 86400000);
    if (diffDays > stepDays) {
      cursor.setDate(cursor.getDate() + Math.floor(diffDays / stepDays) * stepDays - stepDays);
    }
    for (let index = 0; index < 20000 && events.length < cap; index += 1) {
      if (until !== null && cursor.getTime() > until) break;
      if (cursor.getTime() > rangeEnd.getTime()) break;
      push(cursor);
      cursor.setDate(cursor.getDate() + stepDays);
    }
    return events;
  }

  list(start: string, end: string): CalendarSnapshot {
    const rangeStart = new Date(start);
    const rangeEnd = new Date(end);
    const safeStart = Number.isFinite(rangeStart.getTime()) ? rangeStart : startOfDay();
    const safeEnd = Number.isFinite(rangeEnd.getTime()) ? rangeEnd : endOfDay();
    const rows = this.memory.connection
      .prepare('select * from calendar_events order by start_at asc limit 1000')
      .all() as unknown as CalendarRow[];
    const exceptions = this.exceptionMap();
    const events = rows
      .flatMap((row) => this.expandRow(row, safeStart, safeEnd, exceptions))
      .sort((a, b) => a.occurrenceStart.localeCompare(b.occurrenceStart));
    this.pruneReminderLog();
    return {
      events,
      categories: this.categories(),
      start: safeStart.toISOString(),
      end: safeEnd.toISOString(),
      serverNow: new Date().toISOString(),
    };
  }

  create(input: CalendarEventInput): CalendarEvent {
    const title = String(input.title ?? '').trim().slice(0, 120);
    if (!title) throw new Error('日程需要一个标题。');
    const allDay = Boolean(input.allDay);
    const startAt = normalizeStart(input.startAt);
    if (!startAt) throw new Error('日程开始时间无效。');
    const endAt = normalizeEnd(input.endAt, startAt, allDay);
    const category = this.categoryExists(String(input.category ?? ''))
      ? String(input.category)
      : 'personal';
    const recurrence = normalizeRecurrence(input.recurrence);
    // rrule 列保留给旧数据/导出；展开改由本地日期算法负责。
    const rrule = null;
    const important = Boolean(input.important) || category === 'anniversary';
    const now = new Date().toISOString();
    const id = randomUUID();

    this.memory.transaction(() => {
      this.memory.connection
        .prepare(
          `insert into calendar_events(
            id, title, notes, start_at, end_at, all_day, category, status, important,
            recurrence, rrule, recurrence_until, remind_start, remind_before, source, task_id,
            created_at, updated_at
          ) values (?, ?, ?, ?, ?, ?, ?, 'planned', ?, ?, ?, ?, ?, ?, 'manual', null, ?, ?)`,
        )
        .run(
          id,
          title,
          String(input.notes ?? '').trim().slice(0, 2000),
          startAt,
          endAt,
          allDay ? 1 : 0,
          category,
          important ? 1 : 0,
          recurrence,
          rrule,
          input.recurrenceUntil && isDateOnly(input.recurrenceUntil)
            ? input.recurrenceUntil
            : null,
          input.remindStart === false ? 0 : 1,
          Math.max(0, Math.min(10080, Math.floor(Number(input.remindBefore ?? 10) || 0))),
          now,
          now,
        );
      if (important) {
        this.client.ingest({
          id: `calendar.event.important:${id}`,
          kind: 'calendar.event.important',
          occurredAt: now,
          payload: {
            eventId: id,
            title,
            startAt: allDay ? startAt.slice(0, 10) : startAt,
            category,
            reason: category === 'anniversary' ? 'anniversary' : 'important',
          },
        });
      }
    });
    const row = this.getRow(id);
    if (!row) throw new Error('日程写入失败。');
    return this.rowToEvent(row);
  }

  private masterDuration(row: CalendarRow): { ms: number; days: number } {
    const allDay = Boolean(row.all_day);
    return {
      ms: allDay ? 0 : Math.max(60000, Date.parse(row.end_at) - Date.parse(row.start_at)),
      days: allDay ? Math.max(1, dayDiff(row.start_at.slice(0, 10), row.end_at.slice(0, 10))) : 0,
    };
  }

  private upsertException(
    row: CalendarRow,
    occurrenceStart: string,
    kind: 'override' | 'cancel',
    fields: {
      title?: string;
      notes?: string;
      startAt?: string;
      endAt?: string;
      allDay?: boolean;
      category?: string;
      status?: CalendarStatus;
      important?: boolean;
      remindStart?: boolean;
      remindBefore?: number;
    } = {},
  ): ExceptionRow {
    const existing = this.exceptionFor(row.id, occurrenceStart);
    const now = new Date().toISOString();
    if (existing) {
      this.memory.connection
        .prepare(
          `update calendar_event_exceptions
           set kind = ?, title = ?, notes = ?, start_at = ?, end_at = ?, all_day = ?,
               category = ?, status = ?, important = ?, remind_start = ?, remind_before = ?,
               updated_at = ?
           where id = ?`,
        )
        .run(
          kind,
          fields.title ?? null,
          fields.notes ?? null,
          fields.startAt ?? null,
          fields.endAt ?? null,
          fields.allDay === undefined ? null : fields.allDay ? 1 : 0,
          fields.category ?? null,
          fields.status ?? null,
          fields.important === undefined ? null : fields.important ? 1 : 0,
          fields.remindStart === undefined ? null : fields.remindStart ? 1 : 0,
          fields.remindBefore ?? null,
          now,
          existing.id,
        );
      return this.exceptionFor(row.id, occurrenceStart)!;
    }
    const id = randomUUID();
    this.memory.connection
      .prepare(
        `insert into calendar_event_exceptions(
          id, master_id, occurrence_start, kind, title, notes, start_at, end_at, all_day,
          category, status, important, remind_start, remind_before, created_at, updated_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        row.id,
        occurrenceStart,
        kind,
        fields.title ?? null,
        fields.notes ?? null,
        fields.startAt ?? null,
        fields.endAt ?? null,
        fields.allDay === undefined ? null : fields.allDay ? 1 : 0,
        fields.category ?? null,
        fields.status ?? null,
        fields.important === undefined ? null : fields.important ? 1 : 0,
        fields.remindStart === undefined ? null : fields.remindStart ? 1 : 0,
        fields.remindBefore ?? null,
        now,
        now,
      );
    return this.exceptionFor(row.id, occurrenceStart)!;
  }

  private deleteExceptions(masterId: string, fromKey?: string): void {
    if (fromKey === undefined) {
      this.memory.connection
        .prepare('delete from calendar_event_exceptions where master_id = ?')
        .run(masterId);
      return;
    }
    this.memory.connection
      .prepare(
        'delete from calendar_event_exceptions where master_id = ? and occurrence_start >= ?',
      )
      .run(masterId, fromKey);
  }

  private futureExceptionCount(masterId: string, fromKey: string): number {
    const row = this.memory.connection
      .prepare(
        'select count(*) as count from calendar_event_exceptions where master_id = ? and occurrence_start >= ?',
      )
      .get(masterId, fromKey) as { count?: number };
    return Number(row.count) || 0;
  }

  /** 只改这一次：写一条 override 例外，不改主事件。 */
  private updateOccurrence(row: CalendarRow, input: CalendarEventUpdateInput): CalendarEvent {
    const occurrenceStart = String(input.occurrenceStart ?? '').trim();
    if (!occurrenceStart) throw new Error('缺少这次重复的开始时间。');
    const current = this.rowToEvent(row);
    const existing = this.exceptionFor(row.id, occurrenceStart);
    const base = existing?.kind === 'override' ? existing : null;
    const allDay = input.allDay ?? (base?.all_day != null ? Boolean(base.all_day) : current.allDay);
    const title =
      input.title !== undefined
        ? String(input.title).trim().slice(0, 120)
        : base?.title || current.title;
    if (!title) throw new Error('日程标题不能为空。');
    const fallbackStart = base?.start_at || occurrenceStart;
    const startAt = input.startAt !== undefined
      ? normalizeStart(input.startAt) || fallbackStart
      : fallbackStart;
    const duration = this.masterDuration(row);
    const fallbackEnd =
      base?.end_at ||
      (allDay
        ? addDays(startAt.slice(0, 10), duration.days)
        : new Date(Date.parse(startAt) + duration.ms).toISOString());
    const endAt = input.endAt !== undefined
      ? normalizeEnd(input.endAt, startAt, allDay)
      : normalizeEnd(fallbackEnd, startAt, allDay);
    const category =
      input.category !== undefined && this.categoryExists(String(input.category))
        ? String(input.category)
        : base?.category || current.category;
    const status = normalizeStatus(input.status, normalizeStatus(base?.status, current.status));
    const important = input.important ?? Boolean(base?.important ?? current.important);
    const remindStart =
      input.remindStart ?? (base?.remind_start != null ? Boolean(base.remind_start) : current.remindStart);
    const remindBefore = Math.max(
      0,
      Math.min(
        10080,
        Math.floor(
          Number(
            input.remindBefore ??
              (base?.remind_before != null ? base.remind_before : current.remindBefore),
          ) || 0,
        ),
      ),
    );
    this.upsertException(row, occurrenceStart, 'override', {
      title,
      notes: input.notes === undefined ? base?.notes ?? current.notes : String(input.notes).trim().slice(0, 2000),
      startAt,
      endAt,
      allDay,
      category,
      status,
      important,
      remindStart,
      remindBefore,
    });
    return {
      ...current,
      id: this.occurrenceId(row.id, occurrenceStart),
      title,
      notes: input.notes === undefined ? base?.notes ?? current.notes : String(input.notes).trim().slice(0, 2000),
      startAt,
      endAt,
      occurrenceStart: startAt,
      occurrenceEnd: endAt,
      allDay,
      category,
      status,
      important,
      remindStart,
      remindBefore,
      isException: true,
    };
  }

  /** 此后所有：把旧系列截断到这次之前，再新建一条从这次开始的系列。 */
  private updateFollowing(row: CalendarRow, input: CalendarEventUpdateInput): CalendarEvent {
    const occurrenceStart = String(input.occurrenceStart ?? '').trim();
    if (!occurrenceStart) throw new Error('缺少这次重复的开始时间。');
    const splitDate = isDateOnly(occurrenceStart)
      ? occurrenceStart
      : dateOnly(new Date(occurrenceStart));
    const currentStart = isDateOnly(row.start_at)
      ? row.start_at.slice(0, 10)
      : dateOnly(new Date(row.start_at));
    if (splitDate <= currentStart) {
      // 从第一次开始改 = 改整条系列。
      return this.update({ ...input, scope: 'all', occurrenceStart: undefined });
    }
    if (this.futureExceptionCount(row.id, occurrenceStart) > 0) {
      throw new Error('这段重复后面还有单次例外；先删掉例外，再改“此后所有”。');
    }
    const current = this.rowToEvent(row);
    const allDay = input.allDay ?? current.allDay;
    const title = input.title === undefined ? current.title : String(input.title).trim().slice(0, 120);
    if (!title) throw new Error('日程标题不能为空。');
    const startAt = input.startAt === undefined ? occurrenceStart : normalizeStart(input.startAt);
    if (!startAt) throw new Error('日程开始时间无效。');
    const duration = this.masterDuration(row);
    const fallbackEnd = allDay
      ? addDays(startAt.slice(0, 10), duration.days)
      : new Date(Date.parse(startAt) + duration.ms).toISOString();
    const endAt = input.endAt === undefined
      ? normalizeEnd(fallbackEnd, startAt, allDay)
      : normalizeEnd(input.endAt, startAt, allDay);
    const category =
      input.category !== undefined && this.categoryExists(String(input.category))
        ? String(input.category)
        : current.category;
    const recurrence = input.recurrence === undefined ? current.recurrence : normalizeRecurrence(input.recurrence);
    const recurrenceUntil =
      input.recurrenceUntil === undefined
        ? current.recurrenceUntil
        : input.recurrenceUntil && isDateOnly(input.recurrenceUntil)
          ? input.recurrenceUntil
          : null;
    const status = normalizeStatus(input.status, current.status);
    const important = input.important ?? current.important;
    const remindStart = input.remindStart ?? current.remindStart;
    const remindBefore = Math.max(
      0,
      Math.min(10080, Math.floor(Number(input.remindBefore ?? current.remindBefore) || 0)),
    );
    const now = new Date().toISOString();
    const newId = randomUUID();
    this.memory.transaction(() => {
      this.memory.connection
        .prepare('update calendar_events set recurrence_until = ?, updated_at = ? where id = ?')
        .run(addDays(splitDate, -1), now, row.id);
      this.memory.connection
        .prepare(
          `insert into calendar_events(
            id, title, notes, start_at, end_at, all_day, category, status, important,
            recurrence, rrule, recurrence_until, remind_start, remind_before, source, task_id,
            created_at, updated_at
          ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, null, ?, ?, ?, 'manual', null, ?, ?)`,
        )
        .run(
          newId,
          title,
          input.notes === undefined ? current.notes : String(input.notes).trim().slice(0, 2000),
          startAt,
          endAt,
          allDay ? 1 : 0,
          category,
          status,
          important ? 1 : 0,
          recurrence,
          recurrenceUntil,
          remindStart ? 1 : 0,
          remindBefore,
          now,
          now,
        );
    });
    const inserted = this.getRow(newId);
    if (!inserted) throw new Error('日程写入失败。');
    return this.rowToEvent(inserted);
  }

  update(input: CalendarEventUpdateInput): CalendarEvent {
    const row = this.getRow(String(input.id ?? ''));
    if (!row) throw new Error('找不到这个日程。');
    const scope: CalendarEditScope = input.scope ?? 'all';
    if (scope !== 'all' && normalizeRecurrence(row.recurrence) !== 'none') {
      if (scope === 'occurrence') return this.updateOccurrence(row, input);
      return this.updateFollowing(row, input);
    }
    const current = this.rowToEvent(row);
    const title =
      input.title === undefined ? current.title : String(input.title).trim().slice(0, 120);
    if (!title) throw new Error('日程标题不能为空。');
    const allDay = input.allDay === undefined ? current.allDay : Boolean(input.allDay);
    const startAt =
      input.startAt === undefined ? current.startAt : normalizeStart(input.startAt);
    if (!startAt) throw new Error('日程开始时间无效。');
    const endAt =
      input.endAt === undefined
        ? allDay === current.allDay
          ? current.endAt
          : normalizeEnd(current.endAt, startAt, allDay)
        : normalizeEnd(input.endAt, startAt, allDay);
    const category =
      input.category === undefined
        ? current.category
        : this.categoryExists(String(input.category))
          ? String(input.category)
          : current.category;
    const recurrence =
      input.recurrence === undefined ? current.recurrence : normalizeRecurrence(input.recurrence);
    const recurrenceUntil =
      input.recurrenceUntil === undefined
        ? current.recurrenceUntil
        : input.recurrenceUntil && isDateOnly(input.recurrenceUntil)
          ? input.recurrenceUntil
          : null;
    const rrule = null;
    const status = normalizeStatus(input.status, current.status);
    const important = input.important === undefined ? current.important : Boolean(input.important);
    const now = new Date().toISOString();
    const becameDone = status === 'done' && current.status !== 'done';
    const becameImportant = important && !current.important;
    const becameAnniversary = category === 'anniversary' && current.category !== 'anniversary';

    this.memory.transaction(() => {
      this.memory.connection
        .prepare(
          `update calendar_events
           set title = ?, notes = ?, start_at = ?, end_at = ?, all_day = ?, category = ?,
               status = ?, important = ?, recurrence = ?, rrule = ?, recurrence_until = ?,
               remind_start = ?, remind_before = ?, updated_at = ?
           where id = ?`,
        )
        .run(
          title,
          input.notes === undefined ? current.notes : String(input.notes).trim().slice(0, 2000),
          startAt,
          endAt,
          allDay ? 1 : 0,
          category,
          status,
          important ? 1 : 0,
          recurrence,
          rrule,
          recurrenceUntil,
          (input.remindStart === undefined ? current.remindStart : Boolean(input.remindStart))
            ? 1
            : 0,
          Math.max(
            0,
            Math.min(
              10080,
              Math.floor(Number(input.remindBefore ?? current.remindBefore) || 0),
            ),
          ),
          now,
          row.id,
        );
      // 改开始时间/全天/重复规则后，旧例外的时间键对不上，清掉避免“幽灵例外”。
      if (startAt !== current.startAt || allDay !== current.allDay || recurrence !== current.recurrence) {
        this.deleteExceptions(row.id);
      }
      if (becameDone) {
        this.client.ingest({
          id: `calendar.event.completed:${row.id}:${now}`,
          kind: 'calendar.event.completed',
          occurredAt: now,
          payload: { eventId: row.id, title, startAt: current.occurrenceStart, category },
        });
      }
      if (becameImportant || becameAnniversary) {
        this.client.ingest({
          id: `calendar.event.important:${row.id}:${now}`,
          kind: 'calendar.event.important',
          occurredAt: now,
          payload: {
            eventId: row.id,
            title,
            startAt: current.occurrenceStart,
            category,
            reason: category === 'anniversary' ? 'anniversary' : 'important',
          },
        });
      }
    });
    const updated = this.getRow(row.id);
    if (!updated) throw new Error('日程更新失败。');
    return this.rowToEvent(updated);
  }

  remove(input: CalendarEventDeleteInput): void {
    const row = this.getRow(String(input.id ?? ''));
    if (!row) return;
    const scope: CalendarEditScope = input.scope ?? 'all';
    const recurrence = normalizeRecurrence(row.recurrence);
    const occurrenceStart = String(input.occurrenceStart ?? '').trim();
    // 重复日程删“这一次/此后所有”必须带原始 occurrence；否则下面的兜底会删掉整个系列。
    if (recurrence !== 'none' && scope !== 'all' && !occurrenceStart) {
      throw new Error('删除重复日程必须说明范围（仅这一次 / 此后所有 / 整个系列）。');
    }
    if (scope === 'occurrence' && recurrence !== 'none' && occurrenceStart) {
      this.upsertException(row, occurrenceStart, 'cancel');
      return;
    }
    if (scope === 'following' && recurrence !== 'none' && occurrenceStart) {
      const splitDate = isDateOnly(occurrenceStart)
        ? occurrenceStart
        : dateOnly(new Date(occurrenceStart));
      const currentStart = isDateOnly(row.start_at)
        ? row.start_at.slice(0, 10)
        : dateOnly(new Date(row.start_at));
      if (splitDate > currentStart) {
        this.memory.transaction(() => {
          this.memory.connection
            .prepare('update calendar_events set recurrence_until = ?, updated_at = ? where id = ?')
            .run(addDays(splitDate, -1), new Date().toISOString(), row.id);
          this.deleteExceptions(row.id, occurrenceStart);
          this.memory.connection
            .prepare('delete from calendar_reminder_log where event_id = ?')
            .run(row.id);
        });
        return;
      }
    }
    this.memory.transaction(() => {
      this.memory.connection
        .prepare('delete from calendar_event_exceptions where master_id = ?')
        .run(row.id);
      this.memory.connection
        .prepare('delete from calendar_reminder_log where event_id = ?')
        .run(row.id);
      this.memory.connection.prepare('delete from calendar_events where id = ?').run(row.id);
    });
  }

  private reminderBase(event: CalendarEvent): Date {
    if (event.allDay) {
      const date = event.occurrenceStart.slice(0, 10);
      return new Date(`${date}T09:00:00`);
    }
    return new Date(event.occurrenceStart);
  }

  takeDueReminders(now = new Date()): Array<{ event: CalendarEvent; kind: 'start' | 'before' }> {
    // 与任务提醒一致：12 小时内的迟到提醒照常补发（合盖/关机错过不再永久丢失）。
    const lateWindowMs = 12 * 60 * 60 * 1000;
    const rangeStart = new Date(now.getTime() - lateWindowMs);
    // 提前提醒最多可设 7 天；扫描窗口必须覆盖 max(remindBefore)，否则
    // “提前 3–7 天”的提醒永远不会被看到（旧实现只往后扫 2 天）。
    const lookaheadMs = Math.max(
      2 * 86400000,
      this.maxRemindBeforeMinutes() * 60000 + 3600000,
    );
    const rangeEnd = new Date(now.getTime() + lookaheadMs);
    const snapshot = this.list(rangeStart.toISOString(), rangeEnd.toISOString());
    const due: Array<{ event: CalendarEvent; kind: 'start' | 'before' }> = [];
    const insert = this.memory.connection.prepare(
      `insert or ignore into calendar_reminder_log(
        event_id, occurrence_start, kind, created_at
      ) values (?, ?, ?, ?)`,
    );
    for (const event of snapshot.events) {
      if (event.status !== 'planned') continue;
      const base = this.reminderBase(event);
      const checks: Array<{ kind: 'start' | 'before'; at: number; enabled: boolean }> = [
        { kind: 'before', at: base.getTime() - event.remindBefore * 60000, enabled: event.remindBefore > 0 },
        { kind: 'start', at: base.getTime(), enabled: event.remindStart },
      ];
      for (const check of checks) {
        if (!check.enabled) continue;
        if (check.at > now.getTime() || check.at < now.getTime() - lateWindowMs) continue;
        const result = insert.run(
          event.masterId,
          event.occurrenceStart,
          check.kind,
          new Date().toISOString(),
        );
        if (Number(result.changes) > 0) due.push({ event, kind: check.kind });
        if (due.length >= 5) return due;
      }
    }
    return due;
  }

  private maxRemindBeforeMinutes(): number {
    const row = this.memory.connection
      .prepare(
        `select max(m) as m from (
           select max(remind_before) as m from calendar_events
           union all
           select max(remind_before) as m from calendar_event_exceptions
         )`,
      )
      .get() as { m?: number | null } | undefined;
    return Math.max(0, Math.min(10080, Number(row?.m) || 0));
  }

  reminderText(event: CalendarEvent, kind: 'start' | 'before'): string {
    return kind === 'before'
      ? `${event.remindBefore} 分钟后：${event.title}。`
      : `到点了：${event.title}。`;
  }

  private pruneReminderLog(): void {
    const cutoff = new Date(Date.now() - 90 * 86400000).toISOString();
    this.memory.connection
      .prepare('delete from calendar_reminder_log where created_at < ?')
      .run(cutoff);
  }

  summaryLines(): string[] {
    const today = new Date();
    const snapshot = this.list(startOfDay(today).toISOString(), endOfDay(today).toISOString());
    const events = snapshot.events.filter((event) => event.status !== 'cancelled');
    if (!events.length) return ['今天没有日程。'];
    const lines = [
      `今天有 ${events.length} 个日程：${events
        .slice(0, 4)
        .map(
          (event) =>
            `${eventTimeText(event)} ${event.title}${
              event.recurrence === 'none' ? '' : `（${recurrenceText(event.recurrence)}）`
            }`,
        )
        .join('；')}。`,
    ];
    if (events.length > 4) lines.push(`另外还有 ${events.length - 4} 个日程。`);
    return lines;
  }

  contextLine(): string {
    const today = new Date();
    const events = this.list(startOfDay(today).toISOString(), endOfDay(today).toISOString())
      .events.filter((event) => event.status !== 'cancelled');
    if (!events.length) return '今天没有日程。';
    const next = events[0];
    return `今天 ${events.length} 个日程；最近 ${eventTimeText(next)} ${next.title}${
      next.recurrence === 'none' ? '' : `（${recurrenceText(next.recurrence)}）`
    }。这些只是安排，不代表用户已经去了或在现场。`;
  }
}
