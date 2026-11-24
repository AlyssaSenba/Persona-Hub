import { useCallback, useEffect, useState } from 'react';
import type { LanguageCard, LanguageErrorItem, LanguageId, LanguageWeekly } from '@shared/types';
import { errorText } from './shared';

/** 复盘：最近 7 天数据 + 错误本 + 重练入口。 */
export function ReviewPanel({
  language,
  onNotice,
  onPractice,
}: {
  language: LanguageId;
  onNotice: (text: string) => void;
  onPractice: () => void;
}) {
  const [weekly, setWeekly] = useState<LanguageWeekly | null>(null);
  const [errors, setErrors] = useState<Array<{ kind: 'output' | 'weak'; card: LanguageCard }>>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [report, list] = await Promise.all([
        window.lab.getLanguageWeekly(language),
        window.lab.getLanguageErrors(),
      ]);
      setWeekly(report);
      setErrors(list.errors);
    } catch (reason) {
      setError(errorText(reason));
    }
  }, [language]);

  useEffect(() => {
    void load();
  }, [load]);

  async function archive(): Promise<void> {
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.archiveLanguageWeekly();
      onNotice(result.message);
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
          <h3>复盘</h3>
          <p className="muted">
            最近 7 天的复习、输入、输出和卡点；错句可以在这里重练，也可以写入记忆候选。
          </p>
        </div>
        <div className="lang-skill-actions">
          <button type="button" className="ghost small" onClick={() => void load()} disabled={busy}>
            刷新
          </button>
          <button type="button" className="primary small" onClick={() => void archive()} disabled={busy}>
            {busy ? '写入中…' : '写入记忆'}
          </button>
        </div>
      </div>

      {weekly ? (
        <>
          <div className="lang-review-grid">
            <div className="lang-review-stat">
              <small>复习</small>
              <b>{weekly.reviewed}</b>
              <span>新学 {weekly.newWords}</span>
            </div>
            <div className="lang-review-stat">
              <small>正确率</small>
              <b>{Math.round(weekly.accuracy * 100)}%</b>
              <span>{weekly.weekStart}–{weekly.weekEnd}</span>
            </div>
            <div className="lang-review-stat">
              <small>输入</small>
              <b>{weekly.inputs}</b>
              <span>
                读 {weekly.readInputs} / 听 {weekly.listenInputs}
              </span>
            </div>
            <div className="lang-review-stat">
              <small>输出</small>
              <b>{weekly.outputs}</b>
              <span>改 {weekly.fixes} 处</span>
            </div>
            <div className="lang-review-stat">
              <small>卡点</small>
              <b>{weekly.weakCount}</b>
              <span>可重练</span>
            </div>
          </div>

          <div className="lang-week-chart">
            <div className="lang-week-chart-head">
              <span>最近 7 天复习</span>
              <span className="muted">每根柱子 = 当天复习卡片数</span>
            </div>
            <div className="lang-week-bars">
              {weekly.days.every((day) => day.reviews === 0) ? (
                <span className="lang-week-empty">最近 7 天还没有复习记录。</span>
              ) : null}
              {weekly.days.map((day) => {
                const max = Math.max(1, ...weekly.days.map((item) => item.reviews));
                return (
                  <div
                    key={day.day}
                    className="lang-week-bar"
                    style={{ height: `${Math.max(3, (day.reviews / max) * 100)}%` }}
                    title={`${day.day}：${day.reviews} 张`}
                  />
                );
              })}
            </div>
            <div className="lang-week-axis">
              <span>{weekly.days[0]?.day.slice(5) ?? ''}</span>
              <span>{weekly.days[3]?.day.slice(5) ?? ''}</span>
              <span>{weekly.days.at(-1)?.day.slice(5) ?? ''}</span>
            </div>
          </div>

          {weekly.topErrors.length ? (
            <div className="lang-feedback-block">
              <h4>这周最常出现的错误</h4>
              <ul>
                {weekly.topErrors.map((item, index) => (
                  <li key={index}>
                    {item.label} × {item.count}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="muted lang-hint">这周还没有输出批改记录；写几次输出后会出现错误排行。</p>
          )}

          <div className="lang-skill-footer">
            <span className="muted">
              错误本 {errors.length} 条（输出错句 + 忘记过的词）
            </span>
            <div className="lang-skill-actions">
              <button
                type="button"
                className="ghost small"
                onClick={onPractice}
                disabled={busy || !errors.length}
              >
                重练这些
              </button>
            </div>
          </div>

          {errors.length ? (
            <ul className="lang-error-list">
              {errors.slice(0, 40).map((item) => (
                <li key={item.card.id}>
                  <div>
                    <b>{item.card.lemma}</b>
                    <small>{item.card.meaning}</small>
                  </div>
                  <span className={`lang-error-kind is-${item.kind}`}>
                    {item.kind === 'output' ? '错句' : '忘记过'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="notes-empty">错误本还是空的；输出批改里点“加入错误本”，或复习时点“忘记”。</p>
          )}
        </>
      ) : (
        <p className="notes-empty">正在读复盘…</p>
      )}
      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}


