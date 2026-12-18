import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentModelStep, type AgentStepInput, type AgentMessage } from '../server/agent-model.ts';
import { arrangeContext } from '../server/agent-model-context.ts';

function stream(deltas: unknown[], finish = 'stop') {
  const frames = deltas.map((delta, index) => ({
    id: 'demo',
    created: 1,
    model: 'deepseek-flash',
    object: 'chat.completion.chunk',
    choices: [{ index: 0, delta, finish_reason: index === deltas.length - 1 ? finish : null }],
  }));
  const usage = {
    prompt_tokens: 30,
    completion_tokens: 10,
    total_tokens: 40,
    prompt_cache_hit_tokens: 8,
    prompt_cache_miss_tokens: 22,
  };
  return new Response(
    [...frames, { choices: [], usage }]
      .map((frame) => 'data: ' + JSON.stringify(frame) + '\n\n')
      .join('') + 'data: [DONE]\n\n',
    { headers: { 'Content-Type': 'text/event-stream' } },
  );
}
const user: AgentMessage = { role: 'user', text: '查空档' };
const calls = ['a', 'b'].map((id) => ({ id, name: 'slot', input: { day: 1 } }));
const group: AgentMessage[] = [
  { role: 'assistant', text: '', calls },
  ...calls.map((c) => ({ role: 'tool' as const, id: c.id, name: c.name, text: '19:00' })),
];
function opts(fetch: typeof globalThis.fetch): AgentStepInput {
  return {
    apiKey: 'demo-key',
    system: '助手',
    messages: [user],
    signal: new AbortController().signal,
    tools: [
      {
        name: 'slot',
        description: '查空档',
        parameters: { type: 'object', properties: { day: { type: 'integer' } } },
      },
    ],
    fetch,
  };
}

test('单步模型流式工具参数、序列化回传、费用与输出', async () => {
  const requests: Record<string, unknown>[] = [];
  const options = opts(async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)));
    if (requests.length === 1)
      return stream(
        [
          {
            role: 'assistant',
            tool_calls: calls.map((c, index) => ({
              index,
              id: c.id,
              type: 'function',
              function: { name: c.name, arguments: '{"day":' },
            })),
          },
          { tool_calls: calls.map((_, index) => ({ index, function: { arguments: '1}' } })) },
        ],
        'tool_calls',
      );
    return stream([{ role: 'assistant', content: '晚' }, { content: '上' }]);
  });
  const chunks: string[] = [];
  options.onChunk = (s) => chunks.push(s);
  const billed: unknown[] = [];
  options.recordUsage = (_kind, _messages, _output, raw) => billed.push(raw);
  const first = await agentModelStep(options);
  assert.deepEqual(first.calls, calls);
  const next = await agentModelStep({
    ...options,
    messages: JSON.parse(
      JSON.stringify([
        user,
        { role: 'assistant', text: first.text, calls: first.calls },
        ...group.slice(1),
      ]),
    ),
  });
  assert.deepEqual(chunks, ['晚', '上']);
  assert.equal(next.text, '晚上');
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0].thinking, { type: 'disabled' });
  const sent = requests[1].messages as { role: string; tool_call_id: string }[];
  assert.deepEqual(
    sent.map((m) => m.role),
    ['system', 'user', 'assistant', 'tool', 'tool'],
  );
  assert.deepEqual(
    sent.slice(-2).map((m) => m.tool_call_id),
    ['a', 'b'],
  );
  assert.equal(billed.length, 2);
  assert.equal((billed[0] as { prompt_cache_hit_tokens: number }).prompt_cache_hit_tokens, 8);
});

test('拒绝残缺、交错、重复和错配工具组', async () => {
  for (const messages of [
    [user, ...group.slice(0, 2)],
    [user, ...group, user, ...group],
    [user, group[2]],
    [user, group[0], user, ...group.slice(1)],
    [user, group[0], group[2], group[1]],
  ]) {
    await assert.rejects(
      () => agentModelStep({ ...opts(async () => assert.fail()), messages }),
      /工具/,
    );
  }
});

test('缩短超长工具回执，保留当前问题、结果配对和本地原文', async () => {
  const long = { ...group[1], text: '很长'.repeat(20000) + '文件位置' };
  const messages = [user, group[0], long, group[2]];
  const result = await arrangeContext({ messages, tools: [], system: '助手', limit: 1200 });
  assert.equal(result.messages.length, 4);
  assert.match(result.messages[2].text, /省略中段.*a.*\n.*文件位置/);
  assert.equal(long.text.length, 40004);
});

test('500 条历史增量摘要，覆盖区变动丢弃旧摘要，摘要不流给用户', async () => {
  const messages: AgentMessage[] = Array.from({ length: 500 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    text: '历史记录' + i,
  }));
  messages.push(user);
  const chunks: string[] = [];
  let requests = 0;
  const options = {
    ...opts(async () =>
      stream([{ role: 'assistant', content: requests++ === 0 ? '待办复习' : '收到' }]),
    ),
    messages,
    onChunk: (s: string) => chunks.push(s),
  };
  const result = await agentModelStep(options);
  assert.deepEqual(chunks, ['收到']);
  assert.ok(result.summary && result.summary.covered > 0);
  assert.equal(result.summary.covered % 2, 0);
  const cached = await arrangeContext({ ...options, limit: 12000, summary: result.summary });
  assert.match(cached.messages[0].text, /待办复习/);
  messages[0] = { role: 'user', text: '纠正' };
  const reset = await arrangeContext({ ...options, limit: 12000, summary: result.summary });
  assert.equal(reset.summary, undefined);
});

test('预算不足或当前指令过长时不请求，超窗最多重试一次', async () => {
  let count = 0;
  const options = opts(async () => {
    count++;
    return Response.json(
      {
        error: {
          message: 'maximum context length demo-key',
          type: 'invalid_request_error',
          code: 'context_length_exceeded',
        },
      },
      { status: 400 },
    );
  });
  await assert.rejects(agentModelStep({ ...options, remainingCny: () => 0 }), /预算/);
  await assert.rejects(
    agentModelStep({ ...options, messages: [{ role: 'user', text: '长'.repeat(20000) }] }),
    /上下文/,
  );
  assert.equal(count, 0);
  await assert.rejects(agentModelStep(options), /模型上下文已满/);
  assert.equal(count, 2);
});

test('取消时停止流，忽略未完成的调用', async () => {
  const controller = new AbortController();
  const options = opts(async () =>
    stream([{ role: 'assistant', content: '开始' }, { content: '完毕' }]),
  );
  await assert.rejects(
    agentModelStep({ ...options, signal: controller.signal, onChunk: () => controller.abort() }),
    { name: 'AbortError' },
  );
});

test('摘要失败时只保留完整新轮，不冒充完整历史，不回显上游报错', async () => {
  const messages: AgentMessage[] = Array.from({ length: 100 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    text: '历史' + i,
  }));
  messages.push(user);
  const requests: { messages: { role: string; content: string }[] }[] = [];
  const options = opts(async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)));
    if (requests.length === 1)
      return Response.json(
        { error: { message: 'demo-key', type: 'invalid_request_error' } },
        { status: 500 },
      );
    return stream([{ role: 'assistant', content: '回复' }]);
  });
  const result = await agentModelStep({ ...options, messages, maxInputTokens: 1800 });
  assert.equal(result.summary, undefined);
  assert.equal(requests.length, 2);
  const final = requests[1].messages;
  assert.match(final[1].content, /未带入/);
  assert.equal(final.at(-1)?.content, user.text);
  assert.ok(final.length < messages.length);
  assert.doesNotMatch(JSON.stringify(result), /demo-key/);
});

test('截断的调用、未提供的工具、已使用的调用 ID 不可执行', async () => {
  for (const [id, name, finish] of [
    ['c', 'slot', 'length'],
    ['d', 'other', 'tool_calls'],
    ['a', 'slot', 'tool_calls'],
  ]) {
    const options = opts(async () =>
      stream(
        [
          {
            role: 'assistant',
            tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: '{}' } }],
          },
        ],
        finish,
      ),
    );
    await assert.rejects(agentModelStep({ ...options, messages: [user, ...group] }), /不完整|无效/);
  }
});
