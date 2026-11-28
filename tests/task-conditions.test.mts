import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MemoryClient } from '../server/memory-client.ts';
import { MemoryStore } from '../server/memory.ts';
import { planModule } from '../server/modules/plan.ts';
import { scheduleModule } from '../server/modules/schedule.ts';
import { PlanStore, planDateKey } from '../server/plan-store.ts';
import { ScheduleStore } from '../server/schedule-store.ts';

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-task-condition-'));
  const memory = new MemoryStore(dir);
  const schedule = new ScheduleStore(
    memory,
    new MemoryClient(memory, scheduleModule, () => true),
  );
  const plan = new PlanStore(
    memory,
    new MemoryClient(memory, planModule, () => true),
    () => ({ focusMinutes: 0, languageReviews: 0 }),
  );
  schedule.setFocusReader(() => ({ 运动: 1800, 自由专注: 600 }));
  schedule.setCompletionListener((task) => plan.completeByTaskId(task.id, 'auto'));
  schedule.setDeleteListener((taskId) => plan.clearTaskId(taskId));
  return {
    schedule,
    plan,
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

test('任务条件：专注满 N 分钟自动完成，未满足时不能手动勾选', () => {
  const f = fixture();
  try {
    const task = f.schedule.create({
      title: '运动',
      conditionType: 'focus_minutes',
      conditionTarget: 30,
      conditionFocusTitle: '运动',
    });
    assert.equal(task.conditionType, 'focus_minutes');
    assert.equal(task.conditionTarget, 30);
    assert.equal(task.conditionFocusTitle, '运动');

    // 30 分钟已满足，snapshot 会自动完成
    const snapshot = f.schedule.snapshot();
    assert.equal(snapshot.tasks.find((item) => item.id === task.id)?.status, 'done');

    const hard = f.schedule.create({
      title: '运动 60',
      conditionType: 'focus_minutes',
      conditionTarget: 60,
      conditionFocusTitle: '运动',
    });
    assert.equal(f.schedule.snapshot().tasks.find((item) => item.id === hard.id)?.status, 'open');
    assert.throws(
      () => f.schedule.update({ id: hard.id, status: 'done' }),
      /专注满 60 分钟/,
    );

    const anyFocus = f.schedule.create({
      title: '任意专注 20',
      conditionType: 'focus_minutes',
      conditionTarget: 20,
      conditionFocusTitle: '',
    });
    assert.equal(
      f.schedule.snapshot().tasks.find((item) => item.id === anyFocus.id)?.status,
      'done',
    );

    const manual = f.schedule.create({ title: '手动任务' });
    assert.equal(manual.conditionType, 'manual');
    assert.equal(f.schedule.update({ id: manual.id, status: 'done' }).status, 'done');
  } finally {
    f.close();
  }
});

test('计划联动：任务完成/删除会同步计划项', () => {
  const f = fixture();
  try {
    f.plan.addGoal({ title: '保持运动', horizon: 'week' }, 'manual');
    const plan = f.plan.savePlan({
      date: planDateKey(),
      brief: '动一下',
      source: 'manual',
      items: [{ title: '运动 30 分钟', conditionType: 'manual', conditionTarget: 0 }],
    });
    const planItem = plan.items[0];
    assert.ok(planItem);

    const task = f.schedule.create({
      title: '运动 30 分钟',
      conditionType: 'manual',
    });
    f.plan.setTaskId(planItem.id, task.id);
    f.schedule.update({ id: task.id, status: 'done' });

    const linked = f.plan.getItem(planItem.id);
    assert.equal(linked?.status, 'done');
    assert.equal(linked?.completionSource, 'auto');

    // 删除任务：解除计划项的 taskId
    f.plan.clearTaskId(task.id);
    const task2 = f.schedule.create({ title: '第二条', conditionType: 'manual' });
    f.plan.setTaskId(planItem.id, task2.id);
    assert.equal(f.plan.getItem(planItem.id)?.taskId, task2.id);
    f.schedule.remove(task2.id);
    assert.equal(f.plan.getItem(planItem.id)?.taskId, undefined);
  } finally {
    f.close();
  }
});
