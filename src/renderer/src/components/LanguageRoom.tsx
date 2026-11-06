import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  LanguageCard,
  LanguageCardState,
  LanguageDeckId,
  LanguageGroup,
  LanguageId,
  LanguageImportPreview,
  LanguageImportRow,
  LanguageJaDisplay,
  LanguageMaterial,
  LanguageOutput,
  LanguageOutputPrompt,
  LanguageQueueMode,
  LanguageRating,
  LanguageReadingCheckResult,
  LanguageReadingExercise,
  LanguageReadingLevel,
  LanguageSettings,
  LanguageSnapshot,
  LanguageToday,
  LanguageUnderstanding,
  LanguageWeekly,
  LanguageWritingFeedback,
  LanguageWritingPrompt,
} from '@shared/types';

interface Props {
  onNotice: (text: string) => void;
}

const STATE_LABEL: Record<LanguageCardState, string> = {
  new: '新词',
  learning: '学习中',
  review: '复习',
  relearning: '重学',
};

const RATING_LABEL: Record<LanguageRating, string> = {
  1: '忘记',
  2: '模糊',
  3: '正确',
};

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

function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function dueLabel(card: LanguageCard): string {
  const due = Date.parse(card.dueAt);
  if (!Number.isFinite(due)) return '';
  const diff = due - Date.now();
  if (diff <= 0) return '到期';
  const hours = diff / 3_600_000;
  if (hours < 1) return `${Math.max(1, Math.round(diff / 60_000))} 分钟后`;
  if (hours < 24) return `${Math.round(hours)} 小时后`;
  return `${Math.round(hours / 24)} 天后`;
}

/** 和服务端 languageGroupLabel 保持一致：1 → 第一组。 */
function groupLabel(number: number): string {
  const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  if (!Number.isFinite(number) || number <= 0) return '未分组';
  if (number < 10) return `第${digits[number]}组`;
  if (number === 10) return '第十组';
  if (number < 20) return `第十${digits[number - 10]}组`;
  if (number < 100) {
    const tens = Math.floor(number / 10);
    const ones = number % 10;
    return `第${digits[tens]}十${ones ? digits[ones] : ''}组`;
  }
  return `第${number}组`;
}

function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('读取文件失败。'));
    reader.readAsDataURL(file);
  });
}

function speak(text: string, language: 'en' | 'ja'): void {
  if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language === 'ja' ? 'ja-JP' : 'en-US';
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  } catch {
    // 系统没有语音包时静默失败，不影响复习。
  }
}

function cardFront(
  card: LanguageCard,
  display: LanguageJaDisplay,
): { main: string; sub: string } {
  if (card.language === 'ja') {
    const kanji = card.lemma;
    const kana = card.kana || card.lemma;
    const romaji = card.romaji;
    if (display === 'kana') return { main: kana, sub: romaji };
    if (display === 'romaji') return { main: romaji || kana, sub: kana };
    return { main: kanji, sub: [kana !== kanji ? kana : '', romaji].filter(Boolean).join(' · ') };
  }
  return { main: card.lemma, sub: card.phonetic };
}

/** 阅读：生成 → 做题 → 判分；没配 Key 时服务端回退到内置短文。 */
function ReadingPanel({ onNotice }: Props) {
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
        </>
      )}
      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}

function WritingPanel({ onNotice }: Props) {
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

const UNDERSTOOD_LABEL: Record<LanguageUnderstanding, string> = {
  0: '没懂',
  1: '大意',
  2: '全懂',
};

/** 输入库：短对话 → 听/读 → 标记理解 → 选词入卡。 */
function InputPanel({
  language,
  initialId,
  onNotice,
  onChanged,
}: {
  language: LanguageId;
  initialId: string;
  onNotice: (text: string) => void;
  onChanged: () => void;
}) {
  const [materials, setMaterials] = useState<LanguageMaterial[]>([]);
  const [activeId, setActiveId] = useState('');
  const [showTranslation, setShowTranslation] = useState(false);
  const [selection, setSelection] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const result = await window.lab.getLanguageMaterials(language);
      setMaterials(result.materials);
      setActiveId((previous) => {
        if (previous && result.materials.some((item) => item.id === previous)) return previous;
        if (initialId && result.materials.some((item) => item.id === initialId)) return initialId;
        return result.materials[0]?.id ?? '';
      });
    } catch (reason) {
      setError(errorText(reason));
    }
  }, [initialId, language]);

  useEffect(() => {
    void load();
  }, [load]);

  const active = materials.find((item) => item.id === activeId) ?? null;

  function pickSelection(): void {
    const selected = window.getSelection()?.toString().replace(/\s+/g, ' ').trim() ?? '';
    const cleaned = selected
      .replace(/^[A-Za-zＡ-Ｚａ-ｚ][:：]\s*/, '')
      .replace(/^[。、，！？!?.,;；\s]+|[。、，！？!?.,;；\s]+$/g, '');
    setSelection(cleaned.slice(0, 60));
  }

  async function addSelection(): Promise<void> {
    if (!selection) return;
    const meaning = window.prompt(`「${selection}」的释义`, '');
    if (!meaning || !meaning.trim()) return;
    setBusy(true);
    setError('');
    try {
      await window.lab.addLanguageWord({ lemma: selection, meaning: meaning.trim() });
      onNotice(`已把「${selection}」加入词库。`);
      setSelection('');
      window.getSelection()?.removeAllRanges();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function mark(understood: LanguageUnderstanding): Promise<void> {
    if (!active) return;
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.markLanguageMaterial({
        id: active.id,
        understood,
      });
      setMaterials((previous) =>
        previous.map((item) => (item.id === result.material.id ? result.material : item)),
      );
      onNotice(`已记录：${UNDERSTOOD_LABEL[understood]}。`);
      onChanged();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lang-skill">
      <div className="lang-skill-head">
        <div>
          <h3>输入库</h3>
          <p className="muted">
            先听/读一遍，再标记理解程度；选中正文里的词可以直接加进词库。每天一段，不追求全懂。
          </p>
        </div>
        <div className="lang-skill-actions">
          <button type="button" className="ghost small" onClick={() => void load()} disabled={busy}>
            刷新
          </button>
        </div>
      </div>

      {active ? (
        <article className="lang-material">
          <div className="lang-reading-top">
            <div>
              <h4>{active.title}</h4>
              <p className="muted lang-material-meta">
                {active.level} · {active.tags.join(' / ') || '日常'} ·{' '}
                {active.understood === null ? '今天未读' : `今天：${UNDERSTOOD_LABEL[active.understood]}`}
              </p>
            </div>
            <div className="lang-skill-actions">
              <button
                type="button"
                className="ghost small"
                onClick={() => speak(active.body, active.language)}
              >
                🔊 朗读
              </button>
              <button
                type="button"
                className="ghost small"
                onClick={() => setShowTranslation((value) => !value)}
              >
                {showTranslation ? '隐藏翻译' : '看翻译'}
              </button>
              <button type="button" className="ghost small" onClick={() => setActiveId('')}>
                素材列表
              </button>
            </div>
          </div>

          <div
            className="lang-material-body"
            onMouseUp={pickSelection}
            onTouchEnd={pickSelection}
          >
            {active.body.split('\n').map((line, index) => (
              <p key={index}>{line}</p>
            ))}
          </div>

          {selection ? (
            <div className="lang-selection">
              <span>选中：{selection}</span>
              <button
                type="button"
                className="ghost small"
                onClick={() => void addSelection()}
                disabled={busy}
              >
                加入词库
              </button>
            </div>
          ) : (
            <p className="muted lang-hint">用鼠标选中一个词/短语，可以把它加进当前词表。</p>
          )}

          {showTranslation ? (
            <div className="lang-material-translation">
              {active.translation.split('\n').map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </div>
          ) : null}

          <div className="lang-skill-footer">
            <span className="muted">读完后标记一下，明天会优先换下一段。</span>
            <div className="lang-skill-actions">
              {([2, 1, 0] as LanguageUnderstanding[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`ghost small${active.understood === value ? ' is-active' : ''}`}
                  onClick={() => void mark(value)}
                  disabled={busy}
                >
                  {UNDERSTOOD_LABEL[value]}
                </button>
              ))}
            </div>
          </div>
        </article>
      ) : (
        <div className="lang-material-list">
          {materials.length ? (
            materials.map((material) => (
              <button
                key={material.id}
                type="button"
                className="lang-material-item"
                onClick={() => {
                  setActiveId(material.id);
                  setShowTranslation(false);
                  setSelection('');
                }}
              >
                <span className="lang-material-name">{material.title}</span>
                <span className="lang-material-tag">
                  {material.level} · {material.tags.join(' / ')}
                </span>
                <span className="lang-material-status">
                  {material.understood === null ? '未读' : `今天：${UNDERSTOOD_LABEL[material.understood]}`}
                </span>
              </button>
            ))
          ) : (
            <p className="notes-empty">这个语言还没有输入素材。</p>
          )}
        </div>
      )}
      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}

/** 输出本：每天 3–5 句，AI 只挑 1–3 处改。 */
function OutputPanel({
  language,
  onNotice,
  onChanged,
}: {
  language: LanguageId;
  onNotice: (text: string) => void;
  onChanged: () => void;
}) {
  const [prompt, setPrompt] = useState<LanguageOutputPrompt | null>(null);
  const [variant, setVariant] = useState(0);
  const [text, setText] = useState('');
  const [output, setOutput] = useState<LanguageOutput | null>(null);
  const [history, setHistory] = useState<LanguageOutput[]>([]);
  const [addedFixes, setAddedFixes] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadHistory = useCallback(async () => {
    try {
      const result = await window.lab.getLanguageOutputs(language, 5);
      setHistory(result.outputs);
    } catch {
      // 历史读不到不影响写作。
    }
  }, [language]);

  const loadPrompt = useCallback(
    async (nextVariant: number) => {
      try {
        const result = await window.lab.getLanguageOutputPrompt(language, nextVariant);
        setPrompt(result.prompt);
        setVariant(nextVariant);
      } catch (reason) {
        setError(errorText(reason));
      }
    },
    [language],
  );

  useEffect(() => {
    setOutput(null);
    setText('');
    setAddedFixes(new Set());
    void loadPrompt(0);
    void loadHistory();
  }, [loadHistory, loadPrompt]);

  const minLength = language === 'ja' ? 10 : 20;
  const ready = text.trim().length >= minLength;

  async function submit(): Promise<void> {
    if (!prompt || !ready) return;
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.saveLanguageOutput({ language, prompt, text });
      setOutput(result.output);
      await loadHistory();
      onChanged();
      onNotice(
        result.graded
          ? `输出已记录，AI 给了 ${result.output.feedback?.fixes.length ?? 0} 条修改。`
          : '输出已记录；没配 Key/演示模式下不批改。',
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  const feedback = output?.feedback ?? null;

  async function addFix(index: number): Promise<void> {
    const fix = feedback?.fixes[index];
    if (!fix) return;
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.addLanguageError({
        original: fix.original,
        suggestion: fix.suggestion,
        reason: fix.reason,
      });
      setAddedFixes((previous) => new Set(previous).add(index));
      onNotice(result.existed ? '这条已经在错误本里了。' : '已加入错误本，之后可以在“复盘”里重练。');
      onChanged();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lang-skill">
      <div className="lang-skill-head">
        <div>
          <h3>输出本</h3>
          <p className="muted">
            每天用目标语言写/说 3–5 句；AI 只改 1–3 个最影响表达的地方，不整篇重写。
          </p>
        </div>
        <div className="lang-skill-actions">
          <button
            type="button"
            className="ghost small"
            onClick={() => {
              setOutput(null);
              setText('');
              void loadPrompt(variant + 1);
            }}
            disabled={busy}
          >
            换一题
          </button>
        </div>
      </div>

      {prompt ? (
        <div className="lang-prompt-card">
          <div className="lang-reading-top">
            <h4>{prompt.title}</h4>
            <span className="lang-level">
              {language === 'ja' ? `建议 ${prompt.minWords} 字` : `建议 ${prompt.minWords} 词`}
            </span>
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
        rows={7}
        value={text}
        placeholder={language === 'ja' ? '日本語で書いてください…' : 'Write a few sentences here...'}
        onChange={(event) => {
          setText(event.target.value);
          setOutput(null);
        }}
        maxLength={6000}
      />
      <div className="lang-skill-footer">
        <span className={ready ? 'lang-wordcount' : 'muted'}>
          {language === 'ja' ? `${text.trim().length} 字` : `${text.trim().split(/\s+/).filter(Boolean).length} 词`}
          {ready ? '' : `（至少 ${minLength}${language === 'ja' ? ' 字' : ' 字符'}）`}
        </span>
        <div className="lang-skill-actions">
          <button
            type="button"
            className="primary"
            onClick={() => void submit()}
            disabled={busy || !prompt || !ready}
          >
            {busy ? '批改中…' : '提交'}
          </button>
        </div>
      </div>
      {error ? <p className="notes-error">{error}</p> : null}

      {feedback ? (
        <>
          <div className="lang-feedback-block">
            <h4>自然版本</h4>
            <p className="lang-rewrite">{feedback.corrected}</p>
          </div>
          {feedback.praise.length ? (
            <div className="lang-feedback-block">
              <h4>做得好</h4>
              <ul>
                {feedback.praise.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {feedback.fixes.length ? (
            <div className="lang-feedback-block">
              <h4>重点改这几处</h4>
              <ul className="lang-fixes">
                {feedback.fixes.map((fix, index) => (
                  <li key={index}>
                    <p className="lang-fix-original">{fix.original}</p>
                    <p className="lang-fix-suggestion">{fix.suggestion}</p>
                    {fix.reason ? <p className="muted lang-fix-reason">{fix.reason}</p> : null}
                    <button
                      type="button"
                      className="ghost small lang-fix-add"
                      onClick={() => void addFix(index)}
                      disabled={busy || addedFixes.has(index)}
                    >
                      {addedFixes.has(index) ? '已加入错误本' : '加入错误本'}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : output ? (
        <p className="muted lang-hint">已记录；没配 Key/演示模式下不批改。</p>
      ) : null}

      {history.length ? (
        <div className="lang-feedback-block">
          <h4>最近输出</h4>
          <ul className="lang-writing-history">
            {history.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => setOutput(item)}>
                  <span>{item.prompt.title}</span>
                  <span>{item.feedback ? `${item.feedback.fixes.length} 处修改` : '未批改'}</span>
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

/** 复盘：最近 7 天数据 + 错误本 + 重练入口。 */
function ReviewPanel({
  language,
  onNotice,
  onPractice,
}: {
  language: LanguageId;
  onNotice: (text: string) => void;
  onPractice: () => void;
}) {
  const [weekly, setWeekly] = useState<LanguageWeekly | null>(null);
  const [errors, setErrors] = useState<Array<{ kind: 'output' | 'weak'; card: LanguageCard }>>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [report, list] = await Promise.all([
        window.lab.getLanguageWeekly(language),
        window.lab.getLanguageErrors(),
      ]);
      setWeekly(report);
      setErrors(list.errors);
    } catch (reason) {
      setError(errorText(reason));
    }
  }, [language]);

  useEffect(() => {
    void load();
  }, [load]);

  async function archive(): Promise<void> {
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.archiveLanguageWeekly();
      onNotice(result.message);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lang-skill">
      <div className="lang-skill-head">
        <div>
          <h3>复盘</h3>
          <p className="muted">
            最近 7 天的复习、输入、输出和卡点；错句可以在这里重练，也可以写入记忆候选。
          </p>
        </div>
        <div className="lang-skill-actions">
          <button type="button" className="ghost small" onClick={() => void load()} disabled={busy}>
            刷新
          </button>
          <button type="button" className="primary small" onClick={() => void archive()} disabled={busy}>
            {busy ? '写入中…' : '写入记忆'}
          </button>
        </div>
      </div>

      {weekly ? (
        <>
          <div className="lang-review-grid">
            <div className="lang-review-stat">
              <small>复习</small>
              <b>{weekly.reviewed}</b>
              <span>新学 {weekly.newWords}</span>
            </div>
            <div className="lang-review-stat">
              <small>正确率</small>
              <b>{Math.round(weekly.accuracy * 100)}%</b>
              <span>{weekly.weekStart}–{weekly.weekEnd}</span>
            </div>
            <div className="lang-review-stat">
              <small>输入</small>
              <b>{weekly.inputs}</b>
              <span>段</span>
            </div>
            <div className="lang-review-stat">
              <small>输出</small>
              <b>{weekly.outputs}</b>
              <span>改 {weekly.fixes} 处</span>
            </div>
            <div className="lang-review-stat">
              <small>卡点</small>
              <b>{weekly.weakCount}</b>
              <span>可重练</span>
            </div>
          </div>

          {weekly.topErrors.length ? (
            <div className="lang-feedback-block">
              <h4>这周最常出现的错误</h4>
              <ul>
                {weekly.topErrors.map((item, index) => (
                  <li key={index}>
                    {item.label} × {item.count}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="muted lang-hint">这周还没有输出批改记录；写几次输出后会出现错误排行。</p>
          )}

          <div className="lang-skill-footer">
            <span className="muted">
              错误本 {errors.length} 条（输出错句 + 忘记过的词）
            </span>
            <div className="lang-skill-actions">
              <button
                type="button"
                className="ghost small"
                onClick={onPractice}
                disabled={busy || !errors.length}
              >
                重练这些
              </button>
            </div>
          </div>

          {errors.length ? (
            <ul className="lang-error-list">
              {errors.slice(0, 40).map((item) => (
                <li key={item.card.id}>
                  <div>
                    <b>{item.card.lemma}</b>
                    <small>{item.card.meaning}</small>
                  </div>
                  <span className={`lang-error-kind is-${item.kind}`}>
                    {item.kind === 'output' ? '错句' : '忘记过'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="notes-empty">错误本还是空的；输出批改里点“加入错误本”，或复习时点“忘记”。</p>
          )}
        </>
      ) : (
        <p className="notes-empty">正在读复盘…</p>
      )}
      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}

/** 外语房间：今日编排 + 词汇（英语/日语）+ 输入/输出 + 雅思专项。 */
export function LanguageRoom({ onNotice }: Props) {
  const [tab, setTab] = useState<'vocab' | 'input' | 'output' | 'review' | 'reading' | 'writing'>('vocab');
  const [snapshot, setSnapshot] = useState<LanguageSnapshot | null>(null);
  const [today, setToday] = useState<LanguageToday | null>(null);
  const [queue, setQueue] = useState<LanguageCard[]>([]);
  const [queueMode, setQueueMode] = useState<LanguageQueueMode>('due');
  const [activeGroup, setActiveGroup] = useState<LanguageGroup | null>(null);
  const [groups, setGroups] = useState<LanguageGroup[]>([]);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [cards, setCards] = useState<LanguageCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  const [form, setForm] = useState<LanguageSettings | null>(null);
  const [lemma, setLemma] = useState('');
  const [meaning, setMeaning] = useState('');
  const [kana, setKana] = useState('');
  const [romaji, setRomaji] = useState('');
  const [phonetic, setPhonetic] = useState('');
  const [example, setExample] = useState('');
  const [importText, setImportText] = useState('');
  const [importFile, setImportFile] = useState<{ name: string; base64: string } | null>(null);
  const [importDeck, setImportDeck] = useState('');
  const [importPreview, setImportPreview] = useState<LanguageImportPreview | null>(null);
  const [selectedLines, setSelectedLines] = useState<Set<number>>(new Set());
  const [newDeckName, setNewDeckName] = useState('');
  const [newDeckLanguage, setNewDeckLanguage] = useState<'en' | 'ja'>('en');

  const current = queue[index] ?? null;
  const currentDeck = snapshot?.decks.find((deck) => deck.id === snapshot.settings.deck) ?? null;
  const isJapanese = currentDeck?.language === 'ja';
  // 阅读/写作目前只做了雅思；其他词表不显示入口，避免选了日语还看到写作页。
  const skillsEnabled = currentDeck?.id === 'ielts';
  const activeTab =
    (tab === 'reading' || tab === 'writing') && !skillsEnabled ? 'vocab' : tab;

  useEffect(() => {
    if (!skillsEnabled && (tab === 'reading' || tab === 'writing')) setTab('vocab');
  }, [skillsEnabled, tab]);

  const refreshToday = useCallback(async () => {
    try {
      setToday(await window.lab.getLanguageToday());
    } catch {
      // 今日面板读失败不影响复习。
    }
  }, []);

  const refreshCards = useCallback(async () => {
    try {
      const result = await window.lab.getLanguageCards('');
      setCards(result.cards);
    } catch {
      // 词库列表读失败不影响复习。
    }
  }, []);

  const loadQueue = useCallback(
    async (mode: LanguageQueueMode = 'due', notify = false, group?: LanguageGroup) => {
      const result = await window.lab.getLanguageQueue(mode, group?.number);
      setQueue(result.cards);
      setQueueMode(mode);
      setActiveGroup(group ?? null);
      setGroupsOpen(false);
      setIndex(0);
      setRevealed(false);
      setSnapshot((previous) => (previous ? { ...previous, stats: result.stats } : previous));
      if (notify && !result.cards.length) {
        onNotice(
          group
            ? `${group.label}里没有可复习的词。`
            : mode === 'weak'
              ? '还没有卡点词；先学一组新词，或做几次输出。'
              : mode === 'review'
                ? '还没有背过的词；先学一组新词。'
                : mode === 'extra'
                  ? result.stats.newCount > 0
                    ? '新词都在往期分组里；去“复习往期”继续。'
                    : '词表里的新词都学完了；可以换词表或导入更多。'
                  : '暂时没有要复习的词。',
        );
      }
    },
    [onNotice],
  );

  const openGroups = useCallback(async () => {
    if (!snapshot?.settings.configured) {
      onNotice('先保存设置再复习往期。');
      return;
    }
    try {
      const result = await window.lab.getLanguageGroups();
      setGroups(result.groups);
      setGroupsOpen(true);
      if (!result.groups.length) onNotice('还没有背过的词组；先学一组新词。');
    } catch (reason) {
      onNotice(errorText(reason));
    }
  }, [onNotice, snapshot?.settings.configured]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const next = await window.lab.getLanguage();
      setSnapshot(next);
      setForm(next.settings);
      await loadQueue();
      await refreshCards();
      await refreshToday();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setLoading(false);
    }
  }, [loadQueue, refreshCards, refreshToday]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredCards = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return cards;
    return cards.filter(
      (card) =>
        card.lemma.toLowerCase().includes(needle) ||
        card.meaning.toLowerCase().includes(needle) ||
        card.kana.toLowerCase().includes(needle) ||
        card.romaji.toLowerCase().includes(needle),
    );
  }, [cards, query]);

  // 词表可能上千条，列表只渲染前 200 条，避免一进房间就卡。
  const shownCards = useMemo(() => filteredCards.slice(0, 200), [filteredCards]);

  async function saveSettings(configured: boolean): Promise<void> {
    if (!form) return;
    setBusy(true);
    setError('');
    try {
      const next = await window.lab.saveLanguageSettings({ ...form, configured });
      setSnapshot(next);
      setForm(next.settings);
      setImportDeck('');
      await loadQueue();
      await refreshCards();
      await refreshToday();
      const savedName =
        snapshot?.decks.find((deck) => deck.id === form.deck)?.language === 'ja' ? '日语' : '英语';
      onNotice(configured ? `${savedName}设置已保存，开始背今天的词。` : '设置已保存。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  /** 在右栏选择词表就立即切换左边（统计/队列/词库/复习往期都跟着变），不用再点保存。 */
  async function switchDeck(deck: LanguageDeckId): Promise<void> {
    if (!form || deck === snapshot?.settings.deck) return;
    if (!snapshot?.settings.configured) {
      setForm({ ...form, deck });
      onNotice('选好后点“保存并开始”才会生效。');
      return;
    }
    const previous = form;
    const deckInfo = snapshot?.decks.find((item) => item.id === deck);
    setForm({ ...form, deck });
    setBusy(true);
    setError('');
    try {
      const next = await window.lab.saveLanguageSettings({ ...form, deck, configured: true });
      setSnapshot(next);
      setForm(next.settings);
      setGroups([]);
      setGroupsOpen(false);
      setActiveGroup(null);
      setImportDeck('');
      setImportPreview(null);
      setSelectedLines(new Set());
      await loadQueue();
      await refreshCards();
      await refreshToday();
      onNotice(
        `已切换到「${deckInfo?.name ?? deck}」（${deckInfo?.count ?? 0} 词），复习往期也只显示这个词表的组。`,
      );
    } catch (reason) {
      setForm(previous);
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function changeJaDisplay(display: LanguageJaDisplay): Promise<void> {
    if (!form || form.jaDisplay === display) return;
    const nextForm = { ...form, jaDisplay: display };
    setForm(nextForm);
    try {
      const next = await window.lab.saveLanguageSettings(nextForm);
      setSnapshot(next);
      setForm(next.settings);
    } catch (reason) {
      setError(errorText(reason));
    }
  }

  async function rate(rating: LanguageRating): Promise<void> {
    if (!current) return;
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.reviewLanguageCard({ cardId: current.id, rating });
      setSnapshot((previous) => (previous ? { ...previous, stats: result.stats } : previous));
      setQueue((previous) => {
        const next = [...previous];
        // 忘记：放进本轮队尾，过一会儿再考一次（不重复无限追加）。
        if (rating === 1 && next.length < previous.length + 8) next.push(result.card);
        return next;
      });
      setIndex((previous) => previous + 1);
      setRevealed(false);
      void refreshToday();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function addWord(): Promise<void> {
    if (!lemma.trim() || !meaning.trim()) {
      setError('单词和释义都要填。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const next = await window.lab.addLanguageWord({
        lemma: lemma.trim(),
        meaning: meaning.trim(),
        kana: kana.trim(),
        romaji: romaji.trim(),
        phonetic: phonetic.trim(),
        example: example.trim(),
      });
      setSnapshot(next);
      setLemma('');
      setMeaning('');
      setKana('');
      setRomaji('');
      setPhonetic('');
      setExample('');
      await refreshCards();
      await refreshToday();
      onNotice('已加入词库。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  function applyPreview(preview: LanguageImportPreview): void {
    setImportPreview(preview);
    setSelectedLines(
      new Set(preview.rows.filter((row) => row.status === 'ok').map((row) => row.line)),
    );
  }

  function toggleLine(row: LanguageImportRow): void {
    if (row.status !== 'ok') return;
    setSelectedLines((previous) => {
      const next = new Set(previous);
      if (next.has(row.line)) next.delete(row.line);
      else next.add(row.line);
      return next;
    });
  }

  async function previewImport(): Promise<void> {
    if (!importText.trim() && !importFile) {
      setError('先粘贴词表，或选择一个 CSV/TXT/XLSX 文件。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const preview = await window.lab.previewLanguageImport({
        text: importText,
        file: importFile ?? undefined,
        deck: importDeck || snapshot?.settings.deck,
      });
      applyPreview(preview);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function confirmImport(): Promise<void> {
    if (!importPreview) return;
    const rows = importPreview.rows.filter(
      (row) => row.status === 'ok' && selectedLines.has(row.line),
    );
    if (!rows.length) {
      setError('没有勾选可导入的行。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.importLanguageWords({
        words: rows.map((row) => ({
          lemma: row.lemma,
          meaning: row.meaning,
          kana: row.kana,
          romaji: row.romaji,
          phonetic: row.phonetic,
          example: row.example,
        })),
        deck: importPreview.deck,
      });
      const next = await window.lab.getLanguage();
      setSnapshot(next);
      setForm(next.settings);
      const deckName =
        next.decks.find((deck) => deck.id === importPreview.deck)?.name ?? importPreview.deckName;
      setImportPreview(null);
      setImportText('');
      setImportFile(null);
      setSelectedLines(new Set());
      await refreshCards();
      await refreshToday();
      if (next.settings.deck === importPreview.deck) await loadQueue();
      onNotice(
        `已导入 ${result.added} 条到「${deckName}」，跳过 ${importPreview.summary.total - rows.length + result.skipped} 条。`,
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function createDeck(): Promise<void> {
    const name = newDeckName.trim();
    if (!name) {
      setError('先给词表起个名字。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.createLanguageDeck({
        name,
        language: newDeckLanguage,
      });
      setSnapshot(result.snapshot);
      setImportDeck(result.deck.id);
      setImportPreview(null);
      setSelectedLines(new Set());
      setNewDeckName('');
      onNotice(`已创建「${result.deck.name}」，导入目标已切到它；在词表下拉里可以切换过去。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function renameDeck(): Promise<void> {
    if (!currentDeck || currentDeck.builtin) return;
    const name = window.prompt('新的词表名', currentDeck.name);
    if (!name || !name.trim() || name.trim() === currentDeck.name) return;
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.updateLanguageDeck({
        id: currentDeck.id,
        name: name.trim(),
      });
      setSnapshot(result.snapshot);
      setForm(result.snapshot.settings);
      onNotice(`词表已改名为「${result.deck.name}」。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function deleteDeck(): Promise<void> {
    if (!currentDeck || currentDeck.builtin) return;
    const ok = window.confirm(
      `删除词表「${currentDeck.name}」？会删掉它的 ${currentDeck.count} 张词卡，复习历史保留在统计里；内置词表不能删。`,
    );
    if (!ok) return;
    setBusy(true);
    setError('');
    try {
      const next = await window.lab.deleteLanguageDeck(currentDeck.id);
      setSnapshot(next);
      setForm(next.settings);
      setGroups([]);
      setGroupsOpen(false);
      setActiveGroup(null);
      setImportDeck('');
      setImportPreview(null);
      setSelectedLines(new Set());
      await loadQueue();
      await refreshCards();
      await refreshToday();
      onNotice('词表已删除。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function loadImportFile(file?: File): Promise<void> {
    if (!file) return;
    try {
      if (file.name.toLowerCase().endsWith('.xlsx')) {
        const base64 = await readFileBase64(file);
        setImportFile({ name: file.name, base64 });
        setImportText('');
      } else {
        setImportFile(null);
        setImportText(await file.text());
      }
      setImportPreview(null);
      setSelectedLines(new Set());
    } catch (reason) {
      setError(errorText(reason));
    }
  }

  async function removeCard(card: LanguageCard): Promise<void> {
    if (!window.confirm(`从词库删除「${card.lemma}」？已复习的记录会保留在统计里。`)) return;
    setBusy(true);
    setError('');
    try {
      const next = await window.lab.deleteLanguageCard(card.id);
      setSnapshot(next);
      const remaining = queue.filter((item) => item.id !== card.id);
      setQueue(remaining);
      setIndex((currentIndex) => Math.min(currentIndex, remaining.length));
      setRevealed(false);
      await refreshCards();
      onNotice('词卡已删除。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  const stats = snapshot?.stats;
  const configured = snapshot?.settings.configured ?? false;
  const front = current ? cardFront(current, form?.jaDisplay ?? 'kanji') : null;
  const selectedCount = importPreview
    ? importPreview.rows.filter((row) => row.status === 'ok' && selectedLines.has(row.line)).length
    : 0;

  return (
    <div className="language-room">
      <section className="lang-main" aria-label="外语练习">
        <div className="lang-head">
          <div>
            <h2>外语练习</h2>
            <p className="muted">
              {activeTab === 'vocab'
                ? isJapanese
                  ? '先看今天的三件事，再开始复习；卡片可切换汉字/假名/罗马音。'
                  : '先看今天的三件事，再开始复习；到期先复习，再补新词。'
                : activeTab === 'input'
                  ? '每天一段短对话：听/读 → 标记理解 → 选词入卡。'
                  : activeTab === 'output'
                    ? '每天 3–5 句：写/说出来，AI 只挑 1–3 处改。'
                    : activeTab === 'review'
                      ? '最近 7 天：复习/输入/输出/卡点，输出错句可以收进错误本。'
                      : activeTab === 'reading'
                        ? '雅思阅读：生成短文和单选题；没配 Key 时用内置短文。'
                        : '雅思写作：按四个维度批改，需要 API Key。'}
            </p>
          </div>
          {activeTab === 'vocab' ? (
            <div className="lang-head-actions">
              <button
                type="button"
                className="ghost small"
                onClick={() => void openGroups()}
                disabled={busy}
              >
                复习往期
              </button>
              <button
                type="button"
                className="ghost small"
                onClick={() => void loadQueue('due', true)}
                disabled={busy}
              >
                重新取一组
              </button>
            </div>
          ) : null}
        </div>

        <div className="lang-tabs" role="tablist" aria-label="练习类型">
          {(
            [
              ['vocab', '词汇'],
              ['input', '输入'],
              ['output', '输出'],
              ['review', '复盘'],
              ...(skillsEnabled
                ? ([
                    ['reading', '阅读'],
                    ['writing', '写作'],
                  ] as Array<[string, string]>)
                : []),
            ] as Array<[string, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              className={activeTab === key ? 'active' : ''}
              onClick={() => setTab(key as typeof activeTab)}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === 'input' ? (
          <InputPanel
            language={currentDeck?.language ?? 'en'}
            initialId={today?.material?.id ?? ''}
            onNotice={onNotice}
            onChanged={() => void refreshToday()}
          />
        ) : activeTab === 'output' ? (
          <OutputPanel
            language={currentDeck?.language ?? 'en'}
            onNotice={onNotice}
            onChanged={() => void refreshToday()}
          />
        ) : activeTab === 'review' ? (
          <ReviewPanel
            language={currentDeck?.language ?? 'en'}
            onNotice={onNotice}
            onPractice={() => {
              setTab('vocab');
              void loadQueue('weak', true);
            }}
          />
        ) : activeTab === 'reading' ? (
          <ReadingPanel onNotice={onNotice} />
        ) : activeTab === 'writing' ? (
          <WritingPanel onNotice={onNotice} />
        ) : (
          <>
            {configured && today ? (
              <div className="lang-today">
                <div className="lang-today-head">
                  <h3>今天的三件事</h3>
                  <div className="lang-today-head-right">
                    <span className="muted">
                      {today.materialDone &&
                      today.outputDone &&
                      today.reviewedToday + today.learnedToday > 0
                        ? '今天三件都做了'
                        : today.reviewedToday + today.learnedToday > 0
                          ? '已经开始了'
                          : '从最短的一件开始'}
                    </span>
                    <button type="button" className="ghost small" onClick={() => setTab('review')}>
                      复盘
                    </button>
                  </div>
                </div>
                <div className="lang-today-grid">
                  <div className={`lang-today-row${today.reviewedToday + today.learnedToday > 0 ? ' is-done' : ''}`}>
                    <span className="lang-today-index">1</span>
                    <div className="lang-today-main">
                      <b>复习</b>
                      <small>
                        到期 {today.dueCount} · 新词 {today.newCount}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => {
                        setTab('vocab');
                        void loadQueue('due', true);
                      }}
                      disabled={busy}
                    >
                      {today.reviewedToday + today.learnedToday > 0 ? '继续' : '开始'}
                    </button>
                  </div>
                  <div className={`lang-today-row${today.materialDone ? ' is-done' : ''}`}>
                    <span className="lang-today-index">2</span>
                    <div className="lang-today-main">
                      <b>输入</b>
                      <small>{today.material?.title ?? '还没有素材'}</small>
                    </div>
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => setTab('input')}
                      disabled={busy || !today.material}
                    >
                      {today.materialDone ? '再看' : '去读'}
                    </button>
                  </div>
                  <div className={`lang-today-row${today.outputDone ? ' is-done' : ''}`}>
                    <span className="lang-today-index">3</span>
                    <div className="lang-today-main">
                      <b>输出</b>
                      <small>{today.outputPrompt.title}</small>
                    </div>
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => setTab('output')}
                      disabled={busy}
                    >
                      {today.outputDone ? '再写一句' : '去写'}
                    </button>
                  </div>
                </div>
                {today.weakCount > 0 ? (
                  <button
                    type="button"
                    className="ghost small lang-today-weak"
                    onClick={() => {
                      setTab('vocab');
                      void loadQueue('weak', true);
                    }}
                    disabled={busy}
                  >
                    卡点重练（{today.weakCount}）
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="lang-stats">
              <div className="lang-stat">
                <small>待复习</small>
                <b>{stats?.dueCount ?? 0}</b>
              </div>
              <div className="lang-stat">
                <small>新词</small>
                <b>{stats?.newCount ?? 0}</b>
              </div>
              <div className="lang-stat">
                <small>今天学习</small>
                <b>{(stats?.todayReviewed ?? 0) + (stats?.todayNew ?? 0)}</b>
              </div>
              <div className="lang-stat">
                <small>连续</small>
                <b>{stats?.streakDays ?? 0} 天</b>
              </div>
              <div className="lang-stat">
                <small>正确率</small>
                <b>{Math.round((stats?.accuracy ?? 0) * 100)}%</b>
              </div>
            </div>

            {loading ? (
              <p className="notes-empty">正在读取词库…</p>
            ) : groupsOpen ? (
              <div className="lang-groups">
                <div className="lang-groups-head">
                  <div>
                    <h3>复习往期</h3>
                    <p className="muted">
                      按当时发下来的一组一组复习；一组默认 {snapshot?.settings.dailyNew ?? 8} 个词。
                    </p>
                  </div>
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() => setGroupsOpen(false)}
                    disabled={busy}
                  >
                    返回
                  </button>
                </div>
                {groups.length ? (
                  <>
                    <ul className="lang-group-list">
                      {groups.map((group) => (
                        <li key={group.number}>
                          <button
                            type="button"
                            className="lang-group-item"
                            onClick={() => void loadQueue('review', true, group)}
                            disabled={busy}
                          >
                            <span className="lang-group-name">{group.label}</span>
                            <span className="lang-group-meta">
                              {group.total} 词 · 已学 {group.learned}/{group.total}
                              {group.due ? ` · 到期 ${group.due}` : ''}
                            </span>
                            <span className="lang-group-cta">
                              {group.learned < group.total ? '继续这组' : '复习'}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => void loadQueue('review', true)}
                      disabled={busy}
                    >
                      随机复习全部往期
                    </button>
                  </>
                ) : (
                  <p className="notes-empty">还没有背过的词组；先学一组新词。</p>
                )}
              </div>
            ) : !configured ? (
              <div className="lang-setup">
                <h3>先设一下</h3>
                <p className="muted">
                  选一个词表，定每天的新词和复习上限；之后都能在右边改。英语/日语各自记进度，完整词表可以导入。
                </p>
                <div className="lang-setup-row">
                  <label className="field">
                    <span>词表</span>
                    <select
                      value={form?.deck ?? 'cet4'}
                      onChange={(event) => {
                        if (!form) return;
                        setForm({ ...form, deck: event.target.value as LanguageDeckId });
                      }}
                    >
                      {(snapshot?.decks ?? []).map((deck) => (
                        <option key={deck.id} value={deck.id}>
                          {deck.language === 'ja' ? '日语 · ' : ''}
                          {deck.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>每日新词</span>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={form?.dailyNew ?? 8}
                      onChange={(event) =>
                        form && setForm({ ...form, dailyNew: Number(event.target.value) })
                      }
                    />
                  </label>
                  <label className="field">
                    <span>每日复习</span>
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={form?.dailyReview ?? 30}
                      onChange={(event) =>
                        form && setForm({ ...form, dailyReview: Number(event.target.value) })
                      }
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="primary"
                  onClick={() => void saveSettings(true)}
                  disabled={busy}
                >
                  {busy ? '保存中…' : '保存并开始'}
                </button>
              </div>
            ) : current && front ? (
              <div className="lang-card">
                <div className="lang-card-top">
                  <span className={`lang-badge is-${current.state}`}>
                    {activeGroup
                      ? `${activeGroup.label} · ${STATE_LABEL[current.state]}`
                      : current.groupNo
                        ? `${groupLabel(current.groupNo)} · ${STATE_LABEL[current.state]}`
                        : STATE_LABEL[current.state]}
                  </span>
                  <span className="muted">
                    第 {index + 1} / {queue.length} 个
                  </span>
                </div>
                {isJapanese ? (
                  <div className="lang-script-toggle" role="group" aria-label="日语显示方式">
                    {(
                      [
                        ['kanji', '汉字'],
                        ['kana', '假名'],
                        ['romaji', '罗马音'],
                      ] as Array<[LanguageJaDisplay, string]>
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={form?.jaDisplay === value ? 'active' : ''}
                        onClick={() => void changeJaDisplay(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="lang-word-line">
                  <div className={`lang-lemma${isJapanese ? ' is-ja' : ''}`}>{front.main}</div>
                  <button
                    type="button"
                    className="lang-speak"
                    aria-label="朗读"
                    title="朗读"
                    onClick={() =>
                      speak(
                        current.language === 'ja' ? current.kana || current.lemma : current.lemma,
                        current.language,
                      )
                    }
                  >
                    🔊
                  </button>
                </div>
                {isJapanese
                  ? front.sub
                    ? <div className="lang-phonetic">{front.sub}</div>
                    : null
                  : snapshot?.settings.showPhonetic && current.phonetic
                    ? <div className="lang-phonetic">{current.phonetic}</div>
                    : null}
                {revealed ? (
                  <>
                    <div className="lang-meaning">{current.meaning}</div>
                    {isJapanese &&
                    (current.lemma !== current.kana || current.romaji) ? (
                      <p className="lang-forms">
                        汉字：{current.lemma || '—'} · 假名：{current.kana || '—'} · 罗马音：
                        {current.romaji || '—'}
                      </p>
                    ) : null}
                    {current.example ? <p className="lang-example">{current.example}</p> : null}
                    <div className="lang-rating">
                      {([1, 2, 3] as LanguageRating[]).map((rating) => (
                        <button
                          key={rating}
                          type="button"
                          className={`lang-rating-btn is-${rating}`}
                          onClick={() => void rate(rating)}
                          disabled={busy}
                        >
                          {RATING_LABEL[rating]}
                          <small>
                            {rating === 1 ? '10 分钟后' : rating === 2 ? '短一点' : '长一点'}
                          </small>
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <button type="button" className="primary" onClick={() => setRevealed(true)}>
                    显示答案
                  </button>
                )}
              </div>
            ) : (
              <div className="lang-done">
                <h3>
                  {activeGroup
                    ? `${activeGroup.label}复习完成`
                    : queueMode === 'weak'
                      ? '卡点过了一轮'
                      : queueMode === 'review'
                        ? '这一轮复习完成'
                        : queueMode === 'extra'
                          ? '这一组加练完成'
                          : '今天的这一组完成了'}
                </h3>
                <p className="muted">
                  {activeGroup
                    ? `这一组 ${activeGroup.total} 个词过了一轮；复习也按 FSRS 排了下一次。`
                    : queueMode === 'weak'
                      ? '卡点词过了一轮；这些词仍按 FSRS 排下一次，之后还会再出现。'
                      : queueMode === 'review'
                        ? '往期词过了一轮；这些复习也按 FSRS 排了下一次。'
                        : `今天已学 ${stats?.todayNew ?? 0} 个新词（每日上限 ${
                            snapshot?.settings.dailyNew ?? 0
                          }），还剩 ${stats?.newCount ?? 0} 个新词。再来一组会超过每日上限。`}
                </p>
                <div className="lang-done-actions">
                  {activeGroup ? (
                    <>
                      <button
                        type="button"
                        className="primary"
                        onClick={() => void loadQueue('review', true, activeGroup)}
                        disabled={busy}
                      >
                        再复习这组
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void openGroups()}
                        disabled={busy}
                      >
                        复习往期
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void loadQueue('due', true)}
                        disabled={busy}
                      >
                        背新词
                      </button>
                    </>
                  ) : queueMode === 'weak' ? (
                    <>
                      <button
                        type="button"
                        className="primary"
                        onClick={() => void loadQueue('weak', true)}
                        disabled={busy}
                      >
                        再练一轮卡点
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void openGroups()}
                        disabled={busy}
                      >
                        复习往期
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void loadQueue('due', true)}
                        disabled={busy}
                      >
                        背新词
                      </button>
                    </>
                  ) : queueMode === 'review' ? (
                    <>
                      <button
                        type="button"
                        className="primary"
                        onClick={() => void loadQueue('review', true)}
                        disabled={busy}
                      >
                        再来一组复习
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void openGroups()}
                        disabled={busy}
                      >
                        复习往期
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="primary"
                        onClick={() => void loadQueue('extra', true)}
                        disabled={busy}
                      >
                        再来一组新词
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void openGroups()}
                        disabled={busy}
                      >
                        复习往期
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {error ? <p className="notes-error">{error}</p> : null}
      </section>

      <aside className="lang-side" aria-label="词库与设置">
        <div className="lang-side-block">
          <h3>设置</h3>
          <label className="field">
            <span>词表</span>
            <select
              value={form?.deck ?? 'cet4'}
              disabled={busy}
              onChange={(event) => void switchDeck(event.target.value as LanguageDeckId)}
            >
              {(snapshot?.decks ?? []).map((deck) => (
                <option key={deck.id} value={deck.id}>
                  {deck.language === 'ja' ? '日语 · ' : ''}
                  {deck.name}（{deck.count}）
                </option>
              ))}
            </select>
          </label>
          <p className="muted lang-hint">
            选词表会立即切换左边；每个词表各自记进度，切回来不会丢。阅读/写作目前只对雅思词表开放。
          </p>
          {currentDeck && !currentDeck.builtin ? (
            <div className="lang-deck-manage">
              <span className="muted lang-hint">自定义词表：{currentDeck.count} 词</span>
              <div className="lang-inline">
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => void renameDeck()}
                  disabled={busy}
                >
                  重命名
                </button>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => void deleteDeck()}
                  disabled={busy}
                >
                  删除词表
                </button>
              </div>
            </div>
          ) : null}
          <div className="lang-two">
            <label className="field">
              <span>每日新词</span>
              <input
                type="number"
                min={0}
                max={50}
                value={form?.dailyNew ?? 8}
                onChange={(event) =>
                  form && setForm({ ...form, dailyNew: Number(event.target.value) })
                }
              />
            </label>
            <label className="field">
              <span>每日复习</span>
              <input
                type="number"
                min={0}
                max={200}
                value={form?.dailyReview ?? 30}
                onChange={(event) =>
                  form && setForm({ ...form, dailyReview: Number(event.target.value) })
                }
              />
            </label>
          </div>
          <label className="lang-check">
            <input
              type="checkbox"
              checked={form?.showPhonetic ?? true}
              onChange={(event) =>
                form && setForm({ ...form, showPhonetic: event.target.checked })
              }
            />
            显示音标/读音
          </label>
          <label className="lang-check">
            <input
              type="checkbox"
              checked={form?.balanceNew ?? true}
              onChange={(event) =>
                form && setForm({ ...form, balanceNew: event.target.checked })
              }
            />
            新词按分类/难度均衡
          </label>
          <label className="field">
            <span>英语聊天纠错</span>
            <select
              value={form?.chatCorrection ?? 'off'}
              onChange={(event) =>
                form &&
                setForm({
                  ...form,
                  chatCorrection: event.target.value as LanguageSettings['chatCorrection'],
                })
              }
            >
              <option value="off">关闭</option>
              <option value="recast">只给自然改写</option>
              <option value="summary">每轮小结</option>
              <option value="strict">严格逐条</option>
            </select>
          </label>
          <p className="muted lang-hint">
            纠错只在你用英语聊天时生效，规则会进聊天提示词；不会改写你的消息。
          </p>
          <button
            type="button"
            className="ghost small"
            onClick={() => void saveSettings(configured)}
            disabled={busy}
          >
            保存设置
          </button>
        </div>

        <div className="lang-side-block">
          <h3>加一个词</h3>
          <div className="lang-two">
            <label className="field">
              <span>{isJapanese ? '汉字/词形' : '单词'}</span>
              <input value={lemma} onChange={(event) => setLemma(event.target.value)} maxLength={60} />
            </label>
            <label className="field">
              <span>{isJapanese ? '假名' : '音标（可选）'}</span>
              <input
                value={isJapanese ? kana : phonetic}
                onChange={(event) =>
                  isJapanese ? setKana(event.target.value) : setPhonetic(event.target.value)
                }
                maxLength={60}
              />
            </label>
          </div>
          {isJapanese ? (
            <label className="field">
              <span>罗马音（可选）</span>
              <input value={romaji} onChange={(event) => setRomaji(event.target.value)} maxLength={60} />
            </label>
          ) : null}
          <label className="field">
            <span>释义</span>
            <input value={meaning} onChange={(event) => setMeaning(event.target.value)} maxLength={240} />
          </label>
          <label className="field">
            <span>例句（可选）</span>
            <input value={example} onChange={(event) => setExample(event.target.value)} maxLength={240} />
          </label>
          <button type="button" className="ghost small" onClick={() => void addWord()} disabled={busy}>
            加入词库
          </button>
        </div>

        <div className="lang-side-block">
          <h3>新建词表</h3>
          <p className="muted lang-hint">
            给要导入的词单独建一本；建好后在词表下拉里切换过去。日语词表按“单词/释义/假名/罗马音”解析。
          </p>
          <div className="lang-inline">
            <input
              value={newDeckName}
              maxLength={40}
              placeholder="例如：雅思 807"
              onChange={(event) => setNewDeckName(event.target.value)}
            />
            <select
              value={newDeckLanguage}
              onChange={(event) => setNewDeckLanguage(event.target.value as 'en' | 'ja')}
              aria-label="词表语言"
            >
              <option value="en">英语</option>
              <option value="ja">日语</option>
            </select>
            <button type="button" className="ghost small" onClick={() => void createDeck()} disabled={busy}>
              新建
            </button>
          </div>
        </div>

        <div className="lang-side-block">
          <h3>导入词表</h3>
          <p className="muted lang-hint">
            支持粘贴、CSV/TXT 和 .xlsx：英语列“单词, 释义, 音标, 例句”，日语列“单词, 释义, 假名, 罗马音, 例句”。预览后可勾选要导入的行。
          </p>
          <label className="field">
            <span>导入到</span>
            <select
              value={importDeck || form?.deck || snapshot?.settings.deck || 'cet4'}
              disabled={busy}
              onChange={(event) => {
                setImportDeck(event.target.value);
                setImportPreview(null);
                setSelectedLines(new Set());
              }}
            >
              {(snapshot?.decks ?? []).map((deck) => (
                <option key={deck.id} value={deck.id}>
                  {deck.language === 'ja' ? '日语 · ' : ''}
                  {deck.name}（{deck.count}）
                </option>
              ))}
            </select>
          </label>
          <div className="lang-inline">
            <input
              type="file"
              accept=".csv,.txt,.tsv,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => void loadImportFile(event.target.files?.[0])}
            />
            <button
              type="button"
              className="ghost small"
              onClick={() => void previewImport()}
              disabled={busy || (!importText.trim() && !importFile)}
            >
              预览
            </button>
          </div>
          {importFile ? (
            <p className="muted lang-hint">已选择 {importFile.name}；预览会读取第一个工作表。</p>
          ) : null}
          <textarea
            className="lang-import"
            rows={4}
            value={importText}
            placeholder={'abandon, 放弃；抛弃, /əˈbændən/\ntakeout, 外卖'}
            onChange={(event) => {
              setImportText(event.target.value);
              setImportFile(null);
              setImportPreview(null);
              setSelectedLines(new Set());
            }}
          />
          {importPreview ? (
            <div className="lang-preview">
              <p className="muted">
                共 {importPreview.summary.total} 行：可导入 {importPreview.summary.ok}，重复{' '}
                {importPreview.summary.duplicate}，无效 {importPreview.summary.invalid}；已选{' '}
                {selectedCount} 行（目标：{importPreview.deckName}）
              </p>
              {importPreview.summary.ok ? (
                <div className="lang-preview-tools">
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() =>
                      setSelectedLines(
                        new Set(
                          importPreview.rows
                            .filter((row) => row.status === 'ok')
                            .map((row) => row.line),
                        ),
                      )
                    }
                  >
                    全选可导入
                  </button>
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() => setSelectedLines(new Set())}
                  >
                    清空
                  </button>
                </div>
              ) : null}
              <ul className="lang-preview-list">
                {importPreview.rows.slice(0, 200).map((row) => (
                  <li key={row.line} className={`is-${row.status}`}>
                    <input
                      type="checkbox"
                      checked={row.status === 'ok' && selectedLines.has(row.line)}
                      disabled={row.status !== 'ok'}
                      onChange={() => toggleLine(row)}
                      aria-label={`选择第 ${row.line} 行`}
                    />
                    <span className="lang-preview-word">{row.lemma || '—'}</span>
                    <span className="lang-preview-meaning">
                      {row.meaning || '—'}
                      {row.kana ? `（${row.kana}${row.romaji ? ` / ${row.romaji}` : ''}）` : ''}
                    </span>
                    <span className="lang-preview-status">
                      {row.status === 'ok' ? '可导入' : row.reason ?? row.status}
                    </span>
                  </li>
                ))}
              </ul>
              {importPreview.rows.length > 200 ? (
                <p className="muted lang-hint">预览只显示前 200 行，导入会处理全部勾选行。</p>
              ) : null}
              <button
                type="button"
                className="primary"
                onClick={() => void confirmImport()}
                disabled={busy || !selectedCount}
              >
                确认导入 {selectedCount} 条
              </button>
            </div>
          ) : null}
        </div>

        <div className="lang-side-block lang-cards-block">
          <h3>词库（{cards.length}）</h3>
          <input
            className="lang-search"
            value={query}
            placeholder="搜单词、假名或释义"
            onChange={(event) => setQuery(event.target.value)}
          />
          {filteredCards.length > shownCards.length ? (
            <p className="muted lang-hint">只显示前 {shownCards.length} 个，用搜索缩小范围。</p>
          ) : null}
          <ul className="lang-card-list">
            {shownCards.length ? (
              shownCards.map((card) => (
                <li key={card.id}>
                  <div className="lang-card-row">
                    <div>
                      <b>{card.lemma}</b>
                      <small>
                        {card.language === 'ja' && card.kana ? `${card.kana} · ` : ''}
                        {card.meaning}
                      </small>
                    </div>
                    <div className="lang-card-meta">
                      <span>{STATE_LABEL[card.state]}</span>
                      <span>{dueLabel(card)}</span>
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => void removeCard(card)}
                        disabled={busy}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                </li>
              ))
            ) : (
              <li className="muted lang-empty">还没有词；先选词表，或在上面加一个。</li>
            )}
          </ul>
        </div>
      </aside>
    </div>
  );
}
