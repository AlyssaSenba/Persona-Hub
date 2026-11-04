import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { buildBudgetWarning, localDayKey } from '../server/budget-alert.ts';

let child: ChildProcess | undefined;
let dir: string;
let port: number;

test('预算提醒日期按本地日界计算', () => {
  assert.equal(localDayKey(new Date(2026, 10, 4, 0, 0, 0)), '2026-11-04');
  assert.equal(localDayKey(new Date(2026, 10, 4, 23, 59, 59)), '2026-11-04');
  assert.equal(localDayKey(new Date(2026, 0, 1, 8, 0, 0)), '2026-01-01');
});

test('80% 才生成提醒，0 预算不提醒', () => {
  assert.equal(buildBudgetWarning(1.59, 2), null); // 79.5%
  const warning = buildBudgetWarning(1.6, 2);
  assert.notEqual(warning, null);
  assert.equal(warning?.day, localDayKey());
  assert.match(warning?.message ?? '', /80%/);
  assert.equal(buildBudgetWarning(2, 2)?.message.includes('100%'), true);
  assert.equal(buildBudgetWarning(3, 0), null);
});

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const value = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(value));
    });
  });
}

async function waitForHealth(): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (response.ok) return;
    } catch {
      // 服务还没起来
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('临时 sidecar 没有在 15 秒内启动');
}

async function start(): Promise<void> {
  port = await freePort();
  child = spawn(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', path.join(process.cwd(), 'server', 'index.mts')],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: String(port),
        PERSONA_DATA_DIR: dir,
        NO_OPEN: '1',
      },
      stdio: 'ignore',
    },
  );
  await waitForHealth();
}

async function stop(): Promise<void> {
  const running = child;
  child = undefined;
  if (!running || running.exitCode !== null) return;
  const exited = new Promise<void>((resolve) => running.once('exit', () => resolve()));
  running.kill();
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5_000))]);
}

function insertCost(costCny: number): void {
  const db = new DatabaseSync(path.join(dir, 'memory.sqlite'));
  db.prepare(
    `insert into usage_log(
      id, kind, model, input_tokens, output_tokens, cache_hit_tokens,
      cache_miss_tokens, cost_cny, estimated, created_at
    ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    `test-budget-warn-${Math.random()}`,
    'chat',
    'deepseek-flash',
    1000,
    100,
    0,
    1000,
    costCny,
    0,
    new Date().toISOString(),
  );
  db.close();
}

function budgetWarnings(): Array<{ kind: string; text: string }> {
  const file = path.join(dir, 'proactive.json');
  if (!fs.existsSync(file)) return [];
  const messages = JSON.parse(fs.readFileSync(file, 'utf8')) as Array<{ kind: string; text: string }>;
  return messages.filter((message) => message.kind === 'system' && message.text.includes('模型预算'));
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-budget-warn-'));
  fs.mkdirSync(path.join(dir, 'config'), { recursive: true });
  await start();
});

after(async () => {
  await stop();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      break;
    } catch {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
});

test('80% 预算提醒同一天只发一条，服务重启后也不重复', async () => {
  insertCost(1.7); // 默认每日预算 ¥2 的 85%

  const first = await fetch(`http://127.0.0.1:${port}/api/usage`);
  assert.equal(first.status, 200);
  const firstSnapshot = (await first.json()) as { today: { costCny: number }; budgetCny: number };
  assert.equal(firstSnapshot.budgetCny, 2);
  assert.ok(Math.abs(firstSnapshot.today.costCny - 1.7) < 0.000001);

  const afterFirst = budgetWarnings();
  assert.equal(afterFirst.length, 1);
  assert.match(afterFirst[0]!.text, /85%/);

  // 同一天再次刷新用量：不能再冒一条。
  await fetch(`http://127.0.0.1:${port}/api/usage`);
  assert.equal(budgetWarnings().length, 1);

  // 重启 sidecar（同一天/同一数据目录）：提醒日期已持久化，仍然只有一条。
  await stop();
  await start();
  const restarted = await fetch(`http://127.0.0.1:${port}/api/usage`);
  assert.equal(restarted.status, 200);
  assert.equal(budgetWarnings().length, 1);
});
