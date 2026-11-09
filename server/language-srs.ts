import type { LanguageCardState, LanguageRating } from '../src/shared/types.ts';

/**
 * FSRS-5（默认参数）+ 固定的“忘记 → 10 分钟后”学习步。
 * 只做单卡调度，不依赖存储；调用方负责把结果写回卡片。
 * 参数来自 FSRS-5 公开默认值；首版不训练个性化参数。
 */
const W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
  1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
];
const DECAY = -0.5;
const FACTOR = 19 / 81;
const MIN_STABILITY = 0.1;
const MAX_INTERVAL_DAYS = 36500;
/** 目标保持率：到期间隔按“还能记住 90%”算。 */
const REQUEST_RETENTION = 0.9;
/** “忘记”的学习步：10 分钟后再出现。 */
export const AGAIN_MINUTES = 10;

export interface SrsState {
  state: LanguageCardState;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  dueAt: string;
  lastReviewAt: string | null;
}

export interface SrsResult extends SrsState {
  /** 本次排到的间隔（天）；“忘记”是 10/1440。 */
  scheduledDays: number;
  /** 距上次复习的天数；新卡为 0。 */
  elapsedDays: number;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function initStability(rating: LanguageRating): number {
  return Math.max(W[rating - 1], MIN_STABILITY);
}

function initDifficulty(rating: number): number {
  return clamp(W[4] - Math.exp(W[5] * (rating - 1)) + 1, 1, 10);
}

/** 可提取性：t 天后还记得的概率。 */
export function retrievability(elapsedDays: number, stability: number): number {
  const safe = Math.max(stability, MIN_STABILITY);
  return Math.pow(1 + (FACTOR * Math.max(0, elapsedDays)) / safe, DECAY);
}

function nextInterval(stability: number): number {
  const days = (stability / FACTOR) * (Math.pow(REQUEST_RETENTION, 1 / DECAY) - 1);
  return clamp(Math.round(days), 1, MAX_INTERVAL_DAYS);
}

function nextDifficulty(difficulty: number, rating: LanguageRating): number {
  const delta = difficulty - W[6] * (rating - 3);
  const mean = W[7] * initDifficulty(4) + (1 - W[7]) * delta;
  return clamp(mean, 1, 10);
}

function nextRecallStability(
  difficulty: number,
  stability: number,
  retrievabilityValue: number,
  rating: LanguageRating,
): number {
  const hardPenalty = rating === 2 ? W[15] : 1;
  // 界面只有三档：1 忘记 / 2 模糊 / 3 正确，对应 FSRS 的 Again / Hard / Good。
  // 3 是 Good，不能乘 W[16]（Easy bonus），否则“正确”会被当成“简单”，
  // 间隔系统性偏长（原实现就是这里多乘了一次）。
  const value =
    stability *
    (1 +
      Math.exp(W[8]) *
        (11 - difficulty) *
        Math.pow(stability, -W[9]) *
        (Math.exp(W[10] * (1 - retrievabilityValue)) - 1) *
        hardPenalty);
  return clamp(value, MIN_STABILITY, MAX_INTERVAL_DAYS);
}

function nextForgetStability(
  difficulty: number,
  stability: number,
  retrievabilityValue: number,
): number {
  const value =
    W[11] *
    Math.pow(difficulty, -W[12]) *
    (Math.pow(stability + 1, W[13]) - 1) *
    Math.exp(W[14] * (1 - retrievabilityValue));
  return clamp(value, MIN_STABILITY, MAX_INTERVAL_DAYS);
}

function minutesLater(now: Date, minutes: number): string {
  return new Date(now.getTime() + minutes * 60_000).toISOString();
}

function daysLater(now: Date, days: number): string {
  return new Date(now.getTime() + days * 86_400_000).toISOString();
}

/**
 * 记一次复习。`now` 由服务端传入，前端传不了时间，避免改系统时间刷分。
 */
export function scheduleReview(
  current: SrsState,
  rating: LanguageRating,
  now: Date = new Date(),
): SrsResult {
  const last = current.lastReviewAt ? Date.parse(current.lastReviewAt) : Number.NaN;
  const elapsedDays = Number.isFinite(last)
    ? Math.max(0, (now.getTime() - last) / 86_400_000)
    : 0;
  const isNew = current.state === 'new' || current.reps === 0;

  let stability = isNew ? initStability(rating) : current.stability;
  let difficulty = isNew ? initDifficulty(rating) : current.difficulty;
  let state: LanguageCardState = isNew ? 'new' : current.state;
  let lapses = current.lapses;
  let dueAt: string;
  let scheduledDays: number;

  if (isNew) {
    if (rating === 1) {
      state = 'learning';
      dueAt = minutesLater(now, AGAIN_MINUTES);
      scheduledDays = AGAIN_MINUTES / 1440;
    } else {
      state = 'review';
      scheduledDays = nextInterval(stability);
      dueAt = daysLater(now, scheduledDays);
    }
  } else {
    const recall = retrievability(elapsedDays, current.stability);
    if (rating === 1) {
      stability = nextForgetStability(current.difficulty, current.stability, recall);
      difficulty = nextDifficulty(current.difficulty, rating);
      state = 'relearning';
      lapses += 1;
      scheduledDays = AGAIN_MINUTES / 1440;
      dueAt = minutesLater(now, AGAIN_MINUTES);
    } else {
      stability = nextRecallStability(current.difficulty, current.stability, recall, rating);
      difficulty = nextDifficulty(current.difficulty, rating);
      state = 'review';
      scheduledDays = nextInterval(stability);
      dueAt = daysLater(now, scheduledDays);
    }
  }

  return {
    state,
    stability: clamp(stability, MIN_STABILITY, MAX_INTERVAL_DAYS),
    difficulty: clamp(difficulty, 1, 10),
    reps: current.reps + 1,
    lapses,
    dueAt,
    lastReviewAt: now.toISOString(),
    scheduledDays,
    elapsedDays,
  };
}
