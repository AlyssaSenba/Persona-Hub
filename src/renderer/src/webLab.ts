import { apiAssetUrl, apiToken } from './apiUrl';
import type {
  AppPreferences,
  ActionConfirmResult,
  ActionSnapshot,
  CalendarCategory,
  CalendarEvent,
  CalendarEventDeleteInput,
  CalendarEventInput,
  CalendarEventUpdateInput,
  CalendarSnapshot,
  ChatEvent,
  ChatHistoryQuery,
  ChatHistoryResponse,
  ChatHistorySaveInput,
  ChatMessage,
  CompareReplyInput,
  CompareReplyResult,
  CyclePeriodInput,
  CyclePeriodUpdateInput,
  CycleSnapshot,
  DebugApplyInput,
  DebugPreviewInput,
  DebugProposeInput,
  DebugRevertInput,
  ExperienceUpdateInput,
  FeedbackInput,
  FeedbackResult,
  FocusFinishInput,
  FocusFinishResult,
  FocusSnapshot,
  FocusStartInput,
  LabApi,
  PlanDraft,
  PlanDraftStage,
  PlanGenerateInput,
  PlanGoalInput,
  PlanGoalStatus,
  PlanItem,
  PlanStageDraft,
  PlanStageInput,
  PlanStageStatus,
  PlanStageUpdateInput,
  PlanToday,
  LanguageAddInput,
  LanguageCardsResponse,
  LanguageCard,
  LanguageDeck,
  LanguageDeckCreateInput,
  LanguageDeckId,
  LanguageDeckUpdateInput,
  LanguageId,
  LanguageImportInput,
  LanguageImportPreview,
  LanguageImportResult,
  LanguageGroupsResponse,
  LanguageErrorItem,
  LanguageListeningAttempt,
  LanguageListeningCheckResult,
  LanguageListeningDrill,
  LanguageMaterial,
  LanguageOutput,
  LanguageOutputLevel,
  LanguageOutputPrompt,
  LanguageQueue,
  LanguagePlan,
  LanguagePlanSession,
  PhrasebankResponse,
  LanguageRating,
  LanguageReadingCheckResult,
  LanguageReadingExercise,
  LanguageReadingLevel,
  LanguageReviewResult,
  LanguageSettings,
  LanguageSnapshot,
  LanguageState,
  LanguageToday,
  LanguageUnderstanding,
  LanguageWeekly,
  LanguageWritingFeedback,
  LanguageWritingFeedbackInput,
  LanguageWritingPrompt,
  IeltsAttempt,
  IeltsCheckResult,
  IeltsReadingCheckResult,
  IeltsReadingAttempt,
  IeltsWritingDraft,
  IeltsWritingReview,
  IeltsCorpusProgress,
  IeltsCorpusSnapshot,
  IeltsWrongQuestion,
  IeltsLibrarySnapshot,
  LearningConsolidateResult,
  LearningSnapshot,
  MemoryContextInput,
  MemoryContextPack,
  MemoryDuplicatePair,
  MemoryEpisodeView,
  MemoryExtractInput,
  MemoryExtractResult,
  MemoryRoomOverview,
  MemoryRoomsResponse,
  MemorySnapshot,
  MemoryUpdateInput,
  NoteCreateInput,
  NoteMemoryBackfillResult,
  NoteMemoryPreview,
  NoteSnapshot,
  NoteUpdateInput,
  WritingAiInput,
  WritingAiResult,
  WritingBeatCreateInput,
  WritingBeatUpdateInput,
  WritingChapterCreateInput,
  WritingChapterUpdateInput,
  WritingCodexEntryCreateInput,
  WritingCodexEntryUpdateInput,
  WritingCodexLinkInput,
  WritingCodexRelationCreateInput,
  WritingCodexRelationUpdateInput,
  WritingCodexSnapshot,
  WritingExportInput,
  WritingExportResult,
  WritingGoalStats,
  WritingIdInput,
  WritingPartCreateInput,
  WritingPartUpdateInput,
  WritingPlotEventCreateInput,
  WritingPlotEventUpdateInput,
  WritingPlotSnapshot,
  WritingPlotlineCreateInput,
  WritingPlotlineUpdateInput,
  WritingProjectArchiveInput,
  WritingProjectCreateInput,
  WritingProjectDetail,
  WritingProjectUpdateInput,
  WritingReadingCreateInput,
  WritingReadingSnapshot,
  WritingReadingUpdateInput,
  WritingNoteCreateInput,
  WritingNotesSnapshot,
  WritingNoteUpdateInput,
  WritingReorderInput,
  WritingScene,
  WritingSceneCreateInput,
  WritingSceneSaveInput,
  WritingSceneUpdateInput,
  WritingSnapshot,
  PersonaPatch,
  PersonaPatchProposal,
  PreviewResult,
  ProactiveMessage,
  PublicSettings,
  ScheduleSnapshot,
  SettingsSaveInput,
  TaskCreateInput,
  BackupResult,
  BackupEntry,
  RestoreStageResult,
  ExportResult,
  TaskUpdateInput,
  ThemeSettings,
  UsageSnapshot,
  WeatherPlace,
  WeatherReport,
} from '@shared/types';
import type {
  HainanMosAttempt,
  HainanMosResult,
  HainanMosState,
} from '@shared/hainan';
import { parseWritingAiStreamLine } from '@shared/writingAiStream';

const listeners = new Set<(event: ChatEvent) => void>();
const proactiveListeners = new Set<(message: ProactiveMessage) => void>();
let proactiveSource: EventSource | null = null;

function authHeaders(): Record<string, string> {
  const token = apiToken();
  return token ? { 'X-Persona-Token': token } : {};
}

function ensureProactiveSource(): void {
  if (proactiveSource) return;
  proactiveSource = new EventSource(apiAssetUrl('/api/events'));
  proactiveSource.onmessage = (event) => {
    try {
      const message = JSON.parse(event.data) as ProactiveMessage;
      for (const listener of proactiveListeners) listener(message);
    } catch {
      // ignore malformed event
    }
  };
  proactiveSource.onerror = () => {
    // EventSource 会自己重连；这里不关闭，避免丢消息。
  };
}

function closeProactiveSourceIfIdle(): void {
  if (proactiveListeners.size > 0 || !proactiveSource) return;
  proactiveSource.close();
  proactiveSource = null;
}


export class ResponseError extends Error {
  constructor(public status: number, message:string) {
    super(message);
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    const text = await response.text();
    let message = text;
    try {
      const body = JSON.parse(text) as { error?: unknown };
      if (typeof body.error === 'string') message = body.error;
    } catch {
      // 不是 JSON 就用原文
    }
    throw new ResponseError(response.status, message || `请求失败（HTTP ${response.status}）`);
  }
  return (await response.json()) as T;
}

function emit(event: ChatEvent): void {
  for (const listener of listeners) listener(event);
}

export function createWebLab(): LabApi {
  return {
    getSettings: () => request<PublicSettings>('/api/settings'),
    getUsage: () => request<UsageSnapshot>('/api/usage'),
    backupData: () => request<BackupResult>('/api/backup', { method: 'POST' }),
    listBackups: () => request<{ backups: BackupEntry[] }>('/api/backups'),
    restoreBackup: (name: string) =>
      request<RestoreStageResult>('/api/backup/restore', {
        method: 'POST',
        body: JSON.stringify({ name }),
      }),
    exportData: () => request<ExportResult>('/api/export'),
    clearChatHistory: () => request<{ ok: boolean }>('/api/chat/history/clear', { method: 'POST' }),
    openDataDir: () => request<{ ok: boolean }>('/api/open-data', { method: 'POST' }),
    openDataPath: (target: string) =>
      request<{ ok: boolean; path: string }>('/api/open-path', {
        method: 'POST',
        body: JSON.stringify({ path: target }),
      }),
    saveSettings: (input: SettingsSaveInput) =>
      request<PublicSettings>('/api/settings', { method: 'POST', body: JSON.stringify(input) }),
    clearApiKey: () => request<PublicSettings>('/api/clear-key', { method: 'POST' }),
    getPersona: () => request<{ text: string; path: string }>('/api/persona'),

    sendChat: async (input) => {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify(input),
      });
      if (!response.ok || !response.body) {
        const text = await response.text();
        let message = text;
        try {
          const body = JSON.parse(text) as { error?: unknown };
          if (typeof body.error === 'string') message = body.error;
        } catch {
          // 不是 JSON 就用原文。
        }
        throw new Error(message || `聊天请求失败（HTTP ${response.status}）。`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let sawDone = false;

      const emitSafely = (event: Omit<ChatEvent, 'requestId'>): void => {
        if (event.type === 'done') {
          if (sawDone) return;
          sawDone = true;
        }
        emit({ ...event, requestId: input.requestId } as ChatEvent);
      };

      const handleBlock = (block: string): void => {
        const data = block
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).replace(/^ /, ''))
          .join('\n');
        if (!data) return;
        try {
          emitSafely(JSON.parse(data) as Omit<ChatEvent, 'requestId'>);
        } catch {
          // 忽略格式不对的事件。
        }
      };

      void (async () => {
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            // 兼容服务端/代理输出 CRLF。
            buffer = buffer.replace(/\r\n/g, '\n');
            const parts = buffer.split('\n\n');
            buffer = parts.pop() ?? '';
            for (const part of parts) handleBlock(part);
          }
          buffer += decoder.decode();
          buffer = buffer.replace(/\r\n/g, '\n');
          if (buffer.trim()) handleBlock(buffer);
          // 服务端已经发过 done 就不再补；流意外断开时补一个，避免界面永远转圈。
          emitSafely({ type: 'done' });
        } catch (error) {
          emit({
            requestId: input.requestId,
            type: 'error',
            error: error instanceof Error ? error.message : String(error),
          });
        }
      })();

      return { started: true };
    },

    getChatHistory: (query?: ChatHistoryQuery) => {
      const params = new URLSearchParams();
      if (query?.before) params.set('before', query.before);
      if (query?.beforeId) params.set('beforeId', query.beforeId);
      if (query?.limit) params.set('limit', String(query.limit));
      const suffix = params.toString();
      return request<ChatHistoryResponse>(
        `/api/chat/history${suffix ? `?${suffix}` : ''}`,
      );
    },
    saveChatHistory: (input: ChatHistorySaveInput) =>
      request<{ ok: boolean; count: number }>('/api/chat/history', {
        method: 'POST',
        body: JSON.stringify(input),
      }),

    cancelChat: async (requestId: string) => {
      const response = await fetch('/api/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ requestId }),
      });
      if (!response.ok) {
        throw new Error(`停止失败（${response.status}）；可以再点一次。`);
      }
      return { cancelled: true };
    },

    onChatEvent: (callback: (event: ChatEvent) => void) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },

    proposePatch: (input: DebugProposeInput) =>
      request<PersonaPatchProposal>('/api/debug/propose', {
        method: 'POST',
        body: JSON.stringify(input),
      }),

    previewPatch: (input: DebugPreviewInput) =>
      request<PreviewResult>('/api/debug/preview', {
        method: 'POST',
        body: JSON.stringify(input),
      }),

    applyPatch: (input: DebugApplyInput) =>
      request<{ patch: PersonaPatch; settings: PublicSettings; patches: PersonaPatch[] }>(
        '/api/debug/apply',
        { method: 'POST', body: JSON.stringify(input) },
      ),

    revertPatch: (input: DebugRevertInput) =>
      request<{ settings: PublicSettings; patches: PersonaPatch[] }>('/api/debug/revert', {
        method: 'POST',
        body: JSON.stringify(input),
      }),

    activatePatch: (input: DebugRevertInput) =>
      request<{ settings: PublicSettings; patches: PersonaPatch[] }>('/api/debug/activate', {
        method: 'POST',
        body: JSON.stringify(input),
      }),

    listPatches: () => request<PersonaPatch[]>('/api/debug/patches'),

    getPreferences: () => request<AppPreferences>('/api/preferences'),
    savePreferences: (input: AppPreferences) =>
      request<AppPreferences>('/api/preferences', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    saveAppearance: (theme: ThemeSettings) =>
      request<ThemeSettings>('/api/appearance', {
        method: 'POST',
        body: JSON.stringify(theme),
      }),
    searchPlaces: async (query: string) => {
      const result = await request<{ places: WeatherPlace[] }>(
        `/api/weather/search?q=${encodeURIComponent(query)}`,
      );
      return result.places;
    },
    getWeather: async (force = false) => {
      const result = await request<{ report: WeatherReport | null }>(
        `/api/weather${force ? '?force=1' : ''}`,
      );
      return result.report;
    },
    getProactive: async () => {
      const result = await request<{ messages: ProactiveMessage[] }>('/api/proactive?limit=20');
      return result.messages;
    },
    onProactiveEvent: (callback: (message: ProactiveMessage) => void) => {
      proactiveListeners.add(callback);
      ensureProactiveSource();
      return () => {
        proactiveListeners.delete(callback);
        closeProactiveSourceIfIdle();
      };
    },
    sendFeedback: (input: FeedbackInput) =>
      request<FeedbackResult>('/api/feedback', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    compareReply: (input: CompareReplyInput) =>
      request<CompareReplyResult>('/api/learning/compare', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    getLearning: () => request<LearningSnapshot>('/api/learning'),
    consolidateLearning: () =>
      request<LearningConsolidateResult>('/api/learning/consolidate', {
        method: 'POST',
        body: '{}',
      }),
    updateExperience: (input: ExperienceUpdateInput) =>
      request<LearningSnapshot>('/api/learning/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    getMemory: () => request<MemorySnapshot>('/api/memory'),
    getMemoryRooms: () => request<MemoryRoomsResponse>('/api/memory/rooms'),
    summarizeMemoryRoom: (room: string) =>
      request<MemoryRoomOverview>('/api/memory/rooms/summarize', {
        method: 'POST',
        body: JSON.stringify({ room }),
      }),
    extractMemory: (input: MemoryExtractInput) =>
      request<MemoryExtractResult>('/api/memory/extract', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateMemory: (input: MemoryUpdateInput) =>
      request<MemorySnapshot>('/api/memory/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    rebuildMemory: () =>
      request<MemorySnapshot>('/api/memory/rebuild', {
        method: 'POST',
        body: '{}',
      }),
    demoMemoryEvent: (text?: string) =>
      request<{ eventId: string }>('/api/memory/demo', {
        method: 'POST',
        body: JSON.stringify({ text }),
      }),
    getMemoryContext: (input: MemoryContextInput) =>
      request<MemoryContextPack>('/api/memory/context', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    getMemoryEpisodes: (limit?: number, includeArchived?: boolean) => {
      const params = new URLSearchParams();
      if (limit) params.set('limit', String(limit));
      if (includeArchived) params.set('includeArchived', '1');
      const query = params.toString();
      return request<{ episodes: MemoryEpisodeView[] }>(
        `/api/memory/episodes${query ? `?${query}` : ''}`,
      ).then((data) => data.episodes);
    },
    getMemoryEpisodeMessages: (id: string) =>
      request<{ id: string; messages: ChatMessage[] }>(
        `/api/memory/episodes/${encodeURIComponent(id)}/messages`,
      ),
    setMemoryEpisodeStatus: (id: string, status: 'active' | 'archived') =>
      request<{ ok: boolean; status?: 'active' | 'archived' }>(
        `/api/memory/episodes/${encodeURIComponent(id)}/status`,
        {
          method: 'POST',
          body: JSON.stringify({ status }),
        },
      ),
    deleteMemoryEpisode: (id: string) =>
      request<{ ok: boolean }>(`/api/memory/episodes/${encodeURIComponent(id)}/delete`, {
        method: 'POST',
        body: '{}',
      }),
    getMemoryDuplicates: (threshold?: number) =>
      request<{ pairs: MemoryDuplicatePair[] }>(
        `/api/memory/duplicates${threshold ? `?threshold=${threshold}` : ''}`,
      ).then((data) => data.pairs),
    getFocus: () => request<FocusSnapshot>('/api/focus'),
    startFocus: (input: FocusStartInput) =>
      request<FocusSnapshot>('/api/focus/start', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    pauseFocus: () =>
      request<FocusSnapshot>('/api/focus/pause', {
        method: 'POST',
        body: '{}',
      }),
    resumeFocus: () =>
      request<FocusSnapshot>('/api/focus/resume', {
        method: 'POST',
        body: '{}',
      }),
    finishFocus: (input: FocusFinishInput) =>
      request<FocusFinishResult>('/api/focus/finish', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    skipFocusPhase: () =>
      request<FocusSnapshot>('/api/focus/skip', {
        method: 'POST',
        body: '{}',
      }),
    getPlanToday: () => request<PlanToday>('/api/plan/today'),
    getPlanHistory: (from: string, to: string) =>
      request<PlanItem[]>(
        `/api/plan/history?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      ),
    generatePlan: (input: PlanGenerateInput = {}) =>
      request<PlanDraft>('/api/plan/generate', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    confirmPlan: (draft: PlanDraft) =>
      request<PlanToday>('/api/plan/confirm', {
        method: 'POST',
        body: JSON.stringify(draft),
      }),
    completePlanItem: (id: string) =>
      request<PlanToday>('/api/plan/item/complete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    skipPlanItem: (id: string) =>
      request<PlanToday>('/api/plan/item/skip', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    schedulePlanItem: (id: string) =>
      request<PlanToday>('/api/plan/item/schedule', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    createPlanGoal: (input: PlanGoalInput) =>
      request<PlanToday>('/api/plan/goal/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    setPlanGoalStatus: (id: string, status: PlanGoalStatus) =>
      request<PlanToday>('/api/plan/goal/status', {
        method: 'POST',
        body: JSON.stringify({ id, status }),
      }),
    createPlanStage: (input: PlanStageInput) =>
      request<PlanToday>('/api/plan/stage/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updatePlanStage: (input: PlanStageUpdateInput) =>
      request<PlanToday>('/api/plan/stage/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deletePlanStage: (id: string) =>
      request<PlanToday>('/api/plan/stage/delete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    setPlanStageStatus: (id: string, status: PlanStageStatus) =>
      request<PlanToday>('/api/plan/stage/status', {
        method: 'POST',
        body: JSON.stringify({ id, status }),
      }),
    generatePlanStages: (goalId: string) =>
      request<PlanStageDraft>('/api/plan/goal/stages/generate', {
        method: 'POST',
        body: JSON.stringify({ goalId }),
      }),
    savePlanStages: (goalId: string, stages: PlanDraftStage[]) =>
      request<PlanToday>('/api/plan/goal/stages/confirm', {
        method: 'POST',
        body: JSON.stringify({ goalId, stages }),
      }),
    getLanguage: () => request<LanguageSnapshot>('/api/language'),
    getLanguageState: () => request<LanguageState>('/api/language/state'),
    getLanguagePlan: () => request<LanguagePlan>('/api/language/plan'),
    getLanguagePlanSession: (kind) =>
      request<LanguagePlanSession>(`/api/language/plan/session?kind=${kind}`),
    saveLanguageDeckPlan: (input) =>
      request<{ snapshot: LanguageSnapshot }>('/api/language/decks/plan', {
        method: 'POST',
        body: JSON.stringify(input),
      }).then((result) => result.snapshot),
    saveLanguageSettings: (input: LanguageSettings) =>
      request<LanguageSnapshot>('/api/language/settings', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    getLanguageQueue: (mode = 'due', group?: number, deck?: string) =>
      request<LanguageQueue>(
        `/api/language/queue?mode=${mode}${group ? `&group=${group}` : ''}${deck ? `&deck=${encodeURIComponent(deck)}` : ''}`,
      ),
    getPhrasebank: () => request<PhrasebankResponse>('/api/language/phrasebank'),
    getLanguageGroups: () => request<LanguageGroupsResponse>('/api/language/groups'),
    reviewLanguageCard: (input: { cardId: string; rating: LanguageRating }) =>
      request<LanguageReviewResult>('/api/language/review', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    addLanguageWord: (input: LanguageAddInput) =>
      request<LanguageSnapshot>('/api/language/add', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    importLanguageWords: (input: LanguageImportInput) =>
      request<LanguageImportResult>('/api/language/import', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    previewLanguageImport: (input: {
      text?: string;
      deck?: LanguageDeckId;
      file?: { name: string; base64: string };
    }) =>
      request<LanguageImportPreview>('/api/language/import/preview', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    createLanguageDeck: (input: LanguageDeckCreateInput) =>
      request<{ deck: LanguageDeck; snapshot: LanguageSnapshot }>('/api/language/decks', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateLanguageDeck: (input: LanguageDeckUpdateInput) =>
      request<{ deck: LanguageDeck; snapshot: LanguageSnapshot }>('/api/language/decks/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteLanguageDeck: (id: LanguageDeckId) =>
      request<LanguageSnapshot>('/api/language/decks/delete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    getLanguageCards: (query = '') =>
      request<LanguageCardsResponse>(
        `/api/language/cards${query ? `?query=${encodeURIComponent(query)}` : ''}`,
      ),
    deleteLanguageCard: (id: string) =>
      request<LanguageSnapshot>('/api/language/delete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    generateLanguageReading: (input: { level?: LanguageReadingLevel }) =>
      request<{ exercise: LanguageReadingExercise }>('/api/language/reading/generate', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    checkLanguageReading: (input: { id: string; answers: Array<number | null> }) =>
      request<LanguageReadingCheckResult>('/api/language/reading/check', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    getLanguageWritingPrompt: (topic?: string) =>
      request<{ prompt: LanguageWritingPrompt }>(
        `/api/language/writing/prompt${topic ? `?topic=${encodeURIComponent(topic)}` : ''}`,
      ),
    submitLanguageWriting: (input: LanguageWritingFeedbackInput) =>
      request<{ feedback: LanguageWritingFeedback }>('/api/language/writing/feedback', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    getLanguageWritings: (limit = 5) =>
      request<{ writings: LanguageWritingFeedback[] }>(
        `/api/language/writings?limit=${limit}`,
      ),
    getLanguageToday: () => request<LanguageToday>('/api/language/today'),
    getLanguageMaterials: (language?: LanguageId) =>
      request<{ materials: LanguageMaterial[] }>(
        `/api/language/materials${language ? `?language=${language}` : ''}`,
      ),
    markLanguageMaterial: (input: {
      id: string;
      understood?: LanguageUnderstanding;
      listened?: boolean;
    }) =>
      request<{ material: LanguageMaterial }>('/api/language/materials/complete', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    getLanguageListening: () =>
      request<{
        drills: LanguageListeningDrill[];
        attempts: LanguageListeningAttempt[];
        serverNow: string;
      }>('/api/language/listening'),
    getIeltsLibrary: (refresh = false) =>
      request<IeltsLibrarySnapshot>(`/api/ielts/library${refresh ? '?refresh=1' : ''}`),
    setIeltsRoot: (root: string) =>
      request<IeltsLibrarySnapshot>('/api/ielts/root', {
        method: 'POST',
        body: JSON.stringify({ root }),
      }),
    saveIeltsAttempt: (input: {
      book: number;
      test: number;
      score: number;
      note?: string;
      sections?: number[];
      autoGraded?: boolean;
    }) =>
      request<{ attempt: IeltsAttempt }>('/api/ielts/attempts', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    checkIeltsListening: (input: {
      book: number;
      test: number;
      answers: Record<string, string>;
      saveAttempt?: boolean;
    }) =>
      request<{ result: IeltsCheckResult; attempt: IeltsAttempt | null }>('/api/ielts/check', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    checkIeltsReading: (input: {
      book: number;
      test: number;
      answers: Record<string, string>;
    }) =>
      request<{ result: IeltsReadingCheckResult; attempt: IeltsReadingAttempt }>(
        '/api/ielts/reading/check',
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      ),
    getIeltsReadingAttempts: () =>
      request<{ attempts: IeltsReadingAttempt[] }>('/api/ielts/reading/attempts'),
    getIeltsWritingDrafts: () =>
      request<{ drafts: IeltsWritingDraft[] }>('/api/ielts/writing/drafts'),
    saveIeltsWritingDraft: (input: {
      book: number;
      test: number;
      task: 1 | 2;
      text: string;
    }) =>
      request<{ draft: IeltsWritingDraft | null }>('/api/ielts/writing/draft', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    gradeIeltsWriting: (input: {
      book: number;
      test: number;
      task: 1 | 2;
      text: string;
      chartNotes?: string;
    }) =>
      request<{ review: IeltsWritingReview }>('/api/ielts/writing/review', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    getIeltsWritingReviews: (limit = 20) =>
      request<{ reviews: IeltsWritingReview[] }>(`/api/ielts/writing/reviews?limit=${limit}`),
    getIeltsWritingCorpus: () => request<IeltsCorpusSnapshot>('/api/ielts/writing/corpus'),
    saveIeltsCorpusProgress: (input: { favorites?: string[]; mastered?: string[] }) =>
      request<{ progress: IeltsCorpusProgress }>('/api/ielts/writing/corpus/progress', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    getIeltsAttempts: () =>
      request<{ attempts: IeltsAttempt[] }>('/api/ielts/attempts'),
    getIeltsWrong: () => request<{ wrongs: IeltsWrongQuestion[] }>('/api/ielts/wrong'),
    saveIeltsWrong: (wrongs: IeltsWrongQuestion[]) =>
      request<{ wrongs: IeltsWrongQuestion[] }>('/api/ielts/wrong', {
        method: 'POST',
        body: JSON.stringify({ wrongs }),
      }),
    getHainanState: () => request<HainanMosState>('/api/hainan/state'),
    gradeHainanMos: (input: {
      reading: Record<string, string>;
      listening: Record<string, string>;
    }) =>
      request<{ result: HainanMosResult; attempt: HainanMosAttempt }>(
        '/api/hainan/mos/grade',
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      ),
    saveHainanDraft: (text: string) =>
      request<{ state: HainanMosState }>('/api/hainan/mos/draft', {
        method: 'POST',
        body: JSON.stringify({ text }),
      }),
    saveHainanWriting: (text: string) =>
      request<{ state: HainanMosState }>('/api/hainan/mos/writing', {
        method: 'POST',
        body: JSON.stringify({ text }),
      }),
    saveHainanAssessment: (input: { id: string; date?: string; score?: string }) =>
      request<{ state: HainanMosState }>('/api/hainan/assessment', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    checkLanguageListening: (input: { drillId: string; answers: Record<string, string> }) =>
      request<{ result: LanguageListeningCheckResult; attempt: LanguageListeningAttempt }>(
        '/api/language/listening/check',
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      ),
    getLanguageOutputPrompt: (
      language?: LanguageId,
      variant = 0,
      level: LanguageOutputLevel = 'all',
    ) => {
      const params = new URLSearchParams({ variant: String(variant) });
      if (language) params.set('language', language);
      if (level !== 'all') params.set('level', level);
      return request<{ prompt: LanguageOutputPrompt }>(
        `/api/language/output/prompt?${params.toString()}`,
      );
    },
    saveLanguageOutput: (input: {
      language?: LanguageId;
      prompt?: LanguageOutputPrompt;
      text: string;
    }) =>
      request<{ output: LanguageOutput; graded: boolean }>('/api/language/output', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    getLanguageOutputs: (language?: LanguageId, limit = 5) =>
      request<{ outputs: LanguageOutput[] }>(
        `/api/language/outputs?${language ? `language=${language}&` : ''}limit=${limit}`,
      ),
    addLanguageError: (input: {
      original: string;
      suggestion: string;
      reason?: string;
    }) =>
      request<{ card: LanguageCard; existed: boolean }>('/api/language/errors', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    getLanguageErrors: () =>
      request<{ errors: LanguageErrorItem[] }>('/api/language/errors'),
    getLanguageWeekly: (language?: LanguageId) =>
      request<LanguageWeekly>(
        `/api/language/weekly${language ? `?language=${language}` : ''}`,
      ),
    archiveLanguageWeekly: () =>
      request<{ saved: boolean; message: string }>('/api/language/weekly/archive', {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    getSchedule: () => request<ScheduleSnapshot>('/api/schedule'),
    createTask: (input: TaskCreateInput) =>
      request<ScheduleSnapshot>('/api/schedule/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateTask: (input: TaskUpdateInput) =>
      request<ScheduleSnapshot>('/api/schedule/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteTask: (id: string) =>
      request<ScheduleSnapshot>('/api/schedule/delete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    getCalendar: (start: string, end: string) =>
      request<CalendarSnapshot>(
        `/api/calendar?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`,
      ),
    createCalendarEvent: (input: CalendarEventInput) =>
      request<CalendarEvent>('/api/calendar/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateCalendarEvent: (input: CalendarEventUpdateInput) =>
      request<CalendarEvent>('/api/calendar/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteCalendarEvent: (input: CalendarEventDeleteInput) =>
      request<{ ok: boolean }>('/api/calendar/delete', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    saveCalendarCategories: (categories: CalendarCategory[]) =>
      request<CalendarCategory[]>('/api/calendar/categories', {
        method: 'POST',
        body: JSON.stringify({ categories }),
      }),
    getCycle: () => request<CycleSnapshot>('/api/cycle'),
    createCyclePeriod: (input: CyclePeriodInput) =>
      request<CycleSnapshot>('/api/cycle/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateCyclePeriod: (input: CyclePeriodUpdateInput) =>
      request<CycleSnapshot>('/api/cycle/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteCyclePeriod: (id: string) =>
      request<CycleSnapshot>('/api/cycle/delete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    clearCyclePeriods: () =>
      request<CycleSnapshot>('/api/cycle/clear', {
        method: 'POST',
        body: '{}',
      }),
    getNotes: () => request<NoteSnapshot>('/api/notes'),
    createNote: (input: NoteCreateInput) =>
      request<NoteSnapshot>('/api/notes/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateNote: (input: NoteUpdateInput) =>
      request<NoteSnapshot>('/api/notes/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteNote: (id: string) =>
      request<NoteSnapshot>('/api/notes/delete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    previewNoteMemory: () => request<NoteMemoryPreview>('/api/notes/memory/preview'),
    backfillNoteMemory: () =>
      request<NoteMemoryBackfillResult>('/api/notes/memory/backfill', {
        method: 'POST',
        body: '{}',
      }),
    getWritingProjects: () => request<WritingSnapshot>('/api/writing'),
    getWritingProject: (id: string) =>
      request<WritingProjectDetail>(`/api/writing/project?id=${encodeURIComponent(id)}`),
    createWritingProject: (input: WritingProjectCreateInput) =>
      request<WritingProjectDetail>('/api/writing/project/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateWritingProject: (input: WritingProjectUpdateInput) =>
      request<WritingProjectDetail>('/api/writing/project/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    archiveWritingProject: (input: WritingProjectArchiveInput) =>
      request<WritingSnapshot>('/api/writing/project/archive', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteWritingProject: (id: string) =>
      request<WritingSnapshot>('/api/writing/project/delete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    createWritingPart: (input: WritingPartCreateInput) =>
      request<WritingProjectDetail>('/api/writing/part/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateWritingPart: (input: WritingPartUpdateInput) =>
      request<WritingProjectDetail>('/api/writing/part/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteWritingPart: (input: WritingIdInput) =>
      request<WritingProjectDetail>('/api/writing/part/delete', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    createWritingChapter: (input: WritingChapterCreateInput) =>
      request<WritingProjectDetail>('/api/writing/chapter/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateWritingChapter: (input: WritingChapterUpdateInput) =>
      request<WritingProjectDetail>('/api/writing/chapter/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteWritingChapter: (input: WritingIdInput) =>
      request<WritingProjectDetail>('/api/writing/chapter/delete', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    createWritingScene: (input: WritingSceneCreateInput) =>
      request<WritingProjectDetail>('/api/writing/scene/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateWritingScene: (input: WritingSceneUpdateInput) =>
      request<WritingProjectDetail>('/api/writing/scene/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    saveWritingScene: (input: WritingSceneSaveInput) =>
      request<WritingScene>('/api/writing/scene/save', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteWritingScene: (input: WritingIdInput) =>
      request<WritingProjectDetail>('/api/writing/scene/delete', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    createWritingBeat: (input: WritingBeatCreateInput) =>
      request<WritingProjectDetail>('/api/writing/beat/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateWritingBeat: (input: WritingBeatUpdateInput) =>
      request<WritingProjectDetail>('/api/writing/beat/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteWritingBeat: (input: WritingIdInput) =>
      request<WritingProjectDetail>('/api/writing/beat/delete', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    reorderWriting: (input: WritingReorderInput) =>
      request<WritingProjectDetail>('/api/writing/reorder', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    exportWritingProject: (input: WritingExportInput) =>
      request<WritingExportResult>('/api/writing/export', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    getWritingStats: (projectId: string) =>
      request<WritingGoalStats>(`/api/writing/stats?projectId=${encodeURIComponent(projectId)}`),
    getWritingReadings: (projectId: string) =>
      request<WritingReadingSnapshot>(
        `/api/writing/readings?projectId=${encodeURIComponent(projectId)}`,
      ),
    createWritingReading: (input: WritingReadingCreateInput) =>
      request<WritingReadingSnapshot>('/api/writing/reading/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateWritingReading: (input: WritingReadingUpdateInput) =>
      request<WritingReadingSnapshot>('/api/writing/reading/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteWritingReading: (id: string) =>
      request<WritingReadingSnapshot>('/api/writing/reading/delete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    getWritingNotes: (projectId: string) =>
      request<WritingNotesSnapshot>(`/api/writing/notes?projectId=${encodeURIComponent(projectId)}`),
    createWritingNote: (input: WritingNoteCreateInput) =>
      request<WritingNotesSnapshot>('/api/writing/note/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateWritingNote: (input: WritingNoteUpdateInput) =>
      request<WritingNotesSnapshot>('/api/writing/note/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteWritingNote: (id: string) =>
      request<WritingNotesSnapshot>('/api/writing/note/delete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    writeWithWritingAi: (input: WritingAiInput) =>
      request<WritingAiResult>('/api/writing/ai', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    streamWritingAi: async (
      input: WritingAiInput,
      onChunk: (text: string) => void,
      signal?: AbortSignal,
    ): Promise<WritingAiResult> => {
      const response = await fetch('/api/writing/ai/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify(input),
        signal,
      });
      if (!response.ok) {
        const text = await response.text();
        let message = text;
        try {
          const body = JSON.parse(text) as { error?: unknown };
          if (typeof body.error === 'string') message = body.error;
        } catch {
          // 非 JSON 错误体时保留原文。
        }
        throw new Error(message || `AI 请求失败（${response.status}）`);
      }
      if (!response.body) throw new Error('AI 没有返回可读取的流。');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let collected = '';
      let final: WritingAiResult | null = null;
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const event = parseWritingAiStreamLine(line);
          if (!event) continue;
          if (event.type === 'error') throw new Error(event.error);
          if (event.type === 'chunk') {
            collected += event.text;
            onChunk(event.text);
          } else {
            final = { text: event.text || collected, model: event.model, mode: event.mode };
          }
        }
      }
      if (!final) throw new Error('AI 流意外中断，请重试。');
      return final;
    },
    getWritingCodex: (projectId: string) =>
      request<WritingCodexSnapshot>(`/api/writing/codex?projectId=${encodeURIComponent(projectId)}`),
    createWritingCodexEntry: (input: WritingCodexEntryCreateInput) =>
      request<WritingCodexSnapshot>('/api/writing/codex/entry/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateWritingCodexEntry: (input: WritingCodexEntryUpdateInput) =>
      request<WritingCodexSnapshot>('/api/writing/codex/entry/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteWritingCodexEntry: (id: string) =>
      request<WritingCodexSnapshot>('/api/writing/codex/entry/delete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    createWritingCodexRelation: (input: WritingCodexRelationCreateInput) =>
      request<WritingCodexSnapshot>('/api/writing/codex/relation/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateWritingCodexRelation: (input: WritingCodexRelationUpdateInput) =>
      request<WritingCodexSnapshot>('/api/writing/codex/relation/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteWritingCodexRelation: (id: string) =>
      request<WritingCodexSnapshot>('/api/writing/codex/relation/delete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    linkWritingCodexScene: (input: WritingCodexLinkInput) =>
      request<WritingCodexSnapshot>('/api/writing/codex/link', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    unlinkWritingCodexScene: (id: string) =>
      request<WritingCodexSnapshot>('/api/writing/codex/unlink', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    getWritingPlot: (projectId: string) =>
      request<WritingPlotSnapshot>(`/api/writing/plot?projectId=${encodeURIComponent(projectId)}`),
    createWritingPlotline: (input: WritingPlotlineCreateInput) =>
      request<WritingPlotSnapshot>('/api/writing/plotline/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateWritingPlotline: (input: WritingPlotlineUpdateInput) =>
      request<WritingPlotSnapshot>('/api/writing/plotline/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteWritingPlotline: (id: string) =>
      request<WritingPlotSnapshot>('/api/writing/plotline/delete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    createWritingPlotEvent: (input: WritingPlotEventCreateInput) =>
      request<WritingPlotSnapshot>('/api/writing/plot-event/create', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    updateWritingPlotEvent: (input: WritingPlotEventUpdateInput) =>
      request<WritingPlotSnapshot>('/api/writing/plot-event/update', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteWritingPlotEvent: (id: string) =>
      request<WritingPlotSnapshot>('/api/writing/plot-event/delete', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    resetOnboarding: () =>
      request<PublicSettings>('/api/onboarding/reset', {
        method: 'POST',
        body: '{}',
      }),
    getActions: (limit = 20) => request<ActionSnapshot>(`/api/actions?limit=${limit}`),
    confirmAction: (id: string) =>
      request<ActionConfirmResult>('/api/actions/confirm', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    cancelAction: (id: string) =>
      request<ActionSnapshot>('/api/actions/cancel', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
  };
}

