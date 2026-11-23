import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import type { LabSettings } from '../src/shared/types.ts';
import { MemoryStore } from '../server/memory.ts';
import { buildSystemPrompt } from '../server/persona.ts';
import {
  buildEpisodeDigestPrompt,
  captureEpisodeFromMessages,
  episodeDraftFromDigest,
  episodeQueryTerms,
  formatEpisodeDigest,
  normalizeEpisodeInput,
  parseEpisodeDigest,
  scoreEpisode,
  selectEpisodes,
  validateEpisodeDigest,
  type EpisodeMessage,
  type MemoryEpisode,
} from '../server/memory-episodes.ts';

function episode(overrides: Partial<MemoryEpisode> = {}): MemoryEpisode {
  const now = new Date().toISOString();
  return {
    id: 'ep1',
    namespace: 'rooms/chat',
    room: 'chat',
    title: '备考雅思的一周',
    summary: '用户连续三天准备雅思阅读，情绪有点紧张。',
    summaryKind: 'raw',
    digest: null,
    startedAt: '2026-11-01T00:00:00.000Z',
    endedAt: '2026-11-03T00:00:00.000Z',
    sourceRefs: ['msg-1'],
    tags: ['雅思', '学习'],
    sensitivity: 'normal',
    status: 'active',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function digestMessages(): EpisodeMessage[] {
  return [
    { id: 'u1', role: 'user', content: '昨晚那本小说后来怎么了？', createdAt: '2026-11-16T01:20:00.000Z' },
    { id: 'a1', role: 'assistant', content: '我按你之前提到的设定往下推了一版：主角没回去。', createdAt: '2026-11-16T01:21:00.000Z' },
    { id: 'u2', role: 'user', content: '那你觉得结尾该怎么收？', createdAt: '2026-11-16T01:22:00.000Z' },
    { id: 'a2', role: 'assistant', content: '我建议停在雨里那场戏，不把话说尽。', createdAt: '2026-11-16T01:23:00.000Z' },
  ];
}

test('normalizeEpisodeInput：默认值、去空白、时间校验、敏感隔离', () => {
  const now = new Date('2026-11-10T12:00:00.000Z');
  const draft = normalizeEpisodeInput(
    {
      title: '  雅思  备考  ',
      summary: '  连续三天做阅读。 ',
      startedAt: '2026-11-01T00:00:00.000Z',
      tags: ['雅思', ' 雅思 ', '学习'],
    },
    now,
  );
  assert.equal(draft.title, '雅思 备考');
  assert.equal(draft.summary, '连续三天做阅读。');
  assert.equal(draft.endedAt, draft.startedAt);
  assert.deepEqual(draft.tags, ['雅思', '学习']);
  assert.equal(draft.namespace, 'rooms/chat');

  const privateDraft = normalizeEpisodeInput(
    {
      title: '咨询片段',
      summary: '用户聊到最近压力很大。',
      startedAt: '2026-11-01T00:00:00.000Z',
      sensitivity: 'private',
    },
    now,
  );
  assert.equal(privateDraft.namespace, 'private/episodes');
  assert.equal(privateDraft.sensitivity, 'private');
});

test('normalizeEpisodeInput：缺标题/摘要、非法时间、结束早于开始都拒绝', () => {
  assert.throws(() => normalizeEpisodeInput({ title: '', summary: 'x', startedAt: '2026-11-01' }));
  assert.throws(() => normalizeEpisodeInput({ title: 'x', summary: '', startedAt: '2026-11-01' }));
  assert.throws(() =>
    normalizeEpisodeInput({ title: 'x', summary: '摘要', startedAt: 'not-a-date' }),
  );
  assert.throws(() =>
    normalizeEpisodeInput({
      title: 'x',
      summary: '摘要',
      startedAt: '2026-11-03',
      endedAt: '2026-11-01',
    }),
  );
  assert.throws(() =>
    normalizeEpisodeInput({
      title: 'x',
      summary: '摘要',
      startedAt: '2026-11-20',
    }, new Date('2026-11-10T00:00:00.000Z')),
  );
});

test('episodeQueryTerms/scoreEpisode：中文 bigram、标签命中、时间衰减', () => {
  assert.deepEqual(episodeQueryTerms('雅思 学习'), ['雅思', '学习']);
  assert.ok(episodeQueryTerms('雅思阅读').includes('雅思'));
  const now = new Date('2026-11-10T00:00:00.000Z');
  const recent = scoreEpisode(episode({ endedAt: '2026-11-09T00:00:00.000Z' }), '雅思', now);
  const old = scoreEpisode(episode({ endedAt: '2026-08-01T00:00:00.000Z' }), '雅思', now);
  assert.ok(recent > old);
  assert.equal(scoreEpisode(episode(), '不存在的词', now), 0);
});

test('selectEpisodes：相关排序、默认排除敏感/归档、无查询按时间倒序', () => {
  const now = new Date('2026-11-10T00:00:00.000Z');
  const list = [
    episode({ id: 'a', title: '雅思阅读', endedAt: '2026-11-09T00:00:00.000Z' }),
    episode({ id: 'b', title: '做饭', summary: '晚上做了番茄炒蛋。', tags: ['做饭'], endedAt: '2026-11-08T00:00:00.000Z' }),
    episode({ id: 'c', title: '心理咨询', sensitivity: 'sensitive', endedAt: '2026-11-10T00:00:00.000Z' }),
    episode({ id: 'd', title: '归档情节', status: 'archived', endedAt: '2026-11-07T00:00:00.000Z' }),
  ];

  const matched = selectEpisodes(list, '雅思', { now, limit: 2 });
  assert.deepEqual(matched.map((item) => item.id), ['a']);
  assert.equal(selectEpisodes(list, '', { now, limit: 4 }).length, 2);
  assert.equal(selectEpisodes(list, '', { now, limit: 4 })[0]?.id, 'a');
  assert.deepEqual(
    selectEpisodes(list, '心理咨询', { now, includeSensitive: true }).map((item) => item.id),
    ['c'],
  );
  assert.equal(selectEpisodes(list, '', { now, limit: 0 }).length, 0);
});

test('captureEpisodeFromMessages：只取用户普通消息，保留时间/来源/敏感标记', () => {
  const draft = captureEpisodeFromMessages([
    { id: 'm1', role: 'user', content: '  今天准备雅思阅读  ', createdAt: '2026-11-01T08:00:00.000Z' },
    { id: 'm2', role: 'assistant', content: '好，先做 Passage 1。', createdAt: '2026-11-01T08:01:00.000Z' },
    { id: 'm3', role: 'user', content: '压力有点大', createdAt: '2026-11-01T08:02:00.000Z' },
    { id: 'm4', role: 'assistant', content: '主动消息', createdAt: '2026-11-01T08:03:00.000Z', proactive: true },
    { id: 'm5', role: 'assistant', content: '[错误] 请求失败', createdAt: '2026-11-01T08:04:00.000Z' },
  ]);
  assert.ok(draft);
  assert.equal(draft.title, '今天准备雅思阅读');
  assert.equal(draft.summary, '今天准备雅思阅读；压力有点大');
  assert.equal(draft.startedAt, '2026-11-01T08:00:00.000Z');
  assert.equal(draft.endedAt, '2026-11-01T08:02:00.000Z');
  assert.deepEqual(draft.sourceRefs, ['m1', 'm2', 'm3']);
  assert.equal(draft.sensitivity, 'normal');

  const sensitive = captureEpisodeFromMessages(
    [{ id: 'm1', role: 'user', content: '最近很焦虑', createdAt: '2026-11-01T08:00:00.000Z' }],
    { sensitivity: 'sensitive' },
  );
  assert.equal(sensitive?.sensitivity, 'sensitive');
  assert.equal(
    captureEpisodeFromMessages([
      { id: 'm1', role: 'assistant', content: '只有回复', createdAt: '2026-11-01T08:00:00.000Z' },
    ]),
    null,
  );
});

test('normalizeEpisodeInput：digest 合法才落 model，否则 raw', () => {
  const now = new Date('2026-11-10T12:00:00.000Z');
  const summary = '用户：问结尾；他：建议停在雨里';
  const raw = normalizeEpisodeInput(
    { title: '小说讨论', summary, startedAt: '2026-11-01T00:00:00.000Z' },
    now,
  );
  assert.equal(raw.summaryKind, 'raw');
  assert.equal(raw.digest, null);

  const digest = {
    points: [{ speaker: 'ai' as const, text: '他建议停在雨里', refs: ['a2'] }],
    open: '',
  };
  const model = normalizeEpisodeInput(
    {
      title: '小说讨论',
      summary,
      startedAt: '2026-11-01T00:00:00.000Z',
      summaryKind: 'model',
      digest,
    },
    now,
  );
  assert.equal(model.summaryKind, 'model');
  assert.deepEqual(model.digest, digest);

  const broken = normalizeEpisodeInput(
    {
      title: '小说讨论',
      summary,
      startedAt: '2026-11-01T00:00:00.000Z',
      summaryKind: 'model',
      digest: { points: [], open: '' },
    },
    now,
  );
  assert.equal(broken.summaryKind, 'raw');
  assert.equal(broken.digest, null);
});

test('buildEpisodeDigestPrompt：带 id/角色、要求双方覆盖、重试补缺失 id', () => {
  const messages = digestMessages();
  const prompt = buildEpisodeDigestPrompt(messages);
  assert.match(prompt, /\[id=u1\] 用户：/);
  assert.match(prompt, /\[id=a1\] 他：/);
  assert.match(prompt, /他的每一条回复也必须被至少一条 point 的 refs 覆盖/);
  assert.doesNotMatch(prompt, /smalltalk/);
  assert.equal(buildEpisodeDigestPrompt([]), '');

  const retry = buildEpisodeDigestPrompt(messages, { missing: ['a2', '不在窗口里'] });
  assert.match(retry, /漏掉了这些消息：a2/);
  assert.doesNotMatch(retry, /不在窗口里/);
});

test('parseEpisodeDigest：容忍围栏和前后杂物，拒绝坏 JSON/坏形状', () => {
  const raw =
    '好的，这是纪要：\n```json\n{"points":[{"speaker":"ai","text":"他建议停在雨里","refs":["a2"]}],"open":"结尾还没定"}\n```';
  const digest = parseEpisodeDigest(raw);
  assert.ok(digest);
  assert.equal(digest.points[0]?.speaker, 'ai');
  assert.equal(digest.points[0]?.text, '他建议停在雨里');
  assert.deepEqual(digest.points[0]?.refs, ['a2']);
  assert.equal(digest.open, '结尾还没定');

  assert.equal(parseEpisodeDigest(''), null);
  assert.equal(parseEpisodeDigest('不是 JSON'), null);
  assert.equal(parseEpisodeDigest('{"points":[]}'), null);
  assert.equal(
    parseEpisodeDigest('{"points":[{"speaker":"nobody","text":"某句话","refs":["u1"]}]}'),
    null,
  );
  assert.equal(parseEpisodeDigest('{"points":[{"speaker":"user","text":"","refs":["u1"]}]}'), null);
  assert.equal(parseEpisodeDigest('{"points":[{"speaker":"user","text":"太短","refs":[]}]}'), null);

  const loose = parseEpisodeDigest(
    '{"points":[{"speaker":"assistant","text":"他答了一句","refs":["a1"]}]}',
  );
  assert.equal(loose?.points[0]?.speaker, 'ai');
});

test('validateEpisodeDigest：user 与 assistant 每条都必须被 point 覆盖', () => {
  const messages = digestMessages();
  const points = [
    { speaker: 'user' as const, text: '用户问小说后续', refs: ['u1'] },
    { speaker: 'ai' as const, text: '他讲了主角没回去', refs: ['a1'] },
    { speaker: 'user' as const, text: '用户问结尾', refs: ['u2'] },
    { speaker: 'ai' as const, text: '他建议停在雨里', refs: ['a2'] },
  ];
  const all = validateEpisodeDigest({ points, open: '' }, messages);
  assert.equal(all.ok, true);
  assert.deepEqual(all.missing, []);

  const missingAi = validateEpisodeDigest({ points: points.slice(0, 3), open: '' }, messages);
  assert.equal(missingAi.ok, false);
  assert.deepEqual(missingAi.missing, ['a2']);

  const missingUser = validateEpisodeDigest(
    { points: [points[0], points[1], points[3]], open: '' },
    messages,
  );
  assert.equal(missingUser.ok, false);
  assert.deepEqual(missingUser.missing, ['u2']);

  const badRef = validateEpisodeDigest(
    { points: [...points, { speaker: 'ai', text: '编的', refs: ['nope'] }], open: '' },
    messages,
  );
  assert.equal(badRef.ok, false);
  assert.deepEqual(badRef.missing, []);

  assert.equal(validateEpisodeDigest({ points: [], open: '' }, messages).ok, false);
});

test('formatEpisodeDigest：双方要点拼成可读纪要，open 追加', () => {
  const digest = {
    points: [
      { speaker: 'user' as const, text: '用户问小说后续', refs: ['u1'] },
      { speaker: 'ai' as const, text: '他讲了主角没回去', refs: ['a1'] },
    ],
    open: '结尾还没定',
  };
  assert.equal(
    formatEpisodeDigest(digest),
    '用户：用户问小说后续；他：他讲了主角没回去｜没聊完：结尾还没定',
  );
  assert.equal(formatEpisodeDigest({ points: [], open: '' }), '');
});

test('episodeDraftFromDigest：标题取第一条、来源覆盖窗口、model 标记', () => {
  const messages = digestMessages();
  const digest = {
    points: [
      { speaker: 'user' as const, text: '用户问小说后续', refs: ['u1', 'a1'] },
      { speaker: 'user' as const, text: '用户问结尾', refs: ['u2', 'a2'] },
    ],
    open: '',
  };
  const draft = episodeDraftFromDigest(digest, messages, { sensitivity: 'sensitive' });
  assert.ok(draft);
  assert.equal(draft.title, '用户问小说后续');
  assert.equal(draft.summaryKind, 'model');
  assert.equal(draft.sensitivity, 'sensitive');
  assert.deepEqual(draft.sourceRefs, ['u1', 'a1', 'u2', 'a2']);
  assert.equal(draft.startedAt, messages[0]?.createdAt);
  assert.equal(draft.endedAt, messages[3]?.createdAt);
  assert.equal(draft.digest?.points.length, 2);

  assert.equal(episodeDraftFromDigest(digest, [], {}), null);
});

test('buildSystemPrompt 只在传 episodeLines 时加入最近情节段', () => {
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
    memoryEpisodesEnabled: true,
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

  const without = buildSystemPrompt('人设正文', settings, []);
  assert.doesNotMatch(without, /【最近情节/);
  assert.match(without, /写作房间/);
  assert.match(without, /不要说自己看不到写作模块/);

  const withWriting = buildSystemPrompt(
    '人设正文',
    settings,
    [],
    undefined,
    undefined,
    undefined,
    undefined,
    ['写作房间：《测试》3 字 / 1 场。'],
  );
  assert.match(withWriting, /【今天的状态（只作背景）】/);
  assert.match(withWriting, /写作房间：《测试》3 字 \/ 1 场/);
  assert.match(withWriting, /不要声称看过正文/);

  const withEpisodes = buildSystemPrompt(
    '人设正文',
    settings,
    [],
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    ['[情节 | 2026-11-01–2026-11-03 | chat] 雅思备考的一周：连续三天做阅读'],
  );
  assert.match(withEpisodes, /【最近情节（只作背景）】/);
  assert.match(withEpisodes, /雅思备考的一周/);
  assert.match(withEpisodes, /不要逐条复述/);

  const withSteward = buildSystemPrompt(
    '人设正文',
    settings,
    [],
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    ['[专注 | 2026-11-22] 下午完成了 50 分钟。'],
    ['[今天 12:00] 提醒：12 分钟后提醒你洗脸。'],
  );
  assert.match(withSteward, /【其他房间的记忆（只作背景）】/);
  assert.match(withSteward, /下午完成了 50 分钟/);
  assert.match(withSteward, /【你之前主动发过的消息（应用代发）】/);
  assert.match(withSteward, /12 分钟后提醒你洗脸/);
});

test('MemoryStore：重算旧纪要只改摘要/结构化纪要，坏输入拒绝', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-episode-recompute-'));
  const store = new MemoryStore(dir);
  try {
    const saved = store.insertEpisode({
      title: '一条旧 raw 情节',
      summary: '用户原话拼接',
      startedAt: '2026-11-07T00:00:00.000Z',
      endedAt: '2026-11-07T00:10:00.000Z',
      sourceRefs: ['msg-10', 'msg-11'],
    });
    assert.equal(saved.summaryKind, 'raw');

    const digest = {
      points: [
        { speaker: 'user' as const, text: '用户问小说续写', refs: ['msg-10'] },
        { speaker: 'ai' as const, text: '他建议从雨戏切入', refs: ['msg-11'] },
      ],
      open: '',
    };
    assert.equal(
      store.updateEpisodeDigest(saved.id, {
        summary: formatEpisodeDigest(digest),
        digest,
      }),
      true,
    );
    const updated = store.episodeById(saved.id);
    assert.equal(updated?.summaryKind, 'model');
    assert.equal(updated?.summary, '用户：用户问小说续写；他：他建议从雨戏切入');
    assert.equal(updated?.digest?.points.length, 2);
    assert.equal(updated?.title, '一条旧 raw 情节', '标题不动');

    assert.equal(
      store.updateEpisodeDigest(saved.id, { summary: '坏摘要', digest: { points: [], open: '' } }),
      false,
    );
    assert.equal(store.updateEpisodeDigest('missing', { summary: '坏摘要', digest }), false);
  } finally {
    try {
      store.connection.close();
    } catch {
      // 已关闭时忽略。
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('MemoryStore：按 id 取情节、可删除；删的是 L1 行不是聊天原文', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-episode-delete-'));
  const store = new MemoryStore(dir);
  try {
    const saved = store.insertEpisode({
      title: '一条待删的情节',
      summary: '用户：问小说；他：给了建议',
      startedAt: '2026-11-06T00:00:00.000Z',
      endedAt: '2026-11-06T00:10:00.000Z',
      sourceRefs: ['msg-9'],
    });
    assert.equal(store.episodeById(saved.id)?.id, saved.id);
    assert.equal(store.deleteEpisode(saved.id), true);
    assert.equal(store.episodeById(saved.id), null);
    assert.equal(store.deleteEpisode(saved.id), false);
  } finally {
    try {
      store.connection.close();
    } catch {
      // 已关闭时忽略。
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('MemoryStore：schema v3、写入/读取/检索情节，老库自动迁移', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-episodes-'));
  // 模拟 v1 库：只有 schema_migrations=1，没有 memory_episodes。
  const raw = new DatabaseSync(path.join(dir, 'memory.sqlite'));
  raw.exec(`
    create table schema_migrations(
      version integer primary key, name text not null, applied_at text not null
    );
    insert into schema_migrations(version, name, applied_at)
      values (1, 'baseline: memory M0/M1 + rooms', '2026-11-01T00:00:00.000Z');
  `);
  raw.close();

  const store = new MemoryStore(dir);
  try {
    assert.equal(store.schemaVersion(), 3);
    const columns = new Set(
      (
        store.connection.prepare('pragma table_info(memory_episodes)').all() as Array<{
          name: string;
        }>
      ).map((column) => column.name),
    );
    assert.equal(columns.has('summary_kind'), true);
    assert.equal(columns.has('digest_json'), true);
    assert.equal(store.episodes().length, 0);

    const saved = store.insertEpisode({
      title: '雅思备考的一周',
      summary: '用户连续三天准备雅思阅读，情绪有点紧张。',
      startedAt: '2026-11-01T00:00:00.000Z',
      endedAt: '2026-11-03T00:00:00.000Z',
      tags: ['雅思', '学习'],
      sourceRefs: ['msg-1'],
    });
    assert.match(saved.id, /^ep_/);
    assert.equal(store.episodes().length, 1);
    assert.equal(store.searchEpisodes('雅思')[0]?.id, saved.id);
    assert.equal(store.hasEpisodeWithSource('msg-1'), true);
    assert.equal(store.hasEpisodeOverlap(['msg-1']), true);
    assert.equal(store.hasEpisodeOverlap(['msg-2']), false);
    const pack = store.contextPack({ module: 'chat', query: '雅思' });
    assert.equal(pack.episodes.length, 1);
    assert.match(pack.episodes[0] ?? '', /雅思备考的一周/);
    assert.match(pack.episodes[0] ?? '', /2026-11-01–2026-11-03/);
    assert.equal(store.episodePromptLines('雅思', 2).length, 1);

    store.insertEpisode({
      title: '心理咨询片段',
      summary: '用户聊到最近压力很大。',
      startedAt: '2026-11-04T00:00:00.000Z',
      sensitivity: 'sensitive',
    });
    assert.equal(store.searchEpisodes('压力').length, 0);
    assert.equal(store.searchEpisodes('压力', { includeSensitive: true }).length, 1);
    assert.equal(store.episodes().length, 2);
    assert.equal(store.contextPack({ module: 'chat', query: '压力' }).episodes.length, 0);
    assert.equal(store.contextPack({ module: 'chat', query: '' }).episodes.length, 1);
    assert.equal(store.episodePromptLines('压力', 2).length, 0);

    // v3：模型纪要落库并读回（summary_kind/digest_json）。
    const digest = {
      points: [
        { speaker: 'user' as const, text: '用户问雅思怎么练', refs: ['msg-2'] },
        { speaker: 'ai' as const, text: '他建议先做 Passage 1', refs: ['msg-3'] },
      ],
      open: '',
    };
    const modelEpisode = store.insertEpisode({
      title: '雅思练习建议',
      summary: formatEpisodeDigest(digest),
      summaryKind: 'model',
      digest,
      startedAt: '2026-11-05T00:00:00.000Z',
      endedAt: '2026-11-05T00:10:00.000Z',
      sourceRefs: ['msg-2', 'msg-3'],
    });
    assert.equal(modelEpisode.summaryKind, 'model');
    const stored = store.episodes()[0];
    assert.equal(stored?.id, modelEpisode.id);
    assert.equal(stored?.summaryKind, 'model');
    assert.deepEqual(stored?.digest, digest);
    const modelLine =
      store.episodePromptLines('雅思', 5).find((line) => line.includes('[纪要 ')) ?? '';
    assert.match(modelLine, /\[纪要 .* \| chat\]/);
    assert.match(modelLine, /他：他建议先做 Passage 1/);
  } finally {
    try {
      store.connection.close();
    } catch {
      // 已关闭时忽略
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
