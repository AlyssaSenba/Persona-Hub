import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  LanguageCard,
  LanguageCardState,
  LanguageDeckId,
  LanguageGroup,
  LanguageImportPreview,
  LanguageQueueMode,
  LanguageRating,
  LanguageSettings,
  LanguageSnapshot,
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

/** 今天：把 CSV/TSV 解析交给服务端做预览；这里只保留文件读取。 */

export function LanguageRoom({ onNotice }: Props) {
  const [snapshot, setSnapshot] = useState<LanguageSnapshot | null>(null);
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
  const [phonetic, setPhonetic] = useState('');
  const [example, setExample] = useState('');
  const [importText, setImportText] = useState('');
  const [importDeck, setImportDeck] = useState('');
  const [importPreview, setImportPreview] = useState<LanguageImportPreview | null>(null);
  const [newDeckName, setNewDeckName] = useState('');

  const current = queue[index] ?? null;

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
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setLoading(false);
    }
  }, [loadQueue, refreshCards]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredCards = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return cards;
    return cards.filter(
      (card) =>
        card.lemma.toLowerCase().includes(needle) || card.meaning.toLowerCase().includes(needle),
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
      onNotice(configured ? '英语设置已保存，开始背今天的词。' : '设置已保存。');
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
      await loadQueue();
      await refreshCards();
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
        phonetic: phonetic.trim(),
        example: example.trim(),
      });
      setSnapshot(next);
      setLemma('');
      setMeaning('');
      setPhonetic('');
      setExample('');
      await refreshCards();
      onNotice('已加入词库。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function previewImport(): Promise<void> {
    if (!importText.trim()) {
      setError('先粘贴词表，或选择一个 CSV/TXT 文件。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const preview = await window.lab.previewLanguageImport({
        text: importText,
        deck: importDeck || snapshot?.settings.deck,
      });
      setImportPreview(preview);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function confirmImport(): Promise<void> {
    if (!importPreview) return;
    if (!importPreview.summary.ok) {
      setError('没有可导入的行。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await window.lab.importLanguageWords({
        text: importText,
        deck: importPreview.deck,
      });
      const next = await window.lab.getLanguage();
      setSnapshot(next);
      setForm(next.settings);
      const deckName = next.decks.find((deck) => deck.id === importPreview.deck)?.name ??
        importPreview.deckName;
      setImportPreview(null);
      setImportText('');
      await refreshCards();
      if (next.settings.deck === importPreview.deck) await loadQueue();
      onNotice(`已导入 ${result.added} 条到「${deckName}」，跳过 ${result.skipped} 条。`);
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
      const result = await window.lab.createLanguageDeck({ name });
      setSnapshot(result.snapshot);
      setImportDeck(result.deck.id);
      setImportPreview(null);
      setNewDeckName('');
      onNotice(`已创建「${result.deck.name}」，导入目标已切到它；在词表下拉里可以切换过去。`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function loadImportFile(file?: File): Promise<void> {
    if (!file) return;
    try {
      setImportText(await file.text());
      setImportPreview(null);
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

  return (
    <div className="language-room">
      <section className="lang-main" aria-label="复习">
        <div className="lang-head">
          <div>
            <h2>英语练习</h2>
            <p className="muted">词汇优先；到期的先复习，再补新词。复习结果按 FSRS 排下一次。</p>
          </div>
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
        </div>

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
              选一个词表，定每天的新词和复习上限；之后都能在右边改。词表是小样，完整词表可以导入。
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
                  onChange={(event) => form && setForm({ ...form, dailyNew: Number(event.target.value) })}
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
            <button type="button" className="primary" onClick={() => void saveSettings(true)} disabled={busy}>
              {busy ? '保存中…' : '保存并开始'}
            </button>
          </div>
        ) : current ? (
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
            <div className="lang-lemma">{current.lemma}</div>
            {snapshot?.settings.showPhonetic && current.phonetic ? (
              <div className="lang-phonetic">{current.phonetic}</div>
            ) : null}
            {revealed ? (
              <>
                <div className="lang-meaning">{current.meaning}</div>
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
                      <small>{rating === 1 ? '10 分钟后' : rating === 2 ? '短一点' : '长一点'}</small>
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
                : queueMode === 'review'
                  ? '这一轮复习完成'
                  : queueMode === 'extra'
                    ? '这一组加练完成'
                    : '今天的这一组完成了'}
            </h3>
            <p className="muted">
              {activeGroup
                ? `这一组 ${activeGroup.total} 个词过了一轮；复习也按 FSRS 排了下一次。`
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
                  {deck.name}（{deck.count}）
                </option>
              ))}
            </select>
          </label>
          <p className="muted lang-hint">
            选词表会立即切换左边；每个词表各自记进度，切回来不会丢。
          </p>
          <div className="lang-two">
            <label className="field">
              <span>每日新词</span>
              <input
                type="number"
                min={0}
                max={50}
                value={form?.dailyNew ?? 8}
                onChange={(event) => form && setForm({ ...form, dailyNew: Number(event.target.value) })}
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
              onChange={(event) => form && setForm({ ...form, showPhonetic: event.target.checked })}
            />
            显示音标
          </label>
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
              <span>单词</span>
              <input value={lemma} onChange={(event) => setLemma(event.target.value)} maxLength={60} />
            </label>
            <label className="field">
              <span>音标（可选）</span>
              <input value={phonetic} onChange={(event) => setPhonetic(event.target.value)} maxLength={60} />
            </label>
          </div>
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
            给要导入的词单独建一本；建好后在词表下拉里切换过去。
          </p>
          <div className="lang-inline">
            <input
              value={newDeckName}
              maxLength={40}
              placeholder="例如：雅思 807"
              onChange={(event) => setNewDeckName(event.target.value)}
            />
            <button type="button" className="ghost small" onClick={() => void createDeck()} disabled={busy}>
              新建
            </button>
          </div>
        </div>

        <div className="lang-side-block">
          <h3>导入词表</h3>
          <p className="muted lang-hint">
            支持粘贴或 CSV/TXT（逗号/制表符分隔）：单词, 释义, 音标（可选）, 例句（可选）。Excel 可先复制成制表符文本。
          </p>
          <label className="field">
            <span>导入到</span>
            <select
              value={importDeck || form?.deck || snapshot?.settings.deck || 'cet4'}
              disabled={busy}
              onChange={(event) => {
                setImportDeck(event.target.value);
                setImportPreview(null);
              }}
            >
              {(snapshot?.decks ?? []).map((deck) => (
                <option key={deck.id} value={deck.id}>
                  {deck.name}（{deck.count}）
                </option>
              ))}
            </select>
          </label>
          <div className="lang-inline">
            <input
              type="file"
              accept=".csv,.txt,.tsv,text/csv,text/plain"
              onChange={(event) => void loadImportFile(event.target.files?.[0])}
            />
            <button
              type="button"
              className="ghost small"
              onClick={() => void previewImport()}
              disabled={busy || !importText.trim()}
            >
              预览
            </button>
          </div>
          <textarea
            className="lang-import"
            rows={4}
            value={importText}
            placeholder={'abandon, 放弃；抛弃, /əˈbændən/\ntakeout, 外卖'}
            onChange={(event) => {
              setImportText(event.target.value);
              setImportPreview(null);
            }}
          />
          {importPreview ? (
            <div className="lang-preview">
              <p className="muted">
                共 {importPreview.summary.total} 行：可导入 {importPreview.summary.ok}，重复{' '}
                {importPreview.summary.duplicate}，无效 {importPreview.summary.invalid}（目标：
                {importPreview.deckName}）
              </p>
              <ul className="lang-preview-list">
                {importPreview.rows.slice(0, 200).map((row) => (
                  <li key={row.line} className={`is-${row.status}`}>
                    <span className="lang-preview-word">{row.lemma || '—'}</span>
                    <span className="lang-preview-meaning">{row.meaning || '—'}</span>
                    <span className="lang-preview-status">
                      {row.status === 'ok' ? '可导入' : row.reason ?? row.status}
                    </span>
                  </li>
                ))}
              </ul>
              {importPreview.rows.length > 200 ? (
                <p className="muted lang-hint">预览只显示前 200 行，导入会处理全部。</p>
              ) : null}
              <button
                type="button"
                className="primary"
                onClick={() => void confirmImport()}
                disabled={busy || !importPreview.summary.ok}
              >
                确认导入 {importPreview.summary.ok} 条
              </button>
            </div>
          ) : null}
        </div>

        <div className="lang-side-block lang-cards-block">
          <h3>词库（{cards.length}）</h3>
          <input
            className="lang-search"
            value={query}
            placeholder="搜单词或释义"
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
                      <small>{card.meaning}</small>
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
