import { useCallback, useEffect, useMemo, useState } from 'react';
import type { IeltsAttempt, IeltsWrongQuestion } from '@shared/types';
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

/** 雅思听力复盘：最近模考、Band 趋势、S1–S4 分节正确率、最弱项。 */
export function IeltsReviewPanel({
  onListening,
  onOpenWrong,
}: {
  onListening: () => void;
  onOpenWrong?: (book: number, test: number, number: number) => void;
}) {
  const [attempts, setAttempts] = useState<IeltsAttempt[]>([]);
  const [wrongList, setWrongList] = useState<IeltsWrongQuestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const [result, wrongs] = await Promise.all([
        window.lab.getIeltsAttempts(),
        loadIeltsWrong(),
      ]);
      setAttempts(result.attempts);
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
          <h3>雅思听力复盘</h3>
          <p className="muted">
            最近模考的分数、Band、S1–S4 分节正确率和最弱项；答案已判分的记录会显示分节数据。
          </p>
        </div>
        <div className="lang-skill-actions">
          <button type="button" className="ghost small" onClick={() => void load()} disabled={busy}>
            {busy ? '读取中…' : '刷新'}
          </button>
          <button type="button" className="primary small" onClick={onListening}>
            去听力
          </button>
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
            <h4>最近模考</h4>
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

      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}
