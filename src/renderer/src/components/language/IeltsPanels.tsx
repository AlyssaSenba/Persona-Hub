import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  LanguageReadingCheckResult,
  LanguageReadingExercise,
  LanguageReadingLevel,
  LanguageWritingFeedback,
  LanguageWritingPrompt,
} from '@shared/types';
import { errorText, type LanguagePanelProps } from './shared';

const READING_LEVELS: LanguageReadingLevel[] = ['A2', 'B1', 'B2'];

const WRITING_DIMENSIONS: Array<{
  key: keyof LanguageWritingFeedback['scores'];
  label: string;
  hint: string;
}> = [
  { key: 'task', label: '任务完成', hint: '是否切题、观点是否展开' },
  { key: 'coherence', label: '连贯衔接', hint: '段落与连接是否自然' },
  { key: 'lexical', label: '词汇资源', hint: '用词是否准确、多样' },
  { key: 'grammar', label: '语法', hint: '句式与准确性' },
];

/** 阅读：生成 → 做题 → 判分；没配 Key 时服务端回退到内置短文。 */
export function ReadingPanel({ onNotice }: LanguagePanelProps) {
  const [level, setLevel] = useState<LanguageReadingLevel>('B1');
  const [exercise, setExercise] = useState<LanguageReadingExercise | null>(null);
  const [answers, setAnswers] = useState<Array<number | null>>([]);
  const [result, setResult] = useState<LanguageReadingCheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function generate(): Promise<void> {
    setBusy(true);
    setError('');
    try {
      const response = await window.lab.generateLanguageReading({ level });
      setExercise(response.exercise);
      setAnswers(response.exercise.questions.map(() => null));
      setResult(null);
      onNotice(
        response.exercise.source === 'builtin'
          ? '没配 API Key，先用内置短文；配好后可以生成新的。'
          : '新阅读生成好了。',
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function check(): Promise<void> {
    if (!exercise) return;
    setBusy(true);
    setError('');
    try {
      const response = await window.lab.checkLanguageReading({
        id: exercise.id,
        answers,
      });
      setResult(response);
      onNotice(`阅读判分：${response.score}/${response.total}。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  const allAnswered = exercise ? answers.every((answer) => answer !== null) : false;

  return (
    <div className="lang-skill">
      <div className="lang-skill-head">
        <div>
          <h3>阅读</h3>
          <p className="muted">
            生成一篇 CEFR 短文 + 3 道单选题；难度来自题目等级，解析用中文。阅读目前只做英语。
          </p>
        </div>
        <div className="lang-skill-actions">
          <select
            value={level}
            onChange={(event) => setLevel(event.target.value as LanguageReadingLevel)}
            disabled={busy}
            aria-label="阅读难度"
          >
            {READING_LEVELS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <button type="button" className="ghost small" onClick={() => void generate()} disabled={busy}>
            {busy ? '生成中…' : exercise ? '换一篇' : '生成一篇'}
          </button>
        </div>
      </div>

      {!exercise ? (
        <div className="lang-skill-empty">
          <p className="muted">
            点“生成一篇”会调用模型（会记进每日预算）；演示模式或没配 Key 时用内置短文。
          </p>
        </div>
      ) : (
        <>
          <div className="lang-reading-cbt">
          <article className="lang-reading">
            <div className="lang-reading-top">
              <h4>{exercise.title}</h4>
              <span className="lang-level">
                {exercise.level} · {exercise.source === 'builtin' ? '内置' : '模型生成'}
              </span>
            </div>
            {exercise.passage.split(/\n+/).map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </article>

          <div className="lang-reading-side">
          <ol className="lang-questions">
            {exercise.questions.map((question, questionIndex) => (
              <li key={questionIndex}>
                <p className="lang-question">{question.prompt}</p>
                <div className="lang-options">
                  {question.options.map((option, optionIndex) => {
                    const chosen = answers[questionIndex] === optionIndex;
                    const item = result?.items[questionIndex];
                    const className = [
                      'lang-option',
                      chosen ? 'is-chosen' : '',
                      item && item.answer === optionIndex ? 'is-answer' : '',
                      item && chosen && !item.correct ? 'is-wrong' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    return (
                      <label key={optionIndex} className={className}>
                        <input
                          type="radio"
                          name={`reading-${questionIndex}`}
                          checked={chosen}
                          disabled={busy || Boolean(result)}
                          onChange={() => {
                            setAnswers((previous) => {
                              const next = [...previous];
                              next[questionIndex] = optionIndex;
                              return next;
                            });
                            setResult(null);
                          }}
                        />
                        <span className="lang-option-letter">
                          {String.fromCharCode(65 + optionIndex)}
                        </span>
                        <span>{option}</span>
                      </label>
                    );
                  })}
                </div>
                {result?.items[questionIndex] ? (
                  <p className="lang-explain">
                    {result.items[questionIndex].correct ? '答对了。' : '答错了。'}
                    {result.items[questionIndex].explanation}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>

          <div className="lang-skill-footer">
            {result ? (
              <div className="lang-score">
                得分 <b>{result.score}</b> / {result.total}
              </div>
            ) : (
              <span className="muted">
                {allAnswered ? '都选好了。' : '每题选一个答案后提交。'}
              </span>
            )}
            <div className="lang-skill-actions">
              {result ? (
                <button type="button" className="ghost small" onClick={() => setResult(null)} disabled={busy}>
                  重看题目
                </button>
              ) : (
                <button
                  type="button"
                  className="primary"
                  onClick={() => void check()}
                  disabled={busy || !allAnswered}
                >
                  提交答案
                </button>
              )}
            </div>
          </div>
          </div>
          </div>
        </>
      )}
      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}

export function WritingPanel({ onNotice }: LanguagePanelProps) {
  const [prompt, setPrompt] = useState<LanguageWritingPrompt | null>(null);
  const [text, setText] = useState('');
  const [feedback, setFeedback] = useState<LanguageWritingFeedback | null>(null);
  const [history, setHistory] = useState<LanguageWritingFeedback[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const wordCount = useMemo(
    () =>
      text
        .trim()
        .split(/\s+/)
        .filter(Boolean).length,
    [text],
  );

  const loadPrompt = useCallback(async () => {
    try {
      const response = await window.lab.getLanguageWritingPrompt();
      setPrompt(response.prompt);
    } catch (reason) {
      setError(errorText(reason));
    }
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const response = await window.lab.getLanguageWritings(5);
      setHistory(response.writings);
    } catch {
      // 历史读不到不影响写作。
    }
  }, []);

  useEffect(() => {
    void loadPrompt();
    void loadHistory();
  }, [loadHistory, loadPrompt]);

  async function submit(): Promise<void> {
    if (!prompt) return;
    if (wordCount < 20) {
      setError('至少写 20 个英文单词再提交。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await window.lab.submitLanguageWriting({ text, prompt });
      setFeedback(response.feedback);
      await loadHistory();
      onNotice(`写作批改完成：总分 ${response.feedback.overall}。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  if (feedback) {
    return (
      <div className="lang-skill">
        <div className="lang-skill-head">
          <div>
            <h3>写作批改</h3>
            <p className="muted">{feedback.prompt.title} · {feedback.wordCount} 词</p>
          </div>
          <div className="lang-skill-actions">
            <button
              type="button"
              className="ghost small"
              onClick={() => {
                setFeedback(null);
                setText('');
                void loadPrompt();
              }}
            >
              再写一篇
            </button>
          </div>
        </div>

        <div className="lang-writing-score">
          <div className="lang-overall">
            <small>总分</small>
            <b>{feedback.overall}</b>
            <span>/ 9</span>
          </div>
          <div className="lang-dimensions">
            {WRITING_DIMENSIONS.map((dimension) => (
              <div className="lang-dimension" key={dimension.key}>
                <div className="lang-dimension-top">
                  <span>{dimension.label}</span>
                  <b>{feedback.scores[dimension.key]}</b>
                </div>
                <div className="lang-dimension-bar">
                  <i style={{ width: `${(feedback.scores[dimension.key] / 9) * 100}%` }} />
                </div>
                <small>{dimension.hint}</small>
              </div>
            ))}
          </div>
        </div>

        {feedback.strengths.length ? (
          <div className="lang-feedback-block">
            <h4>做得好的</h4>
            <ul>
              {feedback.strengths.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {feedback.fixes.length ? (
          <div className="lang-feedback-block">
            <h4>优先改这几处</h4>
            <ul className="lang-fixes">
              {feedback.fixes.map((fix, index) => (
                <li key={index}>
                  <p className="lang-fix-original">{fix.original}</p>
                  <p className="lang-fix-suggestion">{fix.suggestion}</p>
                  {fix.reason ? <p className="muted lang-fix-reason">{fix.reason}</p> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {feedback.rewritten ? (
          <div className="lang-feedback-block">
            <h4>示范改写</h4>
            <p className="lang-rewrite">{feedback.rewritten}</p>
          </div>
        ) : null}

        <div className="lang-feedback-block">
          <h4>你的原文</h4>
          <p className="lang-original">{feedback.text}</p>
        </div>
        {error ? <p className="notes-error">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="lang-skill">
      <div className="lang-skill-head">
        <div>
          <h3>写作</h3>
          <p className="muted">
            雅思 Task 2 风格的题目；按任务完成/连贯/词汇/语法四个维度给 1–9 分，并挑最值得改的句子。
          </p>
        </div>
        <div className="lang-skill-actions">
          <button type="button" className="ghost small" onClick={() => void loadPrompt()} disabled={busy}>
            换一题
          </button>
        </div>
      </div>

      <div className="lang-writing-cbt">
      {prompt ? (
        <div className="lang-prompt-card">
          <div className="lang-reading-top">
            <h4>{prompt.title}</h4>
            <span className="lang-level">建议 {prompt.minWords} 词</span>
          </div>
          <p>{prompt.prompt}</p>
          {prompt.tips.length ? (
            <ul className="lang-tips">
              {prompt.tips.map((tip, index) => (
                <li key={index}>{tip}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <p className="notes-empty">正在选题…</p>
      )}

      <textarea
        className="lang-writing-input"
        rows={12}
        value={text}
        placeholder="Write your answer here..."
        onChange={(event) => setText(event.target.value)}
        maxLength={20000}
      />
      <div className="lang-skill-footer">
        <span className={wordCount < 20 ? 'muted' : 'lang-wordcount'}>
          {wordCount} 词{wordCount < 20 ? '（至少 20 词）' : ''}
        </span>
        <div className="lang-skill-actions">
          <button
            type="button"
            className="primary"
            onClick={() => void submit()}
            disabled={busy || !prompt || wordCount < 20}
          >
            {busy ? '批改中…' : '提交批改'}
          </button>
        </div>
      </div>
      </div>
      {error ? <p className="notes-error">{error}</p> : null}

      {history.length ? (
        <div className="lang-feedback-block">
          <h4>最近批改</h4>
          <ul className="lang-writing-history">
            {history.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => setFeedback(item)}>
                  <span>{item.prompt.title}</span>
                  <span>{item.overall} 分 · {item.wordCount} 词</span>
                  <span className="muted">{new Date(item.createdAt).toLocaleDateString()}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}


