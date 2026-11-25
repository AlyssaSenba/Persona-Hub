import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WritingProject, WritingSnapshot } from '@shared/types';
import { WritingShelf } from '../../src/renderer/src/components/WritingShelf';

const NOW = '2026-11-25T00:00:00.000Z';

function project(overrides: Partial<WritingProject> = {}): WritingProject {
  return {
    id: 'p1',
    title: '长夜之后',
    kind: 'novel',
    status: 'drafting',
    targetWords: 80000,
    dailyGoal: 1000,
    color: '',
    summary: '',
    wordCount: 1200,
    sceneCount: 4,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function snapshot(projects: WritingProject[]): WritingSnapshot {
  return { projects, serverNow: NOW };
}

let lab: {
  deleteWritingProject: ReturnType<typeof vi.fn>;
  archiveWritingProject: ReturnType<typeof vi.fn>;
  createWritingProject: ReturnType<typeof vi.fn>;
};

beforeEach(() => {
  lab = {
    deleteWritingProject: vi.fn(async () => snapshot([])),
    archiveWritingProject: vi.fn(async () => snapshot([project({ archivedAt: NOW })])),
    createWritingProject: vi.fn(),
  };
  Object.defineProperty(window, 'lab', { value: lab, configurable: true });
});

afterEach(() => {
  vi.restoreAllMocks();
});

function renderShelf(onNotice = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: 0, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <WritingShelf
        projects={[project()]}
        loading={false}
        error=""
        onOpen={vi.fn()}
        onCreated={vi.fn()}
        onNotice={onNotice}
      />
    </QueryClientProvider>,
  );
  return { onNotice };
}

describe('WritingShelf', () => {
  it('卡片删除：二次确认后才调用 deleteWritingProject', async () => {
    const { onNotice } = renderShelf();

    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    const dialog = screen.getByRole('dialog', { name: '删除《长夜之后》' });
    expect(within(dialog).getByText(/不能撤销/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: '删除作品' }));

    await waitFor(() => expect(lab.deleteWritingProject).toHaveBeenCalledWith('p1'));
    await waitFor(() => expect(onNotice).toHaveBeenCalledWith('已删除《长夜之后》。'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('取消删除不会调用接口', () => {
    renderShelf();
    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(lab.deleteWritingProject).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('归档也要先确认，确认后调 archiveWritingProject', async () => {
    renderShelf();
    fireEvent.click(screen.getByRole('button', { name: '归档' }));

    const dialog = screen.getByRole('dialog', { name: '归档《长夜之后》' });
    fireEvent.click(within(dialog).getByRole('button', { name: '归档' }));

    await waitFor(() =>
      expect(lab.archiveWritingProject).toHaveBeenCalledWith({ id: 'p1', archived: true }),
    );
    expect(lab.deleteWritingProject).not.toHaveBeenCalled();
  });
});
