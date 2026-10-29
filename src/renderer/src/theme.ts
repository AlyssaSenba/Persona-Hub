export type ThemeMode = 'dark' | 'light';
export type AccentId = 'amber' | 'ocean' | 'sage' | 'rose' | 'lilac' | 'coral';

export interface ThemeSettings {
  mode: ThemeMode;
  accent: AccentId;
}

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
}

export function accentColor(id: AccentId): string {
  return ACCENTS.find((option) => option.id === id)?.color ?? ACCENTS[0].color;
}
