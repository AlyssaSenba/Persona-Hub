import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ActionRecord } from '@shared/types';
import { ActionPanel } from '../../src/renderer/src/components/ActionPanel';

function action(overrides: Partial<ActionRecord> = {}): ActionRecord {
  const now = new Date().toISOString();
  return {
    id: 'a1',
    kind: 'create_task',
    status: 'proposed',
    preview: '创建任务「写周报」',
    payload: { title: '写周报' },
    result: null,
    error: '',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('ActionPanel', () => {
  it('待确认时显示按钮并回调 confirm', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const onDismiss = vi.fn();
    render(
      <ActionPanel
        actions={[action()]}
        busyId={null}
        onConfirm={onConfirm}
        onCancel={onCancel}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByText('等你确认')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '确认创建' }));
    expect(onConfirm).toHaveBeenCalledWith('a1');

    fireEvent.click(screen.getByRole('button', { name: '隐藏这张卡' }));
    expect(onDismiss).toHaveBeenCalledWith('a1');
  });

  it('executing 显示“正在执行”且没有确认按钮', () => {
    render(
      <ActionPanel
        actions={[action({ status: 'executing' })]}
        busyId={null}
        onConfirm={() => undefined}
        onCancel={() => undefined}
        onDismiss={() => undefined}
      />,
    );
    expect(screen.getByText('正在执行')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '确认创建' })).toBeNull();
  });

  it('失败记录显示“没有执行”和预览', () => {
    render(
      <ActionPanel
        actions={[action({ status: 'failed', error: '找不到这条任务' })]}
        busyId={null}
        onConfirm={() => undefined}
        onCancel={() => undefined}
        onDismiss={() => undefined}
      />,
    );
    expect(screen.getByText('没有执行')).toBeTruthy();
    expect(screen.getByText('创建任务「写周报」')).toBeTruthy();
  });

  it('执行中断记录显示“执行中断”，没有确认按钮', () => {
    render(
      <ActionPanel
        actions={[action({ status: 'interrupted', error: '上次执行被中断' })]}
        busyId={null}
        onConfirm={() => undefined}
        onCancel={() => undefined}
        onDismiss={() => undefined}
      />,
    );
    expect(screen.getByText('执行中断')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '确认创建' })).toBeNull();
  });
});

