import type { AccentId, ThemeMode, ThemeSettings } from '@shared/types';

export type { AccentId, ThemeMode, ThemeSettings } from '@shared/types';

export interface AccentOption {
  id: AccentId;
  label: string;
  color: string;
}

export const ACCENTS: AccentOption[] = [
  { id: 'amber', label: '琥珀金', color: '#e0a96d' },
  { id: 'ocean', label: '雾蓝', color: '#8bb0cc' },
  { id: 'sage', label: '鼠尾草', color: '#96bb9b' },
  { id: 'rose', label: '灰粉', color: '#d29fa3' },
  { id: 'lilac', label: '薰衣草', color: '#ae9cd1' },
  { id: 'coral', label: '珊瑚', color: '#dc9479' },
];

const STORAGE_KEY = 'persona-hub-theme';
const DEFAULT_THEME: ThemeSettings = { mode: 'dark', accent: 'amber' };

function isMode(value: unknown): value is ThemeMode {
  return value === 'dark' || value === 'light';
}

function isAccent(value: unknown): value is AccentId {
  return ACCENTS.some((option) => option.id === value);
}

export function loadTheme(): ThemeSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_THEME;
    const parsed = JSON.parse(raw) as Partial<ThemeSettings>;
    return {
      mode: isMode(parsed.mode) ? parsed.mode : DEFAULT_THEME.mode,
      accent: isAccent(parsed.accent) ? parsed.accent : DEFAULT_THEME.accent,
    };
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyTheme(theme: ThemeSettings): void {
  document.documentElement.dataset.theme = theme.mode;
  document.documentElement.dataset.accent = theme.accent;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme.mode === 'light' ? '#f6f0e6' : '#1b1512');
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(theme));
  } catch {
    // 隐私模式/存储不可用时只影响持久化。
  }
  // 直接同步一次：最小化/隐藏时 rAF 会被暂停，不能只靠下一帧把主题送到气泡窗口。
  syncBubbleTheme(theme);
}

/**
 * 把主窗口当前计算出的颜色发给 Tauri 气泡窗口；浏览器预览没有这个桥，直接跳过。
 * 气泡自己的 WebView 不共享 localStorage，所以不能只靠 applyTheme。
 */
function syncBubbleTheme(theme: ThemeSettings): void {
  const internals = (
    window as unknown as {
      __TAURI_INTERNALS__?: {
        invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
      };
    }
  ).__TAURI_INTERNALS__;
  if (!internals) return;
  const style = getComputedStyle(document.documentElement);
  const background =
    style.getPropertyValue('--panel-2').trim() ||
    style.getPropertyValue('--panel').trim() ||
    (theme.mode === 'light' ? '#f3edf4' : '#211c26');
  const border =
    style.getPropertyValue('--line-strong').trim() ||
    style.getPropertyValue('--accent').trim() ||
    accentColor(theme.accent);
  const color = style.getPropertyValue('--text').trim() || (theme.mode === 'light' ? '#2d2730' : '#f5f0f3');
  void internals
    .invoke('set_bubble_theme', {
      theme: { background, border, color, accent: accentColor(theme.accent) },
    })
    .catch(() => undefined);
}

export function accentColor(id: AccentId): string {
  return ACCENTS.find((option) => option.id === id)?.color ?? ACCENTS[0].color;
}
