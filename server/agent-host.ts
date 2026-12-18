import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  Client,
  type JsonSchemaType,
  ProtocolError,
  SdkError,
  SdkErrorCode,
  StreamableHTTPClientTransport,
  type Tool,
  UrlElicitationRequiredError,
} from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/client/validators/ajv';
import { z } from 'zod';
import type { McpConnection } from '../src/shared/agent.ts';
import { Login } from './agent-host-oauth.ts';
import { childEnv, launchSpec, ShellHost, shellTools } from './agent-host-shell.ts';

export type { McpConnection };
export { shellTools };
export interface HostContext {
  runId: string;
  private?: boolean;
  signal: AbortSignal;
  onProgress?: (text: string) => void;
}
export interface HostTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
}
export interface HostResult {
  ok: boolean;
  summary: string;
  data?: unknown;
  uncertain?: boolean;
}
const common = {
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  enabled: z.boolean(),
  protocol: z.enum(['legacy', 'modern', 'auto']).optional(),
};
const connections = z
  .array(
    z.discriminatedUnion('transport', [
      z.strictObject({
        ...common,
        transport: z.literal('stdio'),
        command: z.string().trim().min(1),
        args: z.array(z.string()).optional(),
        cwd: z.string().optional(),
      }),
      z.strictObject({
        ...common,
        transport: z.literal('http'),
        url: z.url().refine((url) => {
          const u = new URL(url);
          return (
            !u.username &&
            !u.password &&
            !u.hash &&
            (u.protocol === 'https:' ||
              (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)))
          );
        }),
        oauth: z.boolean().optional(),
        clientId: z.string().optional(),
        scope: z.string().optional(),
      }),
    ]),
  )
  .max(32)
  .refine((items) => new Set(items.map((c) => c.id)).size === items.length, '连接名称不能重复');

function descriptor(cfg: McpConnection, tool: Tool): HostTool {
  const signature = createHash('sha256')
    .update(
      JSON.stringify([
        cfg,
        tool.name,
        tool.inputSchema,
        tool.outputSchema,
        tool.annotations,
        tool.description,
      ]),
    )
    .digest('hex')
    .slice(0, 16);
  const slug = (cfg.id + '_' + tool.name).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 42);
  return {
    name: 'mcp_' + slug + '_' + signature,
    description: (cfg.id + ' / ' + tool.name + ' ' + (tool.description ?? '')).slice(0, 1024),
    inputSchema: tool.inputSchema,
    readOnly: false,
  };
}

class Connection {
  config: McpConnection;
  login?: Login;
  client?: Client;
  opening?: Promise<Client>;
  state = 'idle';
  message = '';
  names = new Set<string>();
  disposed = false;
  lifecycle = new AbortController();
  constructor(home: string, config: McpConnection) {
    this.config = config;
    if (!config.enabled) this.state = 'disabled';
    if (config.enabled && config.transport === 'http' && config.oauth)
      this.login = new Login(home, config);
  }
  async open(signal: AbortSignal) {
    signal = AbortSignal.any([signal, this.lifecycle.signal]);
    const cfg = this.config;
    if (this.login) {
      await this.login.ready;
      if (!this.login.tokens()) throw new Error('请先登录该连接');
    }
    signal.throwIfAborted();
    if (this.disposed) throw new Error('该连接已停用');
    const client = new Client(
      { name: 'persona-hub', version: '1.0' },
      {
        versionNegotiation: {
          mode:
            cfg.protocol === 'modern'
              ? { pin: '2026-07-28' }
              : (cfg.protocol ?? (cfg.transport === 'http' ? 'auto' : 'legacy')),
        },
      },
    );
    const transport =
      cfg.transport === 'stdio'
        ? new StdioClientTransport({
            ...launchSpec(cfg.command, cfg.args ?? [], childEnv()),
            cwd: cfg.cwd || undefined,
            stderr: 'ignore',
          })
        : new StreamableHTTPClientTransport(new URL(cfg.url), { authProvider: this.login });
    client.onclose = () => {
      if (this.client === client) {
        this.client = undefined;
        this.state = 'closed';
      }
    };
    this.state = 'connecting';
    try {
      await client.connect(transport, { timeout: 12000, signal });
      if (this.disposed) throw new Error('连接已关闭');
      this.client = client;
      return client;
    } catch (error) {
      await client.close();
      throw error;
    }
  }
  async discover(signal: AbortSignal) {
    signal.throwIfAborted();
    if (!this.client && !this.opening)
      this.opening = this.open(signal).finally(() => {
        this.opening = undefined;
      });
    const client = this.client ?? (await this.opening);
    if (!client || this.disposed) throw new Error('连接不可用');
    // SDK v2 aggregates pages and indexes the declared output schemas.
    const { tools } = await client.listTools(undefined, {
      signal,
      timeout: 12000,
      cacheMode: 'refresh',
    });
    const entries = tools.map((t) => ({ tool: t, public: descriptor(this.config, t) }));
    this.names = new Set(entries.map((x) => x.public.name));
    if (this.names.size !== entries.length) throw new Error('服务返回重复工具');
    this.state = 'connected';
    this.message =
      entries.length + ' 个工具' + (this.login && !this.login.storage ? '，登录仅本次有效' : '');
    return { client, entries };
  }
  async close(forget: boolean) {
    this.disposed = true;
    this.lifecycle.abort();
    this.names.clear();
    this.login?.stop();
    await this.client?.close();
    if (this.opening) await Promise.allSettled([this.opening]);
    if (forget) await this.login?.forget();
  }
}

export class AgentHost {
  home: string;
  file: string;
  shell: ShellHost;
  pool = new Map<string, Connection>();
  constructor(home: string) {
    this.home = resolve(home);
    this.file = resolve(this.home, 'config', 'agent-connections.json');
    this.shell = new ShellHost(this.home);
    if (existsSync(this.file)) {
      for (const cfg of connections.parse(JSON.parse(readFileSync(this.file, 'utf8'))))
        this.pool.set(cfg.id, new Connection(this.home, cfg));
    }
  }
  list() {
    return structuredClone([...this.pool.values()].map((c) => c.config));
  }
  status() {
    return [...this.pool.values()].map((c) => ({
      id: c.config.id,
      state: c.state,
      message: c.message,
    }));
  }
  async save(input: unknown): Promise<McpConnection[]> {
    const next = connections.parse(input);
    const updated = new Map<string, Connection>();
    const remove = new Set(this.pool.values());
    for (const cfg of next) {
      const old = this.pool.get(cfg.id);
      if (old && JSON.stringify(old.config) === JSON.stringify(cfg)) {
        updated.set(cfg.id, old);
        remove.delete(old);
      } else {
        const replacement = new Connection(this.home, cfg);
        updated.set(cfg.id, replacement);
      }
    }
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = this.file + '.' + randomUUID() + '.tmp';
    writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
    renameSync(tmp, this.file);
    for (const old of remove) {
      const replacement = updated.get(old.config.id);
      if (old.login && replacement?.login?.key === old.login.key) {
        old.login.stop();
        replacement.login = old.login;
        old.login = undefined;
      }
    }
    this.pool = updated;
    await Promise.all([...remove].map((c) => c.close(true)));
    return this.list();
  }
  async disconnect(id: string) {
    if (!this.pool.has(id)) throw new Error('连接不存在');
    await this.save(this.list().map((cfg) => (cfg.id === id ? { ...cfg, enabled: false } : cfg)));
  }
  async authorize(id: string) {
    const entry = this.pool.get(id);
    if (!entry?.login || !entry.config.enabled) throw new Error('请启用 OAuth 连接');
    await entry.client?.close();
    return entry.login.begin((message) => {
      entry.message = message;
      entry.state = entry.login?.tokens() ? 'idle' : 'error';
    });
  }
  shellTools() {
    return shellTools();
  }
  async tools(signal: AbortSignal = new AbortController().signal) {
    const discovered = await Promise.all(
      [...this.pool.values()]
        .filter((c) => c.config.enabled)
        .map(async (c) => {
          try {
            return (await c.discover(signal)).entries.map((x) => x.public);
          } catch {
            signal.throwIfAborted();
            c.state = 'error';
            c.message = c.login
              ? '连接失败，请检查登录或服务状态'
              : '连接失败，请检查地址、程序和协议';
            return [];
          }
        }),
    );
    return [...shellTools(), ...discovered.flat()];
  }
  async execute(name: string, input: unknown, ctx: HostContext): Promise<HostResult> {
    let sent = false;
    try {
      ctx.signal.throwIfAborted();
      if (shellTools().some((t) => t.name === name))
        return await this.shell.execute(name, input, ctx);
      const conn = [...this.pool.values()].find((c) => c.names.has(name));
      if (!conn) return { ok: false, summary: '工具不可用，请重新发现工具' };
      const { client, entries } = await conn.discover(ctx.signal);
      const tool = entries.find((x) => x.public.name === name)?.tool;
      if (!tool) return { ok: false, summary: '工具定义已变化，请重新读取' };
      const args = z.record(z.string(), z.unknown()).parse(input);
      const valid = new AjvJsonSchemaValidator().getValidator(tool.inputSchema as JsonSchemaType)(
        args,
      );
      if (!valid.valid) return { ok: false, summary: '工具参数不符合要求：' + valid.errorMessage };
      ctx.signal.throwIfAborted();
      sent = true;
      const result = await client.callTool(
        { name: tool.name, arguments: args },
        {
          signal: ctx.signal,
          timeout: 60000,
          onprogress: (p) => ctx.onProgress?.(p.message ?? String(p.progress)),
        },
      );
      return {
        ok: !result.isError,
        summary: result.isError ? 'MCP 工具报告失败' : 'MCP 工具已返回',
        data: result,
      };
    } catch (e) {
      if (e instanceof UrlElicitationRequiredError)
        return { ok: false, summary: 'MCP 服务需要补充输入' };
      if (e instanceof SdkError && e.code === SdkErrorCode.RequestTimeout)
        return { ok: false, summary: 'MCP 调用超时', uncertain: sent };
      if (e instanceof SdkError && e.code === SdkErrorCode.ConnectionClosed)
        return { ok: false, summary: 'MCP 连接已断开', uncertain: sent };
      if (e instanceof ProtocolError)
        return { ok: false, summary: 'MCP 协议错误 ' + e.code, uncertain: sent };
      if (e instanceof z.ZodError)
        return { ok: false, summary: '参数有误：' + e.issues[0]?.message };
      if (ctx.signal.aborted) return { ok: false, summary: '操作已停止', uncertain: sent };
      if (name.startsWith('shell_'))
        return { ok: false, summary: e instanceof Error ? e.message : '进程执行失败' };
      return {
        ok: false,
        summary: sent ? 'MCP 调用中断，请核对操作结果' : 'MCP 服务不可用或工具结构无效',
        uncertain: sent,
      };
    }
  }
  async cancelRun(runId: string) {
    await this.shell.cancelRun(runId);
  }
  async forgetRun(runId: string) {
    await this.shell.forgetRun(runId);
  }
  async close() {
    await Promise.all([this.shell.close(), ...[...this.pool.values()].map((c) => c.close(false))]);
    this.pool.clear();
  }
}
