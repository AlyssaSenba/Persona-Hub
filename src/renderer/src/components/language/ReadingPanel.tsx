import { useMemo, useState } from 'react';
import { JA_READING_PASSAGES, stripFurigana, type JapaneseReadingLevel } from '@shared/ja-reading';
import { FuriganaText } from '../FuriganaText';

const LEVELS = ['ALL', 'N5', 'N4', 'N3'] as const;

export function ReadingPanel() {
  const [level, setLevel] = useState<(typeof LEVELS)[number]>('ALL');
  const [activeId, setActiveId] = useState(JA_READING_PASSAGES[0]?.id ?? '');
  const [showTranslation, setShowTranslation] = useState(false);
  const [showFurigana, setShowFurigana] = useState(true);

  const filtered = useMemo(
    () => JA_READING_PASSAGES.filter((item) => level === 'ALL' || item.level === level),
    [level],
  );
  const active = filtered.find((item) => item.id === activeId) ?? filtered[0] ?? JA_READING_PASSAGES[0];
  const body = active?.body.split('\n') ?? [];
  const translation = active?.translation.split('\n') ?? [];

  return (
    <section className="lang-reading-panel">
      <div className="lang-kana-toolbar">
        <div className="inline-row">
          {LEVELS.map((value) => (
            <button
              key={value}
              type="button"
              className={level === value ? 'active' : ''}
              onClick={() => setLevel(value)}
            >
              {value === 'ALL' ? '全部' : value}
            </button>
          ))}
        </div>
        <label className="inline-row">
          <input
            type="checkbox"
            checked={showFurigana}
            onChange={(event) => setShowFurigana(event.target.checked)}
          />
          <span className="hint">振假名</span>
        </label>
        <label className="inline-row">
          <input
            type="checkbox"
            checked={showTranslation}
            onChange={(event) => setShowTranslation(event.target.checked)}
          />
          <span className="hint">显示中文</span>
        </label>
      </div>

      <div className="lang-reading-list">
        {filtered.map((item) => (
          <button
            key={item.id}
            type="button"
            className={item.id === active?.id ? 'active' : ''}
            onClick={() => setActiveId(item.id)}
          >
            <span>{item.title}</span>
            <small>
              {item.level} · {item.tags.join(' / ')}
            </small>
          </button>
        ))}
      </div>

      {active ? (
        <article className="lang-reading-article">
          <h3>
            {active.title}
            <span className="hint">{active.level}</span>
          </h3>
          <div className="lang-reading-body">
            {body.map((line, index) => (
              <p key={index}>
                {showFurigana ? <FuriganaText text={line} /> : stripFurigana(line)}
              </p>
            ))}
          </div>
          {showTranslation ? (
            <div className="lang-reading-translation">
              {translation.map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </div>
          ) : null}
          <p className="hint">原创 N5–N3 分级短文；{showFurigana ? '振假名可关' : '已隐藏振假名'}。</p>
        </article>
      ) : null}
    </section>
  );
}
