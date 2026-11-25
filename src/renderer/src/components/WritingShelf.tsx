import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  WritingKind,
  WritingProject,
  WritingProjectDetail,
  WritingSnapshot,
} from '@shared/types';
import { WRITING_KIND_LABELS, WRITING_STATUS_LABELS } from '@shared/writing';
import { useWritingConfirm } from './WritingDialogs';

interface Props {
  projects: WritingProject[];
  loading: boolean;
  error: string;
  onOpen: (id: string) => void;
  onCreated: (detail: WritingProjectDetail) => void;
  onNotice: (text: string) => void;
}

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

function progress(project: WritingProject): number {
  if (!project.targetWords) return 0;
  return Math.min(100, Math.round((project.wordCount / project.targetWords) * 100));
}

export function WritingShelf({
  projects,
  loading,
  error,
  onOpen,
  onCreated,
  onNotice,
}: Props) {
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<WritingKind>('novel');
  const [targetWords, setTargetWords] = useState('80000');
  const [formError, setFormError] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [intro, setIntro] = useState(() => {
    try {
      return localStorage.getItem('persona-writing-intro') !== '1';
    } catch {
      return true;
    }
  });

  const createMutation = useMutation({
    mutationFn: () =>
      window.lab.createWritingProject({
        title: title.trim(),
        kind,
        targetWords: Number(targetWords) || 0,
      }),
    onSuccess: (detail) => {
      queryClient.invalidateQueries({ queryKey: ['writing-projects'] });
      setCreating(false);
      setTitle('');
      setFormError('');
      onCreated(detail);
      onNotice(`已新建《${detail.project.title}》。`);
    },
    onError: (reason) => {
      setFormError(reason instanceof Error ? reason.message : String(reason));
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (project: WritingProject) =>
      window.lab.archiveWritingProject({ id: project.id, archived: !project.archivedAt }),
    onSuccess: (snapshot: WritingSnapshot, project) => {
      queryClient.setQueryData(['writing-projects'], snapshot);
      onNotice(
        project.archivedAt
          ? `已把《${project.title}》移出归档。`
          : `已归档《${project.title}》，数据还在。`,
      );
    },
    onError: (reason) => onNotice(reason instanceof Error ? reason.message : String(reason)),
  });

  const deleteMutation = useMutation({
    mutationFn: (project: WritingProject) => window.lab.deleteWritingProject(project.id),
    onSuccess: (snapshot: WritingSnapshot, project) => {
      queryClient.setQueryData(['writing-projects'], snapshot);
      onNotice(`已删除《${project.title}》。`);
    },
    onError: (reason) => onNotice(reason instanceof Error ? reason.message : String(reason)),
  });

  const { confirm: askConfirm, dialog: confirmDialog } = useWritingConfirm();

  function askDelete(project: WritingProject): void {
    askConfirm({
      title: `删除《${project.title}》`,
      detail: '正文、章节、节拍、设定和阅读都会一起删掉，不能撤销。只收起不进删除的请用「归档」。',
      confirmLabel: '删除作品',
      danger: true,
      onConfirm: () => deleteMutation.mutate(project),
    });
  }

  const active = projects.filter((project) => !project.archivedAt);
  const archived = projects.filter((project) => project.archivedAt);
  const busy =
    createMutation.isPending || archiveMutation.isPending || deleteMutation.isPending;

  function submit(): void {
    if (!title.trim()) {
      setFormError('先给作品起个名字。');
      return;
    }
    createMutation.mutate();
  }

  return (
    <div className="writing-shelf">
      <div className="writing-shelf-head">
        <div>
          <h2>书架</h2>
          <p className="muted">
            {active.length ? `${active.length} 本在写` : '还没有作品'} · 一次只打开一本
          </p>
        </div>
        <button type="button" className="primary" onClick={() => setCreating((value) => !value)}>
          {creating ? '收起' : '＋ 新建作品'}
        </button>
      </div>

      {intro ? (
        <div className="writing-intro">
          <p>
            <strong>第一次用？</strong> 书架选一本 → 左边章节树 → 中间直接写。不懂的词点右上角
            “? 写作词典”，里面用大白话解释 Scrivener/Codex/节拍这些说法。
          </p>
          <button
            type="button"
            className="ghost small"
            onClick={() => {
              setIntro(false);
              try {
                localStorage.setItem('persona-writing-intro', '1');
              } catch {
                // 本地存储被禁用时，只隐藏本次。
              }
            }}
          >
            知道了
          </button>
        </div>
      ) : null}

      {creating ? (
        <section className="writing-create-card" aria-label="新建作品">
          <div className="writing-create-row">
            <label>
              作品名
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="比如：长夜之后"
                maxLength={120}
              />
            </label>
            <label>
              类型
              <select value={kind} onChange={(event) => setKind(event.target.value as WritingKind)}>
                <option value="novel">小说</option>
                <option value="short">短篇</option>
                <option value="essay">散文</option>
              </select>
            </label>
            <label>
              目标字数
              <input
                value={targetWords}
                onChange={(event) => setTargetWords(event.target.value)}
                inputMode="numeric"
                placeholder="80000"
              />
            </label>
          </div>
          <div className="writing-create-actions">
            <button type="button" className="primary" onClick={submit} disabled={busy}>
              {busy ? '新建中…' : '开始写'}
            </button>
            <button type="button" className="ghost" onClick={() => setCreating(false)}>
              取消
            </button>
          </div>
          {formError ? <p className="writing-error">{formError}</p> : null}
          <p className="hint">会先建好第一章和第一个场景，直接落笔；卷和后续章节可以随时加。</p>
        </section>
      ) : null}

      {loading ? <p className="writing-empty">正在打开书架…</p> : null}
      {error ? <p className="writing-error">{error}</p> : null}
      {!loading && !active.length ? (
        <section className="writing-empty-card">
          <h3>书架还是空的</h3>
          <p>新建一本小说，先写第一段。多本作品会各自独立，不会混在一起。</p>
          <button type="button" className="primary" onClick={() => setCreating(true)}>
            ＋ 新建第一本
          </button>
        </section>
      ) : null}

      <div className="writing-project-grid">
        {active.map((project) => (
          <article key={project.id} className="writing-project-card">
            <button type="button" className="writing-project-open" onClick={() => onOpen(project.id)}>
              <span className="writing-project-color" style={{ background: project.color || undefined }} />
              <span className="writing-project-main">
                <strong>{project.title}</strong>
                <span className="muted">
                  {WRITING_KIND_LABELS[project.kind]} · {WRITING_STATUS_LABELS[project.status]}
                </span>
                <span className="muted">
                  {project.wordCount.toLocaleString('zh-CN')} 字
                  {project.targetWords ? ` / ${project.targetWords.toLocaleString('zh-CN')}` : ''}
                  {' · '}
                  {dateLabel(project.updatedAt)}
                </span>
                {project.targetWords ? (
                  <span className="writing-progress">
                    <span style={{ width: `${progress(project)}%` }} />
                  </span>
                ) : null}
              </span>
              <span className="writing-project-scenes">{project.sceneCount} 场</span>
            </button>
            <div className="writing-project-actions">
              <button
                type="button"
                className="ghost small writing-project-archive"
                title="归档：从书架收起，不删除；之后可在下方「归档」区移回"
                onClick={() => {
                  askConfirm({
                    title: `归档《${project.title}》`,
                    detail: '归档只从书架收起，数据还在，之后可以在「归档」区移回。',
                    confirmLabel: '归档',
                    onConfirm: () => archiveMutation.mutate(project),
                  });
                }}
                disabled={busy}
              >
                归档
              </button>
              <button
                type="button"
                className="danger small writing-project-archive"
                title="删除：正文、章节、设定都会一起删掉，不能恢复"
                onClick={() => askDelete(project)}
                disabled={busy}
              >
                删除
              </button>
            </div>
          </article>
        ))}
      </div>

      {archived.length ? (
        <section className="writing-archived">
          <button type="button" className="ghost small" onClick={() => setShowArchived((value) => !value)}>
            {showArchived ? '收起归档' : `归档（${archived.length}）`}
          </button>
          {showArchived ? (
            <ul>
              {archived.map((project) => (
                <li key={project.id}>
                  <span>{project.title}</span>
                  <span className="muted">
                    {project.wordCount.toLocaleString('zh-CN')} 字
                  </span>
                  <button type="button" className="ghost small" onClick={() => onOpen(project.id)}>
                    打开
                  </button>
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() => archiveMutation.mutate(project)}
                  >
                    移出归档
                  </button>
                  <button
                    type="button"
                    className="danger small"
                    onClick={() => askDelete(project)}
                    disabled={busy}
                  >
                    删除
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {confirmDialog}
    </div>
  );
}
