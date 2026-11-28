import { useEffect, useRef, useState } from 'react';
import type { ActionRecord, ChatMessage, MemoryCard } from '@shared/types';
import { roomLabel } from '@shared/rooms';
import { stripToolCallMarkup } from '@shared/toolCallText';
import { ActionPanel } from './ActionPanel';
import { WritingAiPanel } from './WritingAiPanel';
import { useWritingDockContext } from '../store/writingDock';

interface Props {
  room: string;
  messages: ChatMessage[];
  streaming: boolean;
  error: string;
  actions: ActionRecord[];
  actionBusy: string | null;
  onConfirmAction: (id: string) => void;
  onCancelAction: (id: string) => void;
  onDismissAction: (id: string) => void;
  onNotice: (text: string) => void;
  onSend: (text: string, room: string) => Promise<void>;
  onOpenChat: () => void;
}

const MAX_DOCK_MESSAGES = 40;

function timeLabel(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

/**
 * 房间内聊天抽屉：和主对话共用同一份聊天记录（由 App 传入），
 * 这里只负责在当前房间开一个入口；不新增页签、不改动房间自己的布局。
 */
export function ChatDock({
  room,
  messages,
  streaming,
  error,
  actions,
  actionBusy,
  onConfirmAction,
  onCancelAction,
  onDismissAction,
  onNotice,
  onSend,
  onOpenChat,
}: Props) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [memory, setMemory] = useState<MemoryCard[]>([]);
  const [showMemory, setShowMemory] = useState(false);
  const [mode, setMode] = useState<'chat' | 'writing'>('chat');
  const writing = useWritingDockContext();
  const writingMode = room === 'writing' && mode === 'writing';
  const pendingActions = actions.filter((action) => action.status === 'proposed');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const visible = messages.slice(-MAX_DOCK_MESSAGES);

  useEffect(() => {
    if (!open) return;
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [open, messages, streaming]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    window.lab
      .getMemory()
      .then((snapshot) => {
        if (cancelled) return;
        setMemory(
          snapshot.cards.filter(
            (card) =>
              card.status === 'active' &&
              card.visibility === 'visible' &&
              (card.room === room || card.namespace === `rooms/${room}`),
          ),
        );
      })
      .catch(() => setMemory([]));
    return () => {
      cancelled = true;
    };
  }, [open, room]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  async function send(): Promise<void> {
    const text = input.trim();
    if (!text || streaming || sending) return;
    setInput('');
    setSending(true);
    try {
      await onSend(text, room);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {!open ? (
        <button
          type="button"
          className="chat-dock-trigger"
          onClick={() => setOpen(true)}
          aria-label={`在${roomLabel(room)}房间和他说话`}
        >
          <span className="chat-dock-orb" aria-hidden="true" />
          和他说两句
        </button>
      ) : null}

      {open ? (
        <aside className="chat-dock" aria-label={`${roomLabel(room)}房间聊天`}>
          <header className="chat-dock-head">
            <div>
              <strong>和他说两句</strong>
              <small>
                当前在「{roomLabel(room)}」房间 ·{' '}
                {writingMode ? '写作助手' : '同一条聊天记录'}
              </small>
            </div>
            <button
              type="button"
              className="ghost small"
              aria-label="收起房间聊天"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </header>

          {room === 'writing' ? (
            <div className="chat-dock-modes" role="tablist" aria-label="写作房间助手模式">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'chat'}
                className={mode === 'chat' ? 'active' : ''}
                onClick={() => setMode('chat')}
              >
                聊天
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'writing'}
                className={mode === 'writing' ? 'active' : ''}
                onClick={() => setMode('writing')}
              >
                写作助手
              </button>
            </div>
          ) : null}

          {writingMode ? (
            <div className="chat-dock-writing">
              {writing.projectId ? (
                <WritingAiPanel
                  projectId={writing.projectId}
                  sceneId={writing.sceneId}
                  onNotice={onNotice}
                />
              ) : (
                <p className="chat-dock-empty">先打开一个作品和场景，再叫写作助手。</p>
              )}
            </div>
          ) : (
            <>
          {memory.length ? (
            <div className="chat-dock-memory">
              <button
                type="button"
                className="chat-dock-memory-toggle"
                onClick={() => setShowMemory((current) => !current)}
              >
                他记得这间房的 {memory.length} 条{showMemory ? ' · 收起' : ''}
              </button>
              {showMemory ? (
                <ul>
                  {memory.map((card) => (
                    <li key={card.id}>{card.text}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {pendingActions.length ? (
            <div className="chat-dock-actions">
              <ActionPanel
                actions={pendingActions}
                busyId={actionBusy}
                onConfirm={onConfirmAction}
                onCancel={onCancelAction}
                onDismiss={onDismissAction}
              />
              <button type="button" className="chat-dock-more" onClick={onOpenChat}>
                在对话页看完整账本 →
              </button>
            </div>
          ) : null}

          <div className="chat-dock-messages" ref={scrollRef}>
            {visible.length ? (
              visible.map((message) => (
                <div key={message.id} className={`chat-dock-message ${message.role}`}>
                  <div className="chat-dock-meta">
                    <span>
                      {message.role === 'user' ? '你' : '他'}
                      {message.room ? (
                        <span className="chat-room-chip">{roomLabel(message.room)}</span>
                      ) : null}
                    </span>
                    <span>{timeLabel(message.createdAt)}</span>
                  </div>
                  <div className="chat-dock-body">
                    {stripToolCallMarkup(message.content) || (message.role === 'assistant' ? '…' : '')}
                  </div>
                </div>
              ))
            ) : (
              <p className="chat-dock-empty">先聊一句。完整记录会出现在对话页。</p>
            )}
          </div>

          {error ? <div className="chat-dock-error">{error}</div> : null}

          <div className="chat-dock-composer">
            <textarea
              rows={2}
              value={input}
              maxLength={4000}
              placeholder={`在${roomLabel(room)}房间说点什么…`}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey) return;
                if (event.nativeEvent.isComposing) return;
                event.preventDefault();
                void send();
              }}
            />
            <button
              type="button"
              className="primary small"
              onClick={() => void send()}
              disabled={streaming || sending || !input.trim()}
            >
              {streaming ? '回复中…' : '发送'}
            </button>
          </div>
          <p className="chat-dock-foot">Esc 收起；完整对话和操作确认在「对话」页。</p>
            </>
          )}
        </aside>
      ) : null}
    </>
  );
}
