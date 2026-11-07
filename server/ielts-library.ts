import fs from 'node:fs';
import path from 'node:path';
import type {
  IeltsBookInfo,
  IeltsLibrarySnapshot,
  IeltsSectionInfo,
  IeltsTestInfo,
} from '../src/shared/types.ts';
import { readJsonFile, writeJsonAtomic } from './json-file.ts';
import { hasIeltsAnswerKey } from './ielts-answers.ts';
import { hasIeltsReadingAnswerKey } from './ielts-reading-answers.ts';
import { ieltsWritingPrompt } from './ielts-writing-prompts.ts';

/**
 * 本地剑桥雅思真题库：只索引用户机器上的 mp3/pdf，不复制、不上传。
 *
 * 目录结构不固定，所以按文件名/父目录推断“剑 N / Test N / Section N”；
 * 找不到的册不会伪造，前端会显示 missingBooks。
 */

const DEFAULT_ROOT = 'D:\\BaiduNetdiskDownload';
const BOOKS = [15, 16, 17, 18, 19, 20, 21, 22];
const AUDIO_EXT = new Set(['.mp3', '.m4a', '.wav']);
const PDF_EXT = new Set(['.pdf']);
const MAX_DEPTH = 6;

/** 只渲染听力题页；页码已按各书目录/试读页核对。 */
const LISTENING_PAGES: Record<number, Record<number, number[]>> = {
  15: { 1: [12, 13, 14, 15, 16, 17], 2: [33, 34, 35, 36, 37, 38], 3: [54, 55, 56, 57, 58, 59], 4: [76, 77, 78, 79, 80, 81] },
  16: { 1: [10, 11, 12, 13, 14, 15], 2: [32, 33, 34, 35, 36, 37], 3: [55, 56, 57, 58, 59, 60], 4: [76, 77, 78, 79, 80, 81] },
  17: { 1: [10, 11, 12, 13, 14, 15], 2: [31, 32, 33, 34, 35, 36], 3: [52, 53, 54, 55, 56, 57], 4: [74, 75, 76, 77, 78, 79] },
  18: { 1: [12, 13, 14, 15, 16, 17], 2: [34, 35, 36, 37, 38, 39], 3: [57, 58, 59, 60, 61, 62], 4: [80, 81, 82, 83, 84, 85] },
  19: { 1: [12, 13, 14, 15, 16, 17], 2: [35, 36, 37, 38, 39, 40], 3: [57, 58, 59, 60, 61, 62], 4: [80, 81, 82, 83, 84, 85] },
  20: { 1: [2, 3, 4, 5], 2: [2, 3, 4, 5, 6], 3: [2, 3, 4, 5, 6], 4: [2, 3, 4, 5, 6] },
};

const READING_PAGES: Record<number, Record<number, number[]>> = {
  15: { 1: [18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29], 2: [39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50], 3: [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71], 4: [82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93] },
  16: { 1: [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27], 2: [38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49], 3: [61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72], 4: [82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93] },
  17: { 1: [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27], 2: [37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48], 3: [58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69], 4: [80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91] },
  18: { 1: [18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29], 2: [40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51], 3: [63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74], 4: [86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97] },
  19: { 1: [18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29], 2: [41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52], 3: [63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74], 4: [86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97] },
  20: { 1: [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17], 2: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23], 3: [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21], 4: [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21] },
};

/** 只渲染写作题页；Task 1/2 的具体页码按各书目录逐页核对过，不按“前一页”猜。 */
const WRITING_PAGES: Record<number, Record<number, number[]>> = {
  15: { 1: [30, 31], 2: [51, 52], 3: [73, 74], 4: [95, 96] },
  16: { 1: [29, 30], 2: [52, 53], 3: [73, 74], 4: [95, 96] },
  17: { 1: [28, 29], 2: [50, 51], 3: [72, 73], 4: [93, 94] },
  18: { 1: [31, 32], 2: [54, 55], 3: [77, 78], 4: [98, 99] },
  19: { 1: [32, 33], 2: [54, 55], 3: [77, 78], 4: [98, 99] },
  // C20 Test1 的 PDF 只有 Task 1（且跨两页），没有 Task 2；Test2–4 的 Task 2
  // 题面混在答案/范文页里，没有独立写作页，因此这里不塞页图，只给题面文字。
  20: { 1: [], 2: [], 3: [], 4: [] },
};

const READING_ANSWER_PAGES: Record<number, Record<number, number[]>> = {
  15: { 1: [122], 2: [124], 3: [126], 4: [128] },
  16: { 1: [122], 2: [124], 3: [126], 4: [128] },
  17: { 1: [120], 2: [122], 3: [124], 4: [126] },
  18: { 1: [122], 2: [124], 3: [126], 4: [128] },
  19: { 1: [123], 2: [125], 3: [127], 4: [129] },
  20: { 1: [21, 22], 2: [24], 3: [22], 4: [21, 22] },
};

interface PdfEntry {
  id: string;
  name: string;
  size: number;
  file: string;
}

interface ScanResult {
  snapshot: IeltsLibrarySnapshot;
  audioPaths: Map<string, string>;
  pdfPaths: Map<string, string>;
}

function baseName(file: string): string {
  return path.basename(file, path.extname(file));
}

function inferBook(context: string): number | null {
  const patterns = [
    /剑\s*(1[5-9]|2[0-2])/,
    /剑桥雅思(?:真题)?\s*(1[5-9]|2[0-2])/,
    /(?:^|[^a-z0-9])c\s*(1[5-9]|2[0-2])/i,
    /ielts\s*(1[5-9]|2[0-2])/i,
    /(?:^|[^0-9])(1[5-9]|2[0-2])\s*音频/,
    /(?:^|[^0-9])(1[5-9]|2[0-2])[-_]\d/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(context);
    if (!match) continue;
    const book = Number(match[1]);
    if (BOOKS.includes(book)) return book;
  }
  return null;
}

function inferTestSection(fileName: string): { test: 1 | 2 | 3 | 4; section: 1 | 2 | 3 | 4 } | null {
  const name = baseName(fileName);
  const patterns = [
    /(?:test|t)\s*([1-4])[^\d]{0,16}(?:audio|part|p|s)\s*([1-4])/i,
    /T([1-4])S([1-4])/i,
    /T([1-4])[-_]P([1-4])/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(name);
    if (match) {
      return { test: Number(match[1]) as 1 | 2 | 3 | 4, section: Number(match[2]) as 1 | 2 | 3 | 4 };
    }
  }
  // 18-1-1 / 18-1-2：先去掉前面的册号，再取 test-section。
  const stripped = name.replace(/^(?:1[5-9]|2[0-2])[-_]/, '');
  const match = /(?:^|\D)([1-4])[-_]([1-4])(?:\D|$)/.exec(stripped);
  if (match) {
    return { test: Number(match[1]) as 1 | 2 | 3 | 4, section: Number(match[2]) as 1 | 2 | 3 | 4 };
  }
  return null;
}

function inferPdf(file: string): { book: number; test: 1 | 2 | 3 | 4 | null } | null {
  const name = baseName(file);
  const book = inferBook(name);
  if (!book) return null;
  const match = /test\s*([1-4])/i.exec(name);
  return { book, test: match ? (Number(match[1]) as 1 | 2 | 3 | 4) : null };
}

function fileSize(file: string): number {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
}

function scanRoot(root: string): ScanResult {
  const audioFiles: string[] = [];
  const pdfFiles: string[] = [];

  const walk = (dir: string, depth: number): void => {
    if (depth > MAX_DEPTH) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      if (entry.name === 'System Volume Information' || entry.name === '$RECYCLE.BIN') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (AUDIO_EXT.has(ext)) audioFiles.push(full);
      else if (PDF_EXT.has(ext)) pdfFiles.push(full);
    }
  };
  walk(root, 0);

  const bookPdf = new Map<number, PdfEntry>();
  const testPdf = new Map<string, PdfEntry>();
  const pdfPaths = new Map<string, string>();

  for (const file of pdfFiles) {
    const info = inferPdf(file);
    if (!info) continue;
    const entry: PdfEntry = {
      id: '',
      name: path.basename(file),
      size: fileSize(file),
      file,
    };
    if (info.test) {
      const id = `pdf-c${info.book}-t${info.test}`;
      const key = `${info.book}-${info.test}`;
      const previous = testPdf.get(key);
      if (!previous || entry.size > previous.size) {
        entry.id = id;
        testPdf.set(key, entry);
        pdfPaths.set(id, file);
      }
    } else {
      const previous = bookPdf.get(info.book);
      if (!previous || entry.size > previous.size) {
        entry.id = `pdf-c${info.book}`;
        bookPdf.set(info.book, entry);
        pdfPaths.set(entry.id, file);
      }
    }
  }

  const tests = new Map<string, { book: number; test: 1 | 2 | 3 | 4; sections: IeltsSectionInfo[] }>();
  const audioPaths = new Map<string, string>();

  for (const file of audioFiles) {
    const context = `${path.basename(path.dirname(file))} ${path.basename(file)}`;
    const book = inferBook(context);
    if (!book) continue;
    const slot = inferTestSection(file);
    if (!slot) continue;
    const key = `${book}-${slot.test}`;
    const id = `c${book}-t${slot.test}-s${slot.section}`;
    const section: IeltsSectionInfo = {
      id,
      section: slot.section,
      fileName: path.basename(file),
      size: fileSize(file),
    };
    const existing = tests.get(key);
    if (existing) {
      const duplicate = existing.sections.find((item) => item.section === slot.section);
      if (duplicate) {
        if (section.size > duplicate.size) {
          existing.sections = existing.sections.map((item) =>
            item.section === slot.section ? section : item,
          );
          audioPaths.set(id, file);
        }
      } else {
        existing.sections.push(section);
        audioPaths.set(id, file);
      }
    } else {
      tests.set(key, { book, test: slot.test, sections: [section] });
      audioPaths.set(id, file);
    }
  }

  const books: IeltsBookInfo[] = [];
  for (const book of BOOKS) {
    const bookTests: IeltsTestInfo[] = [];
    for (const test of [1, 2, 3, 4] as const) {
      const item = tests.get(`${book}-${test}`);
      if (!item) continue;
      const specific = testPdf.get(`${book}-${test}`);
      const general = bookPdf.get(book);
      const pdf = specific ?? general;
      const writingPrompt = ieltsWritingPrompt(book, test, 2);
      bookTests.push({
        id: `c${book}-t${test}`,
        book,
        test,
        pdfId: pdf?.id ?? '',
        pdfName: pdf?.name ?? '',
        pdfSize: pdf?.size ?? 0,
        pages: LISTENING_PAGES[book]?.[test] ?? [],
        readingPages: READING_PAGES[book]?.[test] ?? [],
        writingPages: WRITING_PAGES[book]?.[test] ?? [],
        readingAnswerPages: READING_ANSWER_PAGES[book]?.[test] ?? [],
        writingPromptTask2: writingPrompt?.prompt ?? '',
        writingTitleTask2: writingPrompt?.title ?? '',
        hasAnswerKey: hasIeltsAnswerKey(book, test),
        hasReadingAnswerKey: hasIeltsReadingAnswerKey(book, test),
        sections: item.sections.sort((a, b) => a.section - b.section),
      });
    }
    if (!bookTests.length) continue;
    books.push({ book, tests: bookTests });
  }

  return {
    snapshot: {
      root,
      books,
      missingBooks: BOOKS.filter((book) => !books.some((item) => item.book === book)),
      scannedAt: new Date().toISOString(),
    },
    audioPaths,
    pdfPaths,
  };
}

export class IeltsLibrary {
  private readonly configFile: string;
  private root: string;
  private cache: ScanResult | null = null;
  private cacheAt = 0;

  constructor(configDir: string) {
    this.configFile = path.join(configDir, 'ielts.json');
    const saved = readJsonFile<{ root?: string }>(this.configFile, {});
    this.root =
      process.env.IELTS_ROOT?.trim() || saved.root?.trim() || DEFAULT_ROOT;
  }

  private ensure(force = false): ScanResult {
    const fresh = Date.now() - this.cacheAt < 5000;
    if (!force && this.cache && fresh) return this.cache;
    const next = scanRoot(this.root);
    this.cache = next;
    this.cacheAt = Date.now();
    return next;
  }

  snapshot(force = false): IeltsLibrarySnapshot {
    return this.ensure(force).snapshot;
  }

  rootDir(): string {
    return this.root;
  }

  setRoot(root: string): IeltsLibrarySnapshot {
    const normalized = path.resolve(String(root ?? '').trim());
    if (!fs.existsSync(normalized) || !fs.statSync(normalized).isDirectory()) {
      throw new Error('这个目录不存在，或者不是文件夹。');
    }
    writeJsonAtomic(this.configFile, { root: normalized });
    this.root = normalized;
    this.cache = null;
    this.cacheAt = 0;
    return this.snapshot(true);
  }

  audioFile(id: string): string | null {
    const file = this.ensure().audioPaths.get(id);
    return file && fs.existsSync(file) ? file : null;
  }

  pdfFile(id: string): string | null {
    const file = this.ensure().pdfPaths.get(id);
    return file && fs.existsSync(file) ? file : null;
  }
}
