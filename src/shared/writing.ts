import type { WritingKind, WritingPlanningState, WritingProjectStatus } from './types';

/** 中文按汉字、英文/数字按词；Markdown 标记不计入字数。 */
export function countWritingWords(text: string): number {
  const plain = stripMarkdown(text);
  let count = 0;
  for (const _run of plain.match(/[\p{Script=Han}]|[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/gu) ?? []) {
    count += 1;
  }
  return count;
}

/** 给字数、摘要用的纯文本：去掉常见 Markdown 标记，保留换行与正文。 */
export function stripMarkdown(text: string): string {
  return String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s{0,3}[-*+]\s+/gm, '')
    .replace(/^\s{0,3}\d+\.\s+/gm, '')
    .replace(/[*_~]{1,3}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const WRITING_KIND_LABELS: Record<WritingKind, string> = {
  novel: '小说',
  short: '短篇',
  essay: '散文',
};

export const WRITING_STATUS_LABELS: Record<WritingProjectStatus, string> = {
  drafting: '写作中',
  revising: '修订中',
  done: '已完成',
};

export const WRITING_PLANNING_LABELS: Record<WritingPlanningState, string> = {
  fixed: '已定',
  flexible: '弹性',
  undefined: '未定',
};
