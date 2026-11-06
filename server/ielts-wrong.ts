import type { IeltsWrongQuestion } from '../src/shared/types.ts';
import { readJsonFile, writeJsonAtomic } from './json-file.ts';

const MAX_ITEMS = 2000;

function isWrong(item: unknown): item is IeltsWrongQuestion {
  if (!item || typeof item !== 'object') return false;
  const value = item as IeltsWrongQuestion;
  return (
    typeof value.key === 'string' &&
    typeof value.book === 'number' &&
    typeof value.test === 'number' &&
    typeof value.number === 'number' &&
    typeof value.section === 'number' &&
    typeof value.given === 'string' &&
    typeof value.expected === 'string' &&
    typeof value.dueAt === 'string'
  );
}

/** 听力错题本：本地 JSON，按 origin 无关的方式持久化（不受 sidecar 随机端口影响）。 */
export class IeltsWrongStore {
  private readonly file: string;

  constructor(file: string) {
    this.file = file;
  }

  list(): IeltsWrongQuestion[] {
    const raw = readJsonFile<unknown>(this.file, []);
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(isWrong)
      .slice(0, MAX_ITEMS)
      .sort((left, right) => new Date(left.dueAt).getTime() - new Date(right.dueAt).getTime());
  }

  save(items: IeltsWrongQuestion[]): IeltsWrongQuestion[] {
    const next = items.filter(isWrong).slice(0, MAX_ITEMS);
    writeJsonAtomic(this.file, next);
    return next;
  }
}
