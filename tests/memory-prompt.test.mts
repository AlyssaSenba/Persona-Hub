import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { LabSettings } from '../src/shared/types.ts';
import { MemoryStore } from '../server/memory.ts';

const settings = { memoryEnabled: true } as LabSettings;

function withStore(run: (store: MemoryStore) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-memory-prompt-'));
  const store = new MemoryStore(dir);
  try {
    run(store);
  } finally {
    try {
      store.connection.close();
    } catch {
      // 已关闭时忽略。
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** addCard 会把 core 卡降成 candidate，测试里再收下才生效。 */
function addActive(store: MemoryStore, draft: Record<string, unknown>) {
  const card = store.addCard({
    text: '占位',
    layer: 'semantic',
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
    ...draft,
  } as never);
  if (card.status !== 'active') store.updateCard(card.id, 'approve');
  return card;
}

function stamp(store: MemoryStore, id: string, iso: string): void {
  store.connection.prepare('update memories set created_at = ? where id = ?').run(iso, id);
}

test('core 卡超过 12 条时保留最新的，而不是被最老的挤掉', () => {
  withStore((store) => {
    const ids: string[] = [];
    for (let index = 0; index < 14; index += 1) {
      const card = addActive(store, {
        text: `第 ${index + 1} 条核心记忆。`,
        layer: 'core',
        kind: 'relationship',
      });
      ids.push(card.id);
      stamp(store, card.id, new Date(Date.UTC(2026, 10, 1, 0, index)).toISOString());
    }

    const core = store.coreCards();
    assert.equal(core.length, 14, '14 条 core 都应进提示词（旧实现只给最老的 12 条）');
    assert.equal(core[0]?.text, '第 14 条核心记忆。', '应按时间倒序，最新的一条在最前');
    assert.equal(core.at(-1)?.text, '第 1 条核心记忆。');
  });
});

test('句子里没有关键词时，最近写下的事实仍然进提示词', () => {
  withStore((store) => {
    const older = addActive(store, { text: '用户喜欢晚上写代码。' });
    stamp(store, older.id, '2026-11-01T00:00:00.000Z');
    const fresh = addActive(store, { text: '用户昨晚在聊小说设定：翻译器只翻译身体当下的状态。' });
    stamp(store, fresh.id, '2026-11-16T17:00:00.000Z');

    // 这句话和上面两张卡都没有 bigram 交集：旧实现这里只会返回 0 条。
    const lines = store.promptLines('还记得昨晚我们说了什么吗', settings);
    assert.ok(
      lines.some((line) => line.includes('用户昨晚在聊小说设定')),
      `最近的事实应被带上，实际：${JSON.stringify(lines)}`,
    );
  });
});

test('最近事实与关键词命中重合时只出现一次', () => {
  withStore((store) => {
    addActive(store, { text: '昨晚我们聊了小说设定。' });
    const lines = store.promptLines('昨晚我们聊了什么', settings);
    const hits = lines.filter((line) => line.includes('昨晚我们聊了小说设定。'));
    assert.equal(hits.length, 1);
  });
});

test('敏感事实不会从“最近”通道漏进普通提示词', () => {
  withStore((store) => {
    addActive(store, {
      text: '用户提到最近心理压力很大。',
      layer: 'sensitive',
      sensitivity: 'sensitive',
    });
    const lines = store.promptLines('还记得昨晚我们说了什么吗', settings);
    assert.ok(!lines.some((line) => line.includes('心理压力')));
  });
});

test('关闭记忆时 promptLines 返回空数组', () => {
  withStore((store) => {
    addActive(store, { text: '用户喜欢晚上写代码。' });
    assert.deepEqual(store.promptLines('还记得昨晚我们说了什么吗', { memoryEnabled: false } as LabSettings), []);
  });
});
