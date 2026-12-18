import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AgentJobs } from '../../src/renderer/src/components/AgentJobs';

import { afterEach, describe, it, vi, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AgentRun } from '@shared/agent';
import { IsolatedChat } from '../../src/renderer/src/components/AgentThread';
import { AgentPreferences } from '../../src/renderer/src/components/AgentPreferences';

const session = 'practice:123';
const run: AgentRun = {
  id: 'a',
  sessionId: session,
  requestId: 'b',
  text: '',
  message: '',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  status: 'running',
};
const user = { id: 'b', role: 'user', createdAt: run.createdAt, content: '我的问题' };
afterEach(() => vi.unstubAllGlobals());

describe('独立线程', () => {
  it('切换作品后忽略迟到的回复，提交仅携带本次问题和场景引用', async () => {
    let release!: (r: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const fetch = vi.fn(async (path: string, init: RequestInit) => {
      if (path === '/api/sessions/writing%3Aprevious') return pending;
      if (path === '/api/sessions/writing%3Acurrent')
        return Response.json({ messages: [], run: null });
      if (path.endsWith('/runs'))
        return Response.json({ ...run, requestId: JSON.parse(String(init.body)).requestId });
      return Response.json({ events: [], run: { ...run, status: 'completed', text: '回复' } });
    });
    vi.stubGlobal('fetch', fetch);
    const page = render(<IsolatedChat key="old" id="writing:previous" />);
    page.rerender(<IsolatedChat key="new" id="writing:current" room="writing" context="第一章" />);
    await screen.findByText(/独立于主聊天/);
    release(Response.json({ messages: [user], run: null }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '这里怎么改？' } });
    fireEvent.click(screen.getByText('发送'));
    await waitFor(() => expect(fetch.mock.calls.length).toBeGreaterThan(3));
    expect(screen.queryByText('我的问题')).toBeNull();
    const [path, init] = fetch.mock.calls[2];
    expect(path).toBe('/api/sessions/writing%3Acurrent/runs');
    expect(init.headers).toMatchObject({ 'X-Persona-Client': '1' });
    expect(JSON.parse(String(init.body))).toEqual({
      requestId: expect.any(String),
      text: '这里怎么改？',
      room: 'writing',
      context: '第一章',
    });
  });
  it('重新打开时按进度恢复，批准后读取回执，不重复发起', async () => {
    let waiting = true;
    const fetch = vi.fn(async (path: string, init: RequestInit) => {
      const pending = { ...run, status: 'waiting', message: '要创建任务吗？' };
      if (path.endsWith('/resume')) {
        expect(JSON.parse(String(init.body))).toEqual({ approve: true });
        waiting = false;
        return Response.json(run);
      }
      if (path.includes('/events'))
        return Response.json({
          run: waiting ? pending : { ...run, status: 'completed', text: '完成了' },
          events: [{ seq: 1, type: 'tool_end', text: '已创建' }],
        });
      return Response.json({ messages: [user], run: pending });
    });
    vi.stubGlobal('fetch', fetch);
    render(<IsolatedChat id={session} />);
    fireEvent.click(await screen.findByText('确认执行'));
    expect(await screen.findByText('完成了')).toBeTruthy();
    expect(screen.getAllByText('已创建')).toHaveLength(1);
    expect(fetch.mock.calls.filter(([p]) => p.endsWith('/runs'))).toHaveLength(0);
  });
  it('停止后不再展示运行中，已发出的旧轮询无法覆盖停止结果', async () => {
    let release!: (r: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    let cancelled = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path.endsWith('/cancel')) {
          cancelled = true;
          return Response.json({ ...run, status: 'cancelled' });
        }
        if (path.includes('/events'))
          return cancelled
            ? Response.json({ run: { ...run, status: 'cancelled' }, events: [] })
            : pending;
        return Response.json({ messages: [user], run });
      }),
    );
    render(<IsolatedChat id={session} />);
    fireEvent.click(await screen.findByText('停止'));
    await screen.findByText('已停止');
    release(Response.json({ run: { ...run, text: '迟到回复' }, events: [] }));
    await waitFor(() => expect(screen.queryByText('迟到回复')).toBeNull());
    expect(screen.getByText('已停止')).toBeTruthy();
  });
  it('临时对话向专属路径发出清除请求，成功后退出', async () => {
    const fetch = vi.fn(async () => Response.json({ messages: [], run: null }));
    vi.stubGlobal('fetch', fetch);
    const exit = vi.fn();
    render(<IsolatedChat id="private:abc" onExit={exit} />);
    await screen.findByText(/不写入长期记忆/);
    fireEvent.click(screen.getByText('结束临时对话'));
    await waitFor(() => expect(exit).toHaveBeenCalledOnce());
    expect(fetch).toHaveBeenLastCalledWith(
      '/api/sessions/private%3Aabc/clear',
      expect.objectContaining({ method: 'POST', keepalive: true }),
    );
  });
  it('连接配置单独保存，程序参数不按空格拆分', async () => {
    const fetch = vi.fn(async (_path: string, init: RequestInit) =>
      Response.json(init.body ? JSON.parse(String(init.body)) : { mode: 'trust', connections: [] }),
    );
    vi.stubGlobal('fetch', fetch);
    render(<AgentPreferences />);
    fireEvent.change(await screen.findByLabelText('工具执行方式'), { target: { value: 'ask' } });
    fireEvent.click(screen.getByText('＋ 本地程序'));
    fireEvent.change(screen.getByLabelText('连接名称'), { target: { value: 'notes' } });
    fireEvent.change(screen.getByLabelText('程序'), { target: { value: 'node' } });
    fireEvent.change(screen.getByLabelText('参数（每行一个）'), {
      target: { value: 'my server.js\n--stdio' },
    });
    fireEvent.click(screen.getByText('保存执行设置'));
    await screen.findByText('执行与连接已保存。');
    expect(JSON.parse(String(fetch.mock.calls[1][1].body))).toEqual({
      mode: 'ask',
      connections: [
        {
          id: 'notes',
          transport: 'stdio',
          enabled: true,
          command: 'node',
          args: ['my server.js', '--stdio'],
        },
      ],
    });
  });
});

it('后台委托可继续暂停的运行，停止用委托 ID，未知结果只显示', async () => {
  const jobs = [
    { id: 'later', status: 'scheduled', dueAt: run.createdAt, text: '明天整理', run: null },
    {
      id: 'sleep',
      status: 'paused',
      dueAt: run.createdAt,
      text: '整理资料',
      run: { ...run, status: 'paused' },
    },
    {
      id: 'unknown',
      status: 'unknown',
      dueAt: run.createdAt,
      text: '核实写入',
      run: { ...run, status: 'unknown' },
    },
  ];
  const fetch = vi.fn(async (path: string, init: RequestInit) => {
    if (path.endsWith('cancel')) {
      expect(JSON.parse(String(init.body))).toEqual({ id: 'later' });
      jobs.shift();
    }
    if (path.endsWith('/resume')) jobs.shift();
    return Response.json({ jobs });
  });
  vi.stubGlobal('fetch', fetch);
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <AgentJobs />
    </QueryClientProvider>,
  );
  await screen.findByText('等待到点');
  fireEvent.click(screen.getAllByText('停止')[0]);
  await waitFor(() => expect(screen.queryByText('等待到点')).toBeNull());
  fireEvent.click(screen.getByText('继续'));
  await waitFor(() => expect(screen.queryByText('继续')).toBeNull());
  expect(fetch).toHaveBeenCalledWith(
    '/api/runs/a/resume',
    expect.objectContaining({ method: 'POST' }),
  );
  expect(screen.getByText('结果待核实')).toBeTruthy();
  expect(screen.queryAllByRole('button')).toHaveLength(0);
});

it('提交回包丢失后恢复原消息，再提交同一输入沿用请求编号', async () => {
  let requestId = '';
  const requests: string[] = [];
  const fetch = vi.fn(async (path: string, init: RequestInit) => {
    const done = { ...run, requestId, status: 'completed', text: '已完成一次' };
    if (path.endsWith('/runs')) {
      requestId = JSON.parse(String(init.body)).requestId;
      requests.push(requestId);
      if (requests.length === 1) throw new Error('连接中断');
      return Response.json(done);
    }
    if (path.includes('/events')) return Response.json({ run: done, events: [] });
    return Response.json(
      requestId
        ? { messages: [{ ...user, id: requestId }], run: done }
        : { messages: [], run: null },
    );
  });
  vi.stubGlobal('fetch', fetch);
  render(<IsolatedChat id={session} />);
  await screen.findByText(/独立于主聊天/);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: user.content } });
  fireEvent.click(screen.getByText('发送'));
  await screen.findByText('已完成一次');
  fireEvent.click(screen.getByText('发送'));
  await waitFor(() =>
    expect(fetch.mock.calls.filter(([url]) => url.includes('/events'))).toHaveLength(2),
  );
  expect(requests).toHaveLength(2);
  expect(requests[0]).toBe(requests[1]);
  expect(screen.getAllByText(user.content)).toHaveLength(1);
});
