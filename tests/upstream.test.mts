import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describeUpstreamError,
  fetchWithRetry,
  isNetworkError,
  upstreamCode,
} from '../server/upstream.ts';

function networkError(code: string): Error {
  const error = new TypeError('fetch failed');
  (error as Error & { cause?: { code: string } }).cause = { code };
  return error;
}

test('网络错误：认 fetch failed 和 cause.code，取消不算网络错误', () => {
  assert.equal(isNetworkError(networkError('ENOTFOUND')), true);
  assert.equal(upstreamCode(networkError('ECONNRESET')), 'ECONNRESET');
  const aborted = new Error('x');
  aborted.name = 'AbortError';
  assert.equal(isNetworkError(aborted), false);
  assert.equal(isNetworkError(new Error('API Key 无效。')), false);
});

test('文案按原因分开：DNS / 重置 / 超时 / 证书各说各的', () => {
  assert.match(describeUpstreamError(networkError('ENOTFOUND')), /域名解析失败/);
  assert.match(describeUpstreamError(networkError('ECONNRESET')), /连接被重置/);
  assert.match(describeUpstreamError(networkError('UND_ERR_CONNECT_TIMEOUT')), /建立连接超时/);
  assert.match(describeUpstreamError(networkError('CERT_HAS_EXPIRED')), /证书已过期/);
  assert.match(describeUpstreamError(networkError('ENETUNREACH')), /网络不可达/);
});

test('认不出的原因只报错误码，不硬说成被拦截', () => {
  const text = describeUpstreamError(networkError('SOMETHING_NEW'));
  assert.match(text, /网络请求失败（SOMETHING_NEW）/);
  assert.doesNotMatch(text, /拦截/);
});

test('重试过会注明重试次数', () => {
  const error = networkError('ECONNRESET');
  (error as Error & { upstreamRetried?: boolean }).upstreamRetried = true;
  assert.match(describeUpstreamError(error), /已自动重试 1 次/);
});

test('fetchWithRetry：失败一次后重试成功', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    if (calls === 1) throw networkError('ECONNRESET');
    return new Response('ok', { status: 200 });
  }) as typeof fetch;
  try {
    const response = await fetchWithRetry('https://example.test', {}, { retries: 1, delayMs: 1 });
    assert.equal(await response.text(), 'ok');
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = original;
  }
});

test('fetchWithRetry：两次都失败时抛原错误并打上重试标记', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    throw networkError('ENOTFOUND');
  }) as typeof fetch;
  try {
    await assert.rejects(
      () => fetchWithRetry('https://example.test', {}, { retries: 1, delayMs: 1 }),
      (error: Error & { upstreamRetried?: boolean }) => {
        assert.equal(error.upstreamRetried, true);
        assert.match(describeUpstreamError(error), /已自动重试 1 次/);
        return true;
      },
    );
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = original;
  }
});

test('fetchWithRetry：用户取消不重试', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    const error = new Error('已取消');
    error.name = 'AbortError';
    throw error;
  }) as typeof fetch;
  try {
    await assert.rejects(
      () => fetchWithRetry('https://example.test', {}, { retries: 1, delayMs: 1 }),
      (error: Error) => error.name === 'AbortError',
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = original;
  }
});
