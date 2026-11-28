import { randomUUID } from 'node:crypto';
import type {
  ScheduleSnapshot,
  ScheduleTask,
  TaskConditionType,
  TaskCreateInput,
  TaskPriority,
  TaskStatus,
  TaskUpdateInput,
} from '../src/shared/types.ts';
import type { MemoryStore } from './memory.ts';
import type { MemoryClient } from './memory-client.ts';

interface TaskRow {
  id: string;
  title: string;
  notes: string;
  due_at: string | null;
  duration_min: number;
  priority: number;
  tags: string;
  status: string;
  condition_type: string | null;
  condition_target: number | null;
  condition_focus_title: string | null;
  remind: number;
  reminded_at: string | null;
  source: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

const MAX_TITLE = 120;
const MAX_NOTES = 1000;
const MAX_TASKS = 500;
/** 只补最近 30 分钟到点的提醒；更早的不再逐条补，避免启动时刷屏。 */
/** 超过这个时间的迟到提醒不再补发（只静默标记），避免开机时刷屏。 */
const REMIND_SILENT_AFTER_MS = 12 * 60 * 60 * 1000;

function clampText(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function normalizeDue(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const timestamp = Date.parse(String(value));
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function normalizeStatus(value: unknown, fallback: TaskStatus): TaskStatus {
  return value === 'open' || value === 'done' || value === 'cancelled' ? value : fallback;
}

function normalizePriority(value: unknown, fallback: TaskPriority): TaskPriority {
  const number = Number(value);
  return number === 0 || number === 1 || number === 2 || number === 3 ? number : fallback;
}

function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((tag) => clampText(tag, 20)).filter(Boolean))].slice(0, 8);
}

function normalizeCondition(
  type: unknown,
  target: unknown,
  focusTitle: unknown,
): { conditionType: TaskConditionType; conditionTarget: number; conditionFocusTitle: string } {
  if (type !== 'focus_minutes') {
    return { conditionType: 'manual', conditionTarget: 0, conditionFocusTitle: '' };
  }
  const minutes = Math.round(Number(target));
  return {
    conditionType: 'focus_minutes',
    conditionTarget: Number.isFinite(minutes)
      ? Math.min(720, Math.max(1, minutes))
      : 30,
    conditionFocusTitle: clampText(focusTitle, 40),
  };
}

function startOfToday(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function endOfToday(): Date {
  const date = startOfToday();
  date.setDate(date.getDate() + 1);
  return date;
}

function nowIso(): string {
  return new Date().toISOString();
}

function dueLabel(dueAt: string): string {
  return new Date(dueAt).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export class ScheduleStore {
  private readonly memory: MemoryStore;
  private readonly client: MemoryClient;
  private focusReader: (() => Record<string, number>) | null = null;
  private completionListener: ((task: ScheduleTask) => void) | null = null;
  private deleteListener: ((taskId: string) => void) | null = null;

  constructor(memory: MemoryStore, client: MemoryClient) {
    this.memory = memory;
    this.client = client;
    this.memory.connection.exec(`
      create table if not exists tasks(
        id text primary key,
        title text not null,
        notes text not null default '',
        due_at text,
        duration_min integer not null default 0,
        priority integer not null default 0,
        tags text not null default '',
        status text not null default 'open',
        condition_type text not null default 'manual',
        condition_target integer not null default 0,
        condition_focus_title text not null default '',
        remind integer not null default 1,
        reminded_at text,
        source text not null default 'manual',
        created_at text not null,
        updated_at text not null,
        completed_at text
      );
      create index if not exists tasks_status_due on tasks(status, due_at);
    `);
    this.ensureColumn('condition_type', "condition_type text not null default 'manual'");
    this.ensureColumn('condition_target', 'condition_target integer not null default 0');
    this.ensureColumn('condition_focus_title', "condition_focus_title text not null default ''");
  }

  private ensureColumn(name: string, ddl: string): void {
    const columns = new Set(
      (this.memory.connection.prepare('pragma table_info(tasks)').all() as Array<{ name?: string }>).map(
        (column) => column.name,
      ),
    );
    if (!columns.has(name)) this.memory.connection.exec(`alter table tasks add column ${ddl}`);
  }

  setFocusReader(reader: () => Record<string, number>): void {
    this.focusReader = reader;
  }

  setCompletionListener(listener: (task: ScheduleTask) => void): void {
    this.completionListener = listener;
  }

  setDeleteListener(listener: (taskId: string) => void): void {
    this.deleteListener = listener;
  }

  private focusSecondsFor(conditionFocusTitle: string): number {
    const byTask = this.focusReader?.() ?? {};
    const wanted = clampText(conditionFocusTitle, 40).toLowerCase();
    if (!wanted) return Object.values(byTask).reduce((sum, sec) => sum + Math.max(0, sec), 0);
    for (const [title, sec] of Object.entries(byTask)) {
      if (clampText(title, 40).toLowerCase() === wanted) return Math.max(0, sec);
    }
    return 0;
  }

  private conditionMet(task: Pick<ScheduleTask, 'conditionType' | 'conditionTarget' | 'conditionFocusTitle'>): boolean {
    if (task.conditionType !== 'focus_minutes') return true;
    return this.focusSecondsFor(task.conditionFocusTitle) >= Math.max(1, task.conditionTarget) * 60;
  }

  /** 专注结束后下一次读任务时自动完成满足条件的任务；手动任务不受影响。 */
  evaluateConditions(): number {
    if (!this.focusReader) return 0;
    const rows = this.memory.connection
      .prepare(
        "select * from tasks where status='open' and condition_type='focus_minutes' and condition_target > 0",
      )
      .all() as unknown as TaskRow[];
    let changed = 0;
    for (const row of rows) {
      const task = this.rowToTask(row);
      if (!this.conditionMet(task)) continue;
      try {
        this.update({ id: task.id, status: 'done' });
        changed += 1;
      } catch (error) {
        console.error('[schedule] conditional complete failed:', error);
      }
    }
    return changed;
  }

  private rowToTask(row: TaskRow): ScheduleTask {
    return {
      id: row.id,
      title: row.title,
      notes: row.notes ?? '',
      dueAt: row.due_at,
      durationMin: Math.max(0, Number(row.duration_min) || 0),
      priority: normalizePriority(row.priority, 0),
      tags: row.tags ? row.tags.split(',').map((tag) => tag.trim()).filter(Boolean) : [],
      status: normalizeStatus(row.status, 'open'),
      ...normalizeCondition(row.condition_type, row.condition_target, row.condition_focus_title),
      remind: Boolean(row.remind),
      remindedAt: row.reminded_at,
      source: row.source === 'import' || row.source === 'chat' ? row.source : 'manual',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      completedAt: row.completed_at,
    };
  }

  private getRow(id: string): TaskRow | null {
    const row = this.memory.connection
      .prepare('select * from tasks where id = ?')
      .get(id) as unknown as TaskRow | undefined;
    return row ?? null;
  }

  get(id: string): ScheduleTask | null {
    const row = this.getRow(id);
    return row ? this.rowToTask(row) : null;
  }

  openTasks(): ScheduleTask[] {
    const rows = this.memory.connection
      .prepare("select * from tasks where status='open' order by due_at is null, due_at asc")
      .all() as unknown as TaskRow[];
    return rows.map((row) => this.rowToTask(row));
  }

  snapshot(): ScheduleSnapshot {
    this.evaluateConditions();
    const rows = this.memory.connection
      .prepare(
        `select * from tasks
         order by case status when 'open' then 0 when 'done' then 1 else 2 end,
                  case when due_at is null then 1 else 0 end,
                  due_at asc, created_at desc
         limit ?`,
      )
      .all(MAX_TASKS) as unknown as TaskRow[];
    return { tasks: rows.map((row) => this.rowToTask(row)), serverNow: nowIso() };
  }

  create(input: TaskCreateInput): ScheduleTask {
    const title = clampText(input.title, MAX_TITLE);
    if (!title) throw new Error('任务需要一个标题。');
    const now = nowIso();
    const id = randomUUID();
    const condition = normalizeCondition(
      input.conditionType,
      input.conditionTarget,
      input.conditionFocusTitle,
    );
    this.memory.connection
      .prepare(
        `insert into tasks(
          id, title, notes, due_at, duration_min, priority, tags, status,
          condition_type, condition_target, condition_focus_title, remind,
          reminded_at, source, created_at, updated_at, completed_at
        ) values (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, null, 'manual', ?, ?, null)`,
      )
      .run(
        id,
        title,
        clampText(input.notes, MAX_NOTES),
        normalizeDue(input.dueAt),
        Math.min(1440, Math.max(0, Math.floor(Number(input.durationMin) || 0))),
        normalizePriority(input.priority, 0),
        normalizeTags(input.tags).join(', '),
        condition.conditionType,
        condition.conditionTarget,
        condition.conditionFocusTitle,
        input.remind === false ? 0 : 1,
        now,
        now,
      );
    return this.get(id) as ScheduleTask;
  }

  update(input: TaskUpdateInput): ScheduleTask {
    const row = this.getRow(input.id);
    if (!row) throw new Error('找不到这条任务。');
    const current = this.rowToTask(row);
    const status = normalizeStatus(input.status, current.status);
    const completedAt =
      status === 'done'
        ? current.status === 'done'
          ? current.completedAt
          : nowIso()
        : null;
    const next = {
      title: input.title === undefined ? current.title : clampText(input.title, MAX_TITLE),
      notes: input.notes === undefined ? current.notes : clampText(input.notes, MAX_NOTES),
      dueAt: input.dueAt === undefined ? current.dueAt : normalizeDue(input.dueAt),
      durationMin:
        input.durationMin === undefined
          ? current.durationMin
          : Math.min(1440, Math.max(0, Math.floor(Number(input.durationMin) || 0))),
      priority:
        input.priority === undefined
          ? current.priority
          : normalizePriority(input.priority, current.priority),
      tags: input.tags === undefined ? current.tags : normalizeTags(input.tags),
      remind: input.remind === undefined ? current.remind : Boolean(input.remind),
      ...(input.conditionType === undefined &&
      input.conditionTarget === undefined &&
      input.conditionFocusTitle === undefined
        ? {
            conditionType: current.conditionType,
            conditionTarget: current.conditionTarget,
            conditionFocusTitle: current.conditionFocusTitle,
          }
        : normalizeCondition(
            input.conditionType ?? current.conditionType,
            input.conditionTarget ?? current.conditionTarget,
            input.conditionFocusTitle ?? current.conditionFocusTitle,
          )),
      status,
      completedAt,
    };
    if (!next.title) throw new Error('任务标题不能为空。');
    if (
      next.status === 'done' &&
      current.status !== 'done' &&
      next.conditionType === 'focus_minutes' &&
      !this.conditionMet(next)
    ) {
      throw new Error(`这条任务要专注满 ${next.conditionTarget} 分钟才能完成。`);
    }
    const now = nowIso();
    const becameDone = next.status === 'done' && current.status !== 'done';
    const resetReminder =
      (input.dueAt !== undefined && next.dueAt !== current.dueAt) ||
      (!current.remind && next.remind) ||
      (current.status !== 'open' && next.status === 'open');

    this.memory.transaction(() => {
      this.memory.connection
        .prepare(
          `update tasks
           set title = ?, notes = ?, due_at = ?, duration_min = ?, priority = ?, tags = ?,
               status = ?, condition_type = ?, condition_target = ?, condition_focus_title = ?,
               remind = ?, updated_at = ?, completed_at = ?,
               reminded_at = case when ? then null else reminded_at end
           where id = ?`,
        )
        .run(
          next.title,
          next.notes,
          next.dueAt,
          next.durationMin,
          next.priority,
          next.tags.join(', '),
          next.status,
          next.conditionType,
          next.conditionTarget,
          next.conditionFocusTitle,
          next.remind ? 1 : 0,
          now,
          next.completedAt,
          resetReminder ? 1 : 0,
          input.id,
        );
      if (becameDone && next.completedAt) {
        this.client.ingest({
          id: `schedule.task.completed:${input.id}:${next.completedAt}`,
          kind: 'task.completed',
          occurredAt: next.completedAt,
          payload: {
            taskId: input.id,
            title: next.title,
            dueAt: next.dueAt,
            durationMin: next.durationMin,
            priority: next.priority,
            completedAt: next.completedAt,
          },
        });
      }
    });
    const result = this.get(input.id) as ScheduleTask;
    if (becameDone) this.completionListener?.(result);
    return result;
  }

  remove(id: string): void {
    this.memory.connection.prepare('delete from tasks where id = ?').run(id);
    this.deleteListener?.(id);
  }

  /**
   * 到点提醒：只静默 12 小时以前的任务（避免启动时补发一堆陈年提醒）；
   * 12 小时内的迟到提醒照常补发，文案带“已经过点了”，最多一次 3 条。
   * 以前是 30 分钟窗口，结果合盖/关机错过一会儿就永远收不到（2026-11-13 修）。
   */
  takeDueReminders(now = new Date()): ScheduleTask[] {
    const current = now.toISOString();
    const silentBefore = new Date(now.getTime() - REMIND_SILENT_AFTER_MS).toISOString();
    this.memory.connection
      .prepare(
        `update tasks set reminded_at = ?
         where status='open' and remind=1 and reminded_at is null and due_at is not null and due_at < ?`,
      )
      .run(current, silentBefore);
    const rows = this.memory.connection
      .prepare(
        `select * from tasks
         where status='open' and remind=1 and reminded_at is null
           and due_at is not null and due_at <= ? and due_at >= ?
         order by due_at asc limit 3`,
      )
      .all(current, silentBefore) as unknown as TaskRow[];
    const tasks = rows.map((row) => this.rowToTask(row));
    const mark = this.memory.connection.prepare('update tasks set reminded_at = ? where id = ?');
    for (const task of tasks) mark.run(current, task.id);
    return tasks;
  }

  reminderText(task: ScheduleTask): string {
    const due = task.dueAt ? Date.parse(task.dueAt) : Number.NaN;
    const late = Number.isFinite(due) && Date.now() - due > 5 * 60 * 1000;
    return late ? `「${task.title}」已经过点了。` : `到点了：${task.title}。`;
  }

  contextLine(): string {
    const tasks = this.snapshot().tasks;
    const open = tasks.filter((task) => task.status === 'open');
    const todayStart = startOfToday().getTime();
    const todayEnd = endOfToday().getTime();
    const today = open.filter((task) => {
      if (!task.dueAt) return false;
      const due = Date.parse(task.dueAt);
      return Number.isFinite(due) && due >= todayStart && due < todayEnd;
    });
    const overdue = open.filter((task) => {
      const due = Date.parse(task.dueAt ?? '');
      return Number.isFinite(due) && due < Date.now();
    });
    const next = today[0];
    const parts = [
      today.length ? `今天待办 ${today.length} 件` : '今天没有带时间的待办',
      next ? `最近：${dueLabel(next.dueAt as string)} ${next.title}` : '',
      overdue.length ? `已逾期 ${overdue.length} 件` : '',
    ].filter(Boolean);
    return `${parts.join('；')}。`;
  }

  summaryLines(): string[] {
    const tasks = this.snapshot().tasks;
    const open = tasks.filter((task) => task.status === 'open');
    const todayStart = startOfToday().getTime();
    const todayEnd = endOfToday().getTime();
    const todayAll = open.filter((task) => {
      if (!task.dueAt) return false;
      const due = Date.parse(task.dueAt);
      return Number.isFinite(due) && due >= todayStart && due < todayEnd;
    });
    const today = todayAll.slice(0, 4);
    const overdue = open.filter((task) => {
      const due = Date.parse(task.dueAt ?? '');
      return Number.isFinite(due) && due < Date.now();
    });
    const undated = open.filter((task) => !task.dueAt).length;
    const later = open.filter((task) => {
      const due = Date.parse(task.dueAt ?? '');
      return Number.isFinite(due) && due >= todayEnd;
    }).length;
    const extras = [
      undated ? `${undated} 件没定时间` : '',
      later ? `${later} 件以后到期` : '',
    ]
      .filter(Boolean)
      .join('、');
    const lines: string[] = [];
    if (today.length) {
      lines.push(
        `今天还有 ${todayAll.length} 件待办：${today
          .map((task) => `${dueLabel(task.dueAt as string)} ${task.title}`)
          .join('；')}${extras ? `；另有 ${extras}` : ''}。`,
      );
    } else if (open.length) {
      lines.push(`今天没有带时间的待办${extras ? `；另有 ${extras}` : ''}。`);
    } else {
      lines.push('今天没有待办。');
    }
    if (overdue.length) lines.push(`其中有 ${overdue.length} 件已经过点了。`);
    return lines;
  }
}
