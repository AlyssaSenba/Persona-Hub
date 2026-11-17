/**
 * “隔了多久”完全在本地算：`new Date()` + 最后一条消息的 createdAt，0 请求、0 延迟。
 *
 * 设计目标（用户 2026-11-10 确认）：
 * - 平时不给模型任何时间信息，只有跨过阈值时才追加一行，避免每轮都花 token；
 * - 超过 24 小时按“新的一段”处理：不把旧聊天记录发给模型，并清空 app 里可见的聊天窗口；
 *   长期记忆（memory 卡片/情节）不在这条路径上，保持原样。
 */

export type GapPhase = 'none' | 'short' | 'long' | 'new-session';

export interface GapInfo {
  /** 距离上一条消息多少分钟；没有上一条时为 0。 */
  minutes: number;
  /** “1 小时 12 分钟”这种可读写法；none 时为空串。 */
  duration: string;
  phase: GapPhase;
  /** 追加到系统提示词【时间间隔】段的行；none 时为空数组。 */
  lines: string[];
  /** 这次是否按“新的一段”处理：不发送旧聊天记录，并清空可见窗口。 */
  resetHistory: boolean;
}

const MINUTE_MS = 60_000;
const SHORT_MINUTES = 30;
const LONG_MINUTES = 2 * 60;
const NEW_SESSION_MINUTES = 24 * 60;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** 15:36（同一天）或 11 月 7 日 21:30（跨天）。 */
export function lastSeenText(last: Date, now: Date): string {
  const clock = `${pad(last.getHours())}:${pad(last.getMinutes())}`;
  if (sameDay(last, now)) return clock;
  return `${last.getMonth() + 1} 月 ${last.getDate()} 日 ${clock}`;
}

/**
 * 每条历史消息前面的时间标签：今天 08:54 / 昨天 21:03 / 11 月 15 日 21:03 / 2025 年 12 月 31 日 21:03。
 * 只给本地时间，不带时区；时间坏掉或没有 createdAt 时返回空串（不加标签）。
 */
export function messageTimeLabel(createdAt: string | null | undefined, now: Date): string {
  if (!createdAt) return '';
  const at = new Date(createdAt);
  if (!Number.isFinite(at.getTime())) return '';
  const clock = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  if (sameDay(at, now)) return `今天 ${clock}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(at, yesterday)) return `昨天 ${clock}`;
  if (at.getFullYear() === now.getFullYear()) {
    return `${at.getMonth() + 1} 月 ${at.getDate()} 日 ${clock}`;
  }
  return `${at.getFullYear()} 年 ${at.getMonth() + 1} 月 ${at.getDate()} 日 ${clock}`;
}

/** 35 分钟 / 3 小时 12 分钟 / 2 天 4 小时。 */
export function durationText(minutes: number): string {
  const total = Math.max(0, Math.floor(minutes));
  if (total < 60) return `${total} 分钟`;
  if (total < 24 * 60) {
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`;
  }
  const days = Math.floor(total / (24 * 60));
  const hours = Math.floor((total % (24 * 60)) / 60);
  return hours ? `${days} 天 ${hours} 小时` : `${days} 天`;
}

export function gapSince(now: Date, lastAt?: string | null): GapInfo {
  const last = lastAt ? new Date(lastAt) : null;
  if (!last || !Number.isFinite(last.getTime())) {
    return { minutes: 0, duration: '', phase: 'none', lines: [], resetHistory: false };
  }
  const minutes = Math.max(0, Math.floor((now.getTime() - last.getTime()) / MINUTE_MS));
  const duration = durationText(minutes);
  if (minutes < SHORT_MINUTES) {
    return { minutes, duration, phase: 'none', lines: [], resetHistory: false };
  }
  const stamp = `（上次 ${lastSeenText(last, now)}，现在 ${pad(now.getHours())}:${pad(now.getMinutes())}）`;
  if (minutes < LONG_MINUTES) {
    return {
      minutes,
      duration,
      phase: 'short',
      lines: [`- 距上次对话 ${duration}${stamp}。`],
      resetHistory: false,
    };
  }
  if (minutes < NEW_SESSION_MINUTES) {
    return {
      minutes,
      duration,
      phase: 'long',
      lines: [
        `- 距上次对话 ${duration}${stamp}。`,
        '- 他隔了很久才回来：不要直接接着上一个话题追问；先用一句话确认他现在在做什么或想聊什么，除非他明显在接着上次说。',
      ],
      resetHistory: false,
    };
  }
  return {
    minutes,
    duration,
    phase: 'new-session',
    lines: [
      `- 距上次对话已 ${duration}${stamp}。`,
      '- 这是新的一段对话：之前的聊天记录已清空（长期记忆还在）。不要提上次的具体对话细节，除非他先说起；开场自然一点，不要一上来就接着旧话题。',
    ],
    resetHistory: true,
  };
}

/** 从客户端带来的历史里找最后一条普通消息的时间；主动消息不算。 */
export function lastChatAt(
  history: Array<{ role: string; createdAt?: string; proactive?: boolean }> | undefined,
): string | null {
  if (!Array.isArray(history)) return null;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const message = history[index];
    if (!message || message.proactive) continue;
    if (message.role !== 'user' && message.role !== 'assistant') continue;
    if (message.createdAt) return message.createdAt;
  }
  return null;
}
