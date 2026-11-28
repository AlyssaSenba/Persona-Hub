import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { PlanDraft, PlanDraftItem, PlanGoal, PlanToday } from '@shared/types';

interface Props {
  onNotice: (text: string) => void;
}

const HORIZON_LABEL: Record<string, string> = {
  week: '本周',
  month: '这个月',
  long: '长期',
};

function horizonLabel(value: string): string {
  return HORIZON_LABEL[value] ?? value;
}

function itemCondition(
  type: PlanDraftItem['conditionType'],
  target: number,
): { label: string; short: string } {
  if (type === 'focus_minutes') return { label: `专注 ≥ ${target} 分钟`, short: `专注 ${target} 分钟` };
  if (type === 'language_reviews')
    return { label: `外语复习 ≥ ${target} 张`, short: `外语 ${target} 张` };
  return { label: '手动勾选', short: '手动' };
}

function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function TodayPlanPanel({ onNotice }: Props) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['plan-today'],
    queryFn: () => window.lab.getPlanToday(),
    refetchInterval: 15_000,
  });
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [note, setNote] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalHorizon, setGoalHorizon] = useState('week');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const snapshot = query.data ?? null;
  const loadError = query.error ? errorText(query.error) : '';
  const displayError = error || loadError;

  function apply(next: PlanToday): void {
    queryClient.setQueryData(['plan-today'], next);
  }

  async function generate(): Promise<void> {
    setError('');
    setDraft(null);
    if (!snapshot?.goals.some((goal) => goal.status === 'active')) {
      setError('先建一个长期目标，AI 才能按目标安排今天。');
      return;
    }
    setBusy('generate');
    try {
      const next = await window.lab.generatePlan({ note: note.trim() || undefined });
      setDraft(next);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function confirmDraft(): Promise<void> {
    if (!draft) return;
    setBusy('confirm');
    setError('');
    try {
      const next = await window.lab.confirmPlan(draft);
      apply(next);
      setDraft(null);
      onNotice('今日计划已保存。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function complete(id: string): Promise<void> {
    setBusy(id);
    setError('');
    try {
      apply(await window.lab.completePlanItem(id));
      onNotice('完成一件。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function schedule(id: string): Promise<void> {
    setBusy(id);
    setError('');
    try {
      apply(await window.lab.schedulePlanItem(id));
      onNotice('已放进日程（今天 20:00）。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function skip(id: string): Promise<void> {
    setBusy(id);
    setError('');
    try {
      apply(await window.lab.skipPlanItem(id));
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function addGoal(): Promise<void> {
    const title = goalTitle.trim();
    if (title.length < 2) {
      setError('目标至少写 2 个字。');
      return;
    }
    setBusy('goal');
    setError('');
    try {
      apply(
        await window.lab.createPlanGoal({
          title,
          horizon: goalHorizon,
        }),
      );
      setGoalTitle('');
      onNotice('长期目标已添加。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function setGoalStatus(goal: PlanGoal, status: 'active' | 'done'): Promise<void> {
    setBusy(goal.id);
    setError('');
    try {
      apply(await window.lab.setPlanGoalStatus(goal.id, status));
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  if (query.isPending) {
    return <p className="hint">正在读取今日计划…</p>;
  }

  return (
    <div className="plan-panel">
      <section className="plan-goals">
        <header className="plan-head">
          <div>
            <h3>长期目标</h3>
            <p className="muted">AI 按这些目标安排今天；也可以直接对他说“我想三个月内考到 6.5”。</p>
          </div>
        </header>
        {snapshot?.goals.length ? (
          <ul className="plan-goal-list">
            {snapshot.goals.map((goal) => (
              <li key={goal.id} className={`plan-goal ${goal.status}`}>
                <div>
                  <strong>{goal.title}</strong>
                  <small>
                    {horizonLabel(goal.horizon)}
                    {goal.why ? ` · ${goal.why}` : ''}
                    {goal.status === 'done' ? ' · 已完成' : goal.status === 'paused' ? ' · 暂停' : ''}
                  </small>
                </div>
                {goal.status === 'active' ? (
                  <button
                    type="button"
                    className="ghost small"
                    disabled={busy === goal.id}
                    onClick={() => void setGoalStatus(goal, 'done')}
                  >
                    完成
                  </button>
                ) : goal.status === 'done' ? (
                  <button
                    type="button"
                    className="ghost small"
                    disabled={busy === goal.id}
                    onClick={() => void setGoalStatus(goal, 'active')}
                  >
                    恢复
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">还没有长期目标。先加一个，或者让 AI 帮你定。</p>
        )}
        <div className="plan-goal-form">
          <input
            type="text"
            value={goalTitle}
            maxLength={80}
            placeholder="例如：三个月内考到雅思 6.5"
            onChange={(event) => setGoalTitle(event.target.value)}
          />
          <select value={goalHorizon} onChange={(event) => setGoalHorizon(event.target.value)}>
            <option value="week">本周</option>
            <option value="month">这个月</option>
            <option value="long">长期</option>
          </select>
          <button
            type="button"
            className="ghost small"
            onClick={() => void addGoal()}
            disabled={busy === 'goal'}
          >
            加目标
          </button>
        </div>
      </section>

      <section className="plan-today">
        <header className="plan-head">
          <div>
            <h3>今日计划 · {snapshot?.date}</h3>
            <p className="muted">
              今日专注 {snapshot?.progress.focusMinutes ?? 0} 分钟 · 外语复习{' '}
              {snapshot?.progress.languageReviews ?? 0} 张
            </p>
          </div>
          {!draft ? (
            <button
              type="button"
              className="primary small"
              disabled={busy === 'generate'}
              onClick={() => void generate()}
            >
              {busy === 'generate'
                ? '安排中…'
                : snapshot?.plan
                  ? '重新安排今天'
                  : '让 AI 安排今天'}
            </button>
          ) : null}
        </header>

        {!draft && !snapshot?.plan ? (
          <div className="plan-empty">
            <p>今天还没有计划。</p>
            <p className="muted">
              让 AI 按长期目标、今天的日程和可用时间安排 3–5 件具体的事；生成后可以先改再保存。
            </p>
            <input
              type="text"
              value={note}
              maxLength={200}
              placeholder="可选：补充今天的情况，例如“下午有课，只有晚上 2 小时”"
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        ) : null}

        {!draft && snapshot?.plan ? (
          <>
            <p className="plan-brief">{snapshot.plan.brief}</p>
            <ul className="plan-item-list">
              {snapshot.plan.items.map((item) => {
                const condition = itemCondition(item.conditionType, item.conditionTarget);
                const done = item.status === 'done';
                const rolled = item.status === 'rolled';
                return (
                  <li key={item.id} className={`plan-item ${item.status}`}>
                    <div className="plan-item-main">
                      <span className={`plan-check ${done ? 'done' : ''}`} aria-hidden="true">
                        {done ? '✓' : ''}
                      </span>
                      <div>
                        <strong>{item.title}</strong>
                        <small>
                          {condition.label}
                          {item.conditionType === 'focus_minutes'
                            ? ` · ${snapshot.progress.focusMinutes}/${item.conditionTarget}`
                            : item.conditionType === 'language_reviews'
                              ? ` · ${snapshot.progress.languageReviews}/${item.conditionTarget}`
                              : ''}
                          {item.rolloverCount
                            ? ` · 顺延 ${item.rolloverCount} 次`
                            : ''}
                          {item.taskId ? ' · 已在日程' : ''}
                          {done
                            ? item.completionSource === 'auto'
                              ? ' · 自动判定完成'
                              : ' · 你确认完成'
                            : item.status === 'skipped'
                              ? ' · 已跳过'
                              : rolled
                                ? ' · 已回池'
                                : ''}
                        </small>
                      </div>
                    </div>
                    {item.status === 'open' ? (
                      <div className="plan-item-actions">
                        {item.conditionType === 'manual' ? (
                          <button
                            type="button"
                            className="primary small"
                            disabled={busy === item.id}
                            onClick={() => void complete(item.id)}
                          >
                            完成
                          </button>
                        ) : null}
                        {!item.taskId ? (
                          <button
                            type="button"
                            className="ghost small"
                            disabled={busy === item.id}
                            onClick={() => void schedule(item.id)}
                          >
                            放进日程
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="ghost small"
                          disabled={busy === item.id}
                          onClick={() => void skip(item.id)}
                        >
                          跳过
                        </button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <div className="plan-note-row">
              <input
                type="text"
                value={note}
                maxLength={200}
                placeholder="想重新安排？可以补一句今天的情况"
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
          </>
        ) : null}

        {draft ? (
          <div className="plan-draft">
            <p className="plan-brief">{draft.brief}</p>
            <ul className="plan-item-list">
              {draft.items.map((item, index) => {
                const condition = itemCondition(item.conditionType, item.conditionTarget);
                const goal = snapshot?.goals.find((entry) => entry.id === item.goalId);
                return (
                  <li key={`${item.title}-${index}`} className="plan-item open">
                    <div className="plan-item-main">
                      <span className="plan-check" aria-hidden="true" />
                      <div>
                        <strong>{item.title}</strong>
                        <small>
                          {condition.label}
                          {goal ? ` · ${goal.title}` : ''}
                          {item.notes ? ` · ${item.notes}` : ''}
                        </small>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() =>
                        setDraft((current) =>
                          current
                            ? {
                                ...current,
                                items: current.items.filter((_, cursor) => cursor !== index),
                              }
                            : current,
                        )
                      }
                    >
                      移除
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="plan-draft-actions">
              <button
                type="button"
                className="primary"
                disabled={busy === 'confirm' || !draft.items.length}
                onClick={() => void confirmDraft()}
              >
                {busy === 'confirm' ? '保存中…' : '保存这份计划'}
              </button>
              <button type="button" className="ghost" onClick={() => setDraft(null)}>
                取消
              </button>
              <button
                type="button"
                className="ghost"
                disabled={busy === 'generate'}
                onClick={() => void generate()}
              >
                重新生成
              </button>
            </div>
          </div>
        ) : null}

        {displayError ? <div className="inline-error">{displayError}</div> : null}
      </section>
    </div>
  );
}
