import type { ChatMessage } from './types.ts';

/**
 * 聊天消息排序：先按时间；同一毫秒时用户先于 AI 回复，
 * 其余同角色保持原顺序。旧数据里 user/assistant 共用一个 createdAt，
 * 只按 id 排序会把回复排到提问前面。
 */
export function compareChatMessages(
  a: Pick<ChatMessage, 'createdAt' | 'role'>,
  b: Pick<ChatMessage, 'createdAt' | 'role'>,
): number {
  const byTime = a.createdAt.localeCompare(b.createdAt);
  if (byTime !== 0) return byTime;
  if (a.role === b.role) return 0;
  return a.role === 'user' ? -1 : 1;
}

/**
 * 把同一毫秒的消息稳定成“用户在前、AI 在后”，并给后一条 +1ms。
 * 对已经是递增时间的列表是幂等的；用于加载旧 chat.json/归档和保存合并。
 */
export function stabilizeChatOrder<T extends Pick<ChatMessage, 'createdAt' | 'role'>>(
  messages: T[],
): T[] {
  const sorted = [...messages].sort(compareChatMessages);
  let previous = Number.NEGATIVE_INFINITY;
  for (const message of sorted) {
    let time = Date.parse(message.createdAt);
    if (!Number.isFinite(time)) continue;
    if (time <= previous) {
      time = previous + 1;
      message.createdAt = new Date(time).toISOString();
    }
    previous = time;
  }
  return sorted;
}

/** 新消息用：返回 [用户, AI] 两个严格递增的时间，避免同一毫秒。 */
export function nextChatTimes(
  history: Array<Pick<ChatMessage, 'createdAt'>>,
): [string, string] {
  const last = history.at(-1);
  const lastTime = last ? Date.parse(last.createdAt) : Number.NaN;
  const base = Math.max(Date.now(), Number.isFinite(lastTime) ? lastTime + 1 : 0);
  return [new Date(base).toISOString(), new Date(base + 1).toISOString()];
}
