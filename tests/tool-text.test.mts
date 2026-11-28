import assert from 'node:assert/strict';
import test from 'node:test';
import { extractTextToolCalls, stripToolCallMarkup } from '../src/shared/toolCallText.ts';

test('文本工具调用：拆出 <tool_call>，兼容 due_date/note 别名', () => {
  const { cleaned, calls } = extractTextToolCalls(
    '我先记一下。\n<tool_call>{"name":"create_task","arguments":{"title":"英语主线","due_date":"2027-02-28","note":"三个月"}}</tool_call>\n你点确认。',
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.name, 'create_task');
  const args = JSON.parse(calls[0]?.arguments ?? '{}') as Record<string, unknown>;
  assert.equal(args.title, '英语主线');
  assert.equal(args.dueAt, '2027-02-28');
  assert.equal(args.notes, '三个月');
  assert.equal(args.due_date, undefined);
  assert.equal(cleaned, '我先记一下。\n\n你点确认。');
  assert.equal(stripToolCallMarkup(cleaned), cleaned);
});

test('文本工具调用：arguments 字符串、非 JSON 外壳和多个块', () => {
  const first = extractTextToolCalls(
    '<tool_call>{"name":"create_goal","arguments":"{\\"title\\":\\"日语\\"}"}</tool_call>',
  );
  assert.equal(first.calls.length, 1);
  assert.equal(first.calls[0]?.arguments, '{"title":"日语"}');
  assert.equal(first.cleaned, '');

  const second = extractTextToolCalls(
    '<tool_call>create_task {"title":"运动 30 分钟"}</tool_call>\n<tool_call>{"name":"create_goal","arguments":{"title":"早睡"}}</tool_call>',
  );
  assert.deepEqual(
    second.calls.map((call) => call.name),
    ['create_task', 'create_goal'],
  );
  assert.equal(second.cleaned, '');
  assert.equal(stripToolCallMarkup('前<tool_call>{"name":"x"}</tool_call>后'), '前后');
});
