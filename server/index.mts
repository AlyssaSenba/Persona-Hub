import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  FAMILY_ROLE_OPTIONS,
  isFamilyRoleAllowed,
  type ChatMessage,
  type ChatSendInput,
  type DebugApplyInput,
  type DebugPreviewInput,
  type DebugProposeInput,
  type DebugRevertInput,
  type FamilyRole,
  type FeedbackInput,
  type CompareReplyInput,
  type CalendarCategory,
  type CalendarEditScope,
  type CalendarEventDeleteInput,
  type CalendarEventInput,
  type CalendarEventUpdateInput,
  type CyclePeriodInput,
  type CyclePeriodUpdateInput,
  type CycleSnapshot,
  type ActionRecord,
  type ActionSnapshot,
  type ActionConfirmResult,
  type MemoryKind,
  type NoteCreateInput,
  type NoteSnapshot,
  type NoteUpdateInput,
  type FocusFinishInput,
  type FocusStartInput,
  type MemoryExtractInput,
  type MemoryUpdateInput,
  type MemoryContextInput,
  type TaskCreateInput,
  type TaskUpdateInput,
  type LanguageAddInput,
  type LanguageDeckUpdateInput,
  type LanguageId,
  type LanguageListeningAttempt,
  type IeltsAttempt,
  type IeltsCheckResult,
  type IeltsReadingCheckResult,
  type IeltsReadingAttempt,
  type IeltsWrongQuestion,
  type LanguageOutput,
  type LanguageQueueMode,
  type LanguageRating,
  type LanguageReadingLevel,
  type LanguageSettings,
  type LanguageUnderstanding,
  type LanguageWritingFeedbackInput,
  type LabSettings,
  type PersonaPatch,
  type PersonaPatchProposal,
  type PublicSettings,
  type SettingsSaveInput,
  type ThemeSettings,
  type UserGender,
  type ExperienceUpdateInput,
} from '../src/shared/types.ts';
import {
  buildPatchProposalPrompt,
  buildPreviewSystemPrompt,
  buildSystemPrompt,
} from './persona.ts';
import { randomTopicHint, wantsTopic } from './topics.ts';
import { loadPreferences, savePreferences } from './preferences.ts';
import { ensureWeather, searchPlaces, weatherPrompt } from './weather.ts';
import { ProactiveStore } from './proactive.ts';
import { startScheduler } from './scheduler.ts';
import { startNetworkMonitor } from './network.ts';
import { ScheduledStore, handleSchedulingMessage, startScheduledMessages } from './scheduled.ts';
import { LearningStore, consolidateLearning, isSensitiveFeedback } from './learning.ts';
import {
  MemoryStore,
  buildMemoryExtractionPrompt,
  looksSexual,
  parseMemoryExtraction,
} from './memory.ts';
import { MemoryClient } from './memory-client.ts';
import { demoModule } from './modules/demo.ts';
import { focusModule } from './modules/focus.ts';
import { scheduleModule } from './modules/schedule.ts';
import { calendarModule } from './modules/calendar.ts';
import { languageModule } from './modules/language.ts';
import { startMemoryWorker } from './memory-worker.ts';
import { FocusStore, normalizeFocusTaskTitle } from './focus-store.ts';
import { ChatHistoryStore, normalizeChatRetention } from './chat-history.ts';
import { ScheduleStore } from './schedule-store.ts';
import { CalendarStore } from './calendar-store.ts';
import { CycleStore } from './cycle-store.ts';
import { NoteStore } from './note-store.ts';
import { LanguageStore } from './language-store.ts';
import { PHRASEBANK_WORDS } from './decks/phrasebank.ts';
import { xlsxToTsv } from './xlsx.ts';
import { checkListeningDrill, listListeningDrills } from './language-listening.ts';
import { IeltsLibrary } from './ielts-library.ts';
import { IeltsWrongStore } from './ielts-wrong.ts';
import { HainanStore } from './hainan-store.ts';
import { gradeHainanMos, newHainanMosAttempt } from './hainan-mos.ts';
import { gradeIeltsAnswers } from './ielts-answers.ts';
import { gradeIeltsReading } from './ielts-reading-answers.ts';
import {
  ActionCancelSchema,
  ActionConfirmSchema,
  ChatHistorySaveSchema,
  ChatSendSchema,
  LanguageReviewSchema,
  SettingsSaveSchema,
} from './schemas.ts';
import { z } from 'zod';
import {
  builtinReading,
  checkReading,
  countEnglishWords,
  normalizeReadingLevel,
  parseReading,
  parseWritingFeedback,
  pickWritingPrompt,
  readingPrompt,
  writingPromptForModel,
} from './language-practice.ts';
import { ieltsWritingPrompt } from './ielts-writing-prompts.ts';
import { ieltsWritingPromptForModel, parseIeltsWritingReview } from './ielts-writing.ts';
import {
  normalizeOutputPrompt,
  outputPromptForModel,
  parseOutputFeedback,
  pickOutputPrompt,
} from './language-output.ts';
import { notePromptLines } from './notes.ts';
import { ActionStore } from './action-store.ts';
import {
  actionLedgerLine,
  chatToolDefinitions,
  normalizeToolCall,
  type ActionContext,
} from './actions.ts';
import { readJsonFile, writeJsonAtomic } from './json-file.ts';
import {
  migrateOnboardingVersion,
  normalizeOnboardingVersion,
} from './onboarding.ts';
import { UsageStore } from './usage-store.ts';
import { budgetState, estimateUsage, normalizeUsage } from './usage.ts';
import { buildBudgetWarning } from './budget-alert.ts';
import {
  cycleCalendarEvents,
  cyclePromptLines,
  cycleReminders,
  cycleState,
  isDateKey,
} from './cycle.ts';

const PORT = (() => {
  const value = Number(process.env.PORT);
  return Number.isInteger(value) && value >= 0 ? value : 4173;
})();
/**
 * 发布版由 Tauri 每次启动生成并注入；设置后所有 /api 请求都要带 token
 * （EventSource 不能带 header，所以也接受 ?token=）。开发版不设，保持原行为。
 */
const API_TOKEN = String(process.env.PERSONA_API_TOKEN ?? '').trim();
const ROOT = process.cwd();
/** 打包后由 Tauri 传入可写数据目录；开发时不设，沿用项目根目录。 */
const DATA_DIR = path.resolve(process.env.PERSONA_DATA_DIR ?? ROOT);
const CONFIG_DIR = path.join(DATA_DIR, 'config');
const PATCH_DIR = path.join(CONFIG_DIR, 'persona-patches');
const LEARNING_DIR = path.join(DATA_DIR, 'learning');
const SETTINGS_FILE = path.join(CONFIG_DIR, 'web-settings.json');
const ENV_FILE = path.join(DATA_DIR, '.env');
const PERSONA_FILE = path.resolve(
  process.env.PERSONA_PERSONA_FILE ?? path.join(DATA_DIR, 'persona.md'),
);
const RENDERER_DIR = path.resolve(
  process.env.PERSONA_WEB_ROOT ?? path.join(ROOT, 'out', 'renderer'),
);
const PARENT_PID = Number(process.env.PERSONA_PARENT_PID) || 0;
const proactiveStore = new ProactiveStore(path.join(DATA_DIR, 'proactive.json'));
const scheduledStore = new ScheduledStore(path.join(DATA_DIR, 'scheduled.json'));
const learningStore = new LearningStore(LEARNING_DIR);
const memoryStore = new MemoryStore(DATA_DIR);
const usageStore = new UsageStore(memoryStore);
const memoryEnabled = (): boolean => loadSettings().memoryEnabled;
const dailyBudgetCny = (): number => loadSettings().dailyBudgetCny;
const budgetBlocked = (): boolean =>
  budgetState(usageStore.todayCostCny(), dailyBudgetCny()).blocked;
function budgetError(): Error {
  const budget = dailyBudgetCny();
  return new Error(
    `今天的模型预算已用完（¥${usageStore.todayCostCny().toFixed(3)} / ¥${budget.toFixed(2)}）。可在设置 → 模型里调高每日预算，或明天再用；本地功能不受影响。`,
  );
}

let budgetWarnedDay = '';
function maybeWarnBudget(): void {
  const warning = buildBudgetWarning(usageStore.todayCostCny(), dailyBudgetCny());
  if (!warning) return;
  // SQLite 记录已提醒日期，重启/多窗口同一天都只发一条；内存变量只做快速短路。
  if (budgetWarnedDay === warning.day || usageStore.hasBudgetWarning(warning.day)) return;
  budgetWarnedDay = warning.day;
  try {
    proactiveStore.append('system', warning.message);
    usageStore.markBudgetWarning(warning.day);
  } catch {
    // 提醒失败不影响调用；不写日期，下次还能重试。
    budgetWarnedDay = '';
  }
}
const demoMemoryClient = new MemoryClient(memoryStore, demoModule, memoryEnabled);
const focusMemoryClient = new MemoryClient(memoryStore, focusModule, memoryEnabled);
const scheduleMemoryClient = new MemoryClient(memoryStore, scheduleModule, memoryEnabled);
const calendarMemoryClient = new MemoryClient(memoryStore, calendarModule, memoryEnabled);
const languageMemoryClient = new MemoryClient(memoryStore, languageModule, memoryEnabled);
const scheduleStore = new ScheduleStore(memoryStore, scheduleMemoryClient);
const calendarStore = new CalendarStore(memoryStore, calendarMemoryClient);
const cycleStore = new CycleStore(memoryStore);
const noteStore = new NoteStore(memoryStore);
const languageStore = new LanguageStore(memoryStore, CONFIG_DIR, (summary) => {
  try {
    languageMemoryClient.ingest({
      id: `language.reviewed:${randomUUID()}`,
      kind: 'language.reviewed',
      occurredAt: new Date().toISOString(),
      payload: summary,
    });
  } catch (error) {
    console.error('[language-memory] ingest failed:', error);
  }
});
const actionStore = new ActionStore(memoryStore);
const chatHistoryStore = new ChatHistoryStore(DATA_DIR, () => loadSettings().chatRetention);
const ieltsLibrary = new IeltsLibrary(CONFIG_DIR);
const ieltsWrong = new IeltsWrongStore(path.join(DATA_DIR, 'ielts-wrong.json'));
const hainanStore = new HainanStore(DATA_DIR);
const focusStore = new FocusStore(memoryStore, focusMemoryClient, (session) => {
  const minutes = Math.max(1, Math.round(session.elapsedSec / 60));
  proactiveStore.append('system', `专注结束：${minutes} 分钟。`);
});
memoryStore.registerModule(demoModule);
memoryStore.registerModule(focusModule);
memoryStore.registerModule(scheduleModule);
memoryStore.registerModule(calendarModule);
memoryStore.registerModule(languageModule);
memoryStore.registerModuleState('focus', () => focusStore.contextLine());
memoryStore.registerModuleState('schedule', () => scheduleStore.contextLine());
memoryStore.registerModuleState('calendar', () => calendarStore.contextLine());

const DEFAULT_SETTINGS: LabSettings = {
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

const FAMILY_ROLES: FamilyRole[] = [
  'unspecified',
  'custom',
  ...FAMILY_ROLE_OPTIONS.map((option) => option.value),
];

/** 未知值回落为“不指定”；和用户性别不匹配的称呼也回落，避免提示词自相矛盾。 */
function normalizeFamilyRole(value: unknown, gender: UserGender): FamilyRole {
  const role = FAMILY_ROLES.includes(value as FamilyRole) ? (value as FamilyRole) : 'unspecified';
  return isFamilyRoleAllowed(role, gender) ? role : 'unspecified';
}

const USER_GENDERS: UserGender[] = ['unspecified', 'male', 'female', 'none'];
const RELATIONSHIPS: LabSettings['relationship'][] = [
  'couple',
  'friend',
  'family',
  'mentor',
  'custom',
];
const ADDRESS_PREFERENCES: LabSettings['addressPreference'][] = ['you', 'name', 'nickname', 'formal'];

function normalizeUserGender(value: unknown): UserGender {
  return USER_GENDERS.includes(value as UserGender) ? (value as UserGender) : 'unspecified';
}

function normalizeRelationship(value: unknown): LabSettings['relationship'] {
  return RELATIONSHIPS.includes(value as LabSettings['relationship'])
    ? (value as LabSettings['relationship'])
    : DEFAULT_SETTINGS.relationship;
}

function normalizeAddressPreference(value: unknown): LabSettings['addressPreference'] {
  return ADDRESS_PREFERENCES.includes(value as LabSettings['addressPreference'])
    ? (value as LabSettings['addressPreference'])
    : DEFAULT_SETTINGS.addressPreference;
}

/** 用户资料是自由文本，截断以避免把提示词预算吃光。 */
function clampText(value: unknown, maxLength: number): string {
  return String(value ?? '')
    .trim()
    .slice(0, maxLength);
}

function normalizeBudget(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return DEFAULT_SETTINGS.dailyBudgetCny;
  return Math.min(100, Math.max(0, Math.round(number * 100) / 100));
}

/** null = 跟随性别默认（女开/其他关）；true/false = 用户手动选择。 */
function normalizePeriodFlag(value: unknown): boolean | null {
  if (value === true || value === false) return value;
  return null;
}

function normalizePeriodDays(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function normalizePeriodDate(value: unknown): string {
  const text = String(value ?? '').trim();
  return isDateKey(text) ? text : '';
}

// 旧版只存“最近一次开始日”；启动时（仅当 cycle_periods 为空）迁移成第一条历史记录。
// 放在所有 normalize 依赖的常量之后，避免模块初始化时访问到 TDZ 里的 const。
cycleStore.seedLegacy(loadSettings().periodLastStart);

let apiKey: string | null = null;
let extractingMemory = false;
const controllers = new Map<string, AbortController>();

function readEnvApiKey(): string | null {
  try {
    if (!fs.existsSync(ENV_FILE)) return null;
    const text = fs.readFileSync(ENV_FILE, 'utf8').replace(/^\uFEFF/, '');
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?DEEPSEEK_API_KEY\s*=\s*(.*)\s*$/);
      if (!match) continue;
      let value = match[1].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      return value.trim() || null;
    }
  } catch {
    return null;
  }
  return null;
}

function resolveApiKey(): { key: string | null; source: 'env' | 'memory' | 'none' } {
  const envKey = readEnvApiKey();
  if (envKey) return { key: envKey, source: 'env' };
  if (apiKey) return { key: apiKey, source: 'memory' };
  return { key: null, source: 'none' };
}

function ensureDirs(): void {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.mkdirSync(PATCH_DIR, { recursive: true });
  learningStore.ensure();
}

function readJson<T>(file: string, fallback: T): T {
  return readJsonFile(file, fallback);
}

function writeJson(file: string, value: unknown): void {
  ensureDirs();
  writeJsonAtomic(file, value);
}

/** 聊天记录只做“刷新后还在”，不是长期记忆；窗口大小和归档由 ChatHistoryStore 管。 */
function loadChatHistory(): ChatMessage[] {
  return chatHistoryStore.load();
}

function saveChatHistory(input: unknown): ChatMessage[] {
  return chatHistoryStore.save(input);
}

function loadSettings(): LabSettings {
  const raw = readJson<Partial<LabSettings>>(SETTINGS_FILE, {});
  const userGender = normalizeUserGender(raw.userGender);
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    userGender,
    nationality: clampText(raw.nationality, 40),
    userNotes: clampText(raw.userNotes, 500),
    familyRole: normalizeFamilyRole(raw.familyRole, userGender),
    familyAddress: clampText(raw.familyAddress, 12),
    addressPreference: normalizeAddressPreference(raw.addressPreference),
    relationship: normalizeRelationship(raw.relationship),
    feedbackEnabled: Boolean(raw.feedbackEnabled),
    memoryEnabled: raw.memoryEnabled === undefined ? true : Boolean(raw.memoryEnabled),
    chatRetention: normalizeChatRetention(raw.chatRetention),
    r18ConfirmedAt: clampText(raw.r18ConfirmedAt, 40),
    r18Enabled: Boolean(raw.r18Enabled) && Boolean(clampText(raw.r18ConfirmedAt, 40)),
    dailyBudgetCny: normalizeBudget(raw.dailyBudgetCny),
    onboardingVersion: migrateOnboardingVersion(raw),
    periodEnabled: normalizePeriodFlag(raw.periodEnabled),
    periodReminderEnabled: normalizePeriodFlag(raw.periodReminderEnabled),
    periodCycleDays: normalizePeriodDays(
      raw.periodCycleDays,
      21,
      45,
      DEFAULT_SETTINGS.periodCycleDays,
    ),
    periodLengthDays: normalizePeriodDays(
      raw.periodLengthDays,
      1,
      10,
      DEFAULT_SETTINGS.periodLengthDays,
    ),
    periodLastStart: normalizePeriodDate(raw.periodLastStart),
    activePatchIds: Array.isArray(raw.activePatchIds) ? raw.activePatchIds : [],
  };
}

function saveSettings(input: SettingsSaveInput): LabSettings {
  const current = loadSettings();
  const userGender = normalizeUserGender(input.userGender ?? current.userGender);
  const relationship = normalizeRelationship(input.relationship ?? current.relationship);
  const next: LabSettings = {
    aiName: String(input.aiName ?? current.aiName).trim().slice(0, 40) || DEFAULT_SETTINGS.aiName,
    aiNickname: String(input.aiNickname ?? current.aiNickname).trim().slice(0, 40),
    userName: String(input.userName ?? current.userName).trim().slice(0, 40),
    userNickname: String(input.userNickname ?? current.userNickname).trim().slice(0, 40),
    userGender,
    nationality: clampText(input.nationality ?? current.nationality, 40),
    userNotes: clampText(input.userNotes ?? current.userNotes, 500),
    familyRole: normalizeFamilyRole(input.familyRole ?? current.familyRole, userGender),
    familyAddress: clampText(input.familyAddress ?? current.familyAddress, 12),
    addressPreference: normalizeAddressPreference(
      input.addressPreference ?? current.addressPreference,
    ),
    relationship,
    safeWord: String(input.safeWord ?? current.safeWord).trim().slice(0, 40),
    demoMode: Boolean(input.demoMode ?? current.demoMode),
    feedbackEnabled: Boolean(input.feedbackEnabled ?? current.feedbackEnabled),
    memoryEnabled: Boolean(input.memoryEnabled ?? current.memoryEnabled),
    chatRetention: normalizeChatRetention(input.chatRetention ?? current.chatRetention),
    r18ConfirmedAt: String(input.r18ConfirmedAt ?? current.r18ConfirmedAt).slice(0, 40),
    r18Enabled:
      Boolean(input.r18Enabled ?? current.r18Enabled) &&
      Boolean(input.r18ConfirmedAt ?? current.r18ConfirmedAt),
    dailyBudgetCny: normalizeBudget(input.dailyBudgetCny ?? current.dailyBudgetCny),
    onboardingVersion: normalizeOnboardingVersion(
      input.onboardingVersion ?? current.onboardingVersion,
      current.onboardingVersion,
    ),
    periodEnabled:
      input.periodEnabled === undefined
        ? current.periodEnabled
        : normalizePeriodFlag(input.periodEnabled),
    periodReminderEnabled:
      input.periodReminderEnabled === undefined
        ? current.periodReminderEnabled
        : normalizePeriodFlag(input.periodReminderEnabled),
    periodCycleDays: normalizePeriodDays(
      input.periodCycleDays ?? current.periodCycleDays,
      21,
      45,
      DEFAULT_SETTINGS.periodCycleDays,
    ),
    periodLengthDays: normalizePeriodDays(
      input.periodLengthDays ?? current.periodLengthDays,
      1,
      10,
      DEFAULT_SETTINGS.periodLengthDays,
    ),
    periodLastStart:
      input.periodLastStart === undefined
        ? current.periodLastStart
        : normalizePeriodDate(input.periodLastStart),
    activePatchIds: current.activePatchIds,
  };
  if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
    apiKey = input.apiKey.trim();
  }
  writeJson(SETTINGS_FILE, next);
  try {
    // 保留上限改小时立即按新值截断，超出部分进归档。
    chatHistoryStore.trim();
  } catch (error) {
    console.warn('[chat] 保存设置后整理聊天记录失败：', error);
  }
  return next;
}

/** 经期历史（cycle_periods）是唯一真相源；settings 里的旧字段只做迁移与兼容展示。 */
function currentPeriodLastStart(settings: LabSettings): string {
  return cycleStore.latestStart() || settings.periodLastStart;
}

/** 历史增删改后，把旧字段同步成“最近一次开始日”，避免旧版本/导出里出现过期日期。 */
function persistLegacyPeriodStart(): void {
  const settings = loadSettings();
  const latest = cycleStore.latestStart();
  if (settings.periodLastStart === latest) return;
  writeJson(SETTINGS_FILE, { ...settings, periodLastStart: latest });
}

function cycleSnapshot(): CycleSnapshot {
  const now = new Date();
  const settings = loadSettings();
  const periods = cycleStore.list();
  return {
    periods,
    state: cycleState(settings, periods, now),
    serverNow: now.toISOString(),
  };
}

function noteSnapshot(): NoteSnapshot {
  const notes = noteStore.list();
  return {
    notes,
    visibleCount: notes.filter((note) => note.visible).length,
    serverNow: new Date().toISOString(),
  };
}

function actionSnapshot(limit = 20): ActionSnapshot {
  return { actions: actionStore.list(limit), serverNow: new Date().toISOString() };
}

/**
 * 工具定位用的快照：任务包括已完成/已取消（用于区分“找不到”和“已经完成”），
 * 日历取前后 90 天展开后的 occurrence。只读，不会拿去执行。
 */
function actionContext(): ActionContext {
  const now = Date.now();
  return {
    tasks: scheduleStore.snapshot().tasks,
    events: calendarStore.list(
      new Date(now - 90 * 86400000).toISOString(),
      new Date(now + 90 * 86400000).toISOString(),
    ).events,
  };
}

/** 只有用户点“确认”后才会调用这里；把账本里的参数落到真实模块。 */
function executeAction(action: ActionRecord): {
  summary: string;
  result: Record<string, unknown>;
} {
  const settings = loadSettings();
  if (action.kind === 'create_task') {
    const task = scheduleStore.create(action.payload as unknown as TaskCreateInput);
    return {
      summary: `已创建任务「${task.title}」。`,
      result: { id: task.id, title: task.title, dueAt: task.dueAt },
    };
  }
  if (action.kind === 'complete_task') {
    const taskId = String(action.payload.taskId ?? '');
    const task = scheduleStore.get(taskId);
    if (!task) throw new Error('找不到这条任务，可能已经被删掉了。');
    if (task.status !== 'open') throw new Error('这条任务已经不是待办了，没有改动。');
    const updated = scheduleStore.update({ id: taskId, status: 'done' });
    return {
      summary: `已完成任务「${updated.title}」。`,
      result: { id: updated.id, title: updated.title, status: updated.status },
    };
  }
  if (action.kind === 'reschedule_task') {
    const taskId = String(action.payload.taskId ?? '');
    const dueAt = String(action.payload.toDueAt ?? '');
    if (!dueAt) throw new Error('这条改期行动没有新时间。');
    const task = scheduleStore.get(taskId);
    if (!task) throw new Error('找不到这条任务，可能已经被删掉了。');
    if (task.status !== 'open') throw new Error('这条任务已经不是待办了，没有改动。');
    const updated = scheduleStore.update({ id: taskId, dueAt });
    const dueLabel = new Date(updated.dueAt ?? dueAt).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return {
      summary: `已把「${updated.title}」改到 ${dueLabel}。`,
      result: { id: updated.id, title: updated.title, dueAt: updated.dueAt },
    };
  }
  if (action.kind === 'delete_task') {
    const taskId = String(action.payload.taskId ?? '');
    const task = scheduleStore.get(taskId);
    if (!task) throw new Error('找不到这条任务，可能已经被删掉了。');
    scheduleStore.remove(taskId);
    return {
      summary: `已删除任务「${task.title}」。`,
      result: { id: task.id, title: task.title, deleted: true },
    };
  }
  if (action.kind === 'create_calendar_event') {
    const event = calendarStore.create(action.payload as unknown as CalendarEventInput);
    return {
      summary: `已创建日程「${event.title}」。`,
      result: { id: event.id, title: event.title, startAt: event.startAt },
    };
  }
  if (action.kind === 'update_calendar_event') {
    const eventId = String(action.payload.eventId ?? '');
    const event = calendarStore.get(eventId);
    if (!event) throw new Error('找不到这个日程，可能已经被删掉了。');
    const scopeRaw = action.payload.scope;
    if (
      event.recurrence !== 'none' &&
      (scopeRaw === undefined || scopeRaw === null || String(scopeRaw).trim() === '')
    ) {
      // 旧账本/旧提议没有范围时不能默认拆整个系列。
      throw new Error('这是重复日程，但这条行动没有说明作用范围，没有执行。');
    }
    const scope = String(scopeRaw ?? 'all') as CalendarEditScope;
    if (!['occurrence', 'following', 'all'].includes(scope)) {
      throw new Error('日程改动的作用范围无效，没有改动。');
    }
    const occurrenceStart =
      action.payload.occurrenceStart === undefined
        ? undefined
        : String(action.payload.occurrenceStart);
    if (event.recurrence !== 'none' && scope !== 'all' && !occurrenceStart) {
      throw new Error('缺少这次重复的开始时间，没有改动。');
    }
    const updated = calendarStore.update({
      id: eventId,
      scope: event.recurrence === 'none' ? 'all' : scope,
      ...(occurrenceStart && event.recurrence !== 'none' ? { occurrenceStart } : {}),
      ...(action.payload.newTitle === undefined
        ? {}
        : { title: String(action.payload.newTitle) }),
      ...(action.payload.startAt === undefined ? {} : { startAt: String(action.payload.startAt) }),
      ...(action.payload.endAt === undefined ? {} : { endAt: String(action.payload.endAt) }),
      ...(action.payload.notes === undefined
        ? {}
        : { notes: String(action.payload.notes) }),
      allDay: event.allDay,
    });
    return {
      summary: `已改好日程「${updated.title}」。`,
      result: {
        id: updated.id,
        masterId: updated.masterId,
        title: updated.title,
        startAt: updated.startAt,
        endAt: updated.endAt,
        scope: event.recurrence === 'none' ? 'all' : scope,
      },
    };
  }
  if (action.kind === 'delete_calendar_event') {
    const eventId = String(action.payload.eventId ?? '');
    const event = calendarStore.get(eventId);
    if (!event) throw new Error('找不到这个日程，可能已经被删掉了。');
    const scopeRaw = action.payload.scope;
    if (
      event.recurrence !== 'none' &&
      (scopeRaw === undefined || scopeRaw === null || String(scopeRaw).trim() === '')
    ) {
      throw new Error('这是重复日程，但这条行动没有说明作用范围，没有执行。');
    }
    const scope = String(scopeRaw ?? 'all') as CalendarEditScope;
    if (!['occurrence', 'following', 'all'].includes(scope)) {
      throw new Error('删除的作用范围无效，没有删除。');
    }
    const occurrenceStart =
      action.payload.occurrenceStart === undefined
        ? ''
        : String(action.payload.occurrenceStart);
    if (event.recurrence !== 'none' && scope !== 'all' && !occurrenceStart) {
      throw new Error('缺少这次重复的开始时间，没有删除。');
    }
    const resolvedScope: CalendarEditScope = event.recurrence === 'none' ? 'all' : scope;
    calendarStore.remove({
      id: eventId,
      scope: resolvedScope,
      occurrenceStart: resolvedScope === 'all' ? undefined : occurrenceStart,
    });
    const summary =
      resolvedScope === 'occurrence'
        ? `已删除「${event.title}」这一次。`
        : resolvedScope === 'following'
          ? `已删除「${event.title}」此后所有。`
          : `已删除日程「${event.title}」。`;
    return {
      summary,
      result: { id: eventId, title: event.title, scope: resolvedScope, deleted: true },
    };
  }
  if (action.kind === 'save_memory') {
    if (!settings.memoryEnabled) throw new Error('记忆已关闭，不能保存。');
    const payload = action.payload;
    const text = String(payload.text ?? '').trim();
    if (!text) throw new Error('记忆内容为空，没有保存。');
    const card = memoryStore.addCard({
      namespace: 'global/profile',
      module: 'chat',
      room: 'chat',
      sharePolicy: 'global',
      layer: 'semantic',
      kind: String(payload.kind ?? 'fact') as MemoryKind,
      text,
      subject: 'user',
      tags: Array.isArray(payload.tags) ? payload.tags.map((tag) => String(tag)) : [],
      context: '来自聊天里确认的行动',
      confidence: 0.9,
      sourceRefs: ['chat.action'],
      visibility: 'visible',
      sensitivity: payload.sensitivity === 'sensitive' ? 'sensitive' : 'normal',
      r18: Boolean(payload.r18),
      status: 'active',
    });
    return {
      summary: '已把这条记进记忆。',
      result: { id: card.id, status: card.status },
    };
  }
  throw new Error('这条行动无法执行。');
}

function publicSettings(
  settings: LabSettings,
): PublicSettings {
  const resolved = resolveApiKey();
  return {
    ...settings,
    periodLastStart: currentPeriodLastStart(settings),
    hasApiKey: Boolean(resolved.key),
    keySource: resolved.source,
    onboardingForce: process.env.PERSONA_ONBOARDING === 'force',
  };
}

function getPersonaText(): { text: string; path: string } {
  try {
    return { text: fs.readFileSync(PERSONA_FILE, 'utf8'), path: PERSONA_FILE };
  } catch {
    return {
      path: PERSONA_FILE,
      text: '# persona.md\n\n（未找到 persona.md。请把 persona.md 放在数据目录，或设置 PERSONA_PERSONA_FILE。）\n',
    };
  }
}

function patchFile(id: string): string {
  return path.join(PATCH_DIR, `${id}.json`);
}

function listPatches(): PersonaPatch[] {
  ensureDirs();
  const settings = loadSettings();
  const active = new Set(settings.activePatchIds);
  if (!fs.existsSync(PATCH_DIR)) return [];
  return fs
    .readdirSync(PATCH_DIR)
    .filter((name) => name.endsWith('.json'))
    .map((name) => {
      try {
        const patch = JSON.parse(fs.readFileSync(path.join(PATCH_DIR, name), 'utf8')) as PersonaPatch;
        return { ...patch, active: active.has(patch.id) };
      } catch {
        return null;
      }
    })
    .filter((item): item is PersonaPatch => Boolean(item))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function activePatches(): PersonaPatch[] {
  return listPatches().filter((patch) => patch.active);
}

function savePatch(proposal: PersonaPatchProposal, instruction: string): PersonaPatch {
  ensureDirs();
  const patch: PersonaPatch = {
    id: randomUUID(),
    title: proposal.title.trim() || '未命名 patch',
    summary: proposal.summary.trim(),
    rules: (Array.isArray(proposal.rules) ? proposal.rules : [])
      .map((rule) => String(rule).trim())
      .filter(Boolean)
      .slice(0, 12),
    examples: (Array.isArray(proposal.examples) ? proposal.examples : [])
      .map((example) => String(example).trim())
      .filter(Boolean)
      .slice(0, 6),
    instruction: instruction.trim(),
    createdAt: new Date().toISOString(),
    active: true,
  };
  writeJson(patchFile(patch.id), patch);
  const settings = loadSettings();
  if (!settings.activePatchIds.includes(patch.id)) settings.activePatchIds.push(patch.id);
  writeJson(SETTINGS_FILE, settings);
  return patch;
}

function deactivatePatch(patchId: string): LabSettings {
  const settings = loadSettings();
  settings.activePatchIds = settings.activePatchIds.filter((id) => id !== patchId);
  writeJson(SETTINGS_FILE, settings);
  return settings;
}

function activatePatch(patchId: string): LabSettings {
  const settings = loadSettings();
  if (fs.existsSync(patchFile(patchId)) && !settings.activePatchIds.includes(patchId)) {
    settings.activePatchIds.push(patchId);
    writeJson(SETTINGS_FILE, settings);
  }
  return settings;
}

function demoReply(text: string): string {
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
function localTimeReply(text: string): string | null {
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

function toHistory(history: ChatMessage[]): Array<{ role: 'user' | 'assistant'; content: string }> {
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
    .map((message) => ({ role: message.role, content: message.content.slice(0, 4000) }));
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface StreamToolCall {
  id: string;
  name: string;
  arguments: string;
}

async function streamDeepSeek(
  key: string,
  messages: Array<{ role: string; content: string }>,
  signal: AbortSignal,
  onChunk: (text: string) => void,
  kind = 'chat',
  options: {
    tools?: unknown[];
    onToolCalls?: (calls: StreamToolCall[]) => void;
  } = {},
): Promise<void> {
  const response = await fetch('https://api.deepseek.com/chat/completions', {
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
      ...(options.tools?.length ? { tools: options.tools, tool_choice: 'auto' } : {}),
    }),
    signal,
  });
  if (!response.ok) {
    const text = await response.text();
    // 老接口/不支持 tools 时退回普通聊天，避免整个聊天被工具拖垮。
    if (options.tools?.length) {
      await streamDeepSeek(key, messages, signal, onChunk, kind);
      return;
    }
    throw new Error(response.status === 401 ? 'API Key 无效。' : `DeepSeek 请求失败（${response.status}）：${text.slice(0, 300)}`);
  }
  if (!response.body) throw new Error('DeepSeek 没有返回可读取的流。');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let usageRaw: unknown = null;
  let output = '';
  let recorded = false;
  const toolCalls = new Map<number, StreamToolCall>();
  const recordUsage = (): void => {
    if (recorded) return;
    recorded = true;
    const normalized = normalizeUsage(usageRaw);
    const usage = normalized ?? estimateUsage(messages, output);
    try {
      usageStore.record({
        kind,
        model: 'deepseek-flash',
        usage,
        estimated: !normalized,
      });
      maybeWarnBudget();
    } catch (error) {
      // 记账失败不能反过来打断聊天。
      console.error('[usage] record failed:', error);
    }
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
            onChunk(delta.content);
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
    // 用户中途停止时也记一笔（没有 usage 就按已生成文本估算），避免“取消了就不花钱”。
    recordUsage();
  }
  const calls = [...toolCalls.values()].filter((call) => call.name);
  if (calls.length) options.onToolCalls?.(calls);
}

async function completeDeepSeek(
  key: string,
  messages: Array<{ role: string; content: string }>,
  options: {
    maxTokens?: number;
    jsonMode?: boolean;
    temperature?: number;
    usageKind?: string;
  } = {},
): Promise<string> {
  const response = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'deepseek-flash',
      messages,
      stream: false,
      max_tokens: options.maxTokens ?? 800,
      temperature: options.temperature ?? 0.5,
      thinking: { type: 'disabled' },
      ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(response.status === 401 ? 'API Key 无效。' : `DeepSeek 请求失败（${response.status}）：${text.slice(0, 300)}`);
  }
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: unknown;
  };
  const content = payload.choices?.[0]?.message?.content?.trim() ?? '';
  const normalized = normalizeUsage(payload.usage);
  try {
    usageStore.record({
      kind: options.usageKind ?? 'other',
      model: 'deepseek-flash',
      usage: normalized ?? estimateUsage(messages, content),
      estimated: !normalized,
    });
    maybeWarnBudget();
  } catch (error) {
    console.error('[usage] record failed:', error);
  }
  return content;
}

const MAX_BODY_BYTES = 5_000_000;

/** 带 HTTP 状态码的错误；顶层统一映射，避免所有请求体错误都变成 500。 */
class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * 请求体统一在这里过 schema：不合法直接 400，不再靠 `as SomeInput` 假类型。
 * 返回类型由调用方标注（schema 允许 extra 字段透传时，T 比 parse 输出更宽）。
 */
function parseBody<T>(schema: z.ZodTypeAny, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path?.length ? issue.path.join('.') : 'body';
    const message = issue?.message ?? '参数不合法';
    throw new HttpError(400, `参数不合法：${where} ${message}`.trim());
  }
  return parsed.data as T;
}

function readBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const fail = (error: Error): void => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    // Content-Length 已经超限时不必等客户端把整个 5MB+ 传完。
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      fail(new HttpError(413, `请求体超过 ${MAX_BODY_BYTES} 字节上限。`));
      req.resume();
      return;
    }
    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        // 不 destroy：先把剩余字节丢掉，让 413 能正常写回客户端；内存里只保留
        // 已收到的前 5MB，后续 chunk 不再入数组。
        chunks.length = 0;
        fail(new HttpError(413, `请求体超过 ${MAX_BODY_BYTES} 字节上限。`));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8');
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new HttpError(400, '请求体不是合法 JSON。'));
      }
    });
    req.on('error', (error) => fail(error instanceof Error ? error : new Error(String(error))));
    req.on('aborted', () => fail(new Error('请求被中断。')));
  });
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function backupData(): { path: string; createdAt: string; files: string[] } {
  const createdAt = new Date().toISOString();
  const dir = path.join(DATA_DIR, 'backups', `manual-${stamp()}`);
  fs.mkdirSync(dir, { recursive: true });

  // 让 SQLite 把 WAL 写回主库，再复制；复制期间 Node 单线程同步执行，不会夹着写。
  try {
    memoryStore.connection.exec('pragma wal_checkpoint(TRUNCATE)');
  } catch {
    // 有读者时 checkpoint 可能失败，仍继续复制主库 + WAL。
  }

  const files: string[] = [];
  const copyFile = (name: string): void => {
    const source = path.join(DATA_DIR, name);
    if (!fs.existsSync(source) || !fs.statSync(source).isFile()) return;
    fs.copyFileSync(source, path.join(dir, name));
    files.push(name);
  };
  const copyDir = (name: string): void => {
    const source = path.join(DATA_DIR, name);
    if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) return;
    fs.cpSync(source, path.join(dir, name), { recursive: true });
    files.push(`${name}/`);
  };

  copyDir('config');
  copyDir('memory');
  copyDir('learning');
  copyFile('persona.md');
  copyFile('chat.json');
  copyDir('chat-archive');
  copyFile('proactive.json');
  copyFile('scheduled.json');
  copyFile('memory.sqlite');
  copyFile('memory.sqlite-wal');
  copyFile('memory.sqlite-shm');
  // 刻意不复制 .env / logs / backups / cache：备份不应包含 Key 和旧备份。

  return { path: dir, createdAt, files };
}

function exportData(): { path: string; createdAt: string; bytes: number } {
  const createdAt = new Date().toISOString();
  const now = new Date();
  const rangeStart = new Date(now.getFullYear() - 10, 0, 1).toISOString();
  const rangeEnd = new Date(now.getFullYear() + 10, 0, 1).toISOString();
  const chat = loadChatHistory();
  const chatIds = new Set(chat.map((message) => message.id));
  const chatArchive = chatHistoryStore
    .archivedMessages()
    .filter((message) => !chatIds.has(message.id));
  const bundle = {
    version: 5,
    exportedAt: createdAt,
    settings: publicSettings(loadSettings()),
    preferences: loadPreferences(CONFIG_DIR),
    chat,
    chatArchive,
    proactive: proactiveStore.list(100),
    memory: memoryStore.snapshot(),
    schedule: scheduleStore.snapshot(),
    calendar: calendarStore.list(rangeStart, rangeEnd),
    cycle: cycleSnapshot(),
    notes: noteSnapshot(),
    language: {
      settings: languageStore.settings(),
      decks: languageStore.decks().filter((deck) => !deck.builtin),
      cards: languageStore.listCards(),
    },
    actions: actionSnapshot(100),
    learning: learningStore.snapshot(),
    usage: usageStore.snapshot(dailyBudgetCny()),
  };
  const dir = path.join(DATA_DIR, 'exports');
  const file = path.join(dir, `persona-export-${stamp()}.json`);
  const text = `${JSON.stringify(bundle, null, 2)}\n`;
  writeJsonAtomic(file, bundle);
  return { path: file, createdAt, bytes: Buffer.byteLength(text, 'utf8') };
}

function clearChatHistory(): void {
  // 只清当前窗口；归档仍在，但 clearedAt 会挡住“加载更早”和导出。
  chatHistoryStore.clear();
}

function openDataDir(): void {
  const command =
    process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(command, [DATA_DIR], { detached: true, stdio: 'ignore' });
  child.unref();
}

function json(res: http.ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function sse(res: http.ServerResponse, data: unknown): void {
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

function mimeType(file: string): string {
  const ext = path.extname(file).toLowerCase();
  return (
    {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.ico': 'image/x-icon',
    }[ext] ?? 'application/octet-stream'
  );
}

function serveStatic(res: http.ServerResponse, pathname: string): void {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  let decoded: string;
  try {
    decoded = decodeURIComponent(safePath);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }
  const root = path.resolve(RENDERER_DIR);
  const target = path.resolve(root, `.${decoded}`);
  const relative = path.relative(root, target);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  let file = target;
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(RENDERER_DIR, 'index.html');
  }
  if (!fs.existsSync(file)) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('还没有构建前端。请先运行 npm run build。');
    return;
  }
  res.writeHead(200, { 'Content-Type': mimeType(file), 'Cache-Control': 'no-store' });
  sendFileStream(res, file);
}

/**
 * 把本地文件流式发给浏览器：读失败必须自己收尾，否则 createReadStream 的
 * 未处理 'error' 会变成 uncaught exception，直接把 sidecar 带走。
 */
function sendFileStream(
  res: http.ServerResponse,
  file: string,
  options?: { start?: number; end?: number },
): void {
  const stream = options ? fs.createReadStream(file, options) : fs.createReadStream(file);
  stream.on('error', () => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });
  res.on('close', () => {
    if (!stream.destroyed) stream.destroy();
  });
  stream.pipe(res);
}

function localMimeType(file: string): string {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.m4a') return 'audio/mp4';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.png') return 'image/png';
  return 'application/octet-stream';
}

/** 只允许访问真题根目录下的文件，防止把任意本地路径当静态资源。 */
function isUnderRoot(file: string, root: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(file));
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/** 本地真题音频/PDF：只读、支持 Range，播放器才能拖动进度。 */
function serveLocalFile(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  file: string,
): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(file);
  } catch {
    json(res, 404, { error: '文件不存在，可能移动了目录。' });
    return;
  }
  if (!stat.isFile()) {
    json(res, 404, { error: '不是一个文件。' });
    return;
  }
  const size = stat.size;
  const headers: http.OutgoingHttpHeaders = {
    'Content-Type': localMimeType(file),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=0',
  };
  const range = typeof req.headers.range === 'string' ? req.headers.range : '';
  if (!range) {
    res.writeHead(200, { ...headers, 'Content-Length': size });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    sendFileStream(res, file);
    return;
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match) {
    res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` });
    res.end();
    return;
  }
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Number(match[2]) : size - 1;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    end < start ||
    start >= size
  ) {
    res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` });
    res.end();
    return;
  }
  const safeEnd = Math.min(end, size - 1);
  res.writeHead(206, {
    ...headers,
    'Content-Length': safeEnd - start + 1,
    'Content-Range': `bytes ${start}-${safeEnd}/${size}`,
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  sendFileStream(res, file, { start, end: safeEnd });
}

async function handleChat(req: http.IncomingMessage, res: http.ServerResponse, input: ChatSendInput): Promise<void> {
  // 时间/日期问题本地直接答，不把“现在几点”交给模型推断。
  const timeReply = localTimeReply(input.text);
  // 先在本地处理“30 分钟后提醒我”这类请求；成功时直接确认，不调模型，避免模型
  // 一边说“我做不到”一边应用其实已经排好了。
  let scheduling: { reply: string } | null = null;
  if (!timeReply) {
    try {
      scheduling = handleSchedulingMessage(input.text, scheduledStore);
    } catch {
      scheduling = { reply: '这次没安排上，稍后再试。' };
    }
  }

  const settings = loadSettings();
  const key = resolveApiKey().key;
  const persona = getPersonaText().text;
  const preferences = loadPreferences(CONFIG_DIR);
  const controller = new AbortController();
  // 先登记 controller 并发 SSE 头，天气请求再慢也能被“停止”取消；
  // 否则离线时每条消息都要等满 8 秒，期间 /api/cancel 找不到 controller。
  controllers.set(input.requestId, controller);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    const weather =
      !timeReply &&
      !scheduling &&
      key &&
      !settings.demoMode &&
      preferences.weatherEnabled &&
      preferences.city
        ? await ensureWeather(DATA_DIR, preferences.city)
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
      const topicHint = wantsTopic(input.text) ? randomTopicHint() : undefined;
      const experienceLines = learningStore
        .activeExperiences(5)
        .map((experience) => experience.text);
      const memoryLines = settings.memoryEnabled
        ? memoryStore.promptLines(input.text, settings)
        : [];
      const moduleLines = [
        ...calendarStore.summaryLines(),
        ...scheduleStore.summaryLines(),
        ...focusStore.summaryLines(),
        ...languageStore.summaryLines(),
        ...cyclePromptLines(settings, cycleStore.list()),
      ];
      // 只从 visible() 里挑；隐藏随记连候选都不参与；R18 关闭时露骨内容一律不注入。
      const noteLines = notePromptLines(noteStore.visible(), input.text, {
        r18Enabled: settings.r18Enabled,
      });
      const actionLines = actionStore.recentConfirmed(5).map(actionLedgerLine);
      const tools = chatToolDefinitions(settings);
      const correctionLines = languageStore.chatCorrectionLines();
      const systemPrompt = [
        buildSystemPrompt(
          persona,
          settings,
          activePatches(),
          topicHint,
          weatherLines,
          experienceLines,
          memoryLines,
          moduleLines,
          noteLines,
          actionLines,
        ),
        ...(correctionLines.length ? ['', ...correctionLines] : []),
      ].join('\n');
      const messages = [
        {
          role: 'system',
          content: systemPrompt,
        },
        ...toHistory(input.history),
        { role: 'user', content: input.text },
      ];
      if (budgetBlocked()) throw budgetError();
      await streamDeepSeek(
        key,
        messages,
        controller.signal,
        (text) => sse(res, { type: 'chunk', text }),
        'chat',
        {
          tools,
          onToolCalls: (calls) => {
            if (controller.signal.aborted) return;
            const context = actionContext();
            const actions: ActionRecord[] = [];
            for (const call of calls.slice(0, 3)) {
              const normalized = normalizeToolCall(call.name, call.arguments, settings, context);
              actions.push(
                normalized.ok
                  ? actionStore.propose(normalized.draft)
                  : actionStore.recordFailure(normalized.kind, normalized.error),
              );
            }
            if (actions.length) sse(res, { type: 'tool_proposal', actions });
          },
        },
      );
    }
    sse(res, { type: 'done' });
  } catch (error) {
    if (controller.signal.aborted) sse(res, { type: 'done' });
    else sse(res, { type: 'error', error: error instanceof Error ? error.message : String(error) });
  } finally {
    controllers.delete(input.requestId);
    res.end();
  }
}

/**
 * 只接受本机 Host。浏览器里的恶意网页即使通过 DNS rebinding 解析到 127.0.0.1，
 * Host 仍是攻击者域名，不能直接操作本地服务。
 */
function hostAllowed(req: http.IncomingMessage): boolean {
  const host = req.headers.host;
  if (!host) return false;
  try {
    const hostname = new URL(`http://${host}`).hostname.toLowerCase();
    return hostname === '127.0.0.1' || hostname === 'localhost';
  } catch {
    return false;
  }
}

/** 实际监听端口；PORT=0 时由 listen 回调写回，Origin 校验用得到。 */
let listeningPort = Number(process.env.PORT) || 4173;

/**
 * 允许的来源：本机页面、Tauri 的本地页面（tauri://localhost 或 http(s)://tauri.localhost）。
 * 本机 http Origin 必须命中本服务自己的端口，避免本机其它 Web 服务/页面跨端口读写 API。
 * 没有 Origin 的请求（curl / 同源 GET）放行；带 Origin 的跨站请求一律拒绝。
 */
function originAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol === 'tauri:') return parsed.hostname === 'localhost';
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const hostname = parsed.hostname.toLowerCase();
    if (hostname === 'tauri.localhost') return true;
    if (hostname !== '127.0.0.1' && hostname !== 'localhost') return false;
    const port = parsed.port
      ? Number(parsed.port)
      : parsed.protocol === 'https:'
        ? 443
        : 80;
    return port === listeningPort;
  } catch {
    return false;
  }
}

function applyCors(res: http.ServerResponse, origin: string | undefined): void {
  if (origin && originAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
}

/** 发布版要求 token；开发版没设 token 时直接放行。 */
function apiTokenOk(req: http.IncomingMessage, url: URL): boolean {
  if (!API_TOKEN) return true;
  const header = req.headers['x-persona-token'];
  const value = Array.isArray(header) ? header[0] : header;
  if (typeof value === 'string' && value === API_TOKEN) return true;
  // EventSource 不能设置 header，桌宠/主窗口订阅 /api/events 时用 query 传。
  return url.searchParams.get('token') === API_TOKEN;
}

async function handleApi(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<void> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;

  if (!originAllowed(origin)) {
    json(res, 403, { error: 'Origin 不被允许。' });
    return;
  }
  // 桌宠页是 tauri:// 来源，需要能跨源读取 /api/focus 等 JSON；只回显白名单 Origin。
  applyCors(res, origin);
  if (method === 'OPTIONS') {
    applyCors(res, origin);
    res.writeHead(204, {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Persona-Token',
      'Access-Control-Max-Age': '600',
    });
    res.end();
    return;
  }
  if (!apiTokenOk(req, url)) {
    json(res, 401, { error: '缺少或错误的本地 API token。' });
    return;
  }
  if (method === 'POST') {
    const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
    if (!contentType.startsWith('application/json')) {
      json(res, 415, { error: 'POST 请求必须是 application/json。' });
      return;
    }
  }

  if (method === 'GET' && p === '/api/health') {
    json(res, 200, { ok: true, pid: process.pid });
    return;
  }

  if (method === 'POST' && p === '/api/backup') {
    json(res, 200, backupData());
    return;
  }
  if (method === 'GET' && p === '/api/export') {
    json(res, 200, exportData());
    return;
  }
  if (method === 'POST' && p === '/api/chat/history/clear') {
    clearChatHistory();
    json(res, 200, { ok: true });
    return;
  }
  if (method === 'POST' && p === '/api/open-data') {
    openDataDir();
    json(res, 200, { ok: true });
    return;
  }
  if (method === 'GET' && p === '/api/settings') {
    json(res, 200, publicSettings(loadSettings()));
    return;
  }
  if (method === 'GET' && p === '/api/usage') {
    // 兜底：模型调用刚跨过 80% 时通常 recordUsage 已提醒；页面主动刷新用量时再补一次，
    // 仍由 SQLite 的“当天已提醒”保证每天只发一条。
    maybeWarnBudget();
    json(res, 200, usageStore.snapshot(dailyBudgetCny()));
    return;
  }
  if (method === 'POST' && p === '/api/settings') {
    const body = parseBody<SettingsSaveInput>(SettingsSaveSchema, await readBody(req));
    const saved = saveSettings(body);
    json(res, 200, publicSettings(saved));
    return;
  }
  if (method === 'POST' && p === '/api/onboarding/reset') {
    // 只重置引导版本：不删聊天/记忆/Key；前端不会立刻弹，重启后启动检查才会显示。
    const settings = loadSettings();
    writeJson(SETTINGS_FILE, { ...settings, onboardingVersion: 0 });
    json(res, 200, publicSettings(loadSettings()));
    return;
  }
  if (method === 'POST' && p === '/api/clear-key') {
    apiKey = null;
    json(res, 200, publicSettings(loadSettings()));
    return;
  }
  if (method === 'GET' && p === '/api/persona') {
    json(res, 200, getPersonaText());
    return;
  }
  if (method === 'GET' && p === '/api/preferences') {
    json(res, 200, loadPreferences(CONFIG_DIR));
    return;
  }
  if (method === 'POST' && p === '/api/preferences') {
    const body = await readBody(req);
    json(res, 200, savePreferences(CONFIG_DIR, body));
    return;
  }
  if (method === 'POST' && p === '/api/appearance') {
    const body = (await readBody(req)) as Partial<ThemeSettings>;
    const preferences = loadPreferences(CONFIG_DIR);
    const saved = savePreferences(CONFIG_DIR, { ...preferences, theme: body });
    json(res, 200, saved.theme);
    return;
  }
  if (method === 'GET' && p === '/api/weather/search') {
    const places = await searchPlaces(DATA_DIR, url.searchParams.get('q') ?? '');
    json(res, 200, { places });
    return;
  }
  if (method === 'GET' && p === '/api/weather') {
    const preferences = loadPreferences(CONFIG_DIR);
    if (!preferences.weatherEnabled || !preferences.city) {
      json(res, 200, { report: null });
      return;
    }
    const report = await ensureWeather(
      DATA_DIR,
      preferences.city,
      15 * 60 * 1000,
      url.searchParams.get('force') === '1',
    );
    json(res, 200, { report });
    return;
  }
  if (method === 'GET' && p === '/api/proactive') {
    const limit = Number(url.searchParams.get('limit')) || 20;
    json(res, 200, { messages: proactiveStore.list(Math.min(Math.max(limit, 1), 100)) });
    return;
  }
  if (method === 'GET' && p === '/api/events') {
    const headers: http.OutgoingHttpHeaders = {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    };
    if (origin && originAllowed(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers.Vary = 'Origin';
    }
    res.writeHead(200, headers);
    proactiveStore.subscribe(res);
    return;
  }
  if (method === 'POST' && p === '/api/chat') {
    const input = parseBody<ChatSendInput>(ChatSendSchema, await readBody(req));
    await handleChat(req, res, input);
    return;
  }
  if (method === 'POST' && p === '/api/cancel') {
    const body = (await readBody(req)) as { requestId?: string };
    if (body.requestId) controllers.get(body.requestId)?.abort();
    json(res, 200, { cancelled: Boolean(body.requestId) });
    return;
  }
  if (method === 'GET' && p === '/api/chat/history') {
    const before = url.searchParams.get('before') ?? '';
    const beforeId = url.searchParams.get('beforeId') ?? '';
    const limit = Number(url.searchParams.get('limit') ?? '');
    if (before && Number.isFinite(Date.parse(before))) {
      json(
        res,
        200,
        chatHistoryStore.pageBefore(new Date(Date.parse(before)).toISOString(), beforeId, limit),
      );
      return;
    }
    const messages = loadChatHistory();
    json(res, 200, {
      messages,
      hasMore: chatHistoryStore.hasEarlier(messages[0]),
    });
    return;
  }
  if (method === 'POST' && p === '/api/chat/history') {
    const body = parseBody<{ messages: unknown[] }>(ChatHistorySaveSchema, await readBody(req));
    const saved = saveChatHistory(body.messages);
    json(res, 200, { ok: true, count: saved.length });
    return;
  }
  if (method === 'POST' && p === '/api/feedback') {
    const input = (await readBody(req)) as FeedbackInput;
    if (!clampText(input.userText, 2000) || !clampText(input.reply, 4000)) {
      json(res, 400, { error: '反馈缺少用户原话或回复。' });
      return;
    }
    if (isSensitiveFeedback(input)) {
      json(res, 200, { skipped: true, reason: 'sensitive' });
      return;
    }
    const moment = learningStore.appendMoment(input);
    json(res, 200, { moment });
    return;
  }
  if (method === 'GET' && p === '/api/learning') {
    json(res, 200, learningStore.snapshot());
    return;
  }
  if (method === 'POST' && p === '/api/learning/consolidate') {
    const settings = loadSettings();
    const key = resolveApiKey().key;
    if (!key || settings.demoMode) {
      json(res, 400, { error: '需要真实 API Key；演示模式不能整理经验。' });
      return;
    }
    if (budgetBlocked()) {
      json(res, 429, { error: budgetError().message });
      return;
    }
    const result = await consolidateLearning({
      store: learningStore,
      personaText: getPersonaText().text,
      settings,
      complete: (prompt) =>
        completeDeepSeek(
          key,
          [
            { role: 'system', content: '你是严格的经验复盘器。只输出 JSON。' },
            { role: 'user', content: prompt },
          ],
          { jsonMode: true, maxTokens: 1000, temperature: 0.3, usageKind: 'learning.consolidate' },
        ),
    });
    json(res, 200, result);
    return;
  }
  if (method === 'POST' && p === '/api/learning/compare') {
    const input = (await readBody(req)) as CompareReplyInput;
    const userText = clampText(input.userText, 2000);
    const reply = clampText(input.reply, 4000);
    if (!userText || !reply) {
      json(res, 400, { error: '对比缺少用户原话或原回复。' });
      return;
    }
    if (isSensitiveFeedback({ userText, reply, signal: 'dislike' })) {
      json(res, 200, { skipped: true, reason: 'sensitive' });
      return;
    }
    const settings = loadSettings();
    const key = resolveApiKey().key;
    if (!key || settings.demoMode) {
      json(res, 200, { alternative: demoReply(userText), demo: true });
      return;
    }
    if (budgetBlocked()) {
      json(res, 429, { error: budgetError().message });
      return;
    }
    const experienceLines = learningStore
      .activeExperiences(5)
      .map((experience) => experience.text);
    const basePrompt = buildSystemPrompt(
      getPersonaText().text,
      settings,
      activePatches(),
      undefined,
      undefined,
      experienceLines,
    );
    const systemPrompt = [
      basePrompt,
      '',
      '【本轮重写】',
      `用户刚说：${userText}`,
      `你上一版回复：${reply}`,
      '请再写一版：保持人设、长度和信息量，不要重复上一版的开头/句式；不要解释你在重写，不要提“对比/上一版”。',
    ].join('\n');
    const alternative = await completeDeepSeek(
      key,
      [
        { role: 'system', content: systemPrompt },
        ...toHistory(input.history ?? []),
        { role: 'user', content: userText },
      ],
      { maxTokens: 450, temperature: 0.9, usageKind: 'learning.compare' },
    );
    if (!alternative.trim()) {
      json(res, 502, { error: '没有生成出对比回复。' });
      return;
    }
    json(res, 200, { alternative: alternative.trim() });
    return;
  }
  if (method === 'GET' && p === '/api/memory') {
    json(res, 200, memoryStore.snapshot());
    return;
  }
  if (method === 'POST' && p === '/api/memory/rebuild') {
    json(res, 200, memoryStore.rebuild());
    return;
  }
  if (method === 'POST' && p === '/api/memory/context') {
    const input = (await readBody(req)) as MemoryContextInput;
    json(
      res,
      200,
      memoryStore.contextPack({
        module: String(input.module || 'chat'),
        query: String(input.query || ''),
        room: input.room ? String(input.room) : undefined,
      }),
    );
    return;
  }
  if (method === 'POST' && p === '/api/memory/demo') {
    const input = (await readBody(req)) as { text?: unknown };
    const eventId = `demo.note:${randomUUID()}`;
    demoMemoryClient.ingest({
      id: eventId,
      kind: 'demo.note',
      occurredAt: new Date().toISOString(),
      payload: { text: String(input.text ?? 'demo 事件：模块接入验证') },
    });
    json(res, 200, { eventId });
    return;
  }
  if (method === 'POST' && p === '/api/memory/update') {
    const input = (await readBody(req)) as MemoryUpdateInput;
    try {
      json(
        res,
        200,
        memoryStore.updateCard(input.id, input.action, {
          text: input.text,
          visibility: input.visibility,
          sensitivity: input.sensitivity,
        }),
      );
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p === '/api/focus') {
    json(res, 200, focusStore.state());
    return;
  }
  if (method === 'POST' && p === '/api/focus/start') {
    const input = (await readBody(req)) as FocusStartInput;
    try {
      const task = input.taskId ? scheduleStore.get(String(input.taskId)) : null;
      if (input.taskId && (!task || task.status !== 'open')) {
        json(res, 400, { error: '绑定的任务不存在或已经完成。' });
        return;
      }
      // 有日程任务时以任务标题快照为准；没有时允许用内置常用任务标签绑定。
      const taskTitle = task ? task.title : normalizeFocusTaskTitle(input.taskTitle);
      json(res, 200, focusStore.start(input, taskTitle));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/focus/pause') {
    try {
      json(res, 200, focusStore.pause());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/focus/resume') {
    try {
      json(res, 200, focusStore.resume());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/focus/finish') {
    const input = (await readBody(req)) as FocusFinishInput;
    try {
      json(res, 200, focusStore.finish(input));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p === '/api/schedule') {
    json(res, 200, scheduleStore.snapshot());
    return;
  }
  if (method === 'POST' && p === '/api/schedule/create') {
    const input = (await readBody(req)) as TaskCreateInput;
    try {
      scheduleStore.create(input);
      json(res, 200, scheduleStore.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/schedule/update') {
    const input = (await readBody(req)) as TaskUpdateInput;
    try {
      scheduleStore.update(input);
      json(res, 200, scheduleStore.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/schedule/delete') {
    const input = (await readBody(req)) as { id?: unknown };
    const id = String(input.id ?? '');
    if (!id) {
      json(res, 400, { error: '缺少任务 id。' });
      return;
    }
    scheduleStore.remove(id);
    json(res, 200, scheduleStore.snapshot());
    return;
  }
  if (method === 'GET' && p === '/api/calendar') {
    const now = Date.now();
    const start = url.searchParams.get('start') ?? new Date(now - 45 * 86400000).toISOString();
    const end = url.searchParams.get('end') ?? new Date(now + 45 * 86400000).toISOString();
    const snapshot = calendarStore.list(start, end);
    // 经期是虚拟日程：按历次历史记录 + 中位数预测生成，不写 calendar_events。
    snapshot.events.push(...cycleCalendarEvents(loadSettings(), cycleStore.list(), start, end));
    snapshot.events.sort((a, b) => a.occurrenceStart.localeCompare(b.occurrenceStart));
    json(res, 200, snapshot);
    return;
  }
  if (method === 'POST' && p === '/api/calendar/create') {
    const input = (await readBody(req)) as CalendarEventInput;
    try {
      json(res, 200, calendarStore.create(input));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/calendar/update') {
    const input = (await readBody(req)) as CalendarEventUpdateInput;
    try {
      json(res, 200, calendarStore.update(input));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/calendar/delete') {
    const input = (await readBody(req)) as CalendarEventDeleteInput;
    const id = String(input.id ?? '');
    if (!id) {
      json(res, 400, { error: '缺少日程 id。' });
      return;
    }
    calendarStore.remove({
      id,
      scope: input.scope,
      occurrenceStart: input.occurrenceStart,
    });
    json(res, 200, { ok: true });
    return;
  }
  if (method === 'POST' && p === '/api/calendar/categories') {
    const input = (await readBody(req)) as { categories?: CalendarCategory[] };
    json(res, 200, calendarStore.saveCategories(Array.isArray(input.categories) ? input.categories : []));
    return;
  }
  if (method === 'GET' && p === '/api/cycle') {
    json(res, 200, cycleSnapshot());
    return;
  }
  if (method === 'POST' && p === '/api/cycle/create') {
    const input = (await readBody(req)) as CyclePeriodInput;
    try {
      cycleStore.add(input);
      persistLegacyPeriodStart();
      json(res, 200, cycleSnapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/cycle/update') {
    const input = (await readBody(req)) as CyclePeriodUpdateInput;
    try {
      cycleStore.update(input);
      persistLegacyPeriodStart();
      json(res, 200, cycleSnapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/cycle/delete') {
    const input = (await readBody(req)) as { id?: unknown };
    const id = String(input.id ?? '');
    if (!id) {
      json(res, 400, { error: '缺少经期记录 id。' });
      return;
    }
    try {
      cycleStore.remove(id);
      persistLegacyPeriodStart();
      json(res, 200, cycleSnapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/cycle/clear') {
    cycleStore.clear();
    persistLegacyPeriodStart();
    json(res, 200, cycleSnapshot());
    return;
  }
  if (method === 'GET' && p === '/api/notes') {
    json(res, 200, noteSnapshot());
    return;
  }
  if (method === 'POST' && p === '/api/notes/create') {
    const input = (await readBody(req)) as NoteCreateInput;
    try {
      noteStore.create(input);
      json(res, 200, noteSnapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/notes/update') {
    const input = (await readBody(req)) as NoteUpdateInput;
    try {
      noteStore.update(input);
      json(res, 200, noteSnapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/notes/delete') {
    const input = (await readBody(req)) as { id?: unknown };
    const id = String(input.id ?? '');
    if (!id) {
      json(res, 400, { error: '缺少随记 id。' });
      return;
    }
    try {
      noteStore.remove(id);
      json(res, 200, noteSnapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p === '/api/language') {
    json(res, 200, languageStore.snapshot());
    return;
  }
  if (method === 'GET' && p === '/api/language/phrasebank') {
    json(res, 200, {
      phrases: PHRASEBANK_WORDS.map((word) => ({
        id: word.lemma,
        section: word.tags[1] ?? 'Academic',
        fn: word.tags[2] ?? '',
        cue: word.meaning,
        pattern: word.lemma,
        example: word.example,
      })),
    });
    return;
  }
  if (method === 'GET' && p === '/api/language/state') {
    const now = new Date();
    const snapshot = languageStore.snapshot(now);
    json(res, 200, {
      ...snapshot,
      queue: languageStore.queue(now, 'due'),
      groups: languageStore.groups(now),
      today: languageStore.today(now),
      cards: languageStore.listCards('', snapshot.settings.deck),
      serverNow: now.toISOString(),
    });
    return;
  }
  if (method === 'POST' && p === '/api/language/settings') {
    const input = (await readBody(req)) as LanguageSettings;
    try {
      languageStore.saveSettings({ ...input, configured: true });
      json(res, 200, languageStore.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p === '/api/language/queue') {
    const now = new Date();
    const rawMode = url.searchParams.get('mode') ?? 'due';
    const mode: LanguageQueueMode =
      rawMode === 'extra' || rawMode === 'review' || rawMode === 'weak' ? rawMode : 'due';
    const rawGroup = Number(url.searchParams.get('group'));
    const group = Number.isFinite(rawGroup) && rawGroup > 0 ? rawGroup : undefined;
    const deck = url.searchParams.get('deck') ?? undefined;
    json(res, 200, {
      cards: languageStore.queue(now, mode, group, deck),
      stats: languageStore.stats(now, deck),
      serverNow: now.toISOString(),
    });
    return;
  }

  if (method === 'GET' && p === '/api/language/groups') {
    json(res, 200, { groups: languageStore.groups(), serverNow: new Date().toISOString() });
    return;
  }
  if (method === 'POST' && p === '/api/language/review') {
    const input = parseBody<{ cardId: string; rating: LanguageRating }>(
      LanguageReviewSchema,
      await readBody(req),
    );
    try {
      json(res, 200, languageStore.review(input.cardId, input.rating));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/language/add') {
    const input = (await readBody(req)) as LanguageAddInput;
    try {
      languageStore.addWord(input);
      json(res, 200, languageStore.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/language/import') {
    const input = (await readBody(req)) as { words?: unknown; text?: unknown; deck?: unknown };
    try {
      const result = languageStore.importWords(input);
      json(res, 200, { ...result, snapshot: languageStore.snapshot() });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }

  if (method === 'POST' && p === '/api/language/import/preview') {
    const input = (await readBody(req)) as {
      text?: unknown;
      deck?: unknown;
      file?: { name?: unknown; base64?: unknown };
    };
    try {
      let text = String(input.text ?? '');
      if (!text.trim() && input.file) {
        const name = String(input.file.name ?? '').toLowerCase();
        if (!name.endsWith('.xlsx')) {
          json(res, 400, { error: '只支持 .xlsx；.xls 请先另存为 .xlsx 或 CSV。' });
          return;
        }
        const base64 = String(input.file.base64 ?? '');
        if (!base64) {
          json(res, 400, { error: '没有读到文件内容。' });
          return;
        }
        if (base64.length > 4_000_000) {
          json(res, 400, { error: '这个 .xlsx 太大了（超过约 3MB）；请缩小表格或另存 CSV。' });
          return;
        }
        const buffer = Buffer.from(base64, 'base64');
        const parsed = xlsxToTsv(buffer);
        text = parsed.text;
        if (parsed.truncated) {
          json(res, 400, { error: '表格超过 2000 行，请先拆分或另存 CSV 再导入。' });
          return;
        }
      }
      if (!text.trim()) {
        json(res, 400, { error: '没有可预览的内容。' });
        return;
      }
      json(res, 200, languageStore.previewImport(text, input.deck ? String(input.deck) : undefined));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }

  if (method === 'POST' && p === '/api/language/decks') {
    const input = (await readBody(req)) as {
      name?: unknown;
      description?: unknown;
      language?: unknown;
    };
    try {
      const deck = languageStore.createDeck(input);
      json(res, 200, { deck, snapshot: languageStore.snapshot() });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/language/decks/update') {
    const input = (await readBody(req)) as {
      id?: unknown;
      name?: unknown;
      description?: unknown;
    };
    try {
      const deck = languageStore.updateDeck(input);
      json(res, 200, { deck, snapshot: languageStore.snapshot() });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/language/decks/delete') {
    const input = (await readBody(req)) as { id?: unknown };
    try {
      languageStore.removeDeck(String(input.id ?? ''));
      json(res, 200, languageStore.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p === '/api/language/cards') {
    const query = url.searchParams.get('query') ?? '';
    json(res, 200, {
      cards: languageStore.listCards(query, languageStore.settings().deck),
      serverNow: new Date().toISOString(),
    });
    return;
  }
  if (method === 'POST' && p === '/api/language/delete') {
    const input = (await readBody(req)) as { id?: unknown };
    const id = String(input.id ?? '');
    if (!id) {
      json(res, 400, { error: '缺少词卡 id。' });
      return;
    }
    try {
      languageStore.removeCard(id);
      json(res, 200, languageStore.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p === '/api/language/today') {
    json(res, 200, languageStore.today());
    return;
  }
  if (method === 'GET' && p === '/api/language/materials') {
    const language: LanguageId =
      url.searchParams.get('language') === 'ja'
        ? 'ja'
        : url.searchParams.get('language') === 'en'
          ? 'en'
          : languageStore.settings().language;
    json(res, 200, { materials: languageStore.materials(language) });
    return;
  }
  if (method === 'POST' && p === '/api/language/materials/complete') {
    const input = (await readBody(req)) as {
      id?: unknown;
      understood?: unknown;
      listened?: unknown;
    };
    const hasUnderstood = input.understood !== undefined && input.understood !== null;
    const listened = input.listened === true;
    if (!hasUnderstood && !listened) {
      json(res, 400, { error: '至少要标记“听过”或理解程度。' });
      return;
    }
    if (hasUnderstood && ![0, 1, 2].includes(Number(input.understood))) {
      json(res, 400, { error: '理解程度只能是 0/1/2。' });
      return;
    }
    try {
      const id = String(input.id ?? '');
      let material = languageStore.material(id);
      if (!material) throw new Error('没有找到这段材料。');
      if (listened) material = languageStore.markListened(id);
      if (hasUnderstood) {
        material = languageStore.markMaterial(id, Number(input.understood) as LanguageUnderstanding);
      }
      json(res, 200, { material });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p === '/api/language/listening') {
    if (languageStore.settings().language !== 'en') {
      json(res, 400, { error: '听力仿真只对英语词表开放。' });
      return;
    }
    json(res, 200, {
      drills: listListeningDrills(),
      attempts: languageStore.listListeningAttempts(10),
      serverNow: new Date().toISOString(),
    });
    return;
  }
  if (method === 'POST' && p === '/api/language/listening/check') {
    const input = (await readBody(req)) as { drillId?: unknown; answers?: unknown };
    if (languageStore.settings().language !== 'en') {
      json(res, 400, { error: '听力仿真只对英语词表开放。' });
      return;
    }
    const answers =
      input.answers && typeof input.answers === 'object' && !Array.isArray(input.answers)
        ? (input.answers as Record<string, unknown>)
        : {};
    try {
      const result = checkListeningDrill(String(input.drillId ?? ''), answers);
      const attempt: LanguageListeningAttempt = {
        id: randomUUID(),
        drillId: result.drillId,
        title: result.title,
        score: result.score,
        total: result.total,
        createdAt: new Date().toISOString(),
      };
      languageStore.saveListeningAttempt(attempt);
      json(res, 200, { result, attempt });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p === '/api/ielts/library') {
    try {
      json(res, 200, ieltsLibrary.snapshot(url.searchParams.get('refresh') === '1'));
    } catch (error) {
      json(res, 500, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/ielts/root') {
    const input = (await readBody(req)) as { root?: unknown };
    try {
      json(res, 200, ieltsLibrary.setRoot(String(input.root ?? '')));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p.startsWith('/api/ielts/audio/')) {
    const id = decodeURIComponent(p.slice('/api/ielts/audio/'.length));
    const file = ieltsLibrary.audioFile(id);
    if (!file || !isUnderRoot(file, ieltsLibrary.rootDir())) {
      json(res, 404, { error: '没有找到这段音频。' });
      return;
    }
    serveLocalFile(req, res, file);
    return;
  }
  if (method === 'GET' && p.startsWith('/api/ielts/pdf/')) {
    const id = decodeURIComponent(p.slice('/api/ielts/pdf/'.length));
    const file = ieltsLibrary.pdfFile(id);
    if (!file || !isUnderRoot(file, ieltsLibrary.rootDir())) {
      json(res, 404, { error: '没有找到这份 PDF。' });
      return;
    }
    serveLocalFile(req, res, file);
    return;
  }
  if (method === 'GET' && p === '/api/ielts/page') {
    const book = Number(url.searchParams.get('book'));
    const test = Number(url.searchParams.get('test'));
    const page = Number(url.searchParams.get('page'));
    if (
      ![15, 16, 17, 18, 19, 20].includes(book) ||
      ![1, 2, 3, 4].includes(test) ||
      !Number.isInteger(page) ||
      page < 1 ||
      page > 200
    ) {
      json(res, 400, { error: '页码参数不对。' });
      return;
    }
    const file = path.join(DATA_DIR, 'ielts-pages', `${book}-${test}`, `${page}.png`);
    if (!fs.existsSync(file)) {
      json(res, 404, { error: '这页图还没生成；请先运行雅思页导入脚本。' });
      return;
    }
    serveLocalFile(req, res, file);
    return;
  }
  if (method === 'POST' && p === '/api/ielts/check') {
    const input = (await readBody(req)) as {
      book?: unknown;
      test?: unknown;
      answers?: unknown;
      saveAttempt?: unknown;
    };
    const book = Number(input.book);
    const test = Number(input.test);
    if (![15, 16, 17, 18, 19, 20].includes(book) || ![1, 2, 3, 4].includes(test)) {
      json(res, 400, { error: '册号或 Test 号不对。' });
      return;
    }
    const answers =
      input.answers && typeof input.answers === 'object' && !Array.isArray(input.answers)
        ? (input.answers as Record<string, unknown>)
        : {};
    try {
      const result: IeltsCheckResult = gradeIeltsAnswers(book, test, answers);
      const attempt: IeltsAttempt = {
        id: randomUUID(),
        book,
        test,
        score: result.score,
        total: 40,
        note: '',
        sections: result.sectionScores,
        autoGraded: true,
        createdAt: new Date().toISOString(),
      };
      // “只重做错题”是局部练习，不是完整模考；默认不写 attempt，避免把低分算进复盘。
      const saveAttempt = input.saveAttempt !== false;
      if (saveAttempt) languageStore.saveIeltsAttempt(attempt);
      json(res, 200, { result, attempt: saveAttempt ? attempt : null });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/ielts/reading/check') {
    const input = (await readBody(req)) as {
      book?: unknown;
      test?: unknown;
      answers?: unknown;
    };
    const book = Number(input.book);
    const test = Number(input.test);
    if (![15, 16, 17, 18, 19, 20].includes(book) || ![1, 2, 3, 4].includes(test)) {
      json(res, 400, { error: '册号或 Test 号不对。' });
      return;
    }
    const answers =
      input.answers && typeof input.answers === 'object' && !Array.isArray(input.answers)
        ? (input.answers as Record<string, unknown>)
        : {};
    try {
      const result: IeltsReadingCheckResult = gradeIeltsReading(book, test, answers);
      const attempt: IeltsReadingAttempt = {
        id: randomUUID(),
        book,
        test,
        score: result.score,
        total: 40,
        passageScores: result.sectionScores,
        band: result.band,
        createdAt: new Date().toISOString(),
      };
      languageStore.saveIeltsReadingAttempt(attempt);
      json(res, 200, { result, attempt });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/ielts/attempts') {
    const input = (await readBody(req)) as {
      book?: unknown;
      test?: unknown;
      score?: unknown;
      note?: unknown;
      sections?: unknown;
      autoGraded?: unknown;
    };
    const book = Number(input.book);
    const test = Number(input.test);
    const score = Number(input.score);
    if (![15, 16, 17, 18, 19, 20, 21, 22].includes(book) || ![1, 2, 3, 4].includes(test)) {
      json(res, 400, { error: '册号或 Test 号不对。' });
      return;
    }
    if (!Number.isFinite(score) || score < 0 || score > 40) {
      json(res, 400, { error: '听力分数只能是 0–40。' });
      return;
    }
    const sections =
      Array.isArray(input.sections) && input.sections.length === 4
        ? input.sections.map((value) => {
            const number = Number(value);
            return Number.isFinite(number) ? Math.max(0, Math.min(10, Math.round(number))) : 0;
          })
        : undefined;
    const attempt: IeltsAttempt = {
      id: randomUUID(),
      book,
      test,
      score: Math.round(score),
      total: 40,
      note: clampText(input.note, 300),
      sections,
      autoGraded: input.autoGraded === true,
      createdAt: new Date().toISOString(),
    };
    languageStore.saveIeltsAttempt(attempt);
    json(res, 200, { attempt });
    return;
  }
  if (method === 'GET' && p === '/api/ielts/attempts') {
    json(res, 200, { attempts: languageStore.listIeltsAttempts(20) });
    return;
  }
  if (method === 'GET' && p === '/api/ielts/reading/attempts') {
    json(res, 200, { attempts: languageStore.listIeltsReadingAttempts(20) });
    return;
  }
  if (method === 'GET' && p === '/api/ielts/writing/drafts') {
    json(res, 200, { drafts: languageStore.listIeltsDrafts() });
    return;
  }
  if (method === 'POST' && p === '/api/ielts/writing/draft') {
    const input = (await readBody(req)) as {
      book?: unknown;
      test?: unknown;
      task?: unknown;
      text?: unknown;
    };
    const book = Number(input.book);
    const test = Number(input.test);
    const task = Number(input.task);
    if (
      ![15, 16, 17, 18, 19, 20].includes(book) ||
      ![1, 2, 3, 4].includes(test) ||
      (task !== 1 && task !== 2)
    ) {
      json(res, 400, { error: '册号、Test 号或 Task 号不对。' });
      return;
    }
    const draft = languageStore.saveIeltsDraft({
      key: '',
      book,
      test,
      task: task as 1 | 2,
      text: clampText(input.text, 20_000),
      updatedAt: '',
    });
    json(res, 200, { draft });
    return;
  }
  if (method === 'POST' && p === '/api/ielts/writing/review') {
    const input = (await readBody(req)) as {
      book?: unknown;
      test?: unknown;
      task?: unknown;
      text?: unknown;
    };
    const book = Number(input.book);
    const test = Number(input.test);
    if (
      ![15, 16, 17, 18, 19, 20].includes(book) ||
      ![1, 2, 3, 4].includes(test) ||
      Number(input.task ?? 2) !== 2
    ) {
      json(res, 400, { error: '只批改 Task 2，册号或 Test 号也不对。' });
      return;
    }
    const info = ieltsWritingPrompt(book, test, 2);
    if (!info) {
      json(res, 400, { error: '这套没有可批改的 Task 2 题面文字。' });
      return;
    }
    const text = clampText(input.text, 20_000).trim();
    if (countEnglishWords(text) < 50) {
      json(res, 400, { error: '至少写 50 个英文单词再提交批改。' });
      return;
    }
    const settings = loadSettings();
    const key = resolveApiKey().key;
    if (!key || settings.demoMode) {
      json(res, 400, {
        error: '写作批改要调用模型，先在设置里填 API Key（并关闭演示模式）。',
      });
      return;
    }
    if (budgetBlocked()) {
      json(res, 429, { error: budgetError().message });
      return;
    }
    try {
      const modelPrompt = ieltsWritingPromptForModel(info, text);
      const raw = await completeDeepSeek(
        key,
        [
          { role: 'system', content: modelPrompt.system },
          { role: 'user', content: modelPrompt.user },
        ],
        { jsonMode: true, maxTokens: 2400, temperature: 0.3, usageKind: 'language.ielts-writing' },
      );
      const review = parseIeltsWritingReview(raw, info, text);
      languageStore.saveIeltsWriting(review);
      json(res, 200, { review });
    } catch (error) {
      json(res, 502, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p === '/api/ielts/writing/reviews') {
    const limit = Number(url.searchParams.get('limit')) || 20;
    json(res, 200, { reviews: languageStore.listIeltsWritings(limit) });
    return;
  }
  if (method === 'GET' && p === '/api/ielts/wrong') {
    json(res, 200, { wrongs: ieltsWrong.list() });
    return;
  }
  if (method === 'POST' && p === '/api/ielts/wrong') {
    const input = (await readBody(req)) as { wrongs?: unknown };
    if (!Array.isArray(input.wrongs)) {
      json(res, 400, { error: 'wrongs 必须是数组。' });
      return;
    }
    const wrongs = ieltsWrong.save(input.wrongs as IeltsWrongQuestion[]);
    json(res, 200, { wrongs });
    return;
  }
  if (method === 'GET' && p === '/api/hainan/state') {
    json(res, 200, hainanStore.snapshot());
    return;
  }
  if (method === 'GET' && p === '/api/hainan/mos/page') {
    const number = Number(url.searchParams.get('n'));
    if (!Number.isInteger(number) || number < 1 || number > 13) {
      json(res, 400, { error: '页码不对。' });
      return;
    }
    const file = path.join(DATA_DIR, 'hainan', 'mos', 'pages', `${number}.png`);
    if (!fs.existsSync(file)) {
      json(res, 404, { error: '这页模考题图还没导入；请先同步海南课程资料。' });
      return;
    }
    serveLocalFile(req, res, file);
    return;
  }
  if (method === 'GET' && p === '/api/hainan/mos/audio') {
    const file = path.join(DATA_DIR, 'hainan', 'mos', 'listening.wav');
    if (!fs.existsSync(file)) {
      json(res, 404, { error: 'MOS 听力音频还没导入。' });
      return;
    }
    serveLocalFile(req, res, file);
    return;
  }
  if (method === 'POST' && p === '/api/hainan/mos/grade') {
    const input = (await readBody(req)) as {
      reading?: unknown;
      listening?: unknown;
    };
    const reading =
      input.reading && typeof input.reading === 'object' && !Array.isArray(input.reading)
        ? (input.reading as Record<string, unknown>)
        : {};
    const listening =
      input.listening && typeof input.listening === 'object' && !Array.isArray(input.listening)
        ? (input.listening as Record<string, unknown>)
        : {};
    const result = gradeHainanMos({ reading, listening });
    const attempt = newHainanMosAttempt(result);
    hainanStore.saveAttempt(attempt);
    json(res, 200, { result, attempt });
    return;
  }
  if (method === 'POST' && p === '/api/hainan/mos/draft') {
    const input = (await readBody(req)) as { text?: unknown };
    hainanStore.saveDraft(String(input.text ?? ''));
    json(res, 200, { state: hainanStore.snapshot() });
    return;
  }
  if (method === 'POST' && p === '/api/hainan/mos/writing') {
    const input = (await readBody(req)) as { text?: unknown };
    hainanStore.saveWriting(String(input.text ?? ''));
    json(res, 200, { state: hainanStore.snapshot() });
    return;
  }
  if (method === 'POST' && p === '/api/hainan/assessment') {
    const input = (await readBody(req)) as {
      id?: unknown;
      date?: unknown;
      score?: unknown;
    };
    hainanStore.saveAssessment(
      String(input.id ?? ''),
      String(input.date ?? ''),
      String(input.score ?? ''),
    );
    json(res, 200, { state: hainanStore.snapshot() });
    return;
  }
  if (method === 'GET' && p === '/api/language/output/prompt') {
    const language: LanguageId =
      url.searchParams.get('language') === 'ja'
        ? 'ja'
        : url.searchParams.get('language') === 'en'
          ? 'en'
          : languageStore.settings().language;
    const variant = Number(url.searchParams.get('variant')) || 0;
    json(res, 200, { prompt: pickOutputPrompt(language, variant) });
    return;
  }
  if (method === 'POST' && p === '/api/language/output') {
    const input = (await readBody(req)) as {
      language?: unknown;
      prompt?: unknown;
      text?: unknown;
    };
    const language: LanguageId = input.language === 'ja' ? 'ja' : 'en';
    const text = clampText(input.text, 6000).trim();
    if (!text || text.length < (language === 'ja' ? 10 : 20)) {
      json(res, 400, {
        error: language === 'ja' ? '至少写 10 个字符再提交。' : '至少写一两句完整的英文再提交。',
      });
      return;
    }
    const prompt =
      normalizeOutputPrompt(input.prompt, language) ??
      pickOutputPrompt(language, 0, new Date());
    const base: LanguageOutput = {
      id: randomUUID(),
      language,
      prompt,
      text,
      feedback: null,
      createdAt: new Date().toISOString(),
    };
    const settings = loadSettings();
    const key = resolveApiKey().key;
    if (!key || settings.demoMode) {
      languageStore.saveOutput(base);
      json(res, 200, { output: base, graded: false });
      return;
    }
    if (budgetBlocked()) {
      json(res, 429, { error: budgetError().message });
      return;
    }
    try {
      const modelPrompt = outputPromptForModel(prompt, text);
      const raw = await completeDeepSeek(
        key,
        [
          { role: 'system', content: modelPrompt.system },
          { role: 'user', content: modelPrompt.user },
        ],
        { jsonMode: true, maxTokens: 1000, temperature: 0.4, usageKind: 'language.output' },
      );
      const output: LanguageOutput = { ...base, feedback: parseOutputFeedback(raw) };
      languageStore.saveOutput(output);
      json(res, 200, { output, graded: true });
    } catch (error) {
      json(res, 502, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p === '/api/language/outputs') {
    const language: LanguageId =
      url.searchParams.get('language') === 'ja'
        ? 'ja'
        : url.searchParams.get('language') === 'en'
          ? 'en'
          : languageStore.settings().language;
    const limit = Number(url.searchParams.get('limit')) || 5;
    json(res, 200, { outputs: languageStore.listOutputs(language, limit) });
    return;
  }
  if (method === 'POST' && p === '/api/language/errors') {
    const input = (await readBody(req)) as {
      original?: unknown;
      suggestion?: unknown;
      reason?: unknown;
    };
    try {
      const result = languageStore.addError({
        original: String(input.original ?? ''),
        suggestion: String(input.suggestion ?? ''),
        reason: input.reason === undefined ? '' : String(input.reason),
      });
      json(res, 200, result);
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p === '/api/language/errors') {
    json(res, 200, { errors: languageStore.errors() });
    return;
  }
  if (method === 'GET' && p === '/api/language/weekly') {
    const language: LanguageId =
      url.searchParams.get('language') === 'ja'
        ? 'ja'
        : url.searchParams.get('language') === 'en'
          ? 'en'
          : languageStore.settings().language;
    json(res, 200, languageStore.weekly(language));
    return;
  }
  if (method === 'POST' && p === '/api/language/weekly/archive') {
    const settings = languageStore.settings();
    const summary = languageStore.weekly(settings.language);
    const languageName = settings.language === 'ja' ? '日语' : '英语';
    try {
      languageMemoryClient.ingest({
        id: `language.weekly:${randomUUID()}`,
        kind: 'language.weekly',
        occurredAt: new Date().toISOString(),
        payload: { ...summary, languageName },
      });
      json(res, 200, {
        saved: true,
        message: `本周${languageName}复盘已写入记忆候选；到设置 → 记忆里批准后才会被检索。`,
      });
    } catch (error) {
      json(res, 500, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }

  if (method === 'POST' && p === '/api/language/reading/generate') {
    const input = (await readBody(req)) as { level?: unknown };
    const level = normalizeReadingLevel(input.level);
    if (languageStore.settings().deck !== 'ielts') {
      json(res, 400, { error: '阅读/写作目前只对雅思词表开放；先在右栏切到「雅思」。' });
      return;
    }
    const settings = loadSettings();
    const key = resolveApiKey().key;
    if (!key || settings.demoMode) {
      const exercise = builtinReading(level);
      languageStore.saveReading(exercise);
      json(res, 200, { exercise });
      return;
    }
    if (budgetBlocked()) {
      json(res, 429, { error: budgetError().message });
      return;
    }
    try {
      const prompt = readingPrompt(level);
      const raw = await completeDeepSeek(
        key,
        [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
        { jsonMode: true, maxTokens: 1400, temperature: 0.8, usageKind: 'language.reading' },
      );
      const exercise = parseReading(raw, level);
      languageStore.saveReading(exercise);
      json(res, 200, { exercise });
    } catch (error) {
      json(res, 502, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/language/reading/check') {
    const input = (await readBody(req)) as { id?: unknown; answers?: unknown };
    const exercise = languageStore.getReading(String(input.id ?? ''));
    if (!exercise) {
      json(res, 404, { error: '这篇阅读题已经不在了，请重新生成。' });
      return;
    }
    const answers = Array.isArray(input.answers) ? input.answers : [];
    json(res, 200, checkReading(exercise, answers as Array<number | null>));
    return;
  }
  if (method === 'GET' && p === '/api/language/writing/prompt') {
    if (languageStore.settings().deck !== 'ielts') {
      json(res, 400, { error: '阅读/写作目前只对雅思词表开放；先在右栏切到「雅思」。' });
      return;
    }
    json(res, 200, { prompt: pickWritingPrompt(url.searchParams.get('topic') ?? undefined) });
    return;
  }
  if (method === 'POST' && p === '/api/language/writing/feedback') {
    const input = (await readBody(req)) as LanguageWritingFeedbackInput;
    if (languageStore.settings().deck !== 'ielts') {
      json(res, 400, { error: '阅读/写作目前只对雅思词表开放；先在右栏切到「雅思」。' });
      return;
    }
    const text = clampText(input.text, 20_000).trim();
    if (!text || text.length < 40) {
      json(res, 400, { error: '至少写一两句完整的英文再提交。' });
      return;
    }
    const rawPrompt = (input.prompt ?? {}) as Partial<LanguageWritingFeedbackInput['prompt']>;
    const prompt =
      rawPrompt && typeof rawPrompt.prompt === 'string' && rawPrompt.prompt.trim()
        ? {
            id: String(rawPrompt.id ?? 'custom').slice(0, 60),
            title: String(rawPrompt.title ?? '自定义题目').slice(0, 80),
            prompt: rawPrompt.prompt.slice(0, 2000),
            tips: Array.isArray(rawPrompt.tips)
              ? rawPrompt.tips.map((tip) => String(tip).slice(0, 120)).slice(0, 5)
              : [],
            minWords: Math.max(40, Math.min(800, Number(rawPrompt.minWords) || 250)),
          }
        : pickWritingPrompt();
    const settings = loadSettings();
    const key = resolveApiKey().key;
    if (!key || settings.demoMode) {
      json(res, 400, {
        error: '写作批改要调用模型，先在设置里填 API Key（并关闭演示模式）；阅读可以先看内置短文。',
      });
      return;
    }
    if (budgetBlocked()) {
      json(res, 429, { error: budgetError().message });
      return;
    }
    try {
      const modelPrompt = writingPromptForModel(prompt, text);
      const raw = await completeDeepSeek(
        key,
        [
          { role: 'system', content: modelPrompt.system },
          { role: 'user', content: modelPrompt.user },
        ],
        { jsonMode: true, maxTokens: 2200, temperature: 0.4, usageKind: 'language.writing' },
      );
      const feedback = parseWritingFeedback(raw, prompt, text);
      languageStore.saveWriting(feedback);
      json(res, 200, { feedback });
    } catch (error) {
      json(res, 502, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p === '/api/language/writings') {
    const limit = Number(url.searchParams.get('limit')) || 5;
    json(res, 200, { writings: languageStore.listWritings(limit) });
    return;
  }
  if (method === 'GET' && p === '/api/actions') {
    const limit = Number(url.searchParams.get('limit')) || 20;
    json(res, 200, actionSnapshot(limit));
    return;
  }
  if (method === 'POST' && p === '/api/actions/confirm') {
    const input = parseBody<{ id: string }>(ActionConfirmSchema, await readBody(req));
    const id = input.id;
    const action = actionStore.get(id);
    if (!action) {
      json(res, 404, { error: '找不到这条行动，可能已经被清理了。' });
      return;
    }
    // 先原子地占用这条行动：重复确认/重试不会再执行一次副作用。
    const started = actionStore.beginConfirm(action.id);
    if (!started) {
      json(res, 400, { error: '这个行动已经处理过了。' });
      return;
    }
    try {
      const { summary, result } = executeAction(started);
      const updated = actionStore.markConfirmed(started.id, result);
      const payload: ActionConfirmResult = { action: updated, message: summary };
      json(res, 200, payload);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      let updated: ActionRecord | null = null;
      try {
        updated = actionStore.markFailed(started.id, message);
      } catch {
        // 状态已经被改过就不再覆盖。
      }
      json(res, 400, updated ? { error: message, action: updated } : { error: message });
    }
    return;
  }
  if (method === 'POST' && p === '/api/actions/cancel') {
    const input = parseBody<{ id: string }>(ActionCancelSchema, await readBody(req));
    const id = input.id;
    try {
      actionStore.markCancelled(id);
      json(res, 200, actionSnapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'POST' && p === '/api/memory/extract') {
    const input = (await readBody(req)) as MemoryExtractInput;
    const settings = loadSettings();
    if (!settings.memoryEnabled) {
      json(res, 400, { error: '记忆已关闭；先在设置 → 记忆里打开。' });
      return;
    }
    const key = resolveApiKey().key;
    if (!key || settings.demoMode) {
      json(res, 400, { error: '需要真实 API Key 才能整理记忆。' });
      return;
    }
    if (budgetBlocked()) {
      json(res, 429, { error: budgetError().message });
      return;
    }
    if (extractingMemory) {
      json(res, 409, { error: '正在整理记忆，稍后再试。' });
      return;
    }
    const supplied = Array.isArray(input.messages) ? input.messages : [];
    const messages = (
      supplied.length ? supplied : loadChatHistory().slice(-12)
    ).filter(
      (message) =>
        message &&
        (message.role === 'user' || message.role === 'assistant') &&
        Boolean(message.content) &&
        !message.proactive &&
        !message.content.startsWith('[错误]'),
    );
    const safeMessages = settings.r18Enabled
      ? messages
      : messages.filter((message) => !looksSexual(message.content));
    if (!settings.r18Enabled && input.instruction && looksSexual(input.instruction)) {
      json(res, 200, {
        added: 0,
        cards: [],
        message: 'R18 关闭，跳过含性内容的整理。',
      });
      return;
    }
    if (!input.instruction && safeMessages.length < 2) {
      json(res, 200, {
        added: 0,
        cards: [],
        message:
          !settings.r18Enabled && messages.some((message) => looksSexual(message.content))
            ? 'R18 关闭，跳过含性内容的整理。'
            : '还没有足够聊天可以整理。',
      });
      return;
    }
    extractingMemory = true;
    try {
      const existing = memoryStore.listCards();
      const raw = await completeDeepSeek(
        key,
        [
          { role: 'system', content: '你是严格的记忆整理器。只输出 JSON。' },
          {
            role: 'user',
            content: buildMemoryExtractionPrompt({
              messages: safeMessages,
              existing,
              settings,
              instruction: input.instruction,
            }),
          },
        ],
        { jsonMode: true, maxTokens: 1200, temperature: 0.2, usageKind: 'memory.extract' },
      );
      const parsed = parseMemoryExtraction(raw, safeMessages, existing, settings);
      const added = parsed
        .filter((card) => !memoryStore.hasDuplicate(card.text))
        .map((card) => memoryStore.addCard(card));
      memoryStore.setLastExtractAt(new Date().toISOString());
      json(res, 200, {
        added: added.length,
        cards: added,
        message: added.length ? `新增 ${added.length} 条记忆。` : '这次没有新的记忆。',
      });
    } finally {
      extractingMemory = false;
    }
    return;
  }
  if (method === 'POST' && p === '/api/learning/update') {
    const input = (await readBody(req)) as ExperienceUpdateInput;
    try {
      json(res, 200, learningStore.update(input));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (method === 'GET' && p === '/api/debug/patches') {
    json(res, 200, listPatches());
    return;
  }
  if (method === 'POST' && p === '/api/debug/propose') {
    const input = (await readBody(req)) as DebugProposeInput;
    const settings = loadSettings();
    const key = resolveApiKey().key;
    if (!key || settings.demoMode) {
      await delay(500);
      json(res, 200, demoProposal(input.instruction));
      return;
    }
    if (budgetBlocked()) {
      json(res, 429, { error: budgetError().message });
      return;
    }
    const raw = await completeDeepSeek(
      key,
      [
        {
          role: 'system',
          content: buildPatchProposalPrompt({
            personaText: getPersonaText().text,
            settings,
            active: activePatches(),
            instruction: input.instruction,
            selectedMessage: input.selectedMessage,
          }),
        },
        { role: 'user', content: input.instruction },
      ],
      { jsonMode: true, maxTokens: 900, temperature: 0.4, usageKind: 'debug.propose' },
    );
    json(res, 200, parseProposal(raw, input.instruction));
    return;
  }
  if (method === 'POST' && p === '/api/debug/preview') {
    const input = (await readBody(req)) as DebugPreviewInput;
    const settings = loadSettings();
    const key = resolveApiKey().key;
    const persona = getPersonaText().text;
    const active = activePatches();
    const samples = (Array.isArray(input.samples) ? input.samples : [])
      .map((sample) => String(sample).trim())
      .filter(Boolean)
      .slice(0, 4);
    if (samples.length === 0) {
      json(res, 400, { error: '至少给一条预览样例。' });
      return;
    }
    if (!key || settings.demoMode) {
      json(res, 200, {
        samples: samples.map((sample) => ({
          input: sample,
          before: demoReply(sample),
          after: `${demoReply(sample)}\n（演示 patch 已套用：${input.proposal.title}）`,
        })),
      });
      return;
    }
    if (budgetBlocked()) {
      json(res, 429, { error: budgetError().message });
      return;
    }
    const result = { samples: [] as Array<{ input: string; before: string; after: string }> };
    for (const sample of samples) {
      const before = await completeDeepSeek(
        key,
        [
          { role: 'system', content: buildSystemPrompt(persona, settings, active) },
          { role: 'user', content: sample },
        ],
        { maxTokens: 220, temperature: 0.6, usageKind: 'debug.preview' },
      );
      const after = await completeDeepSeek(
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
    return;
  }
  if (method === 'POST' && p === '/api/debug/apply') {
    const input = (await readBody(req)) as DebugApplyInput;
    const patch = savePatch(input.proposal, input.instruction);
    json(res, 200, {
      patch,
      settings: publicSettings(loadSettings()),
      patches: listPatches(),
    });
    return;
  }
  if (method === 'POST' && p === '/api/debug/revert') {
    const input = (await readBody(req)) as DebugRevertInput;
    deactivatePatch(input.patchId);
    json(res, 200, {
      settings: publicSettings(loadSettings()),
      patches: listPatches(),
    });
    return;
  }
  if (method === 'POST' && p === '/api/debug/activate') {
    const input = (await readBody(req)) as DebugRevertInput;
    const settings = activatePatch(input.patchId);
    json(res, 200, {
      settings: publicSettings(settings),
      patches: listPatches(),
    });
    return;
  }

  json(res, 404, { error: 'Not found' });
}

function openBrowser(url: string): void {
  const [command, args]: [string, string[]] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '""', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.log(`没能自动打开浏览器，请手动访问 ${url}`));
  child.unref();
}

const server = http.createServer((req, res) => {
  void (async () => {
    try {
      if (!hostAllowed(req)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
        return;
      }
      serveStatic(res, url.pathname);
    } catch (error) {
      if (!res.headersSent) {
        const status = error instanceof HttpError ? error.status : 500;
        json(res, status, { error: error instanceof Error ? error.message : String(error) });
      } else {
        res.end();
      }
    }
  })();
});

if (PARENT_PID > 0) {
  const timer = setInterval(() => {
    try {
      process.kill(PARENT_PID, 0);
    } catch {
      process.exit(0);
    }
  }, 2000);
  timer.unref();
}

server.listen(PORT, '127.0.0.1', () => {
  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : PORT;
  listeningPort = actualPort;
  const url = `http://127.0.0.1:${actualPort}`;
  console.log(`Persona Lab (web) is running at ${url}`);
  console.log(`PERSONA_HUB_PORT=${actualPort}`);
  console.log(`PERSONA_HUB_DATA=${DATA_DIR}`);
  if (process.env.NO_OPEN !== '1') {
    openBrowser(url);
  }
});

startScheduler({
  dataDir: DATA_DIR,
  configDir: CONFIG_DIR,
  store: proactiveStore,
  getSettings: loadSettings,
  getPeriods: () => cycleStore.list(),
});
startNetworkMonitor({ configDir: CONFIG_DIR, store: proactiveStore });
startScheduledMessages({ store: scheduledStore, proactive: proactiveStore });
learningStore.prune();
startMemoryWorker(memoryStore, memoryEnabled);

const focusTimer = setInterval(() => {
  try {
    focusStore.tick();
  } catch {
    // 倒计时自动结束失败时保留会话，下一次 tick 再试。
  }
}, 5000);
focusTimer.unref();

const taskTimer = setInterval(() => {
  try {
    for (const task of scheduleStore.takeDueReminders()) {
      proactiveStore.append('reminder', scheduleStore.reminderText(task));
    }
  } catch {
    // 任务提醒失败时静默，下一轮再试。
  }
}, 15_000);
taskTimer.unref();

const calendarTimer = setInterval(() => {
  try {
    for (const item of calendarStore.takeDueReminders()) {
      proactiveStore.append('reminder', calendarStore.reminderText(item.event, item.kind));
    }
  } catch {
    // 日历提醒失败时静默，下一轮再试。
  }
}, 20_000);
calendarTimer.unref();
