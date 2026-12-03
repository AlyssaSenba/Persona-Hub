import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ScheduleSnapshot,
  ScheduleTask,
  TaskConditionType,
  TaskPriority,
} from '@shared/types';

interface Props {
  onNotice: (text: string) => void;
}

type Filter = 'today' | 'week' | 'all' | 'done';

interface FormState {
  title: string;
  notes: string;
  dueAt: string;
  durationMin: number;
  priority: TaskPriority;
  remind: boolean;
  conditionType: TaskConditionType;
  conditionTarget: number;
  conditionFocusTitle: string;
}

const EMPTY_FORM: FormState = {
  title: '',
  notes: '',
  dueAt: '',
  durationMin: 30,
  priority: 0,
  remind: true,
  conditionType: 'manual',
  conditionTarget: 30,
  conditionFocusTitle: '',
};

const PRIORITY_LABEL: Record<TaskPriority, string> = {
  0: '普通',
  1: '重要',
  2: '紧急',
  3: '最高',
};

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function startOfDay(date: Date): Date {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function endOfDay(date: Date): Date {
  const next = startOfDay(date);
  next.setDate(next.getDate() + 1);
  return next;
}

function startOfWeek(date: Date): Date {
  const next = startOfDay(date);
  const offset = (next.getDay() + 6) % 7;
  next.setDate(next.getDate() - offset);
  return next;
}

function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function dueText(iso: string | null): string {
  if (!iso) return '未定时间';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '时间无效';
  const today = startOfDay(new Date());
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const dayAfterTomorrow = new Date(tomorrow);
  dayAfterTomorrow.setDate(dayAfterTomorrow.getDate() + 1);
  const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (date >= today && date < tomorrow) return `今天 ${clock}`;
  if (date >= tomorrow && date < dayAfterTomorrow) return `明天 ${clock}`;
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${clock}`;
}

function isOverdue(task: ScheduleTask): boolean {
  return Boolean(task.dueAt && Date.parse(task.dueAt) < Date.now() && task.status === 'open');
}

export function ScheduleRoom({ onNotice }: Props) {
  const [snapshot, setSnapshot] = useState<ScheduleSnapshot | null>(null);
  const [filter, setFilter] = useState<Filter>('today');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState('');
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      setSnapshot(await window.lab.getSchedule());
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    }
  }, [onNotice]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const tasks = snapshot?.tasks ?? [];
  const openTasks = tasks.filter((task) => task.status === 'open');
  const doneTasks = tasks.filter((task) => task.status === 'done');
  const now = Date.now();
  const todayStart = startOfDay(new Date()).getTime();
  const todayEnd = endOfDay(new Date()).getTime();
  const weekStart = startOfWeek(new Date());
  const weekEndDate = new Date(weekStart);
  weekEndDate.setDate(weekEndDate.getDate() + 7);
  const weekEnd = weekEndDate.getTime();

  const visible = useMemo(() => {
    if (filter === 'done') return doneTasks;
    if (filter === 'today') {
      return openTasks.filter((task) => task.dueAt && Date.parse(task.dueAt) < todayEnd);
    }
    if (filter === 'week') {
      return openTasks.filter((task) => task.dueAt && Date.parse(task.dueAt) < weekEnd);
    }
    return openTasks;
  }, [filter, openTasks, doneTasks, todayEnd, weekEnd]);

  const groups = useMemo(() => {
    if (filter === 'done') return [{ title: '已完成', tasks: doneTasks }];
    const overdue = visible.filter((task) => task.dueAt && Date.parse(task.dueAt) < now);
    const today = visible.filter((task) => {
      if (!task.dueAt) return false;
      const due = Date.parse(task.dueAt);
      return due >= now && due < todayEnd;
    });
    const later = visible.filter((task) => task.dueAt && Date.parse(task.dueAt) >= todayEnd);
    const noDue = visible.filter((task) => !task.dueAt);
    return [
      { title: '已逾期', tasks: overdue },
      { title: '今天', tasks: today },
      { title: '以后', tasks: later },
      { title: '没定时间', tasks: noDue },
    ].filter((group) => group.tasks.length > 0);
  }, [visible, filter, doneTasks, now, todayEnd]);

  function updateForm(patch: Partial<FormState>): void {
    setForm((current) => {
      const next = { ...current, ...patch };
      // 完成条件选“专注满 N 分钟”时，预计时长自动跟着专注目标，不用再手动调。
      if (next.conditionType === 'focus_minutes') {
        if (patch.conditionTarget !== undefined || patch.conditionType !== undefined) {
          next.durationMin = Math.max(1, next.conditionTarget);
        }
      }
      return next;
    });
  }

  function resetForm(): void {
    setForm(EMPTY_FORM);
    setEditingId('');
  }

  async function submit(): Promise<void> {
    if (!form.title.trim()) {
      onNotice('先写一个任务标题。');
      return;
    }
    setBusy(true);
    try {
      const input = {
        title: form.title.trim(),
        notes: form.notes.trim(),
        dueAt: fromLocalInput(form.dueAt),
        durationMin: form.durationMin,
        priority: form.priority,
        remind: form.remind,
        conditionType: form.conditionType,
        conditionTarget: form.conditionTarget,
        conditionFocusTitle: form.conditionFocusTitle.trim(),
      };
      const next = editingId
        ? await window.lab.updateTask({ id: editingId, ...input })
        : await window.lab.createTask(input);
      setSnapshot(next);
      onNotice(editingId ? '任务已更新。' : '任务已添加。');
      if (!editingId && !input.dueAt) setFilter('all');
      resetForm();
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  function edit(task: ScheduleTask): void {
    setEditingId(task.id);
    setForm({
      title: task.title,
      notes: task.notes,
      dueAt: toLocalInput(task.dueAt),
      durationMin:
        task.conditionType === 'focus_minutes' ? task.conditionTarget || 30 : task.durationMin,
      priority: task.priority,
      remind: task.remind,
      conditionType: task.conditionType,
      conditionTarget: task.conditionTarget || 30,
      conditionFocusTitle: task.conditionFocusTitle,
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function toggle(task: ScheduleTask): Promise<void> {
    setBusy(true);
    try {
      const next = await window.lab.updateTask({
        id: task.id,
        status: task.status === 'done' ? 'open' : 'done',
      });
      setSnapshot(next);
      onNotice(task.status === 'done' ? '任务已重新打开。' : '任务已完成，会写进记忆收件箱。');
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function remove(task: ScheduleTask): Promise<void> {
    if (!window.confirm(`删除「${task.title}」？`)) return;
    setBusy(true);
    try {
      setSnapshot(await window.lab.deleteTask(task.id));
      if (editingId === task.id) resetForm();
      onNotice('任务已删除。');
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  const todayCount = openTasks.filter((task) => {
    if (!task.dueAt) return false;
    const due = Date.parse(task.dueAt);
    return due >= todayStart && due < todayEnd;
  }).length;
  const overdueCount = openTasks.filter(isOverdue).length;

  return (
    <div className="room">
      <div className="room-inner">
        <div className="schedule-summary">
          <div>
            <span>今天待办</span>
            <strong>{todayCount}</strong>
          </div>
          <div>
            <span>已逾期</span>
            <strong className={overdueCount ? 'overdue' : ''}>{overdueCount}</strong>
          </div>
          <div>
            <span>全部未完成</span>
            <strong>{openTasks.length}</strong>
          </div>
          <p>到点的任务会通过桌宠气泡和聊天记录提醒；应用没开时不会补发系统通知。</p>
        </div>

        <div className="task-form" ref={formRef}>
          <header className="room-panel-head">
            <h3>{editingId ? '编辑任务' : '添加任务'}</h3>
            {editingId ? (
              <button type="button" className="ghost small" onClick={resetForm}>
                取消编辑
              </button>
            ) : null}
          </header>
          <div className="task-form-grid">
            <label className="field field-wide">
              <span>标题</span>
              <input
                value={form.title}
                onChange={(event) => updateForm({ title: event.target.value })}
                placeholder="例如：写周报 / 看牙医"
                maxLength={120}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void submit();
                  }
                }}
              />
            </label>
            <label className="field">
              <span>日期时间（可选）</span>
              <input
                type="datetime-local"
                value={form.dueAt}
                onChange={(event) => updateForm({ dueAt: event.target.value })}
              />
            </label>
            <label className="field">
              <span>
                预计时长（分钟）
                {form.conditionType === 'focus_minutes' ? ' · 跟随专注目标' : ''}
              </span>
              <input
                type="number"
                min={0}
                max={1440}
                value={form.durationMin}
                disabled={form.conditionType === 'focus_minutes'}
                onChange={(event) =>
                  updateForm({ durationMin: Math.max(0, Number(event.target.value) || 0) })
                }
              />
            </label>
            <label className="field">
              <span>优先级</span>
              <select
                value={form.priority}
                onChange={(event) =>
                  updateForm({ priority: Number(event.target.value) as TaskPriority })
                }
              >
                <option value={0}>普通</option>
                <option value={1}>重要</option>
                <option value={2}>紧急</option>
                <option value={3}>最高</option>
              </select>
            </label>
            <label className="field">
              <span>完成条件</span>
              <select
                value={form.conditionType}
                onChange={(event) =>
                  updateForm({ conditionType: event.target.value as TaskConditionType })
                }
              >
                <option value="manual">手动勾选</option>
                <option value="focus_minutes">专注满 N 分钟</option>
              </select>
            </label>
            {form.conditionType === 'focus_minutes' ? (
              <>
                <label className="field">
                  <span>需要专注（分钟）</span>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={form.conditionTarget}
                    onChange={(event) =>
                      updateForm({
                        conditionTarget: Math.min(
                          720,
                          Math.max(1, Number(event.target.value) || 1),
                        ),
                      })
                    }
                  />
                </label>
                <label className="field">
                  <span>只算这个专注任务（可选）</span>
                  <input
                    type="text"
                    value={form.conditionFocusTitle}
                    maxLength={40}
                    placeholder="例如：运动；留空=任意专注"
                    onChange={(event) => updateForm({ conditionFocusTitle: event.target.value })}
                  />
                </label>
              </>
            ) : null}
            <label className="field field-wide">
              <span>备注（可选）</span>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(event) => updateForm({ notes: event.target.value })}
                placeholder="补充一点上下文，不用写长。"
                maxLength={1000}
              />
            </label>
          </div>
          <div className="task-form-foot">
            <label className="check-row">
              <input
                type="checkbox"
                checked={form.remind}
                onChange={(event) => updateForm({ remind: event.target.checked })}
              />
              <span>到点提醒我</span>
            </label>
            <button type="button" className="primary" onClick={() => void submit()} disabled={busy}>
              {editingId ? '保存修改' : '添加'}
            </button>
          </div>
        </div>

        <div className="filter-tabs" role="tablist" aria-label="任务筛选">
          {(
            [
              ['today', '今天'],
              ['week', '本周'],
              ['all', '全部'],
              ['done', '已完成'],
            ] as Array<[Filter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={filter === id ? 'on' : ''}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {groups.length === 0 ? (
          <p className="room-empty">
            {filter === 'done'
              ? '还没有完成的任务。'
              : '这个范围里没有任务。上面写一条，或者切到“全部”。'}
          </p>
        ) : (
          groups.map((group) => (
            <section className="task-group" key={group.title}>
              <header className="task-group-head">
                <h3>{group.title}</h3>
                <span>{group.tasks.length}</span>
              </header>
              <div className="task-list">
                {group.tasks.map((task) => (
                  <article className={`task-row ${task.status} ${isOverdue(task) ? 'late' : ''}`} key={task.id}>
                    <button
                      type="button"
                      className={`task-check ${task.status === 'done' ? 'on' : ''}`}
                      aria-label={
                        task.status === 'done'
                          ? '重新打开'
                          : task.conditionType === 'focus_minutes'
                            ? `专注满 ${task.conditionTarget} 分钟后自动完成`
                            : '标记完成'
                      }
                      aria-pressed={task.status === 'done'}
                      title={
                        task.status === 'open' && task.conditionType === 'focus_minutes'
                          ? `专注满 ${task.conditionTarget} 分钟后自动完成`
                          : undefined
                      }
                      onClick={() => void toggle(task)}
                      disabled={
                        busy || (task.status === 'open' && task.conditionType === 'focus_minutes')
                      }
                    >
                      {task.status === 'done' ? '✓' : ''}
                    </button>
                    <div className="task-main">
                      <div className="task-title-line">
                        <strong>{task.title}</strong>
                        {task.priority > 0 ? (
                          <span className={`priority p${task.priority}`}>{PRIORITY_LABEL[task.priority]}</span>
                        ) : null}
                      </div>
                      <p className="task-meta">
                        <span className={isOverdue(task) ? 'overdue' : ''}>{dueText(task.dueAt)}</span>
                        {task.durationMin ? <span>预计 {task.durationMin} 分钟</span> : null}
                        {task.conditionType === 'focus_minutes' ? (
                          <span>
                            需专注 {task.conditionTarget} 分钟
                            {task.conditionFocusTitle ? ` · ${task.conditionFocusTitle}` : ''}
                          </span>
                        ) : null}
                        {task.remind && task.dueAt ? <span>会提醒</span> : null}
                      </p>
                      {task.notes ? <p className="task-notes">{task.notes}</p> : null}
                    </div>
                    <div className="task-actions">
                      <button type="button" className="ghost small" onClick={() => edit(task)}>
                        编辑
                      </button>
                      <button type="button" className="ghost small" onClick={() => void remove(task)}>
                        删除
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
