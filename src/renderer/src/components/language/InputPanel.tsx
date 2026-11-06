import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LanguageId, LanguageMaterial, LanguageUnderstanding } from '@shared/types';
import { errorText, speak } from './shared';

const UNDERSTOOD_LABEL: Record<LanguageUnderstanding, string> = {
  0: '没懂',
  1: '大意',
  2: '全懂',
};

/** 输入库：短对话 → 听/读 → 标记理解 → 选词入卡。 */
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
              <button type="button" className="ghost small" onClick={nextMaterial} disabled={busy}>
                下一段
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
                <span className="lang-material-status">
                  {material.understood === null ? '未读' : `今天：${UNDERSTOOD_LABEL[material.understood]}`}
                </span>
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

/** 输出本：每天 3–5 句，AI 只挑 1–3 处改。 */

