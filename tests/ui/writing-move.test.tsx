import { describe, expect, it } from 'vitest';
import { moveWithinList } from '../../src/shared/writingMove';

describe('moveWithinList', () => {
  it('同组换位：拖到别人身上=和它换位', () => {
    expect(moveWithinList(['a', 'b', 'c'], 'a', 'b', true)).toEqual(['b', 'a', 'c']);
    expect(moveWithinList(['a', 'b', 'c'], 'c', 'a', true)).toEqual(['c', 'a', 'b']);
  });

  it('同组拖到末尾与原地不动', () => {
    expect(moveWithinList(['a', 'b', 'c'], 'b', null, true)).toEqual(['a', 'c', 'b']);
    expect(moveWithinList(['a', 'b', 'c'], 'b', 'b', true)).toBeNull();
    expect(moveWithinList(['a', 'b', 'c'], 'a', 'a', true)).toBeNull();
  });

  it('跨组插入到目标项前 / 追加到末尾', () => {
    expect(moveWithinList(['x', 'y'], 'a', 'y', false)).toEqual(['x', 'a', 'y']);
    expect(moveWithinList(['x', 'y'], 'a', null, false)).toEqual(['x', 'y', 'a']);
    expect(moveWithinList([], 'a', null, false)).toEqual(['a']);
  });

  it('同组但 id 不在列表 / 目标不存在时不动', () => {
    expect(moveWithinList(['a', 'b'], 'z', 'b', true)).toBeNull();
    expect(moveWithinList(['a', 'b'], 'a', 'z', false)).toBeNull();
  });
});
