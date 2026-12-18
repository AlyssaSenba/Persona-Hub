import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ActionStore } from '../server/action-store.ts';
import { MemoryStore } from '../server/memory.ts';

interface Fixture {
  store: ActionStore;
  close: () => void;
}

function fixture(): Fixture {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-actions-'));
  const memory = new MemoryStore(dir);
  const store = new ActionStore(memory);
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

test('行动账本：提议、列表、确认、取消、失败留痕', () => {
  const f = fixture();
  try {
    const task = f.store.propose({
      kind: 'create_task',
      preview: '创建任务「写周报」',
      payload: { title: '写周报' },
    });
    assert.equal(task.status, 'proposed');
    assert.equal(task.payload.title, '写周报');

    const memory = f.store.propose({
      kind: 'save_memory',
      preview: '记住：用户喜欢草莓',
      payload: { text: '用户喜欢草莓', sensitivity: 'normal' },
    });

    assert.equal(f.store.list(10).length, 2);
    assert.equal(f.store.recentConfirmed().length, 0);

    const confirmed = f.store.markConfirmed(task.id, { id: 't1', title: '写周报' });
    assert.equal(confirmed.status, 'confirmed');
    assert.deepEqual(confirmed.result, { id: 't1', title: '写周报' });
    assert.equal(f.store.recentConfirmed().length, 1);

    const cancelled = f.store.markCancelled(memory.id);
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(f.store.recentConfirmed().length, 1);

    assert.throws(() => f.store.markConfirmed(task.id, {}), /已经处理过/);
    assert.throws(() => f.store.markCancelled(task.id), /已经处理过/);
    assert.throws(() => f.store.markFailed('missing', 'x'), /找不到/);
  } finally {
    f.close();
  }
});

test('行动账本：完成/改期/删除任务与改/删日程也能提议、确认并按 kind 回读', () => {
  const f = fixture();
  try {
    const done = f.store.propose({
      kind: 'complete_task',
      preview: '完成任务「写周报」',
      payload: { taskId: 't1', title: '写周报' },
    });
    assert.equal(done.kind, 'complete_task');
    assert.equal(done.status, 'proposed');

    const moved = f.store.propose({
      kind: 'reschedule_task',
      preview: '改期「周报」：11/06 15:00 → 11/07 15:00',
      payload: { taskId: 't1', fromDueAt: '2026-11-06T07:00:00.000Z', toDueAt: '2026-11-07T07:00:00.000Z' },
    });
    assert.equal(moved.kind, 'reschedule_task');

    const event = f.store.propose({
      kind: 'update_calendar_event',
      preview: '修改日程「看牙」',
      payload: { eventId: 'e1', title: '看牙' },
    });
    assert.equal(event.kind, 'update_calendar_event');

    const deletedTask = f.store.propose({
      kind: 'delete_task',
      preview: '删除任务「旧任务」',
      payload: { taskId: 't2', title: '旧任务' },
    });
    assert.equal(deletedTask.kind, 'delete_task');

    const deletedEvent = f.store.propose({
      kind: 'delete_calendar_event',
      preview: '删除日程「旧日程」',
      payload: { eventId: 'e2', title: '旧日程' },
    });
    assert.equal(deletedEvent.kind, 'delete_calendar_event');

    assert.deepEqual(
      f.store.list(10).map((action) => action.kind),
      [
        'delete_calendar_event',
        'delete_task',
        'update_calendar_event',
        'reschedule_task',
        'complete_task',
      ],
    );

    const confirmed = f.store.markConfirmed(done.id, { id: 't1', status: 'done' });
    assert.equal(confirmed.kind, 'complete_task');
    assert.equal(confirmed.status, 'confirmed');
    assert.deepEqual(f.store.recentConfirmed().map((action) => action.kind), ['complete_task']);
  } finally {
    f.close();
  }
});

test('行动账本：参数错误的失败记录不进入最近确认', () => {
  const f = fixture();
  try {
    const failed = f.store.recordFailure('unknown', '模型调用了未知工具');
    assert.equal(failed.status, 'failed');
    assert.match(failed.preview, /没有执行/);
    assert.match(failed.error, /未知工具/);
    assert.equal(f.store.recentConfirmed().length, 0);
    assert.equal(f.store.list(5)[0]?.status, 'failed');
  } finally {
    f.close();
  }
});

test('行动账本：最多保留 200 条', () => {
  const f = fixture();
  try {
    for (let index = 0; index < 205; index += 1) {
      f.store.propose({
        kind: 'create_task',
        preview: `任务 ${index}`,
        payload: { title: `任务 ${index}` },
      });
    }
    assert.equal(f.store.count(), 200);
    assert.equal(f.store.list(100).length, 100);
  } finally {
    f.close();
  }
});

test('确认先 CAS 到 executing：重复占用被拒，确认后落库', () => {
  const f = fixture();
  try {
    const action = f.store.propose({
      kind: 'create_task',
      preview: '创建任务「CAS」',
      payload: { title: 'CAS' },
    });
    const started = f.store.beginConfirm(action.id);
    assert.equal(started?.status, 'executing');
    // 第二次占用失败，调用方就不会再执行一次副作用。
    assert.equal(f.store.beginConfirm(action.id), null);
    assert.throws(() => f.store.markCancelled(action.id), /已经处理过/);

    const done = f.store.markConfirmed(action.id, { id: 't1', title: 'CAS' });
    assert.equal(done.status, 'confirmed');
  } finally {
    f.close();
  }
});

test('启动时把中断的 executing 标成 interrupted，不能确认或重放', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-actions-'));
  const memory = new MemoryStore(dir);
  try {
    const first = new ActionStore(memory);
    const action = first.propose({
      kind: 'create_task',
      preview: '创建任务「中断」',
      payload: { title: '中断' },
    });
    assert.equal(first.beginConfirm(action.id)?.status, 'executing');

    // 模拟执行中崩溃后重启：标成 interrupted，不能再确认或自动重放。
    const reopened = new ActionStore(memory);
    const recovered = reopened.get(action.id);
    assert.equal(recovered?.status, 'interrupted');
    assert.match(recovered?.error ?? '', /中断/);
    assert.equal(reopened.beginConfirm(action.id), null);
    assert.throws(() => reopened.markConfirmed(action.id, {}), /已经处理过/);
    assert.equal(reopened.hasRecentDuplicate('create_task', { title: '中断' }), true);
  } finally {
    try {
      memory.connection.close();
    } catch {
      // 已关闭时忽略。
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('行动账本：同标题同到期 24 小时内不重复（拦模型重复提议）', () => {
  const f = fixture();
  try {
    const draft = {
      kind: 'create_task' as const,
      preview: '创建任务「提醒收尾」，到期 11/12 00:20',
      payload: { title: '提醒收尾', dueAt: '2026-11-11T16:20:00.000Z' },
    };
    const first = f.store.propose(draft);
    assert.equal(f.store.hasRecentDuplicate('create_task', draft.payload), true);
    assert.equal(
      f.store.hasRecentDuplicate('create_task', { title: '提醒收尾', dueAt: '2026-11-13T16:20:00.000Z' }),
      false,
    );
    assert.equal(f.store.hasRecentDuplicate('create_task', { title: '别的任务' }), false);
    // 取消掉之后不再算重复，可以重新提。
    f.store.markCancelled(first.id);
    assert.equal(f.store.hasRecentDuplicate('create_task', draft.payload), false);
  } finally {
    f.close();
  }
});

test('行动账本：经期动作也能按 update_cycle 回读并确认', () => {
  const f = fixture();
  try {
    const action = f.store.propose({
      kind: 'update_cycle',
      preview: '记录经期：2026-11-18 开始',
      payload: { action: 'start', startDate: '2026-11-18' },
    });
    assert.equal(action.kind, 'update_cycle');
    assert.equal(f.store.list(5)[0]?.kind, 'update_cycle');
    const confirmed = f.store.markConfirmed(action.id, { id: 'p1', startDate: '2026-11-18' });
    assert.equal(confirmed.kind, 'update_cycle');
    assert.equal(confirmed.status, 'confirmed');
    assert.deepEqual(f.store.recentConfirmed().map((item) => item.kind), ['update_cycle']);
  } finally {
    f.close();
  }
});
