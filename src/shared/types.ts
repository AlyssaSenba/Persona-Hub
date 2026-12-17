import type { HainanMosAttempt, HainanMosResult, HainanMosState } from './hainan';

export type AddressPreference = 'you' | 'name' | 'nickname' | 'formal';

export type Relationship = 'couple' | 'friend' | 'family' | 'mentor' | 'custom';

/** `none` 表示用户选择“无性别”；`unspecified` 表示没填，模型不该猜。 */
export type UserGender = 'unspecified' | 'male' | 'female' | 'none';

/** 关系为“家人”时，AI 该怎么称呼用户。 */
export type FamilyRole =
  | 'unspecified'
  | 'mother'
  | 'father'
  | 'elder_sister'
  | 'elder_brother'
  | 'younger_sister'
  | 'younger_brother'
  | 'daughter'
  | 'son'
  | 'custom';

export interface FamilyRoleOption {
  value: FamilyRole;
  label: string;
  /** 适用的用户性别；男女不匹配的选项不展示。 */
  genders: UserGender[];
}

export const FAMILY_ROLE_OPTIONS: FamilyRoleOption[] = [
  { value: 'mother', label: '妈妈', genders: ['female'] },
  { value: 'father', label: '爸爸', genders: ['male'] },
  { value: 'elder_sister', label: '姐姐', genders: ['female'] },
  { value: 'elder_brother', label: '哥哥', genders: ['male'] },
  { value: 'younger_sister', label: '妹妹', genders: ['female'] },
  { value: 'younger_brother', label: '弟弟', genders: ['male'] },
  { value: 'daughter', label: '女儿', genders: ['female'] },
  { value: 'son', label: '儿子', genders: ['male'] },
];

/** 性别没填或选“无性别”时给全部选项；否则只给对应性别的。 */
export function familyRolesFor(gender: UserGender): FamilyRoleOption[] {
  if (gender === 'unspecified' || gender === 'none') return FAMILY_ROLE_OPTIONS;
  return FAMILY_ROLE_OPTIONS.filter((option) => option.genders.includes(gender));
}

export function isFamilyRoleAllowed(role: FamilyRole, gender: UserGender): boolean {
  if (role === 'unspecified' || role === 'custom') return true;
  return familyRolesFor(gender).some((option) => option.value === role);
}

export function familyRoleLabel(role: FamilyRole): string {
  return FAMILY_ROLE_OPTIONS.find((option) => option.value === role)?.label ?? '';
}

/** 聊天记录当前窗口保留条数；超出部分归档到 chat-archive/，不会直接删除。 */
export const CHAT_RETENTION_OPTIONS = [100, 200, 500] as const;
export type ChatRetention = (typeof CHAT_RETENTION_OPTIONS)[number];

export interface LabSettings {
  aiName: string;
  aiNickname: string;
  userName: string;
  userNickname: string;
  userGender: UserGender;
  nationality: string;
  userNotes: string;
  addressPreference: AddressPreference;
  relationship: Relationship;
  familyRole: FamilyRole;
  familyAddress: string;
  safeWord: string;
  demoMode: boolean;
  /** 调试版本：显示聊天里的“像/一般/不像”反馈按钮。关闭后只隐藏入口，已生效的磨合经验仍保留。 */
  feedbackEnabled: boolean;
  /** 记忆层总开关；关闭后不抽取、不检索、不注入。 */
  memoryEnabled: boolean;
  /** 实验：把最近 2 条 normal 情节摘要也注入聊天提示词；默认关闭。 */
  memoryEpisodesEnabled: boolean;
  /** 聊天页保留最近多少条；更早的消息归档，可在聊天页“加载更早”。 */
  chatRetention: ChatRetention;
  /** R18 模式；默认关闭，必须先用 r18ConfirmedAt 做 18+ 确认。 */
  r18Enabled: boolean;
  /** 18+ 确认时间；空字符串表示未确认。 */
  r18ConfirmedAt: string;
  /** 每日模型预算（元）；0 表示不限制。只统计 DeepSeek 调用，不拦本地功能。 */
  dailyBudgetCny: number;
  /**
   * 首次引导版本：0 = 还没完成，需要显示引导；1 = 已完成。
   * 设置里的“重新查看首次引导”只把它改回 0，重启后才会再次显示。
   */
  onboardingVersion: number;
  /**
   * 经期模块开关；null = 按性别自动（女开，其他关），true/false = 用户手动指定。
   * 男性入口隐藏，即使存了 true 也不会生效。
   */
  periodEnabled: boolean | null;
  /** 经期提醒/关心；null = 按性别自动（女开，其他关）。 */
  periodReminderEnabled: boolean | null;
  /** 21–45 天。 */
  periodCycleDays: number;
  /** 1–10 天。 */
  periodLengthDays: number;
  /** 最近一次经期开始日（YYYY-MM-DD）；空字符串 = 待设定。 */
  periodLastStart: string;
  activePatchIds: string[];
}

export interface PublicSettings extends LabSettings {
  hasApiKey: boolean;
  keySource?: 'env' | 'memory' | 'none';
  /** 仅开发：PERSONA_ONBOARDING=force 时启动强制显示首次引导。 */
  onboardingForce?: boolean;
}

export interface UsageTotals {
  calls: number;
  estimatedCalls: number;
  inputTokens: number;
  outputTokens: number;
  cacheHitTokens: number;
  cacheMissTokens: number;
  costCny: number;
}

export interface UsageSnapshot {
  today: UsageTotals;
  month: UsageTotals;
  budgetCny: number;
  remainingCny: number;
  serverNow: string;
}

export interface BackupResult {
  path: string;
  createdAt: string;
  files: string[];
}

export interface ExportResult {
  path: string;
  createdAt: string;
  bytes: number;
}

/** 备份列表里的一条（manual-* / auto-*）。 */
export interface BackupEntry {
  name: string;
  kind: 'manual' | 'auto';
  createdAt: string;
  bytes: number;
}

/** 登记恢复请求：文件替换在下次启动、数据库打开之前执行。 */
export interface RestoreStageResult {
  ok: boolean;
  name: string;
  requestedAt: string;
  restartRequired: boolean;
}

export interface SettingsSaveInput extends LabSettings {
  apiKey?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  /** 主动消息（天气/饭点），不是用户发的。 */
  proactive?: boolean;
  /** 从哪个房间发出的（对话/专注/外语/写作/日程/随记）；对话页显示房间 chip。 */
  room?: string;
}

export interface ChatSendInput {
  requestId: string;
  text: string;
  history: ChatMessage[];
  /** 当前所在房间；服务端只用来加一句上下文，不改变人格。 */
  room?: string;
}

export interface ChatHistorySaveInput {
  messages: ChatMessage[];
}

/** 聊天页“加载更早”：before 为当前最早一条的 createdAt，beforeId 用于同一毫秒内的稳定分页。 */
export interface ChatHistoryQuery {
  before?: string;
  beforeId?: string;
  /** 1–100，默认 50。 */
  limit?: number;
}

export interface ChatHistoryResponse {
  messages: ChatMessage[];
  /** 归档里是否还有更早的消息。 */
  hasMore?: boolean;
}

export type ActionKind =
  | 'create_task'
  | 'complete_task'
  | 'reschedule_task'
  | 'delete_task'
  | 'create_calendar_event'
  | 'update_calendar_event'
  | 'delete_calendar_event'
  | 'save_memory'
  | 'update_cycle'
  | 'create_goal'
  | 'unknown';
export type ActionStatus = 'proposed' | 'executing' | 'interrupted' | 'confirmed' | 'cancelled' | 'failed';

/** 行动账本：AI 提议、用户确认后才执行的本地操作。 */
export interface ActionRecord {
  id: string;
  kind: ActionKind;
  status: ActionStatus;
  /** 给用户看的一句话预览。 */
  preview: string;
  /** 规范化后的工具参数（只由服务端执行）。 */
  payload: Record<string, unknown>;
  /** 执行结果摘要（任务/日程/记忆的 id 和标题等）。 */
  result: Record<string, unknown> | null;
  error: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActionSnapshot {
  actions: ActionRecord[];
  serverNow: string;
}

export interface ActionConfirmResult {
  action: ActionRecord;
  message: string;
}

export type ChatEvent =
  | { requestId: string; type: 'chunk'; text: string }
  | { requestId: string; type: 'done' }
  | { requestId: string; type: 'error'; error: string }
  | { requestId: string; type: 'tool_proposal'; actions: ActionRecord[] }
  | {
      requestId: string;
      type: 'history_reset';
      /** 旧窗口最后一条消息的时间；前端只保留比它新的消息。 */
      clearedBefore: string;
      /** “2 天 4 小时”这种可读间隔，用来提示“已开新的一段”。 */
      gapText: string;
    };

export interface PersonaPatchProposal {
  title: string;
  summary: string;
  rules: string[];
  examples: string[];
}

export interface PersonaPatch extends PersonaPatchProposal {
  id: string;
  instruction: string;
  createdAt: string;
  active: boolean;
}

export interface PreviewSample {
  input: string;
  before: string;
  after: string;
}

export interface PreviewResult {
  samples: PreviewSample[];
}

export interface DebugProposeInput {
  instruction: string;
  selectedMessage?: string;
}

export interface DebugPreviewInput {
  proposal: PersonaPatchProposal;
  samples: string[];
}

export interface DebugApplyInput {
  proposal: PersonaPatchProposal;
  instruction: string;
}

export interface DebugRevertInput {
  patchId: string;
}

export interface WeatherPlace {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  admin1?: string;
}

export interface MealReminder {
  enabled: boolean;
  /** HH:MM；空字符串表示不提醒。 */
  time: string;
}

export type ThemeMode = 'dark' | 'light';
export type AccentId = 'amber' | 'ocean' | 'sage' | 'rose' | 'lilac' | 'coral';

export interface ThemeSettings {
  mode: ThemeMode;
  accent: AccentId;
}

export interface AppPreferences {
  city: WeatherPlace | null;
  weatherEnabled: boolean;
  weatherAnnounce: boolean;
  networkNotify: boolean;
  theme: ThemeSettings;
  meals: {
    breakfast: MealReminder;
    lunch: MealReminder;
    dinner: MealReminder;
  };
}

export interface WeatherNow {
  temperature: number;
  apparent: number;
  humidity: number;
  wind: number;
  code: number;
  description: string;
  isDay: boolean;
}

export interface WeatherDay {
  date: string;
  min: number;
  max: number;
  code: number;
  description: string;
  precipitationProbability: number;
  sunrise?: string;
  sunset?: string;
}

export interface WeatherHour {
  time: string;
  temperature: number;
  code: number;
  description: string;
  precipitationProbability: number;
}

export interface WeatherReport {
  place: WeatherPlace;
  fetchedAt: string;
  current: WeatherNow;
  today: WeatherDay;
  hourly: WeatherHour[];
}

export interface ProactiveMessage {
  id: string;
  kind: 'weather' | 'meal' | 'network' | 'reminder' | 'system' | 'cycle';
  text: string;
  createdAt: string;
}

/** 用户对一条回复的反馈；`regenerate` 是隐式弱负反馈。 */
export type FeedbackSignal = 'like' | 'neutral' | 'dislike' | 'regenerate' | 'edit';

export interface LearningMoment {
  id: string;
  createdAt: string;
  userText: string;
  reply: string;
  signal: FeedbackSignal;
  reasonTags: string[];
  userEdit?: string;
  /** 二选一对比：另一版回复，以及用户选的是原版/新版/都不像。 */
  alternativeReply?: string;
  preference?: 'original' | 'alternative' | 'neither';
}

export type ExperienceZone = 'golden' | 'warning' | 'preference';
export type ExperienceStage = 'checkin' | 'comfort' | 'plan' | 'repair' | 'playful' | 'closing';
export type ExperienceStatus = 'candidate' | 'active' | 'retired';

export interface LearningExperience {
  id: string;
  text: string;
  zone: ExperienceZone;
  stage: ExperienceStage;
  trigger: string;
  evidence: number;
  win: number;
  harm: number;
  status: ExperienceStatus;
  source: 'user' | 'judge';
  provenance: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LearningSnapshot {
  experiences: LearningExperience[];
  momentsCount: number;
  activeCount: number;
}

export interface FeedbackInput {
  userText: string;
  reply: string;
  signal: FeedbackSignal;
  reasonTags?: string[];
  userEdit?: string;
  alternativeReply?: string;
  preference?: 'original' | 'alternative' | 'neither';
}

export interface CompareReplyInput {
  userText: string;
  reply: string;
  history: ChatMessage[];
}

export interface CompareReplyResult {
  alternative?: string;
  skipped?: boolean;
  reason?: string;
  demo?: boolean;
}

export interface FeedbackResult {
  moment?: LearningMoment;
  skipped?: boolean;
  reason?: string;
}

export interface LearningConsolidateResult {
  candidates: LearningExperience[];
  message: string;
}

export interface ExperienceUpdateInput {
  id: string;
  action: 'activate' | 'retire' | 'delete' | 'edit';
  text?: string;
}

export type MemorySharePolicy = 'global' | 'room' | 'private';
export type MemoryLayer = 'core' | 'episodic' | 'semantic' | 'sensitive';
export type MemoryKind =
  | 'relationship'
  | 'preference'
  | 'fact'
  | 'habit'
  | 'boundary'
  | 'goal';
export type MemoryStatus = 'active' | 'candidate' | 'archived';
export type MemoryVisibility = 'visible' | 'hidden';
export type MemorySensitivity = 'normal' | 'sensitive' | 'private';
/** 卡片归谁：用户说的、他说的，还是双方都说过。 */
export type MemorySpeaker = 'user' | 'ai' | 'both';
/** 卡片的性质：事实 / 约定 / 立场 / 问答要点。 */
export type MemoryClaim = 'fact' | 'commitment' | 'stance' | 'exchange';
/** 卡片时间从哪来：对话消息、模块事件，或者只能退回写入时间（旧卡查不到来源）。 */
export type MemoryTimeSource = 'message' | 'event' | 'write';

export interface MemoryCard {
  id: string;
  namespace: string;
  module: string;
  room: string;
  sharePolicy: MemorySharePolicy;
  role?: string;
  origin?: string;
  schemaVersion: number;
  layer: MemoryLayer;
  kind: MemoryKind;
  text: string;
  subject: 'user' | 'third_party' | 'shared';
  speaker: MemorySpeaker;
  claim: MemoryClaim;
  tags: string[];
  context: string;
  confidence: number;
  sourceRefs: string[];
  visibility: MemoryVisibility;
  sensitivity: MemorySensitivity;
  r18: boolean;
  status: MemoryStatus;
  createdAt: string;
  updatedAt: string;
  /** createdAt 的来源；write 表示查不到来源消息，只能记写入时间。 */
  timeSource: MemoryTimeSource;
}

export type MemoryDraft = Omit<
  MemoryCard,
  | 'id'
  | 'createdAt'
  | 'updatedAt'
  | 'namespace'
  | 'module'
  | 'room'
  | 'sharePolicy'
  | 'schemaVersion'
  | 'timeSource'
  | 'speaker'
  | 'claim'
> & {
  namespace?: string;
  module?: string;
  room?: string;
  sharePolicy?: MemorySharePolicy;
  schemaVersion?: number;
  /** 旧卡/模块事件没有这两项时，分别默认 `user` / `fact`。 */
  speaker?: MemorySpeaker;
  claim?: MemoryClaim;
  /** 这张卡对应的对话发生时间（取来源消息的最早一条）；缺省时用写入时间。 */
  createdAt?: string;
  /** 时间来源；缺省按 createdAt 是否给出来推断。 */
  timeSource?: MemoryTimeSource;
};

export interface MemoryEvent {
  id: string;
  module: string;
  kind: string;
  namespace: string;
  occurredAt: string;
  payload: unknown;
  status: 'pending' | 'done' | 'failed' | 'dead';
  attempts: number;
  lastError?: string;
  createdAt: string;
}

export interface MemoryContextInput {
  module: string;
  query: string;
  room?: string;
}

export interface MemoryContextPack {
  globalCore: string[];
  globalProfile: string[];
  roomMemory: string[];
  /** L1 情节记忆的短行；默认只含 normal，尚未默认注入聊天提示词。 */
  episodes: string[];
  crossRoomBrief: string[];
  moduleState: string;
  totalBudget: number;
}

export interface MemoryModuleManifest {
  id: string;
  rooms: string[];
  namespace: string;
  events: Array<{ kind: string; summarize: 'deterministic' | 'llm' | 'none' }>;
  defaultShare: MemorySharePolicy;
  defaultSensitivity: MemorySensitivity;
  allowedReadScopes: string[];
  injectionBudget: number;
  retentionDays: number;
  privacy?: { lock?: boolean; r18?: boolean };
  probes: string[];
}

export interface MemorySnapshot {
  cards: MemoryCard[];
  inboxCount: number;
  activeCount: number;
  lastExtractAt?: string;
}

/** 全局记忆里的“房间摘要”：默认只显示摘要，点开房间才看全部卡片。 */
export interface MemoryRoomOverview {
  room: string;
  label: string;
  count: number;
  cards: MemoryCard[];
  /** 模型生成的摘要；还没生成时为空字符串。 */
  summary: string;
  summaryAt?: string;
  /** 摘要生成后卡片又变了（条数/更新时间不一致）。 */
  stale: boolean;
}

export interface MemoryRoomsResponse {
  rooms: MemoryRoomOverview[];
  serverNow: string;
}

/** 查重候选（只读）：同一 speaker+claim 下文本相似的卡片对。 */
export interface MemoryDuplicatePair {
  score: number;
  a: MemoryCard;
  b: MemoryCard;
}

/** L1 情节纪要（设置 → 记忆里查看/删除用）。 */
export interface MemoryEpisodeView {
  id: string;
  title: string;
  summary: string;
  summaryKind: 'raw' | 'model';
  room: string;
  startedAt: string;
  endedAt: string;
  tags: string[];
  sensitivity: MemorySensitivity;
  status: 'active' | 'archived';
  sourceRefs: string[];
}

export type FocusKind = 'countup' | 'countdown' | 'pomodoro';
export type FocusSessionStatus = 'running' | 'paused' | 'completed' | 'abandoned';
/** 番茄钟阶段：工作 / 短休 / 长休；普通专注没有阶段。 */
export type FocusPhase = 'work' | 'short_break' | 'long_break';

/** 番茄循环的参数快照；每个阶段都会带着同一份，自动流转时不依赖前端设置。 */
export interface FocusPomodoroConfig {
  /** 工作 1–120 分钟。 */
  workSec: number;
  /** 短休 1–30 分钟。 */
  shortBreakSec: number;
  /** 长休 5–60 分钟。 */
  longBreakSec: number;
  /** 每几轮工作后长休，2–8。 */
  rounds: number;
}

/** 当前番茄循环的只读状态；没有进行中的番茄钟时为 null。 */
export interface FocusPomodoroState extends FocusPomodoroConfig {
  cycleId: string;
  phase: FocusPhase;
  /** 当前阶段对应的轮次（1 起）。 */
  roundIndex: number;
  /** 本次循环已经完成的工作段数。 */
  completedWorkSessions: number;
}

export interface FocusSession {
  id: string;
  kind: FocusKind;
  /** 倒计时的目标秒数；正计时为 0。 */
  plannedSec: number;
  /** 已累计秒数（不含当前正在跑的一段）。 */
  accumulatedSec: number;
  /** 当前这段开始的时间；暂停/结束时为 null。 */
  runningSince: string | null;
  /** 服务端算好的总秒数，前端直接显示；运行中会随时间增长。 */
  elapsedSec: number;
  startedAt: string;
  endedAt: string | null;
  status: FocusSessionStatus;
  taskId?: string;
  taskTitle?: string;
  /** 这段专注归属的今日计划项；没有就是自由专注/普通任务。 */
  planItemId?: string;
  interruptions: number;
  note: string;
  createdAt: string;
  updatedAt: string;
  /** 番茄钟阶段；普通专注为空。 */
  phase?: FocusPhase;
  /** 番茄钟轮次（1 起）；普通专注为空。 */
  roundIndex?: number;
  /** 同一次番茄循环的 id；普通专注为空。 */
  cycleId?: string;
}

export interface FocusStats {
  todaySec: number;
  weekSec: number;
  todaySessions: number;
  weekSessions: number;
  streakDays: number;
  totalSessions: number;
}

/** 专注按任务汇总；没有绑定任务的会话归到“自由专注”。 */
export interface FocusTaskStat {
  title: string;
  todaySec: number;
  weekSec: number;
  sessions: number;
}

export interface FocusSnapshot {
  active: FocusSession | null;
  recent: FocusSession[];
  stats: FocusStats;
  /** 本周有完成记录的任务，按 weekSec 倒序，最多 8 个。 */
  taskStats: FocusTaskStat[];
  /** 正在进行的番茄循环；没有则为 null。 */
  pomodoro: FocusPomodoroState | null;
  serverNow: string;
}

export interface FocusStartInput {
  kind: FocusKind;
  /** 倒计时必填，10 秒–4 小时。 */
  plannedSec?: number;
  /** 绑定日程里的 open 任务；和 taskTitle 二选一。 */
  taskId?: string;
  /** 没有对应日程任务时的会话标签（如内置常用任务），最多 40 字。 */
  taskTitle?: string;
  /** 归属到今天某条“专注 ≥N 分钟”的待办；只影响这条待办的完成判定。 */
  planItemId?: string;
  /** kind=pomodoro 时必填：工作/短休/长休时长与轮数。 */
  pomodoro?: FocusPomodoroConfig;
}

export interface FocusFinishInput {
  abandon?: boolean;
  note?: string;
}

export interface FocusFinishResult {
  state: FocusSnapshot;
  finished: FocusSession | null;
}

/** 每日计划：长期目标 → 阶段 → 每日待办 → 完成条件。 */
export type PlanGoalStatus = 'active' | 'paused' | 'done' | 'dropped';
export type PlanGoalSource = 'chat' | 'manual';
/** language_reviews/language_new 必须带 conditionDeck，按词表核对。 */
export type PlanConditionType = 'focus_minutes' | 'language_reviews' | 'language_new' | 'manual';
export type PlanItemStatus = 'open' | 'done' | 'skipped' | 'rolled';
export type PlanStageStatus = 'active' | 'done';

export interface PlanGoal {
  id: string;
  title: string;
  why: string;
  /** week / month / long，或自由文本（最多 20 字）。 */
  horizon: string;
  status: PlanGoalStatus;
  source: PlanGoalSource;
  createdAt: string;
  updatedAt: string;
}

/** 长期目标下的阶段：只描述“这一阶段重点做什么”，日期决定哪个阶段是当前阶段。 */
export interface PlanStage {
  id: string;
  goalId: string;
  /** 0 起的顺序；按 startDate 再排一次，保证显示稳定。 */
  index: number;
  title: string;
  focus: string;
  /** YYYY-MM-DD。 */
  startDate: string;
  endDate: string;
  status: PlanStageStatus;
  createdAt: string;
  updatedAt: string;
}

/** 单个词表里“复习往期”的一组：发新词时写死组号，整组复习。 */
export interface PlanLanguageGroup {
  number: number;
  label: string;
  total: number;
  /** reps>0 的张数（与外语房间“复习往期”一致）。 */
  learned: number;
  due: number;
  /** 今天在这一组里复习过多少张（含当时还是 new 的卡）。 */
  todayReviewed: number;
}

/** 单个词表今天真实可做的事；全部来自服务端统计，不是模型编的。 */
export interface PlanLanguageCapacity {
  deckId: string;
  name: string;
  language: LanguageId;
  total: number;
  /** 已学（review/relearning）张数。 */
  learned: number;
  /** 今天到期的张数。 */
  due: number;
  /** 还没学的新词数。 */
  newCount: number;
  todayReviewed: number;
  todayNew: number;
  /** 今天默认复习队列能出的张数（到期且没超过每日上限）。 */
  todayDue: number;
  /** 今天按词表权重还能分到的新词数。 */
  todayNewPlanned: number;
  /** 今天还能复习的张数（已学卡，最多 = 每日复习剩余额度）。 */
  reviewRoom: number;
  /** 今天还能学的新词数（= 剩余分配，且不超过当前未学完的那组）。 */
  newRoom: number;
  /** 今天的新词会进入哪一组：续最近没学完的组，或开新组。 */
  newGroupNo: number;
  newGroupLabel: string;
  /** 这一组一共几张（新开组时 = 今天分到的数量）。 */
  newGroupTotal: number;
  /** 这一组还剩几张没学。 */
  newGroupRemaining: number;
  /** 复习往期可选的整组（最多 6 组，只列有已学卡的）。 */
  reviewGroups: PlanLanguageGroup[];
}

export interface PlanCapacity {
  date: string;
  focusMinutes: number;
  languageReviews: number;
  languageNew: number;
  languages: PlanLanguageCapacity[];
  recent: { days: number; done: number; total: number; rolled: number };
  serverNow: string;
}

export interface PlanItem {
  id: string;
  date: string;
  goalId?: string;
  stageId?: string;
  title: string;
  notes: string;
  conditionType: PlanConditionType;
  /** focus_minutes 用分钟；language_* 用张数；manual 为 0。 */
  conditionTarget: number;
  /** language_* 必填：这条条件只核对这个词表。 */
  conditionDeck?: string;
  /** language_reviews：复习往期的第几组（整组复习）；language_new：今天这组的组号（展示用）。 */
  conditionGroup?: number;
  status: PlanItemStatus;
  completionSource?: 'auto' | 'manual';
  /** 可选：放进日程后的任务 id。 */
  taskId?: string;
  completedAt?: string;
  rolloverCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PlanDay {
  date: string;
  brief: string;
  items: PlanItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PlanToday {
  date: string;
  goals: PlanGoal[];
  stages: PlanStage[];
  plan: PlanDay | null;
  /** 今天的自动条件进度；byDeck 是各词表分别的数字。 */
  progress: {
    focusMinutes: number;
    languageReviews: number;
    languageNew: number;
    byDeck: Record<string, { reviewed: number; newWords: number }>;
    /** 每条专注待办实际归属到的分钟数（byItem[planItemId]）；没归属的会话不算。 */
    byItem?: Record<string, number>;
  };
  /** 服务端算出来的“今天真实能做什么”，AI 生成与页面展示都用它。 */
  capacity: PlanCapacity | null;
  /** 过去 7 天（不含今天）已完成/跳过/回池的归档，按日期倒序。 */
  archive: PlanItem[];
  serverNow: string;
}

export interface PlanDraftItem {
  title: string;
  notes?: string;
  goalId?: string;
  /** 现有阶段 id，或 `new:<goalId>`（本次一起新建的阶段）。 */
  stageId?: string;
  conditionType: PlanConditionType;
  conditionTarget: number;
  conditionDeck?: string;
  conditionGroup?: number;
  /** 服务端按真实数据算的“为什么是这条”，不采信模型自述。 */
  basis?: string;
}

export interface PlanDraftStage {
  goalId: string;
  title: string;
  focus: string;
  startDate: string;
  endDate: string;
}

export interface PlanDraft {
  date: string;
  brief: string;
  items: PlanDraftItem[];
  /** 这次一起建议的新阶段（只给还没有阶段的目标）。 */
  stages?: PlanDraftStage[];
  /** 被真实数据否掉/修正的条目说明；有内容时 UI 必须显示。 */
  warnings?: string[];
  capacity?: PlanCapacity;
  availableMinutes?: number;
  /** model 表示模型生成；manual/fallback 用于无 Key 的兜底。 */
  source: 'model' | 'manual';
}

export interface PlanGenerateInput {
  /** 用户补充的今天情况（可选），如“下午有课，只有晚上 2 小时”。 */
  note?: string;
  availableMinutes?: number;
}

export interface PlanGoalInput {
  title: string;
  why?: string;
  horizon?: string;
}

export interface PlanStageInput {
  goalId: string;
  title: string;
  focus?: string;
  startDate: string;
  endDate: string;
}

export interface PlanStageUpdateInput {
  id: string;
  title?: string;
  focus?: string;
  startDate?: string;
  endDate?: string;
}

/** AI 给某个长期目标直接拆分出来的阶段草稿；确认前不写库。 */
export interface PlanStageDraft {
  goalId: string;
  stages: PlanDraftStage[];
  warnings: string[];
}

/** 外语模块：英语/日语词汇；阅读/写作只做雅思。 */
export type LanguageId = 'en' | 'ja';
export type LanguageDeckId = string;
export type LanguageCardState = 'new' | 'learning' | 'review' | 'relearning';
/** 1 忘记 / 2 模糊 / 3 正确。 */
export type LanguageRating = 1 | 2 | 3;
/** due 正常队列；extra 加练；review 复习已学；weak 只练卡点。 */
export type LanguageQueueMode = 'due' | 'extra' | 'review' | 'weak' | 'learning';
/** 日语词卡正面显示：汉字 / 假名 / 罗马音。 */
export type LanguageJaDisplay = 'kanji' | 'kana' | 'romaji';
/** 英语聊天纠错：关闭 / 只给自然改写 / 每轮小结 / 严格逐条。 */
export type LanguageChatCorrection = 'off' | 'recast' | 'summary' | 'strict';

export interface LanguageSettings {
  language: LanguageId;
  deck: LanguageDeckId;
  /** 每天新词上限 0–50。 */
  dailyNew: number;
  /** 每天复习上限 0–200。 */
  dailyReview: number;
  showPhonetic: boolean;
  /** 是否已经在房间里选过目标/上限（只用于首次引导文案）。 */
  configured: boolean;
  /** 日语卡正面默认显示哪种写法；英语无效。 */
  jaDisplay: LanguageJaDisplay;
  /** 英语聊天纠错模式。 */
  chatCorrection: LanguageChatCorrection;
  /** 新词按分类（有多个标签时）或词长难度均衡抽取；关闭后纯随机。 */
  balanceNew: boolean;
}

export interface LanguageDeck {
  id: LanguageDeckId;
  name: string;
  description: string;
  count: number;
  /** 内置词表不能删；自定义词表由用户创建。 */
  builtin: boolean;
  language: LanguageId;
  /** 普通单词卡，或“中文情境 → 英文句式”的短语卡。 */
  kind: 'word' | 'phrase';
  /** 不在“词表”下拉里显示（海南周词表从课程页进入）。 */
  hidden?: boolean;
  /** 今日计划里的状态：在学 / 暂停 / 归档。 */
  state: LanguageDeckState;
  /** 新词分配权重（1–5），越大分到的新词越多。 */
  weight: number;
}

/** 词表在“今日计划”里的状态；只有 active 参与每天的分段。 */
export type LanguageDeckState = 'active' | 'paused' | 'archived';

/** 今日计划里的一段（一个词表今天分到多少）。 */
export interface LanguagePlanSegment {
  deck: LanguageDeckId;
  name: string;
  count: number;
}

export interface LanguagePlan {
  /** 本地模板生成的一句话，不调模型。 */
  narration: string;
  review: { total: number; segments: LanguagePlanSegment[] };
  newWords: { total: number; segments: LanguagePlanSegment[] };
  /** 课程词表（EAP/ACW 本周），单独上限，不占主目标权重。 */
  course: LanguagePlanSegment[];
  /** 还没毕业的 learning 卡（10 分钟学习步），不占复习额度。 */
  learning?: { count: number; nextDueAt: string | null };
  today: { reviewed: number; newWords: number; accuracy: number; streakDays: number };
  activeDecks: LanguageDeckId[];
  /** 每个在学词表今天的余额（到期/未学），给“分表进度”用。 */
  decks: Array<{ deck: LanguageDeckId; name: string; due: number; new: number; weight: number }>;
  serverNow: string;
}

export interface LanguagePlanSession {
  kind: 'review' | 'new' | 'course';
  segments: LanguagePlanSegment[];
  cards: LanguageCard[];
  serverNow: string;
}

export interface PhrasebankPhrase {
  id: string;
  section: string;
  fn: string;
  cue: string;
  pattern: string;
  example: string;
}

export interface PhrasebankResponse {
  phrases: PhrasebankPhrase[];
}

export interface LanguageCard {
  id: string;
  language: LanguageId;
  deck: LanguageDeckId;
  /** 0 表示还没分组。 */
  groupNo: number;
  lemma: string;
  /** 日语假名读音；英语为空。 */
  kana: string;
  /** 日语罗马音；英语为空。 */
  romaji: string;
  phonetic: string;
  meaning: string;
  example: string;
  tags: string[];
  source: 'builtin' | 'manual' | 'import';
  state: LanguageCardState;
  dueAt: string;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  lastReviewAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LanguageStats {
  dueCount: number;
  newCount: number;
  learnedCount: number;
  todayReviewed: number;
  todayNew: number;
  /** 最近 30 天“模糊/正确”占真正复习的比例（0–1）；新词/学习步不计入。 */
  accuracy: number;
  streakDays: number;
  totalReviews: number;
}

export interface LanguageSnapshot {
  settings: LanguageSettings;
  decks: LanguageDeck[];
  stats: LanguageStats;
  serverNow: string;
}

/** 房间首屏一次拉齐：设置/词表/统计/队列/分组/今日/词库。 */
export interface LanguageState extends LanguageSnapshot {
  queue: LanguageCard[];
  groups: LanguageGroup[];
  today: LanguageToday;
  cards: LanguageCard[];
}

export interface LanguageQueue {
  cards: LanguageCard[];
  stats: LanguageStats;
  serverNow: string;
}

/** 一组是当时一起发下来的一批新词（默认等于 dailyNew），用于“复习往期”按组复习。 */
export interface LanguageGroup {
  number: number;
  /** 第 1 组 → 第一组。 */
  label: string;
  deck: LanguageDeckId;
  total: number;
  learned: number;
  /** 组里现在到期的张数（只统计已学过的）。 */
  due: number;
}

export interface LanguageGroupsResponse {
  groups: LanguageGroup[];
  serverNow: string;
}

export interface LanguageReviewResult {
  card: LanguageCard;
  stats: LanguageStats;
  scheduledDays: number;
}

export interface LanguageAddInput {
  lemma: string;
  meaning: string;
  /** 日语假名读音；英语忽略。 */
  kana?: string;
  /** 日语罗马音；英语忽略。 */
  romaji?: string;
  phonetic?: string;
  example?: string;
  tags?: string[];
}

export interface LanguageImportInput {
  words?: LanguageAddInput[];
  /** 粘贴/上传的 CSV/TSV 文本；与 words 二选一。 */
  text?: string;
  /** 导入到哪个词表；默认当前词表。 */
  deck?: LanguageDeckId;
}

export interface LanguageImportRow {
  line: number;
  lemma: string;
  meaning: string;
  kana: string;
  romaji: string;
  phonetic: string;
  example: string;
  status: 'ok' | 'duplicate' | 'invalid';
  reason?: string;
}

export interface LanguageImportPreview {
  deck: LanguageDeckId;
  deckName: string;
  rows: LanguageImportRow[];
  summary: { total: number; ok: number; duplicate: number; invalid: number };
}

export interface LanguageDeckCreateInput {
  name: string;
  description?: string;
  /** 默认英语；日语自定义词表导入时按假名/罗马音列解析。 */
  language?: LanguageId;
}

export interface LanguageDeckUpdateInput {
  id: LanguageDeckId;
  name?: string;
  description?: string;
}

export interface LanguageCardsResponse {
  cards: LanguageCard[];
  serverNow: string;
}

export interface LanguageImportResult {
  added: number;
  skipped: number;
  snapshot: LanguageSnapshot;
}

export type LanguageReadingLevel = 'A2' | 'B1' | 'B2';

export interface LanguageReadingQuestion {
  prompt: string;
  options: string[];
  /** 正确选项下标。 */
  answer: number;
  explanation: string;
}

export interface LanguageReadingExercise {
  id: string;
  title: string;
  passage: string;
  level: LanguageReadingLevel;
  questions: LanguageReadingQuestion[];
  /** model = 本次用模型生成；builtin = 没配 Key/演示模式下的内置短文。 */
  source: 'model' | 'builtin';
  createdAt: string;
}

export interface LanguageReadingCheckItem {
  prompt: string;
  options: string[];
  answer: number;
  /** 用户选择的下标；没选为 null。 */
  chosen: number | null;
  correct: boolean;
  explanation: string;
}

export interface LanguageReadingCheckResult {
  exercise: LanguageReadingExercise;
  score: number;
  total: number;
  items: LanguageReadingCheckItem[];
}

export interface LanguageWritingPrompt {
  id: string;
  title: string;
  prompt: string;
  tips: string[];
  minWords: number;
}

export interface LanguageWritingScores {
  /** 任务完成 1–9。 */
  task: number;
  /** 连贯衔接 1–9。 */
  coherence: number;
  /** 词汇资源 1–9。 */
  lexical: number;
  /** 语法多样性与准确性 1–9。 */
  grammar: number;
}

export interface LanguageWritingFix {
  original: string;
  suggestion: string;
  reason: string;
}

export interface LanguageWritingFeedback {
  id: string;
  prompt: LanguageWritingPrompt;
  text: string;
  wordCount: number;
  scores: LanguageWritingScores;
  overall: number;
  strengths: string[];
  fixes: LanguageWritingFix[];
  rewritten: string;
  createdAt: string;
}

export interface LanguageWritingFeedbackInput {
  text: string;
  /** 当前题目；不传则用服务端保存/默认题目。 */
  prompt?: LanguageWritingPrompt;
}

/** 0 = 没懂，1 = 大意，2 = 全懂；null = 今天还没读。 */
export type LanguageUnderstanding = 0 | 1 | 2;

export interface LanguageMaterial {
  id: string;
  language: LanguageId;
  level: string;
  kind: 'dialogue' | 'passage';
  title: string;
  body: string;
  translation: string;
  audio: string;
  tags: string[];
  source: 'builtin' | 'import';
  /** 今天读到什么程度；null 表示今天没标记过。 */
  understood: LanguageUnderstanding | null;
  /** 今天是否标记过“读过”。 */
  read: boolean;
  /** 今天是否听过（盲听/逐句/听写/跟读后标记）。 */
  listened: boolean;
  createdAt: string;
}

/** 雅思听力专项的 section（1–4）。 */
export type LanguageListeningSection = 1 | 2 | 3 | 4;
/** form/notes 是填空，choice 是单选，dictation 是逐句拼写。 */
export type LanguageListeningKind = 'form' | 'notes' | 'choice' | 'dictation';

export interface LanguageListeningQuestion {
  id: string;
  prompt: string;
  options?: string[];
  hint?: string;
}

/** 发给前端的题面：不含 answer/transcript 字段；script 只用于 TTS，UI 交卷前不展示。 */
export interface LanguageListeningDrill {
  id: string;
  title: string;
  section: LanguageListeningSection;
  kind: LanguageListeningKind;
  instruction: string;
  /** TTS 朗读用；UI 在交卷前不显示。 */
  script: string;
  questions: LanguageListeningQuestion[];
  tips: string[];
}

export interface LanguageListeningResultItem {
  id: string;
  prompt: string;
  given: string;
  expected: string;
  correct: boolean;
}

export interface LanguageListeningCheckResult {
  drillId: string;
  title: string;
  score: number;
  total: number;
  items: LanguageListeningResultItem[];
  transcript: string;
}

export interface LanguageListeningAttempt {
  id: string;
  drillId: string;
  title: string;
  score: number;
  total: number;
  createdAt: string;
}

/** 本地剑桥雅思真题库：只索引本机文件，不复制音频/PDF。 */
export interface IeltsSectionInfo {
  id: string;
  section: 1 | 2 | 3 | 4;
  fileName: string;
  size: number;
}

export interface IeltsTestInfo {
  id: string;
  book: number;
  test: 1 | 2 | 3 | 4;
  pdfId: string;
  pdfName: string;
  pdfSize: number;
  pages: number[];
  readingPages: number[];
  /** [Task 1 页, Task 2 页]；没有独立写作页时为空数组。 */
  writingPages: number[];
  readingAnswerPages: number[];
  /** Task 2 题面文字（只收真实真题；C20 Test1 缺 Task 2，留空）。 */
  writingPromptTask2: string;
  writingTitleTask2: string;
  hasAnswerKey: boolean;
  hasReadingAnswerKey: boolean;
  sections: IeltsSectionInfo[];
}

export interface IeltsBookInfo {
  book: number;
  tests: IeltsTestInfo[];
}

export interface IeltsLibrarySnapshot {
  root: string;
  books: IeltsBookInfo[];
  missingBooks: number[];
  scannedAt: string;
}

export interface IeltsAttempt {
  id: string;
  book: number;
  test: number;
  score: number;
  total: number;
  note: string;
  /** 四个 Section 各对几题；自评记录可能没有。 */
  sections?: number[];
  autoGraded?: boolean;
  createdAt: string;
}

export interface IeltsResultItem {
  number: number;
  given: string;
  expected: string;
  correct: boolean;
}

export interface IeltsCheckResult {
  book: number;
  test: number;
  score: number;
  total: number;
  sectionScores: number[];
  band: string;
  items: IeltsResultItem[];
}

export interface IeltsReadingCheckResult {
  book: number;
  test: number;
  score: number;
  total: number;
  /** Passage 1 / 2 / 3 各对几题（13/13/14）。 */
  sectionScores: number[];
  band: string;
  items: IeltsResultItem[];
}

export interface IeltsReadingAttempt {
  id: string;
  book: number;
  test: number;
  score: number;
  total: number;
  /** Passage 1 / 2 / 3 各对几题（13/13/14）。 */
  passageScores: number[];
  band: string;
  createdAt: string;
}

/** 真题写作草稿：按 book/test/task 只留一份，刷新/重启后还在。 */
export interface IeltsWritingDraft {
  key: string;
  book: number;
  test: number;
  task: 1 | 2;
  text: string;
  updatedAt: string;
}

/** 剑桥真题 Task 1/2 的四维批改记录。 */
export interface IeltsWritingReview {
  id: string;
  book: number;
  test: number;
  task: 1 | 2;
  promptTitle: string;
  prompt: string;
  text: string;
  wordCount: number;
  scores: LanguageWritingScores;
  overall: number;
  strengths: string[];
  fixes: LanguageWritingFix[];
  rewritten: string;
  /** Task 1 批改时用户补充的图表信息；Task 2 没有。 */
  chartNotes?: string;
  createdAt: string;
}

/** 雅思写作素材：话题观点树里的一段（标题或要点）。 */
export interface IeltsCorpusBlock {
  kind: 'heading' | 'point';
  /** 1 = 话题下的主要板块，2/3 = 子标题，4 = 更深一层的要点。 */
  level: 1 | 2 | 3 | 4;
  text: string;
  /** 原始讲义里没有明确层级、按段落保留下来的行。 */
  loose?: boolean;
}

export interface IeltsCorpusTopic {
  id: string;
  title: string;
  titleZh: string;
  blocks: IeltsCorpusBlock[];
}

export interface IeltsCorpusWord {
  id: string;
  categoryId: string;
  category: string;
  categoryZh: string;
  en: string;
  zh: string;
}

export interface IeltsCorpusPattern {
  id: string;
  fnZh: string;
  fn: string;
  pattern: string;
  usage: string;
  example: string;
  note?: string;
}

/** 写作素材库。正文在本机 data/ielts-writing/corpus.json，不进仓库/安装包。 */
export interface IeltsWritingCorpus {
  version: number;
  source: string;
  updatedAt: string;
  topics: IeltsCorpusTopic[];
  words: IeltsCorpusWord[];
  patterns: IeltsCorpusPattern[];
}

export interface IeltsCorpusProgress {
  favorites: string[];
  mastered: string[];
  updatedAt: string;
}

export interface IeltsCorpusSnapshot {
  available: boolean;
  corpus: IeltsWritingCorpus | null;
  progress: IeltsCorpusProgress;
}

export type IeltsWrongReason =
  | '没听到'
  | '拼写'
  | '同义替换'
  | '数字'
  | '走神'
  | '语速'
  | '';

export interface IeltsWrongQuestion {
  key: string;
  book: number;
  test: number;
  number: number;
  section: number;
  given: string;
  expected: string;
  reason: IeltsWrongReason;
  stage: number;
  dueAt: string;
  createdAt: string;
  lastSeenAt: string;
}

export type LanguageOutputLevel = 'all' | 'N5' | 'N4' | 'N3';

export interface LanguageOutputPrompt {
  id: string;
  language: LanguageId;
  title: string;
  prompt: string;
  tips: string[];
  minWords: number;
  /** 日语分级输出题的等级；英语/旧题为空。 */
  level?: 'N5' | 'N4' | 'N3';
}

export interface LanguageOutputFix {
  original: string;
  suggestion: string;
  reason: string;
}

export interface LanguageOutputFeedback {
  corrected: string;
  praise: string[];
  fixes: LanguageOutputFix[];
}

export interface LanguageOutput {
  id: string;
  language: LanguageId;
  prompt: LanguageOutputPrompt;
  text: string;
  /** null = 没配 Key/演示模式，只记录不批改。 */
  feedback: LanguageOutputFeedback | null;
  createdAt: string;
}

export interface LanguageToday {
  language: LanguageId;
  dueCount: number;
  newCount: number;
  weakCount: number;
  reviewedToday: number;
  learnedToday: number;
  material: LanguageMaterial | null;
  materialDone: boolean;
  outputPrompt: LanguageOutputPrompt;
  outputDone: boolean;
  serverNow: string;
}

/** 错误本里的一条：output = 输出批改里收下的错句；weak = 忘记过/重学中的词。 */
export interface LanguageErrorItem {
  kind: 'output' | 'weak';
  card: LanguageCard;
}

/** 最近 7 天（含今天）的复盘数据，不持久化，按需计算。 */
export interface LanguageWeekly {
  language: LanguageId;
  /** YYYY-MM-DD */
  weekStart: string;
  weekEnd: string;
  /** 最近 7 个本地日的复习量，给复盘小图用。 */
  days: Array<{ day: string; reviews: number }>;
  reviewed: number;
  newWords: number;
  /** 0–1 */
  accuracy: number;
  inputs: number;
  /** 其中标记过“读过”的段数。 */
  readInputs: number;
  /** 其中标记过“听过”的段数。 */
  listenInputs: number;
  outputs: number;
  fixes: number;
  weakCount: number;
  topErrors: Array<{ label: string; count: number }>;
  serverNow: string;
}

export type TaskStatus = 'open' | 'done' | 'cancelled';
export type TaskPriority = 0 | 1 | 2 | 3;

/** 普通日程任务的完成条件：手动勾选，或累计专注满 N 分钟（可限定专注任务）。 */
export type TaskConditionType = 'manual' | 'focus_minutes';

export interface ScheduleTask {
  id: string;
  title: string;
  notes: string;
  /** ISO 时间；null 表示没有具体时间。 */
  dueAt: string | null;
  durationMin: number;
  priority: TaskPriority;
  tags: string[];
  status: TaskStatus;
  conditionType: TaskConditionType;
  conditionTarget: number;
  /** 只统计这个专注任务名的分钟数；空字符串=任意专注。 */
  conditionFocusTitle: string;
  /** 到点是否通过主动消息提醒。 */
  remind: boolean;
  remindedAt: string | null;
  source: 'manual' | 'import' | 'chat';
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface ScheduleSnapshot {
  tasks: ScheduleTask[];
  serverNow: string;
}

export type CalendarStatus = 'planned' | 'done' | 'cancelled';
export type CalendarRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';
/** 改/删重复日程时的作用范围。 */
export type CalendarEditScope = 'occurrence' | 'following' | 'all';

export interface CalendarCategory {
  id: string;
  label: string;
  color: string;
  sort: number;
}

export interface CalendarEvent {
  id: string;
  masterId: string;
  title: string;
  notes: string;
  /** 定时事件为 ISO；全天事件为 YYYY-MM-DD。 */
  startAt: string;
  endAt: string;
  /** 本次展开的实际时间（重复事件用；非重复事件与 startAt 相同）。 */
  occurrenceStart: string;
  occurrenceEnd: string;
  allDay: boolean;
  category: string;
  status: CalendarStatus;
  important: boolean;
  recurrence: CalendarRecurrence;
  rrule: string | null;
  /** 重复结束日期；空表示一直重复。 */
  recurrenceUntil: string | null;
  remindStart: boolean;
  remindBefore: number;
  source: 'manual' | 'task' | 'cycle';
  taskId?: string;
  /** 这条 occurrence 是单次例外（改过时间/内容或被单独修改），不是整条系列。 */
  isException?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarSnapshot {
  events: CalendarEvent[];
  categories: CalendarCategory[];
  start: string;
  end: string;
  serverNow: string;
}

export interface CalendarEventInput {
  title: string;
  notes?: string;
  startAt: string;
  endAt: string;
  allDay?: boolean;
  category?: string;
  important?: boolean;
  recurrence?: CalendarRecurrence;
  /** 重复结束日期（YYYY-MM-DD，含当天）。 */
  recurrenceUntil?: string | null;
  remindStart?: boolean;
  /** 提前多少分钟；0 表示不提前。 */
  remindBefore?: number;
}

export interface CalendarEventUpdateInput extends Partial<CalendarEventInput> {
  id: string;
  status?: CalendarStatus;
  /** 默认 all；重复日程可只改本次或此后。 */
  scope?: CalendarEditScope;
  /** occurrence/following 必填：这条 occurrence 的原始开始（ISO 或 YYYY-MM-DD）。 */
  occurrenceStart?: string;
}

export interface CalendarEventDeleteInput {
  id: string;
  scope?: CalendarEditScope;
  occurrenceStart?: string;
}

export type CyclePredictionSource = 'history' | 'settings';

/** 一次真实的经期记录；开始日必填，结束日可以后补。 */
export interface CyclePeriod {
  id: string;
  /** YYYY-MM-DD */
  startDate: string;
  /** 经期最后一天（含当天）；空字符串表示还没记录结束日。 */
  endDate: string;
  note: string;
  /** manual = 用户补录/修改；legacy = 从旧版“最近一次开始日”迁移。 */
  source: 'manual' | 'legacy';
  createdAt: string;
  updatedAt: string;
}

export interface CyclePeriodInput {
  startDate: string;
  endDate?: string;
  note?: string;
}

export interface CyclePeriodUpdateInput {
  id: string;
  startDate?: string;
  /** null 表示清空结束日，改回“未记录”。 */
  endDate?: string | null;
  note?: string;
}

export interface CycleSettings {
  /** 男性隐藏入口；女/其他可见。 */
  visible: boolean;
  enabled: boolean;
  reminders: boolean;
  /** 历史样本不足时的兜底周期。 */
  cycleDays: number;
  /** 历史样本不足时的兜底经期长度。 */
  periodDays: number;
}

export interface CycleState extends CycleSettings {
  today: string;
  /** 最后一次记录的经期开始日；没有记录时为 null。 */
  lastStart: string | null;
  /** 下一次预计开始日；没有记录时为 null。 */
  nextStart: string | null;
  daysUntilNext: number | null;
  /** 今天在经期内的第几天（1 开始）；不在经期为 null。 */
  currentDay: number | null;
  predictedStarts: string[];
  /** 预测实际采用的周期长度（最近 3–6 次中位数，或设置兜底）。 */
  medianCycleDays: number;
  /** 预测实际采用的经期长度（最近记录中位数，或设置兜底）。 */
  medianPeriodDays: number;
  /** 有效周期间隔样本数；不足 2 个时用设置兜底。 */
  cycleSampleCount: number;
  predictionSource: CyclePredictionSource;
}

export interface CycleSnapshot {
  /** 按开始日倒序（最新在前）。 */
  periods: CyclePeriod[];
  state: CycleState;
  serverNow: string;
}

/** 一条随记。文本是唯一内容；可见性决定 AI 能否在相关时读到它。 */
export interface Note {
  id: string;
  text: string;
  /** true = “被 AI 看见”，可进入相关时的聊天背景；false = 只存在本机，永不发给模型。 */
  visible: boolean;
  /** 自动识别的敏感内容；即使可见，也只在该话题被主动提起时用。 */
  sensitive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NoteCreateInput {
  text: string;
  /** 新建时默认 true（用户 2026-11-05 确认：发布前可改，默认被看见）。 */
  visible?: boolean;
}

export interface NoteUpdateInput {
  id: string;
  text?: string;
  visible?: boolean;
}

export interface NoteSnapshot {
  /** 按创建时间倒序（最新在前）。 */
  notes: Note[];
  visibleCount: number;
  serverNow: string;
}

/** 旧随记回填到记忆前的只读预览；不调用模型、不写卡片。 */
export interface NoteMemoryPreview {
  /** 所有随记条数。 */
  total: number;
  /** “AI 可见”的条数。 */
  visible: number;
  /** 可见且非敏感、可以整理的条数。 */
  eligible: number;
  /** 已经整理成记忆卡（或判定没有长期价值）的条数。 */
  captured: number;
  /** 还没整理过、下次会处理的条数（含之前失败的）。 */
  pending: number;
  /** 上次整理调用失败、可重试的条数。 */
  failed: number;
  /** 因为敏感被跳过的条数（可见但敏感）。 */
  skippedSensitive: number;
  /** 因为“不被 AI 看见”被跳过的条数。 */
  skippedHidden: number;
  /** 前几条待整理随记，用来让用户确认范围。 */
  sample: Array<{ id: string; createdAt: string; text: string }>;
  serverNow: string;
}

export interface NoteMemoryBackfillResult {
  /** 这次排进队列的条数。 */
  queued: number;
  /** 已经整理过 / 无需整理的条数。 */
  skipped: number;
  serverNow: string;
}

export interface TaskCreateInput {
  title: string;
  notes?: string;
  dueAt?: string | null;
  durationMin?: number;
  priority?: TaskPriority;
  tags?: string[];
  remind?: boolean;
  conditionType?: TaskConditionType;
  conditionTarget?: number;
  conditionFocusTitle?: string;
}

export interface TaskUpdateInput {
  id: string;
  title?: string;
  notes?: string;
  dueAt?: string | null;
  durationMin?: number;
  priority?: TaskPriority;
  tags?: string[];
  remind?: boolean;
  status?: TaskStatus;
  conditionType?: TaskConditionType;
  conditionTarget?: number;
  conditionFocusTitle?: string;
}

export interface MemoryExtractInput {
  messages?: ChatMessage[];
  instruction?: string;
  /** 手动“整理记忆”：整段还没安静下来也先整理最后 12 条（不推进自动游标）。 */
  force?: boolean;
}

export interface MemoryExtractResult {
  added: number;
  cards: MemoryCard[];
  message: string;
  /** L1 情节摘要写入成功时的 id（失败/重复时省略，不影响卡片整理）。 */
  episodeId?: string;
}

export interface MemoryUpdateInput {
  id: string;
  action: 'approve' | 'reject' | 'archive' | 'delete' | 'edit';
  text?: string;
  visibility?: MemoryVisibility;
  sensitivity?: MemorySensitivity;
}

export type WritingKind = 'novel' | 'short' | 'essay';
export type WritingProjectStatus = 'drafting' | 'revising' | 'done';
export type WritingPlanningState = 'fixed' | 'flexible' | 'undefined';
export type WritingExportFormat = 'markdown-dir' | 'markdown-single' | 'txt';

export interface WritingProject {
  id: string;
  title: string;
  kind: WritingKind;
  status: WritingProjectStatus;
  targetWords: number;
  dailyGoal: number;
  color: string;
  summary: string;
  wordCount: number;
  sceneCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WritingPart {
  id: string;
  projectId: string;
  title: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface WritingChapter {
  id: string;
  projectId: string;
  partId: string | null;
  title: string;
  synopsis: string;
  notes: string;
  status: 'draft' | 'revised' | 'done';
  tags: string[];
  wordCount: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface WritingFontRange {
  from: number;
  to: number;
  size: number;
}

export interface WritingScene {
  id: string;
  projectId: string;
  chapterId: string;
  title: string;
  contentMd: string;
  synopsis: string;
  notes: string;
  planningState: WritingPlanningState;
  status: 'draft' | 'revised' | 'done';
  tags: string[];
  fontRanges: WritingFontRange[];
  wordCount: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface WritingBeat {
  id: string;
  projectId: string;
  sceneId: string;
  text: string;
  done: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface WritingProjectDetail {
  project: WritingProject;
  parts: WritingPart[];
  chapters: WritingChapter[];
  scenes: WritingScene[];
  beats: WritingBeat[];
  serverNow: string;
}

export interface WritingSnapshot {
  projects: WritingProject[];
  serverNow: string;
}

export interface WritingDailyStat {
  day: string;
  words: number;
  goalMet: boolean;
}

export interface WritingGoalStats {
  projectId: string;
  dailyGoal: number;
  today: string;
  todayWords: number;
  todayGoalMet: boolean;
  streak: number;
  days: WritingDailyStat[];
}

export type WritingReadingStatus = 'reading' | 'done' | 'paused';

export interface WritingReading {
  id: string;
  projectId: string;
  title: string;
  author: string;
  status: WritingReadingStatus;
  excerpt: string;
  why: string;
  reflection: string;
  createdAt: string;
  updatedAt: string;
}

export interface WritingReadingSnapshot {
  readings: WritingReading[];
  serverNow: string;
}

export interface WritingReadingCreateInput {
  projectId: string;
  title: string;
  author?: string;
  status?: WritingReadingStatus;
  excerpt?: string;
  why?: string;
  reflection?: string;
}

export interface WritingReadingUpdateInput {
  id: string;
  title?: string;
  author?: string;
  status?: WritingReadingStatus;
  excerpt?: string;
  why?: string;
  reflection?: string;
}

/** 作品内随记：只属于当前作品，不和全局“随记”房间混。 */
export interface WritingNote {
  id: string;
  projectId: string;
  text: string;
  tags: string;
  createdAt: string;
  updatedAt: string;
}

export interface WritingNotesSnapshot {
  notes: WritingNote[];
  serverNow: string;
}

export interface WritingNoteCreateInput {
  projectId: string;
  text: string;
  tags?: string;
}

export interface WritingNoteUpdateInput {
  id: string;
  text?: string;
  tags?: string;
}

export type WritingAiMode = 'review' | 'brainstorm';

/** 写作侧栏的一轮对话：角色只允许 user/assistant。 */
export interface WritingAiTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface WritingAiInput {
  projectId: string;
  sceneId: string;
  mode: WritingAiMode;
  prompt?: string;
  /** 本场景之前的对话；服务端只取最近 6 条、每条截断 2000 字。 */
  history?: WritingAiTurn[];
}

export interface WritingAiResult {
  text: string;
  model: string;
  mode: WritingAiMode;
}

export interface WritingProjectCreateInput {
  title: string;
  kind?: WritingKind;
  targetWords?: number;
  dailyGoal?: number;
  color?: string;
  summary?: string;
}

export interface WritingProjectUpdateInput {
  id: string;
  title?: string;
  kind?: WritingKind;
  status?: WritingProjectStatus;
  targetWords?: number;
  dailyGoal?: number;
  color?: string;
  summary?: string;
}

export interface WritingProjectArchiveInput {
  id: string;
  archived: boolean;
}

export interface WritingIdInput {
  id: string;
}

export interface WritingPartCreateInput {
  projectId: string;
  title: string;
}

export interface WritingPartUpdateInput {
  id: string;
  title?: string;
}

export interface WritingChapterCreateInput {
  projectId: string;
  partId?: string | null;
  title?: string;
}

export interface WritingChapterUpdateInput {
  id: string;
  partId?: string | null;
  title?: string;
  synopsis?: string;
  notes?: string;
  status?: WritingChapter['status'];
  tags?: string[];
}

export interface WritingSceneCreateInput {
  projectId: string;
  chapterId: string;
  title?: string;
}

export interface WritingSceneUpdateInput {
  id: string;
  title?: string;
  synopsis?: string;
  notes?: string;
  planningState?: WritingPlanningState;
  status?: WritingScene['status'];
  tags?: string[];
}

export interface WritingSceneSaveInput {
  id: string;
  contentMd: string;
  fontRanges?: WritingFontRange[];
}

export interface WritingBeatCreateInput {
  projectId: string;
  sceneId: string;
  text: string;
}

export interface WritingBeatUpdateInput {
  id: string;
  text?: string;
  done?: boolean;
}

export interface WritingReorderInput {
  projectId: string;
  entity: 'part' | 'chapter' | 'scene' | 'beat';
  /** 同一父级下的完整顺序；服务端按顺序重写 sort_order。 */
  ids: string[];
  /**
   * 可选：把这些条目移到新的父级（章 → 卷的 partId，场 → 章的 chapterId）。
   * 传了就必须是该作品下的合法父级（章的 parentId 可为 null = 未分卷）；
   * 不传表示只重排、不动父级。
   */
  parentId?: string | null;
}

export type WritingExportScope =
  | { kind: 'all' }
  | { kind: 'chapter'; id: string }
  | { kind: 'scene'; id: string };

export interface WritingExportInput {
  projectId: string;
  format: WritingExportFormat;
  /** 不传 = 整本；chapter/scene 只导出当前节选（2.154）。 */
  scope?: WritingExportScope;
}

export interface WritingExportResult {
  path: string;
  files: string[];
  format: WritingExportFormat;
}

export type WritingCodexKind = 'character' | 'location' | 'item' | 'faction' | 'concept';

export interface WritingCodexEntry {
  id: string;
  projectId: string;
  kind: WritingCodexKind;
  name: string;
  aliases: string[];
  summary: string;
  details: string;
  custom: Record<string, string>;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface WritingCodexRelation {
  id: string;
  projectId: string;
  fromId: string;
  toId: string;
  kind: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface WritingCodexSceneLink {
  id: string;
  projectId: string;
  entryId: string;
  sceneId: string;
  role: 'pov' | 'mentioned';
  createdAt: string;
}

export interface WritingCodexSnapshot {
  entries: WritingCodexEntry[];
  relations: WritingCodexRelation[];
  links: WritingCodexSceneLink[];
  serverNow: string;
}

export interface WritingCodexEntryCreateInput {
  projectId: string;
  kind?: WritingCodexKind;
  name: string;
  aliases?: string[];
  summary?: string;
  details?: string;
  custom?: Record<string, string>;
}

export interface WritingCodexEntryUpdateInput {
  id: string;
  kind?: WritingCodexKind;
  name?: string;
  aliases?: string[];
  summary?: string;
  details?: string;
  custom?: Record<string, string>;
}

export interface WritingCodexRelationCreateInput {
  projectId: string;
  fromId: string;
  toId: string;
  kind?: string;
  description?: string;
}

export interface WritingCodexRelationUpdateInput {
  id: string;
  kind?: string;
  description?: string;
}

export interface WritingCodexLinkInput {
  projectId: string;
  entryId: string;
  sceneId: string;
  role?: 'pov' | 'mentioned';
}

export type WritingPlotlineKind = 'main' | 'sub';
export type WritingPlotlineStatus = 'planned' | 'active' | 'done' | 'paused';
export type WritingPlotEventStatus = 'planned' | 'active' | 'done' | 'dropped';

export interface WritingPlotline {
  id: string;
  projectId: string;
  title: string;
  kind: WritingPlotlineKind;
  status: WritingPlotlineStatus;
  color: string;
  summary: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface WritingPlotEvent {
  id: string;
  projectId: string;
  plotlineId: string;
  chapterId: string | null;
  sceneId: string | null;
  title: string;
  summary: string;
  status: WritingPlotEventStatus;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface WritingPlotSnapshot {
  plotlines: WritingPlotline[];
  events: WritingPlotEvent[];
  serverNow: string;
}

export interface WritingPlotlineCreateInput {
  projectId: string;
  title: string;
  kind?: WritingPlotlineKind;
  status?: WritingPlotlineStatus;
  color?: string;
  summary?: string;
}

export interface WritingPlotlineUpdateInput {
  id: string;
  title?: string;
  kind?: WritingPlotlineKind;
  status?: WritingPlotlineStatus;
  color?: string;
  summary?: string;
}

export interface WritingPlotEventCreateInput {
  projectId: string;
  plotlineId: string;
  chapterId?: string | null;
  sceneId?: string | null;
  title: string;
  summary?: string;
  status?: WritingPlotEventStatus;
}

export interface WritingPlotEventUpdateInput {
  id: string;
  chapterId?: string | null;
  sceneId?: string | null;
  title?: string;
  summary?: string;
  status?: WritingPlotEventStatus;
}

export interface LabApi {
  getSettings(): Promise<PublicSettings>;
  saveSettings(input: SettingsSaveInput): Promise<PublicSettings>;
  getUsage(): Promise<UsageSnapshot>;
  backupData(): Promise<BackupResult>;
  exportData(): Promise<ExportResult>;
  listBackups(): Promise<{ backups: BackupEntry[] }>;
  restoreBackup(name: string): Promise<RestoreStageResult>;
  clearChatHistory(): Promise<{ ok: boolean }>;
  openDataDir(): Promise<{ ok: boolean }>;
  /** 打开数据目录内的文件/文件夹（导出结果、备份目录）；目录外会被服务端拒绝。 */
  openDataPath(path: string): Promise<{ ok: boolean; path: string }>;
  clearApiKey(): Promise<PublicSettings>;
  getPersona(): Promise<{ text: string; path: string }>;
  sendChat(input: ChatSendInput): Promise<{ started: boolean }>;
  getChatHistory(query?: ChatHistoryQuery): Promise<ChatHistoryResponse>;
  saveChatHistory(input: ChatHistorySaveInput): Promise<{ ok: boolean; count: number }>;
  cancelChat(requestId: string): Promise<{ cancelled: boolean }>;
  onChatEvent(callback: (event: ChatEvent) => void): () => void;
  proposePatch(input: DebugProposeInput): Promise<PersonaPatchProposal>;
  previewPatch(input: DebugPreviewInput): Promise<PreviewResult>;
  applyPatch(input: DebugApplyInput): Promise<{
    patch: PersonaPatch;
    settings: PublicSettings;
    patches: PersonaPatch[];
  }>;
  revertPatch(input: DebugRevertInput): Promise<{
    settings: PublicSettings;
    patches: PersonaPatch[];
  }>;
  activatePatch(input: DebugRevertInput): Promise<{
    settings: PublicSettings;
    patches: PersonaPatch[];
  }>;
  listPatches(): Promise<PersonaPatch[]>;
  getPreferences(): Promise<AppPreferences>;
  savePreferences(input: AppPreferences): Promise<AppPreferences>;
  saveAppearance(theme: ThemeSettings): Promise<ThemeSettings>;
  searchPlaces(query: string): Promise<WeatherPlace[]>;
  getWeather(force?: boolean): Promise<WeatherReport | null>;
  getProactive(): Promise<ProactiveMessage[]>;
  onProactiveEvent(callback: (message: ProactiveMessage) => void): () => void;
  sendFeedback(input: FeedbackInput): Promise<FeedbackResult>;
  compareReply(input: CompareReplyInput): Promise<CompareReplyResult>;
  getMemory(): Promise<MemorySnapshot>;
  extractMemory(input: MemoryExtractInput): Promise<MemoryExtractResult>;
  updateMemory(input: MemoryUpdateInput): Promise<MemorySnapshot>;
  rebuildMemory(): Promise<MemorySnapshot>;
  demoMemoryEvent(text?: string): Promise<{ eventId: string }>;
  getMemoryContext(input: MemoryContextInput): Promise<MemoryContextPack>;
  getMemoryEpisodes(limit?: number, includeArchived?: boolean): Promise<MemoryEpisodeView[]>;
  getMemoryEpisodeMessages(id: string): Promise<{ id: string; messages: ChatMessage[] }>;
  setMemoryEpisodeStatus(
    id: string,
    status: 'active' | 'archived',
  ): Promise<{ ok: boolean; status?: 'active' | 'archived' }>;
  deleteMemoryEpisode(id: string): Promise<{ ok: boolean }>;
  /** 只读查重候选；不会自动合并/归档。 */
  getMemoryDuplicates(threshold?: number): Promise<MemoryDuplicatePair[]>;
  getMemoryRooms(): Promise<MemoryRoomsResponse>;
  summarizeMemoryRoom(room: string): Promise<MemoryRoomOverview>;
  getFocus(): Promise<FocusSnapshot>;
  startFocus(input: FocusStartInput): Promise<FocusSnapshot>;
  pauseFocus(): Promise<FocusSnapshot>;
  resumeFocus(): Promise<FocusSnapshot>;
  finishFocus(input: FocusFinishInput): Promise<FocusFinishResult>;
  /** 番茄钟专用：结束当前阶段（不计完成），立刻进入下一阶段。 */
  skipFocusPhase(): Promise<FocusSnapshot>;
  getPlanToday(): Promise<PlanToday>;
  /** 跨天历史：只读，一次最多 180 天；返回含未完成的条目。 */
  getPlanHistory(from: string, to: string): Promise<PlanItem[]>;
  generatePlan(input?: PlanGenerateInput): Promise<PlanDraft>;
  confirmPlan(draft: PlanDraft): Promise<PlanToday>;
  completePlanItem(id: string): Promise<PlanToday>;
  skipPlanItem(id: string): Promise<PlanToday>;
  schedulePlanItem(id: string): Promise<PlanToday>;
  createPlanGoal(input: PlanGoalInput): Promise<PlanToday>;
  setPlanGoalStatus(id: string, status: PlanGoalStatus): Promise<PlanToday>;
  createPlanStage(input: PlanStageInput): Promise<PlanToday>;
  updatePlanStage(input: PlanStageUpdateInput): Promise<PlanToday>;
  deletePlanStage(id: string): Promise<PlanToday>;
  setPlanStageStatus(id: string, status: PlanStageStatus): Promise<PlanToday>;
  generatePlanStages(goalId: string): Promise<PlanStageDraft>;
  savePlanStages(goalId: string, stages: PlanDraftStage[]): Promise<PlanToday>;
  getLanguage(): Promise<LanguageSnapshot>;
  getLanguageState(): Promise<LanguageState>;
  saveLanguageSettings(input: LanguageSettings): Promise<LanguageSnapshot>;
  getLanguageQueue(
    mode?: LanguageQueueMode,
    group?: number,
    deck?: LanguageDeckId,
  ): Promise<LanguageQueue>;
  getLanguagePlan(): Promise<LanguagePlan>;
  getLanguagePlanSession(kind: 'review' | 'new' | 'course'): Promise<LanguagePlanSession>;
  saveLanguageDeckPlan(input: {
    id: LanguageDeckId;
    state?: LanguageDeckState;
    weight?: number;
  }): Promise<LanguageSnapshot>;
  getPhrasebank(): Promise<PhrasebankResponse>;
  getLanguageGroups(): Promise<LanguageGroupsResponse>;
  reviewLanguageCard(input: {
    cardId: string;
    rating: LanguageRating;
  }): Promise<LanguageReviewResult>;
  addLanguageWord(input: LanguageAddInput): Promise<LanguageSnapshot>;
  importLanguageWords(input: LanguageImportInput): Promise<LanguageImportResult>;
  previewLanguageImport(input: {
    text?: string;
    deck?: LanguageDeckId;
    file?: { name: string; base64: string };
  }): Promise<LanguageImportPreview>;
  createLanguageDeck(input: LanguageDeckCreateInput): Promise<{
    deck: LanguageDeck;
    snapshot: LanguageSnapshot;
  }>;
  updateLanguageDeck(input: LanguageDeckUpdateInput): Promise<{
    deck: LanguageDeck;
    snapshot: LanguageSnapshot;
  }>;
  deleteLanguageDeck(id: LanguageDeckId): Promise<LanguageSnapshot>;
  getLanguageCards(query?: string): Promise<LanguageCardsResponse>;
  deleteLanguageCard(id: string): Promise<LanguageSnapshot>;
  generateLanguageReading(input: {
    level?: LanguageReadingLevel;
  }): Promise<{ exercise: LanguageReadingExercise }>;
  checkLanguageReading(input: {
    id: string;
    answers: Array<number | null>;
  }): Promise<LanguageReadingCheckResult>;
  getLanguageWritingPrompt(topic?: string): Promise<{ prompt: LanguageWritingPrompt }>;
  submitLanguageWriting(input: LanguageWritingFeedbackInput): Promise<{
    feedback: LanguageWritingFeedback;
  }>;
  getLanguageWritings(limit?: number): Promise<{ writings: LanguageWritingFeedback[] }>;
  getLanguageToday(): Promise<LanguageToday>;
  getLanguageMaterials(language?: LanguageId): Promise<{ materials: LanguageMaterial[] }>;
  markLanguageMaterial(input: {
    id: string;
    understood?: LanguageUnderstanding;
    listened?: boolean;
  }): Promise<{ material: LanguageMaterial }>;
  getLanguageListening(): Promise<{
    drills: LanguageListeningDrill[];
    attempts: LanguageListeningAttempt[];
    serverNow: string;
  }>;
  checkLanguageListening(input: {
    drillId: string;
    answers: Record<string, string>;
  }): Promise<{ result: LanguageListeningCheckResult; attempt: LanguageListeningAttempt }>;
  getIeltsLibrary(refresh?: boolean): Promise<IeltsLibrarySnapshot>;
  setIeltsRoot(root: string): Promise<IeltsLibrarySnapshot>;
  saveIeltsAttempt(input: {
    book: number;
    test: number;
    score: number;
    note?: string;
    sections?: number[];
    autoGraded?: boolean;
  }): Promise<{ attempt: IeltsAttempt }>;
  checkIeltsListening(input: {
    book: number;
    test: number;
    answers: Record<string, string>;
    /** false = 只重做错题等局部练习，不写完整模考记录。 */
    saveAttempt?: boolean;
  }): Promise<{ result: IeltsCheckResult; attempt: IeltsAttempt | null }>;
  checkIeltsReading(input: {
    book: number;
    test: number;
    answers: Record<string, string>;
  }): Promise<{ result: IeltsReadingCheckResult; attempt: IeltsReadingAttempt }>;
  getIeltsReadingAttempts(): Promise<{ attempts: IeltsReadingAttempt[] }>;
  getIeltsAttempts(): Promise<{ attempts: IeltsAttempt[] }>;
  getIeltsWritingDrafts(): Promise<{ drafts: IeltsWritingDraft[] }>;
  saveIeltsWritingDraft(input: {
    book: number;
    test: number;
    task: 1 | 2;
    text: string;
  }): Promise<{ draft: IeltsWritingDraft | null }>;
  gradeIeltsWriting(input: {
    book: number;
    test: number;
    task: 1 | 2;
    text: string;
    /** Task 1 可选：图表标题、趋势、关键数字等；不填也能批改。 */
    chartNotes?: string;
  }): Promise<{ review: IeltsWritingReview }>;
  getIeltsWritingReviews(limit?: number): Promise<{ reviews: IeltsWritingReview[] }>;
  getIeltsWritingCorpus(): Promise<IeltsCorpusSnapshot>;
  saveIeltsCorpusProgress(input: {
    favorites?: string[];
    mastered?: string[];
  }): Promise<{ progress: IeltsCorpusProgress }>;
  getIeltsWrong(): Promise<{ wrongs: IeltsWrongQuestion[] }>;
  saveIeltsWrong(wrongs: IeltsWrongQuestion[]): Promise<{ wrongs: IeltsWrongQuestion[] }>;
  getHainanState(): Promise<HainanMosState>;
  gradeHainanMos(input: {
    reading: Record<string, string>;
    listening: Record<string, string>;
  }): Promise<{ result: HainanMosResult; attempt: HainanMosAttempt }>;
  saveHainanDraft(text: string): Promise<{ state: HainanMosState }>;
  saveHainanWriting(text: string): Promise<{ state: HainanMosState }>;
  saveHainanAssessment(input: {
    id: string;
    date?: string;
    score?: string;
  }): Promise<{ state: HainanMosState }>;
  getLanguageOutputPrompt(
    language?: LanguageId,
    variant?: number,
    level?: LanguageOutputLevel,
  ): Promise<{ prompt: LanguageOutputPrompt }>;
  saveLanguageOutput(input: {
    language?: LanguageId;
    prompt?: LanguageOutputPrompt;
    text: string;
  }): Promise<{ output: LanguageOutput; graded: boolean }>;
  getLanguageOutputs(
    language?: LanguageId,
    limit?: number,
  ): Promise<{ outputs: LanguageOutput[] }>;
  addLanguageError(input: {
    original: string;
    suggestion: string;
    reason?: string;
  }): Promise<{ card: LanguageCard; existed: boolean }>;
  getLanguageErrors(): Promise<{ errors: LanguageErrorItem[] }>;
  getLanguageWeekly(language?: LanguageId): Promise<LanguageWeekly>;
  archiveLanguageWeekly(): Promise<{ saved: boolean; message: string }>;
  getSchedule(): Promise<ScheduleSnapshot>;
  createTask(input: TaskCreateInput): Promise<ScheduleSnapshot>;
  updateTask(input: TaskUpdateInput): Promise<ScheduleSnapshot>;
  deleteTask(id: string): Promise<ScheduleSnapshot>;
  getCalendar(start: string, end: string): Promise<CalendarSnapshot>;
  createCalendarEvent(input: CalendarEventInput): Promise<CalendarEvent>;
  updateCalendarEvent(input: CalendarEventUpdateInput): Promise<CalendarEvent>;
  deleteCalendarEvent(input: CalendarEventDeleteInput): Promise<{ ok: boolean }>;
  saveCalendarCategories(categories: CalendarCategory[]): Promise<CalendarCategory[]>;
  getCycle(): Promise<CycleSnapshot>;
  createCyclePeriod(input: CyclePeriodInput): Promise<CycleSnapshot>;
  updateCyclePeriod(input: CyclePeriodUpdateInput): Promise<CycleSnapshot>;
  deleteCyclePeriod(id: string): Promise<CycleSnapshot>;
  clearCyclePeriods(): Promise<CycleSnapshot>;
  getNotes(): Promise<NoteSnapshot>;
  createNote(input: NoteCreateInput): Promise<NoteSnapshot>;
  updateNote(input: NoteUpdateInput): Promise<NoteSnapshot>;
  deleteNote(id: string): Promise<NoteSnapshot>;
  previewNoteMemory(): Promise<NoteMemoryPreview>;
  backfillNoteMemory(): Promise<NoteMemoryBackfillResult>;
  getWritingProjects(): Promise<WritingSnapshot>;
  getWritingProject(id: string): Promise<WritingProjectDetail>;
  createWritingProject(input: WritingProjectCreateInput): Promise<WritingProjectDetail>;
  updateWritingProject(input: WritingProjectUpdateInput): Promise<WritingProjectDetail>;
  archiveWritingProject(input: WritingProjectArchiveInput): Promise<WritingSnapshot>;
  deleteWritingProject(id: string): Promise<WritingSnapshot>;
  createWritingPart(input: WritingPartCreateInput): Promise<WritingProjectDetail>;
  updateWritingPart(input: WritingPartUpdateInput): Promise<WritingProjectDetail>;
  deleteWritingPart(input: WritingIdInput): Promise<WritingProjectDetail>;
  createWritingChapter(input: WritingChapterCreateInput): Promise<WritingProjectDetail>;
  updateWritingChapter(input: WritingChapterUpdateInput): Promise<WritingProjectDetail>;
  deleteWritingChapter(input: WritingIdInput): Promise<WritingProjectDetail>;
  createWritingScene(input: WritingSceneCreateInput): Promise<WritingProjectDetail>;
  updateWritingScene(input: WritingSceneUpdateInput): Promise<WritingProjectDetail>;
  saveWritingScene(input: WritingSceneSaveInput): Promise<WritingScene>;
  deleteWritingScene(input: WritingIdInput): Promise<WritingProjectDetail>;
  createWritingBeat(input: WritingBeatCreateInput): Promise<WritingProjectDetail>;
  updateWritingBeat(input: WritingBeatUpdateInput): Promise<WritingProjectDetail>;
  deleteWritingBeat(input: WritingIdInput): Promise<WritingProjectDetail>;
  reorderWriting(input: WritingReorderInput): Promise<WritingProjectDetail>;
  exportWritingProject(input: WritingExportInput): Promise<WritingExportResult>;
  getWritingStats(projectId: string): Promise<WritingGoalStats>;
  getWritingReadings(projectId: string): Promise<WritingReadingSnapshot>;
  createWritingReading(input: WritingReadingCreateInput): Promise<WritingReadingSnapshot>;
  updateWritingReading(input: WritingReadingUpdateInput): Promise<WritingReadingSnapshot>;
  deleteWritingReading(id: string): Promise<WritingReadingSnapshot>;
  getWritingNotes(projectId: string): Promise<WritingNotesSnapshot>;
  createWritingNote(input: WritingNoteCreateInput): Promise<WritingNotesSnapshot>;
  updateWritingNote(input: WritingNoteUpdateInput): Promise<WritingNotesSnapshot>;
  deleteWritingNote(id: string): Promise<WritingNotesSnapshot>;
  writeWithWritingAi(input: WritingAiInput): Promise<WritingAiResult>;
  /** 流式版本：每段增量回调 onChunk；signal 用于“停止生成”。 */
  streamWritingAi(
    input: WritingAiInput,
    onChunk: (text: string) => void,
    signal?: AbortSignal,
  ): Promise<WritingAiResult>;
  getWritingCodex(projectId: string): Promise<WritingCodexSnapshot>;
  createWritingCodexEntry(input: WritingCodexEntryCreateInput): Promise<WritingCodexSnapshot>;
  updateWritingCodexEntry(input: WritingCodexEntryUpdateInput): Promise<WritingCodexSnapshot>;
  deleteWritingCodexEntry(id: string): Promise<WritingCodexSnapshot>;
  createWritingCodexRelation(input: WritingCodexRelationCreateInput): Promise<WritingCodexSnapshot>;
  updateWritingCodexRelation(input: WritingCodexRelationUpdateInput): Promise<WritingCodexSnapshot>;
  deleteWritingCodexRelation(id: string): Promise<WritingCodexSnapshot>;
  linkWritingCodexScene(input: WritingCodexLinkInput): Promise<WritingCodexSnapshot>;
  unlinkWritingCodexScene(id: string): Promise<WritingCodexSnapshot>;
  getWritingPlot(projectId: string): Promise<WritingPlotSnapshot>;
  createWritingPlotline(input: WritingPlotlineCreateInput): Promise<WritingPlotSnapshot>;
  updateWritingPlotline(input: WritingPlotlineUpdateInput): Promise<WritingPlotSnapshot>;
  deleteWritingPlotline(id: string): Promise<WritingPlotSnapshot>;
  createWritingPlotEvent(input: WritingPlotEventCreateInput): Promise<WritingPlotSnapshot>;
  updateWritingPlotEvent(input: WritingPlotEventUpdateInput): Promise<WritingPlotSnapshot>;
  deleteWritingPlotEvent(id: string): Promise<WritingPlotSnapshot>;
  resetOnboarding(): Promise<PublicSettings>;
  getActions(limit?: number): Promise<ActionSnapshot>;
  confirmAction(id: string): Promise<ActionConfirmResult>;
  cancelAction(id: string): Promise<ActionSnapshot>;
  getLearning(): Promise<LearningSnapshot>;
  consolidateLearning(): Promise<LearningConsolidateResult>;
  updateExperience(input: ExperienceUpdateInput): Promise<LearningSnapshot>;
}
