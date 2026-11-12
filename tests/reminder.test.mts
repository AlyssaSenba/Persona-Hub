import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MemoryStore } from '../server/memory.ts';
import { ScheduleStore } from '../server/schedule-store.ts';

interface Fixture {
  store: ScheduleStore;
  close: () => void;
}

function fixture(): Fixture {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-remind-'));
  const memory = new MemoryStore(dir);
  // takeDueReminders 不用 client；这里只测到点判定和静默窗口。
  const store = new ScheduleStore(memory, null as never);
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

test('到点提醒：12 小时内的迟到照常补发，超过 12 小时静默', () => {
  const f = fixture();
  try {
    const now = new Date('2026-11-13T01:30:00.000Z');
    f.store.create({
      title: '晚一小时',
      dueAt: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
      remind: true,
    });
    f.store.create({
      title: '晚十三小时',
      dueAt: new Date(now.getTime() - 13 * 60 * 60 * 1000).toISOString(),
      remind: true,
    });
    f.store.create({
      title: '还没到',
      dueAt: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
      remind: true,
    });

    const due = f.store.takeDueReminders(now);
    assert.deepEqual(
      due.map((task) => task.title),
      ['晚一小时'],
    );
    // 已经标记过，不会重复补发。
    assert.equal(f.store.takeDueReminders(now).length, 0);
  } finally {
    f.close();
  }
});
