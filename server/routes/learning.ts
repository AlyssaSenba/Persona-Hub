import type http from 'node:http';
import type {
  CompareReplyInput,
  ExperienceUpdateInput,
  FeedbackInput,
  LabSettings,
  PersonaPatch,
} from '../../src/shared/types.ts';
import { demoReply, toHistory } from '../chat-stream.ts';
import { json } from '../http.ts';
import { consolidateLearning, isSensitiveFeedback, type LearningStore } from '../learning.ts';
import { buildSystemPrompt } from '../persona.ts';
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

export interface LearningRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  learningStore: LearningStore;
  loadSettings: () => LabSettings;
  resolveApiKey: () => { key: string | null };
  budgetBlocked: () => boolean;
  budgetError: () => Error;
  getPersonaText: () => { text: string };
  activePatches: () => PersonaPatch[];
  completeDeepSeek: CompleteFn;
}

/** 磨合/反馈：反馈记录、快照、整理经验、A/B 重写、经验收件箱更新。 */
export async function handleLearningRoute(
  ctx: LearningRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (p !== '/api/feedback' && !p.startsWith('/api/learning')) return false;

  if (method === 'POST' && p === '/api/feedback') {
    const input = (await ctx.readBody(req)) as FeedbackInput;
    if (!clampText(input.userText, 2000) || !clampText(input.reply, 4000)) {
      json(res, 400, { error: '反馈缺少用户原话或回复。' });
      return true;
    }
    if (isSensitiveFeedback(input)) {
      json(res, 200, { skipped: true, reason: 'sensitive' });
      return true;
    }
    const moment = ctx.learningStore.appendMoment(input);
    json(res, 200, { moment });
    return true;
  }
  if (method === 'GET' && p === '/api/learning') {
    json(res, 200, ctx.learningStore.snapshot());
    return true;
  }
  if (method === 'POST' && p === '/api/learning/consolidate') {
    const settings = ctx.loadSettings();
    const key = ctx.resolveApiKey().key;
    if (!key || settings.demoMode) {
      json(res, 400, { error: '需要真实 API Key；演示模式不能整理经验。' });
      return true;
    }
    if (ctx.budgetBlocked()) {
      json(res, 429, { error: ctx.budgetError().message });
      return true;
    }
    const result = await consolidateLearning({
      store: ctx.learningStore,
      personaText: ctx.getPersonaText().text,
      settings,
      complete: (prompt) =>
        ctx.completeDeepSeek(
          key,
          [
            { role: 'system', content: '你是严格的经验复盘器。只输出 JSON。' },
            { role: 'user', content: prompt },
          ],
          {
            jsonMode: true,
            maxTokens: 1000,
            temperature: 0.3,
            usageKind: 'learning.consolidate',
          },
        ),
    });
    json(res, 200, result);
    return true;
  }
  if (method === 'POST' && p === '/api/learning/compare') {
    const input = (await ctx.readBody(req)) as CompareReplyInput;
    const userText = clampText(input.userText, 2000);
    const reply = clampText(input.reply, 4000);
    if (!userText || !reply) {
      json(res, 400, { error: '对比缺少用户原话或原回复。' });
      return true;
    }
    if (isSensitiveFeedback({ userText, reply, signal: 'dislike' })) {
      json(res, 200, { skipped: true, reason: 'sensitive' });
      return true;
    }
    const settings = ctx.loadSettings();
    const key = ctx.resolveApiKey().key;
    if (!key || settings.demoMode) {
      json(res, 200, { alternative: demoReply(userText), demo: true });
      return true;
    }
    if (ctx.budgetBlocked()) {
      json(res, 429, { error: ctx.budgetError().message });
      return true;
    }
    const experienceLines = ctx.learningStore
      .activeExperiences(5)
      .map((experience) => experience.text);
    const basePrompt = buildSystemPrompt(
      ctx.getPersonaText().text,
      settings,
      ctx.activePatches(),
      undefined,
      undefined,
      experienceLines,
    );
    const systemPrompt = [
      basePrompt,
      '',
      '【本轮重写】',
      `用户刚说：${userText}`,
      `你上一版回复：${reply}`,
      '请再写一版：保持人设、长度和信息量，不要重复上一版的开头/句式；不要解释你在重写，不要提“对比/上一版”。',
    ].join('\n');
    const alternative = await ctx.completeDeepSeek(
      key,
      [
        { role: 'system', content: systemPrompt },
        ...toHistory(input.history ?? []),
        { role: 'user', content: userText },
      ],
      { maxTokens: 450, temperature: 0.9, usageKind: 'learning.compare' },
    );
    if (!alternative.trim()) {
      json(res, 502, { error: '没有生成出对比回复。' });
      return true;
    }
    json(res, 200, { alternative: alternative.trim() });
    return true;
  }
  if (method === 'POST' && p === '/api/learning/update') {
    const input = (await ctx.readBody(req)) as ExperienceUpdateInput;
    try {
      json(res, 200, ctx.learningStore.update(input));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  return false;
}
