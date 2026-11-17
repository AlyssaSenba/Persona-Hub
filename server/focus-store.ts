import { randomUUID } from 'node:crypto';
import type {
  FocusFinishResult,
  FocusKind,
  FocusSession,
  FocusSnapshot,
  FocusStats,
  FocusStartInput,
  FocusTaskStat,
} from '../src/shared/types.ts';
import type { MemoryStore } from './memory.ts';
import type { MemoryClient } from './memory-client.ts';

const MIN_PLANNED_SEC = 10;
const MAX_PLANNED_SEC = 4 * 60 * 60;
/** 少于 10 分钟的专注只记事件，不进记忆收件箱，避免碎片卡片。 */
const CARD_MIN_SEC = 10 * 60;
const MAX_FOCUS_TASK_TITLE = 40;
const MAX_SNAPSHOT_TASK_TITLE = 120;

interface FocusRow {
  id: string;
  kind: string;
  planned_sec: number;
  accumulated_sec: number;
  running_since: string | null;
  started_at: string;
  ended_at: string | null;
  status: string;
  task_id: string | null;
  task_title: string | null;
  interruptions: number;
  note: string;
  created_at: string;
  updated_at: string;
}

function clampNumber(value: unknown, min: number, max: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, Math.floor(number)));
}

/**
 * 专注任务标签：内置常用任务和任务标题共用同一套清理。
 * 去掉控制字符、压平空白，避免把换行/制表符写进历史和桌宠气泡。
 */
export function normalizeFocusTaskTitle(
  value: unknown,
  max = MAX_FOCUS_TASK_TITLE,
): string | undefined {
  const title = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, Math.max(1, max))
    .trim();
  return title || undefined;
}

function localDayKey(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  const pad = (part: number): string => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function startOfToday(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function startOfWeek(): Date {
  const date = startOfToday();
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return date;
}

function nowIso(): string {
  return new Date().toISOString();
}

export class FocusStore {
  private readonly memory: MemoryStore;
  private readonly client: MemoryClient;
  private readonly onCompleted?: (session: FocusSession) => void;

  constructor(
    memory: MemoryStore,
    client: MemoryClient,
    onCompleted?: (session: FocusSession) => void,
  ) {
    this.memory = memory;
    this.client = client;
    this.onCompleted = onCompleted;
    this.memory.connection.exec(`
      create table if not exists focus_sessions(
        id text primary key,
        kind text not null,
        planned_sec integer not null default 0,
        accumulated_sec integer not null default 0,
        running_since text,
        started_at text not null,
        ended_at text,
        status text not null,
        task_id text,
        task_title text,
        interruptions integer not null default 0,
        note text not null default '',
        created_at text not null,
        updated_at text not null
      );
      create index if not exists focus_sessions_status
        on focus_sessions(status, started_at);
    `);
    this.reconcileStaleCountup();
  }

  /**
   * 上次进程退出时还在跑的正计时会一直挂着（tick 不处理 countup）。
   * 超过 12 小时还没收尾的，启动时标成 abandoned：宁可少记，也不要把几天时间
   * 记成一次专注。倒计时由 tick 的到点逻辑处理，这里只动 countup。
   */
  private reconcileStaleCountup(): void {
    const row = this.activeRow();
    if (!row) return;
    if (row.kind !== 'countup' || row.status !== 'running' || !row.running_since) return;
    const since = Date.parse(row.running_since);
    if (!Number.isFinite(since)) return;
    if (Date.now() - since <= 12 * 60 * 60 * 1000) return;
    this.memory.connection
      .prepare(
        `update focus_sessions
         set status='abandoned', running_since=null, ended_at=?, updated_at=?
         where id=? and status='running'`,
      )
      .run(nowIso(), nowIso(), row.id);
  }

  private rowToSession(row: FocusRow, now = Date.now()): FocusSession {
    let elapsedSec = Number(row.accumulated_sec) || 0;
    if (row.status === 'running' && row.running_since) {
      const runningSince = Date.parse(row.running_since);
      if (Number.isFinite(runningSince)) {
        elapsedSec += Math.max(0, Math.floor((now - runningSince) / 1000));
      }
    }
    return {
      id: row.id,
      kind: row.kind === 'countup' ? 'countup' : 'countdown',
      plannedSec: Math.max(0, Number(row.planned_sec) || 0),
      accumulatedSec: Math.max(0, Number(row.accumulated_sec) || 0),
      runningSince: row.running_since,
      elapsedSec: Math.max(0, elapsedSec),
      startedAt: row.started_at,
      endedAt: row.ended_at,
      status:
        row.status === 'running' ||
        row.status === 'paused' ||
        row.status === 'completed' ||
        row.status === 'abandoned'
          ? row.status
          : 'completed',
      taskId: row.task_id ?? undefined,
      taskTitle: row.task_title ?? undefined,
      interruptions: Math.max(0, Number(row.interruptions) || 0),
      note: row.note ?? '',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private activeRow(): FocusRow | null {
    const row = this.memory.connection
      .prepare(
        `select * from focus_sessions
         where status in ('running','paused')
         order by started_at desc limit 1`,
      )
      .get() as unknown as FocusRow | undefined;
    return row ?? null;
  }

  private activeSession(): FocusSession | null {
    const row = this.activeRow();
    return row ? this.rowToSession(row) : null;
  }

  private stats(): FocusStats {
    const today = startOfToday().toISOString();
    const week = startOfWeek().toISOString();
    const db = this.memory.connection;
    const dayRow = db
      .prepare(
        `select count(*) as count, coalesce(sum(accumulated_sec), 0) as total
         from focus_sessions
         where status='completed' and ended_at >= ?`,
      )
      .get(today) as { count?: number; total?: number };
    const weekRow = db
      .prepare(
        `select count(*) as count, coalesce(sum(accumulated_sec), 0) as total
         from focus_sessions
         where status='completed' and ended_at >= ?`,
      )
      .get(week) as { count?: number; total?: number };
    const totalRow = db
      .prepare("select count(*) as count from focus_sessions where status='completed'")
      .get() as { count?: number };
    const recentEnds = db
      .prepare(
        `select ended_at from focus_sessions
         where status='completed' and ended_at is not null
         order by ended_at desc limit 400`,
      )
      .all() as unknown as Array<{ ended_at: string }>;
    const days = new Set(recentEnds.map((item) => localDayKey(item.ended_at)));
    const cursor = new Date();
    cursor.setHours(12, 0, 0, 0);
    if (!days.has(localDayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    let streakDays = 0;
    while (days.has(localDayKey(cursor))) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return {
      todaySec: Number(dayRow.total) || 0,
      weekSec: Number(weekRow.total) || 0,
      todaySessions: Number(dayRow.count) || 0,
      weekSessions: Number(weekRow.count) || 0,
      streakDays,
      totalSessions: Number(totalRow.count) || 0,
    };
  }

  private taskStats(): FocusTaskStat[] {
    const today = startOfToday().toISOString();
    const week = startOfWeek().toISOString();
    const rows = this.memory.connection
      .prepare(
        `select
           case when trim(coalesce(task_title, '')) = '' then '自由专注' else task_title end as title,
           sum(case when ended_at >= ? then accumulated_sec else 0 end) as today_sec,
           sum(accumulated_sec) as week_sec,
           count(*) as sessions
         from focus_sessions
         where status='completed' and ended_at >= ?
         group by title
         order by week_sec desc, title asc
         limit 8`,
      )
      .all(today, week) as unknown as Array<{
      title: string;
      today_sec: number;
      week_sec: number;
      sessions: number;
    }>;
    return rows
      .map((row) => ({
        title: String(row.title),
        todaySec: Math.max(0, Number(row.today_sec) || 0),
        weekSec: Math.max(0, Number(row.week_sec) || 0),
        sessions: Math.max(0, Number(row.sessions) || 0),
      }))
      .filter((row) => row.weekSec > 0);
  }

  private recent(): FocusSession[] {
    const rows = this.memory.connection
      .prepare('select * from focus_sessions order by started_at desc limit 8')
      .all() as unknown as FocusRow[];
    const now = Date.now();
    return rows.map((row) => this.rowToSession(row, now));
  }

  state(): FocusSnapshot {
    return {
      active: this.activeSession(),
      recent: this.recent(),
      stats: this.stats(),
      taskStats: this.taskStats(),
      serverNow: nowIso(),
    };
  }

  start(input: FocusStartInput, taskTitle?: string): FocusSnapshot {
    if (this.activeRow()) throw new Error('已经有一段专注在进行，先结束或放弃它。');
    const kind: FocusKind = input.kind === 'countup' ? 'countup' : 'countdown';
    const plannedSec =
      kind === 'countdown' ? clampNumber(input.plannedSec, MIN_PLANNED_SEC, MAX_PLANNED_SEC) : 0;
    const now = nowIso();
    const id = randomUUID();
    const taskId = input.taskId ? String(input.taskId).slice(0, 80) : null;
    // 日程任务保留完整标题快照（最多 120 字）；常用任务标签最多 40 字。
    const title = normalizeFocusTaskTitle(taskTitle, MAX_SNAPSHOT_TASK_TITLE) ?? null;
    this.memory.connection
      .prepare(
        `insert into focus_sessions(
          id, kind, planned_sec, accumulated_sec, running_since, started_at, ended_at,
          status, task_id, task_title, interruptions, note, created_at, updated_at
        ) values (?, ?, ?, 0, ?, ?, null, 'running', ?, ?, 0, '', ?, ?)`,
      )
      .run(id, kind, plannedSec, now, now, taskId, title, now, now);
    return this.state();
  }

  pause(): FocusSnapshot {
    const row = this.activeRow();
    if (!row || row.status !== 'running') throw new Error('现在没有正在跑的专注。');
    const session = this.rowToSession(row);
    const now = nowIso();
    this.memory.connection
      .prepare(
        `update focus_sessions
         set accumulated_sec = ?, running_since = null, status = 'paused',
             interruptions = interruptions + 1, updated_at = ?
         where id = ?`,
      )
      .run(session.elapsedSec, now, row.id);
    return this.state();
  }

  resume(): FocusSnapshot {
    const row = this.activeRow();
    if (!row || row.status !== 'paused') throw new Error('现在没有暂停中的专注。');
    const now = nowIso();
    this.memory.connection
      .prepare(
        `update focus_sessions
         set running_since = ?, status = 'running', updated_at = ?
         where id = ?`,
      )
      .run(now, now, row.id);
    return this.state();
  }

  finish(input: { abandon?: boolean; note?: string } = {}): FocusFinishResult {
    const row = this.activeRow();
    if (!row) throw new Error('现在没有进行中的专注。');
    const nowMs = Date.now();
    const session = this.rowToSession(row, nowMs);
    const endedAt = new Date(nowMs).toISOString();
    const isCountdown = session.kind === 'countdown' && session.plannedSec > 0;
    // 倒计时在关机/托盘退出期间继续“按绝对时间”走；隔天再开不能把 1440 分钟
    // 当成一次完成。超过计划时间 5 分钟视为中断，记录时长最多计到计划值。
    const overtimeSec = isCountdown ? session.elapsedSec - session.plannedSec : 0;
    const abandoned = Boolean(input.abandon) || (isCountdown && overtimeSec > 5 * 60);
    const status = abandoned ? 'abandoned' : 'completed';
    const recordedSec = isCountdown
      ? Math.max(0, Math.min(session.elapsedSec, session.plannedSec))
      : session.elapsedSec;
    const note = String(input.note ?? '').trim().slice(0, 300);
    const completed = status === 'completed';

    this.memory.transaction(() => {
      this.memory.connection
        .prepare(
          `update focus_sessions
           set accumulated_sec = ?, running_since = null, ended_at = ?, status = ?,
               note = ?, updated_at = ?
           where id = ?`,
        )
        .run(recordedSec, endedAt, status, note, endedAt, row.id);
      if (completed && recordedSec >= 60) {
        this.client.ingest({
          id: `focus.completed:${row.id}`,
          kind: 'focus.completed',
          occurredAt: endedAt,
          payload: {
            sessionId: row.id,
            kind: session.kind,
            plannedSec: session.plannedSec,
            elapsedSec: recordedSec,
            taskId: session.taskId,
            taskTitle: session.taskTitle,
            endedAt,
          },
        });
      }
    });

    const finished = this.rowToSession(
      this.memory.connection
        .prepare('select * from focus_sessions where id = ?')
        .get(row.id) as unknown as FocusRow,
    );
    if (completed && recordedSec >= 60 && this.onCompleted) this.onCompleted(finished);
    return { state: this.state(), finished };
  }

  /** 倒计时到点自动结束；running 或暂停在 00:00 都补一次结算。 */
  tick(): FocusSession | null {
    const row = this.activeRow();
    if (!row || !row.planned_sec) return null;
    const session = this.rowToSession(row);
    if (session.elapsedSec < session.plannedSec) return null;
    return this.finish({}).finished;
  }

  /** 本周按任务的一句话摘要；没有带任务/自由专注的记录时为空。 */
  private taskBreakdownLine(limit = 3): string {
    const tasks = this.taskStats().slice(0, limit);
    if (!tasks.length) return '';
    const items = tasks.map(
      (task) => `${task.title} ${Math.max(1, Math.round(task.weekSec / 60))} 分钟`,
    );
    return `本周按任务：${items.join('、')}`;
  }

  contextLine(): string {
    const stats = this.stats();
    const active = this.activeSession();
    const parts = [
      `今天专注 ${Math.round(stats.todaySec / 60)} 分钟（${stats.todaySessions} 段）`,
      `本周 ${Math.round(stats.weekSec / 60)} 分钟`,
    ];
    const breakdown = this.taskBreakdownLine();
    if (breakdown) parts.push(breakdown);
    if (active) {
      const elapsed = Math.round(active.elapsedSec / 60);
      const planned = active.plannedSec ? Math.round(active.plannedSec / 60) : 0;
      parts.push(
        `${active.status === 'paused' ? '暂停中' : '正在专注'}：已 ${elapsed} 分钟${
          planned ? ` / ${planned} 分钟` : ''
        }`,
      );
    }
    return `${parts.join('；')}。`;
  }

  summaryLines(): string[] {
    const stats = this.stats();
    const active = this.activeSession();
    const lines: string[] = [];
    if (stats.todaySessions === 0 && !active) {
      lines.push('今天还没有专注记录。');
    } else {
      lines.push(
        `今天专注 ${Math.round(stats.todaySec / 60)} 分钟，完成 ${stats.todaySessions} 段；本周 ${Math.round(
          stats.weekSec / 60,
        )} 分钟。`,
      );
    }
    const breakdown = this.taskBreakdownLine();
    if (breakdown) lines.push(`${breakdown}。`);
    if (active) {
      const elapsed = Math.round(active.elapsedSec / 60);
      const planned = active.plannedSec ? Math.round(active.plannedSec / 60) : 0;
      lines.push(
        `${active.status === 'paused' ? '有一段专注暂停中' : '有一段专注正在进行'}：已 ${elapsed} 分钟${
          planned ? `，计划 ${planned} 分钟` : ''
        }${active.taskTitle ? `，任务「${active.taskTitle}」` : ''}。`,
      );
    }
    return lines;
  }
}

/** 卡片摘要阈值：和文档里的“不足 10 分钟只记事件”保持一致。 */
export const FOCUS_CARD_MIN_SEC = CARD_MIN_SEC;
