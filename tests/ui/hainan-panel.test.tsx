import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HainanPanel } from '../../src/renderer/src/components/language/HainanPanel';

const state = {
  attempts: [],
  draft: '',
  writingText: '',
  assessments: {},
};

function stubLab(): void {
  Object.defineProperty(window, 'lab', {
    value: {
      getHainanState: vi.fn(async () => state),
      gradeHainanMos: vi.fn(async () => ({ result: {}, attempt: {} })),
      saveHainanWriting: vi.fn(async () => ({ state })),
      saveHainanAssessment: vi.fn(async () => ({ state })),
      getLanguageQueue: vi.fn(async () => ({ cards: [], stats: null, serverNow: '' })),
    },
    configurable: true,
  });
}

function renderPanel(course: 'eap' | 'acw') {
  return render(<HainanPanel course={course} onNotice={vi.fn()} />);
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('persona.hainanWeek.v2', '7');
  stubLab();
});

describe('HainanPanel 课程周', () => {
  it('周次条是 1–15 周，默认停在第 7 周并显示行政周和日期', () => {
    renderPanel('eap');
    expect(screen.getAllByRole('tab')).toHaveLength(15);
    expect(screen.getByRole('tab', { name: '第 15 周' })).toBeTruthy();
    expect(screen.getByText(/行政周 11 · 11\/9–11\/15/)).toBeTruthy();
    expect(screen.getByText(/Week 7 · 本周 · MOS revision/)).toBeTruthy();
  });

  it('切到第 10 周显示 11/30–12/6 的 source-based paragraph', () => {
    renderPanel('eap');
    fireEvent.click(screen.getByRole('tab', { name: '第 10 周' }));
    expect(screen.getByText(/行政周 14 · 11\/30–12\/6/)).toBeTruthy();
    expect(screen.getByText(/Source-based body paragraph/)).toBeTruthy();
    expect(screen.queryByText(/Poster 项目/)).toBeNull();
  });

  it('ACW 第 10 周起显示 Poster 项目，第 14 周没有新词卡', () => {
    renderPanel('acw');
    fireEvent.click(screen.getByRole('tab', { name: '第 10 周' }));
    expect(screen.getByText('Cybersecurity')).toBeTruthy();
    expect(screen.getByText(/Poster 项目 · Future Careers/)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: '第 14 周' }));
    expect(screen.getByText(/本周没有新的词卡/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '背这一周' })).toBeNull();
  });
});
