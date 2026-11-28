import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MemoryClient } from '../server/memory-client.ts';
import { MemoryStore } from '../server/memory.ts';
import { planModule } from '../server/modules/plan.ts';
import { normalizePlanDraft, PlanStore, planDateKey } from '../server/plan-store.ts';

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-plan-'));
  const memory = new MemoryStore(dir);
  const client = new MemoryClient(memory, planModule, () => true);
  let signals = { focusMinutes: 0, languageReviews: 0 };
  const store = new PlanStore(memory, client, () => signals);
  return {
    store,
    memory,
    setSignals: (next: { focusMinutes?: number; languageReviews?: number }) => {
      signals = { ...signals, ...next };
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

test('每日计划草稿：条件夹取、非法目标丢弃、最多 6 条', () => {
  const goals = [
    {
      id: 'g1',
      title: '雅思 6.5',
      why: '',
      horizon: 'long',
      status: 'active' as const,
      source: 'manual' as const,
      createdAt: '',
      updatedAt: '',
    },
  ];
  const { draft, dropped } = normalizePlanDraft(
    {
      brief: '今天先把听力拉起来',
      items: [
        { title: '背 20 个雅思词', goalId: 'g1', conditionType: 'language_reviews', conditionTarget: 0 },
        { title: '精听一节', goalId: 'g1', conditionType: 'focus_minutes', conditionTarget: 999 },
        { title: '走路', goalId: 'missing', conditionType: 'manual', conditionTarget: 5 },
        { title: '', goalId: 'g1', conditionType: 'manual' },
      ],
    },
    goals,
    '2026-11-29',
  );
  assert.equal(draft.items.length, 3);
  assert.equal(dropped, 1);
  assert.equal(draft.items[0]?.conditionTarget, 1, '外语张数最少 1');
  assert.equal(draft.items[1]?.conditionTarget, 240, '专注上限 240');
  assert.equal(draft.items[2]?.goalId, undefined);
  assert.equal(draft.items[2]?.conditionTarget, 0);
});

test('每日计划：生成→确认→专注条件自动完成→记忆事件', () => {
  const f = fixture();
  try {
    const goal = f.store.addGoal({ title: '雅思 6.5', horizon: 'long' }, 'chat');
    const saved = f.store.savePlan({
      date: planDateKey(),
      brief: '先背词再精听',
      source: 'model',
      items: [
        { title: '背 20 个词', goalId: goal.id, conditionType: 'language_reviews', conditionTarget: 20 },
        { title: '精听 30 分钟', goalId: goal.id, conditionType: 'focus_minutes', conditionTarget: 30 },
        { title: '整理书桌', conditionType: 'manual', conditionTarget: 0 },
      ],
    });
    assert.equal(saved.items.length, 3);
    assert.equal(saved.items.every((item) => item.status === 'open'), true);

    f.setSignals({ languageReviews: 20 });
    let today = f.store.snapshot();
    assert.equal(today.plan?.items.find((item) => item.title.startsWith('背'))?.status, 'done');
    assert.equal(today.plan?.items.find((item) => item.title.startsWith('精听'))?.status, 'open');

    f.setSignals({ focusMinutes: 31 });
    today = f.store.snapshot();
    assert.equal(today.plan?.items.find((item) => item.title.startsWith('精听'))?.status, 'done');
    assert.equal(
      today.plan?.items.find((item) => item.title.startsWith('精听'))?.completionSource,
      'auto',
    );

    const manual = today.plan?.items.find((item) => item.title === '整理书桌');
    assert.ok(manual);
    f.store.completeItem(manual.id, 'manual');
    today = f.store.snapshot();
    assert.equal(today.plan?.items.find((item) => item.id === manual.id)?.status, 'done');

    const events = f.memory.pendingEvents(30).map((event) => event.kind);
    assert.ok(events.includes('plan.generated'));
    assert.ok(events.includes('plan.completed'));
  } finally {
    f.close();
  }
});

test('每日计划：未完成顺延最多 3 次，之后标 rolled', () => {
  const f = fixture();
  try {
    f.store.addGoal({ title: '写小说', horizon: 'month' }, 'manual');
    f.store.savePlan({
      date: '2026-11-28',
      brief: '写 500 字',
      source: 'manual',
      items: [{ title: '写 500 字', conditionType: 'manual', conditionTarget: 0 }],
    });
    // 依次顺延到 29/30、12-01；每次从最近一份还有 open 的计划搬过来。
    for (const date of ['2026-11-29', '2026-11-30', '2026-12-01']) {
      f.store.carryOver(date);
    }
    const carried = f.store.getPlan('2026-12-01')?.items[0];
    assert.equal(carried?.rolloverCount, 3);
    // 第 4 次不再往后滚，标 rolled 留在原地。
    f.store.carryOver('2026-12-02');
    const rolled = f.store.getPlan('2026-12-01')?.items[0];
    assert.equal(rolled?.status, 'rolled');
  } finally {
    f.close();
  }
});

test('每日计划：可选放进日程，taskId 不被覆盖', () => {
  const f = fixture();
  try {
    const saved = f.store.savePlan({
      date: planDateKey(),
      brief: '写 500 字',
      source: 'manual',
      items: [{ title: '写 500 字', conditionType: 'manual', conditionTarget: 0 }],
    });
    const item = saved.items[0];
    assert.ok(item);
    assert.equal(f.store.setTaskId(item.id, 'task-1')?.taskId, 'task-1');
    assert.equal(f.store.setTaskId(item.id, 'task-2')?.taskId, 'task-1');
    assert.equal(f.store.getItem(item.id)?.taskId, 'task-1');
  } finally {
    f.close();
  }
});
