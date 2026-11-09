import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Note, NoteSnapshot } from '@shared/types';
import { NotesRoom } from '../../src/renderer/src/components/NotesRoom';
import { useNotesPrefs } from '../../src/renderer/src/store/notesPrefs';

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'n1',
    text: '今天写了一段随记',
    visible: true,
    sensitive: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function snapshot(notes: Note[]): NoteSnapshot {
  return {
    notes,
    visibleCount: notes.filter((item) => item.visible).length,
    serverNow: new Date().toISOString(),
  };
}

function renderRoom(onNotice = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: 0, gcTime: 0 } },
  });
  render(
    <QueryClientProvider client={client}>
      <NotesRoom onNotice={onNotice} />
    </QueryClientProvider>,
  );
  return { onNotice };
}

let current: NoteSnapshot;

beforeEach(() => {
  current = snapshot([note()]);
  useNotesPrefs.setState({ filter: 'all' });
  const lab = {
    getNotes: vi.fn(async () => current),
    createNote: vi.fn(async (input: { text: string; visible?: boolean }) => {
      current = snapshot([
        ...current.notes,
        note({
          id: `n${current.notes.length + 1}`,
          text: input.text,
          visible: input.visible ?? true,
        }),
      ]);
      return current;
    }),
    updateNote: vi.fn(async (input: { id: string; text?: string; visible?: boolean }) => {
      current = snapshot(
        current.notes.map((item) =>
          item.id === input.id
            ? {
                ...item,
                text: input.text ?? item.text,
                visible: input.visible ?? item.visible,
              }
            : item,
        ),
      );
      return current;
    }),
    deleteNote: vi.fn(async (id: string) => {
      current = snapshot(current.notes.filter((item) => item.id !== id));
      return current;
    }),
  };
  Object.defineProperty(window, 'lab', { value: lab, configurable: true });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('NotesRoom', () => {
  it('首次加载用 useQuery 拉随记并渲染列表', async () => {
    renderRoom();
    expect(screen.getByText('正在读取…')).toBeTruthy();
    expect(await screen.findByText('今天写了一段随记')).toBeTruthy();
    expect(screen.getByText('共 1 条 · 1 条 AI 可见')).toBeTruthy();
  });

  it('发布新随记后立即写入缓存，不需要手动刷新', async () => {
    const { onNotice } = renderRoom();
    await screen.findByText('今天写了一段随记');
    fireEvent.change(screen.getByPlaceholderText('今天发生的事、没说出口的话、想记下来的念头……'), {
      target: { value: '新的随记' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发布' }));
    expect(await screen.findByText('新的随记')).toBeTruthy();
    expect(window.lab.createNote).toHaveBeenCalledWith({ text: '新的随记', visible: true });
    expect(onNotice).toHaveBeenCalled();
    expect(screen.getByText('共 2 条 · 2 条 AI 可见')).toBeTruthy();
  });

  it('删除编辑中的随记后列表立即更新', async () => {
    Object.defineProperty(window, 'confirm', { value: vi.fn(() => true), configurable: true });
    renderRoom();
    fireEvent.click(await screen.findByRole('button', { name: /今天写了一段随记/ }));
    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    await waitFor(() => expect(window.lab.deleteNote).toHaveBeenCalledWith('n1'));
    await waitFor(() => expect(screen.queryByText('今天写了一段随记')).toBeNull());
  });

  it('筛选偏好写入 Zustand，切换后只显示对应可见性', async () => {
    current = snapshot([
      note({ id: 'n1', text: '给 AI 看的' }),
      note({ id: 'n2', text: '只给自己看的', visible: false }),
    ]);
    renderRoom();
    await screen.findByText('给 AI 看的');
    fireEvent.click(screen.getByRole('tab', { name: '仅自己' }));
    await waitFor(() => expect(screen.queryByText('给 AI 看的')).toBeNull());
    expect(screen.getByText('只给自己看的')).toBeTruthy();
    expect(useNotesPrefs.getState().filter).toBe('hidden');
  });
});
