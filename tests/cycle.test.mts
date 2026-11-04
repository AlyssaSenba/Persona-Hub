import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cycleCalendarEvents,
  cyclePromptLines,
  cycleReminders,
  cycleState,
  resolveCycleSettings,
  type CycleSettingsSource,
} from '../server/cycle.ts';

function settings(overrides: Partial<CycleSettingsSource> = {}): CycleSettingsSource {
  return {
    userGender: 'female',
    periodEnabled: null,
    periodReminderEnabled: null,
    periodCycleDays: 28,
    periodLengthDays: 5,
    periodLastStart: '2026-11-01',
    ...overrides,
  };
}

function at(year: number, month: number, day: number): Date {
  return new Date(year, month - 1, day, 12, 0, 0);
}

test('性别默认：女开、男隐藏、其他可见但关', () => {
  const female = resolveCycleSettings(settings());
  assert.equal(female.visible, true);
  assert.equal(female.enabled, true);
  assert.equal(female.reminders, true);

  const other = resolveCycleSettings(settings({ userGender: 'none' }));
  assert.equal(other.visible, true);
  assert.equal(other.enabled, false);
  assert.equal(other.reminders, false);

  const unspecified = resolveCycleSettings(settings({ userGender: 'unspecified' }));
  assert.equal(unspecified.visible, true);
  assert.equal(unspecified.enabled, false);

  const male = resolveCycleSettings(settings({ userGender: 'male', periodEnabled: true }));
  assert.equal(male.visible, false);
  assert.equal(male.enabled, false);
  assert.equal(male.reminders, false);
});

test('周期状态：经期第几天、下次日期、跨过旧预测', () => {
  const during = cycleState(settings(), at(2026, 11, 4));
  assert.equal(during.currentDay, 4);
  assert.equal(during.nextStart, '2026-11-29');
  assert.equal(during.daysUntilNext, 25);
  assert.equal(during.predictedStarts[0], '2026-11-29');

  const after = cycleState(settings(), at(2026, 12, 1));
  assert.equal(after.currentDay, null);
  assert.equal(after.nextStart, '2026-12-27');
  assert.equal(after.daysUntilNext, 26);

  const empty = cycleState(settings({ periodLastStart: '' }), at(2026, 11, 4));
  assert.equal(empty.nextStart, null);
  assert.equal(empty.currentDay, null);
});

test('日历生成实际经期和预计经期，不写用户事件', () => {
  const events = cycleCalendarEvents(
    settings(),
    '2026-11-01T00:00:00+08:00',
    '2026-12-31T00:00:00+08:00',
    at(2026, 11, 4),
  );
  assert.deepEqual(
    events.map((event) => [event.source, event.startAt, event.endAt, event.title]),
    [
      ['cycle', '2026-11-01', '2026-11-06', '经期'],
      ['cycle', '2026-11-29', '2026-12-04', '预计经期'],
      ['cycle', '2026-12-27', '2027-01-01', '预计经期'],
    ],
  );
  assert.equal(events.every((event) => event.allDay && event.category === 'health'), true);
});

test('提醒：预计前两天一次，经期每天一次', () => {
  const before = cycleReminders(settings(), at(2026, 11, 27));
  assert.equal(before.length, 1);
  assert.equal(before[0]?.kind, 'before');
  assert.match(before[0]?.text ?? '', /预计这两天/);

  const care = cycleReminders(settings(), at(2026, 11, 2));
  assert.equal(care.length, 1);
  assert.equal(care[0]?.kind, 'care');
  assert.match(care[0]?.text ?? '', /第 2 天/);

  assert.deepEqual(cycleReminders(settings(), at(2026, 11, 20)), []);
  assert.deepEqual(
    cycleReminders(settings({ periodReminderEnabled: false }), at(2026, 11, 2)),
    [],
  );
  assert.deepEqual(cycleReminders(settings({ userGender: 'male' }), at(2026, 11, 2)), []);
});

test('提示词摘要带状态、预测和边界', () => {
  const lines = cyclePromptLines(settings(), at(2026, 11, 4));
  assert.equal(lines.length, 1);
  assert.match(lines[0] ?? '', /经期第 4 天/);
  assert.match(lines[0] ?? '', /2026-11-29/);
  assert.match(lines[0] ?? '', /避孕/);

  const empty = cyclePromptLines(settings({ periodLastStart: '' }), at(2026, 11, 4));
  assert.match(empty[0] ?? '', /没有设置/);
  assert.deepEqual(cyclePromptLines(settings({ userGender: 'male' }), at(2026, 11, 4)), []);
});
