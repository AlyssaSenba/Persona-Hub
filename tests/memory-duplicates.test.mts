import assert from 'node:assert/strict';
import test from 'node:test';
import { findDuplicateCards } from '../server/memory-duplicates.ts';
import type { MemoryCard } from '../src/shared/types.ts';

function card(overrides: Partial<MemoryCard> = {}): MemoryCard {
  return {
    id: 'm1',
    namespace: 'global/core',
    module: 'chat',
    room: 'chat',
    sharePolicy: 'global',
    schemaVersion: 1,
    layer: 'semantic',
    kind: 'fact',
    text: '用户每天早上七点半出门',
    subject: 'user',
    speaker: 'user',
    claim: 'fact',
    tags: [],
    context: '',
    confidence: 0.9,
    sourceRefs: [],
    visibility: 'visible',
    sensitivity: 'normal',
    r18: false,
    status: 'active',
    createdAt: '2026-11-20T00:00:00.000Z',
    updatedAt: '2026-11-20T00:00:00.000Z',
    timeSource: 'message',
    ...overrides,
  };
}

test('记忆查重：同 speaker+claim 且文本相似才算候选', () => {
  const base = card();
  const similar = card({ id: 'm2', text: '用户每天早上七点半出门。' });
  const differentClaim = card({ id: 'm3', claim: 'commitment' });
  const unrelated = card({ id: 'm4', text: '他最近在准备雅思听力考试' });
  const pairs = findDuplicateCards([base, similar, differentClaim, unrelated], 0.55);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0]?.a.id, 'm1');
  assert.equal(pairs[0]?.b.id, 'm2');
  assert.ok((pairs[0]?.score ?? 0) > 0.9);
});

test('记忆查重：阈值与 limit 生效，不同 speaker 不配对', () => {
  const base = card();
  const otherSpeaker = card({ id: 'm2', speaker: 'ai' });
  assert.equal(findDuplicateCards([base, otherSpeaker]).length, 0);

  const near = card({ id: 'm3', text: '用户每天早上七点半出门去上班' });
  assert.equal(findDuplicateCards([base, near], 0.99).length, 0);
  assert.equal(findDuplicateCards([base, near], 0.3).length, 1);

  const many = Array.from({ length: 5 }, (_, index) =>
    card({ id: `m${index + 10}`, text: '用户每天早上七点半出门' }),
  );
  assert.equal(findDuplicateCards([...many], 0.3, 3).length, 3);
});
