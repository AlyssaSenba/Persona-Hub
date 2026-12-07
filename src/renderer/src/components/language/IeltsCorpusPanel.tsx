import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  IeltsCorpusBlock,
  IeltsCorpusPattern,
  IeltsCorpusProgress,
  IeltsCorpusSnapshot,
  IeltsCorpusTopic,
  IeltsCorpusWord,
} from '@shared/types';
import { errorText } from './shared';

interface IeltsCorpusPanelProps {
  onNotice: (text: string) => void;
  /** 有打开的真题草稿时插入到光标处；没有时由父组件退化成复制。 */
  onInsert: (text: string) => void;
  canInsert: boolean;
  onBack: () => void;
}

type TabKey = 'ideas' | 'words' | 'patterns';

interface IdeaSection {
  title: string;
  blocks: IeltsCorpusBlock[];
}

function localDay(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function ideaSections(topic: IeltsCorpusTopic): IdeaSection[] {
  const sections: IdeaSection[] = [];
  let current: IdeaSection | null = null;
  for (const block of topic.blocks) {
    if (block.kind === 'heading' && block.level === 1) {
      current = { title: block.text, blocks: [] };
      sections.push(current);
      continue;
    }
    if (!current) {
      current = { title: '总览', blocks: [] };
      sections.push(current);
    }
    current.blocks.push(block);
  }
  return sections;
}

function sectionText(section: IdeaSection): string {
  const lines = [`## ${section.title}`];
  for (const block of section.blocks) {
    const indent = '  '.repeat(Math.max(0, block.level - 2));
    if (block.kind === 'heading') {
      lines.push(`${indent}**${block.text}**`);
    } else {
      lines.push(`${indent}- ${block.text}`);
    }
  }
  return lines.join('\n');
}

function wordLine(word: IeltsCorpusWord): string {
  return `${word.en}  ${word.zh}`;
}

export function IeltsCorpusPanel({
  onNotice,
  onInsert,
  canInsert,
  onBack,
}: IeltsCorpusPanelProps) {
  const [data, setData] = useState<IeltsCorpusSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<TabKey>('ideas');
  const [topicId, setTopicId] = useState('');
  const [query, setQuery] = useState('');
  const [hideZh, setHideZh] = useState(false);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState('all');
  const [fnFilter, setFnFilter] = useState('all');
  const [dailyOnly, setDailyOnly] = useState(false);
  const [dailyOffset, setDailyOffset] = useState(0);
  const [focusPatternId, setFocusPatternId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const next = await window.lab.getIeltsWritingCorpus();
      setData(next);
      setTopicId((previous) => previous || next.corpus?.topics[0]?.id || '');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const corpus = data?.corpus ?? null;
  const progress = data?.progress ?? { favorites: [], mastered: [], updatedAt: '' };
  const favorites = useMemo(() => new Set(progress.favorites), [progress.favorites]);
  const mastered = useMemo(() => new Set(progress.mastered), [progress.mastered]);
  const words = corpus?.words ?? [];
  const patterns = corpus?.patterns ?? [];

  const topic = useMemo(
    () => corpus?.topics.find((item) => item.id === topicId) ?? corpus?.topics[0] ?? null,
    [corpus, topicId],
  );

  const categories = useMemo(() => {
    const map = new Map<string, { id: string; zh: string; count: number }>();
    for (const word of words) {
      const entry = map.get(word.categoryId) ?? { id: word.categoryId, zh: word.categoryZh, count: 0 };
      entry.count += 1;
      map.set(word.categoryId, entry);
    }
    return [...map.values()];
  }, [words]);

  const fnOptions = useMemo(() => {
    const map = new Map<string, { zh: string; count: number }>();
    for (const pattern of patterns) {
      const entry = map.get(pattern.fnZh) ?? { zh: pattern.fnZh, count: 0 };
      entry.count += 1;
      map.set(pattern.fnZh, entry);
    }
    return [...map.values()];
  }, [patterns]);

  const daily = useMemo(() => {
    if (!corpus || !corpus.topics.length) return null;
    const seed = Number(localDay().replace(/-/g, '')) + dailyOffset * 37;
    const topicPick = corpus.topics[seed % corpus.topics.length];
    const wordPool = corpus.words.filter((word) => !mastered.has(word.id));
    const wordPicks: IeltsCorpusWord[] = [];
    if (wordPool.length) {
      const start = (seed * 13) % wordPool.length;
      for (let i = 0; i < Math.min(8, wordPool.length); i += 1) {
        wordPicks.push(wordPool[(start + i) % wordPool.length]);
      }
    }
    const patternPool = corpus.patterns.filter((pattern) => !mastered.has(pattern.id));
    const patternPick = patternPool.length
      ? patternPool[(seed * 7) % patternPool.length]
      : corpus.patterns[0] ?? null;
    return { topic: topicPick, words: wordPicks, pattern: patternPick };
  }, [corpus, dailyOffset, mastered]);

  const dailyWordIds = useMemo(() => new Set(daily?.words.map((word) => word.id) ?? []), [daily]);

  const filteredWords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return words.filter((word) => {
      if (category !== 'all' && word.categoryId !== category) return false;
      if (dailyOnly && !dailyWordIds.has(word.id)) return false;
      if (!q) return true;
      return `${word.en} ${word.zh} ${word.categoryZh} ${word.category}`.toLowerCase().includes(q);
    });
  }, [words, category, dailyOnly, dailyWordIds, query]);

  const filteredPatterns = useMemo(() => {
    const q = query.trim().toLowerCase();
    return patterns.filter((pattern) => {
      if (fnFilter !== 'all' && pattern.fnZh !== fnFilter) return false;
      if (!q) return true;
      return `${pattern.pattern} ${pattern.usage} ${pattern.example} ${pattern.fnZh} ${pattern.fn}`
        .toLowerCase()
        .includes(q);
    });
  }, [patterns, fnFilter, query]);

  const patternGroups = useMemo(() => {
    const map = new Map<string, IeltsCorpusPattern[]>();
    for (const pattern of filteredPatterns) {
      const list = map.get(pattern.fnZh) ?? [];
      list.push(pattern);
      map.set(pattern.fnZh, list);
    }
    return [...map.entries()];
  }, [filteredPatterns]);

  const searchHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !corpus) return [];
    const hits: Array<
      | { type: 'idea'; id: string; text: string; context: string }
      | { type: 'word'; id: string; text: string; context: string }
      | { type: 'pattern'; id: string; text: string; context: string }
    > = [];
    for (const item of corpus.topics) {
      for (const block of item.blocks) {
        if (block.kind !== 'point') continue;
        if (!block.text.toLowerCase().includes(q)) continue;
        hits.push({
          type: 'idea',
          id: `${item.id}-${hits.length}`,
          text: block.text,
          context: `${item.titleZh} · ${item.title}`,
        });
        if (hits.length >= 60) break;
      }
      if (hits.length >= 60) break;
    }
    for (const word of corpus.words) {
      if (!`${word.en} ${word.zh}`.toLowerCase().includes(q)) continue;
      hits.push({ type: 'word', id: word.id, text: wordLine(word), context: word.categoryZh });
      if (hits.length >= 60) break;
    }
    for (const pattern of corpus.patterns) {
      if (!`${pattern.pattern} ${pattern.usage} ${pattern.example} ${pattern.fnZh}`.toLowerCase().includes(q)) {
        continue;
      }
      hits.push({
        type: 'pattern',
        id: pattern.id,
        text: pattern.pattern,
        context: `${pattern.fnZh} · ${pattern.usage || '用法见讲义'}`,
      });
      if (hits.length >= 60) break;
    }
    return hits;
  }, [corpus, query]);

  async function copyText(text: string, label: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      onNotice(`${label}已复制。`);
    } catch {
      onNotice('复制失败，可以手动选中文本。');
    }
  }

  async function saveProgress(next: { favorites?: string[]; mastered?: string[] }): Promise<void> {
    if (!data) return;
    const optimistic: IeltsCorpusProgress = {
      favorites: next.favorites ?? data.progress.favorites,
      mastered: next.mastered ?? data.progress.mastered,
      updatedAt: new Date().toISOString(),
    };
    setData({ ...data, progress: optimistic });
    try {
      const saved = await window.lab.saveIeltsCorpusProgress(next);
      setData((current) => (current ? { ...current, progress: saved.progress } : current));
    } catch (reason) {
      setData((current) => (current ? { ...current, progress: data.progress } : current));
      setError(errorText(reason));
    }
  }

  function toggleFavorite(id: string): void {
    const next = new Set(favorites);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    void saveProgress({ favorites: [...next] });
  }

  function toggleMastered(id: string): void {
    const next = new Set(mastered);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    void saveProgress({ mastered: [...next] });
  }

  function reveal(id: string): void {
    setRevealed((previous) => {
      const next = new Set(previous);
      next.add(id);
      return next;
    });
  }

  function showDaily(): void {
    if (!daily) return;
    setTab('words');
    setQuery('');
    setCategory('all');
    setDailyOnly(true);
    setFnFilter('all');
    setFocusPatternId('');
  }

  function openDailyTopic(): void {
    if (!daily) return;
    setTab('ideas');
    setTopicId(daily.topic.id);
    setQuery('');
  }

  function openDailyPattern(): void {
    if (!daily?.pattern) return;
    setTab('patterns');
    setQuery('');
    setFnFilter(daily.pattern.fnZh);
    setDailyOnly(false);
    setFocusPatternId(daily.pattern.id);
  }

  function insert(text: string, _label: string): void {
    if (!text.trim()) return;
    onInsert(text);
  }

  function renderBlock(block: IeltsCorpusBlock, index: number) {
    if (block.kind === 'heading') {
      return (
        <h5
          key={`${index}-${block.text}`}
          className={`ielts-corpus-subhead is-level-${block.level}`}
        >
          {block.text}
        </h5>
      );
    }
    return (
      <div
        key={`${index}-${block.text}`}
        className={`ielts-corpus-point is-level-${block.level}${block.loose ? ' is-loose' : ''}`}
      >
        <span>{block.text}</span>
        <button
          type="button"
          className="ghost small ielts-corpus-point-copy"
          onClick={() => void copyText(block.text, '要点')}
        >
          复制
        </button>
      </div>
    );
  }

  function renderIdeaResults() {
    if (!corpus) return null;
    const sections = topic ? ideaSections(topic) : [];
    return (
      <div className="ielts-corpus-ideas">
        <aside className="ielts-corpus-topics" aria-label="话题">
          {corpus.topics.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ielts-corpus-topic${item.id === topic?.id ? ' is-active' : ''}`}
              onClick={() => {
                setTopicId(item.id);
                setDailyOnly(false);
              }}
            >
              <b>{item.titleZh}</b>
              <span>{item.title}</span>
            </button>
          ))}
        </aside>
        <div className="ielts-corpus-idea-main">
          {topic ? (
            <>
              <div className="ielts-corpus-topic-head">
                <div>
                  <h4>{topic.titleZh}</h4>
                  <p className="muted">
                    {topic.title} · {sections.length} 个板块
                  </p>
                </div>
                <span className="ielts-corpus-count">
                  {sections.reduce(
                    (total, section) =>
                      total + section.blocks.filter((block) => block.kind === 'point').length,
                    0,
                  )}{' '}
                  条要点
                </span>
              </div>
              {sections.map((section, index) => (
                <details
                  key={`${section.title}-${index}`}
                  className="ielts-corpus-section"
                  open={index === 0}
                >
                  <summary>
                    <span>{section.title}</span>
                    <span className="muted">
                      {section.blocks.filter((block) => block.kind === 'point').length} 条
                    </span>
                  </summary>
                  <div className="ielts-corpus-section-body">
                    {section.blocks.map((block, blockIndex) => renderBlock(block, blockIndex))}
                    <div className="ielts-corpus-section-actions">
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => void copyText(sectionText(section), '这一节')}
                      >
                        复制本节
                      </button>
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => insert(sectionText(section), '这一节')}
                      >
                        插入提纲
                      </button>
                    </div>
                  </div>
                </details>
              ))}
            </>
          ) : (
            <p className="muted">这个话题还没有内容。</p>
          )}
        </div>
      </div>
    );
  }

  function renderWords() {
    return (
      <div className="ielts-corpus-words">
        <div className="ielts-corpus-toolbar">
          <div className="ielts-corpus-chips">
            <button
              type="button"
              className={`ghost small${category === 'all' && !dailyOnly ? ' is-active' : ''}`}
              onClick={() => {
                setCategory('all');
                setDailyOnly(false);
              }}
            >
              全部 {words.length}
            </button>
            {categories.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`ghost small${category === item.id && !dailyOnly ? ' is-active' : ''}`}
                onClick={() => {
                  setCategory(item.id);
                  setDailyOnly(false);
                }}
              >
                {item.zh} {item.count}
              </button>
            ))}
          </div>
          <div className="ielts-corpus-toolbar-actions">
            <button
              type="button"
              className={`ghost small${hideZh ? ' is-active' : ''}`}
              aria-pressed={hideZh}
              onClick={() => setHideZh((value) => !value)}
            >
              {hideZh ? '显示中文' : '遮住中文'}
            </button>
          </div>
        </div>
        {dailyOnly ? (
          <p className="ielts-corpus-daily-note">
            今天这 8 个词来自上面那张 10 分钟卡。
            <button
              type="button"
              className="ghost small"
              onClick={() => {
                setDailyOnly(false);
                setCategory('all');
              }}
            >
              看全部
            </button>
          </p>
        ) : null}
        <div className="ielts-corpus-word-list">
          {filteredWords.map((word) => {
            const hidden = hideZh && !revealed.has(word.id);
            const isDaily = dailyWordIds.has(word.id);
            return (
              <article className="ielts-corpus-word" key={word.id}>
                <div className="ielts-corpus-word-main">
                  <div className="ielts-corpus-word-en">
                    {word.en}
                    {isDaily ? <span className="ielts-corpus-badge">今日</span> : null}
                  </div>
                  {hidden ? (
                    <button
                      type="button"
                      className="ghost small ielts-corpus-reveal"
                      onClick={() => reveal(word.id)}
                    >
                      点一下看中文
                    </button>
                  ) : (
                    <div className="ielts-corpus-word-zh">{word.zh}</div>
                  )}
                  <span className="ielts-corpus-meta">{word.categoryZh}</span>
                </div>
                <div className="ielts-corpus-row-actions">
                  <button
                    type="button"
                    className={`ghost small ielts-corpus-star${favorites.has(word.id) ? ' is-on' : ''}`}
                    aria-pressed={favorites.has(word.id)}
                    title={favorites.has(word.id) ? '取消收藏' : '收藏'}
                    onClick={() => toggleFavorite(word.id)}
                  >
                    {favorites.has(word.id) ? '★' : '☆'}
                  </button>
                  <button
                    type="button"
                    className={`ghost small${mastered.has(word.id) ? ' is-active' : ''}`}
                    aria-pressed={mastered.has(word.id)}
                    title={mastered.has(word.id) ? '取消已掌握' : '标记已掌握'}
                    onClick={() => toggleMastered(word.id)}
                  >
                    {mastered.has(word.id) ? '已掌握' : '掌握'}
                  </button>
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() => void copyText(word.en, '话题词')}
                  >
                    复制
                  </button>
                  <button
                    type="button"
                    className="primary small"
                    onClick={() => insert(word.en, '话题词')}
                  >
                    {canInsert ? '插入' : '复制去写'}
                  </button>
                </div>
              </article>
            );
          })}
          {!filteredWords.length ? (
            <p className="muted ielts-corpus-empty">没有匹配的话题词，换个分类或关键词。</p>
          ) : null}
        </div>
      </div>
    );
  }

  function renderPatterns() {
    return (
      <div className="ielts-corpus-patterns">
        <div className="ielts-corpus-toolbar">
          <label className="ielts-corpus-select">
            功能
            <select
              value={fnFilter}
              onChange={(event) => {
                setFnFilter(event.target.value);
                setFocusPatternId('');
              }}
            >
              <option value="all">全部 {patterns.length}</option>
              {fnOptions.map((item) => (
                <option key={item.zh} value={item.zh}>
                  {item.zh}（{item.count}）
                </option>
              ))}
            </select>
          </label>
          <div className="ielts-corpus-toolbar-actions">
            <span className="muted">{filteredPatterns.length} 条</span>
          </div>
        </div>
        {patternGroups.map(([fn, list], index) => (
          <details
            key={fn}
            className="ielts-corpus-fn-group"
            open={fnFilter !== 'all' || index === 0}
          >
            <summary>
              <span>
                {fn} <span className="muted">{list[0]?.fn}</span>
              </span>
              <span className="muted">{list.length} 条</span>
            </summary>
            <div className="ielts-corpus-fn-body">
              {list.map((pattern) => (
                <article
                  className={`ielts-corpus-pattern${
                    focusPatternId === pattern.id ? ' is-daily' : ''
                  }`}
                  key={pattern.id}
                >
                  <div className="ielts-corpus-pattern-head">
                    <code>{pattern.pattern}</code>
                    {focusPatternId === pattern.id ? (
                      <span className="ielts-corpus-badge">今日</span>
                    ) : null}
                    <button
                      type="button"
                      className={`ghost small ielts-corpus-star${favorites.has(pattern.id) ? ' is-on' : ''}`}
                      aria-pressed={favorites.has(pattern.id)}
                      title={favorites.has(pattern.id) ? '取消收藏' : '收藏'}
                      onClick={() => toggleFavorite(pattern.id)}
                    >
                      {favorites.has(pattern.id) ? '★' : '☆'}
                    </button>
                  </div>
                  {pattern.usage ? <p className="ielts-corpus-usage">{pattern.usage}</p> : null}
                  {pattern.example ? (
                    <p className="ielts-corpus-example">{pattern.example}</p>
                  ) : (
                    <p className="muted ielts-corpus-example">这条没有给例句，可以直接套句式。</p>
                  )}
                  {pattern.note ? <p className="muted ielts-corpus-note">{pattern.note}</p> : null}
                  <div className="ielts-corpus-row-actions">
                    <button
                      type="button"
                      className={`ghost small${mastered.has(pattern.id) ? ' is-active' : ''}`}
                      aria-pressed={mastered.has(pattern.id)}
                      onClick={() => toggleMastered(pattern.id)}
                    >
                      {mastered.has(pattern.id) ? '已掌握' : '掌握'}
                    </button>
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => void copyText(pattern.pattern, '句式')}
                    >
                      复制句式
                    </button>
                    <button
                      type="button"
                      className="primary small"
                      onClick={() =>
                        insert(
                          pattern.example || pattern.pattern,
                          pattern.example ? '例句' : '句式',
                        )
                      }
                    >
                      {canInsert ? '插入例句' : '复制例句'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </details>
        ))}
        {!patternGroups.length ? (
          <p className="muted ielts-corpus-empty">没有匹配的功能句，换个功能或关键词。</p>
        ) : null}
      </div>
    );
  }

  function renderSearch() {
    return (
      <div className="ielts-corpus-search-results">
        <p className="muted ielts-corpus-search-count">
          找到 {searchHits.length} 条
          {searchHits.length >= 60 ? '（只显示前 60 条）' : ''}
        </p>
        {searchHits.map((hit) => (
          <article className="ielts-corpus-hit" key={`${hit.type}-${hit.id}`}>
            <div className="ielts-corpus-hit-main">
              <span className={`ielts-corpus-type is-${hit.type}`}>
                {hit.type === 'idea' ? '观点' : hit.type === 'word' ? '话题词' : '功能句'}
              </span>
              <div>
                <p className="ielts-corpus-hit-text">{hit.text}</p>
                <p className="muted ielts-corpus-hit-context">{hit.context}</p>
              </div>
            </div>
            <div className="ielts-corpus-row-actions">
              <button
                type="button"
                className="ghost small"
                onClick={() => void copyText(hit.text, '这一条')}
              >
                复制
              </button>
              <button
                type="button"
                className="primary small"
                onClick={() => insert(hit.text, '这一条')}
              >
                {canInsert ? '插入' : '复制去写'}
              </button>
            </div>
          </article>
        ))}
      </div>
    );
  }

  if (loading) {
    return <p className="notes-empty">正在读取写作素材…</p>;
  }

  if (!data?.available || !corpus) {
    return (
      <div className="ielts-corpus is-empty">
        <div className="ielts-corpus-hero">
          <div>
            <h4>写作素材还没导入</h4>
            <p className="muted">
              把三份讲义整理成 <code>corpus.json</code>，放到本机数据目录的{' '}
              <code>ielts-writing/</code> 下（和海南课程资料一样，只在本机，不进仓库和安装包）。
              开发版是项目根目录的 <code>data/ielts-writing/</code>，安装版是{' '}
              <code>%LOCALAPPDATA%\PersonaHub\data\ielts-writing\</code>。
            </p>
          </div>
        </div>
        {error ? <p className="notes-error">{error}</p> : null}
        <button type="button" className="ghost small" onClick={() => void load()}>
          重新读取
        </button>
      </div>
    );
  }

  const favoriteCount = progress.favorites.length;
  const masteredCount = progress.mastered.length;

  return (
    <div className="ielts-corpus">
      <div className="ielts-corpus-hero">
        <div>
          <h4>写作素材</h4>
          <p className="muted">
            话题观点、话题词、功能句都在本机。选中可以复制，或者直接插进正在写的草稿；
            不需要 API Key，也不会计入模型用量。
          </p>
        </div>
        <div className="ielts-corpus-hero-actions">
          <span className="ielts-corpus-count">
            {corpus.topics.length} 话题 · {corpus.words.length} 话题词 · {corpus.patterns.length} 功能句
          </span>
          <button type="button" className="ghost small" onClick={onBack}>
            回到真题
          </button>
        </div>
      </div>

      {daily ? (
        <section className="ielts-corpus-daily" aria-label="今天十分钟">
          <div className="ielts-corpus-daily-main">
            <span className="ielts-corpus-badge">今天 10 分钟</span>
            <b>{daily.topic.titleZh}</b>
            <span className="muted">1 个话题骨架 + 8 个话题词 + 1 个功能句</span>
          </div>
          <div className="ielts-corpus-row-actions">
            <button type="button" className="ghost small" onClick={openDailyTopic}>
              看观点
            </button>
            <button type="button" className="ghost small" onClick={showDaily}>
              过 8 个词
            </button>
            {daily.pattern ? (
              <button type="button" className="ghost small" onClick={openDailyPattern}>
                看 1 个句式
              </button>
            ) : null}
            <button
              type="button"
              className="ghost small"
              onClick={() => setDailyOffset((value) => value + 1)}
            >
              换一组
            </button>
          </div>
        </section>
      ) : null}

      <div className="ielts-corpus-bar">
        <div className="ielts-corpus-tabs" role="tablist" aria-label="写作素材分类">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ideas'}
            className={tab === 'ideas' ? 'is-active' : ''}
            onClick={() => {
              setTab('ideas');
              setDailyOnly(false);
            }}
          >
            观点
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'words'}
            className={tab === 'words' ? 'is-active' : ''}
            onClick={() => {
              setTab('words');
              setDailyOnly(false);
            }}
          >
            话题词
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'patterns'}
            className={tab === 'patterns' ? 'is-active' : ''}
            onClick={() => {
              setTab('patterns');
              setDailyOnly(false);
            }}
          >
            功能句
          </button>
        </div>
        <label className="ielts-corpus-search">
          <input
            type="search"
            value={query}
            aria-label="搜索素材"
            placeholder="搜观点、话题词、句式…"
            onChange={(event) => {
              setQuery(event.target.value);
              setDailyOnly(false);
            }}
          />
        </label>
        <span className="muted ielts-corpus-progress">
          收藏 {favoriteCount} · 已掌握 {masteredCount}
        </span>
      </div>

      {query.trim() ? (
        renderSearch()
      ) : tab === 'ideas' ? (
        renderIdeaResults()
      ) : tab === 'words' ? (
        renderWords()
      ) : (
        renderPatterns()
      )}

      {error ? <p className="notes-error">{error}</p> : null}
      <p className="muted ielts-corpus-source">
        来源：{corpus.source} · 仅本机个人学习，不随安装包分发。
      </p>
    </div>
  );
}
