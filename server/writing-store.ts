import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  WritingBeat,
  WritingBeatCreateInput,
  WritingBeatUpdateInput,
  WritingChapter,
  WritingChapterCreateInput,
  WritingChapterUpdateInput,
  WritingCodexEntry,
  WritingCodexEntryCreateInput,
  WritingCodexEntryUpdateInput,
  WritingCodexKind,
  WritingCodexLinkInput,
  WritingCodexRelation,
  WritingCodexRelationCreateInput,
  WritingCodexRelationUpdateInput,
  WritingCodexSceneLink,
  WritingCodexSnapshot,
  WritingDailyStat,
  WritingExportFormat,
  WritingExportInput,
  WritingExportResult,
  WritingFontRange,
  WritingGoalStats,
  WritingKind,
  WritingPart,
  WritingPartCreateInput,
  WritingPartUpdateInput,
  WritingPlanningState,
  WritingNote,
  WritingNoteCreateInput,
  WritingNotesSnapshot,
  WritingNoteUpdateInput,
  WritingPlotEvent,
  WritingPlotEventCreateInput,
  WritingPlotEventStatus,
  WritingPlotEventUpdateInput,
  WritingPlotline,
  WritingPlotlineCreateInput,
  WritingPlotlineKind,
  WritingPlotlineStatus,
  WritingPlotlineUpdateInput,
  WritingPlotSnapshot,
  WritingProject,
  WritingProjectCreateInput,
  WritingProjectDetail,
  WritingProjectStatus,
  WritingProjectUpdateInput,
  WritingReading,
  WritingReadingCreateInput,
  WritingReadingSnapshot,
  WritingReadingStatus,
  WritingReadingUpdateInput,
  WritingReorderInput,
  WritingScene,
  WritingSceneCreateInput,
  WritingSceneSaveInput,
  WritingSceneUpdateInput,
  WritingSnapshot,
} from '../src/shared/types.ts';
import { countWritingWords, stripMarkdown } from '../src/shared/writing.ts';
import type { MemoryStore } from './memory.ts';

const MAX_TITLE = 120;
const MAX_TEXT = 500_000;
const MAX_SUMMARY = 4000;

function nowIso(): string {
  return new Date().toISOString();
}

function localDayKey(value: Date = new Date()): string {
  const pad = (part: number): string => String(part).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

function shiftDay(day: string, offset: number): string {
  const [year, month, date] = day.split('-').map(Number);
  const cursor = new Date(year, (month ?? 1) - 1, date ?? 1, 12, 0, 0, 0);
  cursor.setDate(cursor.getDate() + offset);
  return localDayKey(cursor);
}

function text(value: unknown, max: number, fallback = ''): string {
  const result = String(value ?? '').trim();
  if (!result) return fallback;
  return result.slice(0, max);
}

function requireText(value: unknown, max: number, message: string): string {
  const result = text(value, max);
  if (!result) throw new Error(message);
  return result;
}

function kindOf(value: unknown): WritingKind {
  return value === 'short' || value === 'essay' ? value : 'novel';
}

function statusOf(value: unknown): WritingProjectStatus {
  return value === 'revising' || value === 'done' ? value : 'drafting';
}

function planningOf(value: unknown): WritingPlanningState {
  return value === 'fixed' || value === 'undefined' ? value : 'flexible';
}

function sceneStatusOf(value: unknown): WritingScene['status'] {
  return value === 'revised' || value === 'done' ? value : 'draft';
}

function chapterStatusOf(value: unknown): WritingChapter['status'] {
  return value === 'revised' || value === 'done' ? value : 'draft';
}

function readingStatusOf(value: unknown): WritingReadingStatus {
  return value === 'done' || value === 'paused' ? value : 'reading';
}

function codexKindOf(value: unknown): WritingCodexKind {
  return value === 'location' || value === 'item' || value === 'faction' || value === 'concept'
    ? value
    : 'character';
}

function plotlineKindOf(value: unknown): WritingPlotlineKind {
  return value === 'sub' ? 'sub' : 'main';
}

function plotlineStatusOf(value: unknown): WritingPlotlineStatus {
  return value === 'active' || value === 'done' || value === 'paused' ? value : 'planned';
}

function plotEventStatusOf(value: unknown): WritingPlotEventStatus {
  return value === 'active' || value === 'done' || value === 'dropped' ? value : 'planned';
}

function parseTags(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[，,]/)
      : [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const item of raw) {
    const tag = String(item ?? '').trim().slice(0, 24);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
    if (tags.length >= 12) break;
  }
  return tags;
}

function tagsOf(value: unknown): string[] {
  try {
    return parseTags(JSON.parse(String(value ?? '[]')));
  } catch {
    return parseTags(String(value ?? ''));
  }
}

function tagsJson(value: unknown): string {
  return JSON.stringify(parseTags(value));
}

function parseFontRanges(value: unknown): WritingFontRange[] {
  let raw: unknown = value;
  if (typeof value === 'string') {
    try {
      raw = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const ranges: WritingFontRange[] = [];
  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const from = Math.max(0, Math.floor(Number(record.from)));
    const to = Math.max(0, Math.floor(Number(record.to)));
    const size = Math.max(10, Math.min(40, Math.floor(Number(record.size))));
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) continue;
    ranges.push({ from, to, size });
  }
  return ranges;
}

function fontRangesJson(value: unknown): string {
  return JSON.stringify(parseFontRanges(value));
}

function jsonObject(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    const name = String(key).trim().slice(0, 40);
    const textValue = String(item ?? '').trim().slice(0, 2000);
    if (name && textValue) result[name] = textValue;
  }
  return result;
}

function safeFileName(value: string, fallback: string): string {
  const cleaned = value
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

function padOrder(value: number): string {
  return String(Math.max(0, Math.round(value))).padStart(2, '0');
}

interface ProjectRow {
  id: string;
  title: string;
  kind: string;
  status: string;
  target_words: number;
  daily_goal: number;
  color: string;
  summary: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

interface PartRow {
  id: string;
  project_id: string;
  title: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface ChapterRow {
  id: string;
  project_id: string;
  part_id: string | null;
  title: string;
  synopsis: string;
  notes: string;
  status: string;
  tags: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface SceneRow {
  id: string;
  project_id: string;
  chapter_id: string;
  title: string;
  content_md: string;
  synopsis: string;
  notes: string;
  planning_state: string;
  status: string;
  tags: string;
  font_ranges: string;
  word_count: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface BeatRow {
  id: string;
  project_id: string;
  scene_id: string;
  text: string;
  done: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface ReadingRow {
  id: string;
  project_id: string;
  title: string;
  author: string;
  status: string;
  excerpt: string;
  why: string;
  reflection: string;
  created_at: string;
  updated_at: string;
}

interface NoteRow {
  id: string;
  project_id: string;
  text: string;
  tags: string;
  created_at: string;
  updated_at: string;
}

interface CodexEntryRow {
  id: string;
  project_id: string;
  kind: string;
  name: string;
  aliases: string;
  summary: string;
  details: string;
  custom: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface CodexRelationRow {
  id: string;
  project_id: string;
  from_id: string;
  to_id: string;
  kind: string;
  description: string;
  created_at: string;
  updated_at: string;
}

interface CodexLinkRow {
  id: string;
  project_id: string;
  entry_id: string;
  scene_id: string;
  role: string;
  created_at: string;
}

interface PlotlineRow {
  id: string;
  project_id: string;
  title: string;
  kind: string;
  status: string;
  color: string;
  summary: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface PlotEventRow {
  id: string;
  project_id: string;
  plotline_id: string;
  chapter_id: string | null;
  scene_id: string | null;
  title: string;
  summary: string;
  status: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface WritingSaveSummary {
  projectId: string;
  projectTitle: string;
  day: string;
  todayWords: number;
  totalWords: number;
  streak: number;
  dailyGoal: number;
  sceneTitle: string;
  chapterTitle: string;
}

export class WritingStore {
  private readonly memory: MemoryStore;
  private readonly dataDir: string;
  private readonly onSaved?: (summary: WritingSaveSummary) => void;
  private readonly lastNotify = new Map<string, number>();

  constructor(
    memory: MemoryStore,
    dataDir: string,
    onSaved?: (summary: WritingSaveSummary) => void,
  ) {
    this.memory = memory;
    this.dataDir = dataDir;
    this.onSaved = onSaved;
    this.ensureSchema();
  }

  private get db() {
    return this.memory.connection;
  }

  private ensureSchema(): void {
    this.db.exec(`
      create table if not exists writing_projects(
        id text primary key,
        title text not null,
        kind text not null default 'novel',
        status text not null default 'drafting',
        target_words integer not null default 0,
        daily_goal integer not null default 0,
        color text not null default '',
        summary text not null default '',
        archived_at text,
        created_at text not null,
        updated_at text not null
      );
      create index if not exists writing_projects_updated on writing_projects(updated_at desc);

      create table if not exists writing_daily_stats(
        project_id text not null,
        day text not null,
        words integer not null default 0,
        updated_at text not null,
        primary key(project_id, day)
      );

      create table if not exists writing_parts(
        id text primary key,
        project_id text not null,
        title text not null,
        sort_order real not null default 0,
        created_at text not null,
        updated_at text not null
      );
      create index if not exists writing_parts_project on writing_parts(project_id, sort_order);

      create table if not exists writing_chapters(
        id text primary key,
        project_id text not null,
        part_id text,
        title text not null,
        synopsis text not null default '',
        sort_order real not null default 0,
        created_at text not null,
        updated_at text not null
      );
      create index if not exists writing_chapters_project on writing_chapters(project_id, sort_order);
      create index if not exists writing_chapters_part on writing_chapters(part_id, sort_order);

      create table if not exists writing_scenes(
        id text primary key,
        project_id text not null,
        chapter_id text not null,
        title text not null,
        content_md text not null default '',
        synopsis text not null default '',
        planning_state text not null default 'flexible',
        status text not null default 'draft',
        font_ranges text not null default '[]',
        word_count integer not null default 0,
        sort_order real not null default 0,
        created_at text not null,
        updated_at text not null
      );
      create index if not exists writing_scenes_chapter on writing_scenes(chapter_id, sort_order);
      create index if not exists writing_scenes_project on writing_scenes(project_id, updated_at desc);

      create table if not exists writing_beats(
        id text primary key,
        project_id text not null,
        scene_id text not null,
        text text not null,
        done integer not null default 0,
        sort_order real not null default 0,
        created_at text not null,
        updated_at text not null
      );

      create table if not exists writing_readings(
        id text primary key,
        project_id text not null,
        title text not null,
        author text not null default '',
        status text not null default 'reading',
        excerpt text not null default '',
        why text not null default '',
        reflection text not null default '',
        created_at text not null,
        updated_at text not null
      );
      create index if not exists writing_readings_project on writing_readings(project_id, updated_at desc);

      create table if not exists writing_notes(
        id text primary key,
        project_id text not null,
        text text not null,
        tags text not null default '',
        created_at text not null,
        updated_at text not null
      );
      create index if not exists writing_notes_project on writing_notes(project_id, updated_at desc);
      create index if not exists writing_beats_scene on writing_beats(scene_id, sort_order);

      create table if not exists writing_codex_entries(
        id text primary key,
        project_id text not null,
        kind text not null default 'character',
        name text not null,
        aliases text not null default '[]',
        summary text not null default '',
        details text not null default '',
        custom text not null default '{}',
        sort_order real not null default 0,
        created_at text not null,
        updated_at text not null
      );
      create index if not exists writing_codex_project on writing_codex_entries(project_id, kind, sort_order);

      create table if not exists writing_codex_relations(
        id text primary key,
        project_id text not null,
        from_id text not null,
        to_id text not null,
        kind text not null default '',
        description text not null default '',
        created_at text not null,
        updated_at text not null
      );
      create index if not exists writing_codex_relations_project on writing_codex_relations(project_id, from_id);

      create table if not exists writing_codex_scene_links(
        id text primary key,
        project_id text not null,
        entry_id text not null,
        scene_id text not null,
        role text not null default 'mentioned',
        created_at text not null
      );
      create index if not exists writing_codex_links_entry on writing_codex_scene_links(project_id, entry_id);
      create index if not exists writing_codex_links_scene on writing_codex_scene_links(project_id, scene_id);

      create table if not exists writing_plotlines(
        id text primary key,
        project_id text not null,
        title text not null,
        kind text not null default 'main',
        status text not null default 'planned',
        color text not null default '',
        summary text not null default '',
        sort_order real not null default 0,
        created_at text not null,
        updated_at text not null
      );
      create index if not exists writing_plotlines_project on writing_plotlines(project_id, sort_order);

      create table if not exists writing_plot_events(
        id text primary key,
        project_id text not null,
        plotline_id text not null,
        chapter_id text,
        scene_id text,
        title text not null,
        summary text not null default '',
        status text not null default 'planned',
        sort_order real not null default 0,
        created_at text not null,
        updated_at text not null
      );
      create index if not exists writing_plot_events_plot on writing_plot_events(plotline_id, sort_order);
      create index if not exists writing_plot_events_project on writing_plot_events(project_id, scene_id);
    `);
    this.ensureColumn('writing_chapters', 'status', "text not null default 'draft'");
    this.ensureColumn('writing_chapters', 'tags', "text not null default '[]'");
    this.ensureColumn('writing_chapters', 'notes', "text not null default ''");
    this.ensureColumn('writing_scenes', 'tags', "text not null default '[]'");
    this.ensureColumn('writing_scenes', 'notes', "text not null default ''");
    this.ensureColumn('writing_scenes', 'font_ranges', "text not null default '[]'");
    this.ensureColumn('writing_projects', 'daily_goal', 'integer not null default 0');
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const columns = this.db.prepare(`pragma table_info(${table})`).all() as Array<{ name?: string }>;
    if (columns.some((item) => item.name === column)) return;
    this.db.exec(`alter table ${table} add column ${column} ${definition}`);
  }

  private projectRow(id: string): ProjectRow {
    const row = this.db.prepare('select * from writing_projects where id = ?').get(id) as
      | ProjectRow
      | undefined;
    if (!row) throw new Error('没有找到这本作品，可能已经被删除了。');
    return row;
  }

  private partRow(id: string): PartRow {
    const row = this.db.prepare('select * from writing_parts where id = ?').get(id) as
      | PartRow
      | undefined;
    if (!row) throw new Error('没有找到这一卷，可能已经被删除了。');
    return row;
  }

  private chapterRow(id: string): ChapterRow {
    const row = this.db.prepare('select * from writing_chapters where id = ?').get(id) as
      | ChapterRow
      | undefined;
    if (!row) throw new Error('没有找到这一章，可能已经被删除了。');
    return row;
  }

  private sceneRow(id: string): SceneRow {
    const row = this.db.prepare('select * from writing_scenes where id = ?').get(id) as
      | SceneRow
      | undefined;
    if (!row) throw new Error('没有找到这个场景，可能已经被删除了。');
    return row;
  }

  private beatRow(id: string): BeatRow {
    const row = this.db.prepare('select * from writing_beats where id = ?').get(id) as
      | BeatRow
      | undefined;
    if (!row) throw new Error('没有找到这个节拍，可能已经被删除了。');
    return row;
  }

  private codexEntryRow(id: string): CodexEntryRow {
    const row = this.db.prepare('select * from writing_codex_entries where id = ?').get(id) as
      | CodexEntryRow
      | undefined;
    if (!row) throw new Error('没有找到这个设定条目，可能已经被删除了。');
    return row;
  }

  private codexRelationRow(id: string): CodexRelationRow {
    const row = this.db
      .prepare('select * from writing_codex_relations where id = ?')
      .get(id) as CodexRelationRow | undefined;
    if (!row) throw new Error('没有找到这条关系，可能已经被删除了。');
    return row;
  }

  private plotlineRow(id: string): PlotlineRow {
    const row = this.db.prepare('select * from writing_plotlines where id = ?').get(id) as
      | PlotlineRow
      | undefined;
    if (!row) throw new Error('没有找到这条情节线，可能已经被删除了。');
    return row;
  }

  private plotEventRow(id: string): PlotEventRow {
    const row = this.db.prepare('select * from writing_plot_events where id = ?').get(id) as
      | PlotEventRow
      | undefined;
    if (!row) throw new Error('没有找到这个情节事件，可能已经被删除了。');
    return row;
  }

  private assertProject(projectId: string): void {
    this.projectRow(projectId);
  }

  private nextSort(table: string, projectId: string, parentColumn?: string, parentId?: string): number {
    const where = parentColumn && parentId ? ` and ${parentColumn} = ?` : '';
    const params = parentColumn && parentId ? [projectId, parentId] : [projectId];
    const row = this.db
      .prepare(`select coalesce(max(sort_order), 0) as value from ${table} where project_id = ?${where}`)
      .get(...params) as { value?: number } | undefined;
    return (Number(row?.value) || 0) + 10;
  }

  private projectWords(projectId: string): number {
    const row = this.db
      .prepare('select coalesce(sum(word_count), 0) as total from writing_scenes where project_id = ?')
      .get(projectId) as { total?: number } | undefined;
    return Number(row?.total) || 0;
  }

  private chapterWords(chapterId: string): number {
    const row = this.db
      .prepare('select coalesce(sum(word_count), 0) as total from writing_scenes where chapter_id = ?')
      .get(chapterId) as { total?: number } | undefined;
    return Number(row?.total) || 0;
  }

  private sceneCount(projectId: string): number {
    const row = this.db
      .prepare('select count(*) as total from writing_scenes where project_id = ?')
      .get(projectId) as { total?: number } | undefined;
    return Number(row?.total) || 0;
  }

  private toProject(row: ProjectRow): WritingProject {
    return {
      id: row.id,
      title: row.title,
      kind: kindOf(row.kind),
      status: statusOf(row.status),
      targetWords: Number(row.target_words) || 0,
      dailyGoal: Number(row.daily_goal) || 0,
      color: row.color,
      summary: row.summary,
      wordCount: this.projectWords(row.id),
      sceneCount: this.sceneCount(row.id),
      archivedAt: row.archived_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toPart(row: PartRow): WritingPart {
    return {
      id: row.id,
      projectId: row.project_id,
      title: row.title,
      sortOrder: Number(row.sort_order),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toChapter(row: ChapterRow): WritingChapter {
    return {
      id: row.id,
      projectId: row.project_id,
      partId: row.part_id,
      title: row.title,
      synopsis: row.synopsis,
      notes: row.notes,
      status: chapterStatusOf(row.status),
      tags: tagsOf(row.tags),
      wordCount: this.chapterWords(row.id),
      sortOrder: Number(row.sort_order),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toScene(row: SceneRow): WritingScene {
    return {
      id: row.id,
      projectId: row.project_id,
      chapterId: row.chapter_id,
      title: row.title,
      contentMd: row.content_md,
      synopsis: row.synopsis,
      notes: row.notes,
      planningState: planningOf(row.planning_state),
      status: sceneStatusOf(row.status),
      tags: tagsOf(row.tags),
      fontRanges: parseFontRanges(row.font_ranges),
      wordCount: Number(row.word_count) || 0,
      sortOrder: Number(row.sort_order),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toBeat(row: BeatRow): WritingBeat {
    return {
      id: row.id,
      projectId: row.project_id,
      sceneId: row.scene_id,
      text: row.text,
      done: Boolean(row.done),
      sortOrder: Number(row.sort_order),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toCodexEntry(row: CodexEntryRow): WritingCodexEntry {
    return {
      id: row.id,
      projectId: row.project_id,
      kind: codexKindOf(row.kind),
      name: row.name,
      aliases: this.parseJsonArray(row.aliases),
      summary: row.summary,
      details: row.details,
      custom: jsonObject(this.parseJsonObject(row.custom)),
      sortOrder: Number(row.sort_order),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toCodexRelation(row: CodexRelationRow): WritingCodexRelation {
    return {
      id: row.id,
      projectId: row.project_id,
      fromId: row.from_id,
      toId: row.to_id,
      kind: row.kind,
      description: row.description,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toCodexLink(row: CodexLinkRow): WritingCodexSceneLink {
    return {
      id: row.id,
      projectId: row.project_id,
      entryId: row.entry_id,
      sceneId: row.scene_id,
      role: row.role === 'pov' ? 'pov' : 'mentioned',
      createdAt: row.created_at,
    };
  }

  private toPlotline(row: PlotlineRow): WritingPlotline {
    return {
      id: row.id,
      projectId: row.project_id,
      title: row.title,
      kind: plotlineKindOf(row.kind),
      status: plotlineStatusOf(row.status),
      color: row.color,
      summary: row.summary,
      sortOrder: Number(row.sort_order),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toPlotEvent(row: PlotEventRow): WritingPlotEvent {
    return {
      id: row.id,
      projectId: row.project_id,
      plotlineId: row.plotline_id,
      chapterId: row.chapter_id,
      sceneId: row.scene_id,
      title: row.title,
      summary: row.summary,
      status: plotEventStatusOf(row.status),
      sortOrder: Number(row.sort_order),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private parseJsonArray(value: unknown): string[] {
    try {
      const parsed = JSON.parse(String(value ?? '[]'));
      return Array.isArray(parsed) ? parsed.map((item) => String(item).trim()).filter(Boolean) : [];
    } catch {
      return [];
    }
  }

  private parseJsonObject(value: unknown): Record<string, unknown> {
    try {
      const parsed = JSON.parse(String(value ?? '{}'));
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  private detail(projectId: string): WritingProjectDetail {
    const project = this.toProject(this.projectRow(projectId));
    const parts = (
      this.db
        .prepare('select * from writing_parts where project_id = ? order by sort_order, id')
        .all(projectId) as unknown as PartRow[]
    ).map((row) => this.toPart(row));
    const chapters = (
      this.db
        .prepare('select * from writing_chapters where project_id = ? order by sort_order, id')
        .all(projectId) as unknown as ChapterRow[]
    )
      .map((row) => this.toChapter(row))
      .sort((a, b) => {
        const partIndex = (partId: string | null): number => {
          if (!partId) return parts.length;
          const index = parts.findIndex((part) => part.id === partId);
          return index < 0 ? parts.length : index;
        };
        return partIndex(a.partId) - partIndex(b.partId) || a.sortOrder - b.sortOrder;
      });
    const scenes = (
      this.db
        .prepare('select * from writing_scenes where project_id = ? order by sort_order, id')
        .all(projectId) as unknown as SceneRow[]
    )
      .map((row) => this.toScene(row))
      .sort((a, b) => {
        const chapterIndex = (chapterId: string): number => {
          const index = chapters.findIndex((chapter) => chapter.id === chapterId);
          return index < 0 ? chapters.length : index;
        };
        return chapterIndex(a.chapterId) - chapterIndex(b.chapterId) || a.sortOrder - b.sortOrder;
      });
    const beats = (
      this.db
        .prepare('select * from writing_beats where project_id = ? order by sort_order, id')
        .all(projectId) as unknown as BeatRow[]
    ).map((row) => this.toBeat(row));
    return { project, parts, chapters, scenes, beats, serverNow: nowIso() };
  }

  snapshot(): WritingSnapshot {
    const rows = this.db
      .prepare('select * from writing_projects order by archived_at is not null, updated_at desc')
      .all() as unknown as ProjectRow[];
    return { projects: rows.map((row) => this.toProject(row)), serverNow: nowIso() };
  }

  stats(projectId: string, days = 30): WritingGoalStats {
    const project = this.toProject(this.projectRow(projectId));
    const rows = this.db
      .prepare('select day, words from writing_daily_stats where project_id = ? order by day')
      .all(projectId) as unknown as Array<{ day: string; words: number }>;
    const byDay = new Map(rows.map((row) => [row.day, Number(row.words) || 0]));
    const goal = project.dailyGoal;
    const met = (words: number): boolean => (goal > 0 ? words >= goal : words > 0);
    const today = localDayKey();
    const todayWords = byDay.get(today) ?? 0;
    let cursor = met(todayWords) ? today : shiftDay(today, -1);
    let streak = 0;
    while (met(byDay.get(cursor) ?? 0)) {
      streak += 1;
      cursor = shiftDay(cursor, -1);
    }
    const limit = Math.max(7, Math.min(365, Math.round(days)));
    const series: WritingDailyStat[] = [];
    for (let offset = limit - 1; offset >= 0; offset -= 1) {
      const day = shiftDay(today, -offset);
      const words = byDay.get(day) ?? 0;
      series.push({ day, words, goalMet: met(words) });
    }
    return {
      projectId,
      dailyGoal: goal,
      today,
      todayWords,
      todayGoalMet: met(todayWords),
      streak,
      days: series,
    };
  }

  readingSnapshot(projectId: string): WritingReadingSnapshot {
    this.projectRow(projectId);
    const rows = this.db
      .prepare('select * from writing_readings where project_id = ? order by updated_at desc, id')
      .all(projectId) as unknown as ReadingRow[];
    return { readings: rows.map((row) => this.toReading(row)), serverNow: nowIso() };
  }

  createReading(input: WritingReadingCreateInput): WritingReadingSnapshot {
    this.projectRow(input.projectId);
    const title = text(input.title, MAX_TITLE);
    if (!title) throw new Error('书名不能是空的。');
    const now = nowIso();
    this.db
      .prepare(
        `insert into writing_readings(
          id, project_id, title, author, status, excerpt, why, reflection, created_at, updated_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        input.projectId,
        title,
        text(input.author, MAX_TITLE),
        readingStatusOf(input.status),
        text(input.excerpt, MAX_TEXT),
        text(input.why, MAX_TEXT),
        text(input.reflection, MAX_TEXT),
        now,
        now,
      );
    return this.readingSnapshot(input.projectId);
  }

  updateReading(input: WritingReadingUpdateInput): WritingReadingSnapshot {
    const row = this.readingRow(input.id);
    const title = input.title === undefined ? row.title : text(input.title, MAX_TITLE);
    if (!title) throw new Error('书名不能是空的。');
    this.db
      .prepare(
        `update writing_readings set
          title = ?, author = ?, status = ?, excerpt = ?, why = ?, reflection = ?, updated_at = ?
         where id = ?`,
      )
      .run(
        title,
        input.author === undefined ? row.author : text(input.author, MAX_TITLE),
        input.status === undefined ? readingStatusOf(row.status) : readingStatusOf(input.status),
        input.excerpt === undefined ? row.excerpt : text(input.excerpt, MAX_TEXT),
        input.why === undefined ? row.why : text(input.why, MAX_TEXT),
        input.reflection === undefined ? row.reflection : text(input.reflection, MAX_TEXT),
        nowIso(),
        input.id,
      );
    return this.readingSnapshot(row.project_id);
  }

  deleteReading(id: string): WritingReadingSnapshot {
    const row = this.readingRow(id);
    this.db.prepare('delete from writing_readings where id = ?').run(id);
    return this.readingSnapshot(row.project_id);
  }

  /** 作品内随记：只属于当前作品；不和全局“随记”房间混。 */
  notesSnapshot(projectId: string): WritingNotesSnapshot {
    this.projectRow(projectId);
    const rows = this.db
      .prepare('select * from writing_notes where project_id = ? order by updated_at desc, id')
      .all(projectId) as unknown as NoteRow[];
    return { notes: rows.map((row) => this.toNote(row)), serverNow: nowIso() };
  }

  createNote(input: WritingNoteCreateInput): WritingNotesSnapshot {
    this.projectRow(input.projectId);
    const body = text(input.text, MAX_TEXT);
    if (!body) throw new Error('随记不能是空的。');
    const now = nowIso();
    this.db
      .prepare(
        `insert into writing_notes(id, project_id, text, tags, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?)`,
      )
      .run(randomUUID(), input.projectId, body, text(input.tags, MAX_TITLE), now, now);
    return this.notesSnapshot(input.projectId);
  }

  updateNote(input: WritingNoteUpdateInput): WritingNotesSnapshot {
    const row = this.noteRow(input.id);
    const body = input.text === undefined ? row.text : text(input.text, MAX_TEXT);
    if (!body) throw new Error('随记不能是空的。');
    this.db
      .prepare('update writing_notes set text = ?, tags = ?, updated_at = ? where id = ?')
      .run(
        body,
        input.tags === undefined ? row.tags : text(input.tags, MAX_TITLE),
        nowIso(),
        input.id,
      );
    return this.notesSnapshot(row.project_id);
  }

  deleteNote(id: string): WritingNotesSnapshot {
    const row = this.noteRow(id);
    this.db.prepare('delete from writing_notes where id = ?').run(id);
    return this.notesSnapshot(row.project_id);
  }

  private noteRow(id: string): NoteRow {
    const row = this.db.prepare('select * from writing_notes where id = ?').get(id) as unknown as
      | NoteRow
      | undefined;
    if (!row) throw new Error('找不到这条随记。');
    return row;
  }

  private toNote(row: NoteRow): WritingNote {
    return {
      id: row.id,
      projectId: row.project_id,
      text: row.text,
      tags: row.tags,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private readingRow(id: string): ReadingRow {
    const row = this.db.prepare('select * from writing_readings where id = ?').get(id) as unknown as
      | ReadingRow
      | undefined;
    if (!row) throw new Error('没有找到这条阅读记录。');
    return row;
  }

  private toReading(row: ReadingRow): WritingReading {
    return {
      id: row.id,
      projectId: row.project_id,
      title: row.title,
      author: row.author,
      status: readingStatusOf(row.status),
      excerpt: row.excerpt,
      why: row.why,
      reflection: row.reflection,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * 给聊天提示词用的轻量书架状态：只有作品名/字数/场景数，不包含正文、简介、备注。
   * Phase 1 的正文不进全局聊天；用户要讨论内容得自己贴过来。
   */
  summaryLines(limit = 5): string[] {
    const projects = this.snapshot().projects.filter((project) => !project.archivedAt);
    if (!projects.length) return ['写作房间还没有作品。'];
    const shown = projects.slice(0, limit);
    const lines = shown.map(
      (project) => `《${project.title}》${project.wordCount} 字 / ${project.sceneCount} 场`,
    );
    if (projects.length > shown.length) lines.push(`还有 ${projects.length - shown.length} 本未列出`);
    const active = shown[0];
    let daily = '';
    if (active) {
      const stats = this.stats(active.id);
      if (stats.todayWords) {
        daily = `今日写《${active.title}》${stats.todayWords} 字${
          stats.dailyGoal ? ` / 目标 ${stats.dailyGoal}` : ''
        }，连续 ${stats.streak} 天。`;
      }
    }
    return [`写作房间：${lines.join('；')}。${daily}`];
  }

  getProject(id: string): WritingProjectDetail {
    return this.detail(id);
  }

  createProject(input: WritingProjectCreateInput): WritingProjectDetail {
    const title = requireText(input.title, MAX_TITLE, '作品名不能是空的。');
    const id = randomUUID();
    const now = nowIso();
    const project: ProjectRow = {
      id,
      title,
      kind: kindOf(input.kind),
      status: 'drafting',
      target_words: Math.max(0, Math.round(Number(input.targetWords) || 0)),
      daily_goal: Math.max(0, Math.round(Number(input.dailyGoal) || 0)),
      color: text(input.color, 20),
      summary: text(input.summary, MAX_SUMMARY),
      archived_at: null,
      created_at: now,
      updated_at: now,
    };
    this.db
      .prepare(
        `insert into writing_projects(
          id, title, kind, status, target_words, daily_goal, color, summary, archived_at, created_at, updated_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        project.id,
        project.title,
        project.kind,
        project.status,
        project.target_words,
        project.daily_goal,
        project.color,
        project.summary,
        project.archived_at,
        project.created_at,
        project.updated_at,
      );
    // 新作品直接给一个可写的开头，避免“新建后是空白页”。
    const chapterId = randomUUID();
    this.db
      .prepare(
        `insert into writing_chapters(
          id, project_id, part_id, title, synopsis, sort_order, created_at, updated_at
        ) values (?, ?, null, ?, '', 1, ?, ?)`,
      )
      .run(chapterId, id, '第一章', now, now);
    this.db
      .prepare(
        `insert into writing_scenes(
          id, project_id, chapter_id, title, content_md, synopsis, planning_state,
          status, word_count, sort_order, created_at, updated_at
        ) values (?, ?, ?, ?, '', '', 'flexible', 'draft', 0, 1, ?, ?)`,
      )
      .run(randomUUID(), id, chapterId, '第一场', now, now);
    return this.detail(id);
  }

  updateProject(input: WritingProjectUpdateInput): WritingProjectDetail {
    const current = this.projectRow(input.id);
    const title = input.title === undefined ? current.title : text(input.title, MAX_TITLE, current.title);
    if (!title) throw new Error('作品名不能是空的。');
    const now = nowIso();
    this.db
      .prepare(
        `update writing_projects set
          title = ?, kind = ?, status = ?, target_words = ?, daily_goal = ?, color = ?, summary = ?, updated_at = ?
         where id = ?`,
      )
      .run(
        title,
        input.kind === undefined ? current.kind : kindOf(input.kind),
        input.status === undefined ? current.status : statusOf(input.status),
        input.targetWords === undefined
          ? Number(current.target_words) || 0
          : Math.max(0, Math.round(Number(input.targetWords) || 0)),
        input.dailyGoal === undefined
          ? Number(current.daily_goal) || 0
          : Math.max(0, Math.round(Number(input.dailyGoal) || 0)),
        input.color === undefined ? current.color : text(input.color, 20),
        input.summary === undefined ? current.summary : text(input.summary, MAX_SUMMARY),
        now,
        input.id,
      );
    return this.detail(input.id);
  }

  archiveProject(id: string, archived: boolean): WritingSnapshot {
    this.projectRow(id);
    this.db
      .prepare('update writing_projects set archived_at = ?, updated_at = ? where id = ?')
      .run(archived ? nowIso() : null, nowIso(), id);
    return this.snapshot();
  }

  deleteProject(id: string): WritingSnapshot {
    this.projectRow(id);
    this.db.exec('begin immediate');
    try {
      this.db.prepare('delete from writing_codex_scene_links where project_id = ?').run(id);
      this.db.prepare('delete from writing_codex_relations where project_id = ?').run(id);
      this.db.prepare('delete from writing_codex_entries where project_id = ?').run(id);
      this.db.prepare('delete from writing_plot_events where project_id = ?').run(id);
      this.db.prepare('delete from writing_plotlines where project_id = ?').run(id);
      this.db.prepare('delete from writing_beats where project_id = ?').run(id);
      this.db.prepare('delete from writing_readings where project_id = ?').run(id);
      this.db.prepare('delete from writing_notes where project_id = ?').run(id);
      this.db.prepare('delete from writing_daily_stats where project_id = ?').run(id);
      this.db.prepare('delete from writing_scenes where project_id = ?').run(id);
      this.db.prepare('delete from writing_chapters where project_id = ?').run(id);
      this.db.prepare('delete from writing_parts where project_id = ?').run(id);
      this.db.prepare('delete from writing_projects where id = ?').run(id);
      this.db.exec('commit');
    } catch (error) {
      this.db.exec('rollback');
      throw error;
    }
    return this.snapshot();
  }

  createPart(input: WritingPartCreateInput): WritingProjectDetail {
    this.projectRow(input.projectId);
    const title = text(input.title, MAX_TITLE, '新的一卷');
    const row = this.db
      .prepare('select coalesce(max(sort_order), 0) as max from writing_parts where project_id = ?')
      .get(input.projectId) as { max?: number } | undefined;
    const now = nowIso();
    this.db
      .prepare(
        `insert into writing_parts(id, project_id, title, sort_order, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?)`,
      )
      .run(randomUUID(), input.projectId, title, Number(row?.max) + 1, now, now);
    return this.detail(input.projectId);
  }

  updatePart(input: WritingPartUpdateInput): WritingProjectDetail {
    const current = this.partRow(input.id);
    const title = input.title === undefined ? current.title : text(input.title, MAX_TITLE, current.title);
    if (!title) throw new Error('卷名不能是空的。');
    this.db
      .prepare('update writing_parts set title = ?, updated_at = ? where id = ?')
      .run(title, nowIso(), input.id);
    return this.detail(current.project_id);
  }

  deletePart(id: string): WritingProjectDetail {
    const current = this.partRow(id);
    const count = this.db
      .prepare('select count(*) as total from writing_chapters where part_id = ?')
      .get(id) as { total?: number } | undefined;
    if (Number(count?.total)) throw new Error('这一卷里还有章节，先把章节移走或删掉。');
    this.db.prepare('delete from writing_parts where id = ?').run(id);
    return this.detail(current.project_id);
  }

  createChapter(input: WritingChapterCreateInput): WritingProjectDetail {
    this.projectRow(input.projectId);
    let partId: string | null = null;
    if (input.partId) {
      const part = this.partRow(input.partId);
      if (part.project_id !== input.projectId) throw new Error('这一卷不属于这本作品。');
      partId = part.id;
    }
    const title = text(input.title, MAX_TITLE, '新的一章');
    const row = this.db
      .prepare(
        `select coalesce(max(sort_order), 0) as max from writing_chapters
         where project_id = ? and (part_id is ? or part_id = ?)`,
      )
      .get(input.projectId, partId, partId) as { max?: number } | undefined;
    const now = nowIso();
    this.db
      .prepare(
        `insert into writing_chapters(
          id, project_id, part_id, title, synopsis, sort_order, created_at, updated_at
        ) values (?, ?, ?, ?, '', ?, ?, ?)`,
      )
      .run(randomUUID(), input.projectId, partId, title, Number(row?.max) + 1, now, now);
    return this.detail(input.projectId);
  }

  updateChapter(input: WritingChapterUpdateInput): WritingProjectDetail {
    const current = this.chapterRow(input.id);
    let partId = current.part_id;
    if (input.partId !== undefined) {
      if (input.partId) {
        const part = this.partRow(input.partId);
        if (part.project_id !== current.project_id) throw new Error('这一卷不属于这本作品。');
        partId = part.id;
      } else {
        partId = null;
      }
    }
    const title = input.title === undefined ? current.title : text(input.title, MAX_TITLE, current.title);
    if (!title) throw new Error('章名不能是空的。');
    this.db
      .prepare(
        `update writing_chapters set part_id = ?, title = ?, synopsis = ?, notes = ?, status = ?, tags = ?,
         updated_at = ? where id = ?`,
      )
      .run(
        partId,
        title,
        input.synopsis === undefined ? current.synopsis : text(input.synopsis, MAX_SUMMARY),
        input.notes === undefined ? current.notes : text(input.notes, MAX_TEXT),
        input.status === undefined ? chapterStatusOf(current.status) : chapterStatusOf(input.status),
        input.tags === undefined ? current.tags : tagsJson(input.tags),
        nowIso(),
        input.id,
      );
    return this.detail(current.project_id);
  }

  deleteChapter(id: string): WritingProjectDetail {
    const current = this.chapterRow(id);
    const count = this.db
      .prepare('select count(*) as total from writing_scenes where chapter_id = ?')
      .get(id) as { total?: number } | undefined;
    if (Number(count?.total)) throw new Error('这一章里还有场景，先把场景移走或删掉。');
    this.db.prepare('update writing_plot_events set chapter_id = null where chapter_id = ?').run(id);
    this.db.prepare('delete from writing_chapters where id = ?').run(id);
    return this.detail(current.project_id);
  }

  createScene(input: WritingSceneCreateInput): WritingProjectDetail {
    const chapter = this.chapterRow(input.chapterId);
    if (chapter.project_id !== input.projectId) throw new Error('这一章不属于这本作品。');
    const title = text(input.title, MAX_TITLE, '新的场景');
    const row = this.db
      .prepare(
        'select coalesce(max(sort_order), 0) as max from writing_scenes where chapter_id = ?',
      )
      .get(input.chapterId) as { max?: number } | undefined;
    const now = nowIso();
    this.db
      .prepare(
        `insert into writing_scenes(
          id, project_id, chapter_id, title, content_md, synopsis, planning_state,
          status, word_count, sort_order, created_at, updated_at
        ) values (?, ?, ?, ?, '', '', 'flexible', 'draft', 0, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        input.projectId,
        input.chapterId,
        title,
        Number(row?.max) + 1,
        now,
        now,
      );
    return this.detail(input.projectId);
  }

  updateScene(input: WritingSceneUpdateInput): WritingProjectDetail {
    const current = this.sceneRow(input.id);
    const title = input.title === undefined ? current.title : text(input.title, MAX_TITLE, current.title);
    if (!title) throw new Error('场景名不能是空的。');
    this.db
      .prepare(
        `update writing_scenes set
          title = ?, synopsis = ?, notes = ?, planning_state = ?, status = ?, tags = ?, updated_at = ?
         where id = ?`,
      )
      .run(
        title,
        input.synopsis === undefined ? current.synopsis : text(input.synopsis, MAX_SUMMARY),
        input.notes === undefined ? current.notes : text(input.notes, MAX_TEXT),
        input.planningState === undefined
          ? planningOf(current.planning_state)
          : planningOf(input.planningState),
        input.status === undefined ? sceneStatusOf(current.status) : sceneStatusOf(input.status),
        input.tags === undefined ? current.tags : tagsJson(input.tags),
        nowIso(),
        input.id,
      );
    return this.detail(current.project_id);
  }

  saveScene(input: WritingSceneSaveInput): WritingScene {
    const current = this.sceneRow(input.id);
    const contentMd = String(input.contentMd ?? '').slice(0, MAX_TEXT);
    const wordCount = countWritingWords(contentMd);
    const fontRanges = (
      input.fontRanges === undefined
        ? parseFontRanges(current.font_ranges)
        : parseFontRanges(input.fontRanges)
    )
      .map((range) => ({ ...range, to: Math.min(range.to, contentMd.length) }))
      .filter((range) => range.to > range.from);
    const now = nowIso();
    this.db
      .prepare(
        `update writing_scenes set content_md = ?, word_count = ?, font_ranges = ?, updated_at = ?
         where id = ?`,
      )
      .run(contentMd, wordCount, fontRangesJson(fontRanges), now, input.id);
    this.db
      .prepare('update writing_projects set updated_at = ? where id = ?')
      .run(now, current.project_id);
    const delta = wordCount - (Number(current.word_count) || 0);
    if (delta > 0) {
      this.addDailyWords(current.project_id, delta);
      this.notifySaved(current);
    }
    return this.toScene(this.sceneRow(input.id));
  }

  private notifySaved(scene: SceneRow): void {
    if (!this.onSaved) return;
    const now = Date.now();
    const last = this.lastNotify.get(scene.project_id) ?? 0;
    if (now - last < 5 * 60 * 1000) return;
    this.lastNotify.set(scene.project_id, now);
    const project = this.toProject(this.projectRow(scene.project_id));
    const stats = this.stats(scene.project_id);
    const chapter = this.db
      .prepare('select title from writing_chapters where id = ?')
      .get(scene.chapter_id) as { title?: string } | undefined;
    this.onSaved({
      projectId: project.id,
      projectTitle: project.title,
      day: stats.today,
      todayWords: stats.todayWords,
      totalWords: project.wordCount,
      streak: stats.streak,
      dailyGoal: stats.dailyGoal,
      sceneTitle: scene.title,
      chapterTitle: chapter?.title ?? '',
    });
  }

  private addDailyWords(projectId: string, words: number): void {
    if (words <= 0) return;
    const day = localDayKey();
    this.db
      .prepare(
        `insert into writing_daily_stats(project_id, day, words, updated_at)
         values (?, ?, ?, ?)
         on conflict(project_id, day) do update set
           words = writing_daily_stats.words + excluded.words,
           updated_at = excluded.updated_at`,
      )
      .run(projectId, day, Math.round(words), nowIso());
  }

  deleteScene(id: string): WritingProjectDetail {
    const current = this.sceneRow(id);
    this.db.exec('begin immediate');
    try {
      this.db.prepare('delete from writing_codex_scene_links where scene_id = ?').run(id);
      this.db.prepare('update writing_plot_events set scene_id = null where scene_id = ?').run(id);
      this.db.prepare('delete from writing_beats where scene_id = ?').run(id);
      this.db.prepare('delete from writing_scenes where id = ?').run(id);
      this.db.exec('commit');
    } catch (error) {
      this.db.exec('rollback');
      throw error;
    }
    return this.detail(current.project_id);
  }

  createBeat(input: WritingBeatCreateInput): WritingProjectDetail {
    const scene = this.sceneRow(input.sceneId);
    if (scene.project_id !== input.projectId) throw new Error('这个场景不属于这本作品。');
    const content = requireText(input.text, 500, '节拍不能是空的。');
    const row = this.db
      .prepare('select coalesce(max(sort_order), 0) as max from writing_beats where scene_id = ?')
      .get(input.sceneId) as { max?: number } | undefined;
    const now = nowIso();
    this.db
      .prepare(
        `insert into writing_beats(
          id, project_id, scene_id, text, done, sort_order, created_at, updated_at
        ) values (?, ?, ?, ?, 0, ?, ?, ?)`,
      )
      .run(randomUUID(), input.projectId, input.sceneId, content, Number(row?.max) + 1, now, now);
    return this.detail(input.projectId);
  }

  updateBeat(input: WritingBeatUpdateInput): WritingProjectDetail {
    const current = this.beatRow(input.id);
    const content = input.text === undefined ? current.text : text(input.text, 500, current.text);
    if (!content) throw new Error('节拍不能是空的。');
    this.db
      .prepare('update writing_beats set text = ?, done = ?, updated_at = ? where id = ?')
      .run(
        content,
        input.done === undefined ? current.done : input.done ? 1 : 0,
        nowIso(),
        input.id,
      );
    return this.detail(current.project_id);
  }

  deleteBeat(id: string): WritingProjectDetail {
    const current = this.beatRow(id);
    this.db.prepare('delete from writing_beats where id = ?').run(id);
    return this.detail(current.project_id);
  }

  reorder(input: WritingReorderInput): WritingProjectDetail {
    this.projectRow(input.projectId);
    if (!input.ids.length) return this.detail(input.projectId);
    const target =
      input.entity === 'part'
        ? { table: 'writing_parts', parentColumn: '' }
        : input.entity === 'chapter'
          ? { table: 'writing_chapters', parentColumn: 'part_id' }
          : input.entity === 'scene'
            ? { table: 'writing_scenes', parentColumn: 'chapter_id' }
            : { table: 'writing_beats', parentColumn: '' };
    if (!target.parentColumn) {
      if (input.parentId !== undefined) {
        throw new Error('只有章可以换卷、场景可以换章。');
      }
    }
    if (input.parentId !== undefined) {
      // 移动父级：章的 parentId 允许 null（未分卷），场景必须落在某一章。
      if (input.entity === 'chapter' && input.parentId) {
        const part = this.db
          .prepare('select project_id from writing_parts where id = ?')
          .get(input.parentId) as { project_id?: string } | undefined;
        if (!part || part.project_id !== input.projectId) {
          throw new Error('目标卷不属于这本作品。');
        }
      }
      if (input.entity === 'scene') {
        if (!input.parentId) throw new Error('场景必须属于某一章。');
        const chapter = this.db
          .prepare('select project_id from writing_chapters where id = ?')
          .get(input.parentId) as { project_id?: string } | undefined;
        if (!chapter || chapter.project_id !== input.projectId) {
          throw new Error('目标章不属于这本作品。');
        }
      }
    }
    const now = nowIso();
    const checkStmt = this.db.prepare(`select project_id from ${target.table} where id = ?`);
    const setParent = Boolean(target.parentColumn) && input.parentId !== undefined;
    const moveTo = input.parentId ?? null;
    const orderStmt = this.db.prepare(
      `update ${target.table} set sort_order = ?, updated_at = ?${
        setParent ? `, ${target.parentColumn} = ?` : ''
      } where id = ?`,
    );
    this.db.exec('begin immediate');
    try {
      input.ids.forEach((id, index) => {
        const row = checkStmt.get(id) as { project_id?: string } | undefined;
        if (!row || row.project_id !== input.projectId) {
          throw new Error('排序里有不属于这本作品的条目。');
        }
        if (setParent) orderStmt.run(index + 1, now, moveTo, id);
        else orderStmt.run(index + 1, now, id);
      });
      this.db.exec('commit');
    } catch (error) {
      this.db.exec('rollback');
      throw error;
    }
    return this.detail(input.projectId);
  }

  exportProject(input: WritingExportInput): WritingExportResult {
    const projectId = input.projectId;
    const full = this.getProject(projectId);
    const scope = input.scope ?? { kind: 'all' as const };
    let detail = full;
    let scopeSuffix = '';
    let scopeLine = '整本';
    if (scope.kind === 'chapter') {
      const chapter = full.chapters.find((item) => item.id === scope.id);
      if (!chapter) throw new Error('要导出的章不属于这本作品。');
      detail = {
        ...full,
        parts: full.parts.filter((part) => part.id === chapter.partId),
        chapters: [chapter],
        scenes: full.scenes.filter((scene) => scene.chapterId === chapter.id),
      };
      scopeSuffix = `-${safeFileName(chapter.title, '节选')}`;
      scopeLine = chapter.title;
    } else if (scope.kind === 'scene') {
      const scene = full.scenes.find((item) => item.id === scope.id);
      if (!scene) throw new Error('要导出的场景不属于这本作品。');
      const chapter = full.chapters.find((item) => item.id === scene.chapterId);
      if (!chapter) throw new Error('场景所属的章不存在。');
      detail = {
        ...full,
        parts: full.parts.filter((part) => part.id === chapter.partId),
        chapters: [chapter],
        scenes: [scene],
      };
      scopeSuffix = `-${safeFileName(scene.title, '节选')}`;
      scopeLine = `${chapter.title} / ${scene.title}`;
    }
    const format: WritingExportFormat =
      input.format === 'markdown-single' || input.format === 'txt'
        ? input.format
        : 'markdown-dir';
    const root = path.join(this.dataDir, 'exports', 'writing');
    fs.mkdirSync(root, { recursive: true });
    const base = safeFileName(detail.project.title, '未命名作品');
    const dir = path.join(root, `${base}${scopeSuffix}-${stamp()}`);
    fs.mkdirSync(dir, { recursive: true });
    const files: string[] = [];

    const scenesByChapter = new Map<string, WritingScene[]>();
    for (const scene of detail.scenes) {
      const list = scenesByChapter.get(scene.chapterId) ?? [];
      list.push(scene);
      scenesByChapter.set(scene.chapterId, list);
    }
    const chaptersByPart = new Map<string | null, WritingChapter[]>();
    for (const chapter of detail.chapters) {
      const list = chaptersByPart.get(chapter.partId) ?? [];
      list.push(chapter);
      chaptersByPart.set(chapter.partId, list);
    }

    if (format === 'markdown-dir') {
      const indexLines = [
        `# ${detail.project.title}`,
        '',
        `- 类型：${detail.project.kind}`,
        `- 状态：${detail.project.status}`,
        `- 字数：${detail.project.wordCount}`,
        `- 范围：${scopeLine}`,
        `- 导出时间：${new Date().toLocaleString('zh-CN')}`,
        '',
        '## 目录',
        '',
      ];
      const sections: Array<{ part: WritingPart | null; chapters: WritingChapter[] }> = [];
      for (const part of detail.parts) {
        sections.push({ part, chapters: chaptersByPart.get(part.id) ?? [] });
      }
      sections.push({ part: null, chapters: chaptersByPart.get(null) ?? [] });
      for (const { part, chapters } of sections) {
        if (!chapters.length) continue;
        const partName = part ? safeFileName(part.title, '未分卷') : '未分卷';
        for (const chapter of chapters) {
          for (const scene of scenesByChapter.get(chapter.id) ?? []) {
            indexLines.push(
              `- ${part ? `${part.title} / ` : ''}${chapter.title} / ${scene.title}（${scene.wordCount} 字）`,
            );
          }
        }
        if (part) {
          const partDir = path.join(dir, `${padOrder(part.sortOrder)}-${partName}`);
          fs.mkdirSync(partDir, { recursive: true });
        }
      }
      const indexPath = path.join(dir, 'index.md');
      fs.writeFileSync(indexPath, `${indexLines.join('\n')}\n`, 'utf8');
      files.push(indexPath);
      for (const { part, chapters } of sections) {
        for (const chapter of chapters) {
          const folder = part
            ? path.join(
                dir,
                `${padOrder(part.sortOrder)}-${safeFileName(part.title, '未分卷')}`,
                `${padOrder(chapter.sortOrder)}-${safeFileName(chapter.title, '未命名章节')}`,
              )
            : path.join(
                dir,
                '未分卷',
                `${padOrder(chapter.sortOrder)}-${safeFileName(chapter.title, '未命名章节')}`,
              );
          fs.mkdirSync(folder, { recursive: true });
          const scenes = scenesByChapter.get(chapter.id) ?? [];
          for (const scene of scenes) {
            const fileName = `${padOrder(scene.sortOrder)}-${safeFileName(scene.title, '未命名场景')}.md`;
            const filePath = path.join(folder, fileName);
            fs.writeFileSync(
              filePath,
              [`# ${scene.title}`, '', scene.contentMd.trim(), ''].join('\n'),
              'utf8',
            );
            files.push(filePath);
          }
        }
      }
      return { path: dir, files, format };
    }

    const lines: string[] = [`# ${detail.project.title}`, ''];
    for (const { part, chapters } of [
      ...detail.parts.map((part) => ({ part, chapters: chaptersByPart.get(part.id) ?? [] })),
      { part: null, chapters: chaptersByPart.get(null) ?? [] },
    ]) {
      if (part) lines.push(`## ${part.title}`, '');
      for (const chapter of chapters) {
        lines.push(`## ${chapter.title}`, '');
        for (const scene of scenesByChapter.get(chapter.id) ?? []) {
          if (format === 'txt') lines.push(scene.title, '', stripMarkdown(scene.contentMd), '');
          else lines.push(`### ${scene.title}`, '', scene.contentMd.trim(), '');
        }
      }
    }
    const filePath = path.join(dir, `${base}${scopeSuffix}.${format === 'txt' ? 'txt' : 'md'}`);
    fs.writeFileSync(filePath, `${lines.join('\n').trim()}\n`, 'utf8');
    files.push(filePath);
    return { path: dir, files, format };
  }

  codexSnapshot(projectId: string): WritingCodexSnapshot {
    this.assertProject(projectId);
    const entries = (
      this.db
        .prepare(
          `select * from writing_codex_entries where project_id = ?
           order by case kind when 'character' then 0 when 'location' then 1 when 'faction' then 2
           when 'concept' then 3 else 4 end, sort_order, name`,
        )
        .all(projectId) as unknown as CodexEntryRow[]
    ).map((row) => this.toCodexEntry(row));
    const relations = (
      this.db
        .prepare('select * from writing_codex_relations where project_id = ? order by created_at, id')
        .all(projectId) as unknown as CodexRelationRow[]
    ).map((row) => this.toCodexRelation(row));
    const links = (
      this.db
        .prepare('select * from writing_codex_scene_links where project_id = ? order by created_at, id')
        .all(projectId) as unknown as CodexLinkRow[]
    ).map((row) => this.toCodexLink(row));
    return { entries, relations, links, serverNow: nowIso() };
  }

  createCodexEntry(input: WritingCodexEntryCreateInput): WritingCodexSnapshot {
    this.assertProject(input.projectId);
    const now = nowIso();
    this.db
      .prepare(
        `insert into writing_codex_entries
         (id, project_id, kind, name, aliases, summary, details, custom, sort_order, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        input.projectId,
        codexKindOf(input.kind),
        requireText(input.name, MAX_TITLE, '设定名不能是空的。'),
        JSON.stringify(parseTags(input.aliases)),
        text(input.summary, MAX_SUMMARY),
        text(input.details, MAX_TEXT),
        JSON.stringify(jsonObject(input.custom)),
        this.nextSort('writing_codex_entries', input.projectId),
        now,
        now,
      );
    return this.codexSnapshot(input.projectId);
  }

  updateCodexEntry(input: WritingCodexEntryUpdateInput): WritingCodexSnapshot {
    const row = this.codexEntryRow(input.id);
    const now = nowIso();
    this.db
      .prepare(
        `update writing_codex_entries set kind = ?, name = ?, aliases = ?, summary = ?,
         details = ?, custom = ?, updated_at = ? where id = ?`,
      )
      .run(
        input.kind === undefined ? codexKindOf(row.kind) : codexKindOf(input.kind),
        input.name === undefined ? row.name : requireText(input.name, MAX_TITLE, '设定名不能是空的。'),
        input.aliases === undefined ? row.aliases : JSON.stringify(parseTags(input.aliases)),
        input.summary === undefined ? row.summary : text(input.summary, MAX_SUMMARY),
        input.details === undefined ? row.details : text(input.details, MAX_TEXT),
        input.custom === undefined ? row.custom : JSON.stringify(jsonObject(input.custom)),
        now,
        row.id,
      );
    return this.codexSnapshot(row.project_id);
  }

  deleteCodexEntry(id: string): WritingCodexSnapshot {
    const row = this.codexEntryRow(id);
    this.db.exec('begin');
    try {
      this.db.prepare('delete from writing_codex_relations where from_id = ? or to_id = ?').run(id, id);
      this.db.prepare('delete from writing_codex_scene_links where entry_id = ?').run(id);
      this.db.prepare('delete from writing_codex_entries where id = ?').run(id);
      this.db.exec('commit');
    } catch (error) {
      this.db.exec('rollback');
      throw error;
    }
    return this.codexSnapshot(row.project_id);
  }

  createCodexRelation(input: WritingCodexRelationCreateInput): WritingCodexSnapshot {
    this.assertProject(input.projectId);
    if (input.fromId === input.toId) throw new Error('关系两端不能是同一个条目。');
    const from = this.codexEntryRow(input.fromId);
    const to = this.codexEntryRow(input.toId);
    if (from.project_id !== input.projectId || to.project_id !== input.projectId) {
      throw new Error('关系两端必须属于同一本作品。');
    }
    const now = nowIso();
    this.db
      .prepare(
        `insert into writing_codex_relations
         (id, project_id, from_id, to_id, kind, description, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        input.projectId,
        input.fromId,
        input.toId,
        text(input.kind, 40, '相关'),
        text(input.description, 1000),
        now,
        now,
      );
    return this.codexSnapshot(input.projectId);
  }

  updateCodexRelation(input: WritingCodexRelationUpdateInput): WritingCodexSnapshot {
    const row = this.codexRelationRow(input.id);
    this.db
      .prepare('update writing_codex_relations set kind = ?, description = ?, updated_at = ? where id = ?')
      .run(
        input.kind === undefined ? row.kind : text(input.kind, 40, '相关'),
        input.description === undefined ? row.description : text(input.description, 1000),
        nowIso(),
        row.id,
      );
    return this.codexSnapshot(row.project_id);
  }

  deleteCodexRelation(id: string): WritingCodexSnapshot {
    const row = this.codexRelationRow(id);
    this.db.prepare('delete from writing_codex_relations where id = ?').run(id);
    return this.codexSnapshot(row.project_id);
  }

  linkCodexScene(input: WritingCodexLinkInput): WritingCodexSnapshot {
    this.assertProject(input.projectId);
    const entry = this.codexEntryRow(input.entryId);
    const scene = this.sceneRow(input.sceneId);
    if (entry.project_id !== input.projectId || scene.project_id !== input.projectId) {
      throw new Error('设定和场景必须属于同一本作品。');
    }
    const exists = this.db
      .prepare(
        'select id from writing_codex_scene_links where project_id = ? and entry_id = ? and scene_id = ?',
      )
      .get(input.projectId, input.entryId, input.sceneId) as { id?: string } | undefined;
    if (!exists) {
      this.db
        .prepare(
          `insert into writing_codex_scene_links (id, project_id, entry_id, scene_id, role, created_at)
           values (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          randomUUID(),
          input.projectId,
          input.entryId,
          input.sceneId,
          input.role === 'pov' ? 'pov' : 'mentioned',
          nowIso(),
        );
    }
    return this.codexSnapshot(input.projectId);
  }

  unlinkCodexScene(id: string): WritingCodexSnapshot {
    const row = this.db
      .prepare('select * from writing_codex_scene_links where id = ?')
      .get(id) as CodexLinkRow | undefined;
    if (!row) throw new Error('没有找到这条场景关联。');
    this.db.prepare('delete from writing_codex_scene_links where id = ?').run(id);
    return this.codexSnapshot(row.project_id);
  }

  plotSnapshot(projectId: string): WritingPlotSnapshot {
    this.assertProject(projectId);
    const plotlines = (
      this.db
        .prepare('select * from writing_plotlines where project_id = ? order by sort_order, id')
        .all(projectId) as unknown as PlotlineRow[]
    ).map((row) => this.toPlotline(row));
    const events = (
      this.db
        .prepare('select * from writing_plot_events where project_id = ? order by sort_order, id')
        .all(projectId) as unknown as PlotEventRow[]
    ).map((row) => this.toPlotEvent(row));
    return { plotlines, events, serverNow: nowIso() };
  }

  createPlotline(input: WritingPlotlineCreateInput): WritingPlotSnapshot {
    this.assertProject(input.projectId);
    const now = nowIso();
    this.db
      .prepare(
        `insert into writing_plotlines
         (id, project_id, title, kind, status, color, summary, sort_order, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        input.projectId,
        requireText(input.title, MAX_TITLE, '情节线标题不能是空的。'),
        plotlineKindOf(input.kind),
        plotlineStatusOf(input.status),
        text(input.color, 20),
        text(input.summary, MAX_SUMMARY),
        this.nextSort('writing_plotlines', input.projectId),
        now,
        now,
      );
    return this.plotSnapshot(input.projectId);
  }

  updatePlotline(input: WritingPlotlineUpdateInput): WritingPlotSnapshot {
    const row = this.plotlineRow(input.id);
    this.db
      .prepare(
        `update writing_plotlines set title = ?, kind = ?, status = ?, color = ?, summary = ?,
         updated_at = ? where id = ?`,
      )
      .run(
        input.title === undefined ? row.title : requireText(input.title, MAX_TITLE, '情节线标题不能是空的。'),
        input.kind === undefined ? plotlineKindOf(row.kind) : plotlineKindOf(input.kind),
        input.status === undefined ? plotlineStatusOf(row.status) : plotlineStatusOf(input.status),
        input.color === undefined ? row.color : text(input.color, 20),
        input.summary === undefined ? row.summary : text(input.summary, MAX_SUMMARY),
        nowIso(),
        row.id,
      );
    return this.plotSnapshot(row.project_id);
  }

  deletePlotline(id: string): WritingPlotSnapshot {
    const row = this.plotlineRow(id);
    this.db.exec('begin');
    try {
      this.db.prepare('delete from writing_plot_events where plotline_id = ?').run(id);
      this.db.prepare('delete from writing_plotlines where id = ?').run(id);
      this.db.exec('commit');
    } catch (error) {
      this.db.exec('rollback');
      throw error;
    }
    return this.plotSnapshot(row.project_id);
  }

  createPlotEvent(input: WritingPlotEventCreateInput): WritingPlotSnapshot {
    this.assertProject(input.projectId);
    const plotline = this.plotlineRow(input.plotlineId);
    if (plotline.project_id !== input.projectId) throw new Error('情节线不属于这本作品。');
    const scene = input.sceneId ? this.sceneRow(input.sceneId) : null;
    if (scene && scene.project_id !== input.projectId) throw new Error('场景不属于这本作品。');
    const chapter = input.chapterId ? this.chapterRow(input.chapterId) : null;
    if (chapter && chapter.project_id !== input.projectId) throw new Error('章节不属于这本作品。');
    const now = nowIso();
    this.db
      .prepare(
        `insert into writing_plot_events
         (id, project_id, plotline_id, chapter_id, scene_id, title, summary, status, sort_order, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        input.projectId,
        input.plotlineId,
        input.chapterId ?? scene?.chapter_id ?? null,
        input.sceneId ?? null,
        requireText(input.title, MAX_TITLE, '事件标题不能是空的。'),
        text(input.summary, MAX_SUMMARY),
        plotEventStatusOf(input.status),
        this.nextSort('writing_plot_events', input.projectId, 'plotline_id', input.plotlineId),
        now,
        now,
      );
    return this.plotSnapshot(input.projectId);
  }

  updatePlotEvent(input: WritingPlotEventUpdateInput): WritingPlotSnapshot {
    const row = this.plotEventRow(input.id);
    const scene = input.sceneId ? this.sceneRow(input.sceneId) : null;
    if (scene && scene.project_id !== row.project_id) throw new Error('场景不属于这本作品。');
    const chapter = input.chapterId ? this.chapterRow(input.chapterId) : null;
    if (chapter && chapter.project_id !== row.project_id) throw new Error('章节不属于这本作品。');
    this.db
      .prepare(
        `update writing_plot_events set chapter_id = ?, scene_id = ?, title = ?, summary = ?,
         status = ?, updated_at = ? where id = ?`,
      )
      .run(
        input.chapterId === undefined ? (scene?.chapter_id ?? row.chapter_id) : input.chapterId,
        input.sceneId === undefined ? row.scene_id : input.sceneId,
        input.title === undefined ? row.title : requireText(input.title, MAX_TITLE, '事件标题不能是空的。'),
        input.summary === undefined ? row.summary : text(input.summary, MAX_SUMMARY),
        input.status === undefined ? plotEventStatusOf(row.status) : plotEventStatusOf(input.status),
        nowIso(),
        row.id,
      );
    return this.plotSnapshot(row.project_id);
  }

  deletePlotEvent(id: string): WritingPlotSnapshot {
    const row = this.plotEventRow(id);
    this.db.prepare('delete from writing_plot_events where id = ?').run(id);
    return this.plotSnapshot(row.project_id);
  }
}
