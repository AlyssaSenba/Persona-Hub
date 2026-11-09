import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { gradeHainanMos, newHainanMosAttempt } from '../hainan-mos.ts';
import { json } from '../http.ts';
import type { HainanStore } from '../hainan-store.ts';

export interface HainanRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  hainanStore: HainanStore;
  dataDir: string;
  /** index 的 serveLocalFile：支持 Range/mime，路由只负责校验路径。 */
  serveLocalFile: (req: http.IncomingMessage, res: http.ServerResponse, file: string) => void;
}

/** 海南课程：进度、MOS 页图/音频、判分、草稿、评估。 */
export async function handleHainanRoute(
  ctx: HainanRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (!p.startsWith('/api/hainan')) return false;

  if (method === 'GET' && p === '/api/hainan/state') {
    json(res, 200, ctx.hainanStore.snapshot());
    return true;
  }
  if (method === 'GET' && p === '/api/hainan/mos/page') {
    const number = Number(url.searchParams.get('n'));
    if (!Number.isInteger(number) || number < 1 || number > 13) {
      json(res, 400, { error: '页码不对。' });
      return true;
    }
    const file = path.join(ctx.dataDir, 'hainan', 'mos', 'pages', `${number}.png`);
    if (!fs.existsSync(file)) {
      json(res, 404, { error: '这页模考题图还没导入；请先同步海南课程资料。' });
      return true;
    }
    ctx.serveLocalFile(req, res, file);
    return true;
  }
  if (method === 'GET' && p === '/api/hainan/mos/audio') {
    const file = path.join(ctx.dataDir, 'hainan', 'mos', 'listening.wav');
    if (!fs.existsSync(file)) {
      json(res, 404, { error: 'MOS 听力音频还没导入。' });
      return true;
    }
    ctx.serveLocalFile(req, res, file);
    return true;
  }
  if (method === 'POST' && p === '/api/hainan/mos/grade') {
    const input = (await ctx.readBody(req)) as {
      reading?: unknown;
      listening?: unknown;
    };
    const reading =
      input.reading && typeof input.reading === 'object' && !Array.isArray(input.reading)
        ? (input.reading as Record<string, unknown>)
        : {};
    const listening =
      input.listening && typeof input.listening === 'object' && !Array.isArray(input.listening)
        ? (input.listening as Record<string, unknown>)
        : {};
    const result = gradeHainanMos({ reading, listening });
    const attempt = newHainanMosAttempt(result);
    ctx.hainanStore.saveAttempt(attempt);
    json(res, 200, { result, attempt });
    return true;
  }
  if (method === 'POST' && p === '/api/hainan/mos/draft') {
    const input = (await ctx.readBody(req)) as { text?: unknown };
    ctx.hainanStore.saveDraft(String(input.text ?? ''));
    json(res, 200, { state: ctx.hainanStore.snapshot() });
    return true;
  }
  if (method === 'POST' && p === '/api/hainan/mos/writing') {
    const input = (await ctx.readBody(req)) as { text?: unknown };
    ctx.hainanStore.saveWriting(String(input.text ?? ''));
    json(res, 200, { state: ctx.hainanStore.snapshot() });
    return true;
  }
  if (method === 'POST' && p === '/api/hainan/assessment') {
    const input = (await ctx.readBody(req)) as {
      id?: unknown;
      date?: unknown;
      score?: unknown;
    };
    ctx.hainanStore.saveAssessment(
      String(input.id ?? ''),
      String(input.date ?? ''),
      String(input.score ?? ''),
    );
    json(res, 200, { state: ctx.hainanStore.snapshot() });
    return true;
  }
  return false;
}
