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
  extractionWindow,
  looksIntimate,
  looksSexual,
  parseMemoryExtraction,
  type MemoryStore,
} from '../memory.ts';
import {
  buildEpisodeDigestPrompt,
  captureEpisodeFromMessages,
  episodeDraftFromDigest,
  parseEpisodeDigest,
  validateEpisodeDigest,
  type EpisodeInput,
  type EpisodeSensitivity,
} from '../memory-episodes.ts';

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

/**
 * P0 模型纪要：同一个整理窗口调一次模型，产出双方要点；覆盖校验不过就带
 * 缺失 id 重试一次，仍不过返回 null（调用方回退本地拼接）。
 * 任何异常都只返回 null，不影响卡片整理。
 */
async function buildModelEpisodeDraft(
  ctx: MemoryRouteContext,
  key: string,
  messages: ChatMessage[],
  sensitivity: EpisodeSensitivity,
): Promise<EpisodeInput | null> {
  if (messages.length < 2) return null;
  if (ctx.budgetBlocked()) return null;
  const prompt = buildEpisodeDigestPrompt(messages);
  if (!prompt) return null;
  const callDigest = async (content: string) => {
    const raw = await ctx.completeDeepSeek(
      key,
      [
        { role: 'system', content: '你是对话纪要员，只输出 JSON。' },
        { role: 'user', content },
      ],
      { jsonMode: true, maxTokens: 800, temperature: 0.2, usageKind: 'memory.episode' },
    );
    return parseEpisodeDigest(raw);
  };
  let digest = await callDigest(prompt);
  if (!digest) return null;
  const check = validateEpisodeDigest(digest, messages);
  if (!check.ok) {
    // 只给缺的 id 重试一次：模型常见的“漏掉他的一句短回复”能补回来。
    const retried = await callDigest(
      buildEpisodeDigestPrompt(messages, { missing: check.missing }),
    );
    if (!retried || !validateEpisodeDigest(retried, messages).ok) return null;
    digest = retried;
  }
  return episodeDraftFromDigest(digest, messages, { sensitivity });
}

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
    // 客户端会带最近 12 条，但可能横跨两次聊天：按空档切开，别把两段对话混成一次整理。
    const messages = extractionWindow(
      (supplied.length ? supplied : ctx.loadChatHistory()) as ChatMessage[],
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
      // L1：同一批聊天顺便落一条情节摘要；失败不影响卡片整理。
      // 优先用模型纪要（双方要点），失败/预算不足/没 Key 时回退本地拼接。
      let episodeId: string | undefined;
      try {
        const episodeSensitivity: EpisodeSensitivity = safeMessages.some(
          (message) => looksSexual(message.content) || looksIntimate(message.content),
        )
          ? 'sensitive'
          : 'normal';
        let draft: EpisodeInput | null = null;
        try {
          draft = await buildModelEpisodeDraft(ctx, key, safeMessages, episodeSensitivity);
        } catch (error) {
          console.error('[episode] digest failed:', error);
        }
        draft ??= captureEpisodeFromMessages(safeMessages, {
          sensitivity: episodeSensitivity,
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
