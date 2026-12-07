// biome-ignore-all lint/a11y/noNoninteractiveElementInteractions: 题目页图 onError 只做加载失败兜底
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  IeltsLibrarySnapshot,
  IeltsTestInfo,
  IeltsWritingDraft,
  IeltsWritingReview,
} from '@shared/types';
import { ieltsDraftKey } from '@shared/ielts';
import { errorText, type LanguagePanelProps } from './shared';
import { ExternalLink } from './ExternalLink';
import { apiAssetUrl } from '../../apiUrl';
import { WritingPanel } from './IeltsPanels';
import { WritingFeedbackView } from './WritingFeedbackView';
import { IeltsCorpusPanel } from './IeltsCorpusPanel';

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

function saveTimeLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

interface PendingDraft {
  book: number;
  test: number;
  task: 1 | 2;
  text: string;
}

/** 本地剑雅写作：Task 1/2 题面 + 持久化草稿 + Task 2 真题 AI 四维批改。 */
export function IeltsWritingPanel({ onNotice }: LanguagePanelProps) {
  const [mode, setMode] = useState<'cambridge' | 'practice' | 'corpus'>('cambridge');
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
  const [chartNotes, setChartNotes] = useState('');
  const [error, setError] = useState('');
  const [pendingInsert, setPendingInsert] = useState<{ text: string; caret: number } | null>(null);
  const pendingRef = useRef<PendingDraft | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastCursorRef = useRef<number | null>(null);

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
    if (!pendingInsert || mode !== 'cambridge') return;
    updateDraft(pendingInsert.text);
    const caret = pendingInsert.caret;
    setPendingInsert(null);
    requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(caret, caret);
      lastCursorRef.current = caret;
    });
  }, [pendingInsert, mode]);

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
    ? ieltsDraftKey(currentTest.book, currentTest.test, task)
    : '';
  const text = draftKey ? (drafts[draftKey]?.text ?? '') : '';
  const words = countWords(text);
  const minWords = task === 1 ? 150 : 250;
  const page =
    currentTest && task === 1 ? (currentTest.writingPages[0] ?? null) : currentTest ? (currentTest.writingPages[1] ?? null) : null;
  const task2Prompt = currentTest?.writingPromptTask2 ?? '';
  const task2Title = currentTest?.writingTitleTask2 ?? '';
  const canGrade =
    task === 1 ? Boolean(currentTest?.writingPages.length) : Boolean(task2Prompt);
  const chartNotesKey = draftKey ? `ielts-chart-notes:${draftKey}` : '';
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

  useEffect(() => {
    if (!chartNotesKey) {
      setChartNotes('');
      return;
    }
    try {
      setChartNotes(localStorage.getItem(chartNotesKey) ?? '');
    } catch {
      setChartNotes('');
    }
  }, [chartNotesKey]);

  function updateChartNotes(value: string): void {
    setChartNotes(value);
    if (!chartNotesKey) return;
    try {
      localStorage.setItem(chartNotesKey, value);
    } catch {
      // 本地存储不可用时只保留当前会话；不影响批改。
    }
  }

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
      // 保存期间又打了新草稿时保持“保存中”，别把旧请求显示成已保存。
      if (!pendingRef.current) {
        setSaveState('saved');
        setSavedAt(
          new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
        );
      }
    } catch (reason) {
      // 失败时把待保存草稿放回去（如果期间没有更新的草稿），下次编辑/切换会再试。
      pendingRef.current ??= pending;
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

  function syncSaveIndicator(targetBook: number, targetTest: number, targetTask: 1 | 2): void {
    const saved = drafts[ieltsDraftKey(targetBook, targetTest, targetTask)];
    if (saved?.text.trim()) {
      setSaveState('saved');
      setSavedAt(saveTimeLabel(saved.updatedAt));
    } else {
      setSaveState('idle');
      setSavedAt('');
    }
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
    setError('');
    lastCursorRef.current = null;
    syncSaveIndicator(test.book, test.test, initialTask);
  }

  function closeTest(): void {
    void flushDraft();
    setActiveTest(null);
    setRunning(false);
    setReview(null);
    setError('');
    lastCursorRef.current = null;
    setSaveState('idle');
    setSavedAt('');
  }

  function changeTask(next: 1 | 2): void {
    if (next === task) return;
    void flushDraft();
    setTask(next);
    setReview(null);
    setPagesError(false);
    setError('');
    lastCursorRef.current = null;
    if (currentTest) syncSaveIndicator(currentTest.book, currentTest.test, next);
  }

  function updateDraft(value: string): void {
    if (!currentTest) return;
    setError('');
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

  /** 素材页“插入”：有真题草稿时插到光标处；没有时复制并提示先选一套。 */
  function insertFromCorpus(snippet: string): void {
    const clean = snippet.trim();
    if (!clean) return;
    if (!currentTest) {
      const clipboard = navigator.clipboard;
      if (!clipboard) {
        onNotice('复制失败，可以手动选中文本。');
        return;
      }
      void clipboard.writeText(clean).then(
        () => onNotice('已复制；先选一套真题，就能直接插进草稿。'),
        () => onNotice('复制失败，可以手动选中文本。'),
      );
      return;
    }
    const base = text;
    let cursor = lastCursorRef.current;
    if (cursor === null || cursor < 0 || cursor > base.length) cursor = base.length;
    const before = base.slice(0, cursor);
    const after = base.slice(cursor);
    const lead = before && !/[\s]$/.test(before) ? '\n' : '';
    const tail = after && !/^[\s]/.test(after) ? '\n' : '';
    const next = `${before}${lead}${clean}${tail}${after}`;
    setMode('cambridge');
    setPendingInsert({ text: next, caret: before.length + lead.length + clean.length });
    onNotice('已插入草稿。');
  }

  async function grade(): Promise<void> {
    if (!currentTest) return;
    if (task === 2 && !currentTest.writingPromptTask2) {
      setError('这套没有可批改的 Task 2 题面文字。');
      return;
    }
    if (task === 1 && !currentTest.writingPages.length) {
      setError('这套没有定位到 Task 1 写作页，先扫描 PDF 再试。');
      return;
    }
    if (words < 50) {
      setError('至少写 50 个英文单词再提交批改。');
      return;
    }
    setGrading(true);
    setError('');
    setReview(null);
    await flushDraft();
    try {
      const response = await window.lab.gradeIeltsWriting({
        book: currentTest.book,
        test: currentTest.test,
        task,
        text,
        ...(task === 1 && chartNotes.trim() ? { chartNotes: chartNotes.trim() } : {}),
      });
      setReview(response.review);
      setReviews((previous) =>
        [response.review, ...previous.filter((item) => item.id !== response.review.id)].slice(0, 20),
      );
      onNotice(`Task ${task} 批改完成：总分 ${response.review.overall}。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setGrading(false);
    }
  }

  function openReview(item: IeltsWritingReview): void {
    const targetBook = library?.books.find((entry) => entry.book === item.book);
    const targetTest = targetBook?.tests.find((entry) => entry.test === item.test);
    if (!targetTest) {
      setReview(null);
      setError('这条批改对应的 Test 已不在本地题库；重新扫描 PDF 后再试。');
      return;
    }
    void flushDraft();
    setBook(item.book);
    setActiveTest(targetTest);
    setTask(item.task === 1 ? 1 : 2);
    setReview(item);
    setRemaining(60 * 60);
    setRunning(false);
    setPagesError(false);
    setError('');
    syncSaveIndicator(item.book, item.test, item.task === 1 ? 1 : 2);
  }

  return (
    <div className="lang-skill">
      <div className="lang-skill-head">
        <div>
          <h3>雅思写作</h3>
          <p className="muted">
            {mode === 'corpus'
              ? '三份讲义整理成的本机素材：观点搭提纲、话题词换表达、功能句套句型；可复制或插进草稿，不调用模型。'
              : mode === 'practice'
                ? '生成题练习：按任务完成 / 连贯 / 词汇 / 语法四维批改，适合没有真题页时练手。'
                : '真题模式接剑 15–20 的 Writing 页，草稿自动保存；Task 1/2 都能四维批改。Task 1 的题图模型看不到，默认评语言/结构，粘贴图表信息后可核对数据。'}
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
          <button
            type="button"
            className={`ghost small${mode === 'corpus' ? ' is-active' : ''}`}
            onClick={() => setMode('corpus')}
          >
            素材
          </button>
        </div>
      </div>

      {mode === 'practice' ? (
        <WritingPanel onNotice={onNotice} />
      ) : mode === 'corpus' ? (
        <IeltsCorpusPanel
          onNotice={onNotice}
          onInsert={insertFromCorpus}
          canInsert={Boolean(currentTest)}
          onBack={() => setMode('cambridge')}
        />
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
          ) : !library.books.length ? (
            <div className="lang-skill-empty">
              <p className="muted">
                没扫描到剑 15–20 的 PDF。把真题 PDF 放到素材目录（当前{' '}
                {library.root || 'D:\\BaiduNetdiskDownload'}）后，去听力页点“重新扫描”，或重启应用后再试。
              </p>
            </div>
          ) : !activeBook ? (
            <div className="lang-skill-empty">
              <p className="muted">没有找到这一册的可用 Test；换一册或重新扫描。</p>
            </div>
          ) : !currentTest ? (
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
                      src={apiAssetUrl(
                        `/api/ielts/page?book=${book}&test=${currentTest.test}&page=${page}`,
                      )}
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
                    ref={textareaRef}
                    className="lang-writing-input ielts-writing-input"
                    rows={20}
                    value={text}
                    placeholder="Write your answer here..."
                    onChange={(event) => updateDraft(event.target.value)}
                    onSelect={(event) => {
                      lastCursorRef.current = event.currentTarget.selectionStart;
                    }}
                    onClick={(event) => {
                      lastCursorRef.current = event.currentTarget.selectionStart;
                    }}
                    onKeyUp={(event) => {
                      lastCursorRef.current = event.currentTarget.selectionStart;
                    }}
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

                  {task === 1 ? (
                    <div className="ielts-writing-notes">
                      <label htmlFor="ielts-chart-notes">图表信息（可选）</label>
                      <textarea
                        id="ielts-chart-notes"
                        className="lang-writing-input ielts-chart-notes-input"
                        rows={5}
                        value={chartNotes}
                        placeholder="例如：The chart shows the number of international students in three countries from 2010 to 2020. Country A rose from 20,000 to 45,000; Country B stayed around 30,000; Country C fell after 2015..."
                        onChange={(event) => updateChartNotes(event.target.value)}
                        maxLength={4000}
                      />
                      <p className="muted">
                        AI 看不到题图。不填也能批改，但 Task Achievement 只按 overview、结构和自洽性评估；
                        把标题、趋势和关键数字贴进来后，批改会额外核对数据准确性。
                      </p>
                    </div>
                  ) : null}

                  {canGrade ? (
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
                        {grading ? '批改中…' : `AI 批改 Task ${task}`}
                      </button>
                    </div>
                  ) : (
                    <p className="muted">
                      {task === 1
                        ? '这套没有定位到 Task 1 写作页，先扫描 PDF 再试。'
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
                      <h3>Task {review.task} 批改</h3>
                      <p className="muted">
                        {review.promptTitle} · {review.wordCount} 词 · {timeLabel(review.createdAt)}
                      </p>
                    </div>
                    <button type="button" className="ghost small" onClick={() => setReview(null)}>
                      收起
                    </button>
                  </div>

                  {review.task === 1 ? (
                    <p className="muted">
                      {review.chartNotes
                        ? '批改时参考了你提供的图表信息。'
                        : '批改时没有图表数据：Task Achievement 仅按结构与自洽性评估。'}
                    </p>
                  ) : null}

                  <WritingFeedbackView
                    scores={review.scores}
                    overall={review.overall}
                    strengths={review.strengths}
                    fixes={review.fixes}
                    rewritten={review.rewritten}
                  />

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
                    剑 {item.book} · Test {item.test} · Task {item.task} · {item.promptTitle}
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
