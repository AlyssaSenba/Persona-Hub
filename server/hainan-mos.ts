import { randomUUID } from 'node:crypto';
import type {
  HainanMosAttempt,
  HainanMosResult,
} from '../src/shared/hainan.ts';

/**
 * ALC1 MOS MOCK 的答案键与判分。
 *
 * 答案键只放服务端；前端交卷后才拿到 expected。
 * 阅读 25 题（Q1–15 每题 1 分，Q16–20 每题 1 分，Q21–25 每题 2 分）= 30；
 * 听力 20 题（Q1–10 每题 1 分，Q11–20 每题 2 分）= 30。
 */

const READING: Record<number, string> = {
  1: 'B',
  2: 'A',
  3: 'D',
  4: 'C',
  5: 'A',
  6: 'C',
  7: 'B',
  8: 'D',
  9: 'C',
  10: 'B',
  11: 'TRUE',
  12: 'NOT GIVEN',
  13: 'TRUE',
  14: 'FALSE',
  15: 'FALSE',
  16: 'A',
  17: 'D',
  18: 'C',
  19: 'B',
  20: 'D',
  21: 'unnecessary consumption',
  22: 'practical barriers',
  23: 'climate risks',
  24: 'energy use',
  25: 'social expectations',
};

const LISTENING: Record<number, string> = {
  1: 'A',
  2: 'B',
  3: 'C',
  4: 'D',
  5: 'A',
  6: 'TRUE',
  7: 'NOT GIVEN',
  8: 'TRUE',
  9: 'NOT GIVEN',
  10: 'FALSE',
  11: 'transport',
  12: 'influencers',
  13: 'travel',
  14: 'environment',
  15: 'technology',
  16: 'operations',
  17: 'available',
  18: 'opportunity',
  19: 'investment',
  20: 'combination',
};

const READING_MARKS = (number: number): number => (number >= 21 ? 2 : 1);
const LISTENING_MARKS = (number: number): number => (number >= 11 ? 2 : 1);

function normalize(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/[.,;:!?]+$/g, '')
    .toUpperCase();
}

function sameAnswer(given: string, expected: string): boolean {
  const left = normalize(given);
  const right = normalize(expected);
  if (!left) return false;
  if (right === 'TRUE') return ['TRUE', 'T', 'YES', 'Y'].includes(left);
  if (right === 'FALSE') return ['FALSE', 'F', 'NO', 'N'].includes(left);
  if (right === 'NOT GIVEN') return ['NOT GIVEN', 'NOTGIVEN', 'NG'].includes(left);
  // 填空：忽略大小写/首尾标点；不接受超过两个词之外的额外内容。
  return left === right;
}

export function gradeHainanMos(input: {
  reading?: Record<string, unknown>;
  listening?: Record<string, unknown>;
}): HainanMosResult {
  const readingItems = Array.from({ length: 25 }, (_, index) => {
    const number = index + 1;
    const expected = READING[number] ?? '';
    const given = String(input.reading?.[String(number)] ?? '');
    return {
      number,
      given,
      expected,
      correct: sameAnswer(given, expected),
      marks: READING_MARKS(number),
    };
  });
  const listeningItems = Array.from({ length: 20 }, (_, index) => {
    const number = index + 1;
    const expected = LISTENING[number] ?? '';
    const given = String(input.listening?.[String(number)] ?? '');
    return {
      number,
      given,
      expected,
      correct: sameAnswer(given, expected),
      marks: LISTENING_MARKS(number),
    };
  });
  const readingScore = readingItems.reduce(
    (sum, item) => sum + (item.correct ? item.marks : 0),
    0,
  );
  const listeningScore = listeningItems.reduce(
    (sum, item) => sum + (item.correct ? item.marks : 0),
    0,
  );
  return {
    readingScore,
    readingTotal: 30,
    listeningScore,
    listeningTotal: 30,
    total: readingScore + listeningScore,
    totalPossible: 60,
    readingItems,
    listeningItems,
  };
}

export function newHainanMosAttempt(result: HainanMosResult): HainanMosAttempt {
  return {
    id: randomUUID(),
    readingScore: result.readingScore,
    listeningScore: result.listeningScore,
    total: result.total,
    readingTotal: result.readingTotal,
    listeningTotal: result.listeningTotal,
    createdAt: new Date().toISOString(),
  };
}
