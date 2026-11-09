import { afterEach, describe, expect, it } from 'vitest';
import { apiAssetUrl } from '../../src/renderer/src/apiUrl';

const scope = globalThis as { __PERSONA_API_TOKEN__?: unknown };

afterEach(() => {
  delete scope.__PERSONA_API_TOKEN__;
});

describe('apiAssetUrl', () => {
  it('开发版没有 token 时原样返回', () => {
    expect(apiAssetUrl('/api/ielts/page?book=15&test=1&page=3')).toBe(
      '/api/ielts/page?book=15&test=1&page=3',
    );
    expect(apiAssetUrl('/api/hainan/mos/audio')).toBe('/api/hainan/mos/audio');
  });

  it('有 token 时把 token 放进 query（img/audio 不能设置 header）', () => {
    scope.__PERSONA_API_TOKEN__ = 'token with space';
    expect(apiAssetUrl('/api/hainan/mos/page?n=3')).toBe(
      '/api/hainan/mos/page?n=3&token=token%20with%20space',
    );
    expect(apiAssetUrl('/api/hainan/mos/audio')).toBe(
      '/api/hainan/mos/audio?token=token%20with%20space',
    );
    expect(apiAssetUrl('/api/ielts/pdf/c15-t1.pdf')).toBe(
      '/api/ielts/pdf/c15-t1.pdf?token=token%20with%20space',
    );
  });
});
