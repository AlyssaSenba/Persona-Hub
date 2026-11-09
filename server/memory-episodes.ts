/**
 * L1 情节记忆（episodic）的纯函数与类型。
 *
 * 这一层只描述“发生了什么”的短摘要；不直接生成记忆卡片，也不改 M0/M1
 * 的卡片检索。`MemoryStore` 负责落库，聊天摘要接入留给后续。
 */

export type EpisodeSensitivity = 'normal' | 'sensitive' | 'private';
export type EpisodeStatus = 'active' | 'archived';

export interface MemoryEpisode {
  id: string;
  namespace: string;
  room: string;
  title: string;
  summary: string;
  startedAt: string;
  endedAt: string;
  sourceRefs: string[];
  tags: string[];
  sensitivity: EpisodeSensitivity;
  status: EpisodeStatus;
  createdAt: string;
  updatedAt: string;
}

export interface EpisodeDraft {
  namespace: string;
  room: string;
  title: string;
  summary: string;
  startedAt: string;
  endedAt: string;
  sourceRefs: string[];
  tags: string[];
  sensitivity: EpisodeSensitivity;
  status: EpisodeStatus;
}

export interface EpisodeInput {
  title: string;
  summary: string;
  startedAt: string;
  endedAt?: string;
  room?: string;
  namespace?: string;
  sourceRefs?: string[];
  tags?: string[];
  sensitivity?: EpisodeSensitivity;
  status?: EpisodeStatus;
}

export interface EpisodeSelectOptions {
  limit?: number;
  now?: Date;
  /** 只有咨询/记忆浏览器显式请求时才带 sensitive/private。 */
  includeSensitive?: boolean;
}

export interface EpisodeMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  proactive?: boolean;
}

export interface CaptureEpisodeOptions {
  room?: string;
  sensitivity?: EpisodeSensitivity;
}

const MAX_TITLE = 80;
const MAX_SUMMARY = 1200;
const MAX_ROOM = 40;
const MAX_TAGS = 8;
const MAX_TAG = 24;
const MAX_REFS = 20;
const MAX_REF = 200;

function clamp(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function normalizeList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    const text = clamp(item, maxLength);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    result.push(text);
    if (result.length >= maxItems) break;
  }
  return result;
}

function isoDate(value: unknown, field: string): string {
  const text = String(value ?? '').trim();
  const time = text ? Date.parse(text) : Number.NaN;
  if (!Number.isFinite(time)) throw new Error(`${field}不是合法时间。`);
  return new Date(time).toISOString();
}

/** 校验并把外部输入整理成可落库的 draft；不生成 id/createdAt。 */
export function normalizeEpisodeInput(input: EpisodeInput, now: Date = new Date()): EpisodeDraft {
  const title = clamp(input.title, MAX_TITLE);
  const summary = clamp(input.summary, MAX_SUMMARY);
  if (!title) throw new Error('情节记忆需要标题。');
  if (summary.length < 2) throw new Error('情节记忆需要至少一句摘要。');

  const startedAt = isoDate(input.startedAt, '开始时间');
  const endedAt = input.endedAt ? isoDate(input.endedAt, '结束时间') : startedAt;
  if (Date.parse(endedAt) < Date.parse(startedAt)) {
    throw new Error('结束时间不能早于开始时间。');
  }
  if (Date.parse(startedAt) > now.getTime() + 86_400_000) {
    throw new Error('开始时间不能在未来。');
  }

  const room = clamp(input.room, MAX_ROOM) || 'chat';
  const sensitivity: EpisodeSensitivity =
    input.sensitivity === 'sensitive' || input.sensitivity === 'private'
      ? input.sensitivity
      : 'normal';
  const namespace =
    clamp(input.namespace, 80) ||
    (sensitivity === 'private' ? 'private/episodes' : `rooms/${room}`);

  return {
    namespace,
    room,
    title,
    summary,
    startedAt,
    endedAt,
    sourceRefs: normalizeList(input.sourceRefs, MAX_REFS, MAX_REF),
    tags: normalizeList(input.tags, MAX_TAGS, MAX_TAG),
    sensitivity,
    status: input.status === 'archived' ? 'archived' : 'active',
  };
}

function splitList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean);
  const text = String(value ?? '');
  if (!text) return [];
  try {
    const parsed = JSON.parse(text) as unknown;
    return Array.isArray(parsed) ? parsed.map((item) => String(item)).filter(Boolean) : [];
  } catch {
    return text
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
}

export function episodeFromRow(row: Record<string, unknown>): MemoryEpisode {
  const sensitivity: EpisodeSensitivity =
    row.sensitivity === 'sensitive' || row.sensitivity === 'private'
      ? row.sensitivity
      : 'normal';
  return {
    id: String(row.id),
    namespace: String(row.namespace ?? 'rooms/chat'),
    room: String(row.room ?? 'chat'),
    title: String(row.title ?? ''),
    summary: String(row.summary ?? ''),
    startedAt: String(row.started_at ?? ''),
    endedAt: String(row.ended_at ?? ''),
    sourceRefs: splitList(row.source_refs),
    tags: splitList(row.tags),
    sensitivity,
    status: row.status === 'archived' ? 'archived' : 'active',
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

/**
 * 从最近一段聊天生成本地情节摘要。
 *
 * 只取用户的普通消息，不把 AI 回复或原始全文写进 L1；标题用第一句截断，
 * 摘要用用户消息拼接（最多 600 字），来源保留消息 id。这里不调用模型，
 * 先保证零成本、可测试；以后需要更好的摘要再替换这一层。
 */
export function captureEpisodeFromMessages(
  messages: EpisodeMessage[],
  options: CaptureEpisodeOptions = {},
): EpisodeInput | null {
  const usable = messages.filter(
    (message) =>
      message &&
      (message.role === 'user' || message.role === 'assistant') &&
      typeof message.content === 'string' &&
      message.content.trim() &&
      !message.proactive &&
      !message.content.startsWith('[错误]'),
  );
  const userMessages = usable.filter((message) => message.role === 'user');
  if (!userMessages.length) return null;

  const first = usable[0] ?? userMessages[0];
  const last = usable[usable.length - 1] ?? userMessages[userMessages.length - 1];
  const parts = userMessages
    .map((message) => message.content.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const title = parts[0]?.slice(0, 40) || '近期对话';
  const summary = parts.join('；').slice(0, 600);
  return {
    title,
    summary,
    startedAt: first.createdAt,
    endedAt: last.createdAt,
    room: options.room ?? 'chat',
    sourceRefs: usable.map((message) => message.id).filter(Boolean),
    tags: ['chat'],
    sensitivity: options.sensitivity ?? 'normal',
  };
}

/** 查询词：英文按词、中文按相邻 bigram；够用且不依赖分词器。 */
export function episodeQueryTerms(query: string): string[] {
  const normalized = query
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{Script=Han}\p{L}\p{N}]+/gu, ' ')
    .trim();
  if (!normalized) return [];
  const terms = new Set<string>();
  for (const part of normalized.split(/\s+/)) {
    if (!part) continue;
    terms.add(part);
    const chars = [...part];
    if (chars.length >= 2 && /[\u4e00-\u9fff]/.test(part)) {
      for (let index = 0; index < chars.length - 1; index += 1) {
        terms.add(`${chars[index]}${chars[index + 1]}`);
      }
    }
  }
  return [...terms].slice(0, 40);
}

export function scoreEpisode(
  episode: MemoryEpisode,
  query: string,
  now: Date = new Date(),
): number {
  const terms = episodeQueryTerms(query);
  if (!terms.length) return 0;
  const text = `${episode.title} ${episode.summary} ${episode.tags.join(' ')}`.toLowerCase();
  const hits = terms.filter((term) => text.includes(term)).length;
  const relevance = hits / terms.length;
  const tagMatch = episode.tags.some((tag) =>
    terms.some((term) => tag.toLowerCase().includes(term)),
  )
    ? 1
    : 0;
  // 没有任何词面/标签命中时不让“越新越靠前”把无关情节带进来。
  if (hits === 0 && !tagMatch) return 0;
  const ended = Date.parse(episode.endedAt);
  const days = Number.isFinite(ended)
    ? Math.max(0, (now.getTime() - ended) / 86_400_000)
    : 90;
  const recency = Math.exp(-days / 90);
  return 0.6 * relevance + 0.2 * tagMatch + 0.2 * recency;
}

/**
 * 从候选里挑相关情节：默认排除 sensitive/private 和 archived。
 * 没有查询词时按结束时间倒序，方便“最近发生了什么”。
 */
export function selectEpisodes(
  episodes: MemoryEpisode[],
  query: string,
  options: EpisodeSelectOptions = {},
): MemoryEpisode[] {
  const limit = Math.max(0, Math.min(20, options.limit ?? 4));
  if (!limit) return [];
  const now = options.now ?? new Date();
  const candidates = episodes.filter(
    (episode) =>
      episode.status === 'active' &&
      (options.includeSensitive || episode.sensitivity === 'normal'),
  );
  const terms = episodeQueryTerms(query);
  const ranked = terms.length
    ? candidates
        .map((episode) => ({ episode, score: scoreEpisode(episode, query, now) }))
        .filter((item) => item.score > 0)
        .sort(
          (left, right) =>
            right.score - left.score ||
            Date.parse(right.episode.endedAt) - Date.parse(left.episode.endedAt),
        )
    : candidates
        .map((episode) => ({ episode, score: 0 }))
        .sort(
          (left, right) =>
            Date.parse(right.episode.endedAt) - Date.parse(left.episode.endedAt),
        );
  const seen = new Set<string>();
  const result: MemoryEpisode[] = [];
  for (const item of ranked) {
    if (seen.has(item.episode.id)) continue;
    seen.add(item.episode.id);
    result.push(item.episode);
    if (result.length >= limit) break;
  }
  return result;
}
