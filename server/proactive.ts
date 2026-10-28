import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type { ProactiveMessage } from '../src/shared/types.ts';

type Kind = ProactiveMessage['kind'];

export class ProactiveStore {
  private messages: ProactiveMessage[] = [];
  private subscribers = new Set<ServerResponse>();
  private readonly file: string;

  constructor(file: string) {
    this.file = file;
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.file)) return;
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8').replace(/^\uFEFF/, ''));
      if (Array.isArray(parsed)) {
        this.messages = parsed
          .filter((item): item is ProactiveMessage => Boolean(item?.id && item?.text))
          .slice(-100);
      }
    } catch {
      this.messages = [];
    }
  }

  private persist(): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, `${JSON.stringify(this.messages.slice(-100), null, 2)}\n`, 'utf8');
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
      this.write(response, message);
    }
    return message;
  }

  list(limit = 20): ProactiveMessage[] {
    return this.messages.slice(-limit);
  }

  subscribe(response: ServerResponse): () => void {
    this.subscribers.add(response);
    for (const message of this.messages.slice(-1)) this.write(response, message);
    response.write(': connected\n\n');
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
