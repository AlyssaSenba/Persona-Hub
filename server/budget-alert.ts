import { budgetState } from './usage.ts';

/** 本地日界（不是 UTC），和 usage_log/预算的“今天”保持一致。 */
export function localDayKey(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface BudgetWarning {
  day: string;
  percent: number;
  message: string;
}

/**
 * 80% 预算提醒的文案与日期。是否已经提醒过由调用方持久化判断，
 * 这样应用重启后同一天不会再发第二条。
 */
export function buildBudgetWarning(
  costCny: number,
  budgetCny: number,
  now = new Date(),
): BudgetWarning | null {
  const budget = Number.isFinite(budgetCny) && budgetCny > 0 ? budgetCny : 0;
  if (budget <= 0) return null;
  const cost = Number.isFinite(costCny) && costCny > 0 ? costCny : 0;
  const state = budgetState(cost, budget);
  if (!state.warn) return null;
  return {
    day: localDayKey(now),
    percent: state.percent,
    message: `今天的模型预算已用 ${Math.round(state.percent)}%（¥${cost.toFixed(2)} / ¥${budget.toFixed(2)}）。还能继续用，接近上限时会停止模型调用。`,
  };
}
