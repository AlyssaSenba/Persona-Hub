/**
 * DeepSeek 上游请求的网络层：一次短重试 + 把 `fetch failed` 拆成人能看懂的原因。
 *
 * 只对“还没拿到响应”的错误重试（DNS / 连接 / TLS），因为这时一个字节都还没回，
 * 重试不会把同一句话发两遍；流式已经出字后的中断不在这里重试。
 *
 * 文案按 `error.cause.code` 分开写：DNS、连不上、被重置、超时、证书各不相同，
 * 认不出来的原因只报“网络请求失败（码）”，不一律说成“被网络拦截”。
 */

export interface FetchRetryOptions {
  /** 第一次失败后最多再试几次，默认 1。 */
  retries?: number;
  /** 两次尝试之间等多久，默认 1500ms。 */
  delayMs?: number;
}

interface UpstreamError extends Error {
  cause?: { code?: string; message?: string };
  /** fetchWithRetry 打过标记：这次已经重试过。 */
  upstreamRetried?: boolean;
}

/** 网络层错误码对应的中文原因；认不出的码会原样带上。 */
const REASON_TEXT: Record<string, string> = {
  ENOTFOUND: '域名解析失败（DNS 查不到 api.deepseek.com）',
  EAI_AGAIN: 'DNS 暂时不可用',
  EAI_FAIL: 'DNS 服务器返回失败',
  ECONNREFUSED: '连接被拒绝（端口没开或被防火墙挡）',
  ECONNRESET: '连接被重置（网络或防火墙中断了连接）',
  EPIPE: '连接已断开',
  ETIMEDOUT: '连接超时',
  UND_ERR_CONNECT_TIMEOUT: '建立连接超时',
  UND_ERR_HEADERS_TIMEOUT: '等待响应超时',
  UND_ERR_BODY_TIMEOUT: '读取响应超时',
  UND_ERR_SOCKET: '连接中途断开',
  UND_ERR_CLOSED: '连接已关闭',
  ENETUNREACH: '网络不可达（当前网络没有到服务器的路由）',
  EHOSTUNREACH: '主机不可达',
  EHOSTDOWN: '主机没有响应',
  CERT_HAS_EXPIRED: 'HTTPS 证书已过期（可能被代理或安全软件替换）',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'HTTPS 证书校验失败（可能被代理或安全软件拦截）',
  SELF_SIGNED_CERT_IN_CHAIN: 'HTTPS 证书是自签的（可能被代理替换）',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'HTTPS 证书是自签的（可能被代理替换）',
  ERR_TLS_CERT_ALTNAME_INVALID: '证书和域名不匹配（可能被代理替换）',
  UND_ERR_INVALID_ARG: '请求参数不合法',
};

/** 从 fetch 抛出的 TypeError 里取底层原因码（undici 放在 error.cause.code）。 */
export function upstreamCode(error: unknown): string {
  if (!(error instanceof Error)) return '';
  if (error.name === 'AbortError') return 'ABORT';
  const cause = (error as UpstreamError).cause;
  if (cause && typeof cause.code === 'string' && cause.code) return cause.code;
  return '';
}

/** 只有“请求没建立起来”才算网络错误；用户取消（AbortError）不算。 */
export function isNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'AbortError') return false;
  if (error.message === 'fetch failed') return true;
  return Boolean(upstreamCode(error));
}

function abortError(): Error {
  const error = new Error('已取消');
  error.name = 'AbortError';
  return error;
}

function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * fetch 的薄包装：网络层失败时等一会儿再试一次（默认 1 次）。
 * 用户取消（signal 已 abort）立刻放弃，不重试。
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  options: FetchRetryOptions = {},
): Promise<Response> {
  const retries = Math.max(0, options.retries ?? 1);
  const delayMs = Math.max(0, options.delayMs ?? 1500);
  let attempt = 0;
  while (true) {
    try {
      return await fetch(url, init);
    } catch (error) {
      const userCancelled = error instanceof Error && error.name === 'AbortError';
      if (userCancelled || init.signal?.aborted) throw error;
      if (!isNetworkError(error) || attempt >= retries) {
        if (error instanceof Error && attempt > 0) {
          (error as UpstreamError).upstreamRetried = true;
        }
        throw error;
      }
      attempt += 1;
      await sleep(delayMs, init.signal);
    }
  }
}

/** 把网络层错误翻成一句能照着排查的话；重试过会注明。 */
export function describeUpstreamError(error: unknown, retried = false): string {
  const code = upstreamCode(error);
  const didRetry =
    retried || (error instanceof Error && (error as UpstreamError).upstreamRetried === true);
  const reason = REASON_TEXT[code] ?? (code ? `网络请求失败（${code}）` : '网络请求失败');
  const note = didRetry ? '（已自动重试 1 次仍然失败）' : '';
  return `连不上 DeepSeek：${reason}${note}。等几秒再试；一直这样就看网络或代理。`;
}
