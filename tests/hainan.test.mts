import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gradeHainanMos, newHainanMosAttempt } from '../server/hainan-mos.ts';
import { HainanStore } from '../server/hainan-store.ts';
import {
  HAINAN_ACW_WEEKS,
  HAINAN_EAP_WEEKS,
  currentHainanWeek,
  hainanWeekForDate,
  hainanWeekInTerm,
  hainanWeekRange,
} from '../src/shared/hainan.ts';
import { HAINAN_MOS_SPEAKING } from '../src/shared/hainan-speaking.ts';

const READING: Record<string, string> = {
  1: 'B',
  2: 'A',
  3: 'D',
  4: 'C',
  5: 'A',
  6: 'C',
  7: 'B',
  8: 'D',
  9: 'C',
  10: 'B',
  11: 'TRUE',
  12: 'NOT GIVEN',
  13: 'TRUE',
  14: 'FALSE',
  15: 'FALSE',
  16: 'A',
  17: 'D',
  18: 'C',
  19: 'B',
  20: 'D',
  21: 'unnecessary consumption',
  22: 'practical barriers',
  23: 'climate risks',
  24: 'energy use',
  25: 'social expectations',
};

const LISTENING: Record<string, string> = {
  1: 'A',
  2: 'B',
  3: 'C',
  4: 'D',
  5: 'A',
  6: 'TRUE',
  7: 'NOT GIVEN',
  8: 'TRUE',
  9: 'NOT GIVEN',
  10: 'FALSE',
  11: 'transport',
  12: 'influencers',
  13: 'travel',
  14: 'environment',
  15: 'technology',
  16: 'operations',
  17: 'available',
  18: 'opportunity',
  19: 'investment',
  20: 'combination',
};

test('海南 MOS 模考：阅读 30 + 听力 30，TFNG/填空忽略大小写', () => {
  const full = gradeHainanMos({ reading: READING, listening: LISTENING });
  assert.equal(full.readingScore, 30);
  assert.equal(full.listeningScore, 30);
  assert.equal(full.total, 60);
  assert.equal(full.totalPossible, 60);

  const normalized = gradeHainanMos({
    reading: {
      ...READING,
      11: 't',
      12: 'ng',
      14: 'F',
      21: 'Unnecessary consumption.',
    },
    listening: { ...LISTENING, 7: 'not given', 14: 'Environment' },
  });
  assert.equal(normalized.readingScore, 30);
  assert.equal(normalized.listeningScore, 30);

  const blank = gradeHainanMos({});
  assert.equal(blank.total, 0);
  assert.equal(blank.readingItems.length, 25);
  assert.equal(blank.listeningItems.length, 20);

  const attempt = newHainanMosAttempt(full);
  assert.equal(attempt.total, 60);
  assert.ok(attempt.id);
  assert.ok(attempt.createdAt);
});

test('海南 MOS Speaking Cards：8 个 lesson × 4 张，题卡字段完整', () => {
  assert.equal(HAINAN_MOS_SPEAKING.length, 8);
  assert.equal(
    HAINAN_MOS_SPEAKING.reduce((total, lesson) => total + lesson.cards.length, 0),
    32,
  );
  assert.deepEqual(
    HAINAN_MOS_SPEAKING.map((lesson) => lesson.lesson),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
  for (const lesson of HAINAN_MOS_SPEAKING) {
    assert.equal(lesson.cards.length, 4);
    assert.ok(lesson.command);
    assert.ok(lesson.focus);
    assert.ok(lesson.requirement);
    for (const card of lesson.cards) {
      assert.ok(card.id.startsWith(`${lesson.lesson}.`));
      assert.ok(card.prompt.length > 10);
      assert.equal(card.bullets.length, 3);
      assert.equal(card.command, lesson.command);
    }
  }
  assert.equal(HAINAN_MOS_SPEAKING[4]?.command, 'Discuss');
  assert.match(HAINAN_MOS_SPEAKING[4]?.cards[0]?.prompt ?? '', /artificial intelligence/i);
});

test('海南课程进度：模考记录、写作草稿、评估日期/成绩可回读', () => {
  const week5 = HAINAN_ACW_WEEKS.find((item) => item.week === 5);
  assert.ok(week5);
  assert.equal(week5.title, 'Data Structures');
  assert.deepEqual(
    week5.vocab.slice(0, 3).map((item) => item.term),
    ['Array', 'List', 'Heap'],
  );
  assert.ok(
    HAINAN_ACW_WEEKS.every((item) =>
      item.vocab.every((card) => card.definition && card.meaning),
    ),
  );
  assert.equal(hainanWeekForDate('2026-11-02'), 6);
  assert.equal(hainanWeekForDate('2026-11-08'), 6);
  assert.equal(hainanWeekForDate('2026-11-09'), 7);
  assert.equal(hainanWeekForDate('2026-11-15'), 7);
  assert.equal(hainanWeekForDate('2026-11-16'), 8);
  // 军训周、9/21–10/4 空档周、学期外都不算课程周；学期后夹到第 15 周。
  assert.equal(hainanWeekInTerm('2026-09-07'), null);
  assert.equal(hainanWeekInTerm('2026-08-31'), null);
  assert.equal(hainanWeekInTerm('2026-09-21'), null);
  assert.equal(hainanWeekInTerm('2026-10-04'), null);
  assert.equal(hainanWeekInTerm('2026-09-14'), 1);
  assert.equal(hainanWeekInTerm('2026-10-05'), 2);
  assert.equal(hainanWeekInTerm('2026-11-09'), 7);
  assert.equal(hainanWeekInTerm('2026-11-16'), 8);
  assert.equal(hainanWeekInTerm('2026-12-28'), 14);
  assert.equal(hainanWeekInTerm('2027-01-04'), 15);
  assert.equal(hainanWeekInTerm('2027-01-11'), null);
  assert.equal(hainanWeekInTerm('2026-10-26'), 5);
  assert.equal(hainanWeekForDate('2027-02-01'), 15);
  assert.equal(currentHainanWeek(new Date('2026-11-09T12:00:00')), 7);
  assert.equal(hainanWeekRange(7).start, '11/9');
  assert.equal(hainanWeekRange(7).end, '11/15');
  assert.equal(hainanWeekRange(1).start, '9/14');
  assert.equal(HAINAN_EAP_WEEKS.length, 15);
  assert.equal(HAINAN_ACW_WEEKS.length, 15);
  assert.equal(HAINAN_ACW_WEEKS[6]?.title, 'Computer Networks');
  assert.equal(HAINAN_ACW_WEEKS[9]?.title, 'Cybersecurity');
  assert.equal(HAINAN_ACW_WEEKS[14]?.title, 'Poster Presentations');
  assert.equal(HAINAN_ACW_WEEKS[13]?.vocab.length, 0);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-hainan-'));
  try {
    const store = new HainanStore(dir);
    const attempt = newHainanMosAttempt(
      gradeHainanMos({ reading: { 1: 'B' }, listening: { 1: 'A' } }),
    );
    store.saveAttempt(attempt);
    store.saveDraft('poster draft');
    store.saveWriting('MOS writing draft');
    store.saveAssessment('mos-exam', '2026-11-20', '72');

    const state = store.snapshot();
    assert.equal(state.attempts[0].id, attempt.id);
    assert.equal(state.draft, 'poster draft');
    assert.equal(state.writingText, 'MOS writing draft');
    assert.deepEqual(state.assessments['mos-exam'], { date: '2026-11-20', score: '72' });

    const reloaded = new HainanStore(dir).snapshot();
    assert.equal(reloaded.attempts[0].total, 2);
    assert.equal(reloaded.writingText, 'MOS writing draft');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
