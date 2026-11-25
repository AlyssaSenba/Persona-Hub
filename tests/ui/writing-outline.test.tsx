import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  WritingChapter,
  WritingProject,
  WritingProjectDetail,
  WritingScene,
} from '@shared/types';
import { WritingOutlinePanel } from '../../src/renderer/src/components/WritingOutlinePanel';

const NOW = '2026-11-25T00:00:00.000Z';

function project(): WritingProject {
  return {
    id: 'p1',
    title: '大纲测试',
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
    parts: [],
    chapters: [chapter('c1', '第一章', null, 1), chapter('c2', '第二章', null, 2)],
    scenes: [
      scene('s1', '场景一', 'c1', 1),
      scene('s2', '场景二', 'c1', 2),
      scene('s3', '场景三', 'c2', 1),
    ],
    beats: [],
    serverNow: NOW,
  };
}

function renderPanel(onReorder = vi.fn()) {
  render(
    <WritingOutlinePanel
      detail={detail()}
      activeSceneId="s1"
      onSelectScene={vi.fn()}
      onReorder={onReorder}
      onUpdateChapter={vi.fn(async () => true)}
      onUpdateScene={vi.fn(async () => true)}
    />,
  );
  return onReorder;
}

function sceneButton(title: string): HTMLElement {
  const node = screen.getByText(title).closest('button');
  if (!node) throw new Error(`找不到场景按钮：${title}`);
  return node;
}

// 场景的拖放落点就在标题按钮上（输入/状态下拉不参与插入）。
function sceneTarget(title: string): HTMLElement {
  return sceneButton(title);
}

function chapterCard(title: string): HTMLElement {
  const node = screen.getByText(title).closest('article');
  if (!node) throw new Error(`找不到章卡：${title}`);
  return node as HTMLElement;
}

describe('WritingOutlinePanel 拖拽', () => {
  it('场景拖到同章另一场：按换位语义重排，不改父级', () => {
    const onReorder = renderPanel();
    fireEvent.dragStart(sceneButton('场景一'));
    fireEvent.dragOver(sceneTarget('场景二'));
    expect(sceneTarget('场景二').className).toContain('is-drop-target');
    fireEvent.drop(sceneTarget('场景二'));
    expect(onReorder).toHaveBeenCalledWith('scene', ['s2', 's1'], undefined);
  });

  it('场景拖到另一章的场景上：插到它前面，并带上目标章 id', () => {
    const onReorder = renderPanel();
    fireEvent.dragStart(sceneButton('场景一'));
    fireEvent.dragOver(sceneTarget('场景三'));
    fireEvent.drop(sceneTarget('场景三'));
    expect(onReorder).toHaveBeenCalledWith('scene', ['s1', 's3'], 'c2');
  });

  it('场景拖到另一章空白处：追加到该章末尾', () => {
    const onReorder = renderPanel();
    fireEvent.dragStart(sceneButton('场景二'));
    const target = chapterCard('第二章');
    fireEvent.dragOver(target);
    expect(target.className).toContain('is-drop-target');
    fireEvent.drop(target);
    expect(onReorder).toHaveBeenCalledWith('scene', ['s3', 's2'], 'c2');
  });

  it('拖拽结束清掉落点高亮', () => {
    const onReorder = renderPanel();
    fireEvent.dragStart(sceneButton('场景一'));
    const target = chapterCard('第二章');
    fireEvent.dragOver(target);
    expect(target.className).toContain('is-drop-target');
    fireEvent.dragEnd(sceneButton('场景一'));
    expect(chapterCard('第二章').className).not.toContain('is-drop-target');
    expect(onReorder).not.toHaveBeenCalled();
  });
});
