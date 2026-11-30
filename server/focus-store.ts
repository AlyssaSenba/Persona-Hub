import { randomUUID } from 'node:crypto';
import type {
  FocusFinishResult,
  FocusKind,
  FocusPhase,
  FocusPomodoroConfig,
  FocusPomodoroState,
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
/** 番茄钟参数范围（秒/轮）。 */
const POMODORO_LIMITS = {
  workSec: { min: 60, max: 120 * 60, fallback: 25 * 60 },
  shortBreakSec: { min: 60, max: 30 * 60, fallback: 5 * 60 },
  longBreakSec: { min: 5 * 60, max: 60 * 60, fallback: 15 * 60 },
  rounds: { min: 2, max: 8, fallback: 4 },
} as const;
/**
 * 自动流转允许的迟到时间：正常 5 秒 tick 远小于它；电脑睡眠/应用被关掉后
 * 醒来会超过它，此时只收尾当前段并停下，不把缺失的几个小时补成一堆番茄。
 */
const POMODORO_ADVANCE_GRACE_MS = 30_000;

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
  plan_item_id: string | null;
  interruptions: number;
  note: string;
  created_at: string;
  updated_at: string;
  cycle_id: string | null;
  phase: string | null;
  round_index: number | null;
  pomodoro: string | null;
}

function clampNumber(value: unknown, min: number, max: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, Math.floor(number)));
}

/** 番茄钟参数：缺失/非法时用默认值，保证自动流转永远拿得到一份完整参数。 */
export function normalizePomodoroConfig(input: unknown): FocusPomodoroConfig {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const pick = (key: keyof typeof POMODORO_LIMITS): number => {
    const limit = POMODORO_LIMITS[key];
    const value = Number(raw[key]);
    if (!Number.isFinite(value)) return limit.fallback;
    return Math.min(limit.max, Math.max(limit.min, Math.round(value)));
  };
  return {
    workSec: pick('workSec'),
    shortBreakSec: pick('shortBreakSec'),
    longBreakSec: pick('longBreakSec'),
    rounds: pick('rounds'),
  };
}

function parsePomodoroConfig(value: string | null): FocusPomodoroConfig | null {
  if (!value) return null;
  try {
    return normalizePomodoroConfig(JSON.parse(value));
  } catch {
    return null;
  }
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
        plan_item_id text,
        interruptions integer not null default 0,
        note text not null default '',
        created_at text not null,
        updated_at text not null
      );
      create index if not exists focus_sessions_status
        on focus_sessions(status, started_at);
    `);
    // 旧库补列：番茄钟字段全部可空，老记录按“普通专注/工作段”处理。
    this.ensureColumn('cycle_id', 'cycle_id text');
    this.ensureColumn('phase', 'phase text');
    this.ensureColumn('round_index', 'round_index integer');
    this.ensureColumn('pomodoro', 'pomodoro text');
    // 2.213：这段专注归属哪条今日待办；老数据为空，按“自由专注”处理。
    this.ensureColumn('plan_item_id', 'plan_item_id text');
    this.reconcileStaleCountup();
  }

  private ensureColumn(name: string, ddl: string): void {
    const columns = this.memory.connection
      .prepare('pragma table_info(focus_sessions)')
      .all() as Array<{ name?: string }>;
    if (columns.some((column) => column.name === name)) return;
    this.memory.connection.exec(`alter table focus_sessions add column ${ddl}`);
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
      kind:
        row.kind === 'countup'
          ? 'countup'
          : row.kind === 'pomodoro'
            ? 'pomodoro'
            : 'countdown',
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
      planItemId: row.plan_item_id ?? undefined,
      interruptions: Math.max(0, Number(row.interruptions) || 0),
      note: row.note ?? '',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      ...(row.cycle_id
        ? {
            cycleId: row.cycle_id,
            phase:
              row.phase === 'short_break' || row.phase === 'long_break' ? row.phase : 'work',
            roundIndex: Math.max(1, Number(row.round_index) || 1),
          }
        : {}),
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
         where status='completed' and ended_at >= ?
           and (phase is null or phase='work')`,
      )
      .get(today) as { count?: number; total?: number };
    const weekRow = db
      .prepare(
        `select count(*) as count, coalesce(sum(accumulated_sec), 0) as total
         from focus_sessions
         where status='completed' and ended_at >= ?
           and (phase is null or phase='work')`,
      )
      .get(week) as { count?: number; total?: number };
    const totalRow = db
      .prepare(
        "select count(*) as count from focus_sessions where status='completed' and (phase is null or phase='work')",
      )
      .get() as { count?: number };
    const recentEnds = db
      .prepare(
        `select ended_at from focus_sessions
         where status='completed' and ended_at is not null
           and (phase is null or phase='work')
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

  /** 今天每个专注任务名的累计秒数（只算完成的工作段）；供日程任务条件判定。 */
  todayByTask(): Record<string, number> {
    const today = startOfToday().toISOString();
    const rows = this.memory.connection
      .prepare(
        `select
           case when trim(coalesce(task_title, '')) = '' then '自由专注' else task_title end as title,
           sum(accumulated_sec) as sec
         from focus_sessions
         where status='completed' and ended_at >= ?
           and (phase is null or phase='work')
         group by title`,
      )
      .all(today) as unknown as Array<{ title: string; sec: number }>;
    const result: Record<string, number> = {};
    for (const row of rows) {
      const title = String(row.title ?? '').trim() || '自由专注';
      result[title] = Math.max(0, Number(row.sec) || 0);
    }
    return result;
  }

  /**
   * 今天每段完成专注的归属：按计划项、按日程任务分别累计秒数。
   * 只算完成的工作段；没绑计划项的会话不会出现在 byPlanItem 里（自由专注）。
   */
  todayAttribution(): {
    byPlanItem: Record<string, number>;
    byTaskId: Record<string, number>;
  } {
    const today = startOfToday().toISOString();
    const rows = this.memory.connection
      .prepare(
        `select plan_item_id as item, task_id as task, sum(accumulated_sec) as sec
         from focus_sessions
         where status='completed' and ended_at >= ?
           and (phase is null or phase='work')
         group by plan_item_id, task_id`,
      )
      .all(today) as unknown as Array<{ item: string | null; task: string | null; sec: number }>;
    const byPlanItem: Record<string, number> = {};
    const byTaskId: Record<string, number> = {};
    for (const row of rows) {
      const sec = Math.max(0, Number(row.sec) || 0);
      if (sec <= 0) continue;
      // 同一段只记一次：带计划项时按计划项算；只有任务时才算到任务上。
      if (row.item) byPlanItem[row.item] = (byPlanItem[row.item] ?? 0) + sec;
      else if (row.task) byTaskId[row.task] = (byTaskId[row.task] ?? 0) + sec;
    }
    return { byPlanItem, byTaskId };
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
           and (phase is null or phase='work')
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
      .prepare(
        `select * from focus_sessions
         where phase is null or phase='work'
         order by started_at desc limit 8`,
      )
      .all() as unknown as FocusRow[];
    const now = Date.now();
    return rows.map((row) => this.rowToSession(row, now));
  }

  private completedWorkSessions(cycleId: string): number {
    const row = this.memory.connection
      .prepare(
        `select count(*) as count from focus_sessions
         where cycle_id = ? and phase = 'work' and status = 'completed'`,
      )
      .get(cycleId) as { count?: number } | undefined;
    return Math.max(0, Number(row?.count) || 0);
  }

  private pomodoroState(): FocusPomodoroState | null {
    const row = this.activeRow();
    if (!row?.cycle_id) return null;
    const config = parsePomodoroConfig(row.pomodoro);
    if (!config) return null;
    const phase: FocusPhase =
      row.phase === 'short_break' || row.phase === 'long_break' ? row.phase : 'work';
    return {
      cycleId: row.cycle_id,
      ...config,
      phase,
      roundIndex: Math.max(1, Number(row.round_index) || 1),
      completedWorkSessions: this.completedWorkSessions(row.cycle_id),
    };
  }

  state(): FocusSnapshot {
    return {
      active: this.activeSession(),
      recent: this.recent(),
      stats: this.stats(),
      taskStats: this.taskStats(),
      pomodoro: this.pomodoroState(),
      serverNow: nowIso(),
    };
  }

  start(input: FocusStartInput, taskTitle?: string): FocusSnapshot {
    if (this.activeRow()) throw new Error('已经有一段专注在进行，先结束或放弃它。');
    const taskId = input.taskId ? String(input.taskId).slice(0, 80) : null;
    const planItemId = input.planItemId ? String(input.planItemId).slice(0, 80) : null;
    // 日程任务保留完整标题快照（最多 120 字）；常用任务标签最多 40 字。
    const title = normalizeFocusTaskTitle(taskTitle, MAX_SNAPSHOT_TASK_TITLE) ?? null;
    if (input.kind === 'pomodoro') {
      const config = normalizePomodoroConfig(input.pomodoro);
      this.insertRunning({
        kind: 'pomodoro',
        plannedSec: config.workSec,
        startAt: nowIso(),
        taskId,
        taskTitle: title,
        planItemId,
        cycleId: randomUUID(),
        phase: 'work',
        roundIndex: 1,
        pomodoro: config,
      });
      return this.state();
    }
    const kind: FocusKind = input.kind === 'countup' ? 'countup' : 'countdown';
    const plannedSec =
      kind === 'countdown' ? clampNumber(input.plannedSec, MIN_PLANNED_SEC, MAX_PLANNED_SEC) : 0;
    this.insertRunning({
      kind,
      plannedSec,
      startAt: nowIso(),
      taskId,
      taskTitle: title,
      planItemId,
    });
    return this.state();
  }

  private insertRunning(input: {
    kind: FocusKind;
    plannedSec: number;
    startAt: string;
    taskId: string | null;
    taskTitle: string | null;
    planItemId?: string | null;
    cycleId?: string;
    phase?: FocusPhase;
    roundIndex?: number;
    pomodoro?: FocusPomodoroConfig;
  }): void {
    const id = randomUUID();
    const now = nowIso();
    this.memory.connection
      .prepare(
        `insert into focus_sessions(
          id, kind, planned_sec, accumulated_sec, running_since, started_at, ended_at,
          status, task_id, task_title, plan_item_id, interruptions, note, created_at, updated_at,
          cycle_id, phase, round_index, pomodoro
        ) values (?, ?, ?, 0, ?, ?, null, 'running', ?, ?, ?, 0, '', ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.kind,
        input.plannedSec,
        input.startAt,
        input.startAt,
        input.taskId,
        input.taskTitle,
        input.planItemId ?? null,
        now,
        now,
        input.cycleId ?? null,
        input.phase ?? null,
        input.roundIndex ?? null,
        input.pomodoro ? JSON.stringify(input.pomodoro) : '',
      );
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
    const isCountdown = session.plannedSec > 0;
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
    // 休息段只记录，不进专注统计/记忆；普通专注（phase 为空）和老数据都算工作段。
    const workSegment = !session.phase || session.phase === 'work';

    this.memory.transaction(() => {
      this.memory.connection
        .prepare(
          `update focus_sessions
           set accumulated_sec = ?, running_since = null, ended_at = ?, status = ?,
               note = ?, updated_at = ?
           where id = ?`,
        )
        .run(recordedSec, endedAt, status, note, endedAt, row.id);
      if (completed && recordedSec >= 60 && workSegment) {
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
            ...(session.phase ? { phase: session.phase, roundIndex: session.roundIndex } : {}),
          },
        });
      }
    });

    const finished = this.rowToSession(
      this.memory.connection
        .prepare('select * from focus_sessions where id = ?')
        .get(row.id) as unknown as FocusRow,
    );
    // 用户结束/放弃时没有后续阶段；tick 自动流转会在收尾后自己开下一段。
    if (completed && recordedSec >= 60 && this.onCompleted) this.onCompleted(finished);
    return { state: this.state(), finished };
  }

  /** 当前阶段计划结束时间（毫秒）；没有运行时间/参数时返回 NaN。 */
  private phaseEndMs(row: FocusRow): number {
    if (!row.running_since) return Number.NaN;
    const since = Date.parse(row.running_since);
    if (!Number.isFinite(since)) return Number.NaN;
    return since + Math.max(0, row.planned_sec - row.accumulated_sec) * 1000;
  }

  private nextPhase(
    row: FocusRow,
    config: FocusPomodoroConfig,
    completedWorkSessions: number,
  ): { phase: FocusPhase; plannedSec: number; roundIndex: number } {
    const current: FocusPhase =
      row.phase === 'short_break' || row.phase === 'long_break' ? row.phase : 'work';
    if (current === 'work') {
      const longBreak = completedWorkSessions > 0 && completedWorkSessions % config.rounds === 0;
      return {
        phase: longBreak ? 'long_break' : 'short_break',
        plannedSec: longBreak ? config.longBreakSec : config.shortBreakSec,
        // 跳过工作段时 completed 不增加，沿用当前轮次，避免显示“第 0 轮”。
        roundIndex: Math.max(1, Number(row.round_index) || 1),
      };
    }
    return {
      phase: 'work',
      plannedSec: config.workSec,
      roundIndex: (completedWorkSessions % config.rounds) + 1,
    };
  }

  private transitionNotice(
    from: FocusPhase,
    next: { phase: FocusPhase; plannedSec: number; roundIndex: number },
    config: FocusPomodoroConfig,
    row: FocusRow,
  ): string {
    const minutes = (sec: number): number => Math.max(1, Math.round(sec / 60));
    if (from === 'work') {
      return `番茄钟第 ${Math.max(1, Number(row.round_index) || 1)} 轮 ${minutes(
        row.planned_sec,
      )} 分钟完成，${next.phase === 'long_break' ? '长休' : '休息'} ${minutes(
        next.plannedSec,
      )} 分钟。`;
    }
    const roundText =
      (Number(row.round_index) || 1) === config.rounds ? '新的一轮' : `第 ${next.roundIndex} 轮`;
    return `休息结束，开始${roundText}（${minutes(next.plannedSec)} 分钟）。`;
  }

  /**
   * 阶段到点处理：
   * - 普通专注直接收尾；
   * - 番茄钟在工作/休息间自动流转（用户选的是全自动循环）；
   * - 如果迟到超过 30 秒（电脑睡眠/应用被关），只收尾并停下，不补出一堆假专注。
   */
  tick(): {
    finished: FocusSession | null;
    started: FocusSession | null;
    notice: string | null;
  } {
    const row = this.activeRow();
    if (!row || !row.planned_sec) return { finished: null, started: null, notice: null };
    const session = this.rowToSession(row);
    if (session.elapsedSec < session.plannedSec) {
      return { finished: null, started: null, notice: null };
    }
    if (!row.cycle_id) {
      const finished = this.finish({}).finished;
      return { finished, started: null, notice: null };
    }
    const config = parsePomodoroConfig(row.pomodoro);
    if (!config) {
      const finished = this.finish({}).finished;
      return { finished, started: null, notice: null };
    }
    const endMs = this.phaseEndMs(row);
    const lateness = Number.isFinite(endMs) ? Date.now() - endMs : 0;
    if (lateness > POMODORO_ADVANCE_GRACE_MS) {
      const finished = this.finish({}).finished;
      return {
        finished,
        started: null,
        notice:
          finished?.status === 'completed'
            ? '番茄钟循环已停：检测到一段延迟，这一轮按计划收尾，没有自动开始下一段。'
            : '番茄钟循环已停：检测到离开，这一轮没有算作完成。',
      };
    }
    const finished = this.finish({}).finished;
    const completed = this.completedWorkSessions(row.cycle_id);
    const next = this.nextPhase(row, config, completed);
    const from: FocusPhase =
      row.phase === 'short_break' || row.phase === 'long_break' ? row.phase : 'work';
    const startAt = new Date(
      Number.isFinite(endMs) ? Math.max(endMs, Date.now() - 5000) : Date.now(),
    ).toISOString();
    this.insertRunning({
      kind: 'pomodoro',
      plannedSec: next.plannedSec,
      startAt,
      taskId: next.phase === 'work' ? row.task_id : null,
      taskTitle: next.phase === 'work' ? row.task_title : null,
      cycleId: row.cycle_id,
      phase: next.phase,
      roundIndex: next.roundIndex,
      pomodoro: config,
    });
    return {
      finished,
      started: this.activeSession(),
      notice: this.transitionNotice(from, next, config, row),
    };
  }

  /** 番茄钟：结束当前阶段（记为放弃，不计完成），立刻进入下一阶段。 */
  skip(): FocusSnapshot {
    const row = this.activeRow();
    if (!row || !row.cycle_id) throw new Error('只有番茄钟可以跳过当前阶段。');
    const config = parsePomodoroConfig(row.pomodoro);
    if (!config) throw new Error('番茄钟参数缺失，先结束再重新开始。');
    const session = this.rowToSession(row);
    const recordedSec = Math.max(0, Math.min(session.elapsedSec, row.planned_sec));
    const now = nowIso();
    this.memory.connection
      .prepare(
        `update focus_sessions
         set accumulated_sec = ?, running_since = null, ended_at = ?, status = 'abandoned',
             updated_at = ?
         where id = ?`,
      )
      .run(recordedSec, now, now, row.id);
    const completed = this.completedWorkSessions(row.cycle_id);
    const next = this.nextPhase(row, config, completed);
    this.insertRunning({
      kind: 'pomodoro',
      plannedSec: next.plannedSec,
      startAt: now,
      taskId: next.phase === 'work' ? row.task_id : null,
      taskTitle: next.phase === 'work' ? row.task_title : null,
      cycleId: row.cycle_id,
      phase: next.phase,
      roundIndex: next.roundIndex,
      pomodoro: config,
    });
    return this.state();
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
    const pomo = this.pomodoroState();
    const parts = [
      `今天专注 ${Math.round(stats.todaySec / 60)} 分钟（${stats.todaySessions} 段）`,
      `本周 ${Math.round(stats.weekSec / 60)} 分钟`,
    ];
    const breakdown = this.taskBreakdownLine();
    if (breakdown) parts.push(breakdown);
    if (active) {
      const elapsed = Math.round(active.elapsedSec / 60);
      const planned = active.plannedSec ? Math.round(active.plannedSec / 60) : 0;
      const state = pomo
        ? `番茄钟第 ${pomo.roundIndex}/${pomo.rounds} 轮（${
            pomo.phase === 'work' ? '工作' : pomo.phase === 'short_break' ? '短休' : '长休'
          }）${active.status === 'paused' ? '暂停中' : '进行中'}`
        : active.status === 'paused'
          ? '暂停中'
          : '正在专注';
      parts.push(
        `${state}：已 ${elapsed} 分钟${planned ? ` / ${planned} 分钟` : ''}`,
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
      const pomo = this.pomodoroState();
      const state = pomo
        ? `有一段番茄钟${pomo.phase === 'work' ? '工作' : '休息'}进行中（第 ${pomo.roundIndex}/${pomo.rounds} 轮）`
        : active.status === 'paused'
          ? '有一段专注暂停中'
          : '有一段专注正在进行';
      lines.push(
        `${state}：已 ${elapsed} 分钟${planned ? `，计划 ${planned} 分钟` : ''}${
          active.taskTitle ? `，任务「${active.taskTitle}」` : ''
        }。`,
      );
    }
    return lines;
  }
}

/** 卡片摘要阈值：和文档里的“不足 10 分钟只记事件”保持一致。 */
export const FOCUS_CARD_MIN_SEC = CARD_MIN_SEC;
