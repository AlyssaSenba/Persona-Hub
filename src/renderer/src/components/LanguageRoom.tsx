import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  LanguageCard,
  LanguageCardState,
  LanguageDeck,
  LanguageDeckId,
  LanguageGroup,
  LanguageImportPreview,
  LanguageImportRow,
  LanguageJaDisplay,
  LanguagePlan,
  LanguagePlanSegment,
  LanguageQueueMode,
  LanguageRating,
  LanguageSettings,
  LanguageSnapshot,
  LanguageState,
} from '@shared/types';
import { InputPanel } from './language/InputPanel';
import { GrammarPanel } from './language/GrammarPanel';
import { ReadingPanel } from './language/ReadingPanel';
import { KanaPanel } from './language/KanaPanel';
import { KanjiPanel } from './language/KanjiPanel';
import { FuriganaText } from './FuriganaText';
import { OutputPanel } from './language/OutputPanel';
import { ReviewPanel } from './language/ReviewPanel';
import { IeltsReviewPanel } from './language/IeltsReviewPanel';
import { IeltsReadingPanel } from './language/IeltsReadingPanel';
import { IeltsWritingPanel } from './language/IeltsWritingPanel';
import { ListeningPanel } from './language/ListeningPanel';
import { IeltsLibraryPanel } from './language/IeltsLibraryPanel';
import { HainanPanel } from './language/HainanPanel';
import { LibraryPanel, TodayPanel } from './language/TodayPanel';
import { errorText, speak } from './language/shared';
import { PhrasebankRoom } from './PhrasebankRoom';
import { resolveLanguageView } from './languageView';
import { appendDueLearningCards } from '@shared/languageQueue';

interface Props {
  onNotice: (text: string) => void;
}

const STATE_LABEL: Record<LanguageCardState, string> = {
  new: '新词',
  learning: '学习中',
  review: '复习',
  relearning: '重学',
};

const RATING_LABEL: Record<LanguageRating, string> = {
  1: '忘记',
  2: '模糊',
  3: '正确',
};

/** 新词/学习步只有两档，不和复习的三档混用。 */
const LEARNING_LABEL: Record<1 | 3, string> = {
  1: '还不熟',
  3: '记住了',
};

/** 日语 N5 词库的主题标签；与 `scripts/fill-ja-content.mts` 的 THEMES 保持一致。 */
const JA_THEME_TAGS = ['旅行', '日常', '校园', '工作', '情感', '自然', '食物', '其他'] as const;
type JaThemeTag = (typeof JA_THEME_TAGS)[number];

function dueLabel(card: LanguageCard): string {
  const due = Date.parse(card.dueAt);
  if (!Number.isFinite(due)) return '';
  const diff = due - Date.now();
  if (diff <= 0) return '到期';
  const hours = diff / 3_600_000;
  if (hours < 1) return `${Math.max(1, Math.round(diff / 60_000))} 分钟后`;
  if (hours < 24) return `${Math.round(hours)} 小时后`;
  return `${Math.round(hours / 24)} 天后`;
}

/** 和服务端 languageGroupLabel 保持一致：1 → 第一组。 */
function groupLabel(number: number): string {
  const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  if (!Number.isFinite(number) || number <= 0) return '未分组';
  if (number < 10) return `第${digits[number]}组`;
  if (number === 10) return '第十组';
  if (number < 20) return `第十${digits[number - 10]}组`;
  if (number < 100) {
    const tens = Math.floor(number / 10);
    const ones = number % 10;
    return `第${digits[tens]}十${ones ? digits[ones] : ''}组`;
  }
  return `第${number}组`;
}

function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('读取文件失败。'));
    reader.readAsDataURL(file);
  });
}

function cardFront(
  card: LanguageCard,
  display: LanguageJaDisplay,
): { main: string; sub: string } {
  if (card.language === 'ja') {
    const kanji = card.lemma;
    const kana = card.kana || card.lemma;
    const romaji = card.romaji;
    if (display === 'kana') return { main: kana, sub: romaji };
    if (display === 'romaji') return { main: romaji || kana, sub: kana };
    return { main: kanji, sub: [kana !== kanji ? kana : '', romaji].filter(Boolean).join(' · ') };
  }
  return { main: card.lemma, sub: card.phonetic };
}

/** 外语房间：今日编排 + 词汇（英语/日语）+ 输入/输出 + 雅思专项。 */
export function LanguageRoom({ onNotice }: Props) {
  /** 房间级页签：今天是根，练习/资料在它下面；不再由词表演示。 */
  const [roomTab, setRoomTab] = useState<'today' | 'practice' | 'library'>('today');
  const [tab, setTab] = useState<
    | 'vocab'
    | 'kana'
    | 'kanji'
    | 'grammar'
    | 'input'
    | 'output'
    | 'review'
    | 'listening'
    | 'ielts'
    | 'reading'
    | 'writing'
  >('vocab');
  const [course, setCourse] = useState<'eap' | 'acw' | null>(null);
  const [ieltsTarget, setIeltsTarget] = useState<{
    book: number;
    test: number;
    number: number;
  } | null>(null);
  const queryClient = useQueryClient();
  const stateQuery = useQuery({
    queryKey: ['language-state'],
    queryFn: () => window.lab.getLanguageState(),
    // 房间内写操作会把服务端返回的 snapshot 写回缓存；staleTime 用默认 0，
    // 让重新进入房间时一定重拉一次，避免 queue/form 用上次缓存。
    staleTime: 0,
  });
  const cardsQuery = useQuery({
    queryKey: ['language-cards'],
    queryFn: () => window.lab.getLanguageCards(''),
  });
  const todayQuery = useQuery({
    queryKey: ['language-today'],
    queryFn: () => window.lab.getLanguageToday(),
  });
  const snapshot = stateQuery.data ?? null;
  const cards = cardsQuery.data?.cards ?? [];
  const today = todayQuery.data ?? null;
  const [queue, setQueue] = useState<LanguageCard[]>([]);
  const [queueMode, setQueueMode] = useState<LanguageQueueMode>('due');
  /** 今天页的计划快照；切到“今天”或复习完再拉。 */
  const [plan, setPlan] = useState<LanguagePlan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  /** 从今天页启动的计划会话：词汇页顶部显示“今天 · 复习 …”。 */
  const [planHeader, setPlanHeader] = useState<{
    kind: 'review' | 'new' | 'course';
    segments: LanguagePlanSegment[];
  } | null>(null);
  const [activeGroup, setActiveGroup] = useState<LanguageGroup | null>(null);
  const [groups, setGroups] = useState<LanguageGroup[]>([]);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  /** 日语词库的主题筛选；空串表示全部。 */
  const [themeFilter, setThemeFilter] = useState<JaThemeTag | ''>('');
  /** 本轮点过“还不熟/忘记”的卡：id → 10 分钟后的到期时间。 */
  const [learningDue, setLearningDue] = useState<Record<string, string>>({});
  const [clock, setClock] = useState(() => Date.now());
  const queueRef = useRef<LanguageCard[]>([]);
  const indexRef = useRef(0);

  const [form, setForm] = useState<LanguageSettings | null>(null);
  const [lemma, setLemma] = useState('');
  const [meaning, setMeaning] = useState('');
  const [kana, setKana] = useState('');
  const [romaji, setRomaji] = useState('');
  const [phonetic, setPhonetic] = useState('');
  const [example, setExample] = useState('');
  const [importText, setImportText] = useState('');
  const [importFile, setImportFile] = useState<{ name: string; base64: string } | null>(null);
  const [importDeck, setImportDeck] = useState('');
  const [importPreview, setImportPreview] = useState<LanguageImportPreview | null>(null);
  const [selectedLines, setSelectedLines] = useState<Set<number>>(new Set());
  const [newDeckName, setNewDeckName] = useState('');
  const [newDeckLanguage, setNewDeckLanguage] = useState<'en' | 'ja'>('en');

  const current = queue[index] ?? null;
  // 今天的计划会把多个词表拼成一组（例如雅思 6 + 日语 N5 2），卡片得按自己的语言渲染；
  // 右栏选中的词表只决定统计/队列/表单，不能用来判断这张卡是不是日语。
  const currentIsJapanese = current?.language === 'ja';
  const currentCardDeck = current
    ? (snapshot?.decks.find((deck) => deck.id === current.deck) ?? null)
    : null;
  const currentDeck = snapshot?.decks.find((deck) => deck.id === snapshot.settings.deck) ?? null;
  const currentIsPhrase = currentCardDeck?.kind === 'phrase';
  // 课程模块（EAP/ACW）优先于句式工作台：句式页只改 course 不改 settings.deck，
  // 所以这里必须先排除 course，否则右栏选了课程主面板仍停在句式工作台。
  const { showPhrasebank } = resolveLanguageView({
    course,
    deck: currentDeck,
  });
  const allDecks = snapshot?.decks ?? [];
  const englishDecks = allDecks.filter(
    (deck) => deck.language === 'en' && !deck.hidden,
  );
  const japaneseDecks = allDecks.filter((deck) => deck.language === 'ja' && !deck.hidden);
  const isJapanese = currentDeck?.language === 'ja';
  /** 卡片不属于右栏选中的词表时，在卡头标出来源，混合队列才不至于“词表写日语、卡片是英语”。 */
  const showCardDeckTag = Boolean(
    currentCardDeck && snapshot && currentCardDeck.id !== snapshot.settings.deck,
  );
  // 雅思只保留 词汇/听力(真题)/阅读/写作/复盘；日常英语保留输入/输出/听力仿真；日语不显示听力。
  const skillsEnabled = currentDeck?.id === 'ielts';
  const dailyListeningEnabled = !isJapanese && !skillsEnabled;
  const tabItems = useMemo(() => {
    const items: Array<[string, string]> = [['vocab', '词汇']];
    if (isJapanese)
      items.push(['kana', '五十音'], ['kanji', '汉字'], ['grammar', '语法'], ['reading', '阅读']);
    if (skillsEnabled) {
      items.push(['ielts', '听力'], ['reading', '阅读'], ['writing', '写作'], ['review', '复盘']);
    } else {
      items.push(['input', '输入'], ['output', '输出']);
      if (dailyListeningEnabled) items.push(['listening', '听力']);
      items.push(['review', '复盘']);
    }
    return items;
  }, [dailyListeningEnabled, skillsEnabled, isJapanese]);
  const activeTab = tabItems.some(([key]) => key === tab) ? tab : 'vocab';
  /** 今天页的“顺手做一段”：按今天计划里实际在学的词表给 1–3 个入口。 */
  const extras = useMemo(() => {
    const planDecks = (plan?.decks ?? [])
      .map((item) => allDecks.find((deck) => deck.id === item.deck))
      .filter((deck): deck is LanguageDeck => Boolean(deck));
    const planHasSkills = planDecks.some(
      (deck) => deck.id === 'ielts' || deck.kind === 'phrase',
    );
    const planHasJapanese = planDecks.some((deck) => deck.language === 'ja');
    if (planHasSkills || skillsEnabled) {
      return [
        { key: 'listen', label: '听力一段', tab: 'ielts' },
        { key: 'read', label: '阅读一篇', tab: 'reading' },
        { key: 'write', label: '写一段', tab: 'writing' },
      ];
    }
    if (planHasJapanese || isJapanese) {
      return [
        { key: 'input', label: '读一段', tab: 'input' },
        { key: 'output', label: '写几句', tab: 'output' },
      ];
    }
    return [{ key: 'listen', label: '听力一段', tab: 'listening' }];
  }, [plan, allDecks, skillsEnabled, isJapanese]);
  const cbtMode =
    !course &&
    skillsEnabled &&
    (activeTab === 'ielts' || activeTab === 'reading' || activeTab === 'writing');

  useEffect(() => {
    if (activeTab !== tab) setTab('vocab');
  }, [activeTab, tab]);

  const refreshToday = useCallback(
    async () => queryClient.invalidateQueries({ queryKey: ['language-today'] }),
    [queryClient],
  );

  const refreshCards = useCallback(
    async () => queryClient.invalidateQueries({ queryKey: ['language-cards'] }),
    [queryClient],
  );

  const applySnapshot = useCallback(
    (next: LanguageSnapshot) => {
      // 大多数写接口返回 LanguageSnapshot（设置/词表/统计），合并进完整 state，
      // 保留 queue/groups/today/cards 这些只由各自接口刷新的部分。
      queryClient.setQueryData<LanguageState>(['language-state'], (previous) =>
        previous ? { ...previous, ...next } : previous,
      );
    },
    [queryClient],
  );

  useEffect(() => {
    // 还没配过（首次进入）先落到练习页的“先设一下”，别让今天页空转。
    if (snapshot && !snapshot.settings.configured) {
      setTab('vocab');
      setRoomTab('practice');
    }
  }, [snapshot]);

  /** 今天页：拉计划；切到“今天”时重算一次。 */
  const loadPlan = useCallback(async () => {
    setPlanLoading(true);
    try {
      setPlan(await window.lab.getLanguagePlan());
    } catch (error) {
      onNotice(errorText(error));
    } finally {
      setPlanLoading(false);
    }
  }, [onNotice]);

  useEffect(() => {
    if (roomTab === 'today') void loadPlan();
  }, [roomTab, loadPlan]);

  /** 从今天页开始一项：只取一个词表的卡，先切到该词表，再进词汇页。 */
  async function startPlan(
    kind: 'review' | 'new' | 'course',
    deckId?: LanguageDeckId,
  ): Promise<void> {
    setBusy(true);
    try {
      const session = await window.lab.getLanguagePlanSession(kind);
      const targetDeck = deckId ?? session.segments[0]?.deck;
      const cards = targetDeck
        ? session.cards.filter((card) => card.deck === targetDeck)
        : session.cards;
      const segments = targetDeck
        ? session.segments.filter((segment) => segment.deck === targetDeck)
        : session.segments;
      if (!cards.length) {
        onNotice('这个词表今天没有卡了。');
        await loadPlan();
        return;
      }
      // 跨词表的综合队列只属于“今天”；词表页一次只做一个词表，先切过去。
      if (targetDeck && snapshot?.settings && targetDeck !== snapshot.settings.deck) {
        const next = await window.lab.saveLanguageSettings({
          ...snapshot.settings,
          deck: targetDeck,
          configured: true,
        });
        applySnapshot(next);
        setForm(next.settings);
        setGroups([]);
        setGroupsOpen(false);
        setActiveGroup(null);
        setImportDeck('');
        setImportPreview(null);
        setSelectedLines(new Set());
      }
      setQueue(cards);
      setIndex(0);
      setRevealed(false);
      setQueueMode('due');
      setActiveGroup(null);
      setPlanHeader({ kind, segments });
      setRoomTab('practice');
      setTab('vocab');
    } catch (error) {
      onNotice(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  /** 学习内容抽屉：改词表在学/暂停/归档或权重。 */
  async function saveDeckPlan(
    id: string,
    patch: { state?: 'active' | 'paused' | 'archived'; weight?: number },
  ): Promise<void> {
    setBusy(true);
    try {
      const next = await window.lab.saveLanguageDeckPlan({ id, ...patch });
      applySnapshot(next);
      await loadPlan();
    } catch (error) {
      onNotice(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const loadQueue = useCallback(
    async (mode: LanguageQueueMode = 'due', notify = false, group?: LanguageGroup) => {
      try {
        const result = await window.lab.getLanguageQueue(mode, group?.number);
        setQueue(result.cards);
        setQueueMode(mode);
        setActiveGroup(group ?? null);
        setGroupsOpen(false);
        setIndex(0);
        setRevealed(false);
        queryClient.setQueryData<LanguageState>(['language-state'], (previous) =>
          previous ? { ...previous, stats: result.stats } : previous,
        );
        if (notify && !result.cards.length) {
          onNotice(
            group
              ? `${group.label}里没有可复习的词。`
              : mode === 'weak'
                ? '还没有卡点词；先学一组新词，或做几次输出。'
                : mode === 'review'
                  ? '还没有背过的词；先学一组新词。'
                  : mode === 'learning'
                    ? '还没有到期的学习卡；再等一会儿。'
                    : mode === 'extra'
                      ? result.stats.newCount > 0
                        ? '新词都在往期分组里；去“复习往期”继续。'
                        : '词表里的新词都学完了；可以换词表或导入更多。'
                      : '暂时没有要复习的词。',
          );
        }
      } catch (reason) {
        // 取队列失败时保留旧队列，并明确提示，而不是静默 unhandled rejection。
        onNotice(errorText(reason));
      }
    },
    [onNotice, queryClient],
  );

  const openGroups = useCallback(async () => {
    if (!snapshot?.settings.configured) {
      onNotice('先保存设置再复习往期。');
      return;
    }
    try {
      const result = await window.lab.getLanguageGroups();
      setGroups(result.groups);
      setGroupsOpen(true);
      if (!result.groups.length) onNotice('还没有背过的词组；先学一组新词。');
    } catch (reason) {
      onNotice(errorText(reason));
    }
  }, [onNotice, snapshot?.settings.configured]);

  const hydratedRef = useRef(false);
  useEffect(() => {
    const next = stateQuery.data;
    // 重新进房间时 React Query 会先给上次缓存，再在后台重拉；必须等这一次
    // 拉取结束（isFetchedAfterMount=true）再灌 form/queue，否则会拿到旧队列。
    if (!next || !stateQuery.isFetchedAfterMount || hydratedRef.current) return;
    hydratedRef.current = true;
    setForm(next.settings);
    setQueue(next.queue);
    setQueueMode('due');
    setActiveGroup(null);
    setGroups(next.groups);
    setIndex(0);
    setRevealed(false);
  }, [stateQuery.data, stateQuery.isFetchedAfterMount]);

  // 切词表后旧主题可能在新词表里不存在，直接清空筛选，避免出现“空词库”；
  // 学习卡的待到期时间也属于旧词表，一起清掉。
  useEffect(() => {
    setThemeFilter('');
    setLearningDue({});
  }, [snapshot?.settings.deck]);

  const learningCount = Object.keys(learningDue).length;
  const nextLearningAt = useMemo(() => {
    const times = Object.values(learningDue).sort();
    return times[0] ?? null;
  }, [learningDue]);

  // 只在有学习卡时走秒，给完成页显示“还有多久到期”。
  useEffect(() => {
    if (!learningCount) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [learningCount]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);
  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  /**
   * 学习步到期自动接回：每 15 秒问一次服务端有没有到期的 learning 卡。
   * 只把“当前游标之后还没出现”的卡追加到队尾，不打断正在看的卡；
   * 如果这一组已经看完（游标越界），追加后当前卡自然变成第一张学习卡。
   */
  useEffect(() => {
    if (!snapshot?.settings.configured || roomTab !== 'practice' || activeTab !== 'vocab') return;
    if (queueMode === 'review' || queueMode === 'weak') return;
    let cancelled = false;
    const pullLearning = async () => {
      try {
        const result = await window.lab.getLanguageQueue('learning');
        if (cancelled || !result.cards.length) return;
        const nextQueue = appendDueLearningCards(
          queueRef.current,
          indexRef.current,
          result.cards,
        );
        const added = nextQueue.length - queueRef.current.length;
        if (!added) return;
        setQueue(nextQueue);
        onNotice(`有 ${added} 张学习卡到期，已接回队尾。`);
      } catch {
        // 后台轮询失败不打扰用户；手动“刷新学习卡”仍可用。
      }
    };
    const timer = window.setInterval(() => void pullLearning(), 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeTab, snapshot?.settings.configured, onNotice, queueMode, roomTab]);

  const learningWaitSec = nextLearningAt
    ? Math.max(0, Math.ceil((Date.parse(nextLearningAt) - clock) / 1000))
    : 0;
  // 客户端比服务端早 1 秒也可能点空；多等 1 秒再允许刷新。
  const learningReady = nextLearningAt !== null && Date.parse(nextLearningAt) + 1000 <= clock;

  const themeCounts = useMemo(() => {
    const counts = new Map<JaThemeTag, number>();
    for (const card of cards) {
      for (const tag of card.tags) {
        if (JA_THEME_TAGS.includes(tag as JaThemeTag)) {
          const theme = tag as JaThemeTag;
          counts.set(theme, (counts.get(theme) ?? 0) + 1);
        }
      }
    }
    return counts;
  }, [cards]);

  const themeCards = useMemo(
    () => (themeFilter ? cards.filter((card) => card.tags.includes(themeFilter)) : cards),
    [cards, themeFilter],
  );

  const filteredCards = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return themeCards;
    return themeCards.filter(
      (card) =>
        card.lemma.toLowerCase().includes(needle) ||
        card.meaning.toLowerCase().includes(needle) ||
        card.kana.toLowerCase().includes(needle) ||
        card.romaji.toLowerCase().includes(needle),
    );
  }, [themeCards, query]);

  // 词表可能上千条，列表只渲染前 200 条，避免一进房间就卡。
  const shownCards = useMemo(() => filteredCards.slice(0, 200), [filteredCards]);

  async function saveSettings(configured: boolean): Promise<void> {
    if (!form) return;
    setBusy(true);
    setError('');
    try {
      const next = await window.lab.saveLanguageSettings({ ...form, configured });
      applySnapshot(next);
      setForm(next.settings);
      setImportDeck('');
      await loadQueue();
      await refreshCards();
      await refreshToday();
      const savedName =
        snapshot?.decks.find((deck) => deck.id === form.deck)?.language === 'ja' ? '日语' : '英语';
      onNotice(configured ? `${savedName}设置已保存，开始背今天的词。` : '设置已保存。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  /** 在右栏选择词表就立即切换左边（统计/队列/词库/复习往期都跟着变），不用再点保存。 */
  async function switchDeck(deck: LanguageDeckId, force = false): Promise<void> {
    if (!form || (!force && deck === snapshot?.settings.deck)) return;
    if (!snapshot?.settings.configured && !force) {
      setForm({ ...form, deck });
      onNotice('选好后点“保存并开始”才会生效。');
      return;
    }
    const previous = form;
    const deckInfo = snapshot?.decks.find((item) => item.id === deck);
    setForm({ ...form, deck });
    setBusy(true);
    setError('');
    try {
      const next = await window.lab.saveLanguageSettings({ ...form, deck, configured: true });
      applySnapshot(next);
      setForm(next.settings);
      setGroups([]);
      setGroupsOpen(false);
      setActiveGroup(null);
      setImportDeck('');
      setImportPreview(null);
      setSelectedLines(new Set());
      await loadQueue();
      await refreshCards();
      await refreshToday();
      onNotice(
        `已切换到「${deckInfo?.name ?? deck}」（${deckInfo?.count ?? 0} 词），复习往期也只显示这个词表的组。`,
      );
    } catch (reason) {
      setForm(previous);
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  /** 右栏“词表”同时是模块选择器：词汇词表走原逻辑，EAP/ACW 走海南课程面板。 */
  function selectModule(value: string): void {
    if (value === 'hainan-eap' || value === 'hainan-acw') {
      setCourse(value === 'hainan-eap' ? 'eap' : 'acw');
      setTab('vocab');
      setError('');
      return;
    }
    setCourse(null);
    void switchDeck(value as LanguageDeckId);
  }

  async function changeJaDisplay(display: LanguageJaDisplay): Promise<void> {
    if (!form || form.jaDisplay === display) return;
    const nextForm = { ...form, jaDisplay: display };
    setForm(nextForm);
    try {
      const next = await window.lab.saveLanguageSettings(nextForm);
      applySnapshot(next);
      setForm(next.settings);
    } catch (reason) {
      setError(errorText(reason));
    }
  }

  async function rate(rating: LanguageRating): Promise<void> {
    if (!current) return;
    const card = current;
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.reviewLanguageCard({ cardId: card.id, rating });
      queryClient.setQueryData<LanguageState>(['language-state'], (previous) =>
        previous ? { ...previous, stats: result.stats } : previous,
      );
      if (rating === 1) {
        // 不在本轮立即塞回队尾：按服务端的 10 分钟学习步到期后再出现。
        setLearningDue((previous) => ({ ...previous, [card.id]: result.card.dueAt }));
        setClock(Date.now());
        onNotice(
          card.state === 'new' || card.state === 'learning'
            ? '还不熟：10 分钟后会再出现；到点后点“刷新学习卡”。'
            : '忘记：10 分钟后会再出现；到点后点“刷新学习卡”。',
        );
      } else {
        setLearningDue((previous) => {
          if (!(card.id in previous)) return previous;
          const next = { ...previous };
          delete next[card.id];
          return next;
        });
      }
      setIndex((previous) => previous + 1);
      setRevealed(false);
      void refreshToday();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function addWord(): Promise<void> {
    if (!lemma.trim() || !meaning.trim()) {
      setError('单词和释义都要填。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const next = await window.lab.addLanguageWord({
        lemma: lemma.trim(),
        meaning: meaning.trim(),
        kana: kana.trim(),
        romaji: romaji.trim(),
        phonetic: phonetic.trim(),
        example: example.trim(),
      });
      applySnapshot(next);
      setLemma('');
      setMeaning('');
      setKana('');
      setRomaji('');
      setPhonetic('');
      setExample('');
      await refreshCards();
      await refreshToday();
      onNotice('已加入词库。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  function applyPreview(preview: LanguageImportPreview): void {
    setImportPreview(preview);
    setSelectedLines(
      new Set(preview.rows.filter((row) => row.status === 'ok').map((row) => row.line)),
    );
  }

  function toggleLine(row: LanguageImportRow): void {
    if (row.status !== 'ok') return;
    setSelectedLines((previous) => {
      const next = new Set(previous);
      if (next.has(row.line)) next.delete(row.line);
      else next.add(row.line);
      return next;
    });
  }

  async function previewImport(): Promise<void> {
    if (!importText.trim() && !importFile) {
      setError('先粘贴词表，或选择一个 CSV/TXT/XLSX 文件。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const preview = await window.lab.previewLanguageImport({
        text: importText,
        file: importFile ?? undefined,
        deck: importDeck || snapshot?.settings.deck,
      });
      applyPreview(preview);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function confirmImport(): Promise<void> {
    if (!importPreview) return;
    const rows = importPreview.rows.filter(
      (row) => row.status === 'ok' && selectedLines.has(row.line),
    );
    if (!rows.length) {
      setError('没有勾选可导入的行。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.importLanguageWords({
        words: rows.map((row) => ({
          lemma: row.lemma,
          meaning: row.meaning,
          kana: row.kana,
          romaji: row.romaji,
          phonetic: row.phonetic,
          example: row.example,
        })),
        deck: importPreview.deck,
      });
      const next = await window.lab.getLanguage();
      applySnapshot(next);
      setForm(next.settings);
      const deckName =
        next.decks.find((deck) => deck.id === importPreview.deck)?.name ?? importPreview.deckName;
      setImportPreview(null);
      setImportText('');
      setImportFile(null);
      setSelectedLines(new Set());
      await refreshCards();
      await refreshToday();
      if (next.settings.deck === importPreview.deck) await loadQueue();
      onNotice(
        `已导入 ${result.added} 条到「${deckName}」，跳过 ${importPreview.summary.total - rows.length + result.skipped} 条。`,
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function createDeck(): Promise<void> {
    const name = newDeckName.trim();
    if (!name) {
      setError('先给词表起个名字。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.createLanguageDeck({
        name,
        language: newDeckLanguage,
      });
      applySnapshot(result.snapshot);
      setImportDeck(result.deck.id);
      setImportPreview(null);
      setSelectedLines(new Set());
      setNewDeckName('');
      onNotice(`已创建「${result.deck.name}」，导入目标已切到它；在词表下拉里可以切换过去。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function renameDeck(): Promise<void> {
    if (!currentDeck || currentDeck.builtin) return;
    const name = window.prompt('新的词表名', currentDeck.name);
    if (!name || !name.trim() || name.trim() === currentDeck.name) return;
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.updateLanguageDeck({
        id: currentDeck.id,
        name: name.trim(),
      });
      applySnapshot(result.snapshot);
      setForm(result.snapshot.settings);
      onNotice(`词表已改名为「${result.deck.name}」。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function deleteDeck(): Promise<void> {
    if (!currentDeck || currentDeck.builtin) return;
    const ok = window.confirm(
      `删除词表「${currentDeck.name}」？会删掉它的 ${currentDeck.count} 张词卡，复习历史保留在统计里；内置词表不能删。`,
    );
    if (!ok) return;
    setBusy(true);
    setError('');
    try {
      const next = await window.lab.deleteLanguageDeck(currentDeck.id);
      applySnapshot(next);
      setForm(next.settings);
      setGroups([]);
      setGroupsOpen(false);
      setActiveGroup(null);
      setImportDeck('');
      setImportPreview(null);
      setSelectedLines(new Set());
      await loadQueue();
      await refreshCards();
      await refreshToday();
      onNotice('词表已删除。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function loadImportFile(file?: File): Promise<void> {
    if (!file) return;
    try {
      if (file.name.toLowerCase().endsWith('.xlsx')) {
        const base64 = await readFileBase64(file);
        setImportFile({ name: file.name, base64 });
        setImportText('');
      } else {
        setImportFile(null);
        setImportText(await file.text());
      }
      setImportPreview(null);
      setSelectedLines(new Set());
    } catch (reason) {
      setError(errorText(reason));
    }
  }

  async function removeCard(card: LanguageCard): Promise<void> {
    if (!window.confirm(`从词库删除「${card.lemma}」？已复习的记录会保留在统计里。`)) return;
    setBusy(true);
    setError('');
    try {
      const next = await window.lab.deleteLanguageCard(card.id);
      applySnapshot(next);
      const removedAt = queue.findIndex((item) => item.id === card.id);
      const remaining = queue.filter((item) => item.id !== card.id);
      setQueue(remaining);
      // 删的是当前/前面的卡时 index 要跟着挪，否则会跳过下一张或直接显示“完成”。
      setIndex((currentIndex) => {
        const shifted = removedAt >= 0 && currentIndex > removedAt ? currentIndex - 1 : currentIndex;
        return Math.max(0, Math.min(shifted, remaining.length - 1));
      });
      setRevealed(false);
      await refreshCards();
      onNotice('词卡已删除。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  const stats = snapshot?.stats;
  const configured = snapshot?.settings.configured ?? false;
  const loadError = stateQuery.error ? errorText(stateQuery.error) : '';
  const front = current ? cardFront(current, form?.jaDisplay ?? 'kanji') : null;
  /** 新词与 learning 状态的卡是学习步，只给「还不熟 / 记住了」；复习卡才给三档。 */
  const learningMode = Boolean(
    current && (current.reps === 0 || current.state === 'new' || current.state === 'learning'),
  );
  const selectedCount = importPreview
    ? importPreview.rows.filter((row) => row.status === 'ok' && selectedLines.has(row.line)).length
    : 0;

  return (
    <div
      className={`language-room${cbtMode ? ' is-cbt' : ''}${course ? ' is-course' : ''}${
        showPhrasebank ? ' is-phrasebank' : ''
      }${roomTab !== 'practice' ? ' is-no-side' : ''}`}
    >
      <section className="lang-main" aria-label="外语练习">
        <div className="lang-room-tabs" role="tablist" aria-label="外语房间">
          {(['today', 'practice', 'library'] as const).map((key) => {
            // 课程（EAP/ACW）算“练习”的子视图：点任意房间页签都退出课程。
            const active = roomTab === key || (Boolean(course) && key === 'practice');
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                className={active ? 'active' : ''}
                onClick={() => {
                  setCourse(null);
                  setRoomTab(key);
                  if (key !== 'practice') setPlanHeader(null);
                }}
              >
                {key === 'today' ? '今天' : key === 'practice' ? '练习' : '资料'}
              </button>
            );
          })}
        </div>

        {course || roomTab === 'practice' ? (
          <div className="lang-room-head">
            <p className="muted lang-room-desc">
              {course
                ? course === 'eap'
                  ? 'EAP101/ALC1：第 1–6 周读写/听说 + MOS 模考；从右侧“词表”切回词汇或其他课程。'
                  : 'ACW1：第 1–6 周 CS 主题 + 读写/听说任务；从右侧“词表”切回词汇或其他课程。'
                : showPhrasebank
                  ? '学术句式工作台：面板查句式、每日 4 题、写作路线图；不占每日新词/复习。'
                  : activeTab === 'vocab'
                    ? isJapanese
                      ? '到期先复习，再补新词；卡片可切换汉字/假名/罗马音。'
                      : '到期先复习，再补新词。'
                    : activeTab === 'kana'
                      ? '五十音图：平假名/片假名、认读选择和罗马音打字；先认形，再练音。'
                      : activeTab === 'kanji'
                        ? 'N5 汉字 84 字：音读/训读、英文释义、例词；可以标记“已认识”。'
                        : activeTab === 'grammar'
                          ? 'N5–N3 语法 280 点：接续、中文/英文释义、振假名例句；可搜索。'
                          : activeTab === 'input'
                            ? '每天一段短对话：听/读 → 标记理解 → 选词入卡。'
                            : activeTab === 'output'
                              ? '每天 3–5 句：写/说出来，AI 只挑 1–3 处改。'
                              : activeTab === 'review'
                                ? '最近 7 天：复习/输入/输出/卡点，输出错句可以收进错误本。'
                                : activeTab === 'reading'
                                  ? isJapanese
                                    ? 'N5–N3 分级阅读：汉字+振假名，可显示中文翻译。'
                                    : '本地剑雅阅读：只显示 Reading 页 + 40 题答题卡 + 60 分钟计时；交卷自动判分。'
                                  : activeTab === 'listening'
                                    ? '听力专项（仿真）：Section 1–4 风格练习，不是真题。'
                                    : activeTab === 'ielts'
                                      ? '本地剑雅真题：听力页图 + 本机音频 + CBT 答题卡。'
                                      : '雅思写作：真题 Task 1/2 机考编辑；AI 练习保留四维批改。'}
            </p>
            {!course && !showPhrasebank && activeTab === 'vocab' ? (
              <div className="lang-head-actions">
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => void openGroups()}
                  disabled={busy}
                >
                  复习往期
                </button>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => void loadQueue('due', true)}
                  disabled={busy}
                >
                  重新取一组
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {course || roomTab !== 'practice' ? null : (
          <div className="lang-tabs" role="tablist" aria-label="练习类型">
            {tabItems.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                className={activeTab === key ? 'active' : ''}
                onClick={() => setTab(key as typeof activeTab)}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {!course && roomTab === 'practice' && !showPhrasebank && activeTab === 'vocab' && planHeader ? (
          <div className="lang-plan-bar">
            <span>
              今天 ·{' '}
              {planHeader.kind === 'review'
                ? '复习'
                : planHeader.kind === 'new'
                  ? '新词'
                  : '课上词汇'}{' '}
              {planHeader.segments.map((segment) => `${segment.name} ${segment.count}`).join(' · ')}
            </span>
            <button
              type="button"
              className="ghost small"
              onClick={() => {
                setPlanHeader(null);
                setRoomTab('today');
              }}
            >
              回到今天
            </button>
          </div>
        ) : null}

        {course ? (
          <HainanPanel onNotice={onNotice} course={course} />
        ) : roomTab === 'today' ? (
          <TodayPanel
            plan={plan}
            loading={planLoading}
            busy={busy}
            decks={allDecks}
            extras={extras}
            onExtra={(target) => {
              setRoomTab('practice');
              setTab(target as typeof activeTab);
            }}
            onStart={(kind, deck) => void startPlan(kind, deck)}
            onOpenDecks={() => setRoomTab('library')}
          />
        ) : roomTab === 'library' ? (
          <LibraryPanel decks={allDecks} busy={busy} onSave={saveDeckPlan} />
        ) : showPhrasebank ? (
          <PhrasebankRoom onNotice={onNotice} />
        ) : activeTab === 'kana' ? (
          <KanaPanel />
        ) : activeTab === 'kanji' ? (
          <KanjiPanel />
        ) : activeTab === 'grammar' ? (
          <GrammarPanel />
        ) : activeTab === 'input' ? (
          <InputPanel
            language={currentDeck?.language ?? 'en'}
            initialId={today?.material?.id ?? ''}
            onNotice={onNotice}
            onChanged={() => void refreshToday()}
          />
        ) : activeTab === 'output' ? (
          <OutputPanel
            language={currentDeck?.language ?? 'en'}
            onNotice={onNotice}
            onChanged={() => void refreshToday()}
          />
        ) : activeTab === 'review' ? (
          skillsEnabled ? (
            <IeltsReviewPanel
              onListening={() => setTab('ielts')}
              onReading={() => setTab('reading')}
              onWriting={() => setTab('writing')}
              onOpenWrong={(book, test, number) => {
                setIeltsTarget({ book, test, number });
                setTab('ielts');
              }}
            />
          ) : (
            <ReviewPanel
              language={currentDeck?.language ?? 'en'}
              onNotice={onNotice}
              onPractice={() => {
                setTab('vocab');
                void loadQueue('weak', true);
              }}
            />
          )
        ) : activeTab === 'reading' ? (
          isJapanese ? <ReadingPanel /> : <IeltsReadingPanel onNotice={onNotice} />
        ) : activeTab === 'listening' ? (
          <ListeningPanel onNotice={onNotice} />
        ) : activeTab === 'ielts' ? (
          <IeltsLibraryPanel
            onNotice={onNotice}
            target={ieltsTarget}
            onTargetConsumed={() => setIeltsTarget(null)}
          />
        ) : activeTab === 'writing' ? (
          <IeltsWritingPanel onNotice={onNotice} />
        ) : (
          <>
            {configured && today ? (
              <div className="lang-today">
                <div className="lang-today-head">
                  <h3>今天的三件事</h3>
                  <div className="lang-today-head-right">
                    <span className="muted">
                      {skillsEnabled
                        ? today.reviewedToday + today.learnedToday > 0
                          ? '已经开始了'
                          : '从真题听力开始'
                        : today.materialDone &&
                            today.outputDone &&
                            today.reviewedToday + today.learnedToday > 0
                          ? '今天三件都做了'
                          : today.reviewedToday + today.learnedToday > 0
                            ? '已经开始了'
                            : '从最短的一件开始'}
                    </span>
                    <button type="button" className="ghost small" onClick={() => setTab('review')}>
                      复盘
                    </button>
                  </div>
                </div>
                <div className="lang-today-grid">
                  <div className={`lang-today-row${today.reviewedToday + today.learnedToday > 0 ? ' is-done' : ''}`}>
                    <span className="lang-today-index">1</span>
                    <div className="lang-today-main">
                      <b>复习</b>
                      <small>
                        到期 {today.dueCount} · 新词 {today.newCount}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => {
                        setTab('vocab');
                        void loadQueue('due', true);
                      }}
                      disabled={busy}
                    >
                      {today.reviewedToday + today.learnedToday > 0 ? '继续' : '开始'}
                    </button>
                  </div>
                  {skillsEnabled ? (
                    <>
                      <div className="lang-today-row">
                        <span className="lang-today-index">2</span>
                        <div className="lang-today-main">
                          <b>听力</b>
                          <small>剑 15–20 本地真题 · 题面 / 音频 / 答题卡</small>
                        </div>
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => setTab('ielts')}
                          disabled={busy}
                        >
                          去听
                        </button>
                      </div>
                      <div className="lang-today-row">
                        <span className="lang-today-index">3</span>
                        <div className="lang-today-main">
                          <b>复盘</b>
                          <small>最近模考 · Band / 分节正确率</small>
                        </div>
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => setTab('review')}
                          disabled={busy}
                        >
                          去复盘
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className={`lang-today-row${today.materialDone ? ' is-done' : ''}`}>
                        <span className="lang-today-index">2</span>
                        <div className="lang-today-main">
                          <b>输入</b>
                          <small>{today.material?.title ?? '还没有素材'}</small>
                        </div>
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => setTab('input')}
                          disabled={busy || !today.material}
                        >
                          {today.materialDone ? '再看/听' : '去读/听'}
                        </button>
                      </div>
                      <div className={`lang-today-row${today.outputDone ? ' is-done' : ''}`}>
                        <span className="lang-today-index">3</span>
                        <div className="lang-today-main">
                          <b>输出</b>
                          <small>{today.outputPrompt.title}</small>
                        </div>
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => setTab('output')}
                          disabled={busy}
                        >
                          {today.outputDone ? '再写一句' : '去写'}
                        </button>
                      </div>
                    </>
                  )}
                </div>
                {today.weakCount > 0 ? (
                  <button
                    type="button"
                    className="ghost small lang-today-weak"
                    onClick={() => {
                      setTab('vocab');
                      void loadQueue('weak', true);
                    }}
                    disabled={busy}
                  >
                    卡点重练（{today.weakCount}）
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="lang-stats">
              <div className="lang-stat">
                <small>待复习</small>
                <b>{stats?.dueCount ?? 0}</b>
              </div>
              <div className="lang-stat">
                <small>新词</small>
                <b>{stats?.newCount ?? 0}</b>
              </div>
              <div className="lang-stat">
                <small>今天学习</small>
                <b>{(stats?.todayReviewed ?? 0) + (stats?.todayNew ?? 0)}</b>
              </div>
              <div className="lang-stat">
                <small>连续</small>
                <b>{stats?.streakDays ?? 0} 天</b>
              </div>
              <div className="lang-stat">
                <small>正确率</small>
                <b>{Math.round((stats?.accuracy ?? 0) * 100)}%</b>
              </div>
            </div>

            {stateQuery.isPending || cardsQuery.isPending ? (
              <p className="notes-empty">正在读取词库…</p>
            ) : groupsOpen ? (
              <div className="lang-groups">
                <div className="lang-groups-head">
                  <div>
                    <h3>复习往期</h3>
                    <p className="muted">
                      按当时发下来的一组一组复习；一组默认 {snapshot?.settings.dailyNew ?? 8} 个词。
                    </p>
                  </div>
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() => setGroupsOpen(false)}
                    disabled={busy}
                  >
                    返回
                  </button>
                </div>
                {groups.length ? (
                  <>
                    <ul className="lang-group-list">
                      {groups.map((group) => (
                        <li key={group.number}>
                          <button
                            type="button"
                            className="lang-group-item"
                            onClick={() => void loadQueue('review', true, group)}
                            disabled={busy}
                          >
                            <span className="lang-group-name">{group.label}</span>
                            <span className="lang-group-meta">
                              {group.total} 词 · 已学 {group.learned}/{group.total}
                              {group.due ? ` · 到期 ${group.due}` : ''}
                            </span>
                            <span className="lang-group-cta">
                              {group.learned < group.total ? '继续这组' : '复习'}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => void loadQueue('review', true)}
                      disabled={busy}
                    >
                      随机复习全部往期
                    </button>
                  </>
                ) : (
                  <p className="notes-empty">还没有背过的词组；先学一组新词。</p>
                )}
              </div>
            ) : !configured ? (
              <div className="lang-setup">
                <h3>先设一下</h3>
                <p className="muted">
                  选一个词表，定每天的新词和复习上限；之后都能在右边改。英语/日语各自记进度，完整词表可以导入。
                </p>
                <div className="lang-setup-row">
                  <label className="field">
                    <span>词表</span>
                    <select
                      value={form?.deck ?? 'cet4'}
                      onChange={(event) => {
                        if (!form) return;
                        setForm({ ...form, deck: event.target.value as LanguageDeckId });
                      }}
                    >
                      {(snapshot?.decks ?? []).filter((deck) => !deck.hidden).map((deck) => (
                        <option key={deck.id} value={deck.id}>
                          {deck.language === 'ja' ? '日语 · ' : ''}
                          {deck.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>每日新词</span>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={form?.dailyNew ?? 8}
                      onChange={(event) =>
                        form && setForm({ ...form, dailyNew: Number(event.target.value) })
                      }
                    />
                  </label>
                  <label className="field">
                    <span>每日复习</span>
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={form?.dailyReview ?? 30}
                      onChange={(event) =>
                        form && setForm({ ...form, dailyReview: Number(event.target.value) })
                      }
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="primary"
                  onClick={() => void saveSettings(true)}
                  disabled={busy}
                >
                  {busy ? '保存中…' : '保存并开始'}
                </button>
              </div>
            ) : current && front ? (
              <div className="lang-card">
                <div className="lang-card-top">
                  <div className="lang-card-meta">
                    <span className={`lang-badge is-${current.state}`}>
                      {activeGroup
                        ? `${activeGroup.label} · ${STATE_LABEL[current.state]}`
                        : current.groupNo
                          ? `${groupLabel(current.groupNo)} · ${STATE_LABEL[current.state]}`
                          : STATE_LABEL[current.state]}
                    </span>
                    {showCardDeckTag && currentCardDeck ? (
                      <span className="lang-deck-tag" title="这张卡来自这个词表">
                        {currentCardDeck.name}
                      </span>
                    ) : null}
                  </div>
                  <span className="muted">
                    第 {index + 1} / {queue.length} 个
                  </span>
                </div>
                {currentIsJapanese ? (
                  // biome-ignore lint/a11y/useSemanticElements: 三段式切换用 role=group 包按钮，不改成 fieldset 以保留横向样式
                  <div className="lang-script-toggle" role="group" aria-label="日语显示方式">
                    {(
                      [
                        ['kanji', '汉字'],
                        ['kana', '假名'],
                        ['romaji', '罗马音'],
                      ] as Array<[LanguageJaDisplay, string]>
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={form?.jaDisplay === value ? 'active' : ''}
                        onClick={() => void changeJaDisplay(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : null}
                {currentIsPhrase ? (
                  <>
                    <div className="lang-phrase-tag">{current.tags[1] ?? 'Academic phrase'}</div>
                    <div className="lang-prompt">{current.meaning}</div>
                  </>
                ) : (
                  <>
                    <div className="lang-word-line">
                      <div className={`lang-lemma${currentIsJapanese ? ' is-ja' : ''}`}>
                        {front.main}
                      </div>
                      <button
                        type="button"
                        className="lang-speak"
                        aria-label="朗读"
                        title="朗读"
                        onClick={() =>
                          speak(
                            current.language === 'ja' ? current.kana || current.lemma : current.lemma,
                            current.language,
                          )
                        }
                      >
                        🔊
                      </button>
                    </div>
                    {currentIsJapanese
                      ? front.sub
                        ? <div className="lang-phonetic">{front.sub}</div>
                        : null
                      : snapshot?.settings.showPhonetic && current.phonetic
                        ? <div className="lang-phonetic">{current.phonetic}</div>
                        : null}
                  </>
                )}
                {revealed ? (
                  <>
                    {currentIsPhrase ? (
                      <>
                        <div className="lang-phrase-line">
                          <div className="lang-phrase">{current.lemma}</div>
                          <button
                            type="button"
                            className="lang-speak"
                            aria-label="朗读"
                            title="朗读"
                            onClick={() => speak(current.lemma, 'en')}
                          >
                            🔊
                          </button>
                        </div>
                        {current.example ? (
                          <p className="lang-example">
                            <FuriganaText text={current.example} />
                          </p>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <div className="lang-meaning">{current.meaning}</div>
                        {currentIsJapanese &&
                        (current.lemma !== current.kana || current.romaji) ? (
                          <p className="lang-forms">
                            汉字：{current.lemma || '—'} · 假名：{current.kana || '—'} · 罗马音：
                            {current.romaji || '—'}
                          </p>
                        ) : null}
                        {current.example ? (
                          <p className="lang-example">
                            <FuriganaText text={current.example} />
                          </p>
                        ) : null}
                      </>
                    )}
                    <div className={`lang-rating${learningMode ? ' is-learning' : ''}`}>
                      {learningMode ? (
                        ([1, 3] as const).map((rating) => (
                          <button
                            key={rating}
                            type="button"
                            className={`lang-rating-btn is-${rating}`}
                            onClick={() => void rate(rating)}
                            disabled={busy}
                          >
                            {LEARNING_LABEL[rating]}
                            <small>{rating === 1 ? '10 分钟后' : '1 天后复习'}</small>
                          </button>
                        ))
                      ) : (
                        ([1, 2, 3] as LanguageRating[]).map((rating) => (
                          <button
                            key={rating}
                            type="button"
                            className={`lang-rating-btn is-${rating}`}
                            onClick={() => void rate(rating)}
                            disabled={busy}
                          >
                            {RATING_LABEL[rating]}
                            <small>
                              {rating === 1 ? '10 分钟后' : rating === 2 ? '短一点' : '长一点'}
                            </small>
                          </button>
                        ))
                      )}
                    </div>
                  </>
                ) : (
                  <button type="button" className="primary" onClick={() => setRevealed(true)}>
                    显示答案
                  </button>
                )}
              </div>
            ) : (
              <div className="lang-done">
                <h3>
                  {activeGroup
                    ? `${activeGroup.label}复习完成`
                    : queueMode === 'weak'
                      ? '卡点过了一轮'
                      : queueMode === 'review'
                        ? '这一轮复习完成'
                        : queueMode === 'extra'
                          ? '这一组加练完成'
                          : '今天的这一组完成了'}
                </h3>
                <p className="muted">
                  {activeGroup
                    ? `这一组 ${activeGroup.total} 个词过了一轮；复习也按 FSRS 排了下一次。`
                    : queueMode === 'weak'
                      ? '卡点词过了一轮；这些词仍按 FSRS 排下一次，之后还会再出现。'
                      : queueMode === 'review'
                        ? '往期词过了一轮；这些复习也按 FSRS 排了下一次。'
                        : `今天已学 ${stats?.todayNew ?? 0} 个新词（每日上限 ${
                            snapshot?.settings.dailyNew ?? 0
                          }），还剩 ${stats?.newCount ?? 0} 个新词。再来一组会超过每日上限。`}
                </p>
                {nextLearningAt ? (
                  <p className="muted">
                    还有 {learningCount} 张学习卡，最早{' '}
                    {new Date(nextLearningAt).toLocaleTimeString('zh-CN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    到期
                    {learningReady
                      ? '，现在可以刷新。'
                      : `（约 ${Math.max(1, Math.ceil(learningWaitSec / 60))} 分钟后）。`}
                  </p>
                ) : null}
                <div className="lang-done-actions">
                  {nextLearningAt ? (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => void loadQueue('learning', true)}
                      disabled={!learningReady || busy}
                    >
                      {learningReady ? '刷新学习卡' : '学习卡还没到期'}
                    </button>
                  ) : null}
                  {activeGroup ? (
                    <>
                      <button
                        type="button"
                        className="primary"
                        onClick={() => void loadQueue('review', true, activeGroup)}
                        disabled={busy}
                      >
                        再复习这组
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void openGroups()}
                        disabled={busy}
                      >
                        复习往期
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void loadQueue('due', true)}
                        disabled={busy}
                      >
                        背新词
                      </button>
                    </>
                  ) : queueMode === 'weak' ? (
                    <>
                      <button
                        type="button"
                        className="primary"
                        onClick={() => void loadQueue('weak', true)}
                        disabled={busy}
                      >
                        再练一轮卡点
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void openGroups()}
                        disabled={busy}
                      >
                        复习往期
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void loadQueue('due', true)}
                        disabled={busy}
                      >
                        背新词
                      </button>
                    </>
                  ) : queueMode === 'review' ? (
                    <>
                      <button
                        type="button"
                        className="primary"
                        onClick={() => void loadQueue('review', true)}
                        disabled={busy}
                      >
                        再来一组复习
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void openGroups()}
                        disabled={busy}
                      >
                        复习往期
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="primary"
                        onClick={() => void loadQueue('extra', true)}
                        disabled={busy}
                      >
                        再来一组新词
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void openGroups()}
                        disabled={busy}
                      >
                        复习往期
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {error || loadError ? <p className="notes-error">{error || loadError}</p> : null}
      </section>

      <aside
        className={`lang-side${cbtMode || roomTab !== 'practice' ? ' is-hidden' : ''}${course ? ' is-course' : ''}`}
        aria-label="词库与设置"
      >
        <div className="lang-side-block">
          <h3>设置</h3>
          <label className="field">
            <span>词表</span>
            <select
              value={course ? `hainan-${course}` : (form?.deck ?? 'cet4')}
              disabled={busy}
              onChange={(event) => selectModule(event.target.value)}
            >
              <optgroup label="海南课程">
                <option value="hainan-eap">EAP 课程（海南）</option>
                <option value="hainan-acw">ACW 课程（海南）</option>
              </optgroup>
              <optgroup label="英语词表">
                {englishDecks.map((deck) => (
                  <option key={deck.id} value={deck.id}>
                    {deck.name}（{deck.count}）
                  </option>
                ))}
              </optgroup>
              {japaneseDecks.length > 0 ? (
                <optgroup label="日语词表">
                  {japaneseDecks.map((deck) => (
                    <option key={deck.id} value={deck.id}>
                      日语 · {deck.name}（{deck.count}）
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          </label>
          <p className="muted lang-hint">
            词表也是大模块选择器：选 EAP/ACW 看海南课程；选回词汇词表恢复背单词。真题/阅读/写作只对雅思词表开放；听力仿真在日常英语。
          </p>
          {course ? (
            <div className="hainan-side-note">
              <b>{course === 'eap' ? 'EAP101/ALC1' : 'ACW1'}</b>
              <p className="muted">
                当前是课程模块；海南每周词汇在本页“词汇”页签里按 FSRS 复习。切回任意词汇词表可恢复普通背单词。
              </p>
            </div>
          ) : null}
          {!course && currentDeck && !currentDeck.builtin ? (
            <div className="lang-deck-manage">
              <span className="muted lang-hint">自定义词表：{currentDeck.count} 词</span>
              <div className="lang-inline">
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => void renameDeck()}
                  disabled={busy}
                >
                  重命名
                </button>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => void deleteDeck()}
                  disabled={busy}
                >
                  删除词表
                </button>
              </div>
            </div>
          ) : null}
          {!course ? (
            <>
          <div className="lang-two">
            <label className="field">
              <span>每日新词</span>
              <input
                type="number"
                min={0}
                max={50}
                value={form?.dailyNew ?? 8}
                onChange={(event) =>
                  form && setForm({ ...form, dailyNew: Number(event.target.value) })
                }
              />
            </label>
            <label className="field">
              <span>每日复习</span>
              <input
                type="number"
                min={0}
                max={200}
                value={form?.dailyReview ?? 30}
                onChange={(event) =>
                  form && setForm({ ...form, dailyReview: Number(event.target.value) })
                }
              />
            </label>
          </div>
          <label className="lang-check">
            <input
              type="checkbox"
              checked={form?.showPhonetic ?? true}
              onChange={(event) =>
                form && setForm({ ...form, showPhonetic: event.target.checked })
              }
            />
            显示音标/读音
          </label>
          <label className="lang-check">
            <input
              type="checkbox"
              checked={form?.balanceNew ?? true}
              onChange={(event) =>
                form && setForm({ ...form, balanceNew: event.target.checked })
              }
            />
            新词按分类/难度均衡
          </label>
          <label className="field">
            <span>英语聊天纠错</span>
            <select
              value={form?.chatCorrection ?? 'off'}
              onChange={(event) =>
                form &&
                setForm({
                  ...form,
                  chatCorrection: event.target.value as LanguageSettings['chatCorrection'],
                })
              }
            >
              <option value="off">关闭</option>
              <option value="recast">只给自然改写</option>
              <option value="summary">每轮小结</option>
              <option value="strict">严格逐条</option>
            </select>
          </label>
          <p className="muted lang-hint">
            纠错只在你用英语聊天时生效，规则会进聊天提示词；不会改写你的消息。
          </p>
          <button
            type="button"
            className="ghost small"
            onClick={() => void saveSettings(configured)}
            disabled={busy}
          >
            保存设置
          </button>
            </>
          ) : null}
        </div>

        <div className="lang-side-block">
          <h3>加一个词</h3>
          <div className="lang-two">
            <label className="field">
              <span>{isJapanese ? '汉字/词形' : '单词'}</span>
              <input value={lemma} onChange={(event) => setLemma(event.target.value)} maxLength={60} />
            </label>
            <label className="field">
              <span>{isJapanese ? '假名' : '音标（可选）'}</span>
              <input
                value={isJapanese ? kana : phonetic}
                onChange={(event) =>
                  isJapanese ? setKana(event.target.value) : setPhonetic(event.target.value)
                }
                maxLength={60}
              />
            </label>
          </div>
          {isJapanese ? (
            <label className="field">
              <span>罗马音（可选）</span>
              <input value={romaji} onChange={(event) => setRomaji(event.target.value)} maxLength={60} />
            </label>
          ) : null}
          <label className="field">
            <span>释义</span>
            <input value={meaning} onChange={(event) => setMeaning(event.target.value)} maxLength={240} />
          </label>
          <label className="field">
            <span>例句（可选）</span>
            <input value={example} onChange={(event) => setExample(event.target.value)} maxLength={240} />
          </label>
          <button type="button" className="ghost small" onClick={() => void addWord()} disabled={busy}>
            加入词库
          </button>
        </div>

        <div className="lang-side-block">
          <h3>新建词表</h3>
          <p className="muted lang-hint">
            给要导入的词单独建一本；建好后在词表下拉里切换过去。日语词表按“单词/释义/假名/罗马音”解析。
          </p>
          <div className="lang-inline">
            <input
              value={newDeckName}
              maxLength={40}
              placeholder="例如：雅思 807"
              onChange={(event) => setNewDeckName(event.target.value)}
            />
            <select
              value={newDeckLanguage}
              onChange={(event) => setNewDeckLanguage(event.target.value as 'en' | 'ja')}
              aria-label="词表语言"
            >
              <option value="en">英语</option>
              <option value="ja">日语</option>
            </select>
            <button type="button" className="ghost small" onClick={() => void createDeck()} disabled={busy}>
              新建
            </button>
          </div>
        </div>

        <div className="lang-side-block">
          <h3>导入词表</h3>
          <p className="muted lang-hint">
            支持粘贴、CSV/TXT 和 .xlsx：英语列“单词, 释义, 音标, 例句”，日语列“单词, 释义, 假名, 罗马音, 例句”。预览后可勾选要导入的行。
          </p>
          <label className="field">
            <span>导入到</span>
            <select
              value={importDeck || form?.deck || snapshot?.settings.deck || 'cet4'}
              disabled={busy}
              onChange={(event) => {
                setImportDeck(event.target.value);
                setImportPreview(null);
                setSelectedLines(new Set());
              }}
            >
              {(snapshot?.decks ?? []).filter((deck) => !deck.hidden).map((deck) => (
                <option key={deck.id} value={deck.id}>
                  {deck.language === 'ja' ? '日语 · ' : ''}
                  {deck.name}（{deck.count}）
                </option>
              ))}
            </select>
          </label>
          <div className="lang-inline">
            <input
              type="file"
              accept=".csv,.txt,.tsv,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => void loadImportFile(event.target.files?.[0])}
            />
            <button
              type="button"
              className="ghost small"
              onClick={() => void previewImport()}
              disabled={busy || (!importText.trim() && !importFile)}
            >
              预览
            </button>
          </div>
          {importFile ? (
            <p className="muted lang-hint">已选择 {importFile.name}；预览会读取第一个工作表。</p>
          ) : null}
          <textarea
            className="lang-import"
            rows={4}
            value={importText}
            placeholder={'abandon, 放弃；抛弃, /əˈbændən/\ntakeout, 外卖'}
            onChange={(event) => {
              setImportText(event.target.value);
              setImportFile(null);
              setImportPreview(null);
              setSelectedLines(new Set());
            }}
          />
          {importPreview ? (
            <div className="lang-preview">
              <p className="muted">
                共 {importPreview.summary.total} 行：可导入 {importPreview.summary.ok}，重复{' '}
                {importPreview.summary.duplicate}，无效 {importPreview.summary.invalid}；已选{' '}
                {selectedCount} 行（目标：{importPreview.deckName}）
              </p>
              {importPreview.summary.ok ? (
                <div className="lang-preview-tools">
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() =>
                      setSelectedLines(
                        new Set(
                          importPreview.rows
                            .filter((row) => row.status === 'ok')
                            .map((row) => row.line),
                        ),
                      )
                    }
                  >
                    全选可导入
                  </button>
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() => setSelectedLines(new Set())}
                  >
                    清空
                  </button>
                </div>
              ) : null}
              <ul className="lang-preview-list">
                {importPreview.rows.slice(0, 200).map((row) => (
                  <li key={row.line} className={`is-${row.status}`}>
                    <input
                      type="checkbox"
                      checked={row.status === 'ok' && selectedLines.has(row.line)}
                      disabled={row.status !== 'ok'}
                      onChange={() => toggleLine(row)}
                      aria-label={`选择第 ${row.line} 行`}
                    />
                    <span className="lang-preview-word">{row.lemma || '—'}</span>
                    <span className="lang-preview-meaning">
                      {row.meaning || '—'}
                      {row.kana ? `（${row.kana}${row.romaji ? ` / ${row.romaji}` : ''}）` : ''}
                    </span>
                    <span className="lang-preview-status">
                      {row.status === 'ok' ? '可导入' : row.reason ?? row.status}
                    </span>
                  </li>
                ))}
              </ul>
              {importPreview.rows.length > 200 ? (
                <p className="muted lang-hint">预览只显示前 200 行，导入会处理全部勾选行。</p>
              ) : null}
              <button
                type="button"
                className="primary"
                onClick={() => void confirmImport()}
                disabled={busy || !selectedCount}
              >
                确认导入 {selectedCount} 条
              </button>
            </div>
          ) : null}
        </div>

        <div className="lang-side-block lang-cards-block">
          <h3>
            词库（{themeFilter ? `${filteredCards.length}/${cards.length}` : cards.length}）
          </h3>
          <input
            className="lang-search"
            value={query}
            placeholder="搜单词、假名或释义"
            onChange={(event) => setQuery(event.target.value)}
          />
          {isJapanese ? (
            <fieldset className="lang-theme-filter">
              <legend className="lang-theme-legend">按主题筛选日语词库</legend>
              <button
                type="button"
                className={themeFilter === '' ? 'active' : ''}
                aria-pressed={themeFilter === ''}
                onClick={() => setThemeFilter('')}
              >
                全部<span>{cards.length}</span>
              </button>
              {JA_THEME_TAGS.map((theme) => {
                const count = themeCounts.get(theme) ?? 0;
                return (
                  <button
                    key={theme}
                    type="button"
                    className={themeFilter === theme ? 'active' : ''}
                    aria-pressed={themeFilter === theme}
                    disabled={!count}
                    onClick={() => setThemeFilter(theme)}
                  >
                    {theme}
                    <span>{count}</span>
                  </button>
                );
              })}
            </fieldset>
          ) : null}
          {filteredCards.length > shownCards.length ? (
            <p className="muted lang-hint">只显示前 {shownCards.length} 个，用搜索缩小范围。</p>
          ) : null}
          <ul className="lang-card-list">
            {shownCards.length ? (
              shownCards.map((card) => {
                const theme = card.tags.find((tag) => JA_THEME_TAGS.includes(tag as JaThemeTag));
                return (
                  <li key={card.id}>
                    <div className="lang-card-row">
                      <div>
                        <b>{card.lemma}</b>
                        <small>
                          {theme ? <span className="lang-theme-tag">{theme}</span> : null}
                          {card.language === 'ja' && card.kana ? `${card.kana} · ` : ''}
                          {card.meaning}
                        </small>
                      </div>
                      <div className="lang-card-meta">
                        <span>{STATE_LABEL[card.state]}</span>
                        <span>{dueLabel(card)}</span>
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => void removeCard(card)}
                          disabled={busy}
                        >
                          删除
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })
            ) : (
              <li className="muted lang-empty">
                {themeFilter
                  ? `「${themeFilter}」主题下没有匹配的词；换个主题或点“全部”。`
                  : query.trim()
                    ? '没有匹配的词，换个关键词试试。'
                    : '还没有词；先选词表，或在上面加一个。'}
              </li>
            )}
          </ul>
        </div>
      </aside>
    </div>
  );
}
