import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Note, NoteMemoryPreview, NoteSnapshot } from '@shared/types';
import { useNotesPrefs, type NotesFilter } from '../store/notesPrefs';

interface Props {
  onNotice: (text: string) => void;
}

type Filter = NotesFilter;

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'visible', label: 'AI 可见' },
  { id: 'hidden', label: '仅自己' },
];

function dateLabel(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function excerpt(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 90 ? `${flat.slice(0, 90)}…` : flat;
}

function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

interface SaveInput {
  id: string | null;
  text: string;
  visible: boolean;
}

export function NotesRoom({ onNotice }: Props) {
  const queryClient = useQueryClient();
  const filter = useNotesPrefs((state) => state.filter);
  const setFilter = useNotesPrefs((state) => state.setFilter);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [visible, setVisible] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [memoryPreview, setMemoryPreview] = useState<NoteMemoryPreview | null>(null);
  const [memoryBusy, setMemoryBusy] = useState(false);

  const notesQuery = useQuery({
    queryKey: ['notes'],
    queryFn: () => window.lab.getNotes(),
  });

  const saveMutation = useMutation({
    mutationFn: (input: SaveInput) =>
      input.id
        ? window.lab.updateNote({ id: input.id, text: input.text, visible: input.visible })
        : window.lab.createNote({ text: input.text, visible: input.visible }),
    onSuccess: (next: NoteSnapshot, input) => {
      // 服务端返回整份 snapshot，直接写入缓存，避免操作后列表闪一下再重拉。
      queryClient.setQueryData(['notes'], next);
      onNotice(
        input.id
          ? input.visible
            ? '随记已更新：AI 可见。'
            : '随记已更新：只存在本机，AI 看不到。'
          : input.visible
            ? '已发布：AI 可以在相关时看到这条随记。'
            : '已保存到本机：AI 看不到这条随记。',
      );
      resetEditor();
    },
    onError: (reason) => setError(errorText(reason)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => window.lab.deleteNote(id),
    onSuccess: (next: NoteSnapshot) => {
      queryClient.setQueryData(['notes'], next);
      onNotice('随记已删除。');
      resetEditor();
    },
    onError: (reason) => setError(errorText(reason)),
  });

  const snapshot = notesQuery.data ?? null;
  const notes = useMemo(() => {
    const list = snapshot?.notes ?? [];
    if (filter === 'visible') return list.filter((note) => note.visible);
    if (filter === 'hidden') return list.filter((note) => !note.visible);
    return list;
  }, [snapshot, filter]);

  const total = snapshot?.notes.length ?? 0;
  const visibleCount = snapshot?.visibleCount ?? 0;
  const busy = saveMutation.isPending || deleteMutation.isPending;
  const loadError = notesQuery.error ? errorText(notesQuery.error) : '';
  const displayError = error || loadError;

  function resetEditor(): void {
    setText('');
    setVisible(true);
    setEditingId(null);
  }

  function startEdit(note: Note): void {
    setEditingId(note.id);
    setText(note.text);
    setVisible(note.visible);
    setError('');
  }

  function save(): void {
    const body = text.trim();
    if (!body) {
      setError('先写点什么再保存。');
      return;
    }
    setError('');
    saveMutation.mutate({ id: editingId, text: body, visible });
  }

  function remove(): void {
    if (!editingId) return;
    if (!window.confirm('删除这条随记？删除后不会留下可检索的副本。')) return;
    setError('');
    deleteMutation.mutate(editingId);
  }

  async function openMemoryPreview(): Promise<void> {
    setMemoryBusy(true);
    setError('');
    try {
      setMemoryPreview(await window.lab.previewNoteMemory());
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setMemoryBusy(false);
    }
  }

  async function runMemoryBackfill(): Promise<void> {
    setMemoryBusy(true);
    setError('');
    try {
      const result = await window.lab.backfillNoteMemory();
      setMemoryPreview(null);
      onNotice(
        result.queued
          ? `已开始整理 ${result.queued} 条随记；稍后到“设置 → 记忆”的收件箱查看。`
          : '没有需要整理的随记。',
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setMemoryBusy(false);
    }
  }

  return (
    <div className="notes-room">
      <section className="notes-list-pane" aria-label="随记列表">
        <div className="notes-list-head">
          <div>
            <h2>我的随记</h2>
            <p className="muted">
              {total ? `共 ${total} 条 · ${visibleCount} 条 AI 可见` : '只存在这台电脑上'}
            </p>
          </div>
          <div className="notes-head-actions">
            <button
              type="button"
              className="ghost small"
              onClick={() => void openMemoryPreview()}
              disabled={memoryBusy}
              title="把以前“被 AI 看见”的随记整理成记忆候选"
            >
              整理旧随记
            </button>
            <button
              type="button"
              className="ghost small"
              onClick={() => void notesQuery.refetch()}
              disabled={notesQuery.isFetching}
            >
              刷新
            </button>
          </div>
        </div>
        {memoryPreview ? (
          <div className="notes-memory-preview">
            <p>
              可整理 <b>{memoryPreview.pending}</b> 条（已整理 {memoryPreview.captured} 条；敏感跳过{' '}
              {memoryPreview.skippedSensitive} 条，仅自己跳过 {memoryPreview.skippedHidden} 条）。
            </p>
            {memoryPreview.sample.length ? (
              <ul>
                {memoryPreview.sample.map((item) => (
                  <li key={item.id}>
                    <span>{item.createdAt.slice(0, 10)}</span>
                    {item.text}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">没有待整理的随记。</p>
            )}
            <p className="muted">
              只会整理“AI 可见”且非敏感的随记；生成的是候选记忆，需要到“设置 →
              记忆”收件箱里确认后才会进入日常注入。
            </p>
            <div className="notes-memory-actions">
              <button
                type="button"
                className="primary small"
                onClick={() => void runMemoryBackfill()}
                disabled={memoryBusy || memoryPreview.pending === 0}
              >
                {memoryBusy ? '整理中…' : `整理这 ${memoryPreview.pending} 条`}
              </button>
              <button
                type="button"
                className="ghost small"
                onClick={() => setMemoryPreview(null)}
                disabled={memoryBusy}
              >
                取消
              </button>
            </div>
          </div>
        ) : null}
        <div className="notes-filter" role="tablist" aria-label="筛选随记">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              className={filter === item.id ? 'active' : ''}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {notesQuery.isPending ? (
          <p className="notes-empty">正在读取…</p>
        ) : notes.length ? (
          <ul className="note-list">
            {notes.map((note) => (
              <li key={note.id}>
                <button
                  type="button"
                  className={`note-card ${editingId === note.id ? 'is-editing' : ''}`}
                  onClick={() => startEdit(note)}
                >
                  <span className="note-card-top">
                    <span className={`note-badge ${note.visible ? 'visible' : 'hidden'}`}>
                      {note.visible ? (note.sensitive ? 'AI 可见 · 敏感' : 'AI 可见') : '仅自己'}
                    </span>
                    <span className="muted">{dateLabel(note.createdAt)}</span>
                  </span>
                  <span className="note-excerpt">{excerpt(note.text)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="notes-empty">
            {total ? '这个筛选下没有随记。' : '还没有随记。右边写一条试试。'}
          </p>
        )}
      </section>

      <section className="notes-editor-pane" aria-label="写随记">
        <div className="notes-editor-head">
          <div>
            <h2>{editingId ? '编辑随记' : '写一条随记'}</h2>
            <p className="muted">写完再决定要不要让它看见；默认「被 AI 看见」。</p>
          </div>
          {editingId ? (
            <button type="button" className="ghost small" onClick={resetEditor}>
              写新的
            </button>
          ) : null}
        </div>
        <textarea
          className="notes-textarea"
          value={text}
          maxLength={4000}
          rows={12}
          placeholder="今天发生的事、没说出口的话、想记下来的念头……"
          onChange={(event) => setText(event.target.value)}
        />
        <div className="notes-char">{text.length} / 4000</div>

        <div className="visibility-picker" role="radiogroup" aria-label="这条随记谁能看见">
          {/* biome-ignore lint/a11y/useSemanticElements: 视觉卡片单选，保留按钮外观与键盘焦点 */}
          <button
            type="button"
            role="radio"
            aria-checked={visible}
            className={visible ? 'active' : ''}
            onClick={() => setVisible(true)}
          >
            <b>被 AI 看见</b>
            <small>相关时会读到，也可能自然提起</small>
          </button>
          {/* biome-ignore lint/a11y/useSemanticElements: 视觉卡片单选，保留按钮外观与键盘焦点 */}
          <button
            type="button"
            role="radio"
            aria-checked={!visible}
            className={!visible ? 'active' : ''}
            onClick={() => setVisible(false)}
          >
            <b>不被 AI 看见</b>
            <small>只存在本机，不进提示词/检索/记忆</small>
          </button>
        </div>

        <div className="notes-actions">
          <button type="button" className="primary" onClick={save} disabled={busy}>
            {busy ? '保存中…' : editingId ? '保存修改' : visible ? '发布' : '保存到本机'}
          </button>
          {editingId ? (
            <>
              <button type="button" className="ghost" onClick={resetEditor}>
                取消
              </button>
              <button type="button" className="ghost danger" onClick={remove} disabled={busy}>
                删除
              </button>
            </>
          ) : null}
        </div>
        {displayError ? <p className="notes-error">{displayError}</p> : null}
        <p className="hint">
          被看见的随记只在这个话题相关时被自然提起，不会逐条复述；改成“不被 AI 看见”后，从下一轮起就完全不可读，随时可以再改回来。
        </p>
      </section>
    </div>
  );
}
