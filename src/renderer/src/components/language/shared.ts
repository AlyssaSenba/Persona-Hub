import type { LanguageId } from '@shared/types';

export interface LanguagePanelProps {
  onNotice: (text: string) => void;
}

export function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

/** Tauri 主窗口里 target=_blank 不一定能拉起系统浏览器，统一走自定义命令。 */
export function isTauriRuntime(): boolean {
  return Boolean(
    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__,
  );
}

export function openExternal(url: string): void {
  const internals = (
    window as unknown as {
      __TAURI_INTERNALS__?: {
        invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
      };
    }
  ).__TAURI_INTERNALS__;
  if (internals) {
    void internals
      .invoke('open_external', { url })
      .catch(() => window.open(url, '_blank', 'noopener,noreferrer'));
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** 去掉对话里的“A:”“B：”，TTS 不读角色名。 */
export function stripSpeaker(line: string): string {
  return line.replace(/^[A-Za-zＡ-Ｚａ-ｚ][:：]\s*/, '').trim();
}

/** 每次播放自增；用来让上一段被 cancel 后的 onend 不再继续排队。 */
let speechToken = 0;

export function stopSpeaking(): void {
  speechToken += 1;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // 系统没有语音包时静默失败，不影响复习。
  }
}

/**
 * 逐句朗读，句间留一点停顿；奇偶句用不同音高，避免 A/B 听起来像同一个人。
 * 返回时并不等待播放结束，结束回调走 onDone。
 */
export function speakSequence(
  lines: string[],
  language: LanguageId,
  options: { rate?: number; lang?: string; onDone?: () => void } = {},
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options.onDone?.();
    return;
  }
  const queue = lines
    .map((line) => ({
      text: stripSpeaker(line),
      speaker: /^[A-Za-zＡ-Ｚａ-ｚ][:：]/.test(line.trim()),
    }))
    .filter((item) => item.text);
  if (!queue.length) {
    options.onDone?.();
    return;
  }
  stopSpeaking();
  const token = speechToken;
  const rate = Math.min(1.3, Math.max(0.6, options.rate ?? 0.9));
  const lang = options.lang ?? (language === 'ja' ? 'ja-JP' : 'en-US');

  const speakAt = (index: number): void => {
    if (token !== speechToken) return;
    if (index >= queue.length) {
      options.onDone?.();
      return;
    }
    const item = queue[index];
    const utterance = new SpeechSynthesisUtterance(item.text);
    utterance.lang = lang;
    utterance.rate = rate;
    // 只有对话行才交替音高；讲座/独白保持同一音色。
    utterance.pitch = item.speaker ? (index % 2 === 0 ? 1.02 : 0.94) : 1;
    let settled = false;
    const next = (): void => {
      if (settled) return;
      settled = true;
      if (token !== speechToken) return;
      window.setTimeout(() => speakAt(index + 1), 220);
    };
    utterance.onend = next;
    utterance.onerror = next;
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      options.onDone?.();
    }
  };

  speakAt(0);
}

export function speak(text: string, language: LanguageId): void {
  speakSequence([text], language, { rate: 0.9 });
}

/** 英语听写比对：大小写、标点、空格不计较。 */
export function normalizeDictation(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
