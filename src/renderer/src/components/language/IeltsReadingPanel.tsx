// biome-ignore-all lint/a11y/noNoninteractiveElementInteractions: 题目页图 onError 只做加载失败兜底
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  IeltsLibrarySnapshot,
  IeltsReadingAttempt,
  IeltsReadingCheckResult,
  IeltsTestInfo,
} from '@shared/types';
import { errorText, type LanguagePanelProps } from './shared';
import { ExternalLink } from './ExternalLink';
import { apiAssetUrl } from '../../apiUrl';

const READING_BAND: Array<[number, string]> = [
  [39, '9.0'],
  [37, '8.5'],
  [35, '8.0'],
  [33, '7.5'],
  [30, '7.0'],
  [27, '6.5'],
  [23, '6.0'],
  [19, '5.5'],
  [15, '5.0'],
  [13, '4.5'],
  [10, '4.0'],
  [8, '3.5'],
  [6, '3.0'],
  [4, '2.5'],
  [2, '2.0'],
  [1, '1.0'],
  [0, '0.0'],
];

function bandFor(score: number): string {
  return READING_BAND.find(([min]) => score >= min)?.[1] ?? '—';
}

function clock(total: number): string {
  const value = Math.max(0, Math.floor(total));
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function attemptTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const GROUPS: Array<{ label: string; from: number; to: number }> = [
  { label: 'Passage 1 · Q1–13', from: 1, to: 13 },
  { label: 'Passage 2 · Q14–26', from: 14, to: 26 },
  { label: 'Passage 3 · Q27–40', from: 27, to: 40 },
];

/** 本地剑雅阅读：只显示 Reading 页 + 40 题答题卡 + 60 分钟计时 + 答案页自评。 */
export function IeltsReadingPanel({ onNotice }: LanguagePanelProps) {
  const [library, setLibrary] = useState<IeltsLibrarySnapshot | null>(null);
  const [book, setBook] = useState<number | null>(null);
  const [activeTest, setActiveTest] = useState<IeltsTestInfo | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [remaining, setRemaining] = useState(60 * 60);
  const [running, setRunning] = useState(false);
  const [showAnswers, setShowAnswers] = useState(false);
  const [result, setResult] = useState<IeltsReadingCheckResult | null>(null);
  const [attempts, setAttempts] = useState<IeltsReadingAttempt[]>([]);
  const [selfScore, setSelfScore] = useState('');
  const [pagesError, setPagesError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const [next, attemptResult] = await Promise.all([
        window.lab.getIeltsLibrary(false),
        window.lab.getIeltsReadingAttempts(),
      ]);
      setLibrary(next);
      setAttempts(attemptResult.attempts);
      setBook((previous) => {
        if (previous && next.books.some((item) => item.book === previous)) return previous;
        return next.books[0]?.book ?? null;
      });
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setRemaining((value) => {
        if (value <= 1) {
          setRunning(false);
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  const activeBook = useMemo(
    () => library?.books.find((item) => item.book === book) ?? null,
    [book, library],
  );
  const currentTest = useMemo(
    () => (activeTest ? (activeBook?.tests.find((item) => item.id === activeTest.id) ?? null) : null),
    [activeBook, activeTest],
  );
  const pdfUrl = currentTest?.pdfId
    ? apiAssetUrl(`/api/ielts/pdf/${encodeURIComponent(currentTest.pdfId)}`)
    : '';
  const absolutePdfUrl = pdfUrl ? new URL(pdfUrl, window.location.origin).href : '';
  const resultByNumber = useMemo(() => {
    const map = new Map<number, IeltsReadingCheckResult['items'][number]>();
    for (const item of result?.items ?? []) map.set(item.number, item);
    return map;
  }, [result]);
  const score = result?.score ?? Number(selfScore);
  const validScore = result
    ? true
    : selfScore.trim() !== '' && Number.isInteger(score) && score >= 0 && score <= 40;

  function openTest(test: IeltsTestInfo): void {
    setActiveTest(test);
    setAnswers({});
    setRemaining(60 * 60);
    setRunning(false);
    setShowAnswers(false);
    setResult(null);
    setSelfScore('');
    setPagesError(false);
  }

  function closeTest(): void {
    setActiveTest(null);
    setRunning(false);
    setShowAnswers(false);
    setResult(null);
  }

  function updateAnswer(number: number, value: string): void {
    setAnswers((previous) => ({ ...previous, [number]: value.slice(0, 60) }));
  }

  function reset(): void {
    setAnswers({});
    setRemaining(60 * 60);
    setRunning(false);
    setShowAnswers(false);
    setResult(null);
    setSelfScore('');
    setPagesError(false);
  }

  async function submit(): Promise<void> {
    if (!currentTest || book === null || !currentTest.hasReadingAnswerKey) return;
    setBusy(true);
    setError('');
    try {
      const payload: Record<string, string> = {};
      for (let number = 1; number <= 40; number += 1) {
        payload[String(number)] = answers[number] ?? '';
      }
      const response = await window.lab.checkIeltsReading({
        book,
        test: currentTest.test,
        answers: payload,
      });
      setResult(response.result);
      setAttempts((previous) => [response.attempt, ...previous].slice(0, 20));
      setRunning(false);
      onNotice(`阅读判分：${response.result.score}/40，Band ${response.result.band}。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lang-skill">
      <div className="lang-skill-head">
        <div>
          <h3>雅思阅读（本地真题）</h3>
          <p className="muted">
            剑 15–20 的 Reading 页 + 40 题答题卡 + 60 分钟计时；交卷自动判分（填空不区分大小写），答案页仍可对照。不加载听力/写作页。
          </p>
        </div>
        <div className="lang-skill-actions">
          <button type="button" className="ghost small" onClick={() => void load()} disabled={busy}>
            {busy ? '扫描中…' : '重新扫描'}
          </button>
        </div>
      </div>

      {library?.books.length ? (
        <div className="ielts-books" role="tablist" aria-label="剑桥雅思册数">
          {library.books.map((item) => (
            <button
              key={item.book}
              type="button"
              role="tab"
              aria-selected={book === item.book}
              className={`ghost small${book === item.book ? ' is-active' : ''}`}
              onClick={() => {
                setBook(item.book);
                closeTest();
              }}
            >
              剑 {item.book}
            </button>
          ))}
        </div>
      ) : null}

      {!library ? (
        <p className="notes-empty">正在扫描本地真题…</p>
      ) : !activeBook ? null : !currentTest ? (
        <div className="ielts-test-list">
          {activeBook.tests.map((test) => (
            <button key={test.id} type="button" className="ielts-test-card" onClick={() => openTest(test)}>
              <span className="ielts-test-card-top">
                <b>Test {test.test}</b>
                <span className="lang-level">{test.readingPages.length} 页</span>
              </span>
              <span className="ielts-test-card-title">剑 {activeBook.book} · Reading 40 题</span>
              <span className="lang-material-tag">
                {test.readingAnswerPages.length ? '答案页可看' : '答案页缺失'}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="ielts-test-head">
            <button type="button" className="ghost small" onClick={closeTest}>
              ← 题库
            </button>
            <div>
              <h4>
                剑 {book} · Test {currentTest.test} · Reading
              </h4>
              <p className="muted lang-material-meta">
                {currentTest.readingPages.length} 页 · 40 题 · 60 分钟
              </p>
            </div>
            {pdfUrl ? (
              <ExternalLink className="ielts-link" href={absolutePdfUrl}>
                完整 PDF
              </ExternalLink>
            ) : null}
          </div>

          <div className="ielts-cbt">
            <div className="ielts-cbt-paper">
              <div className="ielts-cbt-paper-head">
                <b>{showAnswers ? '答案页' : '阅读题面'}</b>
                <span className="muted">
                  {showAnswers
                    ? '对照答案页自评'
                    : `只显示 Reading 页 · 共 ${currentTest.readingPages.length} 页`}
                </span>
              </div>
              {pagesError ? (
                <div className="ielts-pdf-external">
                  <p className="muted">阅读页图还没生成；可以先用完整 PDF 看题，答题卡仍可用。</p>
                  {pdfUrl ? (
                    <ExternalLink className="ielts-link" href={absolutePdfUrl}>
                      打开完整 PDF
                    </ExternalLink>
                  ) : null}
                </div>
              ) : showAnswers ? (
                currentTest.readingAnswerPages.length ? (
                  currentTest.readingAnswerPages.map((page) => (
                    <img
                      key={page}
                      className="ielts-question-page"
                      src={apiAssetUrl(
                        `/api/ielts/page?book=${book}&test=${currentTest.test}&page=${page}`,
                      )}
                      alt={`剑${book} Test${currentTest.test} 阅读答案页`}
                      loading="lazy"
                    />
                  ))
                ) : (
                  <p className="muted">这套没定位到答案页；用完整 PDF 对照。</p>
                )
              ) : (
                currentTest.readingPages.map((page) => (
                  <img
                    key={page}
                    className="ielts-question-page"
                    src={apiAssetUrl(
                      `/api/ielts/page?book=${book}&test=${currentTest.test}&page=${page}`,
                    )}
                    alt={`剑${book} Test${currentTest.test} Reading 第 ${page} 页`}
                    loading="lazy"
                    onError={() => setPagesError(true)}
                  />
                ))
              )}
            </div>

            <aside className="ielts-cbt-side">
              <div className="ielts-reading-timer">
                <div>
                  <small>阅读计时</small>
                  <b>{clock(remaining)}</b>
                  <span>/ 60:00</span>
                </div>
                <div className="lang-skill-actions">
                  <button
                    type="button"
                    className="primary small"
                    onClick={() => setRunning((value) => !value)}
                  >
                    {running ? '暂停' : remaining === 0 ? '时间到' : '开始/继续'}
                  </button>
                  <button type="button" className="ghost small" onClick={() => setRemaining(60 * 60)}>
                    重置 60:00
                  </button>
                </div>
              </div>

              <div className="ielts-answer-card">
                <div className="ielts-answer-head">
                  <b>答题卡</b>
                  <span className="muted">40 题 · 阅读答案不区分大小写</span>
                </div>
                {GROUPS.map((group) => (
                  <div className="ielts-answer-section" key={group.label}>
                    <h5>
                      {group.label}
                      <span>
                        Q{group.from}–{group.to}
                      </span>
                    </h5>
                    <div className="ielts-cbt-grid">
                      {Array.from({ length: group.to - group.from + 1 }, (_, index) => {
                        const number = group.from + index;
                        const item = resultByNumber.get(number);
                        const state = item ? (item.correct ? ' is-correct' : ' is-wrong') : '';
                        return (
                          <label className={`ielts-cbt-row${state}`} key={number}>
                            <span className="ielts-cbt-number">{number}</span>
                            <input
                              value={answers[number] ?? ''}
                              onChange={(event) => updateAnswer(number, event.target.value)}
                              disabled={showAnswers || Boolean(result)}
                              spellCheck={false}
                              autoComplete="off"
                            />
                            {item && !item.correct ? <small>答案：{item.expected}</small> : null}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {result ? (
                <div className="ielts-result">
                  <div className="ielts-result-top">
                    <b>
                      {result.score}/{result.total}
                    </b>
                    <span>Band {result.band}</span>
                  </div>
                  <div className="ielts-section-scores">
                    <span>
                      Passage 1 <b>{result.sectionScores[0] ?? 0}</b>/13
                    </span>
                    <span>
                      Passage 2 <b>{result.sectionScores[1] ?? 0}</b>/13
                    </span>
                    <span>
                      Passage 3 <b>{result.sectionScores[2] ?? 0}</b>/14
                    </span>
                  </div>
                  <div className="lang-skill-actions">
                    <button type="button" className="ghost small" onClick={() => setShowAnswers(true)}>
                      看答案页
                    </button>
                    <button type="button" className="primary small" onClick={reset}>
                      再做一次
                    </button>
                  </div>
                </div>
              ) : showAnswers ? (
                <div className="ielts-reading-answers">
                  <div className="ielts-answer-head">
                    <b>自评</b>
                    <span className="muted">左边是答案页，对照后填分数</span>
                  </div>
                  <div className="ielts-score-box">
                    <div>
                      <label htmlFor="ielts-reading-score">自评分数（0–40）</label>
                      <input
                        id="ielts-reading-score"
                        type="number"
                        min={0}
                        max={40}
                        value={selfScore}
                        onChange={(event) => setSelfScore(event.target.value)}
                      />
                    </div>
                    <div className="ielts-result-top">
                      <b>{validScore ? `${score}/40` : '—'}</b>
                      <span>Band {validScore ? bandFor(score) : '—'}</span>
                    </div>
                  </div>
                  <div className="lang-skill-actions">
                    <button type="button" className="primary small" onClick={reset}>
                      再做一次
                    </button>
                    <button type="button" className="ghost small" onClick={() => setShowAnswers(false)}>
                      返回答题
                    </button>
                  </div>
                </div>
              ) : (
                <div className="lang-skill-footer">
                  <span className="muted">
                    {currentTest.hasReadingAnswerKey
                      ? '交卷自动判分；也可以先看答案页。'
                      : '这套阅读答案键还没录入；先看答案页自评。'}
                  </span>
                  <div className="lang-skill-actions">
                    {currentTest.hasReadingAnswerKey ? (
                      <button
                        type="button"
                        className="primary small"
                        onClick={() => void submit()}
                        disabled={busy}
                      >
                        {busy ? '判分中…' : '交卷判分'}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => {
                        setRunning(false);
                        setShowAnswers(true);
                      }}
                    >
                      看答案页
                    </button>
                  </div>
                </div>
              )}
            </aside>
          </div>
        </>
      )}

      {attempts.length ? (
        <div className="ielts-attempts">
          <h4>最近阅读</h4>
          <ul>
            {attempts.slice(0, 5).map((attempt) => (
              <li key={attempt.id}>
                <span>
                  剑 {attempt.book} · Test {attempt.test}
                </span>
                <b>
                  {attempt.score}/{attempt.total}
                </b>
                <span className="muted">Band {attempt.band}</span>
                <span className="muted">
                  P1 {attempt.passageScores[0] ?? 0}/13 · P2 {attempt.passageScores[1] ?? 0}/13 · P3{' '}
                  {attempt.passageScores[2] ?? 0}/14
                </span>
                <span className="muted">{attemptTime(attempt.createdAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}
