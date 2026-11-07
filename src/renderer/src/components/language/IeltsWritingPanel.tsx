import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  IeltsLibrarySnapshot,
  IeltsTestInfo,
  IeltsWritingDraft,
  IeltsWritingReview,
  LanguageWritingScores,
} from '@shared/types';
import { errorText, type LanguagePanelProps } from './shared';
import { ExternalLink } from './ExternalLink';
import { WritingPanel } from './IeltsPanels';

const WRITING_DIMENSIONS: Array<{
  key: keyof LanguageWritingScores;
  label: string;
  hint: string;
}> = [
  { key: 'task', label: '任务完成', hint: '是否回应题目所有问题、立场是否清楚' },
  { key: 'coherence', label: '连贯衔接', hint: '段落与连接是否自然' },
  { key: 'lexical', label: '词汇资源', hint: '用词是否准确、多样' },
  { key: 'grammar', label: '语法', hint: '句式与准确性' },
];

function clock(total: number): string {
  const value = Math.max(0, Math.floor(total));
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function timeLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface PendingDraft {
  book: number;
  test: number;
  task: 1 | 2;
  text: string;
}

/** 本地剑雅写作：Task 1/2 题面 + 持久化草稿 + Task 2 真题 AI 四维批改。 */
export function IeltsWritingPanel({ onNotice }: LanguagePanelProps) {
  const [mode, setMode] = useState<'cambridge' | 'practice'>('cambridge');
  const [library, setLibrary] = useState<IeltsLibrarySnapshot | null>(null);
  const [book, setBook] = useState<number | null>(null);
  const [activeTest, setActiveTest] = useState<IeltsTestInfo | null>(null);
  const [task, setTask] = useState<1 | 2>(1);
  const [drafts, setDrafts] = useState<Record<string, IeltsWritingDraft>>({});
  const [reviews, setReviews] = useState<IeltsWritingReview[]>([]);
  const [review, setReview] = useState<IeltsWritingReview | null>(null);
  const [remaining, setRemaining] = useState(60 * 60);
  const [running, setRunning] = useState(false);
  const [pagesError, setPagesError] = useState(false);
  const [grading, setGrading] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [savedAt, setSavedAt] = useState('');
  const [error, setError] = useState('');
  const pendingRef = useRef<PendingDraft | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [next, draftResult, reviewResult] = await Promise.all([
        window.lab.getIeltsLibrary(false),
        window.lab.getIeltsWritingDrafts().catch(() => ({ drafts: [] })),
        window.lab.getIeltsWritingReviews(20).catch(() => ({ reviews: [] })),
      ]);
      setLibrary(next);
      const map: Record<string, IeltsWritingDraft> = {};
      for (const item of draftResult.drafts) map[item.key] = item;
      setDrafts(map);
      setReviews(reviewResult.reviews);
      setBook((previous) => {
        if (previous && next.books.some((item) => item.book === previous)) return previous;
        return next.books[0]?.book ?? null;
      });
    } catch (reason) {
      setError(errorText(reason));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const pending = pendingRef.current;
      if (pending) void window.lab.saveIeltsWritingDraft(pending).catch(() => undefined);
    };
  }, []);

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
  const draftKey = currentTest
    ? `ielts-draft-${currentTest.book}-${currentTest.test}-${task}`
    : '';
  const text = draftKey ? (drafts[draftKey]?.text ?? '') : '';
  const words = countWords(text);
  const minWords = task === 1 ? 150 : 250;
  const page =
    currentTest && task === 1 ? (currentTest.writingPages[0] ?? null) : currentTest ? (currentTest.writingPages[1] ?? null) : null;
  const task2Prompt = currentTest?.writingPromptTask2 ?? '';
  const task2Title = currentTest?.writingTitleTask2 ?? '';
  const pdfUrl = currentTest?.pdfId
    ? `/api/ielts/pdf/${encodeURIComponent(currentTest.pdfId)}`
    : '';
  const absolutePdfUrl = pdfUrl ? new URL(pdfUrl, window.location.origin).href : '';
  const saveLabel =
    saveState === 'saving'
      ? '保存中…'
      : saveState === 'saved'
        ? `已保存${savedAt ? ` ${savedAt}` : ''}`
        : saveState === 'error'
          ? '保存失败'
          : '草稿会自动保存';

  const flushDraft = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    setSaveState('saving');
    try {
      await window.lab.saveIeltsWritingDraft(pending);
      setSaveState('saved');
      setSavedAt(
        new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
      );
    } catch (reason) {
      setSaveState('error');
      setError(errorText(reason));
    }
  }, []);

  function queueSave(next: PendingDraft): void {
    pendingRef.current = next;
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void flushDraft();
    }, 700);
  }

  function openTest(test: IeltsTestInfo): void {
    void flushDraft();
    const initialTask: 1 | 2 = test.writingPages.length
      ? 1
      : test.writingPromptTask2
        ? 2
        : 1;
    setBook(test.book);
    setActiveTest(test);
    setTask(initialTask);
    setRemaining(60 * 60);
    setRunning(false);
    setPagesError(false);
    setReview(null);
  }

  function closeTest(): void {
    void flushDraft();
    setActiveTest(null);
    setRunning(false);
    setReview(null);
  }

  function changeTask(next: 1 | 2): void {
    if (next === task) return;
    void flushDraft();
    setTask(next);
    setReview(null);
    setPagesError(false);
  }

  function updateDraft(value: string): void {
    if (!currentTest) return;
    const next: IeltsWritingDraft = {
      key: draftKey,
      book: currentTest.book,
      test: currentTest.test,
      task,
      text: value,
      updatedAt: new Date().toISOString(),
    };
    setDrafts((previous) => ({ ...previous, [draftKey]: next }));
    queueSave({
      book: currentTest.book,
      test: currentTest.test,
      task,
      text: value,
    });
  }

  function copyDraft(): void {
    if (!text) return;
    void navigator.clipboard?.writeText(text).then(
      () => onNotice('写作草稿已复制。'),
      () => onNotice('复制失败，可以手动选中文本。'),
    );
  }

  async function grade(): Promise<void> {
    if (!currentTest) return;
    if (!currentTest.writingPromptTask2) {
      setError('这套没有可批改的 Task 2 题面文字。');
      return;
    }
    if (words < 50) {
      setError('至少写 50 个英文单词再提交批改。');
      return;
    }
    setGrading(true);
    setError('');
    await flushDraft();
    try {
      const response = await window.lab.gradeIeltsWriting({
        book: currentTest.book,
        test: currentTest.test,
        task: 2,
        text,
      });
      setReview(response.review);
      setReviews((previous) =>
        [response.review, ...previous.filter((item) => item.id !== response.review.id)].slice(0, 20),
      );
      onNotice(`Task 2 批改完成：总分 ${response.review.overall}。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setGrading(false);
    }
  }

  function openReview(item: IeltsWritingReview): void {
    void flushDraft();
    const targetBook = library?.books.find((entry) => entry.book === item.book);
    const targetTest = targetBook?.tests.find((entry) => entry.test === item.test);
    setBook(item.book);
    if (targetTest) setActiveTest(targetTest);
    setTask(2);
    setReview(item);
    setRemaining(60 * 60);
    setRunning(false);
    setPagesError(false);
  }

  return (
    <div className="lang-skill">
      <div className="lang-skill-head">
        <div>
          <h3>雅思写作</h3>
          <p className="muted">
            真题模式接剑 15–20 的 Writing 页，草稿自动保存；Task 2 可按任务完成/连贯/词汇/语法四维批改。练习模式保留生成题批改。
          </p>
        </div>
        <div className="lang-skill-actions">
          <button
            type="button"
            className={`ghost small${mode === 'cambridge' ? ' is-active' : ''}`}
            onClick={() => setMode('cambridge')}
          >
            真题
          </button>
          <button
            type="button"
            className={`ghost small${mode === 'practice' ? ' is-active' : ''}`}
            onClick={() => setMode('practice')}
          >
            AI 练习
          </button>
        </div>
      </div>

      {mode === 'practice' ? (
        <WritingPanel onNotice={onNotice} />
      ) : (
        <>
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
              {activeBook.tests.map((test) => {
                const hasPage = test.writingPages.length > 0;
                const hasTask2 = Boolean(test.writingPromptTask2);
                return (
                  <button key={test.id} type="button" className="ielts-test-card" onClick={() => openTest(test)}>
                    <span className="ielts-test-card-top">
                      <b>Test {test.test}</b>
                      <span className="lang-level">
                        {hasPage ? 'Task 1/2' : hasTask2 ? 'Task 2' : '未接写作页'}
                      </span>
                    </span>
                    <span className="ielts-test-card-title">剑 {activeBook.book} · Writing</span>
                    <span className="lang-material-tag">
                      {hasPage
                        ? `${test.writingPages.length} 页`
                        : hasTask2
                          ? 'Task 2 题面文字'
                          : '这份 PDF 没有 Task 2 写作页'}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <div className="ielts-test-head">
                <button type="button" className="ghost small" onClick={closeTest}>
                  ← 题库
                </button>
                <div>
                  <h4>
                    剑 {book} · Test {currentTest.test} · Writing
                  </h4>
                  <p className="muted lang-material-meta">
                    Task 1 建议 20 分钟 · Task 2 建议 40 分钟
                    {currentTest.writingTitleTask2 ? ` · ${currentTest.writingTitleTask2}` : ''}
                  </p>
                </div>
                {pdfUrl ? (
                  <ExternalLink className="ielts-link" href={absolutePdfUrl}>
                    完整 PDF
                  </ExternalLink>
                ) : null}
              </div>

              <div className="ielts-writing-cbt">
                <div className="ielts-cbt-paper">
                  <div className="ielts-cbt-paper-head">
                    <div className="lang-skill-actions">
                      <button
                        type="button"
                        className={`ghost small${task === 1 ? ' is-active' : ''}`}
                        onClick={() => changeTask(1)}
                      >
                        Task 1
                      </button>
                      <button
                        type="button"
                        className={`ghost small${task === 2 ? ' is-active' : ''}`}
                        onClick={() => changeTask(2)}
                      >
                        Task 2
                      </button>
                    </div>
                    <span className="muted">
                      {page ? '题面页' : task === 2 && task2Prompt ? '题面文字' : '未接页'}
                    </span>
                  </div>
                  {page ? (
                    <img
                      className="ielts-question-page"
                      src={`/api/ielts/page?book=${book}&test=${currentTest.test}&page=${page}`}
                      alt={`剑${book} Test${currentTest.test} Writing Task ${task}`}
                      onError={() => setPagesError(true)}
                    />
                  ) : pagesError ? (
                    <p className="muted">写作页图还没生成；可以先用完整 PDF 看题。</p>
                  ) : task === 2 && task2Prompt ? (
                    <div className="ielts-writing-prompt is-standalone">
                      <b>{task2Title || 'Writing Task 2'}</b>
                      {task2Prompt.split(/\n+/).map((line, index) => (
                        <p key={index}>{line}</p>
                      ))}
                    </div>
                  ) : (
                    <p className="muted">
                      {task === 1
                        ? '这份 PDF 没有定位到 Task 1 写作页。'
                        : '这套没有 Task 2 写作页或题面文字。'}
                    </p>
                  )}
                  {page && task === 2 && task2Prompt ? (
                    <details className="ielts-writing-prompt">
                      <summary>题目文字（批改用）</summary>
                      <p>{task2Prompt}</p>
                    </details>
                  ) : null}
                </div>

                <div className="ielts-writing-editor">
                  <div className="ielts-reading-timer">
                    <div>
                      <small>写作计时</small>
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
                  <textarea
                    className="lang-writing-input ielts-writing-input"
                    rows={20}
                    value={text}
                    placeholder="Write your answer here..."
                    onChange={(event) => updateDraft(event.target.value)}
                    maxLength={20000}
                  />
                  <div className="lang-skill-footer">
                    <span className={words < minWords ? 'muted' : 'lang-wordcount'}>
                      {words} 词 / 建议 {minWords}+
                    </span>
                    <div className="lang-skill-actions">
                      <span className={`muted ielts-writing-save is-${saveState}`}>{saveLabel}</span>
                      <button type="button" className="ghost small" onClick={copyDraft} disabled={!text}>
                        复制草稿
                      </button>
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => updateDraft('')}
                        disabled={!text}
                      >
                        清空
                      </button>
                    </div>
                  </div>

                  {task === 2 && task2Prompt ? (
                    <div className="ielts-writing-actions">
                      <span className="muted">
                        批改会调用模型并计入每日预算；少于 50 词不能提交。
                      </span>
                      <button
                        type="button"
                        className="primary small"
                        onClick={() => void grade()}
                        disabled={grading || words < 50}
                      >
                        {grading ? '批改中…' : 'AI 批改 Task 2'}
                      </button>
                    </div>
                  ) : (
                    <p className="muted">
                      {task === 1
                        ? 'Task 1 图表题暂不 AI 批改（模型看不到图表数据）；草稿仍会保存。'
                        : '这套没有 Task 2 题面文字，暂时不能批改。'}
                    </p>
                  )}
                  <p className="muted">
                    草稿按「剑/Test/Task」保存在本机，刷新或重启后还在；批改历史进复盘。
                  </p>
                </div>
              </div>

              {review &&
              currentTest &&
              review.book === currentTest.book &&
              review.test === currentTest.test ? (
                <div className="ielts-writing-review">
                  <div className="lang-skill-head">
                    <div>
                      <h3>Task 2 批改</h3>
                      <p className="muted">
                        {review.promptTitle} · {review.wordCount} 词 · {timeLabel(review.createdAt)}
                      </p>
                    </div>
                    <button type="button" className="ghost small" onClick={() => setReview(null)}>
                      收起
                    </button>
                  </div>

                  <div className="lang-writing-score">
                    <div className="lang-overall">
                      <small>总分</small>
                      <b>{review.overall}</b>
                      <span>/ 9</span>
                    </div>
                    <div className="lang-dimensions">
                      {WRITING_DIMENSIONS.map((dimension) => (
                        <div className="lang-dimension" key={dimension.key}>
                          <div className="lang-dimension-top">
                            <span>{dimension.label}</span>
                            <b>{review.scores[dimension.key]}</b>
                          </div>
                          <div className="lang-dimension-bar">
                            <i style={{ width: `${(review.scores[dimension.key] / 9) * 100}%` }} />
                          </div>
                          <small>{dimension.hint}</small>
                        </div>
                      ))}
                    </div>
                  </div>

                  {review.strengths.length ? (
                    <div className="lang-feedback-block">
                      <h4>做得好的</h4>
                      <ul>
                        {review.strengths.map((item, index) => (
                          <li key={index}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {review.fixes.length ? (
                    <div className="lang-feedback-block">
                      <h4>优先改这几处</h4>
                      <ul className="lang-fixes">
                        {review.fixes.map((fix, index) => (
                          <li key={index}>
                            <p className="lang-fix-original">{fix.original}</p>
                            <p className="lang-fix-suggestion">{fix.suggestion}</p>
                            {fix.reason ? <p className="muted lang-fix-reason">{fix.reason}</p> : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {review.rewritten ? (
                    <div className="lang-feedback-block">
                      <h4>示范改写</h4>
                      <p className="lang-rewrite">{review.rewritten}</p>
                    </div>
                  ) : null}

                  <details className="lang-feedback-block">
                    <summary>提交时的原文</summary>
                    <p className="lang-original">{review.text}</p>
                  </details>
                </div>
              ) : null}
            </>
          )}
        </>
      )}

      {mode === 'cambridge' && reviews.length ? (
        <div className="lang-feedback-block ielts-writing-history">
          <h4>最近写作批改</h4>
          <ul className="lang-writing-history">
            {reviews.slice(0, 8).map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => openReview(item)}>
                  <span>
                    剑 {item.book} · Test {item.test} · {item.promptTitle}
                  </span>
                  <span>
                    {item.overall} 分 · {item.wordCount} 词
                  </span>
                  <span className="muted">{timeLabel(item.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}
