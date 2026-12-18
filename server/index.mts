import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  type ChatStreamContext,
  type RecordChatUsage,
} from './chat-stream.ts';
import {
  FAMILY_ROLE_OPTIONS,
  isFamilyRoleAllowed,
  type ChatMessage,
  type FamilyRole,
  type CalendarEditScope,
  type CalendarEventInput,
  type CycleSnapshot,
  type ActionRecord,
  type ActionSnapshot,
  type MemoryKind,
  type NoteSnapshot,
  type TaskCreateInput,
  type LanguageDeckUpdateInput,
  type LanguageId,
  type LabSettings,
  type PersonaPatch,
  type PersonaPatchProposal,
  type PublicSettings,
  type SettingsSaveInput,
  type ThemeSettings,
  type UserGender,
} from '../src/shared/types.ts';
import { loadPreferences, savePreferences } from './preferences.ts';
import { ensureWeather, searchPlaces } from './weather.ts';
import { ProactiveStore } from './proactive.ts';
import { startScheduler } from './scheduler.ts';
import { startNetworkMonitor } from './network.ts';
import { ScheduledStore, startScheduledMessages } from './scheduled.ts';
import { LearningStore } from './learning.ts';
import { MemoryStore } from './memory.ts';
import { MemoryRooms } from './memory-rooms.ts';
import { MemoryClient } from './memory-client.ts';
import { demoModule } from './modules/demo.ts';
import { focusModule } from './modules/focus.ts';
import { scheduleModule } from './modules/schedule.ts';
import { calendarModule } from './modules/calendar.ts';
import { languageModule } from './modules/language.ts';
import { writingModule } from './modules/writing.ts';
import { notesModule } from './modules/notes.ts';
import { planModule } from './modules/plan.ts';
import { startMemoryWorker } from './memory-worker.ts';
import { FocusStore } from './focus-store.ts';
import { PlanStore } from './plan-store.ts';
import { planDateKey } from './plan-store.ts';
import { generatePlanDraft, generateStageDraft } from './plan-ai.ts';
import { ChatHistoryStore, normalizeChatRetention } from './chat-history.ts';
import { ScheduleStore } from './schedule-store.ts';
import { CalendarStore } from './calendar-store.ts';
import { CycleStore } from './cycle-store.ts';
import { NoteStore } from './note-store.ts';
import { NoteMemory } from './note-memory.ts';
import { WritingStore } from './writing-store.ts';
import { LanguageStore } from './language-store.ts';
import { IeltsLibrary } from './ielts-library.ts';
import { IeltsWritingCorpusStore } from './ielts-writing-corpus.ts';
import { IeltsWrongStore } from './ielts-wrong.ts';
import { HainanStore } from './hainan-store.ts';
import { HttpError } from './errors.ts';
import { json } from './http.ts';
import { handleActionsRoute } from './routes/actions.ts';
import { handleCalendarRoute } from './routes/calendar.ts';
import { handleLanguageStoreRoute } from './routes/language.ts';
import { handleLanguageAiRoute } from './routes/language-ai.ts';
import { handleChatRoute } from './routes/chat.ts';
import { AgentRuntime } from './agent-runtime.ts';
import { handleAgentRoute } from './routes/agent.ts';
import { handleContentRoute } from './routes/content.ts';
import { handleDataRoute } from './routes/data.ts';
import { handleDebugRoute } from './routes/debug.ts';
import { handleFocusRoute } from './routes/focus.ts';
import { handleHainanRoute } from './routes/hainan.ts';
import { handleIeltsRoute } from './routes/ielts.ts';
import { handleLearningRoute } from './routes/learning.ts';
import { handleMemoryRoute } from './routes/memory.ts';
import { handleNotesRoute } from './routes/notes.ts';
import { handlePlanRoute } from './routes/plan.ts';
import { handleWritingRoute } from './routes/writing.ts';
import { handleProactiveRoute } from './routes/proactive.ts';
import { handleScheduleRoute } from './routes/schedule.ts';
import { handleCycleRoute } from './routes/cycle.ts';
import { clampText } from './text.ts';
import {
  applyPendingRestore,
  autoBackupIfDue,
  createBackup,
  listBackups,
  stageRestore,
} from './backup.ts';
import { ActionStore } from './action-store.ts';
import {
  type ActionContext,
} from './actions.ts';
import { readJsonFile, writeJsonAtomic } from './json-file.ts';
import {
  migrateOnboardingVersion,
  normalizeOnboardingVersion,
} from './onboarding.ts';
import { UsageStore } from './usage-store.ts';
import { describeUpstreamError, fetchWithRetry } from './upstream.ts';
import { budgetState, estimateUsage, normalizeUsage } from './usage.ts';
import { buildBudgetWarning } from './budget-alert.ts';
import { cycleReminders, cycleState, isDateKey } from './cycle.ts';

const PORT = (() => {
  const value = Number(process.env.PORT);
  return Number.isInteger(value) && value >= 0 ? value : 4173;
})();
/**
 * 发布版由 Tauri 每次启动生成并注入；设置后所有 /api 请求都要带 token
 * （EventSource 不能带 header，所以也接受 ?token=）。开发版不设，保持原行为。
 */
const API_TOKEN = String(process.env.PERSONA_API_TOKEN ?? '').trim();
const API_TOKEN_REQUIRED = process.env.PERSONA_API_TOKEN_REQUIRED === '1';
if (API_TOKEN_REQUIRED && !API_TOKEN) {
  console.error('PERSONA_API_TOKEN_REQUIRED=1，但没有提供 PERSONA_API_TOKEN；拒绝以无认证模式启动。');
  process.exit(1);
}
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
/** 公开仓库只带示例；个人 persona.md 留在数据目录，不进安装包。 */
const PERSONA_EXAMPLE_FILE = path.resolve(
  process.env.PERSONA_PERSONA_EXAMPLE_FILE ?? path.join(ROOT, 'persona.example.md'),
);
const RENDERER_DIR = path.resolve(
  process.env.PERSONA_WEB_ROOT ?? path.join(ROOT, 'out', 'renderer'),
);
const PARENT_PID = Number(process.env.PERSONA_PARENT_PID) || 0;
let restoredSnapshot = false;
// 恢复请求必须在任何 store 打开数据库/读文件之前应用（见 server/backup.ts）。
try {
  const restore = applyPendingRestore(DATA_DIR);
  restoredSnapshot = Boolean(restore && 'restored' in restore);
  if (restore && 'error' in restore) console.error('[restore]', restore.error);
  else if (restore && 'restored' in restore) console.log(`[restore] ${restore.restored}`);
} catch (error) {
  console.error('[restore] failed:', error);
}
const proactiveStore = new ProactiveStore(path.join(DATA_DIR, 'proactive.json'));
const scheduledStore = new ScheduledStore(path.join(DATA_DIR, 'scheduled.json'));
const learningStore = new LearningStore(LEARNING_DIR);
const memoryStore = new MemoryStore(DATA_DIR);
const usageStore = new UsageStore(memoryStore);
const memoryEnabled = (): boolean => loadSettings().memoryEnabled;
const dailyBudgetCny = (): number => loadSettings().dailyBudgetCny;
const budgetBlocked = (): boolean =>
  budgetState(usageStore.todayCostCny(), dailyBudgetCny()).blocked;
const memoryRooms = new MemoryRooms({
  store: memoryStore,
  cacheFile: path.join(CONFIG_DIR, 'memory-summaries.json'),
  resolveKey: () => ({ key: resolveApiKey().key }),
  isDemoMode: () => loadSettings().demoMode,
  budgetBlocked,
  complete: completeDeepSeek,
});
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
const writingMemoryClient = new MemoryClient(memoryStore, writingModule, memoryEnabled);
const notesMemoryClient = new MemoryClient(memoryStore, notesModule, memoryEnabled);
const planMemoryClient = new MemoryClient(memoryStore, planModule, memoryEnabled);
const scheduleStore = new ScheduleStore(memoryStore, scheduleMemoryClient);
const calendarStore = new CalendarStore(memoryStore, calendarMemoryClient);
const cycleStore = new CycleStore(memoryStore);
const noteStore = new NoteStore(memoryStore);
const noteMemory = new NoteMemory({
  store: memoryStore,
  client: notesMemoryClient,
  memoryEnabled,
  resolveKey: () => ({ key: resolveApiKey().key }),
  isDemoMode: () => loadSettings().demoMode,
  budgetBlocked,
  complete: completeDeepSeek,
});
const writingStore = new WritingStore(memoryStore, DATA_DIR, (summary) => {
  try {
    writingMemoryClient.ingest({
      id: `writing.daily:${randomUUID()}`,
      kind: 'writing.daily',
      occurredAt: new Date().toISOString(),
      payload: summary,
    });
  } catch (error) {
    console.error('[writing-memory] ingest failed:', error);
  }
});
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
const ieltsCorpus = new IeltsWritingCorpusStore(DATA_DIR);
const hainanStore = new HainanStore(DATA_DIR);
const focusStore = new FocusStore(memoryStore, focusMemoryClient, (session) => {
  // 番茄钟的到点/阶段切换由 tick 统一发一条，避免“专注结束”+“休息开始”两条气泡。
  if (session.phase) return;
  const minutes = Math.max(1, Math.round(session.elapsedSec / 60));
  proactiveStore.append('system', `专注结束：${minutes} 分钟。`);
});
const planStore = new PlanStore(memoryStore, planMemoryClient, () => {
  // 每条专注待办只认自己归属到的会话；没归属的分钟只算“今天专注了多久”。
  const attribution = focusStore.todayAttribution();
  return {
    focusMinutes: Math.round(focusStore.state().stats.todaySec / 60),
    focusByPlanItem: attribution.byPlanItem,
    focusByTaskId: attribution.byTaskId,
    // 计划只能用词表今天真实能做的事，不再用“当前选中词表”的统计。
    languages: languageStore.planCapacity(),
  };
});
scheduleStore.setFocusReader(() => focusStore.todayByTask());
scheduleStore.setCompletionListener((task) => {
  try {
    planStore.completeByTaskId(task.id, 'auto');
  } catch (error) {
    console.error('[schedule] plan link failed:', error);
  }
});
scheduleStore.setDeleteListener((taskId) => {
  try {
    planStore.clearTaskId(taskId);
  } catch (error) {
    console.error('[schedule] plan unlink failed:', error);
  }
});
memoryStore.registerModule(demoModule);
memoryStore.registerModule(focusModule);
memoryStore.registerModule(scheduleModule);
memoryStore.registerModule(calendarModule);
memoryStore.registerModule(languageModule);
memoryStore.registerModule(writingModule);
memoryStore.registerModule(notesModule);
memoryStore.registerModule(planModule);
memoryStore.registerModuleState('focus', () => focusStore.contextLine());
memoryStore.registerModuleState('schedule', () => scheduleStore.contextLine());
memoryStore.registerModuleState('calendar', () => calendarStore.contextLine());
memoryStore.registerModuleState('plan', () => planStore.contextLine());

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
    memoryEpisodesEnabled: Boolean(raw.memoryEpisodesEnabled),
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
    memoryEpisodesEnabled: Boolean(
      input.memoryEpisodesEnabled ?? current.memoryEpisodesEnabled,
    ),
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
    periods: cycleStore.list(),
  };
}

/** 通过执行策略或旧版确认卡后，把账本里的参数落到真实模块。 */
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
  if (action.kind === 'update_cycle') {
    const mode = String(action.payload.action ?? '');
    if (mode === 'set') {
      const next = { ...settings };
      let changed = false;
      if (action.payload.cycleDays !== undefined) {
        const value = Number(action.payload.cycleDays);
        if (!Number.isFinite(value) || value < 21 || value > 45) {
          throw new Error('周期长度需要在 21–45 天之间，没有保存。');
        }
        next.periodCycleDays = Math.round(value);
        changed = true;
      }
      if (action.payload.periodDays !== undefined) {
        const value = Number(action.payload.periodDays);
        if (!Number.isFinite(value) || value < 1 || value > 10) {
          throw new Error('经期持续天数需要在 1–10 天之间，没有保存。');
        }
        next.periodLengthDays = Math.round(value);
        changed = true;
      }
      if (!changed) throw new Error('这条经期设置没有要改的内容。');
      writeJson(SETTINGS_FILE, next);
      return {
        summary: `经期设置已更新：周期 ${next.periodCycleDays} 天、经期 ${next.periodLengthDays} 天。`,
        result: {
          cycleDays: next.periodCycleDays,
          periodDays: next.periodLengthDays,
        },
      };
    }
    if (mode === 'start' || mode === 'add') {
      const startDate = String(action.payload.startDate ?? '');
      const endDate = action.payload.endDate === undefined ? '' : String(action.payload.endDate);
      if (!isDateKey(startDate)) throw new Error('经期开始日期无效，没有记录。');
      if (endDate && (!isDateKey(endDate) || endDate < startDate)) {
        throw new Error('经期结束日期无效，没有记录。');
      }
      if (cycleStore.list().some((period) => period.startDate === startDate)) {
        throw new Error(`${startDate} 已经有一条经期记录了，没有重复写入。`);
      }
      const period = cycleStore.add({ startDate, endDate });
      persistLegacyPeriodStart();
      return {
        summary:
          mode === 'start'
            ? `已记录 ${period.startDate} 开始。`
            : `已补录经期 ${period.startDate}${period.endDate ? `–${period.endDate}` : ''}。`,
        result: {
          id: period.id,
          startDate: period.startDate,
          endDate: period.endDate,
        },
      };
    }
    if (mode === 'end') {
      const periodId = String(action.payload.periodId ?? '');
      const endDate = String(action.payload.endDate ?? '');
      const period = cycleStore.list().find((item) => item.id === periodId);
      if (!period) throw new Error('这条经期记录已经不在了，没有改动。');
      if (period.endDate) {
        throw new Error('这次经期已经写过结束日了；要改请到“设置 → 关于你 → 经期”。');
      }
      if (!isDateKey(endDate) || endDate < period.startDate) {
        throw new Error('经期结束日期无效，没有改动。');
      }
      const updated = cycleStore.update({ id: periodId, endDate });
      persistLegacyPeriodStart();
      return {
        summary: `已记录经期 ${updated.startDate}–${updated.endDate}。`,
        result: {
          id: updated.id,
          startDate: updated.startDate,
          endDate: updated.endDate,
        },
      };
    }
    throw new Error('这条经期行动的操作类型无效。');
  }
  if (action.kind === 'create_goal') {
    const goal = planStore.addGoal(
      {
        title: String(action.payload.title ?? ''),
        why: String(action.payload.why ?? ''),
        horizon: String(action.payload.horizon ?? 'week'),
      },
      'chat',
    );
    return {
      summary: `已新建长期目标「${goal.title}」。`,
      result: { id: goal.id, title: goal.title, horizon: goal.horizon },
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
  for (const file of [PERSONA_FILE, PERSONA_EXAMPLE_FILE]) {
    try {
      return { text: fs.readFileSync(file, 'utf8'), path: file };
    } catch {
      // 继续尝试下一个来源。
    }
  }
  return {
    path: PERSONA_FILE,
    text: '# persona.md\n\n（未找到 persona.md 或 persona.example.md。请把 persona.md 放在数据目录，或设置 PERSONA_PERSONA_FILE。）\n',
  };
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
  let response: Response;
  try {
    response = await fetchWithRetry(
      'https://api.deepseek.com/chat/completions',
      {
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
      },
      { retries: 1, delayMs: 1500 },
    );
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new Error(describeUpstreamError(error));
  }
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

/** 写作侧栏的流式版本：边收边回调；用量仍记进同一个 usageStore，预算告警逻辑不变。 */
async function completeDeepSeekStream(
  key: string,
  messages: Array<{ role: string; content: string }>,
  options: { maxTokens?: number; temperature?: number; usageKind?: string },
  onChunk: (text: string) => void,
): Promise<string> {
  let response: Response;
  try {
    response = await fetchWithRetry(
      'https://api.deepseek.com/chat/completions',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'deepseek-flash',
          messages,
          stream: true,
          stream_options: { include_usage: true },
          max_tokens: options.maxTokens ?? 800,
          temperature: options.temperature ?? 0.5,
          thinking: { type: 'disabled' },
        }),
      },
      { retries: 1, delayMs: 1500 },
    );
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new Error(describeUpstreamError(error));
  }
  if (!response.ok) {
    const text = await response.text();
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
  let output = '';
  let usageRaw: unknown = null;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const raw = trimmed.slice(5).trim();
      if (!raw || raw === '[DONE]') continue;
      let payload: { choices?: Array<{ delta?: { content?: string } }>; usage?: unknown };
      try {
        payload = JSON.parse(raw) as typeof payload;
      } catch {
        continue;
      }
      if (payload.usage) usageRaw = payload.usage;
      const delta = payload.choices?.[0]?.delta?.content ?? '';
      if (delta) {
        output += delta;
        onChunk(delta);
      }
    }
  }
  const normalized = normalizeUsage(usageRaw);
  try {
    usageStore.record({
      kind: options.usageKind ?? 'other',
      model: 'deepseek-flash',
      usage: normalized ?? estimateUsage(messages, output),
      estimated: !normalized,
    });
    maybeWarnBudget();
  } catch (error) {
    console.error('[usage] record failed:', error);
  }
  return output;
}

const MAX_BODY_BYTES = 5_000_000;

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
  const result = createBackup(DATA_DIR, 'manual', {
    snapshot: (file) => memoryStore.connection.prepare('vacuum into ?').run(file),
  });
  return { path: result.path, createdAt: result.createdAt, files: result.files };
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

async function clearChatHistory(): Promise<void> {
  await agent.clear('main');
}

function openDataDir(): void {
  const command =
    process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(command, [DATA_DIR], { detached: true, stdio: 'ignore' });
  child.unref();
}

/** 打开数据目录内的某个文件/文件夹；目录外一律拒绝（导出结果、备份目录用）。 */
function openDataPath(input: string): { ok: true; path: string } {
  const root = path.resolve(DATA_DIR);
  const resolved = path.resolve(root, input);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error('只能打开数据目录里的路径。');
  }
  if (!fs.existsSync(resolved)) throw new Error('路径不存在。');
  const isFile = fs.statSync(resolved).isFile();
  const command =
    process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' && isFile ? [`/select,${resolved}`] : [resolved];
  const child = spawn(command, args, { detached: true, stdio: 'ignore' });
  child.unref();
  return { ok: true, path: resolved };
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

/** 聊天流式调用的记账：复用 index 里唯一的 UsageStore/预算提醒，避免两套账。 */
const recordChatUsage: RecordChatUsage = (kind, messages, output, usageRaw) => {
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

const chatStreamContext: ChatStreamContext = {
  controllers,
  scheduledStore,
  loadSettings,
  resolveApiKey,
  getPersonaText,
  loadPreferences: () => loadPreferences(CONFIG_DIR),
  ensureWeather: (city) => ensureWeather(DATA_DIR, city),
  activePatches,
  stores: {
    learning: learningStore,
    memory: memoryStore,
    calendar: calendarStore,
    schedule: scheduleStore,
    focus: focusStore,
    language: languageStore,
    cycle: cycleStore,
    note: noteStore,
    plan: planStore,
    action: actionStore,
    proactive: proactiveStore,
    chatHistory: chatHistoryStore,
    writing: writingStore,
  },
  budgetBlocked,
  budgetError,
  actionContext,
  recordUsage: recordChatUsage,
};
const agent = new AgentRuntime({
  home: DATA_DIR,
  ctx: chatStreamContext,
  executeAction,
  restoredSnapshot,
  remainingCny: () => {
    const budget = dailyBudgetCny();
    return budget ? budget - usageStore.todayCostCny() : Infinity;
  },
});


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
      'Access-Control-Allow-Headers': 'Content-Type, X-Persona-Token, X-Persona-Client',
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

  if (await handleAgentRoute(agent, req, res, url, readBody, openBrowser)) return;

  if (await handleContentRoute(req, res, url)) return;

  if (
    await handleDataRoute(
      {
        readBody,
        loadSettings,
        saveSettings,
        publicSettings,
        resetOnboarding: () => {
          writeJson(SETTINGS_FILE, { ...loadSettings(), onboardingVersion: 0 });
        },
        clearApiKey: () => {
          apiKey = null;
        },
        getPersonaText,
        loadPreferences: () => loadPreferences(CONFIG_DIR),
        savePreferences: (value) => savePreferences(CONFIG_DIR, value),
        usageSnapshot: () => {
          maybeWarnBudget();
          return usageStore.snapshot(dailyBudgetCny());
        },
        backupData,
        listBackups: () => listBackups(DATA_DIR),
        stageRestore: (name) => stageRestore(DATA_DIR, name),
        exportData,
        openDataDir,
        openPath: openDataPath,
        searchPlaces: (query) => searchPlaces(DATA_DIR, query),
        ensureWeather: (city, maxAgeMs, force) => ensureWeather(DATA_DIR, city, maxAgeMs, force),
      },
      req,
      res,
      url,
    )
  ) {
    return;
  }

  if (
    await handleProactiveRoute({ proactiveStore, originAllowed }, req, res, url)
  ) {
    return;
  }
  if (
    await handleChatRoute(
      {
        readBody,
        clearChatHistory,
        loadChatHistory,
        saveChatHistory,
        historyStore: chatHistoryStore,
        controllers,
        stream: chatStreamContext,
      },
      req,
      res,
      url,
    )
  ) {
    return;
  }

  if (
    await handleLearningRoute(
      {
        readBody,
        learningStore,
        loadSettings,
        resolveApiKey,
        budgetBlocked,
        budgetError,
        getPersonaText,
        activePatches,
        completeDeepSeek,
      },
      req,
      res,
      url,
    )
  ) {
    return;
  }
  if (
    await handleMemoryRoute(
      {
        readBody,
        memoryStore,
        memoryRooms,
        demoMemoryClient,
        loadSettings,
        resolveApiKey,
        budgetBlocked,
        budgetError,
        completeDeepSeek,
        loadChatHistory,
        loadArchivedMessages: () => chatHistoryStore.archivedMessages(),
      },
      req,
      res,
      url,
    )
  ) {
    return;
  }
  if (
    await handleFocusRoute(
      { readBody, focusStore, scheduleStore, planStore },
      req,
      res,
      url,
    )
  ) {
    return;
  }
  if (await handleScheduleRoute({ readBody, scheduleStore }, req, res, url)) {
    return;
  }
  if (
    await handleCalendarRoute(
      { calendarStore, readBody, loadSettings, periods: () => cycleStore.list() },
      req,
      res,
      url,
    )
  ) {
    return;
  }
  if (
    await handleCycleRoute(
      {
        readBody,
        cycleStore,
        snapshot: cycleSnapshot,
        persistLegacy: persistLegacyPeriodStart,
      },
      req,
      res,
      url,
    )
  ) {
    return;
  }
  if (
    await handleNotesRoute(
      { readBody, noteStore, noteMemory, snapshot: noteSnapshot },
      req,
      res,
      url,
    )
  ) {
    return;
  }
  if (
    await handlePlanRoute(
      {
        readBody,
        planStore,
        snapshot: () => planStore.snapshot(),
        generate: (input) =>
          generatePlanDraft(
            input,
            {
              goals: planStore.goals(),
              stages: planStore.allStages(),
              capacity: planStore.capacity(),
              calendarLines: calendarStore.summaryLines(),
              taskLines: scheduleStore.summaryLines(),
              existing: planStore.getPlan(planDateKey())?.items.map((item) => item.title) ?? [],
              now: new Date(),
            },
            {
              complete: completeDeepSeek,
              resolveKey: () => ({ key: resolveApiKey().key }),
              isDemoMode: () => loadSettings().demoMode,
              budgetBlocked,
            },
          ),
        generateStages: (goalId) => {
          const goal = planStore.getGoal(goalId);
          if (!goal) throw new Error('找不到这个长期目标。');
          return generateStageDraft(goal, planStore.stagesFor(goalId), {
            complete: completeDeepSeek,
            resolveKey: () => ({ key: resolveApiKey().key }),
            isDemoMode: () => loadSettings().demoMode,
            budgetBlocked,
          });
        },
        scheduleItem: (id) => {
          const item = planStore.getItem(id);
          if (!item) throw new Error('找不到这条今日待办。');
          if (item.taskId) return;
          const due = new Date(`${item.date}T20:00:00`);
          const brief = planStore.getPlan(item.date)?.brief ?? '';
          const task = scheduleStore.create({
            title: item.title,
            notes: [brief, item.notes].filter(Boolean).join(' · ').slice(0, 500),
            dueAt: Number.isFinite(due.getTime()) ? due.toISOString() : null,
            durationMin: item.conditionType === 'focus_minutes' ? item.conditionTarget : 25,
            priority: 2,
            tags: ['plan'],
            remind: false,
            conditionType: item.conditionType === 'focus_minutes' ? 'focus_minutes' : 'manual',
            conditionTarget:
              item.conditionType === 'focus_minutes' ? item.conditionTarget : 0,
            conditionFocusTitle: '',
          });
          planStore.setTaskId(item.id, task.id);
        },
        history: (from, to) => planStore.history(from, to),
      },
      req,
      res,
      url,
    )
  ) {
    return;
  }
  if (
    await handleWritingRoute(
      {
        readBody,
        writingStore,
        complete: completeDeepSeek,
        streamComplete: completeDeepSeekStream,
        loadSettings,
        resolveApiKey: () => ({ key: resolveApiKey().key }),
        budgetBlocked,
        budgetError,
      },
      req,
      res,
      url,
    )
  ) {
    return;
  }
  if (await handleLanguageStoreRoute({ languageStore, readBody }, req, res, url)) {
    return;
  }

  if (
    await handleIeltsRoute(
      {
        readBody,
        ieltsLibrary,
        ieltsWrong,
        ieltsCorpus,
        languageStore,
        dataDir: DATA_DIR,
        serveLocalFile,
        loadSettings,
        resolveApiKey,
        budgetBlocked,
        budgetError,
        completeDeepSeek,
      },
      req,
      res,
      url,
    )
  ) {
    return;
  }
  if (
    await handleHainanRoute(
      {
        readBody,
        hainanStore,
        dataDir: DATA_DIR,
        serveLocalFile,
      },
      req,
      res,
      url,
    )
  ) {
    return;
  }
  if (
    await handleLanguageAiRoute(
      {
        languageStore,
        readBody,
        loadSettings,
        resolveApiKey,
        budgetBlocked,
        budgetError,
        completeDeepSeek,
        languageMemoryClient,
      },
      req,
      res,
      url,
    )
  ) {
    return;
  }

  if (await handleActionsRoute({ actionStore, readBody, executeAction }, req, res, url)) {
    return;
  }
  if (
    await handleDebugRoute(
      {
        readBody,
        loadSettings,
        resolveApiKey,
        budgetBlocked,
        budgetError,
        completeDeepSeek,
        getPersonaText,
        activePatches,
        listPatches,
        savePatch,
        deactivatePatch,
        activatePatch,
        publicSettings,
      },
      req,
      res,
      url,
    )
  ) {
    return;
  }

  json(res, 404, { error: 'Not found' });
}

function openBrowser(url: string): void {
  const [command, args]: [string, string[]] =
    process.platform === 'win32'
      ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.log('没能自动打开浏览器，请使用应用内链接。'));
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

function shutdown() {
  server.close();
  void agent.close().finally(() => process.exit(0));
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
if (PARENT_PID > 0) {
  const timer = setInterval(() => {
    try {
      process.kill(PARENT_PID, 0);
    } catch {
      shutdown();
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
  console.log(
    API_TOKEN
      ? 'API 认证：本地 token 已启用。'
      : 'API 认证：开发模式（未设置 token，仅本机环路可访问）。',
  );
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
    const result = focusStore.tick();
    if (result?.notice) proactiveStore.append('system', result.notice);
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

// 每天最多一份自动备份（保留最近 7 天）；启动时先补一次，之后每 10 分钟检查。
const autoBackup = (): void => {
  try {
    autoBackupIfDue(DATA_DIR, {
      snapshot: (file) => memoryStore.connection.prepare('vacuum into ?').run(file),
    });
  } catch (error) {
    console.error('[backup] auto backup failed:', error);
  }
};
autoBackup();
const backupTimer = setInterval(autoBackup, 10 * 60_000);
backupTimer.unref();
