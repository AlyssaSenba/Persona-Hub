import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { ActionRecord, MemoryCard } from '../src/shared/types.ts';
import type { AgentTool, AgentCall } from './agent-model.ts';
import type { ChatStreamContext } from './chat-stream.ts';
import { chatToolDefinitions, normalizeToolCall, type ActionDraft } from './actions.ts';
import { planDateKey } from './plan-store.ts';
import { describeDue } from './scheduled.ts';
import { looksIntimate, looksSexual } from './memory.ts';

type Result = { ok: boolean; summary: string; data?: unknown };
type Definition = AgentTool & { readOnly: boolean; atomic: boolean };
type ExecuteAction = (action: ActionRecord) => { summary: string; result: Record<string, unknown> };
const done = (summary: string, data: unknown): Result => ({ ok: true, summary, data });
const fail = (summary: string): Result => ({ ok: false, summary });
const id = z.string().trim().min(1).max(160);
const instant = z.iso.datetime({ offset: true });
const noArgs = z.strictObject({});
const main = 'main';
const minute = 60000;
const day = 1440 * minute;
const iso = (ms: number) => new Date(ms).toISOString();
const when = (v: string) => Date.parse(v.length === 10 ? v + 'T00:00:00' : v);

function globalCard(card: MemoryCard) {
  return (
    card.namespace === 'global/profile' &&
    card.sharePolicy === 'global' &&
    card.visibility === 'visible' &&
    card.status === 'active' &&
    card.sensitivity === 'normal' &&
    !card.r18
  );
}

// Match the task projection in CalendarRoom, including its minimum width.
const taskDuration = (minutes: number) => Math.max(15, minutes || 30) * minute;

function calendarWindow(
  ctx: ChatStreamContext,
  from: number,
  to: number,
  minMinutes: number,
  exclude?: string,
) {
  // CalendarStore filters all-day events by local day with an exclusive end.
  const end = new Date(to);
  end.setHours(24, 0, 0, 0);
  const meetings = ctx.stores.calendar
    .list(iso(from), end.toISOString())
    .events.filter((e) => e.masterId !== exclude && e.status !== 'cancelled')
    .map((e) => ({
      eventId: e.masterId,
      title: e.title,
      startAt: e.occurrenceStart,
      endAt: e.occurrenceEnd,
    }));
  const tasks = ctx.stores.schedule.openTasks().flatMap((t) =>
    t.dueAt && t.id !== exclude
      ? [
          {
            taskId: t.id,
            title: t.title,
            startAt: t.dueAt,
            endAt: iso(when(t.dueAt) + taskDuration(t.durationMin)),
          },
        ]
      : [],
  );
  const events = [...meetings, ...tasks]
    .filter((e) => when(e.startAt) < to && when(e.endAt) > from)
    .sort((a, b) => when(a.startAt) - when(b.startAt));
  let cursor = from;
  const slots: Array<{ startAt: string; endAt: string }> = [];
  function gap(until: number) {
    if (until - cursor >= minMinutes * minute)
      slots.push({ startAt: iso(cursor), endAt: iso(until) });
  }
  for (const e of events) {
    gap(when(e.startAt));
    cursor = Math.max(cursor, when(e.endAt));
  }
  gap(to);
  return { events, slots };
}

function checkConflict(ctx: ChatStreamContext, draft: ActionDraft): Result | undefined {
  const p = draft.payload;
  if (draft.kind === 'create_task' || draft.kind === 'reschedule_task') {
    const dueAt = p.toDueAt ?? p.dueAt;
    if (!dueAt) return;
    const taskId = p.taskId ? String(p.taskId) : undefined;
    const duration = taskId ? ctx.stores.schedule.get(taskId)?.durationMin : Number(p.durationMin);
    const from = when(String(dueAt));
    const { events } = calendarWindow(ctx, from, from + taskDuration(duration ?? 0), 1, taskId);
    if (events.length)
      return { ok: false, summary: '任务时间与已有安排冲突，请重新选择空档。', data: events };
    return;
  }
  if (draft.kind !== 'create_calendar_event' && draft.kind !== 'update_calendar_event') return;
  if (!p.startAt && !p.endAt) return;
  const start = when(String(p.startAt ?? p.oldStartAt));
  const end = when(String(p.endAt ?? p.oldEndAt));
  let until = end;
  if (end <= start) {
    if (p.allDay) {
      const next = new Date(start);
      next.setDate(next.getDate() + 1);
      until = next.getTime();
    } else until = start + 60 * minute;
  }
  const { events } = calendarWindow(
    ctx,
    start,
    until,
    1,
    p.eventId ? String(p.eventId) : undefined,
  );
  if (events.length)
    return { ok: false, summary: '目标时间与已有日程冲突，请重新选择空档。', data: events };
}

type Entry = { definition: Definition; run: (input: Record<string, unknown>) => Result };
function validate<T>(schema: z.ZodType<T>, run: (input: T) => Result) {
  return (input: Record<string, unknown>) => {
    const value = schema.safeParse(input);
    if (!value.success)
      return fail(
        '参数无效，请检查 ' +
          value.error.issues.map((i) => i.path.join('.') || i.code).join('、') +
          '。',
      );
    return run(value.data);
  };
}

export class AgentBuiltins {
  private readonly ctx: ChatStreamContext;
  private readonly executeAction: ExecuteAction;
  private readonly home: string;
  constructor(ctx: ChatStreamContext, executeAction: ExecuteAction, home: string) {
    this.ctx = ctx;
    this.executeAction = executeAction;
    this.home = home;
  }

  private legacy(tool: AgentTool): Entry {
    const { name, parameters } = tool;
    const description = tool.description
      .replace(/；调用后[^。]+。|调用后需要用户确认[^。]*。/g, '。')
      .replace(/，用户还要在确认卡[^。]+。/g, '。')
      .replace('返回失败卡', '返回错误')
      .replace('。。', '。');
    const definition = {
      name,
      parameters,
      description,
      readOnly: false,
      atomic: !['save_memory', 'update_cycle'].includes(name),
    };
    const run = validate(z.fromJSONSchema(parameters), (args) => {
      const norm = normalizeToolCall(
        name,
        JSON.stringify(args),
        this.ctx.loadSettings(),
        this.ctx.actionContext(),
      );
      if (!norm.ok) return fail(norm.error);
      const conflict = checkConflict(this.ctx, norm.draft);
      if (conflict) return conflict;
      const store = this.ctx.stores.action;
      const action = store.beginConfirm(store.propose(norm.draft).id);
      if (!action) throw new Error('行动状态已变，未重复执行。');
      let receipt;
      try {
        receipt = this.executeAction(action);
      } catch (error) {
        store.markFailed(action.id, error instanceof Error ? error.message : '执行失败');
        throw error;
      }
      store.markConfirmed(action.id, receipt.result);
      return done(receipt.summary, { ...receipt.result, actionId: action.id });
    });
    return { definition, run };
  }

  private entries(sessionId: string): Entry[] {
    const ctx = this.ctx;
    const { schedule, focus, plan, language, memory, writing } = ctx.stores;
    const entries: Entry[] = [];
    function add<T>(
      name: string,
      description: string,
      schema: z.ZodType<T>,
      mode: 'read' | 'write' | 'file',
      run: (args: T) => Result,
    ) {
      const parameters = z.toJSONSchema(schema, { target: 'draft-7' });
      delete parameters.$schema;
      entries.push({
        definition: {
          name,
          description,
          parameters,
          readOnly: mode === 'read',
          atomic: mode !== 'file',
        },
        run: validate(schema, run),
      });
    }
    const projectId = sessionId.startsWith('writing:') ? sessionId.slice(8) : '';
    if (sessionId !== main && !projectId) return entries;
    add(
      'export_file',
      '将指定正文导出为新的本地 Markdown 或纯文本文件，返回路径。',
      z.strictObject({
        filename: z.string().regex(/^[^\\/:*?"<>|\x00-\x1f]{1,80}\.(md|txt)$/i),
        text: z.string().min(1).max(200000),
      }),
      'file',
      ({ filename, text }) => {
        const dir = join(this.home, 'exports');
        mkdirSync(dir, { recursive: true });
        const path = join(dir, randomUUID() + '-' + filename);
        writeFileSync(path, text, { flag: 'wx', mode: 0o600 });
        if (readFileSync(path, 'utf8') !== text) throw new Error('导出后内容校验失败。');
        return done('文件已导出。', { path, bytes: Buffer.byteLength(text) });
      },
    );
    if (projectId) {
      add(
        'read_selection',
        '读取本作品指定场景的选区，start 含、end 不含，使用 UTF-16 偏移量。',
        z.strictObject({
          sceneId: id,
          start: z.int().nonnegative(),
          end: z.int().positive(),
          updatedAt: instant.optional(),
        }),
        'read',
        ({ sceneId, start, end, updatedAt }) => {
          const scene = writing
            .getProject(projectId)
            .scenes.find((s) => s.id === sceneId && s.projectId === projectId);
          if (!scene || start >= end || end > scene.contentMd.length || end - start > 8000)
            return fail('当前作品找不到该选区，或选区超过 8000 字符。');
          if (updatedAt && scene.updatedAt !== updatedAt) return fail('场景已修改，请重新选择。');
          return done('已读取当前作品选区。', {
            sceneId,
            start,
            end,
            text: scene.contentMd.slice(start, end),
            updatedAt: scene.updatedAt,
          });
        },
      );
      return entries;
    }
    const settings = ctx.loadSettings();
    for (const t of chatToolDefinitions(settings) as { function: AgentTool }[])
      entries.push(this.legacy(t.function));
    add(
      'calendar_slots',
      '查带时区的时间段内日程和连续空档，最多 31 天。',
      z.strictObject({
        startAt: instant,
        endAt: instant,
        minMinutes: z.int().min(1).max(1440).optional(),
      }),
      'read',
      ({ startAt, endAt, minMinutes }) => {
        const from = when(startAt),
          to = when(endAt);
        if (to <= from || to - from > 31 * day)
          return fail('查询结束时间必须晚于开始且跨度不超过 31 天。');
        return done('已查询日历。', calendarWindow(ctx, from, to, minMinutes ?? 1));
      },
    );
    add(
      'list_tasks',
      '按状态、标题或 ID 查询任务。',
      z.strictObject({
        taskId: id.optional(),
        query: id.optional(),
        status: z.enum(['open', 'done', 'all']).optional(),
      }),
      'read',
      ({ taskId, query, status }) => {
        const tasks = schedule
          .snapshot()
          .tasks.filter(
            (t) =>
              (!taskId || taskId === t.id) &&
              (!query || t.title.includes(query)) &&
              (!status || status === 'all' || t.status === status),
          );
        return done(
          '匹配 ' + tasks.length + ' 条任务，最多展示 30 条。',
          tasks.slice(0, 30).map(({ id, title, status, dueAt, durationMin }) => ({
            id,
            title,
            status,
            dueAt,
            durationMin,
          })),
        );
      },
    );
    add(
      'get_plan',
      '查指定日期的计划和长期目标，默认今天。',
      z.strictObject({ date: z.iso.date().optional() }),
      'read',
      ({ date }) =>
        done('已查询计划。', {
          plan: plan.getPlan(date ?? planDateKey()),
          goals: plan.goals().map(({ id, title, status }) => ({ id, title, status })),
        }),
    );
    add(
      'due_cards',
      '查指定或当前词表在今日复习额度内的到期词卡。',
      z.strictObject({ deck: id.optional() }),
      'read',
      ({ deck }) => {
        if (deck && !language.deckExists(deck)) return fail('词表不存在。');
        const cards = language
          .queue(new Date(), 'due', undefined, deck)
          .filter((c) => c.state !== 'new' && Date.parse(c.dueAt) <= Date.now());
        return done(
          '可复习 ' + cards.length + ' 张，最多展示 30 张。',
          cards.slice(0, 30).map(({ id, deck, lemma, dueAt }) => ({ id, deck, lemma, dueAt })),
        );
      },
    );
    add('focus_status', '查当前专注和今日统计。', noArgs, 'read', () => {
      const { active, pomodoro, stats } = focus.state();
      return done(active ? '当前有专注记录。' : '当前没有专注。', { active, pomodoro, stats });
    });
    add(
      'start_focus',
      '开始正计时、倒计时或番茄钟。倒计时必须提供 plannedSec 秒数。',
      z.strictObject({
        kind: z.enum(['countup', 'countdown', 'pomodoro']),
        plannedSec: z.int().min(10).max(14400).optional(),
        taskId: id.optional(),
        planItemId: id.optional(),
        taskTitle: z.string().trim().min(1).max(40).optional(),
        pomodoro: z
          .strictObject({
            workSec: z.int().min(60).max(7200),
            shortBreakSec: z.int().min(60).max(1800),
            longBreakSec: z.int().min(300).max(3600),
            rounds: z.int().min(2).max(8),
          })
          .optional(),
      }),
      'write',
      (args) => {
        if (
          (args.kind === 'countdown') !== !!args.plannedSec ||
          (args.kind === 'pomodoro') !== !!args.pomodoro
        )
          return fail('专注参数与计时模式不匹配。');
        if (focus.state().active) return fail('已有进行中的专注。');
        const item = args.planItemId ? plan.getItem(args.planItemId) : null;
        if (
          args.planItemId &&
          (!item ||
            item.status !== 'open' ||
            item.date !== planDateKey() ||
            !['manual', 'focus_minutes'].includes(item.conditionType))
        )
          return fail('请选择今天可绑定专注的待办。');
        if (item?.taskId && args.taskId && item.taskId !== args.taskId)
          return fail('计划项与任务不匹配。');
        const taskId = args.taskId ?? item?.taskId;
        const task = taskId ? schedule.get(taskId) : null;
        if (taskId && task?.status !== 'open') return fail('绑定任务不存在或已结束。');
        return done(
          '专注已开始。',
          focus.start({ ...args, taskId }, task?.title ?? item?.title ?? args.taskTitle).active,
        );
      },
    );
    add('pause_focus', '暂停当前专注。', noArgs, 'write', () =>
      focus.state().active?.status === 'running'
        ? done('专注已暂停。', focus.pause().active)
        : fail('没有可暂停的专注。'),
    );
    add('resume_focus', '继续当前已暂停的专注。', noArgs, 'write', () =>
      focus.state().active?.status === 'paused'
        ? done('专注已恢复。', focus.resume().active)
        : fail('没有可恢复的专注。'),
    );
    add('finish_focus', '结束并记录当前专注。', noArgs, 'write', () => {
      if (!focus.state().active) return fail('没有进行中的专注。');
      const result = focus.finish();
      return done('专注已结束。', result.finished);
    });
    if (settings.memoryEnabled) {
      add(
        'search_memory',
        '检索全局公开用户记忆，返回 ID 与更新时间。',
        z.strictObject({ query: id }),
        'read',
        ({ query }) =>
          done(
            '已查询个人记忆。',
            memory
              .search(query, 20, 'global/profile')
              .filter(globalCard)
              .slice(0, 8)
              .map(({ id, text, updatedAt }) => ({ id, text, updatedAt })),
          ),
      );
      add(
        'correct_memory',
        '用户明确纠正事实时，用检索到的 ID 和 updatedAt 修改一条公开用户记忆。',
        z.strictObject({ id, updatedAt: instant, text: z.string().trim().min(2).max(500) }),
        'file',
        ({ id, updatedAt, text }) => {
          const card = memory.listCards().find((c) => c.id === id && globalCard(c));
          if (!card || card.updatedAt !== updatedAt)
            return fail('记忆不可见或版本已变，请重新查询。');
          if (looksSexual(text) || looksIntimate(text)) return fail('敏感内容请在设置中手动修改。');
          memory.updateCard(id, 'edit', { text });
          const updated = memory.listCards().find((c) => c.id === id);
          if (updated?.text !== text) throw new Error('更新后记忆核验失败。');
          return done('已纠正记忆。', { id, updatedAt: updated.updatedAt });
        },
      );
    }
    add('list_reminders', '查询尚未发送的定时提醒。', noArgs, 'read', () =>
      done(
        '已查询待发提醒。',
        ctx.scheduledStore.list().map(({ id, dueAt, text }) => ({ id, dueAt, text })),
      ),
    );
    add(
      'schedule_reminder',
      '新增一次定时提醒，dueAt 带时区，10 秒至 7 天。',
      z.strictObject({ dueAt: instant, text: z.string().trim().min(1).max(500) }),
      'file',
      ({ dueAt, text }) => {
        const due = new Date(dueAt),
          delay = due.getTime() - Date.now();
        if (delay < 10000 || delay > 7 * day) return fail('提醒时间需在未来 10 秒到 7 天内。');
        const item = ctx.scheduledStore.schedule({
          dueAt: due,
          text,
          label: describeDue(due),
          source: 'agent',
        });
        if (!item) return fail('待发提醒已满。');
        const stored = ctx.scheduledStore.list().find((s) => s.id === item.id);
        if (!stored) throw new Error('定时提醒回读失败。');
        return done('已安排定时提醒。', stored);
      },
    );
    return entries;
  }
  tools(sessionId: string): Definition[] {
    return this.entries(sessionId).map((e) => e.definition);
  }
  execute(sessionId: string, call: AgentCall): Result {
    const entry = this.entries(sessionId).find((t) => t.definition.name === call.name);
    return entry ? entry.run(call.input) : fail('当前会话无此工具或对应功能已关闭。');
  }
}
