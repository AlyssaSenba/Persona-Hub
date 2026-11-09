import type http from 'node:http';

/** 统一的 JSON 响应；所有 API 都走这里，避免各路由手写 header。 */
export function json(res: http.ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}
