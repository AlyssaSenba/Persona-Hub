import { describe, expect, it } from 'vitest';
import { JA_READING_PASSAGES, stripFurigana } from '../../src/shared/ja-reading';
import grammarData from '../../src/shared/ja-grammar-n5n3.json';

describe('日语语法数据', () => {
  const points = (grammarData as { points: Array<Record<string, unknown>> }).points;
  it('N5–N3 共 280 点，且至少有一部分中文解释', () => {
    expect(points).toHaveLength(280);
    expect(new Set(points.map((point) => point.level))).toEqual(new Set(['N5', 'N4', 'N3']));
    expect(points.filter((point) => point.meaningZh).length).toBeGreaterThan(50);
  });
});

describe('日语分级阅读', () => {
  it('N5–N3 各 3 段，正文带振假名、中文段落数一致', () => {
    expect(JA_READING_PASSAGES).toHaveLength(9);
    for (const level of ['N5', 'N4', 'N3']) {
      expect(JA_READING_PASSAGES.filter((item) => item.level === level)).toHaveLength(3);
    }
    for (const passage of JA_READING_PASSAGES) {
      expect(passage.body.split('\n')).toHaveLength(passage.translation.split('\n').length);
      expect(passage.body).toContain('{');
    }
  });

  it('stripFurigana 只留汉字原文', () => {
    expect(stripFurigana('{今日|きょう}は{雨|あめ}です。')).toBe('今日は雨です。');
    expect(stripFurigana('おにぎり')).toBe('おにぎり');
  });
});
