import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type { ProactiveMessage } from '../src/shared/types.ts';
import { readJsonFile, writeJsonAtomic } from './json-file.ts';
import { messageTimeLabel } from './time-gap.ts';

type Kind = ProactiveMessage['kind'];

const KIND_LABELS: Record<Kind, string> = {
  weather: '天气',
  meal: '饭点',
  network: '网络',
  reminder: '提醒',
  system: '系统',
  cycle: '经期',
};

export class ProactiveStore {
  private messages: ProactiveMessage[] = [];
  private subscribers = new Set<ServerResponse>();
  private readonly file: string;

  constructor(file: string) {
    this.file = file;
    this.load();
  }

  private load(): void {
    const parsed = readJsonFile<unknown>(this.file, []);
    if (Array.isArray(parsed)) {
      this.messages = parsed
        .filter((item): item is ProactiveMessage => Boolean(item?.id && item?.text))
        .slice(-100);
    }
  }

  private persist(): void {
    writeJsonAtomic(this.file, this.messages.slice(-100));
  }

  append(kind: Kind, text: string): ProactiveMessage {
    const message: ProactiveMessage = {
      id: randomUUID(),
      kind,
      text: text.trim(),
      createdAt: new Date().toISOString(),
    };
    this.messages.push(message);
    this.messages = this.messages.slice(-100);
    this.persist();
    for (const response of this.subscribers) {
      try {
        this.write(response, message);
      } catch {
        // 一个已经断开的响应不能中断对其他订阅者的投递。
        this.subscribers.delete(response);
      }
    }
    return message;
  }

  list(limit = 20): ProactiveMessage[] {
    return this.messages.slice(-limit);
  }

  /**
   * 给聊天提示词用：最近几条主动消息，带本地时间和类型。
   * 这些是应用按设置代发的，不是模型自己定时发的；提示词里会写明。
   */
  promptLines(limit = 8, now = new Date()): string[] {
    const cap = Math.max(1, Math.min(20, Math.round(limit)));
    return this.messages.slice(-cap).map((message) => {
      const when = messageTimeLabel(message.createdAt, now);
      const text =
        message.text.length > 160 ? `${message.text.slice(0, 160)}…` : message.text;
      return `[${when}] ${KIND_LABELS[message.kind] ?? message.kind}：${text}`;
    });
  }

  subscribe(response: ServerResponse): () => void {
    this.subscribers.add(response);
    // 文档约定先发 connected，再重放最后一条；桌宠仍会按消息时间过滤旧消息。
    response.write(': connected\n\n');
    for (const message of this.messages.slice(-1)) this.write(response, message);
    const close = (): void => {
      this.subscribers.delete(response);
    };
    response.on('close', close);
    return close;
  }

  private write(response: ServerResponse, message: ProactiveMessage): void {
    response.write(`data: ${JSON.stringify(message)}\n\n`);
  }
}
