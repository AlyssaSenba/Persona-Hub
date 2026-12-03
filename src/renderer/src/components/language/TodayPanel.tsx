import type { LanguageDeck, LanguageDeckState, LanguagePlan } from '@shared/types';

interface TodayPanelProps {
  plan: LanguagePlan | null;
  loading: boolean;
  busy: boolean;
  decks: LanguageDeck[];
  extras: Array<{ key: string; label: string; tab: string }>;
  onExtra: (tab: string) => void;
  onStart: (kind: 'review' | 'new' | 'course', deck?: string) => void;
  onOpenDecks: () => void;
}

const STATE_LABEL: Record<LanguageDeckState, string> = {
  active: '在学',
  paused: '暂停',
  archived: '归档',
};

/**
 * 外语房间的“今天”一屏：一句交代 + 两张大的动作卡 + 一行小结 + 顺手做，居中一列。
 * 词表只以“在学”标签出现，管理去「资料」。
 */
export function TodayPanel({
  plan,
  loading,
  busy,
  decks,
  extras,
  onExtra,
  onStart,
  onOpenDecks,
}: TodayPanelProps) {
  if (loading && !plan) {
    return <p className="notes-empty">正在算今天的计划…</p>;
  }
  if (!plan) {
    return <p className="notes-empty">还没读到计划；先去「资料」选一个在学词表。</p>;
  }
  const review = plan.review;
  const newWords = plan.newWords;
  const hasReview = review.total > 0;
  const hasNew = newWords.total > 0;
  const hasCourse = plan.course.length > 0;
  const reviewTotal = plan.today.reviewed + review.total;
  const newTotal = plan.today.newWords + newWords.total;
  const percent = (done: number, total: number): number =>
    total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const reviewPercent = percent(plan.today.reviewed, reviewTotal);
  const newPercent = percent(plan.today.newWords, newTotal);
  // 分表进度只留今天确实还有事的词表（最多 2 行），其他的去「资料」看。
  const workingDecks = plan.decks.filter((item) => item.due > 0 || item.new > 0).slice(0, 2);
  const nameOf = (id: string): string =>
    decks.find((deck) => deck.id === id)?.name ??
    plan.review.segments.find((segment) => segment.deck === id)?.name ??
    plan.newWords.segments.find((segment) => segment.deck === id)?.name ??
    id;

  return (
    <div className="lang-plan-page">
      <div className="lang-plan-main">
        <div className="lang-plan-hero">
          <h3>今天</h3>
          <p className="lang-plan-narration">{plan.narration}</p>
        </div>

        {plan.activeDecks.length === 0 ? (
          <div className="lang-plan-empty">
            <p className="muted">还没有「在学」的词表。选 1–3 个要学的，今天的计划才会出来。</p>
            <button type="button" className="primary" onClick={onOpenDecks}>
              去选在学词表
            </button>
          </div>
        ) : (
          <div className="lang-plan-actions">
            <button
              type="button"
              className="lang-plan-action is-primary"
              onClick={() => onStart('review')}
              disabled={busy || !hasReview}
            >
              <span className="lang-plan-action-label">复习</span>
              <b>{review.total}</b>
              <small>{hasReview ? '到期卡片' : '今天没有到期'}</small>
            </button>
            <button
              type="button"
              className="lang-plan-action"
              onClick={() => onStart('new')}
              disabled={busy || !hasNew}
            >
              <span className="lang-plan-action-label">新词</span>
              <b>{newWords.total}</b>
              <small>{hasNew ? '今天的新词' : '新词已学完'}</small>
            </button>
          </div>
        )}

        {hasReview && review.segments.length > 1 ? (
          <div className="lang-plan-split">
            <span className="muted">复习按词表分开做</span>
            {review.segments.map((segment) => (
              <button
                key={`review-${segment.deck}`}
                type="button"
                className="lang-plan-chip"
                onClick={() => onStart('review', segment.deck)}
                disabled={busy}
              >
                {segment.name} {segment.count}
              </button>
            ))}
          </div>
        ) : null}

        {hasNew && newWords.segments.length > 1 ? (
          <div className="lang-plan-split">
            <span className="muted">新词按词表分开做</span>
            {newWords.segments.map((segment) => (
              <button
                key={`new-${segment.deck}`}
                type="button"
                className="lang-plan-chip"
                onClick={() => onStart('new', segment.deck)}
                disabled={busy}
              >
                {segment.name} {segment.count}
              </button>
            ))}
          </div>
        ) : null}

        {plan.learning?.count ? (
          <p className="lang-plan-learning">
            还有 {plan.learning.count} 张学习卡
            {plan.learning.nextDueAt
              ? `，最早 ${new Date(plan.learning.nextDueAt).toLocaleTimeString('zh-CN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })} 到期`
              : ''}
            ；到点后点“复习”继续。
          </p>
        ) : null}

        {hasCourse ? (
          <div className="lang-plan-course">
            <span>
              课上词汇：
              {plan.course.map((segment) => `${segment.name} ${segment.count}`).join('、')}
            </span>
            <button
              type="button"
              className="ghost small"
              onClick={() => onStart('course')}
              disabled={busy}
            >
              复习课上词汇
            </button>
          </div>
        ) : null}

        {extras.length ? (
          <div className="lang-plan-extra">
            <span className="muted">顺手做一段</span>
            {extras.map((extra) => (
              <button
                key={extra.key}
                type="button"
                className="lang-plan-chip"
                onClick={() => onExtra(extra.tab)}
                disabled={busy}
              >
                {extra.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="lang-plan-decks">
          <span className="muted">在学</span>
          {plan.activeDecks.length ? (
            plan.activeDecks.map((id) => (
              <span className="lang-plan-chip is-static" key={id}>
                {nameOf(id)}
              </span>
            ))
          ) : (
            <span className="muted">无</span>
          )}
          <button type="button" className="ghost small" onClick={onOpenDecks}>
            管理
          </button>
        </div>
      </div>

      <aside className="lang-plan-side" aria-label="今天进度">
        <h4>今天进度</h4>

        <div className="lang-plan-bar-row">
          <div className="lang-plan-bar-head">
            <span>复习</span>
            <b>
              {plan.today.reviewed} / {reviewTotal}
            </b>
          </div>
          <div
            className="lang-plan-bar"
            role="progressbar"
            aria-label="复习进度"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={reviewPercent}
          >
            <i style={{ width: `${reviewPercent}%` }} />
          </div>
          <small>{hasReview ? `还剩 ${review.total} 张到期` : '今天没有到期'}</small>
        </div>

        <div className="lang-plan-bar-row">
          <div className="lang-plan-bar-head">
            <span>新词</span>
            <b>
              {plan.today.newWords} / {newTotal}
            </b>
          </div>
          <div
            className="lang-plan-bar"
            role="progressbar"
            aria-label="新词进度"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={newPercent}
          >
            <i style={{ width: `${newPercent}%` }} />
          </div>
          <small>{hasNew ? `还剩 ${newWords.total} 个新词` : '新词已学完'}</small>
        </div>

        <div className="lang-plan-metrics lang-plan-metrics-two">
          <div className="lang-plan-metric">
            <span>连续</span>
            <b>{plan.today.streakDays} 天</b>
          </div>
          <div className="lang-plan-metric">
            <span>正确率</span>
            <b>{Math.round(plan.today.accuracy * 100)}%</b>
          </div>
        </div>

        <div className="lang-plan-side-decks">
          <span className="muted">分表</span>
          {workingDecks.length ? (
            workingDecks.map((item) => (
              <div className="lang-plan-deck-row" key={item.deck}>
                <span className="lang-plan-deck-name">{item.name}</span>
                <span className="lang-plan-deck-num">到期 {item.due}</span>
                <span className="lang-plan-deck-num">新 {item.new}</span>
              </div>
            ))
          ) : (
            <p className="muted">今天没有到期或新词</p>
          )}
        </div>
      </aside>
    </div>
  );
}

interface LibraryProps {
  decks: LanguageDeck[];
  busy: boolean;
  onSave: (id: string, patch: { state?: LanguageDeckState; weight?: number }) => void;
}

/**
 * 资料页：管词表（在学/暂停/归档 + 权重 + 词数），不做题。
 * 加词/导入/新建/词条搜索仍在“练习”页右栏，这里不重复一套。
 */
export function LibraryPanel({ decks, busy, onSave }: LibraryProps) {
  const visible = decks.filter((deck) => !deck.hidden && deck.kind !== 'phrase');
  const active = visible.filter((deck) => deck.state === 'active');
  return (
    <div className="lang-library">
      <div className="lang-library-head">
        <h3>资料（词表）</h3>
        <p className="muted">
          只有「在学」的词表会进今天的计划；新词按权重分——数字越大，这个表每天分到的新词越多
          （权重 3 比 1 多三倍，5 是上限）。现在在学 {active.length} 个，建议 ≤3。
          加词、导入、新建、词条搜索在「练习」页右栏。
        </p>
      </div>
      <ul className="lang-drawer-list">
        {visible.map((deck) => (
          <li key={deck.id} className={`lang-drawer-row is-${deck.state}`}>
            <div className="lang-drawer-name">
              <b>{deck.name}</b>
              <span className="muted">
                {deck.count} 词 · {STATE_LABEL[deck.state]}
                {deck.language === 'ja' ? ' · 日语' : ''}
              </span>
            </div>
            <select
              value={deck.state}
              aria-label={`${deck.name} 状态`}
              disabled={busy}
              onChange={(event) =>
                onSave(deck.id, { state: event.target.value as LanguageDeckState })
              }
            >
              <option value="active">在学</option>
              <option value="paused">暂停</option>
              <option value="archived">归档</option>
            </select>
            <label className="lang-drawer-weight" title="数字越大，每天分到的新词越多（3 比 1 多，5 是上限）">
              <span>新词权重</span>
              <input
                type="number"
                min={1}
                max={5}
                value={deck.weight}
                aria-label={`${deck.name} 新词权重，1 到 5，数字越大分到的新词越多`}
                title="数字越大，每天分到的新词越多（3 比 1 多，5 是上限）"
                disabled={busy || deck.state !== 'active'}
                onChange={(event) =>
                  onSave(deck.id, { weight: Number(event.target.value) || 1 })
                }
              />
            </label>
          </li>
        ))}
      </ul>
      <p className="muted lang-drawer-hint">
        新建/导入的词表默认“归档”，在这里点成「在学」才会进计划；暂停的词卡进度会保留。
        权重只影响“每天新词怎么分”，不影响复习；权重 3 比 1 多，5 是上限。
      </p>
    </div>
  );
}
