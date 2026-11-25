import { useCallback, useEffect, useState } from 'react';
import type {
  LanguageId,
  LanguageOutput,
  LanguageOutputLevel,
  LanguageOutputPrompt,
} from '@shared/types';
import { errorText } from './shared';

const LEVELS: Array<[LanguageOutputLevel, string]> = [
  ['all', '全部'],
  ['N5', 'N5'],
  ['N4', 'N4'],
  ['N3', 'N3'],
];

export function OutputPanel({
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
  const [level, setLevel] = useState<LanguageOutputLevel>('all');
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
    async (nextVariant: number, nextLevel: LanguageOutputLevel) => {
      try {
        const result = await window.lab.getLanguageOutputPrompt(language, nextVariant, nextLevel);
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
    void loadPrompt(0, level);
    void loadHistory();
  }, [loadHistory, loadPrompt, level]);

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
              void loadPrompt(variant + 1, level);
            }}
            disabled={busy}
          >
            换一题
          </button>
        </div>
      </div>

      {language === 'ja' ? (
        <div className="lang-output-levels">
          <span className="hint">题目等级</span>
          {LEVELS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={level === value ? 'active' : ''}
              onClick={() => setLevel(value)}
              disabled={busy}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {prompt ? (
        <div className="lang-prompt-card">
          <div className="lang-reading-top">
            <h4>
              {prompt.title}
              {prompt.level ? <small className="lang-level"> {prompt.level}</small> : null}
            </h4>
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


