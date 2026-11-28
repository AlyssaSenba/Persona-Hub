import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { LanguageSettings, MemoryEvent } from '../src/shared/types.ts';
import { LANGUAGE_DECKS } from '../server/language-decks.ts';
import { LanguageStore } from '../server/language-store.ts';
import { processMemoryEvent } from '../server/memory-worker.ts';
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
    jaDisplay: 'kanji',
    chatCorrection: 'off',
    balanceNew: true,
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
    assert.equal(snapshot.decks.length, LANGUAGE_DECKS.length);
    assert.equal(snapshot.decks.find((deck) => deck.id === 'ielts')?.count, 1625);
    assert.equal(snapshot.decks.find((deck) => deck.id === 'ja-n5')?.language, 'ja');
    assert.equal(snapshot.decks.find((deck) => deck.id === 'hainan-eap-w5')?.count, 6);

    const queue = f.store.queue();
    assert.equal(queue.length, 5);
    assert.ok(queue.every((card) => card.state === 'new'));
  } finally {
    f.close();
  }
});

test('雅思词表：内置 1625 词，选它后可以直接开始', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ deck: 'ielts', dailyNew: 5, dailyReview: 10 }));
    assert.equal(f.store.countCards(), 1625);
    assert.equal(f.store.stats().newCount, 1625);
    assert.equal(f.store.decks().find((deck) => deck.id === 'ielts')?.count, 1625);
    const queue = f.store.queue();
    assert.equal(queue.length, 5);
    assert.ok(queue.every((card) => card.state === 'new'));
    assert.ok(queue.every((card) => card.deck === 'ielts'));
    assert.ok(queue.every((card) => card.meaning.length > 0 && card.lemma.length > 0));
    // 雅思词表补了音标（来自 MIT 的 ipa-dict），不是全部留空。
    const withPhonetic = f.store.listCards('', 'ielts').filter((card) => card.phonetic);
    assert.ok(withPhonetic.length > 1500);
    // 新词按 11 个主题分类轮流取，不会 5 个全来自同一类。
    const categories = new Set(queue.map((card) => card.tags[0]));
    assert.ok(categories.size >= 4);
  } finally {
    f.close();
  }
});

test('海南课程词汇：每周一个内置词表，按 deck 覆盖复用 FSRS，不占全局词表', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ deck: 'cet4', dailyNew: 10, dailyReview: 10 }));
    const eap5 = f.store.decks().find((deck) => deck.id === 'hainan-eap-w5');
    assert.equal(eap5?.name, 'EAP 第5周词汇');
    assert.equal(eap5?.builtin, true);
    assert.equal(eap5?.hidden, true);
    assert.equal(eap5?.count, 6);
    assert.equal(eap5?.language, 'en');
    assert.throws(
      () => f.store.saveSettings(configured({ deck: 'hainan-eap-w5' })),
      /课程页/,
    );

    const queue = f.store.queue(new Date(), 'due', undefined, 'hainan-eap-w5');
    assert.equal(queue.length, 6);
    assert.ok(queue.every((card) => card.deck === 'hainan-eap-w5'));
    assert.equal(f.store.stats(new Date(), 'hainan-eap-w5').newCount, 6);
    const cards = f.store.listCards('', 'hainan-eap-w5');
    assert.equal(cards.length, 6);
    assert.equal(cards.find((card) => card.lemma === 'concluding sentence')?.meaning, '结论句');
    assert.ok(cards.every((card) => card.tags.includes('hainan') && card.tags.includes('eap')));

    const result = f.store.review(queue[0].id, 3);
    assert.equal(result.card.state, 'review');
    assert.equal(result.stats.newCount, 5);
    // 课程内复习不切换全局词表。
    assert.equal(f.store.settings().deck, 'cet4');

    // ACW 的 H5P 英文释义放在卡片补充段落里，中文释义仍在 meaning。
    const acwQueue = f.store.queue(new Date(), 'due', undefined, 'hainan-acw-w1');
    assert.ok(acwQueue.length >= 9);
    const acw = f.store.listCards('', 'hainan-acw-w1');
    assert.ok(acw.every((card) => card.example.startsWith('Definition: ')));
    assert.ok(acw.some((card) => card.lemma === 'Algorithm'));
  } finally {
    f.close();
  }
});

test('学术句式词表：作为英语小词表可选中，52 条按论文部分分组', () => {
  const f = fixture();
  try {
    const deck = f.store.decks().find((item) => item.id === 'phrasebank');
    assert.equal(deck?.name, '学术句式（Phrasebank）');
    assert.equal(deck?.kind, 'phrase');
    assert.equal(deck?.count, 52);
    assert.equal(deck?.hidden, false);

    f.store.saveSettings(configured({ deck: 'phrasebank', dailyNew: 10, dailyReview: 10 }));
    assert.equal(f.store.countCards(), 52);
    const queue = f.store.queue();
    assert.equal(queue.length, 10);
    assert.ok(queue.every((card) => card.deck === 'phrasebank'));

    const cards = f.store.listCards('', 'phrasebank');
    assert.equal(cards.length, 52);
    assert.equal(cards.filter((card) => card.tags[1] === 'Introducing work').length, 6);
    assert.equal(cards.filter((card) => card.tags[1] === 'Being cautious').length, 2);
    assert.equal(new Set(cards.map((card) => card.tags[1])).size, 14);
    assert.ok(cards.every((card) => card.meaning.includes('｜')));
    assert.ok(cards.every((card) => card.example.length > 20));

    const result = f.store.review(queue[0].id, 3);
    assert.equal(result.card.state, 'review');
  } finally {
    f.close();
  }
});

test('切换词表：队列和统计只看当前词表，旧词表进度保留', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ deck: 'cet4', dailyNew: 2 }));
    assert.equal(f.store.stats().newCount, 20);
    assert.equal(f.store.queue().length, 2);

    f.store.saveSettings(configured({ deck: 'ielts', dailyNew: 3 }));
    assert.equal(f.store.stats().newCount, 1625);
    const queue = f.store.queue();
    assert.equal(queue.length, 3);
    assert.ok(queue.every((card) => card.deck === 'ielts'));

    // 切回四级，仍然只看到四级的词。
    f.store.saveSettings(configured({ deck: 'cet4', dailyNew: 2 }));
    assert.equal(f.store.stats().newCount, 20);
    assert.ok(f.store.queue().every((card) => card.deck === 'cet4'));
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

test('删掉内置词卡后，queue 不会把它复活', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ dailyNew: 1 }));
    const card = f.store.queue()[0];
    assert.ok(card);
    const before = f.store.listCards('', 'cet4').length;
    f.store.removeCard(card.id);
    assert.equal(f.store.listCards('', 'cet4').length, before - 1);
    f.store.queue();
    const after = f.store.listCards('', 'cet4');
    assert.equal(after.length, before - 1);
    assert.equal(
      after.some((item) => item.lemma === card.lemma),
      false,
      '删掉的词不应被 seedDeck 重新插回来',
    );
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

test('连续天数与正确率：新词学习步不计正确率，复习的忘记/正确才计入', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ dailyNew: 0 }));
    const card = f.store.addWord({ lemma: 'streak', meaning: '连续' });
    const today = new Date('2026-11-06T10:00:00');
    const yesterday = new Date('2026-11-05T10:00:00');
    const twoDaysAgo = new Date('2026-11-04T10:00:00');
    const threeDaysAgo = new Date('2026-11-03T10:00:00');
    // 新词毕业（state_before=new）不计正确率；之后复习的忘记/正确才计入。
    f.store.review(card.id, 3, threeDaysAgo);
    f.store.review(card.id, 1, twoDaysAgo);
    f.store.review(card.id, 3, yesterday);

    const stats = f.store.stats(today);
    assert.equal(stats.streakDays, 3);
    assert.equal(stats.totalReviews, 3);
    assert.equal(stats.accuracy, 0.5);
  } finally {
    f.close();
  }
});

test('新词学习步：第一次还不熟只算今天新学，不计复习数/正确率', () => {
  const f = fixture();
  try {
    // dailyReview=0 也不影响 10 分钟学习步：它不占复习额度。
    f.store.saveSettings(configured({ dailyNew: 2, dailyReview: 0 }));
    f.store.setDeckPlan({ id: 'cet4', state: 'active', weight: 1 });
    const queue = f.store.queue();
    const first = queue[0];
    const result = f.store.review(first.id, 1);
    assert.equal(result.card.state, 'learning');
    assert.equal(result.stats.todayNew, 1);
    assert.equal(result.stats.todayReviewed, 0);
    assert.equal(result.stats.accuracy, 0);

    // 10 分钟后仍是学习步；UI 应该继续给两键。
    const later = new Date(Date.parse(result.card.dueAt) + 1000);
    const again = f.store.queue(later)[0];
    assert.equal(again.id, first.id);
    assert.equal(again.state, 'learning');
    assert.deepEqual(
      f.store.queue(later, 'learning').map((card) => card.id),
      [first.id],
    );
    assert.equal(f.store.plan(later).learning?.count, 1);
  } finally {
    f.close();
  }
});

test('加练与复习往期：extra 能超过今日新词上限，review 只拉已学过的词', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ deck: 'cet4', dailyNew: 2, dailyReview: 5 }));
    const first = f.store.queue();
    assert.equal(first.length, 2);
    for (const card of first) f.store.review(card.id, 3);

    // 今天的新词上限已经用完，也没有到期的词。
    assert.equal(f.store.queue().length, 0);

    const extra = f.store.queue(new Date(), 'extra');
    assert.equal(extra.length, 2);
    assert.ok(extra.every((card) => card.state === 'new'));
    assert.ok(extra.every((card) => !first.some((item) => item.id === card.id)));

    const review = f.store.queue(new Date(), 'review');
    assert.equal(review.length, 2);
    assert.ok(review.every((card) => card.reps > 0 && card.state !== 'new'));
    assert.deepEqual(
      review.map((card) => card.id).sort(),
      first.map((card) => card.id).sort(),
    );
  } finally {
    f.close();
  }
});

test('分组：按当时一组发放，续组不另开，复习往期按组取', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ deck: 'cet4', dailyNew: 3, dailyReview: 10 }));
    const first = f.store.queue();
    assert.equal(first.length, 3);

    const groups = f.store.groups();
    assert.equal(groups.length, 1);
    assert.equal(groups[0].number, 1);
    assert.equal(groups[0].label, '第一组');
    assert.equal(groups[0].total, 3);
    assert.equal(groups[0].learned, 0);

    // 只复习 2 个，下一次取新词应继续这一组剩下的 1 个，而不是另开一组。
    f.store.review(first[0].id, 3);
    f.store.review(first[1].id, 3);
    const rest = f.store.queue();
    assert.equal(rest.length, 1);
    assert.equal(rest[0].id, first[2].id);
    assert.equal(f.store.groups().length, 1);
    assert.equal(f.store.groups()[0].learned, 2);

    // 按组复习会把整组（包括还没学的新词）都取出来。
    const groupQueue = f.store.queue(new Date(), 'review', 1);
    assert.equal(groupQueue.length, 3);

    // 这组学完后，加练发新的一组。
    f.store.review(first[2].id, 3);
    const extra = f.store.queue(new Date(), 'extra');
    assert.equal(extra.length, 3);
    const after = f.store.groups();
    assert.equal(after.length, 2);
    assert.equal(after[1].label, '第二组');
    assert.equal(after[1].total, 3);
    // 第二组的第一张随机，但一定属于第二组。
    assert.equal(after[1].learned, 0);
  } finally {
    f.close();
  }
});

test('旧库迁移：没有 deck 列也能启动，并按 tags 归回词表', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-language-legacy-'));
  const configDir = path.join(dir, 'config');
  fs.mkdirSync(configDir, { recursive: true });
  const memory = new MemoryStore(dir);
  try {
    memory.connection.exec(`
      create table language_cards(
        id text primary key,
        language text not null default 'en',
        lemma text not null,
        phonetic text not null default '',
        meaning text not null,
        example text not null default '',
        tags text not null default '',
        source text not null default 'manual',
        state text not null default 'new',
        due_at text not null,
        stability real not null default 0,
        difficulty real not null default 0,
        reps integer not null default 0,
        lapses integer not null default 0,
        last_review_at text,
        created_at text not null,
        updated_at text not null
      );
      insert into language_cards(id, lemma, meaning, tags, due_at, reps, last_review_at, created_at, updated_at)
      values ('legacy-1', 'legacy', '旧词', 'daily', '2026-11-06T00:00:00.000Z', 1, '2026-11-06T00:00:00.000Z', '2026-11-06T00:00:00.000Z', '2026-11-06T00:00:00.000Z');
    `);
    // 旧表没有 deck/group_no 列：构造时必须先补列，再建唯一索引，否则会抛 SQL logic error。
    const store = new LanguageStore(memory, configDir);
    const columns = memory.connection
      .prepare('pragma table_info(language_cards)')
      .all() as unknown as Array<{ name: string }>;
    assert.ok(columns.some((column) => column.name === 'deck'));
    assert.ok(columns.some((column) => column.name === 'group_no'));
    const migrated = store.listCards('legacy', 'daily');
    assert.equal(migrated.length, 1);
    assert.equal(migrated[0].deck, 'daily');
    // 已学过的旧词补进第一组（分组按当前词表展示，先把词表切到 daily）。
    store.saveSettings(configured({ deck: 'daily', dailyNew: 8 }));
    const groups = store.groups();
    assert.equal(groups.length, 1);
    assert.equal(groups[0].label, '第一组');
    assert.equal(groups[0].total, 1);
  } finally {
    memory.connection.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('导入预览：表头/重复/缺释义/制表符；自定义词表可建、可导入、可切换', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ deck: 'cet4', dailyNew: 2 }));
    // 用空的自定义词表预览，避免四级内置词（run/walk）干扰重复判断。
    const previewDeck = f.store.createDeck({ name: '预览测试' });
    const preview = f.store.previewImport(
      'word,meaning\nabandon,放弃\nabandon,抛弃\n,空\nrun,跑,/rʌn/\nwalk\t走\t/wɔːk/\twalk to school',
      previewDeck.id,
    );
    assert.equal(preview.summary.total, 5);
    assert.equal(preview.summary.ok, 3);
    assert.equal(preview.summary.duplicate, 1);
    assert.equal(preview.summary.invalid, 1);
    assert.equal(preview.deck, previewDeck.id);
    assert.equal(preview.deckName, '预览测试');
    const run = preview.rows.find((row) => row.lemma === 'run');
    assert.ok(run && run.status === 'ok' && run.phonetic === '/rʌn/');
    const walk = preview.rows.find((row) => row.lemma === 'walk');
    assert.ok(walk && walk.status === 'ok' && walk.example === 'walk to school');

    const deck = f.store.createDeck({ name: '我的雅思' });
    assert.equal(deck.builtin, false);
    assert.equal(deck.count, 0);
    assert.ok(f.store.decks().some((item) => item.id === deck.id && item.name === '我的雅思'));
    assert.throws(() => f.store.createDeck({ name: '我的雅思' }), /已经有叫/);

    const customPreview = f.store.previewImport('alpha,阿尔法\nbeta,贝塔', deck.id);
    assert.equal(customPreview.summary.ok, 2);
    assert.equal(customPreview.deckName, '我的雅思');
    const imported = f.store.importWords({ text: 'alpha,阿尔法\nbeta,贝塔', deck: deck.id });
    assert.equal(imported.added, 2);
    assert.equal(imported.skipped, 0);
    assert.equal(f.store.decks().find((item) => item.id === deck.id)?.count, 2);
    // 再导一次：预览是重复，导入会跳过。
    assert.equal(f.store.previewImport('alpha,阿尔法\nbeta,贝塔', deck.id).summary.duplicate, 2);
    assert.equal(f.store.importWords({ text: 'alpha,阿尔法\nbeta,贝塔', deck: deck.id }).added, 0);

    // 切到自定义词表后，队列和统计只看它。
    f.store.saveSettings(configured({ deck: deck.id, dailyNew: 2 }));
    assert.equal(f.store.settings().deck, deck.id);
    assert.equal(f.store.stats().newCount, 2);
    assert.equal(f.store.queue().length, 2);
  } finally {
    f.close();
  }
});

test('英语复习写记忆：同日同词表只保留一张汇总卡，计数更新', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-language-memory-'));
  const memory = new MemoryStore(dir);
  try {
    const event = (id: string, reviewed: number): MemoryEvent => ({
      id,
      module: 'language',
      kind: 'language.reviewed',
      namespace: 'rooms/language',
      occurredAt: '2026-11-06T10:00:00.000Z',
      payload: {
        deck: 'ielts',
        deckName: '雅思',
        day: '2026-11-06',
        reviewed,
        newWords: 1,
        streak: 2,
      },
      status: 'pending',
      attempts: 0,
      createdAt: '2026-11-06T10:00:00.000Z',
    });
    processMemoryEvent(memory, event('e1', 1));
    let cards = memory.listCards().filter((card) => card.module === 'language');
    assert.equal(cards.length, 1);
    assert.match(cards[0].text, /英语（雅思）：今天复习了 1 个词、新学 1 个，连续 2 天。/);
    assert.equal(cards[0].namespace, 'rooms/language');
    assert.equal(cards[0].status, 'active');

    processMemoryEvent(memory, event('e2', 3));
    cards = memory.listCards().filter((card) => card.module === 'language');
    assert.equal(cards.length, 1);
    assert.match(cards[0].text, /今天复习了 3 个词/);
    assert.doesNotMatch(cards[0].text, /abandon|释义/);
  } finally {
    memory.connection.close();
    fs.rmSync(dir, { recursive: true, force: true });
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

test('旧库自定义词表：补 builtin/sort 列，内置词表 seed 后仍可改自定义', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-language-decklegacy-'));
  const configDir = path.join(dir, 'config');
  fs.mkdirSync(configDir, { recursive: true });
  const memory = new MemoryStore(dir);
  try {
    memory.connection.exec(`
      create table language_decks(
        id text primary key,
        name text not null,
        description text not null default '',
        language text not null default 'en',
        created_at text not null
      );
      insert into language_decks(id, name, description, language, created_at)
      values ('custom-old', '旧词表', '', 'en', '2026-10-01T00:00:00.000Z');
    `);
    const store = new LanguageStore(memory, configDir);
    const decks = store.decks();
    assert.equal(decks.length, LANGUAGE_DECKS.length + 1);
    assert.equal(decks.find((deck) => deck.id === 'custom-old')?.builtin, false);
    assert.equal(decks.find((deck) => deck.id === 'cet4')?.builtin, true);
    const renamed = store.updateDeck({ id: 'custom-old', name: '旧词表改名' });
    assert.equal(renamed.name, '旧词表改名');
    store.removeDeck('custom-old');
    assert.equal(store.decks().length, LANGUAGE_DECKS.length);
  } finally {
    memory.connection.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('旧库内置雅思卡：启动时补音标/主题标签，但保留复习状态', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-language-meta-'));
  const configDir = path.join(dir, 'config');
  fs.mkdirSync(configDir, { recursive: true });
  const memory = new MemoryStore(dir);
  try {
    memory.connection.exec(`
      create table language_cards(
        id text primary key,
        language text not null default 'en',
        lemma text not null,
        phonetic text not null default '',
        meaning text not null,
        example text not null default '',
        tags text not null default '',
        source text not null default 'manual',
        state text not null default 'new',
        due_at text not null,
        stability real not null default 0,
        difficulty real not null default 0,
        reps integer not null default 0,
        lapses integer not null default 0,
        last_review_at text,
        created_at text not null,
        updated_at text not null
      );
      insert into language_cards(
        id, language, lemma, phonetic, meaning, tags, source, state, due_at,
        stability, difficulty, reps, lapses, last_review_at, created_at, updated_at
      ) values (
        'legacy-ielts', 'en', 'abbreviation', '', 'n. 缩写形式', 'ielts', 'builtin', 'review',
        '2026-12-01T00:00:00.000Z', 5, 4, 3, 1, '2026-11-01T00:00:00.000Z',
        '2026-10-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z'
      );
    `);
    const store = new LanguageStore(memory, configDir);
    const card = store.listCards('abbreviation', 'ielts')[0];
    assert.ok(card);
    assert.ok(card.phonetic.startsWith('/'));
    assert.equal(card.tags[0] === 'ielts', false);
    assert.ok(card.tags.includes('ielts'));
    assert.equal(card.state, 'review');
    assert.equal(card.reps, 3);
    assert.equal(card.stability, 5);
    const meta = memory.connection
      .prepare("select value from language_meta where key = 'builtin-metadata-version'")
      .get() as { value?: string };
    assert.equal(meta.value, '5');
  } finally {
    memory.connection.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('英语聊天纠错：关闭时不注入；三种模式各自给出规则；切日语词表不误报', () => {
  const f = fixture();
  try {
    assert.deepEqual(f.store.chatCorrectionLines(), []);
    f.store.saveSettings(configured({ chatCorrection: 'off' }));
    assert.deepEqual(f.store.chatCorrectionLines(), []);
    f.store.saveSettings(configured({ chatCorrection: 'recast' }));
    assert.match(f.store.chatCorrectionLines().join('\n'), /更自然/);
    f.store.saveSettings(configured({ chatCorrection: 'summary' }));
    assert.match(f.store.chatCorrectionLines().join('\n'), /纠错：/);
    f.store.saveSettings(configured({ chatCorrection: 'strict' }));
    assert.match(f.store.chatCorrectionLines().join('\n'), /逐条指出/);
    assert.match(f.store.chatCorrectionLines()[0], /严格/);
    // 纠错只针对用户用英语写的句子，跟当前背的是不是日语词表无关。
    f.store.saveSettings(configured({ deck: 'ja-n5', chatCorrection: 'strict' }));
    assert.match(f.store.chatCorrectionLines().join('\n'), /只纠正用户用英语写的句子/);
  } finally {
    f.close();
  }
});



test('今日计划：新词整组续，不把一组拆开；暂停的词表不进计划', () => {
  const f = fixture();
  try {
    f.store.saveSettings({ ...f.store.settings(), dailyNew: 8, dailyReview: 30, configured: true });
    f.store.setDeckPlan({ id: 'cet4', state: 'paused' });
    f.store.setDeckPlan({ id: 'ja-n5', state: 'paused' });
    f.store.setDeckPlan({ id: 'daily', state: 'active', weight: 1 });
    f.store.setDeckPlan({ id: 'ielts', state: 'active', weight: 3 });
    // 触发生成两套词卡（queue 会 seed 词表并各开一组 8 张）。
    f.store.queue(new Date(), 'extra', undefined, 'ielts');
    f.store.queue(new Date(), 'extra', undefined, 'daily');

    const plan = f.store.plan(new Date());
    const byDeck = Object.fromEntries(plan.newWords.segments.map((s) => [s.deck, s.count]));
    assert.equal(byDeck.ielts, 8);
    assert.equal(byDeck.daily, 8);
    assert.equal(plan.newWords.total, 16, '两组都没学完，今天整组续完，不按权重拆');
    assert.match(plan.narration, /新词 16 个/);
    assert.ok(plan.activeDecks.includes('ielts'));
    assert.ok(!plan.activeDecks.includes('cet4'));

    const decks = f.store.decks();
    assert.equal(decks.find((d) => d.id === 'ielts')?.weight, 3);
    assert.equal(decks.find((d) => d.id === 'cet4')?.state, 'paused');

    const session = f.store.planSession(new Date(), 'new');
    assert.equal(session.cards.length, 16);
    assert.equal(session.segments.length, 2);
    // 分段：先雅思 8 张，再日常 8 张（不交错）。
    assert.equal(session.cards[0]?.deck, 'ielts');
    assert.equal(session.cards[8]?.deck, 'daily');
    assert.equal(session.cards[0]?.groupNo, 1);
    assert.equal(session.cards[8]?.groupNo, 1);
  } finally {
    f.close();
  }
});

test('计划容量按组：新词进组、复习组可整组', () => {
  const f = fixture();
  try {
    f.store.saveSettings(
      configured({ language: 'ja', deck: 'ja-n5', dailyNew: 5, dailyReview: 30 }),
    );
    const cards = f.store.queue(new Date(), 'extra', undefined, 'ja-n5');
    assert.equal(cards.length, 5);
    let capacity = f.store.planCapacity();
    const before = capacity.find((entry) => entry.deckId === 'ja-n5');
    assert.equal(before?.newGroupNo, 1);
    assert.equal(before?.newGroupTotal, 5);
    assert.equal(before?.newGroupRemaining, 5);
    for (const card of cards) f.store.review(card.id, 3);
    capacity = f.store.planCapacity();
    const after = capacity.find((entry) => entry.deckId === 'ja-n5');
    assert.equal(after?.newGroupRemaining, 0);
    const group = after?.reviewGroups.find((entry) => entry.number === 1);
    assert.equal(group?.total, 5);
    assert.equal(group?.learned, 5);
    assert.equal(group?.todayReviewed, 5);
  } finally {
    f.close();
  }
});

