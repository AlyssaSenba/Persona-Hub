import { stdio } from './fixtures/agent-mcp.mts';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import type { AgentRun, AgentEvent } from '../src/shared/agent.ts';

const home = mkdtempSync(join(tmpdir(), 'persona-runtime-'));
let child: ChildProcess;
let base = '';
async function boot() {
  const app = process.env.PERSONA_TEST_APP;
  child = spawn(
    app ? join(app, process.platform === 'win32' ? 'node.exe' : 'node') : process.execPath,
    [
      '--experimental-strip-types',
      '--no-warnings',
      '--import',
      new URL('./fixtures/agent-provider.mts', import.meta.url).href,
      'server/index.mts',
    ],
    {
      cwd: app ?? process.cwd(),
      env: {
        ...process.env,
        PORT: '0',
        NO_OPEN: '1',
        PERSONA_DATA_DIR: home,
        PERSONA_API_TOKEN: 'test-only',
        PERSONA_API_TOKEN_REQUIRED: '1',
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );
  let output = '';
  child.stdout!.on('data', (s) => {
    output += s;
  });
  for (let i = 0; i < 300; i++) {
    const port = output.match(/PERSONA_HUB_PORT=(\d+)/)?.[1];
    if (port) {
      base = 'http://127.0.0.1:' + port + '/api/';
      return;
    }
    if (child.exitCode !== null) break;
    await delay(50);
  }
  throw new Error('本地服务启动失败 ' + output);
}
async function stop() {
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    const exit = once(child, 'exit');
    child.kill();
    await exit;
  }
}
before(async () => {
  mkdirSync(join(home, 'config'));
  writeFileSync(join(home, 'config', 'web-settings.json'), JSON.stringify({ demoMode: false }));
  writeFileSync(join(home, '.env'), 'DEEPSEEK_API_KEY=test-placeholder');
  await boot();
});
after(async () => {
  await stop();
  rmSync(home, { recursive: true, force: true, maxRetries: 4 });
});
async function request(path: string, body?: unknown, status = 200) {
  const res = await fetch(base + path, {
    headers: {
      'Content-Type': 'application/json',
      'X-Persona-Token': 'test-only',
      'X-Persona-Client': '1',
    },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  });
  const value = await res.json();
  assert.equal(res.status, status, JSON.stringify(value));
  return value;
}
function start(requestId: string, text: string, session = 'main'): Promise<AgentRun> {
  return request('sessions/' + session + '/runs', { requestId, text });
}
async function done(run: AgentRun, expected = 'completed') {
  // 冷启动 Windows PowerShell 可能超过 15 秒。等待运行器的 90 秒时限和状态落库。
  const deadline = Date.now() + 95_000;
  while (Date.now() < deadline) {
    const result = await request('runs/' + run.id + '/events?after=0');
    if (!['queued', 'running'].includes(result.run.status)) {
      assert.equal(result.run.status, expected, JSON.stringify(result));
      return result as { run: AgentRun; events: AgentEvent[] };
    }
    await delay(30);
  }
  const snapshot = await request('runs/' + run.id + '/events?after=0');
  throw new Error('任务未结束 ' + JSON.stringify(snapshot));
}
test('本地认证 + 工具循环：查空档、创建并回读，刷新或重发不重复执行', async () => {
  assert.equal((await fetch(base + 'sessions/main')).status, 401);
  const run = await start('task01', '查空档安排复习');
  const result = await done(run);
  assert.match(result.run.text, /已回读 回归复习/);
  assert.deepEqual(
    result.events.filter((e) => e.type === 'tool_end').map((e) => e.tool),
    ['calendar_slots', 'create_task', 'list_tasks'],
  );
  assert.equal((await start('task01', '查空档安排复习')).id, run.id);
  assert.equal((await request('sessions/main')).messages.length, 2);
  assert.equal(
    (await request('runs/' + run.id + '/events?after=' + result.events.at(-1)!.seq)).events.length,
    0,
  );
});
test('全信任直接运行真实程序并把 stdout 送回模型', async () => {
  assert.equal((await done(await start('shell', '执行命令'))).run.text, '执行结果 42');
});
test('询问模式保存调用，跨进程续跑，拒绝重复审批和重新生成时再次写入', async () => {
  await request('agent/settings', { mode: 'ask', connections: [] });
  const run = await start('ask', '创建任务');
  await done(run, 'waiting');
  await stop();
  await boot();
  assert.equal((await request('sessions/main')).run.status, 'waiting');
  await request('runs/' + run.id + '/resume', { approve: true });
  assert.match((await done(run)).run.text, /测试任务/);
  await request('runs/' + run.id + '/resume', { approve: true }, 409);
  const replacement = await request('sessions/main/runs', {
    requestId: 'regen',
    text: '创建任务',
    replaceFrom: 'ask',
  });
  assert.equal((await done(replacement)).run.text, '未执行');
  await request('agent/settings', { mode: 'trust', connections: [] });
});
test('练习与私聊不串话，临时会话退出后不可恢复，拒绝重复提交', async () => {
  await done(await start('a', '秘密甲', 'practice:a'));
  await done(await start('p', '秘密甲', 'private:p'));
  const b = await done(await start('b', '检查隔离', 'practice:b'));
  assert.equal(b.run.text, '线程独立');
  await request('sessions/private:p/clear', {});
  assert.equal((await request('sessions/private:p')).messages.length, 0);
  assert.ok(!readFileSync(join(home, 'chat.json'), 'utf8').includes('秘密甲'));
  await request('sessions/practice:a/clear', {});
  await request('sessions/practice:a/runs', { requestId: 'a', text: '秘密甲' }, 409);
});
test('用户停止和服务中断分开，已发无结果的工具不得重放', async () => {
  const run = await start('hang', '等待终止');
  await request('sessions/main/runs', { requestId: 'no', text: '等待终止' }, 409);
  await request('runs/' + run.id + '/cancel', {});
  await done(run, 'cancelled');
  const pending = await start('restart', '等待终止');
  await stop();
  await boot();
  await done(pending, 'paused');
  await request('runs/' + pending.id + '/cancel', {});
  const ambiguous = await start('ambiguous', '等待终止');
  await stop();
  const db = new DatabaseSync(join(home, 'memory.sqlite'));
  db.prepare("update agent_runs set status='running' where id=?").run(ambiguous.id);
  db.prepare("insert into agent_steps values(?,?,?,?,?,'executing',null,?)").run(
    'op',
    ambiguous.id,
    'call',
    'remote',
    'hash',
    new Date().toISOString(),
  );
  db.close();
  await boot();
  await done(ambiguous, 'unknown');
  await request('runs/' + ambiguous.id + '/resume', { approve: true }, 409);
});
test('模型先检索再通过 stdio 调用 MCP，禁用时不启动外部程序', async () => {
  const connections = [
    {
      id: 'notes',
      enabled: true,
      transport: 'stdio',
      command: process.execPath,
      args: ['-e', stdio],
    },
  ];
  await request('agent/settings', { mode: 'disabled', connections });
  await request('agent/tools', {}, 403);
  await request('agent/settings', { mode: 'trust', connections });
  assert.equal((await done(await start('mcp', '同步笔记'))).run.text, '同步完成');
  await request('agent/disconnect', { id: 'notes' });
});
test('按时启动隔离的后台委托，不把执行正文写回主聊天', async () => {
  const created = await done(await start('job', '后台委托'));
  assert.match(created.run.text, /已登记/);
  for (let i = 0; i < 150; i++) {
    const job = (await request('agent/jobs')).jobs[0];
    if (job.run?.status === 'completed') {
      assert.equal(job.run.text, '执行结果 42');
      assert.equal((await request('sessions/main')).run.id, created.run.id);
      return;
    }
    await delay(100);
  }
  assert.fail('后台任务没有完成');
});
test('本地定时提醒幂等，清空会话不重复安排', async () => {
  const run = await start('timer', '三十分钟后提醒我喝水');
  await done(run);
  await start('timer', '三十分钟后提醒我喝水');
  await request('sessions/main/clear', {});
  await request('sessions/main/runs', { requestId: 'timer', text: '三十分钟后提醒我喝水' }, 409);
  assert.equal(JSON.parse(readFileSync(join(home, 'scheduled.json'), 'utf8')).length, 1);
});

test('两个同名角色的作品交错 50 轮，不向模型带入另一本正文', async () => {
  for (let i = 0; i < 50; i++) {
    const a = i % 2 === 0;
    const result = await done(
      await start(
        'work' + i,
        a ? '男主秘密甲' : '男主检查隔离',
        a ? 'writing:alpha' : 'writing:beta',
      ),
    );
    if (!a) assert.equal(result.run.text, '线程独立');
  }
  assert.equal((await request('sessions/writing:alpha')).messages.length, 50);
  assert.equal((await request('sessions/writing:beta')).messages.length, 50);
});
test('20 条普通对话不会执行写入，主会话久别归档后下一轮不再注入旧历史', async () => {
  const daysAgo = new Date(Date.now() - 26 * 3600000).toISOString();
  await request('chat/history', {
    messages: [{ role: 'user', id: 'old-entry', createdAt: daysAgo, content: '秘密甲' }],
  });
  for (let i = 0; i < 20; i++) {
    const result = await done(await start('chat' + i, '检查隔离 ' + i));
    assert.equal(result.run.text, '线程独立');
    assert.equal(
      result.events.some((e) => e.type === 'tool_start'),
      false,
    );
  }
  assert.equal((await request('sessions/main')).messages.length, 40);
});
