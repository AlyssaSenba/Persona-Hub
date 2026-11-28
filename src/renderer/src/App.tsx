import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import type {
  ActionRecord,
  ChatMessage,
  FeedbackSignal,
  LabSettings,
  PersonaPatch,
  PersonaPatchProposal,
  PreviewResult,
  ProactiveMessage,
  PublicSettings,
  WeatherReport,
} from '@shared/types';
import { compareChatMessages, nextChatTimes } from '@shared/chat-order';
import { SettingsModal, type SettingsSection } from './components/SettingsModal';
import { DebugModal } from './components/DebugModal';
import { CompareModal } from './components/CompareModal';
import { OnboardingWizard } from './components/OnboardingWizard';
import { ActionPanel } from './components/ActionPanel';
import { ChatDock } from './components/ChatDock';
import { roomLabel } from '@shared/rooms';
import { stripToolCallMarkup } from '@shared/toolCallText';

// 房间按需加载：聊天页不必为 FullCalendar/外语/日程付首屏解析成本。
const FocusRoom = lazy(() =>
  import('./components/FocusRoom').then((module) => ({ default: module.FocusRoom })),
);
const CalendarRoom = lazy(() =>
  import('./components/CalendarRoom').then((module) => ({ default: module.CalendarRoom })),
);
const NotesRoom = lazy(() =>
  import('./components/NotesRoom').then((module) => ({ default: module.NotesRoom })),
);
const WritingRoom = lazy(() =>
  import('./components/WritingRoom').then((module) => ({ default: module.WritingRoom })),
);
const LanguageRoom = lazy(() =>
  import('./components/LanguageRoom').then((module) => ({ default: module.LanguageRoom })),
);
import { applyTheme, loadTheme, type ThemeSettings } from './theme';

/** 一段对话安静满 120 分钟才算结束；此时才自动整理记忆。 */
const MEMORY_EXTRACT_IDLE_MS = 120 * 60 * 1000;

type View = 'chat' | 'focus' | 'language' | 'schedule' | 'notes' | 'writing';

/** 开发预览：?onboarding=1 / ?onboarding=preview 只强制显示，不写状态；关掉/刷新恢复。 */
const ONBOARDING_PREVIEW = (() => {
  if (typeof window === 'undefined') return false;
  const value = new URLSearchParams(window.location.search).get('onboarding');
  return value === '1' || value === 'preview';
})();

const FEEDBACK_TAGS = ['太冷', '太油', '太绕', '不像他', '答错', '越界'];

const DEFAULT_FORM: LabSettings = {
  aiName: '伙伴',
  aiNickname: '',
  userName: '',
  userNickname: '',
  userGender: 'unspecified',
  nationality: '',
  userNotes: '',
  addressPreference: 'you',
  relationship: 'couple',
  familyRole: 'unspecified',
  familyAddress: '',
  safeWord: '',
  demoMode: true,
  feedbackEnabled: false,
  memoryEnabled: true,
  memoryEpisodesEnabled: false,
  chatRetention: 200,
  r18Enabled: false,
  r18ConfirmedAt: '',
  dailyBudgetCny: 2,
  onboardingVersion: 0,
  periodEnabled: null,
  periodReminderEnabled: null,
  periodCycleDays: 28,
  periodLengthDays: 5,
  periodLastStart: '',
  activePatchIds: [],
};

function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const map = new Map<string, ChatMessage>();
  for (const message of [...current, ...incoming]) map.set(message.id, message);
  return [...map.values()].sort(compareChatMessages);
}

function mergeActions(current: ActionRecord[], incoming: ActionRecord[]): ActionRecord[] {
  const map = new Map(current.map((action) => [action.id, action]));
  for (const action of incoming) map.set(action.id, action);
  return [...map.values()]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30);
}

function proactiveMessages(current: ChatMessage[], items: ProactiveMessage[]): ChatMessage[] {
  if (!items.length) return current;
  const additions = items.map((item) => ({
    id: `proactive-${item.id}`,
    role: 'assistant' as const,
    content: item.text,
    createdAt: item.createdAt,
    proactive: true,
  }));
  return mergeMessages(current, additions);
}

export default function App() {
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [theme, setTheme] = useState<ThemeSettings>(() => loadTheme());
  const [form, setForm] = useState<LabSettings>(DEFAULT_FORM);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [patches, setPatches] = useState<PersonaPatch[]>([]);
  const [personaPath, setPersonaPath] = useState('');
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [ready, setReady] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyOk, setHistoryOk] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('persona');
  const [view, setView] = useState<View>('chat');
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [onboardingMode, setOnboardingMode] = useState<'hidden' | 'required' | 'preview'>('hidden');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [instruction, setInstruction] = useState('');
  const [proposal, setProposal] = useState<PersonaPatchProposal | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [samples, setSamples] = useState('今天好累。\n你哄哄我。\n你根本不在乎我。');
  const [busy, setBusy] = useState<'propose' | 'preview' | ''>('');
  const [actions, setActions] = useState<ActionRecord[]>([]);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedbackFor, setFeedbackFor] = useState<string | null>(null);
  const [feedbackTags, setFeedbackTags] = useState<string[]>([]);
  const [feedbackEdit, setFeedbackEdit] = useState('');
  const [feedbackSent, setFeedbackSent] = useState<Record<string, 'done' | 'skipped'>>({});
  const [compare, setCompare] = useState<{
    messageId: string;
    userText: string;
    original: string;
    alternative: string;
    reasonTags: string[];
    userEdit?: string;
    alternativeFirst: boolean;
  } | null>(null);
  const [compareBusy, setCompareBusy] = useState<string | null>(null);

  const requestRef = useRef<string | null>(null);
  const assistantRef = useRef<string | null>(null);
  const chatRef = useRef<HTMLElement | null>(null);
  const preserveScrollRef = useRef<number | null>(null);
  const actionRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const historyRetryTimer = useRef<number | null>(null);
  const onboardingDecided = useRef(false);
  /** 服务端判定“隔了 24 小时以上、已开新的一段”时，记下旧窗口最后一条消息的时间。 */
  const resetBeforeRef = useRef<string | null>(null);

  function focusComposer(): void {
    window.requestAnimationFrame(() => composerRef.current?.focus());
  }

  function openSettings(section: SettingsSection = 'persona'): void {
    setSettingsSection(section);
    setSettingsOpen(true);
  }

  function changeTheme(next: ThemeSettings): void {
    setTheme(next);
    window.lab.saveAppearance(next).catch(() => {
      setNotice('主题已切换，但保存失败；重启后可能回到之前的主题。');
    });
  }

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (!sidebarHidden) return;
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') setSidebarHidden(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarHidden]);

  useEffect(() => {
    if (ready) focusComposer();
  }, [ready]);

  useEffect(() => {
    if (settingsOpen || debugOpen) {
      // 弹窗打开时把聊天框的焦点拿走，否则继续打字 + Enter 会直接发给模型。
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    if (onboardingMode !== 'hidden') return;
    if (ready && view === 'chat') focusComposer();
  }, [ready, view, settingsOpen, debugOpen, onboardingMode]);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      window.lab.getSettings(),
      window.lab.listPatches(),
      window.lab.getPersona(),
      window.lab.getPreferences(),
    ])
      .then(([nextSettings, nextPatches, persona, preferences]) => {
        if (!mounted) return;
        setSettings(nextSettings);
        setForm({ ...nextSettings });
        setPatches(nextPatches);
        setPersonaPath(persona.path);
        if (preferences.theme) setTheme(preferences.theme);
        // 只在首次加载时判断一次：设置里点了“重新查看首次引导”也不会当场弹，
        // 必须等下一次启动（重新加载）才触发。
        if (!onboardingDecided.current) {
          onboardingDecided.current = true;
          if (ONBOARDING_PREVIEW) {
            setOnboardingMode('preview');
          } else if (nextSettings.onboardingVersion === 0 || nextSettings.onboardingForce) {
            // 只看是否为 0（未完成/显式重置）；以后版本号升级不会强制老用户重看。
            setOnboardingMode('required');
          }
        }
        setReady(true);
      })
      .catch((reason: unknown) => {
        if (!mounted) return;
        setError(reason instanceof Error ? reason.message : String(reason));
        setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    // 设置弹窗开着时不要用服务端值覆盖 form：停用 patch / 清 Key 等操作会 setSettings，
    // 会把用户还没保存的输入（名字、备注等）静默冲掉。关闭弹窗后再同步。
    if (settings && !settingsOpen) setForm({ ...settings });
  }, [settings, settingsOpen]);

  useEffect(() => {
    let mounted = true;
    window.lab
      .getActions(10)
      .then((snapshot) => {
        if (mounted) setActions(snapshot.actions);
      })
      .catch(() => {
        // 账本读取失败不影响聊天。
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const unsubscribe = window.lab.onChatEvent((event) => {
      if (event.requestId !== requestRef.current) return;
      if (event.type === 'chunk') {
        const assistantId = assistantRef.current;
        if (!assistantId) return;
        setMessages((previous) =>
          previous.map((message) =>
            message.id === assistantId ? { ...message, content: message.content + event.text } : message,
          ),
        );
      }
      if (event.type === 'history_reset') {
        // 24 小时没聊：服务端已把旧窗口归档并清空；这里只留本轮的新消息，别把旧记录再带回去。
        resetBeforeRef.current = event.clearedBefore;
        setHistoryHasMore(true);
        setNotice(`距上次对话已 ${event.gapText}，聊天已开新的一段；记忆还在。`);
      }
      if (event.type === 'tool_proposal') {
        setActions((current) => mergeActions(current, event.actions));
        // 只有工具调用、没有正文时，不要留下一个空的“…”气泡。
        const assistantId = assistantRef.current;
        if (assistantId) {
          setMessages((previous) =>
            previous.filter(
              (message) => !(message.id === assistantId && !message.content.trim()),
            ),
          );
        }
      }
      if (event.type === 'done') {
        const cutoff = resetBeforeRef.current;
        resetBeforeRef.current = null;
        if (cutoff) {
          // 只保留本轮（cutoff 之后）的消息；旧记录已经在 chat-archive 里，能用“加载更早”翻回来。
          setMessages((previous) => previous.filter((message) => message.createdAt > cutoff));
        }
        const assistantId = assistantRef.current;
        if (assistantId) {
          setMessages((previous) =>
            previous.filter(
              (message) => !(message.id === assistantId && !message.content.trim()),
            ),
          );
        }
        setStreaming(false);
        requestRef.current = null;
        assistantRef.current = null;
      }
      if (event.type === 'error') {
        const assistantId = assistantRef.current;
        if (assistantId) {
          setMessages((previous) =>
            previous.map((message) =>
              message.id === assistantId
                ? { ...message, content: `[错误] ${event.error}` }
                : message,
            ),
          );
        }
        setError(event.error);
        setStreaming(false);
        requestRef.current = null;
        assistantRef.current = null;
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    let mounted = true;
    Promise.allSettled([window.lab.getChatHistory(), window.lab.getProactive()]).then(
      ([historyResult, proactiveResult]) => {
        if (!mounted) return;
        const history = historyResult.status === 'fulfilled' ? historyResult.value.messages : [];
        const proactive = proactiveResult.status === 'fulfilled' ? proactiveResult.value : [];
        setMessages((previous) =>
          mergeMessages(previous, [...history, ...proactiveMessages([], proactive)]),
        );
        setHistoryHasMore(
          historyResult.status === 'fulfilled' && historyResult.value.hasMore === true,
        );
        setHistoryLoaded(true);
        if (historyResult.status === 'fulfilled') {
          setHistoryOk(true);
        } else {
          // 读失败时先禁止写，否则 250ms 后会把空数组覆盖到 chat.json。
          setHistoryOk(false);
          setNotice('聊天记录没读出来；先不覆盖本地记录，正在重试。');
        }
      },
    );
    const unsubscribe = window.lab.onProactiveEvent((item) => {
      setMessages((previous) => proactiveMessages(previous, [item]));
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // 历史读取成功后恢复正常保存；失败时每 3 秒重试，避免一次抖动丢掉整份记录。
  useEffect(() => {
    if (!historyLoaded || historyOk) return;
    let cancelled = false;
    const retry = async (): Promise<void> => {
      try {
        const result = await window.lab.getChatHistory();
        if (cancelled) return;
        setMessages((previous) => mergeMessages(previous, result.messages));
        setHistoryHasMore(result.hasMore === true);
        setHistoryOk(true);
      } catch {
        if (!cancelled) {
          historyRetryTimer.current = window.setTimeout(() => void retry(), 3000);
        }
      }
    };
    historyRetryTimer.current = window.setTimeout(() => void retry(), 1500);
    return () => {
      cancelled = true;
      if (historyRetryTimer.current !== null) {
        window.clearTimeout(historyRetryTimer.current);
      }
    };
  }, [historyLoaded, historyOk]);

  // 只持久化普通聊天（主动消息另有 proactive.json）；流式期间不写，结束后再存。
  useEffect(() => {
    if (!ready || !historyLoaded || !historyOk || streaming) return;
    const history = messages.filter(
      (message) =>
        !message.proactive &&
        !message.content.startsWith('[错误]') &&
        !(message.role === 'assistant' && !message.content.trim()),
    );
    const timer = window.setTimeout(() => {
      void window.lab.saveChatHistory({ messages: history }).catch(() => {
        // 存历史失败不影响当前聊天。
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [messages, streaming, ready, historyLoaded, historyOk]);

  // 从归档里往前翻一页；保持当前阅读位置，不要跳回最底部。
  async function loadEarlier(): Promise<void> {
    if (loadingEarlier) return;
    const oldest = messages.find(
      (message) => !message.proactive && !message.content.startsWith('[错误]'),
    );
    if (!oldest) {
      setHistoryHasMore(false);
      return;
    }
    const chat = chatRef.current;
    const offset = chat ? chat.scrollHeight - chat.scrollTop : null;
    setLoadingEarlier(true);
    try {
      const result = await window.lab.getChatHistory({
        before: oldest.createdAt,
        beforeId: oldest.id,
        limit: 50,
      });
      if (result.messages.length === 0) {
        setHistoryHasMore(false);
        return;
      }
      preserveScrollRef.current = offset;
      setMessages((previous) => mergeMessages(previous, result.messages));
      setHistoryHasMore(result.hasMore === true);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoadingEarlier(false);
    }
  }

  // 按“一段对话”整理记忆：这段安静满 2 小时才自动整理，不再每 8 条就往模型送一次。
  // 隔了两小时以上才回来时，先把上一段整理掉；具体窗口和游标由服务端算。
  useEffect(() => {
    if (!ready || streaming || !settings?.memoryEnabled) return;
    const chat = messages.filter(
      (message) => !message.proactive && !message.content.startsWith('[错误]'),
    );
    const newest = chat[chat.length - 1];
    if (!newest) return;
    const newestAt = Date.parse(newest.createdAt);
    if (!Number.isFinite(newestAt)) return;
    const previous = chat[chat.length - 2];
    const previousAt = previous ? Date.parse(previous.createdAt) : Number.NaN;
    const gapTriggered =
      Number.isFinite(previousAt) && newestAt - previousAt > MEMORY_EXTRACT_IDLE_MS;
    if (gapTriggered) {
      // 上一段已经结束：回来就补整理，不用再等 2 小时。
      void window.lab
        .extractMemory({})
        .then((result) => {
          if (result.added > 0) setNotice(`记忆收件箱 +${result.added}，去设置 → 记忆看看。`);
        })
        .catch(() => {
          // 记忆整理失败不影响聊天；下次再试。
        });
    }
    const delay = Math.max(0, newestAt + MEMORY_EXTRACT_IDLE_MS - Date.now());
    if (gapTriggered && delay === 0) return;
    const timer = window.setTimeout(
      () => {
        void window.lab
          .extractMemory({})
          .then((result) => {
            if (result.added > 0) setNotice(`记忆收件箱 +${result.added}，去设置 → 记忆看看。`);
          })
          .catch(() => {
            // 记忆整理失败不影响聊天；下次再试。
          });
      },
      // +1s 缓冲：避免正好卡在 120 分钟边界时服务端判成“还没结束”。
      Math.min(delay + 1000, 2_147_000_000),
    );
    return () => window.clearTimeout(timer);
  }, [messages, streaming, ready, settings?.memoryEnabled]);

  const pendingActionCount = actions.filter((action) => action.status === 'proposed').length;

  useEffect(() => {
    // 有待确认的行动时，优先把确认卡滚进视野，不要滚到对话最底部。
    if (view !== 'chat' || pendingActionCount > 0) return;
    const chat = chatRef.current;
    if (!chat) return;
    // “加载更早”是往上翻历史：保持当前阅读位置，不强制滚到底部。
    if (preserveScrollRef.current !== null) {
      const offset = preserveScrollRef.current;
      preserveScrollRef.current = null;
      chat.scrollTop = Math.max(0, chat.scrollHeight - offset);
      return;
    }
    // 从别的房间切回对话时，DOM 刚挂载；下一帧再滚，确保拿到的 scrollHeight 是最新高度。
    const frame = window.requestAnimationFrame(() => {
      chat.scrollTo({ top: chat.scrollHeight, behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [messages, streaming, pendingActionCount, view]);

  useEffect(() => {
    if (view !== 'chat' || !pendingActionCount) return;
    const chat = chatRef.current;
    const anchor = actionRef.current;
    if (!chat || !anchor) return;
    // 只滚聊天容器，不用 scrollIntoView，避免把整页/顶栏一起滚走。
    const top =
      anchor.getBoundingClientRect().top - chat.getBoundingClientRect().top + chat.scrollTop - 8;
    chat.scrollTop = Math.max(0, top);
  }, [pendingActionCount, view]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const selectedMessage = messages.find((message) => message.id === selectedId) ?? null;

  function openDebug(): void {
    setDebugOpen(true);
    if (!selectedId) {
      const lastAssistant = [...messages].reverse().find((message) => message.role === 'assistant');
      if (lastAssistant) setSelectedId(lastAssistant.id);
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        openDebug();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  async function startRequest(
    text: string,
    history: ChatMessage[],
    room?: string,
  ): Promise<void> {
    const requestId = uid();
    const assistantId = uid();
    // 用户消息和回复必须是两个递增时间；同一毫秒会在重启排序时被 id 打乱。
    const [userAt, assistantAt] = nextChatTimes(history);
    const userMessage: ChatMessage = {
      id: uid(),
      role: 'user',
      content: text,
      createdAt: userAt,
      ...(room ? { room } : {}),
    };
    const assistantMessage: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: assistantAt,
      ...(room ? { room } : {}),
    };
    // 只把最近一段发给服务端：模型侧本来也只取最近 20 条（toHistory），
    // 整段可见历史（上限 200/500）会在长会话里撞上接口的条数上限并整条消息失败。
    const sentHistory = history.slice(-40);

    requestRef.current = requestId;
    assistantRef.current = assistantId;
    setMessages([...history, userMessage, assistantMessage]);
    setStreaming(true);
    setError('');

    try {
      const result = await window.lab.sendChat({
        requestId,
        text,
        history: sentHistory,
        ...(room ? { room } : {}),
      });
      if (!result.started) {
        setStreaming(false);
        requestRef.current = null;
        assistantRef.current = null;
        setError('消息没有发出去，请稍后再试。');
      }
    } catch (reason) {
      setStreaming(false);
      requestRef.current = null;
      assistantRef.current = null;
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  function weatherShortcutText(report: WeatherReport): string {
    return `现在 ${report.current.temperature}℃，${report.current.description}，体感 ${report.current.apparent}℃；今天 ${report.today.min}–${report.today.max}℃，${report.today.description}，降水概率 ${report.today.precipitationProbability}%。`;
  }

  async function runShortcut(text: string): Promise<boolean> {
    if (text === '开始专注') {
      setView('focus');
      setNotice('打开专注。');
      return true;
    }

    if (text === '背单词' || text === '英语' || text === '日语' || text === '外语') {
      setView('language');
      setNotice('打开外语练习（词汇/阅读/写作）。');
      return true;
    }

    if (text === '记忆') {
      openSettings('memory');
      return true;
    }

    if (text !== '天气') return false;

    let reply = '天气还没取到：先去设置里的“天气与提醒”手动选一个城市。';
    try {
      const report = await window.lab.getWeather();
      if (report) reply = weatherShortcutText(report);
    } catch {
      reply = '天气没取到，稍后再试。';
    }
    setMessages((previous) => {
      const [userAt, assistantAt] = nextChatTimes(previous);
      return [
        ...previous,
        { id: uid(), role: 'user', content: text, createdAt: userAt },
        { id: uid(), role: 'assistant', content: reply, createdAt: assistantAt },
      ];
    });
    return true;
  }

  async function send(): Promise<void> {
    const text = input.trim();
    if (!text || streaming) return;

    if (settings?.safeWord && text === settings.safeWord) {
      setInput('');
      openDebug();
      setNotice('已打开调试模式；安全词没有发送给模型。');
      return;
    }

    setInput('');
    focusComposer();
    setError('');
    if (await runShortcut(text)) return;
    await startRequest(text, messages);
  }

  /** 房间抽屉发送：走同一条 startRequest/历史，房间只作为上下文标签。 */
  async function sendRoom(text: string, room: string): Promise<void> {
    const body = text.trim();
    if (!body || streaming) return;
    setError('');
    await startRequest(body, messages, room);
  }

  async function stop(): Promise<void> {
    const requestId = requestRef.current;
    const assistantId = assistantRef.current;
    if (requestId) {
      try {
        await window.lab.cancelChat(requestId);
      } catch (reason) {
        // 取消失败就别假装已停止：保留 requestRef，用户可以再点一次。
        setNotice(reason instanceof Error ? reason.message : String(reason));
        return;
      }
    }
    // 停止后同一请求的 done 不会再回来，空占位要在这里清掉，否则会被写进聊天记录。
    if (assistantId) {
      setMessages((previous) =>
        previous.filter((message) => !(message.id === assistantId && !message.content.trim())),
      );
    }
    setStreaming(false);
    requestRef.current = null;
    assistantRef.current = null;
    focusComposer();
  }

  function previousUserText(messageId: string): string {
    const index = messages.findIndex((message) => message.id === messageId);
    if (index < 0) return '';
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      if (messages[cursor].role === 'user') return messages[cursor].content;
    }
    return '';
  }

  function historyBeforeUser(messageId: string): ChatMessage[] {
    const index = messages.findIndex((message) => message.id === messageId);
    if (index < 0) return [];
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      if (messages[cursor].role === 'user') return messages.slice(0, cursor);
    }
    return [];
  }

  function markFeedback(messageId: string, state?: 'done' | 'skipped'): void {
    setFeedbackSent((previous) => {
      const next = { ...previous };
      if (state) next[messageId] = state;
      else delete next[messageId];
      return next;
    });
  }

  async function sendFeedbackFor(
    userText: string,
    reply: string,
    signal: FeedbackSignal,
    reasonTags: string[] = [],
    userEdit?: string,
    silent = false,
    alternativeReply?: string,
    preference?: 'original' | 'alternative' | 'neither',
  ): Promise<'done' | 'skipped' | 'error'> {
    try {
      const result = await window.lab.sendFeedback({
        userText,
        reply,
        signal,
        reasonTags,
        userEdit,
        alternativeReply,
        preference,
      });
      if (!silent) {
        setNotice(result.skipped ? '这句不学（敏感内容）。' : '记下了。');
      }
      return result.skipped ? 'skipped' : 'done';
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      if (!silent) {
        setNotice(
          message === 'Not found'
            ? '磨合服务没启动或版本旧：重启 app / 重新构建后再试。'
            : message,
        );
      }
      return 'error';
    }
  }

  async function quickFeedback(message: ChatMessage, signal: FeedbackSignal): Promise<void> {
    const userText = previousUserText(message.id);
    if (!userText) return;
    const status = await sendFeedbackFor(userText, message.content, signal);
    if (status !== 'error') markFeedback(message.id, status);
  }

  function openDislike(message: ChatMessage): void {
    setFeedbackFor(message.id);
    setFeedbackTags([]);
    setFeedbackEdit('');
  }

  function toggleFeedbackTag(tag: string): void {
    setFeedbackTags((previous) =>
      previous.includes(tag) ? previous.filter((item) => item !== tag) : [...previous, tag],
    );
  }

  async function submitDislike(message: ChatMessage): Promise<void> {
    const userText = previousUserText(message.id);
    if (!userText) return;
    const tags = [...feedbackTags];
    const edit = feedbackEdit.trim();
    setFeedbackFor(null);
    setFeedbackTags([]);
    setFeedbackEdit('');
    setCompareBusy(message.id);
    setNotice('再写一版…');
    try {
      const history = historyBeforeUser(message.id);
      const result = await window.lab.compareReply({
        userText,
        reply: message.content,
        history,
      });
      if (result.skipped) {
        setCompareBusy(null);
        const status = await sendFeedbackFor(
          userText,
          message.content,
          'dislike',
          tags,
          edit || undefined,
        );
        if (status !== 'error') markFeedback(message.id, status);
        return;
      }
      if (!result.alternative) throw new Error('没有生成出对比版本。');
      setCompare({
        messageId: message.id,
        userText,
        original: message.content,
        alternative: result.alternative,
        reasonTags: tags,
        userEdit: edit || undefined,
        alternativeFirst: Math.random() < 0.5,
      });
      setCompareBusy(null);
      setNotice('');
    } catch (reason) {
      setCompareBusy(null);
      const messageText = reason instanceof Error ? reason.message : String(reason);
      setNotice(`对比没生成出来（${messageText}），先记为“不像”。`);
      const status = await sendFeedbackFor(
        userText,
        message.content,
        'dislike',
        tags,
        edit || undefined,
        true,
      );
      if (status !== 'error') markFeedback(message.id, status);
    }
  }

  async function chooseCompare(
    preference: 'original' | 'alternative' | 'neither',
  ): Promise<void> {
    if (!compare) return;
    const current = compare;
    setCompareBusy(current.messageId);
    const status = await sendFeedbackFor(
      current.userText,
      current.original,
      'dislike',
      current.reasonTags,
      current.userEdit,
      false,
      current.alternative,
      preference,
    );
    setCompareBusy(null);
    if (status === 'error') return;
    markFeedback(current.messageId, status);
    setCompare(null);
    setNotice(
      preference === 'neither'
        ? '记下了：两版都不像。'
        : '记下了：这次对比会用来整理经验。',
    );
  }

  async function skipCompare(): Promise<void> {
    if (!compare) return;
    const current = compare;
    setCompareBusy(current.messageId);
    const status = await sendFeedbackFor(
      current.userText,
      current.original,
      'dislike',
      current.reasonTags,
      current.userEdit,
      true,
    );
    setCompareBusy(null);
    if (status === 'error') return;
    markFeedback(current.messageId, status);
    setCompare(null);
    setNotice('先不选，只记了“不像”。');
  }

  async function regenerate(): Promise<void> {
    if (streaming) return;
    const index = [...messages].map((message) => message.role).lastIndexOf('user');
    if (index < 0) return;
    const lastUser = messages[index];
    const lastAssistant = messages
      .slice(index + 1)
      .reverse()
      .find(
        (message) =>
          message.role === 'assistant' &&
          Boolean(message.content) &&
          !message.proactive &&
          !message.content.startsWith('[错误]'),
      );
    if (lastAssistant && settings?.feedbackEnabled && !feedbackSent[lastAssistant.id]) {
      const assistantId = lastAssistant.id;
      void sendFeedbackFor(
        lastUser.content,
        lastAssistant.content,
        'regenerate',
        [],
        undefined,
        true,
      ).then((status) => {
        if (status !== 'error') markFeedback(assistantId, status);
      });
    }
    await startRequest(lastUser.content, messages.slice(0, index));
  }

  function onComposerKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>): void {
    // 中文输入法用回车上屏时也是 Enter（isComposing=true / keyCode 229），
    // 不能把未上屏的拼音发出去并清空输入框。
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (streaming) {
        setNotice('它还在说，等它说完再发。');
        return;
      }
      void send();
    }
  }

  async function saveSettings(): Promise<void> {
    if (!form.aiName.trim()) {
      setError('先给 AI 起一个名字。');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const previousRetention = settings?.chatRetention;
      const saved = await window.lab.saveSettings({
        ...form,
        apiKey: apiKeyInput.trim() || undefined,
      });
      setSettings(saved);
      setApiKeyInput('');
      if (previousRetention !== undefined && saved.chatRetention !== previousRetention) {
        const history = await window.lab.getChatHistory();
        setMessages((previous) => {
          const proactive = previous.filter((message) => message.proactive);
          return mergeMessages(history.messages, proactive);
        });
        setHistoryHasMore(history.hasMore === true);
        setNotice('设置已保存；聊天记录已按新上限整理。');
      } else {
        setNotice('设置已保存。');
      }
      setSettingsOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  }

  function closeOnboardingPreview(): void {
    // 去掉 ?onboarding=1，避免刷新后又被强制显示；不写任何设置。
    window.history.replaceState({}, '', window.location.pathname);
    setOnboardingMode('hidden');
  }

  async function finishOnboarding(patch: Partial<LabSettings>): Promise<void> {
    if (onboardingMode === 'preview') {
      closeOnboardingPreview();
      setNotice('预览模式：没有保存任何设置。');
      return;
    }
    const saved = await window.lab.saveSettings({ ...form, ...patch, onboardingVersion: 1 });
    setSettings(saved);
    setForm({ ...saved });
    setOnboardingMode('hidden');
    setNotice(
      saved.hasApiKey
        ? '初始设置已保存。'
        : '初始设置已保存；现在是演示模式，可在设置 → 模型里填 DeepSeek Key。',
    );
  }

  async function skipOnboarding(): Promise<void> {
    if (onboardingMode === 'preview') {
      closeOnboardingPreview();
      return;
    }
    await finishOnboarding({});
  }

  async function confirmAction(id: string): Promise<void> {
    setActionBusy(id);
    try {
      const result = await window.lab.confirmAction(id);
      setActions((current) => mergeActions(current, [result.action]));
      setNotice(result.message);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : String(reason));
      try {
        const snapshot = await window.lab.getActions(10);
        setActions(snapshot.actions);
      } catch {
        // 刷新账本失败就保留现有状态。
      }
    } finally {
      setActionBusy(null);
    }
  }

  async function cancelAction(id: string): Promise<void> {
    setActionBusy(id);
    try {
      const snapshot = await window.lab.cancelAction(id);
      setActions(snapshot.actions);
      setNotice('这次行动已取消。');
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : String(reason));
      // 服务端说这条已经处理过（例如在别处取消/执行过）时，把账本重新拉一遍，
      // 免得旧卡片一直挂在“等你确认”里挡住聊天。
      try {
        const snapshot = await window.lab.getActions(10);
        setActions(snapshot.actions);
      } catch {
        // 刷新失败就保留现有状态。
      }
    } finally {
      setActionBusy(null);
    }
  }

  async function clearKey(): Promise<void> {
    setSaving(true);
    try {
      const saved = await window.lab.clearApiKey();
      setSettings(saved);
      setNotice(
        saved.hasApiKey
          ? '已清除本次内存里的 Key；但 data\\.env 里还有一份，删掉那一行才会真正清掉。'
          : 'API Key 已清除。',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  }

  async function proposePatch(): Promise<void> {
    if (!instruction.trim()) {
      setError('先写一句你想改什么。');
      return;
    }
    setBusy('propose');
    setError('');
    setPreview(null);
    try {
      const next = await window.lab.proposePatch({
        instruction: instruction.trim(),
        selectedMessage: selectedMessage?.content,
      });
      setProposal(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  async function previewPatch(): Promise<void> {
    if (!proposal) return;
    setBusy('preview');
    setError('');
    try {
      const result = await window.lab.previewPatch({
        proposal,
        samples: samples.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
      });
      setPreview(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  async function applyPatch(): Promise<void> {
    if (!proposal) return;
    setBusy('propose');
    setError('');
    try {
      const result = await window.lab.applyPatch({
        proposal,
        instruction: instruction.trim(),
      });
      setPatches(result.patches);
      setSettings(result.settings);
      setProposal(null);
      setPreview(null);
      setNotice('人设 patch 已应用；下一轮生效。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  async function revertPatch(patchId: string): Promise<void> {
    setError('');
    try {
      const result = await window.lab.revertPatch({ patchId });
      setPatches(result.patches);
      setSettings(result.settings);
      setNotice('已停用这个 patch，文件还在，可以重新启用。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  async function activatePatch(patchId: string): Promise<void> {
    setError('');
    try {
      const result = await window.lab.activatePatch({ patchId });
      setPatches(result.patches);
      setSettings(result.settings);
      setNotice('已重新启用，下一轮生效。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  if (!ready) {
    return (
      <div className="loading">
        <div className="loading-mark">…</div>
        <p>正在加载 Persona Lab</p>
      </div>
    );
  }

  const activePatches = patches.filter((patch) => patch.active);
  const modeLabel = settings?.demoMode || !settings?.hasApiKey ? '演示模式' : '真实模型';

  return (
    <div className={`app${sidebarHidden ? ' is-sidebar-hidden' : ''}`}>
      <aside className="sidebar">
        <div>
          <div className="brand">Persona Hub</div>
          <div className="brand-sub">聊天 · 专注 · 外语 · 写作 · 日程 · 随记</div>
        </div>

        <nav className="room-nav" aria-label="房间">
          <button
            type="button"
            className={view === 'chat' ? 'active' : ''}
            onClick={() => setView('chat')}
            aria-current={view === 'chat' ? 'page' : undefined}
          >
            <span>对话</span>
            <small>主页面</small>
          </button>
          <button
            type="button"
            className={view === 'focus' ? 'active' : ''}
            onClick={() => setView('focus')}
            aria-current={view === 'focus' ? 'page' : undefined}
          >
            <span>专注</span>
            <small>计时</small>
          </button>
          <button
            type="button"
            className={view === 'language' ? 'active' : ''}
            onClick={() => setView('language')}
            aria-current={view === 'language' ? 'page' : undefined}
          >
            <span>外语</span>
            <small>词汇</small>
          </button>
          <button
            type="button"
            className={view === 'writing' ? 'active' : ''}
            onClick={() => setView('writing')}
            aria-current={view === 'writing' ? 'page' : undefined}
          >
            <span>写作</span>
            <small>小说</small>
          </button>
          <button
            type="button"
            className={view === 'schedule' ? 'active' : ''}
            onClick={() => setView('schedule')}
            aria-current={view === 'schedule' ? 'page' : undefined}
          >
            <span>日程</span>
            <small>日历</small>
          </button>
          <button
            type="button"
            className={view === 'notes' ? 'active' : ''}
            onClick={() => setView('notes')}
            aria-current={view === 'notes' ? 'page' : undefined}
          >
            <span>随记</span>
            <small>只在本机</small>
          </button>
        </nav>

        <div className="persona-card">
          <div className="persona-name">{settings?.aiName || '未命名'}</div>
          <div className="persona-meta">
            {settings?.relationship === 'couple'
              ? '情侣'
              : settings?.relationship === 'friend'
                ? '朋友'
                : settings?.relationship === 'family'
                  ? '家人'
                  : settings?.relationship === 'mentor'
                    ? '导师'
                    : '自定义'}
            {' · '}
            {modeLabel}
          </div>
          <div className="persona-hint">
            {settings?.safeWord ? `安全词：${settings.safeWord}` : '安全词：未设置'}
          </div>
        </div>

        <nav className="side-actions">
          <button type="button" onClick={() => openSettings()}>
            设置
          </button>
          <button type="button" onClick={openDebug}>
            调试人设
          </button>
        </nav>

        <div className="side-section">
          <div className="side-label">生效中的 patch</div>
          {activePatches.length === 0 ? (
            <p className="side-empty">还没有。打开调试，输入一句“别老反问”。</p>
          ) : (
            activePatches.map((patch) => (
              <div className="side-patch" key={patch.id}>
                <span>{patch.title}</span>
                <button type="button" onClick={() => void revertPatch(patch.id)}>
                  回滚
                </button>
              </div>
            ))
          )}
        </div>

        <div className="side-foot">
          <p>Ctrl + Shift + D 打开调试</p>
          <p>{personaPath ? personaPath.split(/[\\/]/).pop() : 'persona.md'}</p>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <h1>
              {view === 'chat'
                ? `${settings?.aiName || '未命名'} · 对话`
                : view === 'focus'
                  ? '专注'
                  : view === 'language'
                    ? '外语练习'
                    : view === 'writing'
                      ? '写作'
                      : view === 'notes'
                        ? '随记'
                        : '日程'}
            </h1>
            <p>
              {view === 'chat'
                ? '聊天是主页面；专注、外语、写作和日程是同一个他的房间。'
                : view === 'focus'
                  ? '计时、绑定任务；结束后只提醒，不替你完成任务。'
                  : view === 'language'
                    ? '词汇（英语/日语）；雅思另有听力/阅读/写作；聊天里会知道你今天的进度。'
                    : view === 'writing'
                      ? '书架选作品，一次只写一本；自动保存，导出 Markdown。'
                      : view === 'notes'
                        ? '只属于你的本子；写完再决定要不要让 AI 看见。'
                        : '日历、任务和到点提醒；聊天里不能静默建日程。'}
            </p>
          </div>
          <div className="topbar-right">
            <span className={`status ${modeLabel === '演示模式' ? 'demo' : 'live'}`}>{modeLabel}</span>
            <button
              type="button"
              className="ghost"
              onClick={() => setSidebarHidden((value) => !value)}
              aria-pressed={sidebarHidden}
              title={
                sidebarHidden
                  ? '显示左右侧栏'
                  : '隐藏左右侧栏，专注当前内容（Esc 退出）'
              }
            >
              {sidebarHidden ? '退出全屏' : '全屏'}
            </button>
            <button type="button" className="ghost" onClick={openDebug}>
              调试
            </button>
          </div>
        </header>

        <Suspense
          fallback={
            <div className="room">
              <div className="room-inner">
                <p className="hint">正在打开房间…</p>
              </div>
            </div>
          }
        >
        {view === 'chat' ? (
          <>
        <section className="chat" aria-live="polite" ref={chatRef}>
          {historyHasMore ? (
            <div className="chat-earlier">
              <button
                type="button"
                className="ghost small"
                onClick={() => void loadEarlier()}
                disabled={loadingEarlier}
              >
                {loadingEarlier ? '正在加载…' : '加载更早'}
              </button>
            </div>
          ) : null}
          {messages.length === 0 ? (
            <div className="empty">
              <div className="empty-title">先聊一句</div>
              <p>试试“今天好累”，或者“你哄哄我”。觉得哪句不对，点它，按 Ctrl+Shift+D 调。</p>
              <p className="empty-note">
                左边还有专注和日程：先计时，或者把今天要做的事记下来。
              </p>
              <p className="empty-note">
                {settings?.safeWord
                  ? `也可以输入安全词“${settings.safeWord}”打开调试。`
                  : '在设置里给自己定一个安全词，之后输入它就能打开调试。'}
              </p>
            </div>
          ) : (
            messages.map((message) => (
              // biome-ignore lint/a11y/useSemanticElements: 消息项内含反馈按钮，不能整体用 button
              <div
                key={message.id}
                className={`message ${message.role} ${selectedId === message.id ? 'selected' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedId(message.id)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setSelectedId(message.id);
                  }
                }}
              >
                <div className="message-meta">
                  <span>
                    {message.role === 'user' ? '你' : settings?.aiName || '他'}
                    {message.room ? (
                      <span className="chat-room-chip">{roomLabel(message.room)}</span>
                    ) : null}
                    {message.proactive ? <span className="proactive-tag">主动</span> : null}
                  </span>
                  <span>{timeLabel(message.createdAt)}</span>
                </div>
                <div className="message-body">
                  {stripToolCallMarkup(message.content) || (message.role === 'assistant' ? '…' : '')}
                </div>
                {settings?.feedbackEnabled &&
                message.role === 'assistant' &&
                !message.proactive &&
                !streaming &&
                message.content &&
                !message.content.startsWith('[错误]') ? (
                  // biome-ignore lint/a11y/noStaticElementInteractions: 只阻止点击冒泡到消息选择，不提供操作
                  // biome-ignore lint/a11y/useKeyWithClickEvents: 容器本身没有可执行的点击动作
                  <div className="feedback-row" onClick={(event) => event.stopPropagation()}>
                    {compareBusy === message.id ? (
                      <span className="feedback-done">再写一版…</span>
                    ) : feedbackSent[message.id] ? (
                      <span className="feedback-done">
                        {feedbackSent[message.id] === 'skipped' ? '已跳过' : '已记下'}
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => void quickFeedback(message, 'like')}
                        >
                          像
                        </button>
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => void quickFeedback(message, 'neutral')}
                        >
                          一般
                        </button>
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => openDislike(message)}
                        >
                          不像
                        </button>
                      </>
                    )}
                    {feedbackFor === message.id ? (
                      <div className="feedback-panel">
                        {FEEDBACK_TAGS.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            className={`feedback-chip ${
                              feedbackTags.includes(tag) ? 'on' : ''
                            }`}
                            onClick={() => toggleFeedbackTag(tag)}
                          >
                            {tag}
                          </button>
                        ))}
                        <div className="feedback-edit">
                          <input
                            value={feedbackEdit}
                            onChange={(event) => setFeedbackEdit(event.target.value)}
                            placeholder="应该怎么说？（可选，一句话）"
                            maxLength={500}
                            onKeyDown={(event) => {
                              // 不要冒泡到消息容器的空格/回车处理，否则空格打不出来。
                              event.stopPropagation();
                              if (event.key === 'Enter') {
                                event.preventDefault();
                                void submitDislike(message);
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="primary small"
                            onClick={() => void submitDislike(message)}
                          >
                            提交
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))
          )}
          <div className="action-anchor" ref={actionRef}>
            <ActionPanel
              actions={actions}
              busyId={actionBusy}
              onConfirm={(id) => void confirmAction(id)}
              onCancel={(id) => void cancelAction(id)}
              onDismiss={(id) =>
                setActions((current) => current.filter((action) => action.id !== id))
              }
            />
          </div>
        </section>

        <footer className="composer">
          <textarea
            ref={composerRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={onComposerKeyDown}
            placeholder={
              streaming
                ? '它还在说……可以先打字，它说完后按 Enter 发送。'
                : '说点什么。Enter 发送，Shift+Enter 换行。'
            }
            rows={3}
          />
          <div className="composer-actions">
            <div className="composer-hint">
              {settings?.safeWord ? `安全词：${settings.safeWord}` : '安全词未设置'}
              {' · '}
              {modeLabel}
            </div>
            <div className="composer-buttons">
              {streaming ? (
                <button type="button" className="danger" onClick={() => void stop()}>
                  停止
                </button>
              ) : (
                <>
                  <button type="button" className="ghost" onClick={() => void regenerate()}>
                    重生成
                  </button>
                  <button type="button" className="primary" onClick={() => void send()}>
                    发送
                  </button>
                </>
              )}
            </div>
          </div>
          {error ? <div className="inline-error">{error}</div> : null}
        </footer>
          </>
        ) : view === 'notes' ? (
          <NotesRoom onNotice={setNotice} />
        ) : view === 'writing' ? (
          <WritingRoom onNotice={setNotice} />
        ) : view === 'focus' ? (
          <FocusRoom onNotice={setNotice} />
        ) : view === 'language' ? (
          <LanguageRoom onNotice={setNotice} />
        ) : (
          <CalendarRoom onNotice={setNotice} />
        )}
        </Suspense>
        {view !== 'chat' ? (
          <ChatDock
            room={view}
            messages={messages}
            streaming={streaming}
            error={error}
            actions={actions}
            actionBusy={actionBusy}
            onConfirmAction={(id) => void confirmAction(id)}
            onCancelAction={(id) => void cancelAction(id)}
            onDismissAction={(id) =>
              setActions((current) => current.filter((action) => action.id !== id))
            }
            onNotice={setNotice}
            onSend={sendRoom}
            onOpenChat={() => setView('chat')}
          />
        ) : null}
      </main>

      {settingsOpen && settings ? (
        <SettingsModal
          settings={settings}
          form={form}
          theme={theme}
          initialSection={settingsSection}
          onThemeChange={changeTheme}
          apiKeyInput={apiKeyInput}
          saving={saving}
          personaPath={personaPath}
          patches={patches}
          onFormChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
          onApiKeyChange={setApiKeyInput}
          onSave={() => void saveSettings()}
          onClearKey={() => void clearKey()}
          onRevert={(patchId) => void revertPatch(patchId)}
          onActivate={(patchId) => void activatePatch(patchId)}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}

      {debugOpen ? (
        <DebugModal
          selectedMessage={selectedMessage}
          instruction={instruction}
          onInstructionChange={setInstruction}
          samples={samples}
          onSamplesChange={setSamples}
          proposal={proposal}
          preview={preview}
          patches={patches}
          busy={busy}
          onPropose={() => void proposePatch()}
          onPreview={() => void previewPatch()}
          onApply={() => void applyPatch()}
          onRevert={(patchId) => void revertPatch(patchId)}
          onClose={() => setDebugOpen(false)}
        />
      ) : null}

      {compare ? (
        <CompareModal
          original={compare.original}
          alternative={compare.alternative}
          alternativeFirst={compare.alternativeFirst}
          busy={compareBusy === compare.messageId}
          onChoose={(preference) => void chooseCompare(preference)}
          onSkip={() => void skipCompare()}
        />
      ) : null}

      {onboardingMode !== 'hidden' ? (
        <OnboardingWizard
          mode={onboardingMode}
          form={form}
          onFinish={finishOnboarding}
          onSkip={skipOnboarding}
        />
      ) : null}

      {notice ? <div className="toast">{notice}</div> : null}
    </div>
  );
}
