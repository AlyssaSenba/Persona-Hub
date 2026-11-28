import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MemoryClient } from '../server/memory-client.ts';
import { MemoryStore } from '../server/memory.ts';
import { NoteMemory, parseNoteFacts } from '../server/note-memory.ts';
import { NoteStore } from '../server/note-store.ts';
import { notesModule } from '../server/modules/notes.ts';

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-note-memory-'));
  const memory = new MemoryStore(dir);
  const client = new MemoryClient(memory, notesModule, () => true);
  const notes = new NoteStore(memory);
  let calls = 0;
  let reply = JSON.stringify({
    facts: [
      { text: '用户喜欢下雨天一个人待着', kind: 'preference' },
      { text: '用户最近在准备雅思', kind: 'goal' },
    ],
  });
  const noteMemory = new NoteMemory({
    store: memory,
    client,
    memoryEnabled: () => true,
    resolveKey: () => ({ key: 'test-key' }),
    isDemoMode: () => false,
    budgetBlocked: () => false,
    complete: async () => {
      calls += 1;
      return reply;
    },
  });
  return {
    memory,
    notes,
    noteMemory,
    calls: () => calls,
    setReply: (value: string) => {
      reply = value;
    },
    close: () => {
      try {
        memory.connection.close();
      } catch {
        // 已关闭
      }
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('随记提炼：模型返回的 1–2 条事实进候选卡，只写 rooms/notes', async () => {
  const f = fixture();
  try {
    const note = f.notes.create({ text: '今天下雨，不想出门，想在家背雅思单词。', visible: true });
    f.noteMemory.queueCapture(note);
    await f.noteMemory.idle();

    const cards = f.memory.listCards().filter((card) => card.module === 'notes');
    assert.equal(cards.length, 2);
    assert.equal(cards[0]?.namespace, 'rooms/notes');
    assert.equal(cards[0]?.status, 'candidate');
    assert.deepEqual(
      cards.map((card) => card.kind).sort(),
      ['goal', 'preference'],
    );
    assert.equal(cards[0]?.sourceRefs[0], `note:${note.id}`);
    assert.equal(f.calls(), 1);
  } finally {
    f.close();
  }
});

test('隐藏和敏感随记不产生卡片，也不调模型', async () => {
  const f = fixture();
  try {
    const hidden = f.notes.create({ text: '只写给自己看的一句话。', visible: false });
    const sensitive = f.notes.create({ text: '今天肚子疼，经期第二天。', visible: true });
    f.noteMemory.queueCapture(hidden);
    f.noteMemory.queueCapture(sensitive);
    await f.noteMemory.idle();

    assert.equal(f.memory.listCards().filter((card) => card.module === 'notes').length, 0);
    assert.equal(f.calls(), 0);
    const preview = f.noteMemory.preview(f.notes.list());
    assert.equal(preview.skippedHidden, 1);
    assert.equal(preview.skippedSensitive, 1);
    assert.equal(preview.pending, 0);
  } finally {
    f.close();
  }
});

test('重复保存同一版本不会重复调模型/写卡；改正文后会重新提炼', async () => {
  const f = fixture();
  try {
    const note = f.notes.create({ text: '想学吉他，但一直没开始。', visible: true });
    f.noteMemory.queueCapture(note);
    f.noteMemory.queueCapture(note);
    await f.noteMemory.idle();
    assert.equal(f.calls(), 1);
    const first = f.memory.listCards().filter((card) => card.module === 'notes').length;

    f.noteMemory.queueCapture(note);
    await f.noteMemory.idle();
    assert.equal(f.calls(), 1, '同一版本不再调模型');
    assert.equal(f.memory.listCards().filter((card) => card.module === 'notes').length, first);

    const edited = f.notes.update({ id: note.id, text: '想学电吉他，这周先看教程。' });
    f.noteMemory.queueCapture(edited);
    await f.noteMemory.idle();
    assert.equal(f.calls(), 2, '改正文后是新版本，重新提炼');
  } finally {
    f.close();
  }
});

test('没有 Key / 模型失败时回落原文摘要卡，状态仍是候选', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-note-fallback-'));
  const memory = new MemoryStore(dir);
  const client = new MemoryClient(memory, notesModule, () => true);
  const notes = new NoteStore(memory);
  const noteMemory = new NoteMemory({
    store: memory,
    client,
    memoryEnabled: () => true,
    resolveKey: () => ({ key: null }),
    isDemoMode: () => true,
    budgetBlocked: () => false,
    complete: async () => {
      throw new Error('should not be called');
    },
  });
  try {
    const note = notes.create({ text: '最近想早点睡，别总熬夜。', visible: true });
    noteMemory.queueCapture(note);
    await noteMemory.idle();
    const cards = memory.listCards().filter((card) => card.module === 'notes');
    assert.equal(cards.length, 1);
    assert.match(cards[0]?.text ?? '', /最近想早点睡/);
    assert.equal(cards[0]?.status, 'candidate');
  } finally {
    try {
      memory.connection.close();
    } catch {
      // 已关闭
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('回填只排可见非敏感且没处理过的条目，并给出预览', async () => {
  const f = fixture();
  try {
    const captured = f.notes.create({ text: '喜欢用钢笔写字。', visible: true });
    f.noteMemory.queueCapture(captured);
    await f.noteMemory.idle();
    f.notes.create({ text: '隐藏的备忘。', visible: false });
    f.notes.create({ text: '经期记录：今天来了。', visible: true });
    const pending = f.notes.create({ text: '下个月想去海边。', visible: true });

    const preview = f.noteMemory.preview(f.notes.list());
    assert.equal(preview.total, 4);
    assert.equal(preview.captured, 1);
    assert.equal(preview.pending, 1);
    assert.equal(preview.skippedHidden, 1);
    assert.equal(preview.skippedSensitive, 1);
    assert.equal(preview.sample[0]?.id, pending.id);

    const result = f.noteMemory.backfill(f.notes.list());
    assert.equal(result.queued, 1);
    await f.noteMemory.idle();
    assert.equal(f.memory.listCards().filter((card) => card.module === 'notes').length, 4);
  } finally {
    f.close();
  }
});

test('解析模型输出：容忍围栏，最多两条，坏格式返回 null', () => {
  const ok = parseNoteFacts(
    '```json\n{"facts":[{"text":"用户喜欢猫","kind":"preference"},{"text":"用户在学日语","kind":"goal"},{"text":"第三条会被丢掉","kind":"fact"}]}\n```',
  );
  assert.equal(ok?.length, 2);
  assert.equal(ok?.[0]?.kind, 'preference');
  assert.equal(parseNoteFacts('not json'), null);
  assert.equal(parseNoteFacts('{"facts":"nope"}'), null);
  assert.deepEqual(parseNoteFacts('{"facts":[]}'), []);
});
