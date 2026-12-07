import type {
  PlanCapacity,
  PlanDraft,
  PlanGenerateInput,
  PlanGoal,
  PlanStage,
  PlanStageDraft,
} from '../src/shared/types.ts';
import {
  currentStageOf,
  normalizePlanDraft,
  normalizeStageDrafts,
  planDateKey,
  shiftDateKey,
} from './plan-store.ts';

interface PlanAiContext {
  goals: readonly PlanGoal[];
  stages: readonly PlanStage[];
  capacity: PlanCapacity;
  calendarLines: string[];
  taskLines: string[];
  existing: string[];
  now?: Date;
}

interface PlanAiDeps {
  complete: (
    key: string,
    messages: Array<{ role: string; content: string }>,
    options: { maxTokens?: number; jsonMode?: boolean; temperature?: number; usageKind?: string },
  ) => Promise<string>;
  resolveKey: () => { key: string | null };
  isDemoMode: () => boolean;
  budgetBlocked: () => boolean;
}

function parseJsonLoose(raw: string): unknown {
  const cleaned = raw
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

const DAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

function clockText(now: Date): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function timeHint(now: Date): string {
  const hour = now.getHours();
  if (hour < 5) return '现在是凌晨，只安排睡前/极小的事，不要排一整天的大任务。';
  if (hour < 9) return '现在是清晨，可以安排今天的主要任务。';
  if (hour < 12) return '现在是上午，安排今天主要任务时留出吃饭/课程时间。';
  if (hour < 18) return '现在是下午，剩下的时间有限，按真实可用时间排。';
  if (hour < 22) return '现在是晚上，不要安排需要大段连续时间的任务。';
  return '现在已经是深夜，只安排 30 分钟内能收尾的事或睡前准备，不要承诺熬夜完成任务。';
}

function capacityLines(capacity: PlanCapacity): string[] {
  if (!capacity.languages.length) return ['- 没有在学的词汇表。'];
  return capacity.languages.map((deck) => {
    const lang = deck.language === 'ja' ? '日语' : '英语';
    const groups = deck.reviewGroups.length
      ? deck.reviewGroups
          .map(
            (group) =>
              `${group.label}（共 ${group.total} 张，已学 ${group.learned}，到期 ${group.due}，今天已复习 ${group.todayReviewed}）`,
          )
          .join('、')
      : '没有可整组复习的组';
    return `- ${deck.name}（id=${deck.deckId}，${lang}）：今天这组新词 ${deck.newRoom} 个（${deck.newGroupLabel}，共 ${deck.newGroupTotal} 张，还剩 ${deck.newGroupRemaining} 张没学；一组不拆，要背就背整组）；复习整组可选：${groups}；今天已复习 ${deck.todayReviewed} 张、已学新词 ${deck.todayNew} 个。`;
  });
}

function goalLines(goals: readonly PlanGoal[], stages: readonly PlanStage[], date: string): string[] {
  return goals.map((goal) => {
    const stagesOfGoal = stages.filter((stage) => stage.goalId === goal.id);
    const stage = currentStageOf(stagesOfGoal, date);
    if (stage) {
      const index = stagesOfGoal.findIndex((entry) => entry.id === stage.id) + 1;
      return `- 目标「${goal.title}」id=${goal.id}｜期限 ${goal.horizon}｜当前阶段 第${index}/${stagesOfGoal.length}「${stage.title}」（${stage.startDate}–${stage.endDate}）：${stage.focus || '没写重点'}`;
    }
    const upcoming = stagesOfGoal
      .filter((entry) => entry.status === 'active' && entry.startDate > date)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
    if (upcoming) {
      return `- 目标「${goal.title}」id=${goal.id}｜期限 ${goal.horizon}｜下一阶段「${upcoming.title}」${upcoming.startDate} 才开始：今天不要给它排任务。`;
    }
    if (stagesOfGoal.length) {
      return `- 目标「${goal.title}」id=${goal.id}｜期限 ${goal.horizon}｜阶段都已结束：请在 stages 里给 2–4 个新阶段（从今天开始），今天只做第一个阶段的事。`;
    }
    return `- 目标「${goal.title}」id=${goal.id}｜期限 ${goal.horizon}｜还没分阶段：请在 stages 里给 2–4 个阶段建议，今天只做第一个阶段的事。`;
  });
}

/** 从标题里读用户会看到的数量；条件必须能对上，否则就是空话。 */
function titleQuantity(title: string): { value: number; unit: '分钟' | '张' | '个' } | null {
  const match = title.match(/(\d{1,3})\s*(分钟|张|个词|个|分)/);
  if (!match?.[1]) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = match[2] === '分钟' || match[2] === '分' ? '分钟' : match[2] === '张' ? '张' : '个';
  return { value, unit };
}

/**
 * 给单个长期目标“直接分阶段”：只返回草稿，用户确认后才写库。
 * 与每日计划共用 Key/演示/预算门槛；没有 Key 或预算不足直接报错，不伪造阶段。
 */
export async function generateStageDraft(
  goal: PlanGoal,
  existing: readonly PlanStage[],
  deps: PlanAiDeps,
): Promise<PlanStageDraft> {
  const { key } = deps.resolveKey();
  if (!key) throw new Error('没有配置 API Key，AI 不能拆分阶段；到设置 → 模型填 Key。');
  if (deps.isDemoMode()) throw new Error('演示模式不能拆分阶段；先关掉演示模式。');
  if (deps.budgetBlocked()) throw new Error('今天的模型预算用完了，暂时不能拆分阶段。');
  const date = planDateKey();
  // 已有阶段都结束时，新一批只能接在最后一个结束日之后；结束日还在未来也不是从今天开始。
  const lastEnd = existing
    .map((stage) => stage.endDate)
    .sort()
    .at(-1);
  const floor = lastEnd && lastEnd >= date ? shiftDateKey(lastEnd, 1) : date;
  const existingText = existing.length
    ? existing
        .map(
          (stage) =>
            `- ${stage.title}（${stage.startDate}–${stage.endDate}，${stage.status === 'done' ? '已完成' : '进行中'}）：${stage.focus || '没写重点'}`,
        )
        .join('\n')
    : '（还没有阶段）';
  const messages = [
    {
      role: 'system',
      content: [
        '你是用户的长期目标拆分助手。把一个长期目标拆成 2–4 个阶段，只输出 JSON。',
        '规则：',
        '- 每个阶段有 title（2–40 字）、focus（一句话说明这一阶段重点）、startDate/endDate（YYYY-MM-DD）。',
        `- ${existing.length ? `已有阶段到 ${lastEnd} 结束，新阶段从 ${floor} 开始` : `从今天（${date}）开始`}；阶段日期不重叠；最后一个阶段不超过今天 + 365 天。`,
        '- 第一阶段是 2–4 周内能完成的最小一步；不要写每天做什么，不要写空话。',
        '- 已有阶段不要覆盖，只能接在最后一个阶段结束日之后。',
        '- 只输出：{"stages":[{"goalId":"目标 id","title":"...","focus":"...","startDate":"YYYY-MM-DD","endDate":"YYYY-MM-DD"}]}',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `今天：${date}`,
        `新阶段最早开始日：${floor}`,
        `目标：${goal.title}`,
        goal.why ? `为什么/标准：${goal.why}` : '',
        `期限：${goal.horizon}`,
        `目标 id：${goal.id}`,
        `已有阶段：\n${existingText}`,
      ]
        .filter(Boolean)
        .join('\n'),
    },
  ];
  const raw = await deps.complete(key, messages, {
    maxTokens: 900,
    jsonMode: true,
    temperature: 0.5,
    usageKind: 'plan-stages',
  });
  const parsed = parseJsonLoose(raw) as { stages?: unknown } | null;
  if (!parsed) {
    console.error('[plan] stage model returned non-JSON:', raw.slice(0, 1200));
    throw new Error('模型返回的阶段格式不对，请再试一次。');
  }
  const normalized = normalizeStageDrafts(parsed.stages, [goal], existing, floor);
  if (normalized.stages.length < 2) {
    throw new Error(
      normalized.warnings[0] ?? 'AI 没给出至少 2 个阶段，请再试一次；也可以手动加。',
    );
  }
  return { goalId: goal.id, stages: normalized.stages, warnings: normalized.warnings };
}

/**
 * 每日计划生成：只输出草稿，不写库；用户确认后由 /api/plan/confirm 落库。
 * 服务端会拿真实容量再校验一遍，模型写超了直接剔除并告诉用户原因。
 */
export async function generatePlanDraft(
  input: PlanGenerateInput,
  context: PlanAiContext,
  deps: PlanAiDeps,
): Promise<PlanDraft> {
  const { key } = deps.resolveKey();
  if (!key) throw new Error('没有配置 API Key，AI 不能生成计划；到设置 → 模型填 Key。');
  if (deps.isDemoMode()) throw new Error('演示模式不能生成计划；先关掉演示模式。');
  if (deps.budgetBlocked()) throw new Error('今天的模型预算用完了，暂时不能生成计划。');
  if (!context.goals.length) throw new Error('先建一个长期目标，AI 才能按目标安排今天。');
  const active = context.goals.filter((goal) => goal.status === 'active');
  if (!active.length) throw new Error('没有进行中的长期目标；先启用或新建一个。');

  const now = context.now ?? new Date();
  const date = planDateKey(now);
  const capacity = context.capacity;
  const stageIds = new Set(context.stages.map((stage) => stage.id));
  const availableMinutes =
    Number.isFinite(Number(input.availableMinutes)) && Number(input.availableMinutes) > 0
      ? Math.round(Number(input.availableMinutes))
      : null;

  const system = [
    '你是用户的本地生活计划助手。根据【服务端统计的真实数据】安排 3–5 件今天能做完的具体待办，并按长期目标的当前阶段推进。',
    '硬规则（做不到就不要写，服务端会按真实容量删掉）：',
    '- 只能用下面给出的真实数字。数字是 0 的类别，今天不要安排；绝对不要编词卡数、到期数、可用时长。',
    '- 每件待办要具体、可核对；标题里的数量必须和 conditionTarget 一致。',
    '- 完成条件四选一：focus_minutes（专注分钟，5–240）、language_reviews（复习往期整组，必须带 conditionDeck + conditionGroup）、language_new（学新词，必须带 conditionDeck）、manual（手动勾选，conditionTarget=0）。',
    '- 标题或备注里带时长的待办，一律用 focus_minutes，conditionTarget 等于该时长；manual 只用于没有时长的动作（例如“记录入睡时间”“整理书桌”）。',
    '- language_new：conditionTarget = 今天这组的整组新词数（= newRoom，不能只背组里的一部分），conditionGroup = 组号，标题写“背<第X组>（N 个）”。一组不能拆；今天要背两组/三组就分成两条/三条整组任务。',
    '- language_reviews：只选 learned=total 的“已学完”整组；conditionGroup = 组号，conditionTarget = 该组总张数，标题写“复习<第X组>（N 张）”。复习往期是整组复习，不能写“复习 5 张”这种组内部分；没学完的组不要选。',
    '- focus_minutes ≤ 今天可用分钟（没给就 ≤ 60，除非用户明确说时间充裕）。',
    '- 词表没有可整组复习的组时，不要安排复习；优先用今天分到的新词。',
    '- 如果按今天分到的新词数，目标在期限内明显完不成（例如还有 663 个词、每天只有 2 个），在 brief 里直说，并建议用户到外语房间调高该词表权重或每日新词；不要用“今天多学点”糊弄。',
    '- 有当前阶段的目标，今天的任务必须服务当前阶段重点；阶段重点里没有的事不要安排。',
    '- 每条任务只能属于当前阶段：后面阶段才做的事（例如阶段 3 才写两百词摘要）不要提前塞进今天；最多写成“为下一步做准备”的小步骤。',
    '- 还没分阶段的目标，在 stages 里给 2–4 个阶段建议（从今天开始、日期不重叠、每个阶段一句重点）；今天只做第一个阶段的事。',
    '- 今天已有日程/待办要避开或合并，不要重复。',
    '- 不确定的事不要编，改用 manual 并写清怎么算完成。',
    '- 只输出 JSON：{"brief":"一句话说明今天怎么安排","items":[{"title":"...","notes":"可选","goalId":"目标 id","stageId":"当前阶段 id 或 new:<goalId>","conditionType":"focus_minutes|language_reviews|language_new|manual","conditionTarget":30,"conditionDeck":"词表 id，非外语条件省略","conditionGroup":2}],"stages":[{"goalId":"...","title":"...","focus":"...","startDate":"YYYY-MM-DD","endDate":"YYYY-MM-DD"}]}',
    `- stageId 只能用当前阶段 id 或 new:<goalId>；当前阶段 id 列表：${[...stageIds].join('、') || '（没有）'}`,
  ].join('\n');

  const user = [
    `现在：${date} ${clockText(now)}（周${DAY_NAMES[now.getDay()]}）`,
    timeHint(now),
    `今天可用：${availableMinutes ? `${availableMinutes} 分钟（用户说）` : '用户没说；请保守估计，默认 ≤ 60 分钟专注'}。`,
    `今天已专注：${capacity.focusMinutes} 分钟。`,
    '在学词表（真实容量，conditionDeck 只能从这里选）：',
    ...capacityLines(capacity),
    `过去 ${capacity.recent.days} 天计划：完成 ${capacity.recent.done}/${capacity.recent.total} 条，顺延 ${capacity.recent.rolled} 次。`,
    '长期目标（含当前阶段）：',
    ...goalLines(active, context.stages, date),
    context.calendarLines.length
      ? `今天的日程：\n${context.calendarLines.join('\n')}`
      : '今天没有日程。',
    context.taskLines.length ? `今天的待办：\n${context.taskLines.join('\n')}` : '',
    context.existing.length ? `已有计划：${context.existing.join('、')}` : '',
    input.note ? `用户补充：${input.note}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const raw = await deps.complete(key, [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ], {
    // 阶段建议 + 3–5 条任务的中文 JSON 可能超过 1100 tokens；给足余量，避免截断成非法 JSON。
    maxTokens: 2000,
    jsonMode: true,
    temperature: 0.4,
    usageKind: 'plan',
  });
  const parsed = parseJsonLoose(raw);
  if (!parsed) {
    // 只记前 1200 字用于定位格式问题；不包含 Key。正常 JSON 解析失败时运维要看原文。
    console.error('[plan] model returned non-JSON:', raw.slice(0, 1200));
    throw new Error('模型返回的计划格式不对，请再试一次。');
  }
  const normalized = normalizePlanDraft(parsed, active, date, {
    stages: context.stages,
    capacity,
    availableMinutes: availableMinutes ?? undefined,
  });
  const items = normalized.draft.items;

  // 标题写“30 张”但条件只有 5 张，照样是空话：按真实容量要么补齐，要么整条删。
  const kept = items.filter((item) => {
    if (
      item.conditionType !== 'language_reviews' &&
      item.conditionType !== 'language_new' &&
      item.conditionType !== 'focus_minutes'
    ) {
      return true;
    }
    const quantity = titleQuantity(item.title);
    if (!quantity) return true;
    const expected =
      item.conditionType === 'focus_minutes'
        ? '分钟'
        : item.conditionType === 'language_reviews'
          ? '张'
          : '个';
    if (quantity.unit !== expected) return true;
    if (quantity.value === item.conditionTarget) return true;
    if (quantity.value < item.conditionTarget) {
      normalized.warnings.push(
        `「${item.title}」不成立：标题写的 ${quantity.value} ${quantity.unit}少于条件要求的 ${item.conditionTarget}，对不上，已移除。`,
      );
      normalized.dropped += 1;
      return false;
    }
    // 标题比条件写得多：新词可以按真实容量补齐；复习是整组，不能补成超过组张数。
    if (item.conditionType === 'language_new' && item.conditionDeck) {
      const deck = capacity.languages.find((entry) => entry.deckId === item.conditionDeck);
      if (deck && quantity.value <= deck.newRoom) {
        item.conditionTarget = quantity.value;
        return true;
      }
    }
    normalized.warnings.push(
      `「${item.title}」不成立：标题写的 ${quantity.value} ${quantity.unit}超过今天真实容量，已移除。`,
    );
    normalized.dropped += 1;
    return false;
  });
  normalized.draft.items = kept;
  normalized.draft.warnings = normalized.warnings;
  if (!kept.length) {
    const reason = normalized.warnings[0] ?? '模型没有给出能按真实数据核对的待办。';
    throw new Error(`${reason} 请再生成一次。`);
  }
  normalized.draft.brief =
    normalized.draft.brief || '今天按真实进度先做这几件。';
  return normalized.draft;
}
