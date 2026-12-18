import type http from 'node:http';
import type { ChatMessage, ChatSendInput } from '../../src/shared/types.ts';
import { handleChatStream, type ChatStreamContext } from '../chat-stream.ts';
import { json } from '../http.ts';
import { ChatHistorySaveSchema, ChatSendSchema } from '../schemas.ts';
import { parseBody } from '../validation.ts';

export interface ChatRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  clearChatHistory: () => Promise<void>;
  loadChatHistory: () => ChatMessage[];
  saveChatHistory: (messages: unknown[]) => ChatMessage[];
  historyStore: {
    pageBefore: (before: string, beforeId: string, limit: number) => unknown;
    hasEarlier: (message?: ChatMessage) => boolean;
  };
  controllers: Map<string, AbortController>;
  stream: ChatStreamContext;
}

/** 聊天：流式主流程（/api/chat）、历史与取消。 */
export async function handleChatRoute(
  ctx: ChatRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;

  if (method === 'POST' && p === '/api/chat') {
    const input = parseBody<ChatSendInput>(ChatSendSchema, await ctx.readBody(req));
    await handleChatStream(ctx.stream, res, input);
    return true;
  }

  if (method === 'POST' && p === '/api/chat/history/clear') {
    await ctx.clearChatHistory();
    json(res, 200, { ok: true });
    return true;
  }

  if (method === 'POST' && p === '/api/cancel') {
    const body = (await ctx.readBody(req)) as { requestId?: string };
    if (body.requestId) ctx.controllers.get(body.requestId)?.abort();
    json(res, 200, { cancelled: Boolean(body.requestId) });
    return true;
  }

  if (method === 'GET' && p === '/api/chat/history') {
    const before = url.searchParams.get('before') ?? '';
    const beforeId = url.searchParams.get('beforeId') ?? '';
    const limit = Number(url.searchParams.get('limit') ?? '');
    if (before && Number.isFinite(Date.parse(before))) {
      json(
        res,
        200,
        ctx.historyStore.pageBefore(new Date(Date.parse(before)).toISOString(), beforeId, limit),
      );
      return true;
    }
    const messages = ctx.loadChatHistory();
    json(res, 200, {
      messages,
      hasMore: ctx.historyStore.hasEarlier(messages[0]),
    });
    return true;
  }

  if (method === 'POST' && p === '/api/chat/history') {
    const body = parseBody<{ messages: unknown[] }>(ChatHistorySaveSchema, await ctx.readBody(req));
    const saved = ctx.saveChatHistory(body.messages);
    json(res, 200, { ok: true, count: saved.length });
    return true;
  }

  return false;
}
