import assert from 'node:assert/strict';
import test from 'node:test';
import { describeDue, parseSchedule } from '../server/scheduled.ts';

const now = new Date(2026, 10, 4, 10, 0, 0); // 2026-11-04 周三 10:00

function due(text: string) {
  return parseSchedule(text, now)?.dueAt ?? null;
}

test('30 分钟后提醒 -> 10:30', () => {
  const parsed = parseSchedule('30分钟后提醒我喝水', now);
  assert.ok(parsed);
  assert.equal(parsed.dueAt.getHours(), 10);
  assert.equal(parsed.dueAt.getMinutes(), 30);
  assert.match(parsed.content, /喝水/);
});

test('1 小时 30 分钟后 -> 11:30（整体计算，不只截到 30 分钟）', () => {
  const parsed = parseSchedule('1小时30分钟后提醒我开会', now);
  assert.ok(parsed);
  assert.equal(parsed.dueAt.getHours(), 11);
  assert.equal(parsed.dueAt.getMinutes(), 30);
});

test('“3点15分后”按绝对时间 3:15，而不是 15 分钟后', () => {
  const parsed = parseSchedule('3点15分后提醒我开会', now);
  assert.ok(parsed);
  // 没写“下午”就按字面 3:15（已过则顺延到明天）；关键是不要算成 15 分钟后。
  assert.equal(parsed.dueAt.getHours(), 3);
  assert.equal(parsed.dueAt.getMinutes(), 15);
  assert.match(parsed.content, /开会/);
});

test('明天早上 8 点 -> 11-05 08:00', () => {
  const value = due('明天早上8点提醒我开会');
  assert.ok(value);
  assert.equal(value.getFullYear(), 2026);
  assert.equal(value.getMonth(), 10);
  assert.equal(value.getDate(), 5);
  assert.equal(value.getHours(), 8);
});

test('周五下午 3 点 -> 11-06 15:00', () => {
  const value = due('周五下午3点提醒我交周报');
  assert.ok(value);
  assert.equal(value.getDate(), 6);
  assert.equal(value.getHours(), 15);
});

test('下周二上午 9 点 -> 11-10 09:00', () => {
  const value = due('下周二上午9点提醒我复诊');
  assert.ok(value);
  assert.equal(value.getDate(), 10);
  assert.equal(value.getHours(), 9);
});

test('每天/每周 这类重复词不按单次定时处理', () => {
  assert.equal(parseSchedule('每天提醒我吃药', now), null);
  assert.equal(parseSchedule('每周一提醒我开会', now), null);
});

test('“明天9点提醒我取消订票”是新建提醒，不是取消命令', () => {
  const parsed = parseSchedule('明天9点提醒我取消订票', now);
  assert.ok(parsed);
  assert.equal(parsed.dueAt.getDate(), 5);
  assert.equal(parsed.dueAt.getHours(), 9);
  assert.match(parsed.content, /取消订票/);
});

test('没有时间的“取消所有提醒”不解析成定时', () => {
  assert.equal(parseSchedule('取消所有提醒', now), null);
});

test('没有可识别时间的普通文本返回 null', () => {
  assert.equal(parseSchedule('今天有点累', now), null);
});

test('describeDue 对今天/明天给出可读文本', () => {
  const today = describeDue(new Date(2026, 10, 4, 15, 0), now);
  const tomorrow = describeDue(new Date(2026, 10, 5, 9, 0), now);
  assert.match(today, /15:00/);
  assert.match(tomorrow, /09:00/);
});
