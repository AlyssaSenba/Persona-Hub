import type { ReactNode } from 'react';

const RUBY = /\{([^|{}]+)\|([^|{}]+)\}/g;

function renderLine(line: string, key: number): ReactNode {
  const nodes: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  RUBY.lastIndex = 0;
  while ((match = RUBY.exec(line))) {
    if (match.index > last) nodes.push(line.slice(last, match.index));
    nodes.push(
      <ruby key={`${key}-${match.index}`}>
        {match[1]}
        <rt>{match[2]}</rt>
      </ruby>,
    );
    last = match.index + match[0].length;
  }
  if (last < line.length) nodes.push(line.slice(last));
  return nodes.length ? nodes : line;
}

/** 把 `{漢字|かんじ}` 渲染成 ruby；普通文本原样输出，换行保留。 */
export function FuriganaText({ text }: { text: string }) {
  const lines = String(text ?? '').split('\n');
  return (
    <>
      {lines.map((line, index) => (
        <span key={index}>
          {renderLine(line, index)}
          {index < lines.length - 1 ? <br /> : null}
        </span>
      ))}
    </>
  );
}
