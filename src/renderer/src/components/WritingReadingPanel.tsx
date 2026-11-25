import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { WritingReading, WritingReadingStatus } from '@shared/types';
import { useWritingConfirm } from './WritingDialogs';

interface Props {
  projectId: string;
  onNotice: (text: string) => void;
}

const STATUS_LABELS: Record<WritingReadingStatus, string> = {
  reading: '在读',
  done: '读完',
  paused: '暂停',
};

function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function WritingReadingPanel({ projectId, onNotice }: Props) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['writing-readings', projectId],
    queryFn: () => window.lab.getWritingReadings(projectId),
    staleTime: 0,
  });
  const [readings, setReadings] = useState<WritingReading[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [status, setStatus] = useState<WritingReadingStatus>('reading');
  const [excerpt, setExcerpt] = useState('');
  const [why, setWhy] = useState('');
  const [reflection, setReflection] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { confirm: askConfirm, dialog: confirmDialog } = useWritingConfirm();

  useEffect(() => {
    if (query.data) setReadings(query.data.readings);
  }, [query.data]);

  useEffect(() => {
    if (creating) return;
    const selected = readings.find((item) => item.id === selectedId) ?? readings[0];
    if (!selected) {
      setSelectedId(null);
      return;
    }
    setSelectedId(selected.id);
    setTitle(selected.title);
    setAuthor(selected.author);
    setStatus(selected.status);
    setExcerpt(selected.excerpt);
    setWhy(selected.why);
    setReflection(selected.reflection);
  }, [readings, selectedId, creating]);

  function startCreate(): void {
    setCreating(true);
    setSelectedId(null);
    setTitle('');
    setAuthor('');
    setStatus('reading');
    setExcerpt('');
    setWhy('');
    setReflection('');
    setError('');
  }

  async function save(): Promise<void> {
    if (!title.trim()) {
      setError('书名不能是空的。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const snapshot = creating
        ? await window.lab.createWritingReading({
            projectId,
            title: title.trim(),
            author,
            status,
            excerpt,
            why,
            reflection,
          })
        : await window.lab.updateWritingReading({
            id: selectedId ?? '',
            title: title.trim(),
            author,
            status,
            excerpt,
            why,
            reflection,
          });
      setReadings(snapshot.readings);
      setCreating(false);
      setSelectedId(snapshot.readings[0]?.id ?? null);
      await queryClient.invalidateQueries({ queryKey: ['writing-readings', projectId] });
      onNotice('阅读记录已保存。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  function askRemove(): void {
    if (!selectedId) return;
    askConfirm({
      title: '删除阅读记录',
      detail: `删除《${title || '未命名'}》这条阅读记录？不能撤销。`,
      confirmLabel: '删除',
      danger: true,
      onConfirm: () => void remove(),
    });
  }

  async function remove(): Promise<void> {
    if (!selectedId) return;
    setBusy(true);
    setError('');
    try {
      const snapshot = await window.lab.deleteWritingReading(selectedId);
      setReadings(snapshot.readings);
      setSelectedId(null);
      setCreating(false);
      await queryClient.invalidateQueries({ queryKey: ['writing-readings', projectId] });
      onNotice('阅读记录已删除。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="writing-reading-panel">
      <div className="writing-panel-head">
        <div>
          <h3>阅读输入</h3>
          <p className="muted">{readings.length} 条 · 只在本作品</p>
        </div>
        <button type="button" className="ghost small" onClick={startCreate}>
          ＋ 新建
        </button>
      </div>

      <ul className="writing-reading-list">
        {readings.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className={item.id === selectedId && !creating ? 'active' : ''}
              onClick={() => {
                setCreating(false);
                setSelectedId(item.id);
                setError('');
              }}
            >
              <span>{item.title}</span>
              <small>
                {STATUS_LABELS[item.status]}
                {item.author ? ` · ${item.author}` : ''}
              </small>
            </button>
          </li>
        ))}
        {!readings.length ? <li className="muted">还没有阅读记录。</li> : null}
      </ul>

      {creating || selectedId ? (
        <div className="writing-panel-form writing-reading-form">
          <label>
            书名
            <input value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label>
            作者
            <input value={author} onChange={(event) => setAuthor(event.target.value)} />
          </label>
          <label>
            状态
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as WritingReadingStatus)}
            >
              <option value="reading">在读</option>
              <option value="done">读完</option>
              <option value="paused">暂停</option>
            </select>
          </label>
          <label>
            摘抄
            <textarea
              value={excerpt}
              onChange={(event) => setExcerpt(event.target.value)}
              rows={4}
              placeholder="摘一段原文，或记下页码/位置。"
            />
          </label>
          <label>
            为什么抄
            <textarea
              value={why}
              onChange={(event) => setWhy(event.target.value)}
              rows={3}
              placeholder="它为什么值得留下来？"
            />
          </label>
          <label>
            读完感受
            <textarea
              value={reflection}
              onChange={(event) => setReflection(event.target.value)}
              rows={3}
              placeholder="读完后回头补也可以。"
            />
          </label>
          {error ? <p className="writing-error">{error}</p> : null}
          <div className="writing-panel-actions">
            <button type="button" className="primary" onClick={() => void save()} disabled={busy}>
              {busy ? '保存中…' : '保存'}
            </button>
            {!creating && selectedId ? (
              <button type="button" className="danger" onClick={askRemove} disabled={busy}>
                删除
              </button>
            ) : null}
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setCreating(false);
                setError('');
                if (!readings.length) setSelectedId(null);
              }}
            >
              取消
            </button>
          </div>
        </div>
      ) : null}

      {confirmDialog}
    </section>
  );
}
