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

test('旧快照中的已删除卡片不能重新进入索引', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-deletions-'));
  let store = new MemoryStore(home);
  try {
    const card = store.addCard({
      text: '不应恢复的测试偏好',
      layer: 'core',
      kind: 'fact',
      subject: 'user',
      tags: [],
      context: '',
      confidence: 1,
      sourceRefs: [],
      visibility: 'visible',
      sensitivity: 'normal',
      r18: false,
      status: 'active',
    });
    const file = path.join(home, 'memory', 'cards', card.id + '.md');
    const saved = fs.readFileSync(file);
    store.updateCard(card.id, 'delete');
    store.connection.close();
    fs.writeFileSync(file, saved);
    store = new MemoryStore(home);
    assert.equal(store.listCards().length, 0);
    assert.equal(fs.existsSync(file), false);
    assert.ok(
      !fs
        .readFileSync(path.join(home, 'data', 'memory-deletions.json'), 'utf8')
        .includes(card.text),
    );
  } finally {
    store.connection.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});
