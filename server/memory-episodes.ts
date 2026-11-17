/**
 * L1 情节记忆（episodic）的纯函数与类型。
 *
 * 这一层只描述“发生了什么”的短摘要；不直接生成记忆卡片，也不改 M0/M1
 * 的卡片检索。`MemoryStore` 负责落库，聊天摘要接入留给后续。
 */

export type EpisodeSensitivity = 'normal' | 'sensitive' | 'private';
export type EpisodeStatus = 'active' | 'archived';
/** `raw` = 本地拼接（用户原话），`model` = 模型纪要（覆盖双方）。 */
export type EpisodeSummaryKind = 'raw' | 'model';

/** 模型纪要里的一条要点：一句话 + 它覆盖的消息 id。 */
export interface EpisodeDigestPoint {
  speaker: 'user' | 'ai';
  text: string;
  refs: string[];
}

/**
 * 模型返回的结构化纪要。
 *
 * 用户 2026-11-17 明确：**他的每一条回复都要有一句纪要**，所以 assistant 消息
 * 也必须进 `points`（不能只塞进寒暄列表）。因此这里不再有 `smalltalk` 字段。
 */
export interface EpisodeDigest {
  points: EpisodeDigestPoint[];
  /** 没聊完/待定的事；没有就是空串。 */
  open: string;
}

export interface MemoryEpisode {
  id: string;
  namespace: string;
  room: string;
  title: string;
  summary: string;
  summaryKind: EpisodeSummaryKind;
  digest: EpisodeDigest | null;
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
  summaryKind: EpisodeSummaryKind;
  digest: EpisodeDigest | null;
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
  /** 不传默认 `raw`；只有带合法 digest 时才会落成 `model`。 */
  summaryKind?: EpisodeSummaryKind;
  digest?: EpisodeDigest | null;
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
/** 纪要：单条要点 2–80 字，最多 20 条；拼出来最多 800 字。 */
const MAX_DIGEST_POINTS = 20;
const MIN_POINT_TEXT = 2;
const MAX_POINT_TEXT = 80;
const MAX_DIGEST_OPEN = 120;
const MAX_DIGEST_CHARS = 800;
/** 提示词里每条消息最多带多少字正文，避免窗口太大。 */
const MAX_PROMPT_LINE = 200;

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

  const digest = input.digest ? normalizeDigest(input.digest) : null;
  const summaryKind: EpisodeSummaryKind =
    input.summaryKind === 'model' && digest ? 'model' : 'raw';

  return {
    namespace,
    room,
    title,
    summary,
    summaryKind,
    digest,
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
  const digest = digestFromColumn(row.digest_json);
  return {
    id: String(row.id),
    namespace: String(row.namespace ?? 'rooms/chat'),
    room: String(row.room ?? 'chat'),
    title: String(row.title ?? ''),
    summary: String(row.summary ?? ''),
    summaryKind: row.summary_kind === 'model' && digest ? 'model' : 'raw',
    digest,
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

/** 窗口里真正参与纪要/摘要的消息：普通 user/assistant，排除主动消息和错误。 */
function usableMessages(messages: EpisodeMessage[]): EpisodeMessage[] {
  return messages.filter(
    (message) =>
      message &&
      (message.role === 'user' || message.role === 'assistant') &&
      typeof message.content === 'string' &&
      message.content.trim() &&
      !message.proactive &&
      !message.content.startsWith('[错误]'),
  );
}

/**
 * 本地回退摘要（`summary_kind='raw'`）。
 *
 * 只取用户的普通消息，不把 AI 回复或原始全文写进 L1；标题用第一句截断，
 * 摘要用用户消息拼接（最多 600 字），来源保留消息 id。这里不调用模型：
 * 模型纪要（`model`）失败时用它兜底，宁可丑，不丢、不编。
 */
export function captureEpisodeFromMessages(
  messages: EpisodeMessage[],
  options: CaptureEpisodeOptions = {},
): EpisodeInput | null {
  const usable = usableMessages(messages);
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
    summaryKind: 'raw',
    startedAt: first.createdAt,
    endedAt: last.createdAt,
    room: options.room ?? 'chat',
    sourceRefs: usable.map((message) => message.id).filter(Boolean),
    tags: ['chat'],
    sensitivity: options.sensitivity ?? 'normal',
  };
}

/**
 * 把任意 JSON 形状整理成合法纪要；不合格返回 null（调用方走 raw 回退）。
 * 兼容模型把 `speaker` 写成 `assistant` 的情况，落库统一成 `ai`。
 */
export function normalizeDigest(value: unknown): EpisodeDigest | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.points)) return null;
  const points: EpisodeDigestPoint[] = [];
  for (const item of record.points.slice(0, MAX_DIGEST_POINTS)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const point = item as Record<string, unknown>;
    const speaker =
      point.speaker === 'ai' || point.speaker === 'assistant'
        ? 'ai'
        : point.speaker === 'user'
          ? 'user'
          : null;
    if (!speaker) return null;
    const text = clamp(point.text, MAX_POINT_TEXT);
    if (text.length < MIN_POINT_TEXT) return null;
    const refs = normalizeList(point.refs, MAX_REFS, MAX_REF);
    if (!refs.length) return null;
    points.push({ speaker, text, refs });
  }
  if (!points.length) return null;
  return { points, open: clamp(record.open, MAX_DIGEST_OPEN) };
}

/** 读库：`digest_json` 是 `[]` 或坏 JSON 时返回 null，按 raw 处理。 */
function digestFromColumn(value: unknown): EpisodeDigest | null {
  const text = String(value ?? '').trim();
  if (!text) return null;
  try {
    return normalizeDigest(JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}

export interface EpisodeDigestPromptOptions {
  /** 重试时把上一版漏掉的 id 列进去，要求补全。 */
  missing?: string[];
}

/** 给模型的纪要提示词；没有可用消息时返回空串（调用方跳过）。 */
export function buildEpisodeDigestPrompt(
  messages: EpisodeMessage[],
  options: EpisodeDigestPromptOptions = {},
): string {
  const usable = usableMessages(messages);
  if (!usable.length) return '';
  const ids = new Set(usable.map((message) => message.id));
  const missing = (options.missing ?? []).filter((id) => ids.has(id));
  const lines = usable.map(
    (message) =>
      `[id=${message.id}] ${message.role === 'assistant' ? '他' : '用户'}：${clamp(
        message.content,
        MAX_PROMPT_LINE,
      )}`,
  );
  const retry = missing.length
    ? `\n\n上一版纪要漏掉了这些消息：${missing.join('、')}。这次必须给它们各补至少一条 point。`
    : '';
  return [
    '你是“他”的对话纪要员。下面是连续的一段对话，每行是 [id=…] 角色：内容。',
    '只输出 JSON，不要 markdown：',
    '{"points":[{"speaker":"user|ai","text":"≤40 字一句","refs":["id1","id2"]}],"open":"没聊完/待定的事，没有就空串"}',
    '硬要求：',
    '- 用户每一条消息都必须被至少一条 point 的 refs 覆盖；',
    '- 他的每一条回复也必须被至少一条 point 的 refs 覆盖，并有一句对应的 text；寒暄就写“他应了一声”这类，不许跳过；',
    '- 一条 point 可以覆盖相邻的几条消息，但 text 只写这一段的核心，不逐字复述超过 20 字；',
    '- 只写对话里说过的内容，不补充、不推断；refs 必须来自下面出现的 id；',
    '- points 最多 20 条，open 没有就给空串。',
    '',
    '对话：',
    ...lines,
  ].join('\n') + retry;
}

/** 解析模型输出（容忍 ```json 围栏和前后杂物）；非法返回 null。 */
export function parseEpisodeDigest(raw: string): EpisodeDigest | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const withoutFence = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  const start = withoutFence.indexOf('{');
  const end = withoutFence.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return normalizeDigest(JSON.parse(withoutFence.slice(start, end + 1)) as unknown);
  } catch {
    return null;
  }
}

export interface EpisodeDigestValidation {
  ok: boolean;
  /** 没有被任何 point 覆盖的消息 id（给重试用）。 */
  missing: string[];
}

/**
 * 覆盖校验：refs 必须都在窗口内；user 与 assistant 的每条消息都必须被
 * 至少一个 point 覆盖（用户 2026-11-17 明确“他的每一条回复都要一句纪要”）。
 */
export function validateEpisodeDigest(
  digest: EpisodeDigest,
  messages: EpisodeMessage[],
): EpisodeDigestValidation {
  const usable = usableMessages(messages).filter((message) => message.id);
  const ids = new Set(usable.map((message) => message.id));
  const covered = new Set<string>();
  let hasUnknownRef = false;
  for (const point of digest.points) {
    for (const ref of point.refs) {
      if (ids.has(ref)) covered.add(ref);
      else hasUnknownRef = true;
    }
  }
  const missing = usable
    .filter((message) => !covered.has(message.id))
    .map((message) => message.id);
  return {
    ok: Boolean(digest.points.length) && !hasUnknownRef && !missing.length,
    missing,
  };
}

/** 纪要拼成人类可读文本：“用户：…；他：…｜没聊完：…”。 */
export function formatEpisodeDigest(digest: EpisodeDigest): string {
  const parts = digest.points.map((point) => {
    const text = point.text.replace(/[。；;]+$/u, '');
    return `${point.speaker === 'ai' ? '他' : '用户'}：${text}`;
  });
  let text = '';
  for (const part of parts) {
    const next = text ? `${text}；${part}` : part;
    if (next.length > MAX_DIGEST_CHARS) return `${text}…`;
    text = next;
  }
  if (digest.open) {
    const tail = `${text}｜没聊完：${digest.open}`;
    return tail.length > MAX_DIGEST_CHARS ? `${text}…` : tail;
  }
  return text;
}

/** 用合法纪要生成落库草稿（标题取第一条要点）。 */
export function episodeDraftFromDigest(
  digest: EpisodeDigest,
  messages: EpisodeMessage[],
  options: CaptureEpisodeOptions = {},
): EpisodeInput | null {
  const usable = usableMessages(messages).filter((message) => message.id);
  if (!usable.length) return null;
  const first = usable[0];
  const last = usable[usable.length - 1];
  const summary = formatEpisodeDigest(digest);
  if (summary.length < MIN_POINT_TEXT) return null;
  return {
    title: digest.points[0]?.text.slice(0, 40) || '近期对话',
    summary,
    summaryKind: 'model',
    digest,
    startedAt: first.createdAt,
    endedAt: last.createdAt,
    room: options.room ?? 'chat',
    sourceRefs: usable.map((message) => message.id),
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
