import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MemoryStore } from '../server/memory.ts';

test('单个卡片文件读不了时只跳过它，其余记忆仍能重建', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-memory-'));
  const store = new MemoryStore(dir);
  try {
    const card = store.addCard({
      text: '这条要保留',
      layer: 'core',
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
    });
    // 目录名以 .md 结尾：readdir 会列出来，readFileSync 会抛 EISDIR。
    fs.mkdirSync(path.join(dir, 'memory', 'cards', 'broken.md'));

    store.rebuild();
    const cards = store.listCards();
    assert.ok(cards.some((item) => item.id === card.id));
    assert.equal(store.rebuildIssues().length, 1);
    assert.match(store.rebuildIssues()[0] ?? '', /broken\.md/);
  } finally {
    try {
      store.connection.close();
    } catch {
      // 已关闭时忽略。
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
