import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { MemoryEvent } from '../src/shared/types.ts';
import { MemoryStore } from '../server/memory.ts';
import { processEventOnce } from '../server/memory-worker.ts';

function fixture(): { store: MemoryStore; event: MemoryEvent; close: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-worker-'));
  const store = new MemoryStore(dir);
  const now = new Date().toISOString();
  const event: MemoryEvent = {
    id: 'demo:dedupe:1',
    module: 'demo',
    kind: 'demo.note',
    namespace: 'rooms/demo',
    occurredAt: now,
    payload: { text: '同一条事件只应生成一张卡' },
    status: 'pending',
    attempts: 0,
    createdAt: now,
  };
  store.enqueueEvent(event);
  return {
    store,
    event,
    close: () => {
      try {
        store.connection.close();
      } catch {
        // 已经关闭时忽略。
      }
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('同一事件处理两次只生成一张卡，并标记完成', () => {
  const f = fixture();
  try {
    processEventOnce(f.store, f.event);
    processEventOnce(f.store, f.event);

    const cards = f.store.listCards().filter((card) => card.origin === f.event.id);
    assert.equal(cards.length, 1);
    assert.equal(f.store.pendingEvents().length, 0);
  } finally {
    f.close();
  }
});

test('两次一样长的专注也分得开：卡片文本带结束时间，时间来源是 event', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-worker-focus-'));
  const store = new MemoryStore(dir);
  const focusEvent = (id: string, occurredAt: string): MemoryEvent => ({
    id,
    module: 'focus',
    kind: 'focus.completed',
    namespace: 'rooms/focus',
    occurredAt,
    payload: { sessionId: id.split(':')[1], elapsedSec: 1500, taskTitle: '' },
    status: 'pending',
    attempts: 0,
    createdAt: occurredAt,
  });
  try {
    store.enqueueEvent(focusEvent('focus.completed:a1', '2026-11-05T09:30:36.928Z'));
    store.enqueueEvent(focusEvent('focus.completed:a2', '2026-11-05T09:58:41.577Z'));
    for (const event of store.pendingEvents()) processEventOnce(store, event);

    const cards = store.listCards().filter((card) => card.origin?.startsWith('focus.completed:'));
    assert.equal(cards.length, 2);
    assert.notEqual(cards[0]?.text, cards[1]?.text, '同长度的两次专注不能是同一句话');
    for (const card of cards) {
      assert.match(card.text, /\d+月\d+日 \d{2}:\d{2} 完成一次 25 分钟专注/);
      assert.equal(card.timeSource, 'event');
    }
  } finally {
    try {
      store.connection.close();
    } catch {
      // 已关闭时忽略。
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
