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
  memory: MemoryStore;
  close: () => void;
}

function fixture(): Fixture {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-focus-'));
  const memory = new MemoryStore(dir);
  const client = new MemoryClient(memory, focusModule, () => true);
  const store = new FocusStore(memory, client);
  return {
    store,
    memory,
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

test('重启时把超过 12 小时还在跑的正计时收成 abandoned', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-focus-stale-'));
  const memory = new MemoryStore(dir);
  const client = new MemoryClient(memory, focusModule, () => true);
  try {
    const store = new FocusStore(memory, client);
    store.start({ kind: 'countup' }, '学习');
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000).toISOString();
    memory.connection
      .prepare('update focus_sessions set running_since = ?, started_at = ?, accumulated_sec = 0')
      .run(twoDaysAgo, twoDaysAgo);

    // 模拟重启：新 store 构造时应把陈旧的 countup 收尾，而不是继续占着“进行中”。
    const restarted = new FocusStore(memory, client);
    assert.equal(restarted.state().active, null);
    const row = memory.connection
      .prepare('select status, running_since, accumulated_sec from focus_sessions')
      .get() as { status: string; running_since: string | null; accumulated_sec: number };
    assert.equal(row.status, 'abandoned');
    assert.equal(row.running_since, null);
    assert.equal(row.accumulated_sec, 0, '宁可少记，也不把两天算成一次专注');
  } finally {
    try {
      memory.connection.close();
    } catch {
      // 已关闭时忽略。
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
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

test('专注按任务统计：本周分组、今日时长、自由专注和聊天摘要', () => {
  const f = fixture();
  try {
    // 正计时开始后把 running_since 往前挪，模拟已经专注了指定秒数。
    const run = (title: string | undefined, seconds: number): void => {
      f.store.start({ kind: 'countup' }, title);
      f.memory.connection
        .prepare("update focus_sessions set running_since = ? where status='running'")
        .run(new Date(Date.now() - seconds * 1000).toISOString());
      f.store.finish({});
    };

    run('学习', 125);
    run('学习', 60);
    run('运动', 90);
    run(undefined, 40);
    run('学习', 30);

    const state = f.store.state();
    const byTitle = new Map(state.taskStats.map((task) => [task.title, task]));
    assert.equal(byTitle.get('学习')?.sessions, 3);
    assert.equal(byTitle.get('学习')?.weekSec, 215);
    assert.equal(byTitle.get('学习')?.todaySec, 215);
    assert.equal(byTitle.get('运动')?.weekSec, 90);
    assert.equal(byTitle.get('自由专注')?.weekSec, 40);
    assert.deepEqual(
      state.taskStats.map((task) => task.title),
      ['学习', '运动', '自由专注'],
    );

    assert.match(f.store.contextLine(), /本周按任务：学习 4 分钟、运动 2 分钟、自由专注 1 分钟/);
    assert.equal(
      f.store.summaryLines().some((line) => line.startsWith('本周按任务：')),
      true,
    );
  } finally {
    f.close();
  }
});
