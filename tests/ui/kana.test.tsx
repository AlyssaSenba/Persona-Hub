import { describe, expect, it } from 'vitest';
import { allKana, checkRomaji, kanaRows, kanaQuizOptions } from '../../src/shared/kana';

describe('五十音数据与判分', () => {
  it('基本表含 46 个假名，浊音表含 25 个', () => {
    expect(allKana('hiragana')).toHaveLength(46);
    expect(allKana('katakana')).toHaveLength(46);
    expect(allKana('hiragana', true)).toHaveLength(25);
    expect(kanaRows('hiragana')[0]?.[0]?.kana).toBe('あ');
  });

  it('罗马音判分接受常见等价写法、忽略大小写和空格', () => {
    expect(checkRomaji('SI', 'shi')).toBe(true);
    expect(checkRomaji(' ti ', 'chi')).toBe(true);
    expect(checkRomaji('tu', 'tsu')).toBe(true);
    expect(checkRomaji('hu', 'fu')).toBe(true);
    expect(checkRomaji('zi', 'ji')).toBe(true);
    expect(checkRomaji('ka', 'shi')).toBe(false);
    expect(checkRomaji('', 'a')).toBe(false);
  });

  it('认读选项有 4 个且互不重复', () => {
    const pool = allKana('hiragana');
    const correct = pool[0];
    if (!correct) throw new Error('空假名表');
    let seed = 7;
    const random = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    const options = kanaQuizOptions(correct, pool, random);
    expect(options).toHaveLength(4);
    expect(new Set(options).size).toBe(4);
    expect(options).toContain(correct.romaji);
  });
});
