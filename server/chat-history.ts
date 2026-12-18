import fs from 'node:fs';
import path from 'node:path';
import type { ChatHistoryResponse, ChatMessage, ChatRetention } from '../src/shared/types.ts';
import { CHAT_RETENTION_OPTIONS } from '../src/shared/types.ts';
import { stabilizeChatOrder } from '../src/shared/chat-order.ts';
import { readJsonFile, writeJsonAtomic } from './json-file.ts';

export const DEFAULT_CHAT_RETENTION: ChatRetention = 200;
export const CHAT_PAGE_SIZE = 50;
export const CHAT_PAGE_MAX = 100;
const MAX_MESSAGE_CHARS = 8000;

export function normalizeChatRetention(value: unknown): ChatRetention {
  const number = Number(value);
  return CHAT_RETENTION_OPTIONS.includes(number as ChatRetention)
    ? (number as ChatRetention)
    : DEFAULT_CHAT_RETENTION;
}

function normalizeMessages(input: unknown): ChatMessage[] {
  if (!Array.isArray(input)) return [];
  const map = new Map<string, ChatMessage>();
  for (const item of input) {
    const message = item as Partial<ChatMessage>;
    if (
      !message ||
      (message.role !== 'user' && message.role !== 'assistant') ||
      typeof message.content !== 'string' ||
      !message.content.trim() ||
      message.content.startsWith('[错误]') ||
      message.proactive ||
      typeof message.id !== 'string' ||
      !message.id ||
      typeof message.createdAt !== 'string' ||
      !Number.isFinite(Date.parse(message.createdAt))
    ) {
      continue;
    }
    const createdAt = new Date(message.createdAt).toISOString();
    map.set(message.id, {
      id: message.id,
      role: message.role,
      ...(typeof message.room === 'string' ? { room: message.room } : {}),
      content: message.content.slice(0, MAX_MESSAGE_CHARS),
      createdAt,
    });
  }
  return stabilizeChatOrder([...map.values()]);
}

function readMessagesFile(file: string): ChatMessage[] {
  const raw = readJsonFile<unknown>(file, { messages: [] });
  const list = Array.isArray(raw) ? raw : (raw as { messages?: unknown } | null)?.messages;
  return normalizeMessages(list);
}

function readArchiveFile(file: string): ChatMessage[] {
  if (!fs.existsSync(file)) return [];
  const items: unknown[] = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      items.push(JSON.parse(trimmed));
    } catch {
      // 强杀/断电可能留下半截行；跳过坏行，不拖垮整份归档。
    }
  }
  return normalizeMessages(items);
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

/**
 * 聊天记录只做“刷新后还在”，不是长期记忆。
 *
 * - chat.json 只保留最近 N 条（设置 100/200/500，默认 200）；
 * - 超出部分追加到 chat-archive/YYYY-MM.jsonl，按 id 去重，只追加不覆盖；
 * - 第一次归档前把现有 chat.json 复制到 backups/chat-before-archive-*.json；
 * - “清空聊天”只清当前 chat.json，归档仍在，但用 meta.json 的 clearedAt 挡住，
 *   清空后“加载更早”不会把旧记录又翻出来。
 */
export class ChatHistoryStore {
  private readonly dataDir: string;
  private readonly retention: () => number;
  private readonly chatFile: string;
  private readonly archiveDir: string;
  private readonly metaFile: string;
  /** 归档文件按 (文件名, mtime, size) 缓存解析结果，避免每次翻页都重读全部 JSONL。 */
  private archiveCache: { key: string; messages: ChatMessage[] } | null = null;

  constructor(dataDir: string, retention: () => number = () => DEFAULT_CHAT_RETENTION) {
    this.dataDir = dataDir;
    this.retention = retention;
    this.chatFile = path.join(dataDir, 'chat.json');
    this.archiveDir = path.join(dataDir, 'chat-archive');
    this.metaFile = path.join(this.archiveDir, 'meta.json');
  }

  load(): ChatMessage[] {
    return readMessagesFile(this.chatFile).slice(-this.limit());
  }

  /**
   * 客户端每次提交完整消息列表。服务端先和已有消息按 id 合并，再按保留上限截断；
   * 多出来的写入归档，归档失败时宁可保留全部，也不丢消息。
   */
  save(input: unknown): ChatMessage[] {
    const incoming = normalizeMessages(input);
    const merged = this.merge(readMessagesFile(this.chatFile), incoming);
    return this.enforceRetention(merged);
  }

  /** 设置里的保留上限改小后立即生效。 */
  trim(): ChatMessage[] {
    return this.enforceRetention(readMessagesFile(this.chatFile));
  }

  pageBefore(before: string, beforeId: string, limit = CHAT_PAGE_SIZE): ChatHistoryResponse {
    const size = Number.isFinite(limit)
      ? Math.min(CHAT_PAGE_MAX, Math.max(1, Math.floor(limit)))
      : CHAT_PAGE_SIZE;
    const older = this.archivedMessages().filter((message) =>
      this.isBefore(message, before, beforeId),
    );
    return { messages: older.slice(-size), hasMore: older.length > size };
  }

  hasEarlier(oldest?: ChatMessage): boolean {
    if (!oldest) return false;
    return this.archivedMessages().some((message) =>
      this.isBefore(message, oldest.createdAt, oldest.id),
    );
  }

  /** 导出用：归档里、且没有被“清空聊天”挡住的全部消息，按时间升序。 */
  archivedMessages(): ChatMessage[] {
    const clearedAt = this.clearedAt();
    return stabilizeChatOrder(
      this.readAllArchive().filter((message) => !clearedAt || message.createdAt > clearedAt),
    );
  }

  replaceWindow(messages: ChatMessage[]): void {
    this.write(normalizeMessages(messages));
  }

  clear(): void {
    this.write([]);
    this.markCleared(new Date().toISOString());
  }

  /**
   * 新的一段对话（隔了 24 小时以上）：把当前窗口整体归档后清空。
   * 和 clear() 不同，这里不写 clearedAt，所以“加载更早”还能翻到旧消息；
   * 归档失败时不写空文件，宁可保留窗口，也不丢消息。
   */
  rotate(): ChatMessage[] {
    const messages = readMessagesFile(this.chatFile);
    if (messages.length === 0) return messages;
    this.archive(messages);
    this.write([]);
    return [];
  }

  private limit(): number {
    return Math.max(1, Math.floor(this.retention()));
  }

  private enforceRetention(messages: ChatMessage[]): ChatMessage[] {
    const limit = this.limit();
    if (messages.length <= limit) {
      this.write(messages);
      return messages;
    }
    const keep = messages.slice(-limit);
    const dropped = messages.slice(0, messages.length - limit);
    try {
      this.archive(dropped);
    } catch (error) {
      console.warn('[chat] 归档失败，暂时保留全部消息：', error);
      this.write(messages);
      return messages;
    }
    this.write(keep);
    return keep;
  }

  private merge(existing: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
    const map = new Map<string, ChatMessage>();
    for (const message of [...existing, ...incoming]) map.set(message.id, message);
    return stabilizeChatOrder([...map.values()]);
  }

  private write(messages: ChatMessage[]): void {
    writeJsonAtomic(this.chatFile, { messages });
  }

  private isBefore(message: ChatMessage, before: string, beforeId: string): boolean {
    if (message.createdAt < before) return true;
    return Boolean(beforeId) && message.createdAt === before && message.id < beforeId;
  }

  private archive(messages: ChatMessage[]): void {
    if (messages.length === 0) return;
    this.ensureBackup();
    fs.mkdirSync(this.archiveDir, { recursive: true });
    const byMonth = new Map<string, ChatMessage[]>();
    for (const message of messages) {
      const month = message.createdAt.slice(0, 7);
      const list = byMonth.get(month) ?? [];
      list.push(message);
      byMonth.set(month, list);
    }
    for (const [month, list] of byMonth) {
      const file = path.join(this.archiveDir, `${month}.jsonl`);
      const known = new Set(readArchiveFile(file).map((message) => message.id));
      const fresh = list.filter((message) => !known.has(message.id));
      if (fresh.length === 0) continue;
      fs.appendFileSync(
        file,
        `${fresh.map((message) => JSON.stringify(message)).join('\n')}\n`,
        'utf8',
      );
    }
  }

  private archiveFiles(): string[] {
    try {
      if (!fs.existsSync(this.archiveDir)) return [];
      return fs
        .readdirSync(this.archiveDir)
        .filter((name) => /^\d{4}-\d{2}\.jsonl$/.test(name))
        .sort();
    } catch {
      return [];
    }
  }

  private readAllArchive(): ChatMessage[] {
    const files = this.archiveFiles();
    const key = files
      .map((name) => {
        try {
          const stat = fs.statSync(path.join(this.archiveDir, name));
          return `${name}:${stat.mtimeMs}:${stat.size}`;
        } catch {
          return `${name}:missing`;
        }
      })
      .join('|');
    if (this.archiveCache?.key === key) return this.archiveCache.messages;
    const map = new Map<string, ChatMessage>();
    for (const name of files) {
      for (const message of readArchiveFile(path.join(this.archiveDir, name))) {
        map.set(message.id, message);
      }
    }
    const messages = [...map.values()];
    this.archiveCache = { key, messages };
    return messages;
  }

  private clearedAt(): string {
    try {
      const raw = JSON.parse(fs.readFileSync(this.metaFile, 'utf8')) as {
        clearedAt?: unknown;
      };
      const value = String(raw.clearedAt ?? '');
      return Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : '';
    } catch {
      return '';
    }
  }

  private markCleared(at: string): void {
    fs.mkdirSync(this.archiveDir, { recursive: true });
    writeJsonAtomic(this.metaFile, { clearedAt: at });
  }

  private ensureBackup(): void {
    try {
      const backups = path.join(this.dataDir, 'backups');
      if (
        fs.existsSync(backups) &&
        fs.readdirSync(backups).some((name) => name.startsWith('chat-before-archive-'))
      ) {
        return;
      }
      if (!fs.existsSync(this.chatFile)) return;
      fs.mkdirSync(backups, { recursive: true });
      fs.copyFileSync(this.chatFile, path.join(backups, `chat-before-archive-${stamp()}.json`));
    } catch (error) {
      // 备份是保险，不是归档的前置条件；失败时继续归档，避免把消息丢掉。
      console.warn('[chat] 归档前备份失败：', error);
    }
  }
}
