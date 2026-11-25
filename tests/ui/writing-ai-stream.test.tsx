import { describe, expect, it } from 'vitest';
import { parseWritingAiStreamLine } from '../../src/shared/writingAiStream';

describe('parseWritingAiStreamLine', () => {
  it('解析 chunk / done / error 三种事件', () => {
    expect(parseWritingAiStreamLine('data: {"type":"chunk","text":"你好"}')).toEqual({
      type: 'chunk',
      text: '你好',
    });
    expect(
      parseWritingAiStreamLine(
        'data: {"type":"done","text":"全文","model":"deepseek-flash","mode":"brainstorm"}',
      ),
    ).toEqual({ type: 'done', text: '全文', model: 'deepseek-flash', mode: 'brainstorm' });
    expect(parseWritingAiStreamLine('data: {"type":"error","error":"磁盘满了"}')).toEqual({
      type: 'error',
      error: '磁盘满了',
    });
  });

  it('跳过空行、注释、[DONE] 和坏 JSON', () => {
    expect(parseWritingAiStreamLine('')).toBeNull();
    expect(parseWritingAiStreamLine(': keep-alive')).toBeNull();
    expect(parseWritingAiStreamLine('data: [DONE]')).toBeNull();
    expect(parseWritingAiStreamLine('data: {oops')).toBeNull();
    expect(parseWritingAiStreamLine('event: ping')).toBeNull();
  });

  it('done 事件缺字段时给安全默认值', () => {
    expect(parseWritingAiStreamLine('data: {"type":"done"}')).toEqual({
      type: 'done',
      text: '',
      model: 'deepseek-flash',
      mode: 'review',
    });
  });
});
