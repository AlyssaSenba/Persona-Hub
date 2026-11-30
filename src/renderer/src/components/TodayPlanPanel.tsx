import { Fragment, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  PlanCapacity,
  PlanDraft,
  PlanDraftItem,
  PlanDraftStage,
  PlanGoal,
  PlanItem,
  PlanStage,
  PlanStageDraft,
  PlanToday,
} from '@shared/types';

interface Props {
  onNotice: (text: string) => void;
}

const HORIZON_LABEL: Record<string, string> = {
  week: '本周',
  month: '这个月',
  long: '长期',
};

const AVAILABLE_OPTIONS = [30, 60, 90, 120, 180, 240];

function horizonLabel(value: string): string {
  return HORIZON_LABEL[value] ?? value;
}

function dateKey(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function shiftDate(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

function shortDate(value: string): string {
  const [, month, day] = value.split('-');
  return `${Number(month)}月${Number(day)}日`;
}

function itemCondition(
  type: PlanDraftItem['conditionType'],
  target: number,
  deckName?: string,
  groupLabel?: string,
): { label: string; short: string } {
  if (type === 'focus_minutes')
    return { label: `专注 ≥ ${target} 分钟`, short: `专注 ${target} 分钟` };
  if (type === 'language_reviews') {
    const name = deckName ? `${deckName} ` : '';
    const group = groupLabel ? `${groupLabel} ` : '';
    return { label: `${name}${group}复习 ≥ ${target} 张`, short: `${name}${group}复习 ${target} 张` };
  }
  if (type === 'language_new') {
    const name = deckName ? `${deckName} ` : '';
    const group = groupLabel ? `${groupLabel} ` : '';
    return { label: `${name}${group}新词 ≥ ${target} 个`, short: `${name}${group}新词 ${target} 个` };
  }
  return { label: '手动勾选', short: '手动' };
}

function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function currentStage(stages: PlanStage[], today: string): PlanStage | null {
  const live = stages
    .filter(
      (stage) => stage.status === 'active' && stage.startDate <= today && stage.endDate >= today,
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  return live.at(-1) ?? null;
}

function stageText(stages: PlanStage[], today: string): string {
  if (!stages.length) return '还没分阶段';
  const stage = currentStage(stages, today);
  if (!stage) return '阶段都结束或还没开始；确认一下下一阶段';
  const index = stages.findIndex((entry) => entry.id === stage.id) + 1;
  return `第 ${index}/${stages.length} 阶段「${stage.title}」${stage.focus ? ` · ${stage.focus}` : ''} · 到 ${stage.endDate}`;
}

function capacityDeckName(capacity: PlanCapacity | null | undefined, deckId?: string): string | undefined {
  if (!capacity || !deckId) return undefined;
  return capacity.languages.find((entry) => entry.deckId === deckId)?.name;
}

function capacityDeck(capacity: PlanCapacity | null | undefined, deckId?: string) {
  if (!capacity || !deckId) return undefined;
  return capacity.languages.find((entry) => entry.deckId === deckId);
}

/** 1 → 第一组（和服务端 `languageGroupLabel` 同一套映射；渲染进程不能 import 服务端代码）。 */
function groupNumberLabel(number: number): string {
  const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  if (!Number.isFinite(number) || number <= 0) return '未分组';
  if (number < 10) return `第${digits[number]}组`;
  if (number === 10) return '第十组';
  if (number < 20) return `第十${digits[number - 10]}组`;
  if (number < 100) {
    const tens = Math.floor(number / 10);
    const ones = number % 10;
    return `第${digits[tens]}十${ones ? digits[ones] : ''}组`;
  }
  return `第${number}组`;
}

function groupLabelFor(
  capacity: PlanCapacity | null | undefined,
  item: { conditionType: PlanDraftItem['conditionType']; conditionDeck?: string; conditionGroup?: number },
): string | undefined {
  const deck = capacityDeck(capacity, item.conditionDeck);
  if (!deck) return undefined;
  if (item.conditionType === 'language_reviews') {
    if (!item.conditionGroup) return undefined;
    return deck.reviewGroups.find((group) => group.number === item.conditionGroup)?.label;
  }
  if (item.conditionType === 'language_new') {
    // 待办里记的是“当时要背的组”；用今天的当前新组会给昨天的待办贴错组名（2.211 修）。
    if (!item.conditionGroup) return deck.newGroupLabel;
    return (
      deck.reviewGroups.find((group) => group.number === item.conditionGroup)?.label ??
      groupNumberLabel(item.conditionGroup)
    );
  }
  return undefined;
}

function completionHint(
  item: {
    conditionType: PlanDraftItem['conditionType'];
    conditionTarget: number;
    conditionDeck?: string;
    conditionGroup?: number;
  },
  deckName?: string,
  groupLabel?: string,
): string {
  if (item.conditionType === 'language_new') {
    const group = `${deckName ? `${deckName} ` : ''}${groupLabel ?? '今天这组'}`;
    return `怎么完成：去「外语」→「今天」点“学新词”，背完「${group}」（整组 ${item.conditionTarget} 个）；整组背完自动打勾，不要中途拆组。`;
  }
  if (item.conditionType === 'language_reviews') {
    const group = `${deckName ? `${deckName} ` : ''}${groupLabel ?? '对应词组'}`;
    return `怎么完成：去「外语」→「练习」→“复习往期”，选「${group}」整组复习（${item.conditionTarget} 张）；整组复习完自动打勾。`;
  }
  if (item.conditionType === 'focus_minutes') {
    return `怎么完成：去「专注」→「绑定任务」里选「今日专注待办 · 这条」，累计满 ${item.conditionTarget} 分钟自动打勾；不绑定就不算进这条。`;
  }
  return '怎么完成：做完后点右侧“完成”（手动勾选）。';
}

function stageRowsError(stages: PlanDraftStage[], today: string): string {
  for (const stage of stages) {
    if (stage.title.trim().length < 2) return '阶段名至少写 2 个字。';
    if (!stage.startDate || !stage.endDate) return '阶段起止日都要填。';
    if (stage.startDate < today) return `阶段「${stage.title}」开始日不能早于今天。`;
    if (stage.startDate > stage.endDate) return `阶段「${stage.title}」结束日不能早于开始日。`;
  }
  const byGoal = new Map<string, PlanDraftStage[]>();
  for (const stage of stages) {
    const list = byGoal.get(stage.goalId) ?? [];
    list.push(stage);
    byGoal.set(stage.goalId, list);
  }
  for (const list of byGoal.values()) {
    const sorted = [...list].sort((a, b) => a.startDate.localeCompare(b.startDate));
    for (let index = 1; index < sorted.length; index += 1) {
      const previous = sorted[index - 1];
      const current = sorted[index];
      if (previous && current && current.startDate <= previous.endDate) {
        return `阶段「${current.title}」和「${previous.title}」日期重叠了；一个目标同一时间只走一个阶段。`;
      }
    }
  }
  return '';
}

function draftStageError(draft: PlanDraft, today: string): string {
  return stageRowsError(draft.stages ?? [], today);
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
  const [available, setAvailable] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalHorizon, setGoalHorizon] = useState('week');
  const [openStageGoal, setOpenStageGoal] = useState('');
  const [stageForm, setStageForm] = useState({
    title: '',
    focus: '',
    startDate: dateKey(),
    endDate: shiftDate(30),
  });
  /** “AI 直接分”返回的阶段草稿；确认前不写库。 */
  const [stageAi, setStageAi] = useState<PlanStageDraft | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  /** 当天“已完成 / 已归档”段默认展开，用户自己收起时才折叠。 */
  const [archivedOpen, setArchivedOpen] = useState(true);
  /** 跨天历史：默认最近 30 天，可改范围再查。 */
  const [historyFrom, setHistoryFrom] = useState(shiftDate(-30));
  const [historyTo, setHistoryTo] = useState(shiftDate(-1));
  const [historyItems, setHistoryItems] = useState<PlanItem[] | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const snapshot = query.data ?? null;
  const loadError = query.error ? errorText(query.error) : '';
  const displayError = error || loadError;
  const today = snapshot?.date ?? dateKey();
  const stagesOf = (goalId: string): PlanStage[] =>
    (snapshot?.stages ?? [])
      .filter((stage) => stage.goalId === goalId)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const draftStage = (goalId?: string): PlanStage | undefined => {
    if (!goalId || !draft?.stages?.length) return undefined;
    const proposal = draft.stages.find((stage) => stage.goalId === goalId);
    if (!proposal) return undefined;
    return {
      id: `new:${goalId}`,
      goalId,
      index: 0,
      title: proposal.title,
      focus: proposal.focus,
      startDate: proposal.startDate,
      endDate: proposal.endDate,
      status: 'active',
      createdAt: '',
      updatedAt: '',
    };
  };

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
      const next = await window.lab.generatePlan({
        note: note.trim() || undefined,
        availableMinutes: available ? Number(available) : undefined,
      });
      setDraft(next);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function confirmDraft(): Promise<void> {
    if (!draft) return;
    const stageProblem = draftStageError(draft, today);
    if (stageProblem) {
      setError(stageProblem);
      return;
    }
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

  async function loadHistory(): Promise<void> {
    setHistoryError('');
    if (!historyFrom || !historyTo) {
      setHistoryError('先选开始和结束日期。');
      return;
    }
    if (historyFrom > historyTo) {
      setHistoryError('开始日期不能晚于结束日期。');
      return;
    }
    setHistoryBusy(true);
    try {
      const items = await window.lab.getPlanHistory(historyFrom, historyTo);
      setHistoryItems(items);
    } catch (reason) {
      setHistoryError(errorText(reason));
    } finally {
      setHistoryBusy(false);
    }
  }

  function updateDraftStage(
    index: number,
    patch: Partial<NonNullable<PlanDraft['stages']>[number]>,
  ): void {
    setDraft((current) => {
      if (!current?.stages) return current;
      return {
        ...current,
        stages: current.stages.map((stage, cursor) =>
          cursor === index ? { ...stage, ...patch } : stage,
        ),
      };
    });
  }

  function removeDraftStage(index: number): void {
    setDraft((current) => {
      if (!current?.stages) return current;
      return { ...current, stages: current.stages.filter((_, cursor) => cursor !== index) };
    });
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

  async function addStage(goalId: string): Promise<void> {
    const title = stageForm.title.trim();
    if (title.length < 2) {
      setError('阶段名至少写 2 个字。');
      return;
    }
    if (stageForm.startDate > stageForm.endDate) {
      setError('阶段结束日不能早于开始日。');
      return;
    }
    setBusy(`stage-${goalId}`);
    setError('');
    try {
      apply(
        await window.lab.createPlanStage({
          goalId,
          title,
          focus: stageForm.focus.trim() || undefined,
          startDate: stageForm.startDate,
          endDate: stageForm.endDate,
        }),
      );
      setStageForm({ title: '', focus: '', startDate: dateKey(), endDate: shiftDate(30) });
      onNotice('阶段已添加。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function finishStage(stage: PlanStage): Promise<void> {
    setBusy(stage.id);
    setError('');
    try {
      apply(await window.lab.setPlanStageStatus(stage.id, 'done'));
      onNotice('这个阶段已标完成。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function deleteStage(stage: PlanStage): Promise<void> {
    if (!window.confirm(`删除阶段「${stage.title}」？这个阶段安排过的今日待办不会删。`)) return;
    setBusy(stage.id);
    setError('');
    try {
      apply(await window.lab.deletePlanStage(stage.id));
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function generateStages(goal: PlanGoal): Promise<void> {
    setBusy(`ai-${goal.id}`);
    setError('');
    try {
      setStageAi(await window.lab.generatePlanStages(goal.id));
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  function updateStageAi(index: number, patch: Partial<PlanDraftStage>): void {
    setStageAi((current) =>
      current
        ? {
            ...current,
            stages: current.stages.map((stage, cursor) =>
              cursor === index ? { ...stage, ...patch } : stage,
            ),
          }
        : current,
    );
  }

  function removeStageAi(index: number): void {
    setStageAi((current) =>
      current
        ? { ...current, stages: current.stages.filter((_, cursor) => cursor !== index) }
        : current,
    );
  }

  async function saveStageAi(goal: PlanGoal): Promise<void> {
    if (!stageAi) return;
    const problem = stageRowsError(stageAi.stages, today);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(`save-ai-${goal.id}`);
    setError('');
    try {
      apply(await window.lab.savePlanStages(goal.id, stageAi.stages));
      setStageAi(null);
      onNotice(`「${goal.title}」的阶段已保存。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  if (query.isPending) {
    return <p className="hint">正在读取今日计划…</p>;
  }

  const capacity = draft?.capacity ?? snapshot?.capacity ?? null;
  const planItems = snapshot?.plan?.items ?? [];
  const openPlanItems = planItems.filter((item) => item.status === 'open');
  const archivedPlanItems = planItems.filter((item) => item.status !== 'open');
  // 未完成在前；已完成/跳过/回池放同一列表的“归档”段，重新安排也不会删它们。
  // 归档段可收起，但默认展开——完成记录不能被默认藏掉。
  const visiblePlanItems = archivedOpen
    ? [...openPlanItems, ...archivedPlanItems]
    : openPlanItems;
  const firstArchivedIndex = visiblePlanItems.findIndex((item) => item.status !== 'open');

  return (
    <div className="plan-panel">
      <section className="plan-goals">
        <header className="plan-head">
          <div>
            <h3>长期目标</h3>
            <p className="muted">
              每个目标可以分阶段；AI 只按“当前阶段”安排今天。也可以直接对他说“我想三个月内考到 6.5”。
            </p>
          </div>
        </header>
        {snapshot?.goals.length ? (
          <ul className="plan-goal-list">
            {snapshot.goals.map((goal) => {
              const stages = stagesOf(goal.id);
              const open = openStageGoal === goal.id;
              return (
                <li key={goal.id} className={`plan-goal ${goal.status}`}>
                  <div className="plan-goal-main">
                    <strong>{goal.title}</strong>
                    <small>
                      {horizonLabel(goal.horizon)}
                      {goal.why ? ` · ${goal.why}` : ''}
                      {goal.status === 'done' ? ' · 已完成' : goal.status === 'paused' ? ' · 暂停' : ''}
                    </small>
                    <small className="plan-stage-line">{stageText(stages, today)}</small>
                  </div>
                  <div className="plan-goal-actions">
                    <button
                      type="button"
                      className="ghost small"
                      aria-expanded={open}
                      onClick={() => {
                        setOpenStageGoal(open ? '' : goal.id);
                        setStageAi(null);
                        setStageForm({
                          title: '',
                          focus: '',
                          startDate: today,
                          endDate: shiftDate(30),
                        });
                      }}
                    >
                      {stages.length ? '阶段' : '分阶段'}
                    </button>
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
                  </div>
                  {open ? (
                    <div className="plan-stage-editor">
                      {stages.length ? (
                        <ul className="plan-stage-list">
                          {stages.map((stage, index) => {
                            const live = currentStage(stages, today);
                            return (
                              <li
                                key={stage.id}
                                className={`${stage.status}${live?.id === stage.id ? ' current' : ''}`}
                              >
                                <span>
                                  第 {index + 1} 阶段 · {stage.title}
                                  <small>
                                    {stage.startDate}–{stage.endDate}
                                    {stage.focus ? ` · ${stage.focus}` : ''}
                                    {stage.status === 'done' ? ' · 已完成' : ''}
                                    {live?.id === stage.id ? ' · 当前' : ''}
                                  </small>
                                </span>
                                <span className="plan-stage-actions">
                                  {stage.status === 'active' ? (
                                    <button
                                      type="button"
                                      className="ghost small"
                                      disabled={busy === stage.id}
                                      onClick={() => void finishStage(stage)}
                                    >
                                      完成
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    className="ghost small"
                                    disabled={busy === stage.id}
                                    onClick={() => void deleteStage(stage)}
                                  >
                                    删除
                                  </button>
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                      {stages.some((stage) => stage.status === 'active') ? null : (
                        <div className="plan-stage-empty-row">
                          <p className="muted">
                            {stages.length
                              ? `已有阶段都结束了。可以从 ${stages.at(-1)?.endDate ?? today} 之后接着让 AI 分下一批，也可以手加。`
                              : '还没有阶段。可以现在手加，也可以让 AI 直接分。'}
                          </p>
                          <button
                            type="button"
                            className="primary small"
                            disabled={busy === `ai-${goal.id}`}
                            onClick={() => void generateStages(goal)}
                          >
                            {busy === `ai-${goal.id}` ? 'AI 分阶段中…' : 'AI 直接分'}
                          </button>
                        </div>
                      )}
                      {stageAi?.goalId === goal.id ? (
                        <div className="plan-stage-ai">
                          <strong>AI 直接分的阶段（可改，确认后保存）</strong>
                          {stageAi.warnings.length ? (
                            <div className="plan-warnings" role="status">
                              <strong>有建议没采用：</strong>
                              <ul>
                                {stageAi.warnings.map((warning) => (
                                  <li key={warning}>{warning}</li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                          <ul className="plan-draft-stages">
                            {stageAi.stages.map((stage, index) => (
                              <li key={`ai-stage-${index}`} className="plan-draft-stage">
                                <div className="plan-draft-stage-head">
                                  <span>第 {index + 1} 阶段</span>
                                  <button
                                    type="button"
                                    className="ghost small"
                                    onClick={() => removeStageAi(index)}
                                  >
                                    移除
                                  </button>
                                </div>
                                <div className="plan-draft-stage-row">
                                  <input
                                    type="text"
                                    value={stage.title}
                                    maxLength={40}
                                    placeholder="阶段名"
                                    onChange={(event) =>
                                      updateStageAi(index, { title: event.target.value })
                                    }
                                  />
                                  <input
                                    type="text"
                                    value={stage.focus}
                                    maxLength={200}
                                    placeholder="这一阶段重点"
                                    onChange={(event) =>
                                      updateStageAi(index, { focus: event.target.value })
                                    }
                                  />
                                </div>
                                <div className="plan-draft-stage-row">
                                  <input
                                    type="date"
                                    value={stage.startDate}
                                    onChange={(event) =>
                                      updateStageAi(index, { startDate: event.target.value })
                                    }
                                  />
                                  <span>到</span>
                                  <input
                                    type="date"
                                    value={stage.endDate}
                                    onChange={(event) =>
                                      updateStageAi(index, { endDate: event.target.value })
                                    }
                                  />
                                </div>
                              </li>
                            ))}
                          </ul>
                          <div className="plan-stage-ai-actions">
                            <button
                              type="button"
                              className="primary small"
                              disabled={
                                busy === `save-ai-${goal.id}` || !stageAi.stages.length
                              }
                              onClick={() => void saveStageAi(goal)}
                            >
                              {busy === `save-ai-${goal.id}` ? '保存中…' : '保存这些阶段'}
                            </button>
                            <button
                              type="button"
                              className="ghost small"
                              disabled={busy === `ai-${goal.id}`}
                              onClick={() => void generateStages(goal)}
                            >
                              重新分
                            </button>
                            <button
                              type="button"
                              className="ghost small"
                              onClick={() => setStageAi(null)}
                            >
                              取消
                            </button>
                          </div>
                        </div>
                      ) : null}
                      {stageAi?.goalId === goal.id ? null : (
                        <div className="plan-stage-form">
                          <input
                            type="text"
                            value={stageForm.title}
                            maxLength={40}
                            placeholder="阶段名，例如：只读结构、不逐字翻译"
                          onChange={(event) =>
                            setStageForm((current) => ({ ...current, title: event.target.value }))
                          }
                        />
                        <input
                          type="text"
                          value={stageForm.focus}
                          maxLength={200}
                          placeholder="这一阶段的重点（一句话）"
                          onChange={(event) =>
                            setStageForm((current) => ({ ...current, focus: event.target.value }))
                          }
                        />
                        <div className="plan-stage-dates">
                          <input
                            type="date"
                            value={stageForm.startDate}
                            onChange={(event) =>
                              setStageForm((current) => ({
                                ...current,
                                startDate: event.target.value,
                              }))
                            }
                          />
                          <span>到</span>
                          <input
                            type="date"
                            value={stageForm.endDate}
                            onChange={(event) =>
                              setStageForm((current) => ({ ...current, endDate: event.target.value }))
                            }
                          />
                          <button
                            type="button"
                            className="ghost small"
                            disabled={busy === `stage-${goal.id}`}
                            onClick={() => void addStage(goal.id)}
                          >
                            加阶段
                          </button>
                        </div>
                      </div>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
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

      {capacity ? (
        <details className="plan-facts" open={!snapshot?.plan}>
          <summary>AI 这次能看到的真实情况（服务端统计）</summary>
          <ul>
            <li>今天已专注 {capacity.focusMinutes} 分钟。</li>
            {capacity.languages.length ? (
              capacity.languages.map((deck) => (
                <li key={deck.deckId}>
                  {deck.name}：已学 {deck.learned} 张，到期 {deck.due} 张；今天这组新词{' '}
                  {deck.newRoom} 个（{deck.newGroupLabel}，共 {deck.newGroupTotal} 张，还剩{' '}
                  {deck.newGroupRemaining} 张没学）；可整组复习：
                  {deck.reviewGroups.length
                    ? deck.reviewGroups
                        .map(
                          (group) =>
                            `${group.label}（共 ${group.total} 张，已学 ${group.learned}，到期 ${group.due}，今天已复习 ${group.todayReviewed}）`,
                        )
                        .join('；')
                    : '没有已学完的组'}
                  。今天已复习 {deck.todayReviewed} 张、学新词 {deck.todayNew} 个。
                </li>
              ))
            ) : (
              <li>没有在学的词汇表。</li>
            )}
            <li>
              过去 {capacity.recent.days} 天计划：完成 {capacity.recent.done}/
              {capacity.recent.total} 条，顺延 {capacity.recent.rolled} 次。
            </li>
          </ul>
          <p className="muted">
            这些数字会原样写进生成提示词。任务超出真实容量时，服务端会直接拦下并写明原因，不会保存一份做不到的计划。
          </p>
        </details>
      ) : null}

      <section className="plan-today">
        <header className="plan-head">
          <div>
            <h3>今日计划 · {snapshot?.date}</h3>
            <p className="muted">
              今日专注 {snapshot?.progress.focusMinutes ?? 0} 分钟 · 外语复习{' '}
              {snapshot?.progress.languageReviews ?? 0} 张 · 新词{' '}
              {snapshot?.progress.languageNew ?? 0} 个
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

        {!draft ? (
          <div className="plan-generate-row">
            <input
              type="text"
              value={note}
              maxLength={200}
              placeholder="可选：补充今天的情况，例如“下午有课，只有晚上 2 小时”"
              onChange={(event) => setNote(event.target.value)}
            />
            <label className="plan-available">
              今天可用
              <select value={available} onChange={(event) => setAvailable(event.target.value)}>
                <option value="">不确定</option>
                {AVAILABLE_OPTIONS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes} 分钟
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}

        {!draft && !snapshot?.plan ? (
          <div className="plan-empty">
            <p>今天还没有计划。</p>
            <p className="muted">
              让 AI 按长期目标的当前阶段、今天的日程和真实词卡容量安排 3–5 件具体的事；生成后可以先改再保存。
            </p>
          </div>
        ) : null}

        {!draft && snapshot?.plan ? (
          <>
            <p className="plan-brief">{snapshot.plan.brief}</p>
            {openPlanItems.length === 0 && archivedPlanItems.length ? (
              <p className="muted">今天没有未完成的待办；以下是已完成 / 已归档。</p>
            ) : null}
            <ul className="plan-item-list">
              {visiblePlanItems.map((item, itemIndex) => {
                const deck = capacityDeckName(capacity, item.conditionDeck);
                const groupLabel = groupLabelFor(capacity, item);
                const condition = itemCondition(
                  item.conditionType,
                  item.conditionTarget,
                  deck,
                  groupLabel,
                );
                const done = item.status === 'done';
                const rolled = item.status === 'rolled';
                const deckCapacity = capacityDeck(capacity, item.conditionDeck);
                const groupCapacity = item.conditionGroup
                  ? deckCapacity?.reviewGroups.find(
                      (group) => group.number === item.conditionGroup,
                    )
                  : undefined;
                const progressCount =
                  item.conditionType === 'language_reviews'
                    ? (groupCapacity?.todayReviewed ??
                      deckCapacity?.todayReviewed ??
                      snapshot?.progress.languageReviews ??
                      0)
                    : item.conditionType === 'language_new'
                      ? (deckCapacity?.todayNew ?? snapshot?.progress.languageNew ?? 0)
                      : 0;
                const stage = item.stageId
                  ? (snapshot?.stages.find((entry) => entry.id === item.stageId) ?? null)
                  : null;
                return (
                  <Fragment key={item.id}>
                    {itemIndex === firstArchivedIndex ? (
                      <li className="plan-archive-head">
                        <span>已完成 / 已归档（{archivedPlanItems.length}）</span>
                        <button
                          type="button"
                          className="ghost small"
                          aria-expanded={archivedOpen}
                          onClick={() => setArchivedOpen(false)}
                        >
                          收起
                        </button>
                      </li>
                    ) : null}
                    <li className={`plan-item ${item.status}`}>
                    <div className="plan-item-main">
                      <span className={`plan-check ${done ? 'done' : ''}`} aria-hidden="true">
                        {done ? '✓' : ''}
                      </span>
                      <div>
                        <strong>{item.title}</strong>
                        <small>
                          {condition.label}
                          {item.conditionType === 'focus_minutes'
                            ? ` · ${snapshot.progress.byItem?.[item.id] ?? 0}/${item.conditionTarget}`
                            : item.conditionType === 'language_reviews' ||
                                item.conditionType === 'language_new'
                              ? ` · ${progressCount}/${item.conditionTarget}`
                              : ''}
                          {item.rolloverCount ? ` · 顺延 ${item.rolloverCount} 次` : ''}
                          {item.taskId ? ' · 已在日程' : ''}
                          {stage ? ` · ${stage.title}` : ''}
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
                        {item.status === 'open' ? (
                          <small className="plan-how">
                            {completionHint(item, deck, groupLabel)}
                          </small>
                        ) : null}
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
                  </Fragment>
                );
              })}
              {!archivedOpen && archivedPlanItems.length ? (
                <li className="plan-archive-head">
                  <span>已完成 / 已归档（{archivedPlanItems.length}）· 已收起</span>
                  <button
                    type="button"
                    className="ghost small"
                    aria-expanded={archivedOpen}
                    onClick={() => setArchivedOpen(true)}
                  >
                    展开
                  </button>
                </li>
              ) : null}
            </ul>
            <div className="plan-note-row">
              <input
                type="text"
                value={note}
                maxLength={200}
                placeholder="想重新安排？可以补一句今天的情况"
                onChange={(event) => setNote(event.target.value)}
              />
              <label className="plan-available">
                今天可用
                <select value={available} onChange={(event) => setAvailable(event.target.value)}>
                  <option value="">不确定</option>
                  {AVAILABLE_OPTIONS.map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {minutes} 分钟
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </>
        ) : null}

        {!draft && (snapshot?.archive?.length ?? 0) ? (
          <details className="plan-history" open={!snapshot?.plan}>
            <summary>最近完成 / 已归档（过去 7 天） {snapshot?.archive?.length ?? 0}</summary>
            <ul className="plan-history-list">
              {(snapshot?.archive ?? []).map((item) => (
                <li key={item.id}>
                  <span className="plan-history-date">{shortDate(item.date)}</span>
                  <div>
                    <strong>{item.title}</strong>
                    <small>
                      {itemCondition(item.conditionType, item.conditionTarget).label}
                      {' · '}
                      {item.status === 'done'
                        ? '已完成'
                        : item.status === 'skipped'
                          ? '已跳过'
                          : '已回池'}
                      {item.status === 'done'
                        ? item.completionSource === 'auto'
                          ? '（自动判定）'
                          : '（手动确认）'
                        : ''}
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        {!draft ? (
          <details className="plan-history">
            <summary>查更早的计划记录</summary>
            <div className="plan-history-range">
              <input
                type="date"
                value={historyFrom}
                max={historyTo}
                onChange={(event) => setHistoryFrom(event.target.value)}
              />
              <span>到</span>
              <input
                type="date"
                value={historyTo}
                min={historyFrom}
                max={today}
                onChange={(event) => setHistoryTo(event.target.value)}
              />
              <button
                type="button"
                className="ghost small"
                disabled={historyBusy}
                onClick={() => void loadHistory()}
              >
                {historyBusy ? '查询中…' : '查询'}
              </button>
            </div>
            {historyError ? <div className="inline-error">{historyError}</div> : null}
            {historyItems === null ? (
              <p className="muted">默认查最近 30 天；一次最多 180 天。只读，不改任何记录。</p>
            ) : historyItems.length === 0 ? (
              <p className="muted">这段时间没有计划记录。</p>
            ) : (
              <ul className="plan-history-list">
                {historyItems.map((item) => (
                  <li key={item.id}>
                    <span className="plan-history-date">{shortDate(item.date)}</span>
                    <div>
                      <strong>{item.title}</strong>
                      <small>
                        {itemCondition(item.conditionType, item.conditionTarget).label}
                        {' · '}
                        {item.status === 'done'
                          ? '已完成'
                          : item.status === 'skipped'
                            ? '已跳过'
                            : item.status === 'rolled'
                              ? '已回池'
                              : '未完成'}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </details>
        ) : null}

        {draft ? (
          <div className="plan-draft">
            <p className="plan-brief">{draft.brief}</p>
            {draft.stages?.length ? (
              <div className="plan-stage-proposal">
                <strong>AI 建议把目标拆成这些阶段（可以直接改，保存计划时一起保存）</strong>
                <ul className="plan-draft-stages">
                  {draft.stages.map((stage, index) => {
                    const goal = snapshot?.goals.find((entry) => entry.id === stage.goalId);
                    return (
                      <li key={`${stage.goalId}-${index}`} className="plan-draft-stage">
                        <div className="plan-draft-stage-head">
                          <span>「{goal?.title ?? '目标'}」</span>
                          <button
                            type="button"
                            className="ghost small"
                            onClick={() => removeDraftStage(index)}
                          >
                            移除
                          </button>
                        </div>
                        <div className="plan-draft-stage-row">
                          <input
                            type="text"
                            value={stage.title}
                            maxLength={40}
                            placeholder="阶段名"
                            onChange={(event) =>
                              updateDraftStage(index, { title: event.target.value })
                            }
                          />
                          <input
                            type="text"
                            value={stage.focus}
                            maxLength={200}
                            placeholder="这一阶段重点"
                            onChange={(event) =>
                              updateDraftStage(index, { focus: event.target.value })
                            }
                          />
                        </div>
                        <div className="plan-draft-stage-row">
                          <input
                            type="date"
                            value={stage.startDate}
                            onChange={(event) =>
                              updateDraftStage(index, { startDate: event.target.value })
                            }
                          />
                          <span>到</span>
                          <input
                            type="date"
                            value={stage.endDate}
                            onChange={(event) =>
                              updateDraftStage(index, { endDate: event.target.value })
                            }
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            {draft.warnings?.length ? (
              <div className="plan-warnings" role="status">
                <strong>已按真实数据拦下 / 调整：</strong>
                <ul>
                  {draft.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <ul className="plan-item-list">
              {draft.items.map((item, index) => {
                const deck = capacityDeckName(capacity, item.conditionDeck);
                const groupLabel = groupLabelFor(capacity, item);
                const condition = itemCondition(
                  item.conditionType,
                  item.conditionTarget,
                  deck,
                  groupLabel,
                );
                const goal = snapshot?.goals.find((entry) => entry.id === item.goalId);
                const stage =
                  (item.stageId ? snapshot?.stages.find((entry) => entry.id === item.stageId) : null) ??
                  draftStage(item.goalId);
                return (
                  <li key={`${item.title}-${index}`} className="plan-item open">
                    <div className="plan-item-main">
                      <span className="plan-check" aria-hidden="true" />
                      <div>
                        <strong>{item.title}</strong>
                        <small>
                          {condition.label}
                          {goal ? ` · ${goal.title}` : ' · 没有挂目标'}
                          {stage ? ` · ${stage.title}` : ''}
                          {item.notes ? ` · ${item.notes}` : ''}
                        </small>
                        {item.basis ? <small className="plan-basis">依据：{item.basis}</small> : null}
                        <small className="plan-how">
                          {completionHint(item, deck, groupLabel)}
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
