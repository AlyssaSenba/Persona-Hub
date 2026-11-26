import type { LanguageCardState, LanguageRating } from '../src/shared/types.ts';

/**
 * FSRS-6（2025 默认参数）+ 固定的“忘记 → 10 分钟后”学习步。
 * 只做单卡调度，不依赖存储；调用方负责把结果写回卡片。
 *
 * 与 FSRS-5 的差异（对应 2.166）：
 * - 遗忘曲线改为可优化形状：DECAY = -W[20]，FACTOR 由 0.9 反推；
 * - 同日复习（elapsed < 1 天）用 short-term stability 公式，不再走长期公式；
 * - 难度更新加 linear damping，忘记后的稳定性取“长期公式 / 短期上限”较小值。
 * 参数来自 FSRS-6 公开默认值；仍不训练个性化参数。
 */
const W = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796,
  1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542,
];
const DECAY = -W[20];
const FACTOR = Math.pow(0.9, 1 / DECAY) - 1;
const MIN_STABILITY = 0.001;
const MAX_INTERVAL_DAYS = 36500;
/** 目标保持率：到期间隔按“还能记住 90%”算。 */
const REQUEST_RETENTION = 0.9;
/** “忘记/还不熟”的学习步：10 分钟后再出现。 */
export const AGAIN_MINUTES = 10;
/** 新词/学习卡点“记住了”后的第一次复习间隔（Anki 默认毕业间隔）。 */
export const GRADUATING_INTERVAL_DAYS = 1;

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
  const delta = -(W[6] * (rating - 3));
  const damped = ((10 - difficulty) * delta) / 9;
  const mean = W[7] * initDifficulty(4) + (1 - W[7]) * (difficulty + damped);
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
  // 3 是 Good，不能乘 W[16]（Easy bonus），否则“正确”会被当成“简单”。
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
  const longTerm =
    W[11] *
    Math.pow(difficulty, -W[12]) *
    (Math.pow(stability + 1, W[13]) - 1) *
    Math.exp(W[14] * (1 - retrievabilityValue));
  const shortTermCap = stability / Math.exp(W[17] * W[18]);
  return clamp(Math.min(longTerm, shortTermCap), MIN_STABILITY, MAX_INTERVAL_DAYS);
}

/** FSRS-6 同日复习的短期稳定性；Good/Easy 不允许把 S 变小。 */
function shortTermStability(stability: number, rating: LanguageRating): number {
  let increase = Math.exp(W[17] * (rating - 3 + W[18])) * Math.pow(stability, -W[19]);
  if (rating >= 3) increase = Math.max(increase, 1);
  return clamp(stability * increase, MIN_STABILITY, MAX_INTERVAL_DAYS);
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
  const isLearning = current.state === 'learning' && !isNew;

  let stability = isNew ? initStability(rating) : current.stability;
  let difficulty = isNew ? initDifficulty(rating) : current.difficulty;
  let state: LanguageCardState = isNew ? 'new' : current.state;
  let lapses = current.lapses;
  let dueAt: string;
  let scheduledDays: number;

  if (isNew) {
    // 新词是“学习步”，不是复习：只有“还不熟 / 记住了”两种结果。
    if (rating === 1) {
      state = 'learning';
      dueAt = minutesLater(now, AGAIN_MINUTES);
      scheduledDays = AGAIN_MINUTES / 1440;
    } else {
      state = 'review';
      stability = initStability(rating);
      difficulty = initDifficulty(rating);
      scheduledDays = GRADUATING_INTERVAL_DAYS;
      dueAt = daysLater(now, scheduledDays);
    }
  } else if (isLearning) {
    // 学习步里的卡：不累计 lapse；再点“还不熟”仍留在 learning，点“记住了”才毕业。
    const baseStability = Math.max(current.stability, MIN_STABILITY);
    const baseDifficulty = current.difficulty || initDifficulty(rating);
    stability = shortTermStability(baseStability, rating);
    difficulty = nextDifficulty(baseDifficulty, rating);
    if (rating === 1) {
      state = 'learning';
      dueAt = minutesLater(now, AGAIN_MINUTES);
      scheduledDays = AGAIN_MINUTES / 1440;
    } else {
      state = 'review';
      scheduledDays = GRADUATING_INTERVAL_DAYS;
      dueAt = daysLater(now, scheduledDays);
    }
  } else {
    const sameDay = elapsedDays < 1;
    const recall = retrievability(elapsedDays, current.stability);
    if (sameDay) {
      stability = shortTermStability(current.stability, rating);
    } else if (rating === 1) {
      stability = nextForgetStability(current.difficulty, current.stability, recall);
    } else {
      stability = nextRecallStability(current.difficulty, current.stability, recall, rating);
    }
    difficulty = nextDifficulty(current.difficulty, rating);

    if (rating === 1) {
      state = 'relearning';
      lapses += 1;
      scheduledDays = AGAIN_MINUTES / 1440;
      dueAt = minutesLater(now, AGAIN_MINUTES);
    } else {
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
