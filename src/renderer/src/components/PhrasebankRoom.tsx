import { useEffect, useMemo, useRef, useState } from 'react';
import type { PhrasebankPhrase } from '@shared/types';

type PhraseMode = 'board' | 'drill' | 'outline';
type Filter = { kind: 'all' | 'favorites' | 'section' | 'fn'; value?: string };

interface DrillQuestion {
  phrase: PhrasebankPhrase;
  options: PhrasebankPhrase[];
}

interface OutlineStep {
  key: string;
  title: string;
  hint: string;
  sections: string[];
  fns: string[];
}

interface OutlineState {
  topic: string;
  texts: Record<string, string>;
  phraseIds: Record<string, string>;
}

const SECTIONS = [
  'Introducing work',
  'Referring to sources',
  'Describing methods',
  'Reporting results',
  'Discussing findings',
  'Writing conclusions',
];

const FUNCTIONS = [
  'Being cautious',
  'Being critical',
  'Classifying and listing',
  'Defining terms',
  'Comparing and contrasting',
  'Explaining causality',
  'Giving examples',
  'Signalling transition',
];

const OUTLINE_STEPS: OutlineStep[] = [
  {
    key: 'background',
    title: '背景',
    hint: '建立语境，说明主题为什么重要。',
    sections: ['Introducing work'],
    fns: ['importance', 'debate'],
  },
  {
    key: 'gap',
    title: '研究空白',
    hint: '指出已有研究还没解决的问题。',
    sections: ['Referring to sources'],
    fns: ['gap'],
  },
  {
    key: 'aim',
    title: '研究目的',
    hint: '说明本文要做什么、核心论点是什么。',
    sections: ['Introducing work'],
    fns: ['aim', 'purpose', 'argument'],
  },
  {
    key: 'method',
    title: '方法',
    hint: '交代数据、样本、研究设计和分析方法。',
    sections: ['Describing methods'],
    fns: ['data collection', 'sample', 'design', 'analysis'],
  },
  {
    key: 'result',
    title: '结果',
    hint: '报告主要发现，必要时引用图表。',
    sections: ['Reporting results'],
    fns: ['findings', 'figure', 'difference'],
  },
  {
    key: 'discussion',
    title: '讨论',
    hint: '解释结果，并和已有研究对话。',
    sections: ['Discussing findings'],
    fns: ['explanation', 'agreement'],
  },
  {
    key: 'limitation',
    title: '局限',
    hint: '承认不足，但说明研究仍有价值。',
    sections: ['Discussing findings', 'Being critical'],
    fns: ['limitations', 'critique'],
  },
  {
    key: 'conclusion',
    title: '结论',
    hint: '总结发现，说明意义和后续方向。',
    sections: ['Writing conclusions'],
    fns: ['summary', 'implications', 'future work'],
  },
];

const FAVORITES_KEY = 'persona.phrasebankFavorites';
const WRONG_KEY = 'persona.phrasebankWrong';
const DRAFT_KEY = 'persona.phrasebankDraft';
const RECENT_KEY = 'persona.phrasebankRecent';
const OUTLINE_KEY = 'persona.phrasebankOutline';

function readStringArray(key: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function localDateKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [copy[index], copy[target]] = [copy[target], copy[index]];
  }
  return copy;
}

function pickDistractors(
  phrases: PhrasebankPhrase[],
  correct: PhrasebankPhrase,
  random: () => number,
): PhrasebankPhrase[] {
  const base = phrases.filter(
    (phrase) => phrase.id !== correct.id && phrase.pattern !== correct.pattern,
  );
  const different = base.filter(
    (phrase) => phrase.section !== correct.section && phrase.fn !== correct.fn,
  );
  const differentSection = base.filter(
    (phrase) => phrase.section !== correct.section && !different.includes(phrase),
  );
  const rest = base.filter(
    (phrase) => !different.includes(phrase) && !differentSection.includes(phrase),
  );
  return [...shuffle(different, random), ...shuffle(differentSection, random), ...shuffle(rest, random)].slice(
    0,
    2,
  );
}

function buildDrill(
  phrases: PhrasebankPhrase[],
  seedKey: string,
  count = 4,
  selected: PhrasebankPhrase[] = phrases,
): DrillQuestion[] {
  if (phrases.length < 3 || selected.length === 0) return [];
  const random = mulberry32(hashString(seedKey));
  const pool = shuffle(selected, random);
  const chosen: PhrasebankPhrase[] = [];
  for (const phrase of pool) {
    if (chosen.length >= count) break;
    chosen.push(phrase);
  }
  return chosen.map((phrase) => {
    const others = pickDistractors(phrases, phrase, random);
    return { phrase, options: shuffle([phrase, ...others], random) };
  });
}

function readOutline(): OutlineState {
  try {
    const parsed = JSON.parse(localStorage.getItem(OUTLINE_KEY) ?? '{}') as Partial<OutlineState>;
    return {
      topic: typeof parsed.topic === 'string' ? parsed.topic : '',
      texts: parsed.texts && typeof parsed.texts === 'object' ? parsed.texts : {},
      phraseIds:
        parsed.phraseIds && typeof parsed.phraseIds === 'object' ? parsed.phraseIds : {},
    };
  } catch {
    return { topic: '', texts: {}, phraseIds: {} };
  }
}

function uniqueCandidates(
  phrases: PhrasebankPhrase[],
  step: OutlineStep,
  count = 3,
): PhrasebankPhrase[] {
  const primary = phrases.filter(
    (phrase) =>
      step.sections.includes(phrase.section) &&
      (step.fns.length === 0 || step.fns.includes(phrase.fn)),
  );
  const secondary = phrases.filter(
    (phrase) => step.sections.includes(phrase.section) && !primary.includes(phrase),
  );
  const rest = phrases.filter(
    (phrase) => !primary.includes(phrase) && !secondary.includes(phrase),
  );
  return [...primary, ...secondary, ...rest].slice(0, count);
}

function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export function PhrasebankRoom({
  onNotice,
  currentDeckId,
  moduleOptions,
  onModuleChange,
}: {
  onNotice: (text: string) => void;
  currentDeckId: string;
  moduleOptions: Array<{ value: string; label: string }>;
  onModuleChange: (value: string) => void;
}) {
  const [phrases, setPhrases] = useState<PhrasebankPhrase[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [mode, setMode] = useState<PhraseMode>('board');

  const [filter, setFilter] = useState<Filter>({ kind: 'all' });
  const [query, setQuery] = useState('');
  const [favorites, setFavorites] = useState<Set<string>>(
    () => new Set(readStringArray(FAVORITES_KEY)),
  );
  const [draft, setDraft] = useState(() => localStorage.getItem(DRAFT_KEY) ?? '');
  const [recent, setRecent] = useState<string[]>(() => readStringArray(RECENT_KEY));
  const [editorOpen, setEditorOpen] = useState(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  const [wrongIds, setWrongIds] = useState<Set<string>>(
    () => new Set(readStringArray(WRONG_KEY)),
  );
  const [drillMode, setDrillMode] = useState<'today' | 'wrong'>('today');
  const [drillAnswers, setDrillAnswers] = useState<Record<string, string>>({});
  const [drillIndex, setDrillIndex] = useState(0);

  const [outline, setOutline] = useState<OutlineState>(readOutline);
  const [outlineStep, setOutlineStep] = useState(0);
  const [outlinePreview, setOutlinePreview] = useState(false);

  useEffect(() => {
    let cancelled = false;
    window.lab
      .getPhrasebank()
      .then((response) => {
        if (cancelled) return;
        setPhrases(response.phrases);
        setLoadError('');
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setLoadError(reason instanceof Error ? reason.message : '句式库加载失败。');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]));
  }, [favorites]);

  useEffect(() => {
    localStorage.setItem(WRONG_KEY, JSON.stringify([...wrongIds]));
  }, [wrongIds]);

  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, draft);
  }, [draft]);

  useEffect(() => {
    localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
  }, [recent]);

  useEffect(() => {
    localStorage.setItem(OUTLINE_KEY, JSON.stringify(outline));
  }, [outline]);

  useEffect(() => {
    if (!editorOpen) return;
    editorRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [editorOpen]);

  const todayQuestions = useMemo(
    () => buildDrill(phrases, `phrasebank-${localDateKey()}`),
    [phrases],
  );
  const wrongQuestions = useMemo(
    () =>
      buildDrill(
        phrases,
        `wrong-${[...wrongIds].sort().join('|')}`,
        4,
        phrases.filter((phrase) => wrongIds.has(phrase.id)),
      ),
    [phrases, wrongIds],
  );
  const questions = drillMode === 'wrong' ? wrongQuestions : todayQuestions;
  const question = questions[drillIndex] ?? null;
  const answered = question ? drillAnswers[question.phrase.id] : undefined;
  const score = Object.entries(drillAnswers).filter(([id, choice]) => id === choice).length;
  const drillDone = questions.length > 0 && drillIndex >= questions.length;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return phrases.filter((phrase) => {
      if (filter.kind === 'favorites' && !favorites.has(phrase.id)) return false;
      if (filter.kind === 'section' && phrase.section !== filter.value) return false;
      if (filter.kind === 'fn' && phrase.fn !== filter.value) return false;
      if (!needle) return true;
      return [phrase.cue, phrase.pattern, phrase.example, phrase.section, phrase.fn]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [favorites, filter, phrases, query]);

  const filterValue =
    filter.kind === 'all'
      ? 'all'
      : filter.kind === 'favorites'
        ? 'favorites'
        : `${filter.kind}:${filter.value ?? ''}`;

  function changeFilter(value: string): void {
    if (value === 'all') {
      setFilter({ kind: 'all' });
      return;
    }
    if (value === 'favorites') {
      setFilter({ kind: 'favorites' });
      return;
    }
    const [kind, ...rest] = value.split(':');
    setFilter({ kind: kind === 'fn' ? 'fn' : 'section', value: rest.join(':') });
  }

  const currentStep = OUTLINE_STEPS[outlineStep] ?? OUTLINE_STEPS[0];
  const stepCandidates = useMemo(
    () => uniqueCandidates(phrases, currentStep),
    [currentStep, phrases],
  );
  const outlineText = useMemo(() => {
    const blocks = OUTLINE_STEPS.map((step, index) => {
      const text = outline.texts[step.key]?.trim() || '[待补]';
      return `${index + 1}. ${step.title}\n${text}`;
    });
    return [`Topic: ${outline.topic.trim() || '[未填写]'}`, ...blocks].join('\n\n');
  }, [outline]);

  function insertPhrase(phrase: PhrasebankPhrase): void {
    const textarea = editorRef.current;
    if (!editorOpen || !textarea) {
      const separator = draft && !/\s$/.test(draft) ? ' ' : '';
      setDraft(`${draft}${separator}${phrase.pattern}`);
      setEditorOpen(true);
      setRecent((previous) => [phrase.id, ...previous.filter((id) => id !== phrase.id)].slice(0, 5));
      return;
    }
    const start = textarea.selectionStart ?? draft.length;
    const end = textarea.selectionEnd ?? start;
    const separator = start > 0 && !/\s$/.test(draft.slice(0, start)) ? ' ' : '';
    const inserted = `${separator}${phrase.pattern}`;
    const next = `${draft.slice(0, start)}${inserted}${draft.slice(end)}`;
    setDraft(next);
    setRecent((previous) => [phrase.id, ...previous.filter((id) => id !== phrase.id)].slice(0, 5));
    requestAnimationFrame(() => {
      textarea.focus();
      const position = start + inserted.length;
      textarea.setSelectionRange(position, position);
    });
  }

  async function copyText(text: string, label: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      onNotice(`已复制${label}。`);
    } catch {
      onNotice('复制失败，请手动选中文本复制。');
    }
  }

  function toggleFavorite(id: string): void {
    setFavorites((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function chooseDrillOption(option: PhrasebankPhrase): void {
    if (!question || answered) return;
    setDrillAnswers((previous) => ({ ...previous, [question.phrase.id]: option.id }));
    if (option.id !== question.phrase.id) {
      setWrongIds((previous) => new Set(previous).add(question.phrase.id));
    }
  }

  function resetDrill(nextMode: 'today' | 'wrong' = drillMode): void {
    setDrillMode(nextMode);
    setDrillAnswers({});
    setDrillIndex(0);
  }

  function useOutlinePhrase(phrase: PhrasebankPhrase): void {
    setOutline((previous) => ({
      ...previous,
      texts: { ...previous.texts, [currentStep.key]: phrase.pattern },
      phraseIds: { ...previous.phraseIds, [currentStep.key]: phrase.id },
    }));
  }

  function updateOutlineText(value: string): void {
    setOutline((previous) => ({
      ...previous,
      texts: { ...previous.texts, [currentStep.key]: value },
    }));
  }

  function resetOutline(): void {
    setOutline({ topic: '', texts: {}, phraseIds: {} });
    setOutlineStep(0);
    setOutlinePreview(false);
  }

  if (loading) {
    return <div className="phrasebank-loading">正在加载学术句式…</div>;
  }
  if (loadError) {
    return (
      <div className="phrasebank-loading">
        <p>{loadError}</p>
        <button type="button" className="ghost small" onClick={() => window.location.reload()}>
          重新加载
        </button>
      </div>
    );
  }

  return (
    <div className="phrasebank-room">
      <div className="phrasebank-subtabs">
        {(
          [
            ['board', '面板'],
            ['drill', '每日 4 题'],
            ['outline', '写作路线图'],
          ] as Array<[PhraseMode, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`ghost small${mode === key ? ' is-active' : ''}`}
            onClick={() => setMode(key)}
          >
            {label}
          </button>
        ))}
        <span className="phrasebank-total">{phrases.length} 条 · 14 类</span>
        <select
          className="phrasebank-deck-select"
          value={currentDeckId}
          onChange={(event) => onModuleChange(event.target.value)}
          aria-label="切换词表"
        >
          {moduleOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {mode === 'board' ? (
        <div className="phrasebank-board">
          <div className="phrasebank-toolbar">
            <div className="phrasebank-search">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜中文意图 / 英文句式 / 例句"
                aria-label="搜索句式"
              />
              <span>{filtered.length} 条</span>
            </div>
            <select
              className="phrasebank-filter"
              value={filterValue}
              onChange={(event) => changeFilter(event.target.value)}
              aria-label="筛选句式"
            >
              <option value="all">全部（{phrases.length}）</option>
              <option value="favorites">收藏（{favorites.size}）</option>
              <optgroup label="论文部分">
                {SECTIONS.map((section) => (
                  <option key={section} value={`section:${section}`}>
                    {section}
                  </option>
                ))}
              </optgroup>
              <optgroup label="写作功能">
                {FUNCTIONS.map((fn) => (
                  <option key={fn} value={`fn:${fn}`}>
                    {fn}
                  </option>
                ))}
              </optgroup>
            </select>
            <button
              type="button"
              className="ghost small phrasebank-editor-toggle"
              onClick={() => setEditorOpen((previous) => !previous)}
            >
              {editorOpen ? '收起写作台' : `写作台 · ${wordCount(draft)} words`}
            </button>
          </div>

          {editorOpen ? (
            <section className="phrasebank-editor">
              <div className="phrasebank-editor-head">
                <b>写作台</b>
                <span>{wordCount(draft)} words</span>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => setEditorOpen(false)}
                >
                  收起
                </button>
              </div>
              <textarea
                ref={editorRef}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="点列表里的「插入」把句式放进这里，再改成你自己的内容…"
                rows={7}
              />
              <div className="phrasebank-editor-actions">
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => void copyText(draft, '段落')}
                  disabled={!draft.trim()}
                >
                  复制段落
                </button>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => setDraft('')}
                  disabled={!draft}
                >
                  清空
                </button>
              </div>
              <div className="phrasebank-recent">
                <span className="muted">最近插入</span>
                {recent.length === 0 ? (
                  <span className="muted">还没有</span>
                ) : (
                  recent.map((id) => {
                    const phrase = phrases.find((item) => item.id === id);
                    return phrase ? (
                      <button
                        key={id}
                        type="button"
                        className="ghost small"
                        onClick={() => insertPhrase(phrase)}
                      >
                        {phrase.fn || phrase.section}
                      </button>
                    ) : null;
                  })
                )}
              </div>
            </section>
          ) : null}

          <div className="phrasebank-items">
            {filtered.map((phrase) => (
              <article className="phrasebank-item" key={phrase.id}>
                <div className="phrasebank-item-main">
                  <div className="phrasebank-item-head">
                    <span className="phrasebank-cue">{phrase.cue}</span>
                    <button
                      type="button"
                      className={`phrasebank-star${favorites.has(phrase.id) ? ' is-on' : ''}`}
                      aria-label={favorites.has(phrase.id) ? '取消收藏' : '收藏'}
                      title={favorites.has(phrase.id) ? '取消收藏' : '收藏'}
                      onClick={() => toggleFavorite(phrase.id)}
                    >
                      ★
                    </button>
                  </div>
                  <p className="phrasebank-pattern">{phrase.pattern}</p>
                  <p className="phrasebank-example">{phrase.example}</p>
                  <div className="phrasebank-item-meta">
                    {phrase.section} · {phrase.fn}
                  </div>
                </div>
                <div className="phrasebank-item-actions">
                  <button
                    type="button"
                    className="primary small"
                    onClick={() => insertPhrase(phrase)}
                  >
                    插入
                  </button>
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() => void copyText(phrase.pattern, '句式')}
                  >
                    复制
                  </button>
                </div>
              </article>
            ))}
            {filtered.length === 0 ? (
              <p className="muted phrasebank-empty">没有匹配的句式，换个关键词或分类。</p>
            ) : null}
          </div>
        </div>
      ) : null}

      {mode === 'drill' ? (
        <div className="phrasebank-drill">
          <div className="phrasebank-drill-head">
            <div>
              <h3>{drillMode === 'wrong' ? '错题重练' : '每日 4 题'}</h3>
              <p className="muted">看中文写作情境，选最合适的英文句式。</p>
            </div>
            <span className="phrasebank-drill-score">
              {drillDone ? '已完成' : `${Math.min(drillIndex + 1, questions.length)}/${questions.length}`} · 答对 {score}
            </span>
          </div>

          {drillDone ? (
            <div className="phrasebank-drill-done">
              <h3>{score === questions.length ? '全对。' : `答对 ${score}/${questions.length}。`}</h3>
              <p className="muted">
                {wrongIds.size > 0
                  ? `错题本里有 ${wrongIds.size} 条，过几天再练一遍。`
                  : '今天没有错题，明天再来 4 题。'}
              </p>
              <div className="phrasebank-drill-actions">
                <button type="button" className="primary small" onClick={() => resetDrill('today')}>
                  再做一遍
                </button>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => resetDrill('wrong')}
                  disabled={wrongIds.size === 0}
                >
                  重练错题（{wrongIds.size}）
                </button>
              </div>
            </div>
          ) : question ? (
            <>
              <div className="phrasebank-drill-cue">{question.phrase.cue}</div>
              <div className="phrasebank-drill-options">
                {question.options.map((option, optionIndex) => {
                  const chosen = answered === option.id;
                  const correct = answered && option.id === question.phrase.id;
                  const wrong = answered && chosen && option.id !== question.phrase.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      className={`phrasebank-drill-option${correct ? ' is-correct' : ''}${wrong ? ' is-wrong' : ''}`}
                      onClick={() => chooseDrillOption(option)}
                      disabled={Boolean(answered)}
                    >
                      <span>{String.fromCharCode(65 + optionIndex)}</span>
                      <b>{option.pattern}</b>
                    </button>
                  );
                })}
              </div>
              {answered ? (
                <div
                  className={`phrasebank-feedback${
                    answered === question.phrase.id ? ' is-ok' : ' is-bad'
                  }`}
                >
                  <b>{answered === question.phrase.id ? '答对了' : '再看一眼'}</b>
                  <p className="phrasebank-pattern">{question.phrase.pattern}</p>
                  <p className="muted">{question.phrase.example}</p>
                  <button
                    type="button"
                    className="primary small"
                    onClick={() => setDrillIndex((previous) => previous + 1)}
                  >
                    {drillIndex + 1 >= questions.length ? '看结果' : '下一题'}
                  </button>
                </div>
              ) : (
                <p className="muted phrasebank-drill-hint">选一个，看看它的用法。</p>
              )}
            </>
          ) : (
            <p className="muted">
              {drillMode === 'wrong'
                ? '错题本是空的，先做今天的 4 题。'
                : '还没有足够的句式，先回到面板看看。'}
            </p>
          )}

          <div className="phrasebank-drill-footer">
            <button type="button" className="ghost small" onClick={() => resetDrill('today')}>
              今日 4 题
            </button>
            <button
              type="button"
              className="ghost small"
              onClick={() => resetDrill('wrong')}
              disabled={wrongIds.size === 0}
            >
              错题本（{wrongIds.size}）
            </button>
          </div>
        </div>
      ) : null}

      {mode === 'outline' ? (
        <div className="phrasebank-outline">
          <div className="phrasebank-outline-head">
            <div>
              <h3>写作路线图</h3>
              <p className="muted">按论文结构一步步选句式，最后生成可复制的提纲。</p>
            </div>
            <button
              type="button"
              className="primary small"
              onClick={() => setOutlinePreview(true)}
            >
              生成提纲
            </button>
          </div>

          <div className="phrasebank-outline-body">
            <aside className="phrasebank-outline-steps">
              {OUTLINE_STEPS.map((step, index) => (
                <button
                  key={step.key}
                  type="button"
                  className={index === outlineStep ? 'is-active' : ''}
                  onClick={() => setOutlineStep(index)}
                >
                  <span>{outline.texts[step.key]?.trim() ? '✓' : index + 1}</span>
                  {step.title}
                </button>
              ))}
            </aside>

            <section className="phrasebank-outline-main">
              <div className="phrasebank-outline-title">
                <span>第 {outlineStep + 1} 步</span>
                <h4>{currentStep.title}</h4>
                <p className="muted">{currentStep.hint}</p>
              </div>

              <div className="phrasebank-outline-candidates">
                {stepCandidates.map((phrase) => (
                  <button
                    key={phrase.id}
                    type="button"
                    className={`phrasebank-outline-candidate${
                      outline.phraseIds[currentStep.key] === phrase.id ? ' is-chosen' : ''
                    }`}
                    onClick={() => useOutlinePhrase(phrase)}
                  >
                    <span>{phrase.cue}</span>
                    <b>{phrase.pattern}</b>
                  </button>
                ))}
              </div>

              <label className="phrasebank-outline-field">
                <span>这一段的草稿</span>
                <textarea
                  value={outline.texts[currentStep.key] ?? ''}
                  onChange={(event) => updateOutlineText(event.target.value)}
                  placeholder="选一个句式，再把它改成你自己的内容…"
                  rows={6}
                />
              </label>

              <div className="phrasebank-outline-actions">
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => setOutlineStep((previous) => Math.max(0, previous - 1))}
                  disabled={outlineStep === 0}
                >
                  上一步
                </button>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() =>
                    setOutlineStep((previous) => Math.min(OUTLINE_STEPS.length - 1, previous + 1))
                  }
                  disabled={outlineStep === OUTLINE_STEPS.length - 1}
                >
                  下一步
                </button>
                <button type="button" className="ghost small" onClick={resetOutline}>
                  清空提纲
                </button>
              </div>
            </section>
          </div>

          {outlinePreview ? (
            <div className="phrasebank-outline-preview">
              <div className="phrasebank-outline-preview-head">
                <b>提纲预览</b>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => setOutlinePreview(false)}
                >
                  收起
                </button>
              </div>
              <label className="phrasebank-outline-field">
                <span>论文题目</span>
                <input
                  value={outline.topic}
                  onChange={(event) =>
                    setOutline((previous) => ({ ...previous, topic: event.target.value }))
                  }
                  placeholder="例如：The impact of AI on academic writing"
                />
              </label>
              <textarea readOnly value={outlineText} rows={14} />
              <div className="phrasebank-outline-actions">
                <button
                  type="button"
                  className="primary small"
                  onClick={() => void copyText(outlineText, '提纲')}
                >
                  复制提纲
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
