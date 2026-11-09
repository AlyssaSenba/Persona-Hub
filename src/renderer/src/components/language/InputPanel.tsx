import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LanguageId, LanguageMaterial, LanguageUnderstanding } from '@shared/types';
import {
  errorText,
  normalizeDictation,
  speakSequence,
  stopSpeaking,
  stripSpeaker,
} from './shared';

const UNDERSTOOD_LABEL: Record<LanguageUnderstanding, string> = {
  0: '没懂',
  1: '大意',
  2: '全懂',
};

function materialStatus(material: LanguageMaterial): string {
  const parts: string[] = [];
  if (material.read && material.understood !== null) {
    parts.push(`读：${UNDERSTOOD_LABEL[material.understood]}`);
  }
  if (material.listened) parts.push('听：已听');
  return parts.length ? parts.join(' · ') : '今天未读';
}

function formatSeconds(total: number): string {
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** 输入库：短对话 → 听/读/听写/跟读 → 标记理解 → 选词入卡。 */
export function InputPanel({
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
  const [levelFilter, setLevelFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [listening, setListening] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0.9);
  const [lineIndex, setLineIndex] = useState(0);
  const [dictation, setDictation] = useState('');
  const [dictationResult, setDictationResult] = useState<{
    expected: string;
    correct: boolean;
  } | null>(null);
  const [shadowing, setShadowing] = useState(false);
  const [shadowSeconds, setShadowSeconds] = useState(0);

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

  useEffect(() => {
    stopSpeaking();
    setPlaying(false);
    setRevealed(false);
    setLineIndex(0);
    setDictation('');
    setDictationResult(null);
    setShadowing(false);
    setShadowSeconds(0);
    setSelection('');
  }, [activeId]);

  useEffect(() => () => stopSpeaking(), []);

  useEffect(() => {
    if (!shadowing) return;
    const timer = window.setInterval(() => setShadowSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [shadowing]);

  const active = materials.find((item) => item.id === activeId) ?? null;
  const levels = useMemo(
    () => [...new Set(materials.map((item) => item.level).filter(Boolean))].sort(),
    [materials],
  );
  const tags = useMemo(
    () => [...new Set(materials.flatMap((item) => item.tags))].sort((a, b) => a.localeCompare(b, 'zh')),
    [materials],
  );
  const filtered = useMemo(
    () =>
      materials.filter(
        (item) =>
          (!levelFilter || item.level === levelFilter) &&
          (!tagFilter || item.tags.includes(tagFilter)),
      ),
    [levelFilter, materials, tagFilter],
  );
  const lines = useMemo(
    () => (active?.body.split('\n') ?? []).map((line) => line.trim()).filter(Boolean),
    [active],
  );
  const isEnglish = (active?.language ?? language) === 'en';
  const currentLine = stripSpeaker(lines[lineIndex] ?? '');

  function nextMaterial(): void {
    const list = filtered.length ? filtered : materials;
    if (!list.length) return;
    const index = list.findIndex((item) => item.id === activeId);
    const next = list[(index + 1 + list.length) % list.length];
    setActiveId(next.id);
    setShowTranslation(false);
    setSelection('');
  }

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

  async function markListened(): Promise<void> {
    if (!active || active.listened) return;
    try {
      const result = await window.lab.markLanguageMaterial({
        id: active.id,
        listened: true,
      });
      setMaterials((previous) =>
        previous.map((item) => (item.id === result.material.id ? result.material : item)),
      );
      onChanged();
    } catch (reason) {
      setError(errorText(reason));
    }
  }

  function playAll(): void {
    if (!active || !lines.length) return;
    if (playing) {
      stopSpeaking();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    void markListened();
    speakSequence(lines, active.language, {
      rate,
      onDone: () => setPlaying(false),
    });
  }

  function playLine(): void {
    if (!active || !currentLine) return;
    setPlaying(true);
    void markListened();
    speakSequence([currentLine], active.language, {
      rate,
      onDone: () => setPlaying(false),
    });
  }

  function stopPlayback(): void {
    stopSpeaking();
    setPlaying(false);
  }

  function prevLine(): void {
    setLineIndex((value) => (value - 1 + Math.max(1, lines.length)) % Math.max(1, lines.length));
    setDictation('');
    setDictationResult(null);
  }

  function nextLine(): void {
    setLineIndex((value) => (value + 1) % Math.max(1, lines.length));
    setDictation('');
    setDictationResult(null);
  }

  function checkDictation(): void {
    if (!currentLine || !dictation.trim()) return;
    const correct = normalizeDictation(dictation) === normalizeDictation(currentLine);
    setDictationResult({ expected: currentLine, correct });
    if (correct) void markListened();
  }

  function toggleShadow(): void {
    if (shadowing) {
      setShadowing(false);
      return;
    }
    setShadowSeconds(0);
    setShadowing(true);
  }

  async function mark(understood: LanguageUnderstanding): Promise<void> {
    if (!active) return;
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.markLanguageMaterial({
        id: active.id,
        understood,
        listened: active.listened || listening ? true : undefined,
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
            先听/读一遍，再标记理解程度；选中正文里的词可以直接加进词库。听力模式可以盲听、逐句听写、跟读计时。
          </p>
        </div>
        <div className="lang-skill-actions">
          <button
            type="button"
            className={`ghost small${listening ? ' is-active' : ''}`}
            onClick={() => {
              if (listening) stopPlayback();
              setListening((value) => !value);
              setRevealed(false);
              setShowTranslation(false);
              setDictationResult(null);
            }}
            disabled={busy}
          >
            {listening ? '阅读模式' : '听力模式'}
          </button>
          <button type="button" className="ghost small" onClick={() => void load()} disabled={busy}>
            刷新
          </button>
        </div>
      </div>

      <div className="lang-material-filters">
        <select value={levelFilter} onChange={(event) => setLevelFilter(event.target.value)} aria-label="难度筛选">
          <option value="">全部难度</option>
          {levels.map((level) => (
            <option key={level} value={level}>
              {level}
            </option>
          ))}
        </select>
        <select value={tagFilter} onChange={(event) => setTagFilter(event.target.value)} aria-label="场景筛选">
          <option value="">全部场景</option>
          {tags.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>
        <span className="muted">{filtered.length} 段</span>
      </div>

      {active ? (
        <article className="lang-material">
          <div className="lang-reading-top">
            <div>
              <h4>{active.title}</h4>
              <p className="muted lang-material-meta">
                {active.level} · {active.tags.join(' / ') || '日常'} · {materialStatus(active)}
              </p>
            </div>
            <div className="lang-skill-actions">
              <button type="button" className="ghost small" onClick={playAll} disabled={busy}>
                {playing ? '⏹ 停止' : listening ? '▶ 播放对话' : '🔊 朗读'}
              </button>
              {listening ? (
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => setRevealed((value) => !value)}
                >
                  {revealed ? '隐藏原文' : '显示原文'}
                </button>
              ) : null}
              <button
                type="button"
                className="ghost small"
                onClick={() => setShowTranslation((value) => !value)}
              >
                {showTranslation ? '隐藏翻译' : '看翻译'}
              </button>
              <button type="button" className="ghost small" onClick={nextMaterial} disabled={busy}>
                下一段
              </button>
              <button type="button" className="ghost small" onClick={() => setActiveId('')}>
                素材列表
              </button>
            </div>
          </div>

          {listening ? (
            <div className="lang-listen-panel">
              <div className="lang-listen-bar">
                <div>
                  <b>盲听模式</b>
                  <p className="muted">
                    正文默认藏起来；先听两遍，再显示原文。逐句可以听写，跟读只计时、不录音。
                  </p>
                </div>
                <div className="lang-skill-actions">
                  <select
                    value={rate}
                    onChange={(event) => setRate(Number(event.target.value))}
                    aria-label="语速"
                  >
                    <option value={0.8}>0.8x</option>
                    <option value={0.9}>0.9x</option>
                    <option value={1}>1.0x</option>
                  </select>
                  <button type="button" className="ghost small" onClick={playAll} disabled={busy}>
                    {playing ? '停止' : '播放整段'}
                  </button>
                </div>
              </div>

              <div className="lang-listen-line">
                <span className="muted">
                  第 {lines.length ? lineIndex + 1 : 0} / {lines.length} 句
                </span>
                <div className="lang-skill-actions">
                  <button type="button" className="ghost small" onClick={prevLine}>
                    上一句
                  </button>
                  <button type="button" className="ghost small" onClick={playLine} disabled={!currentLine}>
                    ▶ 播放这句
                  </button>
                  <button type="button" className="ghost small" onClick={nextLine}>
                    下一句
                  </button>
                </div>
              </div>

              {!revealed && isEnglish ? (
                <div className="lang-dictation">
                  <div className="lang-dictation-head">
                    <b>听写这一句</b>
                    <span className="muted">写完点“对照”；大小写和标点不计较。</span>
                  </div>
                  <textarea
                    value={dictation}
                    onChange={(event) => setDictation(event.target.value)}
                    placeholder="写下你听到的英文…"
                    rows={2}
                    spellCheck={false}
                  />
                  <div className="lang-skill-actions">
                    <button
                      type="button"
                      className="ghost small"
                      onClick={checkDictation}
                      disabled={!dictation.trim()}
                    >
                      对照
                    </button>
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => {
                        setDictation('');
                        setDictationResult(null);
                      }}
                    >
                      清空
                    </button>
                  </div>
                  {dictationResult ? (
                    <p
                      className={`lang-dictation-result${
                        dictationResult.correct ? ' is-correct' : ' is-wrong'
                      }`}
                    >
                      {dictationResult.correct ? (
                        '对了，这句听清了。'
                      ) : (
                        <>
                          还差一点。原文：<b>{dictationResult.expected}</b>
                        </>
                      )}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {!revealed && !isEnglish ? (
                <p className="muted lang-hint">
                  日语先做盲听和跟读；假名听写需要逐句假名标注，下一步再加。
                </p>
              ) : null}

              <div className="lang-shadow">
                <div>
                  <b>跟读</b>
                  <span className="muted">不看正文，跟着音频读 2–3 遍；只计时，不做发音评分。</span>
                </div>
                <div className="lang-skill-actions">
                  <b className="lang-shadow-time">{formatSeconds(shadowSeconds)}</b>
                  <button type="button" className="ghost small" onClick={toggleShadow}>
                    {shadowing ? '结束跟读' : '开始跟读'}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {!listening || revealed ? (
            // biome-ignore lint/a11y/useSemanticElements: 只读正文要保留选中单词入词库，不能换成可编辑 textarea
            <div
              className="lang-material-body"
              role="textbox"
              aria-readonly="true"
              aria-label="输入材料正文（可选中单词加入词库）"
              tabIndex={0}
              onMouseUp={pickSelection}
              onTouchEnd={pickSelection}
            >
              {active.body.split('\n').map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </div>
          ) : (
            <div className="lang-material-hidden">
              正文已隐藏。先听两遍，再点“显示原文”对照；听写用上面的输入框。
            </div>
          )}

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
            <span className="muted">
              {listening
                ? '听完后标记一下；听过和读过都算今天完成。'
                : '读完后标记一下，明天会优先换下一段。'}
            </span>
            <div className="lang-skill-actions">
              {active.listened ? <span className="lang-listen-done">今天已听</span> : null}
              <button
                type="button"
                className="ghost small"
                onClick={() => void markListened()}
                disabled={busy || active.listened}
              >
                标记听过
              </button>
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
          {filtered.length ? (
            filtered.map((material) => (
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
                <span className="lang-material-status">{materialStatus(material)}</span>
              </button>
            ))
          ) : (
            <p className="notes-empty">
              {materials.length ? '没有符合筛选的素材。' : '这个语言还没有输入素材。'}
            </p>
          )}
        </div>
      )}
      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}
