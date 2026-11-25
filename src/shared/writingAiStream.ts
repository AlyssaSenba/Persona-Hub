import type { WritingAiMode } from './types';

/**
 * 写作 AI 流式事件的纯解析：服务端按 `data: {json}\n\n` 推送：
 * - `{ type: 'chunk', text }`
 * - `{ type: 'done', text, model, mode }`
 * - `{ type: 'error', error }`
 * 解析失败/空行/注释行返回 null，调用方跳过即可。
 */
export type WritingAiStreamEvent =
  | { type: 'chunk'; text: string }
  | { type: 'done'; text: string; model: string; mode: WritingAiMode }
  | { type: 'error'; error: string };

export function parseWritingAiStreamLine(line: string): WritingAiStreamEvent | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return null;
  const raw = trimmed.slice(5).trim();
  if (!raw || raw === '[DONE]') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const event = parsed as Record<string, unknown>;
  if (event.type === 'chunk' && typeof event.text === 'string') {
    return { type: 'chunk', text: event.text };
  }
  if (event.type === 'done') {
    return {
      type: 'done',
      text: typeof event.text === 'string' ? event.text : '',
      model: typeof event.model === 'string' ? event.model : 'deepseek-flash',
      mode: event.mode === 'brainstorm' ? 'brainstorm' : 'review',
    };
  }
  if (event.type === 'error') {
    return {
      type: 'error',
      error: typeof event.error === 'string' ? event.error : 'AI 流中断。',
    };
  }
  return null;
}
