import type { LabSettings } from '../src/shared/types.ts';

export const ONBOARDING_VERSION = 1;
const MAX_VERSION = 99;

export function normalizeOnboardingVersion(value: unknown, fallback = 0): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(MAX_VERSION, Math.max(0, Math.round(number)));
}

/**
 * 旧数据迁移：
 * - 有 `onboardingVersion` 就按它（0 = 待引导，1 = 已完成）；
 * - 没有但已经有设置文件内容（老用户）视为已完成，避免更新后被强制再看一遍；
 * - 全新安装（settings 为空）从 0 开始。
 */
export function migrateOnboardingVersion(raw: Partial<LabSettings>): number {
  if (raw.onboardingVersion !== undefined) {
    return normalizeOnboardingVersion(raw.onboardingVersion);
  }
  return Object.keys(raw ?? {}).length > 0 ? ONBOARDING_VERSION : 0;
}

/**
 * 只在“从未完成（0）”或显式强制时显示。
 * 不比较版本上限：以后引导加内容、把版本号升到 2，也不会让老用户被迫重看；
 * 只有用户自己在设置里点“重新查看首次引导”把版本设回 0，才会再次显示。
 */
export function needsOnboarding(version: number, force = false): boolean {
  return force || normalizeOnboardingVersion(version) === 0;
}
