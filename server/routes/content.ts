import type http from 'node:http';
import { json } from '../http.ts';
import { contentCatalog } from '../content/catalog.ts';

/** 只读内容包目录：不读本机真题/课程文件，只返回注册表。 */
export async function handleContentRoute(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  if ((req.method ?? 'GET') !== 'GET' || url.pathname !== '/api/content') return false;
  json(res, 200, { packs: contentCatalog(), serverNow: new Date().toISOString() });
  return true;
}
