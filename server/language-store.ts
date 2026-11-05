import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type {
  LanguageAddInput,
  LanguageCard,
  LanguageCardState,
  LanguageDeck,
  LanguageDeckId,
  LanguageImportPreview,
  LanguageRating,
  LanguageReviewResult,
  LanguageQueueMode,
  LanguageGroup,
  LanguageSettings,
  LanguageSnapshot,
  LanguageStats,
} from '../src/shared/types.ts';
import type { MemoryStore } from './memory.ts';
import { readJsonFile, writeJsonAtomic } from './json-file.ts';
import { LANGUAGE_DECKS, languageDeck } from './language-decks.ts';
import { scheduleReview, type SrsState } from './language-srs.ts';

export interface LanguageReviewSummary {
  deck: LanguageDeckId;
  deckName: string;
  day: string;
  reviewed: number;
  newWords: number;
  streak: number;
}

interface CardRow {
  id: string;
  language: string;
  deck: string;
  group_no: number;
  lemma: string;
  phonetic: string;
  meaning: string;
  example: string;
  tags: string;
  source: string;
  state: string;
  due_at: string;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  last_review_at: string | null;
  created_at: string;
  updated_at: string;
}

const STATES: LanguageCardState[] = ['new', 'learning', 'review', 'relearning'];
const RATINGS: LanguageRating[] = [1, 2, 3];

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function clean(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function cleanMeaning(value: unknown): string {
  return String(value ?? '')
    .split(/\r?\n|;/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join('；')
    .slice(0, 240);
}

function cleanTags(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.map((tag) => clean(tag, 20)).filter(Boolean))].slice(0, 6)
    : [];
}

function splitImportLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t');
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (char === ',' && !quoted) {
      cells.push(cell);
      cell = '';
      continue;
    }
    cell += char;
  }
  cells.push(cell);
  return cells;
}

interface ParsedImportRow {
  line: number;
  lemma: string;
  meaning: string;
  phonetic: string;
  example: string;
}

/** 解析粘贴/上传的 CSV/TSV：单词, 释义, 音标（可选）, 例句（可选）；跳过表头。 */
function parseImportText(text: string): ParsedImportRow[] {
  const lines = String(text ?? '').split(/\r?\n/);
  if (lines.filter((line) => line.trim()).length > 2000) {
    throw new Error('一次最多导入 2000 行。');
  }
  const rows: ParsedImportRow[] = [];
  let first = true;
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    const cells = splitImportLine(line).map((cell) => cell.trim());
    const lemma = cells[0] ?? '';
    const meaning = cells[1] ?? '';
    if (
      first &&
      /^(lemma|word|单词|词汇)$/i.test(lemma) &&
      /^(meaning|释义|中文)$/i.test(meaning)
    ) {
      first = false;
      continue;
    }
    first = false;
    rows.push({
      line: index + 1,
      lemma: clean(lemma, 60),
      meaning: cleanMeaning(meaning),
      phonetic: clean(cells[2], 60),
      example: clean(cells[3], 240),
    });
  }
  return rows;
}

function startOfTodayIso(now: Date): string {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date.toISOString();
}

function localDateKey(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value.slice(0, 10);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function normalizeLanguageSettings(value: unknown): LanguageSettings {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    language: 'en',
    deck: clean(raw.deck, 60) || 'cet4',
    dailyNew: clampInt(raw.dailyNew, 0, 50, 8),
    dailyReview: clampInt(raw.dailyReview, 0, 200, 30),
    showPhonetic: raw.showPhonetic === undefined ? true : Boolean(raw.showPhonetic),
    configured: Boolean(raw.configured),
  };
}

/** 1 → 第一组，11 → 第十一组。 */
export function languageGroupLabel(number: number): string {
  const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  if (!Number.isFinite(number) || number <= 0) return '未分组';
  if (number < 10) return `第${digits[number]}组`;
  if (number === 10) return '第十组';
  if (number < 20) return `第十${digits[number - 10]}组`;
  if (number < 100) {
    const tens = Math.floor(number / 10);
    const ones = number % 10;
    return `第${digits[tens]}十${ones ? digits[ones] : ''}组`;
  }
  return `第${number}组`;
}

/**
 * 外语首版（英语词汇）：词库 + FSRS 复习。
 * 卡片和复习记录都在 memory.sqlite 里，和记忆/专注/日程共用连接；
 * 设置放 config/language.json（不含敏感内容）。
 */
export class LanguageStore {
  private readonly memory: MemoryStore;
  private readonly configDir: string;
  private readonly onReviewed?: (summary: LanguageReviewSummary) => void;

  constructor(
    memory: MemoryStore,
    configDir: string,
    onReviewed?: (summary: LanguageReviewSummary) => void,
  ) {
    this.memory = memory;
    this.configDir = configDir;
    this.onReviewed = onReviewed;
    this.memory.connection.exec(`
      create table if not exists language_cards(
        id text primary key,
        language text not null default 'en',
        deck text not null default '',
        group_no integer not null default 0,
        lemma text not null,
        phonetic text not null default '',
        meaning text not null,
        example text not null default '',
        tags text not null default '',
        source text not null default 'manual',
        state text not null default 'new',
        due_at text not null,
        stability real not null default 0,
        difficulty real not null default 0,
        reps integer not null default 0,
        lapses integer not null default 0,
        last_review_at text,
        created_at text not null,
        updated_at text not null
      );
      drop index if exists language_cards_lemma;
      create table if not exists language_reviews(
        id text primary key,
        card_id text not null,
        rating integer not null,
        state_before text not null,
        elapsed_days real not null default 0,
        scheduled_days real not null default 0,
        reviewed_at text not null
      );
      create index if not exists language_reviews_time on language_reviews(reviewed_at);
      create index if not exists language_reviews_card on language_reviews(card_id);
      create table if not exists language_decks(
        id text primary key,
        name text not null,
        description text not null default '',
        created_at text not null
      );
    `);
    // 旧库没有 deck 列时必须先补列，再建带 deck 的唯一索引，否则启动直接 SQL 报错。
    this.migrateDeckColumn();
    this.memory.connection.exec(`
      create unique index if not exists language_cards_lemma_deck
        on language_cards(language, deck, lower(lemma));
    `);
    this.migrateGroupColumn();
  }

  /** 旧版没有 deck 列：加上后按 tags 归回词表，迁移前的手动词默认算四级。 */
  private migrateDeckColumn(): void {
    const columns = this.memory.connection
      .prepare('pragma table_info(language_cards)')
      .all() as unknown as Array<{ name: string }>;
    if (columns.some((column) => column.name === 'deck')) return;
    this.memory.connection.exec("alter table language_cards add column deck text not null default ''");
    this.memory.connection.exec(`
      update language_cards
      set deck = case
        when tags like '%ielts%' then 'ielts'
        when tags like '%daily%' then 'daily'
        when tags like '%cet4%' then 'cet4'
        else 'cet4'
      end
      where deck = ''
    `);
  }

  /** 旧版没有 group_no 列：加上列，再把已学过的词按“当时一组”补分组。 */
  private migrateGroupColumn(): void {
    const columns = this.memory.connection
      .prepare('pragma table_info(language_cards)')
      .all() as unknown as Array<{ name: string }>;
    if (!columns.some((column) => column.name === 'group_no')) {
      this.memory.connection.exec(
        'alter table language_cards add column group_no integer not null default 0',
      );
    }
    this.backfillGroups();
  }

  /** 迁移前学过的词没有分组：按首次复习时间、每 dailyNew 个一组补上。 */
  private backfillGroups(): void {
    const rows = this.memory.connection
      .prepare(
        `select c.id, c.deck, coalesce(min(r.reviewed_at), c.last_review_at, c.created_at) as first_at
         from language_cards c
         left join language_reviews r on r.card_id = c.id
         where c.reps > 0 and c.group_no = 0
         group by c.id
         order by first_at asc, c.rowid asc`,
      )
      .all() as unknown as Array<{ id: string; deck: string; first_at: string }>;
    if (!rows.length) return;
    const size = Math.max(1, this.settings().dailyNew || 8);
    const byDeck = new Map<string, string[]>();
    for (const row of rows) {
      const list = byDeck.get(row.deck) ?? [];
      list.push(row.id);
      byDeck.set(row.deck, list);
    }
    const update = this.memory.connection.prepare(
      'update language_cards set group_no = ? where id = ?',
    );
    this.memory.transaction(() => {
      for (const [deck, ids] of byDeck) {
        const maxRow = this.memory.connection
          .prepare('select max(group_no) as number from language_cards where deck = ?')
          .get(deck) as { number?: number } | undefined;
        let number = (Number(maxRow?.number) || 0) + 1;
        for (let index = 0; index < ids.length; index += size) {
          const chunk = ids.slice(index, index + size);
          for (const id of chunk) update.run(number, id);
          number += 1;
        }
      }
    });
  }


  private settingsFile(): string {
    return path.join(this.configDir, 'language.json');
  }

  private customDecks(): Array<{ id: string; name: string; description: string }> {
    return this.memory.connection
      .prepare('select id, name, description from language_decks order by created_at asc')
      .all() as unknown as Array<{ id: string; name: string; description: string }>;
  }

  deckExists(deckId: string): boolean {
    const id = clean(deckId, 60);
    if (!id) return false;
    return Boolean(languageDeck(id)) || this.customDecks().some((deck) => deck.id === id);
  }

  createDeck(input: { name?: unknown; description?: unknown }): LanguageDeck {
    const name = clean(input?.name, 40);
    if (!name) throw new Error('词表名不能为空。');
    const exists = this.decks().some((deck) => deck.name.toLowerCase() === name.toLowerCase());
    if (exists) throw new Error(`已经有叫「${name}」的词表了。`);
    const id = `custom-${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.memory.connection
      .prepare('insert into language_decks(id, name, description, created_at) values (?, ?, ?, ?)')
      .run(id, name, clean(input?.description, 120), now);
    return { id, name, description: clean(input?.description, 120), count: 0, builtin: false };
  }

  settings(): LanguageSettings {
    const next = normalizeLanguageSettings(readJsonFile<unknown>(this.settingsFile(), {}));
    // 词表被删/配置里是旧值时回退到四级，避免整个房间打不开。
    if (!this.deckExists(next.deck)) next.deck = 'cet4';
    return next;
  }

  saveSettings(input: unknown): LanguageSettings {
    const next = normalizeLanguageSettings(input);
    if (!this.deckExists(next.deck)) throw new Error('词表不存在，可能已经被删除了。');
    writeJsonAtomic(this.settingsFile(), next);
    this.seedDeck(next.deck);
    return next;
  }

  private rowToCard(row: CardRow): LanguageCard {
    return {
      id: row.id,
      language: 'en',
      deck: row.deck || 'cet4',
      groupNo: Number(row.group_no) || 0,
      lemma: row.lemma,
      phonetic: row.phonetic ?? '',
      meaning: row.meaning,
      example: row.example ?? '',
      tags: row.tags ? row.tags.split(',').map((tag) => tag.trim()).filter(Boolean) : [],
      source: row.source === 'builtin' || row.source === 'import' ? row.source : 'manual',
      state: STATES.includes(row.state as LanguageCardState)
        ? (row.state as LanguageCardState)
        : 'new',
      dueAt: row.due_at,
      stability: Number(row.stability) || 0,
      difficulty: Number(row.difficulty) || 0,
      reps: Number(row.reps) || 0,
      lapses: Number(row.lapses) || 0,
      lastReviewAt: row.last_review_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private getRow(id: string): CardRow | null {
    const row = this.memory.connection
      .prepare('select * from language_cards where id = ?')
      .get(String(id ?? '')) as unknown as CardRow | undefined;
    return row ?? null;
  }

  get(id: string): LanguageCard | null {
    const row = this.getRow(id);
    return row ? this.rowToCard(row) : null;
  }

  countCards(): number {
    const row = this.memory.connection
      .prepare('select count(*) as count from language_cards')
      .get() as { count?: number };
    return Number(row.count) || 0;
  }

  /** 把内置词表灌进词库；已有同名单词不覆盖（保留复习进度）。 */
  seedDeck(deckId: LanguageDeckId): number {
    const deck = languageDeck(deckId);
    if (!deck) return 0;
    const now = new Date().toISOString();
    const insert = this.memory.connection.prepare(
      `insert or ignore into language_cards(
        id, language, deck, lemma, phonetic, meaning, example, tags, source, state, due_at,
        stability, difficulty, reps, lapses, last_review_at, created_at, updated_at
      ) values (?, 'en', ?, ?, ?, ?, ?, ?, 'builtin', 'new', ?, 0, 0, 0, 0, null, ?, ?)`,
    );
    let added = 0;
    this.memory.transaction(() => {
      for (const word of deck.words) {
        const result = insert.run(
          randomUUID(),
          deck.id,
          word.lemma,
          word.phonetic,
          word.meaning,
          word.example,
          word.tags.join(', '),
          now,
          now,
          now,
        );
        added += Number(result.changes) || 0;
      }
    });
    return added;
  }

  decks(): LanguageDeck[] {
    const countIn = this.memory.connection.prepare(
      'select count(*) as count from language_cards where deck = ?',
    );
    const countOf = (deck: string): number => {
      const row = countIn.get(deck) as { count?: number } | undefined;
      return Number(row?.count) || 0;
    };
    return [
      ...LANGUAGE_DECKS.map((deck) => ({
        id: deck.id,
        name: deck.name,
        description: deck.description,
        // 内置词表可能被继续导入，显示实际卡数（至少是词表本身的数量）。
        count: Math.max(deck.words.length, countOf(deck.id)),
        builtin: true,
      })),
      ...this.customDecks().map((deck) => ({
        id: deck.id,
        name: deck.name,
        description: deck.description,
        count: countOf(deck.id),
        builtin: false,
      })),
    ];
  }

  /** 当前词表的分组列表；组号在发新词时写死，用于“复习往期”。 */
  groups(now = new Date()): LanguageGroup[] {
    const settings = this.settings();
    const rows = this.memory.connection
      .prepare(
        `select group_no as number,
                count(*) as total,
                sum(case when reps > 0 then 1 else 0 end) as learned,
                sum(case when state != 'new' and due_at <= ? then 1 else 0 end) as due
         from language_cards
         where deck = ? and group_no > 0
         group by group_no
         order by group_no asc`,
      )
      .all(now.toISOString(), settings.deck) as unknown as Array<{
      number: number;
      total: number;
      learned: number;
      due: number;
    }>;
    return rows.map((row) => ({
      number: Number(row.number),
      label: languageGroupLabel(Number(row.number)),
      deck: settings.deck,
      total: Number(row.total) || 0,
      learned: Number(row.learned) || 0,
      due: Number(row.due) || 0,
    }));
  }

  private nextGroupNo(deck: LanguageDeckId): number {
    const row = this.memory.connection
      .prepare('select max(group_no) as number from language_cards where deck = ?')
      .get(deck) as { number?: number } | undefined;
    return (Number(row?.number) || 0) + 1;
  }

  /** 把这一批发下来的新词写进同一个组，返回带组号的行。 */
  private assignGroup(deck: LanguageDeckId, rows: CardRow[]): { number: number; rows: CardRow[] } {
    const number = this.nextGroupNo(deck);
    const now = new Date().toISOString();
    const update = this.memory.connection.prepare(
      'update language_cards set group_no = ?, updated_at = ? where id = ?',
    );
    this.memory.transaction(() => {
      for (const row of rows) update.run(number, now, row.id);
    });
    return { number, rows: rows.map((row) => ({ ...row, group_no: number })) };
  }

  /** 复习队列：due 到期复习 + 新词；extra 加练新词；review 按组/随机复习往期。 */
  queue(now = new Date(), mode: LanguageQueueMode = 'due', group?: number): LanguageCard[] {
    const settings = this.settings();
    this.seedDeck(settings.deck);
    const stats = this.stats(now);
    const rows: CardRow[] = [];

    if (mode === 'review') {
      const groupNo = Number(group) || 0;
      if (groupNo > 0) {
        rows.push(
          ...(this.memory.connection
            .prepare(
              'select * from language_cards where deck = ? and group_no = ? order by random()',
            )
            .all(settings.deck, groupNo) as unknown as CardRow[]),
        );
        return rows.map((row) => this.rowToCard(row));
      }
      const limit = Math.max(1, settings.dailyReview || 20);
      rows.push(
        ...(this.memory.connection
          .prepare(
            `select * from language_cards
             where deck = ? and reps > 0
             order by random() limit ?`,
          )
          .all(settings.deck, limit) as unknown as CardRow[]),
      );
      return rows.map((row) => this.rowToCard(row));
    }

    const reviewLimit = Math.max(0, settings.dailyReview - stats.todayReviewed);
    if (reviewLimit > 0) {
      rows.push(
        ...(this.memory.connection
          .prepare(
            `select * from language_cards
             where deck = ? and state != 'new' and due_at <= ?
             order by due_at asc, rowid asc limit ?`,
          )
          .all(settings.deck, now.toISOString(), reviewLimit) as unknown as CardRow[]),
      );
    }

    // 新词：due 模式先续完最近一组没学完的，否则发新的一组；extra 总是发新组。
    const newLimit =
      mode === 'extra'
        ? Math.max(1, settings.dailyNew || 8)
        : Math.max(0, settings.dailyNew - stats.todayNew);
    if (newLimit > 0) {
      let picked: CardRow[] = [];
      if (mode === 'due') {
        const latest = this.memory.connection
          .prepare(
            `select max(group_no) as number from language_cards
             where deck = ? and group_no > 0 and state = 'new'`,
          )
          .get(settings.deck) as { number?: number } | undefined;
        const latestNo = Number(latest?.number) || 0;
        if (latestNo > 0) {
          picked = this.memory.connection
            .prepare(
              `select * from language_cards
               where deck = ? and group_no = ? and state = 'new'
               order by random() limit ?`,
            )
            .all(settings.deck, latestNo, newLimit) as unknown as CardRow[];
        }
      }
      if (!picked.length) {
        const fresh = this.memory.connection
          .prepare(
            `select * from language_cards
             where deck = ? and state = 'new' and group_no = 0
             order by random() limit ?`,
          )
          .all(settings.deck, newLimit) as unknown as CardRow[];
        if (fresh.length) picked = this.assignGroup(settings.deck, fresh).rows;
      }
      rows.push(...picked);
    }
    return rows.map((row) => this.rowToCard(row));
  }

  review(cardId: string, rating: LanguageRating, now = new Date()): LanguageReviewResult {
    if (!RATINGS.includes(rating)) throw new Error('评分只能是 1（忘记）/ 2（模糊）/ 3（正确）。');
    const row = this.getRow(cardId);
    if (!row) throw new Error('没有找到这张词卡，可能已经被删除了。');
    const current: SrsState = {
      state: STATES.includes(row.state as LanguageCardState)
        ? (row.state as LanguageCardState)
        : 'new',
      stability: Number(row.stability) || 0,
      difficulty: Number(row.difficulty) || 0,
      reps: Number(row.reps) || 0,
      lapses: Number(row.lapses) || 0,
      dueAt: row.due_at,
      lastReviewAt: row.last_review_at,
    };
    const result = scheduleReview(current, rating, now);
    this.memory.transaction(() => {
      this.memory.connection
        .prepare(
          `update language_cards
           set state = ?, stability = ?, difficulty = ?, due_at = ?, reps = ?, lapses = ?,
               last_review_at = ?, updated_at = ?
           where id = ?`,
        )
        .run(
          result.state,
          result.stability,
          result.difficulty,
          result.dueAt,
          result.reps,
          result.lapses,
          result.lastReviewAt,
          now.toISOString(),
          row.id,
        );
      this.memory.connection
        .prepare(
          `insert into language_reviews(
            id, card_id, rating, state_before, elapsed_days, scheduled_days, reviewed_at
          ) values (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          randomUUID(),
          row.id,
          rating,
          current.state,
          result.elapsedDays,
          result.scheduledDays,
          now.toISOString(),
        );
    });
    const stats = this.stats(now);
    const settings = this.settings();
    const deckInfo = this.decks().find((deck) => deck.id === settings.deck);
    try {
      this.onReviewed?.({
        deck: settings.deck,
        deckName: deckInfo?.name ?? settings.deck,
        day: localDateKey(now.toISOString()),
        reviewed: stats.todayReviewed,
        newWords: stats.todayNew,
        streak: stats.streakDays,
      });
    } catch {
      // 记忆层失败不影响复习本身。
    }
    return {
      card: this.get(row.id)!,
      stats,
      scheduledDays: result.scheduledDays,
    };
  }

  addWord(input: LanguageAddInput): LanguageCard {
    const lemma = clean(input?.lemma, 60);
    const meaning = cleanMeaning(input?.meaning);
    if (!lemma) throw new Error('单词不能为空。');
    if (!meaning) throw new Error('释义不能为空。');
    const deckId = this.settings().deck;
    const exists = this.memory.connection
      .prepare(
        'select id from language_cards where language = ? and deck = ? and lower(lemma) = lower(?)',
      )
      .get('en', deckId, lemma) as { id?: string } | undefined;
    if (exists?.id) throw new Error(`词库里已经有「${lemma}」了。`);
    const now = new Date().toISOString();
    const id = randomUUID();
    this.memory.connection
      .prepare(
        `insert into language_cards(
          id, language, deck, lemma, phonetic, meaning, example, tags, source, state, due_at,
          stability, difficulty, reps, lapses, last_review_at, created_at, updated_at
        ) values (?, 'en', ?, ?, ?, ?, ?, ?, 'manual', 'new', ?, 0, 0, 0, 0, null, ?, ?)`,
      )
      .run(
        id,
        deckId,
        lemma,
        clean(input?.phonetic, 60),
        meaning,
        clean(input?.example, 240),
        cleanTags(input?.tags).join(', '),
        now,
        now,
        now,
      );
    return this.get(id)!;
  }

  previewImport(text: string, deckId?: string): LanguageImportPreview {
    const target = clean(deckId, 60) || this.settings().deck;
    if (!this.deckExists(target)) throw new Error('词表不存在。');
    const parsed = parseImportText(text);
    const existingRows = this.memory.connection
      .prepare('select lower(lemma) as lemma from language_cards where deck = ?')
      .all(target) as unknown as Array<{ lemma: string }>;
    const existing = new Set(existingRows.map((row) => row.lemma));
    const seen = new Set<string>();
    const rows = parsed.map((row) => {
      if (!row.lemma || !row.meaning) {
        return { ...row, status: 'invalid' as const, reason: '缺单词或释义' };
      }
      const key = row.lemma.toLowerCase();
      if (existing.has(key)) {
        return { ...row, status: 'duplicate' as const, reason: '这个词表里已有' };
      }
      if (seen.has(key)) {
        return { ...row, status: 'duplicate' as const, reason: '本次导入重复' };
      }
      seen.add(key);
      return { ...row, status: 'ok' as const };
    });
    const deck = this.decks().find((item) => item.id === target);
    return {
      deck: target,
      deckName: deck?.name ?? target,
      rows,
      summary: {
        total: rows.length,
        ok: rows.filter((row) => row.status === 'ok').length,
        duplicate: rows.filter((row) => row.status === 'duplicate').length,
        invalid: rows.filter((row) => row.status === 'invalid').length,
      },
    };
  }

  importWords(input: unknown): { added: number; skipped: number } {
    const now = new Date().toISOString();
    let deckId = this.settings().deck;
    let words: unknown[] = [];
    let baseSkipped = 0;
    if (Array.isArray(input)) {
      words = input;
    } else {
      const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
      deckId = clean(raw.deck, 60) || deckId;
      if (!this.deckExists(deckId)) throw new Error('词表不存在。');
      if (typeof raw.text === 'string' && raw.text.trim()) {
        const preview = this.previewImport(raw.text, deckId);
        words = preview.rows
          .filter((row) => row.status === 'ok')
          .map((row) => ({
            lemma: row.lemma,
            meaning: row.meaning,
            phonetic: row.phonetic,
            example: row.example,
          }));
        baseSkipped = preview.summary.duplicate + preview.summary.invalid;
      } else if (Array.isArray(raw.words)) {
        words = raw.words;
      }
    }
    const insert = this.memory.connection.prepare(
      `insert or ignore into language_cards(
        id, language, deck, lemma, phonetic, meaning, example, tags, source, state, due_at,
        stability, difficulty, reps, lapses, last_review_at, created_at, updated_at
      ) values (?, 'en', ?, ?, ?, ?, ?, ?, 'import', 'new', ?, 0, 0, 0, 0, null, ?, ?)`,
    );
    let added = 0;
    let skipped = baseSkipped;
    this.memory.transaction(() => {
      for (const entry of words.slice(0, 2000)) {
        const raw = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
        const lemma = clean(raw.lemma, 60);
        const meaning = cleanMeaning(raw.meaning);
        if (!lemma || !meaning) {
          skipped += 1;
          continue;
        }
        const result = insert.run(
          randomUUID(),
          deckId,
          lemma,
          clean(raw.phonetic, 60),
          meaning,
          clean(raw.example, 240),
          cleanTags(raw.tags).join(', '),
          now,
          now,
          now,
        );
        if (Number(result.changes) > 0) added += 1;
        else skipped += 1;
      }
    });
    return { added, skipped };
  }

  listCards(query = '', deck: LanguageDeckId | 'all' = 'all'): LanguageCard[] {
    const needle = clean(query, 60).toLowerCase();
    const rows = (
      deck === 'all'
        ? this.memory.connection
            .prepare('select * from language_cards order by created_at asc, rowid asc')
            .all()
        : this.memory.connection
            .prepare('select * from language_cards where deck = ? order by created_at asc, rowid asc')
            .all(deck)
    ) as unknown as CardRow[];
    const cards = rows.map((row) => this.rowToCard(row));
    if (!needle) return cards;
    return cards.filter(
      (card) =>
        card.lemma.toLowerCase().includes(needle) || card.meaning.toLowerCase().includes(needle),
    );
  }

  /** 删除词卡；复习历史保留（用于统计），不生成可检索副本。 */
  removeCard(id: string): void {
    const row = this.getRow(id);
    if (!row) throw new Error('没有找到这张词卡，可能已经被删除了。');
    this.memory.connection.prepare('delete from language_cards where id = ?').run(row.id);
  }

  stats(now = new Date()): LanguageStats {
    const todayStart = startOfTodayIso(now);
    const iso = now.toISOString();
    const deck = this.settings().deck;
    const due = this.memory.connection
      .prepare(
        "select count(*) as count from language_cards where deck = ? and state != 'new' and due_at <= ?",
      )
      .get(deck, iso) as { count?: number };
    const fresh = this.memory.connection
      .prepare("select count(*) as count from language_cards where deck = ? and state = 'new'")
      .get(deck) as { count?: number };
    const learned = this.memory.connection
      .prepare('select count(*) as count from language_cards where deck = ? and reps > 0')
      .get(deck) as { count?: number };
    const today = this.memory.connection
      .prepare(
        `select
           sum(case when r.state_before != 'new' then 1 else 0 end) as reviewed,
           sum(case when r.state_before = 'new' then 1 else 0 end) as fresh,
           count(*) as total
         from language_reviews r
         join language_cards c on c.id = r.card_id
         where r.reviewed_at >= ? and c.deck = ?`,
      )
      .get(todayStart, deck) as { reviewed?: number; fresh?: number; total?: number };
    const recent = this.memory.connection
      .prepare(
        `select count(*) as total,
                sum(case when rating >= 2 then 1 else 0 end) as ok
         from language_reviews where reviewed_at >= ?`,
      )
      .get(new Date(now.getTime() - 30 * 86_400_000).toISOString()) as {
      total?: number;
      ok?: number;
    };
    const all = this.memory.connection
      .prepare('select count(*) as total from language_reviews')
      .get() as { total?: number };
    const accuracy = Number(recent.total)
      ? (Number(recent.ok) || 0) / Number(recent.total)
      : 0;

    return {
      dueCount: Number(due.count) || 0,
      newCount: Number(fresh.count) || 0,
      learnedCount: Number(learned.count) || 0,
      todayReviewed: Number(today.reviewed) || 0,
      todayNew: Number(today.fresh) || 0,
      accuracy: Math.round(accuracy * 100) / 100,
      streakDays: this.streak(now),
      totalReviews: Number(all.total) || 0,
    };
  }

  private streak(now: Date): number {
    const rows = this.memory.connection
      .prepare('select reviewed_at from language_reviews order by reviewed_at desc limit 4000')
      .all() as unknown as Array<{ reviewed_at: string }>;
    if (!rows.length) return 0;
    const days = new Set(rows.map((row) => localDateKey(row.reviewed_at)));
    const cursor = new Date(now);
    cursor.setHours(12, 0, 0, 0);
    // 今天还没复习时，连续天数从昨天算，避免早上打开就断签。
    const todayKey = localDateKey(cursor.toISOString());
    if (!days.has(todayKey)) cursor.setDate(cursor.getDate() - 1);
    let count = 0;
    while (days.has(localDateKey(cursor.toISOString()))) {
      count += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return count;
  }

  snapshot(now = new Date()): LanguageSnapshot {
    const settings = this.settings();
    this.seedDeck(settings.deck);
    return {
      settings,
      decks: this.decks(),
      stats: this.stats(now),
      serverNow: now.toISOString(),
    };
  }

  /** 只给聊天提示词用；没配置时不注入，避免把“还没设过”的词库当成进度播报。 */
  summaryLines(now = new Date()): string[] {
    const settings = this.settings();
    if (!settings.configured) return [];
    const stats = this.stats(now);
    if (!stats.learnedCount && !stats.newCount) return ['英语词库还是空的。'];
    const parts: string[] = [];
    parts.push(stats.todayReviewed ? `今天复习了 ${stats.todayReviewed} 个词` : '今天还没复习');
    if (stats.dueCount) parts.push(`还有 ${stats.dueCount} 个到期`);
    if (stats.todayNew) parts.push(`新词 ${stats.todayNew} 个`);
    if (stats.streakDays > 1) parts.push(`连续 ${stats.streakDays} 天`);
    return [`英语：${parts.join('；')}。`];
  }
}
