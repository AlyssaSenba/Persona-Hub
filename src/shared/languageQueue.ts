import type { LanguageCard } from './types';

/**
 * 把到期的 learning 卡接到当前队列尾部。
 *
 * 只和“游标之后”的卡去重：游标之前的卡已经看过，若它又变成 learning
 * 到期，需要重新追加一张。游标之后已经排队的卡不重复追加。
 */
export function appendDueLearningCards(
  queue: LanguageCard[],
  index: number,
  due: LanguageCard[],
): LanguageCard[] {
  if (!due.length) return queue;
  const active = new Set(queue.slice(Math.max(0, index)).map((card) => card.id));
  const add = due.filter((card) => !active.has(card.id));
  return add.length ? [...queue, ...add] : queue;
}
