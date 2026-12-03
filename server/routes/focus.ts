import type http from 'node:http';
import type { FocusFinishInput, FocusStartInput } from '../../src/shared/types.ts';
import { normalizeFocusTaskTitle, type FocusStore } from '../focus-store.ts';
import { json } from '../http.ts';
import type { PlanStore } from '../plan-store.ts';
import type { ScheduleStore } from '../schedule-store.ts';

export interface FocusRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  focusStore: FocusStore;
  scheduleStore: ScheduleStore;
  planStore: PlanStore;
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
      const planItem = input.planItemId ? ctx.planStore.getItem(String(input.planItemId)) : null;
      if (input.planItemId) {
        if (!planItem) throw new Error('要归属的今日待办不存在。');
        if (planItem.status !== 'open') throw new Error('这条待办已经完成或跳过了。');
        if (planItem.conditionType !== 'focus_minutes' && planItem.conditionType !== 'manual') {
          throw new Error('外语类的待办请在「外语」房间做，不能绑专注。');
        }
        // 计划项已经放进日程时，顺手把这段专注也绑到那条任务上（结束会问要不要完成）。
        if (!input.taskId && planItem.taskId) input.taskId = planItem.taskId;
      }
      const task = input.taskId ? ctx.scheduleStore.get(String(input.taskId)) : null;
      if (input.taskId && (!task || task.status !== 'open')) {
        json(res, 400, { error: '绑定的任务不存在或已经完成。' });
        return true;
      }
      // 有日程任务时以任务标题快照为准；没有时允许用内置常用任务标签绑定。
      const taskTitle = task
        ? task.title
        : planItem
          ? planItem.title
          : normalizeFocusTaskTitle(input.taskTitle);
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
