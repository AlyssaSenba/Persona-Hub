import { useCallback, useEffect, useState } from 'react';
import type {
  LanguageCard,
  LanguageCardState,
  LanguageRating,
  LanguageStats,
  LanguageQueueMode,
} from '@shared/types';
import { errorText, speak } from './shared';

interface Props {
  deckId: string;
  deckName: string;
  onNotice: (text: string) => void;
}

const STATE_LABEL: Record<LanguageCardState, string> = {
  new: '新词',
  learning: '学习中',
  review: '复习',
  relearning: '重学',
};

const RATING_LABEL: Record<LanguageRating, string> = {
  1: '忘记',
  2: '模糊',
  3: '正确',
};

/**
 * 海南课程内的“词汇”小模块：复用现有 queue/review/FSRS，只把卡片视图放在课程页里。
 * 不切换全局词表，也不把海南周词表塞进“词表”下拉。
 */
export function HainanVocab({ deckId, deckName, onNotice }: Props) {
  const [cards, setCards] = useState<LanguageCard[]>([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [stats, setStats] = useState<LanguageStats | null>(null);
  const [mode, setMode] = useState<LanguageQueueMode>('due');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async (nextMode: LanguageQueueMode = 'due') => {
      setLoading(true);
      setError('');
      try {
        const result = await window.lab.getLanguageQueue(nextMode, undefined, deckId);
        setCards(result.cards);
        setStats(result.stats);
        setMode(nextMode);
        setIndex(0);
        setRevealed(false);
      } catch (reason) {
        setError(errorText(reason));
      } finally {
        setLoading(false);
      }
    },
    [deckId],
  );

  useEffect(() => {
    void load('due');
  }, [load]);

  const current = cards[index] ?? null;

  async function rate(rating: LanguageRating): Promise<void> {
    if (!current) return;
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.reviewLanguageCard({ cardId: current.id, rating });
      setStats(result.stats);
      setCards((previous) => {
        if (rating !== 1) return previous;
        // 忘记的词放回队尾再考一次，但别无限追加。
        return previous.length >= 50 ? previous : [...previous, result.card];
      });
      setIndex((previous) => previous + 1);
      setRevealed(false);
    } catch (reason) {
      const message = errorText(reason);
      setError(message);
      onNotice(message);
    } finally {
      setBusy(false);
    }
  }

  if (loading && !stats) {
    return <p className="notes-empty">正在读取本周词汇…</p>;
  }

  const done = !current;
  const canExtra = done && mode === 'due' && (stats?.newCount ?? 0) > 0;

  return (
    <div className="hainan-vocab-practice">
      <div className="hainan-vocab-head">
        <div>
          <h4>{deckName}</h4>
          <p className="muted">
            用现有词表和 FSRS 复习；新词/复习上限跟“外语练习”共用。
          </p>
        </div>
        <button
          type="button"
          className="ghost small"
          onClick={() => void load(mode === 'extra' ? 'extra' : 'due')}
          disabled={busy || loading}
        >
          {loading ? '读取中…' : '刷新'}
        </button>
      </div>

      {stats ? (
        <div className="lang-stats">
          <div className="lang-stat">
            <small>待复习</small>
            <b>{stats.dueCount}</b>
          </div>
          <div className="lang-stat">
            <small>新词</small>
            <b>{stats.newCount}</b>
          </div>
          <div className="lang-stat">
            <small>今天学习</small>
            <b>{stats.todayReviewed + stats.todayNew}</b>
          </div>
          <div className="lang-stat">
            <small>连续</small>
            <b>{stats.streakDays} 天</b>
          </div>
          <div className="lang-stat">
            <small>正确率</small>
            <b>{Math.round(stats.accuracy * 100)}%</b>
          </div>
        </div>
      ) : null}

      {current ? (
        <div className="lang-card">
          <div className="lang-card-top">
            <span className={`lang-badge is-${current.state}`}>
              {current.groupNo ? `第${current.groupNo}组 · ${STATE_LABEL[current.state]}` : STATE_LABEL[current.state]}
            </span>
            <span className="muted">
              第 {index + 1} / {cards.length} 个
            </span>
          </div>
          <div className="lang-word-line">
            <div className="lang-lemma">{current.lemma}</div>
            <button
              type="button"
              className="lang-speak"
              aria-label="朗读"
              title="朗读"
              onClick={() => speak(current.lemma, 'en')}
            >
              🔊
            </button>
          </div>
          {current.phonetic ? <div className="lang-phonetic">{current.phonetic}</div> : null}
          {revealed ? (
            <>
              <div className="lang-meaning">{current.meaning}</div>
              {current.example ? <p className="lang-example">{current.example}</p> : null}
              <div className="lang-rating">
                {([1, 2, 3] as LanguageRating[]).map((rating) => (
                  <button
                    key={rating}
                    type="button"
                    className={`lang-rating-btn is-${rating}`}
                    onClick={() => void rate(rating)}
                    disabled={busy}
                  >
                    {RATING_LABEL[rating]}
                    <small>
                      {rating === 1 ? '10 分钟后' : rating === 2 ? '短一点' : '长一点'}
                    </small>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <button type="button" className="primary" onClick={() => setRevealed(true)}>
              显示答案
            </button>
          )}
        </div>
      ) : (
        <div className="lang-done">
          <h3>{canExtra ? '今天的词练完了' : '这一周的词汇练完了'}</h3>
          <p>
            {canExtra
              ? '每日新词上限已经用完；想继续可以多练一组，或者明天再来。'
              : '没有到期或未学的新词；可以切到其他周，或明天再来。'}
          </p>
          <div className="inline-row">
            {canExtra ? (
              <button
                type="button"
                className="primary"
                onClick={() => void load('extra')}
                disabled={busy || loading}
              >
                多练一组
              </button>
            ) : null}
            <button
              type="button"
              className="ghost small"
              onClick={() => void load('due')}
              disabled={busy || loading}
            >
              刷新队列
            </button>
          </div>
        </div>
      )}

      {error ? <p className="notes-empty">{error}</p> : null}
    </div>
  );
}
