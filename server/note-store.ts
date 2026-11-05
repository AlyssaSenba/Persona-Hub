import { randomUUID } from 'node:crypto';
import type { Note, NoteCreateInput, NoteUpdateInput } from '../src/shared/types.ts';
import { NOTE_MAX_LENGTH, isSensitiveNote, normalizeNoteText } from './notes.ts';
import type { MemoryStore } from './memory.ts';

interface NoteRow {
  id: string;
  text: string;
  visible: number;
  sensitive: number;
  created_at: string;
  updated_at: string;
}

function assertText(value: unknown): string {
  const raw = String(value ?? '').replace(/\r\n/g, '\n').trim();
  if (!raw) throw new Error('随记不能是空的。');
  if ([...raw].length > NOTE_MAX_LENGTH) throw new Error(`随记最多 ${NOTE_MAX_LENGTH} 字。`);
  return normalizeNoteText(raw);
}

function toVisible(value: unknown): boolean {
  return value === undefined ? true : Boolean(value);
}

/**
 * 随记：真相源就是这一张表（不生成记忆卡片、不写 FTS）。
 * “不被看见”的随记只在这里，聊天提示词只读 visible=1 的行，从根上避免泄漏。
 */
export class NoteStore {
  private readonly memory: MemoryStore;

  constructor(memory: MemoryStore) {
    this.memory = memory;
    this.memory.connection.exec(`
      create table if not exists notes(
        id text primary key,
        text text not null,
        visible integer not null default 1,
        sensitive integer not null default 0,
        created_at text not null,
        updated_at text not null
      );
      create index if not exists notes_created on notes(created_at);
    `);
  }

  private rowToNote(row: NoteRow): Note {
    return {
      id: row.id,
      text: row.text,
      visible: Boolean(row.visible),
      sensitive: Boolean(row.sensitive),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private getRow(id: string): NoteRow | null {
    const row = this.memory.connection
      .prepare('select * from notes where id = ?')
      .get(id) as unknown as NoteRow | undefined;
    return row ?? null;
  }

  /** 全部随记（本地界面用），最新在前。 */
  list(): Note[] {
    const rows = this.memory.connection
      .prepare('select * from notes order by created_at desc, rowid desc')
      .all() as unknown as NoteRow[];
    return rows.map((row) => this.rowToNote(row));
  }

  /** 只给提示词用：隐藏随记不会出现在这里。 */
  visible(): Note[] {
    const rows = this.memory.connection
      .prepare('select * from notes where visible = 1 order by created_at desc, rowid desc')
      .all() as unknown as NoteRow[];
    return rows.map((row) => this.rowToNote(row));
  }

  count(): { total: number; visible: number } {
    const row = this.memory.connection
      .prepare('select count(*) as total, sum(visible) as visible from notes')
      .get() as { total?: number; visible?: number } | undefined;
    return { total: Number(row?.total) || 0, visible: Number(row?.visible) || 0 };
  }

  create(input: NoteCreateInput): Note {
    const text = assertText(input?.text);
    const visible = toVisible(input?.visible);
    const now = new Date().toISOString();
    const id = randomUUID();
    this.memory.connection
      .prepare(
        `insert into notes(id, text, visible, sensitive, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, text, visible ? 1 : 0, isSensitiveNote(text) ? 1 : 0, now, now);
    return this.rowToNote(this.getRow(id)!);
  }

  /** 改正文会重新判断敏感；改可见性只影响后续轮次（提示词每轮重读），不保留旧索引。 */
  update(input: NoteUpdateInput): Note {
    const row = this.getRow(String(input?.id ?? ''));
    if (!row) throw new Error('没有找到这条随记，可能已经被删除了。');
    const text = input.text === undefined ? row.text : assertText(input.text);
    const visible = input.visible === undefined ? Boolean(row.visible) : Boolean(input.visible);
    this.memory.connection
      .prepare(
        'update notes set text = ?, visible = ?, sensitive = ?, updated_at = ? where id = ?',
      )
      .run(
        text,
        visible ? 1 : 0,
        isSensitiveNote(text) ? 1 : 0,
        new Date().toISOString(),
        row.id,
      );
    return this.rowToNote(this.getRow(row.id)!);
  }

  /** 硬删除：没有软删除副本、没有索引、没有记忆卡片。 */
  remove(id: string): void {
    const row = this.getRow(String(id ?? ''));
    if (!row) throw new Error('没有找到这条随记，可能已经被删除了。');
    this.memory.connection.prepare('delete from notes where id = ?').run(row.id);
  }
}
