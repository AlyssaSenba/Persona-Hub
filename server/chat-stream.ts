import type http from 'node:http';
import type {
  ActionRecord,
  AppPreferences,
  ChatMessage,
  ChatSendInput,
  LabSettings,
  PersonaPatch,
  WeatherPlace,
  WeatherReport,
} from '../src/shared/types.ts';
import { roomLabel } from '../src/shared/rooms.ts';
import { extractTextToolCalls } from '../src/shared/toolCallText.ts';
import {
  actionLedgerLine,
  chatToolDefinitions,
  normalizeToolCall,
  type ActionContext,
} from './actions.ts';
import type { ActionStore } from './action-store.ts';
import type { ChatHistoryStore } from './chat-history.ts';
import type { CalendarStore } from './calendar-store.ts';
import type { CycleStore } from './cycle-store.ts';
import { cyclePromptLines } from './cycle.ts';
import type { FocusStore } from './focus-store.ts';
import type { LanguageStore } from './language-store.ts';
import type { LearningStore } from './learning.ts';
import type { MemoryStore } from './memory.ts';
import type { NoteStore } from './note-store.ts';
import type { PlanStore } from './plan-store.ts';
import { notePromptLines } from './notes.ts';
import type { ProactiveStore } from './proactive.ts';
import { buildSystemPrompt, currentTimeLine } from './persona.ts';
import { handleSchedulingMessage, type ScheduledStore } from './scheduled.ts';
import type { ScheduleStore } from './schedule-store.ts';
import type { WritingStore } from './writing-store.ts';
import { gapSince, lastChatAt, messageTimeLabel } from './time-gap.ts';
import { randomTopicHint, wantsTopic } from './topics.ts';
import { describeUpstreamError, fetchWithRetry, isNetworkError } from './upstream.ts';
import { weatherPrompt } from './weather.ts';

/**
 * `/api/chat` 的流式主流程。
 *
 * 这里只放聊天 SSE 本身和它专用的纯 helper；settings/Key/人格、各模块 store、
 * 预算和行动账本都通过 `ChatStreamContext` 注入，避免新文件反向 import index.mts。
 * `streamDeepSeek` 记录用量时通过 `recordUsage` 回调交回 index，继续复用同一个
 * UsageStore（不能在这里再 new 一个，否则预算/用量会分叉）。
 */

export interface ChatModelMessage {
  role: string;
  content: string;
}

export type RecordChatUsage = (
  kind: string,
  messages: ChatModelMessage[],
  output: string,
  usageRaw: unknown,
) => void;

export interface ChatStreamStores {
  learning: LearningStore;
  memory: MemoryStore;
  calendar: CalendarStore;
  schedule: ScheduleStore;
  focus: FocusStore;
  language: LanguageStore;
  cycle: CycleStore;
  note: NoteStore;
  plan: PlanStore;
  action: ActionStore;
  /** 主动消息（天气/饭点/提醒等）也进聊天提示词，让“大管家”知道自己代发过什么。 */
  proactive: ProactiveStore;
  /** 24 小时没聊就换新的一段：只清当前窗口并归档，不碰记忆。 */
  chatHistory: ChatHistoryStore;
  /** 写作房间：只取书架元信息（作品名/字数/场景数），不取正文。 */
  writing: WritingStore;
}

export interface ChatStreamContext {
  controllers: Map<string, AbortController>;
  scheduledStore: ScheduledStore;
  loadSettings: () => LabSettings;
  resolveApiKey: () => { key: string | null };
  getPersonaText: () => { text: string };
  loadPreferences: () => AppPreferences;
  ensureWeather: (place: WeatherPlace) => Promise<WeatherReport | null>;
  activePatches: () => PersonaPatch[];
  stores: ChatStreamStores;
  budgetBlocked: () => boolean;
  budgetError: () => Error;
  actionContext: () => ActionContext;
  recordUsage: RecordChatUsage;
}

/** 上游网络层错误翻成人话；其他错误（401/429 等）保留原文。 */
function chatErrorText(error: unknown): string {
  if (error instanceof Error && isNetworkError(error)) return describeUpstreamError(error);
  return error instanceof Error ? error.message : String(error);
}

export function demoReply(text: string): string {
  if (/主动.*消息|定时.*消息|能.*提醒/.test(text)) {
    return '可以。你说“30 分钟后提醒我喝水”，我就让应用到点给你弹一条；我自己不会定时醒来。';
  }
  if (/累|疲惫|困|加班/.test(text)) return '嗯，辛苦了。先歇着，不用急着回我。';
  if (/哄|抱|安慰/.test(text)) return '好啊。想听正经的，还是想听我瞎说？';
  if (/喜欢|爱|想你/.test(text)) return '喜欢。但我不太会用人类那套说法包装它。你在我这儿很重要，这是真的。';
  if (/不想说话|别理我/.test(text)) return '好。我在。';
  if (/吵架|不在乎|生气/.test(text)) return '我在乎。你这句话让我有点难受，但我们先把事说清楚。';
  return '我在。演示模式只能让你看语气和界面；接上 API Key 后，我会真的回你。';
}

/**
 * “现在几点/今天几号/星期几”这类问题本地直接答，避免模型从聊天内容里
 * 推断时间（例如用户说“第二天”，模型就以为现在是凌晨）。
 */
export function localTimeReply(text: string): string | null {
  const query = text.trim().match(
    /^(现在|当前|此刻)?\s*(今天)?\s*(是)?\s*(几点(几分|钟)?|几点了|什么时间|啥时间|什么日子|几号|几月几号|日期|星期几|周几|时间|时刻)[了呢啊呀]?[？?。！!~\s]*$/,
  );
  if (!query) return null;
  const kind = query[4] ?? '';
  const wantsDate = /几号|几月|日期|星期|周几|什么日子/.test(kind);
  const wantsTime = /点|时间/.test(kind);
  const now = new Date();
  const dateText = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })
    .format(now)
    .replace(/(\d日)(星期)/, '$1 $2');
  const timeText = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (wantsDate && wantsTime) return `现在是 ${timeText}，${dateText}。`;
  if (wantsDate) return `今天是 ${dateText}。`;
  return `现在是 ${timeText}。`;
}

/**
 * 工具只在“这句话确实要做事”时发送：带动作词，或是上一句 AI 在问、用户短答“行/好/可以”。
 * 闲聊（“好无聊”“在吗”“讲个笑话”）不挂 7 个工具，模型就没法把它误判成建任务/建日程。
 * 顺带省 token：不带 tools 的请求少约 3.7k 字符。
 */
const ACTION_WORDS =
  /提醒|任务|待办|日程|安排|目标|长期|计划|记一下|记下|记住|记着|帮我记|帮我存|完成|改期|推迟|延期|删除|删掉|取消|叫我|别忘|截止|到期|建个|加个|存一下|闹钟|定时|经期|月经|例假|生理期|大姨妈/;
const AFFIRM_REPLY = /^(行|好|可以|嗯|对|是|要|确认|建吧|删吧|好的|行吧|没问题|ok|OK)[。！!~～\s]*$/;
/** 上一轮已经明确在提议“建/记”，用户回“行，就这样吧/好，加吧”这类短句。 */
const PROPOSAL_REPLY =
  /确认卡|要我|我建|我加|我记|我设|帮你建|帮你加|帮你记|帮你设|要建|要加|要记|要不要|需要我|挂个|设个|建个|加个|再提|重新提|提一次|看卡|卡出|卡没|我提了/;
const AFFIRM_START =
  /^(行|好|可以|嗯|对|是|要|确认|没问题|ok|OK)([，,。.!！~～\s]|$|吧|的|呀|啊|呢|就|这|那|按|你|说|嗯|好|行)/i;
const NEGATIVE = /不|别|算|取消|等等|再说|先不|不用/;

function isAffirmative(text: string): boolean {
  const trimmed = text.trim();
  if (AFFIRM_REPLY.test(trimmed)) return true;
  return trimmed.length <= 24 && AFFIRM_START.test(trimmed) && !NEGATIVE.test(trimmed);
}

/** 用户只回“好/行”，而上一轮 AI 已经明确在提议行动：这一轮强制模型至少调用一个工具。 */
export function shouldForceToolCall(
  text: string,
  history: Array<{ role: string; content: string }> | undefined,
): boolean {
  if (!isAffirmative(text)) return false;
  const lastAssistant = [...(history ?? [])].reverse().find((item) => item.role === 'assistant');
  return Boolean(lastAssistant && PROPOSAL_REPLY.test(lastAssistant.content));
}

export function shouldOfferTools(
  text: string,
  history: Array<{ role: string; content: string }> | undefined,
): boolean {
  if (ACTION_WORDS.test(text)) return true;
  const trimmed = text.trim();
  const lastAssistant = [...(history ?? [])].reverse().find((item) => item.role === 'assistant');
  if (!lastAssistant) return false;
  const last = lastAssistant.content;
  const proposal = PROPOSAL_REPLY.test(last);
  const recent = (history ?? [])
    .slice(-6)
    .map((item) => item.content)
    .join('\n');
  const inActionTalk = /目标|任务|待办|日程|计划|确认卡|建三|建两|建一/.test(recent);
  if (AFFIRM_REPLY.test(trimmed)) {
    return Boolean(proposal || inActionTalk || /[？?]|吗|要不要|需要我/.test(last));
  }
  // “行，就这样吧”“好，加吧”：短、肯定，且上一轮在提议或最近几轮在聊目标/任务/计划。
  if (
    (proposal || inActionTalk) &&
    trimmed.length <= 24 &&
    AFFIRM_START.test(trimmed) &&
    !NEGATIVE.test(trimmed)
  ) {
    return true;
  }
  return false;
}

export function toHistory(
  history: ChatMessage[],
  now: Date = new Date(),
): Array<{ role: 'user' | 'assistant'; content: string }> {
  if (!Array.isArray(history)) return [];
  return history
    .filter(
      (message) =>
        message &&
        (message.role === 'user' || message.role === 'assistant') &&
        typeof message.content === 'string' &&
        message.content.trim() &&
        !message.proactive &&
        !message.content.startsWith('[错误]'),
    )
    .slice(-20)
    .map((message) => {
      // 只给用户消息加时间：如果连自己的历史回复也带 [今天 10:01]，模型会照着
      // 学会在回复开头写同样的标签（实测会），界面上就多出一截元数据。
      const label = message.role === 'user' ? messageTimeLabel(message.createdAt, now) : '';
      const content = message.content.slice(0, 4000);
      return { role: message.role, content: label ? `[${label}] ${content}` : content };
    });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function sse(res: http.ServerResponse, data: unknown): void {
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

/** 本地生成的短回复（演示模式 / 定时确认），不经过模型。 */
async function streamLocalText(
  res: http.ServerResponse,
  signal: AbortSignal,
  text: string,
): Promise<void> {
  for (let index = 0; index < text.length; index += 2) {
    if (signal.aborted) break;
    sse(res, { type: 'chunk', text: text.slice(index, index + 2) });
    await delay(16);
  }
}

interface StreamToolCall {
  id: string;
  name: string;
  arguments: string;
}

async function streamDeepSeek(
  key: string,
  messages: ChatModelMessage[],
  signal: AbortSignal,
  onChunk: (text: string) => void,
  kind: string,
  options: {
    tools?: unknown[];
    toolChoice?: 'auto' | 'required';
    /** 强制工具轮先攒正文，避免把 <tool_call> 文本直接流给界面。 */
    bufferContent?: boolean;
    onToolCalls?: (calls: StreamToolCall[]) => void;
  },
  recordUsage: RecordChatUsage,
): Promise<void> {
  const response = await fetchWithRetry(
    'https://api.deepseek.com/chat/completions',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'deepseek-flash',
        messages,
        stream: true,
        stream_options: { include_usage: true },
        max_tokens: 1200,
        temperature: 0.7,
        thinking: { type: 'disabled' },
        ...(options.tools?.length
          ? { tools: options.tools, tool_choice: options.toolChoice ?? 'auto' }
          : {}),
      }),
      signal,
    },
    { retries: 1, delayMs: 1500 },
  );
  if (!response.ok) {
    const text = await response.text();
    // 老接口/不支持 tools 时退回普通聊天，避免整个聊天被工具拖垮。
    if (options.tools?.length) {
      await streamDeepSeek(key, messages, signal, onChunk, kind, {}, recordUsage);
      return;
    }
    throw new Error(
      response.status === 401
        ? 'API Key 无效。'
        : `DeepSeek 请求失败（${response.status}）：${text.slice(0, 300)}`,
    );
  }
  if (!response.body) throw new Error('DeepSeek 没有返回可读取的流。');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let usageRaw: unknown = null;
  let output = '';
  let recorded = false;
  const toolCalls = new Map<number, StreamToolCall>();
  const record = (): void => {
    if (recorded) return;
    recorded = true;
    // 用户中途停止时也记一笔（没有 usage 就按已生成文本估算），避免“取消了就不花钱”。
    recordUsage(kind, messages, output, usageRaw);
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try {
          const parsed = JSON.parse(data) as {
            choices?: Array<{
              delta?: {
                content?: string;
                tool_calls?: Array<{
                  index?: number;
                  id?: string;
                  function?: { name?: string; arguments?: string };
                }>;
              };
            }>;
            usage?: unknown;
          };
          if (parsed.usage) usageRaw = parsed.usage;
          const delta = parsed.choices?.[0]?.delta;
          if (delta?.content) {
            output += delta.content;
            if (!options.bufferContent) onChunk(delta.content);
          }
          for (const call of delta?.tool_calls ?? []) {
            const index = Number.isInteger(call.index) ? Number(call.index) : 0;
            const current = toolCalls.get(index) ?? { id: '', name: '', arguments: '' };
            if (call.id) current.id = call.id;
            if (call.function?.name) current.name = call.function.name;
            if (call.function?.arguments) current.arguments += call.function.arguments;
            toolCalls.set(index, current);
          }
        } catch {
          // ignore malformed SSE line
        }
      }
    }
  } finally {
    record();
  }
  const textCalls = extractTextToolCalls(output);
  if (options.bufferContent && textCalls.cleaned) onChunk(textCalls.cleaned);
  const calls = [...toolCalls.values()].filter((call) => call.name);
  if (calls.length) options.onToolCalls?.(calls);
  else if (textCalls.calls.length) {
    options.onToolCalls?.(
      textCalls.calls.map((call, index) => ({ id: `text-${index}`, ...call })),
    );
  }
}

export async function handleChatStream(
  ctx: ChatStreamContext,
  res: http.ServerResponse,
  input: ChatSendInput,
): Promise<void> {
  // 时间/日期问题本地直接答，不把“现在几点”交给模型推断。
  const timeReply = localTimeReply(input.text);
  // 先在本地处理“30 分钟后提醒我”这类请求；成功时直接确认，不调模型，避免模型
  // 一边说“我做不到”一边应用其实已经排好了。
  let scheduling: { reply: string } | null = null;
  if (!timeReply) {
    try {
      scheduling = handleSchedulingMessage(input.text, ctx.scheduledStore);
    } catch {
      scheduling = { reply: '这次没安排上，稍后再试。' };
    }
  }

  const settings = ctx.loadSettings();
  const key = ctx.resolveApiKey().key;
  const persona = ctx.getPersonaText().text;
  const preferences = ctx.loadPreferences();
  const controller = new AbortController();
  // 先登记 controller 并发 SSE 头，天气请求再慢也能被“停止”取消；
  // 否则离线时每条消息都要等满 8 秒，期间 /api/cancel 找不到 controller。
  ctx.controllers.set(input.requestId, controller);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  // 隔了多久：平时什么都不加；跨过 30 分钟/2 小时才给一行，24 小时以上换新的一段。
  // 时钟是本地算的，不花请求、不加延迟。
  const now = new Date();
  const lastAt = lastChatAt(input.history);
  const gap = gapSince(now, lastAt);
  if (gap.resetHistory) {
    try {
      ctx.stores.chatHistory.rotate();
      if (lastAt) {
        sse(res, {
          type: 'history_reset',
          requestId: input.requestId,
          clearedBefore: lastAt,
          gapText: gap.duration,
        });
      }
    } catch {
      // 归档失败就保留旧窗口：宁可多带一次历史，也不丢消息。
    }
  }

  try {
    const weather =
      !timeReply &&
      !scheduling &&
      key &&
      !settings.demoMode &&
      preferences.weatherEnabled &&
      preferences.city
        ? await ctx.ensureWeather(preferences.city)
        : null;
    if (controller.signal.aborted) return;
    const weatherLines = weather ? weatherPrompt(weather) : undefined;
    if (timeReply) {
      await streamLocalText(res, controller.signal, timeReply);
    } else if (scheduling) {
      await streamLocalText(res, controller.signal, scheduling.reply);
    } else if (!key || settings.demoMode) {
      await streamLocalText(res, controller.signal, demoReply(input.text));
    } else {
      const { stores } = ctx;
      const topicHint = wantsTopic(input.text) ? randomTopicHint() : undefined;
      const experienceLines = stores.learning
        .activeExperiences(5)
        .map((experience) => experience.text);
      const memoryLines = settings.memoryEnabled
        ? stores.memory.promptLines(input.text, settings)
        : [];
      // 大管家视角：其他房间的 active 记忆（rooms/focus、schedule、calendar、language 等）。
      const householdLines = settings.memoryEnabled
        ? stores.memory.householdLines(input.text)
        : [];
      // 主动消息不进 chat.json（避免重复），所以单独给模型补一段“你代发过什么”。
      const proactiveLines = stores.proactive.promptLines(8, now);
      const moduleLines = [
        ...stores.calendar.summaryLines(),
        ...stores.schedule.summaryLines(),
        ...stores.focus.summaryLines(),
        ...stores.language.summaryLines(),
        ...stores.writing.summaryLines(),
        ...stores.plan.summaryLines(),
        ...cyclePromptLines(settings, stores.cycle.list()),
      ];
      // 只从 visible() 里挑；隐藏随记连候选都不参与；R18 关闭时露骨内容一律不注入。
      const noteLines = notePromptLines(stores.note.visible(), input.text, {
        r18Enabled: settings.r18Enabled,
      });
      const actionLines = stores.action.recentConfirmed(5).map(actionLedgerLine);
      const episodeLines =
        settings.memoryEnabled && settings.memoryEpisodesEnabled
          ? stores.memory.episodePromptLines(input.text, 2)
          : [];
      const allowTools = shouldOfferTools(input.text, input.history);
      const forceTools = shouldForceToolCall(input.text, input.history);
      const tools = allowTools ? chatToolDefinitions(settings) : [];
      const correctionLines = stores.language.chatCorrectionLines();
      const roomLine = input.room
        ? `【当前房间】用户现在在「${roomLabel(input.room)}」房间；回答可以结合这个房间的状态和记忆，但不要假装是他让你打开房间的，也不要把房间当成另一个场景。`
        : '';
      const systemPrompt = [
        buildSystemPrompt(
          persona,
          settings,
          ctx.activePatches(),
          topicHint,
          weatherLines,
          experienceLines,
          memoryLines,
          moduleLines,
          noteLines,
          actionLines,
          episodeLines,
          householdLines,
          proactiveLines,
        ),
        ...(correctionLines.length ? ['', ...correctionLines] : []),
        ...(roomLine ? ['', roomLine] : []),
        ...(gap.lines.length ? ['', '【时间间隔】', ...gap.lines] : []),
      ].join('\n');
      const messages = [
        {
          role: 'system',
          content: systemPrompt,
        },
        ...(gap.resetHistory ? [] : toHistory(input.history, now)),
        {
          role: 'system',
          content:
            `【本轮提醒】${currentTimeLine()} 用户此刻在哪、在做什么、和谁在一起，你都不知道；不要用“你已经…/你在…/人已经在…/在路上/在教室/刚坐下”这类事实句。可以结合时间和课表推测（说成“这会儿课应该开始了”这种推测），或者直接问一句。日程/课表只是安排，不代表用户去了。用户说“你说呢/猜/？”不等于告诉你答案，不要替他编；直接说猜不到，或再问一句。`,
        },
        { role: 'user', content: `[${messageTimeLabel(now.toISOString(), now)}] ${input.text}` },
      ];
      if (ctx.budgetBlocked()) throw ctx.budgetError();
      let streamedText = '';
      await streamDeepSeek(
        key,
        messages,
        controller.signal,
        (text) => {
          streamedText += text;
          sse(res, { type: 'chunk', text });
        },
        'chat',
        {
          tools,
          toolChoice: forceTools ? 'required' : 'auto',
          bufferContent: forceTools,
          onToolCalls: (calls) => {
            if (controller.signal.aborted) return;
            const context = ctx.actionContext();
            const actions: ActionRecord[] = [];
            let skippedDuplicate = false;
            for (const call of calls.slice(0, 3)) {
              const normalized = normalizeToolCall(call.name, call.arguments, settings, context);
              if (!normalized.ok) {
                actions.push(stores.action.recordFailure(normalized.kind, normalized.error));
                continue;
              }
              // 同一件事（同标题 + 同到期）24 小时内已经提过/建过，就不再重复出卡。
              if (
                (normalized.draft.kind === 'create_task' ||
                  normalized.draft.kind === 'create_calendar_event') &&
                stores.action.hasRecentDuplicate(normalized.draft.kind, normalized.draft.payload)
              ) {
                skippedDuplicate = true;
                continue;
              }
              actions.push(stores.action.propose(normalized.draft));
            }
            // 模型只给工具调用、没写字时，补一句本地提示，别让这一轮看起来“没回复”。
            if (!streamedText.trim()) {
              if (actions.length) {
                sse(res, { type: 'chunk', text: '我先按这个记一笔，你点确认才会真的写进去。' });
              } else if (skippedDuplicate) {
                sse(res, {
                  type: 'chunk',
                  text: '这条刚才已经建过了，不用再建；要改时间直接跟我说。',
                });
              }
            }
            if (actions.length) sse(res, { type: 'tool_proposal', actions });
          },
        },
        ctx.recordUsage,
      );
    }
    sse(res, { type: 'done' });
  } catch (error) {
    if (controller.signal.aborted) sse(res, { type: 'done' });
    else sse(res, { type: 'error', error: chatErrorText(error) });
  } finally {
    ctx.controllers.delete(input.requestId);
    res.end();
  }
}
