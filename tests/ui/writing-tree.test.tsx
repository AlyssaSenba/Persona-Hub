import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  WritingChapter,
  WritingPart,
  WritingProject,
  WritingProjectDetail,
  WritingScene,
} from '@shared/types';
import { WritingTree } from '../../src/renderer/src/components/WritingTree';

const NOW = '2026-11-25T00:00:00.000Z';

function project(): WritingProject {
  return {
    id: 'p1',
    title: '测试作品',
    kind: 'novel',
    status: 'drafting',
    targetWords: 0,
    dailyGoal: 0,
    color: '',
    summary: '',
    wordCount: 0,
    sceneCount: 3,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function part(id: string, title: string, sortOrder: number): WritingPart {
  return { id, projectId: 'p1', title, sortOrder, createdAt: NOW, updatedAt: NOW };
}

function chapter(id: string, title: string, partId: string | null, sortOrder: number): WritingChapter {
  return {
    id,
    projectId: 'p1',
    partId,
    title,
    synopsis: '',
    notes: '',
    status: 'draft',
    tags: [],
    wordCount: 0,
    sortOrder,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function scene(id: string, title: string, chapterId: string, sortOrder: number): WritingScene {
  return {
    id,
    projectId: 'p1',
    chapterId,
    title,
    contentMd: '',
    synopsis: '',
    notes: '',
    planningState: 'flexible',
    status: 'draft',
    tags: [],
    fontRanges: [],
    wordCount: 0,
    sortOrder,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function detail(): WritingProjectDetail {
  return {
    project: project(),
    parts: [part('part1', '第一卷', 1)],
    chapters: [chapter('c1', '第一章', 'part1', 1), chapter('c2', '第二章', null, 1)],
    scenes: [
      scene('s1', '场景一', 'c1', 1),
      scene('s2', '场景二', 'c1', 2),
      scene('s3', '场景三', 'c2', 1),
    ],
    beats: [],
    serverNow: NOW,
  };
}

function renderTree(onReorder = vi.fn()) {
  render(
    <WritingTree
      detail={detail()}
      activeSceneId="s1"
      onSelectScene={vi.fn()}
      onAddPart={vi.fn()}
      onAddChapter={vi.fn()}
      onAddScene={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onReorder={onReorder}
      onUpdateChapter={vi.fn(async () => true)}
      onUpdateScene={vi.fn(async () => true)}
    />,
  );
  return onReorder;
}

function sceneRow(title: string): HTMLElement {
  const item = screen.getByText(title).closest('li');
  if (!item) throw new Error(`找不到场景行：${title}`);
  return item;
}

function chapterRow(title: string): HTMLElement {
  const item = screen.getByText(title).closest('li');
  if (!item) throw new Error(`找不到章行：${title}`);
  return item;
}

describe('WritingTree 拖拽', () => {
  it('场景拖到另一章：整组顺序带上目标章 id', () => {
    const onReorder = renderTree();
    fireEvent.dragStart(sceneRow('场景一'));
    const target = chapterRow('第二章');
    fireEvent.dragOver(target);
    expect(target.className).toContain('is-drop-target');
    fireEvent.drop(target);
    expect(onReorder).toHaveBeenCalledWith('scene', ['s3', 's1'], 'c2');
  });

  it('场景拖到同章另一场：保留原来的换位语义，不动父级', () => {
    const onReorder = renderTree();
    fireEvent.dragStart(sceneRow('场景一'));
    const target = sceneRow('场景二');
    fireEvent.dragOver(target);
    fireEvent.drop(target);
    expect(onReorder).toHaveBeenCalledWith('scene', ['s2', 's1'], undefined);
  });

  it('章拖到卷上：整组顺序带上目标卷 id', () => {
    const onReorder = renderTree();
    fireEvent.dragStart(chapterRow('第二章'));
    const target = screen.getByLabelText('第一卷');
    fireEvent.dragOver(target);
    expect(target.className).toContain('is-drop-target');
    fireEvent.drop(target);
    expect(onReorder).toHaveBeenCalledWith('chapter', ['c1', 'c2'], 'part1');
  });

  it('把场景拖到未分卷区不触发移动', () => {
    const onReorder = renderTree();
    fireEvent.dragStart(sceneRow('场景一'));
    const root = screen.getByLabelText('未分卷');
    fireEvent.dragOver(root);
    fireEvent.drop(root);
    expect(onReorder).not.toHaveBeenCalled();
  });

  it('拖拽结束后清掉落点高亮', () => {
    const onReorder = renderTree();
    fireEvent.dragStart(sceneRow('场景一'));
    const target = chapterRow('第二章');
    fireEvent.dragOver(target);
    expect(target.className).toContain('is-drop-target');
    fireEvent.dragEnd(sceneRow('场景一'));
    expect(chapterRow('第二章').className).not.toContain('is-drop-target');
    expect(onReorder).not.toHaveBeenCalled();
  });
});
