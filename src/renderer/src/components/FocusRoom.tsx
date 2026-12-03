import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FOCUS_PRESET_TASKS } from '@shared/focus';
import type {
  FocusPhase,
  FocusSession,
  FocusSnapshot,
  PlanItem,
  ScheduleTask,
} from '@shared/types';
import { useFocusPrefs } from '../store/focusPrefs';

interface Props {
  onNotice: (text: string) => void;
}

/** 下拉框里的值：preset:学习 / task:<id> / plan:<今日待办 id>，空串表示不绑定。 */
const PRESET_PREFIX = 'preset:';
const TASK_PREFIX = 'task:';
const PLAN_PREFIX = 'plan:';

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  const pad = (value: number): string => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${pad(minutes)}:${pad(rest)}`;
}

function formatMinutes(seconds: number): string {
  const minutes = Math.round(Math.max(0, seconds) / 60);
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} 小时 ${rest} 分` : `${hours} 小时`;
}

function statusLabel(session: FocusSession): string {
  if (session.status === 'running') return '进行中';
  if (session.status === 'paused') return '暂停中';
  if (session.status === 'abandoned') return '已放弃';
  return '已完成';
}

function phaseLabel(phase: FocusPhase | undefined): string {
  if (phase === 'short_break') return '短休';
  if (phase === 'long_break') return '长休';
  return '工作';
}

/** 番茄钟阶段进度文案：第 2/4 轮 · 工作。 */
function pomodoroPhaseText(session: FocusSession | null, rounds: number): string {
  if (!session?.cycleId) return '';
  return `第 ${session.roundIndex ?? 1}/${rounds} 轮 · ${phaseLabel(session.phase)}`;
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function FocusRoom({ onNotice }: Props) {
  const queryClient = useQueryClient();
  const focusQuery = useQuery({
    queryKey: ['focus'],
    queryFn: () => window.lab.getFocus(),
    refetchInterval: 5000,
  });
  const scheduleQuery = useQuery({
    queryKey: ['schedule'],
    queryFn: () => window.lab.getSchedule(),
    staleTime: 30_000,
  });
  // 今天的“专注 ≥N 分钟”待办：绑定后这段专注只算这条待办。
  const planQuery = useQuery({
    queryKey: ['plan-today'],
    queryFn: () => window.lab.getPlanToday(),
    staleTime: 15_000,
  });
  const snapshot = focusQuery.data ?? null;
  const tasks: ScheduleTask[] = scheduleQuery.data?.tasks ?? [];
  const focusPlanItems = useMemo(
    () =>
      (planQuery.data?.plan?.items ?? []).filter(
        (item) =>
          item.status === 'open' &&
          (item.conditionType === 'focus_minutes' || item.conditionType === 'manual'),
      ),
    [planQuery.data],
  );
  const kind = useFocusPrefs((state) => state.kind);
  const setKind = useFocusPrefs((state) => state.setKind);
  const minutes = useFocusPrefs((state) => state.minutes);
  const setMinutes = useFocusPrefs((state) => state.setMinutes);
  const binding = useFocusPrefs((state) => state.binding);
  const setBinding = useFocusPrefs((state) => state.setBinding);
  const pomodoro = useFocusPrefs((state) => state.pomodoro);
  const setPomodoro = useFocusPrefs((state) => state.setPomodoro);
  const [clock, setClock] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState<FocusSession | null>(null);
  const [suggestTask, setSuggestTask] = useState<ScheduleTask | null>(null);
  const [suggestPlanItem, setSuggestPlanItem] = useState<PlanItem | null>(null);
  const previousActiveRef = useRef<FocusSession | null>(null);
  const handledWorkRef = useRef<Set<string>>(new Set());

  // 会话从“有”变“无”时，找 2 分钟内结束且 ≥60 秒的会话，弹完成提示。
  useEffect(() => {
    const next = focusQuery.data;
    if (!next) return;
    if (previousActiveRef.current && !next.active) {
      const last = next.recent.find(
        (session) =>
          session.status === 'completed' &&
          session.elapsedSec >= 60 &&
          session.endedAt &&
          Date.now() - Date.parse(session.endedAt) < 120_000,
      );
      if (last) {
        setFinished(last);
        setSuggestTask(
          last.taskId
            ? tasks.find((task) => task.id === last.taskId && task.status === 'open') ?? null
            : null,
        );
      }
    }
    previousActiveRef.current = next.active;
  }, [focusQuery.data, tasks]);

  // 番茄钟是自动流转的：工作段结束时 next.active 已经是休息段，不会走上面“变空”的分支。
  // 这里单独找“刚完成、还没处理过”的工作段，弹出同样的完成提示与任务确认。
  useEffect(() => {
    const next = focusQuery.data;
    if (!next?.pomodoro) return;
    const lastWork = next.recent.find(
      (session) =>
        session.phase === 'work' &&
        session.status === 'completed' &&
        session.elapsedSec >= 60 &&
        session.endedAt &&
        Date.now() - Date.parse(session.endedAt) < 120_000 &&
        !handledWorkRef.current.has(session.id),
    );
    if (!lastWork) return;
    handledWorkRef.current.add(lastWork.id);
    setFinished(lastWork);
    setSuggestTask(
      lastWork.taskId
        ? tasks.find((task) => task.id === lastWork.taskId && task.status === 'open') ?? null
        : null,
    );
  }, [focusQuery.data, tasks]);

  useEffect(() => {
    if (!focusQuery.error) return;
    onNotice(
      focusQuery.error instanceof Error ? focusQuery.error.message : String(focusQuery.error),
    );
  }, [focusQuery.error, onNotice]);

  // 绑定存在本地：昨天选过的计划项/任务今天可能已经完成或删了。
  // 留着旧值会让“开始专注”直接报错，所以选项里没有了就清空。
  useEffect(() => {
    if (!binding) return;
    const valid = binding.startsWith(PLAN_PREFIX)
      ? focusPlanItems.some((item) => item.id === binding.slice(PLAN_PREFIX.length))
      : binding.startsWith(TASK_PREFIX)
        ? tasks.some(
            (task) => task.id === binding.slice(TASK_PREFIX.length) && task.status === 'open',
          )
        : true;
    if (!valid) setBinding('');
  }, [binding, focusPlanItems, tasks, setBinding]);

  const activeStatus = snapshot?.active?.status ?? null;
  useEffect(() => {
    // 没有进行中的会话就不用每秒重渲染整页；运行中才走秒表。
    if (!activeStatus) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeStatus]);

  const active = snapshot?.active ?? null;
  const baseNow = snapshot ? Date.parse(snapshot.serverNow) : Date.now();
  const elapsed = active
    ? active.elapsedSec +
      (active.status === 'running' ? Math.max(0, Math.floor((clock - baseNow) / 1000)) : 0)
    : 0;
  const plannedRemaining = active?.plannedSec ? Math.max(0, active.plannedSec - elapsed) : 0;
  const running = active?.status === 'running';
  const openTasks = useMemo(() => tasks.filter((task) => task.status === 'open'), [tasks]);

  async function mutate(action: () => Promise<FocusSnapshot>, success: string): Promise<void> {
    setBusy(true);
    try {
      const next = await action();
      previousActiveRef.current = next.active;
      queryClient.setQueryData(['focus'], next);
      setFinished(null);
      onNotice(success);
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function start(): Promise<void> {
    const planItemId = binding.startsWith(PLAN_PREFIX)
      ? binding.slice(PLAN_PREFIX.length)
      : undefined;
    const planItem = planItemId ? focusPlanItems.find((item) => item.id === planItemId) : undefined;
    if (planItemId && !planItem) {
      onNotice('这条今日待办已经完成或不存在了，换一条再开始。');
      return;
    }
    const taskId = binding.startsWith(TASK_PREFIX)
      ? binding.slice(TASK_PREFIX.length)
      : undefined;
    const taskTitle = binding.startsWith(PRESET_PREFIX)
      ? binding.slice(PRESET_PREFIX.length)
      : undefined;
    if (kind === 'pomodoro') {
      const workSec = Math.max(1, Math.round(pomodoro.work)) * 60;
      const shortBreakSec = Math.max(1, Math.round(pomodoro.shortBreak)) * 60;
      const longBreakSec = Math.max(1, Math.round(pomodoro.longBreak)) * 60;
      const rounds = Math.max(2, Math.min(8, Math.round(pomodoro.rounds)));
      await mutate(
        () =>
          window.lab.startFocus({
            kind: 'pomodoro',
            taskId,
            taskTitle,
            planItemId,
            pomodoro: { workSec, shortBreakSec, longBreakSec, rounds },
          }),
        `番茄钟：工作 ${pomodoro.work} 分钟，休息 ${pomodoro.shortBreak} 分钟，${rounds} 轮后长休 ${pomodoro.longBreak} 分钟。`,
      );
      return;
    }
    const plannedSec = kind === 'countdown' ? Math.max(1, Math.round(minutes)) * 60 : undefined;
    await mutate(
      () =>
        window.lab.startFocus({
          kind,
          plannedSec,
          taskId,
          taskTitle,
          planItemId,
        }),
      planItem
        ? `开始专注：${planItem.title}。`
        : kind === 'countdown'
          ? `开始 ${minutes} 分钟专注。`
          : '开始正计时。',
    );
  }

  async function skipPhase(): Promise<void> {
    if (!window.confirm('跳过这个阶段？这一段不计入完成统计。')) return;
    await mutate(() => window.lab.skipFocusPhase(), '已跳到下一阶段。');
  }

  async function finish(): Promise<void> {
    setBusy(true);
    try {
      const result = await window.lab.finishFocus({});
      previousActiveRef.current = result.state.active;
      queryClient.setQueryData(['focus'], result.state);
      setFinished(result.finished);
      void queryClient.invalidateQueries({ queryKey: ['plan-today'] });
      if (result.finished?.taskId && result.finished.elapsedSec >= 60) {
        const task = tasks.find((item) => item.id === result.finished?.taskId && item.status === 'open');
        setSuggestTask(task ?? null);
      } else {
        setSuggestTask(null);
      }
      const attributed = result.finished?.planItemId
        ? (planQuery.data?.plan?.items ?? []).find(
            (item) => item.id === result.finished?.planItemId,
          )
        : null;
      // 手动待办没有自动条件：专注结束只提醒，确认后才勾掉。
      if (attributed && attributed.status === 'open' && attributed.conditionType === 'manual') {
        setSuggestPlanItem(attributed);
      } else {
        setSuggestPlanItem(null);
      }
      onNotice(attributed ? `这一段记在「${attributed.title}」里了。` : '这一段记下了。');
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function abandon(): Promise<void> {
    if (!window.confirm('放弃这一段？不会计入完成统计。')) return;
    setBusy(true);
    try {
      const result = await window.lab.finishFocus({ abandon: true });
      previousActiveRef.current = result.state.active;
      queryClient.setQueryData(['focus'], result.state);
      setFinished(null);
      setSuggestTask(null);
      setSuggestPlanItem(null);
      onNotice('这一段已放弃。');
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function completeSuggestedTask(): Promise<void> {
    if (!suggestTask) return;
    try {
      await window.lab.updateTask({ id: suggestTask.id, status: 'done' });
      onNotice('任务已完成。');
      setSuggestTask(null);
      setBinding('');
      await queryClient.invalidateQueries({ queryKey: ['focus'] });
      await queryClient.invalidateQueries({ queryKey: ['schedule'] });
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    }
  }

  async function completeSuggestedPlanItem(): Promise<void> {
    if (!suggestPlanItem) return;
    try {
      await window.lab.completePlanItem(suggestPlanItem.id);
      onNotice('待办已完成。');
      setSuggestPlanItem(null);
      setBinding('');
      await queryClient.invalidateQueries({ queryKey: ['plan-today'] });
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    }
  }

  if (!snapshot) {
    return (
      <div className="room">
        <div className="room-inner">
          <p className="hint">正在读取专注状态…</p>
        </div>
      </div>
    );
  }

  const progress = active?.plannedSec
    ? Math.min(100, Math.round((elapsed / active.plannedSec) * 100))
    : 0;
  const maxTaskSec = Math.max(1, ...snapshot.taskStats.map((task) => task.weekSec));

  return (
    <div className="room">
      <div className="room-inner">
        <section className="focus-hero">
          <div className="segmented" role="tablist" aria-label="计时类型">
            <button
              type="button"
              className={kind === 'countdown' ? 'on' : ''}
              onClick={() => setKind('countdown')}
              disabled={Boolean(active)}
            >
              倒计时
            </button>
            <button
              type="button"
              className={kind === 'countup' ? 'on' : ''}
              onClick={() => setKind('countup')}
              disabled={Boolean(active)}
            >
              正计时
            </button>
            <button
              type="button"
              className={kind === 'pomodoro' ? 'on' : ''}
              onClick={() => setKind('pomodoro')}
              disabled={Boolean(active)}
            >
              番茄钟
            </button>
          </div>

          <div className="focus-clock">
            {active
              ? formatClock(active.kind === 'countup' ? elapsed : plannedRemaining)
              : formatClock(
                  kind === 'pomodoro'
                    ? pomodoro.work * 60
                    : kind === 'countdown'
                      ? minutes * 60
                      : 0,
                )}
          </div>
          <p className="focus-sub">
            {active
              ? `${
                  active.cycleId
                    ? `番茄钟 · ${pomodoroPhaseText(active, snapshot.pomodoro?.rounds ?? pomodoro.rounds)} · ${
                        running ? '进行中' : '暂停中'
                      }`
                    : running
                      ? '正在专注'
                      : '暂停中'
                }${active.taskTitle ? ` · ${active.taskTitle}` : ''} · 已 ${formatMinutes(elapsed)}`
              : kind === 'pomodoro'
                ? '工作 → 短休自动循环，每几轮后长休；到点会推送气泡。电脑睡眠或关掉应用时会自动停下，不会补算。'
                : kind === 'countdown'
                  ? '到点会自动结束；切页面、最小化都按绝对时间算。'
                  : '想停就停，结束时会记下实际时长。'}
          </p>

          {active?.plannedSec ? (
            <div
              className="progress-track"
              role="progressbar"
              aria-label="专注进度"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress)}
            >
              <div className="progress-fill" style={{ width: `${progress}%` }} />
            </div>
          ) : null}

          {!active ? (
            <div className="focus-setup">
              {kind === 'countdown' ? (
                <div className="preset-row">
                  {[15, 25, 50].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`preset ${minutes === preset ? 'on' : ''}`}
                      onClick={() => setMinutes(preset)}
                    >
                      {preset} 分钟
                    </button>
                  ))}
                  <label className="inline-field">
                    <span>自定义</span>
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={minutes}
                      onChange={(event) =>
                        setMinutes(Math.min(240, Math.max(1, Number(event.target.value) || 1)))
                      }
                    />
                  </label>
                </div>
              ) : null}
              {kind === 'pomodoro' ? (
                <div className="preset-row pomodoro-setup">
                  <label className="inline-field">
                    <span>工作</span>
                    <input
                      type="number"
                      min={1}
                      max={120}
                      value={pomodoro.work}
                      onChange={(event) =>
                        setPomodoro({
                          work: Math.min(120, Math.max(1, Number(event.target.value) || 1)),
                        })
                      }
                    />
                    <small>分钟</small>
                  </label>
                  <label className="inline-field">
                    <span>短休</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={pomodoro.shortBreak}
                      onChange={(event) =>
                        setPomodoro({
                          shortBreak: Math.min(30, Math.max(1, Number(event.target.value) || 1)),
                        })
                      }
                    />
                    <small>分钟</small>
                  </label>
                  <label className="inline-field">
                    <span>长休</span>
                    <input
                      type="number"
                      min={5}
                      max={60}
                      value={pomodoro.longBreak}
                      onChange={(event) =>
                        setPomodoro({
                          longBreak: Math.min(60, Math.max(5, Number(event.target.value) || 5)),
                        })
                      }
                    />
                    <small>分钟</small>
                  </label>
                  <label className="inline-field">
                    <span>轮数</span>
                    <input
                      type="number"
                      min={2}
                      max={8}
                      value={pomodoro.rounds}
                      onChange={(event) =>
                        setPomodoro({
                          rounds: Math.min(8, Math.max(2, Number(event.target.value) || 2)),
                        })
                      }
                    />
                    <small>轮后长休</small>
                  </label>
                </div>
              ) : null}
              <div className="focus-start-row">
                <div className="task-pick">
                  <label className="inline-field">
                    <span>绑定任务（可选）</span>
                    <select value={binding} onChange={(event) => setBinding(event.target.value)}>
                      <option value="">不绑定</option>
                      {focusPlanItems.length > 0 ? (
                        <optgroup label="今日待办">
                          {focusPlanItems.map((item) => (
                            <option key={item.id} value={`${PLAN_PREFIX}${item.id}`}>
                              {item.title}
                              {item.conditionType === 'focus_minutes'
                                ? ` · 专注 ${item.conditionTarget} 分钟`
                                : ' · 手动'}
                            </option>
                          ))}
                        </optgroup>
                      ) : null}
                      <optgroup label="常用">
                        {FOCUS_PRESET_TASKS.map((preset) => (
                          <option key={preset} value={`${PRESET_PREFIX}${preset}`}>
                            {preset}
                          </option>
                        ))}
                      </optgroup>
                      {openTasks.length > 0 ? (
                        <optgroup label="日程待办">
                          {openTasks.map((task) => (
                            <option key={task.id} value={`${TASK_PREFIX}${task.id}`}>
                              {task.title}
                            </option>
                          ))}
                        </optgroup>
                      ) : null}
                    </select>
                  </label>
                  <small className="task-pick-note">
                    {focusPlanItems.length > 0
                      ? '选“今日待办”后，专注会记到那条待办上；手动待办结束后会问要不要勾完成。'
                      : openTasks.length > 0
                        ? '常用任务不用建待办；日程待办结束后会问要不要完成。'
                        : '日程里还没有待办：先选常用任务，或到日程里新建。'}
                  </small>
                </div>
                <button type="button" className="primary" onClick={() => void start()} disabled={busy}>
                  {kind === 'pomodoro' ? '开始番茄钟' : '开始专注'}
                </button>
              </div>
            </div>
          ) : (
            <div className="focus-running-actions">
              {running ? (
                <button
                  type="button"
                  className="ghost"
                  onClick={() => void mutate(() => window.lab.pauseFocus(), '已暂停。')}
                  disabled={busy}
                >
                  暂停
                </button>
              ) : (
                <button
                  type="button"
                  className="primary"
                  onClick={() => void mutate(() => window.lab.resumeFocus(), '继续。')}
                  disabled={busy}
                >
                  继续
                </button>
              )}
              {active?.cycleId ? (
                <button
                  type="button"
                  className="ghost"
                  onClick={() => void skipPhase()}
                  disabled={busy}
                >
                  跳过本段
                </button>
              ) : null}
              <button type="button" className="primary" onClick={() => void finish()} disabled={busy}>
                {active?.cycleId ? '结束循环' : '结束'}
              </button>
              <button type="button" className="danger" onClick={() => void abandon()} disabled={busy}>
                放弃
              </button>
            </div>
          )}
        </section>

        <div className="stats-row">
          <div className="stat-card">
            <span>今天</span>
            <strong>{formatMinutes(snapshot.stats.todaySec)}</strong>
            <small>{snapshot.stats.todaySessions} 段</small>
          </div>
          <div className="stat-card">
            <span>本周</span>
            <strong>{formatMinutes(snapshot.stats.weekSec)}</strong>
            <small>{snapshot.stats.weekSessions} 段</small>
          </div>
          <div className="stat-card">
            <span>连续</span>
            <strong>{snapshot.stats.streakDays} 天</strong>
            <small>有完成记录</small>
          </div>
          <div className="stat-card">
            <span>累计</span>
            <strong>{snapshot.stats.totalSessions} 段</strong>
            <small>所有完成</small>
          </div>
        </div>

        <section className="room-panel">
          <header className="room-panel-head">
            <h3>本周按任务</h3>
            <span>{snapshot.taskStats.length ? '按专注时长' : ''}</span>
          </header>
          {snapshot.taskStats.length === 0 ? (
            <p className="room-empty">
              本周还没有完成记录。结束后，绑定的常用任务或日程待办会在这里按任务汇总。
            </p>
          ) : (
            <div className="focus-task-list">
              {snapshot.taskStats.map((task) => (
                <div className="focus-task-row" key={task.title}>
                  <div className="focus-task-line">
                    <strong>{task.title}</strong>
                    <span>{formatMinutes(task.weekSec)}</span>
                  </div>
                  <div
                    className="focus-task-track"
                    role="progressbar"
                    aria-label={`${task.title} 本周时长`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.max(4, Math.round((task.weekSec / maxTaskSec) * 100))}
                  >
                    <i
                      style={{
                        width: `${Math.max(4, Math.round((task.weekSec / maxTaskSec) * 100))}%`,
                      }}
                    />
                  </div>
                  <small>
                    {task.sessions} 段
                    {task.todaySec > 0 ? ` · 今天 ${formatMinutes(task.todaySec)}` : ''}
                  </small>
                </div>
              ))}
            </div>
          )}
        </section>

        {finished ? (
          <div className="focus-result">
            <div>
              <strong>
                刚结束：{formatMinutes(finished.elapsedSec)}
                {finished.cycleId ? `（第 ${finished.roundIndex ?? 1} 轮）` : ''}
              </strong>
              <p>
                {finished.taskId && finished.taskTitle
                  ? `绑定的任务「${finished.taskTitle}」还在待办里。`
                  : finished.taskTitle
                    ? `这一段记在「${finished.taskTitle}」里了。`
                    : '这一段已经记进统计；超过 10 分钟会进记忆收件箱。'}
              </p>
            </div>
            <button type="button" className="ghost small" onClick={() => setFinished(null)}>
              知道了
            </button>
          </div>
        ) : null}

        {suggestTask ? (
          <div className="focus-suggest">
            <div>
              <strong>要把「{suggestTask.title}」标记完成吗？</strong>
              <p>不会自动替你完成；确认后才会写进日程和记忆。</p>
            </div>
            <div className="inline-row">
              <button type="button" className="primary small" onClick={() => void completeSuggestedTask()}>
                完成
              </button>
              <button type="button" className="ghost small" onClick={() => setSuggestTask(null)}>
                先不
              </button>
            </div>
          </div>
        ) : null}

        {suggestPlanItem ? (
          <div className="focus-suggest">
            <div>
              <strong>要把「{suggestPlanItem.title}」标记完成吗？</strong>
              <p>这条待办是手动勾选；这段专注只记了时间，确认后才会勾掉。</p>
            </div>
            <div className="inline-row">
              <button
                type="button"
                className="primary small"
                onClick={() => void completeSuggestedPlanItem()}
              >
                完成
              </button>
              <button
                type="button"
                className="ghost small"
                onClick={() => setSuggestPlanItem(null)}
              >
                先不
              </button>
            </div>
          </div>
        ) : null}

        <section className="room-panel">
          <header className="room-panel-head">
            <h3>最近的专注</h3>
            <span>{snapshot.recent.length ? '按开始时间倒序' : ''}</span>
          </header>
          {snapshot.recent.length === 0 ? (
            <p className="room-empty">还没有记录。开始第一段，结束后这里会留下时间和状态。</p>
          ) : (
            <div className="session-list">
              {snapshot.recent.map((session) => (
                <div className="session-row" key={session.id}>
                  <div>
                    <strong>{formatMinutes(session.elapsedSec)}</strong>
                    <p>
                      {timeLabel(session.startedAt)}
                      {session.cycleId ? ` · 番茄钟第 ${session.roundIndex ?? 1} 轮` : ''}
                      {session.taskTitle ? ` · ${session.taskTitle}` : ''}
                      {session.interruptions ? ` · 暂停 ${session.interruptions} 次` : ''}
                    </p>
                  </div>
                  <span className={`session-status ${session.status}`}>{statusLabel(session)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
