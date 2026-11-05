import assert from 'node:assert/strict';
import test from 'node:test';
import type { CyclePeriod } from '../src/shared/types.ts';
import {
  cycleCalendarEvents,
  cyclePromptLines,
  cycleReminders,
  cycleState,
  cycleStats,
  median,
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
    ...overrides,
  };
}

function period(startDate: string, endDate = ''): CyclePeriod {
  return {
    id: `p-${startDate}`,
    startDate,
    endDate,
    note: '',
    source: 'manual',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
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

test('中位数：最近 3–6 次周期/经期长度', () => {
  const periods = [
    period('2026-07-05', '2026-07-09'),
    period('2026-08-02', '2026-08-06'),
    period('2026-08-31', '2026-09-04'),
    period('2026-09-28', '2026-10-02'),
    period('2026-10-26', '2026-10-30'),
  ];
  const stats = cycleStats(settings(), periods);
  // 间隔 28 / 29 / 28 / 28，中位数 28；经期长度都是 5。
  assert.deepEqual(stats.cycleSamples, [28, 29, 28, 28]);
  assert.equal(stats.medianCycleDays, 28);
  assert.equal(stats.medianPeriodDays, 5);
  assert.equal(stats.cycleSampleCount, 4);
  assert.equal(stats.predictionSource, 'history');
  assert.equal(median([5, 7]), 6);
  assert.equal(median([]), null);
});

test('样本不足 3 次时回退设置，不用单次间隔硬猜', () => {
  const stats = cycleStats(settings(), [period('2026-10-01'), period('2026-10-29')]);
  assert.equal(stats.cycleSampleCount, 1);
  assert.equal(stats.predictionSource, 'settings');
  assert.equal(stats.medianCycleDays, 28);
  assert.equal(stats.medianPeriodDays, 5);

  const noPeriods = cycleStats(settings(), []);
  assert.equal(noPeriods.predictionSource, 'settings');
  assert.equal(noPeriods.medianCycleDays, 28);
});

test('异常间隔（漏记/手误）不参与中位数', () => {
  const periods = [
    period('2026-07-01'),
    period('2026-07-29'),
    period('2026-10-01'),
    period('2026-10-29'),
  ];
  const stats = cycleStats(settings(), periods);
  // 07-29 → 10-01 是 64 天，超过 60 天被忽略。
  assert.deepEqual(stats.cycleSamples, [28, 28]);
  assert.equal(stats.predictionSource, 'history');
  assert.equal(stats.medianCycleDays, 28);
});

test('周期状态：经期第几天、下次日期、跨过旧预测', () => {
  const during = cycleState(settings(), [period('2026-11-01', '2026-11-05')], at(2026, 11, 4));
  assert.equal(during.currentDay, 4);
  assert.equal(during.lastStart, '2026-11-01');
  assert.equal(during.nextStart, '2026-11-29');
  assert.equal(during.daysUntilNext, 25);

  const after = cycleState(settings(), [period('2026-11-01', '2026-11-05')], at(2026, 12, 1));
  assert.equal(after.currentDay, null);
  assert.equal(after.nextStart, '2026-12-27');

  // 很久没补录时按中位数逐周期推进，不把预测停在过去。
  const stale = cycleState(settings(), [period('2026-11-01', '2026-11-05')], at(2027, 1, 15));
  assert.equal(stale.nextStart, '2027-01-24');
  assert.equal(stale.daysUntilNext, 9);

  const empty = cycleState(settings(), [], at(2026, 11, 4));
  assert.equal(empty.lastStart, null);
  assert.equal(empty.nextStart, null);
  assert.equal(empty.currentDay, null);
});

test('日历：历史记录是实际经期，未来用中位数预测，不重复', () => {
  const periods = [period('2026-11-01', '2026-11-05')];
  const events = cycleCalendarEvents(
    settings(),
    periods,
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

test('日历：结束日未记录时按中位数显示，预测与历史不重叠', () => {
  const periods = [
    period('2026-10-04', '2026-10-08'),
    period('2026-10-27', '2026-10-31'),
    period('2026-11-20'), // 用户补录的未来记录
  ];
  const events = cycleCalendarEvents(
    settings(),
    periods,
    '2026-10-01T00:00:00+08:00',
    '2026-12-31T00:00:00+08:00',
    at(2026, 11, 4),
  );
  const actual = events.filter((event) => event.title === '经期');
  assert.deepEqual(
    actual.map((event) => [event.startAt, event.endAt]),
    [
      ['2026-10-04', '2026-10-09'],
      ['2026-10-27', '2026-11-01'],
      // 11-20 没有结束日，按最近记录的 5 天中位数显示。
      ['2026-11-20', '2026-11-25'],
    ],
  );
  const predicted = events.filter((event) => event.title === '预计经期');
  // 两次间隔 23/24 天，中位数 24；11-20 的预测与已补录的未来记录重叠，跳过。
  assert.deepEqual(
    predicted.map((event) => [event.startAt, event.endAt]),
    [['2026-12-14', '2026-12-19']],
  );
});

test('提醒：预计前两天一次，经期每天一次', () => {
  const periods = [period('2026-11-01', '2026-11-05')];
  const before = cycleReminders(settings(), periods, at(2026, 11, 27));
  assert.equal(before.length, 1);
  assert.equal(before[0]?.kind, 'before');
  assert.match(before[0]?.text ?? '', /预计这两天/);

  const care = cycleReminders(settings(), periods, at(2026, 11, 2));
  assert.equal(care.length, 1);
  assert.equal(care[0]?.kind, 'care');
  assert.match(care[0]?.text ?? '', /第 2 天/);

  assert.deepEqual(cycleReminders(settings(), periods, at(2026, 11, 20)), []);
  assert.deepEqual(cycleReminders(settings({ periodReminderEnabled: false }), periods, at(2026, 11, 2)), []);
  assert.deepEqual(cycleReminders(settings({ userGender: 'male' }), periods, at(2026, 11, 2)), []);
});

test('提示词摘要带历史次数、中位数、预测和边界', () => {
  const periods = [
    period('2026-09-28', '2026-10-02'),
    period('2026-10-26', '2026-10-30'),
    period('2026-11-01', '2026-11-05'),
  ];
  const lines = cyclePromptLines(settings(), periods, at(2026, 11, 4));
  assert.equal(lines.length, 1);
  assert.match(lines[0] ?? '', /共记录 3 次/);
  assert.match(lines[0] ?? '', /经期第 4 天/);
  assert.match(lines[0] ?? '', /中位数/);
  assert.match(lines[0] ?? '', /避孕/);

  const empty = cyclePromptLines(settings(), [], at(2026, 11, 4));
  assert.match(empty[0] ?? '', /没有补录/);
  assert.deepEqual(cyclePromptLines(settings({ userGender: 'male' }), periods, at(2026, 11, 4)), []);
});
