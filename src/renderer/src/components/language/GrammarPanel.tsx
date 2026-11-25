import { useMemo, useState } from 'react';
import grammarData from '@shared/ja-grammar-n5n3.json';
import { FuriganaText } from '../FuriganaText';

interface GrammarExample {
  ja: string;
  furigana: string;
  en: string;
}
interface GrammarPoint {
  id: string;
  level: 'N5' | 'N4' | 'N3';
  pattern: string;
  romaji: string;
  meaningZh: string;
  meaningEn: string;
  formation: string;
  examples: GrammarExample[];
  notesEn: string;
  tags: string[];
}

const POINTS = (grammarData as { points: GrammarPoint[] }).points;
const LEVELS = ['ALL', 'N5', 'N4', 'N3'] as const;

export function GrammarPanel() {
  const [level, setLevel] = useState<(typeof LEVELS)[number]>('ALL');
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState(POINTS[0]?.id ?? '');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return POINTS.filter((point) => {
      if (level !== 'ALL' && point.level !== level) return false;
      if (!needle) return true;
      return [point.pattern, point.romaji, point.meaningZh, point.meaningEn].some((value) =>
        value.toLowerCase().includes(needle),
      );
    });
  }, [level, query]);

  const active = filtered.find((point) => point.id === activeId) ?? filtered[0] ?? POINTS[0];

  return (
    <section className="lang-grammar-panel">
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
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜语法 / 读音 / 中文"
          aria-label="搜索语法"
        />
        <span className="hint">{filtered.length} 个语法点</span>
      </div>

      <div className="lang-grammar-layout">
        <div className="lang-grammar-list">
          {filtered.map((point) => (
            <button
              key={point.id}
              type="button"
              className={point.id === active?.id ? 'active' : ''}
              onClick={() => setActiveId(point.id)}
            >
              <span>{point.pattern}</span>
              <small>{point.level}</small>
            </button>
          ))}
          {!filtered.length ? <p className="hint">没有匹配的语法点。</p> : null}
        </div>

        {active ? (
          <div className="lang-grammar-detail">
            <h3>{active.pattern}</h3>
            <p className="hint">
              {active.level} · {active.romaji}
            </p>
            <p>
              <strong>意思：</strong>
              {active.meaningZh || active.meaningEn}
              {!active.meaningZh ? <span className="lang-en-badge">EN</span> : null}
            </p>
            <p>
              <strong>接续：</strong>
              {active.formation}
            </p>
            {active.examples.map((example, index) => (
              <div className="lang-grammar-example" key={`${active.id}-${index}`}>
                <p>
                  <FuriganaText text={example.furigana || example.ja} />
                </p>
                <p className="hint">{example.en}</p>
              </div>
            ))}
            {active.notesEn ? <p className="hint">{active.notesEn}</p> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
