import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import type {
  IeltsAttempt,
  IeltsCheckResult,
  IeltsReadingAttempt,
  IeltsReadingCheckResult,
  IeltsWrongQuestion,
  LabSettings,
} from '../../src/shared/types.ts';
import { gradeIeltsAnswers } from '../ielts-answers.ts';
import type { IeltsLibrary } from '../ielts-library.ts';
import { gradeIeltsReading } from '../ielts-reading-answers.ts';
import { ieltsWritingPrompt } from '../ielts-writing-prompts.ts';
import { ieltsWritingPromptForModel, parseIeltsWritingReview } from '../ielts-writing.ts';
import type { IeltsWritingCorpusStore } from '../ielts-writing-corpus.ts';
import type { IeltsWrongStore } from '../ielts-wrong.ts';
import { json } from '../http.ts';
import { countEnglishWords } from '../language-practice.ts';
import type { LanguageStore } from '../language-store.ts';
import { clampText } from '../text.ts';

type CompleteFn = (
  key: string,
  messages: Array<{ role: string; content: string }>,
  options?: {
    jsonMode?: boolean;
    maxTokens?: number;
    temperature?: number;
    usageKind?: string;
  },
) => Promise<string>;

export interface IeltsRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  ieltsLibrary: IeltsLibrary;
  ieltsWrong: IeltsWrongStore;
  ieltsCorpus: IeltsWritingCorpusStore;
  languageStore: LanguageStore;
  dataDir: string;
  serveLocalFile: (req: http.IncomingMessage, res: http.ServerResponse, file: string) => void;
  loadSettings: () => LabSettings;
  resolveApiKey: () => { key: string | null };
  budgetBlocked: () => boolean;
  budgetError: () => Error;
  completeDeepSeek: CompleteFn;
}

function isUnderRoot(file: string, root: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(file));
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/** 雅思本地真题：索引/媒体/判分/答题记录/写作/错题本。 */
export async function handleIeltsRoute(
  ctx: IeltsRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (!p.startsWith('/api/ielts')) return false;

  if (method === 'GET' && p === '/api/ielts/library') {
    try {
      json(res, 200, ctx.ieltsLibrary.snapshot(url.searchParams.get('refresh') === '1'));
    } catch (error) {
      json(res, 500, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/ielts/root') {
    const input = (await ctx.readBody(req)) as { root?: unknown };
    try {
      json(res, 200, ctx.ieltsLibrary.setRoot(String(input.root ?? '')));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'GET' && p.startsWith('/api/ielts/audio/')) {
    const id = decodeURIComponent(p.slice('/api/ielts/audio/'.length));
    const file = ctx.ieltsLibrary.audioFile(id);
    if (!file || !isUnderRoot(file, ctx.ieltsLibrary.rootDir())) {
      json(res, 404, { error: '没有找到这段音频。' });
      return true;
    }
    ctx.serveLocalFile(req, res, file);
    return true;
  }
  if (method === 'GET' && p.startsWith('/api/ielts/pdf/')) {
    const id = decodeURIComponent(p.slice('/api/ielts/pdf/'.length));
    const file = ctx.ieltsLibrary.pdfFile(id);
    if (!file || !isUnderRoot(file, ctx.ieltsLibrary.rootDir())) {
      json(res, 404, { error: '没有找到这份 PDF。' });
      return true;
    }
    ctx.serveLocalFile(req, res, file);
    return true;
  }
  if (method === 'GET' && p === '/api/ielts/page') {
    const book = Number(url.searchParams.get('book'));
    const test = Number(url.searchParams.get('test'));
    const page = Number(url.searchParams.get('page'));
    if (
      ![15, 16, 17, 18, 19, 20].includes(book) ||
      ![1, 2, 3, 4].includes(test) ||
      !Number.isInteger(page) ||
      page < 1 ||
      page > 200
    ) {
      json(res, 400, { error: '页码参数不对。' });
      return true;
    }
    const file = path.join(ctx.dataDir, 'ielts-pages', `${book}-${test}`, `${page}.png`);
    if (!fs.existsSync(file)) {
      json(res, 404, { error: '这页图还没生成；请先运行雅思页导入脚本。' });
      return true;
    }
    ctx.serveLocalFile(req, res, file);
    return true;
  }
  if (method === 'POST' && p === '/api/ielts/check') {
    const input = (await ctx.readBody(req)) as {
      book?: unknown;
      test?: unknown;
      answers?: unknown;
      saveAttempt?: unknown;
    };
    const book = Number(input.book);
    const test = Number(input.test);
    if (![15, 16, 17, 18, 19, 20].includes(book) || ![1, 2, 3, 4].includes(test)) {
      json(res, 400, { error: '册号或 Test 号不对。' });
      return true;
    }
    const answers =
      input.answers && typeof input.answers === 'object' && !Array.isArray(input.answers)
        ? (input.answers as Record<string, unknown>)
        : {};
    try {
      const result: IeltsCheckResult = gradeIeltsAnswers(book, test, answers);
      const attempt: IeltsAttempt = {
        id: randomUUID(),
        book,
        test,
        score: result.score,
        total: 40,
        note: '',
        sections: result.sectionScores,
        autoGraded: true,
        createdAt: new Date().toISOString(),
      };
      // “只重做错题”是局部练习，不是完整模考；默认不写 attempt，避免把低分算进复盘。
      const saveAttempt = input.saveAttempt !== false;
      if (saveAttempt) ctx.languageStore.saveIeltsAttempt(attempt);
      json(res, 200, { result, attempt: saveAttempt ? attempt : null });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/ielts/reading/check') {
    const input = (await ctx.readBody(req)) as {
      book?: unknown;
      test?: unknown;
      answers?: unknown;
    };
    const book = Number(input.book);
    const test = Number(input.test);
    if (![15, 16, 17, 18, 19, 20].includes(book) || ![1, 2, 3, 4].includes(test)) {
      json(res, 400, { error: '册号或 Test 号不对。' });
      return true;
    }
    const answers =
      input.answers && typeof input.answers === 'object' && !Array.isArray(input.answers)
        ? (input.answers as Record<string, unknown>)
        : {};
    try {
      const result: IeltsReadingCheckResult = gradeIeltsReading(book, test, answers);
      const attempt: IeltsReadingAttempt = {
        id: randomUUID(),
        book,
        test,
        score: result.score,
        total: 40,
        passageScores: result.sectionScores,
        band: result.band,
        createdAt: new Date().toISOString(),
      };
      ctx.languageStore.saveIeltsReadingAttempt(attempt);
      json(res, 200, { result, attempt });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/ielts/attempts') {
    const input = (await ctx.readBody(req)) as {
      book?: unknown;
      test?: unknown;
      score?: unknown;
      note?: unknown;
      sections?: unknown;
      autoGraded?: unknown;
    };
    const book = Number(input.book);
    const test = Number(input.test);
    const score = Number(input.score);
    if (![15, 16, 17, 18, 19, 20, 21, 22].includes(book) || ![1, 2, 3, 4].includes(test)) {
      json(res, 400, { error: '册号或 Test 号不对。' });
      return true;
    }
    if (!Number.isFinite(score) || score < 0 || score > 40) {
      json(res, 400, { error: '听力分数只能是 0–40。' });
      return true;
    }
    const sections =
      Array.isArray(input.sections) && input.sections.length === 4
        ? input.sections.map((value) => {
            const number = Number(value);
            return Number.isFinite(number) ? Math.max(0, Math.min(10, Math.round(number))) : 0;
          })
        : undefined;
    const attempt: IeltsAttempt = {
      id: randomUUID(),
      book,
      test,
      score: Math.round(score),
      total: 40,
      note: clampText(input.note, 300),
      sections,
      autoGraded: input.autoGraded === true,
      createdAt: new Date().toISOString(),
    };
    ctx.languageStore.saveIeltsAttempt(attempt);
    json(res, 200, { attempt });
    return true;
  }
  if (method === 'GET' && p === '/api/ielts/attempts') {
    json(res, 200, { attempts: ctx.languageStore.listIeltsAttempts(20) });
    return true;
  }
  if (method === 'GET' && p === '/api/ielts/reading/attempts') {
    json(res, 200, { attempts: ctx.languageStore.listIeltsReadingAttempts(20) });
    return true;
  }
  if (method === 'GET' && p === '/api/ielts/writing/drafts') {
    json(res, 200, { drafts: ctx.languageStore.listIeltsDrafts() });
    return true;
  }
  if (method === 'POST' && p === '/api/ielts/writing/draft') {
    const input = (await ctx.readBody(req)) as {
      book?: unknown;
      test?: unknown;
      task?: unknown;
      text?: unknown;
    };
    const book = Number(input.book);
    const test = Number(input.test);
    const task = Number(input.task);
    if (
      ![15, 16, 17, 18, 19, 20].includes(book) ||
      ![1, 2, 3, 4].includes(test) ||
      (task !== 1 && task !== 2)
    ) {
      json(res, 400, { error: '册号、Test 号或 Task 号不对。' });
      return true;
    }
    const draft = ctx.languageStore.saveIeltsDraft({
      key: '',
      book,
      test,
      task: task as 1 | 2,
      text: clampText(input.text, 20_000),
      updatedAt: '',
    });
    json(res, 200, { draft });
    return true;
  }
  if (method === 'GET' && p === '/api/ielts/writing/corpus') {
    json(res, 200, ctx.ieltsCorpus.snapshot());
    return true;
  }
  if (method === 'POST' && p === '/api/ielts/writing/corpus/progress') {
    const input = (await ctx.readBody(req)) as { favorites?: unknown; mastered?: unknown } | null;
    if (!input || typeof input !== 'object') {
      json(res, 400, { error: '请求体必须是对象。' });
      return true;
    }
    if (input.favorites !== undefined && !Array.isArray(input.favorites)) {
      json(res, 400, { error: 'favorites 必须是数组。' });
      return true;
    }
    if (input.mastered !== undefined && !Array.isArray(input.mastered)) {
      json(res, 400, { error: 'mastered 必须是数组。' });
      return true;
    }
    try {
      const progress = ctx.ieltsCorpus.saveProgress(input);
      json(res, 200, { progress });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      json(res, message.includes('还没导入') ? 400 : 500, { error: message });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/ielts/writing/review') {
    const input = (await ctx.readBody(req)) as {
      book?: unknown;
      test?: unknown;
      task?: unknown;
      text?: unknown;
      chartNotes?: unknown;
    };
    const book = Number(input.book);
    const test = Number(input.test);
    const task = Number(input.task ?? 2);
    if (
      ![15, 16, 17, 18, 19, 20].includes(book) ||
      ![1, 2, 3, 4].includes(test) ||
      (task !== 1 && task !== 2)
    ) {
      json(res, 400, { error: '只批改 Task 1/2，册号或 Test 号也不对。' });
      return true;
    }
    const info = ieltsWritingPrompt(book, test, task);
    if (!info) {
      json(res, 400, { error: `这套没有可批改的 Task ${task} 题面。` });
      return true;
    }
    if (task === 1) {
      let hasPage = false;
      try {
        const testInfo = ctx.ieltsLibrary
          .snapshot(false)
          .books.flatMap((entry) => entry.tests)
          .find((entry) => entry.book === book && entry.test === test);
        hasPage = Boolean(testInfo?.writingPages.length);
      } catch {
        hasPage = false;
      }
      if (!hasPage) {
        json(res, 400, { error: '这套没有定位到 Task 1 写作页，先扫描 PDF 再试。' });
        return true;
      }
    }
    const chartNotes = task === 1 ? clampText(input.chartNotes, 4000).trim() : '';
    const text = clampText(input.text, 20_000).trim();
    if (countEnglishWords(text) < 50) {
      json(res, 400, { error: '至少写 50 个英文单词再提交批改。' });
      return true;
    }
    const settings = ctx.loadSettings();
    const key = ctx.resolveApiKey().key;
    if (!key || settings.demoMode) {
      json(res, 400, {
        error: '写作批改要调用模型，先在设置里填 API Key（并关闭演示模式）。',
      });
      return true;
    }
    if (ctx.budgetBlocked()) {
      json(res, 429, { error: ctx.budgetError().message });
      return true;
    }
    try {
      const modelPrompt = ieltsWritingPromptForModel(info, text, chartNotes);
      const raw = await ctx.completeDeepSeek(
        key,
        [
          { role: 'system', content: modelPrompt.system },
          { role: 'user', content: modelPrompt.user },
        ],
        { jsonMode: true, maxTokens: 2400, temperature: 0.3, usageKind: 'language.ielts-writing' },
      );
      const review = parseIeltsWritingReview(raw, info, text, chartNotes);
      ctx.languageStore.saveIeltsWriting(review);
      json(res, 200, { review });
    } catch (error) {
      json(res, 502, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'GET' && p === '/api/ielts/writing/reviews') {
    const limit = Number(url.searchParams.get('limit')) || 20;
    json(res, 200, { reviews: ctx.languageStore.listIeltsWritings(limit) });
    return true;
  }
  if (method === 'GET' && p === '/api/ielts/wrong') {
    json(res, 200, { wrongs: ctx.ieltsWrong.list() });
    return true;
  }
  if (method === 'POST' && p === '/api/ielts/wrong') {
    const input = (await ctx.readBody(req)) as { wrongs?: unknown };
    if (!Array.isArray(input.wrongs)) {
      json(res, 400, { error: 'wrongs 必须是数组。' });
      return true;
    }
    const wrongs = ctx.ieltsWrong.save(input.wrongs as IeltsWrongQuestion[]);
    json(res, 200, { wrongs });
    return true;
  }
  return false;
}
