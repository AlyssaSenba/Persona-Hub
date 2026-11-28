import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type {
  LanguageAddInput,
  LanguageCard,
  LanguageCardState,
  LanguageChatCorrection,
  LanguageDeck,
  LanguageDeckId,
  LanguageErrorItem,
  LanguageId,
  LanguageImportPreview,
  LanguageJaDisplay,
  LanguageListeningAttempt,
  LanguageMaterial,
  IeltsAttempt,
  IeltsReadingAttempt,
  IeltsWritingDraft,
  IeltsWritingReview,
  LanguageOutput,
  LanguageQueueMode,
  LanguagePlan,
  LanguagePlanSegment,
  LanguagePlanSession,
  PlanLanguageCapacity,
  PlanLanguageGroup,
  LanguageRating,
  LanguageReadingExercise,
  LanguageReviewResult,
  LanguageGroup,
  LanguageSettings,
  LanguageSnapshot,
  LanguageStats,
  LanguageToday,
  LanguageUnderstanding,
  LanguageWeekly,
  LanguageWritingFeedback,
} from '../src/shared/types.ts';
import type { MemoryStore } from './memory.ts';
import { readJsonFile, writeJsonAtomic } from './json-file.ts';
import { hainanWeekForDate } from '../src/shared/hainan.ts';
import { LANGUAGE_DECKS, languageDeck } from './language-decks.ts';
import { LANGUAGE_MATERIALS } from './language-materials.ts';
import { pickOutputPrompt } from './language-output.ts';
import { scheduleReview, type SrsState } from './language-srs.ts';
import { ieltsDraftKey } from '../src/shared/ielts.ts';

type PracticeKind =
  | 'reading'
  | 'writing'
  | 'listening'
  | 'ielts-listening'
  | 'ielts-reading'
  | 'ielts-writing'
  | 'ielts-writing-draft';

export interface LanguageReviewSummary {
  deck: LanguageDeckId;
  deckName: string;
  /** 英语 / 日语；记忆汇总卡用它区分语言。 */
  languageName: string;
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
  kana: string;
  romaji: string;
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
const JA_DISPLAYS: LanguageJaDisplay[] = ['kanji', 'kana', 'romaji'];
const CHAT_CORRECTIONS: LanguageChatCorrection[] = ['off', 'recast', 'summary', 'strict'];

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
  kana: string;
  romaji: string;
  phonetic: string;
  example: string;
}

/**
 * 解析粘贴/上传的 CSV/TSV。
 * 英语列：单词, 释义, 音标（可选）, 例句（可选）；
 * 日语列：单词, 释义, 假名（可选）, 罗马音（可选）, 例句（可选）。
 * 自动跳过第一行表头。
 */
function parseImportText(text: string, language: 'en' | 'ja' = 'en'): ParsedImportRow[] {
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
    rows.push(
      language === 'ja'
        ? {
            line: index + 1,
            lemma: clean(lemma, 60),
            meaning: cleanMeaning(meaning),
            kana: clean(cells[2], 60),
            romaji: clean(cells[3], 60),
            phonetic: '',
            example: clean(cells[4], 240),
          }
        : {
            line: index + 1,
            lemma: clean(lemma, 60),
            meaning: cleanMeaning(meaning),
            kana: '',
            romaji: '',
            phonetic: clean(cells[2], 60),
            example: clean(cells[3], 240),
          },
    );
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
    language: raw.language === 'ja' ? 'ja' : 'en',
    deck: clean(raw.deck, 60) || 'cet4',
    dailyNew: clampInt(raw.dailyNew, 0, 50, 10),
    dailyReview: clampInt(raw.dailyReview, 0, 200, 30),
    showPhonetic: raw.showPhonetic === undefined ? true : Boolean(raw.showPhonetic),
    configured: Boolean(raw.configured),
    jaDisplay: JA_DISPLAYS.includes(raw.jaDisplay as LanguageJaDisplay)
      ? (raw.jaDisplay as LanguageJaDisplay)
      : 'kanji',
    chatCorrection: CHAT_CORRECTIONS.includes(raw.chatCorrection as LanguageChatCorrection)
      ? (raw.chatCorrection as LanguageChatCorrection)
      : 'off',
    balanceNew: raw.balanceNew === undefined ? true : Boolean(raw.balanceNew),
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
        kana text not null default '',
        romaji text not null default '',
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
        language text not null default 'en',
        builtin integer not null default 0,
        sort integer not null default 100,
        created_at text not null
      );
      create table if not exists language_practice(
        id text primary key,
        kind text not null,
        payload text not null,
        created_at text not null
      );
      create index if not exists language_practice_kind on language_practice(kind, created_at);
      create table if not exists language_meta(
        key text primary key,
        value text not null
      );
      create table if not exists language_materials(
        id text primary key,
        language text not null,
        level text not null default '',
        kind text not null default 'dialogue',
        title text not null,
        body text not null,
        translation text not null default '',
        audio text not null default '',
        tags text not null default '',
        source text not null default 'builtin',
        sort integer not null default 0,
        created_at text not null
      );
      create table if not exists language_material_logs(
        material_id text not null,
        day text not null,
        understood integer not null default 0,
        read integer not null default 0,
        listened integer not null default 0,
        created_at text not null,
        primary key(material_id, day)
      );
      create table if not exists language_outputs(
        id text primary key,
        language text not null,
        prompt_id text not null,
        prompt_title text not null,
        prompt_text text not null,
        text text not null,
        feedback text,
        created_at text not null
      );
      create index if not exists language_outputs_time on language_outputs(created_at);
    `);
    // 旧库没有 deck 列时必须先补列，再建带 deck 的唯一索引，否则启动直接 SQL 报错。
    this.ensureDeckPlanColumns();
    this.migrateDeckColumn();
    this.migrateCardColumns();
    this.migrateDeckLanguage();
    this.migrateDeckFlags();
    this.seedBuiltinDecks();
    this.seedMaterials();
    this.syncBuiltinMetadata();
    this.memory.connection.exec(`
      create unique index if not exists language_cards_lemma_deck
        on language_cards(language, deck, lower(lemma));
    `);
    this.migrateGroupColumn();
    this.migrateMaterialLogs();
    this.applyDeckPlanDefaults();
    // 复习队列按 deck + state + due_at 取卡：没有这个索引会随词表增长全表扫描。
    // 放在 group_no 迁移之后，旧库补完列才建索引。
    this.memory.connection.exec(`
      create index if not exists language_cards_queue
        on language_cards(deck, state, due_at);
      create index if not exists language_cards_group
        on language_cards(deck, group_no, state);
    `);
  }

  /**
   * 今日计划：词表加 state（在学/暂停/归档）和 weight（新词权重）。
   * 列必须最早补上——后面的迁移（backfillGroups → settings → deckRows）会读这两列。
   */
  private ensureDeckPlanColumns(): void {
    const columns = this.memory.connection
      .prepare('pragma table_info(language_decks)')
      .all() as unknown as Array<{ name: string }>;
    if (!columns.some((column) => column.name === 'state')) {
      this.memory.connection.exec(
        "alter table language_decks add column state text not null default 'active'",
      );
    }
    if (!columns.some((column) => column.name === 'weight')) {
      this.memory.connection.exec(
        'alter table language_decks add column weight integer not null default 1',
      );
    }
  }

  /**
   * 首次升级的默认计划：雅思（权重 3）、日常（1）、日语（1）在学；四级是示例、默认暂停；
   * 海南周词表只从课程页进，默认归档，不参与每日池子。
   */
  private applyDeckPlanDefaults(): void {
    const done = this.memory.connection
      .prepare("select value from language_meta where key = 'deck-plan-defaults'")
      .get() as { value?: string } | undefined;
    if (done?.value === '1') return;
    this.memory.connection.exec(
      "update language_decks set state = 'paused' where id in ('cet4', 'daily')",
    );
    this.memory.connection.exec(
      "update language_decks set state = 'archived' where id like 'hainan-%'",
    );
    this.memory.connection.exec("update language_decks set weight = 3 where id = 'ielts'");
    this.memory.connection
      .prepare("insert or replace into language_meta(key, value) values ('deck-plan-defaults', '1')")
      .run();
  }

  /** 旧版输入库只记 understood；补 read/listened 两列，旧记录视为已读。 */
  private migrateMaterialLogs(): void {
    const columns = this.memory.connection
      .prepare('pragma table_info(language_material_logs)')
      .all() as unknown as Array<{ name: string }>;
    const hasRead = columns.some((column) => column.name === 'read');
    const hasListened = columns.some((column) => column.name === 'listened');
    if (!hasRead) {
      this.memory.connection.exec(
        'alter table language_material_logs add column read integer not null default 0',
      );
    }
    if (!hasListened) {
      this.memory.connection.exec(
        'alter table language_material_logs add column listened integer not null default 0',
      );
    }
    // 迁移前的行只会在用户点过“没懂/大意/全懂”时产生，所以统一补成已读。
    if (!hasRead) {
      this.memory.connection.exec('update language_material_logs set read = 1');
    }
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

  /** 内置输入库：每次启动 upsert 文本，保留已读记录。 */
  private seedMaterials(): void {
    const now = new Date().toISOString();
    const upsert = this.memory.connection.prepare(
      `insert into language_materials(
        id, language, level, kind, title, body, translation, audio, tags, source, sort, created_at
      ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'builtin', ?, ?)
      on conflict(id) do update set
        language = excluded.language,
        level = excluded.level,
        kind = excluded.kind,
        title = excluded.title,
        body = excluded.body,
        translation = excluded.translation,
        audio = excluded.audio,
        tags = excluded.tags,
        sort = excluded.sort
      `,
    );
    this.memory.transaction(() => {
      LANGUAGE_MATERIALS.forEach((material, index) => {
        upsert.run(
          material.id,
          material.language,
          material.level,
          material.kind,
          material.title,
          material.body,
          material.translation,
          '',
          material.tags.join(', '),
          index,
          now,
        );
      });
    });
  }

  /** 旧版自定义词表没有 builtin/sort 列：补上；内置词表由 seedBuiltinDecks 写入。 */
  private migrateDeckFlags(): void {
    const columns = this.memory.connection
      .prepare('pragma table_info(language_decks)')
      .all() as unknown as Array<{ name: string }>;
    const names = new Set(columns.map((column) => column.name));
    if (!names.has('builtin')) {
      this.memory.connection.exec(
        'alter table language_decks add column builtin integer not null default 0',
      );
    }
    if (!names.has('sort')) {
      this.memory.connection.exec(
        'alter table language_decks add column sort integer not null default 100',
      );
    }
  }

  /** 内置词表也写进 language_decks（builtin=1），之后读取只有一条路径。 */
  private seedBuiltinDecks(): void {
    const upsert = this.memory.connection.prepare(
      `insert into language_decks(id, name, description, language, builtin, sort, created_at)
       values (?, ?, ?, ?, 1, ?, ?)
       on conflict(id) do update set
         name = excluded.name,
         description = excluded.description,
         language = excluded.language,
         builtin = 1,
         sort = excluded.sort`,
    );
    const now = new Date().toISOString();
    this.memory.transaction(() => {
      LANGUAGE_DECKS.forEach((deck, index) => {
        upsert.run(deck.id, deck.name, deck.description, deck.language, index, now);
      });
    });
  }

  /** 所有词表（内置 + 自定义）都从 language_decks 读。 */
  private deckRows(): Array<{
    id: string;
    name: string;
    description: string;
    language: string;
    builtin: number;
    sort: number;
    created_at: string;
    state: string;
    weight: number;
  }> {
    return this.memory.connection
      .prepare(
        'select id, name, description, language, builtin, sort, created_at, state, weight from language_decks order by sort asc, created_at asc',
      )
      .all() as unknown as Array<{
      id: string;
      name: string;
      description: string;
      language: string;
      builtin: number;
      sort: number;
      created_at: string;
      state: string;
      weight: number;
    }>;
  }
  private migrateDeckLanguage(): void {
    const columns = this.memory.connection
      .prepare('pragma table_info(language_decks)')
      .all() as unknown as Array<{ name: string }>;
    if (!columns.some((column) => column.name === 'language')) {
      this.memory.connection.exec(
        "alter table language_decks add column language text not null default 'en'",
      );
    }
  }

  /**
   * 内置词表的“展示元数据”跟着版本升级：老库里已经灌过的雅思卡没有音标，
   * 也没有主题标签（新词均衡要用）。只同步 phonetic/kana/romaji/tags/meaning/example，
   * 不动复习状态；2.170 起日语补了中文释义与例句翻译，版本升到 3；
   * 2.172 又修了振假名编号泄漏、主题/词义标签和语法中文，版本升到 4；
   * 2.182 补了 10 条无例句并修“ここ”词义，版本升到 5。
   */
  private syncBuiltinMetadata(): void {
    const version = this.memory.connection
      .prepare("select value from language_meta where key = 'builtin-metadata-version'")
      .get() as { value?: string } | undefined;
    if (version?.value === '5') return;
    const update = this.memory.connection.prepare(
      `update language_cards
       set phonetic = ?, kana = ?, romaji = ?, tags = ?, meaning = ?, example = ?
       where deck = ? and lower(lemma) = lower(?) and source = 'builtin'`,
    );
    this.memory.transaction(() => {
      for (const deck of LANGUAGE_DECKS) {
        for (const word of deck.words) {
          update.run(
            word.phonetic,
            word.kana ?? '',
            word.romaji ?? '',
            word.tags.join(', '),
            word.meaning,
            word.example,
            deck.id,
            word.lemma,
          );
        }
      }
      this.memory.connection
        .prepare(
          `insert into language_meta(key, value) values ('builtin-metadata-version', '5')
           on conflict(key) do update set value = excluded.value`,
        )
        .run();
    });
  }

  /** 旧版只有英语：补上日语假名/罗马音列；已有英语卡这两列为空。 */
  private migrateCardColumns(): void {
    const columns = this.memory.connection
      .prepare('pragma table_info(language_cards)')
      .all() as unknown as Array<{ name: string }>;
    const names = new Set(columns.map((column) => column.name));
    if (!names.has('kana')) {
      this.memory.connection.exec("alter table language_cards add column kana text not null default ''");
    }
    if (!names.has('romaji')) {
      this.memory.connection.exec("alter table language_cards add column romaji text not null default ''");
    }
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
    const size = Math.max(1, this.settings().dailyNew || 10);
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

  deckExists(deckId: string): boolean {
    const id = clean(deckId, 60);
    if (!id) return false;
    return this.deckRows().some((deck) => deck.id === id);
  }

  /** 词表语言由词表本身决定，不是设置里的 language 字段。 */
  deckLanguage(deckId: string): 'en' | 'ja' {
    const row = this.deckRows().find((deck) => deck.id === deckId);
    if (row) return row.language === 'ja' ? 'ja' : 'en';
    return languageDeck(deckId)?.language ?? 'en';
  }

  createDeck(input: { name?: unknown; description?: unknown; language?: unknown }): LanguageDeck {
    const name = clean(input?.name, 40);
    if (!name) throw new Error('词表名不能为空。');
    const exists = this.decks().some((deck) => deck.name.toLowerCase() === name.toLowerCase());
    if (exists) throw new Error(`已经有叫「${name}」的词表了。`);
    const id = `custom-${randomUUID().slice(0, 8)}`;
    const language: 'en' | 'ja' = input?.language === 'ja' ? 'ja' : 'en';
    const now = new Date().toISOString();
    this.memory.connection
      .prepare(
        `insert into language_decks(id, name, description, language, builtin, sort, created_at, state, weight)
         values (?, ?, ?, ?, 0, 100, ?, 'archived', 1)`,
      )
      .run(id, name, clean(input?.description, 120), language, now);
    return {
      id,
      name,
      description: clean(input?.description, 120),
      count: 0,
      builtin: false,
      language,
      kind: 'word',
      state: 'archived',
      weight: 1,
    };
  }

  /** 只允许改自定义词表；内置词表名和卡片由安装包维护。 */
  updateDeck(input: { id?: unknown; name?: unknown; description?: unknown }): LanguageDeck {
    const id = clean(input?.id, 60);
    const row = this.deckRows().find((deck) => deck.id === id);
    if (!row || row.builtin) throw new Error('没有找到这个词表，可能已经被删除了。');
    const name = input?.name === undefined ? row.name : clean(input.name, 40);
    if (!name) throw new Error('词表名不能为空。');
    const duplicate = this.decks().some(
      (deck) => deck.id !== id && deck.name.toLowerCase() === name.toLowerCase(),
    );
    if (duplicate) throw new Error(`已经有叫「${name}」的词表了。`);
    const description =
      input?.description === undefined ? row.description : clean(input.description, 120);
    this.memory.connection
      .prepare('update language_decks set name = ?, description = ? where id = ?')
      .run(name, description, id);
    return {
      id,
      name,
      description,
      count: this.decks().find((deck) => deck.id === id)?.count ?? 0,
      builtin: false,
      language: this.deckLanguage(id),
      kind: 'word',
      state: (this.decks().find((deck) => deck.id === id)?.state ?? 'archived') as LanguageDeck['state'],
      weight: this.decks().find((deck) => deck.id === id)?.weight ?? 1,
    };
  }

  /** 删除自定义词表及其词卡；复习历史保留，统计不清零。 */
  removeDeck(id: string): void {
    const deck = clean(id, 60);
    const row = this.deckRows().find((item) => item.id === deck);
    if (!row || row.builtin) throw new Error('内置词表不能删除，或这个词表已经不存在了。');
    const wasCurrent = this.settings().deck === deck;
    this.memory.transaction(() => {
      this.memory.connection.prepare('delete from language_cards where deck = ?').run(deck);
      this.memory.connection.prepare('delete from language_decks where id = ?').run(deck);
    });
    // 删的是当前词表时把设置落回四级，避免配置文件一直指向不存在的 id。
    if (wasCurrent) this.saveSettings({ ...this.settings(), deck: 'cet4' });
  }

  settings(): LanguageSettings {
    const next = normalizeLanguageSettings(readJsonFile<unknown>(this.settingsFile(), {}));
    // 词表被删/配置里是旧值时回退到四级，避免整个房间打不开。
    if (!this.deckExists(next.deck)) next.deck = 'cet4';
    // 海南周词表只从课程页“词汇”进入；旧版本可能把它存成当前词表，这里回退。
    if (next.deck.startsWith('hainan-')) next.deck = 'cet4';
    next.language = this.deckLanguage(next.deck);
    return next;
  }

  saveSettings(input: unknown): LanguageSettings {
    const next = normalizeLanguageSettings(input);
    if (!this.deckExists(next.deck)) throw new Error('词表不存在，可能已经被删除了。');
    if (next.deck.startsWith('hainan-')) throw new Error('海南词汇请在课程页的“词汇”里复习。');
    next.language = this.deckLanguage(next.deck);
    writeJsonAtomic(this.settingsFile(), next);
    this.seedDeck(next.deck);
    return next;
  }

  private rowToCard(row: CardRow): LanguageCard {
    return {
      id: row.id,
      language: row.language === 'ja' ? 'ja' : 'en',
      deck: row.deck || 'cet4',
      groupNo: Number(row.group_no) || 0,
      lemma: row.lemma,
      kana: row.kana ?? '',
      romaji: row.romaji ?? '',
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
    // 只灌一次：否则用户删掉的词会在下次 queue/plan 时被重新插回来；
    // 内置词表真有新增词时，把 v1 升成 v2 即可补灌（已有词仍 insert or ignore）。
    // 内置词表真有新增词时，把 v1 升成 v2 即可补灌（已有词仍 insert or ignore）。
    // 2.166 起日语从 60 词小样扩到 OpenJLPT N5 674 词，只给日语换 v2，其他词表保持 v1。
    const seedVersion = deck.id === 'ja-n5' ? 'v2' : 'v1';
    const marker = `seeded:${seedVersion}:${deck.id}`;
    const seeded = this.memory.connection
      .prepare('select value from language_meta where key = ?')
      .get(marker);
    if (seeded) return 0;
    const now = new Date().toISOString();
    const insert = this.memory.connection.prepare(
      `insert or ignore into language_cards(
        id, language, deck, lemma, kana, romaji, phonetic, meaning, example, tags, source, state, due_at,
        stability, difficulty, reps, lapses, last_review_at, created_at, updated_at
      ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'builtin', 'new', ?, 0, 0, 0, 0, null, ?, ?)`,
    );
    let added = 0;
    this.memory.transaction(() => {
      for (const word of deck.words) {
        const result = insert.run(
          randomUUID(),
          deck.language,
          deck.id,
          word.lemma,
          word.kana ?? '',
          word.romaji ?? '',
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
    this.memory.connection
      .prepare('insert or replace into language_meta(key, value) values (?, ?)')
      .run(marker, now);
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
    return this.deckRows().map((deck) => {
      const builtin = Boolean(deck.builtin);
      const definition = builtin ? languageDeck(deck.id) : null;
      return {
        id: deck.id,
        name: deck.name,
        description: deck.description,
        language: deck.language === 'ja' ? ('ja' as const) : ('en' as const),
        // 内置词表可能被继续导入，显示实际卡数（至少是词表本身的数量）。
        count: builtin ? Math.max(definition?.words.length ?? 0, countOf(deck.id)) : countOf(deck.id),
        builtin,
        kind: definition?.kind === 'phrase' ? ('phrase' as const) : ('word' as const),
        // 海南周词表只从课程页进入，不出现在词表下拉里。
        hidden: deck.id.startsWith('hainan-'),
        state: (['active', 'paused', 'archived'].includes(deck.state)
          ? deck.state
          : 'active') as LanguageDeck['state'],
        weight: Math.min(5, Math.max(1, Number(deck.weight) || 1)),
      };
    });
  }

  /** 今天（本地日）跨词表的复习/新学数量；计划页的“今天 0/0”用它。 */
  private planToday(now: Date): { reviewed: number; newWords: number } {
    const row = this.memory.connection
      .prepare(
        `select
           sum(case when r.state_before not in ('new', 'learning') then 1 else 0 end) as reviewed,
           sum(case when r.state_before = 'new' then 1 else 0 end) as fresh
         from language_reviews r
         where r.reviewed_at >= ?`,
      )
      .get(startOfTodayIso(now)) as { reviewed?: number; fresh?: number } | undefined;
    return { reviewed: Number(row?.reviewed) || 0, newWords: Number(row?.fresh) || 0 };
  }

  /** 一个词表现在还欠多少：到期复习 + 没学过的卡。 */
  private deckPending(deck: string, now: Date): { due: number; fresh: number } {
    const row = this.memory.connection
      .prepare(
        `select
           sum(case when state != 'new' and due_at <= ? then 1 else 0 end) as due,
           sum(case when state = 'new' then 1 else 0 end) as fresh
         from language_cards where deck = ?`,
      )
      .get(now.toISOString(), deck) as { due?: number; fresh?: number } | undefined;
    return { due: Number(row?.due) || 0, fresh: Number(row?.fresh) || 0 };
  }

  /** 最近一组还没学完的新词；有就只续这一组，不再另开一组。 */
  private openNewGroup(deck: string): { number: number; total: number; fresh: number } | null {
    const latest = this.memory.connection
      .prepare(
        `select max(group_no) as number from language_cards
         where deck = ? and group_no > 0 and state = 'new'`,
      )
      .get(deck) as { number?: number } | undefined;
    const number = Number(latest?.number) || 0;
    if (!number) return null;
    const row = this.memory.connection
      .prepare(
        `select count(*) as total,
                sum(case when state = 'new' then 1 else 0 end) as fresh
         from language_cards where deck = ? and group_no = ?`,
      )
      .get(deck, number) as { total?: number; fresh?: number } | undefined;
    return {
      number,
      total: Number(row?.total) || 0,
      fresh: Number(row?.fresh) || 0,
    };
  }

  /** 今天还能发几个新词：续最近一组没学完的，或从没分组的卡里开新组。 */
  private newWordAvailability(deck: string, now: Date): number {
    const open = this.openNewGroup(deck);
    if (open) return open.fresh;
    return this.deckPending(deck, now).fresh;
  }

  /** 最大余额法：按权重把预算分给各词表，再按“还能学的新词”截断。 */
  private allocateByWeight(
    budget: number,
    items: Array<{ deck: string; weight: number; available: number }>,
  ): Array<{ deck: string; count: number }> {
    const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
    if (budget <= 0 || totalWeight <= 0) return [];
    const shares = items.map((item) => {
      const exact = (budget * item.weight) / totalWeight;
      return { deck: item.deck, count: Math.floor(exact), rest: exact - Math.floor(exact), available: item.available };
    });
    let left = budget - shares.reduce((sum, item) => sum + item.count, 0);
    for (const share of [...shares].sort((a, b) => b.rest - a.rest)) {
      if (left <= 0) break;
      share.count += 1;
      left -= 1;
    }
    return shares
      .map((share) => ({ deck: share.deck, count: Math.min(share.count, share.available) }))
      .filter((share) => share.count > 0);
  }

  /**
   * 今日计划：一个池子、一份预算，但按词表分段。
   * - 复习：在学词表按权重排序，每段把该词表的到期卡连续出完，总上限 dailyReview；
   * - 新词：按权重分配 dailyNew，再按各表剩余新词截断；
   * - 课程：本学期本周的 EAP/ACW 周词表单独一段（上限 6），不占主预算。
   */
  plan(now = new Date()): LanguagePlan {
    const settings = this.settings();
    const decks = this.decks().filter((deck) => !deck.hidden && deck.kind === 'word');
    const active = decks.filter((deck) => deck.state === 'active');
    const today = this.planToday(now);
    const ordered = [...active].sort(
      (a, b) => b.weight - a.weight || a.name.localeCompare(b.name),
    );

    const reviewBudget = Math.max(0, (settings.dailyReview || 0) - today.reviewed);
    const reviewSegments: LanguagePlanSegment[] = [];
    let remaining = reviewBudget;
    for (const deck of ordered) {
      // 内置词表第一次进计划时也要先落卡，否则新词数是 0。
      this.seedDeck(deck.id);
      if (remaining <= 0) continue;
      const due = this.deckPending(deck.id, now).due;
      const take = Math.min(due, remaining);
      if (take <= 0) continue;
      reviewSegments.push({ deck: deck.id, name: deck.name, count: take });
      remaining -= take;
    }

    const newBudget = Math.max(0, (settings.dailyNew || 0) - today.newWords);
    const newSegments: LanguagePlanSegment[] = this.allocateByWeight(
      newBudget,
      ordered.map((deck) => ({
        deck: deck.id,
        weight: deck.weight,
        // 有没学完的组时只能续这一组，不能跳过它另开一组。
        available: this.newWordAvailability(deck.id, now),
      })),
    ).map((item) => ({
      deck: item.deck,
      name: active.find((deck) => deck.id === item.deck)?.name ?? item.deck,
      count: item.count,
    }));

    const week = hainanWeekForDate(now);
    const course: LanguagePlanSegment[] = [];
    for (const id of [`hainan-eap-w${week}`, `hainan-acw-w${week}`]) {
      const deck = this.decks().find((item) => item.id === id);
      if (!deck) continue;
      const due = Math.min(6, this.deckPending(id, now).due);
      if (due > 0) course.push({ deck: id, name: deck.name, count: due });
    }

    const byDeck = (segments: LanguagePlanSegment[]): string =>
      segments.length
        ? `（${segments.map((segment) => `${segment.name} ${segment.count}`).join('、')}）`
        : '';
    const reviewTotal = reviewSegments.reduce((sum, segment) => sum + segment.count, 0);
    const newTotal = newSegments.reduce((sum, segment) => sum + segment.count, 0);
    const activeIds = active.map((deck) => deck.id);
    const learningRow = activeIds.length
      ? (this.memory.connection
          .prepare(
            `select count(*) as count, min(due_at) as next_due
             from language_cards
             where deck in (${activeIds.map(() => '?').join(',')}) and state = 'learning'`,
          )
          .get(...activeIds) as { count?: number; next_due?: string | null } | undefined)
      : undefined;
    const learning = {
      count: Number(learningRow?.count) || 0,
      nextDueAt: learningRow?.next_due ?? null,
    };
    const learningText =
      learning.count > 0
        ? `还有 ${learning.count} 张学习卡${
            learning.nextDueAt
              ? `，最早 ${new Date(learning.nextDueAt).toLocaleTimeString('zh-CN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })} 到期`
              : ''
          }`
        : '';
    const reviewText =
      reviewTotal > 0
        ? `今天到期 ${reviewTotal} 张${byDeck(reviewSegments)}`
        : '今天没有到期的卡';
    const newText =
      newTotal > 0 ? `新词 ${newTotal} 个${byDeck(newSegments)}` : '新词已经学完';
    const narration =
      reviewTotal > 0 || newTotal > 0
        ? `${reviewText}。${newText}。${learningText ? `${learningText}。` : ''}`
        : learningText
          ? `${learningText}，到点后点“复习”继续。`
          : '今天的卡都清完了，想加练就去各技能页。';

    return {
      narration,
      review: { total: reviewTotal, segments: reviewSegments },
      newWords: { total: newTotal, segments: newSegments },
      course,
      learning,
      today: { reviewed: today.reviewed, newWords: today.newWords, accuracy: this.stats(now, active[0]?.id).accuracy, streakDays: this.stats(now, active[0]?.id).streakDays },
      activeDecks: active.map((deck) => deck.id),
      decks: ordered.map((deck) => {
        const pending = this.deckPending(deck.id, now);
        return {
          deck: deck.id,
          name: deck.name,
          due: pending.due,
          new: pending.fresh,
          weight: deck.weight,
        };
      }),
      serverNow: now.toISOString(),
    };
  }

  /**
   * 每日计划用：每个在学词表今天“真实可做”多少。
   * 不是估计值——复习上限取已学卡与每日剩余额度，新词取今天按权重分到的数量。
   */
  planCapacity(now = new Date()): PlanLanguageCapacity[] {
    const settings = this.settings();
    const plan = this.plan(now);
    const decks = this.decks().filter(
      (deck) => !deck.hidden && deck.kind === 'word' && deck.state === 'active',
    );
    if (!decks.length) return [];
    const ids = decks.map((deck) => deck.id);
    const placeholders = ids.map(() => '?').join(',');
    const cardRows = this.memory.connection
      .prepare(
        `select deck,
           sum(case when state in ('review', 'relearning') then 1 else 0 end) as learned,
           sum(case when state in ('review', 'relearning') and due_at <= ? then 1 else 0 end) as due,
           sum(case when state = 'new' then 1 else 0 end) as fresh,
           count(*) as total
         from language_cards where deck in (${placeholders}) group by deck`,
      )
      .all(now.toISOString(), ...ids) as Array<{
      deck: string;
      learned?: number;
      due?: number;
      fresh?: number;
      total?: number;
    }>;
    const todayRows = this.memory.connection
      .prepare(
        `select c.deck,
           sum(case when r.state_before not in ('new', 'learning') then 1 else 0 end) as reviewed,
           sum(case when r.state_before = 'new' then 1 else 0 end) as fresh
         from language_reviews r join language_cards c on c.id = r.card_id
         where r.reviewed_at >= ? and c.deck in (${placeholders})
         group by c.deck`,
      )
      .all(startOfTodayIso(now), ...ids) as Array<{
      deck: string;
      reviewed?: number;
      fresh?: number;
    }>;
    const cardMap = new Map(cardRows.map((row) => [row.deck, row]));
    const todayMap = new Map(todayRows.map((row) => [row.deck, row]));
    const dueMap = new Map(plan.review.segments.map((segment) => [segment.deck, segment.count]));
    const newMap = new Map(plan.newWords.segments.map((segment) => [segment.deck, segment.count]));
    const reviewLeft = Math.max(0, (settings.dailyReview || 0) - plan.today.reviewed);

    // 复习往期按组：只列有已学卡（reps>0）的组；最多 6 组，避免提示词膨胀。
    const groupRows = this.memory.connection
      .prepare(
        `select deck, group_no as number, count(*) as total,
                sum(case when reps > 0 then 1 else 0 end) as learned,
                sum(case when state != 'new' and due_at <= ? then 1 else 0 end) as due
         from language_cards
         where deck in (${placeholders}) and group_no > 0
         group by deck, group_no
         having sum(case when reps > 0 then 1 else 0 end) > 0
         order by deck asc, group_no asc`,
      )
      .all(now.toISOString(), ...ids) as Array<{
      deck: string;
      number: number;
      total?: number;
      learned?: number;
      due?: number;
    }>;
    const groupTodayRows = this.memory.connection
      .prepare(
        `select c.deck, c.group_no as number, count(*) as count
         from language_reviews r join language_cards c on c.id = r.card_id
         where r.reviewed_at >= ? and c.deck in (${placeholders}) and c.group_no > 0
         group by c.deck, c.group_no`,
      )
      .all(startOfTodayIso(now), ...ids) as Array<{
      deck: string;
      number: number;
      count?: number;
    }>;
    const groupTodayMap = new Map(
      groupTodayRows.map((row) => [`${row.deck}:${row.number}`, Number(row.count) || 0]),
    );
    const groupsByDeck = new Map<string, PlanLanguageGroup[]>();
    for (const row of groupRows) {
      const list = groupsByDeck.get(row.deck) ?? [];
      if (list.length >= 6) continue;
      list.push({
        number: Number(row.number),
        label: languageGroupLabel(Number(row.number)),
        total: Math.max(0, Number(row.total) || 0),
        learned: Math.max(0, Number(row.learned) || 0),
        due: Math.max(0, Number(row.due) || 0),
        todayReviewed: groupTodayMap.get(`${row.deck}:${row.number}`) ?? 0,
      });
      groupsByDeck.set(row.deck, list);
    }
    const maxGroupRows = this.memory.connection
      .prepare(
        `select deck, max(group_no) as number from language_cards
         where deck in (${placeholders}) group by deck`,
      )
      .all(...ids) as Array<{ deck: string; number?: number }>;
    const maxGroupMap = new Map(maxGroupRows.map((row) => [row.deck, Number(row.number) || 0]));

    return decks.map((deck) => {
      const cards = cardMap.get(deck.id);
      const today = todayMap.get(deck.id);
      const learned = Math.max(0, Number(cards?.learned) || 0);
      const open = this.openNewGroup(deck.id);
      const allocation = Math.max(0, newMap.get(deck.id) ?? 0);
      const newRoom = open ? Math.min(allocation, open.fresh) : allocation;
      const newGroupNo = open?.number ?? (maxGroupMap.get(deck.id) ?? 0) + 1;
      return {
        deckId: deck.id,
        name: deck.name,
        language: deck.language,
        total: Math.max(0, Number(cards?.total) || 0),
        learned,
        due: Math.max(0, Number(cards?.due) || 0),
        newCount: Math.max(0, Number(cards?.fresh) || 0),
        todayReviewed: Math.max(0, Number(today?.reviewed) || 0),
        todayNew: Math.max(0, Number(today?.fresh) || 0),
        todayDue: Math.max(0, dueMap.get(deck.id) ?? 0),
        todayNewPlanned: allocation,
        // 复习往期可以复习任意已学卡，但总量受今天剩余复习额度限制。
        reviewRoom: Math.min(learned, reviewLeft),
        newRoom,
        newGroupNo,
        newGroupLabel: languageGroupLabel(newGroupNo),
        newGroupTotal: open ? open.total : newRoom,
        newGroupRemaining: open ? open.fresh : newRoom,
        reviewGroups: groupsByDeck.get(deck.id) ?? [],
      };
    });
  }

  /** 今天页“学新词”取卡：先续最近没学完的组，没有才开一组；必须写组号。 */
  private planNewCards(deck: LanguageDeckId, count: number): CardRow[] {
    if (count <= 0) return [];
    const open = this.openNewGroup(deck);
    if (open) {
      return this.memory.connection
        .prepare(
          `select * from language_cards
           where deck = ? and group_no = ? and state = 'new' order by rowid asc limit ?`,
        )
        .all(deck, open.number, count) as unknown as CardRow[];
    }
    const fresh = this.pickFreshCards(deck, count);
    return fresh.length ? this.assignGroup(deck, fresh).rows : [];
  }

  planSession(now: Date, kind: 'review' | 'new' | 'course'): LanguagePlanSession {
    const plan = this.plan(now);
    const segments =
      kind === 'review' ? plan.review.segments : kind === 'new' ? plan.newWords.segments : plan.course;
    const cards: LanguageCard[] = [];
    for (const segment of segments) {
      const rows =
        kind === 'new'
          ? this.planNewCards(segment.deck, segment.count)
          : (this.memory.connection
              .prepare(
                "select * from language_cards where deck = ? and state != 'new' and due_at <= ? order by due_at asc, rowid asc limit ?",
              )
              .all(segment.deck, now.toISOString(), segment.count) as unknown as CardRow[]);
      cards.push(...rows.map((row) => this.rowToCard(row)));
    }
    return { kind, segments, cards, serverNow: now.toISOString() };
  }

  /** 改词表在计划里的状态/权重；内置词表也能调（不动卡片）。 */
  setDeckPlan(input: { id?: unknown; state?: unknown; weight?: unknown }): LanguageSnapshot {
    const id = clean(input?.id, 60);
    const row = this.deckRows().find((deck) => deck.id === id);
    if (!row) throw new Error('没有找到这个词表。');
    const state = ['active', 'paused', 'archived'].includes(String(input?.state))
      ? String(input?.state)
      : row.state;
    const weight = clampInt(input?.weight, 1, 5, Number(row.weight) || 1);
    this.memory.connection
      .prepare('update language_decks set state = ?, weight = ? where id = ?')
      .run(state, weight, id);
    return this.snapshot();
  }

  /** 当前词表的分组列表；组号在发新词时写死，用于“复习往期”。 */
  groups(now = new Date()): LanguageGroup[] {    const settings = this.settings();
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

  private static shuffle<T>(items: T[]): T[] {
    const next = [...items];
    for (let index = next.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1));
      [next[index], next[swap]] = [next[swap], next[index]];
    }
    return next;
  }

  /**
   * 抽一组新词。开启 balanceNew 时：
   * - 词表里有多个标签 → 按第一个标签分桶，轮流取，避免一次全抽到同一类；
   * - 只有一种标签（如雅思/日语）→ 按词长分短/中/长三桶，避免一次全是长难词。
   * 关闭时退回纯随机。
   */
  private pickFreshCards(deck: LanguageDeckId, limit: number): CardRow[] {
    if (limit <= 0) return [];
    const settings = this.settings();
    const rows = this.memory.connection
      .prepare(
        `select * from language_cards
         where deck = ? and state = 'new' and group_no = 0`,
      )
      .all(deck) as unknown as CardRow[];
    if (!settings.balanceNew) {
      return LanguageStore.shuffle(rows).slice(0, limit);
    }
    const firstTag = (row: CardRow): string =>
      String(row.tags ?? '')
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean)[0] ?? '';
    const tags = new Set(rows.map(firstTag).filter(Boolean));
    const keyOf = (row: CardRow): string => {
      if (tags.size > 1) return firstTag(row) || '未分类';
      const length = [...row.lemma].length;
      if (length <= 5) return '短词';
      if (length <= 8) return '中词';
      return '长词';
    };
    const buckets = new Map<string, CardRow[]>();
    for (const row of rows) {
      const key = keyOf(row);
      const bucket = buckets.get(key) ?? [];
      bucket.push(row);
      buckets.set(key, bucket);
    }
    const keys = [...buckets.keys()].sort((a, b) => a.localeCompare(b, 'zh-CN'));
    const shuffled = keys.map((key) => LanguageStore.shuffle(buckets.get(key) ?? []));
    const picked: CardRow[] = [];
    let cursor = 0;
    while (picked.length < limit && shuffled.some((bucket) => bucket.length)) {
      const bucket = shuffled[cursor % shuffled.length];
      const row = bucket.shift();
      if (row) picked.push(row);
      cursor += 1;
    }
    return picked;
  }

  /** 复习队列：due 到期复习 + 新词；extra 加练新词；review 按组/随机复习往期。 */
  queue(
    now = new Date(),
    mode: LanguageQueueMode = 'due',
    group?: number,
    deckOverride?: LanguageDeckId,
  ): LanguageCard[] {
    const settings = this.settings();
    const deck = deckOverride ?? settings.deck;
    this.seedDeck(deck);
    const stats = this.stats(now, deck);
    const rows: CardRow[] = [];

    if (mode === 'weak') {
      const limit = Math.max(1, settings.dailyReview || 20);
      const weak = this.memory.connection
        .prepare(
          `select * from language_cards
           where deck = ? and (
             (reps > 0 and (lapses > 0 or state = 'relearning'))
             or (tags like '%output-error%' and (reps < 3 or lapses > 0 or state = 'relearning'))
           )
           order by case when tags like '%output-error%' then 0 else 1 end,
                    lapses desc, random()
           limit ?`,
        )
        .all(deck, limit) as unknown as CardRow[];
      return weak.map((row) => this.rowToCard(row));
    }

    if (mode === 'learning') {
      const rows = this.memory.connection
        .prepare(
          `select * from language_cards
           where deck = ? and state = 'learning' and due_at <= ?
           order by due_at asc, rowid asc limit 50`,
        )
        .all(deck, now.toISOString()) as unknown as CardRow[];
      return rows.map((row) => this.rowToCard(row));
    }

    if (mode === 'review') {
      const groupNo = Number(group) || 0;
      if (groupNo > 0) {
        rows.push(
          ...(this.memory.connection
            .prepare(
              'select * from language_cards where deck = ? and group_no = ? order by random()',
            )
            .all(deck, groupNo) as unknown as CardRow[]),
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
          .all(deck, limit) as unknown as CardRow[]),
      );
      return rows.map((row) => this.rowToCard(row));
    }

    // 学习步的卡不占每日复习额度：即使 dailyReview=0，10 分钟到了也应该能再看到。
    rows.push(
      ...(this.memory.connection
        .prepare(
          `select * from language_cards
           where deck = ? and state = 'learning' and due_at <= ?
           order by due_at asc, rowid asc limit 50`,
        )
        .all(deck, now.toISOString()) as unknown as CardRow[]),
    );

    const reviewLimit = Math.max(0, settings.dailyReview - stats.todayReviewed);
    if (reviewLimit > 0) {
      rows.push(
        ...(this.memory.connection
          .prepare(
            `select * from language_cards
             where deck = ? and state not in ('new', 'learning') and due_at <= ?
             order by due_at asc, rowid asc limit ?`,
          )
          .all(deck, now.toISOString(), reviewLimit) as unknown as CardRow[]),
      );
    }

    // 新词：due 模式先续完最近一组没学完的，否则发新的一组；extra 总是发新组。
    const newLimit =
      mode === 'extra'
        ? Math.max(1, settings.dailyNew || 10)
        : Math.max(0, settings.dailyNew - stats.todayNew);
    if (newLimit > 0) {
      let picked: CardRow[] = [];
      if (mode === 'due') {
        const latest = this.memory.connection
          .prepare(
            `select max(group_no) as number from language_cards
             where deck = ? and group_no > 0 and state = 'new'`,
          )
          .get(deck) as { number?: number } | undefined;
        const latestNo = Number(latest?.number) || 0;
        if (latestNo > 0) {
          picked = this.memory.connection
            .prepare(
              `select * from language_cards
               where deck = ? and group_no = ? and state = 'new'
               order by random() limit ?`,
            )
            .all(deck, latestNo, newLimit) as unknown as CardRow[];
        }
      }
      if (!picked.length) {
        const fresh = this.pickFreshCards(deck, newLimit);
        if (fresh.length) picked = this.assignGroup(deck, fresh).rows;
      }
      rows.push(...picked);
    }
    return rows.map((row) => this.rowToCard(row));
  }

  review(cardId: string, rating: LanguageRating, now = new Date()): LanguageReviewResult {
    if (!RATINGS.includes(rating)) {
      throw new Error('评分只能是 1（忘记/还不熟）/ 2（模糊）/ 3（正确/记住了）。');
    }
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
    const deck = row.deck || this.settings().deck;
    const stats = this.stats(now, deck);
    const deckInfo = this.decks().find((item) => item.id === deck);
    try {
      this.onReviewed?.({
        deck,
        deckName: deckInfo?.name ?? deck,
        languageName: row.language === 'ja' ? '日语' : '英语',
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
    const settings = this.settings();
    const deckId = settings.deck;
    const language = this.deckLanguage(deckId);
    const exists = this.memory.connection
      .prepare(
        'select id from language_cards where language = ? and deck = ? and lower(lemma) = lower(?)',
      )
      .get(language, deckId, lemma) as { id?: string } | undefined;
    if (exists?.id) throw new Error(`词库里已经有「${lemma}」了。`);
    const now = new Date().toISOString();
    const id = randomUUID();
    this.memory.connection
      .prepare(
        `insert into language_cards(
          id, language, deck, lemma, kana, romaji, phonetic, meaning, example, tags, source, state, due_at,
          stability, difficulty, reps, lapses, last_review_at, created_at, updated_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', 'new', ?, 0, 0, 0, 0, null, ?, ?)`,
      )
      .run(
        id,
        language,
        deckId,
        lemma,
        clean(input?.kana, 60),
        clean(input?.romaji, 60),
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
    const parsed = parseImportText(text, this.deckLanguage(target));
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
            kana: row.kana,
            romaji: row.romaji,
            phonetic: row.phonetic,
            example: row.example,
          }));
        baseSkipped = preview.summary.duplicate + preview.summary.invalid;
      } else if (Array.isArray(raw.words)) {
        words = raw.words;
      }
    }
    const language = this.deckLanguage(deckId);
    const insert = this.memory.connection.prepare(
      `insert or ignore into language_cards(
        id, language, deck, lemma, kana, romaji, phonetic, meaning, example, tags, source, state, due_at,
        stability, difficulty, reps, lapses, last_review_at, created_at, updated_at
      ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'import', 'new', ?, 0, 0, 0, 0, null, ?, ?)`,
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
          language,
          deckId,
          lemma,
          clean(raw.kana, 60),
          clean(raw.romaji, 60),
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

  private savePractice(
    kind: PracticeKind,
    payload: { id: string; createdAt: string },
  ): void {
    this.memory.connection
      .prepare(
        `insert into language_practice(id, kind, payload, created_at) values (?, ?, ?, ?)
         on conflict(id) do update set payload = excluded.payload, created_at = excluded.created_at`,
      )
      .run(payload.id, kind, JSON.stringify(payload), payload.createdAt);
  }

  private getPractice<T>(kind: PracticeKind, id: string): T | null {
    const row = this.memory.connection
      .prepare('select payload from language_practice where id = ? and kind = ?')
      .get(String(id ?? ''), kind) as { payload?: string } | undefined;
    if (!row?.payload) return null;
    try {
      return JSON.parse(row.payload) as T;
    } catch {
      return null;
    }
  }

  saveReading(exercise: LanguageReadingExercise): void {
    this.savePractice('reading', exercise);
    // 阅读题只用于判分回看，留最近 30 篇就够；不无限占 SQLite。
    this.memory.connection
      .prepare(
        `delete from language_practice
         where kind = 'reading' and id not in (
           select id from language_practice where kind = 'reading' order by created_at desc limit 30
         )`,
      )
      .run();
  }

  getReading(id: string): LanguageReadingExercise | null {
    return this.getPractice<LanguageReadingExercise>('reading', id);
  }

  saveWriting(feedback: LanguageWritingFeedback): void {
    this.savePractice('writing', feedback);
    // 只留最近 30 篇，避免无限增长；正文本来就由用户输入，控制体积。
    this.memory.connection
      .prepare(
        `delete from language_practice
         where kind = 'writing' and id not in (
           select id from language_practice where kind = 'writing' order by created_at desc limit 30
         )`,
      )
      .run();
  }

  listWritings(limit = 5): LanguageWritingFeedback[] {
    const rows = this.memory.connection
      .prepare(
        `select payload from language_practice
         where kind = 'writing' order by created_at desc limit ?`,
      )
      .all(Math.max(1, Math.min(20, Math.round(limit)))) as unknown as Array<{ payload: string }>;
    return rows
      .map((row) => {
        try {
          return JSON.parse(row.payload) as LanguageWritingFeedback;
        } catch {
          return null;
        }
      })
      .filter((item): item is LanguageWritingFeedback => Boolean(item));
  }

  /** 真题 Task 2 草稿：按 book/test/task 覆盖保存；空文本等于删除。 */
  saveIeltsDraft(draft: IeltsWritingDraft): IeltsWritingDraft | null {
    const key = ieltsDraftKey(draft.book, draft.test, draft.task);
    if (!draft.text.trim()) {
      this.memory.connection
        .prepare("delete from language_practice where id = ? and kind = 'ielts-writing-draft'")
        .run(key);
      return null;
    }
    const updatedAt = new Date().toISOString();
    const next: IeltsWritingDraft = {
      key,
      book: draft.book,
      test: draft.test,
      task: draft.task,
      text: draft.text,
      updatedAt,
    };
    this.savePractice('ielts-writing-draft', {
      ...next,
      id: key,
      createdAt: updatedAt,
    });
    return next;
  }

  listIeltsDrafts(): IeltsWritingDraft[] {
    const rows = this.memory.connection
      .prepare(
        `select payload from language_practice
         where kind = 'ielts-writing-draft' order by created_at desc limit 48`,
      )
      .all() as unknown as Array<{ payload: string }>;
    return rows
      .map((row) => {
        try {
          return JSON.parse(row.payload) as IeltsWritingDraft;
        } catch {
          return null;
        }
      })
      .filter((item): item is IeltsWritingDraft => Boolean(item));
  }

  saveIeltsWriting(review: IeltsWritingReview): void {
    this.savePractice('ielts-writing', review);
    this.memory.connection
      .prepare(
        `delete from language_practice
         where kind = 'ielts-writing' and id not in (
           select id from language_practice where kind = 'ielts-writing' order by created_at desc limit 100
         )`,
      )
      .run();
  }

  listIeltsWritings(limit = 20): IeltsWritingReview[] {
    const rows = this.memory.connection
      .prepare(
        `select payload from language_practice
         where kind = 'ielts-writing' order by created_at desc limit ?`,
      )
      .all(Math.max(1, Math.min(50, Math.round(limit)))) as unknown as Array<{ payload: string }>;
    return rows
      .map((row) => {
        try {
          return JSON.parse(row.payload) as IeltsWritingReview;
        } catch {
          return null;
        }
      })
      .filter((item): item is IeltsWritingReview => Boolean(item));
  }

  saveListeningAttempt(attempt: LanguageListeningAttempt): void {
    this.savePractice('listening', attempt);
    // 练习记录只用于趋势回看，留最近 50 次。
    this.memory.connection
      .prepare(
        `delete from language_practice
         where kind = 'listening' and id not in (
           select id from language_practice where kind = 'listening' order by created_at desc limit 50
         )`,
      )
      .run();
  }

  listListeningAttempts(limit = 10): LanguageListeningAttempt[] {
    const rows = this.memory.connection
      .prepare(
        `select payload from language_practice
         where kind = 'listening' order by created_at desc limit ?`,
      )
      .all(Math.max(1, Math.min(50, Math.round(limit)))) as unknown as Array<{ payload: string }>;
    return rows
      .map((row) => {
        try {
          return JSON.parse(row.payload) as LanguageListeningAttempt;
        } catch {
          return null;
        }
      })
      .filter((item): item is LanguageListeningAttempt => Boolean(item));
  }

  saveIeltsAttempt(attempt: IeltsAttempt): void {
    this.savePractice('ielts-listening', attempt);
    this.memory.connection
      .prepare(
        `delete from language_practice
         where kind = 'ielts-listening' and id not in (
           select id from language_practice where kind = 'ielts-listening' order by created_at desc limit 100
         )`,
      )
      .run();
  }

  listIeltsAttempts(limit = 20): IeltsAttempt[] {
    const rows = this.memory.connection
      .prepare(
        `select payload from language_practice
         where kind = 'ielts-listening' order by created_at desc limit ?`,
      )
      .all(Math.max(1, Math.min(100, Math.round(limit)))) as unknown as Array<{ payload: string }>;
    return rows
      .map((row) => {
        try {
          return JSON.parse(row.payload) as IeltsAttempt;
        } catch {
          return null;
        }
      })
      .filter((item): item is IeltsAttempt => Boolean(item));
  }

  saveIeltsReadingAttempt(attempt: IeltsReadingAttempt): void {
    this.savePractice('ielts-reading', attempt);
    this.memory.connection
      .prepare(
        `delete from language_practice
         where kind = 'ielts-reading' and id not in (
           select id from language_practice where kind = 'ielts-reading' order by created_at desc limit 100
         )`,
      )
      .run();
  }

  listIeltsReadingAttempts(limit = 20): IeltsReadingAttempt[] {
    const rows = this.memory.connection
      .prepare(
        `select payload from language_practice
         where kind = 'ielts-reading' order by created_at desc limit ?`,
      )
      .all(Math.max(1, Math.min(100, Math.round(limit)))) as unknown as Array<{ payload: string }>;
    return rows
      .map((row) => {
        try {
          return JSON.parse(row.payload) as IeltsReadingAttempt;
        } catch {
          return null;
        }
      })
      .filter((item): item is IeltsReadingAttempt => Boolean(item));
  }

  private rowToMaterial(row: Record<string, unknown>): LanguageMaterial {
    const read = Boolean(row.read);
    const understood = row.understood;
    return {
      id: String(row.id ?? ''),
      language: row.language === 'ja' ? 'ja' : 'en',
      level: String(row.level ?? ''),
      kind: row.kind === 'passage' ? 'passage' : 'dialogue',
      title: String(row.title ?? ''),
      body: String(row.body ?? ''),
      translation: String(row.translation ?? ''),
      audio: String(row.audio ?? ''),
      tags: String(row.tags ?? '')
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
      source: row.source === 'import' ? 'import' : 'builtin',
      understood:
        !read || understood === null || understood === undefined
          ? null
          : [0, 1, 2].includes(Number(understood))
            ? (Number(understood) as LanguageUnderstanding)
            : null,
      read,
      listened: Boolean(row.listened),
      createdAt: String(row.created_at ?? ''),
    };
  }

  materials(language: LanguageId, now = new Date()): LanguageMaterial[] {
    const day = localDateKey(now.toISOString());
    const rows = this.memory.connection
      .prepare(
        `select m.*, l.understood as understood, l.read as read, l.listened as listened
         from language_materials m
         left join language_material_logs l
           on l.material_id = m.id and l.day = ?
         where m.language = ?
         order by m.sort asc, m.created_at asc`,
      )
      .all(day, language) as unknown as Array<Record<string, unknown>>;
    return rows.map((row) => this.rowToMaterial(row));
  }

  material(id: string, now = new Date()): LanguageMaterial | null {
    return this.materials('en', now).concat(this.materials('ja', now)).find((item) => item.id === id) ?? null;
  }

  markMaterial(id: string, understood: LanguageUnderstanding, now = new Date()): LanguageMaterial {
    const material = this.material(id, now);
    if (!material) throw new Error('没有找到这段材料。');
    if (![0, 1, 2].includes(Number(understood))) throw new Error('理解程度只能是 0/1/2。');
    const day = localDateKey(now.toISOString());
    this.memory.connection
      .prepare(
        `insert into language_material_logs(material_id, day, understood, read, listened, created_at)
         values (?, ?, ?, 1, 0, ?)
         on conflict(material_id, day) do update set understood = excluded.understood, read = 1`,
      )
      .run(material.id, day, Number(understood), now.toISOString());
    return this.material(material.id, now)!;
  }

  /** 只记“今天听过”，不改变已读/理解程度。 */
  markListened(id: string, now = new Date()): LanguageMaterial {
    const material = this.material(id, now);
    if (!material) throw new Error('没有找到这段材料。');
    const day = localDateKey(now.toISOString());
    this.memory.connection
      .prepare(
        `insert into language_material_logs(material_id, day, understood, read, listened, created_at)
         values (?, ?, 0, 0, 1, ?)
         on conflict(material_id, day) do update set listened = 1`,
      )
      .run(material.id, day, now.toISOString());
    return this.material(material.id, now)!;
  }

  saveOutput(output: LanguageOutput): void {
    this.memory.connection
      .prepare(
        `insert into language_outputs(
          id, language, prompt_id, prompt_title, prompt_text, text, feedback, created_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        output.id,
        output.language,
        output.prompt.id,
        output.prompt.title,
        output.prompt.prompt,
        output.text,
        output.feedback ? JSON.stringify(output.feedback) : null,
        output.createdAt,
      );
    // 每个语言只留最近 50 篇，避免作文无限占空间。
    this.memory.connection
      .prepare(
        `delete from language_outputs
         where language = ? and id not in (
           select id from language_outputs where language = ? order by created_at desc limit 50
         )`,
      )
      .run(output.language, output.language);
  }

  listOutputs(language: LanguageId, limit = 5): LanguageOutput[] {
    const rows = this.memory.connection
      .prepare(
        `select * from language_outputs
         where language = ? order by created_at desc limit ?`,
      )
      .all(language, Math.max(1, Math.min(50, Math.round(limit)))) as unknown as Array<{
      id: string;
      language: string;
      prompt_id: string;
      prompt_title: string;
      prompt_text: string;
      text: string;
      feedback: string | null;
      created_at: string;
    }>;
    return rows.map((row) => {
      let feedback: LanguageOutput['feedback'] = null;
      if (row.feedback) {
        try {
          feedback = JSON.parse(row.feedback) as LanguageOutput['feedback'];
        } catch {
          feedback = null;
        }
      }
      return {
        id: row.id,
        language: row.language === 'ja' ? 'ja' : 'en',
        prompt: {
          id: row.prompt_id,
          language: row.language === 'ja' ? 'ja' : 'en',
          title: row.prompt_title,
          prompt: row.prompt_text,
          tips: [],
          minWords: 0,
        },
        text: row.text,
        feedback,
        createdAt: row.created_at,
      };
    });
  }

  /** 把输出批改里的一条 fix 收进错误本：写成一张“原句 → 改法”的卡。 */
  addError(input: { original: string; suggestion: string; reason?: string }): {
    card: LanguageCard;
    existed: boolean;
  } {
    const settings = this.settings();
    const deck = settings.deck;
    const language = this.deckLanguage(deck);
    const original = clean(input?.original, 240);
    const suggestion = clean(input?.suggestion, 240);
    const reason = clean(input?.reason, 160);
    if (!original || !suggestion) throw new Error('原句和改法都要有。');
    const existing = this.memory.connection
      .prepare(
        'select id from language_cards where language = ? and deck = ? and lower(lemma) = lower(?)',
      )
      .get(language, deck, original) as { id?: string } | undefined;
    if (existing?.id) return { card: this.get(existing.id)!, existed: true };
    const now = new Date().toISOString();
    const id = randomUUID();
    this.memory.connection
      .prepare(
        `insert into language_cards(
          id, language, deck, lemma, kana, romaji, phonetic, meaning, example, tags, source, state, due_at,
          stability, difficulty, reps, lapses, last_review_at, created_at, updated_at
        ) values (?, ?, ?, ?, '', '', '', ?, '', ?, 'manual', 'new', ?, 0, 0, 0, 0, null, ?, ?)`,
      )
      .run(
        id,
        language,
        deck,
        original,
        `改：${suggestion}${reason ? `（${reason}）` : ''}`.slice(0, 240),
        `output-error, ${language}`,
        now,
        now,
        now,
      );
    return { card: this.get(id)!, existed: false };
  }

  errors(): LanguageErrorItem[] {
    const deck = this.settings().deck;
    const rows = this.memory.connection
      .prepare(
        `select * from language_cards
         where deck = ? and (
           tags like '%output-error%'
           or (reps > 0 and (lapses > 0 or state = 'relearning'))
         )
         order by case when tags like '%output-error%' then 0 else 1 end,
                  created_at desc
         limit 80`,
      )
      .all(deck) as unknown as CardRow[];
    return rows.map((row) => ({
      kind: row.tags.includes('output-error') ? 'output' : 'weak',
      card: this.rowToCard(row),
    }));
  }

  weekly(language: LanguageId, now = new Date()): LanguageWeekly {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    const reviews = this.memory.connection
      .prepare(
        `select
                sum(case when r.state_before not in ('new', 'learning') then 1 else 0 end) as total,
                sum(case when r.state_before not in ('new', 'learning') and r.rating >= 2 then 1 else 0 end) as ok,
                sum(case when r.state_before = 'new' then 1 else 0 end) as fresh
         from language_reviews r
         join language_cards c on c.id = r.card_id
         where c.language = ? and r.reviewed_at >= ?`,
      )
      .get(language, start.toISOString()) as {
      total?: number;
      ok?: number;
      fresh?: number;
    };
    const inputs = this.memory.connection
      .prepare(
        `select count(*) as total,
                sum(case when l.read = 1 then 1 else 0 end) as read_total,
                sum(case when l.listened = 1 then 1 else 0 end) as listen_total
         from language_material_logs l
         join language_materials m on m.id = l.material_id
         where m.language = ? and l.day >= ?`,
      )
      .get(language, localDateKey(start.toISOString())) as {
      total?: number;
      read_total?: number;
      listen_total?: number;
    };
    const reviewDays = this.memory.connection
      .prepare(
        `select r.reviewed_at from language_reviews r
         join language_cards c on c.id = r.card_id
         where c.language = ? and r.reviewed_at >= ?
           and r.state_before not in ('new', 'learning')`,
      )
      .all(language, start.toISOString()) as unknown as Array<{ reviewed_at: string }>;
    const countByDay = new Map<string, number>();
    for (const row of reviewDays) {
      const day = localDateKey(row.reviewed_at);
      countByDay.set(day, (countByDay.get(day) ?? 0) + 1);
    }
    const days: Array<{ day: string; reviews: number }> = [];
    const cursor = new Date(start);
    for (let i = 0; i < 7; i += 1) {
      const day = localDateKey(cursor.toISOString());
      days.push({ day, reviews: countByDay.get(day) ?? 0 });
      cursor.setDate(cursor.getDate() + 1);
    }
    const outputRows = this.memory.connection
      .prepare(
        `select feedback from language_outputs
         where language = ? and created_at >= ?`,
      )
      .all(language, start.toISOString()) as unknown as Array<{ feedback: string | null }>;
    let fixes = 0;
    const errorCounts = new Map<string, number>();
    for (const row of outputRows) {
      if (!row.feedback) continue;
      try {
        const parsed = JSON.parse(row.feedback) as LanguageOutput['feedback'];
        for (const fix of parsed?.fixes ?? []) {
          fixes += 1;
          const label = clean(fix.reason || fix.original, 80);
          if (label) errorCounts.set(label, (errorCounts.get(label) ?? 0) + 1);
        }
      } catch {
        // 坏 JSON 不计入修改数。
      }
    }
    const topErrors = [...errorCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([label, count]) => ({ label, count }));
    const total = Number(reviews.total) || 0;
    const ok = Number(reviews.ok) || 0;
    return {
      language,
      weekStart: localDateKey(start.toISOString()),
      weekEnd: localDateKey(now.toISOString()),
      days,
      reviewed: total,
      newWords: Number(reviews.fresh) || 0,
      accuracy: total ? Math.round((ok / total) * 100) / 100 : 0,
      inputs: Number(inputs.total) || 0,
      readInputs: Number(inputs.read_total) || 0,
      listenInputs: Number(inputs.listen_total) || 0,
      outputs: outputRows.length,
      fixes,
      weakCount: this.weakCount(this.settings().deck),
      topErrors,
      serverNow: now.toISOString(),
    };
  }

  private weakCount(deck: LanguageDeckId): number {
    const row = this.memory.connection
      .prepare(
        `select count(*) as count from language_cards
         where deck = ? and (
           (reps > 0 and (lapses > 0 or state = 'relearning'))
           or (tags like '%output-error%' and (reps < 3 or lapses > 0 or state = 'relearning'))
         )`,
      )
      .get(deck) as { count?: number };
    return Number(row.count) || 0;
  }

  today(now = new Date()): LanguageToday {
    const settings = this.settings();
    this.seedDeck(settings.deck);
    const stats = this.stats(now);
    const language = settings.language;
    const materials = this.materials(language, now);
    // 当天固定一篇（按日期轮换），标记后仍是这一篇，第二天才换。
    const dayIndex = Math.floor(
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000,
    );
    const material =
      materials.length > 0 ? materials[dayIndex % materials.length] ?? materials[0] : null;
    const outputPrompt = pickOutputPrompt(language, 0, now);
    const todayStart = startOfTodayIso(now);
    const output = this.memory.connection
      .prepare('select 1 as found from language_outputs where language = ? and created_at >= ? limit 1')
      .get(language, todayStart) as { found?: number } | undefined;
    return {
      language,
      dueCount: stats.dueCount,
      newCount: stats.newCount,
      weakCount: this.weakCount(settings.deck),
      reviewedToday: stats.todayReviewed,
      learnedToday: stats.todayNew,
      material,
      materialDone: Boolean(material?.read || material?.listened),
      outputPrompt,
      outputDone: Boolean(output?.found),
      serverNow: now.toISOString(),
    };
  }

  stats(now = new Date(), deckOverride?: LanguageDeckId): LanguageStats {
    const todayStart = startOfTodayIso(now);
    const iso = now.toISOString();
    const deck = deckOverride ?? this.settings().deck;
    const due = this.memory.connection
      .prepare(
        "select count(*) as count from language_cards where deck = ? and state != 'new' and due_at <= ?",
      )
      .get(deck, iso) as { count?: number };
    const fresh = this.memory.connection
      .prepare("select count(*) as count from language_cards where deck = ? and state = 'new'")
      .get(deck) as { count?: number };
    // “已学”只算毕业后的卡；learning 还在学习步里，不提前算已学。
    const learned = this.memory.connection
      .prepare(
        "select count(*) as count from language_cards where deck = ? and state in ('review', 'relearning')",
      )
      .get(deck) as { count?: number };
    const today = this.memory.connection
      .prepare(
        `select
           sum(case when r.state_before not in ('new', 'learning') then 1 else 0 end) as reviewed,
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
         from language_reviews
         where reviewed_at >= ? and state_before not in ('new', 'learning')`,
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
    const name = settings.language === 'ja' ? '日语' : '英语';
    if (!stats.learnedCount && !stats.newCount) return [`${name}词库还是空的。`];
    const parts: string[] = [];
    parts.push(stats.todayReviewed ? `今天复习了 ${stats.todayReviewed} 个词` : '今天还没复习');
    if (stats.dueCount) parts.push(`还有 ${stats.dueCount} 个到期`);
    if (stats.todayNew) parts.push(`新词 ${stats.todayNew} 个`);
    if (stats.streakDays > 1) parts.push(`连续 ${stats.streakDays} 天`);
    return [`${name}：${parts.join('；')}。`];
  }

  /** 英语聊天纠错模式对应的提示词；关闭/未配置时不注入。 */
  chatCorrectionLines(): string[] {
    const settings = this.settings();
    if (!settings.configured || settings.chatCorrection === 'off') return [];
    const mode = settings.chatCorrection;
    const rules: Record<Exclude<LanguageChatCorrection, 'off'>, string> = {
      recast:
        '用户用英语聊天时先自然回应；如果他的句子里有明显语法/用词错误，在回复最后另起一行写“更自然：<改写后的整句>”。只改一句，不逐条讲解；句子没错就不加。',
      summary:
        '用户用英语聊天时先自然回应；在回复最后用一行“纠错：<原句 → 改法>”，最多两条，中文一句话说明。句子没错就不加。',
      strict:
        '用户用英语聊天时，先自然回应，再逐条指出语法/用词/拼写错误（中文说明），最后给一版自然改写；不要放过明显错误，但不要改用户的语气和风格。',
    };
    return [
      `【英语聊天纠错（${mode === 'recast' ? '自然改写' : mode === 'summary' ? '每轮小结' : '严格'}）】`,
      '- 只纠正用户用英语写的句子；用户写中文时不要纠错，也不要把中文翻译成英语。',
      `- ${rules[mode]}`,
      '- 纠错是学习辅助，不要因此打断聊天、不要说教，也不要把每次回复都写成批改卷。',
    ];
  }
}

