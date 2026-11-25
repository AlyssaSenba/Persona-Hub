import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FuriganaText } from '../../src/renderer/src/components/FuriganaText';

describe('FuriganaText', () => {
  it('把 {汉字|假名} 渲染成 ruby，并保留普通文本', () => {
    const { container } = render(<FuriganaText text="今日は{雨|あめ}です。" />);
    expect(container.textContent).toBe('今日は雨あめです。');
    const ruby = container.querySelector('ruby');
    expect(ruby?.textContent).toBe('雨あめ');
    expect(ruby?.querySelector('rt')?.textContent).toBe('あめ');
  });

  it('支持多行与没有注音的句子', () => {
    const { container } = render(<FuriganaText text={'第一行\n{食|た}べる'} />);
    expect(container.querySelectorAll('br')).toHaveLength(1);
    expect(container.querySelectorAll('ruby')).toHaveLength(1);
    expect(container.textContent).toBe('第一行食たべる');
  });
});
