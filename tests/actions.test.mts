import assert from 'node:assert/strict';
import test from 'node:test';
import type { LabSettings } from '../src/shared/types.ts';
import {
  actionLedgerLine,
  chatToolDefinitions,
  normalizeToolCall,
} from '../server/actions.ts';

function settings(overrides: Partial<LabSettings> = {}): LabSettings {
  return { memoryEnabled: true, r18Enabled: false, ...overrides } as unknown as LabSettings;
}

test('create_task：标题必填，日期时间规范化，预览可读', () => {
  const ok = normalizeToolCall(
    'create_task',
    JSON.stringify({ title: '写周报', dueAt: '2026-11-06', priority: 2, durationMin: 30 }),
    settings(),
  );
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(ok.draft.kind, 'create_task');
  assert.match(ok.draft.preview, /写周报/);
  const payload = ok.draft.payload as { dueAt: string; priority: number; title: string };
  assert.equal(payload.title, '写周报');
  assert.equal(payload.priority, 2);
  // 只有日期时按本地 09:00 处理；用同样构造方式比较，避免依赖时区。
  assert.equal(payload.dueAt, new Date('2026-11-06T09:00:00').toISOString());

  const missing = normalizeToolCall('create_task', '{}', settings());
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.match(missing.error, /标题/);

  const badTime = normalizeToolCall(
    'create_task',
    JSON.stringify({ title: '写周报', dueAt: '下周某天' }),
    settings(),
  );
  assert.equal(badTime.ok, false);
  if (!badTime.ok) assert.match(badTime.error, /时间/);
});

test('create_calendar_event：全天/定时分开处理，缺开始时间拒绝', () => {
  const timed = normalizeToolCall(
    'create_calendar_event',
    JSON.stringify({
      title: '看牙',
      startAt: '2026-11-06T15:00:00+08:00',
      endAt: '2026-11-06T16:00:00+08:00',
      category: 'health',
    }),
    settings(),
  );
  assert.equal(timed.ok, true);
  if (timed.ok) {
    const payload = timed.draft.payload as { allDay: boolean; startAt: string; category: string };
    assert.equal(payload.allDay, false);
    assert.equal(payload.category, 'health');
    assert.match(payload.startAt, /T07:00:00.000Z/);
    assert.match(timed.draft.preview, /看牙/);
  }

  const allDay = normalizeToolCall(
    'create_calendar_event',
    JSON.stringify({ title: '纪念日', startAt: '2026-11-07' }),
    settings(),
  );
  assert.equal(allDay.ok, true);
  if (allDay.ok) {
    const payload = allDay.draft.payload as { allDay: boolean; startAt: string };
    assert.equal(payload.allDay, true);
    assert.equal(payload.startAt, '2026-11-07');
  }

  const missing = normalizeToolCall('create_calendar_event', JSON.stringify({ title: '看牙' }), settings());
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.match(missing.error, /开始时间/);
});

test('save_memory：记忆关闭/R18 关闭/敏感内容分别处理', () => {
  const normal = normalizeToolCall(
    'save_memory',
    JSON.stringify({ text: '用户喜欢草莓', kind: 'preference', tags: ['食物'] }),
    settings(),
  );
  assert.equal(normal.ok, true);
  if (normal.ok) {
    assert.equal(normal.draft.payload.sensitivity, 'normal');
    assert.equal(normal.draft.payload.kind, 'preference');
    assert.match(normal.draft.preview, /草莓/);
  }

  const disabled = normalizeToolCall(
    'save_memory',
    JSON.stringify({ text: '用户喜欢草莓' }),
    settings({ memoryEnabled: false }),
  );
  assert.equal(disabled.ok, false);
  if (!disabled.ok) assert.match(disabled.error, /记忆已关闭/);

  const sexual = '想和你做爱';
  const r18Off = normalizeToolCall('save_memory', JSON.stringify({ text: sexual }), settings());
  assert.equal(r18Off.ok, false);
  if (!r18Off.ok) assert.match(r18Off.error, /R18/);

  const r18On = normalizeToolCall(
    'save_memory',
    JSON.stringify({ text: sexual }),
    settings({ r18Enabled: true }),
  );
  assert.equal(r18On.ok, true);
  if (r18On.ok) {
    assert.equal(r18On.draft.payload.r18, true);
    assert.equal(r18On.draft.payload.sensitivity, 'sensitive');
  }
});

test('未知工具/非法 JSON 记录为失败而不是执行', () => {
  const unknown = normalizeToolCall('delete_everything', '{}', settings());
  assert.equal(unknown.ok, false);
  if (!unknown.ok) {
    assert.equal(unknown.kind, 'unknown');
    assert.match(unknown.error, /未知工具/);
  }
  const broken = normalizeToolCall('create_task', '{"title":', settings());
  assert.equal(broken.ok, false);
  if (!broken.ok) {
    assert.equal(broken.kind, 'create_task');
    assert.match(broken.error, /JSON/);
  }
});

test('工具定义：记忆关闭时不提供 save_memory；账本行不回声记忆正文', () => {
  const withMemory = chatToolDefinitions(settings()) as Array<{ function?: { name?: string } }>;
  const withoutMemory = chatToolDefinitions(settings({ memoryEnabled: false })) as Array<{
    function?: { name?: string };
  }>;
  assert.deepEqual(
    withMemory.map((tool) => tool.function?.name),
    ['create_task', 'create_calendar_event', 'save_memory'],
  );
  assert.deepEqual(
    withoutMemory.map((tool) => tool.function?.name),
    ['create_task', 'create_calendar_event'],
  );

  const line = actionLedgerLine({
    kind: 'save_memory',
    preview: '记住：用户喜欢草莓',
    createdAt: '2026-11-05T08:00:00.000Z',
    payload: { text: '用户喜欢草莓' },
  });
  assert.doesNotMatch(line, /草莓/);
  assert.match(line, /记忆/);
});
