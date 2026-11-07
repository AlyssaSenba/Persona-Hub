import {
  HAINAN_CURRENT_WEEK,
  hainanWeekForDate,
} from '@shared/hainan';

/**
 * 日历和海南课程共用的“当前教学周”。
 *
 * 只放 localStorage；两个房间不会同时挂载，回到海南时重新读即可。
 * 自定义事件用于同一次挂载里即时联动（比如日历开着周视图翻页）。
 */
const STORAGE_KEY = 'persona.hainanWeek';
export const HAINAN_WEEK_EVENT = 'persona:hainan-week';

function clampWeek(value: number): number {
  return Math.max(1, Math.min(6, Math.round(value)));
}

export function readHainanWeek(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const value = Number(raw);
    if (Number.isFinite(value) && value >= 1 && value <= 6) return Math.round(value);
  } catch {
    // localStorage 不可用时回退到当前教学周。
  }
  return HAINAN_CURRENT_WEEK;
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

export function publishHainanWeekForDate(value: Date | string): number {
  const week = clampWeek(hainanWeekForDate(value));
  publishHainanWeek(week);
  return week;
}
