// biome-ignore-all lint/a11y/noNoninteractiveElementInteractions: 题目页图 onError 只做加载失败兜底
// biome-ignore-all lint/a11y/useMediaCaption: 本地真题听力音频没有字幕轨
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  IeltsAttempt,
  IeltsCheckResult,
  IeltsLibrarySnapshot,
  IeltsTestInfo,
  IeltsWrongQuestion,
} from '@shared/types';
import { errorText, type LanguagePanelProps } from './shared';
import { ExternalLink } from './ExternalLink';
import { apiAssetUrl } from '../../apiUrl';
import {
  loadIeltsWrong,
  saveIeltsWrong,
  updateWrong,
  upsertWrongs,
  WRONG_REASONS,
  type WrongReason,
} from './ieltsWrong';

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
export function IeltsLibraryPanel({
  onNotice,
  target,
  onTargetConsumed,
}: LanguagePanelProps & {
  target?: { book: number; test: number; number: number } | null;
  onTargetConsumed?: () => void;
}) {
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
  const [playing, setPlaying] = useState(false);
  const [loopStart, setLoopStart] = useState<number | null>(null);
  const [loopEnd, setLoopEnd] = useState<number | null>(null);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopCount, setLoopCount] = useState(0);
  const [loopLimit, setLoopLimit] = useState(0);
  const [sectionLoop, setSectionLoop] = useState(false);
  const [retryNumbers, setRetryNumbers] = useState<Set<number>>(new Set());
  const [wrongReasons, setWrongReasons] = useState<Record<number, WrongReason>>({});
  const [wrongList, setWrongList] = useState<IeltsWrongQuestion[]>([]);
  const [shadowLeft, setShadowLeft] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playNextRef = useRef(false);
  const loopCountRef = useRef(0);
  const loopStartRef = useRef<number | null>(null);
  const loopEndRef = useRef<number | null>(null);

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
    loopStartRef.current = loopStart;
  }, [loopStart]);

  useEffect(() => {
    loopEndRef.current = loopEnd;
  }, [loopEnd]);

  useEffect(() => {
    loopCountRef.current = loopCount;
  }, [loopCount]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadIeltsWrong().then(setWrongList).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!target || !library) return;
    const targetBook = library.books.find((item) => item.book === target.book);
    const test = targetBook?.tests.find((item) => item.test === target.test);
    if (!test) {
      onTargetConsumed?.();
      return;
    }
    setBook(target.book);
    openTest(test);
    const nextSection = Math.max(1, Math.min(4, Math.ceil(target.number / 10))) as 1 | 2 | 3 | 4;
    setSection(nextSection);
    setRetryNumbers(new Set([target.number]));
    onTargetConsumed?.();
  }, [library, target, onTargetConsumed]);

  useEffect(() => {
    if (!activeTest) return;
    let cancelled = false;
    const probes: HTMLAudioElement[] = [];
    activeTest.sections.forEach((item) => {
      const probe = new Audio(apiAssetUrl(`/api/ielts/audio/${encodeURIComponent(item.id)}`));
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
    ? apiAssetUrl(`/api/ielts/audio/${encodeURIComponent(currentSection.id)}`)
    : '';
  const pdfUrl = currentTest?.pdfId
    ? apiAssetUrl(`/api/ielts/pdf/${encodeURIComponent(currentTest.pdfId)}`)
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
  const wrongItems = useMemo(
    () => (result?.items ?? []).filter((item) => !item.correct),
    [result],
  );

  function chooseBook(nextBook: number): void {
    audioRef.current?.pause();
    setBook(nextBook);
    setActiveTest(null);
    setResult(null);
    setPlaying(false);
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
    setPlaying(false);
    setLoopStart(null);
    setLoopEnd(null);
    setLoopEnabled(false);
    setLoopCount(0);
    setSectionLoop(false);
    setRetryNumbers(new Set());
    setWrongReasons({});
    setShadowLeft(null);
  }

  function closeTest(): void {
    audioRef.current?.pause();
    setActiveTest(null);
    setResult(null);
    setPlaying(false);
    setLoopEnabled(false);
  }

  function selectSection(nextSection: 1 | 2 | 3 | 4): void {
    audioRef.current?.pause();
    setPlaying(false);
    setSection(nextSection);
    setLoopStart(null);
    setLoopEnd(null);
    setLoopEnabled(false);
    setLoopCount(0);
  }

  function togglePlay(): void {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  }

  function seekBy(delta: number): void {
    const audio = audioRef.current;
    if (!audio) return;
    const duration = Number.isFinite(audio.duration) ? audio.duration : audioDuration;
    audio.currentTime = Math.max(0, Math.min(duration || 0, audio.currentTime + delta));
    setCurrentTime(audio.currentTime);
  }

  function setPoint(which: 'a' | 'b'): void {
    const audio = audioRef.current;
    if (!audio) return;
    const time = Math.max(0, audio.currentTime);
    if (which === 'a') {
      setLoopStart(time);
      if (loopEnd !== null && loopEnd <= time) setLoopEnd(null);
    } else {
      setLoopEnd(time);
      if (loopStart !== null && loopStart >= time) setLoopStart(null);
    }
    setLoopEnabled(true);
    setLoopCount(0);
    loopCountRef.current = 0;
  }

  function clearLoop(): void {
    setLoopStart(null);
    setLoopEnd(null);
    setLoopEnabled(false);
    setLoopCount(0);
    loopCountRef.current = 0;
  }

  function onTimeUpdate(): void {
    const audio = audioRef.current;
    if (!audio) return;
    const time = audio.currentTime;
    setCurrentTime(time);
    const start = loopStartRef.current;
    const end = loopEndRef.current;
    if (loopEnabled && start !== null && end !== null && end > start && time >= end) {
      audio.currentTime = start;
      loopCountRef.current += 1;
      setLoopCount(loopCountRef.current);
      if (loopLimit > 0 && loopCountRef.current >= loopLimit) {
        setLoopEnabled(false);
        audio.pause();
      }
    }
  }

  function onEnded(): void {
    const audio = audioRef.current;
    if (!audio) return;
    setPlaying(false);
    if (sectionLoop) {
      audio.currentTime = 0;
      setCurrentTime(0);
      void audio.play().catch(() => undefined);
      return;
    }
    if (loopEnabled && loopStart !== null && loopEnd !== null) {
      audio.currentTime = loopStart;
      setCurrentTime(loopStart);
      void audio.play().catch(() => undefined);
      return;
    }
    if (autoNext && section < 4) {
      playNextRef.current = true;
      setLoopStart(null);
      setLoopEnd(null);
      setLoopEnabled(false);
      setLoopCount(0);
      setSection((section + 1) as 1 | 2 | 3 | 4);
    }
  }

  function toggleWrongOnly(): void {
    if (!result) return;
    const wrong = new Set(result.items.filter((item) => !item.correct).map((item) => item.number));
    if (!wrong.size) return;
    setAnswers((previous) => {
      const next = { ...previous };
      wrong.forEach((number) => delete next[number]);
      return next;
    });
    setRetryNumbers(wrong);
    setResult(null);
  }

  function replaySection(number: number): void {
    const next = Math.max(1, Math.min(4, Math.ceil(number / 10))) as 1 | 2 | 3 | 4;
    if (next === section) {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        setCurrentTime(0);
        void audio.play().catch(() => undefined);
      }
      return;
    }
    playNextRef.current = true;
    selectSection(next);
  }

  function updateWrongReason(number: number, reason: WrongReason): void {
    setWrongReasons((previous) => ({ ...previous, [number]: reason }));
    if (!currentTest || book === null) return;
    const item = wrongList.find(
      (entry) =>
        entry.book === book && entry.test === currentTest.test && entry.number === number,
    );
    if (item) {
      const next = updateWrong(wrongList, item.key, { reason });
      setWrongList(next);
      void saveIeltsWrong(next).catch(() => undefined);
    }
  }

  useEffect(() => {
    if (shadowLeft === null) return;
    if (shadowLeft <= 0) {
      setShadowLeft(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setShadowLeft((value) => (value === null ? null : value - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [shadowLeft]);

  useEffect(() => {
    if (!currentTest) return;
    function onKeyDown(event: KeyboardEvent): void {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        seekBy(event.shiftKey ? -15 : -5);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        seekBy(event.shiftKey ? 15 : 5);
      } else if (event.key === '[') {
        event.preventDefault();
        setPoint('a');
      } else if (event.key === ']') {
        event.preventDefault();
        setPoint('b');
      } else if (event.key.toLowerCase() === 'l') {
        event.preventDefault();
        setLoopEnabled((previous) => !previous);
      } else if (event.key === 'Escape') {
        clearLoop();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function updateAnswer(number: number, value: string): void {
    setAnswers((previous) => ({ ...previous, [number]: value.slice(0, 60) }));
  }

  async function submit(): Promise<void> {
    if (!currentTest || book === null) return;
    if (!currentTest.hasAnswerKey) {
      setError('这套题的答案键还没录入，只能自评。');
      return;
    }
    const retryOnly = retryNumbers.size > 0;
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
        // 只重做错题时，分数只代表这几题，不写进完整模考记录。
        saveAttempt: !retryOnly,
      });
      setResult(response.result);
      if (response.attempt) {
        setAttempts((previous) => [response.attempt as IeltsAttempt, ...previous].slice(0, 20));
      }
      const nextWrongs = upsertWrongs(
        wrongList,
        book,
        currentTest.test,
        response.result,
        wrongReasons,
      );
      setWrongList(nextWrongs);
      void saveIeltsWrong(nextWrongs).catch(() => undefined);
      setRetryNumbers(new Set());
      const wrongCount = response.result.items.filter((item) => !item.correct).length;
      onNotice(
        `听力判分：${response.result.score}/40，Band ${response.result.band}。${
          wrongCount ? ` 错题 ${wrongCount} 道已进错题本。` : ''
        }${retryOnly ? ' 只重做错题，未写入完整模考。' : ''}`,
      );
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
    setRetryNumbers(new Set());
    setWrongReasons({});
    setShadowLeft(null);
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
                    src={apiAssetUrl(
                      `/api/ielts/page?book=${book}&test=${currentTest.test}&page=${page}`,
                    )}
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
                      onClick={() => selectSection(item.section)}
                    >
                      S{item.section}
                    </button>
                  ))}
                  <select
                    value={rate}
                    onChange={(event) => setRate(Number(event.target.value))}
                    aria-label="播放速度"
                  >
                    <option value={0.75}>0.75x</option>
                    <option value={0.8}>0.8x</option>
                    <option value={0.9}>0.9x</option>
                    <option value={1}>1.0x</option>
                    <option value={1.15}>1.15x</option>
                  </select>
                </div>
                {audioUrl ? (
                  <>
                    <audio
                      key={audioUrl}
                      className="ielts-audio-hidden"
                      ref={audioRef}
                      preload="metadata"
                      src={audioUrl}
                      onLoadedMetadata={() => {
                        if (audioRef.current) {
                          audioRef.current.playbackRate = rate;
                          setAudioDuration(audioRef.current.duration);
                          setCurrentTime(audioRef.current.currentTime);
                        }
                      }}
                      onTimeUpdate={onTimeUpdate}
                      onPlay={() => setPlaying(true)}
                      onPause={() => setPlaying(false)}
                      onEnded={onEnded}
                    />
                    <div className="ielts-player">
                      <div className="ielts-player-row">
                        <button
                          type="button"
                          className="primary small ielts-play-button"
                          onClick={togglePlay}
                        >
                          {playing ? '暂停' : '播放'}
                        </button>
                        <button type="button" className="ghost small" onClick={() => seekBy(-5)}>
                          −5s
                        </button>
                        <button type="button" className="ghost small" onClick={() => seekBy(5)}>
                          +5s
                        </button>
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => setShadowLeft(30)}
                          title="只计时，不录音"
                        >
                          跟读 {shadowLeft === null ? '30s' : `${shadowLeft}s`}
                        </button>
                        <span className="ielts-player-time">
                          {formatSeconds(currentTime)} / {formatSeconds(audioDuration)}
                        </span>
                      </div>
                      <input
                        className="ielts-player-range"
                        type="range"
                        min={0}
                        max={Math.max(0.1, audioDuration)}
                        step={0.1}
                        value={Math.min(currentTime, audioDuration || 0)}
                        onChange={(event) => {
                          const audio = audioRef.current;
                          if (!audio) return;
                          audio.currentTime = Number(event.target.value);
                          setCurrentTime(audio.currentTime);
                        }}
                        aria-label="音频进度"
                      />
                      <div className="ielts-player-row ielts-player-ab">
                        <button
                          type="button"
                          className={`ghost small${loopStart !== null ? ' is-active' : ''}`}
                          onClick={() => setPoint('a')}
                        >
                          A {loopStart === null ? '--:--' : formatSeconds(loopStart)}
                        </button>
                        <button
                          type="button"
                          className={`ghost small${loopEnd !== null ? ' is-active' : ''}`}
                          onClick={() => setPoint('b')}
                        >
                          B {loopEnd === null ? '--:--' : formatSeconds(loopEnd)}
                        </button>
                        <button type="button" className="ghost small" onClick={clearLoop}>
                          清 A/B
                        </button>
                        <label className="ielts-auto-next">
                          <input
                            type="checkbox"
                            checked={loopEnabled}
                            onChange={(event) => setLoopEnabled(event.target.checked)}
                          />
                          AB 循环
                        </label>
                        <select
                          value={loopLimit}
                          onChange={(event) => setLoopLimit(Number(event.target.value))}
                          aria-label="AB 循环次数"
                        >
                          <option value={0}>不限次</option>
                          <option value={2}>2 次</option>
                          <option value={3}>3 次</option>
                          <option value={5}>5 次</option>
                        </select>
                        <span className="muted">已循环 {loopCount}</span>
                      </div>
                      <p className="muted ielts-player-hint">
                        {currentSection?.fileName} · 空格播放/暂停 · ←/→ 5 秒 · [ / ] 设 A/B · L 循环 · Esc 清除
                      </p>
                    </div>
                  </>
                ) : (
                  <p className="notes-empty">这套缺 Section {section} 的音频。</p>
                )}
                <label className="ielts-auto-next">
                  <input
                    type="checkbox"
                    checked={sectionLoop}
                    onChange={(event) => setSectionLoop(event.target.checked)}
                  />
                  本节循环
                </label>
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
                    {result ? `已判分 ${result.score}/40` : retryNumbers.size ? `只显示错题 ${retryNumbers.size} 道` : '40 题 · 填空区分大小写'}
                  </span>
                  {retryNumbers.size ? (
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => setRetryNumbers(new Set())}
                    >
                      显示全部
                    </button>
                  ) : null}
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
                        if (retryNumbers.size && !retryNumbers.has(number)) return null;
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
                  {wrongItems.length ? (
                    <div className="ielts-wrong-list">
                      <div className="ielts-wrong-head">
                        <b>错题 {wrongItems.length} 道</b>
                        <span className="muted">先标错因，再点“回听本节”</span>
                      </div>
                      {wrongItems.map((item) => {
                        const entry = wrongList.find(
                          (wrong) =>
                            wrong.book === book &&
                            wrong.test === currentTest.test &&
                            wrong.number === item.number,
                        );
                        const reason = wrongReasons[item.number] ?? entry?.reason ?? '';
                        return (
                          <div className="ielts-wrong-row" key={item.number}>
                            <span className="ielts-wrong-number">Q{item.number}</span>
                            <span className="ielts-wrong-answer">
                              你：{item.given || '空'} · 对：{item.expected}
                            </span>
                            <select
                              value={reason}
                              onChange={(event) =>
                                updateWrongReason(item.number, event.target.value as WrongReason)
                              }
                              aria-label={`Q${item.number} 错因`}
                            >
                              <option value="">错因</option>
                              {WRONG_REASONS.map((value) => (
                                <option key={value} value={value}>
                                  {value}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="ghost small"
                              onClick={() => replaySection(item.number)}
                            >
                              回听本节
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="muted">全对。可以换一套，或者把速度调回 1.0x 再听一遍。</p>
                  )}
                  <div className="lang-skill-actions">
                    {wrongItems.length ? (
                      <button type="button" className="ghost small" onClick={toggleWrongOnly}>
                        只重做错题
                      </button>
                    ) : null}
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
