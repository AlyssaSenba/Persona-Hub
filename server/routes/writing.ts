import type http from 'node:http';
import type {
  LabSettings,
  WritingAiInput,
  WritingAiResult,
  WritingBeatCreateInput,
  WritingBeatUpdateInput,
  WritingChapterCreateInput,
  WritingChapterUpdateInput,
  WritingCodexEntryCreateInput,
  WritingCodexEntryUpdateInput,
  WritingCodexLinkInput,
  WritingCodexRelationCreateInput,
  WritingCodexRelationUpdateInput,
  WritingExportInput,
  WritingIdInput,
  WritingPartCreateInput,
  WritingPartUpdateInput,
  WritingPlotEventCreateInput,
  WritingPlotEventUpdateInput,
  WritingPlotlineCreateInput,
  WritingPlotlineUpdateInput,
  WritingReadingCreateInput,
  WritingReadingUpdateInput,
  WritingNoteCreateInput,
  WritingNoteUpdateInput,
  WritingProjectArchiveInput,
  WritingProjectCreateInput,
  WritingProjectUpdateInput,
  WritingReorderInput,
  WritingSceneCreateInput,
  WritingSceneSaveInput,
  WritingSceneUpdateInput,
} from '../../src/shared/types.ts';
import { json } from '../http.ts';
import { sse } from '../chat-stream.ts';
import { buildWritingAiMessages } from '../writing-ai.ts';
import type { WritingStore } from '../writing-store.ts';

export interface WritingRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  writingStore: WritingStore;
  complete: (
    key: string,
    messages: Array<{ role: string; content: string }>,
    options: { maxTokens?: number; temperature?: number; usageKind?: string },
  ) => Promise<string>;
  streamComplete: (
    key: string,
    messages: Array<{ role: string; content: string }>,
    options: { maxTokens?: number; temperature?: number; usageKind?: string },
    onChunk: (text: string) => void,
  ) => Promise<string>;
  loadSettings: () => LabSettings;
  resolveApiKey: () => { key: string | null };
  budgetBlocked: () => boolean;
  budgetError: () => Error;
}

function error(res: http.ServerResponse, reason: unknown, status = 400): true {
  json(res, status, { error: reason instanceof Error ? reason.message : String(reason) });
  return true;
}

function idOf(input: unknown): string {
  const id = String((input as { id?: unknown } | null)?.id ?? '').trim();
  if (!id) throw new Error('缺少 id。');
  return id;
}

/** 写作：书架、作品、卷/章/场景/节拍、排序、导出。所有操作按 project_id 隔离。 */
export async function handleWritingRoute(
  ctx: WritingRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (p !== '/api/writing' && !p.startsWith('/api/writing/')) return false;

  try {
    if (method === 'GET' && p === '/api/writing') {
      json(res, 200, ctx.writingStore.snapshot());
      return true;
    }
    if (method === 'GET' && p === '/api/writing/project') {
      const id = url.searchParams.get('id')?.trim() ?? '';
      if (!id) return error(res, '缺少作品 id。');
      json(res, 200, ctx.writingStore.getProject(id));
      return true;
    }

    const body = method === 'POST' ? await ctx.readBody(req) : null;

    if (method === 'POST' && p === '/api/writing/project/create') {
      json(res, 200, ctx.writingStore.createProject(body as WritingProjectCreateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/project/update') {
      json(res, 200, ctx.writingStore.updateProject(body as WritingProjectUpdateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/project/archive') {
      const input = body as WritingProjectArchiveInput;
      json(res, 200, ctx.writingStore.archiveProject(idOf(input), Boolean(input.archived)));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/project/delete') {
      json(res, 200, ctx.writingStore.deleteProject(idOf(body)));
      return true;
    }

    if (method === 'POST' && p === '/api/writing/part/create') {
      json(res, 200, ctx.writingStore.createPart(body as WritingPartCreateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/part/update') {
      json(res, 200, ctx.writingStore.updatePart(body as WritingPartUpdateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/part/delete') {
      json(res, 200, ctx.writingStore.deletePart(idOf(body)));
      return true;
    }

    if (method === 'POST' && p === '/api/writing/chapter/create') {
      json(res, 200, ctx.writingStore.createChapter(body as WritingChapterCreateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/chapter/update') {
      json(res, 200, ctx.writingStore.updateChapter(body as WritingChapterUpdateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/chapter/delete') {
      json(res, 200, ctx.writingStore.deleteChapter(idOf(body)));
      return true;
    }

    if (method === 'POST' && p === '/api/writing/scene/create') {
      json(res, 200, ctx.writingStore.createScene(body as WritingSceneCreateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/scene/update') {
      json(res, 200, ctx.writingStore.updateScene(body as WritingSceneUpdateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/scene/save') {
      json(res, 200, ctx.writingStore.saveScene(body as WritingSceneSaveInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/scene/delete') {
      json(res, 200, ctx.writingStore.deleteScene(idOf(body)));
      return true;
    }

    if (method === 'POST' && p === '/api/writing/beat/create') {
      json(res, 200, ctx.writingStore.createBeat(body as WritingBeatCreateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/beat/update') {
      json(res, 200, ctx.writingStore.updateBeat(body as WritingBeatUpdateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/beat/delete') {
      json(res, 200, ctx.writingStore.deleteBeat(idOf(body)));
      return true;
    }

    if (method === 'POST' && p === '/api/writing/reorder') {
      json(res, 200, ctx.writingStore.reorder(body as WritingReorderInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/export') {
      json(res, 200, ctx.writingStore.exportProject(body as WritingExportInput));
      return true;
    }
    if (method === 'GET' && p === '/api/writing/stats') {
      const projectId = url.searchParams.get('projectId')?.trim() ?? '';
      if (!projectId) return error(res, '缺少作品 id。');
      json(res, 200, ctx.writingStore.stats(projectId));
      return true;
    }
    if (method === 'GET' && p === '/api/writing/readings') {
      const projectId = url.searchParams.get('projectId')?.trim() ?? '';
      if (!projectId) return error(res, '缺少作品 id。');
      json(res, 200, ctx.writingStore.readingSnapshot(projectId));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/reading/create') {
      json(res, 200, ctx.writingStore.createReading(body as WritingReadingCreateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/reading/update') {
      json(res, 200, ctx.writingStore.updateReading(body as WritingReadingUpdateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/reading/delete') {
      json(res, 200, ctx.writingStore.deleteReading(idOf(body)));
      return true;
    }
    if (method === 'GET' && p === '/api/writing/notes') {
      const projectId = url.searchParams.get('projectId')?.trim() ?? '';
      if (!projectId) return error(res, '缺少作品 id。');
      json(res, 200, ctx.writingStore.notesSnapshot(projectId));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/note/create') {
      json(res, 200, ctx.writingStore.createNote(body as WritingNoteCreateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/note/update') {
      json(res, 200, ctx.writingStore.updateNote(body as WritingNoteUpdateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/note/delete') {
      json(res, 200, ctx.writingStore.deleteNote(idOf(body)));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/ai') {
      const input = body as WritingAiInput;
      if (!input?.projectId || !input?.sceneId) return error(res, '缺少作品或场景 id。');
      if (input.mode !== 'review' && input.mode !== 'brainstorm') return error(res, '未知的 AI 模式。');
      const settings = ctx.loadSettings();
      const key = ctx.resolveApiKey().key;
      if (!key || settings.demoMode) {
        return error(res, '写作侧栏需要先配置 API Key，并关闭演示模式。');
      }
      if (ctx.budgetBlocked()) return error(res, ctx.budgetError().message);
      const detail = ctx.writingStore.getProject(input.projectId);
      const codex = ctx.writingStore.codexSnapshot(input.projectId);
      const messages = buildWritingAiMessages(detail, codex, {
        ...input,
        prompt: String(input.prompt ?? '').slice(0, 2000),
      });
      const text = await ctx.complete(key, messages, {
        maxTokens: 1400,
        temperature: 0.7,
        usageKind: 'writing_ai',
      });
      const result: WritingAiResult = { text, model: 'deepseek-flash', mode: input.mode };
      json(res, 200, result);
      return true;
    }

    // 流式版本（2.155）：同样的上下文与校验，边生成边推 chunk；
    // 结束推 done，出错推 error（前端按 SSE 行解析，不用 EventSource，因为要带 POST body）。
    if (method === 'POST' && p === '/api/writing/ai/stream') {
      const input = body as WritingAiInput;
      if (!input?.projectId || !input?.sceneId) return error(res, '缺少作品或场景 id。');
      if (input.mode !== 'review' && input.mode !== 'brainstorm') {
        return error(res, '未知的 AI 模式。');
      }
      const settings = ctx.loadSettings();
      const key = ctx.resolveApiKey().key;
      if (!key || settings.demoMode) {
        return error(res, '写作侧栏需要先配置 API Key，并关闭演示模式。');
      }
      if (ctx.budgetBlocked()) return error(res, ctx.budgetError().message);
      const detail = ctx.writingStore.getProject(input.projectId);
      const codex = ctx.writingStore.codexSnapshot(input.projectId);
      const messages = buildWritingAiMessages(detail, codex, {
        ...input,
        prompt: String(input.prompt ?? '').slice(0, 2000),
      });
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      try {
        const text = await ctx.streamComplete(
          key,
          messages,
          { maxTokens: 1400, temperature: 0.7, usageKind: 'writing_ai' },
          (delta) => sse(res, { type: 'chunk', text: delta }),
        );
        sse(res, { type: 'done', text, model: 'deepseek-flash', mode: input.mode });
      } catch (reason) {
        sse(res, {
          type: 'error',
          error: reason instanceof Error ? reason.message : String(reason),
        });
      } finally {
        res.end();
      }
      return true;
    }

    if (method === 'GET' && p === '/api/writing/codex') {
      const projectId = url.searchParams.get('projectId')?.trim() ?? '';
      if (!projectId) return error(res, '缺少作品 id。');
      json(res, 200, ctx.writingStore.codexSnapshot(projectId));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/codex/entry/create') {
      json(res, 200, ctx.writingStore.createCodexEntry(body as WritingCodexEntryCreateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/codex/entry/update') {
      json(res, 200, ctx.writingStore.updateCodexEntry(body as WritingCodexEntryUpdateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/codex/entry/delete') {
      json(res, 200, ctx.writingStore.deleteCodexEntry(idOf(body)));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/codex/relation/create') {
      json(res, 200, ctx.writingStore.createCodexRelation(body as WritingCodexRelationCreateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/codex/relation/update') {
      json(res, 200, ctx.writingStore.updateCodexRelation(body as WritingCodexRelationUpdateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/codex/relation/delete') {
      json(res, 200, ctx.writingStore.deleteCodexRelation(idOf(body)));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/codex/link') {
      json(res, 200, ctx.writingStore.linkCodexScene(body as WritingCodexLinkInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/codex/unlink') {
      json(res, 200, ctx.writingStore.unlinkCodexScene(idOf(body)));
      return true;
    }

    if (method === 'GET' && p === '/api/writing/plot') {
      const projectId = url.searchParams.get('projectId')?.trim() ?? '';
      if (!projectId) return error(res, '缺少作品 id。');
      json(res, 200, ctx.writingStore.plotSnapshot(projectId));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/plotline/create') {
      json(res, 200, ctx.writingStore.createPlotline(body as WritingPlotlineCreateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/plotline/update') {
      json(res, 200, ctx.writingStore.updatePlotline(body as WritingPlotlineUpdateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/plotline/delete') {
      json(res, 200, ctx.writingStore.deletePlotline(idOf(body)));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/plot-event/create') {
      json(res, 200, ctx.writingStore.createPlotEvent(body as WritingPlotEventCreateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/plot-event/update') {
      json(res, 200, ctx.writingStore.updatePlotEvent(body as WritingPlotEventUpdateInput));
      return true;
    }
    if (method === 'POST' && p === '/api/writing/plot-event/delete') {
      json(res, 200, ctx.writingStore.deletePlotEvent(idOf(body)));
      return true;
    }

    // 已匹配 /api/writing 前缀但路径未知：明确 404，避免掉到静态页。
    json(res, 404, { error: '未知的写作接口。' });
    return true;
  } catch (reason) {
    return error(res, reason);
  }
}
