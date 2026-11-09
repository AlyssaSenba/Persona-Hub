import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ScheduledStore } from '../server/scheduled.ts';

function tempStore(): ScheduledStore {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-sched-'));
  return new ScheduledStore(path.join(dir, 'scheduled.json'));
}

test('takeDue 只读取不删除，ack 后才从待发列表移除', () => {
  const store = tempStore();
  const dueAt = new Date(Date.now() + 1000);
  const item = store.schedule({ dueAt, text: '喝水', label: '喝水', source: 'test' });
  assert.ok(item);

  const due = store.takeDue(dueAt.getTime() + 1000);
  assert.equal(due.length, 1);
  // 没 ack 之前不能删：写主动消息失败时下个 tick 还要能重试。
  assert.equal(store.list().length, 1);

  store.ack([item.id]);
  assert.equal(store.list().length, 0);
});

test('takeDue 丢弃超过补发窗口的过期消息', () => {
  const store = tempStore();
  const item = store.schedule({
    dueAt: new Date(Date.now() - 30 * 60 * 1000),
    text: '旧提醒',
    label: '旧提醒',
    source: 'test',
  });
  assert.ok(item);

  assert.equal(store.takeDue(Date.now()).length, 0);
  assert.equal(store.list().length, 0);
});

test('ack 不存在的 id 不报错', () => {
  const store = tempStore();
  store.ack(['missing']);
  assert.equal(store.list().length, 0);
});
