import assert from 'node:assert/strict';
import test from 'node:test';
import { AGAIN_MINUTES, retrievability, scheduleReview, type SrsState } from '../server/language-srs.ts';

const NOW = new Date('2026-11-06T10:00:00.000Z');

function fresh(overrides: Partial<SrsState> = {}): SrsState {
  return {
    state: 'new',
    stability: 0,
    difficulty: 0,
    reps: 0,
    lapses: 0,
    dueAt: '',
    lastReviewAt: null,
    ...overrides,
  };
}

test('新卡：忘记进 10 分钟学习步，模糊/正确给出至少 1 天间隔', () => {
  const again = scheduleReview(fresh(), 1, NOW);
  assert.equal(again.state, 'learning');
  assert.equal(again.reps, 1);
  assert.equal(again.scheduledDays, AGAIN_MINUTES / 1440);
  assert.equal(again.dueAt, new Date(NOW.getTime() + AGAIN_MINUTES * 60_000).toISOString());

  const hard = scheduleReview(fresh(), 2, NOW);
  const good = scheduleReview(fresh(), 3, NOW);
  assert.equal(good.state, 'review');
  assert.equal(hard.state, 'review');
  assert.ok(good.scheduledDays >= 1);
  assert.ok(hard.scheduledDays >= 1);
  assert.ok(hard.scheduledDays <= good.scheduledDays);
  assert.ok(good.stability > hard.stability);
  assert.ok(good.difficulty >= 1 && good.difficulty <= 10);
});

test('复习：正确会拉长间隔，忘记降级并增加 lapse', () => {
  const learned = scheduleReview(fresh(), 3, NOW);
  const firstInterval = learned.scheduledDays;
  const later = new Date(NOW.getTime() + firstInterval * 86_400_000);

  const good = scheduleReview({ ...learned }, 3, later);
  assert.ok(good.stability > learned.stability);
  assert.ok(good.scheduledDays > firstInterval);
  assert.equal(good.lapses, 0);

  const missed = scheduleReview({ ...learned }, 1, later);
  assert.equal(missed.state, 'relearning');
  assert.equal(missed.lapses, learned.lapses + 1);
  assert.ok(missed.stability < learned.stability);
  assert.equal(missed.dueAt, new Date(later.getTime() + AGAIN_MINUTES * 60_000).toISOString());
});

test('可提取性随时间下降；评分越差难度越高、间隔越短', () => {
  assert.ok(retrievability(0, 5) > 0.99);
  assert.ok(retrievability(5, 5) < retrievability(2, 5));
  assert.ok(retrievability(100, 5) < 0.7);

  const base = fresh({
    state: 'review',
    reps: 3,
    stability: 10,
    difficulty: 5,
    lastReviewAt: new Date(NOW.getTime() - 3 * 86_400_000).toISOString(),
  });
  const easy = scheduleReview(base, 3, NOW);
  const hard = scheduleReview(base, 2, NOW);
  assert.ok(easy.difficulty < hard.difficulty);
  assert.ok(easy.scheduledDays > hard.scheduledDays);
});

test('“正确”按 FSRS Good 计算，不再乘 Easy bonus', () => {
  const base = fresh({
    state: 'review',
    reps: 3,
    stability: 10,
    difficulty: 5,
    lastReviewAt: new Date(NOW.getTime() - 3 * 86_400_000).toISOString(),
  });
  const good = scheduleReview(base, 3, NOW);
  // FSRS-6 默认参数下的 Good 公式值。
  assert.ok(Math.abs(good.stability - 18.377203342862977) < 1e-9);
  assert.equal(good.scheduledDays, 18);
});

test('FSRS-6：同日复习走短期稳定性，Good 不降低、Again 降低', () => {
  const base = fresh({
    state: 'review',
    reps: 3,
    stability: 5,
    difficulty: 5,
    lastReviewAt: new Date(NOW.getTime() - 60 * 60_000).toISOString(),
  });
  const good = scheduleReview(base, 3, NOW);
  const again = scheduleReview(base, 1, NOW);
  assert.equal(good.stability, 5);
  assert.ok(again.stability < 5);
  assert.equal(again.state, 'relearning');
});

test('间隔有上下限，过期再复习也不会算出负天', () => {
  const huge = scheduleReview(
    fresh({ state: 'review', reps: 10, stability: 20000, difficulty: 2, lastReviewAt: '2020-01-01T00:00:00.000Z' }),
    3,
    NOW,
  );
  assert.ok(huge.scheduledDays >= 1);
  assert.ok(Number.isFinite(huge.stability));

  const future = scheduleReview(
    fresh({
      state: 'review',
      reps: 2,
      stability: 10,
      difficulty: 5,
      lastReviewAt: new Date(NOW.getTime() + 86_400_000).toISOString(),
    }),
    3,
    NOW,
  );
  assert.equal(future.elapsedDays, 0);
  assert.ok(future.scheduledDays >= 1);
});
