import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSystemPrompt, currentTimeLine } from '../server/persona.ts';
import type { LabSettings } from '../src/shared/types.ts';

const settings = {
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
  memoryEnabled: true,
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

test('系统提示词明确禁止猜用户在哪/在做什么，课表只能当安排', () => {
  const prompt = buildSystemPrompt('人设正文', settings, []);
  assert.match(prompt, /用户此刻在哪、在做什么/);
  assert.match(prompt, /不要用“吧\/应该\/估计”把猜测当成事实/);
  assert.match(prompt, /日程\/课表只说明“安排”/);
  assert.match(prompt, /不要说“你肯定在教室\/在路上”/);
  assert.match(prompt, /猜错被指出就直接说“我猜的\/说错了”/);
});

test('每轮时间行带日期/时刻/时区，且能单独取出', () => {
  const line = currentTimeLine(new Date('2026-12-04T08:36:00+08:00'));
  assert.match(line, /^现在是 .*08:36（.+），.+。$/);
  const prompt = buildSystemPrompt('人设正文', settings, []);
  assert.match(prompt, /【当前时间】/);
  assert.match(prompt, /现在是 .*（.+），/);
});
