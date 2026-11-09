import assert from 'node:assert/strict';
import test from 'node:test';
import type { Note } from '../src/shared/types.ts';
import {
  isSensitiveNote,
  notePromptLines,
  noteRelevance,
  selectNotesForPrompt,
} from '../server/notes.ts';

function note(partial: Partial<Note> & { text: string }): Note {
  return {
    id: `n-${partial.text.slice(0, 6)}-${partial.visible === false ? 'h' : 'v'}`,
    text: partial.text,
    visible: partial.visible ?? true,
    sensitive: partial.sensitive ?? false,
    createdAt: partial.createdAt ?? '2026-11-05T08:00:00.000Z',
    updatedAt: partial.updatedAt ?? '2026-11-05T08:00:00.000Z',
  };
}

const HIDDEN_MARK = '别让 AI 看到：我在准备惊喜';

test('敏感识别：健康/心理/亲密内容标记，普通内容不标记', () => {
  assert.equal(isSensitiveNote('今天月经第二天，有点累'), true);
  assert.equal(isSensitiveNote('最近有点抑郁，不想出门'), true);
  assert.equal(isSensitiveNote('和家里吵架了，很难受'), true);
  assert.equal(isSensitiveNote('今天买了草莓和酸奶'), false);
  assert.equal(isSensitiveNote('明天想去看电影'), false);
});

test('隐藏随记永不进入候选：即使查询完全匹配', () => {
  const notes = [note({ text: HIDDEN_MARK, visible: false }), note({ text: '今天买了草莓' })];
  assert.deepEqual(
    selectNotesForPrompt(notes, '惊喜').map((item) => item.text),
    [],
  );
  assert.deepEqual(notePromptLines(notes, '惊喜'), []);
  // 只有可见的那条会被选中。
  assert.deepEqual(
    selectNotesForPrompt(notes, '草莓').map((item) => item.text),
    ['今天买了草莓'],
  );
});

test('相关性：按词面重合挑选，最多 3 条', () => {
  const notes = [
    note({ text: '今天加班到很晚', createdAt: '2026-11-01T08:00:00.000Z' }),
    note({ text: '草莓蛋糕很好吃', createdAt: '2026-11-02T08:00:00.000Z' }),
    note({ text: '周末想买草莓', createdAt: '2026-11-03T08:00:00.000Z' }),
    note({ text: '草莓牛奶', createdAt: '2026-11-04T08:00:00.000Z' }),
    note({ text: '草莓味的糖', createdAt: '2026-11-05T08:00:00.000Z' }),
  ];
  assert.equal(noteRelevance('草莓', notes[1]), 1);
  const selected = selectNotesForPrompt(notes, '草莓');
  assert.equal(selected.length, 3);
  // 同分时最新的在前。
  assert.deepEqual(
    selected.map((item) => item.text),
    ['草莓味的糖', '草莓牛奶', '周末想买草莓'],
  );
  // 完全不相关时宁可不注入。
  assert.deepEqual(selectNotesForPrompt(notes, '量子力学'), []);
});

test('用户问随记/日记时，给最近 3 条可见随记', () => {
  const notes = [1, 2, 3, 4].map((day) =>
    note({
      text: `第 ${day} 天的随记`,
      createdAt: `2026-11-0${day}T08:00:00.000Z`,
    }),
  );
  const selected = selectNotesForPrompt(notes, '你看过我的随记吗');
  assert.deepEqual(
    selected.map((item) => item.text),
    ['第 4 天的随记', '第 3 天的随记', '第 2 天的随记'],
  );
});

test('提示词行带日期、截断长文本、标记敏感，空列表不注入', () => {
  const long = note({ text: '很长'.repeat(300) });
  const sensitive = note({
    text: '今天去医院复诊',
    sensitive: true,
    createdAt: '2026-11-04T08:00:00.000Z',
  });
  const longLines = notePromptLines([long], '很长');
  assert.equal(longLines.length, 1);
  assert.ok(longLines[0]?.endsWith('…'));

  const sensitiveLines = notePromptLines([sensitive], '复诊');
  assert.equal(sensitiveLines.length, 0, '敏感随记不应靠关键词自己冒出来');

  const askedLines = notePromptLines([sensitive], '你看过我的随记吗');
  assert.equal(askedLines.length, 1);
  assert.ok(askedLines[0]?.startsWith('2026-11-04：'));
  assert.match(askedLines[0] ?? '', /敏感/);

  // R18 关闭时露骨内容即使被问也不注入；打开后才注入。
  const sexual = note({ text: 'explicit sex scene', sensitive: true });
  assert.equal(notePromptLines([sexual], '看我的随记', { r18Enabled: false }).length, 0);
  assert.equal(notePromptLines([sexual], '看我的随记', { r18Enabled: true }).length, 1);

  // 英文医疗/心理词同样标记敏感，普通内容不标记。
  assert.equal(isSensitiveNote('I feel depressed today'), true);
  assert.equal(isSensitiveNote('just bought strawberries'), false);

  assert.deepEqual(notePromptLines([], '随便聊聊'), []);
});
