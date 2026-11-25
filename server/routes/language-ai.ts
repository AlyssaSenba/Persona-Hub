import { randomUUID } from 'node:crypto';
import type http from 'node:http';
import type {
  LanguageId,
  LanguageOutput,
  LanguageOutputLevel,
  LanguageWritingFeedbackInput,
  LabSettings,
} from '../../src/shared/types.ts';
import {
  builtinReading,
  checkReading,
  normalizeReadingLevel,
  parseReading,
  parseWritingFeedback,
  pickWritingPrompt,
  readingPrompt,
  writingPromptForModel,
} from '../language-practice.ts';
import {
  normalizeOutputPrompt,
  outputPromptForModel,
  parseOutputFeedback,
  pickOutputPrompt,
} from '../language-output.ts';
import type { LanguageStore } from '../language-store.ts';
import type { MemoryClient } from '../memory-client.ts';
import { json } from '../http.ts';
import { clampText } from '../text.ts';

export interface LanguageAiRouteContext {
  languageStore: LanguageStore;
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  loadSettings: () => LabSettings;
  resolveApiKey: () => { key: string | null };
  budgetBlocked: () => boolean;
  budgetError: () => Error;
  completeDeepSeek: (
    key: string,
    messages: Array<{ role: string; content: string }>,
    options: {
      maxTokens?: number;
      jsonMode?: boolean;
      temperature?: number;
      usageKind?: string;
    },
  ) => Promise<string>;
  languageMemoryClient: MemoryClient;
}

/** 需要模型/提示词 helper 的外语路由：输出批改、错误本、周复盘、阅读生成、写作反馈。 */
export async function handleLanguageAiRoute(
  ctx: LanguageAiRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  const store = ctx.languageStore;
  if (!p.startsWith('/api/language')) return false;

  if (method === 'GET' && p === '/api/language/output/prompt') {
    const language: LanguageId =
      url.searchParams.get('language') === 'ja'
        ? 'ja'
        : url.searchParams.get('language') === 'en'
          ? 'en'
          : store.settings().language;
    const variant = Number(url.searchParams.get('variant')) || 0;
    const levelRaw = url.searchParams.get('level');
    const level: LanguageOutputLevel =
      levelRaw === 'N5' || levelRaw === 'N4' || levelRaw === 'N3' ? levelRaw : 'all';
    json(res, 200, { prompt: pickOutputPrompt(language, variant, new Date(), level) });
    return true;
  }

  if (method === 'POST' && p === '/api/language/output') {
    const input = (await ctx.readBody(req)) as {
      language?: unknown;
      prompt?: unknown;
      text?: unknown;
    };
    const language: LanguageId = input.language === 'ja' ? 'ja' : 'en';
    const text = clampText(input.text, 6000).trim();
    if (!text || text.length < (language === 'ja' ? 10 : 20)) {
      json(res, 400, {
        error:
          language === 'ja'
            ? '至少写 10 个字符再提交。'
            : '至少写一两句完整的英文再提交。',
      });
      return true;
    }
    const prompt =
      normalizeOutputPrompt(input.prompt, language) ??
      pickOutputPrompt(language, 0, new Date());
    const base: LanguageOutput = {
      id: randomUUID(),
      language,
      prompt,
      text,
      feedback: null,
      createdAt: new Date().toISOString(),
    };
    const settings = ctx.loadSettings();
    const key = ctx.resolveApiKey().key;
    if (!key || settings.demoMode) {
      store.saveOutput(base);
      json(res, 200, { output: base, graded: false });
      return true;
    }
    if (ctx.budgetBlocked()) {
      json(res, 429, { error: ctx.budgetError().message });
      return true;
    }
    try {
      const modelPrompt = outputPromptForModel(prompt, text);
      const raw = await ctx.completeDeepSeek(
        key,
        [
          { role: 'system', content: modelPrompt.system },
          { role: 'user', content: modelPrompt.user },
        ],
        { jsonMode: true, maxTokens: 1000, temperature: 0.4, usageKind: 'language.output' },
      );
      const output: LanguageOutput = { ...base, feedback: parseOutputFeedback(raw) };
      store.saveOutput(output);
      json(res, 200, { output, graded: true });
    } catch (error) {
      json(res, 502, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }

  if (method === 'GET' && p === '/api/language/outputs') {
    const language: LanguageId =
      url.searchParams.get('language') === 'ja'
        ? 'ja'
        : url.searchParams.get('language') === 'en'
          ? 'en'
          : store.settings().language;
    const limit = Number(url.searchParams.get('limit')) || 5;
    json(res, 200, { outputs: store.listOutputs(language, limit) });
    return true;
  }

  if (method === 'POST' && p === '/api/language/errors') {
    const input = (await ctx.readBody(req)) as {
      original?: unknown;
      suggestion?: unknown;
      reason?: unknown;
    };
    try {
      const result = store.addError({
        original: String(input.original ?? ''),
        suggestion: String(input.suggestion ?? ''),
        reason: input.reason === undefined ? '' : String(input.reason),
      });
      json(res, 200, result);
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }

  if (method === 'GET' && p === '/api/language/errors') {
    json(res, 200, { errors: store.errors() });
    return true;
  }

  if (method === 'GET' && p === '/api/language/weekly') {
    const language: LanguageId =
      url.searchParams.get('language') === 'ja'
        ? 'ja'
        : url.searchParams.get('language') === 'en'
          ? 'en'
          : store.settings().language;
    json(res, 200, store.weekly(language));
    return true;
  }

  if (method === 'POST' && p === '/api/language/weekly/archive') {
    const settings = store.settings();
    const summary = store.weekly(settings.language);
    const languageName = settings.language === 'ja' ? '日语' : '英语';
    try {
      ctx.languageMemoryClient.ingest({
        id: `language.weekly:${randomUUID()}`,
        kind: 'language.weekly',
        occurredAt: new Date().toISOString(),
        payload: { ...summary, languageName },
      });
      json(res, 200, {
        saved: true,
        message: `本周${languageName}复盘已写入记忆候选；到设置 → 记忆里批准后才会被检索。`,
      });
    } catch (error) {
      json(res, 500, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }

  if (method === 'POST' && p === '/api/language/reading/generate') {
    const input = (await ctx.readBody(req)) as { level?: unknown };
    const level = normalizeReadingLevel(input.level);
    if (store.settings().deck !== 'ielts') {
      json(res, 400, { error: '阅读/写作目前只对雅思词表开放；先在右栏切到「雅思」。' });
      return true;
    }
    const settings = ctx.loadSettings();
    const key = ctx.resolveApiKey().key;
    if (!key || settings.demoMode) {
      const exercise = builtinReading(level);
      store.saveReading(exercise);
      json(res, 200, { exercise });
      return true;
    }
    if (ctx.budgetBlocked()) {
      json(res, 429, { error: ctx.budgetError().message });
      return true;
    }
    try {
      const prompt = readingPrompt(level);
      const raw = await ctx.completeDeepSeek(
        key,
        [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
        { jsonMode: true, maxTokens: 1400, temperature: 0.8, usageKind: 'language.reading' },
      );
      const exercise = parseReading(raw, level);
      store.saveReading(exercise);
      json(res, 200, { exercise });
    } catch (error) {
      json(res, 502, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }

  if (method === 'POST' && p === '/api/language/reading/check') {
    const input = (await ctx.readBody(req)) as { id?: unknown; answers?: unknown };
    const exercise = store.getReading(String(input.id ?? ''));
    if (!exercise) {
      json(res, 404, { error: '这篇阅读题已经不在了，请重新生成。' });
      return true;
    }
    const answers = Array.isArray(input.answers) ? input.answers : [];
    json(res, 200, checkReading(exercise, answers as Array<number | null>));
    return true;
  }

  if (method === 'GET' && p === '/api/language/writing/prompt') {
    if (store.settings().deck !== 'ielts') {
      json(res, 400, { error: '阅读/写作目前只对雅思词表开放；先在右栏切到「雅思」。' });
      return true;
    }
    json(res, 200, { prompt: pickWritingPrompt(url.searchParams.get('topic') ?? undefined) });
    return true;
  }

  if (method === 'POST' && p === '/api/language/writing/feedback') {
    const input = (await ctx.readBody(req)) as LanguageWritingFeedbackInput;
    if (store.settings().deck !== 'ielts') {
      json(res, 400, { error: '阅读/写作目前只对雅思词表开放；先在右栏切到「雅思」。' });
      return true;
    }
    const text = clampText(input.text, 20_000).trim();
    if (!text || text.length < 40) {
      json(res, 400, { error: '至少写一两句完整的英文再提交。' });
      return true;
    }
    const rawPrompt = (input.prompt ?? {}) as Partial<LanguageWritingFeedbackInput['prompt']>;
    const prompt =
      rawPrompt && typeof rawPrompt.prompt === 'string' && rawPrompt.prompt.trim()
        ? {
            id: String(rawPrompt.id ?? 'custom').slice(0, 60),
            title: String(rawPrompt.title ?? '自定义题目').slice(0, 80),
            prompt: rawPrompt.prompt.slice(0, 2000),
            tips: Array.isArray(rawPrompt.tips)
              ? rawPrompt.tips.map((tip) => String(tip).slice(0, 120)).slice(0, 5)
              : [],
            minWords: Math.max(40, Math.min(800, Number(rawPrompt.minWords) || 250)),
          }
        : pickWritingPrompt();
    const settings = ctx.loadSettings();
    const key = ctx.resolveApiKey().key;
    if (!key || settings.demoMode) {
      json(res, 400, {
        error: '写作批改要调用模型，先在设置里填 API Key（并关闭演示模式）；阅读可以先看内置短文。',
      });
      return true;
    }
    if (ctx.budgetBlocked()) {
      json(res, 429, { error: ctx.budgetError().message });
      return true;
    }
    try {
      const modelPrompt = writingPromptForModel(prompt, text);
      const raw = await ctx.completeDeepSeek(
        key,
        [
          { role: 'system', content: modelPrompt.system },
          { role: 'user', content: modelPrompt.user },
        ],
        { jsonMode: true, maxTokens: 2200, temperature: 0.4, usageKind: 'language.writing' },
      );
      const feedback = parseWritingFeedback(raw, prompt, text);
      store.saveWriting(feedback);
      json(res, 200, { feedback });
    } catch (error) {
      json(res, 502, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }

  if (method === 'GET' && p === '/api/language/writings') {
    const limit = Number(url.searchParams.get('limit')) || 5;
    json(res, 200, { writings: store.listWritings(limit) });
    return true;
  }

  return false;
}
