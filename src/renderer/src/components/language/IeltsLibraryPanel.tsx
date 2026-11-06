import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IeltsAttempt, IeltsLibrarySnapshot, IeltsTestInfo } from '@shared/types';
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

/** PDF 第几页是 Test N 的 Listening；来自各书目录/试读页。 */
const LISTENING_PAGE_HINTS: Record<number, Record<number, number>> = {
  15: { 1: 12, 2: 33, 3: 54, 4: 76 },
  16: { 1: 10, 2: 31, 3: 52, 4: 74 },
  17: { 1: 10, 2: 31, 3: 52, 4: 74 },
  18: { 1: 12, 2: 33, 3: 54, 4: 76 },
  19: { 1: 12, 2: 33, 3: 54, 4: 76 },
  20: { 1: 2, 2: 2, 3: 2, 4: 2 },
};

/** 答案页（printed 119 + 扫描偏移）；剑 20 的 PDF 没有听力答案页。 */
const ANSWER_PAGE_HINTS: Record<number, number> = {
  15: 121,
  16: 119,
  17: 119,
  18: 121,
  19: 121,
};

function bandFor(score: number): string {
  const found = BAND_TABLE.find(([min]) => score >= min);
  return found?.[1] ?? '—';
}

function formatSeconds(total: number): string {
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function fileSize(size: number): string {
  if (!size) return '';
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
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

/** 本地剑桥雅思真题：播放本机 mp3 + 打开本机 PDF + 答题卡/自评。 */
export function IeltsLibraryPanel({ onNotice }: LanguagePanelProps) {
  const [library, setLibrary] = useState<IeltsLibrarySnapshot | null>(null);
  const [attempts, setAttempts] = useState<IeltsAttempt[]>([]);
  const [book, setBook] = useState<number | null>(null);
  const [activeTest, setActiveTest] = useState<IeltsTestInfo | null>(null);
  const [section, setSection] = useState<1 | 2 | 3 | 4>(1);
  const [rate, setRate] = useState(1);
  const [remaining, setRemaining] = useState(30 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [pdfPage, setPdfPage] = useState(1);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [score, setScore] = useState('');
  const [note, setNote] = useState('');
  const [rootInput, setRootInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerNotified = useRef(false);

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
    if (!timerRunning) return;
    const timer = window.setInterval(() => {
      setRemaining((value) => {
        if (value <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [timerRunning]);

  useEffect(() => {
    if (remaining > 0) {
      timerNotified.current = false;
      return;
    }
    if (!timerNotified.current) {
      timerNotified.current = true;
      onNotice('30 分钟到了，可以交卷/自己数分了。');
    }
  }, [remaining, onNotice]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, section, activeTest]);

  useEffect(() => {
    const test = activeTest?.test ?? 1;
    setPdfPage(LISTENING_PAGE_HINTS[book ?? 0]?.[test] ?? 1);
  }, [activeTest, book]);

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
  const pdfSrc = pdfUrl ? `${pdfUrl}#page=${Math.max(1, pdfPage)}&zoom=page-width` : '';
  const listeningPage = currentTest
    ? (LISTENING_PAGE_HINTS[book ?? 0]?.[currentTest.test] ?? 1)
    : 1;
  const answerPage = book ? ANSWER_PAGE_HINTS[book] : undefined;
  const embedPdf = Boolean(
    currentTest?.pdfSize && currentTest.pdfSize <= 10 * 1024 * 1024,
  );
  const scoreNumber = score.trim() === '' ? null : Number(score);
  const band =
    scoreNumber !== null && Number.isFinite(scoreNumber) && scoreNumber >= 0 && scoreNumber <= 40
      ? bandFor(Math.round(scoreNumber))
      : '—';

  function chooseBook(nextBook: number): void {
    setBook(nextBook);
    setActiveTest(null);
    setTimerRunning(false);
    setRemaining(30 * 60);
  }

  function openTest(test: IeltsTestInfo): void {
    setPdfPage(LISTENING_PAGE_HINTS[test.book]?.[test.test] ?? 1);
    setActiveTest(test);
    setSection(1);
    setRemaining(30 * 60);
    setTimerRunning(false);
    setAnswers({});
    setScore('');
    setNote('');
  }

  function closeTest(): void {
    if (audioRef.current) audioRef.current.pause();
    setActiveTest(null);
    setTimerRunning(false);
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
          : '这个目录下没找到剑 15–22 的音频/PDF。',
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function saveScore(): Promise<void> {
    if (!currentTest || book === null) return;
    const value = Number(score);
    if (!Number.isInteger(value) || value < 0 || value > 40) {
      setError('分数只能是 0–40 的整数。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await window.lab.saveIeltsAttempt({
        book,
        test: currentTest.test,
        score: value,
        note,
      });
      setAttempts((previous) => [response.attempt, ...previous].slice(0, 20));
      onNotice(`已记录剑 ${book} Test ${currentTest.test}：${value}/40。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  function clearAnswers(): void {
    setAnswers({});
    setScore('');
    setNote('');
  }

  function updateAnswer(number: number, value: string): void {
    setAnswers((previous) => ({ ...previous, [number]: value.slice(0, 30) }));
  }

  return (
    <div className="lang-skill">
      <div className="lang-skill-head">
        <div>
          <h3>剑桥雅思真题（本地）</h3>
          <p className="muted">
            直接播放本机 mp3、打开本机 PDF，不复制、不上传。Listen to the real audio, read the question paper, and fill the answer sheet.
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
          默认读取 D:\BaiduNetdiskDownload 下的 mp3/pdf；只索引文件名，不复制文件。找不到 21/22 时，把新书放进该目录再点“重新扫描”。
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
            这个目录下没找到剑 15–22 的音频/PDF。确认路径后点上面的“保存并扫描”；当前只索引 .mp3/.m4a/.wav 和 .pdf。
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
                <span className="lang-level">剑 {activeBook.book}</span>
              </span>
              <span className="ielts-test-card-title">
                {test.sections.length} 段音频 · {test.pdfName ? '有题目 PDF' : '缺题目 PDF'}
              </span>
              <span className="lang-material-tag">点击开始模考 / 精听</span>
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
                {currentTest.pdfName || '没有找到题目 PDF'} · {currentTest.sections.length} 段音频
              </p>
            </div>
            {pdfUrl ? (
              <ExternalLink className="ielts-link" href={absolutePdfUrl}>
                新窗口打开 PDF
              </ExternalLink>
            ) : null}
          </div>

          <div className="ielts-workbench">
            <div className="ielts-pdf-pane">
              <div className="ielts-pane-head">
                <b>题目 / 答案 PDF</b>
                {embedPdf ? (
                  <div className="lang-skill-actions">
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() => setPdfPage(listeningPage)}
                  >
                    回听力页
                  </button>
                  {answerPage ? (
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => setPdfPage(answerPage)}
                    >
                      跳到答案页
                    </button>
                  ) : null}
                  <label className="ielts-page-jump">
                    第
                    <input
                      type="number"
                      min={1}
                      value={pdfPage}
                      onChange={(event) =>
                        setPdfPage(Math.max(1, Math.round(Number(event.target.value) || 1)))
                      }
                    />
                    页
                  </label>
                  </div>
                ) : null}
              </div>
              {embedPdf && pdfSrc ? (
                <iframe
                  key={`${pdfUrl}-${pdfPage}`}
                  className="ielts-pdf"
                  src={pdfSrc}
                  title={`剑${book} Test${currentTest.test} PDF`}
                />
              ) : pdfUrl ? (
                <div className="ielts-pdf-external">
                  <p className="muted">
                    这份 PDF 约 {Math.round(currentTest.pdfSize / 1024 / 1024)} MB，已改为在新窗口打开，
                    避免把整本书塞进页面。
                  </p>
                  <div className="lang-skill-actions">
                    <ExternalLink className="ielts-link" href={absolutePdfUrl}>
                      打开题目 PDF
                    </ExternalLink>
                    {answerPage ? (
                      <ExternalLink
                        className="ielts-link"
                        href={`${absolutePdfUrl}#page=${answerPage}`}
                      >
                        打开答案页
                      </ExternalLink>
                    ) : null}
                  </div>
                  <p className="muted">
                    建议把 PDF 窗口和这个页面并排放；音频、计时和答题卡留在 App 里。
                  </p>
                </div>
              ) : (
                <p className="notes-empty">没有找到这本的 PDF；可以只用音频做精听。</p>
              )}
              <p className="muted ielts-pdf-hint">
                {book === 20
                  ? '剑 20 的 PDF 含题目、阅读答案和写作/口语样例；听力答案若不在里面，请用你手头的答案核对。'
                  : embedPdf
                    ? '答案页在 PDF 末尾（约第 119 页起）；点“跳到答案页”可直接看。'
                    : 'PDF 已改在新窗口打开；题面和答案都在里面，App 保留音频/计时/答题卡。'}
              </p>
            </div>

            <div className="ielts-practice-pane">
              <div className="ielts-timer">
                <div>
                  <small>模考计时</small>
                  <b>{formatSeconds(remaining)}</b>
                </div>
                <div className="lang-skill-actions">
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() => setTimerRunning((value) => !value)}
                  >
                    {timerRunning ? '暂停' : '开始/继续'}
                  </button>
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() => {
                      setTimerRunning(false);
                      setRemaining(30 * 60);
                    }}
                  >
                    重置 30:00
                  </button>
                </div>
              </div>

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
                        if (audioRef.current) audioRef.current.playbackRate = rate;
                      }}
                      onEnded={() => {
                        if (section < 4) setSection((section + 1) as 1 | 2 | 3 | 4);
                      }}
                    />
                    <p className="muted">
                      {currentSection?.fileName} · {fileSize(currentSection?.size ?? 0)}
                    </p>
                  </>
                ) : (
                  <p className="notes-empty">这套缺 Section {section} 的音频。</p>
                )}
              </div>

              <div className="ielts-answers">
                <div className="ielts-answer-head">
                  <b>答题卡</b>
                  <span className="muted">40 题；答案在 PDF 里，自己数对几题</span>
                </div>
                {([1, 2, 3, 4] as const).map((part) => (
                  <div className="ielts-answer-group" key={part}>
                    <h4>
                      Section {part} · Q{(part - 1) * 10 + 1}–{part * 10}
                    </h4>
                    <div className="ielts-answer-grid">
                      {Array.from({ length: 10 }, (_, index) => {
                        const number = (part - 1) * 10 + index + 1;
                        return (
                          <label className="ielts-answer" key={number}>
                            <span>{number}</span>
                            <input
                              value={answers[number] ?? ''}
                              onChange={(event) => updateAnswer(number, event.target.value)}
                              spellCheck={false}
                              autoComplete="off"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="ielts-score-box">
                <div>
                  <label htmlFor="ielts-score">自评分数（0–40）</label>
                  <input
                    id="ielts-score"
                    type="number"
                    min={0}
                    max={40}
                    value={score}
                    onChange={(event) => setScore(event.target.value)}
                  />
                  <span className="muted">Band 参考：{band}</span>
                </div>
                <div>
                  <label htmlFor="ielts-note">备注（可选）</label>
                  <input
                    id="ielts-note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="例如：S3 地图题错 3 个"
                  />
                </div>
                <div className="lang-skill-actions">
                  <button
                    type="button"
                    className="primary small"
                    onClick={() => void saveScore()}
                    disabled={busy || score.trim() === ''}
                  >
                    保存成绩
                  </button>
                  <button type="button" className="ghost small" onClick={clearAnswers}>
                    清空答题卡
                  </button>
                </div>
              </div>
            </div>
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
                  {attempt.note ? ` · ${attempt.note}` : ''}
                </span>
                <b>
                  {attempt.score}/{attempt.total}
                </b>
                <span className="muted">Band {bandFor(attempt.score)} · {attemptTime(attempt.createdAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}
