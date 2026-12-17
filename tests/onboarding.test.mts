import assert from 'node:assert/strict';
import test from 'node:test';
import {
  migrateOnboardingVersion,
  needsOnboarding,
  normalizeOnboardingVersion,
} from '../server/onboarding.ts';

test('onboardingVersion：只接受 0 以上整数，夹到 0–99', () => {
  assert.equal(normalizeOnboardingVersion(0), 0);
  assert.equal(normalizeOnboardingVersion(1), 1);
  assert.equal(normalizeOnboardingVersion('2'), 2);
  assert.equal(normalizeOnboardingVersion(-3), 0);
  assert.equal(normalizeOnboardingVersion(1000), 99);
  assert.equal(normalizeOnboardingVersion('abc', 7), 7);
});

test('旧数据迁移：空设置从 0 开始，已有设置的老用户视为已完成', () => {
  assert.equal(migrateOnboardingVersion({}), 0);
  assert.equal(migrateOnboardingVersion({ onboardingVersion: 0 }), 0);
  assert.equal(migrateOnboardingVersion({ onboardingVersion: 2 }), 2);
  // 老版本 settings 没有 onboardingVersion，但已经有资料 → 不再强制看引导。
  assert.equal(migrateOnboardingVersion({ userName: '测试用户', aiName: '助手' }), 1);
});

test('只有 0 或强制才显示；版本升级不会强制老用户重看', () => {
  assert.equal(needsOnboarding(0), true);
  assert.equal(needsOnboarding(1), false);
  // 以后引导加内容把版本升到 2，老用户仍是 2，不会自动触发。
  assert.equal(needsOnboarding(2), false);
  assert.equal(needsOnboarding(99), false);
  assert.equal(needsOnboarding(1, true), true);
  assert.equal(needsOnboarding(2, true), true);
});
