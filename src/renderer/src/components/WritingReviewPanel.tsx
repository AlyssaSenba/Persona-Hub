import type { WritingGoalStats, WritingProjectDetail } from '@shared/types';

interface Props {
  detail: WritingProjectDetail;
  stats: WritingGoalStats | null;
  onClose: () => void;
}

export function WritingReviewPanel({ detail, stats, onClose }: Props) {
  const doneScenes = detail.scenes.filter((scene) => scene.status === 'done').length;
  const doneChapters = detail.chapters.filter((chapter) => chapter.status === 'done').length;
  const days = stats?.days ?? [];
  const maxWords = Math.max(1, ...days.map((day) => day.words), stats?.dailyGoal ?? 0);
  const goalDays = days.filter((day) => day.goalMet).length;
  const writingDays = days.filter((day) => day.words > 0).length;
  const goalPercent = stats?.dailyGoal
    ? Math.min(100, Math.round((stats.todayWords / stats.dailyGoal) * 100))
    : 0;

  return (
    <div
      className="writing-review-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="写作复盘"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="writing-review-panel">
        <header className="writing-review-head">
          <div>
            <h3>复盘 · {detail.project.title}</h3>
            <p className="muted">
              近 30 天 · {writingDays} 天动笔
              {stats?.dailyGoal ? ` · ${goalDays} 天达标` : ''}
            </p>
          </div>
          <button type="button" className="ghost small" onClick={onClose}>
            关闭
          </button>
        </header>

        <div className="writing-review-metrics">
          <div>
            <span>总字数</span>
            <strong>
              {detail.project.wordCount.toLocaleString('zh-CN')}
              {detail.project.targetWords
                ? ` / ${detail.project.targetWords.toLocaleString('zh-CN')}`
                : ''}
            </strong>
          </div>
          <div>
            <span>今日</span>
            <strong>
              {stats?.todayWords ?? 0}
              {stats?.dailyGoal ? ` / ${stats.dailyGoal}` : ''} 字
            </strong>
          </div>
          <div>
            <span>连续</span>
            <strong>{stats?.streak ?? 0} 天</strong>
          </div>
          <div>
            <span>完成场景</span>
            <strong>
              {doneScenes} / {detail.scenes.length}
            </strong>
          </div>
          <div>
            <span>完成章</span>
            <strong>
              {doneChapters} / {detail.chapters.length}
            </strong>
          </div>
        </div>

        {stats?.dailyGoal ? (
          <div className="writing-review-goal">
            <div className="writing-review-goal-label">
              <span>今日目标</span>
              <span>
                {stats.todayWords} / {stats.dailyGoal} 字 · {goalPercent}%
              </span>
            </div>
            <div className="writing-review-progress">
              <span style={{ width: `${goalPercent}%` }} />
            </div>
          </div>
        ) : null}

        <div className="writing-review-chart-wrap">
          <div className="writing-review-chart-head">
            <span>字数曲线</span>
            <span className="muted">每根柱子 = 当天新增字数</span>
          </div>
          <div className="writing-review-chart">
            {writingDays === 0 ? (
              <span className="writing-review-empty">
                还没有每日字数记录；导入的旧正文不计入曲线。
              </span>
            ) : null}
            {stats?.dailyGoal ? (
              <div
                className="writing-review-goal-line"
                style={{ bottom: `${(stats.dailyGoal / maxWords) * 100}%` }}
                title={`目标 ${stats.dailyGoal} 字`}
              />
            ) : null}
            {days.map((day) => (
              <div
                key={day.day}
                className={`writing-review-bar ${day.goalMet ? 'is-met' : ''}`}
                style={{ height: `${Math.max(2, (day.words / maxWords) * 100)}%` }}
                title={`${day.day}：${day.words} 字${day.goalMet ? ' · 达标' : ''}`}
              />
            ))}
          </div>
          <div className="writing-review-axis">
            <span>{days[0]?.day.slice(5) ?? ''}</span>
            <span>{days[Math.floor(days.length / 2)]?.day.slice(5) ?? ''}</span>
            <span>{days.at(-1)?.day.slice(5) ?? ''}</span>
          </div>
        </div>

        <p className="writing-review-hint">
          这里只统计字数、场景状态和目标，不评估正文好坏；不做修订记录。
        </p>
      </section>
    </div>
  );
}
