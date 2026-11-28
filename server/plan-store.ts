import { randomUUID } from 'node:crypto';
import type {
  PlanConditionType,
  PlanDay,
  PlanDraft,
  PlanDraftItem,
  PlanGoal,
  PlanGoalInput,
  PlanGoalStatus,
  PlanItem,
  PlanItemStatus,
  PlanToday,
} from '../src/shared/types.ts';
import type { MemoryClient } from './memory-client.ts';
import type { MemoryStore } from './memory.ts';

export interface PlanSignals {
  focusMinutes: number;
  languageReviews: number;
}

const CONDITION_TYPES: PlanConditionType[] = ['focus_minutes', 'language_reviews', 'manual'];
const GOAL_STATUSES: PlanGoalStatus[] = ['active', 'paused', 'done', 'dropped'];
const MAX_ITEMS = 6;
const MAX_ROLLOVER = 3;

interface PlanSignalsProvider {
  (): PlanSignals;
}

interface GoalRow {
  id: string;
  title: string;
  why: string;
  horizon: string;
  status: string;
  source: string;
  created_at: string;
  updated_at: string;
}

interface PlanDayRow {
  date: string;
  brief: string;
  created_at: string;
  updated_at: string;
}

interface PlanItemRow {
  id: string;
  date: string;
  goal_id: string | null;
  title: string;
  notes: string;
  condition_type: string;
  condition_target: number;
  status: string;
  completion_source: string | null;
  completed_at: string | null;
  task_id: string | null;
  rollover_count: number;
  created_at: string;
  updated_at: string;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function planDateKey(date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function isDateKey(value: unknown): value is string {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ''));
}

function text(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function conditionTarget(type: PlanConditionType, target: unknown): number {
  if (type === 'manual') return 0;
  const number = Math.round(Number(target));
  const fallback = type === 'focus_minutes' ? 25 : 20;
  if (!Number.isFinite(number)) return fallback;
  return type === 'focus_minutes'
    ? Math.min(240, Math.max(5, number))
    : Math.min(100, Math.max(1, number));
}

/** 把模型/手动草稿规范成可入库的条目；非法条目直接丢掉，至少保留 1 条。 */
export function normalizePlanDraft(
  input: unknown,
  goals: readonly PlanGoal[],
  date: string,
): { draft: PlanDraft; dropped: number } {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const goalIds = new Set(goals.map((goal) => goal.id));
  const items: PlanDraftItem[] = [];
  for (const value of rawItems) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const item = value as Record<string, unknown>;
    const title = text(item.title, 80);
    if (!title) continue;
    const conditionType = CONDITION_TYPES.includes(String(item.conditionType) as PlanConditionType)
      ? (String(item.conditionType) as PlanConditionType)
      : 'manual';
    const goalId = String(item.goalId ?? '');
    items.push({
      title,
      notes: text(item.notes, 300),
      ...(goalIds.has(goalId) ? { goalId } : {}),
      conditionType,
      conditionTarget: conditionTarget(conditionType, item.conditionTarget),
    });
    if (items.length >= MAX_ITEMS) break;
  }
  return {
    draft: {
      date,
      brief: text(raw.brief, 300) || '今天先做这几件。',
      items,
      source: 'model',
    },
    dropped: Math.max(0, rawItems.length - items.length),
  };
}

export class PlanStore {
  private readonly memory: MemoryStore;
  private readonly client: MemoryClient;
  private readonly signals: PlanSignalsProvider;

  constructor(memory: MemoryStore, client: MemoryClient, signals: PlanSignalsProvider) {
    this.memory = memory;
    this.client = client;
    this.signals = signals;
    this.memory.connection.exec(`
      create table if not exists plan_goals(
        id text primary key,
        title text not null,
        why text not null default '',
        horizon text not null default 'week',
        status text not null default 'active',
        source text not null default 'manual',
        created_at text not null,
        updated_at text not null
      );
      create index if not exists plan_goals_status on plan_goals(status, updated_at);
      create table if not exists plan_days(
        date text primary key,
        brief text not null default '',
        created_at text not null,
        updated_at text not null
      );
      create table if not exists plan_items(
        id text primary key,
        date text not null,
        goal_id text,
        title text not null,
        notes text not null default '',
        condition_type text not null,
        condition_target integer not null default 0,
        status text not null default 'open',
        completion_source text,
        completed_at text,
        task_id text,
        rollover_count integer not null default 0,
        order_index integer not null default 0,
        created_at text not null,
        updated_at text not null
      );
      create index if not exists plan_items_date on plan_items(date, created_at);
    `);
    const columns = new Set(
      (this.memory.connection.prepare('pragma table_info(plan_items)').all() as Array<{ name?: string }>).map(
        (column) => column.name,
      ),
    );
    if (!columns.has('order_index')) {
      this.memory.connection.exec('alter table plan_items add column order_index integer not null default 0');
    }
    if (!columns.has('task_id')) {
      this.memory.connection.exec('alter table plan_items add column task_id text');
    }
  }

  private goalRow(row: GoalRow): PlanGoal {
    return {
      id: row.id,
      title: row.title,
      why: row.why,
      horizon: row.horizon,
      status: GOAL_STATUSES.includes(row.status as PlanGoalStatus)
        ? (row.status as PlanGoalStatus)
        : 'active',
      source: row.source === 'chat' ? 'chat' : 'manual',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private itemRow(row: PlanItemRow): PlanItem {
    const status: PlanItemStatus = ['open', 'done', 'skipped', 'rolled'].includes(row.status)
      ? (row.status as PlanItemStatus)
      : 'open';
    const type = CONDITION_TYPES.includes(row.condition_type as PlanConditionType)
      ? (row.condition_type as PlanConditionType)
      : 'manual';
    return {
      id: row.id,
      date: row.date,
      ...(row.goal_id ? { goalId: row.goal_id } : {}),
      title: row.title,
      notes: row.notes,
      conditionType: type,
      conditionTarget: Math.max(0, Number(row.condition_target) || 0),
      status,
      ...(row.completion_source === 'auto' || row.completion_source === 'manual'
        ? { completionSource: row.completion_source }
        : {}),
      ...(row.completed_at ? { completedAt: row.completed_at } : {}),
      ...(row.task_id ? { taskId: row.task_id } : {}),
      rolloverCount: Math.max(0, Number(row.rollover_count) || 0),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  goals(): PlanGoal[] {
    const rows = this.memory.connection
      .prepare(
        `select * from plan_goals
         order by case status when 'active' then 0 when 'paused' then 1 else 2 end,
                  updated_at desc`,
      )
      .all() as unknown as GoalRow[];
    return rows.map((row) => this.goalRow(row));
  }

  getGoal(id: string): PlanGoal | null {
    const row = this.memory.connection
      .prepare('select * from plan_goals where id = ?')
      .get(String(id ?? '')) as unknown as GoalRow | undefined;
    return row ? this.goalRow(row) : null;
  }

  addGoal(input: PlanGoalInput, source: 'chat' | 'manual' = 'manual'): PlanGoal {
    const title = text(input?.title, 80);
    if (title.length < 2) throw new Error('目标至少要有 2 个字。');
    const why = text(input?.why, 300);
    const horizon = text(input?.horizon, 20) || 'week';
    const now = new Date().toISOString();
    const id = `g_${randomUUID()}`;
    this.memory.connection
      .prepare(
        `insert into plan_goals(id, title, why, horizon, status, source, created_at, updated_at)
         values (?, ?, ?, ?, 'active', ?, ?, ?)`,
      )
      .run(id, title, why, horizon, source, now, now);
    const goal = this.getGoal(id)!;
    try {
      this.client.remember({
        origin: `plan.goal:${id}`,
        layer: 'semantic',
        kind: 'goal',
        text: `用户的目标：${title}${why ? `（${why}）` : ''}；期限 ${horizon}。`,
        subject: 'user',
        tags: ['goal', 'plan'],
        context: '来自每日计划的长期目标',
        confidence: 0.9,
        sourceRefs: [`goal:${id}`],
        createdAt: now,
        timeSource: 'write',
        status: 'active',
        visibility: 'visible',
        sensitivity: 'normal',
        r18: false,
      });
    } catch (error) {
      console.error('[plan] goal memory failed:', error);
    }
    return goal;
  }

  setGoalStatus(id: string, status: PlanGoalStatus): PlanGoal {
    if (!GOAL_STATUSES.includes(status)) throw new Error('目标状态无效。');
    const goal = this.getGoal(id);
    if (!goal) throw new Error('找不到这个目标。');
    const now = new Date().toISOString();
    this.memory.connection
      .prepare('update plan_goals set status = ?, updated_at = ? where id = ?')
      .run(status, now, goal.id);
    return this.getGoal(goal.id)!;
  }

  private dayRow(date: string): PlanDayRow | null {
    const row = this.memory.connection
      .prepare('select * from plan_days where date = ?')
      .get(date) as unknown as PlanDayRow | undefined;
    return row ?? null;
  }

  private itemsFor(date: string): PlanItem[] {
    const rows = this.memory.connection
      .prepare('select * from plan_items where date = ? order by order_index asc, created_at asc, id asc')
      .all(date) as unknown as PlanItemRow[];
    return rows.map((row) => this.itemRow(row));
  }

  getPlan(date: string): PlanDay | null {
    const day = this.dayRow(date);
    if (!day) return null;
    return {
      date: day.date,
      brief: day.brief,
      items: this.itemsFor(date),
      createdAt: day.created_at,
      updatedAt: day.updated_at,
    };
  }

  private ensureDay(date: string, brief = ''): void {
    const now = new Date().toISOString();
    this.memory.connection
      .prepare(
        `insert into plan_days(date, brief, created_at, updated_at)
         values (?, ?, ?, ?)
         on conflict(date) do update set brief = excluded.brief, updated_at = excluded.updated_at`,
      )
      .run(date, brief.slice(0, 300), now, now);
  }

  /** 把最近一份未完成计划里的 open 项顺延到今天；超过 3 次的标记 rolled。 */
  carryOver(target: string): number {
    if (!isDateKey(target)) return 0;
    const previous = this.memory.connection
      .prepare(
        `select date from plan_days where date < ? and exists(
           select 1 from plan_items where plan_items.date = plan_days.date and status = 'open'
         ) order by date desc limit 1`,
      )
      .get(target) as { date?: string } | undefined;
    if (!previous?.date) return 0;
    const items = this.itemsFor(previous.date).filter((item) => item.status === 'open');
    if (!items.length) return 0;
    const now = new Date().toISOString();
    let moved = 0;
    this.memory.transaction(() => {
      this.ensureDay(target, this.dayRow(target)?.brief ?? '从昨天顺延');
      for (const item of items) {
        if (item.rolloverCount >= MAX_ROLLOVER) {
          this.memory.connection
            .prepare("update plan_items set status = 'rolled', updated_at = ? where id = ?")
            .run(now, item.id);
          continue;
        }
        this.memory.connection
          .prepare(
            'update plan_items set date = ?, rollover_count = rollover_count + 1, updated_at = ? where id = ?',
          )
          .run(target, now, item.id);
        moved += 1;
        this.client.ingest({
          id: `plan.rolled:${item.id}:${Date.now()}:${moved}`,
          kind: 'plan.rolled',
          occurredAt: now,
          payload: { itemId: item.id, title: item.title, date: target, count: item.rolloverCount + 1 },
        });
      }
    });
    return moved;
  }

  private completeRow(item: PlanItem, source: 'auto' | 'manual'): PlanItem | null {
    if (item.status !== 'open') return null;
    const now = new Date().toISOString();
    this.memory.connection
      .prepare(
        `update plan_items set status = 'done', completion_source = ?, completed_at = ?, updated_at = ?
         where id = ? and status = 'open'`,
      )
      .run(source, now, now, item.id);
    this.client.ingest({
      id: `plan.completed:${item.id}`,
      kind: 'plan.completed',
      occurredAt: now,
      payload: {
        itemId: item.id,
        title: item.title,
        date: item.date,
        conditionType: item.conditionType,
        conditionTarget: item.conditionTarget,
        completionSource: source,
      },
    });
    return { ...item, status: 'done', completionSource: source, completedAt: now, updatedAt: now };
  }

  getItem(id: string): PlanItem | null {
    const row = this.memory.connection
      .prepare('select * from plan_items where id = ?')
      .get(String(id ?? '')) as unknown as PlanItemRow | undefined;
    return row ? this.itemRow(row) : null;
  }

  /** 日程任务完成时，把关联的计划项一起完成；返回是否真的改了。 */
  completeByTaskId(taskId: string, source: 'auto' | 'manual' = 'auto'): boolean {
    const row = this.memory.connection
      .prepare("select * from plan_items where task_id = ? and status = 'open' limit 1")
      .get(String(taskId ?? '')) as unknown as PlanItemRow | undefined;
    if (!row) return false;
    return Boolean(this.completeRow(this.itemRow(row), source));
  }

  /** 日程任务删除后解除关联，计划项恢复可“放进日程”。 */
  clearTaskId(taskId: string): number {
    const result = this.memory.connection
      .prepare('update plan_items set task_id = null where task_id = ?')
      .run(String(taskId ?? ''));
    return Number(result.changes) || 0;
  }

  /** 把计划项和日程任务关联起来；重复调用不会覆盖已有任务。 */
  setTaskId(id: string, taskId: string): PlanItem | null {
    const item = this.getItem(id);
    if (!item) throw new Error('找不到这条今日待办。');
    if (item.taskId) return item;
    const now = new Date().toISOString();
    this.memory.connection
      .prepare('update plan_items set task_id = ?, updated_at = ? where id = ?')
      .run(String(taskId), now, item.id);
    return this.getItem(item.id);
  }

  completeItem(id: string, source: 'auto' | 'manual' = 'manual'): void {
    const row = this.memory.connection
      .prepare('select * from plan_items where id = ?')
      .get(String(id ?? '')) as unknown as PlanItemRow | undefined;
    if (!row) throw new Error('找不到这条今日待办。');
    this.completeRow(this.itemRow(row), source);
  }

  skipItem(id: string): void {
    const row = this.memory.connection
      .prepare('select * from plan_items where id = ?')
      .get(String(id ?? '')) as unknown as PlanItemRow | undefined;
    if (!row) throw new Error('找不到这条今日待办。');
    this.memory.connection
      .prepare("update plan_items set status = 'skipped', updated_at = ? where id = ? and status = 'open'")
      .run(new Date().toISOString(), row.id);
  }

  /** 自动条件判定：专注分钟数 / 当天外语复习张数达到阈值就完成。 */
  evaluate(date: string, signals: PlanSignals): number {
    const plan = this.getPlan(date);
    if (!plan) return 0;
    let changed = 0;
    for (const item of plan.items) {
      if (item.status !== 'open') continue;
      if (item.conditionType === 'focus_minutes' && signals.focusMinutes >= item.conditionTarget) {
        if (this.completeRow(item, 'auto')) changed += 1;
      } else if (
        item.conditionType === 'language_reviews' &&
        signals.languageReviews >= item.conditionTarget
      ) {
        if (this.completeRow(item, 'auto')) changed += 1;
      }
    }
    return changed;
  }

  savePlan(draft: PlanDraft): PlanDay {
    const date = isDateKey(draft?.date) ? draft.date : planDateKey();
    if (!Array.isArray(draft.items) || !draft.items.length) {
      throw new Error('今天还没有可保存的待办。');
    }
    const goals = this.goals();
    const normalized = normalizePlanDraft({ brief: draft.brief, items: draft.items }, goals, date)
      .draft;
    if (!normalized.items.length) throw new Error('没有可保存的有效待办。');
    const now = new Date().toISOString();
    this.memory.transaction(() => {
      this.memory.connection.prepare('delete from plan_items where date = ?').run(date);
      this.memory.connection
        .prepare(
          `insert into plan_days(date, brief, created_at, updated_at)
           values (?, ?, ?, ?)
           on conflict(date) do update set brief = excluded.brief, updated_at = excluded.updated_at`,
        )
        .run(date, normalized.brief, now, now);
      normalized.items.forEach((item, index) => {
        this.memory.connection
          .prepare(
            `insert into plan_items(
              id, date, goal_id, title, notes, condition_type, condition_target, status,
              completion_source, completed_at, task_id, rollover_count, order_index, created_at, updated_at
            ) values (?, ?, ?, ?, ?, ?, ?, 'open', null, null, null, 0, ?, ?, ?)`,
          )
          .run(
            `i_${randomUUID()}`,
            date,
            item.goalId ?? null,
            item.title,
            item.notes ?? '',
            item.conditionType,
            item.conditionTarget,
            index,
            now,
            now,
          );
      });
      this.client.ingest({
        id: `plan.generated:${date}:${now}`,
        kind: 'plan.generated',
        occurredAt: now,
        payload: { date, brief: normalized.brief, count: normalized.items.length },
      });
    });
    return this.getPlan(date)!;
  }

  snapshot(date = planDateKey()): PlanToday {
    this.carryOver(date);
    const signals = this.signals();
    this.evaluate(date, signals);
    return {
      date,
      goals: this.goals(),
      plan: this.getPlan(date),
      progress: {
        focusMinutes: Math.max(0, Math.round(signals.focusMinutes)),
        languageReviews: Math.max(0, Math.round(signals.languageReviews)),
      },
      serverNow: new Date().toISOString(),
    };
  }

  contextLine(): string {
    const today = planDateKey();
    const plan = this.getPlan(today);
    const goals = this.goals().filter((goal) => goal.status === 'active');
    if (!plan && !goals.length) return '';
    const parts: string[] = [];
    if (goals.length) parts.push(`长期目标：${goals.map((goal) => goal.title).join('、')}`);
    if (plan) {
      const done = plan.items.filter((item) => item.status === 'done').length;
      parts.push(`今日计划 ${done}/${plan.items.length} 完成：${plan.items.map((item) => item.title).join('、')}`);
    } else {
      parts.push('今天还没有安排计划');
    }
    return `${parts.join('；')}。`;
  }

  summaryLines(): string[] {
    const line = this.contextLine();
    return line ? [line] : [];
  }
}
