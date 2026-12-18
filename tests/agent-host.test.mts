import {stdio} from './fixtures/agent-mcp.mts';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { AgentHost } from '../server/agent-host.ts';

function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'persona-host-'));
  const host = new AgentHost(dir);
  t.after(async () => {
    await host.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const ctx = { runId: 'test', signal: new AbortController().signal };
  return { host, ctx, dir };
}

test('程序执行分离输出，支持文件产物和按行回读，限制任务句柄', async (t) => {
  const { host, ctx } = setup(t);
  const text = 'a b"c\\';
  const r = await host.execute(
    'shell_exec',
    {
      program: process.execPath,
      args: [
        '-e',
        `
 const data=require("fs").readFileSync(0,'utf8');
 require("fs").writeFileSync("report.txt",data);
 console.log(process.argv[1]); console.log("2");console.error("err");
 `,
        text,
      ],
      stdin: 'report',
    },
    ctx,
  );
  assert.ok(r.ok, JSON.stringify(r));
  const d = r.data as { id: string; cwd: string; stdout: string; stderr: string; code: number };
  assert.equal(d.stdout.trim(), text + '\n2');
  assert.equal(d.stderr.trim(), 'err');
  assert.equal(d.code, 0);
  assert.equal(readFileSync(join(d.cwd, 'report.txt'), 'utf8'), 'report');
  const part = await host.execute(
    'shell_output',
    { id: d.id, line: 2, count: 1, stream: 'stdout' },
    ctx,
  );
  assert.deepEqual(part.data, { text: '2\n', truncated: false });
  assert.equal(
    (await host.execute('shell_output', { id: d.id, stream: 'stdout' }, { ...ctx, runId: 'other' }))
      .ok,
    false,
  );
  const script =
    process.platform === 'win32'
      ? { shell: 'powershell', script: '"hello" | Write-Output' }
      : { shell: 'sh', script: 'printf hello | cat' };
  const command = await host.execute('shell_exec', script, ctx);
  assert.equal((command.data as { stdout: string }).stdout.trim(), 'hello');
  const missing = await host.execute('shell_exec', { program: 'missing-persona-executable' }, ctx);
  assert.equal(missing.ok, false);
  const background = await host.execute('shell_exec', { program: 'missing-persona-executable', background: true }, ctx);
  assert.equal(background.ok, false);
});

test('后台管道支持追加输入、查询、停止与超时', async (t) => {
  const { host, ctx } = setup(t);
  const cmd = { program: process.execPath, args: ['-e', 'process.stdin.pipe(process.stdout)'] };
  const job = await host.execute('shell_exec', { ...cmd, background: true }, ctx);
  const { id } = job.data as { id: string };
  await host.execute('shell_process', { id, action: 'input', stdin: 'test\n' }, ctx);
  await t.waitFor(
    async () => {
      const snapshot = await host.execute('shell_process', { id, action: 'status' }, ctx);
      return (snapshot.data as { stdout: string }).stdout.includes('test');
    },
    { timeout: 12000 },
  );
  const stop = await host.execute('shell_process', { id, action: 'stop' }, ctx);
  assert.ok((stop.data as { ended: boolean }).ended);
  const timeout = await host.execute(
    'shell_exec',
    { program: process.execPath, args: ['-e', 'setTimeout(()=>{},10000)'], timeoutMs: 80 },
    ctx,
  );
  assert.equal(timeout.ok, false);
  assert.ok((timeout.data as { timedOut: boolean }).timedOut);
  const ac = new AbortController();
  const cancel = await host.execute(
    'shell_exec',
    { ...cmd, background: true },
    { ...ctx, signal: ac.signal },
  );
  ac.abort();
  await t.waitFor(
    async () =>
      (
        (
          await host.execute(
            'shell_process',
            { id: (cancel.data as { id: string }).id, action: 'status' },
            ctx,
          )
        ).data as { ended: boolean }
      ).ended,
  );
});

test('stdio 工具分页、重名、校验、结果、取消、签名变更、配置重载与清理', async (t) => {
  const { host, dir, ctx } = setup(t);
  const cfg = ['one', 'two'].map((id) => ({
    id,
    enabled: true,
    transport: 'stdio',
    command: process.execPath,
    args: ['-e', stdio],
    cwd: dir,
  }));
  await host.save(cfg);
  const loaded = new AgentHost(dir);
  assert.deepEqual(loaded.list(), cfg);
  await loaded.close();
  const tools = (await host.tools()).filter((x) => x.name.startsWith('mcp_'));
  assert.equal(tools.length, 4, JSON.stringify(host.status()));
  assert.equal(new Set(tools.map((x) => x.name)).size, 4);
  const name = tools[0].name;
  assert.equal((await host.execute(name, { text: 123 }, ctx)).ok, false);
  assert.deepEqual((await host.execute(name, { text: 'ok' }, ctx)).data, {
    isError: false,
    content: [{ type: 'text', text: 'ok' }],
  });
  assert.equal((await host.execute(name, { text: 'fail' }, ctx)).ok, false);
  const cancelled = await host.execute(
    name,
    { text: 'wait' },
    { ...ctx, signal: AbortSignal.timeout(150) },
  );
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.uncertain, true);
  assert.ok((await host.execute(name, { text: 'change' }, ctx)).ok);
  assert.equal((await host.execute(name, { text: 'old' }, ctx)).ok, false);
  const lost = await host.execute(tools[2].name, { text: 'drop' }, ctx);
  assert.equal(lost.uncertain, true);
  assert.equal(readFileSync(join(dir, 'count'), 'utf8'), '1');
  await host.disconnect('two');
  await host.save([]);
  assert.equal((await host.tools()).length, 3);
});

test('Streamable HTTP 实际请求，禁用后不能继续调用，OAuth 未登录不发匿名请求', async (t) => {
  const { host, ctx } = setup(t);
  let calls = 0;
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return;
    }
    calls++;
    let body = '';
    for await (const data of req) body += data;
    const { id, method } = JSON.parse(body);
    if (id == null) {
      res.writeHead(202).end();
      return;
    }
    const result =
      method === 'initialize'
        ? {
            protocolVersion: '2025-11-25',
            capabilities: { tools: {} },
            serverInfo: { name: 'http', version: '1' },
          }
        : method === 'tools/list'
          ? { tools: [{ name: 'ping', inputSchema: { type: 'object' } }] }
          : { content: [{ type: 'text', text: 'pong' }] };
    res
      .writeHead(200, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ jsonrpc: '2.0', id, result }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const cfg = {
    id: 'http',
    enabled: true,
    protocol: 'legacy',
    transport: 'http',
    url: 'http://127.0.0.1:' + addr.port + '/mcp',
  };
  await host.save([cfg]);
  const name = (await host.tools()).find((t) => t.name.startsWith('mcp_'))?.name;
  assert.ok(name, JSON.stringify(host.status()));
  assert.equal((await host.execute(name, {}, ctx)).ok, true);
  const before = calls;
  await host.save([{ ...cfg, oauth: true }]);
  assert.equal((await host.tools()).length, 3);
  assert.equal((await host.execute(name, {}, ctx)).ok, false);
  assert.equal(calls, before);
  await assert.rejects(host.save([cfg, cfg]));
  assert.ok(existsSync(host.file));
});

test('OAuth 回调核对 state，真实 PKCE 交换、工具授权及断开后移除账户', async (t) => {
  const { host } = setup(t);
  let origin = '',
    login = false,
    challenge = '',
    authenticated = false;
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const data of req) body += data;
    const url = new URL(req.url ?? '/', origin);
    const send = (payload: unknown) =>
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(payload));
    if (url.pathname.startsWith('/.well-known/oauth-protected-resource'))
      return send({ resource: origin + '/mcp', authorization_servers: [origin] });
    if (url.pathname.startsWith('/.well-known/oauth-authorization-server'))
      return send({
        issuer: origin,
        authorization_endpoint: origin + '/authorize',
        token_endpoint: origin + '/token',
        code_challenge_methods_supported: ['S256'],
        response_types_supported: ['code'],
      });
    if (url.pathname === '/token') {
      const form = new URLSearchParams(body);
      const { createHash } = await import('node:crypto');
      login =
        form.get('code') === 'ok' &&
        createHash('sha256')
          .update(form.get('code_verifier') ?? '')
          .digest('base64url') === challenge;
      if (!login) return res.writeHead(400).end();
      return send({ access_token: 'fixture-access', token_type: 'Bearer', expires_in: 3600 });
    }
    if (url.pathname === '/mcp' && req.method === 'POST') {
      authenticated = req.headers.authorization === 'Bearer fixture-access';
      if (!authenticated) return res.writeHead(401).end();
      const { id, method } = JSON.parse(body);
      if (id == null) return res.writeHead(202).end();
      const result =
        method === 'initialize'
          ? {
              protocolVersion: '2025-11-25',
              capabilities: { tools: {} },
              serverInfo: { name: 'mock', version: '1' },
            }
          : { tools: [{ name: 'private', inputSchema: { type: 'object' } }] };
      return send({ jsonrpc: '2.0', id, result });
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  origin = 'http://127.0.0.1:' + addr.port;
  await host.save([
    {
      id: 'oauth',
      enabled: true,
      protocol: 'legacy',
      transport: 'http',
      url: origin + '/mcp',
      oauth: true,
      clientId: 'fixture-client',
    },
  ]);
  const loginUrl = new URL((await host.authorize('oauth')).url);
  const redirect = new URL(loginUrl.searchParams.get('redirect_uri') ?? '');
  challenge = loginUrl.searchParams.get('code_challenge') ?? '';
  assert.equal((await fetch(redirect)).status, 400);
  redirect.searchParams.set('state', loginUrl.searchParams.get('state') ?? '');
  redirect.searchParams.set('code', 'ok');
  assert.equal((await fetch(redirect)).status, 200);
  assert.ok(login);
  assert.equal((await host.tools()).length, 4);
  assert.ok(authenticated);
  assert.ok(!readFileSync(host.file, 'utf8').includes('fixture-access'));
  await host.disconnect('oauth');
  assert.equal((await host.tools()).length, 3);
});

test('取消整个任务后仍可查询，私聊结束时清理工作区', async (t) => {
  const { host, dir, ctx } = setup(t);
  const privateCtx = { ...ctx, private: true };
  const job = await host.execute(
    'shell_exec',
    { program: process.execPath, args: ['-e', 'setTimeout(()=>{},30000)'], background: true },
    privateCtx,
  );
  const { id, cwd } = job.data as { id: string; cwd: string };
  assert.ok(!cwd.startsWith(dir));
  assert.ok(existsSync(cwd));
  await host.cancelRun(ctx.runId);
  const stopped = await host.execute('shell_process', { id, action: 'status' }, privateCtx);
  assert.ok((stopped.data as { ended: boolean }).ended);
  await host.forgetRun(ctx.runId);
  assert.ok(!existsSync(cwd));
});

test('MCP 2026 固定版本调用工具', async (t) => {
  const { host, ctx } = setup(t);
  await host.save([
    {
      id: 'modern',
      enabled: true,
      transport: 'stdio',
      protocol: 'modern',
      command: process.execPath,
      args: ['-e', stdio, 'modern'],
    },
  ]);
  const name = (await host.tools()).find((t) => t.name.startsWith('mcp_'))?.name;
  assert.ok(name, JSON.stringify(host.status()));
  const response = await host.execute(name, { text: 'ok' }, ctx);
  assert.ok(response.ok, JSON.stringify(response));
});
