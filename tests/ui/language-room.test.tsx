import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  LanguageCard,
  LanguageDeck,
  LanguagePlan,
  LanguagePlanSession,
  LanguageSettings,
  LanguageState,
  LanguageStats,
  LanguageToday,
} from '@shared/types';
import { LanguageRoom } from '../../src/renderer/src/components/LanguageRoom';

function settings(overrides: Partial<LanguageSettings> = {}): LanguageSettings {
  return {
    language: 'en',
    deck: 'cet4',
    dailyNew: 8,
    dailyReview: 30,
    showPhonetic: true,
    configured: false,
    jaDisplay: 'kanji',
    chatCorrection: 'off',
    balanceNew: true,
    ...overrides,
  };
}

function deck(id: string, name: string, overrides: Partial<LanguageDeck> = {}): LanguageDeck {
  return {
    id,
    name,
    description: '',
    count: 20,
    builtin: true,
    language: 'en',
    kind: 'word',
    state: 'active',
    weight: 1,
    ...overrides,
  };
}

function card(id: string, lemma: string, overrides: Partial<LanguageCard> = {}): LanguageCard {
  const now = new Date().toISOString();
  return {
    id,
    language: 'en',
    deck: 'ielts',
    groupNo: 1,
    lemma,
    kana: '',
    romaji: '',
    phonetic: `/${lemma}/`,
    meaning: '释义',
    example: '',
    tags: [],
    source: 'builtin',
    state: 'new',
    dueAt: now,
    stability: 0,
    difficulty: 0,
    reps: 0,
    lapses: 0,
    lastReviewAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function stats(overrides: Partial<LanguageStats> = {}): LanguageStats {
  return {
    dueCount: 0,
    newCount: 2,
    learnedCount: 0,
    todayReviewed: 0,
    todayNew: 0,
    accuracy: 0,
    streakDays: 0,
    totalReviews: 0,
    ...overrides,
  };
}

function today(overrides: Partial<LanguageToday> = {}): LanguageToday {
  return {
    language: 'en',
    dueCount: 0,
    newCount: 2,
    weakCount: 0,
    reviewedToday: 0,
    learnedToday: 0,
    material: null,
    materialDone: false,
    outputPrompt: {
      id: 'p1',
      language: 'en',
      title: '输出题',
      prompt: 'Write a sentence.',
      tips: [],
      minWords: 20,
    },
    outputDone: false,
    serverNow: new Date().toISOString(),
    ...overrides,
  };
}

function emptyPlan(): LanguagePlan {
  return {
    narration: '今天的卡都清完了',
    review: { total: 0, segments: [] },
    newWords: { total: 0, segments: [] },
    course: [],
    today: { reviewed: 0, newWords: 0, accuracy: 0, streakDays: 0 },
    activeDecks: [],
    decks: [],
    serverNow: new Date().toISOString(),
  };
}

let state: LanguageState;
let queue: LanguageCard[];
let lab: Record<string, ReturnType<typeof vi.fn>>;

function makeState(configured: boolean): LanguageState {
  return {
    settings: settings({ configured, deck: configured ? 'ielts' : 'cet4' }),
    decks: [deck('cet4', '英语四级'), deck('ielts', '雅思', { count: 1625 })],
    stats: stats(),
    queue: [],
    groups: [],
    today: today(),
    cards: [],
    serverNow: new Date().toISOString(),
  };
}

beforeEach(() => {
  queue = [];
  state = makeState(false);
  lab = {
    getLanguageState: vi.fn(async () => state),
    getLanguageCards: vi.fn(async () => ({ cards: state.cards, serverNow: state.serverNow })),
    getLanguageToday: vi.fn(async () => state.today),
    getLanguageQueue: vi.fn(async () => ({ cards: queue, stats: state.stats, serverNow: state.serverNow })),
    saveLanguageSettings: vi.fn(async (input: Partial<LanguageSettings>) => {
      state = {
        ...state,
        settings: { ...state.settings, ...input },
      };
      return state;
    }),
    reviewLanguageCard: vi.fn(async ({ cardId }: { cardId: string }) => {
      const reviewed = queue.find((item) => item.id === cardId) ?? queue[0];
      const nextStats = stats({ todayReviewed: 1 });
      state = { ...state, stats: nextStats };
      return { card: reviewed, stats: nextStats, scheduledDays: 1 };
    }),
    getLanguagePlan: vi.fn(async () => emptyPlan()),
    getLanguagePlanSession: vi.fn(
      async (kind: LanguagePlanSession['kind']) =>
        ({ kind, segments: [], cards: [], serverNow: new Date().toISOString() }) as LanguagePlanSession,
    ),
  };
  Object.defineProperty(window, 'lab', { value: lab, configurable: true });
});

function renderRoom(onNotice = vi.fn(), client = new QueryClient({
  defaultOptions: { queries: { retry: 0, gcTime: 0 } },
})) {
  const view = render(
    <QueryClientProvider client={client}>
      <LanguageRoom onNotice={onNotice} />
    </QueryClientProvider>,
  );
  return { ...view, onNotice, client };
}

async function configureIelts(): Promise<void> {
  await screen.findByText('先设一下');
  const select = document.querySelector('.lang-side select');
  expect(select).toBeTruthy();
  fireEvent.change(select as HTMLSelectElement, { target: { value: 'ielts' } });
  fireEvent.click(screen.getByRole('button', { name: '保存并开始' }));
  await screen.findByRole('tab', { name: '阅读' });
}

describe('LanguageRoom', () => {
  it('首次未配置时按 Query 加载，选择雅思并保存后显示雅思页签和队列', async () => {
    queue = [card('c1', 'abandon')];
    const { onNotice } = renderRoom();
    await configureIelts();
    expect(await screen.findByText('abandon')).toBeTruthy();
    expect(screen.getByRole('tab', { name: '听力' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: '写作' })).toBeTruthy();
    expect(lab.saveLanguageSettings).toHaveBeenCalledWith(
      expect.objectContaining({ deck: 'ielts', configured: true }),
    );
    expect(onNotice).toHaveBeenCalled();
  });

  it('评分后队列前进到下一张，并刷新今日查询', async () => {
    queue = [card('c1', 'abandon'), card('c2', 'absorb')];
    renderRoom();
    await configureIelts();
    expect(await screen.findByText('abandon')).toBeTruthy();
    const todayCalls = lab.getLanguageToday.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '显示答案' }));
    fireEvent.click(await screen.findByRole('button', { name: /记住了/ }));
    expect(await screen.findByText('absorb')).toBeTruthy();
    expect(lab.reviewLanguageCard).toHaveBeenCalledWith({ cardId: 'c1', rating: 3 });
    await waitFor(() => expect(lab.getLanguageToday.mock.calls.length).toBeGreaterThan(todayCalls));
  });

  it('重新进入房间会重拉 language-state，不复用上次 queue', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: 0, gcTime: 60_000 } } });
    const first = renderRoom(vi.fn(), client);
    await screen.findByText('先设一下');
    expect(lab.getLanguageState).toHaveBeenCalledTimes(1);
    first.unmount();

    state = { ...makeState(true), queue: [card('c9', 'reloaded')] };
    queue = [card('c9', 'reloaded')];
    renderRoom(vi.fn(), client);
    expect(await screen.findByText('reloaded')).toBeTruthy();
    expect(lab.getLanguageState).toHaveBeenCalledTimes(2);
  });

  it('今天的计划按词表分开做：跨词表卡不混进当前词表', async () => {
    const now = new Date().toISOString();
    const segments = [
      { deck: 'ielts', name: '雅思', count: 1 },
      { deck: 'ja-n5', name: '日语 N5', count: 1 },
    ];
    state = {
      settings: settings({ configured: true, deck: 'ja-n5' }),
      decks: [
        deck('ielts', '雅思', { count: 1625 }),
        deck('ja-n5', '日语 N5', { language: 'ja', count: 60 }),
      ],
      stats: stats(),
      queue: [],
      groups: [],
      today: today(),
      cards: [],
      serverNow: now,
    };
    const plan: LanguagePlan = {
      ...emptyPlan(),
      narration: '新词 2 个（雅思 1、日语 N5 1）',
      newWords: { total: 2, segments },
      activeDecks: ['ielts', 'ja-n5'],
      decks: [
        { deck: 'ielts', name: '雅思', due: 0, new: 1625, weight: 3 },
        { deck: 'ja-n5', name: '日语 N5', due: 0, new: 60, weight: 1 },
      ],
      serverNow: now,
    };
    const cards = [
      card('en-1', 'abbreviation', { deck: 'ielts' }),
      card('ja-1', '漢字', {
        deck: 'ja-n5',
        language: 'ja',
        kana: 'かんじ',
        romaji: 'kanji',
        phonetic: '',
        meaning: '汉字的意思',
      }),
    ];
    lab.getLanguagePlan = vi.fn(async () => plan);
    lab.getLanguagePlanSession = vi.fn(async () => ({
      kind: 'new' as const,
      segments,
      cards,
      serverNow: now,
    }));

    renderRoom();
    fireEvent.click(await screen.findByRole('button', { name: /新词/ }));

    // 点大按钮先做权重最高的雅思：只拿雅思卡，并切到雅思词表，不混日语。
    expect(await screen.findByText('abbreviation')).toBeTruthy();
    expect(screen.queryByRole('group', { name: '日语显示方式' })).toBeNull();
    expect(screen.queryByTitle('这张卡来自这个词表')).toBeNull();
    expect(lab.saveLanguageSettings).toHaveBeenCalledWith(
      expect.objectContaining({ deck: 'ielts', configured: true }),
    );

    // 回到今天，按词表选日语：切到日语词表后才出现日语卡和假名开关。
    fireEvent.click(screen.getByRole('tab', { name: '今天' }));
    fireEvent.click(await screen.findByRole('button', { name: /日语 N5/ }));
    expect(await screen.findByText('漢字')).toBeTruthy();
    const toggle = await screen.findByRole('group', { name: '日语显示方式' });
    expect(toggle).toBeTruthy();
    expect(lab.saveLanguageSettings).toHaveBeenCalledWith(
      expect.objectContaining({ deck: 'ja-n5', configured: true }),
    );
    fireEvent.click(screen.getByRole('button', { name: '假名' }));
    expect(await screen.findByText('かんじ')).toBeTruthy();
  });

  it('新词只给「还不熟 / 记住了」两键，点还不熟后不在本轮立即重塞', async () => {
    const newCard = card('new-1', 'お金', { deck: 'cet4', state: 'new', reps: 0 });
    state = { ...makeState(true), cards: [newCard], queue: [newCard] };
    queue = [newCard];
    renderRoom();
    fireEvent.click(await screen.findByRole('tab', { name: '练习' }));
    fireEvent.click(await screen.findByRole('button', { name: '显示答案' }));

    expect(screen.getByRole('button', { name: /还不熟/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /记住了/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /忘记/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /模糊/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /还不熟/ }));
    await waitFor(() =>
      expect(lab.reviewLanguageCard).toHaveBeenCalledWith({ cardId: 'new-1', rating: 1 }),
    );
    expect(await screen.findByText(/还有 1 张学习卡/)).toBeTruthy();
  });

  it('复习卡仍给「忘记 / 模糊 / 正确」三键', async () => {
    const reviewCard = card('review-1', 'abandon', {
      deck: 'cet4',
      state: 'review',
      reps: 2,
    });
    state = { ...makeState(true), cards: [reviewCard], queue: [reviewCard] };
    queue = [reviewCard];
    renderRoom();
    fireEvent.click(await screen.findByRole('tab', { name: '练习' }));
    fireEvent.click(await screen.findByRole('button', { name: '显示答案' }));

    expect(screen.getByRole('button', { name: /忘记/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /模糊/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /正确/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /还不熟/ })).toBeNull();
  });

  it('日语词库可按主题筛选：显示主题计数、过滤列表并标出卡片主题', async () => {
    const now = new Date().toISOString();
    state = {
      settings: settings({ configured: true, deck: 'ja-n5', language: 'ja' }),
      decks: [deck('ja-n5', '日语 N5', { language: 'ja', count: 3 })],
      stats: stats({ newCount: 3 }),
      queue: [],
      groups: [],
      today: today({ language: 'ja' }),
      cards: [
        card('ja-1', '旅行', {
          deck: 'ja-n5',
          language: 'ja',
          kana: 'りょこう',
          romaji: 'ryokou',
          meaning: '旅行',
          tags: ['ja', 'n5', 'noun', '旅行'],
        }),
        card('ja-2', '食べる', {
          deck: 'ja-n5',
          language: 'ja',
          kana: 'たべる',
          romaji: 'taberu',
          meaning: '吃',
          tags: ['ja', 'n5', 'verb', '食物'],
        }),
        card('ja-3', '走る', {
          deck: 'ja-n5',
          language: 'ja',
          kana: 'はしる',
          romaji: 'hashiru',
          meaning: '跑',
          tags: ['ja', 'n5', 'verb', '日常'],
        }),
      ],
      serverNow: now,
    };

    renderRoom();
    fireEvent.click(await screen.findByRole('tab', { name: '练习' }));

    const filter = await screen.findByRole('group', { name: '按主题筛选日语词库' });
    expect(within(filter).getByRole('button', { name: /^全部/ }).textContent).toContain('3');
    expect(within(filter).getByRole('button', { name: /^旅行/ }).textContent).toContain('1');
    expect(within(filter).getByRole('button', { name: /^食物/ }).textContent).toContain('1');

    fireEvent.click(within(filter).getByRole('button', { name: /^旅行/ }));
    await waitFor(() => {
      expect(document.querySelector('.lang-cards-block h3')?.textContent).toContain('1/3');
    });
    const list = document.querySelector('.lang-card-list');
    expect(list?.textContent).toContain('りょこう');
    expect(list?.textContent).not.toContain('食べる');
    expect(list?.querySelector('.lang-theme-tag')?.textContent).toBe('旅行');
  });
});
