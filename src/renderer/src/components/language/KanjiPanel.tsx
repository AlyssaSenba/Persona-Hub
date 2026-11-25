import { useMemo, useState } from 'react';
import kanjiData from '@shared/ja-kanji-n5.json';

interface KanjiEntry {
  character: string;
  level: string;
  strokes: number;
  grade: number;
  freq: number;
  radical: string;
  onyomi: string[];
  kunyomi: string[];
  meanings: string[];
  words: string[];
}

const KANJI = kanjiData as KanjiEntry[];
const KNOWN_KEY = 'ja-kanji-n5-known';

function loadKnown(): Set<string> {
  try {
    const raw = localStorage.getItem(KNOWN_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

export function KanjiPanel() {
  const [active, setActive] = useState(0);
  const [known, setKnown] = useState<Set<string>>(loadKnown);
  const entry = KANJI[active] ?? KANJI[0];
  const knownCount = known.size;

  const words = useMemo(() => entry?.words ?? [], [entry]);

  function toggleKnown(): void {
    if (!entry) return;
    setKnown((current) => {
      const next = new Set(current);
      if (next.has(entry.character)) next.delete(entry.character);
      else next.add(entry.character);
      try {
        localStorage.setItem(KNOWN_KEY, JSON.stringify([...next]));
      } catch {
        // localStorage 不可用时只影响本次会话。
      }
      return next;
    });
  }

  if (!entry) return <p className="hint">汉字数据缺失。</p>;

  return (
    <section className="lang-kanji-panel">
      <div className="lang-kana-toolbar">
        <span className="hint">
          N5 汉字 {KANJI.length} 个 · 已认识 {knownCount} 个
        </span>
        <button type="button" className="ghost small" onClick={() => setActive((current) => (current + 1) % KANJI.length)}>
          下一个
        </button>
      </div>

      <div className="lang-kanji-list">
        {KANJI.map((item, index) => (
          <button
            key={item.character}
            type="button"
            className={`lang-kanji-chip${index === active ? ' active' : ''}${known.has(item.character) ? ' known' : ''}`}
            onClick={() => setActive(index)}
          >
            {item.character}
          </button>
        ))}
      </div>

      <div className="lang-kanji-detail">
        <div className="lang-kanji-main">{entry.character}</div>
        <div>
          <p className="hint">
            {entry.strokes} 画 · 部首 {entry.radical} · 频度 {entry.freq}
          </p>
          <p>
            <strong>音读：</strong>
            {entry.onyomi.length ? entry.onyomi.join('、') : '—'}
          </p>
          <p>
            <strong>训读：</strong>
            {entry.kunyomi.length ? entry.kunyomi.join('、') : '—'}
          </p>
          <p>
            <strong>英文释义：</strong>
            {entry.meanings.join('；')}
          </p>
          <p>
            <strong>例词：</strong>
            {words.length ? words.join('、') : '—'}
          </p>
          <button type="button" className="ghost small" onClick={toggleKnown}>
            {known.has(entry.character) ? '移出已认识' : '标记认识'}
          </button>
        </div>
      </div>
    </section>
  );
}
