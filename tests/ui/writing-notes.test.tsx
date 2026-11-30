import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WritingNote, WritingNotesSnapshot } from '@shared/types';
import { WritingNotesPanel } from '../../src/renderer/src/components/WritingNotesPanel';

const NOW = '2026-11-30T00:00:00.000Z';

const note: WritingNote = {
  id: 'n1',
  projectId: 'p1',
  text: '告白那天下雨',
  tags: '氛围',
  createdAt: NOW,
  updatedAt: NOW,
};

const snapshot: WritingNotesSnapshot = { notes: [note], serverNow: NOW };

let lab: Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  lab = {
    getWritingNotes: vi.fn(async () => snapshot),
    createWritingNote: vi.fn(async () => snapshot),
    updateWritingNote: vi.fn(async () => snapshot),
    deleteWritingNote: vi.fn(async () => snapshot),
  };
  Object.defineProperty(window, 'lab', { value: lab, configurable: true });
});

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: 0, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <WritingNotesPanel projectId="p1" onNotice={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe('WritingNotesPanel', () => {
  it('列出当前作品的随记，空内容不提交', async () => {
    renderPanel();
    expect(await screen.findByText('告白那天下雨')).toBeTruthy();
    expect(screen.getByText(/氛围 · 11月30日/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '记一条' }));
    expect(await screen.findByText('先写点什么再记。')).toBeTruthy();
    expect(lab.createWritingNote).not.toHaveBeenCalled();
  });
});
