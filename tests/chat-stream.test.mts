import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { localTimeReply, toHistory } from '../server/chat-stream.ts';
import type { ChatMessage } from '../src/shared/types.ts';

let child: ChildProcess | null = null;
let dir = '';
let port = 0;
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
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${base()}/api/health`);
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-chat-'));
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

function message(
  id: string,
  role: ChatMessage['role'],
  content: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage {
  return {
    id,
    role,
    content,
    createdAt: new Date(Date.parse('2026-01-01T00:00:00.000Z') + Number(id) * 1000).toISOString(),
    ...extra,
  };
}

test('localTimeReply 只拦时间/日期问句，普通聊天返回 null', () => {
  assert.equal(localTimeReply('你好'), null);
  assert.equal(localTimeReply('现在几点来着？'), null);
  assert.match(localTimeReply('现在几点？') ?? '', /^现在是 \d{2}:\d{2}。$/);
  assert.match(localTimeReply('今天几号') ?? '', /^今天是 /);
});

test('toHistory 过滤系统/主动/错误消息、只留最近 20 条、单条截断 4000 字并带本地时间标签', () => {
  const now = new Date('2026-01-01T00:01:40.000Z');
  const history: ChatMessage[] = Array.from({ length: 25 }, (_, index) =>
    message(String(index), index % 2 === 0 ? 'user' : 'assistant', `m${index}`),
  );
  history.push(message('90', 'assistant', '主动消息', { proactive: true }));
  history.push(message('91', 'assistant', '[错误] 请求失败'));

  const trimmed = toHistory(history, now);
  assert.equal(trimmed.length, 20);
  // 只给用户消息加时间标签；助手消息不加（否则模型会学着在回复里也带标签）。
  assert.equal(trimmed[0]?.content, 'm5');
  assert.match(trimmed[1]?.content ?? '', /^\[今天 \d{2}:\d{2}\] m6$/);
  assert.equal(trimmed[19]?.content.endsWith('m24'), true);
  assert.ok(trimmed.every((item) => item.role === 'user' || item.role === 'assistant'));

  const long = toHistory([message('1', 'user', 'x'.repeat(5000))], now);
  assert.equal((long[0]?.content ?? '').replace(/^\[[^\]]+\] /, '').length, 4000);

  // 没有 createdAt 的旧消息不加标签，内容原样。
  const unstamped = toHistory([{ ...message('2', 'user', '没有时间'), createdAt: '' }], now);
  assert.equal(unstamped[0]?.content, '没有时间');
});

test('演示模式 /api/chat 返回 SSE chunk → done', async () => {
  const response = await fetch(`${base()}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId: 'chat-sse-1', text: '你好', history: [] }),
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/);
  const body = await response.text();
  assert.match(body, /"type":"chunk"/);
  assert.match(body, /"type":"done"/);
});

test('/api/cancel 能中止流并正常收尾 done', async () => {
  const response = await fetch(`${base()}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId: 'chat-cancel-1', text: '你哄哄我', history: [] }),
  });
  assert.equal(response.status, 200);
  const reader = response.body?.getReader();
  assert.ok(reader);
  const decoder = new TextDecoder();
  let text = '';
  while (!text.includes('"type":"chunk"')) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }

  const cancelled = await fetch(`${base()}/api/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId: 'chat-cancel-1' }),
  });
  assert.equal(cancelled.status, 200);
  assert.equal(((await cancelled.json()) as { cancelled: boolean }).cancelled, true);

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  assert.match(text, /"type":"done"/);
});
