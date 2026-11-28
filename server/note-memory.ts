import type {
  MemoryCard,
  Note,
  NoteMemoryBackfillResult,
  NoteMemoryPreview,
} from '../src/shared/types.ts';
import type { MemoryClient } from './memory-client.ts';
import type { MemoryStore } from './memory.ts';
import {
  NOTE_MEMORY_BACKFILL_LIMIT,
  NOTE_MEMORY_KINDS,
  NOTE_MEMORY_MAX_FACTS,
  notesModule,
  type NoteMemoryKind,
} from './modules/notes.ts';

interface NoteMemoryDeps {
  store: MemoryStore;
  client: MemoryClient;
  memoryEnabled: () => boolean;
  resolveKey: () => { key: string | null };
  isDemoMode: () => boolean;
  budgetBlocked: () => boolean;
  complete: (
    key: string,
    messages: Array<{ role: string; content: string }>,
    options: {
      maxTokens?: number;
      jsonMode?: boolean;
      temperature?: number;
      usageKind?: string;
    },
  ) => Promise<string>;
}

interface NoteMemoryLogRow {
  status: string;
  detail: string;
}

interface DistilledFact {
  text: string;
  kind: NoteMemoryKind;
}

const MAX_NOTE_PROMPT_CHARS = 1500;
const MAX_FACT_CHARS = 120;

/** 本地日期（随记/记忆卡上的日期都用用户看到的日历日）。 */
function localDay(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return String(value).slice(0, 10);
  const pad = (part: number): string => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function flatText(text: string, max = MAX_NOTE_PROMPT_CHARS): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, max);
}

/** 容忍 ```json 围栏和前后杂物；解析失败返回 null。 */
function parseJsonLoose(raw: string): unknown {
  const cleaned = raw
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

function normalizeKind(value: unknown): NoteMemoryKind {
  return NOTE_MEMORY_KINDS.includes(value as NoteMemoryKind)
    ? (value as NoteMemoryKind)
    : 'fact';
}

/** 模型输出的 1–2 条事实；返回 null 表示格式不对，交给上层回退。 */
export function parseNoteFacts(raw: string): DistilledFact[] | null {
  const parsed = parseJsonLoose(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const list = (parsed as { facts?: unknown }).facts;
  if (!Array.isArray(list)) return null;
  const seen = new Set<string>();
  const facts: DistilledFact[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const text = flatText(String((item as { text?: unknown }).text ?? ''), MAX_FACT_CHARS);
    if (text.length < 2 || seen.has(text)) continue;
    seen.add(text);
    facts.push({ text, kind: normalizeKind((item as { kind?: unknown }).kind) });
    if (facts.length >= NOTE_MEMORY_MAX_FACTS) break;
  }
  return facts;
}

/**
 * 把“被 AI 看见”的随记提炼成长期记忆候选。
 *
 * 设计取舍：
 * - 不走 memory_events outbox：提炼要等模型，放在 2 秒同步 worker 里会阻塞其它模块事件；
 *   这里用进程内串行队列，保存后立刻排队，不阻塞随记保存。
 * - 用 note_memory_log 记录每条随记版本的处理结果（captured/empty/failed），
 *   保证重复保存/回填不会无限调模型；卡片本身再用 origin 做第二层幂等。
 * - 没有 Key、演示模式、预算用完或模型失败时，回退成“随记原文摘要卡”，
 *   宁可少提炼，也不让用户以为已经记住。
 */
export class NoteMemory {
  private readonly deps: NoteMemoryDeps;
  private readonly queue: Note[] = [];
  private readonly queued = new Set<string>();
  private pumping = false;

  constructor(deps: NoteMemoryDeps) {
    this.deps = deps;
    this.deps.store.connection.exec(`
      create table if not exists note_memory_log(
        note_id text not null,
        version text not null,
        status text not null,
        detail text not null default '',
        created_at text not null,
        primary key(note_id, version)
      );
    `);
  }

  private versionOf(note: Note): string {
    return note.updatedAt || note.createdAt;
  }

  private originOf(note: Note, index = 0): string {
    return `note.captured:${note.id}:${this.versionOf(note)}#${index}`;
  }

  private logOf(note: Note): NoteMemoryLogRow | null {
    const row = this.deps.store.connection
      .prepare('select status, detail from note_memory_log where note_id = ? and version = ?')
      .get(note.id, this.versionOf(note)) as unknown as NoteMemoryLogRow | undefined;
    return row ?? null;
  }

  private writeLog(note: Note, status: 'captured' | 'empty' | 'failed', detail = ''): void {
    this.deps.store.connection
      .prepare(
        `insert into note_memory_log(note_id, version, status, detail, created_at)
         values (?, ?, ?, ?, ?)
         on conflict(note_id, version) do update set
           status = excluded.status, detail = excluded.detail, created_at = excluded.created_at`,
      )
      .run(note.id, this.versionOf(note), status, detail.slice(0, 200), new Date().toISOString());
  }

  private eligible(note: Note): boolean {
    return Boolean(note.visible) && !note.sensitive && note.text.trim().length >= 2;
  }

  /** 已经处理过（含“没有长期价值”）就不再重复调模型；崩溃在写卡后/写日志前也能兜住。 */
  private done(note: Note): boolean {
    const log = this.logOf(note);
    if (log && (log.status === 'captured' || log.status === 'empty')) return true;
    if (this.deps.store.hasOrigin(this.originOf(note))) {
      this.writeLog(note, 'captured', 'recovered');
      return true;
    }
    return false;
  }

  private failed(note: Note): boolean {
    return this.logOf(note)?.status === 'failed';
  }

  preview(notes: readonly Note[]): NoteMemoryPreview {
    let visible = 0;
    let eligible = 0;
    let captured = 0;
    let failed = 0;
    let skippedSensitive = 0;
    let skippedHidden = 0;
    const pendingNotes: Note[] = [];
    for (const note of notes) {
      if (!note.visible) {
        skippedHidden += 1;
        continue;
      }
      visible += 1;
      if (note.sensitive) {
        skippedSensitive += 1;
        continue;
      }
      if (!this.eligible(note)) continue;
      eligible += 1;
      if (this.done(note)) {
        captured += 1;
      } else {
        pendingNotes.push(note);
        if (this.failed(note)) failed += 1;
      }
    }
    return {
      total: notes.length,
      visible,
      eligible,
      captured,
      pending: pendingNotes.length,
      failed,
      skippedSensitive,
      skippedHidden,
      sample: pendingNotes.slice(0, 3).map((note) => ({
        id: note.id,
        createdAt: note.createdAt,
        text: flatText(note.text, 120),
      })),
      serverNow: new Date().toISOString(),
    };
  }

  /** 随记保存后调用；隐藏/敏感/已处理过的直接忽略。 */
  queueCapture(note: Note): void {
    this.enqueue(note);
  }

  backfill(notes: readonly Note[]): NoteMemoryBackfillResult {
    let queued = 0;
    let skipped = 0;
    for (const note of notes) {
      if (!this.eligible(note) || this.done(note)) {
        skipped += 1;
        continue;
      }
      if (queued >= NOTE_MEMORY_BACKFILL_LIMIT) continue;
      if (this.enqueue(note)) queued += 1;
      else skipped += 1;
    }
    return { queued, skipped, serverNow: new Date().toISOString() };
  }

  private enqueue(note: Note): boolean {
    if (!this.eligible(note) || this.done(note)) return false;
    const key = `${note.id}:${this.versionOf(note)}`;
    if (this.queued.has(key)) return false;
    this.queued.add(key);
    this.queue.push(note);
    void this.pump();
    return true;
  }

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.queue.length) {
        const note = this.queue.shift();
        if (!note) break;
        this.queued.delete(`${note.id}:${this.versionOf(note)}`);
        try {
          await this.process(note);
        } catch (error) {
          console.error('[note-memory] process failed:', error);
          try {
            this.writeLog(note, 'failed', error instanceof Error ? error.message : String(error));
          } catch {
            // 日志写不进去也不能把队列/进程带崩。
          }
        }
      }
    } finally {
      this.pumping = false;
    }
  }

  /** 测试/退场用：等队列跑完（最多等 timeoutMs）。 */
  async idle(timeoutMs = 5000): Promise<void> {
    const start = Date.now();
    while ((this.pumping || this.queue.length > 0) && Date.now() - start < timeoutMs) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  private async distill(note: Note): Promise<{ facts: DistilledFact[]; detail: string }> {
    const { key } = this.deps.resolveKey();
    if (!key || this.deps.isDemoMode() || this.deps.budgetBlocked()) {
      return { facts: this.fallbackFacts(note), detail: 'fallback' };
    }
    const day = localDay(note.createdAt);
    const messages = [
      {
        role: 'system',
        content: [
          '你是本地的记忆整理器。读用户的一条随记，提炼 1–2 条值得长期记住的、关于用户本人的事实/偏好/目标/习惯。',
          '规则：',
          '- 只写随记里明确写出的内容，不推测、不评价、不编造、不补全。',
          `- 每条不超过 ${MAX_FACT_CHARS} 字，用“用户……”或直接陈述；不要逐字复制原文。`,
          '- 只是临时提醒、情绪发泄、当天安排、没有长期价值的，返回空数组。',
          `- 只输出 JSON：{"facts":[{"text":"...","kind":"${NOTE_MEMORY_KINDS.join('|')}"}]}`,
        ].join('\n'),
      },
      {
        role: 'user',
        content: `随记日期：${day}\n随记：${flatText(note.text)}`,
      },
    ];
    const raw = await this.deps.complete(key, messages, {
      maxTokens: 320,
      jsonMode: true,
      temperature: 0.2,
      usageKind: 'note-memory',
    });
    const facts = parseNoteFacts(raw);
    if (!facts) throw new Error('随记提炼返回的 JSON 不合法。');
    return { facts, detail: 'model' };
  }

  private fallbackFacts(note: Note): DistilledFact[] {
    const text = flatText(note.text, 160);
    if (text.length < 2) return [];
    return [{ text, kind: 'fact' }];
  }

  private async process(note: Note): Promise<void> {
    if (!this.eligible(note) || this.done(note)) return;
    if (!this.deps.memoryEnabled()) return;
    let facts: DistilledFact[];
    let detail: string;
    try {
      const result = await this.distill(note);
      facts = result.facts;
      detail = result.detail;
    } catch (error) {
      // 模型失败/格式不对：先回落原文摘要卡，保证用户知道“这句被记住了”。
      facts = this.fallbackFacts(note);
      detail = `fallback:${error instanceof Error ? error.message.slice(0, 80) : 'error'}`;
    }
    if (!facts.length) {
      this.writeLog(note, 'empty', detail);
      return;
    }
    const cards: MemoryCard[] = [];
    facts.forEach((fact, index) => {
      const origin = this.originOf(note, index);
      if (this.deps.store.hasOrigin(origin)) return;
      cards.push(
        this.deps.client.remember({
          origin,
          layer: 'semantic',
          kind: fact.kind,
          text: fact.text,
          subject: 'user',
          tags: ['note', '随记'],
          context: `来自随记（${localDay(note.createdAt)}）`,
          confidence: detail.startsWith('fallback') ? 0.6 : 0.75,
          sourceRefs: [`note:${note.id}`],
          createdAt: note.createdAt,
          timeSource: 'event',
          status: 'candidate',
          visibility: 'visible',
          sensitivity: 'normal',
          r18: false,
        }),
      );
    });
    this.writeLog(note, 'captured', cards.length ? detail : 'duplicate');
  }
}

/** 模块 manifest 单独导出，方便 index 注册时复用同一份定义。 */
export { notesModule };
