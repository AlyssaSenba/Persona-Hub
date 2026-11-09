import type http from 'node:http';
import type {
  CyclePeriodInput,
  CyclePeriodUpdateInput,
  CycleSnapshot,
} from '../../src/shared/types.ts';
import type { CycleStore } from '../cycle-store.ts';
import { json } from '../http.ts';

export interface CycleRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  cycleStore: CycleStore;
  snapshot: () => CycleSnapshot;
  persistLegacy: () => void;
}

/** 经期历史：列表、补录、修改、删除、清空；写入后同步旧字段。 */
export async function handleCycleRoute(
  ctx: CycleRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (!p.startsWith('/api/cycle')) return false;

  if (method === 'GET' && p === '/api/cycle') {
    json(res, 200, ctx.snapshot());
    return true;
  }
  if (method === 'POST' && p === '/api/cycle/create') {
    const input = (await ctx.readBody(req)) as CyclePeriodInput;
    try {
      ctx.cycleStore.add(input);
      ctx.persistLegacy();
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/cycle/update') {
    const input = (await ctx.readBody(req)) as CyclePeriodUpdateInput;
    try {
      ctx.cycleStore.update(input);
      ctx.persistLegacy();
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/cycle/delete') {
    const input = (await ctx.readBody(req)) as { id?: unknown };
    const id = String(input.id ?? '');
    if (!id) {
      json(res, 400, { error: '缺少经期记录 id。' });
      return true;
    }
    try {
      ctx.cycleStore.remove(id);
      ctx.persistLegacy();
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/cycle/clear') {
    ctx.cycleStore.clear();
    ctx.persistLegacy();
    json(res, 200, ctx.snapshot());
    return true;
  }
  return false;
}
