import { useEffect, useMemo, useState } from 'react';
import type {
  WritingCodexEntry,
  WritingCodexKind,
  WritingCodexSnapshot,
} from '@shared/types';
import { useWritingConfirm } from './WritingDialogs';

const KINDS: Array<{ value: WritingCodexKind; label: string }> = [
  { value: 'character', label: '人物' },
  { value: 'location', label: '地点' },
  { value: 'faction', label: '势力' },
  { value: 'concept', label: '概念' },
  { value: 'item', label: '物品' },
];

const KIND_LABEL: Record<WritingCodexKind, string> = {
  character: '人物',
  location: '地点',
  faction: '势力',
  concept: '概念',
  item: '物品',
};

interface Draft {
  id: string | null;
  kind: WritingCodexKind;
  name: string;
  aliases: string;
  summary: string;
  details: string;
}

const EMPTY_DRAFT: Draft = {
  id: null,
  kind: 'character',
  name: '',
  aliases: '',
  summary: '',
  details: '',
};

interface Props {
  projectId: string;
  onNotice: (text: string) => void;
}

export function WritingCodexPanel({ projectId, onNotice }: Props) {
  const [snapshot, setSnapshot] = useState<WritingCodexSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [kind, setKind] = useState<WritingCodexKind | 'all'>('all');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [relationTarget, setRelationTarget] = useState('');
  const [relationKind, setRelationKind] = useState('相关');
  const [relationNote, setRelationNote] = useState('');
  const { confirm: askConfirm, dialog: confirmDialog } = useWritingConfirm();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setDraft(null);
    window.lab
      .getWritingCodex(projectId)
      .then((value) => {
        if (!cancelled) setSnapshot(value);
      })
      .catch((reason) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const entries = snapshot?.entries ?? [];
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (kind !== 'all' && entry.kind !== kind) return false;
      if (!needle) return true;
      return (
        entry.name.toLowerCase().includes(needle) ||
        entry.aliases.some((alias) => alias.toLowerCase().includes(needle)) ||
        entry.summary.toLowerCase().includes(needle)
      );
    });
  }, [entries, kind, query]);

  function apply(next: WritingCodexSnapshot): void {
    setSnapshot(next);
  }

  function openNew(): void {
    setDraft({ ...EMPTY_DRAFT });
    setError('');
  }

  function openEntry(entry: WritingCodexEntry): void {
    setDraft({
      id: entry.id,
      kind: entry.kind,
      name: entry.name,
      aliases: entry.aliases.join('，'),
      summary: entry.summary,
      details: entry.details,
    });
    setRelationTarget('');
    setRelationKind('相关');
    setRelationNote('');
    setError('');
  }

  async function save(): Promise<void> {
    if (!draft || busy) return;
    if (!draft.name.trim()) {
      setError('先给这个设定起个名字。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const aliases = draft.aliases
        .split(/[，,]/)
        .map((item) => item.trim())
        .filter(Boolean);
      const next = draft.id
        ? await window.lab.updateWritingCodexEntry({
            id: draft.id,
            kind: draft.kind,
            name: draft.name.trim(),
            aliases,
            summary: draft.summary,
            details: draft.details,
          })
        : await window.lab.createWritingCodexEntry({
            projectId,
            kind: draft.kind,
            name: draft.name.trim(),
            aliases,
            summary: draft.summary,
            details: draft.details,
          });
      apply(next);
      setDraft(null);
      onNotice('设定已保存。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  function askRemove(): void {
    if (!draft?.id) return;
    askConfirm({
      title: '删除设定',
      detail: `删除「${draft.name}」？相关的关系也会一起删掉，不能撤销。`,
      confirmLabel: '删除',
      danger: true,
      onConfirm: () => void remove(),
    });
  }

  async function remove(): Promise<void> {
    if (!draft?.id || busy) return;
    setBusy(true);
    try {
      apply(await window.lab.deleteWritingCodexEntry(draft.id));
      setDraft(null);
      onNotice('设定已删除。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function addRelation(): Promise<void> {
    if (!draft?.id || !relationTarget || busy) return;
    setBusy(true);
    try {
      apply(
        await window.lab.createWritingCodexRelation({
          projectId,
          fromId: draft.id,
          toId: relationTarget,
          kind: relationKind.trim() || '相关',
          description: relationNote,
        }),
      );
      setRelationTarget('');
      setRelationKind('相关');
      setRelationNote('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function removeRelation(id: string): Promise<void> {
    if (busy) return;
    setBusy(true);
    try {
      apply(await window.lab.deleteWritingCodexRelation(id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  const entryById = new Map(entries.map((entry) => [entry.id, entry]));
  const relations = draft?.id
    ? (snapshot?.relations ?? []).filter(
        (relation) => relation.fromId === draft.id || relation.toId === draft.id,
      )
    : [];

  return (
    <section className="writing-codex-panel" aria-label="设定库">
      <header className="writing-panel-head">
        <div>
          <h3>设定</h3>
          <p className="muted">{entries.length} 条 · 只在本作品</p>
        </div>
        <button type="button" className="ghost small" onClick={openNew}>
          ＋ 新建
        </button>
      </header>

      <div className="writing-panel-tools">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜名字、别名、摘要"
          aria-label="搜索设定"
        />
        <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
          <option value="all">全部</option>
          {KINDS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      {error ? <p className="writing-error">{error}</p> : null}
      {loading ? <p className="writing-empty">正在读取设定…</p> : null}

      {draft ? (
        <div className="writing-panel-form">
          <label>
            类型
            <select
              value={draft.kind}
              onChange={(event) =>
                setDraft({ ...draft, kind: event.target.value as WritingCodexKind })
              }
            >
              {KINDS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            名字
            <input
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              maxLength={120}
              placeholder="角色 / 地点 / 概念名"
            />
          </label>
          <label>
            别名
            <input
              value={draft.aliases}
              onChange={(event) => setDraft({ ...draft, aliases: event.target.value })}
              placeholder="用逗号分隔；旧名也可以放这里"
            />
          </label>
          <label>
            一句话
            <textarea
              value={draft.summary}
              onChange={(event) => setDraft({ ...draft, summary: event.target.value })}
              rows={2}
              maxLength={4000}
              placeholder="别写正文，只写设定事实"
            />
          </label>
          <label>
            详细设定
            <textarea
              value={draft.details}
              onChange={(event) => setDraft({ ...draft, details: event.target.value })}
              rows={5}
              maxLength={500000}
              placeholder="外貌、动机、服装、武器、待确认项…"
            />
          </label>
          <div className="writing-panel-actions">
            <button type="button" className="primary small" onClick={() => void save()} disabled={busy}>
              {busy ? '保存中…' : '保存'}
            </button>
            <button type="button" className="ghost small" onClick={() => setDraft(null)} disabled={busy}>
              取消
            </button>
            {draft.id ? (
              <button type="button" className="danger small" onClick={askRemove} disabled={busy}>
                删除
              </button>
            ) : null}
          </div>

          {draft.id ? (
            <div className="writing-codex-relations">
              <h4>关系</h4>
              {relations.length ? (
                <ul>
                  {relations.map((relation) => {
                    const other = entryById.get(
                      relation.fromId === draft.id ? relation.toId : relation.fromId,
                    );
                    return (
                      <li key={relation.id}>
                        <span>
                          {relation.fromId === draft.id ? '→' : '←'}{' '}
                          {other?.name ?? '（已删除）'} · {relation.kind}
                          {relation.description ? ` · ${relation.description}` : ''}
                        </span>
                        <button
                          type="button"
                          className="writing-tree-icon danger"
                          onClick={() => void removeRelation(relation.id)}
                          title="删除这条关系"
                        >
                          ×
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="muted">还没有关系。</p>
              )}
              <div className="writing-codex-relation-add">
                <select
                  value={relationTarget}
                  onChange={(event) => setRelationTarget(event.target.value)}
                  aria-label="关系目标"
                >
                  <option value="">选择条目</option>
                  {entries
                    .filter((entry) => entry.id !== draft.id)
                    .map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))}
                </select>
                <input
                  value={relationKind}
                  onChange={(event) => setRelationKind(event.target.value)}
                  placeholder="关系"
                  maxLength={40}
                  aria-label="关系类型"
                />
                <input
                  value={relationNote}
                  onChange={(event) => setRelationNote(event.target.value)}
                  placeholder="说明（可选）"
                  maxLength={1000}
                  aria-label="关系说明"
                />
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => void addRelation()}
                  disabled={busy || !relationTarget}
                >
                  添加
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {!loading && !filtered.length ? (
        <p className="writing-empty">{query || kind !== 'all' ? '没有匹配的设定。' : '还没有设定。'}</p>
      ) : null}

      <ul className="writing-codex-list">
        {filtered.map((entry) => (
          <li key={entry.id}>
            <button type="button" onClick={() => openEntry(entry)}>
              <span className={`writing-codex-kind ${entry.kind}`}>{KIND_LABEL[entry.kind]}</span>
              <span className="writing-codex-name">{entry.name}</span>
              {entry.aliases.length ? (
                <span className="writing-codex-alias">（{entry.aliases.join('、')}）</span>
              ) : null}
              <small>{entry.summary || '还没有摘要'}</small>
            </button>
          </li>
        ))}
      </ul>

      {confirmDialog}
    </section>
  );
}
