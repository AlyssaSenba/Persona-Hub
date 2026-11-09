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
