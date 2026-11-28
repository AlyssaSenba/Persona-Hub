import type http from 'node:http';
import type { NoteCreateInput, NoteSnapshot, NoteUpdateInput } from '../../src/shared/types.ts';
import type { NoteMemory } from '../note-memory.ts';
import type { NoteStore } from '../note-store.ts';
import { json } from '../http.ts';

export interface NotesRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  noteStore: NoteStore;
  noteMemory: NoteMemory;
  snapshot: () => NoteSnapshot;
}

/**
 * 随记：列表、创建、更新、删除；snapshot 由 index 注入，保持计数口径一致。
 * “被 AI 看见”的随记保存后立刻排进记忆提炼队列（异步，不阻塞保存）。
 */
export async function handleNotesRoute(
  ctx: NotesRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (!p.startsWith('/api/notes')) return false;

  if (method === 'GET' && p === '/api/notes') {
    json(res, 200, ctx.snapshot());
    return true;
  }
  if (method === 'GET' && p === '/api/notes/memory/preview') {
    json(res, 200, ctx.noteMemory.preview(ctx.noteStore.list()));
    return true;
  }
  if (method === 'POST' && p === '/api/notes/memory/backfill') {
    json(res, 200, ctx.noteMemory.backfill(ctx.noteStore.list()));
    return true;
  }
  if (method === 'POST' && p === '/api/notes/create') {
    const input = (await ctx.readBody(req)) as NoteCreateInput;
    try {
      const note = ctx.noteStore.create(input);
      ctx.noteMemory.queueCapture(note);
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/notes/update') {
    const input = (await ctx.readBody(req)) as NoteUpdateInput;
    try {
      const note = ctx.noteStore.update(input);
      ctx.noteMemory.queueCapture(note);
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/notes/delete') {
    const input = (await ctx.readBody(req)) as { id?: unknown };
    const id = String(input.id ?? '');
    if (!id) {
      json(res, 400, { error: '缺少随记 id。' });
      return true;
    }
    try {
      ctx.noteStore.remove(id);
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  return false;
}
