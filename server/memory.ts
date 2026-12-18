import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { atomicWriteFile } from './json-file.ts';
import {
  episodeFromRow,
  normalizeDigest,
  normalizeEpisodeInput,
  selectEpisodes,
  type EpisodeDigest,
  type EpisodeInput,
  type EpisodeSelectOptions,
  type MemoryEpisode,
} from './memory-episodes.ts';
import type {
  ChatMessage,
  LabSettings,
  MemoryCard,
  MemoryClaim,
  MemoryContextPack,
  MemoryDraft,
  MemoryEvent,
  MemoryKind,
  MemoryLayer,
  MemorySensitivity,
  MemorySharePolicy,
  MemorySnapshot,
  MemorySpeaker,
  MemoryStatus,
  MemoryTimeSource,
  MemoryVisibility,
  MemoryModuleManifest,
} from '../src/shared/types.ts';

const MAX_CARDS = 5000;
const MAX_TEXT = 500;
const MAX_CONTEXT = 400;
const MAX_BATCH = 5;
/** core 每轮都进提示词，要有上限；按最新排序，旧卡片先让位。 */
const CORE_CARD_LIMIT = 24;
/** 除关键词命中之外，每轮再带几条“最近写下的事实”。 */
const RECENT_MEMORY_LIMIT = 5;
/** 他说过的话每轮最多带几条：防复读、防自恋闭环。 */
const AI_SIDE_CARD_LIMIT = 3;

function clampText(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** 只接受能解析的时间并统一成 ISO；坏值/空值返回空串，由调用方退回 now。 */
function isoTime(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const at = new Date(text);
  return Number.isFinite(at.getTime()) ? at.toISOString() : '';
}

/** 情节纪要的时间头：本地 `MM-DD HH:mm`；坏时间返回空串。 */
function localShortStamp(iso: string): string {
  const at = new Date(String(iso ?? ''));
  if (!Number.isFinite(at.getTime())) return '';
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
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

/** 情节表的 source_refs 是 JSON 数组；兼容旧的手写逗号格式。 */
function episodeRefs(value: unknown): string[] {
  const text = String(value ?? '');
  try {
    const parsed = JSON.parse(text) as unknown;
    return Array.isArray(parsed) ? parsed.map((item) => String(item)).filter(Boolean) : [];
  } catch {
    return splitList(text);
  }
}

function layerOf(value: unknown): MemoryLayer {
  const layers: MemoryLayer[] = ['core', 'episodic', 'semantic', 'sensitive'];
  return layers.includes(value as MemoryLayer) ? (value as MemoryLayer) : 'semantic';
}

function kindOf(value: unknown): MemoryKind {
  const kinds: MemoryKind[] = ['relationship', 'preference', 'fact', 'habit', 'boundary', 'goal'];
  return kinds.includes(value as MemoryKind) ? (value as MemoryKind) : 'fact';
}

/** 旧卡没有 speaker 时按“用户说的”处理。 */
function speakerOf(value: unknown): MemorySpeaker {
  return value === 'ai' || value === 'both' ? value : 'user';
}

/** 旧卡没有 claim 时按“事实”处理。 */
function claimOf(value: unknown): MemoryClaim {
  const claims: MemoryClaim[] = ['fact', 'commitment', 'stance', 'exchange'];
  return claims.includes(value as MemoryClaim) ? (value as MemoryClaim) : 'fact';
}

/** 他说的话不当成“关于用户的事实”：模型没给类别时按立场处理。 */
function normalizeSpeakerClaim(
  speakerValue: unknown,
  claimValue: unknown,
): { speaker: MemorySpeaker; claim: MemoryClaim } {
  const speaker = speakerOf(speakerValue);
  const claim = claimOf(claimValue);
  return { speaker, claim: speaker === 'ai' && claim === 'fact' ? 'stance' : claim };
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

function timeSourceOf(value: unknown): MemoryTimeSource {
  return value === 'message' || value === 'event' ? value : 'write';
}

function sharePolicyOf(value: unknown): MemorySharePolicy {
  return value === 'room' || value === 'private' ? value : 'global';
}

function defaultNamespace(layer: MemoryLayer): string {
  if (layer === 'core') return 'global/core';
  if (layer === 'sensitive') return 'global/sensitive';
  return 'global/profile';
}

/**
 * 只匹配“情色/露骨性内容”，不匹配亲吻、拥抱、腰、呼吸等非露骨亲密。
 * 用于 R18 关闭时拦“性内容”，避免把普通亲密误判成 R18。
 */
const SEXUAL_PATTERN =
  /(情色|色情|性内容|性行为|性交|做爱|口交|性器|阴茎|阴道|乳房|下体|自慰|高潮|性幻想|性偏好|裸体|脱衣)/u;

/**
 * 英文露骨内容也要能拦住（用户可能用英文写）；按单词边界匹配，
 * 避免 Sussex / sextant 这类词误判。
 */
const SEXUAL_PATTERN_EN =
  /\b(sex|sexual|porn|pornography|nude|naked|orgasm|orgasms|masturbat\w*|intercourse|erotic|fetish|blowjob|handjob|lingerie)\b/i;

export function looksSexual(text: string): boolean {
  const value = String(text);
  return SEXUAL_PATTERN.test(value) || SEXUAL_PATTERN_EN.test(value);
}

/** 非露骨亲密（亲吻/拥抱/腰/呼吸）也算 sensitive，但不标 R18。 */
const INTIMATE_PATTERN =
  /(亲吻|接吻|吻你|吻我|吻了|吻住|吻得|吻下|拥抱|牵手|腰|怀里|呼吸|身体接触|亲密)/u;

export function looksIntimate(text: string): boolean {
  return INTIMATE_PATTERN.test(String(text));
}

function defaultModuleFor(namespace: string): string {
  if (namespace.startsWith('rooms/') || namespace.startsWith('private/')) {
    return namespace.split('/')[1] || 'chat';
  }
  return 'chat';
}

/** 提示词里的房间标签；未知房间原样显示，避免把新模块写成“房间”。 */
const ROOM_LABELS: Record<string, string> = {
  chat: '聊天',
  focus: '专注',
  schedule: '日程',
  calendar: '日历',
  language: '外语',
  demo: '演示',
};

function roomLabel(room: string): string {
  const key = room.split(':')[0] ?? room;
  return ROOM_LABELS[key] ?? room;
}

/** sensitive/private 一律 private；private 命名空间强制 private；房间命名空间默认 room。 */
function effectiveSharePolicy(input: {
  namespace: string;
  sensitivity: MemorySensitivity;
  sharePolicy?: MemorySharePolicy;
}): MemorySharePolicy {
  if (input.namespace.startsWith('private/')) return 'private';
  if (input.sensitivity === 'sensitive' || input.sensitivity === 'private') return 'private';
  if (input.sharePolicy) return input.sharePolicy;
  if (input.namespace.startsWith('rooms/')) return 'room';
  return 'global';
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
    `namespace: ${card.namespace}`,
    `module: ${card.module}`,
    `room: ${card.room}`,
    `sharePolicy: ${card.sharePolicy}`,
    `role: ${card.role ?? ''}`,
    `origin: ${card.origin ?? ''}`,
    `schemaVersion: ${card.schemaVersion}`,
    `layer: ${card.layer}`,
    `kind: ${card.kind}`,
    `subject: ${card.subject}`,
    `speaker: ${card.speaker}`,
    `claim: ${card.claim}`,
    `tags: ${card.tags.join(', ')}`,
    `confidence: ${card.confidence}`,
    `visibility: ${card.visibility}`,
    `sensitivity: ${card.sensitivity}`,
    `r18: ${card.r18 ? 'true' : 'false'}`,
    `status: ${card.status}`,
    `sourceRefs: ${card.sourceRefs.join(', ')}`,
    `createdAt: ${card.createdAt}`,
    `timeSource: ${card.timeSource}`,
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
  const layer = layerOf(meta.get('layer'));
  const namespace = meta.get('namespace') || defaultNamespace(layer);
  const r18 = /^(true|yes|1)$/i.test(meta.get('r18') ?? '');
  const sensitivity = r18 ? 'sensitive' : sensitivityOf(meta.get('sensitivity'));
  return {
    id,
    namespace,
    module: meta.get('module') || defaultModuleFor(namespace),
    room: meta.get('room') || 'chat',
    sharePolicy: effectiveSharePolicy({
      namespace,
      sensitivity,
      sharePolicy: meta.has('sharePolicy') ? sharePolicyOf(meta.get('sharePolicy')) : undefined,
    }),
    role: meta.get('role') || undefined,
    origin: meta.get('origin') || undefined,
    schemaVersion: Math.max(1, Number(meta.get('schemaVersion')) || 1),
    layer,
    kind: kindOf(meta.get('kind')),
    text: body.slice(0, MAX_TEXT),
    subject: subjectOf(meta.get('subject')),
    ...normalizeSpeakerClaim(meta.get('speaker'), meta.get('claim')),
    tags: splitList(meta.get('tags') ?? ''),
    context: clampText(meta.get('context'), MAX_CONTEXT),
    confidence: Math.min(1, Math.max(0, Number(meta.get('confidence')) || 0.6)),
    sourceRefs: splitList(meta.get('sourceRefs') ?? ''),
    visibility: visibilityOf(meta.get('visibility')),
    sensitivity,
    r18,
    status: statusOf(meta.get('status')),
    createdAt: created,
    // 老卡片没有这个字段：只能当成“查不到来源”，提示词里标“更早消息”。
    timeSource: meta.has('timeSource') ? timeSourceOf(meta.get('timeSource')) : 'write',
    updatedAt: meta.get('updatedAt') || created,
  };
}

export class MemoryStore {
  private readonly dir: string;
  private readonly cardsDir: string;
  private readonly dbFile: string;
  private readonly deletionFile:string;
  private readonly removed=new Set<string>();
  private db: DatabaseSync;
  private readonly moduleStateProviders = new Map<string, (room?: string) => string>();

  constructor(dataDir: string) {
    this.dir = path.join(dataDir, 'memory');
    this.cardsDir = path.join(this.dir, 'cards');
    this.dbFile = path.join(dataDir, 'memory.sqlite');
    // Deletion IDs live outside the restored directories; never store the deleted text here.
    this.deletionFile=path.join(dataDir,'data','memory-deletions.json');
    if(fs.existsSync(this.deletionFile)){
      for(const key of JSON.parse(fs.readFileSync(this.deletionFile,'utf8')))this.removed.add(key);
    }
    fs.mkdirSync(this.cardsDir, { recursive: true });
    this.db = new DatabaseSync(this.dbFile);
    this.db.exec('pragma journal_mode=WAL');
    // node:sqlite 的 busy timeout 默认是 0：备份/CLI/第二个进程碰库时会立刻 SQLITE_BUSY。
    this.db.exec('pragma busy_timeout=5000');
    // WAL 下 NORMAL 仍然抗崩溃，只是掉电可能丢最后一个事务，换来更少的 fsync。
    this.db.exec('pragma synchronous=NORMAL');
    this.db.exec(`
      create table if not exists memories(
        id text primary key,
        namespace text not null default 'global/profile',
        module text not null default 'chat',
        room text not null default 'chat',
        share_policy text not null default 'global',
        role text,
        origin text,
        schema_version integer not null default 1,
        layer text not null,
        kind text not null,
        text text not null,
        subject text not null,
        speaker text not null default 'user',
        claim text not null default 'fact',
        tags text not null,
        context text not null,
        confidence real not null,
        source_refs text not null,
        visibility text not null,
        sensitivity text not null,
        r18 integer not null,
        status text not null,
        created_at text not null,
        time_source text not null default 'write',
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
      create table if not exists memory_events(
        id text primary key,
        module text not null,
        kind text not null,
        namespace text not null,
        occurred_at text not null,
        payload_json text not null,
        status text not null default 'pending',
        attempts integer not null default 0,
        last_error text,
        created_at text not null
      );
      create index if not exists memory_events_status on memory_events(status, created_at);
      create table if not exists memory_modules(
        id text primary key, manifest_json text not null, updated_at text not null
      );
      create table if not exists memory_episodes(
        id text primary key,
        namespace text not null,
        room text not null default 'chat',
        title text not null,
        summary text not null,
        summary_kind text not null default 'raw',
        digest_json text not null default '[]',
        started_at text not null,
        ended_at text not null,
        source_refs text not null default '[]',
        tags text not null default '[]',
        sensitivity text not null default 'normal',
        status text not null default 'active',
        created_at text not null,
        updated_at text not null
      );
      create index if not exists memory_episodes_time
        on memory_episodes(status, ended_at desc);
      create index if not exists memory_episodes_room
        on memory_episodes(room, ended_at desc);
    `);
    this.migrateColumns();
    this.migrateEpisodeColumns();
    this.migrateSchema();
    const purge=this.db.prepare('delete from memory_episodes where id=?');
    for(const key of this.removed)if(key.startsWith('episode:'))purge.run(key.slice(8));
    this.rebuildFromFiles();
    this.normalizeSensitiveSharePolicies();
    this.autoApproveCandidates();
  }

  /**
   * 用户 2026-11-29 明确：记忆默认直接加入，不再逐条确认。
   * 旧数据里还挂着的 candidate 在启动时收下，并把 Markdown 卡片的 status 一起改写，
   * 否则下次从文件重建会退回 candidate。
   */
  private autoApproveCandidates(): void {
    const rows = this.db
      .prepare("select * from memories where status='candidate'")
      .all() as Array<Record<string, unknown>>;
    if (!rows.length) return;
    const now = new Date().toISOString();
    for (const row of rows) {
      const card = this.rowToCard(row);
      card.status = 'active';
      card.updatedAt = now;
      this.insert(card);
    }
  }

  private migrateColumns(): void {
    const columns = new Set(
      (this.db.prepare('pragma table_info(memories)').all() as Array<{ name: string }>).map(
        (column) => column.name,
      ),
    );
    const additions: Array<[string, string]> = [
      ['namespace', "text not null default 'global/profile'"],
      ['module', "text not null default 'chat'"],
      ['room', "text not null default 'chat'"],
      ['share_policy', "text not null default 'global'"],
      ['role', 'text'],
      ['origin', 'text'],
      ['schema_version', 'integer not null default 1'],
      ['time_source', "text not null default 'write'"],
      ['speaker', "text not null default 'user'"],
      ['claim', "text not null default 'fact'"],
    ];
    for (const [name, definition] of additions) {
      if (!columns.has(name)) {
        this.db.exec(`alter table memories add column ${name} ${definition}`);
      }
    }
    // M0 的卡片没有 namespace：按 layer 补到 global 层，sensitive 默认 private。
    this.db.exec(`
      update memories set namespace='global/core'
        where layer='core' and namespace='global/profile';
      update memories set namespace='global/sensitive'
        where layer='sensitive' and namespace='global/profile';
      update memories set share_policy='private'
        where sensitivity='sensitive' and share_policy='global';
    `);
  }

  /** v3 只给 `memory_episodes` 加两列；老库/新库都由 create table + 这里补齐。 */
  private migrateEpisodeColumns(): void {
    const columns = new Set(
      (
        this.db.prepare('pragma table_info(memory_episodes)').all() as Array<{ name: string }>
      ).map((column) => column.name),
    );
    // v3：模型纪要（summary_kind/digest_json），老情节保留 raw。
    if (!columns.has('summary_kind')) {
      this.db.exec(
        "alter table memory_episodes add column summary_kind text not null default 'raw'",
      );
    }
    if (!columns.has('digest_json')) {
      this.db.exec(
        "alter table memory_episodes add column digest_json text not null default '[]'",
      );
    }
  }

  /**
   * 版本化迁移的起点：老库/新库都记为 baseline 1，之后的破坏性变更再追加版本。
   * 只做加列/加索引类迁移，不重建表（见 D132）。
   */
  private migrateSchema(): void {
    this.db.exec(`
      create table if not exists schema_migrations(
        version integer primary key,
        name text not null,
        applied_at text not null
      );
    `);
    const row = this.db
      .prepare('select max(version) as version from schema_migrations')
      .get() as { version?: number | null } | undefined;
    const current = Number(row?.version) || 0;
    const appliedAt = new Date().toISOString();
    const record = (version: number, name: string): void => {
      this.db
        .prepare(
          'insert or ignore into schema_migrations(version, name, applied_at) values (?, ?, ?)',
        )
        .run(version, name, appliedAt);
    };
    if (!current) record(1, 'baseline: memory M0/M1 + rooms');
    // v2：L1 情节记忆表（只加表/索引，不改 memories 与 FTS 语义）。
    if (current < 2) record(2, 'episodic: memory_episodes');
    // v3：情节纪要（模型 points + 覆盖校验），老情节仍是 raw。
    if (current < 3) record(3, 'episodic: summary_kind + digest_json');
  }

  schemaVersion(): number {
    const row = this.db
      .prepare('select max(version) as version from schema_migrations')
      .get() as { version?: number | null } | undefined;
    return Number(row?.version) || 0;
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
    this.normalizeSensitiveSharePolicies();
    return this.snapshot();
  }

  /** 旧卡片/手改文件可能漏了 sharePolicy；sensitive/r18/private 一律 private。 */
  private normalizeSensitiveSharePolicies(): void {
    this.db.exec(`
      update memories set share_policy='private'
        where (sensitivity in ('sensitive','private') or r18=1 or namespace like 'private/%')
          and share_policy <> 'private';
      update memories set sensitivity='sensitive'
        where r18=1 and sensitivity <> 'sensitive';
    `);
  }

  /** 最近一次从文件重建时跳过的卡片（文件名 + 原因），用于告警。 */
  private rebuildFailures: string[] = [];

  rebuildIssues(): string[] {
    return [...this.rebuildFailures];
  }

  private rebuildFromFiles(): void {
    const files = this.cardFiles();
    const failures: string[] = [];
    this.db.exec('begin');
    try {
      this.clearIndex();
      for (const file of files) {
        let card: MemoryCard | null;
        try {
          card = parseCardFile(file, fs.readFileSync(file, 'utf8'));
        } catch (error) {
          // 单个文件被占用/权限问题不能拖垮整次重建：跳过并记录，其余照常入库。
          failures.push(
            `${path.basename(file)}: ${error instanceof Error ? error.message : String(error)}`,
          );
          continue;
        }
        if (card && this.removed.has('card:'+card.id)){
          fs.unlinkSync(file);
          continue;
        }
        if (card) this.insert(card, false);
      }
      this.db.exec('commit');
    } catch {
      this.db.exec('rollback');
      failures.push('重建中断，已保留旧的记忆索引。');
    }
    this.rebuildFailures = failures.slice(0, 20);
    if (failures.length) {
      console.error(`[memory] 有 ${failures.length} 条卡片无法重建：${failures.join('；')}`);
    }
  }

  private insert(card: MemoryCard, writeFile = true): void {
    if (writeFile) {
      atomicWriteFile(path.join(this.cardsDir, `${card.id}.md`), cardToFrontmatter(card));
    }
    this.db
      .prepare(
        `insert into memories(
          id, namespace, module, room, share_policy, role, origin, schema_version,
          layer, kind, text, subject, speaker, claim, tags, context, confidence, source_refs,
          visibility, sensitivity, r18, status, created_at, time_source, updated_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        on conflict(id) do update set
          namespace=excluded.namespace, module=excluded.module, room=excluded.room,
          share_policy=excluded.share_policy, role=excluded.role, origin=excluded.origin,
          schema_version=excluded.schema_version, layer=excluded.layer, kind=excluded.kind,
          text=excluded.text, subject=excluded.subject, speaker=excluded.speaker,
          claim=excluded.claim, tags=excluded.tags,
          context=excluded.context, confidence=excluded.confidence,
          source_refs=excluded.source_refs, visibility=excluded.visibility,
          sensitivity=excluded.sensitivity, r18=excluded.r18, status=excluded.status,
          created_at=excluded.created_at, time_source=excluded.time_source,
          updated_at=excluded.updated_at`,
      )
      .run(
        card.id,
        card.namespace,
        card.module,
        card.room,
        card.sharePolicy,
        card.role ?? null,
        card.origin ?? null,
        card.schemaVersion,
        card.layer,
        card.kind,
        card.text,
        card.subject,
        card.speaker,
        card.claim,
        card.tags.join(', '),
        card.context,
        card.confidence,
        card.sourceRefs.join(', '),
        card.visibility,
        card.sensitivity,
        card.r18 ? 1 : 0,
        card.status,
        card.createdAt,
        card.timeSource,
        card.updatedAt,
      );
    this.db.prepare('delete from memory_fts where id = ?').run(card.id);
    this.db
      .prepare('insert into memory_fts(id, text, tokens) values (?, ?, ?)')
      .run(card.id, `${card.text} ${card.tags.join(' ')}`, memoryTokens(`${card.text} ${card.tags.join(' ')}`).join(' '));
  }

  listCards(): MemoryCard[] {
    const rows = this.db
      .prepare('select * from memories order by created_at desc, id desc limit ?')
      .all(MAX_CARDS) as Array<Record<string, unknown>>;
    return rows.map((row) => this.rowToCard(row));
  }

  /** L1：最近的 active 情节，按结束时间倒序。 */
  episodes(limit = 50, includeArchived = false): MemoryEpisode[] {
    const rows = this.db
      .prepare(
        `select * from memory_episodes
         ${includeArchived ? '' : "where status = 'active'"}
         order by ended_at desc limit ?`,
      )
      .all(Math.max(1, Math.min(500, Math.round(limit)))) as Array<Record<string, unknown>>;
    return rows.map((row) => episodeFromRow(row));
  }

  /** L1：写入一条情节摘要；不写 memories/FTS，也不自动进收件箱。 */
  insertEpisode(input: EpisodeInput, now: Date = new Date()): MemoryEpisode {
    const draft = normalizeEpisodeInput(input, now);
    const episode: MemoryEpisode = {
      id: `ep_${randomUUID()}`,
      ...draft,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    this.db
      .prepare(
        `insert into memory_episodes(
           id, namespace, room, title, summary, summary_kind, digest_json,
           started_at, ended_at, source_refs, tags, sensitivity, status,
           created_at, updated_at
         ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        episode.id,
        episode.namespace,
        episode.room,
        episode.title,
        episode.summary,
        episode.summaryKind,
        JSON.stringify(episode.digest ?? []),
        episode.startedAt,
        episode.endedAt,
        JSON.stringify(episode.sourceRefs),
        JSON.stringify(episode.tags),
        episode.sensitivity,
        episode.status,
        episode.createdAt,
        episode.updatedAt,
      );
    return episode;
  }

  searchEpisodes(query: string, options: EpisodeSelectOptions = {}): MemoryEpisode[] {
    return selectEpisodes(this.episodes(200), query, options);
  }

  episodeById(id: string): MemoryEpisode | null {
    const row = this.db.prepare('select * from memory_episodes where id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? episodeFromRow(row) : null;
  }

  /** 用户删除一条情节：只删 L1 行，聊天原文仍在 chat.json/归档里。 */
  private forgetId(key:string){
    fs.mkdirSync(path.dirname(this.deletionFile),{recursive:true});
    atomicWriteFile(this.deletionFile,JSON.stringify([...this.removed,key]));
    this.removed.add(key);
  }

  deleteEpisode(id: string): boolean {
    if(this.episodeById(id))this.forgetId('episode:'+id);
    const result = this.db.prepare('delete from memory_episodes where id = ?').run(id);
    return Number(result.changes) > 0;
  }

  /** 用户归档/恢复一条情节：archived 不进提示词、不进 contextPack，但保留原文引用。 */
  setEpisodeStatus(id: string, status: 'active' | 'archived'): boolean {
    const result = this.db
      .prepare('update memory_episodes set status = ?, updated_at = ? where id = ?')
      .run(status, new Date().toISOString(), id);
    return Number(result.changes) > 0;
  }

  /** 重算旧纪要：只改摘要/结构化纪要，不动标题、来源、时间。 */
  updateEpisodeDigest(
    id: string,
    input: { summary: string; digest: EpisodeDigest },
    now: Date = new Date(),
  ): boolean {
    const summary = clampText(input.summary, 1200);
    const digest = normalizeDigest(input.digest);
    if (summary.length < 2 || !digest) return false;
    const result = this.db
      .prepare(
        `update memory_episodes
         set summary = ?, summary_kind = 'model', digest_json = ?, updated_at = ?
         where id = ?`,
      )
      .run(summary, JSON.stringify(digest), now.toISOString(), id);
    return Number(result.changes) > 0;
  }

  /** 聊天提示词用：只给 normal 情节，默认 2 条；调用方需显式开关。 */
  episodePromptLines(query: string, limit = 2): string[] {
    return this.searchEpisodes(query, { limit }).map((episode) => this.formatEpisode(episode));
  }

  /** 自动摘要去重：同一批消息（按来源 id）只写一条情节。 */
  hasEpisodeWithSource(ref: string): boolean {
    if (!ref) return false;
    const rows = this.db
      .prepare('select source_refs from memory_episodes order by ended_at desc limit 100')
      .all() as Array<{ source_refs?: string }>;
    return rows.some((row) => episodeRefs(row.source_refs).includes(ref));
  }

  /** 自动摘要去重：窗口有重叠就跳过，避免每 8 条写一张重复情节。 */
  hasEpisodeOverlap(refs: string[]): boolean {
    const wanted = new Set(refs.filter(Boolean));
    if (!wanted.size) return false;
    const rows = this.db
      .prepare('select source_refs from memory_episodes order by ended_at desc limit 20')
      .all() as Array<{ source_refs?: string }>;
    return rows.some((row) =>
      episodeRefs(row.source_refs).some((ref) => wanted.has(ref)),
    );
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

  addCard(input: MemoryDraft): MemoryCard {
    const now = new Date().toISOString();
    const namespace = input.namespace || defaultNamespace(input.layer);
    const sensitivity = input.r18 ? 'sensitive' : input.sensitivity;
    const sharePolicy = effectiveSharePolicy({
      namespace,
      sensitivity,
      sharePolicy: input.sharePolicy,
    });
    // 2026-11-29 起：记忆默认直接加入（用户明确不再逐条确认）。
    // sensitive/private 仍会被检索/注入层过滤，不会因为 active 就进普通上下文。
    const status = input.status === 'candidate' ? 'active' : input.status;
    const card: MemoryCard = {
      ...input,
      ...normalizeSpeakerClaim(input.speaker, input.claim),
      id: `m_${randomUUID()}`,
      namespace,
      module: input.module || defaultModuleFor(namespace),
      room: input.room || 'chat',
      sharePolicy,
      sensitivity,
      status,
      schemaVersion: input.schemaVersion ?? 1,
      text: clampText(input.text, MAX_TEXT),
      context: clampText(input.context, MAX_CONTEXT),
      tags: input.tags.map((tag) => clampText(tag, 20)).filter(Boolean).slice(0, 8),
      sourceRefs: input.sourceRefs.map((ref) => clampText(ref, 80)).filter(Boolean).slice(0, 10),
      // createdAt 记“这段话发生在什么时候”（来源消息/事件时间），排序/提示词里的日期都靠它；
      // 写入时间另存 updatedAt，方便排查“什么时候整理出来的”。
      createdAt: isoTime(input.createdAt) || now,
      timeSource: input.timeSource ?? (isoTime(input.createdAt) ? 'message' : 'write'),
      updatedAt: now,
    };
    this.insert(card);
    return card;
  }

  /** outbox 幂等：同一个事件只应生成一张卡；已有同 origin 的卡就视为已处理。 */
  hasOrigin(origin: string): boolean {
    if (!origin) return false;
    const row = this.db
      .prepare('select 1 as hit from memories where origin = ? limit 1')
      .get(origin);
    return Boolean(row);
  }

  updateCard(
    id: string,
    action: 'approve' | 'reject' | 'archive' | 'delete' | 'edit',
    patch: { text?: string; visibility?: MemoryVisibility; sensitivity?: MemorySensitivity } = {},
  ): MemorySnapshot {
    const card = this.listCards().find((item) => item.id === id);
    if (!card) throw new Error('这条记忆不存在。');
    if (action === 'delete') {
      const file = path.join(this.cardsDir, `${id}.md`);
      try {
        fs.unlinkSync(file);
      } catch (error) {
        // 文件本来就不存在时继续删索引；被占用/无权限时拒绝删除，
        // 否则重启后 rebuildFromFiles 会把这条记忆“复活”。
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw new Error('记忆卡片文件删除失败，索引未删除；请关闭占用它的程序后重试。');
        }
      }
      this.forgetId('card:'+id);
      this.db.prepare('delete from memories where id = ?').run(id);
      this.db.prepare('delete from memory_fts where id = ?').run(id);
      return this.snapshot();
    }
    if (action === 'edit') {
      const text = clampText(patch.text, MAX_TEXT);
      if (text.length < 2) throw new Error('记忆至少要有一句完整的话。');
      card.text = text;
      if (patch.visibility) card.visibility = patch.visibility;
      if (patch.sensitivity) {
        card.sensitivity = patch.sensitivity;
        if (patch.sensitivity !== 'normal') card.sharePolicy = 'private';
      }
    } else if (action === 'approve') {
      card.status = 'active';
    } else if (action === 'reject' || action === 'archive') {
      card.status = 'archived';
    }
    card.updatedAt = new Date().toISOString();
    this.insert(card);
    return this.snapshot();
  }

  search(query: string, limit = 6, namespacePrefix?: string): MemoryCard[] {
    const fts = memoryFtsQuery(query);
    const prefix = namespacePrefix ? `${namespacePrefix.replace(/%$/, '')}%` : null;
    if (!fts) {
      const rows = this.db
        .prepare(
          `select * from memories
           where status='active' and visibility='visible' and sensitivity='normal' and r18=0
             ${prefix ? 'and namespace like ?' : ''}
           order by created_at desc, id desc limit ?`,
        )
        .all(...(prefix ? [prefix, limit] : [limit])) as Array<Record<string, unknown>>;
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
           ${prefix ? 'and m.namespace like ?' : ''}
         order by score limit ?`,
      )
      .all(...(prefix ? [fts, prefix, limit] : [fts, limit])) as Array<Record<string, unknown>>;
    return rows.map((row) => this.rowToCard(row));
  }

  private rowToCard(row: Record<string, unknown>): MemoryCard {
    const layer = layerOf(row.layer);
    const namespace =
      String(row.namespace ?? '') ||
      defaultNamespace(layer);
    const r18 = Boolean(row.r18);
    const sensitivity = r18 ? 'sensitive' : sensitivityOf(row.sensitivity);
    return {
      id: String(row.id),
      namespace,
      module: String(row.module ?? '') || defaultModuleFor(namespace),
      room: String(row.room ?? 'chat'),
      sharePolicy: effectiveSharePolicy({
        namespace,
        sensitivity,
        sharePolicy: sharePolicyOf(row.share_policy),
      }),
      role: row.role ? String(row.role) : undefined,
      origin: row.origin ? String(row.origin) : undefined,
      schemaVersion: Math.max(1, Number(row.schema_version) || 1),
      layer,
      kind: kindOf(row.kind),
      text: String(row.text),
      subject: subjectOf(row.subject),
      ...normalizeSpeakerClaim(row.speaker, row.claim),
      tags: splitList(String(row.tags ?? '')),
      context: String(row.context ?? ''),
      confidence: Number(row.confidence) || 0.6,
      sourceRefs: splitList(String(row.source_refs ?? '')),
      visibility: visibilityOf(row.visibility),
      sensitivity,
      r18,
      status: statusOf(row.status),
      createdAt: String(row.created_at),
      timeSource: timeSourceOf(row.time_source),
      updatedAt: String(row.updated_at),
    };
  }

  /**
   * core 每轮都注入，所以仍要有上限；但必须取“最新”的那批。
   *
   * 旧实现是 `order by created_at asc limit 12`：用户的 core 卡一旦超过 12 条，
   * 之后新写的称呼/边界/承诺就永远进不了提示词（2026-11-17 排查：18 条里只进了最老的 12 条，
   * “AI 给用户起的称呼是测试昵称”“名字定为 助手”这类新事实全被挡在外面）。
   */
  coreCards(): MemoryCard[] {
    const rows = this.db
      .prepare(
        `select * from memories
         where layer='core' and status='active' and visibility='visible'
           and sensitivity='normal' and r18=0
           and namespace = 'global/core'
           and (speaker <> 'ai' or claim = 'commitment')
         order by created_at desc, id desc limit ?`,
      )
      .all(CORE_CARD_LIMIT) as Array<Record<string, unknown>>;
    return rows.map((row) => this.rowToCard(row));
  }

  /**
   * 最近写入、可以进普通提示词的 profile 事实卡（不含 core / 房间卡 / 敏感 / R18）。
   *
   * 用户问“昨晚我们聊了什么”“你还记得吗”这类话时，句子里往往没有可检索的关键词，
   * 只走 FTS 会一条都取不到，于是出现“记忆里有、AI 说不记得”。
   */
  private recentProfileCards(limit = RECENT_MEMORY_LIMIT): MemoryCard[] {
    const rows = this.db
      .prepare(
        `select * from memories
         where status='active' and visibility='visible' and sensitivity='normal' and r18=0
           and layer <> 'core' and namespace like 'global/profile%'
         order by created_at desc, id desc limit ?`,
      )
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((row) => this.rowToCard(row));
  }

  private formatCard(card: MemoryCard): string {
    // 查不到来源消息的旧卡不要假装有日期：标“更早消息”，模型才不会把它当最近发生的事。
    const when = card.timeSource === 'write' ? '更早消息' : card.createdAt.slice(0, 10);
    // 行首不再带 "- "：调用方（persona.ts）统一加；分组标题也走同一套列表。
    return `[${when}] [${card.layer}] ${card.text}`;
  }

  private formatEpisode(episode: MemoryEpisode): string {
    if (episode.summaryKind === 'model') {
      // 模型纪要带双方要点：放宽到 600 字，别把后几条要点截掉。
      const stamp = localShortStamp(episode.startedAt) || '时间未知';
      return `[纪要 ${stamp} | ${episode.room}] ${clampText(episode.summary, 600)}`;
    }
    const start = episode.startedAt.slice(0, 10);
    const end = episode.endedAt.slice(0, 10);
    const range = start && end && start !== end ? `${start}–${end}` : start || end || '时间未知';
    return `[情节 | ${range} | ${episode.room}] ${clampText(
      `${episode.title}：${episode.summary}`,
      220,
    )}`;
  }

  contextPack(input: { module: string; query: string; room?: string }): MemoryContextPack {
    const roomPrefix = `rooms/${input.room ?? input.module}`;
    const globalProfile = this.search(input.query, 3, 'global/profile').map((card) =>
      this.formatCard(card),
    );
    const roomMemory = this.search(input.query, 4, roomPrefix).map((card) => this.formatCard(card));
    // L1 只给最近 3 条 normal 情节；sensitive/private 由 searchEpisodes 默认排除。
    // 目前仅作为 contextPack 的可选字段返回，聊天提示词还没接。
    const episodes = this.searchEpisodes(input.query, { limit: 3 }).map((episode) =>
      this.formatEpisode(episode),
    );
    return {
      globalCore: this.coreCards().map((card) => this.formatCard(card)),
      globalProfile,
      roomMemory,
      episodes,
      crossRoomBrief: this.crossRoomBriefLines(),
      moduleState: this.moduleStateProviders.get(input.module)?.(input.room) ?? '',
      totalBudget: 1200,
    };
  }

  /** 最近 24h 的模块事件简报；promptLines/contextPack 共用，避免重复查库。 */
  private crossRoomBriefLines(): string[] {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const rows = this.db
      .prepare(
        `select kind, count(*) as count from memory_events
         where status='done' and occurred_at >= ?
           and kind in ('focus.completed','task.completed','review.completed')
         group by kind`,
      )
      .all(cutoff) as Array<{ kind: string; count: number }>;
    const labels: Record<string, string> = {
      'focus.completed': '专注',
      'task.completed': '任务',
      'review.completed': '复习',
    };
    return rows.map((row) => `${labels[row.kind] ?? row.kind} ${row.count} 次`);
  }

  /** 模块提供一段紧凑状态，进 contextPack 的 moduleState；不经过卡片。 */
  registerModuleState(module: string, provider: (room?: string) => string): void {
    this.moduleStateProviders.set(module, provider);
  }

  /** 模块状态表与 memory_events 共用连接，才能把“状态 + 事件”放进同一事务。 */
  get connection(): DatabaseSync {
    return this.db;
  }

  transaction<T>(run: () => T): T {
    // 工具执行器已在外层事务中绑定业务变更与回执，失败统一回滚。
    if(this.db.isTransaction) return run();
    this.db.exec('begin immediate');
    try {
      const result = run();
      this.db.exec('commit');
      return result;
    } catch (error) {
      this.db.exec('rollback');
      throw error;
    }
  }

  registerModule(manifest: MemoryModuleManifest): void {
    this.db
      .prepare(
        `insert into memory_modules(id, manifest_json, updated_at) values (?, ?, ?)
         on conflict(id) do update set manifest_json=excluded.manifest_json, updated_at=excluded.updated_at`,
      )
      .run(manifest.id, JSON.stringify(manifest), new Date().toISOString());
  }

  /**
   * 大管家视角：其他房间（rooms/*，不含 chat/demo）的 active 记忆。
   *
   * 不直接把所有卡倒进提示词：先每个房间取最新 2 条保证“每个房间都被看见”，
   * 再用当前句子的 FTS 命中补更早的相关卡，总数封顶。candidate/sensitive/
   * private/r18/archived/hidden 都不进这里。
   */
  householdLines(query: string, limit = 10): string[] {
    const cap = Math.max(1, Math.min(20, Math.round(limit)));
    const rows = this.db
      .prepare(
        `select * from memories
         where status='active' and visibility='visible' and sensitivity='normal' and r18=0
           and namespace like 'rooms/%'
           and namespace not like 'rooms/chat%'
           and namespace not like 'rooms/demo%'
         order by created_at desc, id desc
         limit 120`,
      )
      .all() as Array<Record<string, unknown>>;
    const cards = rows.map((row) => this.rowToCard(row));
    const picked: MemoryCard[] = [];
    const seen = new Set<string>();
    const perRoom = new Map<string, number>();
    const roomOf = (card: MemoryCard): string =>
      card.room || card.namespace.split('/')[1] || '房间';

    // 第一遍：每个房间最多 2 条，保证房间里的事都露个面。
    for (const card of cards) {
      if (picked.length >= cap) break;
      const room = roomOf(card);
      const count = perRoom.get(room) ?? 0;
      if (count >= 2) continue;
      perRoom.set(room, count + 1);
      seen.add(card.id);
      picked.push(card);
    }
    // 第二遍：用剩下的名额装最新卡，避免只有两个房间时只给 4 条。
    for (const card of cards) {
      if (picked.length >= cap) break;
      if (seen.has(card.id)) continue;
      seen.add(card.id);
      picked.push(card);
    }
    // 当前句子指向更早的房间记忆时（“上周专注做了什么”），用 FTS 补进来。
    for (const card of this.search(query, 4, 'rooms/')) {
      if (picked.length >= cap) break;
      if (card.namespace.startsWith('rooms/chat') || card.namespace.startsWith('rooms/demo')) {
        continue;
      }
      if (seen.has(card.id)) continue;
      seen.add(card.id);
      picked.push(card);
    }

    picked.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    return picked.map((card) => {
      const text = card.text.length > 140 ? `${card.text.slice(0, 140)}…` : card.text;
      return `[${roomLabel(roomOf(card))} | ${card.createdAt.slice(0, 10)}] ${text}`;
    });
  }

  /**
   * 聊天提示词用的记忆行，按“谁说的/什么性质”分组：
   * 【我记得你说过】用户的事实/偏好；【我们约定过】承诺；【我记得我说过】他的立场/问答。
   * 他的卡片每轮最多 3 条，只走 FTS/最近，不进 core（承诺除外）。
   */
  promptLines(query: string, settings: LabSettings): string[] {
    if (!settings.memoryEnabled) return [];
    const groups: Record<'user' | 'deal' | 'ai', string[]> = { user: [], deal: [], ai: [] };
    const seen = new Set<string>();
    const push = (card: MemoryCard): void => {
      if (seen.has(card.id)) return;
      seen.add(card.id);
      const line = this.formatCard(card);
      if (card.claim === 'commitment') groups.deal.push(line);
      else if (card.speaker === 'ai') groups.ai.push(line);
      else groups.user.push(line);
    };
    for (const card of this.coreCards()) push(card);
    for (const card of this.search(query, 3, 'global/profile')) push(card);
    for (const card of this.recentProfileCards()) push(card);
    // 他说过的话只走 FTS（global/ai），不进 core、不占“关于用户”的名额。
    // 旧 global/ai 卡没有 speaker（默认 user），保持 D138 的“不注入”，等确认后再重归类。
    for (const card of this.search(query, 8, 'global/ai')
      .filter((item) => item.speaker === 'ai')
      .slice(0, AI_SIDE_CARD_LIMIT)) {
      push(card);
    }
    const lines: string[] = [];
    if (groups.user.length) lines.push('【我记得你说过】', ...groups.user);
    if (groups.deal.length) lines.push('【我们约定过】', ...groups.deal);
    if (groups.ai.length) lines.push('【我记得我说过】', ...groups.ai.slice(0, AI_SIDE_CARD_LIMIT));
    for (const card of this.search(query, 4, 'rooms/chat')) {
      if (seen.has(card.id)) continue;
      seen.add(card.id);
      lines.push(this.formatCard(card));
    }
    lines.push(...this.crossRoomBriefLines());
    return lines;
  }

  enqueueEvent(
    event: Pick<MemoryEvent, 'id' | 'module' | 'kind' | 'namespace' | 'occurredAt' | 'payload'>,
  ): void {
    this.db
      .prepare(
        `insert or ignore into memory_events(
          id, module, kind, namespace, occurred_at, payload_json, status, attempts, created_at
        ) values (?, ?, ?, ?, ?, ?, 'pending', 0, ?)`,
      )
      .run(
        event.id,
        event.module,
        event.kind,
        event.namespace,
        event.occurredAt,
        JSON.stringify(event.payload ?? {}),
        new Date().toISOString(),
      );
  }

  pendingEvents(limit = 10): MemoryEvent[] {
    const rows = this.db
      .prepare(
        `select * from memory_events
         where status in ('pending','failed') and attempts < 3
         order by created_at asc limit ?`,
      )
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((row) => {
      let payload: unknown = {};
      try {
        payload = JSON.parse(String(row.payload_json ?? '{}')) as unknown;
      } catch {
        payload = {};
      }
      return {
        id: String(row.id),
        module: String(row.module),
        kind: String(row.kind),
        namespace: String(row.namespace),
        occurredAt: String(row.occurred_at),
        payload,
        status: row.status as MemoryEvent['status'],
        attempts: Number(row.attempts) || 0,
        lastError: row.last_error ? String(row.last_error) : undefined,
        createdAt: String(row.created_at),
      };
    });
  }

  markEventDone(id: string): void {
    this.db.prepare("update memory_events set status='done' where id = ?").run(id);
  }

  markEventFailed(id: string, error: string): void {
    this.db
      .prepare(
        `update memory_events
         set attempts = attempts + 1,
             status = case when attempts + 1 >= 3 then 'dead' else 'failed' end,
             last_error = ?
         where id = ?`,
      )
      .run(error.slice(0, 300), id);
  }

  pruneEvents(maxAgeDays = 90): void {
    const cutoff = new Date(Date.now() - maxAgeDays * 86400000).toISOString();
    this.db.prepare('delete from memory_events where created_at < ?').run(cutoff);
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

  /** 上次成功整理的时间；老用户升级时用它判断“历史不重算”。 */
  getLastExtractAt(): string {
    return this.getMeta('lastExtractAt');
  }

  /** 已整理到的最后一条消息时间（ISO）；空串 = 还没建立游标。 */
  getExtractCursorAt(): string {
    return this.getMeta('extractCursorAt');
  }

  setExtractCursorAt(value: string): void {
    this.db
      .prepare('insert into memory_meta(key, value) values (?, ?) on conflict(key) do update set value=excluded.value')
      .run('extractCursorAt', value);
  }

  private getMeta(key: string): string {
    const row = this.db.prepare('select value from memory_meta where key = ?').get(key) as
      | { value?: string }
      | undefined;
    return row?.value ?? '';
  }
}

/**
 * 自动整理只看“连着聊的那一段”：从最后一条往前取，遇到超过 maxGapMinutes 的空档就停。
 *
 * 不这样切，一次整理会把 11-06 的消息和 11-10 的消息塞进同一个窗口（真实出现过），
 * 抽出来的卡片既混串、时间也对不上；卡片时间虽然还能靠 sourceRefs 修，内容混串修不了。
 */
export function extractionWindow(
  messages: ChatMessage[],
  max = 12,
  maxGapMinutes = 120,
): ChatMessage[] {
  const usable = (Array.isArray(messages) ? messages : []).filter(
    (message) =>
      message &&
      (message.role === 'user' || message.role === 'assistant') &&
      Boolean(message.content) &&
      !message.proactive &&
      !message.content.startsWith('[错误]') &&
      Number.isFinite(Date.parse(message.createdAt)),
  );
  const picked: ChatMessage[] = [];
  for (let index = usable.length - 1; index >= 0 && picked.length < max; index -= 1) {
    const current = usable[index];
    if (!current) continue;
    const newer = picked[picked.length - 1];
    if (newer) {
      const gapMinutes = (Date.parse(newer.createdAt) - Date.parse(current.createdAt)) / 60000;
      // 越过大空档就停：只整理最后这一段连续对话，宁可少整理，也不把两段对话混成一张卡。
      if (gapMinutes > maxGapMinutes) break;
    }
    picked.push(current);
  }
  return picked.reverse();
}

/** 一段对话结束的判定：超过 2 小时没有新消息。 */
export const EXTRACT_SEGMENT_GAP_MINUTES = 120;
export const EXTRACT_SEGMENT_GAP_MS = EXTRACT_SEGMENT_GAP_MINUTES * 60 * 1000;
/** 一次整理送多少条消息：按段切块，块与块首尾相接，避免中间漏消息。 */
export const EXTRACT_CHUNK_MESSAGES = 12;

export interface ChatExtractionChunk {
  messages: ChatMessage[];
  /** 这一段是否已经安静超过 2 小时（可以整理）。 */
  closed: boolean;
}

function usableChatMessages(messages: ChatMessage[]): ChatMessage[] {
  return (Array.isArray(messages) ? messages : [])
    .filter(
      (message) =>
        message &&
        (message.role === 'user' || message.role === 'assistant') &&
        Boolean(message.content) &&
        !message.proactive &&
        !message.content.startsWith('[错误]') &&
        Number.isFinite(Date.parse(message.createdAt)),
    )
    .slice()
    .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt));
}

/** 按“>120 分钟没说话”把聊天切成若干段；顺序按时间升序。 */
export function splitChatSegments(
  messages: ChatMessage[],
  maxGapMinutes = EXTRACT_SEGMENT_GAP_MINUTES,
): ChatMessage[][] {
  const usable = usableChatMessages(messages);
  const segments: ChatMessage[][] = [];
  let current: ChatMessage[] = [];
  let lastAt = 0;
  for (const message of usable) {
    const at = Date.parse(message.createdAt);
    if (current.length && at - lastAt > maxGapMinutes * 60_000) {
      segments.push(current);
      current = [];
    }
    current.push(message);
    lastAt = at;
  }
  if (current.length) segments.push(current);
  return segments;
}

/**
 * 游标之后、尚未整理的分段；`closed` 为 false 表示这段还在聊，先别动。
 * 游标用“已整理的最后一条消息时间”，保证每次从上次结束处接着整理，不重叠、不跳段。
 */
export function pendingChatSegments(
  messages: ChatMessage[],
  cursorAt: string,
  now: number = Date.now(),
): ChatExtractionChunk[] {
  const since = Date.parse(cursorAt);
  const chunks: ChatExtractionChunk[] = [];
  for (const segment of splitChatSegments(messages)) {
    const pending = Number.isFinite(since)
      ? segment.filter((message) => Date.parse(message.createdAt) > since)
      : segment;
    if (!pending.length) continue;
    const last = pending[pending.length - 1];
    const endedAt = Date.parse(last?.createdAt ?? '');
    chunks.push({
      messages: pending,
      closed: Number.isFinite(endedAt) && now - endedAt >= EXTRACT_SEGMENT_GAP_MS,
    });
  }
  return chunks;
}

export function buildMemoryExtractionPrompt(input: {
  messages: ChatMessage[];
  existing: MemoryCard[];
  settings: LabSettings;
  instruction?: string;
}): string {
  // R18 关闭时不把含性内容的聊天再送进整理调用；已有 sensitive/r18 也不进 prompt。
  const safeMessages = input.settings.r18Enabled
    ? input.messages
    : input.messages.filter((message) => !looksSexual(message.content));
  const messageLines = safeMessages
    .slice(-12)
    .map((message, index) => {
      const id = message.id || `c${index}`;
      return `[id=${id}] ${message.role === 'user' ? '用户' : 'AI'}：${message.content.slice(0, 800)}`;
    })
    .join('\n');
  const safeExisting = input.existing.filter(
    (card) => card.visibility === 'visible' && card.sensitivity === 'normal' && !card.r18,
  );
  const existingLines = safeExisting.length
    ? safeExisting
        .slice(0, 40)
        .map((card) => `- [${card.layer}] ${card.text}`)
        .join('\n')
    : '（空）';

  return [
    '你是“他”的记忆整理器。从下面这段对话里提取“对未来有用”的记忆，存成原子卡片。',
    '只输出 JSON，不要 markdown，不要解释。',
    '',
    '【硬要求】',
    '- 记忆的主体是他（AI）：除了用户的事，他说过的承诺、立场、重要回答也要记；但他的语气/自我评价/能力边界不要存。',
    '- claim 四类：fact=用户的事实/偏好/习惯；commitment=双方约定或承诺；stance=他的立场/边界/建议；exchange=用户提问且答案重要（问答要点）。',
    '- speaker：用户说的=user，他说的=ai，双方一起说定的=both。',
    '- 他的话只在四个信号下生成卡片：用户明确采纳；同一主题被反复追问；他做出承诺或声明边界；用户提问且答案重要。',
    '- 他的话只存要点，不逐字复述超过 20 字；一条记忆一件事；text 是一句完整、可独立理解的话，最多 80 字。',
    '- 只提取对未来有用的事实/偏好/边界/承诺；不提取一次性寒暄、天气、普通任务过程。',
    '- 用户明说 > 推断；推断必须 source="inference"，confidence < 0.8。',
    '- 不存密码、身份证、银行卡、精确住址；不存第三人具体身份/联系方式/住址。',
    '- 关系/称呼/边界变化 → layer="core", kind="relationship" 或 "boundary"；约定/承诺 → layer="core", claim="commitment"。',
    '- 心理咨询/危机/亲密/性内容 → sensitivity="sensitive"；性内容还必须 r18=true，且只在 R18 开启时提取。',
    '- 亲吻、拥抱、腰、呼吸等非露骨亲密不算性内容；R18 关闭时仍可作为 sensitive 提取，但不要写露骨细节。',
    '- 用户说“别记/不要记”时不要提取；用户标“不被看见”的内容不要提取。',
    `- 当前 R18 模式：${input.settings.r18Enabled ? '开启（性内容只标 sensitive+r18，不写具体细节）' : '关闭（完全不提取性内容）'}。`,
    '- 与已有记忆重复的不要输出；最多 5 条；没有就输出空数组。',
    '',
    '【输出 JSON】',
    '{"memories":[{"text":"...","speaker":"user|ai|both","claim":"fact|commitment|stance|exchange","layer":"core|semantic|sensitive","kind":"relationship|preference|fact|habit|boundary|goal","subject":"user|third_party|shared","tags":["..."],"context":"...","confidence":0.9,"source":"user|inference","sourceRefs":["id1"],"sensitivity":"normal|sensitive|private","r18":false,"visibility":"visible"}]}',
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
): MemoryDraft[] {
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
  const messageAt = new Map(
    messages
      .filter((message) => message.id)
      .map((message) => [message.id, isoTime(message.createdAt)] as const),
  );
  // 模型偶尔不给 sourceRefs：退到这段窗口最早一条的时间，至少不是“整理时刻”。
  const windowStart = messages
    .map((message) => isoTime(message.createdAt))
    .filter(Boolean)
    .sort()[0];
  const seen = new Set(existing.map((card) => normalize(card.text)));
  const cards: MemoryDraft[] = [];

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const text = clampText(record.text, 80);
    if (text.length < 2) continue;
    const key = normalize(text);
    if (!key || seen.has(key)) continue;
    // 不只信模型给的 r18：只要文本含露骨性内容，就按性内容处理。
    const sexual = looksSexual(text) || Boolean(record.r18);
    if (sexual && !settings.r18Enabled) continue;
    const r18 = sexual;
    const declared = sensitivityOf(record.sensitivity);
    const sensitivity = r18
      ? 'sensitive'
      : looksIntimate(text) && declared === 'normal'
        ? 'sensitive'
        : declared;
    const sourceRefs = Array.isArray(record.sourceRefs)
      ? record.sourceRefs.map((ref) => String(ref)).filter((ref) => validIds.has(ref)).slice(0, 5)
      : [];
    // 卡片时间取来源消息里最早的一条：同一批整理的 5 张卡不会都盖上“整理时刻”。
    // 没有 sourceRefs 时退回窗口起点，仍然算“这段话发生的时间”，不是写入时间。
    const occurredAt =
      sourceRefs
        .map((ref) => messageAt.get(ref) ?? '')
        .filter(Boolean)
        .sort()[0] ?? windowStart ?? '';
    seen.add(key);
    const confidence = Math.min(1, Math.max(0, Number(record.confidence) || 0.6));
    const layer = layerOf(record.layer);
    const source = record.source === 'inference' ? 'inference' : 'user';
    const { speaker, claim } = normalizeSpeakerClaim(record.speaker, record.claim);
    const needsReview =
      layer === 'core' || sensitivity !== 'normal' || r18 || confidence < 0.8 || source === 'inference';
    cards.push({
      // 他的立场/问答放 global/ai：不带入 core、不占"关于用户"的名额，只按需召回。
      namespace:
        speaker === 'ai' && claim !== 'commitment' ? 'global/ai' : defaultNamespace(layer),
      module: 'chat',
      room: 'chat',
      sharePolicy: sensitivity === 'normal' && !r18 ? 'global' : 'private',
      layer,
      kind: kindOf(record.kind),
      text,
      subject: subjectOf(record.subject),
      speaker,
      claim,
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
      ...(occurredAt ? { createdAt: occurredAt, timeSource: 'message' as const } : {}),
    });
    if (cards.length >= MAX_BATCH) break;
  }
  return cards;
}
