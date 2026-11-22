import { useMemo, useState } from 'react';
import { WRITING_GLOSSARY } from './writingGlossary';

export function WritingGlossary() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return WRITING_GLOSSARY;
    return WRITING_GLOSSARY.filter((entry) =>
      [entry.term, entry.plain, entry.here, ...entry.aliases]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [query]);

  return (
    <>
      <button
        type="button"
        className="ghost small writing-help-button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        title="写作词典：不懂的词点这里"
      >
        ? 写作词典
      </button>
      {open ? (
        <div className="writing-glossary" role="dialog" aria-label="写作词典">
          <div className="writing-glossary-head">
            <div>
              <h3>写作词典</h3>
              <p className="muted">主界面只用大白话；这里对照别的软件的说法。</p>
            </div>
            <button type="button" className="ghost small" onClick={() => setOpen(false)}>
              关闭
            </button>
          </div>
          <input
            className="writing-glossary-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜词：Binder、节拍、Codex……"
            aria-label="搜索写作词典"
          />
          <div className="writing-glossary-list">
            {entries.map((entry) => (
              <article key={entry.term} className="writing-glossary-entry">
                <h4>
                  {entry.term}
                  {entry.aliases.length ? (
                    <small>（{entry.aliases.join(' / ')}）</small>
                  ) : null}
                </h4>
                <p>{entry.plain}</p>
                <p className="writing-glossary-here">在我们这里：{entry.here}</p>
                {entry.example ? <p className="muted">例：{entry.example}</p> : null}
              </article>
            ))}
            {!entries.length ? <p className="muted">没搜到。换个词试试。</p> : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
