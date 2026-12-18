import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test, type TestContext } from 'node:test';
import { MemoryStore } from '../server/memory.ts';
import { MemoryClient } from '../server/memory-client.ts';
import { ScheduleStore } from '../server/schedule-store.ts';
import { ScheduledStore } from '../server/scheduled.ts';
import { CalendarStore } from '../server/calendar-store.ts';
import { FocusStore } from '../server/focus-store.ts';
import { ActionStore } from '../server/action-store.ts';
import { WritingStore } from '../server/writing-store.ts';
import { calendarModule } from '../server/modules/calendar.ts';
import { focusModule } from '../server/modules/focus.ts';
import { scheduleModule } from '../server/modules/schedule.ts';
import { AgentBuiltins } from '../server/agent-builtins.ts';
import type { ChatStreamContext } from '../server/chat-stream.ts';
import type { CalendarEventInput, TaskCreateInput } from '../src/shared/types.ts';

function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'agent-test-'));
  const memory = new MemoryStore(home);
  t.after(() => {
    memory.connection.close();
    rmSync(home, { recursive: true, force: true });
  });
  const schedule = new ScheduleStore(memory, new MemoryClient(memory, scheduleModule, () => true));
  const calendar = new CalendarStore(memory, new MemoryClient(memory, calendarModule, () => true));
  const focus = new FocusStore(memory, new MemoryClient(memory, focusModule, () => true));
  const writing = new WritingStore(memory, home);
  const action = new ActionStore(memory);
  const file = join(home, 'reminders.json');
  const ctx = {
    loadSettings: () => ({ memoryEnabled: true, userGender: 'female' }),
    scheduledStore: new ScheduledStore(file),
    stores: { memory, schedule, calendar, action, focus, writing },
    actionContext: () => ({ tasks: schedule.snapshot().tasks, events: [], periods: [] }),
  } as unknown as ChatStreamContext;
  const builtins = new AgentBuiltins(
    ctx,
    (a) => {
      const object =
        a.kind === 'create_task'
          ? schedule.create(a.payload as unknown as TaskCreateInput)
          : calendar.create(a.payload as unknown as CalendarEventInput);
      return { summary: '已创建', result: { id: object.id } };
    },
    home,
  );
  const call = (name: string, input: Record<string, unknown> = {}, session = 'main') =>
    builtins.execute(session, { id: 'demo', name, input });
  return { memory, schedule, calendar, focus, writing, action, file, builtins, call };
}

test('主会话写入走行动账本，按真实任务绑定专注，支持暂停、恢复与结束', (t) => {
  const { call, action, schedule, focus, builtins } = fixture(t);
  assert.equal(builtins.tools('main').length, 24);
  assert.ok(!builtins.tools('main').some((tool) => tool.description.includes('确认')));
  assert.equal(call('create_task', { title: 1 }).ok, false);
  assert.equal(call('create_task', { title: '复习', unknown: true }).ok, false);
  assert.equal(action.count(), 0);
  assert.equal(call('create_task', { title: '复习' }).ok, true);
  const task = schedule.openTasks()[0];
  assert.equal(action.list()[0].status, 'confirmed');
  assert.equal((call('list_tasks', { taskId: task.id }).data as { id: string }[])[0].id, task.id);
  assert.equal(
    call('start_focus', { kind: 'countdown', plannedSec: 60, taskId: '不存在' }).ok,
    false,
  );
  assert.equal(
    call('start_focus', { kind: 'countdown', plannedSec: 60, taskId: task.id }).ok,
    true,
  );
  assert.equal(focus.state().active?.taskTitle, '复习');
  for (const name of ['pause_focus', 'resume_focus', 'finish_focus'])
    assert.equal(call(name).ok, true);
  assert.equal(focus.state().active, null);
  assert.equal(call('finish_focus').ok, false);
});

test('日历按半开区间找空档，写前复查冲突，全天事件覆盖当日局部时段', (t) => {
  const { call, calendar } = fixture(t);
  const day = new Date();
  day.setDate(day.getDate() + 3);
  const key = [
    day.getFullYear(),
    String(day.getMonth() + 1).padStart(2, '0'),
    String(day.getDate()).padStart(2, '0'),
  ].join('-');
  const at = (h: number) =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate(), h).toISOString();
  const query = { startAt: at(17), endAt: at(20) };
  const event = { title: '上课', startAt: at(18), endAt: at(19) };
  assert.ok(call('create_calendar_event', event).ok);
  assert.deepEqual((call('calendar_slots', query).data as { slots: unknown[] }).slots, [
    { startAt: at(17), endAt: at(18) },
    { startAt: at(19), endAt: at(20) },
  ]);
  assert.ok(!call('create_calendar_event', { ...event, title: '冲突' }).ok);
  assert.ok(call('create_calendar_event', { title: '下课', startAt: at(19), endAt: at(20) }).ok);
  assert.ok(!call('create_task', { title: '重叠', dueAt: at(18) }).ok);
  assert.ok(call('create_task', { title: '复习', dueAt: at(17), durationMin: 60 }).ok);
  assert.deepEqual((call('calendar_slots', query).data as { slots: unknown[] }).slots, []);
  query.startAt = at(14);
  calendar.create({ title: '全天', allDay: true, startAt: key, endAt: key });
  assert.deepEqual((call('calendar_slots', query).data as { slots: unknown[] }).slots, []);
});

test('作品按场景和版本读取，私聊和练习不提供跨域内置工具', (t) => {
  const { call, builtins, writing } = fixture(t);
  const a = writing.createProject({ title: '甲' });
  const b = writing.createProject({ title: '乙' });
  const scene = writing.saveScene({ id: a.scenes[0].id, contentMd: '甲的秘密' });
  const input = { sceneId: scene.id, start: 2, end: 4 };
  const first = 'writing:' + a.project.id;
  assert.equal((call('read_selection', input, first).data as { text: string }).text, '秘密');
  assert.ok(!call('read_selection', { ...input, updatedAt: '2020-01-01T00:00:00Z' }, first).ok);
  assert.ok(!call('read_selection', input, 'writing:' + b.project.id).ok);
  assert.ok(!call('read_selection', input).ok);
  assert.ok(!call('list_tasks', {}, first).ok);
  for (const session of ['private:1', 'practice:1', 'other'])
    assert.deepEqual(builtins.tools(session), []);
});

test('真实定时提醒重启可查，导出不可穿越路径且可以回读', (t) => {
  const { call, file } = fixture(t);
  const dueAt = new Date(Date.now() + 60000).toISOString();
  assert.ok(call('schedule_reminder', { dueAt, text: '喝水' }).ok);
  assert.equal(new ScheduledStore(file).list()[0].text, '喝水');
  assert.equal((call('list_reminders').data as { dueAt: string }[])[0].dueAt, dueAt);
  assert.ok(!call('export_file', { filename: '../错误.md', text: '内容' }).ok);
  const exported = call('export_file', { filename: '复习.md', text: '周报' });
  assert.equal(readFileSync((exported.data as { path: string }).path, 'utf8'), '周报');
});

test('记忆纠正仅作用于公开用户卡，旧版本不可再次覆盖', (t) => {
  const { call, memory } = fixture(t);
  const card = memory.addCard({
    namespace: 'global/profile',
    module: 'chat',
    room: 'chat',
    sharePolicy: 'global',
    layer: 'semantic',
    kind: 'fact',
    text: '喜欢coffee',
    subject: 'user',
    tags: [],
    context: '',
    confidence: 1,
    sourceRefs: [],
    visibility: 'visible',
    sensitivity: 'normal',
    r18: false,
    status: 'active',
  });
  const wrong = { id: card.id, updatedAt: '2020-01-01T00:00:00Z', text: '喜欢红茶' };
  assert.ok(!call('correct_memory', wrong).ok);
  assert.ok(call('correct_memory', { ...wrong, updatedAt: card.updatedAt }).ok);
  assert.equal(memory.listCards()[0].text, '喜欢红茶');
});
