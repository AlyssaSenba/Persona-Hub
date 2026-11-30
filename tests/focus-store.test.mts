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

test('专注归属：绑定今日待办后按 item 累计，任务会话单独算', () => {
  const f = fixture();
  try {
    const run = (input: { planItemId?: string; taskId?: string }, seconds: number): void => {
      f.store.start({ kind: 'countup', ...input }, '写大纲');
      shiftRunning(f.memory, seconds);
      f.store.finish({});
    };
    run({ planItemId: 'item-a' }, 600);
    run({ planItemId: 'item-a' }, 300);
    run({ taskId: 'task-1' }, 240);
    run({}, 120);

    const attribution = f.store.todayAttribution();
    assert.equal(attribution.byPlanItem['item-a'], 900);
    assert.equal(attribution.byTaskId['task-1'], 240);
    const recent = f.store.state().recent;
    assert.equal(recent.some((session) => session.planItemId === 'item-a'), true);
    assert.equal(recent[0]?.planItemId, undefined, '自由专注没有归属');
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

/** 把当前 running 会话的起点往前挪，模拟“已经跑了 N 秒”。 */
function shiftRunning(memory: MemoryStore, seconds: number): void {
  memory.connection
    .prepare("update focus_sessions set running_since = ? where status='running'")
    .run(new Date(Date.now() - seconds * 1000).toISOString());
}

test('番茄钟：工作→短休→工作→长休自动流转，休息不计入统计/记忆', () => {
  const f = fixture();
  try {
    const started = f.store.start({
      kind: 'pomodoro',
      pomodoro: { workSec: 60, shortBreakSec: 60, longBreakSec: 60, rounds: 2 },
    });
    assert.equal(started.active?.phase, 'work');
    assert.equal(started.active?.roundIndex, 1);
    assert.equal(started.pomodoro?.rounds, 2);
    assert.equal(started.stats.todaySessions, 0);

    shiftRunning(f.memory, 62);
    const first = f.store.tick();
    assert.equal(first.finished?.phase, 'work');
    assert.equal(first.finished?.status, 'completed');
    assert.equal(first.started?.phase, 'short_break');
    assert.match(first.notice ?? '', /第 1 轮/);
    assert.equal(f.store.state().pomodoro?.phase, 'short_break');
    assert.equal(f.store.state().stats.todaySessions, 1, '完成的工作段计入，正在跑的休息段不计入');

    shiftRunning(f.memory, 62);
    const second = f.store.tick();
    assert.equal(second.finished?.phase, 'short_break');
    assert.equal(second.started?.phase, 'work');
    assert.equal(second.started?.roundIndex, 2);
    assert.equal(f.store.state().stats.todaySessions, 1, '只有工作段计入');

    shiftRunning(f.memory, 62);
    const third = f.store.tick();
    assert.equal(third.started?.phase, 'long_break', '第 2 轮后进入长休');
    assert.equal(third.started?.roundIndex, 2);

    shiftRunning(f.memory, 305);
    const fourth = f.store.tick();
    assert.equal(fourth.started?.phase, 'work');
    assert.equal(fourth.started?.roundIndex, 1, '长休后从新一轮第 1 轮开始');
    assert.equal(f.store.state().stats.todaySessions, 2);

    const events = f.memory.pendingEvents(20);
    const focusEvents = events.filter((event) => event.kind === 'focus.completed');
    assert.equal(focusEvents.length, 2, '只有工作段写记忆事件');
    assert.equal(f.memory.listCards().length, 0, '候选卡由 worker 生成，这里只验证事件');
  } finally {
    f.close();
  }
});

test('番茄钟：跳过不计完成，仍自动进入下一段', () => {
  const f = fixture();
  try {
    f.store.start({
      kind: 'pomodoro',
      pomodoro: { workSec: 60, shortBreakSec: 60, longBreakSec: 60, rounds: 4 },
    });
    shiftRunning(f.memory, 20);
    const next = f.store.skip();
    assert.equal(next.active?.phase, 'short_break');
    assert.equal(next.pomodoro?.completedWorkSessions, 0);
    const skipped = f.memory.connection
      .prepare("select status, phase from focus_sessions order by started_at asc limit 1")
      .get() as { status: string; phase: string };
    assert.equal(skipped.status, 'abandoned');
    assert.equal(skipped.phase, 'work');
    assert.equal(f.memory.pendingEvents(10).filter((e) => e.kind === 'focus.completed').length, 0);
  } finally {
    f.close();
  }
});

test('番茄钟：迟到超过 30 秒（睡眠/关应用）只收尾并停下，不补算', () => {
  const f = fixture();
  try {
    f.store.start({
      kind: 'pomodoro',
      pomodoro: { workSec: 60, shortBreakSec: 60, longBreakSec: 60, rounds: 4 },
    });
    shiftRunning(f.memory, 10 * 60);
    const result = f.store.tick();
    assert.equal(result.finished?.status, 'abandoned');
    assert.equal(result.started, null);
    assert.match(result.notice ?? '', /检测到离开/);
    assert.equal(f.store.state().active, null);
    assert.equal(f.store.state().pomodoro, null);
  } finally {
    f.close();
  }
});

test('番茄钟：参数越界时回落到安全范围', () => {
  const f = fixture();
  try {
    const state = f.store.start({
      kind: 'pomodoro',
      pomodoro: { workSec: 1, shortBreakSec: 1, longBreakSec: 1, rounds: 99 },
    });
    assert.equal(state.pomodoro?.workSec, 60);
    assert.equal(state.pomodoro?.shortBreakSec, 60);
    assert.equal(state.pomodoro?.longBreakSec, 300);
    assert.equal(state.pomodoro?.rounds, 8);
  } finally {
    f.close();
  }
});
