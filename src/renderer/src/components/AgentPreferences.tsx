import { useEffect, useState } from 'react';
import type { AgentSettings, McpConnection } from '@shared/agent';
import { agentRequest } from '../useAgentThread';

type Status = { id: string; state: string; message: string };
type Config = AgentSettings & { status?: Status[] };
type Tool = { name: string; description: string };
const stateText: Record<string, string> = {
  idle: '尚未连接',
  closed: '已断开',
  connecting: '连接中',
  connected: '已连接',
  disabled: '未启用',
  error: '连接异常',
};

export function AgentPreferences() {
  const [settings, setSettings] = useState<AgentSettings>();
  const [tools, setTools] = useState<Tool[]>([]);
  const [status, setStatus] = useState<Status[]>([]);
  function accept({ mode, connections, status }: Config) {
    setSettings({ mode, connections });
    setStatus(status ?? []);
    setTools([]);
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [url, setUrl] = useState('');
  const [dirty, setDirty] = useState(false);
  const [revision, reload] = useState(0);
  useEffect(() => {
    let active = true;
    void agentRequest<Config>('/api/agent/settings')
      .then((value) => {
        if (active) accept(value);
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [revision]);
  if (!settings)
    return error ? (
      <p role="alert">
        {error}{' '}
        <button
          type="button"
          className="ghost"
          onClick={() => {
            setError('');
            reload((n) => n + 1);
          }}
        >
          重试
        </button>
      </p>
    ) : (
      <p>读取设置中…</p>
    );
  const { connections, mode } = settings;
  function change(next: AgentSettings) {
    setSettings(next);
    setDirty(true);
    setStatus([]);
    setTools([]);
    setNotice('');
    setUrl('');
    setError('');
  }
  function update(index: number, c: McpConnection) {
    change({ mode, connections: connections.map((prev, i) => (index === i ? c : prev)) });
  }
  async function submit(verb: 'tools' | 'settings' | 'authorize' | 'disconnect', id?: string) {
    setError('');
    setNotice('');
    setUrl('');
    setBusy(true);
    try {
      if (verb === 'settings') {
        const saved = await agentRequest<Config>('/api/agent/settings', settings);
        accept(saved);
        setDirty(false);
        setNotice('执行与连接已保存。');
      } else if (verb === 'tools') {
        const result = await agentRequest<{ tools: Tool[]; status: Status[] }>(
          '/api/agent/tools',
          {},
        );
        setStatus(result.status);
        setTools(result.tools);
        setNotice(
          result.status.some((s) => s.state === 'error')
            ? '部分服务未连接，请检查上面的状态。'
            : '已刷新连接状态。',
        );
      } else if (verb === 'authorize') {
        const result = await agentRequest<{ url: string }>('/api/agent/authorize', { id });
        setNotice('请在浏览器中完成授权。');
        if (/^https?:\/\//i.test(result.url)) setUrl(result.url);
      } else {
        await agentRequest('/api/agent/disconnect', { id });
        accept(await agentRequest<Config>('/api/agent/settings'));
        setNotice('连接已断开。');
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="form-section">
      <h3>执行与连接</h3>
      <form
        className="agent-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit('settings');
        }}
      >
        <fieldset disabled={busy}>
          <label className="field">
            <span>工具执行方式</span>
            <select
              value={mode}
              onChange={(e) =>
                change({ mode: e.target.value as AgentSettings['mode'], connections })
              }
            >
              <option value="trust">全信任 · 直接执行</option>
              <option value="ask">执行前询问</option>
              <option value="disabled">禁用工具</option>
            </select>
          </label>
          <p className="hint">
            全信任允许以当前用户身份运行命令、读写和删除本机文件，或向已连接服务发送数据。只连接你信任的服务。
          </p>
          <h4>MCP 服务</h4>
          {connections.map((c, i) => (
            <fieldset className="agent-connection" key={i}>
              <legend>{c.transport === 'stdio' ? '本地程序' : '远程服务'}</legend>
              {status
                .filter((s) => s.id === c.id)
                .map((s) => (
                  <span key={s.id} className="hint">
                    {stateText[s.state] ?? s.state} {s.message}
                  </span>
                ))}
              <label className="field">
                <span>连接名称</span>
                <input
                  required
                  maxLength={64}
                  pattern="[A-Za-z0-9_\-]+"
                  title="使用英文字母、数字、下划线或短横线"
                  placeholder="例如 notes"
                  value={c.id}
                  onChange={(e) => update(i, { ...c, id: e.target.value })}
                />
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={c.enabled}
                  onChange={(e) => update(i, { ...c, enabled: e.target.checked })}
                />
                启用服务
              </label>
              {c.transport === 'stdio' ? (
                <>
                  <label className="field">
                    <span>程序</span>
                    <input
                      required
                      placeholder="程序名或完整路径"
                      value={c.command}
                      onChange={(e) => update(i, { ...c, command: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>参数（每行一个）</span>
                    <textarea
                      rows={3}
                      value={c.args?.join('\n') ?? ''}
                      onChange={(e) =>
                        update(i, { ...c, args: e.target.value ? e.target.value.split('\n') : [] })
                      }
                    />
                  </label>
                  <label className="field">
                    <span>工作目录（可选）</span>
                    <input
                      value={c.cwd ?? ''}
                      onChange={(e) => update(i, { ...c, cwd: e.target.value || undefined })}
                    />
                  </label>
                </>
              ) : (
                <>
                  <label className="field">
                    <span>服务地址</span>
                    <input
                      type="url"
                      required
                      placeholder="https://example.com/mcp"
                      value={c.url}
                      onChange={(e) => update(i, { ...c, url: e.target.value })}
                    />
                  </label>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={Boolean(c.oauth)}
                      onChange={(e) => update(i, { ...c, oauth: e.target.checked })}
                    />
                    使用 OAuth 登录
                  </label>
                  {c.oauth ? (
                    <>
                      <label className="field">
                        <span>客户端 ID（可选）</span>
                        <input
                          value={c.clientId ?? ''}
                          onChange={(e) =>
                            update(i, { ...c, clientId: e.target.value || undefined })
                          }
                        />
                      </label>
                      <label className="field">
                        <span>授权范围（可选）</span>
                        <input
                          value={c.scope ?? ''}
                          onChange={(e) => update(i, { ...c, scope: e.target.value || undefined })}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={dirty || !c.enabled}
                        className="ghost small"
                        onClick={() => void submit('authorize', c.id)}
                      >
                        登录授权
                      </button>
                    </>
                  ) : null}
                </>
              )}
              <label className="field">
                <span>协议版本</span>
                <select
                  value={c.protocol ?? (c.transport === 'stdio' ? 'legacy' : 'auto')}
                  onChange={(e) =>
                    update(i, { ...c, protocol: e.target.value as McpConnection['protocol'] })
                  }
                >
                  <option value="auto">自动</option>
                  <option value="legacy">传统</option>
                  <option value="modern">新版</option>
                </select>
              </label>
              <div className="agent-line">
                <button
                  type="button"
                  className="ghost small"
                  disabled={dirty}
                  onClick={() => void submit('disconnect', c.id)}
                >
                  断开连接
                </button>
                <button
                  type="button"
                  className="ghost small danger"
                  onClick={() =>
                    change({ mode, connections: connections.filter((_, idx) => idx !== i) })
                  }
                >
                  移除
                </button>
              </div>
            </fieldset>
          ))}
          <div className="agent-line">
            <button
              type="button"
              className="ghost small"
              onClick={() =>
                change({
                  mode,
                  connections: [
                    ...connections,
                    { id: '', enabled: true, transport: 'stdio', command: '' },
                  ],
                })
              }
            >
              ＋ 本地程序
            </button>
            <button
              type="button"
              className="ghost small"
              onClick={() =>
                change({
                  mode,
                  connections: [
                    ...connections,
                    { id: '', enabled: true, transport: 'http', url: '' },
                  ],
                })
              }
            >
              ＋ 远程服务
            </button>
          </div>
          <p className="hint">配置保存在本机。请勿把密钥写入地址或参数。保存后可登录、断开连接。</p>
          {connections.length ? (
            <button
              type="button"
              disabled={dirty}
              className="ghost small"
              onClick={() => void submit('tools')}
            >
              测试连接并列出工具
            </button>
          ) : null}
          {tools.length ? (
            <details>
              <summary>可用工具（{tools.length}）</summary>
              {tools.map((t) => (
                <p className="hint" key={t.name}>
                  <strong>{t.name}</strong> {t.description}
                </p>
              ))}
            </details>
          ) : null}
          {error ? (
            <p role="alert" className="inline-error">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p role="status">
              {notice}{' '}
              {url ? (
                <a href={url} target="_blank" rel="noreferrer">
                  打开授权页
                </a>
              ) : null}
            </p>
          ) : null}
          <button type="submit" className="primary" disabled={!dirty}>
            保存执行设置
          </button>
        </fieldset>
      </form>
    </section>
  );
}
