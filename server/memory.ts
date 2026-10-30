import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type {
  ChatMessage,
  LabSettings,
  MemoryCard,
  MemoryKind,
  MemoryLayer,
  MemorySensitivity,
  MemorySnapshot,
  MemoryStatus,
  MemoryVisibility,
} from '../src/shared/types.ts';

const MAX_CARDS = 5000;
const MAX_TEXT = 500;
const MAX_CONTEXT = 400;
const MAX_BATCH = 5;

function clampText(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function normalize(text: string): string {
  return text
    .replace(/[\s，。！？、；：,.!?;:'"“”‘’（）()]/g, '')
    .toLowerCase();
}

function splitList(value: string): string[] {
  return value
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function layerOf(value: unknown): MemoryLayer {
  const layers: MemoryLayer[] = ['core', 'episodic', 'semantic', 'sensitive'];
  return layers.includes(value as MemoryLayer) ? (value as MemoryLayer) : 'semantic';
}

function kindOf(value: unknown): MemoryKind {
  const kinds: MemoryKind[] = ['relationship', 'preference', 'fact', 'habit', 'boundary', 'goal'];
  return kinds.includes(value as MemoryKind) ? (value as MemoryKind) : 'fact';
}

function sensitivityOf(value: unknown): MemorySensitivity {
  const values: MemorySensitivity[] = ['normal', 'sensitive', 'private'];
  return values.includes(value as MemorySensitivity) ? (value as MemorySensitivity) : 'normal';
}

function statusOf(value: unknown): MemoryStatus {
  const values: MemoryStatus[] = ['active', 'candidate', 'archived'];
  return values.includes(value as MemoryStatus) ? (value as MemoryStatus) : 'active';
}

function visibilityOf(value: unknown): MemoryVisibility {
  return value === 'hidden' ? 'hidden' : 'visible';
}

function subjectOf(value: unknown): MemoryCard['subject'] {
  return value === 'third_party' || value === 'shared' ? value : 'user';
}

/** 中文用“单字 + 相邻 bigram”；英文/数字单独 token。 */
export function memoryTokens(text: string): string[] {
  const runs = String(text).match(/[\p{Script=Han}]+|[A-Za-z0-9_]+/gu) ?? [];
  const tokens = new Set<string>();
  for (const run of runs) {
    if (/^[A-Za-z0-9_]+$/u.test(run)) {
      tokens.add(run.toLowerCase());
      continue;
    }
    const chars = [...run];
    for (const char of chars) tokens.add(char);
    for (let index = 0; index < chars.length - 1; index += 1) {
      tokens.add(chars[index] + chars[index + 1]);
    }
  }
  return [...tokens];
}

/** 查询用 bigram AND；单字查询用 unigram；标点先剥离，避免 FTS 语法问题。 */
export function memoryFtsQuery(text: string): string {
  const runs = String(text).match(/[\p{Script=Han}]+|[A-Za-z0-9_]+/gu) ?? [];
  const tokens = new Set<string>();
  for (const run of runs) {
    if (/^[A-Za-z0-9_]+$/u.test(run)) {
      tokens.add(run.toLowerCase());
      continue;
    }
    const chars = [...run];
    if (chars.length === 1) {
      tokens.add(chars[0]);
      continue;
    }
    for (let index = 0; index < chars.length - 1; index += 1) {
      tokens.add(chars[index] + chars[index + 1]);
    }
  }
  const list = [...tokens].slice(0, 16);
  // 短 query 用 AND 保精度；长 query 用 OR 保召回，靠 bm25 排序。
  return list.map((token) => `"${token.replaceAll('"', '""')}"`).join(list.length <= 3 ? ' AND ' : ' OR ');
}

function cardToFrontmatter(card: MemoryCard): string {
  return [
    '---',
    `id: ${card.id}`,
    `layer: ${card.layer}`,
    `kind: ${card.kind}`,
    `subject: ${card.subject}`,
    `tags: ${card.tags.join(', ')}`,
    `confidence: ${card.confidence}`,
    `visibility: ${card.visibility}`,
    `sensitivity: ${card.sensitivity}`,
    `r18: ${card.r18 ? 'true' : 'false'}`,
    `status: ${card.status}`,
    `sourceRefs: ${card.sourceRefs.join(', ')}`,
    `createdAt: ${card.createdAt}`,
    `updatedAt: ${card.updatedAt}`,
    `context: ${card.context}`,
    '---',
    '',
    card.text,
    '',
  ].join('\n');
}

function parseCardFile(file: string, text: string): MemoryCard | null {
  const match = text.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return null;
  const meta = new Map<string, string>();
  for (const line of match[1].split(/\r?\n/)) {
    const index = line.indexOf(':');
    if (index <= 0) continue;
    meta.set(line.slice(0, index).trim(), line.slice(index + 1).trim());
  }
  const body = match[2].trim();
  if (!body) return null;
  const id =
    meta.get('id') ||
    path.basename(file, path.extname(file)).replace(/[^a-zA-Z0-9_-]/g, '') ||
    `m_${randomUUID()}`;
  const created = meta.get('createdAt') || new Date().toISOString();
  return {
    id,
    layer: layerOf(meta.get('layer')),
    kind: kindOf(meta.get('kind')),
    text: body.slice(0, MAX_TEXT),
    subject: subjectOf(meta.get('subject')),
    tags: splitList(meta.get('tags') ?? ''),
    context: clampText(meta.get('context'), MAX_CONTEXT),
    confidence: Math.min(1, Math.max(0, Number(meta.get('confidence')) || 0.6)),
    sourceRefs: splitList(meta.get('sourceRefs') ?? ''),
    visibility: visibilityOf(meta.get('visibility')),
    sensitivity: sensitivityOf(meta.get('sensitivity')),
    r18: /^(true|yes|1)$/i.test(meta.get('r18') ?? ''),
    status: statusOf(meta.get('status')),
    createdAt: created,
    updatedAt: meta.get('updatedAt') || created,
  };
}

export class MemoryStore {
  private readonly dir: string;
  private readonly cardsDir: string;
  private readonly dbFile: string;
  private db: DatabaseSync;

  constructor(dataDir: string) {
    this.dir = path.join(dataDir, 'memory');
    this.cardsDir = path.join(this.dir, 'cards');
    this.dbFile = path.join(dataDir, 'memory.sqlite');
    fs.mkdirSync(this.cardsDir, { recursive: true });
    this.db = new DatabaseSync(this.dbFile);
    this.db.exec('pragma journal_mode=WAL');
    this.db.exec(`
      create table if not exists memories(
        id text primary key,
        layer text not null,
        kind text not null,
        text text not null,
        subject text not null,
        tags text not null,
        context text not null,
        confidence real not null,
        source_refs text not null,
        visibility text not null,
        sensitivity text not null,
        r18 integer not null,
        status text not null,
        created_at text not null,
        updated_at text not null
      );
      create virtual table if not exists memory_fts using fts5(
        id unindexed, text, tokens, tokenize='unicode61'
      );
      create table if not exists memory_links(
        from_id text not null, to_id text not null, kind text not null, strength real,
        primary key(from_id, to_id, kind)
      );
      create table if not exists memory_meta(key text primary key, value text not null);
    `);
    this.rebuildFromFiles();
  }

  private cardFiles(): string[] {
    try {
      return fs
        .readdirSync(this.cardsDir)
        .filter((name) => name.endsWith('.md'))
        .map((name) => path.join(this.cardsDir, name));
    } catch {
      return [];
    }
  }

  private clearIndex(): void {
    this.db.exec('delete from memories; delete from memory_fts;');
  }

  rebuild(): MemorySnapshot {
    this.rebuildFromFiles();
    return this.snapshot();
  }

  private rebuildFromFiles(): void {
    const files = this.cardFiles();
    this.db.exec('begin');
    try {
      this.clearIndex();
      for (const file of files) {
        const card = parseCardFile(file, fs.readFileSync(file, 'utf8'));
        if (card) this.insert(card, false);
      }
      this.db.exec('commit');
    } catch {
      this.db.exec('rollback');
    }
  }

  private insert(card: MemoryCard, writeFile = true): void {
    if (writeFile) {
      fs.writeFileSync(path.join(this.cardsDir, `${card.id}.md`), cardToFrontmatter(card), 'utf8');
    }
    this.db
      .prepare(
        `insert into memories(
          id, layer, kind, text, subject, tags, context, confidence, source_refs,
          visibility, sensitivity, r18, status, created_at, updated_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        on conflict(id) do update set
          layer=excluded.layer, kind=excluded.kind, text=excluded.text,
          subject=excluded.subject, tags=excluded.tags, context=excluded.context,
          confidence=excluded.confidence, source_refs=excluded.source_refs,
          visibility=excluded.visibility, sensitivity=excluded.sensitivity,
          r18=excluded.r18, status=excluded.status, updated_at=excluded.updated_at`,
      )
      .run(
        card.id,
        card.layer,
        card.kind,
        card.text,
        card.subject,
        card.tags.join(', '),
        card.context,
        card.confidence,
        card.sourceRefs.join(', '),
        card.visibility,
        card.sensitivity,
        card.r18 ? 1 : 0,
        card.status,
        card.createdAt,
        card.updatedAt,
      );
    this.db.prepare('delete from memory_fts where id = ?').run(card.id);
    this.db
      .prepare('insert into memory_fts(id, text, tokens) values (?, ?, ?)')
      .run(card.id, `${card.text} ${card.tags.join(' ')}`, memoryTokens(`${card.text} ${card.tags.join(' ')}`).join(' '));
  }

  listCards(): MemoryCard[] {
    const rows = this.db
      .prepare('select * from memories order by created_at desc limit ?')
      .all(MAX_CARDS) as Array<Record<string, unknown>>;
    return rows.map((row) => this.rowToCard(row));
  }

  snapshot(): MemorySnapshot {
    const cards = this.listCards();
    return {
      cards,
      inboxCount: cards.filter((card) => card.status === 'candidate').length,
      activeCount: cards.filter((card) => card.status === 'active').length,
      lastExtractAt: this.getMeta('lastExtractAt') || undefined,
    };
  }

  addCard(input: Omit<MemoryCard, 'id' | 'createdAt' | 'updatedAt'>): MemoryCard {
    const now = new Date().toISOString();
    const card: MemoryCard = {
      ...input,
      id: `m_${randomUUID()}`,
      text: clampText(input.text, MAX_TEXT),
      context: clampText(input.context, MAX_CONTEXT),
      tags: input.tags.map((tag) => clampText(tag, 20)).filter(Boolean).slice(0, 8),
      sourceRefs: input.sourceRefs.map((ref) => clampText(ref, 80)).filter(Boolean).slice(0, 10),
      createdAt: now,
      updatedAt: now,
    };
    this.insert(card);
    return card;
  }

  updateCard(
    id: string,
    action: 'approve' | 'reject' | 'archive' | 'delete' | 'edit',
    patch: { text?: string; visibility?: MemoryVisibility; sensitivity?: MemorySensitivity } = {},
  ): MemorySnapshot {
    const card = this.listCards().find((item) => item.id === id);
    if (!card) throw new Error('这条记忆不存在。');
    if (action === 'delete') {
      this.db.prepare('delete from memories where id = ?').run(id);
      this.db.prepare('delete from memory_fts where id = ?').run(id);
      try {
        fs.unlinkSync(path.join(this.cardsDir, `${id}.md`));
      } catch {
        // 文件可能已被用户手动删除。
      }
      return this.snapshot();
    }
    if (action === 'edit') {
      const text = clampText(patch.text, MAX_TEXT);
      if (text.length < 2) throw new Error('记忆至少要有一句完整的话。');
      card.text = text;
      if (patch.visibility) card.visibility = patch.visibility;
      if (patch.sensitivity) card.sensitivity = patch.sensitivity;
    } else if (action === 'approve') {
      card.status = 'active';
    } else if (action === 'reject' || action === 'archive') {
      card.status = 'archived';
    }
    card.updatedAt = new Date().toISOString();
    this.insert(card);
    return this.snapshot();
  }

  search(query: string, limit = 6): MemoryCard[] {
    const fts = memoryFtsQuery(query);
    if (!fts) {
      const rows = this.db
        .prepare(
          `select * from memories
           where status='active' and visibility='visible' and sensitivity='normal' and r18=0
           order by created_at desc limit ?`,
        )
        .all(limit) as Array<Record<string, unknown>>;
      return rows.map((row) => this.rowToCard(row));
    }
    const rows = this.db
      .prepare(
        `select m.*, bm25(memory_fts) as score
         from memory_fts
         join memories m on m.id = memory_fts.id
         where memory_fts match ?
           and m.status='active' and m.visibility='visible'
           and m.sensitivity='normal' and m.r18=0
         order by score limit ?`,
      )
      .all(fts, limit) as Array<Record<string, unknown>>;
    return rows.map((row) => this.rowToCard(row));
  }

  private rowToCard(row: Record<string, unknown>): MemoryCard {
    return {
      id: String(row.id),
      layer: layerOf(row.layer),
      kind: kindOf(row.kind),
      text: String(row.text),
      subject: subjectOf(row.subject),
      tags: splitList(String(row.tags ?? '')),
      context: String(row.context ?? ''),
      confidence: Number(row.confidence) || 0.6,
      sourceRefs: splitList(String(row.source_refs ?? '')),
      visibility: visibilityOf(row.visibility),
      sensitivity: sensitivityOf(row.sensitivity),
      r18: Boolean(row.r18),
      status: statusOf(row.status),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  coreCards(): MemoryCard[] {
    const rows = this.db
      .prepare(
        `select * from memories
         where layer='core' and status='active' and visibility='visible'
           and sensitivity='normal' and r18=0
         order by created_at asc limit 12`,
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((row) => this.rowToCard(row));
  }

  promptLines(query: string, settings: LabSettings): string[] {
    if (!settings.memoryEnabled) return [];
    const cards = [...this.coreCards(), ...this.search(query, 6)];
    const seen = new Set<string>();
    const lines: string[] = [];
    for (const card of cards) {
      if (seen.has(card.id)) continue;
      seen.add(card.id);
      lines.push(`- [${card.createdAt.slice(0, 10)}] [${card.layer}] ${card.text}`);
    }
    return lines;
  }

  hasDuplicate(text: string): boolean {
    const key = normalize(text);
    return this.listCards().some((card) => normalize(card.text) === key);
  }

  setLastExtractAt(value: string): void {
    this.db
      .prepare('insert into memory_meta(key, value) values (?, ?) on conflict(key) do update set value=excluded.value')
      .run('lastExtractAt', value);
  }

  private getMeta(key: string): string {
    const row = this.db.prepare('select value from memory_meta where key = ?').get(key) as
      | { value?: string }
      | undefined;
    return row?.value ?? '';
  }
}

export function buildMemoryExtractionPrompt(input: {
  messages: ChatMessage[];
  existing: MemoryCard[];
  settings: LabSettings;
  instruction?: string;
}): string {
  const messageLines = input.messages
    .slice(-12)
    .map((message, index) => {
      const id = message.id || `c${index}`;
      return `[id=${id}] ${message.role === 'user' ? '用户' : 'AI'}：${message.content.slice(0, 800)}`;
    })
    .join('\n');
  const existingLines = input.existing.length
    ? input.existing
        .slice(0, 40)
        .map((card) => `- [${card.layer}] ${card.text}`)
        .join('\n')
    : '（空）';

  return [
    '你是“他”的记忆整理器。从下面这段对话里提取“对未来有用”的记忆，存成原子卡片。',
    '只输出 JSON，不要 markdown，不要解释。',
    '',
    '【硬要求】',
    '- 只提取对未来有用的事实/偏好/边界/承诺；不提取一次性寒暄、天气、普通任务过程。',
    '- 一条记忆一件事；text 是一句完整、可独立理解的话，最多 80 字。',
    '- 用户明说 > AI 推断；推断必须 source="inference"，confidence < 0.8。',
    '- 不存密码、身份证、银行卡、精确住址；不存第三人具体身份/联系方式/住址。',
    '- 关系/称呼/边界变化 → layer="core", kind="relationship" 或 "boundary"。',
    '- 心理咨询/危机/亲密/性内容 → sensitivity="sensitive"；性内容还必须 r18=true，且只在 R18 开启时提取。',
    '- 用户说“别记/不要记”时不要提取；用户标“不被看见”的内容不要提取。',
    `- 当前 R18 模式：${input.settings.r18Enabled ? '开启（性内容只标 sensitive+r18，不写具体细节）' : '关闭（完全不提取性内容）'}。`,
    '- 与已有记忆重复的不要输出；最多 5 条；没有就输出空数组。',
    '',
    '【输出 JSON】',
    '{"memories":[{"text":"...","layer":"core|semantic|sensitive","kind":"relationship|preference|fact|habit|boundary|goal","subject":"user|third_party|shared","tags":["..."],"context":"...","confidence":0.9,"source":"user|inference","sourceRefs":["id1"],"sensitivity":"normal|sensitive|private","r18":false,"visibility":"visible"}]}',
    '',
    '【已有记忆（不要重复）】',
    existingLines,
    '',
    input.instruction ? `【用户明确要求记住】${input.instruction}` : '',
    input.instruction ? '' : '【最近对话】',
    input.instruction ? '' : messageLines,
  ].join('\n');
}

export function parseMemoryExtraction(
  raw: string,
  messages: ChatMessage[],
  existing: MemoryCard[],
  settings: LabSettings,
): Array<Omit<MemoryCard, 'id' | 'createdAt' | 'updatedAt'>> {
  const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) return [];
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  }
  const items = (parsed as { memories?: unknown }).memories;
  if (!Array.isArray(items)) return [];
  const validIds = new Set(messages.map((message) => message.id));
  const seen = new Set(existing.map((card) => normalize(card.text)));
  const cards: Array<Omit<MemoryCard, 'id' | 'createdAt' | 'updatedAt'>> = [];

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const text = clampText(record.text, 80);
    if (text.length < 2) continue;
    const key = normalize(text);
    if (!key || seen.has(key)) continue;
    const r18 = Boolean(record.r18);
    if (r18 && !settings.r18Enabled) continue;
    const sensitivity = r18 ? 'sensitive' : sensitivityOf(record.sensitivity);
    const sourceRefs = Array.isArray(record.sourceRefs)
      ? record.sourceRefs.map((ref) => String(ref)).filter((ref) => validIds.has(ref)).slice(0, 5)
      : [];
    seen.add(key);
    const confidence = Math.min(1, Math.max(0, Number(record.confidence) || 0.6));
    const layer = layerOf(record.layer);
    const source = record.source === 'inference' ? 'inference' : 'user';
    const needsReview =
      layer === 'core' || sensitivity !== 'normal' || r18 || confidence < 0.8 || source === 'inference';
    cards.push({
      layer,
      kind: kindOf(record.kind),
      text,
      subject: subjectOf(record.subject),
      tags: Array.isArray(record.tags)
        ? record.tags.map((tag) => clampText(tag, 20)).filter(Boolean).slice(0, 8)
        : [],
      context: clampText(record.context, MAX_CONTEXT),
      confidence,
      sourceRefs,
      visibility: visibilityOf(record.visibility),
      sensitivity,
      r18,
      status: needsReview ? 'candidate' : 'active',
    });
    if (cards.length >= MAX_BATCH) break;
  }
  return cards;
}
