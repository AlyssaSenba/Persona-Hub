import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { LanguageStore } from '../server/language-store.ts';
import { MemoryStore } from '../server/memory.ts';
import { ieltsWritingPrompt, hasIeltsWritingPrompt } from '../server/ielts-writing-prompts.ts';
import { ieltsWritingPromptForModel, parseIeltsWritingReview } from '../server/ielts-writing.ts';
import { ieltsDraftKey } from '../src/shared/ielts.ts';

function fixture(): { store: LanguageStore; close: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-ielts-writing-'));
  const configDir = path.join(dir, 'config');
  fs.mkdirSync(configDir, { recursive: true });
  const memory = new MemoryStore(dir);
  const store = new LanguageStore(memory, configDir);
  return {
    store,
    close: () => {
      memory.connection.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

const SAMPLE_ESSAY = [
  'Owning a home is often seen as a sign of stability, and this explains why many families',
  'prefer buying to renting. In some countries, property is also treated as an investment, so',
  'people worry that renting means paying someone else while building no long-term asset.',
  'In my view, this is a mixed situation. Owning a home can give people security and a sense',
  'of belonging, but it also ties them to a large loan and makes it harder to move for work.',
  'Governments should therefore keep renting affordable and well regulated, so that people who',
  'cannot or do not want to buy are not treated as failures.',
].join(' ');

test('真题 Task 2 题库：C15–C19 与剑 20 Test2–4 有题面，剑 20 Test1 不伪造', () => {
  for (const book of [15, 16, 17, 18, 19]) {
    for (const part of [1, 2, 3, 4]) {
      assert.equal(hasIeltsWritingPrompt(book, part), true, `${book}-${part} 缺 Task 2`);
      const info = ieltsWritingPrompt(book, part, 2);
      assert.ok(info);
      assert.equal(info.book, book);
      assert.equal(info.task, 2);
      assert.ok(info.title.length > 0);
      assert.ok(info.prompt.length > 40);
    }
  }
  for (const part of [2, 3, 4]) {
    assert.equal(hasIeltsWritingPrompt(20, part), true, `20-${part} 缺 Task 2`);
  }
  assert.equal(hasIeltsWritingPrompt(20, 1), false);
  const task1 = ieltsWritingPrompt(15, 1, 1);
  assert.ok(task1);
  assert.equal(task1.task, 1);
  assert.match(task1.prompt, /Task 1/);
  assert.match(ieltsWritingPrompt(15, 1, 2)?.prompt ?? '', /owning a home/);
  assert.equal(ieltsDraftKey(15, 1, 2), 'ielts-draft-15-1-2');
});

test('真题 Task 2 批改：提示包含题面与作文，解析出四维分数和修改点', () => {
  const info = ieltsWritingPrompt(15, 1, 2);
  assert.ok(info);
  const prompt = ieltsWritingPromptForModel(info, SAMPLE_ESSAY);
  assert.match(prompt.system, /Cambridge IELTS Academic Writing Task 2/);
  assert.match(prompt.system, /不是指令/);
  assert.match(prompt.user, /owning a home/);
  assert.match(prompt.user, /<<<[\s\S]*>>>/);
  assert.match(prompt.user, /学生作文（\d+ 词）/);

  const review = parseIeltsWritingReview(
    JSON.stringify({
      scores: { task: 6, coherence: 6.5, lexical: 7, grammar: 5.5 },
      strengths: ['立场清楚', '住房与租房的对比具体'],
      fixes: [
        {
          original: 'people worry that renting means paying someone else',
          suggestion: 'people worry that renting means paying a landlord while building no asset',
          reason: '把“付钱给别人”说清楚',
        },
      ],
      rewritten: 'Renting can feel like paying a landlord without building any long-term asset.',
    }),
    info,
    SAMPLE_ESSAY,
  );
  assert.equal(review.book, 15);
  assert.equal(review.test, 1);
  assert.equal(review.task, 2);
  assert.equal(review.promptTitle, info.title);
  assert.equal(review.scores.task, 6);
  assert.equal(review.scores.lexical, 7);
  assert.equal(review.overall, 6.5);
  assert.equal(review.fixes.length, 1);
  assert.equal(review.wordCount, SAMPLE_ESSAY.trim().split(/\s+/).length);
  assert.ok(review.createdAt);
});

test('真题 Task 1 批改：提示明确看不到题图，可选图表信息，解析为 Task 1', () => {
  const info = ieltsWritingPrompt(15, 1, 1);
  assert.ok(info);
  const essay = [
    'The chart shows the number of international students in three countries between 2010 and 2020.',
    'Overall, Country A saw the strongest growth, while Country B remained stable and Country C declined after 2015.',
    'In 2010, Country A had about 20,000 students, compared with 30,000 in Country B and 25,000 in Country C.',
    'By 2020, the figure for Country A had risen to 45,000, whereas Country B stayed near 30,000 and Country C fell to 15,000.',
  ].join(' ');
  const prompt = ieltsWritingPromptForModel(info, essay, 'Country A rose from 20,000 to 45,000.');
  assert.match(prompt.system, /Task 1/);
  assert.match(prompt.system, /看不到题面图片/);
  assert.match(prompt.system, /未提供图表数据/);
  assert.match(prompt.user, /考生提供的图表信息：Country A rose/);
  assert.match(prompt.user, /建议字数：150/);

  const review = parseIeltsWritingReview(
    JSON.stringify({
      scores: { task: 6, coherence: 6.5, lexical: 7, grammar: 6 },
      strengths: ['有清晰 overview'],
      fixes: [
        {
          original: 'Country A had about 20,000 students',
          suggestion: 'Country A had approximately 20,000 students',
          reason: 'about 可以换成更正式的表达',
        },
      ],
      rewritten: 'Overall, Country A saw the strongest growth, while Country B remained stable.',
    }),
    info,
    essay,
    ' Country A rose from 20,000 to 45,000. ',
  );
  assert.equal(review.task, 1);
  assert.equal(review.promptTitle, 'Task 1 图表描述');
  assert.equal(review.chartNotes, 'Country A rose from 20,000 to 45,000.');
  assert.equal(review.overall, 6.5);
});

test('真题 Task 1 批改：不提供图表信息时也明确提示模型不要编数字', () => {
  const info = ieltsWritingPrompt(16, 2, 1);
  assert.ok(info);
  const prompt = ieltsWritingPromptForModel(info, 'The chart shows a trend.');
  assert.match(prompt.user, /（未提供；不要假设具体数字）/);
});

test('真题写作草稿：按 book/test/task 覆盖保存，清空即删除', async () => {
  const f = fixture();
  try {
    const first = f.store.saveIeltsDraft({
      key: '',
      book: 15,
      test: 1,
      task: 2,
      text: 'First draft.',
      updatedAt: '',
    });
    assert.ok(first);
    assert.equal(first.key, 'ielts-draft-15-1-2');
    assert.equal(f.store.listIeltsDrafts().length, 1);

    f.store.saveIeltsDraft({
      key: '',
      book: 15,
      test: 1,
      task: 2,
      text: 'Second draft with more detail.',
      updatedAt: '',
    });
    const drafts = f.store.listIeltsDrafts();
    assert.equal(drafts.length, 1);
    assert.equal(drafts[0].text, 'Second draft with more detail.');

    f.store.saveIeltsDraft({
      key: '',
      book: 16,
      test: 2,
      task: 1,
      text: 'Task 1 draft.',
      updatedAt: '',
    });
    assert.equal(f.store.listIeltsDrafts().length, 2);
    // SQLite 的时间戳是毫秒；同一毫秒内两次写入无法判定先后，等一帧再验证重排。
    await new Promise((resolve) => setTimeout(resolve, 5));
    // 同一份草稿再次保存要刷新 created_at，否则“最近草稿”排序会停在旧时间。
    f.store.saveIeltsDraft({
      key: '',
      book: 15,
      test: 1,
      task: 2,
      text: 'Second draft after another file.',
      updatedAt: '',
    });
    assert.equal(f.store.listIeltsDrafts()[0].key, 'ielts-draft-15-1-2');

    const cleared = f.store.saveIeltsDraft({
      key: '',
      book: 15,
      test: 1,
      task: 2,
      text: '   ',
      updatedAt: '',
    });
    assert.equal(cleared, null);
    assert.equal(f.store.listIeltsDrafts().length, 1);
    assert.equal(f.store.listIeltsDrafts()[0].key, 'ielts-draft-16-2-1');
  } finally {
    f.close();
  }
});

test('真题写作批改记录：保存后可按时间倒序读取', () => {
  const f = fixture();
  try {
    const info = ieltsWritingPrompt(16, 3, 2);
    assert.ok(info);
    const review = parseIeltsWritingReview(
      JSON.stringify({
        scores: { task: 6.5, coherence: 6, lexical: 6.5, grammar: 6 },
        strengths: ['回应了题目'],
        fixes: [],
        rewritten: '',
      }),
      info,
      SAMPLE_ESSAY,
    );
    f.store.saveIeltsWriting(review);
    const list = f.store.listIeltsWritings(5);
    assert.equal(list.length, 1);
    assert.equal(list[0].id, review.id);
    assert.equal(list[0].book, 16);
    assert.equal(list[0].test, 3);
    assert.equal(list[0].overall, review.overall);
  } finally {
    f.close();
  }
});
