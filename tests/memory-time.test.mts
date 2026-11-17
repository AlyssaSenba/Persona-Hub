import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { ChatMessage, LabSettings } from '../src/shared/types.ts';
import { extractionWindow, MemoryStore, parseMemoryExtraction, pendingChatSegments, splitChatSegments } from '../server/memory.ts';

const settings = { r18Enabled: false } as LabSettings;

function withStore(run: (store: MemoryStore) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-memory-time-'));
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

function draft(overrides: Record<string, unknown> = {}) {
  return {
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
    ...overrides,
  } as never;
}

function message(id: string, role: 'user' | 'assistant', content: string, at: string): ChatMessage {
  return { id, role, content, createdAt: at };
}

test('整理出的卡片用来源消息时间，而不是整理时刻', () => {
  const messages = [
    message('u1', 'user', '我昨晚熬到两点才睡。', '2026-11-16T17:00:00.000Z'),
    message('a1', 'assistant', '那今天早点睡。', '2026-11-16T17:00:30.000Z'),
  ];
  const raw = JSON.stringify({
    memories: [
      {
        text: '用户昨晚熬到两点才睡。',
        layer: 'semantic',
        kind: 'fact',
        sourceRefs: ['a1', 'u1'],
        confidence: 0.9,
        source: 'user',
      },
    ],
  });
  const drafts = parseMemoryExtraction(raw, messages, [], settings);
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0]?.createdAt, '2026-11-16T17:00:00.000Z');
});

test('没有可用来源消息时不写 createdAt，交给 addCard 退回写入时间', () => {
  const raw = JSON.stringify({
    memories: [{ text: '用户喜欢晚上写代码。', layer: 'semantic', kind: 'fact', confidence: 0.9 }],
  });
  const drafts = parseMemoryExtraction(raw, [], [], settings);
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0]?.createdAt, undefined);
});

test('addCard 保留草稿里的对话时间，updatedAt 记写入时间', () => {
  withStore((store) => {
    const card = store.addCard(
      draft({ text: '用户昨晚熬到两点才睡。', createdAt: '2026-11-10T08:00:00.000Z' }),
    );
    assert.equal(card.createdAt, '2026-11-10T08:00:00.000Z');
    assert.ok(Date.parse(card.updatedAt) > Date.parse(card.createdAt));
  });
});

test('addCard 遇到坏时间退回 now，不会写进非法值', () => {
  withStore((store) => {
    const card = store.addCard(draft({ text: '用户喜欢猫。', createdAt: '不是时间' }));
    assert.ok(Number.isFinite(Date.parse(card.createdAt)));
    assert.ok(Math.abs(Date.parse(card.createdAt) - Date.now()) < 5000);
  });
});

test('没有对话时间的卡标成 write，提示词里显示“更早消息”', () => {
  withStore((store) => {
    const card = store.addCard(draft({ text: '用户养过一只叫豆豆的猫。' }));
    assert.equal(card.timeSource, 'write');
    const lines = store.promptLines('今天吃什么', { memoryEnabled: true } as LabSettings);
    assert.ok(
      lines.some((line) => line.startsWith('[更早消息]') && line.includes('豆豆')),
      `实际：${JSON.stringify(lines)}`,
    );
  });
});

test('有对话时间的卡保留日期，不标“更早消息”', () => {
  withStore((store) => {
    store.addCard(
      draft({ text: '用户昨晚在写小说。', createdAt: '2026-11-16T17:00:00.000Z' }),
    );
    const lines = store.promptLines('今天吃什么', { memoryEnabled: true } as LabSettings);
    assert.ok(lines.some((line) => line.startsWith('[2026-11-16]') && line.includes('小说')));
    assert.ok(!lines.some((line) => line.startsWith('[更早消息]')));
  });
});

test('整理时模型没给 sourceRefs，就退回窗口起点时间', () => {
  const messages = [
    message('u1', 'user', '我们聊聊小说。', '2026-11-16T17:00:00.000Z'),
    message('a1', 'assistant', '好啊。', '2026-11-16T17:02:00.000Z'),
  ];
  const raw = JSON.stringify({
    memories: [{ text: '用户想聊小说。', layer: 'semantic', kind: 'fact', confidence: 0.9 }],
  });
  const drafts = parseMemoryExtraction(raw, messages, [], settings);
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0]?.createdAt, '2026-11-16T17:00:00.000Z');
  assert.equal(drafts[0]?.timeSource, 'message');
});

test('extractionWindow 只取最后一段连续对话', () => {
  const messages = [
    message('m1', 'user', '上午那句', '2026-11-16T10:00:00.000Z'),
    message('m2', 'assistant', '上午的回复', '2026-11-16T10:01:00.000Z'),
    message('m3', 'user', '下午这句', '2026-11-16T13:00:00.000Z'),
    message('m4', 'assistant', '下午的回复', '2026-11-16T13:01:00.000Z'),
  ];
  assert.deepEqual(
    extractionWindow(messages).map((item) => item.id),
    ['m3', 'm4'],
  );
});

test('extractionWindow 丢掉主动消息和错误消息，并保留顺序', () => {
  const messages = [
    { ...message('m1', 'user', '第一句', '2026-11-16T10:00:00.000Z') },
    { ...message('m2', 'assistant', '[错误] 请求失败', '2026-11-16T10:01:00.000Z') },
    { ...message('m3', 'assistant', '主动消息', '2026-11-16T10:02:00.000Z'), proactive: true },
    message('m4', 'user', '第二句', '2026-11-16T10:03:00.000Z'),
  ] as ChatMessage[];
  assert.deepEqual(
    extractionWindow(messages).map((item) => item.id),
    ['m1', 'm4'],
  );
});

test('listCards 按对话时间倒序，同一分钟用 id 兜底', () => {
  withStore((store) => {
    const early = store.addCard(draft({ text: '早期的一件事。', createdAt: '2026-11-10T08:00:00.000Z' }));
    const latest = store.addCard(draft({ text: '最新的一件事。', createdAt: '2026-11-17T02:00:00.000Z' }));
    const tie = store.addCard(draft({ text: '同一分钟的另一件事。', createdAt: '2026-11-10T08:00:00.000Z' }));

    const ids = store.listCards().map((card) => card.id);
    assert.equal(ids[0], latest.id);
    const earlyIndex = ids.indexOf(early.id);
    const tieIndex = ids.indexOf(tie.id);
    assert.ok(early.id > tie.id ? earlyIndex < tieIndex : tieIndex < earlyIndex);
  });
});

test('splitChatSegments 按 120 分钟空档切段，并丢掉主动/错误消息', () => {
  const messages = [
    message('m3', 'user', '下午', '2026-11-16T13:00:00.000Z'),
    message('m1', 'user', '上午', '2026-11-16T10:00:00.000Z'),
    { ...message('mx', 'assistant', '主动', '2026-11-16T10:05:00.000Z'), proactive: true },
    message('m2', 'assistant', '上午回复', '2026-11-16T10:01:00.000Z'),
    { ...message('me', 'assistant', '[错误] 失败', '2026-11-16T10:02:00.000Z') },
  ] as ChatMessage[];
  const segments = splitChatSegments(messages);
  assert.deepEqual(
    segments.map((segment) => segment.map((item) => item.id)),
    [['m1', 'm2'], ['m3']],
  );
});

test('pendingChatSegments 从游标之后接着切；没安静满 2 小时不算结束', () => {
  const messages = [
    message('m1', 'user', '第一段', '2026-11-16T10:00:00.000Z'),
    message('m2', 'assistant', '第一段回复', '2026-11-16T10:01:00.000Z'),
    message('m3', 'user', '第二段', '2026-11-16T13:00:00.000Z'),
    message('m4', 'assistant', '第二段回复', '2026-11-16T13:01:00.000Z'),
  ];
  const open = pendingChatSegments(
    messages,
    '2026-11-16T10:01:00.000Z',
    Date.parse('2026-11-16T14:00:00.000Z'),
  );
  assert.equal(open.length, 1);
  assert.deepEqual(open[0]?.messages.map((item) => item.id), ['m3', 'm4']);
  assert.equal(open[0]?.closed, false);

  const closed = pendingChatSegments(
    messages,
    '2026-11-16T10:01:00.000Z',
    Date.parse('2026-11-16T16:00:00.000Z'),
  );
  assert.equal(closed[0]?.closed, true);
  assert.equal(pendingChatSegments(messages, '2026-11-16T13:01:00.000Z').length, 0);

  // 全新库没有游标：所有段都应参与候选（第一段对话不能永远不落）。
  const noCursor = pendingChatSegments(messages, '', Date.parse('2026-11-16T16:00:00.000Z'));
  assert.equal(noCursor.length, 2);

  // 正好 120 分钟也算结束：客户端定时器卡边界时不会永远不整理。
  const boundary = pendingChatSegments(
    messages,
    '2026-11-16T10:01:00.000Z',
    Date.parse('2026-11-16T15:01:00.000Z'),
  );
  assert.equal(boundary[0]?.closed, true);
});

test('MemoryStore 记录整理游标（升级后从下一段开始）', () => {
  withStore((store) => {
    assert.equal(store.getExtractCursorAt(), '');
    store.setExtractCursorAt('2026-11-16T13:01:00.000Z');
    assert.equal(store.getExtractCursorAt(), '2026-11-16T13:01:00.000Z');
  });
});
