import type http from 'node:http';
import type {
  CalendarCategory,
  CalendarEventDeleteInput,
  CalendarEventInput,
  CalendarEventUpdateInput,
  CyclePeriod,
  LabSettings,
} from '../../src/shared/types.ts';
import type { CalendarStore } from '../calendar-store.ts';
import { cycleCalendarEvents } from '../cycle.ts';
import { json } from '../http.ts';

export interface CalendarRouteContext {
  calendarStore: CalendarStore;
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  loadSettings: () => LabSettings;
  periods: () => CyclePeriod[];
}

/** 日历路由：列表（含经期虚拟事件）、新建、修改、删除、分类颜色。 */
export async function handleCalendarRoute(
  ctx: CalendarRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (!p.startsWith('/api/calendar')) return false;

  if (method === 'GET' && p === '/api/calendar') {
    const now = Date.now();
    const start = url.searchParams.get('start') ?? new Date(now - 45 * 86400000).toISOString();
    const end = url.searchParams.get('end') ?? new Date(now + 45 * 86400000).toISOString();
    const snapshot = ctx.calendarStore.list(start, end);
    // 经期是虚拟日程：按历次历史记录 + 中位数预测生成，不写 calendar_events。
    snapshot.events.push(
      ...cycleCalendarEvents(ctx.loadSettings(), ctx.periods(), start, end),
    );
    snapshot.events.sort((a, b) => a.occurrenceStart.localeCompare(b.occurrenceStart));
    json(res, 200, snapshot);
    return true;
  }

  if (method === 'POST' && p === '/api/calendar/create') {
    const input = (await ctx.readBody(req)) as CalendarEventInput;
    try {
      json(res, 200, ctx.calendarStore.create(input));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }

  if (method === 'POST' && p === '/api/calendar/update') {
    const input = (await ctx.readBody(req)) as CalendarEventUpdateInput;
    try {
      json(res, 200, ctx.calendarStore.update(input));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }

  if (method === 'POST' && p === '/api/calendar/delete') {
    const input = (await ctx.readBody(req)) as CalendarEventDeleteInput;
    const id = String(input.id ?? '');
    if (!id) {
      json(res, 400, { error: '缺少日程 id。' });
      return true;
    }
    try {
      ctx.calendarStore.remove({
        id,
        scope: input.scope,
        occurrenceStart: input.occurrenceStart,
      });
      json(res, 200, { ok: true });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }

  if (method === 'POST' && p === '/api/calendar/categories') {
    const input = (await ctx.readBody(req)) as { categories?: CalendarCategory[] };
    json(
      res,
      200,
      ctx.calendarStore.saveCategories(Array.isArray(input.categories) ? input.categories : []),
    );
    return true;
  }

  return false;
}
