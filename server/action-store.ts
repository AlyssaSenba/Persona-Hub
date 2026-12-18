import { randomUUID } from 'node:crypto';
import type { ActionKind, ActionRecord, ActionStatus } from '../src/shared/types.ts';
import type { ActionDraft } from './actions.ts';
import type { MemoryStore } from './memory.ts';

interface ActionRow {
  id: string;
  kind: string;
  status: string;
  preview: string;
  payload_json: string;
  result_json: string | null;
  error: string;
  created_at: string;
  updated_at: string;
}

const KINDS: ActionKind[] = [
  'create_task',
  'complete_task',
  'reschedule_task',
  'delete_task',
  'create_calendar_event',
  'update_calendar_event',
  'delete_calendar_event',
  'save_memory',
  'update_cycle',
  'create_goal',
  'unknown',
];
const STATUSES: ActionStatus[] = ['proposed', 'executing', 'interrupted', 'confirmed', 'cancelled', 'failed'];

function parseJson(value: string | null): Record<string, unknown> | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * 行动账本：AI 提议的本地操作先落库为 proposed，用户确认后才执行；
 * 确认/取消/失败都留痕，聊天提示词只引用 confirmed 的记录。
 */
export class ActionStore {
  private readonly memory: MemoryStore;

  constructor(memory: MemoryStore) {
    this.memory = memory;
    this.memory.connection.exec(`
      create table if not exists action_log(
        id text primary key,
        kind text not null,
        status text not null,
        preview text not null,
        payload_json text not null,
        result_json text,
        error text not null default '',
        created_at text not null,
        updated_at text not null
      );
      create index if not exists action_log_created on action_log(created_at);
    `);
    // 进程在“执行中”崩溃时，副作用可能已经发生（例如任务已建）。启动时保留为 interrupted，
    // 与普通 failed 分开；这类记录不能再确认或重放，需要用户先核对实际状态。
    this.memory.connection
      .prepare(
        `update action_log set status = 'interrupted', error = ?, updated_at = ? where status = 'executing'`,
      )
      .run(
        '上次执行被中断，无法确认是否已生效；请先在任务/日程里核对，再重新操作。',
        new Date().toISOString(),
      );
  }

  private rowToAction(row: ActionRow): ActionRecord {
    return {
      id: row.id,
      kind: KINDS.includes(row.kind as ActionKind) ? (row.kind as ActionKind) : 'unknown',
      status: STATUSES.includes(row.status as ActionStatus)
        ? (row.status as ActionStatus)
        : 'failed',
      preview: row.preview ?? '',
      payload: parseJson(row.payload_json) ?? {},
      result: parseJson(row.result_json),
      error: row.error ?? '',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private getRow(id: string): ActionRow | null {
    const row = this.memory.connection
      .prepare('select * from action_log where id = ?')
      .get(id) as unknown as ActionRow | undefined;
    return row ?? null;
  }

  get(id: string): ActionRecord | null {
    const row = this.getRow(String(id ?? ''));
    return row ? this.rowToAction(row) : null;
  }

  list(limit = 20): ActionRecord[] {
    const safe = Math.min(100, Math.max(1, Math.round(Number(limit) || 20)));
    const rows = this.memory.connection
      .prepare('select * from action_log order by created_at desc, rowid desc limit ?')
      .all(safe) as unknown as ActionRow[];
    return rows.map((row) => this.rowToAction(row));
  }

  count(): number {
    const row = this.memory.connection
      .prepare('select count(*) as count from action_log')
      .get() as { count?: number };
    return Number(row.count) || 0;
  }

  /**
   * 同一件事最近是否已经提过/建过（同标题 + 同到期，默认 24 小时内）。
   * 用来拦住模型对同一句“提醒我……”反复提议，避免一次对话里冒出三张一样的卡。
   */
  hasRecentDuplicate(
    kind: ActionKind,
    payload: { title?: unknown; dueAt?: unknown } | undefined,
    withinHours = 24,
  ): boolean {
    const title = String(payload?.title ?? '').trim();
    if (!title) return false;
    const dueAt = String(payload?.dueAt ?? '').trim();
    const since = new Date(Date.now() - withinHours * 3_600_000).toISOString();
    const row = this.memory.connection
      .prepare(
        `select 1 as hit from action_log
          where kind = ? and status in ('proposed', 'executing', 'interrupted', 'confirmed') and created_at >= ?
            and json_extract(payload_json, '$.title') = ?
            and (? = '' or json_extract(payload_json, '$.dueAt') = ?)
          limit 1`,
      )
      .get(kind, since, title, dueAt, dueAt) as { hit?: number } | undefined;
    return Boolean(row?.hit);
  }

  propose(draft: ActionDraft): ActionRecord {
    const now = new Date().toISOString();
    const id = randomUUID();
    this.memory.connection
      .prepare(
        `insert into action_log(id, kind, status, preview, payload_json, result_json, error, created_at, updated_at)
         values (?, ?, 'proposed', ?, ?, null, '', ?, ?)`,
      )
      .run(id, draft.kind, draft.preview, JSON.stringify(draft.payload), now, now);
    this.prune();
    return this.rowToAction(this.getRow(id)!);
  }

  /** 模型参数不合法时也留一条失败记录，避免“AI 说要做事但什么都没发生”。 */
  recordFailure(kind: ActionKind, error: string): ActionRecord {
    const now = new Date().toISOString();
    const id = randomUUID();
    this.memory.connection
      .prepare(
        `insert into action_log(id, kind, status, preview, payload_json, result_json, error, created_at, updated_at)
         values (?, ?, 'failed', ?, '{}', null, ?, ?, ?)`,
      )
      .run(id, kind, `没有执行：${error.slice(0, 200)}`, error.slice(0, 500), now, now);
    this.prune();
    return this.rowToAction(this.getRow(id)!);
  }

  /**
   * 确认的第一步：原子地把 proposed 改成 executing。返回 null 表示已被处理过，
   * 调用方不能再执行副作用（防止双击/重试重复建任务）。
   */
  beginConfirm(id: string): ActionRecord | null {
    const row = this.getRow(String(id ?? ''));
    if (!row) return null;
    const result = this.memory.connection
      .prepare(
        `update action_log set status = 'executing', updated_at = ? where id = ? and status = 'proposed'`,
      )
      .run(new Date().toISOString(), row.id);
    if (Number(result.changes) === 0) return null;
    return this.rowToAction(this.getRow(row.id)!);
  }

  markConfirmed(id: string, result: Record<string, unknown>): ActionRecord {
    const row = this.getRow(id);
    if (!row) throw new Error('找不到这条行动记录。');
    if (row.status !== 'proposed' && row.status !== 'executing') {
      throw new Error('这个行动已经处理过了。');
    }
    this.memory.connection
      .prepare(
        `update action_log set status = 'confirmed', result_json = ?, error = '', updated_at = ?
         where id = ? and status in ('proposed','executing')`,
      )
      .run(JSON.stringify(result), new Date().toISOString(), row.id);
    return this.rowToAction(this.getRow(row.id)!);
  }

  markCancelled(id: string): ActionRecord {
    const row = this.getRow(id);
    if (!row) throw new Error('找不到这条行动记录。');
    if (row.status !== 'proposed') throw new Error('这个行动已经处理过了。');
    this.memory.connection
      .prepare(
        `update action_log set status = 'cancelled', updated_at = ? where id = ?`,
      )
      .run(new Date().toISOString(), row.id);
    return this.rowToAction(this.getRow(row.id)!);
  }

  markFailed(id: string, error: string): ActionRecord {
    const row = this.getRow(id);
    if (!row) throw new Error('找不到这条行动记录。');
    this.memory.connection
      .prepare(
        `update action_log set status = 'failed', error = ?, updated_at = ?
         where id = ? and status in ('proposed','executing')`,
      )
      .run(error.slice(0, 500), new Date().toISOString(), row.id);
    return this.rowToAction(this.getRow(row.id)!);
  }

  recentConfirmed(limit = 5): ActionRecord[] {
    const safe = Math.min(20, Math.max(1, Math.round(Number(limit) || 5)));
    const rows = this.memory.connection
      .prepare(
        `select * from action_log where status = 'confirmed' order by created_at desc, rowid desc limit ?`,
      )
      .all(safe) as unknown as ActionRow[];
    return rows.map((row) => this.rowToAction(row));
  }

  /** 账本最多保留 200 条，避免无限增长。 */
  private prune(): void {
    this.memory.connection
      .prepare(
        `delete from action_log where id not in (
           select id from action_log order by created_at desc, rowid desc limit 200
         )`,
      )
      .run();
  }
}
