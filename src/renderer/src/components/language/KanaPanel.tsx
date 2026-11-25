import { useEffect, useMemo, useState } from 'react';
import {
  allKana,
  checkRomaji,
  kanaQuizOptions,
  kanaRows,
  type KanaCell,
  type KanaScript,
} from '@shared/kana';

type KanaMode = 'browse' | 'quiz' | 'typing';

function randomKana(pool: KanaCell[]): KanaCell {
  return pool[Math.floor(Math.random() * pool.length)] ?? { kana: 'あ', romaji: 'a', row: 'あ' };
}

export function KanaPanel() {
  const [script, setScript] = useState<KanaScript>('hiragana');
  const [voiced, setVoiced] = useState(false);
  const [mode, setMode] = useState<KanaMode>('browse');
  const [question, setQuestion] = useState<KanaCell>(() => randomKana(allKana('hiragana')));
  const [options, setOptions] = useState<string[]>([]);
  const [chosen, setChosen] = useState('');
  const [typed, setTyped] = useState('');
  const [feedback, setFeedback] = useState('');
  const [score, setScore] = useState({ attempts: 0, correct: 0 });

  const pool = useMemo(() => allKana(script, voiced), [script, voiced]);
  const rows = useMemo(() => kanaRows(script, voiced), [script, voiced]);

  useEffect(() => {
    setQuestion(randomKana(allKana(script, voiced)));
    setOptions([]);
    setChosen('');
    setTyped('');
    setFeedback('');
  }, [script, voiced, mode]);

  function nextQuiz(): void {
    const next = randomKana(pool);
    setQuestion(next);
    setOptions(kanaQuizOptions(next, pool));
    setChosen('');
    setTyped('');
    setFeedback('');
  }

  function choose(option: string): void {
    if (chosen) return;
    setChosen(option);
    const ok = option === question.romaji;
    setFeedback(ok ? '对，读音是 ' + question.romaji : '不对，正确答案是 ' + question.romaji);
    setScore((current) => ({ attempts: current.attempts + 1, correct: current.correct + (ok ? 1 : 0) }));
  }

  function submitTyping(): void {
    const ok = checkRomaji(typed, question.romaji);
    setFeedback(ok ? '对，读音是 ' + question.romaji : '不对，正确答案是 ' + question.romaji);
    setScore((current) => ({ attempts: current.attempts + 1, correct: current.correct + (ok ? 1 : 0) }));
  }

  const accuracy = score.attempts ? Math.round((score.correct / score.attempts) * 100) : 0;

  return (
    <section className="lang-kana-panel">
      <div className="lang-kana-toolbar">
        <div className="inline-row">
          {(['hiragana', 'katakana'] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={script === value ? 'active' : ''}
              onClick={() => setScript(value)}
            >
              {value === 'hiragana' ? '平假名' : '片假名'}
            </button>
          ))}
        </div>
        <div className="inline-row">
          {(
            [
              ['browse', '五十音图'],
              ['quiz', '认读'],
              ['typing', '打字'],
            ] as Array<[KanaMode, string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={mode === value ? 'active' : ''}
              onClick={() => setMode(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="inline-row">
          <input type="checkbox" checked={voiced} onChange={(event) => setVoiced(event.target.checked)} />
          <span className="hint">显示浊音/半浊音</span>
        </label>
        {score.attempts ? (
          <span className="hint">
            正确率 {accuracy}% · {score.correct}/{score.attempts}
          </span>
        ) : null}
      </div>

      {mode === 'browse' ? (
        <div className="lang-kana-grid">
          {rows.map((cells, rowIndex) => (
            <div className="lang-kana-row" key={`${script}-${rowIndex}`}>
              {cells.map((cell) => (
                <button
                  key={cell.kana}
                  type="button"
                  className="lang-kana-cell"
                  title={`${cell.kana} = ${cell.romaji}`}
                  onClick={() => setQuestion(cell)}
                >
                  <strong>{cell.kana}</strong>
                  <small>{cell.romaji}</small>
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : mode === 'quiz' ? (
        <div className="lang-kana-quiz">
          <p className="hint">这个假名读什么？</p>
          <div className="lang-kana-question">{question.kana}</div>
          {!options.length ? (
            <button type="button" className="primary" onClick={nextQuiz}>
              开始
            </button>
          ) : (
            <div className="lang-kana-options">
              {options.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={
                    chosen
                      ? option === question.romaji
                        ? 'correct'
                        : option === chosen
                          ? 'wrong'
                          : ''
                      : ''
                  }
                  onClick={() => choose(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
          {feedback ? <p className="hint">{feedback}</p> : null}
          {chosen ? (
            <button type="button" className="ghost small" onClick={nextQuiz}>
              下一个
            </button>
          ) : null}
        </div>
      ) : (
        <div className="lang-kana-quiz">
          <p className="hint">用罗马音输入读音（shi/si、chi/ti 都算对）</p>
          <div className="lang-kana-question">{question.kana}</div>
          <div className="inline-row">
            <input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitTyping();
              }}
              placeholder="输入 romaji"
              aria-label="输入罗马音"
            />
            <button type="button" className="primary" onClick={submitTyping}>
              检查
            </button>
            <button type="button" className="ghost small" onClick={nextQuiz}>
              下一个
            </button>
          </div>
          {feedback ? <p className="hint">{feedback}</p> : null}
        </div>
      )}
    </section>
  );
}
