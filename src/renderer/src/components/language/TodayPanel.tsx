import type { LanguageDeck, LanguageDeckState, LanguagePlan } from '@shared/types';

interface TodayPanelProps {
  plan: LanguagePlan | null;
  loading: boolean;
  busy: boolean;
  onStart: (kind: 'review' | 'new' | 'course') => void;
  onOpenDecks: () => void;
}

const STATE_LABEL: Record<LanguageDeckState, string> = {
  active: '在学',
  paused: '暂停',
  archived: '归档',
};

/**
 * 外语房间的“今天”一屏：一句话交代 + 两个独立按钮 + 课程一行。
 * 只到这里为止——词表管理收进“学习内容”抽屉，不在首页出现。
 */
export function TodayPanel({ plan, loading, busy, onStart, onOpenDecks }: TodayPanelProps) {
  if (loading && !plan) {
    return <p className="notes-empty">正在算今天的计划…</p>;
  }
  if (!plan) {
    return <p className="notes-empty">还没读到计划；点“学习内容”先选一个在学词表。</p>;
  }
  const review = plan.review;
  const newWords = plan.newWords;
  const hasReview = review.total > 0;
  const hasNew = newWords.total > 0;
  const hasCourse = plan.course.length > 0;

  return (
    <div className="lang-plan-page">
      <p className="lang-plan-narration">{plan.narration}</p>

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
            className="primary lang-plan-start"
            onClick={() => onStart('review')}
            disabled={busy || !hasReview}
          >
            {hasReview ? `开始复习 ${review.total}` : '今天没有到期'}
          </button>
          <button
            type="button"
            className="ghost lang-plan-start"
            onClick={() => onStart('new')}
            disabled={busy || !hasNew}
          >
            {hasNew ? `学新词 ${newWords.total}` : '新词已学完'}
          </button>
        </div>
      )}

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

      <div className="lang-plan-foot">
        <span className="muted">
          今天已复习 {plan.today.reviewed} · 新学 {plan.today.newWords} · 连续 {plan.today.streakDays} 天 ·
          正确率 {Math.round(plan.today.accuracy * 100)}%
        </span>
        <button type="button" className="ghost small" onClick={onOpenDecks}>
          学习内容
        </button>
      </div>
    </div>
  );
}

interface DrawerProps {
  decks: LanguageDeck[];
  busy: boolean;
  onSave: (id: string, patch: { state?: LanguageDeckState; weight?: number }) => void;
  onClose: () => void;
}

/** “学习内容”抽屉：只管词表状态和权重，不放卡片、不放每日任务。 */
export function DeckPlanDrawer({ decks, busy, onSave, onClose }: DrawerProps) {
  const visible = decks.filter((deck) => !deck.hidden && deck.kind !== 'phrase');
  const active = visible.filter((deck) => deck.state === 'active');
  return (
    <div className="lang-drawer-backdrop">
      <aside className="lang-drawer" role="dialog" aria-label="学习内容">
        <div className="lang-drawer-head">
          <div>
            <h3>学习内容</h3>
            <p className="muted">
              只有「在学」的词表会进今天的计划；新词按权重分。在学 {active.length} 个，建议 ≤3。
            </p>
          </div>
          <button type="button" className="ghost small" onClick={onClose}>
            关闭
          </button>
        </div>
        <ul className="lang-drawer-list">
          {visible.map((deck) => (
            <li key={deck.id} className={`lang-drawer-row is-${deck.state}`}>
              <div className="lang-drawer-name">
                <b>{deck.name}</b>
                <span className="muted">
                  {deck.count} 词 · {STATE_LABEL[deck.state]}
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
              <label className="lang-drawer-weight">
                <span>权重</span>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={deck.weight}
                  aria-label={`${deck.name} 权重`}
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
        </p>
      </aside>
    </div>
  );
}
