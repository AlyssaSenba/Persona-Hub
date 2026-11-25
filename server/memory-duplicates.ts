import type { MemoryCard, MemoryDuplicatePair } from '../src/shared/types.ts';

/**
 * 查重纯函数：同 speaker + claim 的卡片里，按“去掉标点后的字符 bigram Jaccard”
 * 找高度相似的候选对。只列候选，绝不自动合并/归档（D141）。
 */

function grams(text: string): Set<string> {
  const clean = text
    .replace(/[\s，。！？、；：,.!?;:'"“”‘’（）()【】[\]—…]/g, '')
    .toLowerCase();
  const chars = [...clean];
  const set = new Set<string>();
  for (let index = 0; index < chars.length - 1; index += 1) {
    set.add(`${chars[index]}${chars[index + 1]}`);
  }
  return set;
}

function jaccard(left: Set<string>, right: Set<string>): number {
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const item of left) if (right.has(item)) intersection += 1;
  return intersection / (left.size + right.size - intersection);
}

export function findDuplicateCards(
  cards: MemoryCard[],
  threshold = 0.55,
  limit = 50,
): MemoryDuplicatePair[] {
  const prepared = cards.map((card) => ({ card, grams: grams(card.text) }));
  const pairs: MemoryDuplicatePair[] = [];
  for (let left = 0; left < prepared.length; left += 1) {
    for (let right = left + 1; right < prepared.length; right += 1) {
      const first = prepared[left];
      const second = prepared[right];
      if (!first || !second) continue;
      if (first.card.speaker !== second.card.speaker) continue;
      if (first.card.claim !== second.card.claim) continue;
      const score = jaccard(first.grams, second.grams);
      if (score >= threshold) pairs.push({ score, a: first.card, b: second.card });
    }
  }
  pairs.sort((one, two) => two.score - one.score);
  return pairs.slice(0, Math.max(1, Math.min(200, Math.round(limit))));
}
