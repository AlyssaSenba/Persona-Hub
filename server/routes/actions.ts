import type http from 'node:http';
import type { ActionConfirmResult, ActionRecord, ActionSnapshot } from '../../src/shared/types.ts';
import type { ActionStore } from '../action-store.ts';
import { json } from '../http.ts';
import { ActionCancelSchema, ActionConfirmSchema } from '../schemas.ts';
import { parseBody } from '../validation.ts';

export interface ActionsRouteContext {
  actionStore: ActionStore;
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  /** 执行副作用由 index 注入，路由层只管 HTTP/状态码。 */
  executeAction: (action: ActionRecord) => { summary: string; result: Record<string, unknown> };
}

function snapshot(store: ActionStore, limit: number): ActionSnapshot {
  return { actions: store.list(limit), serverNow: new Date().toISOString() };
}

/** 行动账本路由：列表、确认、取消。返回 false 表示路径不归这里处理。 */
export async function handleActionsRoute(
  ctx: ActionsRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (!p.startsWith('/api/actions')) return false;

  if (method === 'GET' && p === '/api/actions') {
    const limit = Number(url.searchParams.get('limit')) || 20;
    json(res, 200, snapshot(ctx.actionStore, limit));
    return true;
  }

  if (method === 'POST' && p === '/api/actions/confirm') {
    const input = parseBody<{ id: string }>(ActionConfirmSchema, await ctx.readBody(req));
    const action = ctx.actionStore.get(input.id);
    if (!action) {
      json(res, 404, { error: '找不到这条行动，可能已经被清理了。' });
      return true;
    }
    // 先原子地占用这条行动：重复确认/重试不会再执行一次副作用。
    const started = ctx.actionStore.beginConfirm(action.id);
    if (!started) {
      json(res, 400, { error: '这个行动已经处理过了。' });
      return true;
    }
    try {
      const { summary, result } = ctx.executeAction(started);
      const updated = ctx.actionStore.markConfirmed(started.id, result);
      const payload: ActionConfirmResult = { action: updated, message: summary };
      json(res, 200, payload);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      let updated: ActionRecord | null = null;
      try {
        updated = ctx.actionStore.markFailed(started.id, message);
      } catch {
        // 状态已经被改过就不再覆盖。
      }
      json(res, 400, updated ? { error: message, action: updated } : { error: message });
    }
    return true;
  }

  if (method === 'POST' && p === '/api/actions/cancel') {
    const input = parseBody<{ id: string }>(ActionCancelSchema, await ctx.readBody(req));
    try {
      ctx.actionStore.markCancelled(input.id);
      json(res, 200, snapshot(ctx.actionStore, 20));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }

  return false;
}
