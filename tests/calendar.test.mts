import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { CalendarEventInput } from '../src/shared/types.ts';
import { CalendarStore } from '../server/calendar-store.ts';
import { MemoryStore } from '../server/memory.ts';
import type { MemoryClient } from '../server/memory-client.ts';

interface Fixture {
  store: CalendarStore;
  close: () => void;
}

function fixture(): Fixture {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-calendar-'));
  const memory = new MemoryStore(dir);
  const client = { ingest: () => undefined } as unknown as MemoryClient;
  const store = new CalendarStore(memory, client);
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

function event(input: Record<string, unknown>): CalendarEventInput {
  return {
    title: '测试事件',
    startAt: '2026-01-31',
    endAt: '2026-02-01',
    allDay: true,
    category: 'personal',
    recurrence: 'none',
    ...input,
  } as unknown as CalendarEventInput;
}

function list(store: CalendarStore, start: Date, end: Date) {
  return store.list(start.toISOString(), end.toISOString());
}

test('全天事件按日期半开区间，不在结束日重复出现', () => {
  const f = fixture();
  try {
    f.store.create(event({}));
    const endDay = list(f.store, new Date(2026, 1, 1, 0, 0), new Date(2026, 1, 2, 0, 0));
    assert.equal(endDay.events.length, 0);
    const startDay = list(f.store, new Date(2026, 0, 31, 0, 0), new Date(2026, 1, 1, 0, 0));
    assert.equal(startDay.events.length, 1);
  } finally {
    f.close();
  }
});

test('每周重复从 1 月 31 日展开到 2 月的 7/14/21/28 日', () => {
  const f = fixture();
  try {
    f.store.create(event({ recurrence: 'weekly' }));
    const snapshot = list(f.store, new Date(2026, 1, 1, 0, 0), new Date(2026, 2, 1, 0, 0));
    assert.deepEqual(
      snapshot.events.map((item) => item.occurrenceStart),
      ['2026-02-07', '2026-02-14', '2026-02-21', '2026-02-28'],
    );
  } finally {
    f.close();
  }
});

test('每月 31 日：2 月没有 31 日就跳过，不滚到 3 月', () => {
  const f = fixture();
  try {
    f.store.create(event({ recurrence: 'monthly' }));
    const snapshot = list(f.store, new Date(2026, 1, 1, 0, 0), new Date(2026, 3, 1, 0, 0));
    assert.deepEqual(
      snapshot.events.map((item) => item.occurrenceStart),
      ['2026-03-31'],
    );
  } finally {
    f.close();
  }
});

test('recurrenceUntil 截止日之后不再展开', () => {
  const f = fixture();
  try {
    f.store.create(event({ recurrence: 'weekly', recurrenceUntil: '2026-02-14' }));
    const snapshot = list(f.store, new Date(2026, 1, 1, 0, 0), new Date(2026, 2, 1, 0, 0));
    assert.deepEqual(
      snapshot.events.map((item) => item.occurrenceStart),
      ['2026-02-07', '2026-02-14'],
    );
  } finally {
    f.close();
  }
});

test('定时事件用本地日期查询，不因 UTC 偏移跑到前一天', () => {
  const f = fixture();
  try {
    f.store.create(
      event({
        title: '晚间会议',
        startAt: '2026-11-04T21:00:00+08:00',
        endAt: '2026-11-04T22:00:00+08:00',
        allDay: false,
      }),
    );
    const snapshot = list(f.store, new Date(2026, 10, 4, 0, 0), new Date(2026, 10, 5, 0, 0));
    assert.equal(snapshot.events.length, 1);
    assert.equal(new Date(snapshot.events[0].occurrenceStart).getDate(), 4);
  } finally {
    f.close();
  }
});
