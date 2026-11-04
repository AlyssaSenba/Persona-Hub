import { randomUUID } from 'node:crypto';
import type {
  CalendarCategory,
  CalendarEvent,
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

  private occurrenceId(rowId: string, occurrenceStart: string): string {
    return `${rowId}@${occurrenceStart}`;
  }

  /**
   * 重复展开在本地日历时间上做，不经过 rrule 的 UTC 序列化。
   * 否则本地 00:30 的每周/每月事件会被 RRule 当成前一天的 UTC 时刻，
   * 复发日整体错一天（本机 +08:00 实测：周日 00:30 的每周事件会落到周一）。
   */
  private expandRow(row: CalendarRow, rangeStart: Date, rangeEnd: Date): CalendarEvent[] {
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
      const startValue = allDay ? dateOnly(occurrenceStart) : occurrenceStart.toISOString();
      const endValue = allDay
        ? addDays(startValue, durationDays)
        : new Date(occurrenceStart.getTime() + durationMs).toISOString();
      if (allDay) {
        const startDay = new Date(`${startValue}T00:00:00`).getTime();
        const endDay = new Date(`${endValue}T00:00:00`).getTime();
        // 全天事件按“日期半开区间”比较，不能用中午 12:00 的毫秒；
        // 否则前一天的全天事件会漏进今天的窗口。
        if (endDay <= rangeStartDay || startDay >= rangeEndDay) return;
      } else if (Date.parse(endValue) <= rangeStart.getTime() || Date.parse(startValue) >= rangeEnd.getTime()) {
        return;
      }
      const event = this.rowToEvent(row);
      event.id = this.occurrenceId(row.id, startValue);
      event.occurrenceStart = startValue;
      event.occurrenceEnd = endValue;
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
    const events = rows
      .flatMap((row) => this.expandRow(row, safeStart, safeEnd))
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

  update(input: CalendarEventUpdateInput): CalendarEvent {
    const row = this.getRow(String(input.id ?? ''));
    if (!row) throw new Error('找不到这个日程。');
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

  remove(id: string): void {
    this.memory.connection
      .prepare('delete from calendar_reminder_log where event_id = ?')
      .run(id);
    this.memory.connection.prepare('delete from calendar_events where id = ?').run(id);
  }

  private reminderBase(event: CalendarEvent): Date {
    if (event.allDay) {
      const date = event.occurrenceStart.slice(0, 10);
      return new Date(`${date}T09:00:00`);
    }
    return new Date(event.occurrenceStart);
  }

  takeDueReminders(now = new Date()): Array<{ event: CalendarEvent; kind: 'start' | 'before' }> {
    const rangeStart = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    const rangeEnd = new Date(now.getTime() + 2 * 86400000);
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
        if (check.at > now.getTime() || check.at < now.getTime() - 10 * 60 * 1000) continue;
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
        .map((event) => `${timeText(event.occurrenceStart, event.allDay)} ${event.title}`)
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
    return `今天 ${events.length} 个日程；最近 ${timeText(next.occurrenceStart, next.allDay)} ${next.title}。`;
  }
}
