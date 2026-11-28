import type { PlanDraft, PlanGenerateInput, PlanGoal } from '../src/shared/types.ts';
import { normalizePlanDraft, planDateKey } from './plan-store.ts';

interface PlanAiContext {
  goals: readonly PlanGoal[];
  calendarLines: string[];
  taskLines: string[];
  focusMinutes: number;
  languageReviews: number;
  existing: string[];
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

/**
 * 每日计划生成：只输出草稿，不写库；用户确认后由 /api/plan/confirm 落库。
 * 没有真实 Key / 演示模式 / 预算用完时直接报错，不伪造计划。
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

  const goalsText = active
    .map((goal) => `- ${goal.title}${goal.why ? `（${goal.why}）` : ''}｜期限：${goal.horizon}`)
    .join('\n');
  const messages = [
    {
      role: 'system',
      content: [
        '你是用户的本地生活计划助手。根据长期目标、今天的日程/待办和可用时间，安排 3–5 件今天能做完的具体待办。',
        '规则：',
        '- 每件待办必须具体、可执行，能和某个长期目标对上；不要空泛（“学习”不行，“背 20 个雅思词”可以）。',
        '- 每件只能设一个完成条件，从三种里选：focus_minutes（专注分钟，5–240）、language_reviews（外语复习张数，1–100）、manual（手动勾选，target=0）。',
        '- 优先把时间留给长期目标；今天已有日程/待办要避开或合并，不要重复。',
        '- 不知道的信息不要编；用户写的情况/可用时间要遵守。',
        '- 只输出 JSON：{"brief":"一句话说明今天怎么安排","items":[{"title":"...","notes":"可选","goalId":"目标 id","conditionType":"focus_minutes|language_reviews|manual","conditionTarget":30}]}',
        `- goalId 必须从下面列表里选：\n${active.map((goal) => `${goal.id} = ${goal.title}`).join('\n')}`,
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `日期：${planDateKey()}`,
        `长期目标：\n${goalsText}`,
        context.calendarLines.length ? `今天的日程：\n${context.calendarLines.join('\n')}` : '今天没有日程。',
        context.taskLines.length ? `今天的待办：\n${context.taskLines.join('\n')}` : '',
        `今天已经专注 ${context.focusMinutes} 分钟，外语复习 ${context.languageReviews} 张。`,
        context.existing.length ? `已有计划：${context.existing.join('、')}` : '',
        input.note ? `用户补充：${input.note}` : '',
        input.availableMinutes ? `今天大约可用 ${input.availableMinutes} 分钟。` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    },
  ];
  const raw = await deps.complete(key, messages, {
    maxTokens: 900,
    jsonMode: true,
    temperature: 0.4,
    usageKind: 'plan',
  });
  const parsed = parseJsonLoose(raw);
  if (!parsed) throw new Error('模型返回的计划格式不对，请再试一次。');
  const normalized = normalizePlanDraft(parsed, active, planDateKey()).draft;
  if (!normalized.items.length) throw new Error('模型没有给出可用的待办，请再试一次。');
  return normalized;
}
