import { useRef, useState } from 'react';
import type { WritingAiMode } from '@shared/types';

interface Props {
  projectId: string;
  sceneId: string | null;
  onNotice: (text: string) => void;
}

const QUICK_PROMPTS: Record<WritingAiMode, string[]> = {
  review: ['这段节奏哪里拖了？', '人物动机是否站得住？', '对话有没有不像这个人？'],
  brainstorm: ['接下来可以怎么走？', '给我三个冲突方向。', '这场还能埋什么伏笔？'],
};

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
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controllerRef = useRef<AbortController | null>(null);

  async function send(): Promise<void> {
    if (!sceneId) {
      setError('先选一个场景。');
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true);
    setError('');
    setResult('');
    try {
      const response = await window.lab.streamWritingAi(
        { projectId, sceneId, mode, prompt: prompt.trim() },
        (delta) => setResult((current) => current + delta),
        controller.signal,
      );
      setResult(response.text);
      onNotice('AI 已回复。');
    } catch (reason) {
      if (controller.signal.aborted) {
        onNotice('已停止生成，保留已生成的部分。');
      } else {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    } finally {
      controllerRef.current = null;
      setBusy(false);
    }
  }

  function stop(): void {
    controllerRef.current?.abort();
  }

  return (
    <section className="writing-ai-panel">
      <div className="writing-panel-head">
        <div>
          <h3>AI 写作搭档</h3>
          <p className="muted">只看当前场景 + 节拍 + 本作品设定</p>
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
        {result ? (
          <button
            type="button"
            className="ghost"
            onClick={() => {
              void navigator.clipboard?.writeText(result);
              onNotice('已复制 AI 回复。');
            }}
          >
            复制回复
          </button>
        ) : null}
      </div>

      {error ? <p className="writing-error">{error}</p> : null}
      {busy && !result ? (
        <p className="writing-ai-loading">正在读当前场景，不给其他作品看。</p>
      ) : null}
      {result ? <div className="writing-ai-result">{renderResult(result)}</div> : null}
      {!result && !busy ? (
        <p className="writing-ai-hint">
          AI 不会改正文，也不会写进全局聊天/记忆；它只返回建议。评论/头脑风暴的用量会记进预算。
        </p>
      ) : null}
    </section>
  );
}
