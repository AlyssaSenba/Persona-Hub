import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import zhCnLocale from '@fullcalendar/core/locales/zh-cn';
import { getDayDetail, getLunarDate, getLunarFestivals, getSolarTerms } from 'chinese-days';
import type {
  CalendarCategory,
  CalendarEvent,
  CalendarEventInput,
  CalendarRecurrence,
  CalendarSnapshot,
  ScheduleTask,
} from '@shared/types';
import { ScheduleRoom } from './ScheduleRoom';

interface Props {
  onNotice: (text: string) => void;
}

type CalendarView = 'dayGridMonth' | 'timeGridWeek' | 'timeGridDay' | 'listWeek';
type Density = 'compact' | 'stacked' | 'detailed';

interface EventForm {
  title: string;
  notes: string;
  allDay: boolean;
  start: string;
  end: string;
  category: string;
  important: boolean;
  recurrence: CalendarRecurrence;
  recurrenceUntil: string;
  remindStart: boolean;
  remindBefore: number;
}

interface TaskForm {
  title: string;
  date: string;
  time: string;
  durationMin: number;
  notes: string;
  priority: 0 | 1 | 2 | 3;
}

const MAJOR_FESTIVALS = new Set([
  '春节',
  '元宵节',
  '龙抬头',
  '上巳',
  '端午节',
  '七夕',
  '中元节',
  '中秋节',
  '重阳节',
  '寒食节',
  '腊八节',
  '小年',
  '除夕',
]);

const VIEW_LABEL: Record<CalendarView, string> = {
  dayGridMonth: '月',
  timeGridWeek: '周',
  timeGridDay: '日',
  listWeek: '列表',
};

const RECURRENCE_LABEL: Record<CalendarRecurrence, string> = {
  none: '不重复',
  daily: '每天',
  weekly: '每周',
  monthly: '每月',
};

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function ymd(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function todayStr(): string {
  return ymd(new Date());
}

function startOfMonth(date = new Date()): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfMonth(date = new Date()): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 1);
}

function monthRange(date = new Date()): { start: Date; end: Date } {
  return {
    start: new Date(startOfMonth(date).getTime() - 10 * 86400000),
    end: new Date(endOfMonth(date).getTime() + 10 * 86400000),
  };
}

function dateInput(value: string): string {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return ymd(new Date(value));
}

function dateTimeInput(value: string): string {
  if (!value) return `${todayStr()}T09:00`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T09:00`;
  const date = new Date(value);
  return `${ymd(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function addDaysInput(value: string, days: number): string {
  const date = new Date(`${dateInput(value)}T12:00:00`);
  date.setDate(date.getDate() + days);
  return ymd(date);
}

function addMinutesInput(value: string, minutes: number): string {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() + minutes);
  return `${ymd(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localIso(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : '';
}

function alpha(hex: string, opacity: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return hex;
  const value = match[1];
  return `rgba(${parseInt(value.slice(0, 2), 16)}, ${parseInt(value.slice(2, 4), 16)}, ${parseInt(
    value.slice(4, 6),
    16,
  )}, ${opacity})`;
}

function eventTime(event: CalendarEvent): string {
  if (event.allDay) return '全天';
  const date = new Date(event.occurrenceStart);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function eventDate(event: CalendarEvent): string {
  // 定时事件的 occurrenceStart 是 UTC ISO；直接 slice(0,10) 在 +08:00
  // 会把 00:00–07:59 的事件归到前一天。全天事件本身是 YYYY-MM-DD。
  return event.allDay ? event.occurrenceStart.slice(0, 10) : ymd(new Date(event.occurrenceStart));
}

function clockTime(value: string): string {
  const date = new Date(value);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function occursOn(event: CalendarEvent, date: string): boolean {
  if (event.allDay) {
    return date >= event.occurrenceStart.slice(0, 10) && date < event.occurrenceEnd.slice(0, 10);
  }
  return eventDate(event) === date;
}

function lunarInfo(dateStr: string): { sub: string; badge: '' | '休' | '班'; holiday: boolean } {
  try {
    const lunar = getLunarDate(dateStr);
    let sub = lunar.lunarDayCN === '初一' ? lunar.lunarMonCN : lunar.lunarDayCN;
    let badge: '' | '休' | '班' = '';
    let holiday = false;
    const detail = getDayDetail(dateStr);
    const parts = String(detail.name || '')
      .split(',')
      .map((part) => part.trim());
    const chinese = parts.find((part) => /[\u4e00-\u9fa5]/.test(part));
    if (detail.work === false && chinese) {
      sub = chinese;
      badge = '休';
      holiday = true;
    } else if (detail.work === true && chinese) {
      sub = chinese;
      badge = '班';
      holiday = true;
    }
    if (!holiday) {
      const terms = getSolarTerms(dateStr, dateStr);
      if (terms.length) {
        sub = terms[0].name;
        holiday = true;
      }
    }
    if (!holiday) {
      const festivals = getLunarFestivals(dateStr, dateStr);
      const names = festivals.flatMap((festival) => festival.name);
      const major = names.find((name) => MAJOR_FESTIVALS.has(name));
      if (major) {
        sub = major;
        holiday = true;
      }
    }
    return { sub, badge, holiday };
  } catch {
    return { sub: '', badge: '', holiday: false };
  }
}

function emptyForm(dateValue: string, allDay: boolean, category: string): EventForm {
  const date = dateValue.slice(0, 10);
  const start = allDay
    ? date
    : dateTimeInput(dateValue.includes('T') ? dateValue : `${date}T09:00`);
  return {
    title: '',
    notes: '',
    allDay,
    start,
    end: allDay ? addDaysInput(date, 1) : addMinutesInput(start, 60),
    category,
    important: false,
    recurrence: 'none',
    recurrenceUntil: '',
    remindStart: true,
    remindBefore: 10,
  };
}

function formFromEvent(event: CalendarEvent): EventForm {
  return {
    title: event.title,
    notes: event.notes,
    allDay: event.allDay,
    start: event.allDay ? event.startAt.slice(0, 10) : dateTimeInput(event.startAt),
    end: event.allDay ? event.endAt.slice(0, 10) : dateTimeInput(event.endAt),
    category: event.category,
    important: event.important,
    recurrence: event.recurrence,
    recurrenceUntil: event.recurrenceUntil ?? '',
    remindStart: event.remindStart,
    remindBefore: event.remindBefore,
  };
}

export function CalendarRoom({ onNotice }: Props) {
  const [snapshot, setSnapshot] = useState<CalendarSnapshot | null>(null);
  const [tasks, setTasks] = useState<ScheduleTask[]>([]);
  const [view, setView] = useState<CalendarView>('dayGridMonth');
  const [density, setDensity] = useState<Density>('stacked');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [viewTitle, setViewTitle] = useState('');
  const [form, setForm] = useState<EventForm | null>(null);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [taskForm, setTaskForm] = useState<TaskForm | null>(null);
  const [taskEditing, setTaskEditing] = useState<ScheduleTask | null>(null);
  const [busy, setBusy] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categoryDraft, setCategoryDraft] = useState<CalendarCategory[]>([]);
  const [taskListOpen, setTaskListOpen] = useState(false);
  const calendarRef = useRef<FullCalendar | null>(null);
  const rangeRef = useRef(monthRange());

  const categories = snapshot?.categories ?? [];
  const categoryById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  );

  const load = useCallback(
    async (start: Date, end: Date): Promise<void> => {
      rangeRef.current = { start, end };
      try {
        const [calendar, schedule] = await Promise.all([
          window.lab.getCalendar(start.toISOString(), end.toISOString()),
          window.lab.getSchedule(),
        ]);
        setSnapshot(calendar);
        setTasks(schedule.tasks);
      } catch (reason) {
        onNotice(reason instanceof Error ? reason.message : String(reason));
      }
    },
    [onNotice],
  );

  useEffect(() => {
    const range = monthRange();
    rangeRef.current = range;
    void load(range.start, range.end);
  }, [load]);

  const fcEvents = useMemo(() => {
    const calendarEvents = (snapshot?.events ?? []).map((event) => {
      const color = categoryById.get(event.category)?.color ?? '#b09ccf';
      return {
        id: event.id,
        title: event.title,
        start: event.allDay ? event.occurrenceStart.slice(0, 10) : event.occurrenceStart,
        end: event.allDay ? event.occurrenceEnd.slice(0, 10) : event.occurrenceEnd,
        allDay: event.allDay,
        backgroundColor: alpha(color, 0.16),
        borderColor: alpha(color, 0.38),
        textColor: color,
        classNames: [
          'cal-event',
          `cat-${event.category}`,
          event.source === 'cycle' ? 'cal-cycle-event' : '',
          event.status === 'done' ? 'is-done' : '',
          event.important ? 'is-important' : '',
        ].filter(Boolean),
        extendedProps: {
          kind: event.source === 'cycle' ? 'cycle' : 'calendar',
          masterId: event.masterId,
          category: event.category,
          color,
          important: event.important,
          status: event.status,
          source: event.source,
        },
      };
    });

    const taskEvents = tasks
      .filter((task) => task.dueAt)
      .map((task) => {
        const start = task.dueAt as string;
        const end = new Date(
          Date.parse(start) + Math.max(15, task.durationMin || 30) * 60000,
        ).toISOString();
        return {
          id: `task:${task.id}`,
          title: task.title,
          start,
          end,
          allDay: false,
          backgroundColor: 'rgba(158, 201, 168, 0.10)',
          borderColor: 'rgba(158, 201, 168, 0.32)',
          textColor: '#9ec9a8',
          classNames: ['cal-event', 'cal-task-event', task.status === 'done' ? 'is-done' : ''],
          extendedProps: {
            kind: 'task',
            taskId: task.id,
            status: task.status,
            priority: task.priority,
          },
        };
      });
    return [...calendarEvents, ...taskEvents];
  }, [snapshot, tasks, categoryById]);

  function currentRange(): { start: Date; end: Date } {
    const api = calendarRef.current?.getApi();
    if (api) {
      return { start: api.view.activeStart, end: api.view.activeEnd };
    }
    return rangeRef.current;
  }

  async function afterMutation(): Promise<void> {
    const range = currentRange();
    rangeRef.current = range;
    await load(range.start, range.end);
  }

  function openCreate(date: string, allDay = true): void {
    const day = date.slice(0, 10);
    setSelectedDate(day);
    setEditing(null);
    setTaskForm(null);
    setTaskEditing(null);
    setForm(emptyForm(date, allDay, categories[0]?.id ?? 'personal'));
    setCategoryOpen(false);
  }

  function openEdit(event: CalendarEvent): void {
    setSelectedDate(eventDate(event));
    setEditing(event);
    setTaskForm(null);
    setTaskEditing(null);
    setForm(formFromEvent(event));
    setCategoryOpen(false);
  }

  function openTask(task: ScheduleTask): void {
    if (!task.dueAt) return;
    const date = new Date(task.dueAt);
    const dueDate = ymd(date);
    setSelectedDate(dueDate);
    setEditing(null);
    setForm(null);
    setTaskEditing(task);
    setTaskForm({
      title: task.title,
      date: dueDate,
      time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
      durationMin: task.durationMin || 30,
      notes: task.notes,
      priority: task.priority,
    });
  }

  function openTaskCreate(): void {
    setEditing(null);
    setForm(null);
    setTaskEditing(null);
    setTaskForm({
      title: '',
      date: selectedDate,
      time: '09:00',
      durationMin: 30,
      notes: '',
      priority: 0,
    });
  }

  function closeForm(): void {
    setForm(null);
    setEditing(null);
  }

  function closeTaskForm(): void {
    setTaskForm(null);
    setTaskEditing(null);
  }

  function resetCatDraft(): void {
    setCategoryDraft(categories.map((category) => ({ ...category })));
    setCategoryOpen(true);
  }

  async function saveCategories(): Promise<void> {
    setBusy(true);
    try {
      const saved = await window.lab.saveCalendarCategories(categoryDraft);
      setSnapshot((current) => (current ? { ...current, categories: saved } : current));
      setCategoryOpen(false);
      onNotice('分类颜色已保存。');
      await afterMutation();
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function saveForm(): Promise<void> {
    if (!form) return;
    if (!form.title.trim()) {
      onNotice('先写一个日程标题。');
      return;
    }
    setBusy(true);
    try {
      const startAt = form.allDay ? dateInput(form.start) : localIso(form.start);
      const endAt = form.allDay
        ? dateInput(form.end) || addDaysInput(form.start, 1)
        : localIso(form.end) || localIso(addMinutesInput(form.start, 60));
      // 全天结束日期为空时 dateInput('') 返回 ''，上面的 || 才会真正生效。
      const input: CalendarEventInput = {
        title: form.title.trim(),
        notes: form.notes.trim(),
        startAt,
        endAt,
        allDay: form.allDay,
        category: form.category,
        important: form.important,
        recurrence: form.recurrence,
        recurrenceUntil: form.recurrence === 'none' ? null : form.recurrenceUntil || null,
        remindStart: form.remindStart,
        remindBefore: form.remindBefore,
      };
      if (editing) {
        await window.lab.updateCalendarEvent({ id: editing.masterId, ...input });
        onNotice('日程已更新。');
      } else {
        await window.lab.createCalendarEvent(input);
        onNotice('日程已添加。');
      }
      closeForm();
      await afterMutation();
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function patchEvent(
    event: CalendarEvent,
    patch: { status?: 'planned' | 'done' | 'cancelled'; important?: boolean },
  ): Promise<void> {
    setBusy(true);
    try {
      const updated = await window.lab.updateCalendarEvent({
        id: event.masterId,
        ...patch,
      });
      onNotice(
        patch.status === 'done'
          ? '日程标记完成。'
          : patch.status === 'planned'
            ? '日程已重新打开。'
            : patch.important
              ? '已标为重要。'
              : '已取消重要标记。',
      );
      setEditing(updated);
      setForm(formFromEvent(updated));
      await afterMutation();
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function removeEvent(event: CalendarEvent): Promise<void> {
    if (!window.confirm(`删除「${event.title}」？`)) return;
    setBusy(true);
    try {
      await window.lab.deleteCalendarEvent(event.masterId);
      closeForm();
      onNotice('日程已删除。');
      await afterMutation();
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function toggleTask(task: ScheduleTask): Promise<void> {
    setBusy(true);
    try {
      await window.lab.updateTask({
        id: task.id,
        status: task.status === 'done' ? 'open' : 'done',
      });
      onNotice(task.status === 'done' ? '任务已重新打开。' : '任务已完成。');
      await afterMutation();
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function saveTask(): Promise<void> {
    if (!taskForm) return;
    const title = taskForm.title.trim();
    if (!title) {
      onNotice('先写一个任务标题。');
      return;
    }
    setBusy(true);
    try {
      const dueAt = new Date(`${taskForm.date}T${taskForm.time || '09:00'}:00`).toISOString();
      if (taskEditing) {
        await window.lab.updateTask({
          id: taskEditing.id,
          title,
          notes: taskForm.notes,
          dueAt,
          durationMin: taskForm.durationMin,
          priority: taskForm.priority,
        });
        onNotice('任务已更新。');
      } else {
        await window.lab.createTask({
          title,
          notes: taskForm.notes,
          dueAt,
          durationMin: taskForm.durationMin,
          priority: taskForm.priority,
          remind: true,
        });
        onNotice('任务已添加。');
      }
      closeTaskForm();
      await afterMutation();
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function removeTask(): Promise<void> {
    if (!taskEditing || !window.confirm(`删除任务「${taskEditing.title}」？`)) return;
    setBusy(true);
    try {
      await window.lab.deleteTask(taskEditing.id);
      closeTaskForm();
      onNotice('任务已删除。');
      await afterMutation();
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  const selectedEvents = (snapshot?.events ?? []).filter((event) =>
    occursOn(event, selectedDate),
  );
  const selectedTasks = tasks.filter(
    (task) => task.dueAt && ymd(new Date(task.dueAt)) === selectedDate,
  );
  const selectedInfo = lunarInfo(selectedDate);
  const selectedDateObject = new Date(`${selectedDate}T12:00:00`);
  const selectedWeek = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][
    selectedDateObject.getDay()
  ];

  return (
    <div className={`calendar-room density-${density}`}>
      <div className="calendar-toolbar">
        <div className="calendar-title">
          <h2>{viewTitle || '日历'}</h2>
          <span>
            {selectedDateObject.getMonth() + 1}月{selectedDateObject.getDate()}日 · {selectedWeek}
            {selectedDate === todayStr() ? ' · 今天' : ''}
          </span>
        </div>
        <div className="calendar-tools">
          <button
            type="button"
            className="cal-tool"
            onClick={() => calendarRef.current?.getApi().prev()}
            aria-label="上一页"
          >
            ‹
          </button>
          <button
            type="button"
            className="cal-tool"
            onClick={() => calendarRef.current?.getApi().today()}
          >
            今天
          </button>
          <button
            type="button"
            className="cal-tool"
            onClick={() => calendarRef.current?.getApi().next()}
            aria-label="下一页"
          >
            ›
          </button>
          <div className="cal-seg" aria-label="视图">
            {(Object.keys(VIEW_LABEL) as CalendarView[]).map((item) => (
              <button
                key={item}
                type="button"
                className={view === item ? 'on' : ''}
                onClick={() => {
                  setView(item);
                  calendarRef.current?.getApi().changeView(item);
                }}
              >
                {VIEW_LABEL[item]}
              </button>
            ))}
          </div>
          <div className="cal-seg" aria-label="事件密度">
            {(
              [
                ['compact', '紧凑'],
                ['stacked', '条状'],
                ['detailed', '详细'],
              ] as Array<[Density, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={density === id ? 'on' : ''}
                onClick={() => setDensity(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="cal-tool" onClick={resetCatDraft}>
            分类
          </button>
          <button type="button" className="cal-tool" onClick={() => setTaskListOpen(true)}>
            任务
          </button>
          <button
            type="button"
            className="cal-tool primary"
            onClick={() => openCreate(selectedDate, true)}
          >
            + 新建
          </button>
        </div>
      </div>

      <div className="calendar-body">
        <section className="calendar-pane">
          <FullCalendar
            ref={calendarRef}
            plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
            initialView="dayGridMonth"
            initialDate={new Date()}
            locales={[zhCnLocale]}
            locale="zh-cn"
            firstDay={1}
            headerToolbar={false}
            height="100%"
            fixedWeekCount={false}
            showNonCurrentDates
            dayMaxEvents={3}
            moreLinkClick="popover"
            moreLinkContent={(arg) => `+${arg.num}`}
            events={fcEvents}
            dateClick={(info) => {
              setSelectedDate(info.dateStr.slice(0, 10));
              openCreate(info.dateStr, info.allDay);
            }}
            eventClick={(info) => {
              info.jsEvent.preventDefault();
              const props = info.event.extendedProps as {
                kind?: string;
                masterId?: string;
                taskId?: string;
              };
              if (props.kind === 'task' && props.taskId) {
                const task = tasks.find((item) => item.id === props.taskId);
                if (task) openTask(task);
                return;
              }
              if (props.kind === 'cycle') {
                onNotice('这是根据经期设置自动生成的日期；到“设置 → 关于你 → 经期”修改。');
                return;
              }
              // 先按这次 occurrence 的 id 找；找不到再退回系列第一条。
              // 这样点 11/10 的那次不会打开 10/6 的系列起始日。
              const events = snapshot?.events ?? [];
              const event =
                events.find((item) => item.id === info.event.id) ??
                events.find((item) => item.masterId === props.masterId);
              if (event) openEdit(event);
            }}
            datesSet={(arg) => {
              rangeRef.current = { start: arg.start, end: arg.end };
              setViewTitle(arg.view.title);
              void load(arg.start, arg.end);
            }}
            dayCellClassNames={(arg) => {
              const date = ymd(arg.date);
              const classes = ['cal-cell'];
              if (date === selectedDate) classes.push('is-selected');
              if (arg.isToday) classes.push('is-today');
              if (arg.isOther) classes.push('is-other');
              if (arg.date.getDay() === 0 || arg.date.getDay() === 6) classes.push('is-weekend');
              return classes;
            }}
            dayCellContent={(arg) => {
              const info = lunarInfo(ymd(arg.date));
              return (
                <div className="cal-day-head">
                  <div className="cal-day-topline">
                    <span className="cal-day-number">{arg.date.getDate()}</span>
                    {info.badge ? (
                      <span className={`cal-day-badge ${info.badge === '休' ? 'rest' : 'work'}`}>
                        {info.badge}
                      </span>
                    ) : null}
                  </div>
                  {info.sub ? (
                    <span
                      className={`cal-day-sub ${info.holiday ? 'holiday' : ''}`}
                      title={info.sub}
                    >
                      {info.sub}
                    </span>
                  ) : null}
                </div>
              );
            }}
            eventContent={(arg) => {
              const color = (arg.event.extendedProps as { color?: string }).color ?? '#e0a96d';
              const props = arg.event.extendedProps as { kind?: string; status?: string };
              const isTask = props.kind === 'task';
              return (
                <div className={`cal-event-content ${isTask ? 'is-task' : ''}`}>
                  <span
                    className="cal-event-dot"
                    style={{ background: isTask ? '#9ec9a8' : color }}
                  />
                  <span className="cal-event-title" data-time={arg.timeText}>
                    {isTask && props.status === 'done' ? '✓ ' : ''}
                    {arg.event.title}
                  </span>
                </div>
              );
            }}
            eventClassNames={(arg) => {
              const props = arg.event.extendedProps as {
                kind?: string;
                status?: string;
                important?: boolean;
              };
              return [
                'cal-event',
                props.kind === 'task' ? 'cal-task-event' : '',
                props.status === 'done' ? 'is-done' : '',
                props.important ? 'is-important' : '',
              ].filter(Boolean);
            }}
          />
        </section>

        <aside className="calendar-panel">
          {form ? (
            <div className="calendar-editor">
              <header className="calendar-panel-head">
                <h3>{editing ? '编辑日程' : '新建日程'}</h3>
                <button type="button" className="ghost small" onClick={closeForm}>
                  返回
                </button>
              </header>
              <label className="field">
                <span>标题</span>
                <input
                  value={form.title}
                  autoFocus
                  maxLength={120}
                  onChange={(event) =>
                    setForm((current) => (current ? { ...current, title: event.target.value } : current))
                  }
                  placeholder="例如：牙医复诊"
                />
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={form.allDay}
                  onChange={(event) =>
                    setForm((current) => {
                      if (!current) return current;
                      const allDay = event.target.checked;
                      const date = current.start.slice(0, 10);
                      return {
                        ...current,
                        allDay,
                        start: allDay ? date : `${date}T09:00`,
                        end: allDay ? addDaysInput(date, 1) : `${date}T10:00`,
                      };
                    })
                  }
                />
                <span>全天</span>
              </label>
              <div className="calendar-form-grid">
                <label className="field">
                  <span>{form.allDay ? '开始日期' : '开始'}</span>
                  <input
                    type={form.allDay ? 'date' : 'datetime-local'}
                    value={form.start}
                    onChange={(event) =>
                      setForm((current) =>
                        current ? { ...current, start: event.target.value } : current,
                      )
                    }
                  />
                </label>
                <label className="field">
                  <span>{form.allDay ? '结束日期（不含）' : '结束'}</span>
                  <input
                    type={form.allDay ? 'date' : 'datetime-local'}
                    value={form.end}
                    onChange={(event) =>
                      setForm((current) =>
                        current ? { ...current, end: event.target.value } : current,
                      )
                    }
                  />
                </label>
                <label className="field">
                  <span>分类</span>
                  <select
                    value={form.category}
                    onChange={(event) =>
                      setForm((current) =>
                        current ? { ...current, category: event.target.value } : current,
                      )
                    }
                  >
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={form.important}
                    onChange={(event) =>
                      setForm((current) =>
                        current ? { ...current, important: event.target.checked } : current,
                      )
                    }
                  />
                  <span>标为重要</span>
                </label>
                <label className="field">
                  <span>重复</span>
                  <select
                    value={form.recurrence}
                    onChange={(event) =>
                      setForm((current) =>
                        current
                          ? { ...current, recurrence: event.target.value as CalendarRecurrence }
                          : current,
                      )
                    }
                  >
                    {(Object.keys(RECURRENCE_LABEL) as CalendarRecurrence[]).map((item) => (
                      <option key={item} value={item}>
                        {RECURRENCE_LABEL[item]}
                      </option>
                    ))}
                  </select>
                </label>
                {form.recurrence !== 'none' ? (
                  <label className="field">
                    <span>重复到</span>
                    <input
                      type="date"
                      value={form.recurrenceUntil}
                      onChange={(event) =>
                        setForm((current) =>
                          current ? { ...current, recurrenceUntil: event.target.value } : current,
                        )
                      }
                    />
                  </label>
                ) : null}
              </div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={form.remindStart}
                  onChange={(event) =>
                    setForm((current) =>
                      current ? { ...current, remindStart: event.target.checked } : current,
                    )
                  }
                />
                <span>开始时提醒</span>
              </label>
              <label className="field">
                <span>提前提醒（分钟，0 = 不提醒）</span>
                <input
                  type="number"
                  min={0}
                  max={10080}
                  value={form.remindBefore}
                  onChange={(event) =>
                    setForm((current) =>
                      current
                        ? { ...current, remindBefore: Math.max(0, Number(event.target.value) || 0) }
                        : current,
                    )
                  }
                />
              </label>
              <label className="field">
                <span>备注</span>
                <textarea
                  rows={3}
                  value={form.notes}
                  maxLength={2000}
                  onChange={(event) =>
                    setForm((current) =>
                      current ? { ...current, notes: event.target.value } : current,
                    )
                  }
                  placeholder="可选"
                />
              </label>
              <div className="calendar-form-actions">
                <button type="button" className="primary" onClick={() => void saveForm()} disabled={busy}>
                  {busy ? '保存中…' : editing ? '保存' : '添加'}
                </button>
                <button type="button" className="ghost" onClick={closeForm}>
                  取消
                </button>
                {editing ? (
                  <>
                    <button
                      type="button"
                      className="ghost"
                      onClick={() =>
                        void patchEvent(editing, {
                          status: editing.status === 'done' ? 'planned' : 'done',
                        })
                      }
                    >
                      {editing.status === 'done' ? '重新打开' : '标记完成'}
                    </button>
                    <button
                      type="button"
                      className="ghost"
                      onClick={() => void patchEvent(editing, { important: !editing.important })}
                    >
                      {editing.important ? '取消重要' : '标为重要'}
                    </button>
                    <button type="button" className="danger" onClick={() => void removeEvent(editing)}>
                      删除
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          ) : taskForm ? (
            <div className="calendar-editor">
              <header className="calendar-panel-head">
                <h3>{taskEditing ? '编辑任务' : '新建任务'}</h3>
                <button type="button" className="ghost small" onClick={closeTaskForm}>
                  返回
                </button>
              </header>
              <label className="field">
                <span>任务标题</span>
                <input
                  value={taskForm.title}
                  autoFocus
                  maxLength={120}
                  onChange={(event) =>
                    setTaskForm((current) =>
                      current ? { ...current, title: event.target.value } : current,
                    )
                  }
                  placeholder="例如：交水电费"
                />
              </label>
              <div className="calendar-form-grid">
                <label className="field">
                  <span>日期</span>
                  <input
                    type="date"
                    value={taskForm.date}
                    onChange={(event) =>
                      setTaskForm((current) =>
                        current ? { ...current, date: event.target.value } : current,
                      )
                    }
                  />
                </label>
                <label className="field">
                  <span>时间</span>
                  <input
                    type="time"
                    value={taskForm.time}
                    onChange={(event) =>
                      setTaskForm((current) =>
                        current ? { ...current, time: event.target.value } : current,
                      )
                    }
                  />
                </label>
                <label className="field">
                  <span>预计时长（分钟）</span>
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    value={taskForm.durationMin}
                    onChange={(event) =>
                      setTaskForm((current) =>
                        current
                          ? {
                              ...current,
                              durationMin: Math.max(0, Number(event.target.value) || 0),
                            }
                          : current,
                      )
                    }
                  />
                </label>
                <label className="field">
                  <span>优先级</span>
                  <select
                    value={taskForm.priority}
                    onChange={(event) =>
                      setTaskForm((current) =>
                        current
                          ? { ...current, priority: Number(event.target.value) as 0 | 1 | 2 | 3 }
                          : current,
                      )
                    }
                  >
                    <option value={0}>普通</option>
                    <option value={1}>重要</option>
                    <option value={2}>紧急</option>
                    <option value={3}>最高</option>
                  </select>
                </label>
              </div>
              <label className="field">
                <span>备注</span>
                <textarea
                  rows={3}
                  value={taskForm.notes}
                  maxLength={1000}
                  onChange={(event) =>
                    setTaskForm((current) =>
                      current ? { ...current, notes: event.target.value } : current,
                    )
                  }
                  placeholder="可选"
                />
              </label>
              <div className="calendar-form-actions">
                <button type="button" className="primary" onClick={() => void saveTask()} disabled={busy}>
                  {busy ? '保存中…' : taskEditing ? '保存' : '添加'}
                </button>
                <button type="button" className="ghost" onClick={closeTaskForm}>
                  取消
                </button>
                {taskEditing ? (
                  <button type="button" className="danger" onClick={() => void removeTask()}>
                    删除
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <header className="calendar-panel-head">
                <div>
                  <h3>
                    {selectedDateObject.getMonth() + 1}月{selectedDateObject.getDate()}日
                  </h3>
                  <p>
                    {selectedWeek}
                    {selectedInfo.sub ? ` · ${selectedInfo.sub}` : ''}
                    {selectedDate === todayStr() ? ' · 今天' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className="calendar-wide calendar-inline"
                  onClick={() => openCreate(selectedDate, true)}
                >
                  + 新建
                </button>
              </header>
              <h4>日程</h4>
              {selectedEvents.length ? (
                selectedEvents.map((event) => {
                  const color = categoryById.get(event.category)?.color ?? '#b09ccf';
                  return (
                    <button
                      type="button"
                      className={`calendar-day-event ${event.status === 'done' ? 'is-done' : ''} ${event.source === 'cycle' ? 'is-cycle' : ''}`}
                      key={event.id}
                      style={{ borderLeftColor: color }}
                      onClick={() =>
                        event.source === 'cycle'
                          ? onNotice('这是根据经期设置自动生成的日期；到“设置 → 关于你 → 经期”修改。')
                          : openEdit(event)
                      }
                    >
                      <time>{eventTime(event)}</time>
                      <span>{event.title}</span>
                      {event.source === 'cycle' ? <b>自动</b> : null}
                      {event.important ? <b>重要</b> : null}
                    </button>
                  );
                })
              ) : (
                <p className="calendar-empty">这一天还没有日程。</p>
              )}
              <div className="calendar-section-head">
                <h4>任务</h4>
                <button
                  type="button"
                  className="calendar-wide calendar-inline"
                  onClick={openTaskCreate}
                >
                  + 任务
                </button>
              </div>
              {selectedTasks.length ? (
                selectedTasks.map((task) => (
                  <div className="calendar-task" key={task.id}>
                    <input
                      type="checkbox"
                      checked={task.status === 'done'}
                      onChange={() => void toggleTask(task)}
                    />
                    <button type="button" onClick={() => openTask(task)}>
                      {task.title}
                    </button>
                    {task.dueAt ? <small>{clockTime(task.dueAt)}</small> : null}
                  </div>
                ))
              ) : (
                <p className="calendar-empty">这一天没有任务。</p>
              )}
              <button
                type="button"
                className="calendar-wide"
                onClick={() => openCreate(selectedDate, true)}
              >
                + 在 {selectedDateObject.getMonth() + 1}月{selectedDateObject.getDate()}日 新建
              </button>
            </>
          )}
        </aside>
      </div>

      {taskListOpen ? (
        <div className="modal-backdrop">
          <div className="modal task-list-modal" role="dialog" aria-modal="true">
            <header className="modal-head">
              <div>
                <h2>任务</h2>
                <p>今天/本周/全部/已完成；点任务可编辑，勾选即完成。</p>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => {
                  setTaskListOpen(false);
                  void afterMutation();
                }}
                aria-label="关闭"
              >
                ×
              </button>
            </header>
            <div className="task-list-modal-body">
              <ScheduleRoom onNotice={onNotice} />
            </div>
          </div>
        </div>
      ) : null}

      {categoryOpen ? (
        <div className="modal-backdrop">
          <div className="modal calendar-category-modal" role="dialog" aria-modal="true">
            <header className="modal-head">
              <div>
                <h2>分类颜色</h2>
                <p>固定 5 类；颜色会同步到月历、周历和右侧详情。</p>
              </div>
              <button type="button" className="icon-button" onClick={() => setCategoryOpen(false)}>
                ×
              </button>
            </header>
            <div className="calendar-category-list">
              {categoryDraft.map((category) => (
                <label className="calendar-category-row" key={category.id}>
                  <span className="calendar-category-dot" style={{ background: category.color }} />
                  <strong>{category.label}</strong>
                  <input
                    type="color"
                    value={category.color}
                    onChange={(event) =>
                      setCategoryDraft((current) =>
                        current.map((item) =>
                          item.id === category.id ? { ...item, color: event.target.value } : item,
                        ),
                      )
                    }
                  />
                  <code>{category.color}</code>
                </label>
              ))}
            </div>
            <footer className="modal-foot">
              <span className="hint">颜色只影响显示，不改变事件分类。</span>
              <div className="modal-foot-right">
                <button type="button" className="ghost" onClick={() => setCategoryOpen(false)}>
                  取消
                </button>
                <button type="button" className="primary" onClick={() => void saveCategories()} disabled={busy}>
                  保存
                </button>
              </div>
            </footer>
          </div>
        </div>
      ) : null}
    </div>
  );
}
