import { randomUUID } from 'node:crypto';
import type {
  PlanCapacity,
  PlanConditionType,
  PlanDay,
  PlanDraft,
  PlanDraftItem,
  PlanDraftStage,
  PlanGoal,
  PlanGoalInput,
  PlanGoalStatus,
  PlanItem,
  PlanItemStatus,
  PlanLanguageCapacity,
  PlanStage,
  PlanStageStatus,
  PlanToday,
} from '../src/shared/types.ts';
import type { MemoryClient } from './memory-client.ts';
import type { MemoryStore } from './memory.ts';

/** 每天由 index 注入的外部事实：专注分钟 + 各词表真实容量。 */
export interface PlanFacts {
  /** 今天所有专注的总分钟（自由专注也算）；页面展示用。 */
  focusMinutes: number;
  /** 归属到每条计划项的秒数（focus_sessions.plan_item_id）；没归属的不计入。 */
  focusByPlanItem?: Record<string, number>;
  /** 只绑了日程任务、没绑计划项的秒数，按 taskId；用来给“放进日程”的待办补归属。 */
  focusByTaskId?: Record<string, number>;
  languages: PlanLanguageCapacity[];
}

const CONDITION_TYPES: PlanConditionType[] = [
  'focus_minutes',
  'language_reviews',
  'language_new',
  'manual',
];
const GOAL_STATUSES: PlanGoalStatus[] = ['active', 'paused', 'done', 'dropped'];
const STAGE_STATUSES: PlanStageStatus[] = ['active', 'done'];
const MAX_ITEMS = 6;
const MAX_ROLLOVER = 3;
const MAX_STAGES_PER_GOAL = 6;
/** 生成草稿时一次最多建议几个阶段（每个目标）。 */
const MAX_DRAFT_STAGES_PER_GOAL = 4;
const RECENT_DAYS = 7;

interface PlanFactsProvider {
  (): PlanFacts;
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

interface StageRow {
  id: string;
  goal_id: string;
  seq: number;
  title: string;
  focus: string;
  start_date: string;
  end_date: string;
  status: string;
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
  stage_id: string | null;
  title: string;
  notes: string;
  condition_type: string;
  condition_target: number;
  condition_deck: string | null;
  condition_group: number | null;
  status: string;
  completion_source: string | null;
  completed_at: string | null;
  task_id: string | null;
  rollover_count: number;
  created_at: string;
  updated_at: string;
}

export interface NormalizeOptions {
  stages?: readonly PlanStage[];
  capacity?: PlanCapacity | null;
  availableMinutes?: number;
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

function dateFromKey(key: string): Date {
  return new Date(`${key}T12:00:00`);
}

export function shiftDateKey(key: string, days: number): string {
  if (!isDateKey(key)) return key;
  const date = dateFromKey(key);
  date.setDate(date.getDate() + days);
  return planDateKey(date);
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
  if (type === 'focus_minutes') return Math.min(240, Math.max(5, number));
  return Math.min(100, Math.max(1, number));
}

/** 从标题/备注里读时长：40 分钟、1 小时、半小时。读不到返回 0。 */
function durationFromText(...values: string[]): number {
  const text = values.join(' ');
  const hour = text.match(/(\d+(?:\.\d+)?)\s*(?:个)?\s*小时/);
  if (hour) return Math.round(Number(hour[1]) * 60);
  if (/半\s*(?:个)?\s*小时/.test(text)) return 30;
  const minute = text.match(/(\d+)\s*分钟/);
  if (minute) return Number(minute[1]);
  return 0;
}

function stageError(input: {
  title: string;
  focus: string;
  startDate: string;
  endDate: string;
}): string {
  if (input.title.length < 2) return '阶段名至少写 2 个字。';
  if (input.title.length > 40) return '阶段名最多 40 字。';
  if (input.focus.length > 200) return '阶段重点最多 200 字。';
  if (!isDateKey(input.startDate) || !isDateKey(input.endDate)) return '阶段日期格式不对。';
  if (input.startDate > input.endDate) return '阶段结束日不能早于开始日。';
  if (input.endDate < '2000-01-01' || input.startDate > '2100-12-31') return '阶段日期超出范围。';
  return '';
}

/** 阶段排序：开始日、再创建顺序；同一目标内展示稳定。 */
function sortStages<T extends { startDate: string; index: number; id: string }>(
  stages: readonly T[],
): T[] {
  return [...stages].sort(
    (a, b) =>
      a.startDate.localeCompare(b.startDate) ||
      a.index - b.index ||
      a.id.localeCompare(b.id),
  );
}

/** 今天该按哪个阶段安排：已开始、未结束的最后一个 active 阶段。 */
export function currentStageOf(
  stages: readonly PlanStage[],
  date: string,
): PlanStage | null {
  const live = stages.filter(
    (stage) => stage.status === 'active' && stage.startDate <= date && stage.endDate >= date,
  );
  if (!live.length) return null;
  return sortStages(live).at(-1) ?? null;
}

/** 把模型返回的阶段建议规范化；只接受还没有阶段的目标，冲突/越界一律降级成警告。 */
export function normalizeStageDrafts(
  raw: unknown,
  goals: readonly PlanGoal[],
  stages: readonly PlanStage[],
  date: string,
): { stages: PlanDraftStage[]; warnings: string[] } {
  const warnings: string[] = [];
  if (!Array.isArray(raw)) return { stages: [], warnings };
  const goalIds = new Map(goals.map((goal) => [goal.id, goal]));
  // 只有“还有 active 阶段”的目标才拒绝新建议；全部结束的目标可以接着排下一批。
  const hasStages = new Set(
    stages.filter((stage) => stage.status === 'active').map((stage) => stage.goalId),
  );
  const byGoal = new Map<string, PlanDraftStage[]>();
  for (const value of raw) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const item = value as Record<string, unknown>;
    const goalId = String(item.goalId ?? '');
    const goal = goalIds.get(goalId);
    if (!goal) {
      warnings.push('阶段建议指向了一个不存在的目标，已忽略。');
      continue;
    }
    if (hasStages.has(goalId)) {
      warnings.push(`目标「${goal.title}」已经有阶段，这次的建议已忽略。`);
      continue;
    }
    const draft: PlanDraftStage = {
      goalId,
      title: text(item.title, 40),
      focus: text(item.focus, 200),
      startDate: text(item.startDate, 10),
      endDate: text(item.endDate, 10),
    };
    const error = stageError(draft);
    if (error) {
      warnings.push(`阶段「${draft.title || '未命名'}」没有采用：${error}`);
      continue;
    }
    if (draft.startDate < date) {
      warnings.push(`阶段「${draft.title}」开始日早于 ${date}，没有采用。`);
      continue;
    }
    if (draft.endDate > shiftDateKey(date, 365)) {
      warnings.push(`阶段「${draft.title}」结束日晚于一年后，没有采用。`);
      continue;
    }
    const existingEnd = stages
      .filter((stage) => stage.goalId === goalId)
      .map((stage) => stage.endDate)
      .sort()
      .at(-1);
    if (existingEnd && draft.startDate <= existingEnd) {
      warnings.push(`阶段「${draft.title}」要在已有阶段（到 ${existingEnd}）结束后再开始，没有采用。`);
      continue;
    }
    const list = byGoal.get(goalId) ?? [];
    if (list.length >= MAX_DRAFT_STAGES_PER_GOAL) {
      warnings.push(`目标「${goal.title}」最多一次建议 ${MAX_DRAFT_STAGES_PER_GOAL} 个阶段，多出的已忽略。`);
      continue;
    }
    const previous = list.at(-1);
    if (previous && draft.startDate <= previous.endDate) {
      warnings.push(`阶段「${draft.title}」与上一阶段日期重叠，没有采用。`);
      continue;
    }
    list.push(draft);
    byGoal.set(goalId, list);
  }
  return { stages: [...byGoal.values()].flat(), warnings };
}

/**
 * 把模型/手动草稿规范成可入库的条目。
 * 有 capacity 时按真实数据硬校验：做不完的条件直接剔除并写警告，不静默放行。
 */
export function normalizePlanDraft(
  input: unknown,
  goals: readonly PlanGoal[],
  date: string,
  options: NormalizeOptions = {},
): { draft: PlanDraft; dropped: number; warnings: string[] } {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const goalIds = new Map(goals.map((goal) => [goal.id, goal]));
  const stageList = sortStages(options.stages ?? []);
  const warnings: string[] = [];
  const proposed = normalizeStageDrafts(raw.stages, goals, stageList, date);
  warnings.push(...proposed.warnings);
  const proposedByGoal = new Map<string, PlanDraftStage>();
  for (const stage of proposed.stages) {
    if (!proposedByGoal.has(stage.goalId)) proposedByGoal.set(stage.goalId, stage);
  }
  const capacity = options.capacity ?? null;
  const capacityByDeck = new Map(
    (capacity?.languages ?? []).map((entry) => [entry.deckId, entry]),
  );
  const availableMinutes =
    Number.isFinite(Number(options.availableMinutes)) && Number(options.availableMinutes) > 0
      ? Math.round(Number(options.availableMinutes))
      : null;

  function currentFor(goalId: string | undefined): PlanStage | null {
    if (!goalId) return null;
    const stagesOfGoal = stageList.filter((stage) => stage.goalId === goalId);
    if (stagesOfGoal.length) {
      const current = currentStageOf(stagesOfGoal, date);
      if (current) return current;
    }
    const draftStage = proposedByGoal.get(goalId);
    if (!draftStage) return null;
    return {
      id: `new:${goalId}`,
      goalId,
      index: 0,
      title: draftStage.title,
      focus: draftStage.focus,
      startDate: draftStage.startDate,
      endDate: draftStage.endDate,
      status: 'active',
      createdAt: '',
      updatedAt: '',
    };
  }

  function basisFor(
    type: PlanConditionType,
    target: number,
    deckId: string,
    stage: PlanStage | null,
    groupNo: number,
  ): string {
    if (type === 'focus_minutes') {
      const behind = capacity ? `今天已专注 ${capacity.focusMinutes} 分钟；` : '';
      return `${behind}这条要求专注 ${target} 分钟`;
    }
    if (type === 'manual') {
      return '手动勾选（没有可自动核对的条件）';
    }
    const deck = capacityByDeck.get(deckId);
    if (!deck) return '';
    const stagePrefix = stage ? `当前阶段「${stage.title}」；` : '';
    if (type === 'language_reviews') {
      const group = deck.reviewGroups.find((entry) => entry.number === groupNo);
      if (group) {
        return `${stagePrefix}${deck.name} ${group.label}（共 ${group.total} 张，已学 ${group.learned}，今天到期 ${group.due}，今天已复习 ${group.todayReviewed}）；复习往期是整组复习`;
      }
      return `${stagePrefix}${deck.name}：已学 ${deck.learned} 张，今天到期 ${deck.due} 张，今天最多可复习 ${deck.reviewRoom} 张`;
    }
    return `${stagePrefix}${deck.name} 今天的新词在${deck.newGroupLabel}（共 ${deck.newGroupTotal} 张，还剩 ${deck.newGroupRemaining} 张没学）；一组不拆，今天要背就背整组 ${target} 个`;
  }

  const items: PlanDraftItem[] = [];
  let focusUsed = 0;
  for (const value of rawItems) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const item = value as Record<string, unknown>;
    const title = text(item.title, 80);
    if (!title) continue;
    const notes = text(item.notes, 300);
    let conditionType = CONDITION_TYPES.includes(String(item.conditionType) as PlanConditionType)
      ? (String(item.conditionType) as PlanConditionType)
      : 'manual';
    const goalId = String(item.goalId ?? '');
    const goal = goalIds.get(goalId);
    const stage = goal ? currentFor(goalId) : null;
    const stagesOfGoal = goalId ? stageList.filter((entry) => entry.goalId === goalId) : [];
    if (goal && stagesOfGoal.length && !stage) {
      warnings.push(
        `「${title}」不成立：目标「${goal.title}」现在没有进行中的阶段，先确认下一阶段再安排。`,
      );
      continue;
    }
    const conditionDeck =
      conditionType === 'language_reviews' || conditionType === 'language_new'
        ? text(item.conditionDeck, 80)
        : '';
    let target = conditionTarget(conditionType, item.conditionTarget);
    if (conditionType === 'manual') {
      const minutes = durationFromText(title, notes);
      if (minutes > 0) {
        conditionType = 'focus_minutes';
        target = conditionTarget('focus_minutes', minutes);
      }
    }

    if (conditionType === 'focus_minutes') {
      if (availableMinutes && target > availableMinutes) {
        warnings.push(
          `「${title}」不成立：这条要专注 ${target} 分钟，但今天只剩 ${availableMinutes} 分钟可用，已移除。`,
        );
        continue;
      }
      if (availableMinutes && focusUsed + target > availableMinutes) {
        warnings.push(
          `「${title}」不成立：前面已经排了 ${focusUsed} 分钟专注，再加 ${target} 分钟会超过今天可用的 ${availableMinutes} 分钟，已移除。`,
        );
        continue;
      }
      focusUsed += target;
    }
    let conditionGroup =
      conditionType === 'language_reviews' || conditionType === 'language_new'
        ? Math.max(0, Math.round(Number(item.conditionGroup) || 0))
        : 0;
    if (conditionType === 'language_reviews' || conditionType === 'language_new') {
      const deck = conditionDeck ? capacityByDeck.get(conditionDeck) : undefined;
      // 没有在学词表时（旧数据/测试环境）无法核对，交给 evaluate 用跨词表总数兜底。
      if (capacity && capacity.languages.length && !deck) {
        warnings.push(
          `「${title}」不成立：${conditionDeck ? `找不到在学词表 ${conditionDeck}` : '没有写清楚是哪个词表'}，无法核对，已移除。`,
        );
        continue;
      }
      if (deck) {
        if (conditionType === 'language_new') {
          if (deck.newRoom <= 0 || deck.newGroupRemaining <= 0) {
            warnings.push(
              `「${title}」不成立：${deck.name} 今天没有可学的新组（或已经学完），已移除。`,
            );
            continue;
          }
          if (target !== deck.newGroupRemaining) {
            warnings.push(
              `「${title}」不成立：${deck.name} ${deck.newGroupLabel}共 ${deck.newGroupTotal} 张、还剩 ${deck.newGroupRemaining} 个新词；一组不能拆，今天要背就背整组（${deck.newGroupRemaining} 个），已移除。`,
            );
            continue;
          }
          target = deck.newGroupRemaining;
          conditionGroup = deck.newGroupNo;
        } else if (deck.reviewGroups.length) {
          // 复习往期是整组复习：必须能对上一个“已学完”的组，target 必须等于组总张数。
          const explicit = Math.max(0, Math.round(Number(item.conditionGroup) || 0));
          let group = explicit
            ? deck.reviewGroups.find((entry) => entry.number === explicit)
            : undefined;
          if (!group) {
            const byTotal = deck.reviewGroups.filter((entry) => entry.total === target);
            if (byTotal.length === 1) group = byTotal[0];
            else if (deck.reviewGroups.length === 1) group = deck.reviewGroups[0];
          }
          if (!group) {
            warnings.push(
              `「${title}」不成立：复习往期要按组写清楚第几组（${deck.reviewGroups
                .map((entry) => entry.label)
                .join('、')}），已移除。`,
            );
            continue;
          }
          if (group.learned < group.total) {
            warnings.push(
              `「${title}」不成立：${deck.name} ${group.label}还有 ${group.total - group.learned} 张没学完；先把新词学完，再整组复习，已移除。`,
            );
            continue;
          }
          if (target !== group.total) {
            warnings.push(
              `「${title}」不成立：${deck.name} ${group.label}一共 ${group.total} 张，复习往期是整组复习，AI 写的 ${target} 张不成立，已移除。`,
            );
            continue;
          }
          target = group.total;
          conditionGroup = group.number;
        } else {
          // 旧库或还没分组的已学卡：退回按整词表复习（老行为）。
          conditionGroup = 0;
          if (target > deck.reviewRoom) {
            warnings.push(
              `「${title}」不成立：${deck.name} 今天最多只能复习 ${deck.reviewRoom} 张，AI 写的 ${target} 超出了真实进度，已移除。`,
            );
            continue;
          }
          target = Math.max(1, target);
        }
      }
    }

    const basis = basisFor(conditionType, target, conditionDeck, stage, conditionGroup);
    items.push({
      title,
      notes,
      ...(goal ? { goalId } : {}),
      ...(stage ? { stageId: stage.id } : {}),
      conditionType,
      conditionTarget: target,
      ...(conditionDeck ? { conditionDeck } : {}),
      ...(conditionGroup > 0 ? { conditionGroup } : {}),
      ...(basis ? { basis } : {}),
    });
    if (items.length >= MAX_ITEMS) break;
  }
  return {
    draft: {
      date,
      brief: text(raw.brief, 300) || '今天先做这几件。',
      items,
      stages: proposed.stages,
      warnings,
      ...(capacity ? { capacity } : {}),
      ...(availableMinutes ? { availableMinutes } : {}),
      source: 'model',
    },
    dropped: Math.max(0, rawItems.length - items.length),
    warnings,
  };
}

/** 这条专注待办实际归属了多少分钟：先按计划项，再补“放进日程”任务的分钟。 */
export function attributedFocusMinutes(item: PlanItem, facts: PlanFacts): number {
  const byItem = facts.focusByPlanItem?.[item.id] ?? 0;
  const byTask = item.taskId ? (facts.focusByTaskId?.[item.taskId] ?? 0) : 0;
  return Math.max(0, Math.round((byItem + byTask) / 60));
}

export class PlanStore {
  private readonly memory: MemoryStore;
  private readonly client: MemoryClient;
  private readonly facts: PlanFactsProvider;

  constructor(memory: MemoryStore, client: MemoryClient, facts: PlanFactsProvider) {
    this.memory = memory;
    this.client = client;
    this.facts = facts;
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
      create table if not exists plan_stages(
        id text primary key,
        goal_id text not null,
        seq integer not null default 0,
        title text not null,
        focus text not null default '',
        start_date text not null,
        end_date text not null,
        status text not null default 'active',
        created_at text not null,
        updated_at text not null
      );
      create index if not exists plan_stages_goal on plan_stages(goal_id, start_date);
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
        stage_id text,
        title text not null,
        notes text not null default '',
        condition_type text not null,
        condition_target integer not null default 0,
        condition_deck text,
        condition_group integer,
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
    if (!columns.has('stage_id')) {
      this.memory.connection.exec('alter table plan_items add column stage_id text');
    }
    if (!columns.has('condition_deck')) {
      this.memory.connection.exec('alter table plan_items add column condition_deck text');
    }
    if (!columns.has('condition_group')) {
      this.memory.connection.exec('alter table plan_items add column condition_group integer');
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

  private stageRow(row: StageRow): PlanStage {
    return {
      id: row.id,
      goalId: row.goal_id,
      index: Math.max(0, Number(row.seq) || 0),
      title: row.title,
      focus: row.focus,
      startDate: row.start_date,
      endDate: row.end_date,
      status: STAGE_STATUSES.includes(row.status as PlanStageStatus)
        ? (row.status as PlanStageStatus)
        : 'active',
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
      ...(row.stage_id ? { stageId: row.stage_id } : {}),
      title: row.title,
      notes: row.notes,
      conditionType: type,
      conditionTarget: Math.max(0, Number(row.condition_target) || 0),
      ...(row.condition_deck ? { conditionDeck: row.condition_deck } : {}),
      ...(Number(row.condition_group) > 0
        ? { conditionGroup: Number(row.condition_group) }
        : {}),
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

  allStages(): PlanStage[] {
    const rows = this.memory.connection
      .prepare('select * from plan_stages order by start_date asc, seq asc, created_at asc')
      .all() as unknown as StageRow[];
    return rows.map((row) => this.stageRow(row));
  }

  stagesFor(goalId: string): PlanStage[] {
    return sortStages(this.allStages().filter((stage) => stage.goalId === goalId));
  }

  getStage(id: string): PlanStage | null {
    const row = this.memory.connection
      .prepare('select * from plan_stages where id = ?')
      .get(String(id ?? '')) as unknown as StageRow | undefined;
    return row ? this.stageRow(row) : null;
  }

  private assertNoOverlap(
    goalId: string,
    startDate: string,
    endDate: string,
    excludeId?: string,
  ): void {
    const conflict = this.stagesFor(goalId).find(
      (stage) =>
        stage.id !== excludeId && startDate <= stage.endDate && endDate >= stage.startDate,
    );
    if (conflict) {
      throw new Error(`阶段日期和「${conflict.title}」重叠了；一个目标同一时间只走一个阶段。`);
    }
  }

  private insertStage(
    input: {
      goalId: string;
      title: string;
      focus: string;
      startDate: string;
      endDate: string;
    },
    index?: number,
  ): PlanStage {
    const now = new Date().toISOString();
    const id = `s_${randomUUID()}`;
    const seq =
      index ?? (this.stagesFor(input.goalId).reduce((max, stage) => Math.max(max, stage.index), -1) + 1);
    this.memory.connection
      .prepare(
        `insert into plan_stages(id, goal_id, seq, title, focus, start_date, end_date, status, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      )
      .run(id, input.goalId, seq, input.title, input.focus, input.startDate, input.endDate, now, now);
    return this.getStage(id)!;
  }

  addStage(input: {
    goalId: string;
    title: string;
    focus?: string;
    startDate: string;
    endDate: string;
  }): PlanStage {
    const goal = this.getGoal(String(input?.goalId ?? ''));
    if (!goal) throw new Error('找不到这个长期目标。');
    if (this.stagesFor(goal.id).length >= MAX_STAGES_PER_GOAL) {
      throw new Error(`一个目标最多 ${MAX_STAGES_PER_GOAL} 个阶段。`);
    }
    const stage = {
      goalId: goal.id,
      title: text(input.title, 40),
      focus: text(input.focus, 200),
      startDate: text(input.startDate, 10),
      endDate: text(input.endDate, 10),
    };
    const error = stageError(stage);
    if (error) throw new Error(error);
    this.assertNoOverlap(stage.goalId, stage.startDate, stage.endDate);
    const created = this.insertStage(stage);
    this.ingestStage(created, goal, 'start');
    return created;
  }

  updateStage(input: {
    id: string;
    title?: string;
    focus?: string;
    startDate?: string;
    endDate?: string;
  }): PlanStage {
    const current = this.getStage(String(input?.id ?? ''));
    if (!current) throw new Error('找不到这个阶段。');
    const goal = this.getGoal(current.goalId);
    if (!goal) throw new Error('找不到这个阶段对应的目标。');
    const next = {
      title: input.title === undefined ? current.title : text(input.title, 40),
      focus: input.focus === undefined ? current.focus : text(input.focus, 200),
      startDate: input.startDate === undefined ? current.startDate : text(input.startDate, 10),
      endDate: input.endDate === undefined ? current.endDate : text(input.endDate, 10),
    };
    const error = stageError(next);
    if (error) throw new Error(error);
    this.assertNoOverlap(current.goalId, next.startDate, next.endDate, current.id);
    this.memory.connection
      .prepare(
        `update plan_stages set title = ?, focus = ?, start_date = ?, end_date = ?, updated_at = ?
         where id = ?`,
      )
      .run(next.title, next.focus, next.startDate, next.endDate, new Date().toISOString(), current.id);
    return this.getStage(current.id)!;
  }

  deleteStage(id: string): void {
    const stage = this.getStage(String(id ?? ''));
    if (!stage) throw new Error('找不到这个阶段。');
    this.memory.connection.prepare('delete from plan_stages where id = ?').run(stage.id);
  }

  setStageStatus(id: string, status: PlanStageStatus): PlanStage {
    if (!STAGE_STATUSES.includes(status)) throw new Error('阶段状态无效。');
    const stage = this.getStage(String(id ?? ''));
    if (!stage) throw new Error('找不到这个阶段。');
    const goal = this.getGoal(stage.goalId);
    this.memory.connection
      .prepare('update plan_stages set status = ?, updated_at = ? where id = ?')
      .run(status, new Date().toISOString(), stage.id);
    const next = this.getStage(stage.id)!;
    if (goal && status === 'done') this.ingestStage(next, goal, 'done');
    return next;
  }

  /** AI 直接分阶段：确认后一次性写入（不覆盖已有阶段）；返回实际写入的阶段。 */
  addStages(goalId: string, raw: unknown): PlanStage[] {
    const goal = this.getGoal(String(goalId ?? ''));
    if (!goal) throw new Error('找不到这个长期目标。');
    const existing = this.stagesFor(goal.id);
    if (existing.length >= MAX_STAGES_PER_GOAL) {
      throw new Error(`一个目标最多 ${MAX_STAGES_PER_GOAL} 个阶段。`);
    }
    const normalized = normalizeStageDrafts(raw, [goal], existing, planDateKey());
    if (!normalized.stages.length) {
      throw new Error(normalized.warnings[0] ?? '没有可保存的阶段。');
    }
    if (existing.length + normalized.stages.length > MAX_STAGES_PER_GOAL) {
      throw new Error(`一个目标最多 ${MAX_STAGES_PER_GOAL} 个阶段。`);
    }
    const created: PlanStage[] = [];
    this.memory.transaction(() => {
      for (const proposal of normalized.stages) {
        const stage = this.insertStage(
          {
            goalId: goal.id,
            title: proposal.title,
            focus: proposal.focus,
            startDate: proposal.startDate,
            endDate: proposal.endDate,
          },
          existing.length + created.length,
        );
        created.push(stage);
        this.ingestStage(stage, goal, 'start');
      }
    });
    return created;
  }

  private ingestStage(stage: PlanStage, goal: PlanGoal, phase: 'start' | 'done'): void {
    try {
      this.client.ingest({
        id: `plan.stage:${stage.id}:${phase}`,
        kind: 'plan.stage',
        occurredAt: new Date().toISOString(),
        payload: {
          goalId: goal.id,
          goalTitle: goal.title,
          title: stage.title,
          index: stage.index,
          startDate: stage.startDate,
          endDate: stage.endDate,
          phase,
          date: planDateKey(),
        },
      });
    } catch (error) {
      console.error('[plan] stage event failed:', error);
    }
  }

  /** 到期的阶段自动结束；只动 active 的，不删除。 */
  advanceStages(date: string): number {
    if (!isDateKey(date)) return 0;
    const expired = this.allStages().filter(
      (stage) => stage.status === 'active' && stage.endDate < date,
    );
    if (!expired.length) return 0;
    for (const stage of expired) {
      this.memory.connection
        .prepare("update plan_stages set status = 'done', updated_at = ? where id = ?")
        .run(new Date().toISOString(), stage.id);
      const goal = this.getGoal(stage.goalId);
      if (goal) this.ingestStage(stage, goal, 'done');
    }
    return expired.length;
  }

  currentStage(goalId: string, date = planDateKey()): PlanStage | null {
    return currentStageOf(this.stagesFor(goalId), date);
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

  /** 过去 N 天（不含今天）的完成/跳过/回池归档；只读，不移动也不删除。 */
  archive(date = planDateKey(), days = 7): PlanItem[] {
    if (!isDateKey(date)) return [];
    const since = shiftDateKey(date, -Math.max(1, Math.min(30, Math.round(days))));
    const rows = this.memory.connection
      .prepare(
        `select * from plan_items
         where date < ? and date >= ?
           and status in ('done', 'skipped', 'rolled')
         order by date desc, coalesce(completed_at, updated_at) desc, order_index asc
         limit 50`,
      )
      .all(date, since) as unknown as PlanItemRow[];
    return rows.map((row) => this.itemRow(row));
  }

  /**
   * 跨天历史：按日期范围只读查询（含未完成），最多 180 天 / 500 条。
   * 只读，不移动、不改状态；超过 180 天的数据仍在库，只是这个入口不一次全拉。
   */
  history(from: string, to: string): PlanItem[] {
    if (!isDateKey(from) || !isDateKey(to)) throw new Error('日期格式要是 YYYY-MM-DD。');
    if (from > to) throw new Error('开始日期不能晚于结束日期。');
    if (to > planDateKey()) throw new Error('只能查今天以前的记录。');
    const span = Math.round(
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000,
    );
    if (span > 180) throw new Error('一次最多查 180 天。');
    const rows = this.memory.connection
      .prepare(
        `select * from plan_items
         where date >= ? and date <= ?
         order by date desc, order_index asc
         limit 500`,
      )
      .all(from, to) as unknown as PlanItemRow[];
    return rows.map((row) => this.itemRow(row));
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
        conditionDeck: item.conditionDeck ?? '',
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

  /**
   * 自动条件判定。外语条件必须按条目绑定的词表核对；旧条目没绑词表才用跨词表总数。
   * 这样“复习 N5 30 张”不会因为切到雅思词表就被算进度。
   */
  evaluate(date: string, facts: PlanFacts): number {
    const plan = this.getPlan(date);
    if (!plan) return 0;
    const byDeck = new Map(facts.languages.map((entry) => [entry.deckId, entry]));
    const totalReviewed = facts.languages.reduce((sum, entry) => sum + entry.todayReviewed, 0);
    const totalNew = facts.languages.reduce((sum, entry) => sum + entry.todayNew, 0);
    let changed = 0;
    for (const item of plan.items) {
      if (item.status !== 'open') continue;
      if (item.conditionType === 'focus_minutes') {
        // 只看这条待办自己归属到的专注分钟，不再拿当天总专注分钟顶。
        if (attributedFocusMinutes(item, facts) >= item.conditionTarget) {
          if (this.completeRow(item, 'auto')) changed += 1;
        }
        continue;
      }
      if (item.conditionType === 'manual') continue;
      const deck = item.conditionDeck ? byDeck.get(item.conditionDeck) : undefined;
      let progress = 0;
      if (item.conditionType === 'language_reviews') {
        if (item.conditionGroup && deck) {
          progress =
            deck.reviewGroups.find((entry) => entry.number === item.conditionGroup)?.todayReviewed ?? 0;
        } else {
          progress = deck ? deck.todayReviewed : totalReviewed;
        }
      } else {
        progress = deck ? deck.todayNew : totalNew;
      }
      if (progress >= item.conditionTarget) {
        if (this.completeRow(item, 'auto')) changed += 1;
      }
    }
    return changed;
  }

  /** 服务端统计的“今天到底能做什么”；页面和模型都用这一份。 */
  capacity(date = planDateKey(), facts: PlanFacts = this.facts()): PlanCapacity {
    const since = shiftDateKey(date, -(RECENT_DAYS - 1));
    const row = this.memory.connection
      .prepare(
        `select count(*) as total,
                sum(case when status = 'done' then 1 else 0 end) as done,
                sum(case when status = 'rolled' then 1 else 0 end) as rolled
         from plan_items where date >= ? and date <= ?`,
      )
      .get(since, date) as { total?: number; done?: number; rolled?: number } | undefined;
    return {
      date,
      focusMinutes: Math.max(0, Math.round(facts.focusMinutes)),
      languageReviews: facts.languages.reduce((sum, entry) => sum + entry.todayReviewed, 0),
      languageNew: facts.languages.reduce((sum, entry) => sum + entry.todayNew, 0),
      languages: facts.languages,
      recent: {
        days: RECENT_DAYS,
        done: Math.max(0, Number(row?.done) || 0),
        total: Math.max(0, Number(row?.total) || 0),
        rolled: Math.max(0, Number(row?.rolled) || 0),
      },
      serverNow: new Date().toISOString(),
    };
  }

  private saveStages(draft: PlanDraft, goals: readonly PlanGoal[]): Map<string, string> {
    const mapping = new Map<string, string>();
    if (!draft.stages?.length) return mapping;
    const existing = this.allStages();
    // 只有“还有 active 阶段”的目标才拒绝新建议；全部结束的目标可以接着排下一批。
    // 已经确认过的 active 阶段不会被这里覆盖或删除。
    const hasActive = new Set(
      existing.filter((stage) => stage.status === 'active').map((stage) => stage.goalId),
    );
    for (const proposal of draft.stages) {
      if (hasActive.has(proposal.goalId)) continue;
      const goal = goals.find((entry) => entry.id === proposal.goalId);
      if (!goal) continue;
      const created = this.insertStage(
        {
          goalId: proposal.goalId,
          title: proposal.title,
          focus: proposal.focus,
          startDate: proposal.startDate,
          endDate: proposal.endDate,
        },
        this.stagesFor(proposal.goalId).length,
      );
      // 一个目标的第一条建议阶段就是这批任务所属的当前阶段；后续阶段一起保存。
      if (!mapping.has(`new:${proposal.goalId}`)) {
        mapping.set(`new:${proposal.goalId}`, created.id);
      }
      this.ingestStage(created, goal, 'start');
    }
    return mapping;
  }

  savePlan(draft: PlanDraft): PlanDay {
    const date = isDateKey(draft?.date) ? draft.date : planDateKey();
    if (!Array.isArray(draft.items) || !draft.items.length) {
      throw new Error('今天还没有可保存的待办。');
    }
    const goals = this.goals();
    const capacity = this.capacity(date);
    const normalized = normalizePlanDraft(
      { brief: draft.brief, items: draft.items, stages: draft.stages },
      goals,
      date,
      {
        stages: this.allStages(),
        capacity,
        availableMinutes: draft.availableMinutes,
      },
    );
    if (!normalized.draft.items.length) {
      throw new Error(
        normalized.warnings[0] ?? '按今天的真实数据，这份计划里没有能成立的待办。',
      );
    }
    if (normalized.dropped > 0) {
      // 生成后到确认之间数据变了：宁可拒绝，也不悄悄保存一份做不到的计划。
      throw new Error(
        `有 ${normalized.dropped} 条现在不成立了，没有保存：${normalized.warnings.join(' ')} 请重新生成或调整。`,
      );
    }
    const now = new Date().toISOString();
    // 今天已经完成的条目不再重排（模型偶尔会把做完的又给一遍，会出现“已完成 + 未完成”两条同名）。
    const doneTitles = new Set(
      (
        this.memory.connection
          .prepare("select title from plan_items where date = ? and status = 'done'")
          .all(date) as Array<{ title: string }>
      ).map((row) => row.title),
    );
    const freshItems = normalized.draft.items.filter((item) => !doneTitles.has(item.title));
    if (!freshItems.length) {
      throw new Error('这些待办今天已经完成过了，不用再排；可以直接做下一件。');
    }
    this.memory.transaction(() => {
      const stageMap = this.saveStages(normalized.draft, goals);
      // 重新安排只替换今天的“未完成”待办；已完成/跳过/回池的留在当天做归档，不删。
      this.memory.connection
        .prepare("delete from plan_items where date = ? and status = 'open'")
        .run(date);
      this.memory.connection
        .prepare(
          `insert into plan_days(date, brief, created_at, updated_at)
           values (?, ?, ?, ?)
           on conflict(date) do update set brief = excluded.brief, updated_at = excluded.updated_at`,
        )
        .run(date, normalized.draft.brief, now, now);
      freshItems.forEach((item, index) => {
        const stageId = item.stageId?.startsWith('new:')
          ? (stageMap.get(item.stageId) ?? null)
          : (item.stageId ?? null);
        this.memory.connection
          .prepare(
            `insert into plan_items(
              id, date, goal_id, stage_id, title, notes, condition_type, condition_target,
              condition_deck, condition_group, status, completion_source, completed_at, task_id,
              rollover_count, order_index, created_at, updated_at
            ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', null, null, null, 0, ?, ?, ?)`,
          )
          .run(
            `i_${randomUUID()}`,
            date,
            item.goalId ?? null,
            stageId,
            item.title,
            item.notes ?? '',
            item.conditionType,
            item.conditionTarget,
            item.conditionDeck ?? null,
            item.conditionGroup && item.conditionGroup > 0 ? item.conditionGroup : null,
            index,
            now,
            now,
          );
      });
      this.client.ingest({
        id: `plan.generated:${date}:${now}`,
        kind: 'plan.generated',
        occurredAt: now,
        payload: { date, brief: normalized.draft.brief, count: freshItems.length },
      });
    });
    return this.getPlan(date)!;
  }

  snapshot(date = planDateKey()): PlanToday {
    this.advanceStages(date);
    this.carryOver(date);
    const facts = this.facts();
    this.evaluate(date, facts);
    const plan = this.getPlan(date);
    const byItem: Record<string, number> = {};
    for (const item of plan?.items ?? []) {
      if (item.conditionType !== 'focus_minutes') continue;
      byItem[item.id] = attributedFocusMinutes(item, facts);
    }
    return {
      date,
      goals: this.goals(),
      stages: this.allStages(),
      plan,
      progress: {
        focusMinutes: Math.max(0, Math.round(facts.focusMinutes)),
        languageReviews: facts.languages.reduce((sum, entry) => sum + entry.todayReviewed, 0),
        languageNew: facts.languages.reduce((sum, entry) => sum + entry.todayNew, 0),
        byDeck: Object.fromEntries(
          facts.languages.map((entry) => [
            entry.deckId,
            { reviewed: entry.todayReviewed, newWords: entry.todayNew },
          ]),
        ),
        byItem,
      },
      capacity: this.capacity(date, facts),
      archive: this.archive(date),
      serverNow: new Date().toISOString(),
    };
  }

  /** 给聊天提示词用：目标 + 当前阶段 + 今天计划 + 外语真实容量。 */
  contextLines(date = planDateKey()): string[] {
    this.advanceStages(date);
    const goals = this.goals().filter((goal) => goal.status === 'active');
    const stages = this.allStages();
    const plan = this.getPlan(date);
    const capacity = this.capacity(date);
    if (!plan && !goals.length) return [];
    const lines: string[] = [];
    if (goals.length) {
      const goalLines = goals.map((goal) => {
        const stagesOfGoal = stages.filter((stage) => stage.goalId === goal.id);
        const stage = currentStageOf(stagesOfGoal, date);
        const stageText = stage
          ? `当前阶段 第${stagesOfGoal.findIndex((entry) => entry.id === stage.id) + 1}/${stagesOfGoal.length}「${stage.title}」：${stage.focus || '未写重点'}（到 ${stage.endDate}）`
          : stagesOfGoal.length
            ? '阶段性任务已结束，需要确认下一阶段'
            : '还没分阶段';
        return `- ${goal.title}｜${stageText}`;
      });
      lines.push(`长期目标：\n${goalLines.join('\n')}`);
    }
    if (plan) {
      const done = plan.items.filter((item) => item.status === 'done').length;
      lines.push(`今日计划 ${done}/${plan.items.length} 完成：${plan.items.map((item) => item.title).join('、')}`);
    } else {
      lines.push('今天还没有安排计划');
    }
    if (capacity.languages.length) {
      lines.push(
        `外语真实容量（按组）：${capacity.languages
          .map((deck) => {
            const groups = deck.reviewGroups.length
              ? deck.reviewGroups
                  .map((group) => `${group.label}共 ${group.total} 张（已学 ${group.learned}）`)
                  .join('、')
              : '没有可整组复习的组';
            return `${deck.name} 今天新词 ${deck.newRoom} 个（${deck.newGroupLabel}，共 ${deck.newGroupTotal} 张，还剩 ${deck.newGroupRemaining} 张没学）；复习可选：${groups}`;
          })
          .join('；')}；今天已复习 ${capacity.languageReviews} 张、学新词 ${capacity.languageNew} 个。`,
      );
      lines.push('安排外语任务时不能超过上面的真实容量；复习必须按整组写，不知道的数字不要编。');
    }
    return lines;
  }

  contextLine(date = planDateKey()): string {
    return this.contextLines(date).join('；');
  }

  summaryLines(date = planDateKey()): string[] {
    return this.contextLines(date);
  }
}
