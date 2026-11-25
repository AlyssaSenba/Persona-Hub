export type WritingFontKey = 'serif' | 'sans' | 'mono';

/** 写作编辑器排版偏好（只存在浏览器 localStorage，不写库、不进正文）。 */
export interface WritingTypePrefs {
  lineHeight: number;
  /** 空行（Markdown 段落间隔）相对行距的倍数：0.5 紧凑 / 1 标准 / 1.6 宽松。 */
  paraScale: number;
  /** 段首缩进 2em（中文小说常见排版）。 */
  indent: boolean;
  font: WritingFontKey;
}

export const WRITING_TYPE_DEFAULTS: WritingTypePrefs = {
  lineHeight: 1.9,
  paraScale: 1,
  indent: false,
  font: 'serif',
};

export const WRITING_LINE_HEIGHTS = [1.6, 1.8, 1.9, 2, 2.2] as const;
export const WRITING_PARA_SCALES = [0.5, 1, 1.6] as const;

export const WRITING_FONT_STACKS: Record<WritingFontKey, string> = {
  serif: '"Songti SC", "Noto Serif SC", Georgia, serif',
  sans: '"Microsoft YaHei", "PingFang SC", "Segoe UI", system-ui, sans-serif',
  mono: '"Cascadia Code", Consolas, "Courier New", monospace',
};

function allowed<T extends readonly number[]>(values: T, value: unknown): number | null {
  const number = Number(value);
  return values.includes(number as T[number]) ? number : null;
}

/** 解析 localStorage 里的 JSON；坏数据/越界值退回默认，不抛错。 */
export function parseWritingType(raw: string | null | undefined): WritingTypePrefs {
  if (!raw) return { ...WRITING_TYPE_DEFAULTS };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...WRITING_TYPE_DEFAULTS };
  }
  if (!parsed || typeof parsed !== 'object') return { ...WRITING_TYPE_DEFAULTS };
  const value = parsed as Record<string, unknown>;
  return {
    lineHeight:
      allowed(WRITING_LINE_HEIGHTS, value.lineHeight) ?? WRITING_TYPE_DEFAULTS.lineHeight,
    paraScale: allowed(WRITING_PARA_SCALES, value.paraScale) ?? WRITING_TYPE_DEFAULTS.paraScale,
    indent: value.indent === true,
    font: value.font === 'sans' || value.font === 'mono' ? value.font : 'serif',
  };
}

/** 写进 `.writing-editor-host` 的 CSS 变量。 */
export function writingTypeCssVars(prefs: WritingTypePrefs): Record<string, string> {
  return {
    '--writing-line-height': String(prefs.lineHeight),
    '--writing-para-scale': String(prefs.paraScale),
    '--writing-indent': prefs.indent ? '2em' : '0em',
    '--writing-font-family': WRITING_FONT_STACKS[prefs.font],
  };
}
