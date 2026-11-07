import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  IeltsAttempt,
  IeltsReadingAttempt,
  IeltsWritingReview,
  IeltsWrongQuestion,
} from '@shared/types';
import { errorText } from './shared';
import {
  loadIeltsWrong,
  markWrongReviewed,
  removeWrong,
  saveIeltsWrong,
  updateWrong,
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

function bandValue(score: number): number {
  return Number(bandFor(score)) || 0;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 雅思复盘：听力 + 阅读模考、Band 趋势、分节/分篇正确率、最弱项。 */
export function IeltsReviewPanel({
  onListening,
  onReading,
  onWriting,
  onOpenWrong,
}: {
  onListening: () => void;
  onReading?: () => void;
  onWriting?: () => void;
  onOpenWrong?: (book: number, test: number, number: number) => void;
}) {
  const [attempts, setAttempts] = useState<IeltsAttempt[]>([]);
  const [readingAttempts, setReadingAttempts] = useState<IeltsReadingAttempt[]>([]);
  const [writingReviews, setWritingReviews] = useState<IeltsWritingReview[]>([]);
  const [wrongList, setWrongList] = useState<IeltsWrongQuestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const [result, readingResult, writingResult, wrongs] = await Promise.all([
        window.lab.getIeltsAttempts(),
        window.lab.getIeltsReadingAttempts(),
        window.lab.getIeltsWritingReviews(20).catch(() => ({ reviews: [] })),
        loadIeltsWrong(),
      ]);
      setAttempts(result.attempts);
      setReadingAttempts(readingResult.attempts);
      setWritingReviews(writingResult.reviews);
      setWrongList(wrongs);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => {
    const graded = attempts.filter((item) => item.sections && item.sections.length === 4);
    const bands = attempts.map((item) => bandValue(item.score));
    const averageBand = bands.length
      ? (bands.reduce((sum, value) => sum + value, 0) / bands.length).toFixed(1)
      : '—';
    const bestBand = bands.length ? Math.max(...bands).toFixed(1) : '—';
    const sectionAverages = [0, 1, 2, 3].map((index) => {
      const values = graded
        .map((item) => item.sections?.[index])
        .filter((value): value is number => typeof value === 'number');
      return values.length
        ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10
        : null;
    });
    let weakest = -1;
    let weakestValue = Number.POSITIVE_INFINITY;
    sectionAverages.forEach((value, index) => {
      if (value !== null && value < weakestValue) {
        weakestValue = value;
        weakest = index;
      }
    });
    const presentValues = sectionAverages.filter((value): value is number => value !== null);
    const allEqual =
      presentValues.length > 0 &&
      presentValues.every((value) => Math.abs(value - presentValues[0]) < 0.05);
    if (allEqual) weakest = -1;
    return { averageBand, bestBand, sectionAverages, weakest, gradedCount: graded.length };
  }, [attempts]);

  const readingStats = useMemo(() => {
    const bands = readingAttempts
      .map((item) => Number(item.band))
      .filter((value) => Number.isFinite(value));
    const averageBand = bands.length
      ? (bands.reduce((sum, value) => sum + value, 0) / bands.length).toFixed(1)
      : '—';
    const bestBand = bands.length ? Math.max(...bands).toFixed(1) : '—';
    const denominators = [13, 13, 14];
    const passageAverages = [0, 1, 2].map((index) => {
      const values = readingAttempts
        .map((item) => item.passageScores?.[index])
        .filter((value): value is number => typeof value === 'number');
      return values.length
        ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10
        : null;
    });
    let weakest = -1;
    let weakestPercent = Number.POSITIVE_INFINITY;
    passageAverages.forEach((value, index) => {
      if (value === null) return;
      const percent = value / denominators[index];
      if (percent < weakestPercent) {
        weakestPercent = percent;
        weakest = index;
      }
    });
    const present = passageAverages.filter((value): value is number => value !== null);
    const percentages = passageAverages
      .map((value, index) => (value === null ? null : value / denominators[index]))
      .filter((value): value is number => value !== null);
    if (
      present.length &&
      percentages.length &&
      percentages.every((value) => Math.abs(value - percentages[0]) < 0.005)
    ) {
      weakest = -1;
    }
    return {
      averageBand,
      bestBand,
      passageAverages,
      weakest,
      denominators,
      count: readingAttempts.length,
    };
  }, [readingAttempts]);

  const writingStats = useMemo(() => {
    const scores = writingReviews
      .map((item) => Number(item.overall))
      .filter((value) => Number.isFinite(value));
    const average = scores.length
      ? (scores.reduce((sum, value) => sum + value, 0) / scores.length).toFixed(1)
      : '—';
    const best = scores.length ? Math.max(...scores).toFixed(1) : '—';
    const latest = writingReviews[0] ?? null;
    return { count: writingReviews.length, average, best, latest };
  }, [writingReviews]);

  const dueWrongs = useMemo(
    () => wrongList.filter((item) => new Date(item.dueAt).getTime() <= Date.now()),
    [wrongList],
  );

  function setWrongReason(key: string, reason: WrongReason): void {
    const next = updateWrong(wrongList, key, { reason });
    setWrongList(next);
    void saveIeltsWrong(next).catch(() => undefined);
  }

  function markReviewed(key: string): void {
    const next = markWrongReviewed(wrongList, key);
    setWrongList(next);
    void saveIeltsWrong(next).catch(() => undefined);
  }

  function removeQuestion(key: string): void {
    const next = removeWrong(wrongList, key);
    setWrongList(next);
    void saveIeltsWrong(next).catch(() => undefined);
  }

  return (
    <div className="lang-skill">
      <div className="lang-skill-head">
        <div>
          <h3>雅思复盘</h3>
          <p className="muted">
            听力 S1–S4 和阅读 Passage 1–3 的最近模考、Band、分节/分篇正确率和最弱项。
          </p>
        </div>
        <div className="lang-skill-actions">
          <button type="button" className="ghost small" onClick={() => void load()} disabled={busy}>
            {busy ? '读取中…' : '刷新'}
          </button>
          <button type="button" className="primary small" onClick={onListening}>
            去听力
          </button>
          {onReading ? (
            <button type="button" className="ghost small" onClick={onReading}>
              去阅读
            </button>
          ) : null}
          {onWriting ? (
            <button type="button" className="ghost small" onClick={onWriting}>
              去写作
            </button>
          ) : null}
        </div>
      </div>

      {attempts.length ? (
        <>
          <div className="ielts-review-summary">
            <div>
              <small>最近模考</small>
              <b>{attempts.length}</b>
              <span>次</span>
            </div>
            <div>
              <small>平均 Band</small>
              <b>{stats.averageBand}</b>
            </div>
            <div>
              <small>最好 Band</small>
              <b>{stats.bestBand}</b>
            </div>
            <div>
              <small>最弱 Section</small>
              <b>{stats.weakest >= 0 ? `S${stats.weakest + 1}` : stats.gradedCount ? '无' : '—'}</b>
              <span>{stats.gradedCount ? '按分节平均' : '暂无分节数据'}</span>
            </div>
          </div>

          <div className="ielts-review-sections">
            {[1, 2, 3, 4].map((part, index) => {
              const value = stats.sectionAverages[index];
              return (
                <div className="ielts-review-section" key={part}>
                  <div>
                    <b>S{part}</b>
                    <span>{value === null ? '—' : `${value}/10`}</span>
                  </div>
                  <div className="ielts-review-bar">
                    <i style={{ width: `${value === null ? 0 : Math.min(100, value * 10)}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="ielts-review-note">
            {stats.weakest >= 0 ? (
              <p className="muted">
                下一步：优先重练 <b>Section {stats.weakest + 1}</b>
                （平均 {stats.sectionAverages[stats.weakest]}/10）。建议先做一套完整听力，再单独精听这一节。
              </p>
            ) : stats.gradedCount ? (
              <p className="muted">四项分节平均相同，没有明显弱项；保持完整套题节奏，重点练拼写和同义替换。</p>
            ) : (
              <p className="muted">再做一套并交卷，就能看到分节正确率和最弱项。</p>
            )}
          </div>

          <div className="ielts-review-wrong">
            <div className="ielts-review-wrong-head">
              <h4>听力错题本</h4>
              <span className="muted">
                {dueWrongs.length} 道到期 · 共 {wrongList.length} 道
              </span>
            </div>
            {wrongList.length ? (
              <ul>
                {wrongList.slice(0, 12).map((item) => {
                  const due = new Date(item.dueAt).getTime() <= Date.now();
                  return (
                    <li key={item.key}>
                      <span className={due ? 'ielts-wrong-due' : 'muted'}>
                        剑 {item.book} · Test {item.test} · Q{item.number} · S{item.section}
                      </span>
                      <span className="ielts-wrong-answer">
                        你：{item.given || '空'} · 对：{item.expected}
                      </span>
                      <select
                        value={item.reason}
                        onChange={(event) =>
                          setWrongReason(item.key, event.target.value as WrongReason)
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
                        onClick={() =>
                          onOpenWrong
                            ? onOpenWrong(item.book, item.test, item.number)
                            : onListening()
                        }
                      >
                        重听
                      </button>
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => markReviewed(item.key)}
                      >
                        听完
                      </button>
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => removeQuestion(item.key)}
                      >
                        移除
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="muted">还没有错题。做完一套听力交卷后，错题会自动进来。</p>
            )}
          </div>

          <div className="ielts-review-list">
            <h4>最近听力</h4>
            <ul>
              {attempts.slice(0, 10).map((attempt) => (
                <li key={attempt.id}>
                  <span>
                    剑 {attempt.book} · Test {attempt.test}
                  </span>
                  <b>
                    {attempt.score}/{attempt.total}
                  </b>
                  <span className="muted">Band {bandFor(attempt.score)}</span>
                  <span className="muted">
                    {attempt.sections
                      ? `S1 ${attempt.sections[0]} · S2 ${attempt.sections[1]} · S3 ${attempt.sections[2]} · S4 ${attempt.sections[3]}`
                      : '自评'}
                  </span>
                  <span className="muted">{formatTime(attempt.createdAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : (
        <div className="lang-skill-empty">
          <p className="muted">还没有模考记录。去听力做一套剑 15–20，交卷后这里会出现 Band、分节正确率和最弱项。</p>
          <button type="button" className="primary small" onClick={onListening}>
            去做第一套
          </button>
        </div>
      )}

      {readingAttempts.length ? (
        <div className="ielts-review-reading">
          <div className="ielts-review-wrong-head">
            <h4>阅读</h4>
            <span className="muted">
              最近 {readingStats.count} 次 · 平均 Band {readingStats.averageBand}
            </span>
          </div>
          <div className="ielts-review-summary">
            <div>
              <small>最近阅读</small>
              <b>{readingStats.count}</b>
              <span>次</span>
            </div>
            <div>
              <small>平均 Band</small>
              <b>{readingStats.averageBand}</b>
            </div>
            <div>
              <small>最好 Band</small>
              <b>{readingStats.bestBand}</b>
            </div>
            <div>
              <small>最弱 Passage</small>
              <b>
                {readingStats.weakest >= 0
                  ? `P${readingStats.weakest + 1}`
                  : readingStats.count
                    ? '无'
                    : '—'}
              </b>
              <span>按分篇平均</span>
            </div>
          </div>
          <div className="ielts-review-sections">
            {[1, 2, 3].map((part, index) => {
              const value = readingStats.passageAverages[index];
              const denom = readingStats.denominators[index];
              return (
                <div className="ielts-review-section" key={part}>
                  <div>
                    <b>P{part}</b>
                    <span>{value === null ? '—' : `${value}/${denom}`}</span>
                  </div>
                  <div className="ielts-review-bar">
                    <i
                      style={{
                        width: `${value === null ? 0 : Math.min(100, (value / denom) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="ielts-review-note">
            {readingStats.weakest >= 0 ? (
              <p className="muted">
                下一步：优先重练 <b>Passage {readingStats.weakest + 1}</b>
                （平均 {readingStats.passageAverages[readingStats.weakest]}/
                {readingStats.denominators[readingStats.weakest]}）。先做整套 60 分钟，再单独重做这一篇。
              </p>
            ) : readingStats.count ? (
              <p className="muted">三篇平均相同，没有明显弱项；保持整套 60 分钟节奏。</p>
            ) : null}
          </div>
          <div className="ielts-review-list">
            <h4>最近阅读</h4>
            <ul>
              {readingAttempts.slice(0, 10).map((attempt) => (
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
                  <span className="muted">{formatTime(attempt.createdAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : (
        <div className="ielts-review-reading ielts-review-reading-empty">
          <div className="ielts-review-wrong-head">
            <h4>阅读</h4>
            <span className="muted">还没有阅读模考</span>
          </div>
          <p className="muted">去阅读做一套剑 15–20，交卷后这里会出现 Passage 分和阅读 Band。</p>
          {onReading ? (
            <button type="button" className="primary small" onClick={onReading}>
              去做阅读
            </button>
          ) : null}
        </div>
      )}

      {writingReviews.length ? (
        <div className="ielts-review-reading ielts-review-writing">
          <div className="ielts-review-wrong-head">
            <h4>写作 Task 2</h4>
            <span className="muted">
              最近 {writingStats.count} 篇 · 平均 {writingStats.average} 分 · 最好 {writingStats.best} 分
            </span>
          </div>
          {writingStats.latest ? (
            <p className="muted">
              最近一次：剑 {writingStats.latest.book} · Test {writingStats.latest.test} ·{' '}
              {writingStats.latest.promptTitle} · {writingStats.latest.overall} 分 ·{' '}
              {writingStats.latest.wordCount} 词
            </p>
          ) : null}
          <div className="ielts-review-list">
            <h4>最近写作批改</h4>
            <ul>
              {writingReviews.slice(0, 8).map((item) => (
                <li key={item.id}>
                  <span>
                    剑 {item.book} · Test {item.test}
                  </span>
                  <b>{item.overall} 分</b>
                  <span className="muted">{item.promptTitle}</span>
                  <span className="muted">{item.wordCount} 词</span>
                  <span className="muted">{formatTime(item.createdAt)}</span>
                </li>
              ))}
            </ul>
          </div>
          {onWriting ? (
            <button type="button" className="primary small" onClick={onWriting}>
              去写作
            </button>
          ) : null}
        </div>
      ) : (
        <div className="ielts-review-reading ielts-review-reading-empty">
          <div className="ielts-review-wrong-head">
            <h4>写作 Task 2</h4>
            <span className="muted">还没有写作批改</span>
          </div>
          <p className="muted">
            去写作做一套剑 15–20 的 Task 2，提交批改后这里会出现总分和最近记录。
          </p>
          {onWriting ? (
            <button type="button" className="primary small" onClick={onWriting}>
              去写作
            </button>
          ) : null}
        </div>
      )}

      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}
