import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { CycleStore } from '../server/cycle-store.ts';
import { MemoryStore } from '../server/memory.ts';

interface Fixture {
  store: CycleStore;
  close: () => void;
}

function fixture(): Fixture {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-cycle-'));
  const memory = new MemoryStore(dir);
  const store = new CycleStore(memory);
  return {
    store,
    close: () => {
      try {
        memory.connection.close();
      } catch {
        // 已关闭
      }
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('cycle_periods：补录、按开始日倒序、最近一次开始日', () => {
  const f = fixture();
  try {
    assert.equal(f.store.count(), 0);
    assert.equal(f.store.latestStart(), '');

    f.store.add({ startDate: '2026-10-01', endDate: '2026-10-05', note: ' 正常 ' });
    f.store.add({ startDate: '2026-10-29' });

    const periods = f.store.list();
    assert.deepEqual(
      periods.map((period) => [period.startDate, period.endDate, period.note]),
      [
        ['2026-10-29', '', ''],
        ['2026-10-01', '2026-10-05', '正常'],
      ],
    );
    assert.equal(periods.every((period) => period.source === 'manual'), true);
    assert.equal(f.store.latestStart(), '2026-10-29');
    assert.equal(f.store.count(), 2);
  } finally {
    f.close();
  }
});

test('cycle_periods：重复开始日、结束日早于开始日、超长经期都拒绝', () => {
  const f = fixture();
  try {
    f.store.add({ startDate: '2026-10-01' });
    assert.throws(() => f.store.add({ startDate: '2026-10-01' }), /已经有一条/);
    assert.throws(() => f.store.add({ startDate: '2026-10-10', endDate: '2026-10-09' }), /不能早于/);
    assert.throws(() => f.store.add({ startDate: '2026-10-10', endDate: '2026-11-10' }), /最多 15 天/);
    assert.throws(() => f.store.add({ startDate: '不是日期' }), /YYYY-MM-DD/);
  } finally {
    f.close();
  }
});

test('cycle_periods：修改开始日/结束日/备注，结束日可清空', () => {
  const f = fixture();
  try {
    const created = f.store.add({ startDate: '2026-10-01', endDate: '2026-10-05' });
    const updated = f.store.update({
      id: created.id,
      startDate: '2026-10-02',
      endDate: '2026-10-06',
      note: '改过',
    });
    assert.equal(updated.startDate, '2026-10-02');
    assert.equal(updated.endDate, '2026-10-06');
    assert.equal(updated.note, '改过');

    const cleared = f.store.update({ id: created.id, endDate: null });
    assert.equal(cleared.endDate, '');
    assert.equal(cleared.startDate, '2026-10-02');

    f.store.add({ startDate: '2026-11-01' });
    assert.throws(() => f.store.update({ id: created.id, startDate: '2026-11-01' }), /已经有一条/);
  } finally {
    f.close();
  }
});

test('cycle_periods：单条删除、全部清空、旧数据只迁移一次', () => {
  const f = fixture();
  try {
    assert.equal(f.store.seedLegacy('2026-09-01')?.startDate, '2026-09-01');
    assert.equal(f.store.list()[0]?.source, 'legacy');
    // 已有历史时不再迁移，避免覆盖用户补录的数据。
    assert.equal(f.store.seedLegacy('2026-08-01'), null);
    assert.equal(f.store.count(), 1);

    const extra = f.store.add({ startDate: '2026-10-01' });
    f.store.remove(extra.id);
    assert.equal(f.store.count(), 1);
    assert.throws(() => f.store.remove(extra.id), /没有找到/);

    assert.equal(f.store.clear(), 1);
    assert.equal(f.store.count(), 0);
    assert.equal(f.store.latestStart(), '');
  } finally {
    f.close();
  }
});
