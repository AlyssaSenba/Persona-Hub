import { useCallback, useEffect, useState } from 'react';
import type {
  LanguageListeningAttempt,
  LanguageListeningCheckResult,
  LanguageListeningDrill,
  LanguageListeningKind,
} from '@shared/types';
import { errorText, speakSequence, stopSpeaking, type LanguagePanelProps } from './shared';

const KIND_LABEL: Record<LanguageListeningKind, string> = {
  form: '表单填空',
  notes: '笔记填空',
  choice: '单选',
  dictation: '逐句听写',
};

function attemptTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 雅思听力：TTS 仿真题 + 交卷判分 + 官方真人样题外链。 */
export function ListeningPanel({ onNotice }: LanguagePanelProps) {
  const [drills, setDrills] = useState<LanguageListeningDrill[]>([]);
  const [attempts, setAttempts] = useState<LanguageListeningAttempt[]>([]);
  const [activeId, setActiveId] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<LanguageListeningCheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0.95);

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await window.lab.getLanguageListening();
      setDrills(data.drills);
      setAttempts(data.attempts);
      setActiveId((previous) => {
        if (previous && data.drills.some((item) => item.id === previous)) return previous;
        return '';
      });
    } catch (reason) {
      setError(errorText(reason));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => () => stopSpeaking(), []);

  useEffect(() => {
    stopSpeaking();
    setPlaying(false);
    setAnswers({});
    setResult(null);
  }, [activeId]);

  const active = drills.find((item) => item.id === activeId) ?? null;

  function playAll(): void {
    if (!active) return;
    if (playing) {
      stopSpeaking();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    speakSequence(active.script.split('\n'), 'en', {
      rate,
      lang: 'en-GB',
      onDone: () => setPlaying(false),
    });
  }

  function playQuestion(index: number): void {
    if (!active) return;
    const line = active.script.split('\n')[index] ?? '';
    if (!line) return;
    setPlaying(true);
    speakSequence([line], 'en', {
      rate,
      lang: 'en-GB',
      onDone: () => setPlaying(false),
    });
  }

  async function submit(): Promise<void> {
    if (!active) return;
    setBusy(true);
    setError('');
    try {
      const payload: Record<string, string> = {};
      for (const question of active.questions) {
        payload[question.id] = answers[question.id] ?? '';
      }
      const response = await window.lab.checkLanguageListening({
        drillId: active.id,
        answers: payload,
      });
      setResult(response.result);
      setAttempts((previous) => [response.attempt, ...previous].slice(0, 10));
      onNotice(`听力判分：${response.result.score}/${response.result.total}。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  function reset(): void {
    setResult(null);
    setAnswers({});
    stopSpeaking();
    setPlaying(false);
  }

  function back(): void {
    stopSpeaking();
    setPlaying(false);
    setActiveId('');
  }

  return (
    <div className="lang-skill">
      <div className="lang-skill-head">
        <div>
          <h3>雅思听力</h3>
          <p className="muted">
            Section 1–4 仿真专项：TTS 朗读，交卷后给分、原文和错题。仿真题不是剑桥真题，分数只作练习参考；真人录音用下面的官方免费样题。
          </p>
        </div>
        <div className="lang-skill-actions">
          <button type="button" className="ghost small" onClick={() => void load()} disabled={busy}>
            刷新
          </button>
        </div>
      </div>

      <div className="lang-listen-links">
        <div>
          <b>真人音频：官方免费样题</b>
          <p className="muted">
            这些页面有完整录音和题目，App 不复制版权音频；做完可以把分数记到复盘里。
          </p>
        </div>
        <div className="lang-listen-link-row">
          <a
            className="lang-listen-link"
            href="https://ielts.org/take-a-test/preparation-resources/sample-test-questions/academic-test"
            target="_blank"
            rel="noreferrer"
          >
            IELTS 官方样题
          </a>
          <a
            className="lang-listen-link"
            href="https://takeielts.britishcouncil.org/take-ielts/prepare/free-ielts-english-practice-tests/listening"
            target="_blank"
            rel="noreferrer"
          >
            British Council
          </a>
          <a
            className="lang-listen-link"
            href="https://ielts.idp.com/prepare/free-practice-tests"
            target="_blank"
            rel="noreferrer"
          >
            IDP
          </a>
        </div>
      </div>

      {!active ? (
        <div className="lang-listen-list">
          {drills.map((drill) => (
            <button
              key={drill.id}
              type="button"
              className="lang-listen-card"
              onClick={() => setActiveId(drill.id)}
            >
              <span className="lang-listen-card-top">
                <b>Section {drill.section}</b>
                <span className="lang-level">{KIND_LABEL[drill.kind]}</span>
              </span>
              <span className="lang-listen-card-title">{drill.title}</span>
              <span className="lang-material-tag">{drill.questions.length} 题 · 点击开始</span>
            </button>
          ))}
          {!drills.length ? (
            <p className="notes-empty">
              还没有听力题；确认当前词表是雅思，然后点“刷新”。
            </p>
          ) : null}
        </div>
      ) : (
        <article className="lang-listen-drill">
          <div className="lang-listen-drill-head">
            <button type="button" className="ghost small" onClick={back}>
              ← 返回
            </button>
            <div>
              <h4>{active.title}</h4>
              <p className="muted lang-material-meta">
                Section {active.section} · {KIND_LABEL[active.kind]} · {active.questions.length} 题
              </p>
            </div>
          </div>

          <div className="lang-listen-controls">
            <div className="lang-skill-actions">
              <select
                value={rate}
                onChange={(event) => setRate(Number(event.target.value))}
                aria-label="听力语速"
              >
                <option value={0.85}>0.85x</option>
                <option value={0.95}>0.95x</option>
                <option value={1.05}>1.05x</option>
              </select>
              <button type="button" className="ghost small" onClick={playAll} disabled={busy}>
                {playing ? '⏹ 停止' : '▶ 播放录音'}
              </button>
            </div>
            <span className="muted">
              {active.kind === 'dictation'
                ? '听写题可以逐题播放；每句只读一遍，再点一次重听。'
                : '可以反复听；交卷前不显示原文。'}
            </span>
          </div>

          <p className="lang-listen-instruction">{active.instruction}</p>

          <div className="lang-listen-questions">
            {active.questions.map((question, index) => {
              const item = result?.items.find((entry) => entry.id === question.id) ?? null;
              const given = answers[question.id] ?? '';
              const state = item ? (item.correct ? ' is-correct' : ' is-wrong') : '';
              return (
                <div className={`lang-listen-question${state}`} key={question.id}>
                  <div className="lang-listen-question-head">
                    <b>Q{index + 1}</b>
                    <span>{question.prompt}</span>
                    {active.kind === 'dictation' ? (
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => playQuestion(index)}
                        disabled={busy}
                      >
                        ▶ 这句
                      </button>
                    ) : null}
                  </div>
                  {question.options ? (
                    <div className="lang-options">
                      {question.options.map((option, optionIndex) => {
                        const value = String(optionIndex);
                        const chosen = given === value;
                        return (
                          <label
                            key={optionIndex}
                            className={`lang-option${chosen ? ' is-chosen' : ''}`}
                          >
                            <input
                              type="radio"
                              name={`${active.id}-${question.id}`}
                              checked={chosen}
                              disabled={busy || Boolean(result)}
                              onChange={() =>
                                setAnswers((previous) => ({ ...previous, [question.id]: value }))
                              }
                            />
                            <span className="lang-option-letter">
                              {String.fromCharCode(65 + optionIndex)}
                            </span>
                            <span>{option}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <input
                      className="lang-listen-input"
                      value={given}
                      onChange={(event) =>
                        setAnswers((previous) => ({
                          ...previous,
                          [question.id]: event.target.value,
                        }))
                      }
                      placeholder={question.hint ?? '你的答案'}
                      disabled={busy || Boolean(result)}
                      spellCheck={false}
                      autoComplete="off"
                    />
                  )}
                  {item && !item.correct ? (
                    <p className="lang-listen-expected">正确答案：{item.expected || '（空白）'}</p>
                  ) : null}
                </div>
              );
            })}
          </div>

          {result ? (
            <>
              <div
                className={`lang-listen-score${result.score === result.total ? ' is-perfect' : ''}`}
              >
                <b>
                  {result.score}/{result.total}
                </b>
                <span>正确率 {Math.round((result.score / result.total) * 100)}%</span>
              </div>
              <div className="lang-skill-actions">
                <button type="button" className="primary small" onClick={reset} disabled={busy}>
                  再做一次
                </button>
                <button type="button" className="ghost small" onClick={back} disabled={busy}>
                  换一套
                </button>
              </div>
              <details className="lang-listen-transcript" open>
                <summary>查看原文</summary>
                {result.transcript.split('\n').map((line, index) => (
                  <p key={index}>{line}</p>
                ))}
              </details>
            </>
          ) : (
            <div className="lang-skill-footer">
              <span className="muted">交卷后显示分数、正确答案和原文；错题可以再做一次。</span>
              <button type="button" className="primary small" onClick={() => void submit()} disabled={busy}>
                {busy ? '判分中…' : '交卷'}
              </button>
            </div>
          )}

          {active.tips.length ? (
            <ul className="lang-tips">
              {active.tips.map((tip, index) => (
                <li key={index}>{tip}</li>
              ))}
            </ul>
          ) : null}
        </article>
      )}

      {attempts.length ? (
        <div className="lang-listen-attempts">
          <h4>最近练习</h4>
          <ul>
            {attempts.slice(0, 6).map((attempt) => (
              <li key={attempt.id}>
                <span>
                  {attempt.title} · Section {drills.find((drill) => drill.id === attempt.drillId)?.section ?? '—'}
                </span>
                <b>
                  {attempt.score}/{attempt.total}
                </b>
                <span className="muted">{attemptTime(attempt.createdAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}
