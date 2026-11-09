import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CalendarEvent,
  CalendarSnapshot,
  ScheduleSnapshot,
  ScheduleTask,
} from '@shared/types';

vi.mock('@fullcalendar/react', () => ({
  default: (props: {
    events?: Array<{ id: string; title: string }>;
    datesSet?: (arg: {
      start: Date;
      end: Date;
      view: { type: string; title: string; currentStart: Date };
    }) => void;
  }) => (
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
      <ul>
        {(props.events ?? []).map((event) => (
          <li key={event.id}>{event.title}</li>
        ))}
      </ul>
    </div>
  ),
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

  it('datesSet 范围变化后切换 queryKey 并重新拉取新日期范围', async () => {
    renderCalendar();
    await waitFor(() => expect(lab.getCalendar).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'mock-next-month' }));
    await waitFor(() => expect(lab.getCalendar).toHaveBeenCalledTimes(2));
    const [start, end] = lab.getCalendar.mock.calls[1] as [string, string];
    expect(start).toBe('2026-12-01T00:00:00.000Z');
    expect(end).toBe('2027-01-01T00:00:00.000Z');
  });
});
