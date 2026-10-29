import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ProactiveStore } from './proactive.ts';

const MIN_DELAY_MS = 10_000;
const MAX_DELAY_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PENDING = 8;
const DUE_GRACE_MS = 15 * 60 * 1000;

const CN_DIGITS: Record<string, number> = {
  零: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

const DAY_WORDS = /(今天|今儿|今晚|今早|明天|明儿|明早|明晚|后天)/;

const REMINDER_WORDS =
  /提醒我|提醒一下|叫我|跟我说|告诉我|通知我|发(?:个|一条|条)?\s*(?:主动)?\s*消息|主动消息|冒个泡|定时|安排/;
const QUESTION_WORDS = /[?？]|吗|么|嘛|能不能|可不可以|可以吗|行不行|好不好/;
const CANCEL_WORDS =
  /取消|撤销|停止|取消掉|不用(?:再|发|提醒|定时|安排|了)|不要(?:再|发|提醒|定时|安排|这个|那个|\s*\d)|别(?:再|在|到|给我|帮我|发|提醒|定时|安排|那个|刚才)/;
const LIST_WORDS = /有哪些|还有|几个|列表|查看|列出/;

export interface ScheduledMessage {
  id: string;
  dueAt: string;
  text: string;
  label: string;
  source: string;
  createdAt: string;
}

export interface ParsedSchedule {
  dueAt: Date;
  matched: string;
  content: string;
  past: boolean;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function clock(value: Date): string {
  return `${pad(value.getHours())}:${pad(value.getMinutes())}`;
}

function normalize(text: string): string {
  return text
    .slice(0, 500)
    .replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .replace(/：/g, ':')
    .replace(/\u00a0/g, ' ');
}

function cnNumber(raw: string): number | null {
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw === '十') return 10;
  if (raw.includes('十')) {
    const [tensRaw, onesRaw] = raw.split('十');
    const tens = tensRaw ? CN_DIGITS[tensRaw] : 1;
    const ones = onesRaw ? CN_DIGITS[onesRaw] : 0;
    if (tens === undefined || ones === undefined) return null;
    return tens * 10 + ones;
  }
  const value = CN_DIGITS[raw];
  return value === undefined ? null : value;
}

function unitMs(unit: string): number | null {
  const value = unit.toLowerCase();
  if (value === '秒' || value === '秒钟') return 1000;
  if (value === '分' || value === '分钟') return 60_000;
  if (value === '小时' || value === '钟头') return 3_600_000;
  if (value === '天' || value === '日') return 86_400_000;
  if (value === '周' || value === '星期' || value === '礼拜') return 7 * 86_400_000;
  if (/^(min|mins|minute|minutes)$/.test(value)) return 60_000;
  if (/^(h|hr|hrs|hour|hours)$/.test(value)) return 3_600_000;
  return null;
}

function parseRelative(text: string, now: Date): ParsedSchedule | null {
  // “1 小时 30 分钟后”要整体算 90 分钟，不能只截到后面的“30 分钟”。
  const combined =
    /(\d+|[一二两三四五六七八九十]{1,3})\s*(?:个)?\s*(小时|钟头|h(?:ou)?rs?|hrs?)\s*(\d+|[一二两三四五六七八九十]{1,3})\s*(分钟?|分|min(?:ute)?s?)\s*(?:之后|以后|后)/i.exec(
      text,
    );
  if (combined) {
    const hours = cnNumber(combined[1]);
    const minutes = cnNumber(combined[3]);
    const hourUnit = unitMs(combined[2]);
    const minuteUnit = unitMs(combined[4]);
    if (hours !== null && minutes !== null && hourUnit !== null && minuteUnit !== null) {
      return {
        dueAt: new Date(now.getTime() + hours * hourUnit + minutes * minuteUnit),
        matched: combined[0],
        content: '',
        past: false,
      };
    }
  }

  const oneAndHalf = /([一二两三四五六七八九十])\s*个?\s*半\s*(?:个)?\s*小时\s*(?:之后|以后|后)/.exec(text);
  if (oneAndHalf) {
    const hours = cnNumber(oneAndHalf[1]);
    if (hours !== null) {
      return {
        dueAt: new Date(now.getTime() + (hours + 0.5) * 3_600_000),
        matched: oneAndHalf[0],
        content: '',
        past: false,
      };
    }
  }

  const halfHour = /半\s*(?:个)?\s*小时\s*(?:之后|以后|后)/.exec(text);
  if (halfHour) {
    return {
      dueAt: new Date(now.getTime() + 30 * 60_000),
      matched: halfHour[0],
      content: '',
      past: false,
    };
  }

  // 相对时间必须有“后/之后/以后”，否则“8 点 30 分”会被误算成 30 分钟后。
  const match =
    /(\d+(?:\.\d+)?|[一二两三四五六七八九十]{1,3})\s*(秒钟?|秒|分钟?|分|小时|钟头|天|日|周|星期|礼拜|min(?:ute)?s?|h(?:ou)?rs?|hrs?)\s*(?:之后|以后|后)/i.exec(
      text,
    );
  if (!match) return null;
  const amount = cnNumber(match[1]);
  const unit = unitMs(match[2]);
  if (amount === null || unit === null || amount < 0) return null;
  return {
    dueAt: new Date(now.getTime() + amount * unit),
    matched: match[0],
    content: '',
    past: false,
  };
}

function parseAbsolute(text: string, now: Date): ParsedSchedule | null {
  const match =
    /(?:(今天|今儿|今晚|今早|明天|明儿|明早|明晚|后天)\s*)?(?:(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里)\s*)?(\d{1,2}|[一二两三四五六七八九十]{1,3})\s*(?::\s*(\d{1,2})|点\s*(?:(半|一刻|三刻)|(\d{1,2})\s*分?)?)/.exec(
      text,
    );
  if (!match) return null;

  const globalDay = DAY_WORDS.exec(text)?.[1];
  const dayWord = match[1] ?? globalDay;
  const period = match[2] ?? (dayWord === '今晚' || dayWord === '明晚' ? '晚上' : undefined);
  const hourValue = cnNumber(match[3]);
  if (hourValue === null) return null;

  let hour = hourValue;
  let minute = 0;
  if (match[4] !== undefined) minute = Number(match[4]);
  else if (match[5] === '半') minute = 30;
  else if (match[5] === '一刻') minute = 15;
  else if (match[5] === '三刻') minute = 45;
  else if (match[6] !== undefined) minute = Number(match[6]);

  if (minute < 0 || minute > 59) return null;

  const dayOffset = dayWord === '明天' || dayWord === '明儿' || dayWord === '明早' || dayWord === '明晚'
    ? 1
    : dayWord === '后天'
      ? 2
      : 0;

  if (period === '下午' || period === '傍晚' || period === '晚上' || period === '夜里') {
    if (hour < 12) hour += 12;
    if (hour === 12 && period !== '下午') {
      // “晚上 12 点”按午夜处理；“下午 12 点”仍是中午 12 点。
      hour = 0;
      return finishAbsolute(match, now, dayOffset + 1, hour, minute);
    }
  } else if (period === '中午') {
    if (hour < 11) hour += 12;
  } else if (period === '凌晨') {
    if (hour === 12) hour = 0;
  }

  if (hour === 24) {
    hour = 0;
    return finishAbsolute(match, now, dayOffset + 1, hour, minute);
  }
  if (hour > 23 || hour < 0) return null;

  return finishAbsolute(match, now, dayOffset, hour, minute);
}

function finishAbsolute(
  match: RegExpExecArray,
  now: Date,
  dayOffset: number,
  hour: number,
  minute: number,
): ParsedSchedule {
  let offset = dayOffset;
  // “3 点”在下午/晚上说，通常指第二天凌晨；有“下午/晚上”时会先加上 12。
  if (
    !match[2] &&
    (match[1] === undefined || match[1] === '今天') &&
    hour > 0 &&
    hour <= 6 &&
    now.getHours() >= 12
  ) {
    offset += 1;
  }
  let due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute, 0, 0);
  const explicitToday = match[1] === '今天' || match[1] === '今儿' || match[1] === '今晚' || match[1] === '今早';
  if (due.getTime() <= now.getTime() + 1000) {
    if (explicitToday) {
      return { dueAt: due, matched: match[0], content: '', past: true };
    }
    if (match[1] === undefined) {
      due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset + 1, hour, minute, 0, 0);
    }
  }
  return { dueAt: due, matched: match[0], content: '', past: false };
}

function extractContent(text: string, matched: string): string {
  const index = text.indexOf(matched);
  let rest = index >= 0
    ? `${text.slice(0, index)} ${text.slice(index + matched.length)}`
    : text;
  rest = rest.replace(/[，,。.!！?？、；;：:]/g, ' ').replace(/\s+/g, ' ').trim();
  rest = rest.replace(/^(?:后|之后|以后|的时候|时)\s*/, '');

  const leading =
    /^(?:请|麻烦|帮我|给我|你|能不能|可以|能|就|在|到|不要忘了|别忘了|别忘|记得|提醒我|提醒一下|提醒|叫我|叫一下|跟我说|告诉我|通知我|发个|发一条|发条|发|消息|主动|一句|一句话|来个|来一条|来条|安排|定个|定时)\s*/;
  for (let index = 0; index < 6; index += 1) {
    const next = rest.replace(leading, '');
    if (next === rest) break;
    rest = next;
  }

  rest = rest
    .replace(/\s*(?:发个|发一条|发条|发|来一条|来条)?\s*(?:主动)?\s*(?:消息|气泡|一条|一下|提醒|通知)\s*$/, '')
    .replace(/\s*(?:谢谢|多谢|辛苦了|拜托)\s*$/, '')
    .replace(/^[的了]\s*/, '')
    .replace(/[吧呗呀啊哈哦嘛吗呢]+$/, '')
    .trim();

  return rest.slice(0, 160);
}

export function parseSchedule(text: string, now = new Date()): ParsedSchedule | null {
  const normalized = normalize(text);
  const relative = parseRelative(normalized, now);
  const parsed = relative ?? parseAbsolute(normalized, now);
  if (!parsed) return null;
  return { ...parsed, content: extractContent(normalized, parsed.matched) };
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function describeDue(due: Date, now = new Date()): string {
  const diff = due.getTime() - now.getTime();
  if (diff < 0) {
    if (sameDay(due, now)) return `今天 ${clock(due)}`;
    return `${due.getMonth() + 1} 月 ${due.getDate()} 日 ${clock(due)}`;
  }
  if (diff < 60_000) return `${Math.max(0, Math.round(diff / 1000))} 秒后（${clock(due)}）`;
  if (diff < 3_600_000) return `${Math.max(1, Math.round(diff / 60_000))} 分钟后（${clock(due)}）`;
  if (diff < 6 * 3_600_000) {
    const hours = Math.floor(diff / 3_600_000);
    const minutes = Math.round((diff % 3_600_000) / 60_000);
    return `${hours} 小时${minutes ? ` ${minutes} 分钟` : ''}后（${clock(due)}）`;
  }
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (sameDay(due, now)) return `今天 ${clock(due)}`;
  if (sameDay(due, tomorrow)) return `明天 ${clock(due)}`;
  return `${due.getMonth() + 1} 月 ${due.getDate()} 日 ${clock(due)}`;
}

function reminderText(content: string): string {
  if (!content) return '到点了，我来冒个泡。';
  const phrase = content.replace(/[。！？!?]+$/, '');
  if (/^(喝水|吃药|吃饭|起床|睡觉|休息|开会|出门|运动|学习|工作|起来|洗澡|刷牙)$/.test(phrase)) {
    return `到点了，该${phrase}了。`;
  }
  return `到点了，${phrase}。`;
}

export class ScheduledStore {
  private items: ScheduledMessage[] = [];
  private readonly file: string;

  constructor(file: string) {
    this.file = file;
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.file)) return;
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8').replace(/^\uFEFF/, ''));
      if (!Array.isArray(parsed)) return;
      this.items = parsed
        .filter((item): item is ScheduledMessage => {
          return (
            Boolean(item?.id) &&
            Boolean(item?.dueAt) &&
            Boolean(item?.text) &&
            Number.isFinite(Date.parse(String(item.dueAt)))
          );
        })
        .slice(-MAX_PENDING);
    } catch {
      this.items = [];
    }
  }

  private persist(): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, `${JSON.stringify(this.items, null, 2)}\n`, 'utf8');
  }

  list(): ScheduledMessage[] {
    return [...this.items].sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
  }

  schedule(input: { dueAt: Date; text: string; label: string; source: string }): ScheduledMessage | null {
    if (this.items.length >= MAX_PENDING) return null;
    const item: ScheduledMessage = {
      id: randomUUID(),
      dueAt: input.dueAt.toISOString(),
      text: input.text,
      label: input.label,
      source: input.source,
      createdAt: new Date().toISOString(),
    };
    this.items.push(item);
    this.persist();
    return item;
  }

  cancelAll(): number {
    const count = this.items.length;
    this.items = [];
    this.persist();
    return count;
  }

  takeDue(nowMs = Date.now()): Array<{ item: ScheduledMessage; lateMs: number }> {
    const due: Array<{ item: ScheduledMessage; lateMs: number }> = [];
    const keep: ScheduledMessage[] = [];
    for (const item of this.items) {
      const dueMs = Date.parse(item.dueAt);
      if (!Number.isFinite(dueMs)) continue;
      if (dueMs <= nowMs) {
        if (nowMs - dueMs <= DUE_GRACE_MS) {
          due.push({ item, lateMs: Math.max(0, nowMs - dueMs) });
        }
      } else {
        keep.push(item);
      }
    }
    if (due.length > 0 || keep.length !== this.items.length) {
      this.items = keep;
      this.persist();
    }
    return due.sort((a, b) => Date.parse(a.item.dueAt) - Date.parse(b.item.dueAt));
  }
}

export interface ScheduleOutcome {
  reply: string;
}

function scheduledReply(due: Date, now: Date, content: string): string {
  const when = describeDue(due, now);
  const what = content ? `提醒你：${content.replace(/[。！？!?]+$/, '')}。` : '给你发一条。';
  return `好，${when}，我会让应用${what}到点主窗口关着就会冒泡，开着就只进聊天记录（app 要开着，关到托盘也算）。要取消就说“取消定时消息”。`;
}

export function handleSchedulingMessage(
  text: string,
  store: ScheduledStore,
  now = new Date(),
): ScheduleOutcome | null {
  const raw = text.trim();
  if (!raw) return null;

  if (CANCEL_WORDS.test(raw) && /(定时|提醒|主动消息|消息|气泡|刚才|上一条|安排)/.test(raw)) {
    const count = store.cancelAll();
    return {
      reply: count > 0 ? `好，取消了 ${count} 条待发的定时消息。` : '现在没有待发的定时消息。',
    };
  }

  if (LIST_WORDS.test(raw) && /(定时|提醒|主动消息)/.test(raw)) {
    const items = store.list();
    if (items.length === 0) return { reply: '现在没有待发的定时消息。' };
    const lines = items
      .slice(0, 5)
      .map((item) => `${describeDue(new Date(item.dueAt), now)}：${item.label || '主动消息'}`)
      .join('；');
    return { reply: `现在有 ${items.length} 条：${lines}${items.length > 5 ? '；还有更多' : ''}。` };
  }

  const parsed = parseSchedule(raw, now);
  const reminds = REMINDER_WORDS.test(raw);
  if (!parsed) {
    if (reminds && !QUESTION_WORDS.test(raw)) {
      return { reply: '你想让我几分钟后、或者几点提醒你？给个具体时间，我好安排。' };
    }
    return null;
  }

  // 只说了“8 点”但没有“提醒我/叫我/发消息”时，不当成定时请求。
  if (!reminds) return null;

  if (parsed.past) {
    return {
      reply: `${describeDue(parsed.dueAt, now)} 这个时间已经过了，你想改到明天同一时间吗？说个新的时间我再安排。`,
    };
  }

  const delay = parsed.dueAt.getTime() - now.getTime();
  if (delay < MIN_DELAY_MS) {
    return { reply: '这个时间太近了，至少安排到 10 秒后。' };
  }
  if (delay > MAX_DELAY_MS) {
    return { reply: '最多只能安排 7 天内的定时消息。' };
  }

  const content = parsed.content;
  const item = store.schedule({
    dueAt: parsed.dueAt,
    text: reminderText(content),
    label: content || '主动消息',
    source: raw.slice(0, 200),
  });
  if (!item) {
    return { reply: `待发的定时消息最多 ${MAX_PENDING} 条，先等几条到点或取消一些。` };
  }
  return { reply: scheduledReply(parsed.dueAt, now, content) };
}

export function startScheduledMessages(options: {
  store: ScheduledStore;
  proactive: ProactiveStore;
}): () => void {
  const { store, proactive } = options;
  const tick = (): void => {
    try {
      const due = store.takeDue(Date.now());
      for (const { item, lateMs } of due) {
        const prefix = lateMs > 2 * 60_000 ? '（补发）' : '';
        proactive.append('reminder', `${prefix}${item.text}`);
      }
    } catch {
      // 文件暂时不可写时静默；下个 tick 再试。
    }
  };
  void tick();
  const timer = setInterval(tick, 5000);
  timer.unref();
  return () => clearInterval(timer);
}
