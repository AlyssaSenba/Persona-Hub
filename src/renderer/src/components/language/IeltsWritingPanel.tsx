import { useCallback, useEffect, useMemo, useState } from 'react';
import type { IeltsLibrarySnapshot, IeltsTestInfo } from '@shared/types';
import { errorText, type LanguagePanelProps } from './shared';
import { ExternalLink } from './ExternalLink';
import { WritingPanel } from './IeltsPanels';

function clock(total: number): string {
  const value = Math.max(0, Math.floor(total));
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/** 本地剑雅写作：Writing Task 1/2 页面 + 机考编辑框 + 计时/字数；练习模式保留生成题批改。 */
export function IeltsWritingPanel({ onNotice }: LanguagePanelProps) {
  const [mode, setMode] = useState<'cambridge' | 'practice'>('cambridge');
  const [library, setLibrary] = useState<IeltsLibrarySnapshot | null>(null);
  const [book, setBook] = useState<number | null>(null);
  const [activeTest, setActiveTest] = useState<IeltsTestInfo | null>(null);
  const [task, setTask] = useState<1 | 2>(1);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [remaining, setRemaining] = useState(60 * 60);
  const [running, setRunning] = useState(false);
  const [pagesError, setPagesError] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const next = await window.lab.getIeltsLibrary(false);
      setLibrary(next);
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
  const page = currentTest?.writingPages[task - 1] ?? null;
  const draftKey = currentTest ? `${currentTest.id}-task${task}` : '';
  const text = drafts[draftKey] ?? '';
  const words = countWords(text);
  const minWords = task === 1 ? 150 : 250;
  const pdfUrl = currentTest?.pdfId
    ? `/api/ielts/pdf/${encodeURIComponent(currentTest.pdfId)}`
    : '';
  const absolutePdfUrl = pdfUrl ? new URL(pdfUrl, window.location.origin).href : '';

  function openTest(test: IeltsTestInfo): void {
    setActiveTest(test);
    setTask(1);
    setRemaining(60 * 60);
    setRunning(false);
    setPagesError(false);
  }

  function closeTest(): void {
    setActiveTest(null);
    setRunning(false);
  }

  function updateDraft(value: string): void {
    if (!draftKey) return;
    setDrafts((previous) => ({ ...previous, [draftKey]: value }));
  }

  function copyDraft(): void {
    if (!text) return;
    void navigator.clipboard?.writeText(text).then(
      () => onNotice('写作草稿已复制。'),
      () => onNotice('复制失败，可以手动选中文本。'),
    );
  }

  return (
    <div className="lang-skill">
      <div className="lang-skill-head">
        <div>
          <h3>雅思写作</h3>
          <p className="muted">
            真题模式接剑 15–20 的 Writing Task 1/2 页面，按机考左右两栏编辑、计时、字数；练习模式保留原来的 AI 四维批改。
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
              {activeBook.tests.map((test) => (
                <button key={test.id} type="button" className="ielts-test-card" onClick={() => openTest(test)}>
                  <span className="ielts-test-card-top">
                    <b>Test {test.test}</b>
                    <span className="lang-level">{test.writingPages.length ? 'Task 1/2' : '未接写作页'}</span>
                  </span>
                  <span className="ielts-test-card-title">剑 {activeBook.book} · Writing</span>
                  <span className="lang-material-tag">
                    {test.writingPages.length ? `${test.writingPages.length} 页` : '这份 PDF 没有写作页'}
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
                    剑 {book} · Test {currentTest.test} · Writing
                  </h4>
                  <p className="muted lang-material-meta">Task 1 建议 20 分钟 · Task 2 建议 40 分钟</p>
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
                        onClick={() => setTask(1)}
                      >
                        Task 1
                      </button>
                      <button
                        type="button"
                        className={`ghost small${task === 2 ? ' is-active' : ''}`}
                        onClick={() => setTask(2)}
                      >
                        Task 2
                      </button>
                    </div>
                    <span className="muted">
                      {currentTest.writingPages.length ? `${currentTest.writingPages.length} 页` : '未接页'}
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
                  ) : (
                    <p className="muted">这份 PDF 没有定位到 Task {task} 的写作页。</p>
                  )}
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
                  <p className="muted">
                    真题模式暂不调用 AI 批改：Task 1 的图表数据无法只靠文字准确评分。需要四维反馈时切“AI 练习”。
                  </p>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}
