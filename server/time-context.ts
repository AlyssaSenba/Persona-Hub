/**
 * 时间的唯一来源：本地直答、系统提示词和每轮“时段词冲突检查”都读这里。
 *
 * 之前的问题不是拿不到时间（本机 16:48 一直是对的），而是模型会顺着用户
 * 说的“晚安/今晚”去演夜晚。所以这里同时提供两样东西：
 * 1. 一个不依赖模型的时钟快照（日期/时间/时段/离下一个时段还有多久）；
 * 2. 用户这句话里的时段词和真实时段对不上时，给出一条确定的提示，
 *    由 chat-stream 追加到本轮系统提示词末尾。
 */

export type DayPeriod = '凌晨' | '早上' | '上午' | '中午' | '下午' | '傍晚' | '晚上' | '深夜';

export interface ClockSnapshot {
  now: Date;
  /** 2026年11月10日 星期二 */
  dateText: string;
  /** 16:48 */
  timeText: string;
  timeZone: string;
  period: DayPeriod;
  /** 当天第几分钟，0–1439，用来判时段和算距离。 */
  minutes: number;
}

/** 时段边界（小时，含左不含右）：5 早上、8 上午、11 中午、13 下午、17 傍晚、19 晚上、23 深夜。 */
const PERIOD_BOUNDARIES: Array<{ hour: number; period: DayPeriod }> = [
  { hour: 5, period: '早上' },
  { hour: 8, period: '上午' },
  { hour: 11, period: '中午' },
  { hour: 13, period: '下午' },
  { hour: 17, period: '傍晚' },
  { hour: 19, period: '晚上' },
  { hour: 23, period: '深夜' },
];

export function dayPeriod(hour: number): DayPeriod {
  if (hour < 5) return '凌晨';
  if (hour < 8) return '早上';
  if (hour < 11) return '上午';
  if (hour < 13) return '中午';
  if (hour < 17) return '下午';
  if (hour < 19) return '傍晚';
  if (hour < 23) return '晚上';
  return '深夜';
}

/** 下一个时段还有多久；一天最后一档算到第二天早上。 */
function untilNextPeriod(minutes: number): { label: DayPeriod; minutes: number } {
  const remaining = PERIOD_BOUNDARIES.map((item) => {
    const target = item.hour * 60;
    return { label: item.period, gap: target > minutes ? target - minutes : target + 24 * 60 - minutes };
  }).sort((a, b) => a.gap - b.gap);
  return { label: remaining[0]?.label ?? '早上', minutes: remaining[0]?.gap ?? 0 };
}

export function clockSnapshot(now: Date = new Date()): ClockSnapshot {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '本地时区';
  const dateText = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })
    .format(now)
    .replace(/(\d日)(星期)/, '$1 $2');
  const timeText = new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  return {
    now,
    dateText,
    timeText,
    timeZone,
    period: dayPeriod(now.getHours()),
    minutes: now.getHours() * 60 + now.getMinutes(),
  };
}

/** 一句话时钟，例如「2026年11月10日 星期二 16:48（Asia/Shanghai，下午；离“傍晚”还有 12 分）」。 */
export function clockLine(now: Date = new Date()): string {
  const clock = clockSnapshot(now);
  const next = untilNextPeriod(clock.minutes);
  const gap =
    next.minutes >= 60
      ? `${Math.floor(next.minutes / 60)} 小时 ${next.minutes % 60} 分`
      : `${next.minutes} 分`;
  return `现在是 ${clock.dateText} ${clock.timeText}（${clock.timeZone}，${clock.period}；离“${next.label}”还有 ${gap}）。`;
}

interface ConflictRule {
  pattern: RegExp;
  /** 这个词在什么时段用算正常（分钟数）。 */
  normal: (minutes: number) => boolean;
  guidance: string;
}

const MIN = 60;
const LATE_NIGHT = /晚安|好梦|该睡了|去睡吧|早点睡|关灯|洗漱睡/;
const MORNING = /早安|早上好/;
const NOON = /中午好/;
const EVENING = /晚上好/;
const DEEP_NIGHT = /深夜|半夜|凌晨|通宵/;

const CONFLICT_RULES: ConflictRule[] = [
  {
    pattern: LATE_NIGHT,
    normal: (minutes) => minutes >= 20 * MIN || minutes < 5 * MIN,
    guidance:
      '不要回“晚安/好梦/明天见”，也不要顺着演夜晚（不要写“睡了/梦里/明早”）；可以自然地点一句“现在才{period}，这么早就要睡？”，再接着聊别的。',
  },
  {
    pattern: MORNING,
    normal: (minutes) => minutes >= 5 * MIN && minutes < 11 * MIN,
    guidance: '不要回“早上好/早安”；可以自然地说一句“现在已经是{period}了”，再接着聊。',
  },
  {
    pattern: NOON,
    normal: (minutes) => minutes >= 10 * MIN && minutes < 15 * MIN,
    guidance: '不要回“中午好”；现在是{period}，换个说法接话。',
  },
  {
    pattern: EVENING,
    normal: (minutes) => minutes >= 17 * MIN || minutes < 4 * MIN,
    guidance: '不要回“晚上好”；现在是{period}，还没到晚上，换个说法接话。',
  },
  {
    pattern: DEEP_NIGHT,
    normal: (minutes) => minutes >= 22 * MIN || minutes < 5 * MIN,
    guidance: '现在不是深夜/凌晨，不要顺着“深夜/半夜/通宵”说，也不要据此建议睡觉。',
  },
];

/**
 * 用户这句话里的时段词和真实时段对不上时，返回一条可直接追加进系统提示词的硬提示；
 * 对得上或没提时段词返回 null。
 */
export function timeConflictHint(text: string, now: Date = new Date()): string | null {
  const clock = clockSnapshot(now);
  for (const rule of CONFLICT_RULES) {
    const match = text.match(rule.pattern);
    if (!match) continue;
    if (rule.normal(clock.minutes)) continue;
    return `- 用户这句里的“${match[0]}”和真实时间对不上：现在是 ${clock.timeText}（${clock.period}）。${rule.guidance.replaceAll('{period}', clock.period)}回复前先看【当前时间】，宁可不说时段词，也不要说错。`;
  }
  return null;
}
