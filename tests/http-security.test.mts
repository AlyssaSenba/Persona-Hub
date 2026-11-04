import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';

let child: ChildProcess;
let dir: string;
let port: number;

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

function raw(
  method: string,
  pathname: string,
  headers: http.OutgoingHttpHeaders = {},
  body = '',
): Promise<{ status: number; text: string; headers: http.IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      { host: '127.0.0.1', port, path: pathname, method, headers },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            text: Buffer.concat(chunks).toString('utf8'),
            headers: response.headers,
          }),
        );
      },
    );
    request.on('error', reject);
    if (body) request.write(body);
    request.end();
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

before(async () => {
  port = await freePort();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-security-'));
  fs.writeFileSync(path.join(dir, '.env'), 'DEEPSEEK_API_KEY=sk-test-should-not-export\n');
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
});

after(() => {
  child?.kill();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      break;
    } catch {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
});

test('健康检查允许无 Origin 的本机请求', async () => {
  const response = await fetch(`http://127.0.0.1:${port}/api/health`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
});

test('非本机 Host 返回 403', async () => {
  const response = await raw('GET', '/api/health', { Host: 'evil.example' });
  assert.equal(response.status, 403);
});

test('evil Origin 的 API 请求返回 403', async () => {
  const response = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(response.status, 403);
});

test('Tauri Origin 放行并回显 CORS', async () => {
  const response = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    headers: { Origin: 'http://tauri.localhost' },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), 'http://tauri.localhost');
});

test('POST 不是 application/json 返回 415', async () => {
  const response = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: '{}',
  });
  assert.equal(response.status, 415);
});

test('POST 请求体超过 5MB 返回 413', async () => {
  const response = await raw(
    'POST',
    '/api/settings',
    { 'Content-Type': 'application/json' },
    'x'.repeat(5_000_001),
  );
  assert.equal(response.status, 413);
  assert.match(response.text, /5_?000_?000|5MB|请求体/);
});

test('静态路径穿越不返回项目根目录文件', async () => {
  const response = await raw('GET', '/..%2f..%2fpackage.json');
  assert.notEqual(response.status, 200);
  assert.doesNotMatch(response.text, /"name":\s*"ai-companion-persona-lab"/);
});

test('导出 JSON 不含 API Key，备份不含 .env', async () => {
  const exported = await fetch(`http://127.0.0.1:${port}/api/export`);
  assert.equal(exported.status, 200);
  const exportedBody = await exported.text();
  assert.doesNotMatch(exportedBody, /sk-test-should-not-export/);

  const backup = await fetch(`http://127.0.0.1:${port}/api/backup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(backup.status, 200);
  const result = (await backup.json()) as { path: string; files: string[] };
  assert.ok(fs.existsSync(result.path));
  assert.equal(result.files.includes('.env'), false);
  assert.equal(fs.existsSync(path.join(result.path, '.env')), false);
});

test('经期设置持久化，日历返回只读的经期虚拟事件', async () => {
  const saved = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userGender: 'female',
      periodEnabled: true,
      periodReminderEnabled: true,
      periodCycleDays: 28,
      periodLengthDays: 5,
      periodLastStart: '2026-11-01',
    }),
  });
  assert.equal(saved.status, 200);
  const settings = (await saved.json()) as {
    periodEnabled: boolean;
    periodLastStart: string;
    periodCycleDays: number;
    periodLengthDays: number;
  };
  assert.equal(settings.periodEnabled, true);
  assert.equal(settings.periodLastStart, '2026-11-01');
  assert.equal(settings.periodCycleDays, 28);
  assert.equal(settings.periodLengthDays, 5);

  const response = await fetch(
    `http://127.0.0.1:${port}/api/calendar?start=2026-11-01T00:00:00.000Z&end=2026-12-31T00:00:00.000Z`,
  );
  assert.equal(response.status, 200);
  const snapshot = (await response.json()) as {
    events: Array<{ source: string; startAt: string; endAt: string; title: string }>;
  };
  const cycle = snapshot.events.filter((event) => event.source === 'cycle');
  assert.deepEqual(
    cycle.map((event) => [event.startAt, event.endAt, event.title]),
    [
      ['2026-11-01', '2026-11-06', '经期'],
      ['2026-11-29', '2026-12-04', '预计经期'],
      ['2026-12-27', '2027-01-01', '预计经期'],
    ],
  );
});

test('今日费用超过预算时，聊天在调用模型前返回预算错误', async () => {
  // 先关掉演示模式，否则聊天走本地演示、不会检查真实预算。
  const saved = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ demoMode: false }),
  });
  assert.equal(saved.status, 200);

  const db = new DatabaseSync(path.join(dir, 'memory.sqlite'));
  db.prepare(
    `insert into usage_log(
      id, kind, model, input_tokens, output_tokens, cache_hit_tokens,
      cache_miss_tokens, cost_cny, estimated, created_at
    ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run('test-budget', 'chat', 'deepseek-flash', 1000, 100, 0, 1000, 3, 0, new Date().toISOString());
  db.close();

  const response = await fetch(`http://127.0.0.1:${port}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId: 'budget-test', text: '你好', history: [] }),
  });
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.match(body, /预算已用完/);
});
