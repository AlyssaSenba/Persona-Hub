import type {
  ActionKind,
  CalendarEvent,
  CalendarEventInput,
  LabSettings,
  ScheduleTask,
  TaskCreateInput,
} from '../src/shared/types.ts';
import { looksIntimate, looksSexual } from './memory.ts';

export interface ActionDraft {
  kind: ActionKind;
  preview: string;
  payload: Record<string, unknown>;
}

/**
 * 定位“已有任务/日程”的快照。`normalizeToolCall` 保持纯函数，只读这份快照，
 * 不直接访问存储；找不到或匹配到多条时一律返回失败卡，不猜。
 */
export interface ActionContext {
  /** 全部任务（含已完成/已取消），用于区分“找不到”和“已经完成”。 */
  tasks: ScheduleTask[];
  /** 展开后的日历 occurrence；第一版只用非重复日程。 */
  events: CalendarEvent[];
}

export type ToolCallNormalize =
  | { ok: true; draft: ActionDraft }
  | { ok: false; kind: ActionKind; error: string };

const CALENDAR_CATEGORIES = ['personal', 'work', 'study', 'health', 'anniversary'];
const MEMORY_KINDS = ['relationship', 'preference', 'fact', 'habit', 'boundary', 'goal'];
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** 日期/时间参数：日期保留 YYYY-MM-DD（全天），其余转 ISO；无效返回 null。 */
function normalizeWhen(value: unknown): { iso: string; dateOnly: boolean } | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (DATE_ONLY.test(raw)) return { iso: raw, dateOnly: true };
  const timestamp = Date.parse(raw);
  if (!Number.isFinite(timestamp)) return null;
  return { iso: new Date(timestamp).toISOString(), dateOnly: false };
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** 全天事件在本地日期上加减天，不用 toISOString()（会按 UTC 偏移落到前一天）。 */
function addDateDays(value: string, days: number): string {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dateGap(start: string, end: string): number {
  const from = new Date(`${start}T12:00:00`).getTime();
  const to = new Date(`${end}T12:00:00`).getTime();
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.round((to - from) / 86400000);
}

/** 标题比较键：去空白/引号、忽略大小写，容忍用户口头的简体说法。 */
function titleKey(value: string): string {
  return String(value ?? '')
    .replace(/[\s\u3000]+/g, '')
    .replace(/[“”‘’"'「」『』《》]/g, '')
    .toLowerCase();
}

type TitleMatch<T> = { item: T } | { reason: 'none' | 'many' };

/**
 * 先找完全同名，再退一步找“包含”关系；只有唯一命中才算数。
 * 0 条或多条都交给调用方返回失败卡，让用户补全，不猜是哪一条。
 */
function matchByTitle<T>(items: T[], titleOf: (item: T) => string, query: string): TitleMatch<T> {
  const key = titleKey(query);
  if (!key) return { reason: 'none' };
  const exact = items.filter((item) => titleKey(titleOf(item)) === key);
  if (exact.length === 1) return { item: exact[0] };
  if (exact.length > 1) return { reason: 'many' };
  const loose = items.filter((item) => {
    const itemKey = titleKey(titleOf(item));
    return itemKey.length >= 2 && (itemKey.includes(key) || key.includes(itemKey));
  });
  if (loose.length === 1) return { item: loose[0] };
  return { reason: loose.length > 1 ? 'many' : 'none' };
}

function taskStatusLabel(status: ScheduleTask['status']): string {
  return status === 'done' ? '已经完成' : '已经取消';
}

function findTask(
  context: ActionContext | undefined,
  args: Record<string, unknown>,
): { task: ScheduleTask } | { error: string } {
  const tasks = context?.tasks ?? [];
  const id = text(args.taskId, 64);
  if (id) {
    const byId = tasks.find((task) => task.id === id);
    return byId ? { task: byId } : { error: '找不到这件任务，可能在提议前已经被删掉了。' };
  }
  const title = text(args.title, 120);
  if (!title) return { error: '需要指定是哪件任务（传 taskId 或标题）。' };
  // 先只看未完成任务：同名旧任务已经完成时，不应把新任务也变成“重名”。
  const open = tasks.filter((task) => task.status === 'open');
  const openMatch = matchByTitle(open, (task) => task.title, title);
  if ('item' in openMatch) return { task: openMatch.item };
  if (openMatch.reason === 'many') {
    return { error: `有好几件没完成的任务都对得上「${title}」，请说得更具体（比如带上时间）。` };
  }
  const closed = tasks.filter((task) => task.status !== 'open');
  const closedMatch = matchByTitle(closed, (task) => task.title, title);
  if ('item' in closedMatch) return { task: closedMatch.item };
  return { error: `没找到叫「${title}」的任务。` };
}

function whenLabel(value: string, allDay: boolean): string {
  if (allDay) return `${value.slice(5, 7)}/${value.slice(8, 10)} 全天`;
  return formatDateTime(value);
}

function normalizeCompleteTask(
  args: Record<string, unknown>,
  context: ActionContext | undefined,
): ToolCallNormalize {
  const found = findTask(context, args);
  if ('error' in found) return { ok: false, kind: 'complete_task', error: found.error };
  const task = found.task;
  if (task.status !== 'open') {
    return { ok: false, kind: 'complete_task', error: `「${task.title}」${taskStatusLabel(task.status)}了。` };
  }
  return {
    ok: true,
    draft: {
      kind: 'complete_task',
      preview: `完成任务「${task.title}」${
        task.dueAt ? `（原定 ${formatDateTime(task.dueAt)}）` : '（没定时间）'
      }`,
      payload: { taskId: task.id, title: task.title, dueAt: task.dueAt },
    },
  };
}

function normalizeRescheduleTask(
  args: Record<string, unknown>,
  context: ActionContext | undefined,
): ToolCallNormalize {
  const found = findTask(context, args);
  if ('error' in found) return { ok: false, kind: 'reschedule_task', error: found.error };
  const task = found.task;
  if (task.status !== 'open') {
    return { ok: false, kind: 'reschedule_task', error: `「${task.title}」${taskStatusLabel(task.status)}了，不能再改期。` };
  }
  if (!String(args.dueAt ?? '').trim()) {
    return { ok: false, kind: 'reschedule_task', error: '改期需要一个新时间。' };
  }
  const when = normalizeWhen(args.dueAt);
  if (!when) return { ok: false, kind: 'reschedule_task', error: '新的到期时间无法识别。' };
  // 只有日期时按当天 09:00 处理，和 create_task 一致。
  const dueAt = when.dateOnly ? new Date(`${when.iso}T09:00:00`).toISOString() : when.iso;
  if (dueAt === task.dueAt) {
    return { ok: false, kind: 'reschedule_task', error: '新时间和原来一样，没有需要改的。' };
  }
  return {
    ok: true,
    draft: {
      kind: 'reschedule_task',
      preview: `改期「${task.title}」：${
        task.dueAt ? formatDateTime(task.dueAt) : '没定时间'
      } → ${formatDateTime(dueAt)}`,
      payload: { taskId: task.id, title: task.title, fromDueAt: task.dueAt, toDueAt: dueAt },
    },
  };
}

function findCalendarEvent(
  context: ActionContext | undefined,
  args: Record<string, unknown>,
): { event: CalendarEvent } | { error: string } {
  const events = (context?.events ?? []).filter(
    (event) => event.status !== 'cancelled' && event.source !== 'cycle',
  );
  const id = text(args.eventId, 64);
  if (id) {
    const byId = events.find((event) => event.masterId === id || event.id === id);
    return byId ? { event: byId } : { error: '找不到这个日程，可能在提议前已经被删掉了。' };
  }
  const title = text(args.title, 120);
  if (!title) return { error: '需要指定是哪个日程（传 eventId 或现有标题）。' };
  const match = matchByTitle(events, (event) => event.title, title);
  if ('item' in match) return { event: match.item };
  return {
    error:
      match.reason === 'many'
        ? `有好几个日程都对得上「${title}」，请说得更具体（比如带上日期/时间）。`
        : `没找到叫「${title}」的日程。`,
  };
}

function normalizeCalendarUpdate(
  args: Record<string, unknown>,
  context: ActionContext | undefined,
): ToolCallNormalize {
  const found = findCalendarEvent(context, args);
  if ('error' in found) return { ok: false, kind: 'update_calendar_event', error: found.error };
  const event = found.event;
  if (event.recurrence !== 'none') {
    return {
      ok: false,
      kind: 'update_calendar_event',
      error: `「${event.title}」是重复日程；第一版工具只改单次日程，请到日历里改（可选仅此次/此后所有/全部）。`,
    };
  }

  let startAt = event.startAt;
  let endAt = event.endAt;
  let startChanged = false;
  let endChanged = false;
  let notesChanged = false;
  let newTitle: string | undefined;

  if (args.startAt !== undefined && String(args.startAt).trim()) {
    const when = normalizeWhen(args.startAt);
    if (!when) return { ok: false, kind: 'update_calendar_event', error: '新的开始时间无法识别。' };
    if (event.allDay) {
      startAt = when.iso.slice(0, 10);
    } else if (when.dateOnly) {
      return {
        ok: false,
        kind: 'update_calendar_event',
        error: '这是定时日程，新的开始时间要带具体时间（几点）。',
      };
    } else {
      startAt = when.iso;
    }
    startChanged = true;
  }

  if (args.endAt !== undefined && String(args.endAt).trim()) {
    const when = normalizeWhen(args.endAt);
    if (!when) return { ok: false, kind: 'update_calendar_event', error: '新的结束时间无法识别。' };
    if (event.allDay) {
      endAt = when.iso.slice(0, 10);
    } else if (when.dateOnly) {
      return {
        ok: false,
        kind: 'update_calendar_event',
        error: '这是定时日程，新的结束时间要带具体时间（几点）。',
      };
    } else {
      endAt = when.iso;
    }
    endChanged = true;
  } else if (startChanged) {
    // 只改开始时间时保持原时长，避免日程被悄悄压成零长度。
    if (event.allDay) {
      const span = Math.max(1, dateGap(event.startAt.slice(0, 10), event.endAt.slice(0, 10)));
      endAt = addDateDays(startAt.slice(0, 10), span);
    } else {
      const durationMs = Math.max(60000, Date.parse(event.endAt) - Date.parse(event.startAt));
      endAt = new Date(Date.parse(startAt) + durationMs).toISOString();
    }
    endChanged = true;
  }

  if (args.notes !== undefined) {
    notesChanged = true;
  }

  // 传了和原来相同的值不算“改动”。
  if (startChanged && startAt === event.startAt) startChanged = false;
  if (endChanged && endAt === event.endAt) endChanged = false;

  if (args.newTitle !== undefined && String(args.newTitle).trim()) {
    newTitle = text(args.newTitle, 120);
    if (!newTitle) {
      return { ok: false, kind: 'update_calendar_event', error: '新标题不能为空。' };
    }
    // 改成同名等于没改，避免出现一张空的确认卡。
    if (newTitle === event.title) newTitle = undefined;
  }

  if (!startChanged && !endChanged && !notesChanged && newTitle === undefined) {
    return {
      ok: false,
      kind: 'update_calendar_event',
      error: '没有要改的内容（标题/开始/结束/备注至少要改一项）。',
    };
  }

  if (event.allDay) {
    if (dateGap(startAt.slice(0, 10), endAt.slice(0, 10)) < 1) {
      return { ok: false, kind: 'update_calendar_event', error: '全天日程的结束日期要晚于开始日期。' };
    }
  } else if (Date.parse(endAt) <= Date.parse(startAt)) {
    return { ok: false, kind: 'update_calendar_event', error: '结束时间要晚于开始时间。' };
  }

  const changes: string[] = [];
  if (newTitle !== undefined && newTitle !== event.title) {
    changes.push(`标题「${event.title}」→「${newTitle}」`);
  }
  if (startChanged) {
    changes.push(`${whenLabel(event.startAt, event.allDay)} → ${whenLabel(startAt, event.allDay)}`);
  } else if (endChanged) {
    changes.push(`结束 ${whenLabel(event.endAt, event.allDay)} → ${whenLabel(endAt, event.allDay)}`);
  }
  if (notesChanged) changes.push('备注已更新');

  const payload: Record<string, unknown> = {
    eventId: event.masterId,
    title: event.title,
    oldStartAt: event.startAt,
    oldEndAt: event.endAt,
    startAt,
    endAt,
    allDay: event.allDay,
  };
  if (newTitle !== undefined) payload.newTitle = newTitle;
  if (notesChanged) payload.notes = text(args.notes, 2000);

  return {
    ok: true,
    draft: {
      kind: 'update_calendar_event',
      preview: `修改日程「${event.title}」：${changes.join('；')}`,
      payload,
    },
  };
}

function normalizeDeleteTask(
  args: Record<string, unknown>,
  context: ActionContext | undefined,
): ToolCallNormalize {
  const found = findTask(context, args);
  if ('error' in found) return { ok: false, kind: 'delete_task', error: found.error };
  const task = found.task;
  return {
    ok: true,
    draft: {
      kind: 'delete_task',
      preview: `删除任务「${task.title}」${
        task.dueAt ? `（原定 ${formatDateTime(task.dueAt)}）` : '（没定时间）'
      }`,
      payload: { taskId: task.id, title: task.title, dueAt: task.dueAt },
    },
  };
}

function normalizeDeleteCalendarEvent(
  args: Record<string, unknown>,
  context: ActionContext | undefined,
): ToolCallNormalize {
  const found = findCalendarEvent(context, args);
  if ('error' in found) return { ok: false, kind: 'delete_calendar_event', error: found.error };
  const event = found.event;
  if (event.recurrence !== 'none') {
    return {
      ok: false,
      kind: 'delete_calendar_event',
      error: `「${event.title}」是重复日程；第一版只删除单次日程，请到日历里删（可选仅此次/此后所有/全部）。`,
    };
  }
  return {
    ok: true,
    draft: {
      kind: 'delete_calendar_event',
      preview: `删除日程「${event.title}」：${whenLabel(event.occurrenceStart, event.allDay)}`,
      payload: {
        eventId: event.masterId,
        title: event.title,
        startAt: event.startAt,
        allDay: event.allDay,
      },
    },
  };
}

const TOOL_KINDS: ActionKind[] = [
  'create_task',
  'complete_task',
  'reschedule_task',
  'delete_task',
  'create_calendar_event',
  'update_calendar_event',
  'delete_calendar_event',
  'save_memory',
];

function unknownTool(name: string): ToolCallNormalize {
  return { ok: false, kind: 'unknown', error: `模型调用了未知工具：${name}` };
}

function normalizeTask(args: Record<string, unknown>): ToolCallNormalize {
  const title = text(args.title, 120);
  if (!title) return { ok: false, kind: 'create_task', error: '任务缺少标题。' };
  let dueAt: string | null = null;
  if (args.dueAt !== undefined && args.dueAt !== null && String(args.dueAt).trim()) {
    const when = normalizeWhen(args.dueAt);
    if (!when) return { ok: false, kind: 'create_task', error: '任务时间无法识别。' };
    // 只有日期时按当天 09:00 处理，避免落到 UTC 零点。
    dueAt = when.dateOnly
      ? new Date(`${when.iso}T09:00:00`).toISOString()
      : when.iso;
  }
  const payload: TaskCreateInput = {
    title,
    notes: text(args.notes, 1000),
    dueAt,
    durationMin: clampInt(args.durationMin, 0, 1440, 0),
    priority: clampInt(args.priority, 0, 3, 0) as TaskCreateInput['priority'],
    remind: true,
  };
  return {
    ok: true,
    draft: {
      kind: 'create_task',
      preview: `创建任务「${title}」${dueAt ? `，到期 ${formatDateTime(dueAt)}` : '（没定时间）'}`,
      payload: payload as unknown as Record<string, unknown>,
    },
  };
}

function normalizeCalendar(args: Record<string, unknown>): ToolCallNormalize {
  const title = text(args.title, 120);
  if (!title) return { ok: false, kind: 'create_calendar_event', error: '日程缺少标题。' };
  const start = normalizeWhen(args.startAt);
  if (!start) return { ok: false, kind: 'create_calendar_event', error: '日程开始时间无效。' };
  const allDay = Boolean(args.allDay) || start.dateOnly;
  const category = CALENDAR_CATEGORIES.includes(String(args.category ?? ''))
    ? String(args.category)
    : 'personal';
  let startAt = start.iso;
  let endAt: string | undefined;
  if (allDay) {
    // 全天事件用日期字符串；结束日按半开区间 +1 天由 CalendarStore 兜底。
    startAt = start.iso.slice(0, 10);
    if (args.endAt) {
      const end = normalizeWhen(args.endAt);
      if (!end) return { ok: false, kind: 'create_calendar_event', error: '日程结束时间无效。' };
      endAt = end.iso.slice(0, 10);
    }
  } else {
    if (args.endAt) {
      const end = normalizeWhen(args.endAt);
      if (!end || end.dateOnly) {
        return { ok: false, kind: 'create_calendar_event', error: '日程结束时间需要带具体时间。' };
      }
      endAt = end.iso;
    }
  }
  const payload: CalendarEventInput = {
    title,
    notes: text(args.notes, 2000),
    startAt,
    endAt: endAt ?? startAt,
    allDay,
    category,
    remindStart: true,
    remindBefore: 10,
  };
  return {
    ok: true,
    draft: {
      kind: 'create_calendar_event',
      preview: `创建日程「${title}」，${allDay ? `${startAt} 全天` : formatDateTime(startAt)}`,
      payload: payload as unknown as Record<string, unknown>,
    },
  };
}

function normalizeMemory(args: Record<string, unknown>, settings: LabSettings): ToolCallNormalize {
  if (!settings.memoryEnabled) {
    return { ok: false, kind: 'save_memory', error: '记忆已关闭，不能保存记忆。' };
  }
  const content = text(args.text, 500);
  if (content.length < 2) return { ok: false, kind: 'save_memory', error: '记忆内容太短。' };
  const sexual = looksSexual(content);
  if (sexual && !settings.r18Enabled) {
    return { ok: false, kind: 'save_memory', error: 'R18 未开启，不能保存这类记忆。' };
  }
  const kind = MEMORY_KINDS.includes(String(args.kind ?? ''))
    ? String(args.kind)
    : 'fact';
  const tags = Array.isArray(args.tags)
    ? [...new Set(args.tags.map((tag) => text(tag, 20)).filter(Boolean))].slice(0, 6)
    : [];
  const sensitivity = sexual || looksIntimate(content) ? 'sensitive' : 'normal';
  return {
    ok: true,
    draft: {
      kind: 'save_memory',
      preview: `记住：${content.slice(0, 80)}${content.length > 80 ? '…' : ''}`,
      payload: {
        text: content,
        kind,
        tags,
        sensitivity,
        r18: sexual && settings.r18Enabled,
      },
    },
  };
}

/** 把模型返回的 tool call 参数规范化；不合法就拒绝，不会写入任何数据。 */
export function normalizeToolCall(
  name: string,
  argumentsJson: string,
  settings: LabSettings,
  context?: ActionContext,
): ToolCallNormalize {
  let parsed: unknown;
  try {
    parsed = JSON.parse(argumentsJson || '{}');
  } catch {
    const kind: ActionKind = TOOL_KINDS.includes(name as ActionKind)
      ? (name as ActionKind)
      : 'unknown';
    return { ok: false, kind, error: '工具参数不是合法 JSON。' };
  }
  const args = asRecord(parsed);
  if (name === 'create_task') return normalizeTask(args);
  if (name === 'complete_task') return normalizeCompleteTask(args, context);
  if (name === 'reschedule_task') return normalizeRescheduleTask(args, context);
  if (name === 'delete_task') return normalizeDeleteTask(args, context);
  if (name === 'create_calendar_event') return normalizeCalendar(args);
  if (name === 'update_calendar_event') return normalizeCalendarUpdate(args, context);
  if (name === 'delete_calendar_event') return normalizeDeleteCalendarEvent(args, context);
  if (name === 'save_memory') return normalizeMemory(args, settings);
  return unknownTool(name);
}

/** 给 DeepSeek 的工具定义；记忆关闭时不提供 save_memory。 */
export function chatToolDefinitions(settings: LabSettings): unknown[] {
  const tools: unknown[] = [
    {
      type: 'function',
      function: {
        name: 'create_task',
        description:
          '在日程里新建一个待办任务。只在用户明确要求或同意时调用；调用后用户还需要在聊天里点确认，不会立即创建。如果已有同名任务，只是想改时间或标记完成，用 reschedule_task / complete_task，不要重复新建。',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', description: '任务标题，简短具体' },
            dueAt: {
              type: 'string',
              description: 'ISO 8601 时间（带时区或本地时间）；只有日期也可以。没有明确时间就省略',
            },
            durationMin: { type: 'integer', minimum: 0, maximum: 1440 },
            priority: { type: 'integer', minimum: 0, maximum: 3, description: '0 普通，3 最高' },
            notes: { type: 'string' },
          },
          required: ['title'],
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'complete_task',
        description:
          '把一件还没完成的任务标记为完成。只在用户明确说做完了/帮他勾掉时调用；调用后需要用户确认，不会立即完成。任务用标题定位；找不到或重名会返回失败卡。',
        parameters: {
          type: 'object',
          properties: {
            taskId: { type: 'string', description: '任务 id；已知才传，通常用 title 就行' },
            title: {
              type: 'string',
              description: '任务标题，可以用用户说的简称（如“周报”）；会有唯一匹配才执行',
            },
          },
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'reschedule_task',
        description:
          '修改一件已有待办任务的到期时间。只在用户要求“挪到/改到/推迟到某个时间”时调用；只改到期时间，不动标题和备注；调用后需要用户确认。不要用 create_task 另建一条。',
        parameters: {
          type: 'object',
          properties: {
            taskId: { type: 'string', description: '任务 id；已知才传，通常用 title 就行' },
            title: { type: 'string', description: '现有任务标题，可用简称；会有唯一匹配才执行' },
            dueAt: {
              type: 'string',
              description: '新的到期时间（ISO 8601 或 YYYY-MM-DD）；必须能从用户的话里确定',
            },
          },
          required: ['dueAt'],
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'delete_task',
        description:
          '删除一件已有待办任务。只在用户明确要求删除/删掉这条时调用；删除不可撤销，用户还要在确认卡上再点一次“确定删除”才会真的删。不要为了“整理”而主动提议删除。',
        parameters: {
          type: 'object',
          properties: {
            taskId: { type: 'string', description: '任务 id；已知才传，通常用 title 就行' },
            title: { type: 'string', description: '现有任务标题，可用简称；会有唯一匹配才执行' },
          },
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'create_calendar_event',
        description:
          '在日历里新建一个日程/事件。只在用户明确要求或同意时调用；调用后需要用户确认，不会立即创建。要改已有日程用 update_calendar_event。',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            startAt: { type: 'string', description: 'ISO 8601 时间；全天事件用 YYYY-MM-DD' },
            endAt: { type: 'string', description: '可选；全天用 YYYY-MM-DD，定时事件用 ISO' },
            allDay: { type: 'boolean' },
            category: {
              type: 'string',
              enum: CALENDAR_CATEGORIES,
            },
            notes: { type: 'string' },
          },
          required: ['title', 'startAt'],
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'update_calendar_event',
        description:
          '修改一个已有的单次日程：改标题、开始/结束时间或备注。只在用户要求改已有日程时调用；调用后需要用户确认。重复日程第一版不支持（会返回失败卡，让用户到日历里改）。',
        parameters: {
          type: 'object',
          properties: {
            eventId: { type: 'string', description: '日程 id；已知才传，通常用 title 定位' },
            title: { type: 'string', description: '要改的那个日程的现有标题（用于定位）' },
            newTitle: { type: 'string', description: '改后的标题；不改就不传' },
            startAt: { type: 'string', description: '新的开始时间；全天日程用 YYYY-MM-DD，定时日程要带时间' },
            endAt: { type: 'string', description: '可选；不传就保持原时长' },
            notes: { type: 'string', description: '新的备注；不改就不传' },
          },
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'delete_calendar_event',
        description:
          '删除一个已有的单次日程。只在用户明确要求删除这条日程时调用；删除不可撤销，用户还要在确认卡上再点一次“确定删除”才会真的删。重复日程第一版不支持（会返回失败卡，让用户到日历里删）。',
        parameters: {
          type: 'object',
          properties: {
            eventId: { type: 'string', description: '日程 id；已知才传，通常用 title 定位' },
            title: { type: 'string', description: '要删的那个日程的现有标题（用于定位）' },
          },
          additionalProperties: false,
        },
      },
    },
  ];
  if (settings.memoryEnabled) {
    tools.push({
      type: 'function',
      function: {
        name: 'save_memory',
        description:
          '保存一条关于用户的长期记忆。只在用户明确说“记住……”或同意保存时调用；调用后需要用户确认。不要保存一次性闲聊。',
        parameters: {
          type: 'object',
          properties: {
            text: { type: 'string', description: '一句完整、可独立理解的话' },
            kind: { type: 'string', enum: MEMORY_KINDS },
            tags: { type: 'array', items: { type: 'string' } },
          },
          required: ['text'],
          additionalProperties: false,
        },
      },
    });
  }
  return tools;
}

/** 行动账本注入提示词的一行；记忆不回声正文，避免敏感内容反复进上下文。 */
export function actionLedgerLine(action: {
  kind: ActionKind;
  preview: string;
  createdAt: string;
  payload: Record<string, unknown>;
}): string {
  const date = action.createdAt.slice(0, 16).replace('T', ' ');
  if (action.kind === 'save_memory') return `${date} 保存了一条记忆（已确认）`;
  return `${date} ${action.preview}（已确认）`;
}
