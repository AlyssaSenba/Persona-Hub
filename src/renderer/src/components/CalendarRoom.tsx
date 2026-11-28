import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import FullCalendar from '@fullcalendar/react';
import type { EventDropArg } from '@fullcalendar/core';
import type { EventResizeDoneArg } from '@fullcalendar/interaction';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import zhCnLocale from '@fullcalendar/core/locales/zh-cn';
import { getDayDetail, getLunarDate, getLunarFestivals, getSolarTerms } from 'chinese-days';
import type {
  CalendarCategory,
  CalendarEditScope,
  CalendarEvent,
  CalendarEventInput,
  CalendarRecurrence,
  ScheduleTask,
} from '@shared/types';
import { CalendarScopeDialog } from './CalendarScopeDialog';
import { CalendarImportModal } from './CalendarImportModal';
import { ScheduleRoom } from './ScheduleRoom';
import { TodayPlanPanel } from './TodayPlanPanel';
import { publishHainanWeekForDate } from '../hainanWeek';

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

function dayDiffInput(a: string, b: string): number {
  const start = new Date(`${a.slice(0, 10)}T12:00:00`).getTime();
  const end = new Date(`${b.slice(0, 10)}T12:00:00`).getTime();
  return Math.round((end - start) / 86400000);
}

/**
 * “全部”作用范围：把这次 occurrence 的位移/时长变化换算到主事件，
 * 保留系列锚点，而不是把主事件开始日改成这次 occurrence 的日期。
 */
function shiftMasterRange(
  event: CalendarEvent,
  startAt: string,
  endAt: string,
  allDay: boolean,
): { startAt: string; endAt: string } {
  if (allDay) {
    const startDelta = dayDiffInput(event.occurrenceStart, startAt);
    const endDelta = dayDiffInput(event.occurrenceEnd, endAt);
    return {
      startAt: addDaysInput(event.startAt, startDelta),
      endAt: addDaysInput(event.endAt, endDelta),
    };
  }
  const startDelta = Date.parse(startAt) - Date.parse(event.occurrenceStart);
  const endDelta = Date.parse(endAt) - Date.parse(event.occurrenceEnd);
  return {
    startAt: new Date(Date.parse(event.startAt) + startDelta).toISOString(),
    endAt: new Date(Date.parse(event.endAt) + endDelta).toISOString(),
  };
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
    // 用这次 occurrence 的日期/时间，而不是主事件；否则点 2/14 会显示 1/31。
    start: event.allDay ? event.occurrenceStart.slice(0, 10) : dateTimeInput(event.occurrenceStart),
    end: event.allDay ? event.occurrenceEnd.slice(0, 10) : dateTimeInput(event.occurrenceEnd),
    category: event.category,
    important: event.important,
    recurrence: event.recurrence,
    recurrenceUntil: event.recurrenceUntil ?? '',
    remindStart: event.remindStart,
    remindBefore: event.remindBefore,
  };
}

export function CalendarRoom({ onNotice }: Props) {
  const queryClient = useQueryClient();
  const [range, setRange] = useState(() => {
    const initial = monthRange();
    return { start: initial.start.toISOString(), end: initial.end.toISOString() };
  });
  const [view, setView] = useState<CalendarView>('dayGridMonth');
  const [roomTab, setRoomTab] = useState<'today' | 'calendar'>('calendar');
  const [density, setDensity] = useState<Density>('stacked');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [viewTitle, setViewTitle] = useState('');
  const [form, setForm] = useState<EventForm | null>(null);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [taskForm, setTaskForm] = useState<TaskForm | null>(null);
  const [taskEditing, setTaskEditing] = useState<ScheduleTask | null>(null);
  const [busy, setBusy] = useState(false);
  const [scopePrompt, setScopePrompt] = useState<{
    title: string;
    description: string;
    action: (scope: CalendarEditScope) => Promise<void>;
  } | null>(null);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categoryDraft, setCategoryDraft] = useState<CalendarCategory[]>([]);
  const [taskListOpen, setTaskListOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const calendarRef = useRef<FullCalendar | null>(null);
  const rangeRef = useRef({ start: new Date(range.start), end: new Date(range.end) });

  // 请求按 range 做 queryKey：快速翻月时旧响应只会落回旧 key，不会覆盖当前月份。
  const calendarQuery = useQuery({
    queryKey: ['calendar', range.start, range.end],
    queryFn: () => window.lab.getCalendar(range.start, range.end),
  });
  const scheduleQuery = useQuery({
    queryKey: ['schedule'],
    queryFn: () => window.lab.getSchedule(),
    staleTime: 30_000,
  });
  const snapshot = calendarQuery.data ?? null;
  const tasks = scheduleQuery.data?.tasks ?? [];

  useEffect(() => {
    if (!calendarQuery.error) return;
    onNotice(
      calendarQuery.error instanceof Error
        ? calendarQuery.error.message
        : String(calendarQuery.error),
    );
  }, [calendarQuery.error, onNotice]);

  const categories = snapshot?.categories ?? [];
  const categoryById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  );

  // 日历选中的日期就是海南课程的“当前教学周”来源；周视图翻页时再由 datesSet 补一次。
  useEffect(() => {
    publishHainanWeekForDate(selectedDate);
  }, [selectedDate]);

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
          event.isException ? 'is-exception' : '',
        ].filter(Boolean),
        extendedProps: {
          kind: event.source === 'cycle' ? 'cycle' : 'calendar',
          masterId: event.masterId,
          category: event.category,
          color,
          important: event.important,
          status: event.status,
          source: event.source,
          recurrence: event.recurrence,
          isException: event.isException === true,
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
          editable: false,
          startEditable: false,
          durationEditable: false,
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

  async function afterMutation(): Promise<void> {
    // Query 自己会合并并发请求；这里只负责让当前日历/任务重新取数。
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['calendar'] }),
      queryClient.invalidateQueries({ queryKey: ['schedule'] }),
    ]);
  }

  /** 例外事件的 id 里保存的是原始 occurrence 键；改时间后 occurrenceStart 会变。 */
  function occurrenceKey(event: CalendarEvent): string {
    const prefix = `${event.masterId}@`;
    return event.id.startsWith(prefix) ? event.id.slice(prefix.length) : event.occurrenceStart;
  }

  async function runWithBusy(run: () => Promise<void>, reload = true): Promise<void> {
    setBusy(true);
    try {
      await run();
      if (reload) await afterMutation();
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  function askScope(
    title: string,
    description: string,
    action: (scope: CalendarEditScope) => Promise<void>,
  ): void {
    setScopePrompt({ title, description, action });
  }

  async function chooseScope(scope: CalendarEditScope): Promise<void> {
    const prompt = scopePrompt;
    if (!prompt) return;
    await runWithBusy(async () => {
      await prompt.action(scope);
      setScopePrompt(null);
    });
  }

  function updateEvent(
    event: CalendarEvent,
    input: Partial<CalendarEventInput>,
    scope: CalendarEditScope,
  ): Promise<CalendarEvent> {
    return window.lab.updateCalendarEvent({
      id: event.masterId,
      ...input,
      // 单次例外只改它自己；其他情况按用户选择的范围。
      scope: event.isException ? 'occurrence' : scope,
      occurrenceStart: event.isException || scope !== 'all' ? occurrenceKey(event) : undefined,
    });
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

  /**
   * 切视图时以选中的日期为锚点。
   *
   * FullCalendar 的 `changeView(viewType)` 不带日期时会沿用内部 `currentDate`
   * （初值是今天），在月视图里点选的日期会被丢掉，所以先 `gotoDate` 把
   * `currentDate` 移到选中日，再切视图；之后 prev/next 也从这一天算起。
   */
  function switchView(next: CalendarView): void {
    setView(next);
    const api = calendarRef.current?.getApi();
    if (!api) return;
    api.gotoDate(selectedDate);
    api.changeView(next);
  }

  function goToday(): void {
    setSelectedDate(todayStr());
    calendarRef.current?.getApi().today();
  }

  function resetCatDraft(): void {
    setCategoryDraft(categories.map((category) => ({ ...category })));
    setCategoryOpen(true);
  }

  async function saveCategories(): Promise<void> {
    setBusy(true);
    try {
      await window.lab.saveCalendarCategories(categoryDraft);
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

    if (!editing) {
      await runWithBusy(async () => {
        await window.lab.createCalendarEvent(input);
        onNotice('日程已添加。');
        closeForm();
      });
      return;
    }

    const event = editing;
    const doUpdate = async (scope: CalendarEditScope): Promise<void> => {
      const scoped =
        event.recurrence !== 'none' && !event.isException && scope === 'all'
          ? { ...input, ...shiftMasterRange(event, startAt, endAt, form.allDay) }
          : input;
      await updateEvent(event, scoped, scope);
      onNotice(scope === 'occurrence' ? '这一次已更新。' : '日程已更新。');
      closeForm();
    };
    if (event.recurrence !== 'none' && !event.isException) {
      askScope('修改重复日程', '这次改动应用到哪一段？', doUpdate);
      return;
    }
    await runWithBusy(() => doUpdate(event.isException ? 'occurrence' : 'all'));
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
        // 单次例外的完成/重要只改这一条，不要连带整条系列。
        scope: event.isException ? 'occurrence' : 'all',
        occurrenceStart: event.isException ? occurrenceKey(event) : undefined,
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
    const doRemove = async (scope: CalendarEditScope): Promise<void> => {
      await window.lab.deleteCalendarEvent({
        id: event.masterId,
        scope: event.isException ? 'occurrence' : scope,
        occurrenceStart:
          event.isException || scope !== 'all' ? occurrenceKey(event) : undefined,
      });
      onNotice(
        scope === 'occurrence'
          ? '这一次已删除。'
          : scope === 'following'
            ? '此后所有已删除。'
            : '日程已删除。',
      );
      closeForm();
    };
    if (event.recurrence !== 'none' && !event.isException) {
      askScope('删除重复日程', '删除哪一段？', doRemove);
      return;
    }
    if (!window.confirm(`删除「${event.title}」？`)) return;
    await runWithBusy(() => doRemove(event.isException ? 'occurrence' : 'all'));
  }

  async function handleMove(
    info: EventDropArg | EventResizeDoneArg,
    kind: 'drop' | 'resize',
  ): Promise<void> {
    // 先撤销 FullCalendar 的乐观更新；真正的数据以服务端刷新为准。
    info.revert();
    const current = snapshot?.events.find((event) => event.id === info.event.id);
    if (!current) return;
    if (current.source !== 'manual') {
      onNotice('自动生成的经期日期不能直接拖动；到“设置 → 关于你 → 经期”改。');
      return;
    }
    const allDay = info.event.allDay;
    const start = info.event.start;
    if (!start) return;
    const end = info.event.end ?? new Date(start.getTime() + (allDay ? 86400000 : 3600000));
    const startAt = allDay ? ymd(start) : start.toISOString();
    const endAt = allDay ? ymd(end) : end.toISOString();
    const scopedInput = (scope: CalendarEditScope): Partial<CalendarEventInput> => {
      if (scope !== 'all' || current.recurrence === 'none') {
        return { startAt, endAt, allDay };
      }
      return { ...shiftMasterRange(current, startAt, endAt, allDay), allDay };
    };
    const doUpdate = async (scope: CalendarEditScope): Promise<void> => {
      await updateEvent(current, scopedInput(scope), scope);
      onNotice(
        (kind === 'drop' ? '时间已调整' : '时长已调整') +
          (scope === 'occurrence' ? '（仅此次）。' : '。'),
      );
    };
    if (current.isException || current.recurrence === 'none') {
      await runWithBusy(() => doUpdate(current.isException ? 'occurrence' : 'all'));
      return;
    }
    askScope(
      kind === 'drop' ? '移动重复日程' : '调整重复日程',
      '这次调整应用到哪一段？',
      doUpdate,
    );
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

  async function importEvents(events: CalendarEventInput[]): Promise<void> {
    let ok = 0;
    let failed = 0;
    for (const input of events) {
      try {
        await window.lab.createCalendarEvent(input);
        ok += 1;
      } catch {
        failed += 1;
      }
    }
    onNotice(failed ? `导入 ${ok} 条，${failed} 条失败。` : `已导入 ${ok} 条日程。`);
    await afterMutation();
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
  // “今天”页签始终显示今天（计划页用的也是今天），不跟着日历里选中的日期跑。
  const todayKey = todayStr();
  const todayDateObject = new Date(`${todayKey}T12:00:00`);
  const headerDate = roomTab === 'today' ? todayDateObject : selectedDateObject;
  const headerWeek = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][headerDate.getDay()];
  const headerTitle =
    roomTab === 'today'
      ? `${headerDate.getFullYear()}年${headerDate.getMonth() + 1}月`
      : viewTitle || '日历';

  return (
    <div className={`calendar-room density-${density}${roomTab === 'today' ? ' is-today' : ''}`}>
      <div className="calendar-toolbar">
        <div className="calendar-title">
          <h2>{headerTitle}</h2>
          <span>
            {headerDate.getMonth() + 1}月{headerDate.getDate()}日 · {headerWeek}
            {roomTab === 'today' || selectedDate === todayKey ? ' · 今天' : ''}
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
          <button type="button" className="cal-tool" onClick={goToday}>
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
          {/* biome-ignore lint/a11y/useSemanticElements: 横向分段按钮用 role=group，不改成 fieldset 以保留布局 */}
          <div className="cal-seg" role="group" aria-label="视图">
            {(Object.keys(VIEW_LABEL) as CalendarView[]).map((item) => (
              <button
                key={item}
                type="button"
                className={view === item ? 'on' : ''}
                onClick={() => switchView(item)}
              >
                {VIEW_LABEL[item]}
              </button>
            ))}
          </div>
          {/* biome-ignore lint/a11y/useSemanticElements: 横向分段按钮用 role=group，不改成 fieldset 以保留布局 */}
          <div className="cal-seg" role="group" aria-label="事件密度">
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
          <button type="button" className="cal-tool" onClick={() => setImportOpen(true)}>
            导入
          </button>
          <button type="button" className="cal-tool" onClick={() => setTaskListOpen(true)}>
            任务
          </button>
        </div>
      </div>

      <div className="calendar-room-tabs" role="tablist" aria-label="日程视图">
        <button
          type="button"
          role="tab"
          aria-selected={roomTab === 'today'}
          className={roomTab === 'today' ? 'active' : ''}
          onClick={() => setRoomTab('today')}
        >
          今天
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={roomTab === 'calendar'}
          className={roomTab === 'calendar' ? 'active' : ''}
          onClick={() => setRoomTab('calendar')}
        >
          日历
        </button>
      </div>

      {roomTab === 'calendar' ? (
      <div className="calendar-body">
        <section className="calendar-pane">
          <FullCalendar
            ref={calendarRef}
            plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
            initialView="dayGridMonth"
            initialDate={new Date()}
            locales={[zhCnLocale]}
            locale="zh-cn"
            slotMinTime="06:00:00"
            slotMaxTime="22:00:00"
            scrollTime="06:00:00"
            firstDay={1}
            headerToolbar={false}
            height="100%"
            fixedWeekCount={false}
            showNonCurrentDates
            dayMaxEvents={3}
            moreLinkClick="popover"
            moreLinkContent={(arg) => `+${arg.num}`}
            events={fcEvents}
            editable
            eventDrop={(info) => void handleMove(info, 'drop')}
            eventResize={(info) => void handleMove(info, 'resize')}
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
                onNotice(
                  '这是根据经期历史（实际）和中位数预测（预计）自动生成的日期；到“设置 → 关于你 → 经期”补录、修改或删除记录。',
                );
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
              // datesSet 在一次渲染里可能重复触发；只有范围真的变了才更新 state，
              // 否则 setRange 会引发“渲染 → datesSet → setRange”的循环。
              const nextStart = arg.start.toISOString();
              const nextEnd = arg.end.toISOString();
              setRange((prev) =>
                prev.start === nextStart && prev.end === nextEnd
                  ? prev
                  : { start: nextStart, end: nextEnd },
              );
              // 翻月/翻周/切视图后，选中的日期可能已经不在可见范围里；跟到新范围的
              // 起点（月=当月 1 号、周=周一、日=当天），再切“日/周”时才不会跳回旧日期。
              const selectedMarker = new Date(`${selectedDate}T12:00:00`);
              if (selectedMarker < arg.start || selectedMarker >= arg.end) {
                setSelectedDate(ymd(arg.view.currentStart));
              }
              if (arg.view.type === 'timeGridWeek') {
                publishHainanWeekForDate(arg.view.currentStart);
              }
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
                isException?: boolean;
              };
              return [
                'cal-event',
                props.kind === 'task' ? 'cal-task-event' : '',
                props.status === 'done' ? 'is-done' : '',
                props.important ? 'is-important' : '',
                props.isException ? 'is-exception' : '',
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
              {editing?.isException ? (
                <p className="hint">这是单次例外；保存只改这一次，不影响后面的重复。</p>
              ) : editing && editing.recurrence !== 'none' ? (
                <p className="hint">这是重复日程；保存/删除时会让你选“仅此次 / 此后所有 / 全部”。</p>
              ) : null}
              <label className="field">
                <span>标题</span>
                <input
                  value={form.title}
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
                <label className="field field-wide">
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
                <label className="field field-wide">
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
                  <label className="field field-wide">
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
                <label className="field field-wide">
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
                <label className="field field-wide">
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
      ) : (
        <TodayPlanPanel onNotice={onNotice} />
      )}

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

      {importOpen ? (
        <CalendarImportModal
          categories={categories}
          onImport={importEvents}
          onClose={() => setImportOpen(false)}
        />
      ) : null}

      {scopePrompt ? (
        <CalendarScopeDialog
          title={scopePrompt.title}
          description={scopePrompt.description}
          busy={busy}
          onChoose={(scope) => void chooseScope(scope)}
          onCancel={() => {
            if (!busy) setScopePrompt(null);
          }}
        />
      ) : null}
    </div>
  );
}
