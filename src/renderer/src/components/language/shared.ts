import type { LanguageId } from '@shared/types';

export interface LanguagePanelProps {
  onNotice: (text: string) => void;
}

export function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function speak(text: string, language: LanguageId): void {
  if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language === 'ja' ? 'ja-JP' : 'en-US';
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  } catch {
    // 系统没有语音包时静默失败，不影响复习。
  }
}
