import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MemoryStore } from '../server/memory.ts';
import { MemoryRooms } from '../server/memory-rooms.ts';

function cardDraft(text: string, room: string, namespace = `rooms/${room}`, extra = {}) {
  return {
    text,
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
    namespace,
    room,
    module: room,
    ...extra,
  } as never;
}

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-memory-rooms-'));
  const store = new MemoryStore(dir);
  let calls = 0;
  const rooms = new MemoryRooms({
    store,
    cacheFile: path.join(dir, 'config-summaries.json'),
    resolveKey: () => ({ key: 'test' }),
    isDemoMode: () => false,
    budgetBlocked: () => false,
    complete: async () => {
      calls += 1;
      return '{"summary":"在准备雅思，最近在练听力和背词。"}';
    },
  });
  return {
    store,
    rooms,
    calls: () => calls,
    dir,
    close: () => {
      try {
        store.connection.close();
      } catch {
        // 已关闭
      }
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('房间摘要：按房间分组，排除敏感/隐藏/归档', () => {
  const f = fixture();
  try {
    f.store.addCard(cardDraft('今天背了雅思词。', 'language'));
    f.store.addCard(cardDraft('在写第三章。', 'writing'));
    f.store.addCard(cardDraft('敏感的房间记忆。', 'focus', 'rooms/focus', { sensitivity: 'sensitive' }));
    f.store.addCard(cardDraft('归档的记忆。', 'focus', 'rooms/focus', { status: 'archived' }));
    f.store.addCard(cardDraft('隐藏的记忆。', 'focus', 'rooms/focus', { visibility: 'hidden' }));
    const result = f.rooms.list();
    assert.equal(result.rooms.length, 2);
    const language = result.rooms.find((room) => room.room === 'language');
    assert.equal(language?.count, 1);
    assert.equal(language?.label, '外语');
    assert.equal(language?.summary, '');
    assert.equal(f.rooms.list().rooms.find((room) => room.room === 'focus'), undefined);
  } finally {
    f.close();
  }
});

test('房间摘要：模型生成后缓存，卡片变化标 stale', async () => {
  const f = fixture();
  try {
    f.store.addCard(cardDraft('在准备雅思。', 'language'));
    const first = await f.rooms.summarize('language');
    assert.match(first.summary, /雅思/);
    assert.equal(first.stale, false);
    assert.equal(f.calls(), 1);
    assert.ok(fs.existsSync(path.join(f.dir, 'config-summaries.json')));

    // 不调模型也能读到缓存摘要
    const cached = f.rooms.list().rooms.find((room) => room.room === 'language');
    assert.equal(cached?.summary, first.summary);
    assert.equal(cached?.stale, false);

    f.store.addCard(cardDraft('又背了一组词。', 'language'));
    const stale = f.rooms.list().rooms.find((room) => room.room === 'language');
    assert.equal(stale?.count, 2);
    assert.equal(stale?.stale, true);
  } finally {
    f.close();
  }
});

test('房间摘要：没有生成条件时明确报错', async () => {
  const f = fixture();
  try {
    f.store.addCard(cardDraft('在准备雅思。', 'language'));
    const noKey = new MemoryRooms({
      store: f.store,
      cacheFile: path.join(f.dir, 'cache2.json'),
      resolveKey: () => ({ key: null }),
      isDemoMode: () => false,
      budgetBlocked: () => false,
      complete: async () => '',
    });
    await assert.rejects(() => noKey.summarize('language'), /API Key/);
    await assert.rejects(() => noKey.summarize('missing'), /API Key|还没有/);
  } finally {
    f.close();
  }
});
