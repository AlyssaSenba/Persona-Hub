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
  captureEpisodeFromMessages,
  episodeQueryTerms,
  normalizeEpisodeInput,
  scoreEpisode,
  selectEpisodes,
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
});

test('MemoryStore：schema v2、写入/读取/检索情节，老库自动迁移', () => {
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
    assert.equal(store.schemaVersion(), 2);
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
  } finally {
    try {
      store.connection.close();
    } catch {
      // 已关闭时忽略
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
