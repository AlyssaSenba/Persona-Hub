import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  WritingPlotEvent,
  WritingPlotSnapshot,
  WritingPlotline,
  WritingPlotlineKind,
  WritingPlotlineStatus,
} from '@shared/types';
import { useWritingConfirm } from './WritingDialogs';

const LINE_KIND: Array<{ value: WritingPlotlineKind; label: string }> = [
  { value: 'main', label: '主线' },
  { value: 'sub', label: '支线' },
];

const LINE_STATUS: Array<{ value: WritingPlotlineStatus; label: string }> = [
  { value: 'planned', label: '规划中' },
  { value: 'active', label: '进行中' },
  { value: 'done', label: '已完成' },
  { value: 'paused', label: '搁置' },
];

const EVENT_STATUS: Array<{ value: WritingPlotEvent['status']; label: string }> = [
  { value: 'planned', label: '计划' },
  { value: 'active', label: '进行中' },
  { value: 'done', label: '完成' },
  { value: 'dropped', label: '放弃' },
];

interface Props {
  projectId: string;
  activeSceneId: string | null;
  onSelectScene: (id: string) => void;
  onNotice: (text: string) => void;
}

export function WritingPlotPanel({ projectId, activeSceneId, onSelectScene, onNotice }: Props) {
  const [snapshot, setSnapshot] = useState<WritingPlotSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<WritingPlotlineKind>('main');
  const [summary, setSummary] = useState('');
  const [eventTitle, setEventTitle] = useState('');
  const [eventSummary, setEventSummary] = useState('');
  const [eventStatus, setEventStatus] = useState<WritingPlotEvent['status']>('planned');
  const [lineTitle, setLineTitle] = useState('');
  const [lineSummary, setLineSummary] = useState('');
  const summaryRef = useRef<HTMLTextAreaElement>(null);
  const { confirm: askConfirm, dialog: confirmDialog } = useWritingConfirm();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setSelectedId(null);
    window.lab
      .getWritingPlot(projectId)
      .then((value) => {
        if (!cancelled) {
          setSnapshot(value);
          setSelectedId(value.plotlines[0]?.id ?? null);
        }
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

  const lines = snapshot?.plotlines ?? [];
  const selected = lines.find((line) => line.id === selectedId) ?? null;
  const events = useMemo(
    () => (snapshot?.events ?? []).filter((event) => event.plotlineId === selectedId),
    [snapshot, selectedId],
  );

  useEffect(() => {
    setLineTitle(selected?.title ?? '');
    setLineSummary(selected?.summary ?? '');
  }, [selected?.id, selected?.title, selected?.summary]);

  useEffect(() => {
    const element = summaryRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(180, Math.max(42, element.scrollHeight))}px`;
  }, [lineSummary, selectedId]);

  function apply(next: WritingPlotSnapshot): void {
    setSnapshot(next);
  }

  async function createLine(): Promise<void> {
    if (!title.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const next = await window.lab.createWritingPlotline({
        projectId,
        title: title.trim(),
        kind,
        summary,
      });
      apply(next);
      setSelectedId(next.plotlines.at(-1)?.id ?? null);
      setTitle('');
      setSummary('');
      setCreating(false);
      onNotice('情节线已新建。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function saveLine(patch: {
    title?: string;
    kind?: WritingPlotlineKind;
    status?: WritingPlotlineStatus;
    summary?: string;
  }): Promise<void> {
    if (!selected || busy) return;
    setBusy(true);
    try {
      apply(await window.lab.updateWritingPlotline({ id: selected.id, ...patch }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  function askRemoveLine(): void {
    if (!selected || busy) return;
    askConfirm({
      title: '删除情节线',
      detail: `删除「${selected.title}」？下面挂的事件会一起删掉，不能撤销。`,
      confirmLabel: '删除',
      danger: true,
      onConfirm: () => void removeLine(),
    });
  }

  async function removeLine(): Promise<void> {
    if (!selected || busy) return;
    setBusy(true);
    try {
      const next = await window.lab.deleteWritingPlotline(selected.id);
      apply(next);
      setSelectedId(next.plotlines[0]?.id ?? null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function addEvent(): Promise<void> {
    if (!selected || !eventTitle.trim() || busy) return;
    setBusy(true);
    try {
      apply(
        await window.lab.createWritingPlotEvent({
          projectId,
          plotlineId: selected.id,
          sceneId: activeSceneId,
          title: eventTitle.trim(),
          summary: eventSummary,
          status: eventStatus,
        }),
      );
      setEventTitle('');
      setEventSummary('');
      onNotice('情节事件已添加。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function removeEvent(event: WritingPlotEvent): Promise<void> {
    if (busy) return;
    setBusy(true);
    try {
      apply(await window.lab.deleteWritingPlotEvent(event.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="writing-plot-panel" aria-label="情节线">
      <header className="writing-panel-head">
        <div>
          <h3>情节</h3>
          <p className="muted">{lines.length} 条线 · 只在本作品</p>
        </div>
        <button type="button" className="ghost small" onClick={() => setCreating((value) => !value)}>
          ＋ 情节线
        </button>
      </header>

      {error ? <p className="writing-error">{error}</p> : null}
      {loading ? <p className="writing-empty">正在读取情节…</p> : null}

      {creating ? (
        <div className="writing-panel-form">
          <label>
            标题
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} />
          </label>
          <label>
            类型
            <select value={kind} onChange={(event) => setKind(event.target.value as WritingPlotlineKind)}>
              {LINE_KIND.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            简介
            <textarea value={summary} onChange={(event) => setSummary(event.target.value)} rows={2} />
          </label>
          <div className="writing-panel-actions">
            <button type="button" className="primary small" onClick={() => void createLine()} disabled={busy}>
              新建
            </button>
            <button type="button" className="ghost small" onClick={() => setCreating(false)}>
              取消
            </button>
          </div>
        </div>
      ) : null}

      <ul className="writing-plot-lines">
        {lines.map((line) => (
          <li key={line.id}>
            <button
              type="button"
              className={line.id === selectedId ? 'active' : ''}
              onClick={() => setSelectedId(line.id)}
            >
              <span className={`writing-plot-dot ${line.kind === 'main' ? 'is-main' : 'is-sub'}`} />
              <span>{line.title}</span>
              <small>{LINE_STATUS.find((item) => item.value === line.status)?.label}</small>
            </button>
          </li>
        ))}
      </ul>

      {selected ? (
        <div className="writing-plot-editor">
          <label>
            标题
            <input
              value={lineTitle}
              onChange={(event) => setLineTitle(event.target.value)}
              maxLength={120}
            />
          </label>
          <div className="writing-panel-row">
            <label>
              类型
              <select
                value={selected.kind}
                onChange={(event) => void saveLine({ kind: event.target.value as WritingPlotlineKind })}
              >
                {LINE_KIND.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              状态
              <select
                value={selected.status}
                onChange={(event) =>
                  void saveLine({ status: event.target.value as WritingPlotlineStatus })
                }
              >
                {LINE_STATUS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            简介
            <textarea
              ref={summaryRef}
              value={lineSummary}
              onChange={(event) => setLineSummary(event.target.value)}
              rows={2}
            />
          </label>
          <div className="writing-panel-actions">
            <button
              type="button"
              className="primary small"
              onClick={() => void saveLine({ title: lineTitle, summary: lineSummary })}
              disabled={busy || !lineTitle.trim()}
            >
              保存这条线
            </button>
            <span className="muted">{events.length} 个事件</span>
            <button type="button" className="danger small" onClick={askRemoveLine} disabled={busy}>
              删除这条线
            </button>
          </div>

          <ul className="writing-plot-events">
            {events.map((event) => (
              <li key={event.id} className={event.status}>
                <div>
                  <strong>{event.title}</strong>
                  <small>{EVENT_STATUS.find((item) => item.value === event.status)?.label}</small>
                  {event.summary ? <p>{event.summary}</p> : null}
                </div>
                <div className="writing-plot-event-actions">
                  {event.sceneId ? (
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => onSelectScene(event.sceneId as string)}
                    >
                      跳到场景
                    </button>
                  ) : (
                    <span className="muted">未挂场景</span>
                  )}
                  <button
                    type="button"
                    className="writing-tree-icon danger"
                    onClick={() => void removeEvent(event)}
                    title="删除事件"
                  >
                    ×
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="writing-plot-event-add">
            <input
              value={eventTitle}
              onChange={(event) => setEventTitle(event.target.value)}
              placeholder="事件标题"
              maxLength={120}
            />
            <textarea
              value={eventSummary}
              onChange={(event) => setEventSummary(event.target.value)}
              rows={2}
              placeholder="发生了什么（可选）"
            />
            <div className="writing-panel-row">
              <select
                value={eventStatus}
                onChange={(event) => setEventStatus(event.target.value as WritingPlotEvent['status'])}
              >
                {EVENT_STATUS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="primary small"
                onClick={() => void addEvent()}
                disabled={busy || !eventTitle.trim()}
              >
                挂到当前场景
              </button>
            </div>
            <p className="hint">{activeSceneId ? '会关联当前打开的场景。' : '先打开一个场景，再添加事件。'}</p>
          </div>
        </div>
      ) : (
        !loading && <p className="writing-empty">还没有情节线。</p>
      )}

      {confirmDialog}
    </section>
  );
}
