import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WritingAiInput, WritingAiResult } from '@shared/types';
import { WritingAiPanel } from '../../src/renderer/src/components/WritingAiPanel';

let lab: {
  streamWritingAi: ReturnType<typeof vi.fn>;
};

beforeEach(() => {
  lab = {
    streamWritingAi: vi.fn(
      async (input: WritingAiInput, onChunk: (text: string) => void): Promise<WritingAiResult> => {
        onChunk('第一段。');
        onChunk('第二段。');
        return { text: '第一段。第二段。', model: 'deepseek-flash', mode: input.mode };
      },
    ),
  };
  Object.defineProperty(window, 'lab', { value: lab, configurable: true });
});

afterEach(() => {
  vi.restoreAllMocks();
});

function renderPanel(onNotice = vi.fn()) {
  render(<WritingAiPanel projectId="p1" sceneId="s1" onNotice={onNotice} />);
  return { onNotice };
}

describe('WritingAiPanel 流式', () => {
  it('逐段回调并显示最终回复，发送时走流式接口', async () => {
    const { onNotice } = renderPanel();

    fireEvent.click(screen.getByRole('button', { name: '发送' }));
    expect(await screen.findByText('第一段。第二段。')).toBeTruthy();
    expect(lab.streamWritingAi).toHaveBeenCalledTimes(1);
    expect(lab.streamWritingAi.mock.calls[0]?.[0]).toMatchObject({
      projectId: 'p1',
      sceneId: 's1',
      mode: 'review',
    });
    expect(onNotice).toHaveBeenCalledWith('AI 已回复。');
  });

  it('失败时显示错误', async () => {
    lab.streamWritingAi.mockRejectedValueOnce(new Error('API Key 无效。'));
    renderPanel();

    fireEvent.click(screen.getByRole('button', { name: '发送' }));
    expect(await screen.findByText('API Key 无效。')).toBeTruthy();
  });

  it('可以停止生成，保留已生成片段', async () => {
    let aborted = false;
    lab.streamWritingAi.mockImplementation(
      (_input: WritingAiInput, onChunk: (text: string) => void, signal?: AbortSignal) =>
        new Promise<WritingAiResult>((_resolve, reject) => {
          onChunk('半句。');
          signal?.addEventListener('abort', () => {
            aborted = true;
            reject(new Error('aborted'));
          });
        }),
    );
    const { onNotice } = renderPanel();

    fireEvent.click(screen.getByRole('button', { name: '发送' }));
    expect(await screen.findByText('半句。')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '停止' }));
    await waitFor(() => expect(aborted).toBe(true));
    expect(onNotice).toHaveBeenCalledWith('已停止生成，保留已生成的部分。');
  });
});
