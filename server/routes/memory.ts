import { randomUUID } from 'node:crypto';
import type http from 'node:http';
import type {
  ChatMessage,
  LabSettings,
  MemoryCard,
  MemoryContextInput,
  MemoryEpisodeView,
  MemoryExtractInput,
  MemoryUpdateInput,
} from '../../src/shared/types.ts';
import { json } from '../http.ts';
import { findDuplicateCards } from '../memory-duplicates.ts';
import type { MemoryClient } from '../memory-client.ts';
import type { MemoryRooms } from '../memory-rooms.ts';
import {
  EXTRACT_CHUNK_MESSAGES,
  buildMemoryExtractionPrompt,
  extractionWindow,
  looksIntimate,
  looksSexual,
  parseMemoryExtraction,
  pendingChatSegments,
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
  type MemoryEpisode,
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
  memoryRooms: MemoryRooms;
  demoMemoryClient: MemoryClient;
  loadSettings: () => LabSettings;
  resolveApiKey: () => { key: string | null };
  budgetBlocked: () => boolean;
  budgetError: () => Error;
  completeDeepSeek: CompleteFn;
  loadChatHistory: () => ChatMessage[];
  /** 归档里的逐字原话，用于“展开原文”；开发版/发布版都由 ChatHistoryStore 提供。 */
  loadArchivedMessages: () => ChatMessage[];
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

/** 合并服务端聊天记录和客户端带来的一段（按 id 去重），只留普通消息并按时间排序。 */
function mergeChatMessages(history: ChatMessage[], supplied: ChatMessage[]): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const message of [...history, ...supplied]) {
    if (!message?.id) continue;
    byId.set(message.id, message);
  }
  return [...byId.values()]
    .filter(
      (message) =>
        (message.role === 'user' || message.role === 'assistant') &&
        Boolean(message.content) &&
        !message.proactive &&
        !message.content.startsWith('[错误]') &&
        Number.isFinite(Date.parse(message.createdAt)),
    )
    .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt));
}

/** 一个窗口的卡片 + 情节整理；供按段循环复用。 */
async function extractChunk(
  ctx: MemoryRouteContext,
  key: string,
  settings: LabSettings,
  messages: ChatMessage[],
  instruction?: string,
): Promise<{ cards: MemoryCard[]; episodeId?: string }> {
  const existing = ctx.memoryStore.listCards();
  const raw = await ctx.completeDeepSeek(
    key,
    [
      { role: 'system', content: '你是严格的记忆整理器。只输出 JSON。' },
      {
        role: 'user',
        content: buildMemoryExtractionPrompt({ messages, existing, settings, instruction }),
      },
    ],
    { jsonMode: true, maxTokens: 1200, temperature: 0.2, usageKind: 'memory.extract' },
  );
  const parsed = parseMemoryExtraction(raw, messages, existing, settings);
  const cards = parsed
    .filter((card) => !ctx.memoryStore.hasDuplicate(card.text))
    .map((card) => ctx.memoryStore.addCard(card));

  // L1：同一批聊天顺便落一条情节摘要；失败不影响卡片整理。
  // 优先用模型纪要（双方要点），失败/预算不足/没 Key 时回退本地拼接。
  let episodeId: string | undefined;
  try {
    const episodeSensitivity: EpisodeSensitivity = messages.some(
      (message) => looksSexual(message.content) || looksIntimate(message.content),
    )
      ? 'sensitive'
      : 'normal';
    let draft: EpisodeInput | null = null;
    try {
      draft = await buildModelEpisodeDraft(ctx, key, messages, episodeSensitivity);
    } catch (error) {
      console.error('[episode] digest failed:', error);
    }
    draft ??= captureEpisodeFromMessages(messages, {
      sensitivity: episodeSensitivity,
    });
    if (draft && !ctx.memoryStore.hasEpisodeOverlap(draft.sourceRefs ?? [])) {
      episodeId = ctx.memoryStore.insertEpisode(draft).id;
    }
  } catch (error) {
    console.error('[episode] capture failed:', error);
  }
  return { cards, episodeId };
}

/** 路径里的 id 可能带 %：解不开就原样用，别让一个坏 URL 变成 500。 */
function decodePathId(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** 情节列表用的轻量视图：不带 namespace/createdAt 这些内部字段。 */
function episodeView(episode: MemoryEpisode): MemoryEpisodeView {
  return {
    id: episode.id,
    title: episode.title,
    summary: episode.summary,
    summaryKind: episode.summaryKind,
    room: episode.room,
    startedAt: episode.startedAt,
    endedAt: episode.endedAt,
    tags: episode.tags,
    sensitivity: episode.sensitivity,
    status: episode.status,
    sourceRefs: episode.sourceRefs,
  };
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
  if (method === 'GET' && p === '/api/memory/rooms') {
    json(res, 200, ctx.memoryRooms.list());
    return true;
  }
  if (method === 'POST' && p === '/api/memory/rooms/summarize') {
    const input = (await ctx.readBody(req)) as { room?: unknown };
    try {
      json(res, 200, await ctx.memoryRooms.summarize(String(input.room ?? '')));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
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
  if (method === 'GET' && p === '/api/memory/episodes') {
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit')) || 30));
    const includeArchived = url.searchParams.get('includeArchived') === '1';
    json(res, 200, {
      episodes: ctx.memoryStore.episodes(limit, includeArchived).map(episodeView),
    });
    return true;
  }
  const episodeMessages = /^\/api\/memory\/episodes\/([^/]+)\/messages$/.exec(p);
  if (method === 'GET' && episodeMessages) {
    const id = decodePathId(episodeMessages[1] ?? '');
    const episode = ctx.memoryStore.episodeById(id);
    if (!episode) {
      json(res, 404, { error: '这条情节不存在。' });
      return true;
    }
    const refs = new Set(episode.sourceRefs);
    const byId = new Map<string, ChatMessage>();
    for (const message of [...ctx.loadChatHistory(), ...ctx.loadArchivedMessages()]) {
      if (refs.has(message.id) && !byId.has(message.id)) byId.set(message.id, message);
    }
    const messages = [...byId.values()]
      .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))
      .slice(0, 120);
    json(res, 200, { id: episode.id, messages });
    return true;
  }
  const episodeDelete = /^\/api\/memory\/episodes\/([^/]+)\/delete$/.exec(p);
  if (method === 'POST' && episodeDelete) {
    const id = decodePathId(episodeDelete[1] ?? '');
    const ok = ctx.memoryStore.deleteEpisode(id);
    json(res, ok ? 200 : 404, ok ? { ok: true } : { error: '这条情节不存在。' });
    return true;
  }
  const episodeStatus = /^\/api\/memory\/episodes\/([^/]+)\/status$/.exec(p);
  if (method === 'POST' && episodeStatus) {
    const id = decodePathId(episodeStatus[1] ?? '');
    const input = (await ctx.readBody(req)) as { status?: unknown };
    const status = input.status === 'archived' ? 'archived' : input.status === 'active' ? 'active' : null;
    if (!status) {
      json(res, 400, { error: 'status 只能是 active 或 archived。' });
      return true;
    }
    const ok = ctx.memoryStore.setEpisodeStatus(id, status);
    json(res, ok ? 200 : 404, ok ? { ok: true, status } : { error: '这条情节不存在。' });
    return true;
  }
  if (method === 'GET' && p === '/api/memory/duplicates') {
    const threshold = Math.min(
      0.95,
      Math.max(0.3, Number(url.searchParams.get('threshold')) || 0.55),
    );
    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 50));
    const cards = ctx.memoryStore
      .listCards()
      .filter(
        (card) => card.status === 'active' && card.sensitivity === 'normal' && !card.r18,
      );
    json(res, 200, { pairs: findDuplicateCards(cards, threshold, limit) });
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
    const instruction = String(input.instruction ?? '').trim();
    if (!settings.r18Enabled && instruction && looksSexual(instruction)) {
      json(res, 200, {
        added: 0,
        cards: [],
        message: 'R18 关闭，跳过含性内容的整理。',
      });
      return true;
    }
    const all = mergeChatMessages(ctx.loadChatHistory(), supplied);
    const r18Filter = (list: ChatMessage[]): ChatMessage[] =>
      settings.r18Enabled ? list : list.filter((message) => !looksSexual(message.content));

    // 用户明确说“记住…”：按这句话整理，不动自动游标。
    if (instruction) {
      const window = r18Filter(extractionWindow(all));
      if (window.length < 2) {
        json(res, 200, { added: 0, cards: [], message: '还没有足够聊天可以整理。' });
        return true;
      }
      extractingMemory = true;
      try {
        const result = await extractChunk(ctx, key, settings, window, instruction);
        ctx.memoryStore.setLastExtractAt(new Date().toISOString());
        json(res, 200, {
          added: result.cards.length,
          cards: result.cards,
          episodeId: result.episodeId,
          message: result.cards.length
            ? `新增 ${result.cards.length} 条记忆。`
            : '这次没有新的记忆。',
        });
      } finally {
        extractingMemory = false;
      }
      return true;
    }

    if (!all.length) {
      json(res, 200, { added: 0, cards: [], message: '还没有足够聊天可以整理。' });
      return true;
    }
    const force = input.force === true;
    const cursor = ctx.memoryStore.getExtractCursorAt();
    // 老用户升级：游标还没建立，但之前整理过记忆（lastExtractAt 有值）。
    // 这时别把历史 400+ 条一次性重算，游标指到最新一条，从下一段开始。
    // 全新库没有 lastExtractAt，游标留空，照常整理当前这段（否则第一段对话永远不落）。
    const hasExtractHistory = Boolean(ctx.memoryStore.getLastExtractAt());
    if (!cursor && hasExtractHistory && !force) {
      const newest = all[all.length - 1];
      if (newest) ctx.memoryStore.setExtractCursorAt(newest.createdAt);
      json(res, 200, {
        added: 0,
        cards: [],
        message: '记忆整理已改为按对话段落进行；已有聊天不重算，从下一段开始。',
      });
      return true;
    }

    const chunks: ChatMessage[][] = [];
    if (force) {
      // 手动整理：整段还没安静下来也先整理最后 12 条；不推进自动游标，等这段结束再补。
      const window = r18Filter(extractionWindow(all));
      if (window.length >= 2) chunks.push(window);
    } else {
      for (const segment of pendingChatSegments(all, cursor)) {
        if (!segment.closed) continue;
        for (let index = 0; index < segment.messages.length; index += EXTRACT_CHUNK_MESSAGES) {
          chunks.push(segment.messages.slice(index, index + EXTRACT_CHUNK_MESSAGES));
          if (chunks.length >= 3) break;
        }
        if (chunks.length >= 3) break;
      }
    }
    if (!chunks.length) {
      json(res, 200, {
        added: 0,
        cards: [],
        message: force ? '还没有足够聊天可以整理。' : '这段对话还没结束，安静下来后再整理。',
      });
      return true;
    }

    extractingMemory = true;
    const addedCards: MemoryCard[] = [];
    let lastEpisodeId: string | undefined;
    let processed = 0;
    let skipped = 0;
    try {
      for (const chunk of chunks) {
        const last = chunk[chunk.length - 1];
        if (!last) continue;
        if (chunk.length < 2) {
          if (!force) ctx.memoryStore.setExtractCursorAt(last.createdAt);
          continue;
        }
        const safe = r18Filter(chunk);
        if (safe.length < 2) {
          skipped += 1;
          if (!force) ctx.memoryStore.setExtractCursorAt(last.createdAt);
          continue;
        }
        const result = await extractChunk(ctx, key, settings, safe);
        addedCards.push(...result.cards);
        lastEpisodeId = result.episodeId ?? lastEpisodeId;
        processed += 1;
        if (!force) ctx.memoryStore.setExtractCursorAt(last.createdAt);
      }
      ctx.memoryStore.setLastExtractAt(new Date().toISOString());
      json(res, 200, {
        added: addedCards.length,
        cards: addedCards,
        episodeId: lastEpisodeId,
        message: addedCards.length
          ? `整理 ${processed} 段，新增 ${addedCards.length} 条记忆。`
          : skipped
            ? '这段对话没有新的记忆（含敏感内容，R18 关闭时跳过）。'
            : '这段对话没有新的记忆。',
      });
    } finally {
      extractingMemory = false;
    }
    return true;
  }
  return false;
}
