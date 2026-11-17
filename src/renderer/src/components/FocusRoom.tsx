import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FOCUS_PRESET_TASKS } from '@shared/focus';
import type {
  FocusSession,
  FocusSnapshot,
  ScheduleTask,
} from '@shared/types';
import { useFocusPrefs } from '../store/focusPrefs';

interface Props {
  onNotice: (text: string) => void;
}

/** 下拉框里的值：preset:学习 / task:<id>，空串表示不绑定。 */
const PRESET_PREFIX = 'preset:';
const TASK_PREFIX = 'task:';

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
  const snapshot = focusQuery.data ?? null;
  const tasks: ScheduleTask[] = scheduleQuery.data?.tasks ?? [];
  const kind = useFocusPrefs((state) => state.kind);
  const setKind = useFocusPrefs((state) => state.setKind);
  const minutes = useFocusPrefs((state) => state.minutes);
  const setMinutes = useFocusPrefs((state) => state.setMinutes);
  const binding = useFocusPrefs((state) => state.binding);
  const setBinding = useFocusPrefs((state) => state.setBinding);
  const [clock, setClock] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState<FocusSession | null>(null);
  const [suggestTask, setSuggestTask] = useState<ScheduleTask | null>(null);
  const previousActiveRef = useRef<FocusSession | null>(null);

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

  useEffect(() => {
    if (!focusQuery.error) return;
    onNotice(
      focusQuery.error instanceof Error ? focusQuery.error.message : String(focusQuery.error),
    );
  }, [focusQuery.error, onNotice]);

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
    const plannedSec = kind === 'countdown' ? Math.max(1, Math.round(minutes)) * 60 : undefined;
    const taskId = binding.startsWith(TASK_PREFIX)
      ? binding.slice(TASK_PREFIX.length)
      : undefined;
    const taskTitle = binding.startsWith(PRESET_PREFIX)
      ? binding.slice(PRESET_PREFIX.length)
      : undefined;
    await mutate(
      () =>
        window.lab.startFocus({
          kind,
          plannedSec,
          taskId,
          taskTitle,
        }),
      kind === 'countdown' ? `开始 ${minutes} 分钟专注。` : '开始正计时。',
    );
  }

  async function finish(): Promise<void> {
    setBusy(true);
    try {
      const result = await window.lab.finishFocus({});
      previousActiveRef.current = result.state.active;
      queryClient.setQueryData(['focus'], result.state);
      setFinished(result.finished);
      if (result.finished?.taskId && result.finished.elapsedSec >= 60) {
        const task = tasks.find((item) => item.id === result.finished?.taskId && item.status === 'open');
        setSuggestTask(task ?? null);
      } else {
        setSuggestTask(null);
      }
      onNotice('这一段记下了。');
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
          </div>

          <div className="focus-clock">
            {active
              ? formatClock(active.kind === 'countdown' ? plannedRemaining : elapsed)
              : formatClock(kind === 'countdown' ? minutes * 60 : 0)}
          </div>
          <p className="focus-sub">
            {active
              ? `${running ? '正在专注' : '暂停中'}${
                  active.taskTitle ? ` · ${active.taskTitle}` : ''
                } · 已 ${formatMinutes(elapsed)}`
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
              <div className="focus-start-row">
                <div className="task-pick">
                  <label className="inline-field">
                    <span>绑定任务（可选）</span>
                    <select value={binding} onChange={(event) => setBinding(event.target.value)}>
                      <option value="">不绑定</option>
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
                    {openTasks.length > 0
                      ? '常用任务不用建待办；日程待办结束后会问要不要完成。'
                      : '日程里还没有待办：先选常用任务，或到日程里新建。'}
                  </small>
                </div>
                <button type="button" className="primary" onClick={() => void start()} disabled={busy}>
                  开始专注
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
              <button type="button" className="primary" onClick={() => void finish()} disabled={busy}>
                结束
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
              <strong>刚结束：{formatMinutes(finished.elapsedSec)}</strong>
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
