import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { LanguageStore } from '../server/language-store.ts';
import { MemoryStore } from '../server/memory.ts';

test('SQLite 基础设置与版本表：busy_timeout / synchronous / schema_migrations', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-schema-'));
  const memory = new MemoryStore(dir);
  try {
    const busy = memory.connection.prepare('pragma busy_timeout').get() as Record<string, number>;
    assert.equal(Number(Object.values(busy)[0]), 5000);

    const sync = memory.connection.prepare('pragma synchronous').get() as Record<string, number>;
    assert.equal(Number(Object.values(sync)[0]), 1); // NORMAL

    assert.equal(memory.schemaVersion(), 3);
    const row = memory.connection
      .prepare('select name from schema_migrations where version = 1')
      .get() as { name?: string } | undefined;
    assert.match(row?.name ?? '', /baseline/);
    const episodic = memory.connection
      .prepare('select name from schema_migrations where version = 2')
      .get() as { name?: string } | undefined;
    assert.match(episodic?.name ?? '', /episodic/);
    const digest = memory.connection
      .prepare('select name from schema_migrations where version = 3')
      .get() as { name?: string } | undefined;
    assert.match(digest?.name ?? '', /summary_kind|digest/);
  } finally {
    try {
      memory.connection.close();
    } catch {
      // 已关闭时忽略。
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('语言复习队列有组合索引，可在词表增长后避免全表扫描', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-schema-'));
  const memory = new MemoryStore(dir);
  try {
    const language = new LanguageStore(memory, path.join(dir, 'config'));
    assert.ok(language);
    const indexes = memory.connection
      .prepare("pragma index_list('language_cards')")
      .all() as Array<{ name: string }>;
    const names = indexes.map((item) => item.name);
    assert.ok(names.includes('language_cards_queue'));
    assert.ok(names.includes('language_cards_group'));
  } finally {
    try {
      memory.connection.close();
    } catch {
      // 已关闭时忽略。
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
