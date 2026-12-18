import { createHash, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import {
  auth,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import type { AsyncEntry } from '@napi-rs/keyring';
import type { McpConnection } from '../src/shared/agent.ts';

type Remote = Extract<McpConnection, { transport: 'http' }>;
type Credentials = {
  client?: Awaited<ReturnType<OAuthClientProvider['clientInformation']>>;
  tokens?: Awaited<ReturnType<OAuthClientProvider['tokens']>>;
  issuer?: string;
  resource?: string;
  redirect?: string;
};

export class Login implements OAuthClientProvider {
  config: Remote;
  key: string;
  storage?: AsyncEntry;
  credentials: Credentials = {};
  pending?: Server;
  timer?: NodeJS.Timeout;
  discovery?: OAuthDiscoveryState;
  discoveryState() {
    return this.discovery;
  }
  saveDiscoveryState(value: OAuthDiscoveryState) {
    this.discovery = value;
  }
  nonce = '';
  verifier = '';
  url = '';
  retired = false;
  ready: Promise<void>;
  constructor(home: string, config: Remote) {
    this.config = config;
    this.key = createHash('sha256')
      .update(JSON.stringify([home, config.id, config.url, config.clientId, config.scope]))
      .digest('hex');
    this.ready = this.load();
  }
  private async load() {
    let value: string | null;
    try {
      const { AsyncEntry } = await import('@napi-rs/keyring');
      this.storage = new AsyncEntry('PersonaHub.MCP', this.key);
      value = await this.storage.getPassword();
    } catch {
      this.storage = undefined;
      return;
    }
    if (value) this.credentials = JSON.parse(value);
  }
  async persist() {
    if (this.retired) throw new Error('连接已关闭');
    if (!this.storage) return;
    try {
      await this.storage.setPassword(JSON.stringify(this.credentials));
    } catch {
      await this.storage.deleteCredential();
      this.storage = undefined;
    }
  }
  get redirectUrl() {
    return this.credentials.redirect;
  }
  get clientMetadata() {
    return {
      client_name: 'Persona Hub',
      redirect_uris: this.redirectUrl ? [this.redirectUrl] : [],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: this.config.scope,
    };
  }
  state() {
    return this.nonce;
  }
  clientInformation(ctx?: { issuer: string }) {
    return (
      this.credentials.client ??
      (this.config.clientId ? { client_id: this.config.clientId, issuer: ctx?.issuer } : undefined)
    );
  }
  async saveClientInformation(client: Credentials['client']) {
    this.credentials.client = client;
    await this.persist();
  }
  tokens() {
    return this.credentials.tokens;
  }
  async saveTokens(tokens: Credentials['tokens']) {
    this.credentials.tokens = tokens;
    await this.persist();
  }
  async invalidateCredentials(scope: 'all' | 'client' | 'tokens' | 'verifier' | 'discovery') {
    if (scope === 'all' || scope === 'client') delete this.credentials.client;
    if (scope === 'all' || scope === 'tokens') delete this.credentials.tokens;
    if (scope === 'all' || scope === 'verifier') this.verifier = '';
    if (scope === 'all' || scope === 'discovery') {
      this.discovery = undefined;
      delete this.credentials.issuer;
      delete this.credentials.resource;
    }
    await this.persist();
  }
  saveAuthorizationServerUrl(url: string) {
    this.credentials.issuer = url;
  }
  authorizationServerUrl() {
    return this.credentials.issuer;
  }
  saveResourceUrl(url: string) {
    this.credentials.resource = url;
  }
  resourceUrl() {
    return this.credentials.resource;
  }
  redirectToAuthorization(url: URL) {
    if (!this.pending) throw new Error('请重新登录该连接');
    this.url = url.href;
  }
  saveCodeVerifier(value: string) {
    this.verifier = value;
  }
  codeVerifier() {
    return this.verifier;
  }
  stop() {
    clearTimeout(this.timer);
    this.pending?.close();
    this.pending = undefined;
    this.discovery = undefined;
    this.nonce = '';
    this.verifier = '';
    this.url = '';
  }
  async forget() {
    this.retired = true;
    this.stop();
    await this.ready;
    this.credentials = {};
    if (this.storage) await this.storage.deleteCredential();
  }
  async begin(notify: (message: string) => void) {
    await this.ready;
    if (this.pending) throw new Error('该连接正在登录');
    this.nonce = randomUUID();
    let claimed = false;
    const callback = createServer(async (req, res) => {
      const url = URL.parse(req.url ?? '/', 'http://127.0.0.1');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      if (
        !url ||
        claimed ||
        !this.nonce ||
        req.method !== 'GET' ||
        url.pathname !== '/callback' ||
        url.searchParams.get('state') !== this.nonce
      ) {
        res.writeHead(400).end('无效的登录请求');
        return;
      }
      claimed = true;
      const transport = new StreamableHTTPClientTransport(new URL(this.config.url), {
        authProvider: this,
      });
      try {
        await transport.finishAuth(url.searchParams);
        const message = this.storage
          ? '已登录，返回应用即可'
          : '已登录。系统凭据服务不可用，重启后需重新登录';
        notify(message);
        res.end(message);
      } catch {
        notify('登录失败，请重新授权');
        res.writeHead(400).end('登录失败，请返回应用重试');
      } finally {
        this.stop();
        await transport.close();
      }
    });
    this.pending = callback;
    try {
      await new Promise<void>((resolve, reject) => {
        callback.once('error', reject);
        callback.listen(0, '127.0.0.1', resolve);
      });
      const address = callback.address();
      if (!address || typeof address === 'string') throw new Error('无法接收回调');
      this.credentials.redirect = 'http://127.0.0.1:' + address.port + '/callback';
      // A newly allocated loopback port can require a new dynamic registration.
      delete this.credentials.client;
      this.timer = setTimeout(() => {
        this.stop();
        notify('登录超时');
      }, 180000);
      await auth(this, {
        serverUrl: this.config.url,
        scope: this.config.scope,
        forceReauthorization: true,
        fetchFn: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15000) }),
      });
      if (!this.url) throw new Error('无法获取登录链接');
      return { url: this.url };
    } catch {
      this.stop();
      throw new Error('无法开始 OAuth 登录，请检查服务地址与客户端注册');
    }
  }
}
