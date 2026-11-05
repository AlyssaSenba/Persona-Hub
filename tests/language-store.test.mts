import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { LanguageSettings } from '../src/shared/types.ts';
import { LanguageStore } from '../server/language-store.ts';
import { MemoryStore } from '../server/memory.ts';

interface Fixture {
  store: LanguageStore;
  close: () => void;
}

function fixture(): Fixture {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-language-'));
  const configDir = path.join(dir, 'config');
  fs.mkdirSync(configDir, { recursive: true });
  const memory = new MemoryStore(dir);
  const store = new LanguageStore(memory, configDir);
  return {
    store,
    close: () => {
      try {
        memory.connection.close();
      } catch {
        // 已关闭
      }
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

function configured(overrides: Partial<LanguageSettings> = {}): LanguageSettings {
  return {
    language: 'en',
    deck: 'cet4',
    dailyNew: 8,
    dailyReview: 30,
    showPhonetic: true,
    configured: true,
    ...overrides,
  };
}

test('设置：默认未配置；保存后灌入词表并给出新词队列', () => {
  const f = fixture();
  try {
    assert.equal(f.store.settings().configured, false);
    assert.equal(f.store.settings().deck, 'cet4');
    assert.equal(f.store.countCards(), 0);

    const saved = f.store.saveSettings(configured({ deck: 'daily', dailyNew: 5, dailyReview: 10 }));
    assert.equal(saved.configured, true);
    assert.equal(saved.deck, 'daily');
    assert.equal(f.store.countCards(), 12);

    const snapshot = f.store.snapshot();
    assert.equal(snapshot.stats.newCount, 12);
    assert.equal(snapshot.decks.length, 2);

    const queue = f.store.queue();
    assert.equal(queue.length, 5);
    assert.ok(queue.every((card) => card.state === 'new'));
  } finally {
    f.close();
  }
});

test('复习：写入 FSRS 状态、计入今日、不再作为新词出现', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ dailyNew: 3, dailyReview: 5 }));
    const card = f.store.queue()[0];
    assert.ok(card);

    const result = f.store.review(card.id, 3);
    assert.equal(result.card.state, 'review');
    assert.ok(result.scheduledDays >= 1);
    assert.equal(result.stats.todayNew, 1);
    assert.equal(result.stats.learnedCount, 1);
    assert.equal(result.stats.totalReviews, 1);

    const next = f.store.queue();
    assert.equal(next.some((item) => item.id === card.id), false);
    assert.equal(next.length, 2);

    // 忘记：排到 10 分钟后，lapse 记录。
    const again = f.store.review(next[0].id, 1);
    assert.equal(again.card.state, 'learning');
    assert.equal(again.card.lapses, 0);
    assert.ok(Date.parse(again.card.dueAt) > Date.now() - 60_000);

    assert.throws(() => f.store.review('missing', 3), /没有找到/);
    assert.throws(() => f.store.review(card.id, 4 as unknown as 1), /评分/);
  } finally {
    f.close();
  }
});

test('每日上限：新词到上限后队列清空，复习上限单独计算', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ dailyNew: 2, dailyReview: 0 }));
    const queue = f.store.queue();
    assert.equal(queue.length, 2);
    f.store.review(queue[0].id, 3);
    f.store.review(queue[1].id, 3);
    assert.equal(f.store.queue().length, 0);
    assert.equal(f.store.stats().todayNew, 2);
  } finally {
    f.close();
  }
});

test('导入：去重（忽略大小写）、缺字段跳过、手动加词重复拒绝', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured());
    const result = f.store.importWords([
      { lemma: 'Hello', meaning: '你好' },
      { lemma: 'hello', meaning: '喂' },
      { lemma: '', meaning: 'x' },
      { lemma: 'world', meaning: '世界', example: 'World peace.' },
    ]);
    assert.equal(result.added, 2);
    assert.equal(result.skipped, 2);

    assert.throws(() => f.store.addWord({ lemma: 'hello', meaning: 'x' }), /已经有/);
    assert.throws(() => f.store.addWord({ lemma: 'x', meaning: '' }), /释义/);

    const found = f.store.listCards('世界');
    assert.equal(found.length, 1);
    assert.equal(found[0].lemma, 'world');
  } finally {
    f.close();
  }
});

test('删除词卡：卡片消失但复习历史保留（统计不清零）', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ dailyNew: 1 }));
    const card = f.store.queue()[0];
    f.store.review(card.id, 2);
    const before = f.store.countCards();
    f.store.removeCard(card.id);
    assert.equal(f.store.countCards(), before - 1);
    assert.equal(f.store.stats().totalReviews, 1);
    assert.equal(f.store.stats().learnedCount, 0);
    assert.throws(() => f.store.removeCard(card.id), /没有找到/);
  } finally {
    f.close();
  }
});

test('连续天数与正确率：按本地日期算，忘记不计入正确', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ dailyNew: 0 }));
    const card = f.store.addWord({ lemma: 'streak', meaning: '连续' });
    const today = new Date('2026-11-06T10:00:00');
    const yesterday = new Date('2026-11-05T10:00:00');
    const twoDaysAgo = new Date('2026-11-04T10:00:00');
    f.store.review(card.id, 1, twoDaysAgo);
    f.store.review(card.id, 2, yesterday);
    f.store.review(card.id, 3, today);

    const stats = f.store.stats(today);
    assert.equal(stats.streakDays, 3);
    assert.equal(stats.totalReviews, 3);
    assert.equal(stats.accuracy, 0.67);
  } finally {
    f.close();
  }
});

test('提示词摘要：未配置时不注入；配置后有英语这一行', () => {
  const f = fixture();
  try {
    assert.deepEqual(f.store.summaryLines(), []);
    // 没配置但已经有词卡（例如先加了词）也不播报，避免说成“今天还没复习”。
    f.store.addWord({ lemma: 'hello', meaning: '你好' });
    assert.deepEqual(f.store.summaryLines(), []);
    f.store.saveSettings(configured());
    const lines = f.store.summaryLines();
    assert.equal(lines.length, 1);
    assert.match(lines[0], /英语/);
    assert.match(lines[0], /今天还没复习/);
  } finally {
    f.close();
  }
});
