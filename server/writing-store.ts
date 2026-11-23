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
  WritingExportFormat,
  WritingExportInput,
  WritingExportResult,
  WritingKind,
  WritingPart,
  WritingPartCreateInput,
  WritingPartUpdateInput,
  WritingPlanningState,
  WritingProject,
  WritingProjectCreateInput,
  WritingProjectDetail,
  WritingProjectStatus,
  WritingProjectUpdateInput,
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
  planning_state: string;
  status: string;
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

export class WritingStore {
  private readonly memory: MemoryStore;
  private readonly dataDir: string;

  constructor(memory: MemoryStore, dataDir: string) {
    this.memory = memory;
    this.dataDir = dataDir;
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
        color text not null default '',
        summary text not null default '',
        archived_at text,
        created_at text not null,
        updated_at text not null
      );
      create index if not exists writing_projects_updated on writing_projects(updated_at desc);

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
      create index if not exists writing_beats_scene on writing_beats(scene_id, sort_order);
    `);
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
      planningState: planningOf(row.planning_state),
      status: sceneStatusOf(row.status),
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
    ).map((row) => this.toChapter(row));
    const scenes = (
      this.db
        .prepare('select * from writing_scenes where project_id = ? order by sort_order, id')
        .all(projectId) as unknown as SceneRow[]
    ).map((row) => this.toScene(row));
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
    return [`写作房间：${lines.join('；')}。`];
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
      color: text(input.color, 20),
      summary: text(input.summary, MAX_SUMMARY),
      archived_at: null,
      created_at: now,
      updated_at: now,
    };
    this.db
      .prepare(
        `insert into writing_projects(
          id, title, kind, status, target_words, color, summary, archived_at, created_at, updated_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        project.id,
        project.title,
        project.kind,
        project.status,
        project.target_words,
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
          title = ?, kind = ?, status = ?, target_words = ?, color = ?, summary = ?, updated_at = ?
         where id = ?`,
      )
      .run(
        title,
        input.kind === undefined ? current.kind : kindOf(input.kind),
        input.status === undefined ? current.status : statusOf(input.status),
        input.targetWords === undefined
          ? Number(current.target_words) || 0
          : Math.max(0, Math.round(Number(input.targetWords) || 0)),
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
      this.db.prepare('delete from writing_beats where project_id = ?').run(id);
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
        `update writing_chapters set part_id = ?, title = ?, synopsis = ?, updated_at = ? where id = ?`,
      )
      .run(
        partId,
        title,
        input.synopsis === undefined ? current.synopsis : text(input.synopsis, MAX_SUMMARY),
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
          title = ?, synopsis = ?, planning_state = ?, status = ?, updated_at = ?
         where id = ?`,
      )
      .run(
        title,
        input.synopsis === undefined ? current.synopsis : text(input.synopsis, MAX_SUMMARY),
        input.planningState === undefined
          ? planningOf(current.planning_state)
          : planningOf(input.planningState),
        input.status === undefined ? sceneStatusOf(current.status) : sceneStatusOf(input.status),
        nowIso(),
        input.id,
      );
    return this.detail(current.project_id);
  }

  saveScene(input: WritingSceneSaveInput): WritingScene {
    const current = this.sceneRow(input.id);
    const contentMd = String(input.contentMd ?? '').slice(0, MAX_TEXT);
    const wordCount = countWritingWords(contentMd);
    const now = nowIso();
    this.db
      .prepare(
        `update writing_scenes set content_md = ?, word_count = ?, updated_at = ? where id = ?`,
      )
      .run(contentMd, wordCount, now, input.id);
    this.db
      .prepare('update writing_projects set updated_at = ? where id = ?')
      .run(now, current.project_id);
    return this.toScene(this.sceneRow(input.id));
  }

  deleteScene(id: string): WritingProjectDetail {
    const current = this.sceneRow(id);
    this.db.exec('begin immediate');
    try {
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
    const table =
      input.entity === 'part'
        ? 'writing_parts'
        : input.entity === 'chapter'
          ? 'writing_chapters'
          : input.entity === 'scene'
            ? 'writing_scenes'
            : 'writing_beats';
    const now = nowIso();
    this.db.exec('begin immediate');
    try {
      input.ids.forEach((id, index) => {
        const row = this.db.prepare(`select project_id from ${table} where id = ?`).get(id) as
          | { project_id?: string }
          | undefined;
        if (!row || row.project_id !== input.projectId) {
          throw new Error('排序里有不属于这本作品的条目。');
        }
        this.db
          .prepare(`update ${table} set sort_order = ?, updated_at = ? where id = ?`)
          .run(index + 1, now, id);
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
    const detail = this.getProject(projectId);
    const format: WritingExportFormat =
      input.format === 'markdown-single' || input.format === 'txt'
        ? input.format
        : 'markdown-dir';
    const root = path.join(this.dataDir, 'exports', 'writing');
    fs.mkdirSync(root, { recursive: true });
    const base = safeFileName(detail.project.title, '未命名作品');
    const dir = path.join(root, `${base}-${stamp()}`);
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
    const filePath = path.join(dir, `${base}.${format === 'txt' ? 'txt' : 'md'}`);
    fs.writeFileSync(filePath, `${lines.join('\n').trim()}\n`, 'utf8');
    files.push(filePath);
    return { path: dir, files, format };
  }
}
