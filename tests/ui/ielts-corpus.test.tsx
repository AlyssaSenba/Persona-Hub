import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IeltsCorpusSnapshot } from '@shared/types';
import { IeltsCorpusPanel } from '../../src/renderer/src/components/language/IeltsCorpusPanel';

function snapshot(): IeltsCorpusSnapshot {
  return {
    available: true,
    corpus: {
      version: 1,
      source: '测试讲义',
      updatedAt: '2026-12-07T00:00:00.000Z',
      topics: [
        {
          id: 'education',
          title: 'Education',
          titleZh: '教育',
          blocks: [
            { kind: 'heading', level: 1, text: 'Role & Function' },
            { kind: 'heading', level: 2, text: 'Traditional viewpoint' },
            { kind: 'point', level: 3, text: 'broaden knowledge' },
          ],
        },
      ],
      words: [
        {
          id: 'w-education-01',
          categoryId: 'education',
          category: 'Education',
          categoryZh: '教育类',
          en: 'curriculum',
          zh: '课程体系',
        },
      ],
      patterns: [
        {
          id: 'p-001',
          fnZh: '重要',
          fn: 'Importance',
          pattern: '___ be of paramount importance',
          usage: '极重要',
          example: 'Education is of paramount importance.',
        },
      ],
    },
    progress: { favorites: [], mastered: [], updatedAt: '' },
  };
}

let lab: {
  getIeltsWritingCorpus: ReturnType<typeof vi.fn>;
  saveIeltsCorpusProgress: ReturnType<typeof vi.fn>;
};

beforeEach(() => {
  lab = {
    getIeltsWritingCorpus: vi.fn(async () => snapshot()),
    saveIeltsCorpusProgress: vi.fn(async (input: { favorites?: string[]; mastered?: string[] }) => ({
      progress: {
        favorites: input.favorites ?? [],
        mastered: input.mastered ?? [],
        updatedAt: '2026-12-07T00:00:00.000Z',
      },
    })),
  };
  Object.defineProperty(window, 'lab', { value: lab, configurable: true });
});

function renderPanel() {
  const onNotice = vi.fn();
  const onInsert = vi.fn();
  render(
    <IeltsCorpusPanel
      onNotice={onNotice}
      onInsert={onInsert}
      canInsert={false}
      onBack={vi.fn()}
    />,
  );
  return { onNotice, onInsert };
}

describe('IeltsCorpusPanel', () => {
  it('加载素材，切换话题词并遮住/显示中文', async () => {
    renderPanel();
    expect(await screen.findByText('写作素材')).toBeTruthy();
    expect(screen.getByText(/1 话题/)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: '话题词' }));
    expect(await screen.findByText('curriculum')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '遮住中文' }));
    expect(screen.getByRole('button', { name: '点一下看中文' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '点一下看中文' }));
    expect(screen.getByText('课程体系')).toBeTruthy();
  });

  it('收藏写回进度，搜索结果可以插入', async () => {
    const { onInsert } = renderPanel();
    await screen.findByText('写作素材');
    fireEvent.click(screen.getByRole('tab', { name: '功能句' }));
    expect(await screen.findByText('___ be of paramount importance')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '☆' }));
    expect(lab.saveIeltsCorpusProgress).toHaveBeenCalledWith({ favorites: ['p-001'] });

    const search = screen.getByRole('searchbox', { name: '搜索素材' });
    fireEvent.change(search, { target: { value: '重要' } });
    expect(await screen.findByText('找到 1 条')).toBeTruthy();
    const insertButtons = screen.getAllByRole('button', { name: '复制去写' });
    fireEvent.click(insertButtons[0]);
    expect(onInsert).toHaveBeenCalledWith('___ be of paramount importance');
  });
});
