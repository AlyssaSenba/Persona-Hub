import type { UsageTotals } from '../src/shared/types.ts';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheHitTokens: number;
  cacheMissTokens: number;
}

/**
 * DeepSeek Flash 官方价（元/百万 tokens）：
 * 缓存命中 0.02（空闲）/0.04（高峰）；未命中 1/2；输出 4/8。
 * 高峰为北京时间周一至周五 9:00–12:00、14:00–18:00（不含法定节假日）。
 * 这里按本机本地时间估算；法定节假日可能差一档，界面上会标“估算”。
 */
const PRICES = {
  hitIdle: 0.02,
  hitPeak: 0.04,
  missIdle: 1,
  missPeak: 2,
  outputIdle: 4,
  outputPeak: 8,
} as const;

export function isPeak(now = new Date()): boolean {
  const weekday = now.getDay();
  if (weekday === 0 || weekday === 6) return false;
  const hour = now.getHours() + now.getMinutes() / 60;
  return (hour >= 9 && hour < 12) || (hour >= 14 && hour < 18);
}

export interface BudgetState {
  /** 今日费用占预算的百分比；预算为 0 时为 0。 */
  percent: number;
  /** 是否到 80%，应该发一次提醒。 */
  warn: boolean;
  /** 是否到 100%，应该停止模型调用。 */
  blocked: boolean;
  remaining: number;
}

/** 预算是“本地日界内的估算费用”规则，抽出来方便测试 80%/100% 边界。 */
export function budgetState(costCny: number, budgetCny: number): BudgetState {
  const cost = Number.isFinite(costCny) && costCny > 0 ? costCny : 0;
  const budget = Number.isFinite(budgetCny) && budgetCny > 0 ? budgetCny : 0;
  if (budget <= 0) {
    return { percent: 0, warn: false, blocked: false, remaining: 0 };
  }
  const ratio = cost / budget;
  return {
    percent: ratio * 100,
    warn: ratio >= 0.8,
    blocked: ratio >= 1,
    remaining: Math.max(0, budget - cost),
  };
}

export function priceFor(now = new Date()): {
  hit: number;
  miss: number;
  output: number;
} {
  const peak = isPeak(now);
  return {
    hit: peak ? PRICES.hitPeak : PRICES.hitIdle,
    miss: peak ? PRICES.missPeak : PRICES.missIdle,
    output: peak ? PRICES.outputPeak : PRICES.outputIdle,
  };
}

export function costOf(usage: TokenUsage, now = new Date()): number {
  const price = priceFor(now);
  return (
    (usage.cacheHitTokens * price.hit +
      usage.cacheMissTokens * price.miss +
      usage.outputTokens * price.output) /
    1_000_000
  );
}

const count = (value: unknown, fallback = 0): number => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : fallback;
};

export function normalizeUsage(raw: unknown): TokenUsage | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const input = count(value.prompt_tokens, count(value.input_tokens));
  const output = count(value.completion_tokens, count(value.output_tokens));
  if (!input && !output) return null;
  const hit = count(value.prompt_cache_hit_tokens, count(value.cache_hit_tokens));
  const declaredMiss = count(
    value.prompt_cache_miss_tokens,
    count(value.cache_miss_tokens),
  );
  return {
    inputTokens: input,
    outputTokens: output,
    cacheHitTokens: Math.min(hit, input),
    cacheMissTokens: declaredMiss || Math.max(0, input - hit),
  };
}

/**
 * 流式接口没有 usage 时的兜底估算。DeepSeek 的中文 token 约为 0.7–1 字/token，
 * 这里取 0.75 并至少算 1；只用于预算“别超太多”，不是账单精确值。
 */
export function estimateUsage(
  messages: Array<{ content: string }>,
  output: string,
): TokenUsage {
  const countText = (text: string): number => Math.max(1, Math.ceil([...text].length * 0.75));
  const input = messages.reduce((sum, message) => sum + countText(message.content), 0);
  return {
    inputTokens: input,
    outputTokens: countText(output),
    cacheHitTokens: 0,
    cacheMissTokens: input,
  };
}

export function emptyTotals(): UsageTotals {
  return {
    calls: 0,
    estimatedCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheHitTokens: 0,
    cacheMissTokens: 0,
    costCny: 0,
  };
}
