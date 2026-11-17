import assert from 'node:assert/strict';
import test from 'node:test';
import { durationText, gapSince, lastChatAt, lastSeenText, messageTimeLabel } from '../server/time-gap.ts';

function at(hour: number, minute = 0): Date {
  return new Date(2026, 10, 10, hour, minute, 0, 0);
}

function iso(date: Date): string {
  return date.toISOString();
}

test('间隔文案：分钟 / 小时 / 天', () => {
  assert.equal(durationText(0), '0 分钟');
  assert.equal(durationText(35), '35 分钟');
  assert.equal(durationText(60), '1 小时');
  assert.equal(durationText(192), '3 小时 12 分钟');
  assert.equal(durationText(24 * 60), '1 天');
  assert.equal(durationText(2 * 24 * 60 + 4 * 60), '2 天 4 小时');
});

test('上次时间：同一天只给时分，跨天带月日', () => {
  const now = at(16, 48);
  assert.equal(lastSeenText(at(15, 36), now), '15:36');
  assert.equal(lastSeenText(new Date(2026, 10, 7, 21, 30), now), '11 月 7 日 21:30');
});

test('30 分钟内什么都不加；30 分钟到 2 小时只加一行；2 到 24 小时加“别接旧话题”', () => {
  const now = at(16, 48);

  const quiet = gapSince(now, iso(at(16, 30)));
  assert.equal(quiet.phase, 'none');
  assert.deepEqual(quiet.lines, []);
  assert.equal(quiet.resetHistory, false);

  const short = gapSince(now, iso(at(15, 36)));
  assert.equal(short.phase, 'short');
  assert.equal(short.minutes, 72);
  assert.equal(short.duration, '1 小时 12 分钟');
  assert.equal(short.lines.length, 1);
  assert.match(short.lines[0] ?? '', /距上次对话 1 小时 12 分钟（上次 15:36，现在 16:48）/);
  assert.equal(short.resetHistory, false);

  const long = gapSince(now, iso(at(9, 0)));
  assert.equal(long.phase, 'long');
  assert.equal(long.lines.length, 2);
  assert.match(long.lines[1] ?? '', /不要直接接着上一个话题/);
  assert.equal(long.resetHistory, false);
});

test('24 小时以上按新的一段：清历史、带“记忆还在”的说明', () => {
  const now = at(16, 48);
  const gap = gapSince(now, iso(new Date(2026, 10, 7, 21, 30)));
  assert.equal(gap.phase, 'new-session');
  assert.equal(gap.resetHistory, true);
  assert.match(gap.lines[0] ?? '', /距上次对话已 2 天 19 小时/);
  assert.match(gap.lines[0] ?? '', /上次 11 月 7 日 21:30/);
  assert.match(gap.lines[1] ?? '', /之前的聊天记录已清空（长期记忆还在）/);

  // 没有上一条、时间坏掉都按“不加提示”处理。
  assert.equal(gapSince(now, null).phase, 'none');
  assert.equal(gapSince(now, 'not-a-date').phase, 'none');
});

test('lastChatAt：跳过主动消息和坏时间，取最后一条普通消息', () => {
  const history = [
    { role: 'user', createdAt: '2026-11-10T01:00:00.000Z' },
    { role: 'assistant', createdAt: '2026-11-10T01:01:00.000Z' },
    { role: 'assistant', createdAt: '2026-11-10T09:00:00.000Z', proactive: true },
  ];
  assert.equal(lastChatAt(history), '2026-11-10T01:01:00.000Z');
  assert.equal(lastChatAt([]), null);
  assert.equal(lastChatAt(undefined), null);
});

test('消息时间标签：今天 / 昨天 / 今年 / 往年，坏时间不加', () => {
  const now = new Date(2026, 10, 17, 10, 0);
  assert.equal(messageTimeLabel(new Date(2026, 10, 17, 8, 54).toISOString(), now), '今天 08:54');
  assert.equal(messageTimeLabel(new Date(2026, 10, 16, 21, 31).toISOString(), now), '昨天 21:31');
  assert.equal(
    messageTimeLabel(new Date(2026, 10, 15, 9, 5).toISOString(), now),
    '11 月 15 日 09:05',
  );
  assert.equal(
    messageTimeLabel(new Date(2025, 11, 31, 21, 0).toISOString(), now),
    '2025 年 12 月 31 日 21:00',
  );
  assert.equal(messageTimeLabel('', now), '');
  assert.equal(messageTimeLabel(undefined, now), '');
  assert.equal(messageTimeLabel('not-a-date', now), '');
});
