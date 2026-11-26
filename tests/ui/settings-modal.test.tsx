import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackupEntry, LabSettings, PublicSettings } from '@shared/types';
import { SettingsModal } from '../../src/renderer/src/components/SettingsModal';

function renderFiles(
  initialSection: 'files' | 'about' = 'files',
  onNotice = vi.fn(),
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: 0, gcTime: 0 } } });
  const props = {
    settings: {} as PublicSettings,
    form: { chatRetention: 200 } as LabSettings,
    apiKeyInput: '',
    saving: false,
    personaPath: 'C:\\data\\persona.md',
    patches: [],
    theme: { mode: 'dark', accent: 'amber' } as const,
    onFormChange: vi.fn(),
    onApiKeyChange: vi.fn(),
    onThemeChange: vi.fn(),
    onSave: vi.fn(),
    onClearKey: vi.fn(),
    onRevert: vi.fn(),
    onActivate: vi.fn(),
    onClose: vi.fn(),
    initialSection,
  };
  render(
    <QueryClientProvider client={client}>
      <SettingsModal {...props} />
    </QueryClientProvider>,
  );
  return { onNotice, props };
}

let backups: BackupEntry[];
let lab: Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  backups = [
    {
      name: 'manual-20261109-2300',
      kind: 'manual',
      createdAt: '2026-11-09T15:00:00.000Z',
      bytes: 2048,
    },
    {
      name: 'auto-20261109',
      kind: 'auto',
      createdAt: '2026-11-09T08:00:00.000Z',
      bytes: 1024,
    },
  ];
  lab = {
    listBackups: vi.fn(async () => ({ backups })),
    backupData: vi.fn(async () => ({
      path: 'data/backups/manual-new',
      createdAt: '2026-11-09T16:00:00.000Z',
      files: [],
    })),
    restoreBackup: vi.fn(async (name: string) => ({
      ok: true,
      name,
      requestedAt: '2026-11-09T16:01:00.000Z',
      restartRequired: true,
    })),
  };
  Object.defineProperty(window, 'lab', { value: lab, configurable: true });
  Object.defineProperty(window, 'confirm', { value: vi.fn(() => true), configurable: true });
});

describe('SettingsModal files section', () => {
  it('用 useQuery 加载备份列表并显示手动/自动项', async () => {
    renderFiles();
    expect(await screen.findByText(/手动 ·/)).toBeTruthy();
    expect(screen.getByText(/自动 ·/)).toBeTruthy();
    expect(lab.listBackups).toHaveBeenCalledTimes(1);
  });

  it('立即备份后刷新列表并显示结果', async () => {
    renderFiles();
    await screen.findByText(/手动 ·/);
    fireEvent.click(screen.getByRole('button', { name: '立即备份' }));
    await waitFor(() => expect(lab.backupData).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/已备份到/)).toBeTruthy();
    await waitFor(() => expect(lab.listBackups).toHaveBeenCalledTimes(2));
  });

  it('选择备份并恢复，调用 mutation 并显示重启提示', async () => {
    renderFiles();
    await screen.findByText(/手动 ·/);
    const select = screen.getByRole('combobox', { name: '从备份恢复' });
    fireEvent.change(select, { target: { value: 'manual-20261109-2300' } });
    fireEvent.click(screen.getByRole('button', { name: '恢复（重启后生效）' }));
    await waitFor(() => expect(lab.restoreBackup).toHaveBeenCalledWith('manual-20261109-2300'));
    expect(await screen.findByText(/退出并重新打开应用后生效/)).toBeTruthy();
  });
});

describe('SettingsModal about section', () => {
  it('列出日语第三方来源、许可和 AI 初译说明，且不显示保存按钮', async () => {
    renderFiles('about');
    expect(await screen.findByRole('heading', { name: '关于 AI伙伴' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '第三方数据与许可' })).toBeTruthy();
    expect(screen.getByText('OpenJLPT')).toBeTruthy();
    expect(screen.getByText('Japanese-Chinese-thesaurus')).toBeTruthy();
    expect(screen.getByText(/97 条中文词义/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '保存' })).toBeNull();
  });
});
