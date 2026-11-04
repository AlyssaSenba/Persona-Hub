import assert from 'node:assert/strict';
import test from 'node:test';
import {
  budgetState,
  costOf,
  emptyTotals,
  estimateUsage,
  isPeak,
  normalizeUsage,
  priceFor,
} from '../server/usage.ts';

const peakTime = new Date(2026, 10, 4, 10, 0, 0); // 2026-11-04 周三 10:00
const peakAfternoon = new Date(2026, 10, 4, 14, 30, 0);
const lunchBreak = new Date(2026, 10, 4, 12, 30, 0);
const idleEvening = new Date(2026, 10, 4, 20, 0, 0);
const weekend = new Date(2026, 10, 7, 10, 0, 0); // 周六

test('峰时：工作日 9–12、14–18', () => {
  assert.equal(isPeak(peakTime), true);
  assert.equal(isPeak(peakAfternoon), true);
  assert.equal(isPeak(lunchBreak), false);
  assert.equal(isPeak(idleEvening), false);
  assert.equal(isPeak(weekend), false);
});

test('峰谷价：缓存命中/未命中/输出', () => {
  assert.deepEqual(priceFor(peakTime), { hit: 0.04, miss: 2, output: 8 });
  assert.deepEqual(priceFor(idleEvening), { hit: 0.02, miss: 1, output: 4 });
});

test('峰时 1M 缓存命中 = ¥0.04', () => {
  const cost = costOf(
    { inputTokens: 1_000_000, outputTokens: 0, cacheHitTokens: 1_000_000, cacheMissTokens: 0 },
    peakTime,
  );
  assert.ok(Math.abs(cost - 0.04) < 1e-12);
});

test('峰时 1M 未命中 = ¥2', () => {
  const cost = costOf(
    { inputTokens: 1_000_000, outputTokens: 0, cacheHitTokens: 0, cacheMissTokens: 1_000_000 },
    peakTime,
  );
  assert.ok(Math.abs(cost - 2) < 1e-12);
});

test('峰时 1M 输出 = ¥8', () => {
  const cost = costOf(
    { inputTokens: 0, outputTokens: 1_000_000, cacheHitTokens: 0, cacheMissTokens: 0 },
    peakTime,
  );
  assert.ok(Math.abs(cost - 8) < 1e-12);
});

test('错峰三项合计 = ¥5.02', () => {
  const cost = costOf(
    {
      inputTokens: 2_000_000,
      outputTokens: 1_000_000,
      cacheHitTokens: 1_000_000,
      cacheMissTokens: 1_000_000,
    },
    idleEvening,
  );
  assert.ok(Math.abs(cost - 5.02) < 1e-12);
});

test('normalizeUsage 优先用 API 字段，并推导未命中', () => {
  const usage = normalizeUsage({
    prompt_tokens: 1000,
    completion_tokens: 20,
    prompt_cache_hit_tokens: 700,
    prompt_cache_miss_tokens: 300,
  });
  assert.deepEqual(usage, {
    inputTokens: 1000,
    outputTokens: 20,
    cacheHitTokens: 700,
    cacheMissTokens: 300,
  });
});

test('normalizeUsage 没有 miss 字段时用 input-hit 推导', () => {
  const usage = normalizeUsage({
    input_tokens: 1000,
    output_tokens: 20,
    cache_hit_tokens: 700,
  });
  assert.equal(usage?.cacheMissTokens, 300);
});

test('normalizeUsage 空响应返回 null', () => {
  assert.equal(normalizeUsage(null), null);
  assert.equal(normalizeUsage({}), null);
  assert.equal(normalizeUsage({ prompt_tokens: 0, completion_tokens: 0 }), null);
});

test('normalizeUsage 把 hit 夹到 input 内', () => {
  const usage = normalizeUsage({
    prompt_tokens: 100,
    completion_tokens: 1,
    prompt_cache_hit_tokens: 999,
  });
  assert.equal(usage?.cacheHitTokens, 100);
  assert.equal(usage?.cacheMissTokens, 0);
});

test('estimateUsage 至少算 1，且 miss = input', () => {
  const usage = estimateUsage([{ content: '你好' }], '');
  assert.equal(usage.cacheHitTokens, 0);
  assert.equal(usage.cacheMissTokens, usage.inputTokens);
  assert.ok(usage.inputTokens >= 1);
  assert.ok(usage.outputTokens >= 1);
});

test('emptyTotals 全零', () => {
  assert.deepEqual(emptyTotals(), {
    calls: 0,
    estimatedCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheHitTokens: 0,
    cacheMissTokens: 0,
    costCny: 0,
  });
});

test('预算 0 表示不限制', () => {
  assert.deepEqual(budgetState(10, 0), {
    percent: 0,
    warn: false,
    blocked: false,
    remaining: 0,
  });
});

test('预算 80% 边界：79.5% 不提醒，80% 提醒但不拦截', () => {
  assert.equal(budgetState(1.59, 2).warn, false);
  const at80 = budgetState(1.6, 2);
  assert.equal(at80.warn, true);
  assert.equal(at80.blocked, false);
  assert.ok(Math.abs(at80.percent - 80) < 1e-9);
});

test('预算 100% 拦截，剩余为 0', () => {
  const blocked = budgetState(2, 2);
  assert.equal(blocked.warn, true);
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.remaining, 0);
});

test('超过预算：percent > 100，blocked 仍为 true', () => {
  const over = budgetState(2.5, 2);
  assert.ok(over.percent > 100);
  assert.equal(over.blocked, true);
  assert.equal(over.remaining, 0);
});
