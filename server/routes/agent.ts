import type http from 'node:http';
import { z } from 'zod';
import type { AgentRuntime } from '../agent-runtime.ts';
import { HttpError } from '../errors.ts';
import { json } from '../http.ts';
import { parseBody } from '../validation.ts';
import type { AgentSettings } from '../../src/shared/agent.ts';

const id = z.string().regex(/^[a-zA-Z0-9_.:-]{1,160}$/);
const requestSchema = z.strictObject({
  requestId: id,
  text: z.string().trim().min(1).max(8000),
  room: z.string().max(64).optional(),
  context: z.string().max(16000).optional(),
  replaceFrom: id.optional(),
});
const sessionSchema = z
  .string()
  .regex(/^(main|(writing|practice|private):[a-zA-Z0-9_.:-]{1,160})$/);
const resumeSchema = z.strictObject({
  approve: z.boolean().optional(),
  text: z.string().trim().min(1).max(4000).optional(),
});
export async function handleAgentRoute(
  agent: AgentRuntime,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
  readBody: (req: http.IncomingMessage) => Promise<unknown>,
  open: (url: string) => void,
) {
  const p = url.pathname,
    post = req.method === 'POST';
  if (!/^\/api\/(agent|runs|sessions)\//.test(p)) return false;
  if (req.headers['x-persona-client'] !== '1') throw new HttpError(403, '请从本地应用打开任务。');
  const send = (data: unknown) => {
    json(res, 200, data);
    return true;
  };
  const session = p.match(/^\/api\/sessions\/([^/]+)(?:\/(runs|clear))?$/);
  if (session) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(session[1]);
    } catch {
      throw new HttpError(400, '会话编号无效。');
    }
    const key = parseBody<string>(sessionSchema, decoded);
    if (!session[2] && req.method === 'GET') return send(agent.snapshot(key));
    if (session[2] === 'runs' && post)
      return send(agent.start(key, parseBody(requestSchema, await readBody(req))));
    if (session[2] === 'clear' && post) {
      await agent.clear(key);
      return send({ ok: true });
    }
  }
  const run = p.match(/^\/api\/runs\/([a-f0-9-]+)\/(events|cancel|resume)$/);
  if (run) {
    const [, key, verb] = run;
    if (verb === 'events' && req.method === 'GET') {
      const after = parseBody<number>(
        z.coerce.number().int().nonnegative(),
        url.searchParams.get('after') ?? 0,
      );
      const r = agent.current(key).run;
      return send({ run: r, events: agent.ledger.events(r, after) });
    }
    if (verb === 'cancel' && post) return send(await agent.cancel(key));
    if (verb === 'resume' && post) {
      const input = parseBody<z.infer<typeof resumeSchema>>(resumeSchema, await readBody(req));
      return send(agent.resume(key, !!input.approve, input.text));
    }
  }
  if (p === '/api/agent/jobs' && req.method === 'GET') return send({ jobs: agent.jobs.list() });
  if (p === '/api/agent/settings' && req.method === 'GET') return send(agent.settings());
  if (post && p.startsWith('/api/agent/')) {
    const body = await readBody(req);
    if (p === '/api/agent/settings') {
      const value = parseBody<AgentSettings>(
        z.object({
          mode: z.enum(['trust', 'ask', 'disabled']),
          connections: z.array(z.unknown()).max(64),
        }),
        body,
      );
      try {
        return send(await agent.configure(value));
      } catch (e) {
        if (e instanceof z.ZodError)
          throw new HttpError(400, '连接配置有误，请检查地址、程序和名称。');
        throw e;
      }
    }
    if (p === '/api/agent/tools') {
      if (agent.settings().mode === 'disabled') throw new HttpError(403, '请先启用工具。');
      const tools = await agent.host.tools(AbortSignal.timeout(20000));
      return send({
        tools: tools.map((t) => ({ name: t.name, description: t.description })),
        status: agent.host.status(),
      });
    }
    const { id: key } = parseBody<{ id: string }>(z.object({ id }), body);
    if (p === '/api/agent/jobs/cancel') {
      await agent.jobs.cancel(key);
      return send({ ok: true });
    }
    if (p === '/api/agent/authorize') {
      const result = await agent.host.authorize(key);
      const target = new URL(result.url);
      if (!['https:', 'http:'].includes(target.protocol))
        throw new HttpError(400, '授权网址无效。');
      open(target.href);
      return send(result);
    }
    if (p === '/api/agent/disconnect') {
      await agent.host.disconnect(key);
      return send({ ok: true });
    }
  }
  throw new HttpError(404, '找不到任务接口。');
}
