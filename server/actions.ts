import type { ActionKind, CalendarEventInput, LabSettings, TaskCreateInput } from '../src/shared/types.ts';
import { looksIntimate, looksSexual } from './memory.ts';

export interface ActionDraft {
  kind: ActionKind;
  preview: string;
  payload: Record<string, unknown>;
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
): ToolCallNormalize {
  let parsed: unknown;
  try {
    parsed = JSON.parse(argumentsJson || '{}');
  } catch {
    const kind: ActionKind =
      name === 'create_task' || name === 'create_calendar_event' || name === 'save_memory'
        ? name
        : 'unknown';
    return { ok: false, kind, error: '工具参数不是合法 JSON。' };
  }
  const args = asRecord(parsed);
  if (name === 'create_task') return normalizeTask(args);
  if (name === 'create_calendar_event') return normalizeCalendar(args);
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
          '在日程里新建一个待办任务。只在用户明确要求或同意时调用；调用后用户还需要在聊天里点确认，不会立即创建。',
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
        name: 'create_calendar_event',
        description:
          '在日历里新建一个日程/事件。只在用户明确要求或同意时调用；调用后需要用户确认，不会立即创建。',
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
