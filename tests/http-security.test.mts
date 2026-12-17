import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { LANGUAGE_DECKS } from '../server/language-decks.ts';

let child: ChildProcess;
let dir: string;
let port: number;
let ieltsRoot: string;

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

function openDb(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  // sidecar 也在用同一个 WAL 库；给测试连接加 busy_timeout，避免瞬时 checkpoint 锁。
  db.exec('pragma busy_timeout=5000');
  return db;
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
  ieltsRoot = path.join(dir, 'ielts-fixture');
  fs.mkdirSync(path.join(ieltsRoot, '剑15'), { recursive: true });
  fs.writeFileSync(path.join(ieltsRoot, '剑15', 'IELTS15_test1_audio1.mp3'), Buffer.from('abcd'));
  fs.writeFileSync(path.join(ieltsRoot, '剑15', '剑桥雅思真题15.pdf'), Buffer.from('%PDF-1.4\n'));
  fs.mkdirSync(path.join(dir, 'ielts-writing'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'ielts-writing', 'corpus.json'),
    JSON.stringify({
      version: 1,
      source: '测试素材',
      updatedAt: '2026-12-07T00:00:00.000Z',
      topics: [
        {
          id: 'education',
          title: 'Education',
          titleZh: '教育',
          blocks: [{ kind: 'point', level: 2, text: 'broaden knowledge' }],
        },
      ],
      words: [
        {
          id: 'w-education-01',
          categoryId: 'education',
          category: 'Education',
          categoryZh: '教育类',
          en: 'curriculum',
          zh: '课程体系',
        },
      ],
      patterns: [
        {
          id: 'p-001',
          fnZh: '重要',
          fn: 'Importance',
          pattern: '___ be of paramount importance',
          usage: '极重要',
          example: 'Education is of paramount importance.',
        },
      ],
    }),
    'utf8',
  );
  child = spawn(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', path.join(process.cwd(), 'server', 'index.mts')],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: String(port),
        PERSONA_DATA_DIR: dir,
        IELTS_ROOT: ieltsRoot,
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

test('数据目录没有 persona.md 时回退到 persona.example.md', async () => {
  const response = await fetch(`http://127.0.0.1:${port}/api/persona`);
  assert.equal(response.status, 200);
  const body = (await response.json()) as { text: string; path: string };
  assert.match(body.path, /persona\.example\.md$/);
  assert.match(body.text, /通用人设示例/);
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

test('本机但端口不对的 Origin 返回 403', async () => {
  const response = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    headers: { Origin: `http://127.0.0.1:${(port + 1) % 65535}` },
  });
  assert.equal(response.status, 403);
});

test('本服务自己的 Origin 放行', async () => {
  const response = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    headers: { Origin: `http://127.0.0.1:${port}` },
  });
  assert.equal(response.status, 200);
});

test('POST /api/settings 传数组返回 400', async () => {
  const response = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '[]',
  });
  assert.equal(response.status, 400);
});

test('POST /api/chat 超长文本返回 400', async () => {
  const response = await fetch(`http://127.0.0.1:${port}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId: 'r1', text: 'a'.repeat(9000), history: [] }),
  });
  assert.equal(response.status, 400);
});

test('POST /api/chat 历史超过 100 条也照常回复（只取最近 20 条，不再 400）', async () => {
  const now = Date.now();
  const history = Array.from({ length: 150 }, (_, index) => ({
    id: `h-${index}`,
    role: index % 2 === 0 ? 'user' : 'assistant',
    content: `第 ${index} 条`,
    createdAt: new Date(now - (150 - index) * 1000).toISOString(),
  }));
  const response = await fetch(`http://127.0.0.1:${port}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId: 'r-hist', text: '你好', history }),
  });
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.match(body, /"type":"done"/);
});

test('POST /api/chat 历史超过 500 条仍然 400（体积护栏）', async () => {
  const now = Date.now();
  const history = Array.from({ length: 501 }, (_, index) => ({
    role: 'user',
    content: `m${index}`,
    createdAt: new Date(now - 1000).toISOString(),
  }));
  const response = await fetch(`http://127.0.0.1:${port}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId: 'r-hist2', text: '你好', history }),
  });
  assert.equal(response.status, 400);
});

test('POST /api/language/review 评分越界返回 400', async () => {
  const response = await fetch(`http://127.0.0.1:${port}/api/language/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cardId: 'x', rating: 5 }),
  });
  assert.equal(response.status, 400);
});

test('POST /api/actions/confirm 缺 id 返回 400', async () => {
  const response = await fetch(`http://127.0.0.1:${port}/api/actions/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(response.status, 400);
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

test('自动备份每天一份；恢复只登记请求，重启前不动数据', async () => {
  const listed = await fetch(`http://127.0.0.1:${port}/api/backups`);
  assert.equal(listed.status, 200);
  const body = (await listed.json()) as {
    backups: Array<{ name: string; kind: string; bytes: number }>;
  };
  const auto = body.backups.find((item) => item.kind === 'auto');
  assert.ok(auto, '启动时应生成当天自动备份');
  assert.match(auto.name, /^auto-\d{4}-\d{2}-\d{2}$/);

  const staged = await fetch(`http://127.0.0.1:${port}/api/backup/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: auto.name }),
  });
  assert.equal(staged.status, 200);
  const stagedBody = (await staged.json()) as { restartRequired: boolean; name: string };
  assert.equal(stagedBody.restartRequired, true);
  assert.equal(stagedBody.name, auto.name);
  assert.ok(fs.existsSync(path.join(dir, 'restore-pending.json')));

  const rejected = await fetch(`http://127.0.0.1:${port}/api/backup/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '../escape' }),
  });
  assert.equal(rejected.status, 400);
});

test('首次引导状态：新数据从 0 开始，完成后为 1，重置只改回 0 且保留其他设置', async () => {
  const initial = (await (await fetch(`http://127.0.0.1:${port}/api/settings`)).json()) as {
    onboardingVersion: number;
    onboardingForce?: boolean;
  };
  assert.equal(initial.onboardingVersion, 0);
  assert.equal(initial.onboardingForce, false);

  const savedResponse = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: '测试用户', aiName: '助手', onboardingVersion: 1 }),
  });
  assert.equal(savedResponse.status, 200);
  assert.equal(((await savedResponse.json()) as { onboardingVersion: number }).onboardingVersion, 1);

  const resetResponse = await fetch(`http://127.0.0.1:${port}/api/onboarding/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(resetResponse.status, 200);
  const afterReset = (await resetResponse.json()) as {
    onboardingVersion: number;
    userName: string;
    aiName: string;
  };
  assert.equal(afterReset.onboardingVersion, 0);
  // 只重置引导状态，不删用户资料/聊天/Key。
  assert.equal(afterReset.userName, '测试用户');
  assert.equal(afterReset.aiName, '助手');
});

test('经期历史持久化、中位数预测、日历只读虚拟事件与增删改', async () => {
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  async function post(pathname: string, body: unknown) {
    return fetch(`http://127.0.0.1:${port}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  const saved = await post('/api/settings', {
    userGender: 'female',
    periodEnabled: true,
    periodReminderEnabled: true,
    periodCycleDays: 28,
    periodLengthDays: 5,
  });
  assert.equal(saved.status, 200);
  const savedSettings = (await saved.json()) as {
    periodEnabled: boolean;
    periodReminderEnabled: boolean;
    periodCycleDays: number;
    periodLengthDays: number;
  };
  assert.equal(savedSettings.periodEnabled, true);
  assert.equal(savedSettings.periodReminderEnabled, true);
  assert.equal(savedSettings.periodCycleDays, 28);
  assert.equal(savedSettings.periodLengthDays, 5);

  for (const [startDate, endDate] of [
    ['2026-09-06', '2026-09-10'],
    ['2026-10-04', '2026-10-08'],
    ['2026-11-01', '2026-11-05'],
  ]) {
    const response = await post('/api/cycle/create', { startDate, endDate });
    assert.equal(response.status, 200);
  }

  const cycleResponse = await fetch(`http://127.0.0.1:${port}/api/cycle`);
  assert.equal(cycleResponse.status, 200);
  const cycle = (await cycleResponse.json()) as {
    periods: Array<{ id: string; startDate: string; endDate: string }>;
    state: {
      lastStart: string;
      nextStart: string;
      cycleSampleCount: number;
      medianCycleDays: number;
      predictionSource: string;
    };
  };
  assert.equal(cycle.periods.length, 3);
  // 倒序返回，最新在前。
  assert.equal(cycle.periods[0]?.startDate, '2026-11-01');
  assert.equal(cycle.state.lastStart, '2026-11-01');
  let expectedNextStart = '2026-11-29';
  while (expectedNextStart < todayKey) {
    const next = new Date(`${expectedNextStart}T12:00:00`);
    next.setDate(next.getDate() + 28);
    expectedNextStart = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(
      next.getDate(),
    ).padStart(2, '0')}`;
  }
  assert.equal(cycle.state.nextStart, expectedNextStart);
  assert.equal(cycle.state.cycleSampleCount, 2);
  assert.equal(cycle.state.medianCycleDays, 28);
  assert.equal(cycle.state.predictionSource, 'history');

  // 旧字段 periodLastStart 跟随历史里的最近一次开始日。
  const settingsAfter = (await (await fetch(`http://127.0.0.1:${port}/api/settings`)).json()) as {
    periodLastStart: string;
  };
  assert.equal(settingsAfter.periodLastStart, '2026-11-01');

  const response = await fetch(
    `http://127.0.0.1:${port}/api/calendar?start=2026-11-01T00:00:00.000Z&end=2026-12-31T00:00:00.000Z`,
  );
  assert.equal(response.status, 200);
  const snapshot = (await response.json()) as {
    events: Array<{ id: string; source: string; startAt: string; endAt: string; title: string }>;
  };
  const cycleEvents = snapshot.events.filter((event) => event.source === 'cycle');
  // 预测事件只显示今天及以后；昨天（11-29）在今天会被过滤掉，不能写死三条。
  const expectedCycle = [['2026-11-01', '2026-11-06', '经期']];
  if ('2026-11-29' >= todayKey) expectedCycle.push(['2026-11-29', '2026-12-04', '预计经期']);
  if ('2026-12-27' >= todayKey) expectedCycle.push(['2026-12-27', '2027-01-01', '预计经期']);
  assert.deepEqual(
    cycleEvents.map((event) => [event.startAt, event.endAt, event.title]),
    expectedCycle,
  );

  const firstId = cycle.periods[2]?.id ?? '';
  const updated = await post('/api/cycle/update', { id: firstId, endDate: '2026-09-08' });
  assert.equal(updated.status, 200);
  const afterUpdate = (await updated.json()) as {
    periods: Array<{ startDate: string; endDate: string }>;
  };
  assert.equal(afterUpdate.periods.find((item) => item.startDate === '2026-09-06')?.endDate, '2026-09-08');

  const removed = await post('/api/cycle/delete', { id: firstId });
  assert.equal(removed.status, 200);
  assert.equal(((await removed.json()) as { periods: unknown[] }).periods.length, 2);

  const cleared = await post('/api/cycle/clear', {});
  assert.equal(cleared.status, 200);
  const clearedSnapshot = (await cleared.json()) as {
    periods: unknown[];
    state: { lastStart: string | null; nextStart: string | null };
  };
  assert.deepEqual(clearedSnapshot.periods, []);
  assert.equal(clearedSnapshot.state.lastStart, null);
  assert.equal(clearedSnapshot.state.nextStart, null);
  const clearedSettings = (await (await fetch(`http://127.0.0.1:${port}/api/settings`)).json()) as {
    periodLastStart: string;
  };
  assert.equal(clearedSettings.periodLastStart, '');
});

test('随记：隐藏条目只在本地，可见性可切换，删除后不残留，导出包含随记', async () => {
  async function post(pathname: string, body: unknown) {
    return fetch(`http://127.0.0.1:${port}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  const hiddenResponse = await post('/api/notes/create', {
    text: '别让 AI 看到：测试惊喜',
    visible: false,
  });
  assert.equal(hiddenResponse.status, 200);
  const hiddenSnapshot = (await hiddenResponse.json()) as {
    notes: Array<{ id: string; text: string; visible: boolean }>;
    visibleCount: number;
  };
  assert.equal(hiddenSnapshot.notes.length, 1);
  assert.equal(hiddenSnapshot.notes[0]?.visible, false);
  assert.equal(hiddenSnapshot.visibleCount, 0);

  const visibleResponse = await post('/api/notes/create', { text: '今天买了草莓' });
  const visibleSnapshot = (await visibleResponse.json()) as {
    notes: Array<{ id: string; text: string; visible: boolean }>;
    visibleCount: number;
  };
  assert.equal(visibleSnapshot.notes.length, 2);
  // 最新在前；默认“被 AI 看见”。
  assert.equal(visibleSnapshot.notes[0]?.text, '今天买了草莓');
  assert.equal(visibleSnapshot.notes[0]?.visible, true);
  assert.equal(visibleSnapshot.visibleCount, 1);

  const listed = (await (await fetch(`http://127.0.0.1:${port}/api/notes`)).json()) as {
    notes: unknown[];
  };
  assert.equal(listed.notes.length, 2);

  const hiddenId = hiddenSnapshot.notes[0]?.id ?? '';
  const toggled = await post('/api/notes/update', { id: hiddenId, visible: true });
  assert.equal(toggled.status, 200);
  assert.equal(((await toggled.json()) as { visibleCount: number }).visibleCount, 2);

  const removed = await post('/api/notes/delete', { id: hiddenId });
  assert.equal(removed.status, 200);
  const afterDelete = (await removed.json()) as {
    notes: Array<{ text: string }>;
    visibleCount: number;
  };
  assert.equal(afterDelete.notes.length, 1);
  assert.equal(afterDelete.notes[0]?.text, '今天买了草莓');
  assert.equal(afterDelete.visibleCount, 1);

  const exportedResult = (await (await fetch(`http://127.0.0.1:${port}/api/export`)).json()) as {
    path: string;
  };
  const exported = JSON.parse(fs.readFileSync(exportedResult.path, 'utf8')) as {
    version: number;
    notes: { notes: Array<{ text: string }> };
    actions: { actions: Array<{ kind: string; status: string }> };
  };
  assert.equal(exported.version, 5);
  assert.equal(exported.notes.notes.length, 1);
  assert.doesNotMatch(JSON.stringify(exported.notes), /测试惊喜/);
  assert.equal(Array.isArray(exported.actions.actions), true);
});

test('行动账本：确认后才执行，取消不执行，重复确认拒绝', async () => {
  const db = openDb(path.join(dir, 'memory.sqlite'));
  const now = new Date().toISOString();
  const insert = db.prepare(
    `insert into action_log(id, kind, status, preview, payload_json, result_json, error, created_at, updated_at)
     values (?, ?, 'proposed', ?, ?, null, '', ?, ?)`,
  );
  insert.run(
    'act-task',
    'create_task',
    '创建任务「测试行动」',
    JSON.stringify({
      title: '测试行动',
      notes: '',
      dueAt: null,
      durationMin: 0,
      priority: 0,
      remind: true,
    }),
    now,
    now,
  );
  insert.run(
    'act-mem',
    'save_memory',
    '记住：用户喜欢草莓',
    JSON.stringify({ text: '用户喜欢草莓', kind: 'fact', tags: [], sensitivity: 'normal', r18: false }),
    now,
    now,
  );
  insert.run(
    'act-cancel',
    'create_task',
    '创建任务「不要执行」',
    JSON.stringify({ title: '不要执行' }),
    now,
    now,
  );
  db.close();

  async function post(pathname: string, body: unknown) {
    return fetch(`http://127.0.0.1:${port}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  const confirmed = await post('/api/actions/confirm', { id: 'act-task' });
  assert.equal(confirmed.status, 200);
  const confirmedBody = (await confirmed.json()) as {
    action: { status: string };
    message: string;
  };
  assert.equal(confirmedBody.action.status, 'confirmed');
  assert.match(confirmedBody.message, /测试行动/);

  const schedule = (await (await fetch(`http://127.0.0.1:${port}/api/schedule`)).json()) as {
    tasks: Array<{ title: string }>;
  };
  assert.equal(schedule.tasks.some((task) => task.title === '测试行动'), true);

  const again = await post('/api/actions/confirm', { id: 'act-task' });
  assert.equal(again.status, 400);

  const cancelled = await post('/api/actions/cancel', { id: 'act-cancel' });
  assert.equal(cancelled.status, 200);
  const afterCancel = (await cancelled.json()) as {
    actions: Array<{ id: string; status: string }>;
  };
  assert.equal(afterCancel.actions.find((action) => action.id === 'act-cancel')?.status, 'cancelled');
  const scheduleAfterCancel = (await (await fetch(`http://127.0.0.1:${port}/api/schedule`)).json()) as {
    tasks: Array<{ title: string }>;
  };
  assert.equal(scheduleAfterCancel.tasks.some((task) => task.title === '不要执行'), false);

  const memoryConfirmed = await post('/api/actions/confirm', { id: 'act-mem' });
  assert.equal(memoryConfirmed.status, 200);
  const memory = (await (await fetch(`http://127.0.0.1:${port}/api/memory`)).json()) as {
    cards: Array<{ text: string }>;
  };
  assert.equal(memory.cards.some((card) => card.text === '用户喜欢草莓'), true);

  const list = (await (await fetch(`http://127.0.0.1:${port}/api/actions?limit=10`)).json()) as {
    actions: Array<{ id: string; status: string }>;
  };
  assert.equal(list.actions.length, 3);
});

test('行动账本：完成/改期/删除任务与改/删单次日程都在确认后才写入', async () => {
  async function post(pathname: string, body: unknown) {
    return fetch(`http://127.0.0.1:${port}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  const createdMove = (await (
    await post('/api/schedule/create', { title: '测试改期', dueAt: '2026-11-20T02:00:00.000Z' })
  ).json()) as { tasks: Array<{ id: string; title: string }> };
  const moveTaskId = createdMove.tasks.find((task) => task.title === '测试改期')?.id ?? '';
  assert.ok(moveTaskId);

  const createdDone = (await (await post('/api/schedule/create', { title: '测试完成' })).json()) as {
    tasks: Array<{ id: string; title: string }>;
  };
  const doneTaskId = createdDone.tasks.find((task) => task.title === '测试完成')?.id ?? '';
  assert.ok(doneTaskId);

  const createdEvent = (await (
    await post('/api/calendar/create', {
      title: '测试日程',
      startAt: '2026-12-01T10:00:00+08:00',
      endAt: '2026-12-01T11:00:00+08:00',
    })
  ).json()) as { id: string };
  assert.ok(createdEvent.id);

  const createdRecurring = (await (
    await post('/api/calendar/create', {
      title: '测试重复日程',
      startAt: '2026-12-02T10:00:00+08:00',
      endAt: '2026-12-02T11:00:00+08:00',
      recurrence: 'weekly',
    })
  ).json()) as { id: string };
  assert.ok(createdRecurring.id);

  const db = openDb(path.join(dir, 'memory.sqlite'));
  const now = new Date().toISOString();
  const insert = db.prepare(
    `insert into action_log(id, kind, status, preview, payload_json, result_json, error, created_at, updated_at)
     values (?, ?, 'proposed', ?, ?, null, '', ?, ?)`,
  );
  insert.run(
    'act-reschedule',
    'reschedule_task',
    '改期「测试改期」',
    JSON.stringify({
      taskId: moveTaskId,
      title: '测试改期',
      fromDueAt: '2026-11-20T02:00:00.000Z',
      toDueAt: '2026-11-21T07:00:00.000Z',
    }),
    now,
    now,
  );
  insert.run(
    'act-done',
    'complete_task',
    '完成任务「测试完成」',
    JSON.stringify({ taskId: doneTaskId, title: '测试完成', dueAt: null }),
    now,
    now,
  );
  insert.run(
    'act-stale',
    'reschedule_task',
    '改期「测试完成」',
    JSON.stringify({
      taskId: doneTaskId,
      title: '测试完成',
      fromDueAt: null,
      toDueAt: '2026-11-22T07:00:00.000Z',
    }),
    now,
    now,
  );
  insert.run(
    'act-event',
    'update_calendar_event',
    '修改日程「测试日程」',
    JSON.stringify({
      eventId: createdEvent.id,
      title: '测试日程',
      oldStartAt: '2026-12-01T02:00:00.000Z',
      oldEndAt: '2026-12-01T03:00:00.000Z',
      startAt: '2026-12-03T02:00:00.000Z',
      endAt: '2026-12-03T03:00:00.000Z',
      allDay: false,
      newTitle: '测试日程（改）',
    }),
    now,
    now,
  );
  insert.run(
    'act-recurring',
    'update_calendar_event',
    '修改日程「测试重复日程」',
    JSON.stringify({
      eventId: createdRecurring.id,
      title: '测试重复日程',
      startAt: '2026-12-04T02:00:00.000Z',
      endAt: '2026-12-04T03:00:00.000Z',
      allDay: false,
    }),
    now,
    now,
  );
  db.close();

  const rescheduled = await post('/api/actions/confirm', { id: 'act-reschedule' });
  assert.equal(rescheduled.status, 200);
  const afterReschedule = (await (
    await fetch(`http://127.0.0.1:${port}/api/schedule`)
  ).json()) as { tasks: Array<{ id: string; dueAt: string | null }> };
  assert.equal(
    afterReschedule.tasks.find((task) => task.id === moveTaskId)?.dueAt,
    '2026-11-21T07:00:00.000Z',
  );

  const completed = await post('/api/actions/confirm', { id: 'act-done' });
  assert.equal(completed.status, 200);
  const afterDone = (await (await fetch(`http://127.0.0.1:${port}/api/schedule`)).json()) as {
    tasks: Array<{ id: string; status: string }>;
  };
  assert.equal(afterDone.tasks.find((task) => task.id === doneTaskId)?.status, 'done');

  // 提议之后任务被完成：确认时必须失败，而不是悄悄改一条已完成任务。
  const stale = await post('/api/actions/confirm', { id: 'act-stale' });
  assert.equal(stale.status, 400);
  const staleBody = (await stale.json()) as { action: { status: string; error: string } };
  assert.equal(staleBody.action.status, 'failed');
  assert.match(staleBody.action.error, /待办/);

  const eventConfirmed = await post('/api/actions/confirm', { id: 'act-event' });
  assert.equal(eventConfirmed.status, 200);
  const calendar = (await (
    await fetch(`http://127.0.0.1:${port}/api/calendar?start=2026-12-01&end=2026-12-05`)
  ).json()) as { events: Array<{ title: string; startAt: string; endAt: string }> };
  const updatedEvent = calendar.events.find((event) => event.title === '测试日程（改）');
  assert.ok(updatedEvent);
  assert.equal(updatedEvent.startAt, '2026-12-03T02:00:00.000Z');
  assert.equal(updatedEvent.endAt, '2026-12-03T03:00:00.000Z');

  // 执行前再查一次重复规则，避免用旧参数改坏整条系列。
  const recurringConfirm = await post('/api/actions/confirm', { id: 'act-recurring' });
  assert.equal(recurringConfirm.status, 400);
  const recurringBody = (await recurringConfirm.json()) as {
    action: { status: string; error: string };
  };
  assert.equal(recurringBody.action.status, 'failed');
  assert.match(recurringBody.action.error, /重复日程/);

  // 删除：确认后真的删掉；取消不删；重复日程缺 scope 拒绝。
  const deleteTaskCreated = (await (await post('/api/schedule/create', { title: '测试删除任务' })).json()) as {
    tasks: Array<{ id: string; title: string }>;
  };
  const deleteTaskId = deleteTaskCreated.tasks.find((task) => task.title === '测试删除任务')?.id ?? '';
  assert.ok(deleteTaskId);

  const deleteEventCreated = (await (
    await post('/api/calendar/create', {
      title: '测试删除日程',
      startAt: '2026-12-06T10:00:00+08:00',
      endAt: '2026-12-06T11:00:00+08:00',
    })
  ).json()) as { id: string };
  assert.ok(deleteEventCreated.id);

  const cancelTaskCreated = (await (await post('/api/schedule/create', { title: '测试取消删除' })).json()) as {
    tasks: Array<{ id: string; title: string }>;
  };
  const cancelTaskId = cancelTaskCreated.tasks.find((task) => task.title === '测试取消删除')?.id ?? '';
  assert.ok(cancelTaskId);

  const db2 = openDb(path.join(dir, 'memory.sqlite'));
  const insert2 = db2.prepare(
    `insert into action_log(id, kind, status, preview, payload_json, result_json, error, created_at, updated_at)
     values (?, ?, 'proposed', ?, ?, null, '', ?, ?)`,
  );
  insert2.run(
    'act-delete-task',
    'delete_task',
    '删除任务「测试删除任务」',
    JSON.stringify({ taskId: deleteTaskId, title: '测试删除任务', dueAt: null }),
    now,
    now,
  );
  insert2.run(
    'act-delete-event',
    'delete_calendar_event',
    '删除日程「测试删除日程」',
    JSON.stringify({
      eventId: deleteEventCreated.id,
      title: '测试删除日程',
      startAt: '2026-12-06T02:00:00.000Z',
      allDay: false,
    }),
    now,
    now,
  );
  insert2.run(
    'act-cancel-delete',
    'delete_task',
    '删除任务「测试取消删除」',
    JSON.stringify({ taskId: cancelTaskId, title: '测试取消删除', dueAt: null }),
    now,
    now,
  );
  insert2.run(
    'act-delete-recurring',
    'delete_calendar_event',
    '删除日程「测试重复日程」',
    JSON.stringify({ eventId: createdRecurring.id, title: '测试重复日程' }),
    now,
    now,
  );
  insert2.run(
    'act-recurring-update',
    'update_calendar_event',
    '修改日程「测试重复日程」（仅这一次 · 12/02 10:00）',
    JSON.stringify({
      eventId: createdRecurring.id,
      title: '测试重复日程',
      scope: 'occurrence',
      occurrenceStart: '2026-12-02T02:00:00.000Z',
      startAt: '2026-12-02T06:00:00.000Z',
      endAt: '2026-12-02T07:00:00.000Z',
      allDay: false,
    }),
    now,
    now,
  );
  insert2.run(
    'act-recurring-following',
    'delete_calendar_event',
    '删除日程「测试重复日程」（此后所有 · 从 12/09 10:00 起）',
    JSON.stringify({
      eventId: createdRecurring.id,
      title: '测试重复日程',
      scope: 'following',
      occurrenceStart: '2026-12-09T02:00:00.000Z',
    }),
    now,
    now,
  );
  db2.close();

  const deleteTaskConfirmed = await post('/api/actions/confirm', { id: 'act-delete-task' });
  assert.equal(deleteTaskConfirmed.status, 200);
  const scheduleAfterDelete = (await (
    await fetch(`http://127.0.0.1:${port}/api/schedule`)
  ).json()) as { tasks: Array<{ id: string }> };
  assert.equal(scheduleAfterDelete.tasks.some((task) => task.id === deleteTaskId), false);

  const deleteEventConfirmed = await post('/api/actions/confirm', { id: 'act-delete-event' });
  assert.equal(deleteEventConfirmed.status, 200);
  const calendarAfterDelete = (await (
    await fetch(`http://127.0.0.1:${port}/api/calendar?start=2026-12-05&end=2026-12-08`)
  ).json()) as { events: Array<{ title: string }> };
  assert.equal(calendarAfterDelete.events.some((event) => event.title === '测试删除日程'), false);

  const cancelDelete = await post('/api/actions/cancel', { id: 'act-cancel-delete' });
  assert.equal(cancelDelete.status, 200);
  const scheduleAfterCancelDelete = (await (
    await fetch(`http://127.0.0.1:${port}/api/schedule`)
  ).json()) as { tasks: Array<{ id: string }> };
  assert.equal(scheduleAfterCancelDelete.tasks.some((task) => task.id === cancelTaskId), true);

  const deleteRecurring = await post('/api/actions/confirm', { id: 'act-delete-recurring' });
  assert.equal(deleteRecurring.status, 400);
  const deleteRecurringBody = (await deleteRecurring.json()) as {
    action: { status: string; error: string };
  };
  assert.equal(deleteRecurringBody.action.status, 'failed');
  assert.match(deleteRecurringBody.action.error, /重复日程/);

  // 重复日程按 scope 执行：仅这一次改时间，此后所有截断系列。
  const recurringUpdate = await post('/api/actions/confirm', { id: 'act-recurring-update' });
  assert.equal(recurringUpdate.status, 200);
  const afterRecurringUpdate = (await (
    await fetch(`http://127.0.0.1:${port}/api/calendar?start=2026-12-01&end=2026-12-22`)
  ).json()) as { events: Array<{ title: string; occurrenceStart: string }> };
  const thisOccurrence = afterRecurringUpdate.events.find(
    (event) => event.title === '测试重复日程' && event.occurrenceStart.startsWith('2026-12-02'),
  );
  assert.equal(thisOccurrence?.occurrenceStart, '2026-12-02T06:00:00.000Z');
  const nextOccurrence = afterRecurringUpdate.events.find(
    (event) => event.title === '测试重复日程' && event.occurrenceStart.startsWith('2026-12-09'),
  );
  assert.equal(nextOccurrence?.occurrenceStart, '2026-12-09T02:00:00.000Z');

  const followingDelete = await post('/api/actions/confirm', { id: 'act-recurring-following' });
  assert.equal(followingDelete.status, 200);
  const afterFollowing = (await (
    await fetch(`http://127.0.0.1:${port}/api/calendar?start=2026-12-01&end=2027-02-01`)
  ).json()) as { events: Array<{ title: string; occurrenceStart: string }> };
  const recurringAfter = afterFollowing.events.filter((event) => event.title === '测试重复日程');
  assert.equal(recurringAfter.some((event) => event.occurrenceStart >= '2026-12-09'), false);
  assert.equal(
    recurringAfter.some((event) => event.occurrenceStart.startsWith('2026-12-02')),
    true,
  );

  // 整个系列：按位移改时间，系列锚点日期（12/03）不变。
  const wholeCreated = (await (
    await post('/api/calendar/create', {
      title: '测试整体重复',
      startAt: '2026-12-03T10:00:00+08:00',
      endAt: '2026-12-03T11:00:00+08:00',
      recurrence: 'weekly',
    })
  ).json()) as { id: string };
  const db3 = openDb(path.join(dir, 'memory.sqlite'));
  db3
    .prepare(
      `insert into action_log(id, kind, status, preview, payload_json, result_json, error, created_at, updated_at)
       values (?, ?, 'proposed', ?, ?, null, '', ?, ?)`,
    )
    .run(
      'act-recurring-all',
      'update_calendar_event',
      '修改日程「测试整体重复」（整个系列）',
      JSON.stringify({
        eventId: wholeCreated.id,
        title: '测试整体重复',
        scope: 'all',
        startAt: '2026-12-03T06:00:00.000Z',
        endAt: '2026-12-03T07:00:00.000Z',
        allDay: false,
      }),
      now,
      now,
    );
  db3.close();
  const wholeConfirm = await post('/api/actions/confirm', { id: 'act-recurring-all' });
  assert.equal(wholeConfirm.status, 200);
  const wholeCalendar = (await (
    await fetch(`http://127.0.0.1:${port}/api/calendar?start=2026-12-01&end=2026-12-20`)
  ).json()) as { events: Array<{ title: string; occurrenceStart: string }> };
  assert.deepEqual(
    wholeCalendar.events
      .filter((event) => event.title === '测试整体重复')
      .map((event) => event.occurrenceStart),
    [
      '2026-12-03T06:00:00.000Z',
      '2026-12-10T06:00:00.000Z',
      '2026-12-17T06:00:00.000Z',
    ],
  );
});

test('外语：设置、队列、复习、导入与删除', async () => {
  async function post(pathname: string, body: unknown) {
    return fetch(`http://127.0.0.1:${port}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }
  async function get<T>(pathname: string): Promise<T> {
    return (await (await fetch(`http://127.0.0.1:${port}${pathname}`)).json()) as T;
  }

  const initial = await get<{
    settings: { configured: boolean; deck: string };
    decks: Array<{ id: string; count: number }>;
    stats: { newCount: number };
  }>('/api/language');
  assert.equal(initial.settings.configured, false);
  assert.equal(initial.decks.length, LANGUAGE_DECKS.length);
  assert.equal(initial.decks.find((deck) => deck.id === 'ielts')?.count, 1625);
  assert.equal(
    (initial.decks.find((deck) => deck.id === 'ja-n5') as { language?: string } | undefined)
      ?.language,
    'ja',
  );

  const phrasebank = await get<{
    phrases: Array<{ id: string; section: string; cue: string; pattern: string; example: string }>;
  }>('/api/language/phrasebank');
  assert.equal(phrasebank.phrases.length, 52);
  assert.equal(new Set(phrasebank.phrases.map((phrase) => phrase.id)).size, 52);
  assert.ok(
    phrasebank.phrases.every(
      (phrase) => phrase.section && phrase.cue && phrase.pattern && phrase.example,
    ),
  );
  assert.equal(initial.stats.newCount, 20);

  const saved = await post('/api/language/settings', {
    deck: 'daily',
    dailyNew: 3,
    dailyReview: 5,
    showPhonetic: true,
    configured: true,
  });
  assert.equal(saved.status, 200);
  const savedBody = (await saved.json()) as {
    settings: { configured: boolean; deck: string };
    stats: { newCount: number };
  };
  assert.equal(savedBody.settings.configured, true);
  assert.equal(savedBody.settings.deck, 'daily');
  // 统计只算当前词表（daily 12 词），不是全部词卡的 32 个。
  assert.equal(savedBody.stats.newCount, 12);

  // 首屏 state：一次返回设置/词表/统计/队列/分组/今日/词库。
  const state = await get<{
    queue: unknown[];
    groups: unknown[];
    cards: unknown[];
    today: { language: string };
    settings: { deck: string };
  }>('/api/language/state');
  assert.equal(state.settings.deck, 'daily');
  assert.equal(state.queue.length, 3);
  assert.equal(state.today.language, 'en');
  assert.ok(state.cards.length >= 12);

  const queue = await get<{ cards: Array<{ id: string; state: string }> }>('/api/language/queue');
  assert.equal(queue.cards.length, 3);
  assert.equal(queue.cards[0].state, 'new');
  const cardId = queue.cards[0].id;

  const review = await post('/api/language/review', { cardId, rating: 3 });
  assert.equal(review.status, 200);
  const reviewBody = (await review.json()) as {
    card: { state: string };
    stats: { todayNew: number; learnedCount: number };
  };
  assert.equal(reviewBody.card.state, 'review');
  assert.equal(reviewBody.stats.todayNew, 1);
  assert.equal(reviewBody.stats.learnedCount, 1);

  const badRating = await post('/api/language/review', { cardId, rating: 9 });
  assert.equal(badRating.status, 400);

  const reviewQueue = await get<{ cards: Array<{ id: string; state: string }> }>(
    '/api/language/queue?mode=review',
  );
  assert.ok(reviewQueue.cards.some((item) => item.id === cardId));
  const extraQueue = await get<{ cards: Array<{ state: string }> }>(
    '/api/language/queue?mode=extra',
  );
  // 一组不拆：extra 先把第一组剩下的 2 个新词续完，不另开第二组。
  assert.equal(extraQueue.cards.length, 2);
  assert.ok(extraQueue.cards.every((item) => item.state === 'new'));

  const groups = await get<{
    groups: Array<{ number: number; label: string; total: number; learned: number }>;
  }>('/api/language/groups');
  assert.equal(groups.groups.length, 1);
  assert.equal(groups.groups[0].label, '第一组');
  assert.equal(groups.groups[0].total, 3);
  assert.equal(groups.groups[0].learned, 1);

  const groupQueue = await get<{ cards: Array<{ id: string }> }>(
    '/api/language/queue?mode=review&group=1',
  );
  assert.equal(groupQueue.cards.length, 3);
  assert.ok(groupQueue.cards.some((item) => item.id === cardId));

  const added = await post('/api/language/add', { lemma: 'hello', meaning: '你好' });
  assert.equal(added.status, 200);
  const duplicate = await post('/api/language/add', { lemma: 'hello', meaning: '你好' });
  assert.equal(duplicate.status, 400);

  const imported = await post('/api/language/import', {
    words: [
      { lemma: 'Hello', meaning: '喂' },
      { lemma: 'world', meaning: '世界' },
    ],
  });
  assert.equal(imported.status, 200);
  const importedBody = (await imported.json()) as { added: number; skipped: number };
  assert.equal(importedBody.added, 1);
  assert.equal(importedBody.skipped, 1);

  const deckResponse = await post('/api/language/decks', { name: 'HTTP 词表' });
  assert.equal(deckResponse.status, 200);
  const deckBody = (await deckResponse.json()) as {
    deck: { id: string; name: string; builtin: boolean };
    snapshot: { decks: Array<{ id: string; name: string; count: number }> };
  };
  assert.equal(deckBody.deck.name, 'HTTP 词表');
  assert.equal(deckBody.deck.builtin, false);
  assert.ok(deckBody.snapshot.decks.some((deck) => deck.id === deckBody.deck.id));

  const previewResponse = await post('/api/language/import/preview', {
    text: 'alpha,阿尔法\nbeta,贝塔\nbeta,重复',
    deck: deckBody.deck.id,
  });
  assert.equal(previewResponse.status, 200);
  const previewBody = (await previewResponse.json()) as {
    deck: string;
    summary: { total: number; ok: number; duplicate: number; invalid: number };
  };
  assert.equal(previewBody.deck, deckBody.deck.id);
  assert.equal(previewBody.summary.total, 3);
  assert.equal(previewBody.summary.ok, 2);
  assert.equal(previewBody.summary.duplicate, 1);

  const textImport = await post('/api/language/import', {
    text: 'alpha,阿尔法\nbeta,贝塔\nbeta,重复',
    deck: deckBody.deck.id,
  });
  assert.equal(textImport.status, 200);
  const textImportBody = (await textImport.json()) as {
    added: number;
    skipped: number;
    snapshot: { decks: Array<{ id: string; count: number }> };
  };
  assert.equal(textImportBody.added, 2);
  assert.equal(textImportBody.skipped, 1);
  assert.equal(
    textImportBody.snapshot.decks.find((deck) => deck.id === deckBody.deck.id)?.count,
    2,
  );

  // .xlsx 直接预览：走服务端最小解析器，不要求前端转 CSV。
  const xlsxBase64 = fs.readFileSync('tests/fixtures/words.xlsx').toString('base64');
  const xlsxPreview = await post('/api/language/import/preview', {
    file: { name: 'words.xlsx', base64: xlsxBase64 },
    deck: deckBody.deck.id,
  });
  assert.equal(xlsxPreview.status, 200);
  const xlsxBody = (await xlsxPreview.json()) as {
    summary: { total: number; ok: number };
    rows: Array<{ lemma: string; phonetic: string }>;
  };
  assert.equal(xlsxBody.summary.total, 3);
  assert.equal(xlsxBody.summary.ok, 3);
  assert.equal(xlsxBody.rows.find((row) => row.lemma === 'apple')?.phonetic, '/ˈæpl/');

  // 自定义词表重命名 / 删除。
  const renamed = await post('/api/language/decks/update', {
    id: deckBody.deck.id,
    name: 'HTTP 词表改名',
  });
  assert.equal(renamed.status, 200);
  const renamedBody = (await renamed.json()) as {
    deck: { name: string };
    snapshot: { decks: Array<{ id: string; name: string }> };
  };
  assert.equal(renamedBody.deck.name, 'HTTP 词表改名');
  assert.ok(renamedBody.snapshot.decks.some((deck) => deck.name === 'HTTP 词表改名'));
  const builtinRename = await post('/api/language/decks/update', {
    id: 'ielts',
    name: '不能改',
  });
  assert.equal(builtinRename.status, 400);

  // 阅读/写作只对雅思词表开放：当前是 daily，先确认会被拒绝。
  const wrongDeckReading = await post('/api/language/reading/generate', { level: 'B1' });
  assert.equal(wrongDeckReading.status, 400);
  const wrongDeckWriting = await get<{ error?: string }>('/api/language/writing/prompt');
  assert.match(wrongDeckWriting.error ?? '', /只对雅思/);

  const toIelts = await post('/api/language/settings', {
    deck: 'ielts',
    dailyNew: 3,
    dailyReview: 5,
    showPhonetic: true,
    configured: true,
  });
  assert.equal(toIelts.status, 200);

  // 听力专项：题面 + 判分 + 练习记录。
  const listening = await get<{
    drills: Array<{ id: string; section: number; questions: Array<{ id: string }> }>;
    attempts: unknown[];
  }>('/api/language/listening');
  assert.equal(listening.drills.length, 6);
  assert.equal(listening.drills[0].questions.length > 0, true);
  const listeningCheck = await post('/api/language/listening/check', {
    drillId: 'lis-s3-project',
    answers: { q1: '1', q2: '1', q3: '1', q4: '0', q5: '1', q6: '0' },
  });
  assert.equal(listeningCheck.status, 200);
  const listeningBody = (await listeningCheck.json()) as {
    result: { score: number; total: number; transcript: string };
    attempt: { id: string; title: string };
  };
  assert.equal(listeningBody.result.score, 6);
  assert.equal(listeningBody.result.total, 6);
  assert.match(listeningBody.result.transcript, /background research/);
  assert.ok(listeningBody.attempt.id);
  assert.equal(
    (await get<{ attempts: unknown[] }>('/api/language/listening')).attempts.length,
    1,
  );
  const missingListening = await post('/api/language/listening/check', {
    drillId: 'missing',
    answers: {},
  });
  assert.equal(missingListening.status, 400);

  // 阅读：演示模式走内置短文；判分只依赖服务端保存的题。
  const reading = await post('/api/language/reading/generate', { level: 'B1' });
  assert.equal(reading.status, 200);
  const readingBody = (await reading.json()) as {
    exercise: {
      id: string;
      source: string;
      questions: Array<{ answer: number }>;
    };
  };
  assert.equal(readingBody.exercise.source, 'builtin');
  const checked = await post('/api/language/reading/check', {
    id: readingBody.exercise.id,
    answers: readingBody.exercise.questions.map((question) => question.answer),
  });
  assert.equal(checked.status, 200);
  const checkedBody = (await checked.json()) as { score: number; total: number };
  assert.equal(checkedBody.total, readingBody.exercise.questions.length);
  assert.equal(checkedBody.score, checkedBody.total);

  // 写作：题目本地生成；批改在演示模式/无 Key 时明确报错，不假装批改。
  const writingPrompt = await get<{ prompt: { title: string; prompt: string } }>(
    '/api/language/writing/prompt',
  );
  assert.ok(writingPrompt.prompt.title);
  assert.ok(writingPrompt.prompt.prompt.length > 20);
  const writingFeedback = await post('/api/language/writing/feedback', {
    text: 'This is a short essay about learning English. It has enough words to pass the minimum check.',
    prompt: writingPrompt.prompt,
  });
  assert.equal(writingFeedback.status, 400);

  // 切回 daily，后续还按 daily 的词卡做删除断言。
  const backToDaily = await post('/api/language/settings', {
    deck: 'daily',
    dailyNew: 3,
    dailyReview: 5,
    showPhonetic: true,
    configured: true,
  });
  assert.equal(backToDaily.status, 200);

  // 今日编排：输入素材 + 输出本。演示模式只记录、不批改。
  const today = await get<{
    material: { id: string; title: string } | null;
    materialDone: boolean;
    outputPrompt: { title: string };
    outputDone: boolean;
  }>('/api/language/today');
  assert.ok(today.material);
  assert.equal(today.materialDone, false);
  assert.ok(today.outputPrompt.title);
  assert.equal(today.outputDone, false);

  const materials = await get<{ materials: Array<{ id: string; language: string }> }>(
    '/api/language/materials?language=en',
  );
  assert.equal(materials.materials.length, 40);
  assert.ok(materials.materials.every((item) => item.language === 'en'));
  const marked = await post('/api/language/materials/complete', {
    id: today.material.id,
    understood: 2,
  });
  assert.equal(marked.status, 200);
  assert.equal((await get<{ materialDone: boolean }>('/api/language/today')).materialDone, true);

  // 只标记“听过”也算输入完成；read 仍为 false。
  const todayMaterial = today.material;
  assert.ok(todayMaterial);
  const otherMaterial = materials.materials.find((item) => item.id !== todayMaterial.id);
  assert.ok(otherMaterial);
  const listenedOnly = await post('/api/language/materials/complete', {
    id: otherMaterial.id,
    listened: true,
  });
  assert.equal(listenedOnly.status, 200);
  const listenedBody = (await listenedOnly.json()) as {
    material: { listened: boolean; read: boolean; understood: number | null };
  };
  assert.equal(listenedBody.material.listened, true);
  assert.equal(listenedBody.material.read, false);
  assert.equal(listenedBody.material.understood, null);
  const emptyMark = await post('/api/language/materials/complete', { id: otherMaterial.id });
  assert.equal(emptyMark.status, 400);

  // 听力仿真已挪到日常英语；当前是 daily，应该能拿到 6 套。
  const dailyListening = await get<{ drills: unknown[] }>('/api/language/listening');
  assert.equal(dailyListening.drills.length, 6);

  const outputPrompt = await get<{ prompt: Record<string, unknown> }>(
    '/api/language/output/prompt?language=en',
  );
  const savedOutput = await post('/api/language/output', {
    language: 'en',
    prompt: outputPrompt.prompt,
    text: 'Today I stayed home and read a book. It was quiet.',
  });
  assert.equal(savedOutput.status, 200);
  const savedOutputBody = (await savedOutput.json()) as {
    graded: boolean;
    output: { feedback: null };
  };
  assert.equal(savedOutputBody.graded, false);
  assert.equal(savedOutputBody.output.feedback, null);
  const outputs = await get<{ outputs: unknown[] }>('/api/language/outputs?language=en');
  assert.equal(outputs.outputs.length, 1);
  assert.equal((await get<{ outputDone: boolean }>('/api/language/today')).outputDone, true);

  // 错误本：输出错句入卡，周复盘统计输入/输出，写入记忆候选。
  const errorCard = await post('/api/language/errors', {
    original: 'I go to store yesterday.',
    suggestion: 'I went to the store yesterday.',
    reason: '时态',
  });
  assert.equal(errorCard.status, 200);
  const errorBody = (await errorCard.json()) as {
    card: { id: string; tags: string[] };
    existed: boolean;
  };
  assert.equal(errorBody.existed, false);
  assert.ok(errorBody.card.tags.includes('output-error'));
  const errors = await get<{ errors: Array<{ kind: string; card: { id: string } }> }>(
    '/api/language/errors',
  );
  assert.ok(errors.errors.some((item) => item.kind === 'output' && item.card.id === errorBody.card.id));
  const weekly = await get<{
    inputs: number;
    readInputs: number;
    listenInputs: number;
    outputs: number;
    reviewed: number;
    weakCount: number;
  }>('/api/language/weekly?language=en');
  assert.equal(weekly.inputs, 2);
  assert.equal(weekly.readInputs, 1);
  assert.equal(weekly.listenInputs, 1);
  assert.equal(weekly.outputs, 1);
  assert.ok(weekly.weakCount >= 1);
  const archived = await post('/api/language/weekly/archive', {});
  assert.equal(archived.status, 200);
  assert.equal(((await archived.json()) as { saved: boolean }).saved, true);


  const deletedDeck = await post('/api/language/decks/delete', { id: deckBody.deck.id });
  assert.equal(deletedDeck.status, 200);
  const decksAfterDelete = await get<{ decks: Array<{ id: string }> }>('/api/language');
  assert.ok(!decksAfterDelete.decks.some((deck) => deck.id === deckBody.deck.id));
  const builtinDelete = await post('/api/language/decks/delete', { id: 'ielts' });
  assert.equal(builtinDelete.status, 400);

  const found = await get<{ cards: Array<{ id: string; lemma: string }> }>(
    '/api/language/cards?query=hello',
  );
  const hello = found.cards.find((item) => item.lemma === 'hello');
  assert.ok(hello);

  const removed = await post('/api/language/delete', { id: hello.id });
  assert.equal(removed.status, 200);
  const after = await get<{ cards: unknown[] }>('/api/language/cards?query=hello');
  assert.equal(after.cards.length, 0);
});

test('雅思本地真题：扫描、Range、练习记录、路径拒绝', async () => {
  const library = await raw('GET', '/api/ielts/library', {}, '');
  assert.equal(library.status, 200);
  const snapshot = JSON.parse(library.text) as {
    root: string;
    books: Array<{
      book: number;
      tests: Array<{
        sections: Array<{ id: string }>;
        writingPages: number[];
        writingPromptTask2: string;
      }>;
    }>;
  };
  assert.equal(snapshot.books[0].book, 15);
  assert.equal(snapshot.books[0].tests[0].sections[0].id, 'c15-t1-s1');
  assert.deepEqual(snapshot.books[0].tests[0].writingPages, [30, 31]);
  assert.match(snapshot.books[0].tests[0].writingPromptTask2, /owning a home/);

  const audio = await raw('GET', '/api/ielts/audio/c15-t1-s1', { Range: 'bytes=0-3' }, '');
  assert.equal(audio.status, 206);
  assert.equal(audio.text, 'abcd');
  assert.match(String(audio.headers['content-range']), /^bytes 0-3\//);
  assert.equal(audio.headers['content-type'], 'audio/mpeg');

  const pdf = await raw('GET', '/api/ielts/pdf/pdf-c15', { Range: 'bytes=0-3' }, '');
  assert.equal(pdf.status, 206);
  assert.equal(pdf.text, '%PDF');
  assert.equal(pdf.headers['content-type'], 'application/pdf');

  const attempt = await raw(
    'POST',
    '/api/ielts/attempts',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ book: 15, test: 1, score: 32, note: 'range test' }),
  );
  assert.equal(attempt.status, 200);
  const attempts = await raw('GET', '/api/ielts/attempts', {}, '');
  assert.equal(attempts.status, 200);
  assert.equal((JSON.parse(attempts.text) as { attempts: unknown[] }).attempts.length, 1);

  const checked = await raw(
    'POST',
    '/api/ielts/check',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ book: 15, test: 1, answers: { 1: 'jamieson', 11: 'A' } }),
  );
  assert.equal(checked.status, 200);
  const checkedBody = JSON.parse(checked.text) as {
    result: { score: number; sectionScores: number[]; band: string };
    attempt: { autoGraded: boolean };
  };
  assert.equal(checkedBody.result.score, 2);
  assert.deepEqual(checkedBody.result.sectionScores, [1, 1, 0, 0]);
  assert.equal(checkedBody.attempt.autoGraded, true);
  const retryOnly = await raw(
    'POST',
    '/api/ielts/check',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ book: 15, test: 1, answers: { 1: 'jamieson' }, saveAttempt: false }),
  );
  assert.equal(retryOnly.status, 200);
  assert.equal((JSON.parse(retryOnly.text) as { attempt: unknown }).attempt, null);
  const attemptsAfterRetry = await raw('GET', '/api/ielts/attempts', {}, '');
  assert.equal(
    (JSON.parse(attemptsAfterRetry.text) as { attempts: unknown[] }).attempts.length,
    2,
  );

  const caseSensitive = await raw(
    'POST',
    '/api/ielts/check',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ book: 15, test: 1, answers: { 1: 'Jamieson' } }),
  );
  assert.equal((JSON.parse(caseSensitive.text) as { result: { score: number } }).result.score, 0);

  const readingChecked = await raw(
    'POST',
    '/api/ielts/reading/check',
    { 'Content-Type': 'application/json' },
    JSON.stringify({
      book: 15,
      test: 1,
      answers: { 1: 'OVAL', 5: 'FALSE', 23: 'D', 24: 'C' },
    }),
  );
  assert.equal(readingChecked.status, 200);
  const readingBody = JSON.parse(readingChecked.text) as {
    result: { score: number; sectionScores: number[]; band: string };
    attempt: { passageScores: number[] };
  };
  assert.equal(readingBody.result.score, 4);
  assert.deepEqual(readingBody.result.sectionScores, [2, 2, 0]);
  assert.equal(readingBody.result.band, '2.5');
  assert.deepEqual(readingBody.attempt.passageScores, [2, 2, 0]);
  const readingAttempts = await raw('GET', '/api/ielts/reading/attempts', {}, '');
  assert.equal(
    (JSON.parse(readingAttempts.text) as { attempts: unknown[] }).attempts.length,
    1,
  );

  const draftSaved = await raw(
    'POST',
    '/api/ielts/writing/draft',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ book: 15, test: 1, task: 2, text: 'A saved writing draft.' }),
  );
  assert.equal(draftSaved.status, 200);
  const draft = (JSON.parse(draftSaved.text) as { draft: { key: string; text: string } }).draft;
  assert.equal(draft.key, 'ielts-draft-15-1-2');
  assert.equal(draft.text, 'A saved writing draft.');
  const drafts = await raw('GET', '/api/ielts/writing/drafts', {}, '');
  assert.equal((JSON.parse(drafts.text) as { drafts: unknown[] }).drafts.length, 1);
  const draftCleared = await raw(
    'POST',
    '/api/ielts/writing/draft',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ book: 15, test: 1, task: 2, text: '   ' }),
  );
  assert.equal(draftCleared.status, 200);
  assert.equal((JSON.parse(draftCleared.text) as { draft: unknown }).draft, null);
  const reviewNoKey = await raw(
    'POST',
    '/api/ielts/writing/review',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ book: 15, test: 1, task: 2, text: 'word '.repeat(60) }),
  );
  assert.equal(reviewNoKey.status, 400);
  assert.match((JSON.parse(reviewNoKey.text) as { error: string }).error, /API Key|演示模式/);
  const reviewTask1 = await raw(
    'POST',
    '/api/ielts/writing/review',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ book: 15, test: 1, task: 1, text: 'word '.repeat(60) }),
  );
  assert.equal(reviewTask1.status, 400);

  const corpus = await raw('GET', '/api/ielts/writing/corpus', {}, '');
  assert.equal(corpus.status, 200);
  const corpusBody = JSON.parse(corpus.text) as {
    available: boolean;
    corpus: { topics: unknown[]; words: unknown[]; patterns: unknown[] };
    progress: { favorites: string[] };
  };
  assert.equal(corpusBody.available, true);
  assert.equal(corpusBody.corpus.topics.length, 1);
  assert.equal(corpusBody.corpus.words.length, 1);
  assert.equal(corpusBody.corpus.patterns.length, 1);
  assert.deepEqual(corpusBody.progress.favorites, []);

  const corpusProgress = await raw(
    'POST',
    '/api/ielts/writing/corpus/progress',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ favorites: ['p-001', 'nope', 'p-001'] }),
  );
  assert.equal(corpusProgress.status, 200);
  assert.deepEqual(
    (JSON.parse(corpusProgress.text) as { progress: { favorites: string[] } }).progress.favorites,
    ['p-001'],
  );
  const corpusBad = await raw(
    'POST',
    '/api/ielts/writing/corpus/progress',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ favorites: 'p-001' }),
  );
  assert.equal(corpusBad.status, 400);

  const pageMissing = await raw('GET', '/api/ielts/page?book=15&test=1&page=12', {}, '');
  assert.equal(pageMissing.status, 404);
  const pageBad = await raw('GET', '/api/ielts/page?book=99&test=1&page=12', {}, '');
  assert.equal(pageBad.status, 400);

  const wrongEmpty = await raw('GET', '/api/ielts/wrong', {}, '');
  assert.equal(wrongEmpty.status, 200);
  assert.equal((JSON.parse(wrongEmpty.text) as { wrongs: unknown[] }).wrongs.length, 0);
  const wrongSaved = await raw(
    'POST',
    '/api/ielts/wrong',
    { 'Content-Type': 'application/json' },
    JSON.stringify({
      wrongs: [
        {
          key: '15-1-1',
          book: 15,
          test: 1,
          number: 1,
          section: 1,
          given: 'Jamieson',
          expected: 'jamieson',
          reason: '拼写',
          stage: 0,
          dueAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          lastSeenAt: new Date().toISOString(),
        },
      ],
    }),
  );
  assert.equal(wrongSaved.status, 200);
  const wrongLoaded = await raw('GET', '/api/ielts/wrong', {}, '');
  assert.equal((JSON.parse(wrongLoaded.text) as { wrongs: unknown[] }).wrongs.length, 1);
  const wrongCleared = await raw(
    'POST',
    '/api/ielts/wrong',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ wrongs: [] }),
  );
  assert.equal(wrongCleared.status, 200);

  const hainanState = await raw('GET', '/api/hainan/state', {}, '');
  assert.equal(hainanState.status, 200);
  const hainanGraded = await raw(
    'POST',
    '/api/hainan/mos/grade',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ reading: { 1: 'B' }, listening: { 1: 'A' } }),
  );
  assert.equal(hainanGraded.status, 200);
  const hainanBody = JSON.parse(hainanGraded.text) as {
    result: { readingScore: number; listeningScore: number; total: number };
    attempt: { total: number };
  };
  assert.equal(hainanBody.result.readingScore, 1);
  assert.equal(hainanBody.result.listeningScore, 1);
  assert.equal(hainanBody.result.total, 2);
  assert.equal(hainanBody.attempt.total, 2);
  const hainanDraft = await raw(
    'POST',
    '/api/hainan/mos/writing',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ text: 'MOS writing draft.' }),
  );
  assert.equal(hainanDraft.status, 200);
  assert.equal(
    (JSON.parse(hainanDraft.text) as { state: { writingText: string } }).state.writingText,
    'MOS writing draft.',
  );
  const hainanPageMissing = await raw('GET', '/api/hainan/mos/page?n=3', {}, '');
  assert.equal(hainanPageMissing.status, 404);

  const traversal = await raw('GET', '/api/ielts/audio/..%2F..%2FWindows%2Fwin.ini', {}, '');
  assert.equal(traversal.status, 404);
  const badRoot = await raw(
    'POST',
    '/api/ielts/root',
    { 'Content-Type': 'application/json' },
    JSON.stringify({ root: path.join(dir, 'missing') }),
  );
  assert.equal(badRoot.status, 400);
});

test('GET /api/content 返回只读内容包目录', async () => {
  const response = await fetch(`http://127.0.0.1:${port}/api/content`);
  assert.equal(response.status, 200);
  const body = (await response.json()) as {
    packs: Array<{ id: string; license: string; entriesPath: string }>;
  };
  assert.ok(Array.isArray(body.packs));
  assert.ok(body.packs.some((pack) => pack.id === 'deck:ielts' && pack.license === 'MIT'));
  assert.ok(body.packs.every((pack) => pack.entriesPath.trim()));
});

test('专注路由拆分后仍可开始/暂停/继续/结束', async () => {
  const start = await fetch(`http://127.0.0.1:${port}/api/focus/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'countdown', plannedSec: 600, taskTitle: '学习' }),
  });
  assert.equal(start.status, 200);
  const started = (await start.json()) as {
    active: { status: string; taskTitle?: string } | null;
  };
  assert.equal(started.active?.status, 'running');
  assert.equal(started.active?.taskTitle, '学习');

  const pause = await fetch(`http://127.0.0.1:${port}/api/focus/pause`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(pause.status, 200);
  assert.equal(((await pause.json()) as { active: { status: string } }).active.status, 'paused');

  const resume = await fetch(`http://127.0.0.1:${port}/api/focus/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(resume.status, 200);
  assert.equal(((await resume.json()) as { active: { status: string } }).active.status, 'running');

  const finish = await fetch(`http://127.0.0.1:${port}/api/focus/finish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ abandon: true }),
  });
  assert.equal(finish.status, 200);
  const finished = (await finish.json()) as {
    state: { active: unknown };
    finished: { status: string } | null;
  };
  assert.equal(finished.state.active, null);
  assert.equal(finished.finished?.status, 'abandoned');
});

test('磨合路由拆分后反馈/快照/参数校验仍正常', async () => {
  const feedback = await fetch(`http://127.0.0.1:${port}/api/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userText: '今天有点累', reply: '那先歇会儿。', signal: 'like' }),
  });
  assert.equal(feedback.status, 200);
  const feedbackBody = (await feedback.json()) as { moment?: { id?: string } };
  assert.ok(feedbackBody.moment?.id);

  const snapshot = await fetch(`http://127.0.0.1:${port}/api/learning`);
  assert.equal(snapshot.status, 200);
  const learning = (await snapshot.json()) as { momentsCount?: number };
  assert.ok((learning.momentsCount ?? 0) >= 1);

  const compareMissing = await fetch(`http://127.0.0.1:${port}/api/learning/compare`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(compareMissing.status, 400);

  const updateMissing = await fetch(`http://127.0.0.1:${port}/api/learning/update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'missing', action: 'approve' }),
  });
  assert.equal(updateMissing.status, 400);
});

test('记忆路由拆分后 context/update/extract 早退路径正常', async () => {
  const context = await fetch(`http://127.0.0.1:${port}/api/memory/context`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ module: 'chat', query: '草莓' }),
  });
  assert.equal(context.status, 200);
  const pack = (await context.json()) as { episodes?: string[]; totalBudget?: number };
  assert.ok(Array.isArray(pack.episodes));
  assert.ok((pack.totalBudget ?? 0) > 0);

  const updateMissing = await fetch(`http://127.0.0.1:${port}/api/memory/update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'missing', action: 'approve' }),
  });
  assert.equal(updateMissing.status, 400);

  const demoOff = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ demoMode: false }),
  });
  assert.equal(demoOff.status, 200);
  const notEnough = await fetch(`http://127.0.0.1:${port}/api/memory/extract`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(notEnough.status, 200);
  const skipped = (await notEnough.json()) as { added?: number };
  assert.equal(skipped.added, 0);
});

test('调试路由拆分后 patch 列表/demo 提案/预览/应用/停用/启用正常', async () => {
  const demo = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ demoMode: true }),
  });
  assert.equal(demo.status, 200);

  const patches = await fetch(`http://127.0.0.1:${port}/api/debug/patches`);
  assert.equal(patches.status, 200);
  assert.ok(Array.isArray(await patches.json()));

  const proposed = await fetch(`http://127.0.0.1:${port}/api/debug/propose`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ instruction: '别老反问' }),
  });
  assert.equal(proposed.status, 200);
  const proposal = (await proposed.json()) as {
    title: string;
    rules: string[];
    summary: string;
    examples: string[];
  };
  assert.equal(proposal.title, '演示 patch');

  const preview = await fetch(`http://127.0.0.1:${port}/api/debug/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ proposal, samples: ['你好'] }),
  });
  assert.equal(preview.status, 200);
  const previewBody = (await preview.json()) as {
    samples: Array<{ input: string; before: string; after: string }>;
  };
  assert.equal(previewBody.samples[0]?.input, '你好');
  assert.ok(previewBody.samples[0]?.after.includes('演示 patch'));

  const applied = await fetch(`http://127.0.0.1:${port}/api/debug/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ proposal, instruction: '别老反问' }),
  });
  assert.equal(applied.status, 200);
  const appliedBody = (await applied.json()) as {
    patch: { id: string; active: boolean };
    patches: Array<{ id: string; active: boolean }>;
  };
  assert.equal(appliedBody.patch.active, true);

  const reverted = await fetch(`http://127.0.0.1:${port}/api/debug/revert`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ patchId: appliedBody.patch.id }),
  });
  assert.equal(reverted.status, 200);
  const revertedBody = (await reverted.json()) as {
    patches: Array<{ id: string; active: boolean }>;
  };
  assert.equal(revertedBody.patches.find((patch) => patch.id === appliedBody.patch.id)?.active, false);

  const activated = await fetch(`http://127.0.0.1:${port}/api/debug/activate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ patchId: appliedBody.patch.id }),
  });
  assert.equal(activated.status, 200);
  const activatedBody = (await activated.json()) as {
    patches: Array<{ id: string; active: boolean }>;
  };
  assert.equal(activatedBody.patches.find((patch) => patch.id === appliedBody.patch.id)?.active, true);

  // 清掉生效 patch，避免影响后续聊天/导出用例。
  await fetch(`http://127.0.0.1:${port}/api/debug/revert`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ patchId: appliedBody.patch.id }),
  });
});

test('今日费用超过预算时，聊天在调用模型前返回预算错误', async () => {
  // 先关掉演示模式，否则聊天走本地演示、不会检查真实预算。
  const saved = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ demoMode: false }),
  });
  assert.equal(saved.status, 200);

  const db = openDb(path.join(dir, 'memory.sqlite'));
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

test('聊天历史：窗口保留、归档分页、改小上限立即生效、清空后不翻出旧记录', async () => {
  const messages = Array.from({ length: 205 }, (_, index) => ({
    id: `h-${String(index).padStart(3, '0')}`,
    role: index % 2 === 0 ? 'user' : 'assistant',
    content: `历史消息 ${index}`,
    createdAt: new Date(Date.parse('2026-01-01T00:00:00.000Z') + index * 1000).toISOString(),
  }));

  const saved = await fetch(`http://127.0.0.1:${port}/api/chat/history`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages }),
  });
  assert.equal(saved.status, 200);

  const initial = (await (await fetch(`http://127.0.0.1:${port}/api/chat/history`)).json()) as {
    messages: Array<{ id: string; createdAt: string }>;
    hasMore: boolean;
  };
  assert.equal(initial.messages.length, 200);
  assert.equal(initial.messages[0]?.id, 'h-005');
  assert.equal(initial.hasMore, true);
  assert.equal(fs.existsSync(path.join(dir, 'chat-archive')), true);
  assert.equal(
    fs.readdirSync(path.join(dir, 'backups')).some((name) => name.startsWith('chat-before-archive-')),
    true,
  );

  const oldest = initial.messages[0] as { id: string; createdAt: string };
  const page = (await (
    await fetch(
      `http://127.0.0.1:${port}/api/chat/history?before=${encodeURIComponent(oldest.createdAt)}&beforeId=${oldest.id}&limit=10`,
    )
  ).json()) as { messages: Array<{ id: string }>; hasMore: boolean };
  assert.deepEqual(
    page.messages.map((message) => message.id),
    ['h-000', 'h-001', 'h-002', 'h-003', 'h-004'],
  );
  assert.equal(page.hasMore, false);

  const settingsResponse = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chatRetention: 100 }),
  });
  assert.equal(settingsResponse.status, 200);
  const trimmed = (await (await fetch(`http://127.0.0.1:${port}/api/chat/history`)).json()) as {
    messages: Array<{ id: string }>;
    hasMore: boolean;
  };
  assert.equal(trimmed.messages.length, 100);
  assert.equal(trimmed.messages[0]?.id, 'h-105');
  assert.equal(trimmed.hasMore, true);

  const cleared = await fetch(`http://127.0.0.1:${port}/api/chat/history/clear`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(cleared.status, 200);
  const empty = (await (await fetch(`http://127.0.0.1:${port}/api/chat/history`)).json()) as {
    messages: unknown[];
    hasMore: boolean;
  };
  assert.equal(empty.messages.length, 0);
  assert.equal(empty.hasMore, false);

  const afterClear = (await (
    await fetch(
      `http://127.0.0.1:${port}/api/chat/history?before=${encodeURIComponent(oldest.createdAt)}&beforeId=${oldest.id}&limit=10`,
    )
  ).json()) as { messages: unknown[] };
  assert.equal(afterClear.messages.length, 0);
});


