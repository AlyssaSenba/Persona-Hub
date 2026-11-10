import assert from 'node:assert/strict';
import test from 'node:test';
import type { LabSettings } from '../src/shared/types.ts';
import { buildSystemPrompt } from '../server/persona.ts';
import { clockLine, clockSnapshot, dayPeriod, timeConflictHint } from '../server/time-context.ts';

/** 用本地时间构造日期，避免测试机时区/UTC 偏移影响 getHours()。 */
function at(hour: number, minute = 0): Date {
  return new Date(2026, 10, 10, hour, minute, 0, 0);
}

test('时段边界：5/8/11/13/17/19/23 点分段', () => {
  assert.equal(dayPeriod(4), '凌晨');
  assert.equal(dayPeriod(5), '早上');
  assert.equal(dayPeriod(7), '早上');
  assert.equal(dayPeriod(8), '上午');
  assert.equal(dayPeriod(10), '上午');
  assert.equal(dayPeriod(11), '中午');
  assert.equal(dayPeriod(12), '中午');
  assert.equal(dayPeriod(13), '下午');
  assert.equal(dayPeriod(16), '下午');
  assert.equal(dayPeriod(17), '傍晚');
  assert.equal(dayPeriod(18), '傍晚');
  assert.equal(dayPeriod(19), '晚上');
  assert.equal(dayPeriod(22), '晚上');
  assert.equal(dayPeriod(23), '深夜');
});

test('时钟快照和一句话时钟：16:48 是下午，离傍晚还有 12 分', () => {
  const clock = clockSnapshot(at(16, 48));
  assert.equal(clock.timeText, '16:48');
  assert.equal(clock.period, '下午');
  assert.equal(clock.minutes, 16 * 60 + 48);
  assert.match(clockLine(at(16, 48)), /16:48/);
  assert.match(clockLine(at(16, 48)), /下午/);
  assert.match(clockLine(at(16, 48)), /离“傍晚”还有 12 分/);
  assert.match(clockLine(at(16, 48)), /星期/);
});

test('时段词冲突：16:48 说晚安/晚上好/深夜会被标出来，22:30 说晚安不标', () => {
  const eveningTooEarly = timeConflictHint('晚安，早点睡', at(16, 48));
  assert.ok(eveningTooEarly);
  assert.match(eveningTooEarly, /晚安/);
  assert.match(eveningTooEarly, /16:48/);
  assert.match(eveningTooEarly, /不要回“晚安/);

  assert.ok(timeConflictHint('晚上好啊', at(16, 48)));
  assert.ok(timeConflictHint('现在已经深夜了', at(16, 48)));
  assert.ok(timeConflictHint('早上好', at(16, 48)));
  assert.ok(timeConflictHint('中午好', at(16, 48)));

  assert.equal(timeConflictHint('晚安', at(22, 30)), null);
  assert.equal(timeConflictHint('晚上好', at(19, 30)), null);
  assert.equal(timeConflictHint('早上好', at(8, 0)), null);
  assert.equal(timeConflictHint('中午好', at(12, 0)), null);
  assert.equal(timeConflictHint('今天干了什么', at(16, 48)), null);
});

const SETTINGS = {
  aiName: '伙伴',
  aiNickname: '',
  userName: '',
  userNickname: '',
  userGender: 'unspecified',
  nationality: '',
  userNotes: '',
  addressPreference: 'you',
  relationship: 'couple',
  familyRole: 'unspecified',
  familyAddress: '',
  safeWord: '',
  demoMode: false,
  feedbackEnabled: false,
  memoryEnabled: false,
  memoryEpisodesEnabled: false,
  chatRetention: 200,
  r18Enabled: false,
  r18ConfirmedAt: '',
  dailyBudgetCny: 2,
  onboardingVersion: 1,
  periodEnabled: null,
  periodReminderEnabled: null,
  periodCycleDays: 28,
  periodLengthDays: 5,
  periodLastStart: '',
  activePatchIds: [],
} as LabSettings;

test('系统提示词带时钟行、时段词一致规则，并以【时间校准】收尾', () => {
  const prompt = buildSystemPrompt('人设正文', SETTINGS, []);
  assert.match(prompt, /【当前时间】/);
  assert.match(prompt, /离“[^”]+”还有/);
  assert.match(prompt, /05:00–19:59 之间不要回“晚安\/好梦\/明天见”/);
  assert.match(prompt, /时段词（早上\/上午\/中午\/下午\/傍晚\/晚上\/深夜）/);
  const tail = prompt.slice(prompt.indexOf('【时间校准（优先于聊天内容）】'));
  assert.ok(tail.length > 0);
  assert.ok(prompt.trimEnd().endsWith('以这一行为准。'));
});
