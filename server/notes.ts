import type { Note } from '../src/shared/types.ts';
import { looksIntimate, looksSexual } from './memory.ts';

export const NOTE_MAX_LENGTH = 4000;
/** 单轮最多注入几条随记，避免把提示词吃满。 */
export const PROMPT_NOTE_LIMIT = 3;
const PROMPT_NOTE_MAX_CHARS = 260;

/** 健康/心理/家庭/亲密类：即使可见，也不主动提。 */
const SENSITIVE_PATTERN =
  /(月经|经期|怀孕|流产|妇科|抑郁|焦虑|自杀|自残|吃药|服药|医院|诊断|失眠|创伤|家暴|离婚|去世|心理咨询|家人|父母|家里|吵架)/;

/** 英文同样标记；只收医疗/心理/危机这类高置信词，避免把 period/hospital 误判。 */
const SENSITIVE_PATTERN_EN =
  /\b(menstrua\w*|pregnan\w*|miscarriage|depress\w*|anxiet\w*|anxious|suicid\w*|self[- ]?harm|therap\w*|diagnos\w*|insomnia|trauma|abuse|divorce)\b/i;

/** 新建/修改共用的规范化：去首尾空白、保留换行、最多 4000 字。 */
export function normalizeNoteText(value: unknown): string {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, NOTE_MAX_LENGTH);
}

export function isSensitiveNote(text: string): boolean {
  const value = String(text ?? '');
  return (
    looksSexual(value) ||
    looksIntimate(value) ||
    SENSITIVE_PATTERN.test(value) ||
    SENSITIVE_PATTERN_EN.test(value)
  );
}

/** 查询/随记里的中文 bigram + 英文数字词，用于轻量相关性打分（不建 FTS，避免隐藏内容残留索引）。 */
const STOP_TOKENS = new Set([
  '今天',
  '明天',
  '昨天',
  '现在',
  '我们',
  '你们',
  '他们',
  '什么',
  '怎么',
  '可以',
  '这个',
  '那个',
  '一下',
  '觉得',
  '但是',
  '因为',
  '所以',
  '就是',
  '不是',
  '没有',
  '还是',
  '知道',
  '时候',
  '如果',
  '然后',
  '已经',
  '真的',
  '有点',
  '一些',
]);

function tokensOf(text: string): string[] {
  const tokens = new Set<string>();
  const normalized = String(text ?? '').toLowerCase();
  for (const run of normalized.match(/[\u4e00-\u9fff]+|[a-z0-9]{2,}/g) ?? []) {
    if (/^[a-z0-9]+$/.test(run)) {
      tokens.add(run);
      continue;
    }
    const chars = [...run];
    if (chars.length === 1) {
      tokens.add(chars[0]);
      continue;
    }
    for (let index = 0; index < chars.length - 1; index += 1) {
      tokens.add(chars[index] + chars[index + 1]);
    }
  }
  return [...tokens];
}

export function noteRelevance(query: string, note: Note): number {
  const noteTokens = new Set(tokensOf(note.text));
  let score = 0;
  for (const token of tokensOf(query)) {
    if (STOP_TOKENS.has(token)) continue;
    if (noteTokens.has(token)) score += 1;
  }
  return score;
}

const ASKS_ABOUT_NOTES = /(随记|日记|笔记)/;

/** 提示词注入的隐私开关；不传时按“R18 关闭”处理，宁可少注入。 */
export interface NotePromptOptions {
  r18Enabled?: boolean;
}

/**
 * 只从“被 AI 看见”的随记里挑选；隐藏随记连候选都不参与。
 * - R18 关闭时，露骨性内容一律不注入（即使用户问随记）；
 * - 用户明确问随记/日记时，给最近 3 条（含敏感，但不含被 R18 挡掉的）；
 * - 其他情况只按词面相关性挑**非敏感**随记，敏感内容不靠关键词自己冒出来。
 */
export function selectNotesForPrompt(
  notes: readonly Note[],
  query: string,
  options: NotePromptOptions = {},
): Note[] {
  const visible = notes
    .filter((note) => note.visible && note.text.trim())
    .filter((note) => options.r18Enabled === true || !looksSexual(note.text))
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!visible.length) return [];
  if (ASKS_ABOUT_NOTES.test(String(query ?? ''))) return visible.slice(0, PROMPT_NOTE_LIMIT);
  return visible
    .filter((note) => !note.sensitive)
    .map((note) => ({ note, score: noteRelevance(query, note) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || b.note.createdAt.localeCompare(a.note.createdAt))
    .slice(0, PROMPT_NOTE_LIMIT)
    .map((item) => item.note);
}

/** 生成提示词里的随记行；返回空数组表示这一轮不注入。 */
export function notePromptLines(
  notes: readonly Note[],
  query: string,
  options: NotePromptOptions = {},
): string[] {
  return selectNotesForPrompt(notes, query, options).map((note) => {
    const text = note.text.replace(/\s+/g, ' ').trim();
    const short =
      text.length > PROMPT_NOTE_MAX_CHARS ? `${text.slice(0, PROMPT_NOTE_MAX_CHARS)}…` : text;
    const date = note.createdAt.slice(0, 10);
    const sensitive = note.sensitive
      ? '（敏感：只在这个话题被用户主动提起时用，不要主动提）'
      : '';
    return `${date}：${short}${sensitive}`;
  });
}
