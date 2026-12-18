// Only preloaded in the integration child. No upstream traffic or real model credentials.
globalThis.fetch = async (_url, init) => {
  const { messages, tools } = JSON.parse(String(init?.body));
  const user = messages.findLastIndex((m: { role: string }) => m.role === 'user');
  const prompt = messages[user].content;
  const results = messages
    .slice(user + 1)
    .filter((m: { role: string }) => m.role === 'tool')
    .map((m: { content: string }) => JSON.parse(m.content));
  let text = '仅对话',
    call;
  const next = (name: string, input: unknown) => ({
    index: 0,
    id: 'c' + results.length,
    type: 'function',
    function: { name, arguments: JSON.stringify(input) },
  });
  if (prompt.includes('等待终止')) {
    return new Promise<Response>((_, reject) =>
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true }),
    );
  }
  if (prompt.includes('检查隔离')) {
    text = JSON.stringify(messages).includes('秘密甲') ? '出现串话' : '线程独立';
  } else if (prompt.includes('后台委托')) {
    if (!results.length)
      call = next('schedule_run', {
        text: '执行命令',
        dueAt: new Date(Date.now() + 800).toISOString(),
      });
    else text = results[0].summary;
  } else if (prompt.includes('同步笔记')) {
    const mcp = tools.find((t: { function: { name: string } }) =>
      t.function.name.startsWith('mcp_notes_echo'),
    );
    if (!results.length) call = next('tool_search', { query: 'echo' });
    else if (results.length === 1) call = next(mcp.function.name, { text: '同步完成' });
    else text = results[1].data.content[0].text;
  } else if (prompt.includes('查空档')) {
    if (!results.length)
      call = next('calendar_slots', {
        startAt: '2032-06-01T08:00:00+08:00',
        endAt: '2032-06-01T10:00:00+08:00',
        minMinutes: 30,
      });
    else if (results.length === 1)
      call = next('create_task', {
        title: '回归复习',
        durationMin: 30,
        dueAt: results[0].data.slots[0].startAt,
        conditionType: 'focus_minutes',
        conditionTarget: 30,
      });
    else if (results.length === 2) call = next('list_tasks', { taskId: results[1].data.id });
    else text = '已回读 ' + results[2].data[0].title;
  } else if (prompt.includes('执行命令')) {
    if (!results.length)
      call = next('shell_exec', { program: process.execPath, args: ['-e', 'console.log(21*2)'] });
    else text = '执行结果 ' + results[0].data.stdout.trim();
  } else if (prompt.includes('创建任务')) {
    if (
      !results.length &&
      tools?.some((t: { function: { name: string } }) => t.function.name === 'create_task')
    )
      call = next('create_task', { title: '测试任务' });
    else text = results[0]?.summary ?? '未执行';
  }
  const delta = call
    ? { role: 'assistant', tool_calls: [call] }
    : { role: 'assistant', content: text };
  const frame = {
    id: 'test',
    model: 'deepseek-flash',
    created: 1,
    object: 'chat.completion.chunk',
    choices: [{ index: 0, delta, finish_reason: call ? 'tool_calls' : 'stop' }],
  };
  return new Response('data: ' + JSON.stringify(frame) + '\n\ndata: [DONE]\n\n', {
    headers: { 'content-type': 'text/event-stream' },
  });
};
