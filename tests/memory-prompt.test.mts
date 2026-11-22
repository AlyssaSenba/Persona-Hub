import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { ChatMessage, LabSettings } from '../src/shared/types.ts';
import { MemoryStore, parseMemoryExtraction } from '../server/memory.ts';
import { ProactiveStore } from '../server/proactive.ts';

const settings = { memoryEnabled: true } as LabSettings;

function withStore(run: (store: MemoryStore) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-memory-prompt-'));
  const store = new MemoryStore(dir);
  try {
    run(store);
  } finally {
    try {
      store.connection.close();
    } catch {
      // 已关闭时忽略。
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** addCard 会把 core 卡降成 candidate，测试里再收下才生效。 */
function addActive(store: MemoryStore, draft: Record<string, unknown>) {
  const card = store.addCard({
    text: '占位',
    layer: 'semantic',
    kind: 'fact',
    subject: 'user',
    tags: [],
    context: '',
    confidence: 0.9,
    sourceRefs: [],
    visibility: 'visible',
    sensitivity: 'normal',
    r18: false,
    status: 'active',
    ...draft,
  } as never);
  if (card.status !== 'active') store.updateCard(card.id, 'approve');
  return card;
}

function stamp(store: MemoryStore, id: string, iso: string): void {
  store.connection.prepare('update memories set created_at = ? where id = ?').run(iso, id);
}

test('core 卡超过 12 条时保留最新的，而不是被最老的挤掉', () => {
  withStore((store) => {
    const ids: string[] = [];
    for (let index = 0; index < 14; index += 1) {
      const card = addActive(store, {
        text: `第 ${index + 1} 条核心记忆。`,
        layer: 'core',
        kind: 'relationship',
      });
      ids.push(card.id);
      stamp(store, card.id, new Date(Date.UTC(2026, 10, 1, 0, index)).toISOString());
    }

    const core = store.coreCards();
    assert.equal(core.length, 14, '14 条 core 都应进提示词（旧实现只给最老的 12 条）');
    assert.equal(core[0]?.text, '第 14 条核心记忆。', '应按时间倒序，最新的一条在最前');
    assert.equal(core.at(-1)?.text, '第 1 条核心记忆。');
  });
});

test('句子里没有关键词时，最近写下的事实仍然进提示词', () => {
  withStore((store) => {
    const older = addActive(store, { text: '用户喜欢晚上写代码。' });
    stamp(store, older.id, '2026-11-01T00:00:00.000Z');
    const fresh = addActive(store, { text: '用户昨晚在聊小说设定：翻译器只翻译身体当下的状态。' });
    stamp(store, fresh.id, '2026-11-16T17:00:00.000Z');

    // 这句话和上面两张卡都没有 bigram 交集：旧实现这里只会返回 0 条。
    const lines = store.promptLines('还记得昨晚我们说了什么吗', settings);
    assert.ok(
      lines.some((line) => line.includes('用户昨晚在聊小说设定')),
      `最近的事实应被带上，实际：${JSON.stringify(lines)}`,
    );
  });
});

test('最近事实与关键词命中重合时只出现一次', () => {
  withStore((store) => {
    addActive(store, { text: '昨晚我们聊了小说设定。' });
    const lines = store.promptLines('昨晚我们聊了什么', settings);
    const hits = lines.filter((line) => line.includes('昨晚我们聊了小说设定。'));
    assert.equal(hits.length, 1);
  });
});

test('敏感事实不会从“最近”通道漏进普通提示词', () => {
  withStore((store) => {
    addActive(store, {
      text: '用户提到最近心理压力很大。',
      layer: 'sensitive',
      sensitivity: 'sensitive',
    });
    const lines = store.promptLines('还记得昨晚我们说了什么吗', settings);
    assert.ok(!lines.some((line) => line.includes('心理压力')));
  });
});

test('关闭记忆时 promptLines 返回空数组', () => {
  withStore((store) => {
    addActive(store, { text: '用户喜欢晚上写代码。' });
    assert.deepEqual(store.promptLines('还记得昨晚我们说了什么吗', { memoryEnabled: false } as LabSettings), []);
  });
});

test('按“谁说的/什么性质”分组注入；他的卡片每轮最多 3 条、不进 core', () => {
  withStore((store) => {
    addActive(store, { text: '用户不吃香菜。' });
    addActive(store, {
      text: '我们约好周日一起看电影。',
      speaker: 'both',
      claim: 'commitment',
      layer: 'core',
      kind: 'relationship',
    });
    for (let index = 0; index < 5; index += 1) {
      addActive(store, {
        text: `他建议先写开头第 ${index} 版。`,
        speaker: 'ai',
        claim: 'stance',
        namespace: 'global/ai',
      });
    }
    addActive(store, {
      text: '他坚持不替用户做决定。',
      speaker: 'ai',
      claim: 'stance',
      layer: 'core',
    });
    assert.equal(
      store.coreCards().some((card) => card.text.includes('不替用户做决定')),
      false,
      '他说过的立场不占 core 名额',
    );

    const lines = store.promptLines('开头', settings);
    assert.ok(lines.includes('【我记得你说过】'));
    assert.ok(lines.includes('【我们约定过】'));
    assert.ok(lines.includes('【我记得我说过】'));
    assert.ok(lines.some((line) => line.includes('不吃香菜')));
    assert.ok(lines.some((line) => line.includes('周日一起看电影')));
    const aiStart = lines.indexOf('【我记得我说过】');
    const aiLines = lines.slice(aiStart + 1);
    assert.ok(aiLines.length <= 3, `他说过的话最多 3 条，实际 ${aiLines.length}`);
  });
});

test('parseMemoryExtraction：读取 speaker/claim，他的话进 global/ai', () => {
  const messages: ChatMessage[] = [
    { id: 'm1', role: 'user', content: '你觉得我该先写哪段？', createdAt: '2026-11-16T10:00:00.000Z' },
    { id: 'm2', role: 'assistant', content: '先写第一场。', createdAt: '2026-11-16T10:01:00.000Z' },
  ];
  const raw = JSON.stringify({
    memories: [
      {
        text: '他建议先写第一场。',
        speaker: 'ai',
        claim: 'stance',
        confidence: 0.9,
        sourceRefs: ['m2'],
      },
      {
        text: '用户打算先写第一场。',
        speaker: 'user',
        claim: 'fact',
        confidence: 0.9,
        sourceRefs: ['m1'],
      },
    ],
  });
  const drafts = parseMemoryExtraction(raw, messages, [], settings);
  assert.equal(drafts[0]?.speaker, 'ai');
  assert.equal(drafts[0]?.claim, 'stance');
  assert.equal(drafts[0]?.namespace, 'global/ai');
  assert.equal(drafts[1]?.speaker, 'user');
  assert.equal(drafts[1]?.namespace, 'global/profile');

  // 旧模型只给 speaker=ai、没给对 claim：不能当成“关于用户的事实”。
  const coerced = parseMemoryExtraction(
    JSON.stringify({ memories: [{ text: '他说过一句。', speaker: 'ai', claim: 'fact', confidence: 0.9 }] }),
    messages,
    [],
    settings,
  );
  assert.equal(coerced[0]?.claim, 'stance');

  // 旧输出/模块事件没有 speaker/claim：按“用户 / 事实”处理。
  const legacy = parseMemoryExtraction(
    JSON.stringify({ memories: [{ text: '用户喜欢早起。', confidence: 0.9 }] }),
    messages,
    [],
    settings,
  );
  assert.equal(legacy[0]?.speaker, 'user');
  assert.equal(legacy[0]?.claim, 'fact');
});

test('speaker/claim 写进 frontmatter，重建后还在', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-memory-speaker-'));
  const store = new MemoryStore(dir);
  const card = store.addCard({
    text: '他答应过下次先听用户说完。',
    layer: 'semantic',
    kind: 'boundary',
    subject: 'user',
    speaker: 'ai',
    claim: 'commitment',
    tags: [],
    context: '',
    confidence: 0.9,
    sourceRefs: [],
    visibility: 'visible',
    sensitivity: 'normal',
    r18: false,
    status: 'active',
  } as never);
  store.connection.close();

  const reopened = new MemoryStore(dir);
  try {
    const found = reopened.listCards().find((item) => item.id === card.id);
    assert.equal(found?.speaker, 'ai');
    assert.equal(found?.claim, 'commitment');
  } finally {
    reopened.connection.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('大管家视角：其他房间的 active 记忆进提示词，聊天/私密/敏感/候选不进', () => {
  withStore((store) => {
    addActive(store, {
      text: '专注：下午完成了 50 分钟。',
      namespace: 'rooms/focus',
      room: 'focus',
      module: 'focus',
    });
    addActive(store, {
      text: '日程：周五要交报告。',
      namespace: 'rooms/schedule',
      room: 'schedule',
      module: 'schedule',
    });
    addActive(store, {
      text: '聊天房间的专属碎碎念。',
      namespace: 'rooms/chat',
      room: 'chat',
    });
    addActive(store, {
      text: '咨询里的家庭压力。',
      namespace: 'private/counseling',
      room: 'counseling',
    });
    addActive(store, {
      text: '敏感专注记录。',
      namespace: 'rooms/focus',
      room: 'focus',
      layer: 'sensitive',
      sensitivity: 'sensitive',
    });
    store.addCard({
      text: '还没收下的候选专注。',
      layer: 'semantic',
      kind: 'fact',
      subject: 'user',
      tags: [],
      context: '',
      confidence: 0.9,
      sourceRefs: [],
      visibility: 'visible',
      sensitivity: 'normal',
      r18: false,
      status: 'candidate',
      namespace: 'rooms/focus',
      room: 'focus',
      module: 'focus',
    } as never);

    const lines = store.householdLines('专注');
    assert.ok(
      lines.some((line) => line.includes('下午完成了 50 分钟')),
      `实际：${JSON.stringify(lines)}`,
    );
    assert.ok(lines.some((line) => line.includes('周五要交报告')), '每个房间至少露一条');
    assert.ok(lines.some((line) => line.startsWith('[专注 |')), '带房间标签');
    assert.ok(!lines.some((line) => line.includes('聊天房间的专属碎碎念')));
    assert.ok(!lines.some((line) => line.includes('咨询里的家庭压力')));
    assert.ok(!lines.some((line) => line.includes('敏感专注记录')));
    assert.ok(!lines.some((line) => line.includes('还没收下的候选专注')));
  });
});

test('主动消息按类型和时间进入提示词', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-proactive-prompt-'));
  try {
    const store = new ProactiveStore(path.join(dir, 'proactive.json'));
    store.append('meal', '午饭时间到了。');
    store.append('reminder', '12 分钟后提醒你洗脸。');
    const lines = store.promptLines(2);
    assert.equal(lines.length, 2);
    assert.match(lines[0] ?? '', /饭点.*午饭时间到了/);
    assert.match(lines[1] ?? '', /提醒.*洗脸/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
