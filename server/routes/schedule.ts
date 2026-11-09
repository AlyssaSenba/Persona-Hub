import type http from 'node:http';
import type { TaskCreateInput, TaskUpdateInput } from '../../src/shared/types.ts';
import type { ScheduleStore } from '../schedule-store.ts';
import { json } from '../http.ts';

export interface ScheduleRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  scheduleStore: ScheduleStore;
}

/** 日程/任务：列表、创建、更新、删除。 */
export async function handleScheduleRoute(
  ctx: ScheduleRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (!p.startsWith('/api/schedule')) return false;

  if (method === 'GET' && p === '/api/schedule') {
    json(res, 200, ctx.scheduleStore.snapshot());
    return true;
  }
  if (method === 'POST' && p === '/api/schedule/create') {
    const input = (await ctx.readBody(req)) as TaskCreateInput;
    try {
      ctx.scheduleStore.create(input);
      json(res, 200, ctx.scheduleStore.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/schedule/update') {
    const input = (await ctx.readBody(req)) as TaskUpdateInput;
    try {
      ctx.scheduleStore.update(input);
      json(res, 200, ctx.scheduleStore.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/schedule/delete') {
    const input = (await ctx.readBody(req)) as { id?: unknown };
    const id = String(input.id ?? '');
    if (!id) {
      json(res, 400, { error: '缺少任务 id。' });
      return true;
    }
    ctx.scheduleStore.remove(id);
    json(res, 200, ctx.scheduleStore.snapshot());
    return true;
  }
  return false;
}
