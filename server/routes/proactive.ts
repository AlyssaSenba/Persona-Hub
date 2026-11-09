import type http from 'node:http';
import { json } from '../http.ts';
import type { ProactiveStore } from '../proactive.ts';

export interface ProactiveRouteContext {
  proactiveStore: ProactiveStore;
  originAllowed: (origin: string) => boolean;
}

/** 主动消息：最近列表 + SSE 订阅（桌宠/主窗口共用）。 */
export async function handleProactiveRoute(
  ctx: ProactiveRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;

  if (method === 'GET' && p === '/api/proactive') {
    const limit = Number(url.searchParams.get('limit')) || 20;
    json(res, 200, { messages: ctx.proactiveStore.list(Math.min(Math.max(limit, 1), 100)) });
    return true;
  }
  if (method === 'GET' && p === '/api/events') {
    const headers: http.OutgoingHttpHeaders = {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    };
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (origin && ctx.originAllowed(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers.Vary = 'Origin';
    }
    res.writeHead(200, headers);
    ctx.proactiveStore.subscribe(res);
    return true;
  }
  return false;
}
