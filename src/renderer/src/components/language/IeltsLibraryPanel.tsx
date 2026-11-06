import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  IeltsAttempt,
  IeltsCheckResult,
  IeltsLibrarySnapshot,
  IeltsTestInfo,
} from '@shared/types';
import { errorText, type LanguagePanelProps } from './shared';
import { ExternalLink } from './ExternalLink';

const BAND_TABLE: Array<[number, string]> = [
  [39, '9.0'],
  [37, '8.5'],
  [35, '8.0'],
  [32, '7.5'],
  [30, '7.0'],
  [26, '6.5'],
  [23, '6.0'],
  [18, '5.5'],
  [16, '5.0'],
  [13, '4.5'],
  [10, '4.0'],
  [6, '3.5'],
  [4, '3.0'],
  [3, '2.5'],
  [2, '2.0'],
  [1, '1.0'],
  [0, '0.0'],
];

function bandFor(score: number): string {
  return BAND_TABLE.find(([min]) => score >= min)?.[1] ?? '—';
}

function formatSeconds(total: number): string {
  if (!Number.isFinite(total) || total < 0) return '--:--';
  const minutes = Math.floor(total / 60);
  const seconds = Math.floor(total % 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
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

/** 本地剑雅听力：题面页图片 + 本机音频 + CBT 答题卡 + 自动判分。 */
export function IeltsLibraryPanel({ onNotice }: LanguagePanelProps) {
  const [library, setLibrary] = useState<IeltsLibrarySnapshot | null>(null);
  const [attempts, setAttempts] = useState<IeltsAttempt[]>([]);
  const [book, setBook] = useState<number | null>(null);
  const [activeTest, setActiveTest] = useState<IeltsTestInfo | null>(null);
  const [section, setSection] = useState<1 | 2 | 3 | 4>(1);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [result, setResult] = useState<IeltsCheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rate, setRate] = useState(1);
  const [autoNext, setAutoNext] = useState(true);
  const [durations, setDurations] = useState<Record<number, number>>({});
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [pagesError, setPagesError] = useState(false);
  const [manualScore, setManualScore] = useState('');
  const [rootInput, setRootInput] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playNextRef = useRef(false);

  const load = useCallback(async (refresh = false) => {
    setBusy(true);
    setError('');
    try {
      const [nextLibrary, nextAttempts] = await Promise.all([
        window.lab.getIeltsLibrary(refresh),
        window.lab.getIeltsAttempts(),
      ]);
      setLibrary(nextLibrary);
      setAttempts(nextAttempts.attempts);
      setRootInput(nextLibrary.root);
      setBook((previous) => {
        if (previous && nextLibrary.books.some((item) => item.book === previous)) return previous;
        return nextLibrary.books[0]?.book ?? null;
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
    if (!activeTest) return;
    let cancelled = false;
    const probes: HTMLAudioElement[] = [];
    activeTest.sections.forEach((item) => {
      const probe = new Audio(`/api/ielts/audio/${encodeURIComponent(item.id)}`);
      probe.preload = 'metadata';
      probe.onloadedmetadata = () => {
        if (cancelled || !Number.isFinite(probe.duration)) return;
        setDurations((previous) => ({ ...previous, [item.section]: probe.duration }));
      };
      probes.push(probe);
    });
    return () => {
      cancelled = true;
      probes.forEach((probe) => {
        probe.src = '';
      });
    };
  }, [activeTest]);

  useEffect(() => {
    setCurrentTime(0);
    setPagesError(false);
  }, [section, activeTest]);

  useEffect(() => {
    if (durations[section]) setAudioDuration(durations[section]);
  }, [durations, section]);

  useEffect(() => {
    if (!playNextRef.current) return;
    playNextRef.current = false;
    const audio = audioRef.current;
    if (!audio) return;
    void audio.play().catch(() => undefined);
  }, [section]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, section, activeTest]);

  const activeBook = useMemo(
    () => library?.books.find((item) => item.book === book) ?? null,
    [book, library],
  );
  const currentTest = useMemo(
    () =>
      activeTest
        ? (activeBook?.tests.find((item) => item.id === activeTest.id) ?? null)
        : null,
    [activeBook, activeTest],
  );
  const currentSection = currentTest?.sections.find((item) => item.section === section) ?? null;
  const audioUrl = currentSection
    ? `/api/ielts/audio/${encodeURIComponent(currentSection.id)}`
    : '';
  const pdfUrl = currentTest?.pdfId
    ? `/api/ielts/pdf/${encodeURIComponent(currentTest.pdfId)}`
    : '';
  const absolutePdfUrl = pdfUrl ? new URL(pdfUrl, window.location.origin).href : '';
  const totalDuration = [1, 2, 3, 4].reduce((sum, part) => sum + (durations[part] ?? 0), 0);
  const elapsedBefore = [1, 2, 3, 4]
    .filter((part) => part < section)
    .reduce((sum, part) => sum + (durations[part] ?? 0), 0);
  const overallElapsed = elapsedBefore + currentTime;
  const sectionScore = result?.sectionScores ?? [];
  const resultByNumber = useMemo(() => {
    const map = new Map<number, IeltsCheckResult['items'][number]>();
    for (const item of result?.items ?? []) map.set(item.number, item);
    return map;
  }, [result]);

  function chooseBook(nextBook: number): void {
    audioRef.current?.pause();
    setBook(nextBook);
    setActiveTest(null);
    setResult(null);
  }

  function openTest(test: IeltsTestInfo): void {
    audioRef.current?.pause();
    setActiveTest(test);
    setSection(1);
    setAnswers({});
    setResult(null);
    setManualScore('');
    setPagesError(false);
    setDurations({});
    setCurrentTime(0);
    setAudioDuration(0);
  }

  function closeTest(): void {
    audioRef.current?.pause();
    setActiveTest(null);
    setResult(null);
  }

  function onEnded(): void {
    if (autoNext && section < 4) {
      playNextRef.current = true;
      setSection((section + 1) as 1 | 2 | 3 | 4);
    }
  }

  function updateAnswer(number: number, value: string): void {
    setAnswers((previous) => ({ ...previous, [number]: value.slice(0, 60) }));
  }

  async function submit(): Promise<void> {
    if (!currentTest || book === null) return;
    if (!currentTest.hasAnswerKey) {
      setError('这套题的答案键还没录入，只能自评。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload: Record<string, string> = {};
      for (let number = 1; number <= 40; number += 1) {
        payload[String(number)] = answers[number] ?? '';
      }
      const response = await window.lab.checkIeltsListening({
        book,
        test: currentTest.test,
        answers: payload,
      });
      setResult(response.result);
      setAttempts((previous) => [response.attempt, ...previous].slice(0, 20));
      onNotice(`听力判分：${response.result.score}/40，Band ${response.result.band}。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function saveManual(): Promise<void> {
    if (!currentTest || book === null) return;
    const value = Number(manualScore);
    if (!Number.isInteger(value) || value < 0 || value > 40) {
      setError('自评分数只能是 0–40 的整数。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await window.lab.saveIeltsAttempt({
        book,
        test: currentTest.test,
        score: value,
        autoGraded: false,
      });
      setAttempts((previous) => [response.attempt, ...previous].slice(0, 20));
      onNotice(`已记录自评：${value}/40。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function saveRoot(): Promise<void> {
    setBusy(true);
    setError('');
    try {
      const next = await window.lab.setIeltsRoot(rootInput);
      setLibrary(next);
      setBook(next.books[0]?.book ?? null);
      setActiveTest(null);
      onNotice(
        next.books.length
          ? `已扫描到剑 ${next.books.map((item) => item.book).join('、')}。`
          : '这个目录下没找到剑 15–20 的音频/PDF。',
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  function clearAnswers(): void {
    setAnswers({});
    setResult(null);
    setManualScore('');
  }

  return (
    <div className="lang-skill">
      <div className="lang-skill-head">
        <div>
          <h3>雅思听力（本地真题）</h3>
          <p className="muted">
            剑 15–20 的听力题页 + 本机音频 + CBT 答题卡；交卷自动判分。题面只显示听力页，不加载阅读/写作。
          </p>
        </div>
        <div className="lang-skill-actions">
          <button
            type="button"
            className="ghost small"
            onClick={() => void load(true)}
            disabled={busy}
          >
            {busy ? '扫描中…' : '重新扫描'}
          </button>
        </div>
      </div>

      <details className="ielts-root">
        <summary>素材目录：{library?.root ?? '扫描中…'}</summary>
        <div className="ielts-root-row">
          <input
            value={rootInput}
            onChange={(event) => setRootInput(event.target.value)}
            placeholder="D:\\BaiduNetdiskDownload"
            spellCheck={false}
          />
          <button type="button" className="ghost small" onClick={() => void saveRoot()} disabled={busy}>
            保存并扫描
          </button>
        </div>
        <p className="muted">
          默认读取 D:\BaiduNetdiskDownload 下的 mp3/pdf；只索引文件名，不复制文件。页图在 data\ielts-pages，缺失时用“完整 PDF”兜底。
        </p>
      </details>

      {library?.books.length ? (
        <div className="ielts-books" role="tablist" aria-label="剑桥雅思册数">
          {library.books.map((item) => (
            <button
              key={item.book}
              type="button"
              role="tab"
              aria-selected={book === item.book}
              className={`ghost small${book === item.book ? ' is-active' : ''}`}
              onClick={() => chooseBook(item.book)}
            >
              剑 {item.book}
            </button>
          ))}
          {library.missingBooks.length ? (
            <span className="muted">未找到：剑 {library.missingBooks.join('、')}</span>
          ) : null}
        </div>
      ) : null}

      {!library ? (
        <p className="notes-empty">正在扫描本地真题…</p>
      ) : !library.books.length ? (
        <div className="lang-skill-empty">
          <p className="muted">
            这个目录下没找到剑 15–20 的音频/PDF。确认路径后点“保存并扫描”。
          </p>
        </div>
      ) : !activeBook ? null : !currentTest ? (
        <div className="ielts-test-list">
          {activeBook.tests.map((test) => (
            <button
              key={test.id}
              type="button"
              className="ielts-test-card"
              onClick={() => openTest(test)}
            >
              <span className="ielts-test-card-top">
                <b>Test {test.test}</b>
                <span className="lang-level">
                  {test.hasAnswerKey ? '可判分' : '自评'}
                </span>
              </span>
              <span className="ielts-test-card-title">剑 {activeBook.book} · 40 题</span>
              <span className="lang-material-tag">
                {test.pages.length} 页题面 · {test.sections.length} 段音频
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
                剑 {book} · Test {currentTest.test}
              </h4>
              <p className="muted lang-material-meta">
                {currentTest.sections.length} 段音频 · 40 题 ·{' '}
                {currentTest.hasAnswerKey ? '交卷自动判分' : '暂为自评'}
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
                <b>题目</b>
                <span className="muted">只显示听力页 · 共 {currentTest.pages.length} 页</span>
              </div>
              {pagesError ? (
                <div className="ielts-pdf-external">
                  <p className="muted">题面页图还没生成；可以先用完整 PDF 看题，音频和答题卡仍可用。</p>
                  {pdfUrl ? (
                    <ExternalLink className="ielts-link" href={absolutePdfUrl}>
                      打开完整 PDF
                    </ExternalLink>
                  ) : null}
                </div>
              ) : (
                currentTest.pages.map((page) => (
                  <img
                    key={page}
                    className="ielts-question-page"
                    src={`/api/ielts/page?book=${book}&test=${currentTest.test}&page=${page}`}
                    alt={`剑${book} Test${currentTest.test} 第 ${page} 页`}
                    loading="lazy"
                    onError={() => setPagesError(true)}
                  />
                ))
              )}
            </div>

            <aside className="ielts-cbt-side">
              <div className="ielts-audio">
                <div className="lang-skill-actions">
                  {currentTest.sections.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`ghost small${section === item.section ? ' is-active' : ''}`}
                      onClick={() => setSection(item.section)}
                    >
                      S{item.section}
                    </button>
                  ))}
                  <select
                    value={rate}
                    onChange={(event) => setRate(Number(event.target.value))}
                    aria-label="播放速度"
                  >
                    <option value={0.8}>0.8x</option>
                    <option value={0.9}>0.9x</option>
                    <option value={1}>1.0x</option>
                    <option value={1.15}>1.15x</option>
                    <option value={1.25}>1.25x</option>
                  </select>
                </div>
                {audioUrl ? (
                  <>
                    <audio
                      key={audioUrl}
                      ref={audioRef}
                      controls
                      preload="metadata"
                      src={audioUrl}
                      onLoadedMetadata={() => {
                        if (audioRef.current) {
                          audioRef.current.playbackRate = rate;
                          setAudioDuration(audioRef.current.duration);
                        }
                      }}
                      onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime ?? 0)}
                      onEnded={onEnded}
                    />
                    <p className="muted">
                      {currentSection?.fileName} · {formatSeconds(audioDuration)}
                    </p>
                  </>
                ) : (
                  <p className="notes-empty">这套缺 Section {section} 的音频。</p>
                )}
                <label className="ielts-auto-next">
                  <input
                    type="checkbox"
                    checked={autoNext}
                    onChange={(event) => setAutoNext(event.target.checked)}
                  />
                  本节结束自动下一节
                </label>
                <div className="ielts-audio-clock">
                  <div>
                    <small>本节</small>
                    <b>{formatSeconds(currentTime)}</b>
                    <span>/ {formatSeconds(audioDuration)}</span>
                  </div>
                  <div>
                    <small>全卷音频</small>
                    <b>{formatSeconds(overallElapsed)}</b>
                    <span>/ {totalDuration ? formatSeconds(totalDuration) : '--:--'}</span>
                  </div>
                </div>
              </div>

              <div className="ielts-answer-card">
                <div className="ielts-answer-head">
                  <b>答题卡</b>
                  <span className="muted">
                    {result ? `已判分 ${result.score}/40` : '40 题 · 填空区分大小写'}
                  </span>
                </div>
                {([1, 2, 3, 4] as const).map((part) => (
                  <div className="ielts-answer-section" key={part}>
                    <h5>
                      Section {part}
                      <span>
                        Q{(part - 1) * 10 + 1}–{part * 10}
                      </span>
                    </h5>
                    <div className="ielts-cbt-grid">
                      {Array.from({ length: 10 }, (_, index) => {
                        const number = (part - 1) * 10 + index + 1;
                        const item = resultByNumber.get(number);
                        const state = item ? (item.correct ? ' is-correct' : ' is-wrong') : '';
                        return (
                          <label className={`ielts-cbt-row${state}`} key={number}>
                            <span className="ielts-cbt-number">{number}</span>
                            <input
                              value={answers[number] ?? ''}
                              onChange={(event) => updateAnswer(number, event.target.value)}
                              disabled={Boolean(result) || busy}
                              spellCheck={false}
                              autoComplete="off"
                              inputMode="text"
                            />
                            {item && !item.correct ? (
                              <small>答案：{item.expected}</small>
                            ) : null}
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
                    {[1, 2, 3, 4].map((part) => (
                      <span key={part}>
                        S{part} <b>{sectionScore[part - 1] ?? 0}</b>/10
                      </span>
                    ))}
                  </div>
                  <div className="lang-skill-actions">
                    <button type="button" className="primary small" onClick={clearAnswers}>
                      再做一次
                    </button>
                    <button type="button" className="ghost small" onClick={closeTest}>
                      换一套
                    </button>
                  </div>
                </div>
              ) : currentTest.hasAnswerKey ? (
                <div className="lang-skill-footer">
                  <span className="muted">交卷后逐题标对错；填空题区分大小写。</span>
                  <button type="button" className="primary small" onClick={() => void submit()} disabled={busy}>
                    {busy ? '判分中…' : '交卷判分'}
                  </button>
                </div>
              ) : (
                <div className="ielts-score-box">
                  <div>
                    <label htmlFor="ielts-manual-score">自评分数（0–40）</label>
                    <input
                      id="ielts-manual-score"
                      type="number"
                      min={0}
                      max={40}
                      value={manualScore}
                      onChange={(event) => setManualScore(event.target.value)}
                    />
                  </div>
                  <div className="lang-skill-actions">
                    <button type="button" className="primary small" onClick={() => void saveManual()} disabled={busy}>
                      保存自评
                    </button>
                    <button type="button" className="ghost small" onClick={clearAnswers}>
                      清空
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
          <h4>最近模考</h4>
          <ul>
            {attempts.slice(0, 8).map((attempt) => (
              <li key={attempt.id}>
                <span>
                  剑 {attempt.book} · Test {attempt.test}
                  {attempt.sections
                    ? ` · S1 ${attempt.sections[0]} / S2 ${attempt.sections[1]} / S3 ${attempt.sections[2]} / S4 ${attempt.sections[3]}`
                    : ''}
                </span>
                <b>
                  {attempt.score}/{attempt.total}
                </b>
                <span className="muted">
                  Band {bandFor(attempt.score)} · {attemptTime(attempt.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}
