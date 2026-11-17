import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LabSettings } from '@shared/types';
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

beforeEach(() => {
  const lab = {
    getMemory: vi.fn(async () => ({ cards: [], inboxCount: 0, activeCount: 0 })),
    getMemoryEpisodes: vi.fn(async () => []),
    getMemoryEpisodeMessages: vi.fn(async () => ({ id: 'ep1', messages: [] })),
    deleteMemoryEpisode: vi.fn(async () => ({ ok: true })),
  };
  Object.defineProperty(window, 'lab', { value: lab, configurable: true });
});

describe('MemorySettings L1 注入开关', () => {
  it('默认不勾选，勾选后把 memoryEpisodesEnabled 交给上层保存', async () => {
    const onFormChange = vi.fn();
    render(<MemorySettings form={settings()} onFormChange={onFormChange} />);
    const checkbox = screen.getByRole('checkbox', {
      name: '把最近情节摘要注入聊天（实验，默认关）',
    }) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    fireEvent.click(checkbox);
    expect(onFormChange).toHaveBeenCalledWith({ memoryEpisodesEnabled: true });
    await waitFor(() => expect(window.lab.getMemory).toHaveBeenCalled());
  });

  it('已开启时显示勾选状态', () => {
    render(
      <MemorySettings
        form={settings({ memoryEpisodesEnabled: true })}
        onFormChange={vi.fn()}
      />,
    );
    const checkbox = screen.getByRole('checkbox', {
      name: '把最近情节摘要注入聊天（实验，默认关）',
    }) as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
  });
});

describe('MemorySettings 情节纪要', () => {
  const episode = {
    id: 'ep1',
    title: '昨晚聊小说',
    summary: '用户：聊小说续写；他：建议从雨戏切入',
    summaryKind: 'model' as const,
    room: 'chat',
    startedAt: '2026-11-16T01:20:00.000Z',
    endedAt: '2026-11-16T01:25:00.000Z',
    tags: ['chat'],
    sensitivity: 'normal' as const,
    status: 'active' as const,
    sourceRefs: ['m1'],
  };

  it('列出情节，展开原文，两次点击才删除', async () => {
    const lab = window.lab as unknown as Record<string, ReturnType<typeof vi.fn>>;
    lab.getMemoryEpisodes = vi.fn(async () => [episode]);
    lab.getMemoryEpisodeMessages = vi.fn(async () => ({
      id: 'ep1',
      messages: [
        { id: 'm1', role: 'user', content: '昨晚聊的小说', createdAt: '2026-11-16T01:20:00.000Z' },
      ],
    }));
    lab.deleteMemoryEpisode = vi.fn(async () => ({ ok: true }));

    render(<MemorySettings form={settings()} onFormChange={vi.fn()} />);
    expect(await screen.findByText('昨晚聊小说')).toBeTruthy();
    expect(screen.getByText('模型纪要', { exact: false })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '展开原文' }));
    expect(await screen.findByText('你：昨晚聊的小说')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    expect(window.lab.deleteMemoryEpisode).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(window.lab.deleteMemoryEpisode).toHaveBeenCalledWith('ep1'));
    await waitFor(() => expect(screen.queryByText('昨晚聊小说')).toBeNull());
  });
});
