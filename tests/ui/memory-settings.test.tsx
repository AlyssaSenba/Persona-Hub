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
