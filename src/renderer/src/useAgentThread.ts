import { useEffect, useRef, useState } from 'react';
import type { AgentRun, AgentEvent } from '@shared/agent';
import type { ChatMessage } from '@shared/types';
import { compareChatMessages, nextChatTimes } from '@shared/chat-order';
import { request, ResponseError } from './webLab';

export function agentRequest<T>(url: string, body?: unknown, keepalive = false) {
  return request<T>(url, {
    headers: { 'X-Persona-Client': '1' },
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body), keepalive }),
  });
}
type Snapshot = { messages: ChatMessage[]; run: AgentRun | null; hasMore?: boolean };
type Poll = { events: AgentEvent[]; run: AgentRun };
const path = (id: string) => '/api/sessions/' + encodeURIComponent(id);
export const clearThread = (id: string) => agentRequest(path(id) + '/clear', {}, true);
const live = (run: AgentRun | null) => run?.status === 'running' || run?.status === 'queued';
function messageOf(reason: unknown) {
  return reason instanceof Error ? reason.message : String(reason);
}
function withReply(messages: ChatMessage[], run: AgentRun) {
  const current = messages.find((m) => m.id === run.id);
  if (!run.text) return current ? messages.filter((m) => m.id !== run.id) : messages;
  if (current)
    return current.content === run.text
      ? messages
      : messages.map((m) => (m.id === run.id ? { ...m, content: run.text } : m));
  const user = messages.find((m) => m.id === run.requestId);
  if (!user) return messages;
  return [
    ...messages,
    {
      id: run.id,
      createdAt: nextChatTimes([user])[0],
      role: 'assistant' as const,
      content: run.text,
      room: user.room,
    },
  ].sort(compareChatMessages);
}

// 每个线程由独立的挂载实例持有。换作品时由调用方以 session 为 key 重建，避免旧请求污染新作品。
export function useAgentThread(id: string) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [run, setRun] = useState<AgentRun | null>(null);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useState(0);
  const lock = useRef(false);
  const lastAttempt = useRef<{ signature: string; requestId: string } | null>(null);
  const pollingEpoch = useRef(0);
  useEffect(() => {
    let ignore = false;
    let timer: number;
    async function restore() {
      try {
        const snapshot = await agentRequest<Snapshot>(path(id));
        if (ignore) return;
        setMessages((previous) =>
          [...snapshot.messages, ...previous.filter((m) => m.proactive)].sort(compareChatMessages),
        );
        setHistoryHasMore(Boolean(snapshot.hasMore));
        setRun(snapshot.run);
        setEvents([]);
        setReady(true);
        setOffline(false);
      } catch {
        if (ignore) return;
        setOffline(true);
        timer = window.setTimeout(restore, 2500);
      }
    }
    void restore();
    return () => {
      ignore = true;
      window.clearTimeout(timer);
    };
  }, [id, revision]);

  const runId = run?.id;
  useEffect(() => {
    if (!runId || busy || !ready) return;
    const runPath = '/api/runs/' + encodeURIComponent(runId);
    const epoch = ++pollingEpoch.current;
    let after = 0;
    let timer: number;
    async function poll() {
      try {
        const result = await agentRequest<Poll>(runPath + '/events?after=' + after);
        if (epoch !== pollingEpoch.current) return;
        setOffline(false);
        if (result.events.length) {
          const rows = result.events.filter((e) =>
            ['tool_start', 'tool_end', 'progress'].includes(e.type),
          );
          const first = after === 0;
          setEvents((previous) => (first ? rows : [...previous, ...rows]).slice(-100));
          after = result.events[result.events.length - 1].seq;
        }
        setRun(result.run);
        setMessages((previous) => withReply(previous, result.run));
        if (live(result.run)) timer = window.setTimeout(poll, 350);
      } catch (reason) {
        if (epoch !== pollingEpoch.current) return;
        if (reason instanceof ResponseError && reason.status === 404) {
          setError(reason.message);
          setReady(false);
          reload((n) => n + 1);
          return;
        }
        setOffline(true);
        timer = window.setTimeout(poll, 2000);
      }
    }
    void poll();
    return () => {
      pollingEpoch.current++;
      window.clearTimeout(timer);
    };
  }, [runId, busy, ready]);

  const streaming = live(run) || run?.status === 'waiting' || run?.status === 'paused';
  async function change(url: string, body: unknown, onSuccess?: (next: AgentRun) => void) {
    if (lock.current || !ready) return false;
    lock.current = true;
    pollingEpoch.current++;
    setBusy(true);
    setError('');
    try {
      const next = await agentRequest<AgentRun>(url, body);
      onSuccess?.(next);
      setRun(next);
      setMessages((previous) => withReply(previous, next));
      setOffline(false);
      return true;
    } catch (reason) {
      setError(messageOf(reason));
      // POST 回包丢失时先查询原线程，不能将同一委托当成新请求再发。
      setReady(false);
      reload((n) => n + 1);
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function send(text: string, room?: string, replaceFrom?: string, context?: string) {
    if (streaming || !text.trim() || lock.current || !ready) return false;
    const signature = JSON.stringify({ text, room, replaceFrom, context });
    const requestId =
      lastAttempt.current?.signature === signature
        ? lastAttempt.current.requestId
        : crypto.randomUUID();
    lastAttempt.current = { signature, requestId };
    return change(path(id) + '/runs', { requestId, text, room, replaceFrom, context }, (next) => {
      lastAttempt.current = null;
      setEvents([]);
      const prior = messages.filter((m) => !m.proactive).at(-1);
      if (
        id === 'main' &&
        !replaceFrom &&
        prior &&
        Date.parse(next.createdAt) - Date.parse(prior.createdAt) >= 24 * 60 * 60 * 1000
      ) {
        // 服务端已按时间间隔决定是否归档，以最新窗口和分页标记为准。
        setReady(false);
        reload((n) => n + 1);
        return;
      }
      setMessages((previous) => {
        if (previous.some((m) => m.id === requestId)) return previous;
        const index = replaceFrom ? previous.findIndex((m) => m.id === replaceFrom) : -1;
        const history = index < 0 ? previous : previous.slice(0, index);
        return [
          ...history,
          {
            id: requestId,
            role: 'user',
            content: text,
            createdAt: next.createdAt,
            room,
          },
        ];
      });
    });
  }
  const lastTool = events.filter((e) => e.type === 'tool_end').at(-1);
  const receipt = lastTool ? run?.id + ':' + lastTool.seq : undefined;
  const act = (verb: 'cancel' | 'resume', input: { approve?: boolean; text?: string } = {}) =>
    run && change('/api/runs/' + encodeURIComponent(run.id) + '/' + verb, input);
  return {
    messages,
    setMessages,
    historyHasMore,
    setHistoryHasMore,
    run,
    events,
    receipt,
    ready,
    offline,
    error,
    setError,
    busy,
    streaming,
    send,
    act,
  };
}
export type AgentThread = ReturnType<typeof useAgentThread>;
