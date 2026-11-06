import type { IeltsCheckResult, IeltsWrongQuestion } from '@shared/types';

export const WRONG_REASONS = ['没听到', '拼写', '同义替换', '数字', '走神', '语速'] as const;

export type WrongReason = (typeof WRONG_REASONS)[number] | '';

const DAY = 24 * 60 * 60 * 1000;

function sortWrongs(items: IeltsWrongQuestion[]): IeltsWrongQuestion[] {
  return [...items].sort(
    (left, right) => new Date(left.dueAt).getTime() - new Date(right.dueAt).getTime(),
  );
}

export async function loadIeltsWrong(): Promise<IeltsWrongQuestion[]> {
  const result = await window.lab.getIeltsWrong();
  return sortWrongs(result.wrongs);
}

export async function saveIeltsWrong(
  items: IeltsWrongQuestion[],
): Promise<IeltsWrongQuestion[]> {
  const result = await window.lab.saveIeltsWrong(items);
  return sortWrongs(result.wrongs);
}

export function wrongKey(book: number, test: number, number: number): string {
  return `${book}-${test}-${number}`;
}

export function upsertWrongs(
  items: IeltsWrongQuestion[],
  book: number,
  test: number,
  result: IeltsCheckResult,
  previousReasons: Record<number, WrongReason> = {},
): IeltsWrongQuestion[] {
  const byKey = new Map(items.map((item) => [item.key, item]));
  const now = new Date();
  const stamp = now.toISOString();
  for (const item of result.items) {
    if (item.correct) continue;
    const key = wrongKey(book, test, item.number);
    const existing = byKey.get(key);
    const reason = previousReasons[item.number] ?? existing?.reason ?? '';
    byKey.set(key, {
      key,
      book,
      test,
      number: item.number,
      section: Math.ceil(item.number / 10),
      given: item.given,
      expected: item.expected,
      reason,
      stage: 0,
      dueAt: new Date(now.getTime() + DAY).toISOString(),
      createdAt: existing?.createdAt ?? stamp,
      lastSeenAt: stamp,
    });
  }
  return sortWrongs([...byKey.values()]);
}

export function updateWrong(
  items: IeltsWrongQuestion[],
  key: string,
  patch: Partial<Pick<IeltsWrongQuestion, 'reason' | 'stage' | 'dueAt'>>,
): IeltsWrongQuestion[] {
  return sortWrongs(
    items.map((item) => (item.key === key ? { ...item, ...patch } : item)),
  );
}

export function markWrongReviewed(
  items: IeltsWrongQuestion[],
  key: string,
): IeltsWrongQuestion[] {
  const item = items.find((entry) => entry.key === key);
  if (!item) return items;
  const nextStage = Math.min(3, item.stage + 1);
  const interval = [1, 3, 7, 14][nextStage] ?? 14;
  return updateWrong(items, key, {
    stage: nextStage,
    dueAt: new Date(Date.now() + interval * DAY).toISOString(),
  });
}

export function removeWrong(
  items: IeltsWrongQuestion[],
  key: string,
): IeltsWrongQuestion[] {
  return items.filter((item) => item.key !== key);
}
