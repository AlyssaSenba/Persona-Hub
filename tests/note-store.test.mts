import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NoteStore } from '../server/note-store.ts';
import { NOTE_MAX_LENGTH } from '../server/notes.ts';
import { MemoryStore } from '../server/memory.ts';

interface Fixture {
  store: NoteStore;
  close: () => void;
}

function fixture(): Fixture {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-notes-'));
  const memory = new MemoryStore(dir);
  const store = new NoteStore(memory);
  return {
    store,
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

test('随记：默认被 AI 看见，列表最新在前，visible 只返回可见项', () => {
  const f = fixture();
  try {
    const first = f.store.create({ text: '  今天买了草莓\n很好吃  ' });
    assert.equal(first.visible, true);
    assert.equal(first.sensitive, false);
    assert.equal(first.text, '今天买了草莓\n很好吃');

    const hidden = f.store.create({ text: '别让 AI 看到', visible: false });
    assert.equal(hidden.visible, false);

    assert.deepEqual(
      f.store.list().map((note) => [note.text, note.visible]),
      [
        ['别让 AI 看到', false],
        ['今天买了草莓\n很好吃', true],
      ],
    );
    assert.deepEqual(
      f.store.visible().map((note) => note.text),
      ['今天买了草莓\n很好吃'],
    );
    assert.deepEqual(f.store.count(), { total: 2, visible: 1 });
  } finally {
    f.close();
  }
});

test('随记：改可见性即时生效，改正文会重新判断敏感', () => {
  const f = fixture();
  try {
    const note = f.store.create({ text: '今天有点累' });
    assert.equal(note.sensitive, false);

    const hidden = f.store.update({ id: note.id, visible: false });
    assert.equal(hidden.visible, false);
    assert.deepEqual(f.store.visible(), []);

    const visibleAgain = f.store.update({ id: note.id, visible: true });
    assert.equal(visibleAgain.visible, true);
    assert.equal(f.store.visible().length, 1);

    const sensitive = f.store.update({ id: note.id, text: '今天月经第二天，有点累' });
    assert.equal(sensitive.sensitive, true);
    assert.equal(f.store.list()[0]?.sensitive, true);
  } finally {
    f.close();
  }
});

test('随记：删除是硬删除，不留下可检索副本', () => {
  const f = fixture();
  try {
    const note = f.store.create({ text: '一条会被删掉的随记' });
    f.store.remove(note.id);
    assert.deepEqual(f.store.list(), []);
    assert.deepEqual(f.store.visible(), []);
    assert.deepEqual(f.store.count(), { total: 0, visible: 0 });
    assert.throws(() => f.store.remove(note.id), /没有找到/);
  } finally {
    f.close();
  }
});

test('随记：空文本、超长文本、未知 id 都拒绝', () => {
  const f = fixture();
  try {
    assert.throws(() => f.store.create({ text: '   ' }), /不能是空的/);
    assert.throws(
      () => f.store.create({ text: '字'.repeat(NOTE_MAX_LENGTH + 1) }),
      /最多/,
    );
    assert.throws(() => f.store.update({ id: 'missing', text: '改一下' }), /没有找到/);
    assert.throws(() => f.store.remove('missing'), /没有找到/);
  } finally {
    f.close();
  }
});
