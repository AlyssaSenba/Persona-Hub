import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type {
  IeltsCorpusProgress,
  IeltsCorpusSnapshot,
  IeltsWritingCorpus,
} from '../src/shared/types.ts';
import { readJsonFile, writeJsonAtomic } from './json-file.ts';

/**
 * 雅思写作素材库（话题观点 / 话题词 / 功能句）。
 *
 * 讲义内容由用户自己放在 data/ielts-writing/，不进仓库也不进安装包；
 * 服务端只读 corpus.json，并把收藏/掌握写回同目录的 progress.json。
 */

const BlockSchema = z.object({
  kind: z.enum(['heading', 'point']),
  level: z.number().int().min(1).max(4),
  text: z.string().min(1).max(4000),
  loose: z.boolean().optional(),
});

const TopicSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(200),
  titleZh: z.string().max(200),
  blocks: z.array(BlockSchema).max(2000),
});

const WordSchema = z.object({
  id: z.string().min(1).max(80),
  categoryId: z.string().min(1).max(80),
  category: z.string().max(80),
  categoryZh: z.string().max(80),
  en: z.string().min(1).max(1000),
  zh: z.string().max(1000),
});

const PatternSchema = z.object({
  id: z.string().min(1).max(80),
  fnZh: z.string().min(1).max(120),
  fn: z.string().max(120),
  pattern: z.string().min(1).max(1000),
  usage: z.string().max(1000),
  example: z.string().max(4000),
  note: z.string().max(1000).optional(),
});

const CorpusSchema = z.object({
  version: z.number().int().min(1),
  source: z.string().max(500),
  updatedAt: z.string().max(80),
  topics: z.array(TopicSchema).max(50),
  words: z.array(WordSchema).max(5000),
  patterns: z.array(PatternSchema).max(5000),
});

const EMPTY_PROGRESS: IeltsCorpusProgress = {
  favorites: [],
  mastered: [],
  updatedAt: '',
};

function cleanIds(value: unknown, known: Set<string> | null): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const id = entry.trim();
    if (!id || id.length > 120) continue;
    if (known && !known.has(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 5000) break;
  }
  return out;
}

export class IeltsWritingCorpusStore {
  private readonly file: string;
  private readonly progressFile: string;
  private cache: { mtimeMs: number; size: number; corpus: IeltsWritingCorpus | null } | null =
    null;

  constructor(dataDir: string) {
    const dir = path.join(dataDir, 'ielts-writing');
    this.file = path.join(dir, 'corpus.json');
    this.progressFile = path.join(dir, 'progress.json');
  }

  private loadCorpus(): IeltsWritingCorpus | null {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(this.file);
    } catch {
      this.cache = null;
      return null;
    }
    if (this.cache && this.cache.mtimeMs === stat.mtimeMs && this.cache.size === stat.size) {
      return this.cache.corpus;
    }
    let corpus: IeltsWritingCorpus | null = null;
    try {
      const parsed = CorpusSchema.safeParse(readJsonFile<unknown>(this.file, null));
      if (parsed.success) corpus = parsed.data as IeltsWritingCorpus;
      else console.warn('[ielts-corpus] corpus.json 结构不对，已忽略。');
    } catch (error) {
      console.warn('[ielts-corpus] corpus.json 读取失败：', error);
    }
    // 解析失败不缓存，用户改好文件后下一次请求就能读到。
    this.cache = corpus ? { mtimeMs: stat.mtimeMs, size: stat.size, corpus } : null;
    return corpus;
  }

  private loadProgress(): IeltsCorpusProgress {
    if (!fs.existsSync(this.progressFile)) return { ...EMPTY_PROGRESS };
    const raw = readJsonFile<Partial<IeltsCorpusProgress>>(this.progressFile, {});
    return {
      favorites: cleanIds(raw.favorites, null),
      mastered: cleanIds(raw.mastered, null),
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 80) : '',
    };
  }

  snapshot(): IeltsCorpusSnapshot {
    const corpus = this.loadCorpus();
    return {
      available: Boolean(corpus),
      corpus,
      progress: this.loadProgress(),
    };
  }

  saveProgress(input: { favorites?: unknown; mastered?: unknown }): IeltsCorpusProgress {
    const corpus = this.loadCorpus();
    if (!corpus) throw new Error('写作素材还没导入：把 corpus.json 放到 data/ielts-writing/ 再试。');
    const known = new Set<string>([
      ...corpus.words.map((item) => item.id),
      ...corpus.patterns.map((item) => item.id),
    ]);
    const current = this.loadProgress();
    const next: IeltsCorpusProgress = {
      favorites:
        input.favorites === undefined ? current.favorites : cleanIds(input.favorites, known),
      mastered:
        input.mastered === undefined ? current.mastered : cleanIds(input.mastered, known),
      updatedAt: new Date().toISOString(),
    };
    writeJsonAtomic(this.progressFile, next);
    return next;
  }
}
