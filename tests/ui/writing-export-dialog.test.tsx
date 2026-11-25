import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { WritingExportResult } from '@shared/types';
import { WritingExportDialog } from '../../src/renderer/src/components/WritingDialogs';

const RESULT: WritingExportResult = {
  path: 'C:\\PersonaHub\\data\\exports\\writing\\长夜之后-20261125',
  files: ['index.md', 'ch1.md', 'ch2.md'],
  format: 'markdown-dir',
};

const TARGETS = {
  chapter: { id: 'c1', title: '第一章' },
  scene: { id: 's1', title: '场景一' },
};

function renderDialog(
  onExport = vi.fn(async () => RESULT),
  scopeTargets: { chapter: { id: string; title: string } | null; scene: { id: string; title: string } | null } = TARGETS,
) {
  const onClose = vi.fn();
  render(
    <WritingExportDialog
      projectTitle="长夜之后"
      sceneCount={37}
      wordCount={26809}
      scopeTargets={scopeTargets}
      onExport={onExport}
      onClose={onClose}
    />,
  );
  return { onExport, onClose };
}

describe('WritingExportDialog', () => {
  it('默认整本 + Markdown 目录，成功后显示文件数和路径', async () => {
    const { onExport, onClose } = renderDialog();

    expect(screen.getByText(/37 场/)).toBeTruthy();
    expect((screen.getByRole('radio', { name: /Markdown 目录/ }) as HTMLInputElement).checked).toBe(
      true,
    );
    expect((screen.getByRole('radio', { name: /^整本/ }) as HTMLInputElement).checked).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: '开始导出' }));
    expect(onExport).toHaveBeenCalledWith('markdown-dir', { kind: 'all' });

    expect(await screen.findByText('已导出 3 个文件。')).toBeTruthy();
    expect(screen.getByText(RESULT.path)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '完成' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('可以切到纯文本 TXT、当前场景再导出', async () => {
    const { onExport } = renderDialog();

    fireEvent.click(screen.getByRole('radio', { name: /纯文本 TXT/ }));
    fireEvent.click(screen.getByRole('radio', { name: /当前场景/ }));
    expect((screen.getByRole('radio', { name: /当前场景/ }) as HTMLInputElement).checked).toBe(
      true,
    );

    fireEvent.click(screen.getByRole('button', { name: '开始导出' }));
    expect(onExport).toHaveBeenCalledWith('txt', { kind: 'scene', id: 's1' });
  });

  it('当前章范围带上章 id；没有打开场景时章/场不可选', async () => {
    const { onExport } = renderDialog();
    fireEvent.click(screen.getByRole('radio', { name: /当前章/ }));
    fireEvent.click(screen.getByRole('button', { name: '开始导出' }));
    expect(onExport).toHaveBeenCalledWith('markdown-dir', { kind: 'chapter', id: 'c1' });
  });

  it('没有当前章/场时两个范围选项禁用', () => {
    renderDialog(vi.fn(async () => RESULT), { chapter: null, scene: null });
    expect(
      (screen.getByRole('radio', { name: /当前章/ }) as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('radio', { name: /当前场景/ }) as HTMLInputElement).disabled,
    ).toBe(true);
  });

  it('失败时框内显示错误并能在重试', async () => {
    let attempt = 0;
    const onExport = vi.fn(async () => {
      attempt += 1;
      if (attempt === 1) throw new Error('磁盘满了');
      return RESULT;
    });
    renderDialog(onExport);

    fireEvent.click(screen.getByRole('button', { name: '开始导出' }));
    expect(await screen.findByText('导出失败：磁盘满了')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(onExport).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('已导出 3 个文件。')).toBeTruthy();
  });
});
