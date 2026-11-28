import type http from 'node:http';
import type { FocusFinishInput, FocusStartInput } from '../../src/shared/types.ts';
import { normalizeFocusTaskTitle, type FocusStore } from '../focus-store.ts';
import { json } from '../http.ts';
import type { ScheduleStore } from '../schedule-store.ts';

export interface FocusRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  focusStore: FocusStore;
  scheduleStore: ScheduleStore;
}

/** 专注：状态、开始/暂停/继续/结束。 */
export async function handleFocusRoute(
  ctx: FocusRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (!p.startsWith('/api/focus')) return false;

  if (method === 'GET' && p === '/api/focus') {
    json(res, 200, ctx.focusStore.state());
    return true;
  }
  if (method === 'POST' && p === '/api/focus/start') {
    const input = (await ctx.readBody(req)) as FocusStartInput;
    try {
      const task = input.taskId ? ctx.scheduleStore.get(String(input.taskId)) : null;
      if (input.taskId && (!task || task.status !== 'open')) {
        json(res, 400, { error: '绑定的任务不存在或已经完成。' });
        return true;
      }
      // 有日程任务时以任务标题快照为准；没有时允许用内置常用任务标签绑定。
      const taskTitle = task ? task.title : normalizeFocusTaskTitle(input.taskTitle);
      json(res, 200, ctx.focusStore.start(input, taskTitle));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/focus/pause') {
    try {
      json(res, 200, ctx.focusStore.pause());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/focus/resume') {
    try {
      json(res, 200, ctx.focusStore.resume());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/focus/skip') {
    try {
      json(res, 200, ctx.focusStore.skip());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/focus/finish') {
    const input = (await ctx.readBody(req)) as FocusFinishInput;
    try {
      json(res, 200, ctx.focusStore.finish(input));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  return false;
}
