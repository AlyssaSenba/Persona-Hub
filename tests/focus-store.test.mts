import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { FocusStore, normalizeFocusTaskTitle } from '../server/focus-store.ts';
import { MemoryClient } from '../server/memory-client.ts';
import { MemoryStore } from '../server/memory.ts';
import { focusModule } from '../server/modules/focus.ts';

interface Fixture {
  store: FocusStore;
  close: () => void;
}

function fixture(): Fixture {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-focus-'));
  const memory = new MemoryStore(dir);
  const client = new MemoryClient(memory, focusModule, () => true);
  const store = new FocusStore(memory, client);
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

test('专注任务标签：压平空白、去掉控制字符、最多 40 字', () => {
  assert.equal(normalizeFocusTaskTitle('  学习  '), '学习');
  assert.equal(normalizeFocusTaskTitle('建模\n\t渲染'), '建模 渲染');
  assert.equal(normalizeFocusTaskTitle('\u0000学习\u0007'), '学习');
  assert.equal(normalizeFocusTaskTitle('字'.repeat(60))?.length, 40);
  assert.equal(normalizeFocusTaskTitle('   '), undefined);
  assert.equal(normalizeFocusTaskTitle(null), undefined);
  assert.equal(normalizeFocusTaskTitle(undefined), undefined);
});

test('专注常用任务：没有日程待办也能绑定标签并写进最近记录', () => {
  const f = fixture();
  try {
    const started = f.store.start({ kind: 'countdown', plannedSec: 1500 }, '学习');
    assert.equal(started.active?.taskTitle, '学习');
    assert.equal(started.active?.taskId, undefined);

    const result = f.store.finish({});
    assert.equal(result.finished?.taskTitle, '学习');
    assert.equal(result.finished?.status, 'completed');
    assert.equal(result.state.recent[0]?.taskTitle, '学习');
  } finally {
    f.close();
  }
});

test('专注任务快照：绑定日程任务时保留 taskId 和标题，重复开始被拒绝', () => {
  const f = fixture();
  try {
    const started = f.store.start({ kind: 'countup', taskId: 'task-1' }, '  写周报  ');
    assert.equal(started.active?.taskId, 'task-1');
    assert.equal(started.active?.taskTitle, '写周报');
    assert.throws(() => f.store.start({ kind: 'countup' }), /已经有一段/);
  } finally {
    f.close();
  }
});
