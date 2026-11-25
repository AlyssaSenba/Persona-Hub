import { useEffect, useRef, useState } from 'react';
import type { WritingAiMode, WritingAiTurn } from '@shared/types';

interface Props {
  projectId: string;
  sceneId: string | null;
  onNotice: (text: string) => void;
}

const QUICK_PROMPTS: Record<WritingAiMode, string[]> = {
  review: ['这段节奏哪里拖了？', '人物动机是否站得住？', '对话有没有不像这个人？'],
  brainstorm: ['接下来可以怎么走？', '给我三个冲突方向。', '这场还能埋什么伏笔？'],
};

const MAX_TURNS = 8;
const THREADS_KEPT = 24;
/** 面板会随右栏切换卸载；按“作品+场景”记住最近几轮，重启应用后清空。 */
const threadCache = new Map<string, WritingAiTurn[]>();

function threadKey(projectId: string, sceneId: string): string {
  return `${projectId}:${sceneId}`;
}

function loadThread(key: string): WritingAiTurn[] {
  return threadCache.get(key) ?? [];
}

function saveThread(key: string, turns: WritingAiTurn[]): void {
  threadCache.set(key, turns.slice(-MAX_TURNS));
  while (threadCache.size > THREADS_KEPT) {
    const oldest = threadCache.keys().next().value;
    if (!oldest) break;
    threadCache.delete(oldest);
  }
}

function renderInline(value: string) {
  return value.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={index}>{part.slice(2, -2)}</strong>
    ) : (
      <span key={index}>{part}</span>
    ),
  );
}

function renderResult(value: string) {
  return value.split(/\n{2,}/).map((paragraph, index) => (
    <p key={index}>
      {paragraph.split('\n').map((line, lineIndex) => (
        <span key={lineIndex}>
          {renderInline(line)}
          {lineIndex < paragraph.split('\n').length - 1 ? <br /> : null}
        </span>
      ))}
    </p>
  ));
}

export function WritingAiPanel({ projectId, sceneId, onNotice }: Props) {
  const [mode, setMode] = useState<WritingAiMode>('review');
  const [prompt, setPrompt] = useState('');
  const [turns, setTurns] = useState<WritingAiTurn[]>([]);
  const [streaming, setStreaming] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controllerRef = useRef<AbortController | null>(null);
  const key = sceneId ? threadKey(projectId, sceneId) : '';

  useEffect(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setTurns(key ? loadThread(key) : []);
    setStreaming('');
    setError('');
    setBusy(false);
  }, [key]);

  const lastReply = [...turns].reverse().find((turn) => turn.role === 'assistant')?.content ?? '';

  async function send(): Promise<void> {
    if (!sceneId || !key) {
      setError('先选一个场景。');
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true);
    setError('');
    setStreaming('');
    let streamed = '';
    const asked = prompt.trim();
    try {
      const response = await window.lab.streamWritingAi(
        {
          projectId,
          sceneId,
          mode,
          prompt: asked,
          history: turns.slice(-6),
        },
        (delta) => {
          streamed += delta;
          setStreaming(streamed);
        },
        controller.signal,
      );
      const reply = response.text || streamed;
      const next: WritingAiTurn[] = [
        ...turns,
        { role: 'user', content: asked || '（没有写具体请求，让 AI 自行判断）' },
        { role: 'assistant', content: reply },
      ];
      setTurns(next);
      saveThread(key, next);
      setStreaming('');
      onNotice('AI 已回复；本场对话会记住最近几轮。');
    } catch (reason) {
      if (controller.signal.aborted) {
        if (streamed) {
          const next: WritingAiTurn[] = [
            ...turns,
            { role: 'user', content: asked || '（没有写具体请求，让 AI 自行判断）' },
            { role: 'assistant', content: `${streamed}…（已停止）` },
          ];
          setTurns(next);
          saveThread(key, next);
        }
        setStreaming('');
        onNotice('已停止生成，保留已生成的部分。');
      } else {
        setError(reason instanceof Error ? reason.message : String(reason));
        setStreaming('');
      }
    } finally {
      controllerRef.current = null;
      setBusy(false);
    }
  }

  function stop(): void {
    controllerRef.current?.abort();
  }

  function clearThread(): void {
    if (key) threadCache.delete(key);
    setTurns([]);
    setStreaming('');
    setError('');
    onNotice('已清空本场对话；正文和作品设定不受影响。');
  }

  return (
    <section className="writing-ai-panel">
      <div className="writing-panel-head">
        <div>
          <h3>AI 写作搭档</h3>
          <p className="muted">只看当前场景 + 节拍 + 本作品设定；同一场景内可以追问</p>
        </div>
      </div>

      <div className="writing-ai-modes">
        <button
          type="button"
          className={mode === 'review' ? 'active' : ''}
          onClick={() => setMode('review')}
        >
          评论 / 修改建议
        </button>
        <button
          type="button"
          className={mode === 'brainstorm' ? 'active' : ''}
          onClick={() => setMode('brainstorm')}
        >
          头脑风暴
        </button>
      </div>

      <div className="writing-ai-quick">
        {QUICK_PROMPTS[mode].map((item) => (
          <button key={item} type="button" onClick={() => setPrompt(item)}>
            {item}
          </button>
        ))}
      </div>

      <textarea
        className="writing-ai-input"
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
        rows={3}
        placeholder={
          mode === 'review'
            ? '想让它重点看什么？留空就通读当前场景。'
            : '想往哪个方向发散？留空就让它给几个方向。'
        }
      />

      <div className="writing-panel-actions">
        <button type="button" className="primary" onClick={() => void send()} disabled={busy || !sceneId}>
          {busy ? '生成中…' : '发送'}
        </button>
        {busy ? (
          <button type="button" className="ghost" onClick={stop}>
            停止
          </button>
        ) : null}
        {lastReply && !busy ? (
          <button
            type="button"
            className="ghost"
            onClick={() => {
              void navigator.clipboard?.writeText(lastReply);
              onNotice('已复制最近一条 AI 回复。');
            }}
          >
            复制回复
          </button>
        ) : null}
        {turns.length && !busy ? (
          <button type="button" className="ghost" onClick={clearThread}>
            清空对话
          </button>
        ) : null}
      </div>

      {error ? <p className="writing-error">{error}</p> : null}
      {busy && !streaming ? (
        <p className="writing-ai-loading">正在读当前场景，不给其他作品看。</p>
      ) : null}
      {turns.length || streaming ? (
        <div className="writing-ai-thread">
          {turns.map((turn, index) => (
            <div key={`${turn.role}-${index}`} className={`writing-ai-turn ${turn.role}`}>
              <span className="writing-ai-role">{turn.role === 'user' ? '你' : 'AI'}</span>
              {turn.role === 'assistant' ? (
                <div className="writing-ai-result">{renderResult(turn.content)}</div>
              ) : (
                <p>{turn.content}</p>
              )}
            </div>
          ))}
          {streaming ? (
            <div className="writing-ai-turn assistant">
              <span className="writing-ai-role">AI</span>
              <div className="writing-ai-result">{renderResult(streaming)}</div>
            </div>
          ) : null}
        </div>
      ) : null}
      {!turns.length && !streaming && !busy ? (
        <p className="writing-ai-hint">
          AI 不会改正文，也不会写进全局聊天/记忆；它只返回建议。同一场景里可以接着追问（只带最近 6
          条），用量会记进预算。
        </p>
      ) : null}
    </section>
  );
}
