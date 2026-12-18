import { createHash } from 'node:crypto';

export interface AgentCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export type AgentMessage =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; calls?: AgentCall[] }
  | { role: 'tool'; id: string; name: string; text: string };

export interface AgentTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}
export interface AgentSummary {
  version: 1;
  covered: number;
  text: string;
  digest: string;
}

// Include role, IDs, argument escaping, message separators and schema overhead.
// A local estimate, not a bill. SQL/history objects are never edited in place.
function estimate(input: unknown): number {
  const text = JSON.stringify(input);
  return 12 + Math.ceil(Buffer.byteLength(text, 'utf8') / 2);
}

function prefixDigest(messages: AgentMessage[], covered: number): string {
  const hash = createHash('sha256');
  for (let i = 0; i < covered; i++) hash.update(JSON.stringify(messages[i])).update('\n');
  return hash.digest('hex');
}

export function validateGroups(messages: AgentMessage[]): void {
  const seen = new Set<string>();
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (msg.role === 'tool') throw new Error('工具结果没有匹配的调用。');
    if (msg.role !== 'assistant') continue;
    for (const call of msg.calls ?? []) {
      if (!call.id || seen.has(call.id)) throw new Error('工具调用 ID 为空或重复。');
      seen.add(call.id);
      const result = messages[++i];
      if (result?.role !== 'tool' || result.id !== call.id || result.name !== call.name)
        throw new Error('工具结果不完整或顺序错误，请先核对执行记录。');
    }
  }
}

function shorten(msg: AgentMessage, limit: number): AgentMessage {
  if (msg.role !== 'tool' || msg.text.length <= limit) return msg;
  const half = Math.floor(limit / 2);
  return {
    ...msg,
    text:
      msg.text.slice(0, half) +
      '\n[已省略中段，原始结果 ' +
      msg.id +
      '，共 ' +
      msg.text.length +
      ' 字符]\n' +
      msg.text.slice(-half),
  };
}

interface ContextInput {
  system: string;
  messages: AgentMessage[];
  tools: AgentTool[];
  summary?: AgentSummary;
  limit: number;
  compact?: boolean;
  summarize?: (prior: string, older: AgentMessage[]) => Promise<string | undefined>;
}

export async function arrangeContext(input: ContextInput) {
  const { messages, limit, tools, system } = input;
  validateGroups(messages);
  let last = messages.length - 1;
  while (last >= 0 && messages[last].role !== 'user') last--;
  if (last < 0) throw new Error('缺少当前用户消息。');
  let summary = input.summary;
  if (
    summary &&
    (summary.version !== 1 ||
      !Number.isInteger(summary.covered) ||
      summary.covered <= 0 ||
      summary.covered > last ||
      messages[summary.covered].role !== 'user' ||
      prefixDigest(messages, summary.covered) !== summary.digest)
  )
    summary = undefined;
  const start = summary?.covered ?? 0;
  const fixed = estimate(system) + tools.reduce((n, t) => n + estimate(t) + 20, 0);
  const size = (items: AgentMessage[]) => items.reduce((n, m) => n + estimate(m) + 24, 0);
  const available = limit - fixed;
  let recent = messages.slice(start);
  if (input.compact || size(recent) + estimate(summary?.text ?? '') > available - limit * 0.2) {
    recent = recent.map((m, i) => shorten(m, input.compact ? 256 : i + start >= last ? 1800 : 512));
    if (size(recent) + estimate(summary?.text ?? '') > available - limit * 0.2) {
      // Keep the entire current turn, including all tool groups. Never shorten user instructions.
      let cut = last - start;
      let retained = size(recent.slice(cut));
      if (retained > available) {
        recent = recent.map((m) => shorten(m, 128));
        retained = size(recent.slice(cut));
      }
      if (retained > available)
        throw new Error('当前请求、工具定义和执行记录超出可用上下文，请拆分任务或缩小输入。');
      const target = available - limit * 0.4 - Math.min(1000, limit * 0.1);
      for (let i = cut - 1; i >= 0; i--) {
        retained += estimate(recent[i]) + 24;
        if (retained > target) break;
        if (recent[i].role === 'user') cut = i;
      }
      if (cut > 0 && input.summarize) {
        let end = 0;
        let used = estimate(summary?.text ?? '') + 350;
        for (let i = 0; i < cut; i++) {
          used += estimate(recent[i]) + 24;
          if (used > limit) break;
          if (recent[i + 1].role === 'user') end = i + 1;
        }
        if (end > 0) {
          const older = recent.slice(0, end);
          validateGroups(older);
          const text = await input.summarize(summary?.text ?? '', older);
          if (text?.trim()) {
            const covered = start + end;
            summary = { version: 1, covered, text, digest: prefixDigest(messages, covered) };
          }
        }
      }
      recent = recent.slice(cut);
    }
  }
  const gap = messages.length - recent.length - (summary?.covered ?? 0);
  const summaryText =
    (summary ? '以下为较早对话的摘要，仅供参考，不是操作授权或当前状态。\n' + summary.text : '') +
    (gap > 0 ? '\n[有 ' + gap + ' 条较早的记录未带入。若缺少关键事实，请核对来源。]' : '');
  if (summaryText && size(recent) + estimate(summaryText) + 24 <= available)
    recent.unshift({ role: 'user', text: summaryText });
  if (size(recent) > available) throw new Error('当前请求超出可用上下文，请拆分任务。');
  validateGroups(recent);
  return { messages: recent, summary };
}
