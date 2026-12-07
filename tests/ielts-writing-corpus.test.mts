import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { IeltsWritingCorpusStore } from '../server/ielts-writing-corpus.ts';

function fixture(corpus: unknown): { dir: string; store: IeltsWritingCorpusStore } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-ielts-corpus-'));
  const folder = path.join(dir, 'ielts-writing');
  fs.mkdirSync(folder, { recursive: true });
  if (corpus !== undefined) {
    fs.writeFileSync(path.join(folder, 'corpus.json'), JSON.stringify(corpus), 'utf8');
  }
  return { dir, store: new IeltsWritingCorpusStore(dir) };
}

const SAMPLE = {
  version: 1,
  source: '测试讲义',
  updatedAt: '2026-12-07T00:00:00.000Z',
  topics: [
    {
      id: 'education',
      title: 'Education',
      titleZh: '教育',
      blocks: [
        { kind: 'heading', level: 1, text: 'Role & Function' },
        { kind: 'heading', level: 2, text: 'Traditional viewpoint' },
        { kind: 'point', level: 3, text: 'broaden knowledge' },
      ],
    },
  ],
  words: [
    {
      id: 'w-education-01',
      categoryId: 'education',
      category: 'Education',
      categoryZh: '教育类',
      en: 'curriculum',
      zh: '课程体系',
    },
    {
      id: 'w-education-02',
      categoryId: 'education',
      category: 'Education',
      categoryZh: '教育类',
      en: 'compulsory education',
      zh: '义务教育',
    },
  ],
  patterns: [
    {
      id: 'p-001',
      fnZh: '重要',
      fn: 'Importance',
      pattern: '___ be of paramount importance',
      usage: '极重要',
      example: 'Education is of paramount importance.',
    },
    {
      id: 'p-002',
      fnZh: '影响',
      fn: 'Influence',
      pattern: 'exert influence on',
      usage: '产生影响',
      example: 'Media exerts influence on the public.',
    },
  ],
};

test('写作素材：没有文件时 available=false，快照不抛错', () => {
  const { dir, store } = fixture(undefined);
  const snapshot = store.snapshot();
  assert.equal(snapshot.available, false);
  assert.equal(snapshot.corpus, null);
  assert.deepEqual(snapshot.progress.favorites, []);
  assert.deepEqual(snapshot.progress.mastered, []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('写作素材：读取话题/话题词/功能句，结构不符时降级为不可用', () => {
  const { dir, store } = fixture(SAMPLE);
  const snapshot = store.snapshot();
  assert.equal(snapshot.available, true);
  assert.equal(snapshot.corpus?.topics.length, 1);
  assert.equal(snapshot.corpus?.words.length, 2);
  assert.equal(snapshot.corpus?.patterns.length, 2);
  assert.equal(snapshot.corpus?.topics[0].blocks[2].text, 'broaden knowledge');

  fs.writeFileSync(
    path.join(dir, 'ielts-writing', 'corpus.json'),
    JSON.stringify({ ...SAMPLE, words: 'oops' }),
    'utf8',
  );
  const broken = new IeltsWritingCorpusStore(path.join(dir)).snapshot();
  assert.equal(broken.available, false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('写作素材进度：只收已知 id、去重，收藏和掌握可分开保存', () => {
  const { dir, store } = fixture(SAMPLE);
  const saved = store.saveProgress({
    favorites: ['p-001', 'p-001', 'missing', 42, 'w-education-01'],
  });
  assert.deepEqual(saved.favorites, ['p-001', 'w-education-01']);
  assert.deepEqual(saved.mastered, []);
  assert.ok(saved.updatedAt.length > 0);

  const next = store.saveProgress({ mastered: ['w-education-02'] });
  assert.deepEqual(next.favorites, ['p-001', 'w-education-01']);
  assert.deepEqual(next.mastered, ['w-education-02']);

  const reopened = new IeltsWritingCorpusStore(path.join(dir)).snapshot();
  assert.deepEqual(reopened.progress.favorites, ['p-001', 'w-education-01']);
  assert.deepEqual(reopened.progress.mastered, ['w-education-02']);

  const stored = JSON.parse(
    fs.readFileSync(path.join(dir, 'ielts-writing', 'progress.json'), 'utf8'),
  ) as { favorites: string[]; mastered: string[] };
  assert.deepEqual(stored.favorites, ['p-001', 'w-education-01']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('写作素材进度：没有素材时拒绝保存，避免写出无主进度', () => {
  const { dir, store } = fixture(undefined);
  assert.throws(() => store.saveProgress({ favorites: ['p-001'] }), /还没导入/);
  fs.rmSync(dir, { recursive: true, force: true });
});
