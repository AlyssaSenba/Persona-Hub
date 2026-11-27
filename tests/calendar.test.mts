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

test('单次例外：只改这一次，其他 occurrence 和主事件不变', () => {
  const f = fixture();
  try {
    const master = f.store.create(
      event({ title: '每周复盘', recurrence: 'weekly' }),
    );
    const feb = list(f.store, new Date(2026, 1, 1), new Date(2026, 2, 1));
    const target = feb.events.find((item) => item.occurrenceStart === '2026-02-14');
    assert.ok(target);

    f.store.update({
      id: master.id,
      scope: 'occurrence',
      occurrenceStart: target.occurrenceStart,
      title: '这次改到周日',
      startAt: '2026-02-15',
      endAt: '2026-02-16',
    });

    const after = list(f.store, new Date(2026, 1, 1), new Date(2026, 2, 1));
    assert.deepEqual(
      after.events.map((item) => [item.occurrenceStart, item.title, item.isException === true]),
      [
        ['2026-02-07', '每周复盘', false],
        ['2026-02-15', '这次改到周日', true],
        ['2026-02-21', '每周复盘', false],
        ['2026-02-28', '每周复盘', false],
      ],
    );
    const masterAfter = list(f.store, new Date(2026, 0, 30), new Date(2026, 1, 1));
    assert.equal(masterAfter.events[0]?.title, '每周复盘');
  } finally {
    f.close();
  }
});

test('单次删除：这次不出现，其他 occurrence 保留', () => {
  const f = fixture();
  try {
    const master = f.store.create(event({ title: '每周复盘', recurrence: 'weekly' }));
    f.store.remove({
      id: master.id,
      scope: 'occurrence',
      occurrenceStart: '2026-02-07',
    });
    const feb = list(f.store, new Date(2026, 1, 1), new Date(2026, 2, 1));
    assert.deepEqual(
      feb.events.map((item) => item.occurrenceStart),
      ['2026-02-14', '2026-02-21', '2026-02-28'],
    );
  } finally {
    f.close();
  }
});

test('此后所有：旧系列截断，新系列从这次开始', () => {
  const f = fixture();
  try {
    const master = f.store.create(event({ title: '每周复盘', recurrence: 'weekly' }));
    f.store.update({
      id: master.id,
      scope: 'following',
      occurrenceStart: '2026-02-14',
      title: '新系列',
      recurrence: 'weekly',
    });
    const snapshot = list(f.store, new Date(2026, 1, 1), new Date(2026, 2, 1));
    assert.deepEqual(
      snapshot.events.map((item) => [item.occurrenceStart, item.title]),
      [
        ['2026-02-07', '每周复盘'],
        ['2026-02-14', '新系列'],
        ['2026-02-21', '新系列'],
        ['2026-02-28', '新系列'],
      ],
    );
  } finally {
    f.close();
  }
});

test('此后所有删除 / 全部删除 / 有未来例外时拒绝拆分', () => {
  const f = fixture();
  try {
    const master = f.store.create(event({ title: '每周复盘', recurrence: 'weekly' }));
    f.store.update({
      id: master.id,
      scope: 'occurrence',
      occurrenceStart: '2026-02-21',
      title: '例外',
    });
    assert.throws(
      () =>
        f.store.update({
          id: master.id,
          scope: 'following',
          occurrenceStart: '2026-02-14',
          title: '新系列',
        }),
      /单次例外/,
    );

    f.store.remove({
      id: master.id,
      scope: 'following',
      occurrenceStart: '2026-02-14',
    });
    const afterTruncate = list(f.store, new Date(2026, 1, 1), new Date(2026, 2, 1));
    assert.deepEqual(
      afterTruncate.events.map((item) => item.occurrenceStart),
      ['2026-02-07'],
    );
    // 删除“此后所有”会清掉截断点之后的例外；再删全部后什么都不剩。
    f.store.remove({ id: master.id, scope: 'all' });
    assert.equal(list(f.store, new Date(2026, 0, 1), new Date(2026, 3, 1)).events.length, 0);
  } finally {
    f.close();
  }
});

test('删除重复日程缺 occurrenceStart 时拒绝，不静默删整条系列', () => {
  const f = fixture();
  try {
    const master = f.store.create(event({ title: '每周复盘', recurrence: 'weekly' }));
    assert.throws(() => f.store.remove({ id: master.id, scope: 'occurrence' }), /说明范围/);
    assert.throws(() => f.store.remove({ id: master.id, scope: 'following' }), /说明范围/);
    assert.ok(
      list(f.store, new Date(2026, 0, 1), new Date(2026, 3, 1)).events.length > 0,
      '拒绝后原系列还在',
    );
  } finally {
    f.close();
  }
});

test('日历提醒 12 小时内迟到会补发，超过 12 小时才静默', () => {
  const late = fixture();
  try {
    const now = new Date('2026-11-06T10:00:00');
    late.store.create(
      event({
        title: '两小时前',
        allDay: false,
        remindStart: true,
        remindBefore: 0,
        startAt: new Date(now.getTime() - 2 * 3_600_000).toISOString(),
        endAt: new Date(now.getTime() - 3_600_000).toISOString(),
      }),
    );
    assert.equal(late.store.takeDueReminders(now).length, 1);
  } finally {
    late.close();
  }

  const stale = fixture();
  try {
    const now = new Date('2026-11-06T10:00:00');
    stale.store.create(
      event({
        title: '十三小时前',
        allDay: false,
        remindStart: true,
        remindBefore: 0,
        startAt: new Date(now.getTime() - 13 * 3_600_000).toISOString(),
        endAt: new Date(now.getTime() - 12 * 3_600_000).toISOString(),
      }),
    );
    assert.equal(stale.store.takeDueReminders(now).length, 0);
  } finally {
    stale.close();
  }
});

test('日程提示词同时给出开始和结束时间', () => {
  const f = fixture();
  try {
    const start = new Date();
    start.setHours(8, 0, 0, 0);
    const end = new Date();
    end.setHours(9, 35, 0, 0);
    f.store.create(
      event({
        title: '学术英语',
        allDay: false,
        startAt: start.toISOString(),
        endAt: end.toISOString(),
      }),
    );

    const summary = f.store.summaryLines().join('\n');
    assert.match(summary, /08:00–09:35 学术英语/);
    assert.match(f.store.contextLine(), /08:00–09:35/);
  } finally {
    f.close();
  }
});

test('提前 5 天的提醒也会触发（扫描窗口覆盖最大 remindBefore）', () => {
  const f = fixture();
  try {
    const now = new Date('2026-11-06T10:00:00');
    const start = new Date(now.getTime() + 5 * 86_400_000);
    f.store.create(
      event({
        title: '提前五天',
        startAt: start.toISOString(),
        endAt: new Date(start.getTime() + 3_600_000).toISOString(),
        allDay: false,
        remindBefore: 5 * 24 * 60,
        remindStart: true,
      }),
    );

    const due = f.store.takeDueReminders(now);
    assert.equal(due.length, 1);
    assert.equal(due[0].kind, 'before');
    assert.equal(due[0].event.title, '提前五天');
  } finally {
    f.close();
  }
});
