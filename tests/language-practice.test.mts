import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { LanguageSettings, MemoryEvent } from '../src/shared/types.ts';
import { LanguageStore } from '../server/language-store.ts';
import { MemoryStore } from '../server/memory.ts';
import { processMemoryEvent } from '../server/memory-worker.ts';
import {
  builtinReading,
  checkReading,
  countEnglishWords,
  parseReading,
  parseWritingFeedback,
  pickWritingPrompt,
} from '../server/language-practice.ts';
import {
  parseOutputFeedback,
  pickOutputPrompt,
  listOutputPrompts,
} from '../server/language-output.ts';
import {
  checkListeningDrill,
  listListeningDrills,
  normalizeListeningAnswer,
} from '../server/language-listening.ts';
import { xlsxRows, xlsxToTsv } from '../server/xlsx.ts';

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

function fixture(): { store: LanguageStore; close: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-language-followup-'));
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

test('日语：内置 N5 词表带假名/罗马音，显示方式可保存', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ deck: 'ja-n5', dailyNew: 3 }));
    const deck = f.store.decks().find((item) => item.id === 'ja-n5');
    assert.match(deck?.description ?? '', /674/);
    const settings = f.store.settings();
    assert.equal(settings.language, 'ja');
    assert.equal(settings.jaDisplay, 'kanji');
    const queue = f.store.queue();
    assert.equal(queue.length, 3);
    assert.ok(queue.every((card) => card.language === 'ja'));
    assert.ok(queue.every((card) => card.kana.length > 0 && card.romaji.length > 0));
    assert.ok(queue.every((card) => card.meaning.length > 0));
    assert.ok(f.store.decks().some((item) => item.id === 'ja-n5' && item.state === 'active'));
    const saved = f.store.saveSettings({ ...settings, jaDisplay: 'romaji' });
    assert.equal(saved.jaDisplay, 'romaji');
    assert.equal(f.store.settings().jaDisplay, 'romaji');
    // 切换回英语词表时 language 跟着词表走，而不是沿用 jaDisplay 的状态。
    f.store.saveSettings(configured({ deck: 'cet4' }));
    assert.equal(f.store.settings().language, 'en');
  } finally {
    f.close();
  }
});

test('自定义词表：可重命名、可删除；内置词表不能改名/删除', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ deck: 'cet4', dailyNew: 2 }));
    const deck = f.store.createDeck({ name: '旧名字' });
    f.store.importWords({ words: [{ lemma: 'alpha', meaning: '阿尔法' }], deck: deck.id });
    assert.equal(f.store.decks().find((item) => item.id === deck.id)?.count, 1);

    const renamed = f.store.updateDeck({ id: deck.id, name: '新名字' });
    assert.equal(renamed.name, '新名字');
    assert.equal(f.store.decks().find((item) => item.id === deck.id)?.name, '新名字');
    assert.throws(() => f.store.createDeck({ name: '新名字' }), /已经有叫/);
    assert.throws(() => f.store.updateDeck({ id: 'ielts', name: '不能改' }), /没有找到/);
    assert.throws(() => f.store.removeDeck('ielts'), /内置词表/);

    f.store.removeDeck(deck.id);
    assert.ok(!f.store.decks().some((item) => item.id === deck.id));
    assert.equal(f.store.listCards('alpha', deck.id).length, 0);

    // 删除当前正在用的自定义词表：设置自动回落到四级，房间不会打不开。
    const current = f.store.createDeck({ name: '当前词表' });
    f.store.importWords({ words: [{ lemma: 'beta', meaning: '贝塔' }], deck: current.id });
    f.store.saveSettings(configured({ deck: current.id, dailyNew: 1 }));
    assert.equal(f.store.settings().deck, current.id);
    f.store.removeDeck(current.id);
    assert.equal(f.store.settings().deck, 'cet4');
  } finally {
    f.close();
  }
});

test('新词均衡：多标签按分类轮流抽，单一标签按词长分桶', () => {
  const f = fixture();
  try {
    const deck = f.store.createDeck({ name: '均衡测试' });
    const words = Array.from({ length: 12 }, (_, index) => ({
      lemma: `word${index}`,
      meaning: `词${index}`,
      tags: [index % 2 ? 'odd' : 'even'],
    }));
    f.store.importWords({ words, deck: deck.id });
    f.store.saveSettings(configured({ deck: deck.id, dailyNew: 6, balanceNew: true }));
    const queue = f.store.queue();
    assert.equal(queue.length, 6);
    assert.equal(queue.filter((card) => card.tags.includes('even')).length, 3);
    assert.equal(queue.filter((card) => card.tags.includes('odd')).length, 3);

    const japanese = f.store.createDeck({ name: '日语均衡', language: 'ja' });
    f.store.importWords({
      deck: japanese.id,
      words: [
        { lemma: '日', meaning: '天', kana: 'ひ', romaji: 'hi' },
        { lemma: '学生', meaning: '学生', kana: 'がくせい', romaji: 'gakusei' },
        { lemma: 'ありがとう', meaning: '谢谢', kana: 'ありがとう', romaji: 'arigatou' },
        { lemma: '食べる', meaning: '吃', kana: 'たべる', romaji: 'taberu' },
        {
          lemma: 'ありがとうございます',
          meaning: '非常感谢',
          kana: 'ありがとうございます',
          romaji: 'arigatougozaimasu',
        },
      ],
    });
    f.store.saveSettings(configured({ deck: japanese.id, dailyNew: 4 }));
    assert.equal(f.store.deckLanguage(japanese.id), 'ja');
    const japaneseQueue = f.store.queue();
    assert.equal(japaneseQueue.length, 4);
    assert.ok(japaneseQueue.every((card) => card.language === 'ja'));
    // 短词（日）和中/长词都会被抽到，不会只拿一类。
    const lengths = japaneseQueue.map((card) => card.lemma.length);
    assert.ok(Math.min(...lengths) <= 5);
    assert.ok(Math.max(...lengths) > 5);
  } finally {
    f.close();
  }
});

test('阅读：解析模型 JSON、答案越界归 0、判分与内置短文', () => {
  const raw = JSON.stringify({
    title: 'A Test Passage',
    passage: 'This is a short passage for testing.',
    questions: [
      {
        prompt: 'What is this?',
        options: ['A test', 'A book', 'A ship', 'A city'],
        answer: 0,
        explanation: '第一句说明了。',
      },
      {
        prompt: 'Why?',
        options: ['Because', 'No'],
        answer: 9,
        explanation: '越界归 0。',
      },
    ],
  });
  const exercise = parseReading(raw, 'B1');
  assert.equal(exercise.source, 'model');
  assert.equal(exercise.questions.length, 2);
  assert.equal(exercise.questions[1].answer, 0);
  assert.throws(() => parseReading('{}', 'B1'), /不完整/);

  const checked = checkReading(exercise, [0, 1]);
  assert.equal(checked.score, 1);
  assert.equal(checked.items[1].chosen, 1);
  assert.equal(checked.items[1].correct, false);

  const builtin = builtinReading('A2');
  assert.equal(builtin.source, 'builtin');
  assert.equal(builtin.level, 'A2');
  const perfect = checkReading(
    builtin,
    builtin.questions.map((question) => question.answer),
  );
  assert.equal(perfect.score, perfect.total);
});

test('写作：题目本地生成，反馈解析评分/总分/修改点', () => {
  const prompt = pickWritingPrompt();
  assert.ok(prompt.title && prompt.prompt);
  assert.equal(
    countEnglishWords('  This is   a test.  '),
    4,
  );
  const feedback = parseWritingFeedback(
    JSON.stringify({
      scores: { task: 6.5, coherence: 6, lexical: 7.25, grammar: 5.5 },
      strengths: ['结构清楚', '例子具体'],
      fixes: [
        { original: 'I am agree', suggestion: 'I agree', reason: 'agree 是动词' },
        { original: '', suggestion: 'x', reason: '' },
      ],
      rewritten: 'I agree with this view.',
    }),
    prompt,
    'This is a short essay for testing the writing feedback parser.',
  );
  assert.equal(feedback.scores.lexical, 7.5);
  assert.equal(feedback.overall, 6.5);
  assert.equal(feedback.fixes.length, 1);
  assert.equal(feedback.fixes[0].suggestion, 'I agree');
  assert.equal(feedback.wordCount, 11);
  assert.throws(
    () => parseWritingFeedback('{"scores":{}}', prompt, 'text'),
    /没有给出评分/,
  );
  assert.throws(
    () =>
      parseWritingFeedback(
        '{"scores":{"task":6,"coherence":6}}',
        prompt,
        'text',
      ),
    /评分不完整/,
  );
});

test('.xlsx：读取第一个工作表、保留中文与音标、转 TSV', () => {
  const buffer = fs.readFileSync('tests/fixtures/words.xlsx');
  const rows = xlsxRows(buffer);
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[0], ['单词', '释义', '音标', '例句']);
  assert.deepEqual(rows[1], ['apple', '苹果', '/ˈæpl/', 'An apple a day.']);
  const tsv = xlsxToTsv(buffer);
  assert.equal(tsv.truncated, false);
  assert.equal(tsv.text.split('\n').length, 4);
  assert.ok(tsv.text.includes('banana\t香蕉'));
  assert.throws(() => xlsxRows(Buffer.from('not a zip')), /不是有效的 .xlsx/);
});

test('输入库与今日：素材按语言隔离，标记后今日完成，输出计入今天', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ deck: 'ja-n5', dailyNew: 2 }));
    const now = new Date('2026-11-06T10:00:00');
    const ja = f.store.materials('ja', now);
    const en = f.store.materials('en', now);
    assert.equal(ja.length, 40);
    assert.equal(en.length, 40);
    assert.ok(ja.every((item) => item.language === 'ja'));
    assert.ok(en.every((item) => item.language === 'en'));

    const today = f.store.today(now);
    assert.equal(today.language, 'ja');
    assert.equal(today.material?.language, 'ja');
    assert.equal(today.materialDone, false);
    assert.equal(today.outputPrompt.language, 'ja');
    assert.equal(today.outputDone, false);

    const marked = f.store.markMaterial(today.material!.id, 2, now);
    assert.equal(marked.understood, 2);
    assert.equal(f.store.today(now).materialDone, true);
    assert.throws(() => f.store.markMaterial('missing', 2, now), /没有找到/);

    const prompt = pickOutputPrompt('ja', 0, now);
    f.store.saveOutput({
      id: 'out-1',
      language: 'ja',
      prompt,
      text: '今日は雨でした。家で本を読みました。',
      feedback: null,
      createdAt: now.toISOString(),
    });
    assert.equal(f.store.today(now).outputDone, true);
    const outputs = f.store.listOutputs('ja', 5);
    assert.equal(outputs.length, 1);
    assert.equal(outputs[0].feedback, null);
    assert.equal(f.store.listOutputs('en', 5).length, 0);
  } finally {
    f.close();
  }
});

test('听力日志：只听过也算今日完成，周统计分开读/听', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ deck: 'cet4', dailyNew: 2 }));
    const now = new Date('2026-11-06T10:00:00');
    const today = f.store.today(now);
    const materialId = today.material!.id;
    assert.equal(today.materialDone, false);
    assert.equal(f.store.material(materialId, now)!.listened, false);

    const listened = f.store.markListened(materialId, now);
    assert.equal(listened.listened, true);
    assert.equal(listened.read, false);
    assert.equal(listened.understood, null);
    assert.equal(f.store.today(now).materialDone, true);

    const read = f.store.markMaterial(materialId, 2, now);
    assert.equal(read.read, true);
    assert.equal(read.understood, 2);
    assert.equal(read.listened, true);

    const weekly = f.store.weekly('en', now);
    assert.equal(weekly.inputs, 1);
    assert.equal(weekly.readInputs, 1);
    assert.equal(weekly.listenInputs, 1);
    assert.throws(() => f.store.markListened('missing', now), /没有找到/);
  } finally {
    f.close();
  }
});

test('雅思听力：题面不泄答案，判分忽略大小写/标点，听力记录可回读', () => {
  const drills = listListeningDrills();
  assert.equal(drills.length, 6);
  assert.ok(drills.every((drill) => drill.questions.length > 0));
  assert.equal('answer' in drills[0].questions[0], false);
  assert.equal('answerIndex' in drills[0].questions[0], false);

  const spelling = checkListeningDrill('lis-s1-spelling', {
    q1: 'thornton',
    q2: 'gl8 4qj',
    q3: '27th September',
    q4: '£16.50',
    q5: '7:45',
    q6: 'Bramble Lane',
    q7: 'ext. 204',
    q8: 'Monday & Thursday',
  });
  assert.equal(spelling.score, 8);
  assert.equal(spelling.total, 8);

  const hall = checkListeningDrill('lis-s1-hall', {
    q1: 'Kowalski',
    q2: '07734215908',
    q3: '18 May',
    q4: 'Oak Room',
    q5: '85',
    q6: '20',
  });
  assert.equal(hall.score, 6);

  const choice = checkListeningDrill('lis-s3-project', {
    q1: '1',
    q2: '1',
    q3: '1',
    q4: '0',
    q5: '1',
    q6: '0',
  });
  assert.equal(choice.score, 6);
  const blankChoice = checkListeningDrill('lis-s3-project', { q4: '' });
  assert.equal(blankChoice.items[3].correct, false);

  const wrong = checkListeningDrill('lis-s1-spelling', { q1: 'Watson' });
  assert.equal(wrong.score, 0);
  assert.equal(wrong.items[0].expected, 'Thornton');
  assert.equal(normalizeListeningAnswer(' £16.50 '), normalizeListeningAnswer('16.50'));
  assert.throws(() => checkListeningDrill('missing', {}), /没有找到/);

  const f = fixture();
  try {
    f.store.saveListeningAttempt({
      id: 'attempt-1',
      drillId: 'lis-s1-hall',
      title: '预订社区活动室',
      score: 5,
      total: 6,
      createdAt: '2026-11-06T10:00:00.000Z',
    });
    const attempts = f.store.listListeningAttempts(10);
    assert.equal(attempts.length, 1);
    assert.equal(attempts[0].score, 5);
  } finally {
    f.close();
  }
});

test('卡点重练：忘记过的已学卡进入 weak 队列，新卡不混进来', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ deck: 'daily', dailyNew: 2, dailyReview: 10 }));
    const first = f.store.queue();
    assert.equal(first.length, 2);
    f.store.review(first[0].id, 3);
    f.store.review(first[0].id, 1);
    const weak = f.store.queue(new Date(), 'weak');
    assert.equal(weak.length, 1);
    assert.equal(weak[0].id, first[0].id);
    assert.ok(weak[0].state === 'relearning' || weak[0].lapses > 0);
    assert.equal(f.store.today().weakCount, 1);
  } finally {
    f.close();
  }
});

test('日语输出题：按 N5/N4/N3 过滤，全部仍含旧通用题', () => {
  const now = new Date('2026-11-26T00:00:00.000Z');
  const n5 = pickOutputPrompt('ja', 0, now, 'N5');
  const n4 = pickOutputPrompt('ja', 0, now, 'N4');
  const n3 = pickOutputPrompt('ja', 0, now, 'N3');
  assert.equal(n5.level, 'N5');
  assert.equal(n4.level, 'N4');
  assert.equal(n3.level, 'N3');
  assert.notEqual(n5.prompt, n4.prompt);
  assert.ok(listOutputPrompts('ja', 'N5').every((item) => item.level === 'N5'));
  assert.ok(listOutputPrompts('ja', 'all').length > listOutputPrompts('ja', 'N5').length);
  // 英语不参与等级过滤，返回原题。
  assert.equal(pickOutputPrompt('en', 0, now, 'N5').language, 'en');
});

test('输出反馈解析：只取 1–3 条修改，保留自然版本和优点', () => {
  const feedback = parseOutputFeedback(
    JSON.stringify({
      corrected: 'I went to the store yesterday.',
      praise: ['时态用对了'],
      fixes: [
        { original: 'I go to store', suggestion: 'I went to the store', reason: '过去时 + 冠词' },
        { original: '', suggestion: 'x', reason: '' },
      ],
    }),
  );
  assert.equal(feedback.corrected, 'I went to the store yesterday.');
  assert.equal(feedback.fixes.length, 1);
  assert.equal(feedback.praise[0], '时态用对了');
  assert.throws(() => parseOutputFeedback('{}'), /没有给出可用的批改/);
});

test('错误本与周复盘：错句入卡、weak 能抽到、周报统计输入/输出/修改', () => {
  const f = fixture();
  try {
    f.store.saveSettings(configured({ deck: 'daily', dailyNew: 2, dailyReview: 10 }));
    const now = new Date('2026-11-06T10:00:00');
    const added = f.store.addError({
      original: 'I go to store yesterday.',
      suggestion: 'I went to the store yesterday.',
      reason: '过去时 + 冠词',
    });
    assert.equal(added.existed, false);
    assert.ok(added.card.tags.includes('output-error'));
    assert.match(added.card.meaning, /I went to the store/);
    const duplicate = f.store.addError({
      original: 'I go to store yesterday.',
      suggestion: 'I went to the store yesterday.',
    });
    assert.equal(duplicate.existed, true);
    assert.equal(f.store.errors().filter((item) => item.kind === 'output').length, 1);

    // 新加的错句卡还没复习，也应该进 weak。
    const weak = f.store.queue(now, 'weak');
    assert.ok(weak.some((card) => card.id === added.card.id));

    f.store.review(added.card.id, 3, now);
    // 新词第一次“记住了”只是毕业；第二次才是真正的复习，才进周报的 reviewed/accuracy。
    f.store.review(added.card.id, 3, now);
    f.store.markMaterial(f.store.materials('en', now)[0].id, 2, now);
    f.store.saveOutput({
      id: 'out-weekly',
      language: 'en',
      prompt: pickOutputPrompt('en', 0, now),
      text: 'I go to store yesterday.',
      feedback: {
        corrected: 'I went to the store yesterday.',
        praise: ['意思清楚'],
        fixes: [
          {
            original: 'I go to store yesterday.',
            suggestion: 'I went to the store yesterday.',
            reason: '时态',
          },
        ],
      },
      createdAt: now.toISOString(),
    });

    const weekly = f.store.weekly('en', now);
    assert.equal(weekly.reviewed, 1);
    assert.equal(weekly.newWords, 1);
    assert.equal(weekly.accuracy, 1);
    assert.equal(weekly.inputs, 1);
    assert.equal(weekly.outputs, 1);
    assert.equal(weekly.fixes, 1);
    assert.equal(weekly.topErrors[0]?.label, '时态');
    assert.equal(weekly.weakCount >= 1, true);
  } finally {
    f.close();
  }
});

test('周复盘写记忆：同周只保留一张候选卡，文本含复习/输入/输出/卡点', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-language-weekly-'));
  const memory = new MemoryStore(dir);
  try {
    const event = (id: string): MemoryEvent => ({
      id,
      module: 'language',
      kind: 'language.weekly',
      namespace: 'rooms/language',
      occurredAt: '2026-11-06T10:00:00.000Z',
      payload: {
        languageName: '英语',
        weekStart: '2026-10-31',
        weekEnd: '2026-11-06',
        reviewed: 20,
        newWords: 8,
        accuracy: 0.8,
        inputs: 3,
        outputs: 2,
        fixes: 4,
        weakCount: 2,
      },
      status: 'pending',
      attempts: 0,
      createdAt: '2026-11-06T10:00:00.000Z',
    });
    processMemoryEvent(memory, event('w1'));
    let cards = memory.listCards().filter((card) => card.module === 'language');
    assert.equal(cards.length, 1);
    assert.match(cards[0].text, /英语本周（2026-10-31–2026-11-06）/);
    assert.match(cards[0].text, /输入 3 段、输出 2 次、改 4 处/);
    processMemoryEvent(memory, event('w2'));
    cards = memory.listCards().filter((card) => card.module === 'language');
    assert.equal(cards.length, 1);
  } finally {
    memory.connection.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
