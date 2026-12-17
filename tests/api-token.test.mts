import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';

const TOKEN = 'test-token-1234567890';
let port = 0;
let dir = '';
let child: ChildProcess | null = null;
const base = (): string => `http://127.0.0.1:${port}`;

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
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${base()}/api/health`, {
        headers: { 'X-Persona-Token': TOKEN },
      });
      if (response.ok) return;
    } catch {
      // 服务还没起来
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('sidecar 没有在 20 秒内就绪');
}

before(async () => {
  port = await freePort();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-token-'));
  child = spawn(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', path.join(process.cwd(), 'server', 'index.mts')],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: String(port),
        PERSONA_DATA_DIR: dir,
        PERSONA_API_TOKEN: TOKEN,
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

test('设置 token 后，没有 token 的 API 请求返回 401', async () => {
  const response = await fetch(`${base()}/api/health`);
  assert.equal(response.status, 401);
});

test('错误 token 返回 401', async () => {
  const response = await fetch(`${base()}/api/health`, {
    headers: { 'X-Persona-Token': 'wrong-token' },
  });
  assert.equal(response.status, 401);
});

test('header 带正确 token 放行', async () => {
  const response = await fetch(`${base()}/api/settings`, {
    headers: { 'X-Persona-Token': TOKEN },
  });
  assert.equal(response.status, 200);
  const body = (await response.json()) as Record<string, unknown>;
  assert.equal(typeof body, 'object');
  assert.ok('demoMode' in body || 'hasApiKey' in body);
});

test('query token 放行（EventSource 不能带 header）', async () => {
  const response = await fetch(`${base()}/api/settings?token=${encodeURIComponent(TOKEN)}`);
  assert.equal(response.status, 200);
});

test('SSE 订阅可以用 query token 建立', async () => {
  const response = await fetch(`${base()}/api/events?token=${encodeURIComponent(TOKEN)}`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/);
  await response.body?.cancel();
});

test('要求 API token 但缺失时拒绝启动', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-token-required-'));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: '0',
    PERSONA_DATA_DIR: tempDir,
    PERSONA_API_TOKEN_REQUIRED: '1',
    NO_OPEN: '1',
  };
  delete env.PERSONA_API_TOKEN;
  const child = spawn(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', path.join(process.cwd(), 'server', 'index.mts')],
    { cwd: process.cwd(), env, stdio: ['ignore', 'ignore', 'pipe'] },
  );
  try {
    const result = await new Promise<{ code: number | null; text: string }>((resolve, reject) => {
      let text = '';
      child.stderr?.on('data', (chunk) => {
        text += String(chunk);
      });
      child.once('error', reject);
      child.once('exit', (code) => resolve({ code, text }));
    });
    assert.equal(result.code, 1);
    assert.match(result.text, /PERSONA_API_TOKEN_REQUIRED/);
  } finally {
    child.kill();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
