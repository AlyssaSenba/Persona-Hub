import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { WritingNote } from '@shared/types';
import { useWritingConfirm } from './WritingDialogs';

interface Props {
  projectId: string;
  onNotice: (text: string) => void;
}

function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function noteDate(value: string): string {
  const [, month, day] = value.slice(0, 10).split('-');
  return month && day ? `${Number(month)}月${Number(day)}日` : value.slice(0, 10);
}

/** 作品内随记：只属于当前作品，不和全局“随记”房间混。 */
export function WritingNotesPanel({ projectId, onNotice }: Props) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['writing-notes', projectId],
    queryFn: () => window.lab.getWritingNotes(projectId),
    staleTime: 0,
  });
  const [notes, setNotes] = useState<WritingNote[]>([]);
  const [text, setText] = useState('');
  const [tags, setTags] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editTags, setEditTags] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { confirm: askConfirm, dialog: confirmDialog } = useWritingConfirm();

  useEffect(() => {
    if (query.data) setNotes(query.data.notes);
  }, [query.data]);

  async function reload(next: { notes: WritingNote[] }): Promise<void> {
    queryClient.setQueryData(['writing-notes', projectId], next);
    setNotes(next.notes);
  }

  async function add(): Promise<void> {
    const body = text.trim();
    if (!body) {
      setError('先写点什么再记。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const snapshot = await window.lab.createWritingNote({
        projectId,
        text: body,
        tags: tags.trim() || undefined,
      });
      await reload(snapshot);
      setText('');
      setTags('');
      onNotice('记下了。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  function startEdit(note: WritingNote): void {
    setEditingId(note.id);
    setEditText(note.text);
    setEditTags(note.tags);
    setError('');
  }

  async function saveEdit(id: string): Promise<void> {
    const body = editText.trim();
    if (!body) {
      setError('随记不能是空的。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const snapshot = await window.lab.updateWritingNote({
        id,
        text: body,
        tags: editTags.trim(),
      });
      await reload(snapshot);
      setEditingId(null);
      onNotice('随记已更新。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  function askRemove(note: WritingNote): void {
    askConfirm({
      title: '删除这条随记',
      detail: `删除「${note.text.slice(0, 24)}${note.text.length > 24 ? '…' : ''}」？不能撤销。`,
      confirmLabel: '删除',
      danger: true,
      onConfirm: () => void remove(note.id),
    });
  }

  async function remove(id: string): Promise<void> {
    setBusy(true);
    setError('');
    try {
      const snapshot = await window.lab.deleteWritingNote(id);
      await reload(snapshot);
      onNotice('随记已删除。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="writing-notes-panel">
      <div className="writing-panel-head">
        <div>
          <h3>作品随记</h3>
          <p className="muted">{notes.length} 条 · 只在本作品，不写正文</p>
        </div>
      </div>

      <div className="writing-note-form">
        <textarea
          value={text}
          rows={3}
          maxLength={4000}
          placeholder="灵感、待写的句子、人物语气、这一章要注意什么…"
          onChange={(event) => setText(event.target.value)}
        />
        <div className="writing-note-form-foot">
          <input
            type="text"
            value={tags}
            maxLength={40}
            placeholder="标签（可选，逗号分隔）"
            onChange={(event) => setTags(event.target.value)}
          />
          <button type="button" className="primary small" disabled={busy} onClick={() => void add()}>
            记一条
          </button>
        </div>
      </div>
      {error ? <div className="inline-error">{error}</div> : null}

      <ul className="writing-note-list">
        {notes.map((note) => (
          <li key={note.id} className="writing-note">
            {editingId === note.id ? (
              <div className="writing-note-edit">
                <textarea
                  value={editText}
                  rows={3}
                  maxLength={4000}
                  onChange={(event) => setEditText(event.target.value)}
                />
                <div className="writing-note-form-foot">
                  <input
                    type="text"
                    value={editTags}
                    maxLength={40}
                    placeholder="标签（可选）"
                    onChange={(event) => setEditTags(event.target.value)}
                  />
                  <button
                    type="button"
                    className="primary small"
                    disabled={busy}
                    onClick={() => void saveEdit(note.id)}
                  >
                    保存
                  </button>
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() => setEditingId(null)}
                  >
                    取消
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="writing-note-text">{note.text}</p>
                <div className="writing-note-foot">
                  <small>
                    {note.tags ? `${note.tags} · ` : ''}
                    {noteDate(note.updatedAt)}
                  </small>
                  <span className="writing-note-actions">
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => startEdit(note)}
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => askRemove(note)}
                    >
                      删除
                    </button>
                  </span>
                </div>
              </>
            )}
          </li>
        ))}
        {!notes.length ? <li className="muted">这本还没有随记。</li> : null}
      </ul>
      {confirmDialog}
    </section>
  );
}
