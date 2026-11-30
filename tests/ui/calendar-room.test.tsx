import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CalendarEvent,
  CalendarSnapshot,
  ScheduleSnapshot,
  ScheduleTask,
} from '@shared/types';

const { calendarApi } = vi.hoisted(() => ({
  calendarApi: {
    changeView: vi.fn(),
    gotoDate: vi.fn(),
    today: vi.fn(),
  },
}));

vi.mock('@fullcalendar/react', () => ({
  default: (props: {
    ref?: { current: { getApi: () => typeof calendarApi } | null };
    events?: Array<{ id: string; title: string }>;
    datesSet?: (arg: {
      start: Date;
      end: Date;
      view: { type: string; title: string; currentStart: Date };
    }) => void;
    dateClick?: (arg: { dateStr: string; allDay: boolean }) => void;
  }) => {
    // CalendarRoom 通过 ref.current.getApi() 控制视图；React 19 允许函数组件直接拿 ref。
    if (props.ref) props.ref.current = { getApi: () => calendarApi };
    return (
      <div data-testid="mock-calendar">
        <button
          type="button"
          onClick={() =>
            props.datesSet?.({
              start: new Date('2026-12-01T00:00:00.000Z'),
              end: new Date('2027-01-01T00:00:00.000Z'),
              view: {
                type: 'dayGridMonth',
                title: '2026年12月',
                currentStart: new Date('2026-12-01T00:00:00.000Z'),
              },
            })
          }
        >
          mock-next-month
        </button>
        <button
          type="button"
          onClick={() => props.dateClick?.({ dateStr: '2026-11-02', allDay: true })}
        >
          mock-day-2026-11-02
        </button>
        <ul>
          {(props.events ?? []).map((event) => (
            <li key={event.id}>{event.title}</li>
          ))}
        </ul>
      </div>
    );
  },
}));

import { CalendarRoom } from '../../src/renderer/src/components/CalendarRoom';

function calendarEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'e1',
    masterId: 'e1',
    title: '雅思模考',
    notes: '',
    startAt: '2026-11-10T02:00:00.000Z',
    endAt: '2026-11-10T03:00:00.000Z',
    occurrenceStart: '2026-11-10T02:00:00.000Z',
    occurrenceEnd: '2026-11-10T03:00:00.000Z',
    allDay: false,
    category: 'study',
    status: 'planned',
    important: false,
    recurrence: 'none',
    rrule: null,
    recurrenceUntil: null,
    remindStart: false,
    remindBefore: 0,
    source: 'manual',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  } as CalendarEvent;
}

function task(overrides: Partial<ScheduleTask> = {}): ScheduleTask {
  return {
    id: 't1',
    title: '写周报',
    notes: '',
    dueAt: '2026-11-11T02:00:00.000Z',
    durationMin: 30,
    priority: 1,
    tags: [],
    status: 'open',
    conditionType: 'manual',
    conditionTarget: 0,
    conditionFocusTitle: '',
    remind: false,
    remindedAt: null,
    source: 'manual',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    completedAt: null,
    ...overrides,
  };
}

let calendar: CalendarSnapshot;
let schedule: ScheduleSnapshot;
let lab: Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  vi.clearAllMocks();
  calendar = {
    events: [calendarEvent()],
    categories: [{ id: 'study', label: '学习', color: '#8ab4f8', sort: 1 }],
    start: '2026-10-21T00:00:00.000Z',
    end: '2026-12-11T00:00:00.000Z',
    serverNow: new Date().toISOString(),
  };
  schedule = { tasks: [task()], serverNow: new Date().toISOString() };
  lab = {
    getCalendar: vi.fn(async () => calendar),
    getSchedule: vi.fn(async () => schedule),
    getPlanToday: vi.fn(async () => ({
      date: '2026-11-29',
      goals: [],
      stages: [],
      plan: null,
      progress: {
        focusMinutes: 0,
        languageReviews: 0,
        languageNew: 0,
        byDeck: {},
      },
      capacity: null,
      archive: [],
      serverNow: new Date().toISOString(),
    })),
  };
  Object.defineProperty(window, 'lab', { value: lab, configurable: true });
});

function renderCalendar() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: 0, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <CalendarRoom onNotice={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe('CalendarRoom', () => {
  it('按当前范围拉取日历，并把事件与日程任务投影到日历', async () => {
    renderCalendar();
    expect((await screen.findAllByText('雅思模考')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('写周报')).length).toBeGreaterThan(0);
    expect(lab.getCalendar).toHaveBeenCalledTimes(1);
    const [start, end] = lab.getCalendar.mock.calls[0] as [string, string];
    expect(Date.parse(start)).toBeLessThan(Date.parse(end));
  });

  it('“今天”页签仍显示今天的日期标题', async () => {
    renderCalendar();
    fireEvent.click(await screen.findByRole('tab', { name: '今天' }));
    const now = new Date();
    expect(
      await screen.findByText(new RegExp(`${now.getMonth() + 1}月${now.getDate()}日`)),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: new RegExp(`${now.getFullYear()}年${now.getMonth() + 1}月`),
      }),
    ).toBeTruthy();
  });

  it('datesSet 范围变化后切换 queryKey 并重新拉取新日期范围', async () => {
    renderCalendar();
    await waitFor(() => expect(lab.getCalendar).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'mock-next-month' }));
    await waitFor(() => expect(lab.getCalendar).toHaveBeenCalledTimes(2));
    const [start, end] = lab.getCalendar.mock.calls[1] as [string, string];
    expect(start).toBe('2026-12-01T00:00:00.000Z');
    expect(end).toBe('2027-01-01T00:00:00.000Z');
  });

  it('切到“日”视图时按选中的日期定位，而不是今天', async () => {
    renderCalendar();
    fireEvent.click(await screen.findByRole('button', { name: 'mock-day-2026-11-02' }));
    fireEvent.click(screen.getByRole('button', { name: '日' }));
    expect(calendarApi.gotoDate).toHaveBeenCalledWith('2026-11-02');
    expect(calendarApi.changeView).toHaveBeenCalledWith('timeGridDay');
    expect(calendarApi.today).not.toHaveBeenCalled();
  });

  it('翻到别的月份后，选中日期跟到新范围起点，切“日”不再用旧日期', async () => {
    renderCalendar();
    fireEvent.click(await screen.findByRole('button', { name: 'mock-day-2026-11-02' }));
    fireEvent.click(screen.getByRole('button', { name: 'mock-next-month' }));
    await waitFor(() => expect(screen.getByText(/12月1日/)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: '日' }));
    expect(calendarApi.gotoDate).toHaveBeenLastCalledWith('2026-12-01');
  });
});
