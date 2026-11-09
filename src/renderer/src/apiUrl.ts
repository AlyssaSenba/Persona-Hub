/**
 * 本地 API 的 token 与资源 URL。
 *
 * 发布版由 Tauri 在主窗口注入 `window.__PERSONA_API_TOKEN__`，sidecar 会拒绝
 * 没有 token 的 `/api` 请求；开发版不注入，服务端也不要求。
 */

/** 发布版由 Tauri 注入；开发版为空，服务端也不会要求 token。 */
export function apiToken(): string {
  const value = (globalThis as { __PERSONA_API_TOKEN__?: unknown }).__PERSONA_API_TOKEN__;
  return typeof value === 'string' ? value : '';
}

/**
 * `<img>` / `<audio>` / `<a>` 不能设置请求头，只能把 token 放进 query；
 * EventSource 同理。没有 token 时原样返回，开发版行为不变。
 */
export function apiAssetUrl(path: string): string {
  const token = apiToken();
  if (!token) return path;
  return `${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}
