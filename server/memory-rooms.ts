import type {
  MemoryCard,
  MemoryRoomOverview,
  MemoryRoomsResponse,
} from '../src/shared/types.ts';
import { roomLabel } from '../src/shared/rooms.ts';
import { readJsonFile, writeJsonAtomic } from './json-file.ts';
import type { MemoryStore } from './memory.ts';

interface CacheEntry {
  summary: string;
  count: number;
  updatedAt: string;
}

interface CacheFile {
  rooms?: Record<string, CacheEntry>;
}

interface Deps {
  store: MemoryStore;
  cacheFile: string;
  resolveKey: () => { key: string | null };
  isDemoMode: () => boolean;
  budgetBlocked: () => boolean;
  complete: (
    key: string,
    messages: Array<{ role: string; content: string }>,
    options?: { maxTokens?: number; jsonMode?: boolean; temperature?: number; usageKind?: string },
  ) => Promise<string>;
}

const MAX_CARDS = 20;
const MAX_SUMMARY_CHARS = 160;

function parseSummary(raw: string): string {
  const cleaned = raw
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1)) as { summary?: unknown };
      const text = String(parsed.summary ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_SUMMARY_CHARS);
      if (text) return text;
    } catch {
      // 继续按纯文本处理
    }
  }
  return cleaned.replace(/\s+/g, ' ').slice(0, MAX_SUMMARY_CHARS);
}

/**
 * 房间记忆摘要：全局记忆只显示摘要，点进房间才看全部卡片。
 * 摘要用模型生成并缓存到 config；只在用户点“生成/刷新”时调用，不后台轮询。
 */
export class MemoryRooms {
  private readonly deps: Deps;

  constructor(deps: Deps) {
    this.deps = deps;
  }

  private cache(): Record<string, CacheEntry> {
    try {
      const raw = readJsonFile<CacheFile>(this.deps.cacheFile, {});
      return raw.rooms ?? {};
    } catch {
      return {};
    }
  }

  private writeCache(rooms: Record<string, CacheEntry>): void {
    try {
      writeJsonAtomic(this.deps.cacheFile, { rooms });
    } catch (error) {
      console.error('[memory-rooms] cache write failed:', error);
    }
  }

  private cardsByRoom(): Map<string, MemoryCard[]> {
    const groups = new Map<string, MemoryCard[]>();
    for (const card of this.deps.store.listCards()) {
      if (card.status !== 'active' || card.visibility !== 'visible') continue;
      if (card.sensitivity !== 'normal' || card.r18) continue;
      if (!card.namespace.startsWith('rooms/')) continue;
      const room = card.room || card.namespace.slice('rooms/'.length);
      const list = groups.get(room) ?? [];
      list.push(card);
      groups.set(room, list);
    }
    for (const list of groups.values()) {
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return groups;
  }

  private overview(room: string, cards: MemoryCard[]): MemoryRoomOverview {
    const cached = this.cache()[room];
    const latest = cards[0]?.updatedAt ?? '';
    const summaryAt = cached?.updatedAt;
    return {
      room,
      label: roomLabel(room),
      count: cards.length,
      cards,
      summary: cached?.summary ?? '',
      ...(summaryAt ? { summaryAt } : {}),
      stale: Boolean(cached) && (cached.count !== cards.length || latest > (summaryAt ?? '')),
    };
  }

  list(): MemoryRoomsResponse {
    const groups = this.cardsByRoom();
    const rooms = [...groups.entries()]
      .map(([room, cards]) => this.overview(room, cards))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    return { rooms, serverNow: new Date().toISOString() };
  }

  async summarize(room: string): Promise<MemoryRoomOverview> {
    const key = this.deps.resolveKey().key;
    if (!key) throw new Error('没有配置 API Key，不能生成房间摘要。');
    if (this.deps.isDemoMode()) throw new Error('演示模式不能生成房间摘要。');
    if (this.deps.budgetBlocked()) throw new Error('今天的模型预算用完了，暂时不能生成摘要。');
    const cards = this.cardsByRoom().get(room) ?? [];
    if (!cards.length) throw new Error('这个房间还没有可摘要的记忆。');
    const lines = cards
      .slice(0, MAX_CARDS)
      .map((card) => `- ${card.text.replace(/\s+/g, ' ').slice(0, 200)}`)
      .join('\n');
    const raw = await this.deps.complete(
      key,
      [
        {
          role: 'system',
          content: '你是记忆摘要器。只输出 JSON：{"summary":"..."}。',
        },
        {
          role: 'user',
          content: [
            `下面是「${roomLabel(room)}」房间的记忆（共 ${cards.length} 条，最多列 ${MAX_CARDS} 条）：`,
            lines,
            '',
            '请用不超过 160 字概括用户在这个房间的长期状态、目标、偏好或反复出现的事。',
            '不要逐条复述，不要编造，不要写敏感细节；像一句给用户自己看的摘要。',
          ].join('\n'),
        },
      ],
      { maxTokens: 300, jsonMode: true, temperature: 0.3, usageKind: 'memory.rooms' },
    );
    const summary = parseSummary(raw);
    if (!summary) throw new Error('模型没有给出摘要，请再试一次。');
    const cache = this.cache();
    const updatedAt = new Date().toISOString();
    cache[room] = { summary, count: cards.length, updatedAt };
    this.writeCache(cache);
    return this.overview(room, cards);
  }
}
