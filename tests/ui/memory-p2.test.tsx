import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LabSettings, MemoryCard, MemoryDuplicatePair, MemoryEpisodeView } from '@shared/types';
import { MemorySettings } from '../../src/renderer/src/components/MemorySettings';

function settings(overrides: Partial<LabSettings> = {}): LabSettings {
  return {
    aiName: '伙伴',
    aiNickname: '',
    userName: '',
    userNickname: '',
    userGender: 'unspecified',
    nationality: '',
    userNotes: '',
    addressPreference: 'you',
    relationship: 'couple',
    familyRole: 'unspecified',
    familyAddress: '',
    safeWord: '',
    demoMode: false,
    feedbackEnabled: false,
    memoryEnabled: true,
    memoryEpisodesEnabled: false,
    chatRetention: 200,
    r18Enabled: false,
    r18ConfirmedAt: '',
    dailyBudgetCny: 2,
    onboardingVersion: 1,
    periodEnabled: null,
    periodReminderEnabled: null,
    periodCycleDays: 28,
    periodLengthDays: 5,
    periodLastStart: '',
    activePatchIds: [],
    ...overrides,
  };
}

const episode: MemoryEpisodeView = {
  id: 'ep1',
  title: '昨晚聊小说',
  summary: '用户：聊小说续写；他：建议从雨戏切入',
  summaryKind: 'model',
  room: 'chat',
  startedAt: '2026-11-16T01:20:00.000Z',
  endedAt: '2026-11-16T01:25:00.000Z',
  tags: ['chat'],
  sensitivity: 'normal',
  status: 'active',
  sourceRefs: ['m1'],
};

function card(id: string, text: string): MemoryCard {
  return {
    id,
    namespace: 'global/core',
    module: 'chat',
    room: 'chat',
    sharePolicy: 'global',
    schemaVersion: 1,
    layer: 'semantic',
    kind: 'fact',
    text,
    subject: 'user',
    speaker: 'user',
    claim: 'fact',
    tags: [],
    context: '',
    confidence: 0.9,
    sourceRefs: [],
    visibility: 'visible',
    sensitivity: 'normal',
    r18: false,
    status: 'active',
    createdAt: '2026-11-20T00:00:00.000Z',
    updatedAt: '2026-11-20T00:00:00.000Z',
    timeSource: 'message',
  };
}

const pair: MemoryDuplicatePair = {
  score: 0.91,
  a: card('a1', '用户每天早上七点半出门'),
  b: card('b1', '用户每天早上七点半出门。'),
};

const snapshot = { cards: [pair.a, pair.b], inboxCount: 0, activeCount: 2 };

let lab: Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  localStorage.clear();
  lab = {
    getMemory: vi.fn(async () => snapshot),
    getMemoryEpisodes: vi.fn(async () => [episode]),
    setMemoryEpisodeStatus: vi.fn(async () => ({ ok: true })),
    getMemoryEpisodeMessages: vi.fn(async () => ({ id: 'ep1', messages: [] })),
    deleteMemoryEpisode: vi.fn(async () => ({ ok: true })),
    getMemoryDuplicates: vi.fn(async () => [pair]),
    updateMemory: vi.fn(async () => snapshot),
  };
  Object.defineProperty(window, 'lab', { value: lab, configurable: true });
});

describe('记忆 P2：情节归档', () => {
  function episodeRow(): HTMLElement {
    const row = screen.getByText('昨晚聊小说').closest('.patch-row');
    if (!row) throw new Error('找不到情节行');
    return row as HTMLElement;
  }

  it('归档一条情节会调 setMemoryEpisodeStatus 并刷新列表', async () => {
    render(<MemorySettings form={settings()} onFormChange={vi.fn()} />);
    expect(await screen.findByText('昨晚聊小说')).toBeTruthy();

    fireEvent.click(within(episodeRow()).getByRole('button', { name: '归档' }));
    await waitFor(() =>
      expect(lab.setMemoryEpisodeStatus).toHaveBeenCalledWith('ep1', 'archived'),
    );
    await waitFor(() => expect(lab.getMemoryEpisodes).toHaveBeenCalledTimes(2));
    expect(screen.getByText(/已归档这条情节/)).toBeTruthy();
  });

  it('勾选“显示已归档”会带 includeArchived 重新拉取', async () => {
    render(<MemorySettings form={settings()} onFormChange={vi.fn()} />);
    await screen.findByText('昨晚聊小说');
    fireEvent.click(screen.getByRole('checkbox', { name: /显示已归档情节/ }));
    await waitFor(() =>
      expect(lab.getMemoryEpisodes).toHaveBeenLastCalledWith(30, true),
    );
  });
});

describe('记忆 P2：重复候选', () => {
  it('查找重复后可以保留 A，另一张归档', async () => {
    render(<MemorySettings form={settings()} onFormChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '查找重复卡' }));
    expect(await screen.findByText('A：用户每天早上七点半出门')).toBeTruthy();
    expect(screen.getByText('B：用户每天早上七点半出门。')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '保留 A' }));
    await waitFor(() =>
      expect(lab.updateMemory).toHaveBeenCalledWith({ id: 'b1', action: 'archive' }),
    );
    await waitFor(() => expect(screen.queryByText('保留 A')).toBeNull());
  });

  it('合并…可编辑文本，保存后改 A 并归档 B', async () => {
    render(<MemorySettings form={settings()} onFormChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '查找重复卡' }));
    await screen.findByText('A：用户每天早上七点半出门');

    fireEvent.click(screen.getByRole('button', { name: '合并…' }));
    const textarea = screen.getByLabelText('合并后的记忆文本');
    fireEvent.change(textarea, { target: { value: '用户每天早上七点半出门上班' } });
    fireEvent.click(screen.getByRole('button', { name: '保存合并（保留 A）' }));

    await waitFor(() =>
      expect(lab.updateMemory).toHaveBeenCalledWith({
        id: 'a1',
        action: 'edit',
        text: '用户每天早上七点半出门上班',
      }),
    );
    expect(lab.updateMemory).toHaveBeenCalledWith({ id: 'b1', action: 'archive' });
  });

  it('忽略后候选消失，并写进本地忽略列表', async () => {
    render(<MemorySettings form={settings()} onFormChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '查找重复卡' }));
    await screen.findByText('A：用户每天早上七点半出门');

    fireEvent.click(screen.getByRole('button', { name: '忽略' }));
    await waitFor(() => expect(screen.queryByText('保留 A')).toBeNull());
    const raw = localStorage.getItem('persona-memory-duplicate-ignored') ?? '';
    expect(raw.includes('a1') && raw.includes('b1')).toBe(true);
  });
});
