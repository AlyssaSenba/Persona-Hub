import type http from 'node:http';
import type {
  PlanDraft,
  PlanDraftStage,
  PlanGenerateInput,
  PlanGoalInput,
  PlanGoalStatus,
  PlanItem,
  PlanStageDraft,
  PlanStageInput,
  PlanStageStatus,
  PlanStageUpdateInput,
  PlanToday,
} from '../../src/shared/types.ts';
import { json } from '../http.ts';
import type { PlanStore } from '../plan-store.ts';

export interface PlanRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  planStore: PlanStore;
  snapshot: () => PlanToday;
  generate: (input: PlanGenerateInput) => Promise<PlanDraft>;
  generateStages: (goalId: string) => Promise<PlanStageDraft>;
  scheduleItem: (id: string) => void;
  history: (from: string, to: string) => PlanItem[];
}

/** 每日计划：今天、生成草稿、确认、完成/跳过、长期目标。 */
export async function handlePlanRoute(
  ctx: PlanRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (!p.startsWith('/api/plan')) return false;

  if (method === 'GET' && p === '/api/plan/today') {
    json(res, 200, ctx.snapshot());
    return true;
  }
  if (method === 'GET' && p === '/api/plan/history') {
    try {
      json(res, 200, ctx.history(url.searchParams.get('from') ?? '', url.searchParams.get('to') ?? ''));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/plan/generate') {
    const input = (await ctx.readBody(req)) as PlanGenerateInput;
    try {
      json(res, 200, await ctx.generate(input ?? {}));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/plan/confirm') {
    const input = (await ctx.readBody(req)) as PlanDraft;
    try {
      ctx.planStore.savePlan(input);
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/plan/item/complete') {
    const input = (await ctx.readBody(req)) as { id?: unknown };
    try {
      ctx.planStore.completeItem(String(input.id ?? ''), 'manual');
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/plan/item/schedule') {
    const input = (await ctx.readBody(req)) as { id?: unknown };
    try {
      ctx.scheduleItem(String(input.id ?? ''));
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/plan/item/skip') {
    const input = (await ctx.readBody(req)) as { id?: unknown };
    try {
      ctx.planStore.skipItem(String(input.id ?? ''));
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/plan/goal/create') {
    const input = (await ctx.readBody(req)) as PlanGoalInput;
    try {
      ctx.planStore.addGoal(input, 'manual');
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/plan/goal/status') {
    const input = (await ctx.readBody(req)) as { id?: unknown; status?: unknown };
    try {
      ctx.planStore.setGoalStatus(String(input.id ?? ''), String(input.status ?? '') as PlanGoalStatus);
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/plan/stage/create') {
    const input = (await ctx.readBody(req)) as PlanStageInput;
    try {
      ctx.planStore.addStage(input);
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/plan/stage/update') {
    const input = (await ctx.readBody(req)) as PlanStageUpdateInput;
    try {
      ctx.planStore.updateStage(input);
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/plan/stage/delete') {
    const input = (await ctx.readBody(req)) as { id?: unknown };
    try {
      ctx.planStore.deleteStage(String(input.id ?? ''));
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/plan/stage/status') {
    const input = (await ctx.readBody(req)) as { id?: unknown; status?: unknown };
    try {
      ctx.planStore.setStageStatus(String(input.id ?? ''), String(input.status ?? '') as PlanStageStatus);
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/plan/goal/stages/generate') {
    const input = (await ctx.readBody(req)) as { goalId?: unknown };
    try {
      json(res, 200, await ctx.generateStages(String(input.goalId ?? '')));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/plan/goal/stages/confirm') {
    const input = (await ctx.readBody(req)) as { goalId?: unknown; stages?: PlanDraftStage[] };
    try {
      ctx.planStore.addStages(String(input.goalId ?? ''), input.stages);
      json(res, 200, ctx.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  return false;
}
