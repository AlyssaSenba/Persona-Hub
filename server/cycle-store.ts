import { randomUUID } from 'node:crypto';
import type { CyclePeriod, CyclePeriodInput, CyclePeriodUpdateInput } from '../src/shared/types.ts';
import { PERIOD_MAX_DAYS, daysBetween, isDateKey } from './cycle.ts';
import type { MemoryStore } from './memory.ts';

interface CycleRow {
  id: string;
  start_date: string;
  end_date: string;
  note: string;
  source: string;
  created_at: string;
  updated_at: string;
}

const NOTE_MAX_LENGTH = 200;

function normalizeNote(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NOTE_MAX_LENGTH);
}

function assertStartDate(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!isDateKey(text)) throw new Error('开始日必须是 YYYY-MM-DD 的有效日期。');
  const year = Number(text.slice(0, 4));
  if (year < 2000 || year > 2100) throw new Error('开始日的年份需要在 2000–2100 之间。');
  return text;
}

/** 结束日可留空；填了就必须不早于开始日，且不超过单次经期上限。 */
function normalizeEndDate(value: unknown, startDate: string): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (!isDateKey(text)) throw new Error('结束日必须是 YYYY-MM-DD 的有效日期。');
  const length = daysBetween(startDate, text) + 1;
  if (length < 1) throw new Error('结束日不能早于开始日。');
  if (length > PERIOD_MAX_DAYS) {
    throw new Error(`一次经期最多 ${PERIOD_MAX_DAYS} 天；请检查开始日和结束日。`);
  }
  return text;
}

/**
 * 经期历史：一次经期一条记录，存在 memory.sqlite 的 cycle_periods 表。
 * 预测不读这张表之外的持久状态；用户可补录/修改/删除。
 */
export class CycleStore {
  private readonly memory: MemoryStore;

  constructor(memory: MemoryStore) {
    this.memory = memory;
    this.memory.connection.exec(`
      create table if not exists cycle_periods(
        id text primary key,
        start_date text not null,
        end_date text not null default '',
        note text not null default '',
        source text not null default 'manual',
        created_at text not null,
        updated_at text not null
      );
      create unique index if not exists cycle_periods_start on cycle_periods(start_date);
    `);
  }

  private rowToPeriod(row: CycleRow): CyclePeriod {
    return {
      id: row.id,
      startDate: row.start_date,
      endDate: row.end_date ?? '',
      note: row.note ?? '',
      source: row.source === 'legacy' ? 'legacy' : 'manual',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /** 最近在前，方便界面展示；预测函数会自己按开始日升序排。 */
  list(): CyclePeriod[] {
    const rows = this.memory.connection
      .prepare('select * from cycle_periods order by start_date desc, id asc')
      .all() as unknown as CycleRow[];
    return rows.map((row) => this.rowToPeriod(row));
  }

  count(): number {
    const row = this.memory.connection
      .prepare('select count(*) as count from cycle_periods')
      .get() as { count?: number };
    return Number(row.count) || 0;
  }

  /** 最近一次经期开始日；没有记录时返回空字符串。 */
  latestStart(): string {
    const row = this.memory.connection
      .prepare('select start_date from cycle_periods order by start_date desc limit 1')
      .get() as { start_date?: string } | undefined;
    return row?.start_date ?? '';
  }

  private getRow(id: string): CycleRow | null {
    const row = this.memory.connection
      .prepare('select * from cycle_periods where id = ?')
      .get(id) as unknown as CycleRow | undefined;
    return row ?? null;
  }

  private startTaken(startDate: string, exceptId = ''): boolean {
    const row = this.memory.connection
      .prepare('select id from cycle_periods where start_date = ?')
      .get(startDate) as { id?: string } | undefined;
    return Boolean(row?.id) && row?.id !== exceptId;
  }

  add(input: CyclePeriodInput): CyclePeriod {
    const startDate = assertStartDate(input?.startDate);
    const endDate = normalizeEndDate(input?.endDate, startDate);
    if (this.startTaken(startDate)) {
      throw new Error(`${startDate} 已经有一条经期记录了；直接修改那一条就行。`);
    }
    const now = new Date().toISOString();
    const id = randomUUID();
    this.memory.connection
      .prepare(
        `insert into cycle_periods(id, start_date, end_date, note, source, created_at, updated_at)
         values (?, ?, ?, ?, 'manual', ?, ?)`,
      )
      .run(id, startDate, endDate, normalizeNote(input?.note), now, now);
    return this.rowToPeriod(this.getRow(id)!);
  }

  /** 修改开始日/结束日/备注；结束日传 null 或空字符串表示清空。 */
  update(input: CyclePeriodUpdateInput): CyclePeriod {
    const row = this.getRow(String(input?.id ?? ''));
    if (!row) throw new Error('没有找到这条经期记录，可能已经被删除了。');
    const startDate = input.startDate === undefined ? row.start_date : assertStartDate(input.startDate);
    const endDate =
      input.endDate === undefined
        ? row.end_date
        : input.endDate === null
          ? ''
          : normalizeEndDate(input.endDate, startDate);
    // 只改开始日、不动结束日时，也要重新校验结束日。
    const safeEnd = endDate ? normalizeEndDate(endDate, startDate) : '';
    if (this.startTaken(startDate, row.id)) {
      throw new Error(`${startDate} 已经有一条经期记录了。`);
    }
    this.memory.connection
      .prepare(
        'update cycle_periods set start_date = ?, end_date = ?, note = ?, updated_at = ? where id = ?',
      )
      .run(
        startDate,
        safeEnd,
        input.note === undefined ? row.note : normalizeNote(input.note),
        new Date().toISOString(),
        row.id,
      );
    return this.rowToPeriod(this.getRow(row.id)!);
  }

  remove(id: string): void {
    const row = this.getRow(String(id ?? ''));
    if (!row) throw new Error('没有找到这条经期记录，可能已经被删除了。');
    this.memory.connection.prepare('delete from cycle_periods where id = ?').run(row.id);
  }

  /** 清除全部历史记录（“清除经期记录”按钮）。 */
  clear(): number {
    const row = this.memory.connection
      .prepare('select count(*) as count from cycle_periods')
      .get() as { count?: number };
    const count = Number(row.count) || 0;
    this.memory.connection.prepare('delete from cycle_periods').run();
    return count;
  }

  /**
   * 旧版只存“最近一次开始日”（settings.periodLastStart）。
   * 表为空时迁移成一条 legacy 记录；已有历史就什么都不做，避免覆盖用户补录的数据。
   */
  seedLegacy(lastStart: string): CyclePeriod | null {
    if (this.count() > 0) return null;
    if (!isDateKey(lastStart)) return null;
    const now = new Date().toISOString();
    const id = randomUUID();
    this.memory.connection
      .prepare(
        `insert into cycle_periods(id, start_date, end_date, note, source, created_at, updated_at)
         values (?, ?, '', '从旧版“最近一次开始日”迁移', 'legacy', ?, ?)`,
      )
      .run(id, lastStart, now, now);
    return this.rowToPeriod(this.getRow(id)!);
  }
}
