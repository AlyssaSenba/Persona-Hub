import { HAINAN_WEEK_COUNT, currentHainanWeek, hainanWeekInTerm } from '@shared/hainan';

/**
 * 日历和海南课程共用的“当前课程周”。
 *
 * 只放 localStorage；两个房间不会同时挂载，回到海南时重新读即可。
 * 自定义事件用于同一次挂载里即时联动（比如日历开着周视图翻页）。
 *
 * key 带 v2：旧版（锚点 2026-11-02 = 第 5 周、只有 1–6 周）存下的值一律作废，
 * 否则升级后还会停在旧的第 6 周。
 */
const STORAGE_KEY = 'persona.hainanWeek.v2';
export const HAINAN_WEEK_EVENT = 'persona:hainan-week';

function clampWeek(value: number): number {
  return Math.max(1, Math.min(HAINAN_WEEK_COUNT, Math.round(value)));
}

export function readHainanWeek(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const value = Number(raw);
    if (Number.isFinite(value) && value >= 1 && value <= HAINAN_WEEK_COUNT) {
      return Math.round(value);
    }
  } catch {
    // localStorage 不可用时回退到按锚点推算的当前教学周。
  }
  return currentHainanWeek();
}

export function publishHainanWeek(week: number): void {
  const value = clampWeek(week);
  try {
    localStorage.setItem(STORAGE_KEY, String(value));
  } catch {
    // 存不下也不影响当前显示。
  }
  window.dispatchEvent(new CustomEvent<number>(HAINAN_WEEK_EVENT, { detail: value }));
}

/**
 * 只有落在 1–15 课程周内的日期才会切换课程周；军训周、9/21–10/4 空档周和学期外
 * 返回 null 且不写存储，避免点一个没课的日期就把课程页钉死。
 */
export function publishHainanWeekForDate(value: Date | string): number | null {
  const week = hainanWeekInTerm(value);
  if (week === null) return null;
  publishHainanWeek(week);
  return week;
}
