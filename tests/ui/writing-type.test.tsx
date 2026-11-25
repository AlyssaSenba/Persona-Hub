import { describe, expect, it } from 'vitest';
import {
  parseWritingType,
  writingTypeCssVars,
  WRITING_FONT_STACKS,
  WRITING_TYPE_DEFAULTS,
} from '../../src/shared/writingType';

describe('写作排版偏好', () => {
  it('空值/坏 JSON 退回默认', () => {
    expect(parseWritingType(null)).toEqual(WRITING_TYPE_DEFAULTS);
    expect(parseWritingType('{oops')).toEqual(WRITING_TYPE_DEFAULTS);
    expect(parseWritingType('42')).toEqual(WRITING_TYPE_DEFAULTS);
  });

  it('合法偏好原样读回', () => {
    const prefs = parseWritingType(
      JSON.stringify({ lineHeight: 2.2, paraScale: 1.6, indent: true, font: 'sans' }),
    );
    expect(prefs).toEqual({ lineHeight: 2.2, paraScale: 1.6, indent: true, font: 'sans' });
  });

  it('越界/未知字段夹回安全值', () => {
    const prefs = parseWritingType(
      JSON.stringify({ lineHeight: 9, paraScale: 3, indent: 'yes', font: 'comic' }),
    );
    expect(prefs).toEqual(WRITING_TYPE_DEFAULTS);
  });

  it('CSS 变量按偏好生成', () => {
    expect(writingTypeCssVars(WRITING_TYPE_DEFAULTS)).toMatchObject({
      '--writing-line-height': '1.9',
      '--writing-para-scale': '1',
      '--writing-indent': '0em',
      '--writing-font-family': WRITING_FONT_STACKS.serif,
    });
    expect(
      writingTypeCssVars({ lineHeight: 2, paraScale: 0.5, indent: true, font: 'mono' }),
    ).toMatchObject({
      '--writing-line-height': '2',
      '--writing-para-scale': '0.5',
      '--writing-indent': '2em',
      '--writing-font-family': WRITING_FONT_STACKS.mono,
    });
  });
});
