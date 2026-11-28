import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MemoryStore } from '../server/memory.ts';

function draft(overrides: Record<string, unknown> = {}) {
  return {
    layer: 'semantic',
    kind: 'fact',
    subject: 'user',
    text: '用户喜欢在晚上写东西。',
    tags: ['test'],
    context: '',
    confidence: 0.9,
    sourceRefs: [],
    visibility: 'visible',
    sensitivity: 'normal',
    r18: false,
    status: 'active',
    namespace: 'rooms/notes',
    room: 'notes',
    module: 'notes',
    ...overrides,
  } as never;
}

test('记忆默认直接加入：candidate 写入也会落成 active', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-memory-auto-'));
  const store = new MemoryStore(dir);
  try {
    const card = store.addCard(draft({ status: 'candidate' }));
    assert.equal(card.status, 'active');
    assert.equal(store.snapshot().inboxCount, 0);
  } finally {
    try {
      store.connection.close();
    } catch {
      // 已关闭
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('旧库里的 candidate 在启动时收下，并同步改写 Markdown 文件', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-memory-auto-legacy-'));
  try {
    const first = new MemoryStore(dir);
    const card = first.addCard(draft());
    first.connection.close();
    const file = path.join(dir, 'memory', 'cards', `${card.id}.md`);
    const legacy = fs.readFileSync(file, 'utf8').replace('status: active', 'status: candidate');
    fs.writeFileSync(file, legacy, 'utf8');

    const reopened = new MemoryStore(dir);
    try {
      const loaded = reopened.listCards().find((item) => item.id === card.id);
      assert.equal(loaded?.status, 'active');
      assert.equal(reopened.snapshot().inboxCount, 0);
      assert.match(fs.readFileSync(file, 'utf8'), /status: active/);
    } finally {
      reopened.connection.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
