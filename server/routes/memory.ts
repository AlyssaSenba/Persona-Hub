import { randomUUID } from 'node:crypto';
import type http from 'node:http';
import type {
  ChatMessage,
  LabSettings,
  MemoryContextInput,
  MemoryExtractInput,
  MemoryUpdateInput,
} from '../../src/shared/types.ts';
import { json } from '../http.ts';
import type { MemoryClient } from '../memory-client.ts';
import {
  buildMemoryExtractionPrompt,
  looksIntimate,
  looksSexual,
  parseMemoryExtraction,
  type MemoryStore,
} from '../memory.ts';
import { captureEpisodeFromMessages } from '../memory-episodes.ts';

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

export interface MemoryRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  memoryStore: MemoryStore;
  demoMemoryClient: MemoryClient;
  loadSettings: () => LabSettings;
  resolveApiKey: () => { key: string | null };
  budgetBlocked: () => boolean;
  budgetError: () => Error;
  completeDeepSeek: CompleteFn;
  loadChatHistory: () => ChatMessage[];
}

let extractingMemory = false;

/** 记忆：快照/重建/上下文/模块 demo/卡片更新/抽取（含 L1 情节摘要）。 */
export async function handleMemoryRoute(
  ctx: MemoryRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (p !== '/api/memory' && !p.startsWith('/api/memory/')) return false;

  if (method === 'GET' && p === '/api/memory') {
    json(res, 200, ctx.memoryStore.snapshot());
    return true;
  }
  if (method === 'POST' && p === '/api/memory/rebuild') {
    json(res, 200, ctx.memoryStore.rebuild());
    return true;
  }
  if (method === 'POST' && p === '/api/memory/context') {
    const input = (await ctx.readBody(req)) as MemoryContextInput;
    json(
      res,
      200,
      ctx.memoryStore.contextPack({
        module: String(input.module || 'chat'),
        query: String(input.query || ''),
        room: input.room ? String(input.room) : undefined,
      }),
    );
    return true;
  }
  if (method === 'POST' && p === '/api/memory/demo') {
    const input = (await ctx.readBody(req)) as { text?: unknown };
    const eventId = `demo.note:${randomUUID()}`;
    ctx.demoMemoryClient.ingest({
      id: eventId,
      kind: 'demo.note',
      occurredAt: new Date().toISOString(),
      payload: { text: String(input.text ?? 'demo 事件：模块接入验证') },
    });
    json(res, 200, { eventId });
    return true;
  }
  if (method === 'POST' && p === '/api/memory/update') {
    const input = (await ctx.readBody(req)) as MemoryUpdateInput;
    try {
      json(
        res,
        200,
        ctx.memoryStore.updateCard(input.id, input.action, {
          text: input.text,
          visibility: input.visibility,
          sensitivity: input.sensitivity,
        }),
      );
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/memory/extract') {
    const input = (await ctx.readBody(req)) as MemoryExtractInput;
    const settings = ctx.loadSettings();
    if (!settings.memoryEnabled) {
      json(res, 400, { error: '记忆已关闭；先在设置 → 记忆里打开。' });
      return true;
    }
    const key = ctx.resolveApiKey().key;
    if (!key || settings.demoMode) {
      json(res, 400, { error: '需要真实 API Key 才能整理记忆。' });
      return true;
    }
    if (ctx.budgetBlocked()) {
      json(res, 429, { error: ctx.budgetError().message });
      return true;
    }
    if (extractingMemory) {
      json(res, 409, { error: '正在整理记忆，稍后再试。' });
      return true;
    }
    const supplied = Array.isArray(input.messages) ? input.messages : [];
    const messages = (
      supplied.length ? supplied : ctx.loadChatHistory().slice(-12)
    ).filter(
      (message) =>
        message &&
        (message.role === 'user' || message.role === 'assistant') &&
        Boolean(message.content) &&
        !message.proactive &&
        !message.content.startsWith('[错误]'),
    );
    const safeMessages = settings.r18Enabled
      ? messages
      : messages.filter((message) => !looksSexual(message.content));
    if (!settings.r18Enabled && input.instruction && looksSexual(input.instruction)) {
      json(res, 200, {
        added: 0,
        cards: [],
        message: 'R18 关闭，跳过含性内容的整理。',
      });
      return true;
    }
    if (!input.instruction && safeMessages.length < 2) {
      json(res, 200, {
        added: 0,
        cards: [],
        message:
          !settings.r18Enabled && messages.some((message) => looksSexual(message.content))
            ? 'R18 关闭，跳过含性内容的整理。'
            : '还没有足够聊天可以整理。',
      });
      return true;
    }
    extractingMemory = true;
    try {
      const existing = ctx.memoryStore.listCards();
      const raw = await ctx.completeDeepSeek(
        key,
        [
          { role: 'system', content: '你是严格的记忆整理器。只输出 JSON。' },
          {
            role: 'user',
            content: buildMemoryExtractionPrompt({
              messages: safeMessages,
              existing,
              settings,
              instruction: input.instruction,
            }),
          },
        ],
        { jsonMode: true, maxTokens: 1200, temperature: 0.2, usageKind: 'memory.extract' },
      );
      const parsed = parseMemoryExtraction(raw, safeMessages, existing, settings);
      const added = parsed
        .filter((card) => !ctx.memoryStore.hasDuplicate(card.text))
        .map((card) => ctx.memoryStore.addCard(card));
      ctx.memoryStore.setLastExtractAt(new Date().toISOString());
      // L1：同一批聊天顺便落一条本地情节摘要；失败不影响卡片整理。
      let episodeId: string | undefined;
      try {
        const draft = captureEpisodeFromMessages(safeMessages, {
          sensitivity: safeMessages.some(
            (message) => looksSexual(message.content) || looksIntimate(message.content),
          )
            ? 'sensitive'
            : 'normal',
        });
        if (draft && !ctx.memoryStore.hasEpisodeOverlap(draft.sourceRefs ?? [])) {
          episodeId = ctx.memoryStore.insertEpisode(draft).id;
        }
      } catch (error) {
        console.error('[episode] capture failed:', error);
      }
      json(res, 200, {
        added: added.length,
        cards: added,
        episodeId,
        message: added.length ? `新增 ${added.length} 条记忆。` : '这次没有新的记忆。',
      });
    } finally {
      extractingMemory = false;
    }
    return true;
  }
  return false;
}
