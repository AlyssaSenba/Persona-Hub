/** 模型有时不按原生 tool_calls 返回，而是把调用写成文本：<tool_call>{...}</tool_call>。 */

export interface TextToolCall {
  name: string;
  arguments: string;
}

function parseArguments(value: unknown): string {
  let args: unknown = value;
  if (typeof args === 'string') {
    try {
      args = JSON.parse(args);
    } catch {
      return String(args);
    }
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return '{}';
  const record = { ...(args as Record<string, unknown>) };
  // 兼容模型常见的 snake_case / 简称。
  if (record.dueAt === undefined) {
    if (record.due_date !== undefined) record.dueAt = record.due_date;
    else if (record.dueDate !== undefined) record.dueAt = record.dueDate;
  }
  if (record.notes === undefined && record.note !== undefined) record.notes = record.note;
  delete record.due_date;
  delete record.dueDate;
  delete record.note;
  return JSON.stringify(record);
}

function callFromValue(value: unknown): TextToolCall | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const name = String(record.name ?? record.tool ?? '').trim();
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) return null;
  const args =
    record.arguments !== undefined
      ? record.arguments
      : record.parameters !== undefined
        ? record.parameters
        : {};
  return { name, arguments: parseArguments(args) };
}

/** 从助手文本中抽走 <tool_call> 块，返回干净文本和调用列表。 */
export function extractTextToolCalls(text: string): {
  cleaned: string;
  calls: TextToolCall[];
} {
  const calls: TextToolCall[] = [];
  const block = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi;
  let match: RegExpExecArray | null = block.exec(text);
  while (match) {
    const body = match[1]?.trim() ?? '';
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(body);
    } catch {
      // 也接受 “create_task {json}” 这种非 JSON 外壳。
      const nameMatch = body.match(/^([a-z_][a-z0-9_]*)\s+([\s\S]+)$/i);
      if (nameMatch) {
        try {
          parsed = { name: nameMatch[1], arguments: JSON.parse(nameMatch[2]) };
        } catch {
          parsed = null;
        }
      }
    }
    const call = callFromValue(parsed);
    if (call) calls.push(call);
    match = block.exec(text);
  }
  const cleaned = text
    .replace(block, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { cleaned, calls };
}

/** 客户端显示兜底：旧消息里已经存进去的 <tool_call> 不再露出来。 */
export function stripToolCallMarkup(text: string): string {
  if (!text.includes('<tool_call>')) return text;
  return text
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
