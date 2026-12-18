import { useEffect, useRef, useState } from 'react';
import { agentRequest, clearThread, useAgentThread, type AgentThread } from '../useAgentThread';
import type { RunStatus, AgentSettings } from '@shared/agent';
import { stripToolCallMarkup } from '@shared/toolCallText';

export const labels: Record<RunStatus, string> = {
  queued: '排队中',
  running: '处理中',
  waiting: '等待确认',
  paused: '已暂停',
  unknown: '结果待核实',
  completed: '已完成',
  partial: '部分完成',
  failed: '执行失败',
  cancelled: '已停止',
};

export function TrustNotice({ open }: { open: () => void }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (localStorage.getItem('persona.trust.notice')) return;
    let active = true;
    void agentRequest<AgentSettings>('/api/agent/settings')
      .then((s) => {
        if (active) setShow(s.mode === 'trust');
      })
      .catch(() => {
        if (active) setShow(true);
      });
    return () => {
      active = false;
    };
  }, []);
  if (!show) return null;
  return (
    <div className="agent-line agent-trust">
      <span>默认全信任。伙伴可直接运行命令、修改或删除文件、向已连接服务发送数据。</span>
      <button type="button" className="ghost small" onClick={open}>
        执行设置
      </button>
      <button
        type="button"
        className="ghost small"
        onClick={() => {
          localStorage.setItem('persona.trust.notice', '1');
          setShow(false);
        }}
      >
        知道了
      </button>
    </div>
  );
}

export function RunProgress({ thread, stop = true }: { thread: AgentThread; stop?: boolean }) {
  const { run, events, act, busy, offline, ready } = thread;
  return (
    <>
      {!ready || offline ? (
        <div role="status" className="agent-line">
          {offline ? '本地服务连接中断，正在重连…' : '正在恢复对话…'}
        </div>
      ) : null}
      {run && (run.status !== 'completed' || events.length > 0) ? (
        <div className="agent-progress">
          <div className="agent-line">
            <strong role="status">{labels[run.status]}</strong>
            {run.status === 'running' && events.length ? <span>{events.at(-1)?.text}</span> : null}
            {run.status === 'waiting' ? (
              <button
                disabled={busy}
                type="button"
                className="primary small"
                onClick={() => void act('resume', { approve: true })}
              >
                确认执行
              </button>
            ) : null}
            {run.status === 'paused' ? (
              <button
                disabled={busy}
                type="button"
                className="primary small"
                onClick={() => void act('resume')}
              >
                继续
              </button>
            ) : null}
            {stop && thread.streaming ? (
              <button
                disabled={busy}
                type="button"
                className="danger small"
                onClick={() => void act('cancel')}
              >
                停止
              </button>
            ) : null}
          </div>
          {run.message &&
          run.message !== run.text &&
          run.status !== 'completed' &&
          run.status !== 'running' ? (
            <div className="agent-detail">{run.message}</div>
          ) : null}
          {events.length ? (
            <details>
              <summary>查看执行记录</summary>
              {events.map((e) => (
                <div key={e.seq} className="agent-detail">
                  {e.tool ? e.tool + ' · ' : ''}
                  {e.text}
                </div>
              ))}
            </details>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

interface Props {
  id: string;
  room?: string;
  context?: string;
  onExit?: () => void;
  onNext?: () => void;
}

export function IsolatedChat({ id, room, context, onExit, onNext }: Props) {
  const thread = useAgentThread(id);
  const [input, setInput] = useState('');
  const [closing, setClosing] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const privateMode = id.startsWith('private:');
  useEffect(() => {
    const node = box.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [thread.messages]);
  useEffect(() => {
    if (!privateMode) return;
    const clear = () => {
      void clearThread(id).catch(() => undefined);
    };
    window.addEventListener('pagehide', clear);
    return () => window.removeEventListener('pagehide', clear);
  }, [id, privateMode]);
  async function close() {
    setClosing(true);
    try {
      await clearThread(id);
      onExit?.();
    } catch (reason) {
      thread.setError(String(reason));
      setClosing(false);
    }
  }
  async function send() {
    const text = input.trim();
    if (!text || closing) return;
    if (await thread.send(text, room, undefined, context))
      setInput((current) => (current === input ? '' : current));
  }
  return (
    <section className="agent-thread" aria-label={privateMode ? '临时对话' : '独立对话'}>
      <div className="agent-line">
        {privateMode ? (
          <>
            <strong>临时对话</strong>
            <span>退出后清除对话。已执行的操作和外发记录会保留。</span>
            <button
              type="button"
              className="ghost small"
              disabled={thread.busy || closing}
              onClick={() => void close()}
            >
              结束临时对话
            </button>
          </>
        ) : null}
        {onNext ? (
          <>
            <span>只保留本次练习的对话</span>
            <button
              type="button"
              className="ghost small"
              disabled={thread.busy || thread.streaming}
              onClick={onNext}
            >
              新练习
            </button>
          </>
        ) : null}
      </div>
      <div ref={box} className="chat-dock-messages" aria-live="polite">
        {thread.ready && !thread.messages.length ? (
          <p className="chat-dock-empty">
            {privateMode ? '对话不写入长期记忆。' : '这里的讨论独立于主聊天。'}
          </p>
        ) : null}
        {thread.messages.map((m) => (
          <div className={'chat-dock-message ' + m.role} key={m.id}>
            <div className="chat-dock-meta">{m.role === 'user' ? '你' : '伙伴'}</div>
            <div className="chat-dock-body">{stripToolCallMarkup(m.content)}</div>
          </div>
        ))}
      </div>
      <RunProgress thread={thread} />
      {thread.error ? (
        <div className="chat-dock-error" role="alert">
          {thread.error}
        </div>
      ) : null}
      <div className="chat-dock-composer">
        <textarea
          aria-label="独立对话输入"
          placeholder="说点什么…"
          rows={2}
          maxLength={4000}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button
          type="button"
          className="primary small"
          onClick={() => void send()}
          disabled={!thread.ready || thread.busy || thread.streaming || !input.trim() || closing}
        >
          发送
        </button>
      </div>
    </section>
  );
}

export function PrivateChat({ onExit }: { onExit: () => void }) {
  const [id] = useState(() => 'private:' + crypto.randomUUID());
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className="agent-private"
      ref={dialog}
      aria-label="临时对话"
      onCancel={(e) => e.preventDefault()}
    >
      <IsolatedChat id={id} onExit={onExit} />
    </dialog>
  );
}
