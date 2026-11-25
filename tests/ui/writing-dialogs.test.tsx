import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { WritingProject } from '@shared/types';
import {
  WritingProjectSettingsDialog,
  WritingTextDialog,
} from '../../src/renderer/src/components/WritingDialogs';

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
    wordCount: 0,
    sceneCount: 0,
    archivedAt: null,
    createdAt: '2026-11-20T00:00:00.000Z',
    updatedAt: '2026-11-20T00:00:00.000Z',
    ...overrides,
  };
}

describe('WritingTextDialog', () => {
  it('回填默认值，Enter 提交去空格后的值', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <WritingTextDialog
        title="新建一卷"
        label="卷名"
        defaultValue="新的一卷"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    const input = screen.getByLabelText('卷名') as HTMLInputElement;
    expect(input.value).toBe('新的一卷');

    fireEvent.change(input, { target: { value: '  第一卷  ' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onConfirm).toHaveBeenCalledWith('第一卷');
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('Esc 取消，不提交', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <WritingTextDialog
        title="重命名场景"
        label="场景名"
        defaultValue="第一场"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('空值禁用确认按钮，Enter 也不提交', () => {
    const onConfirm = vi.fn();
    render(
      <WritingTextDialog
        title="新建场景"
        label="场景名"
        defaultValue="新的场景"
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );

    const input = screen.getByLabelText('场景名');
    fireEvent.change(input, { target: { value: '   ' } });
    const confirm = screen.getByRole('button', { name: '确定' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('允许空值时用空串提交（每日目标 0 = 不设）', () => {
    const onConfirm = vi.fn();
    render(
      <WritingTextDialog
        title="每日目标"
        label="每日目标字数"
        defaultValue="1000"
        allowEmpty
        numeric
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );

    const input = screen.getByLabelText('每日目标字数');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '确定' }));

    expect(onConfirm).toHaveBeenCalledWith('');
  });
});

describe('WritingProjectSettingsDialog', () => {
  it('一次提交作品名、目标字数、每日目标与简介', () => {
    const onConfirm = vi.fn();
    render(
      <WritingProjectSettingsDialog
        project={project()}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );

    expect((screen.getByLabelText('作品名') as HTMLInputElement).value).toBe('长夜之后');
    expect((screen.getByLabelText('目标字数') as HTMLInputElement).value).toBe('80000');
    expect((screen.getByLabelText('每日目标字数') as HTMLInputElement).value).toBe('1000');

    fireEvent.change(screen.getByLabelText('作品名'), { target: { value: ' 长夜之后 · 终章 ' } });
    fireEvent.change(screen.getByLabelText('目标字数'), { target: { value: '120000' } });
    fireEvent.change(screen.getByLabelText('每日目标字数'), { target: { value: '-5' } });
    fireEvent.change(screen.getByLabelText('作品简介'), { target: { value: '  一段话  ' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    expect(onConfirm).toHaveBeenCalledWith({
      title: '长夜之后 · 终章',
      targetWords: 120000,
      dailyGoal: 0,
      summary: '一段话',
    });
  });

  it('作品名为空时不能保存', () => {
    const onConfirm = vi.fn();
    render(
      <WritingProjectSettingsDialog
        project={project()}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText('作品名'), { target: { value: '   ' } });
    const save = screen.getByRole('button', { name: '保存' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    fireEvent.click(save);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
