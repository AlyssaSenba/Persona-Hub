import type http from 'node:http';
import type {
  DebugApplyInput,
  DebugPreviewInput,
  DebugProposeInput,
  DebugRevertInput,
  LabSettings,
  PersonaPatch,
  PersonaPatchProposal,
  PublicSettings,
} from '../../src/shared/types.ts';
import { demoReply } from '../chat-stream.ts';
import { json } from '../http.ts';
import { buildPatchProposalPrompt, buildPreviewSystemPrompt, buildSystemPrompt } from '../persona.ts';

type CompleteFn = (
  key: string,
  messages: Array<{ role: string; content: string }>,
  options?: {
    jsonMode?: boolean;
    maxTokens?: number;
    temperature?: number;
    usageKind?: string;
  },
) => Promise<string>;

export interface DebugRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  loadSettings: () => LabSettings;
  resolveApiKey: () => { key: string | null };
  budgetBlocked: () => boolean;
  budgetError: () => Error;
  completeDeepSeek: CompleteFn;
  getPersonaText: () => { text: string };
  activePatches: () => PersonaPatch[];
  listPatches: () => PersonaPatch[];
  savePatch: (proposal: PersonaPatchProposal, instruction: string) => PersonaPatch;
  deactivatePatch: (patchId: string) => LabSettings;
  activatePatch: (patchId: string) => LabSettings;
  publicSettings: (settings: LabSettings) => PublicSettings;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function demoProposal(instruction: string): PersonaPatchProposal {
  return {
    title: '演示 patch',
    summary: '演示模式只展示流程，不会真的改模型。',
    rules: [
      `按用户指令调整：${instruction.trim()}`,
      '保持短句、自然；不默认“回应 + 反问”；不为了显得像人而加戏。',
    ],
    examples: [demoReply('今天好累。'), demoReply('你哄哄我。')],
  };
}

function parseProposal(raw: string, instruction: string): PersonaPatchProposal {
  const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('模型没有返回可解析的 JSON。');
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  }
  const obj = parsed as { title?: unknown; summary?: unknown; rules?: unknown; examples?: unknown };
  const rules = Array.isArray(obj.rules)
    ? obj.rules.map((rule) => String(rule).trim()).filter(Boolean).slice(0, 6)
    : [];
  if (!rules.length) throw new Error('模型没有给出可执行的规则，请把指令说得更具体一点。');
  return {
    title: String(obj.title ?? '人设 patch').trim() || '人设 patch',
    summary: String(obj.summary ?? instruction).trim(),
    rules,
    examples: Array.isArray(obj.examples)
      ? obj.examples.map((example) => String(example).trim()).filter(Boolean).slice(0, 4)
      : [],
  };
}

/** 调试：patch 列表/提案/预览/应用/停用/启用。 */
export async function handleDebugRoute(
  ctx: DebugRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  if (!p.startsWith('/api/debug')) return false;

  if (method === 'GET' && p === '/api/debug/patches') {
    json(res, 200, ctx.listPatches());
    return true;
  }
  if (method === 'POST' && p === '/api/debug/propose') {
    const input = (await ctx.readBody(req)) as DebugProposeInput;
    const settings = ctx.loadSettings();
    const key = ctx.resolveApiKey().key;
    if (!key || settings.demoMode) {
      await delay(500);
      json(res, 200, demoProposal(input.instruction));
      return true;
    }
    if (ctx.budgetBlocked()) {
      json(res, 429, { error: ctx.budgetError().message });
      return true;
    }
    const raw = await ctx.completeDeepSeek(
      key,
      [
        {
          role: 'system',
          content: buildPatchProposalPrompt({
            personaText: ctx.getPersonaText().text,
            settings,
            active: ctx.activePatches(),
            instruction: input.instruction,
            selectedMessage: input.selectedMessage,
          }),
        },
        { role: 'user', content: input.instruction },
      ],
      { jsonMode: true, maxTokens: 900, temperature: 0.4, usageKind: 'debug.propose' },
    );
    json(res, 200, parseProposal(raw, input.instruction));
    return true;
  }
  if (method === 'POST' && p === '/api/debug/preview') {
    const input = (await ctx.readBody(req)) as DebugPreviewInput;
    const settings = ctx.loadSettings();
    const key = ctx.resolveApiKey().key;
    const persona = ctx.getPersonaText().text;
    const active = ctx.activePatches();
    const samples = (Array.isArray(input.samples) ? input.samples : [])
      .map((sample) => String(sample).trim())
      .filter(Boolean)
      .slice(0, 4);
    if (samples.length === 0) {
      json(res, 400, { error: '至少给一条预览样例。' });
      return true;
    }
    if (!key || settings.demoMode) {
      json(res, 200, {
        samples: samples.map((sample) => ({
          input: sample,
          before: demoReply(sample),
          after: `${demoReply(sample)}\n（演示 patch 已套用：${input.proposal.title}）`,
        })),
      });
      return true;
    }
    if (ctx.budgetBlocked()) {
      json(res, 429, { error: ctx.budgetError().message });
      return true;
    }
    const result = { samples: [] as Array<{ input: string; before: string; after: string }> };
    for (const sample of samples) {
      const before = await ctx.completeDeepSeek(
        key,
        [
          { role: 'system', content: buildSystemPrompt(persona, settings, active) },
          { role: 'user', content: sample },
        ],
        { maxTokens: 220, temperature: 0.6, usageKind: 'debug.preview' },
      );
      const after = await ctx.completeDeepSeek(
        key,
        [
          {
            role: 'system',
            content: buildPreviewSystemPrompt(persona, settings, active, input.proposal),
          },
          { role: 'user', content: sample },
        ],
        { maxTokens: 220, temperature: 0.6, usageKind: 'debug.preview' },
      );
      result.samples.push({ input: sample, before, after });
    }
    json(res, 200, result);
    return true;
  }
  if (method === 'POST' && p === '/api/debug/apply') {
    const input = (await ctx.readBody(req)) as DebugApplyInput;
    const patch = ctx.savePatch(input.proposal, input.instruction);
    json(res, 200, {
      patch,
      settings: ctx.publicSettings(ctx.loadSettings()),
      patches: ctx.listPatches(),
    });
    return true;
  }
  if (method === 'POST' && p === '/api/debug/revert') {
    const input = (await ctx.readBody(req)) as DebugRevertInput;
    ctx.deactivatePatch(input.patchId);
    json(res, 200, {
      settings: ctx.publicSettings(ctx.loadSettings()),
      patches: ctx.listPatches(),
    });
    return true;
  }
  if (method === 'POST' && p === '/api/debug/activate') {
    const input = (await ctx.readBody(req)) as DebugRevertInput;
    const settings = ctx.activatePatch(input.patchId);
    json(res, 200, {
      settings: ctx.publicSettings(settings),
      patches: ctx.listPatches(),
    });
    return true;
  }
  return false;
}
