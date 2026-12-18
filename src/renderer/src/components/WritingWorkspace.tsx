import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  WritingChapterUpdateInput,
  WritingExportFormat,
  WritingExportResult,
  WritingExportScope,
  WritingProjectDetail,
  WritingFontRange,
  WritingPlanningState,
  WritingScene,
  WritingSceneUpdateInput,
} from '@shared/types';
import {
  countWritingWords,
  WRITING_KIND_LABELS,
  WRITING_PLANNING_LABELS,
  WRITING_STATUS_LABELS,
} from '@shared/writing';
import { searchWritingDetail, type WritingSearchHit } from '@shared/writingSearch';
import { WritingEditor, type WritingEditorHandle } from './WritingEditor';
import {
  WritingExportDialog,
  WritingProjectSettingsDialog,
  WritingTextDialog,
  useWritingConfirm,
  type WritingProjectSettingsValues,
} from './WritingDialogs';
import { WritingCodexPanel } from './WritingCodexPanel';
import { WritingGlossary } from './WritingGlossaryPanel';
import { WritingOutlinePanel } from './WritingOutlinePanel';
import { WritingPlotPanel } from './WritingPlotPanel';
import { WritingReadingPanel } from './WritingReadingPanel';
import { WritingNotesPanel } from './WritingNotesPanel';
import { WritingReviewPanel } from './WritingReviewPanel';
import { WritingTree } from './WritingTree';
import { clearWritingDockContext, setWritingDockContext } from '../store/writingDock';

type InspectorTab = 'project' | 'codex' | 'plot' | 'outline' | 'input' | 'notes';
type SaveState = 'saved' | 'dirty' | 'saving' | 'error';
type TreeEntity = 'part' | 'chapter' | 'scene';

/** 写作工作区里用正式对话框收集输入/确认的场景（替代 window.prompt/confirm）。 */
type WritingDialog =
  | { kind: 'create-part' }
  | { kind: 'create-chapter'; partId: string | null }
  | { kind: 'create-scene'; chapterId: string }
  | { kind: 'rename'; entity: TreeEntity; id: string; current: string }
  | { kind: 'project-settings' }
  | { kind: 'daily-goal' }
  | { kind: 'export' };

const TREE_ENTITY_LABELS: Record<TreeEntity, string> = {
  part: '卷',
  chapter: '章',
  scene: '场景',
};

interface Props {
  projectId: string;
  onBack: () => void;
  onNotice: (text: string) => void;
}

function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function WritingWorkspace({ projectId, onBack, onNotice }: Props) {
  const queryClient = useQueryClient();
  const detailQuery = useQuery({
    queryKey: ['writing-project', projectId],
    queryFn: () => window.lab.getWritingProject(projectId),
    // 详情不在内存里留快照：离开工作区再打开时，若先命中缓存，
    // 页面会拿旧正文（新建后刚打开时甚至是空的）；而 activeSceneId
    // 还在时不会重填编辑器，表现就是“切作品回来正文没了”。
    staleTime: 0,
    gcTime: 0,
  });
  const statsQuery = useQuery({
    queryKey: ['writing-stats', projectId],
    queryFn: () => window.lab.getWritingStats(projectId),
    staleTime: 0,
  });
  const [detail, setDetail] = useState<WritingProjectDetail | null>(null);
  const [activeSceneId, setActiveSceneId] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [fontRanges, setFontRanges] = useState<WritingFontRange[]>([]);
  const [sceneTitle, setSceneTitle] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [planningState, setPlanningState] = useState<WritingPlanningState>('flexible');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [focus, setFocus] = useState(false);
  const [inspector, setInspector] = useState<InspectorTab>('project');
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [dialog, setDialog] = useState<WritingDialog | null>(null);
  const { confirm: askConfirm, dialog: confirmDialog } = useWritingConfirm();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!focus) return;
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') setFocus(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focus]);

  useEffect(() => {
    if (!searchOpen) return;
    const frame = window.requestAnimationFrame(() => searchInputRef.current?.focus());
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setSearchOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [searchOpen]);

  useEffect(() => {
    if (!reviewOpen) return;
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') setReviewOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reviewOpen]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setSearchOpen(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const [beatText, setBeatText] = useState('');
  const saveTimer = useRef<number | null>(null);
  const editorRef = useRef<WritingEditorHandle>(null);
  const pending = useRef<{ id: string; contentMd: string; fontRanges?: WritingFontRange[] } | null>(
    null,
  );

  useEffect(() => {
    if (!detailQuery.data) return;
    setDetail(detailQuery.data);
  }, [detailQuery.data]);

  useEffect(() => {
    if (!detail) return;
    const exists = activeSceneId && detail.scenes.some((scene) => scene.id === activeSceneId);
    if (!exists) {
      const first = detail.scenes[0];
      setActiveSceneId(first?.id ?? null);
      setContent(first?.contentMd ?? '');
      setFontRanges(first?.fontRanges ?? []);
      setSceneTitle(first?.title ?? '');
      setSynopsis(first?.synopsis ?? '');
      setPlanningState(first?.planningState ?? 'flexible');
      setSaveState('saved');
    }
  }, [detail, activeSceneId]);

  const activeScene = detail?.scenes.find((scene) => scene.id === activeSceneId) ?? null;

  useEffect(() => {
    setWritingDockContext(projectId,activeSceneId,saveState==='saved'?activeScene?.updatedAt:undefined);
  }, [projectId,activeSceneId,saveState,activeScene?.updatedAt]);
  useEffect(()=>()=>clearWritingDockContext(),[]);
  const activeChapter =
    detail?.chapters.find((chapter) => chapter.id === activeScene?.chapterId) ?? null;
  const beats = detail?.beats.filter((beat) => beat.sceneId === activeSceneId) ?? [];
  const sceneWords = countWritingWords(content);
  const projectWords =
    (detail?.project.wordCount ?? 0) - (activeScene?.wordCount ?? 0) + sceneWords;
  const searchHits = useMemo(
    () => (detail ? searchWritingDetail(detail, searchQuery) : []),
    [detail, searchQuery],
  );

  function openSearchHit(hit: WritingSearchHit): void {
    const scene = detail?.scenes.find((item) => item.id === hit.sceneId);
    if (!scene) return;
    selectScene(scene);
    setSearchOpen(false);
    window.setTimeout(() => {
      if (hit.where === 'body') editorRef.current?.revealText(searchQuery);
    }, 90);
  }

  function renderSearchSnippet(hit: WritingSearchHit): ReactNode {
    const query = searchQuery.trim();
    const index = hit.snippet.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
    if (index < 0) return hit.snippet;
    return (
      <>
        {hit.snippet.slice(0, index)}
        <mark>{hit.snippet.slice(index, index + query.length)}</mark>
        {hit.snippet.slice(index + query.length)}
      </>
    );
  }

  async function flushSave(): Promise<void> {
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const item = pending.current;
    if (!item) return;
    pending.current = null;
    setSaveState('saving');
    try {
      const saved = await window.lab.saveWritingScene(item);
      setDetail((current) => {
        if (!current) return current;
        const scenes = current.scenes.map((scene) => (scene.id === saved.id ? saved : scene));
        return {
          ...current,
          project: {
            ...current.project,
            wordCount: scenes.reduce((sum, scene) => sum + scene.wordCount, 0),
          },
          scenes,
        };
      });
      if (!pending.current) setSaveState('saved');
      void queryClient.invalidateQueries({ queryKey: ['writing-stats', projectId] });
    } catch (reason) {
      pending.current = item;
      setSaveState('error');
      setError(errorText(reason));
    }
  }

  useEffect(() => {
    return () => {
      void flushSave();
    };
    // 只在离开工作区/换作品时兜底一次。
  }, [projectId]);

  function changeContent(value: string, ranges: WritingFontRange[]): void {
    setContent(value);
    setFontRanges(ranges);
    if (!activeSceneId) return;
    setSaveState('dirty');
    pending.current = { id: activeSceneId, contentMd: value, fontRanges: ranges };
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      void flushSave();
    }, 900);
  }

  function selectScene(scene: WritingScene): void {
    if (scene.id === activeSceneId) return;
    void flushSave();
    setActiveSceneId(scene.id);
    setContent(scene.contentMd);
    setFontRanges(scene.fontRanges);
    setSceneTitle(scene.title);
    setSynopsis(scene.synopsis);
    setPlanningState(scene.planningState);
    setSaveState('saved');
    setError('');
  }

  async function updateMeta(patch: {
    title?: string;
    synopsis?: string;
    planningState?: WritingPlanningState;
  }): Promise<void> {
    if (!activeSceneId) return;
    setBusy('meta');
    setError('');
    try {
      const next = await window.lab.updateWritingScene({ id: activeSceneId, ...patch });
      setDetail(next);
      const scene = next.scenes.find((item) => item.id === activeSceneId);
      if (scene) {
        setSceneTitle(scene.title);
        setSynopsis(scene.synopsis);
        setPlanningState(scene.planningState);
      }
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function updateChapterMeta(
    id: string,
    patch: Omit<WritingChapterUpdateInput, 'id'>,
  ): Promise<boolean> {
    setBusy('meta');
    setError('');
    try {
      await flushSave();
      setDetail(await window.lab.updateWritingChapter({ id, ...patch }));
      return true;
    } catch (reason) {
      setError(errorText(reason));
      return false;
    } finally {
      setBusy('');
    }
  }

  async function updateSceneMeta(
    id: string,
    patch: Omit<WritingSceneUpdateInput, 'id'>,
  ): Promise<boolean> {
    setBusy('meta');
    setError('');
    try {
      await flushSave();
      const next = await window.lab.updateWritingScene({ id, ...patch });
      setDetail(next);
      const scene = next.scenes.find((item) => item.id === id);
      if (scene && id === activeSceneId) {
        if (patch.title !== undefined) setSceneTitle(scene.title);
        if (patch.synopsis !== undefined) setSynopsis(scene.synopsis);
        if (patch.planningState !== undefined) setPlanningState(scene.planningState);
      }
      return true;
    } catch (reason) {
      setError(errorText(reason));
      return false;
    } finally {
      setBusy('');
    }
  }

  async function createPart(title: string): Promise<void> {
    setBusy('part');
    setError('');
    try {
      const next = await window.lab.createWritingPart({ projectId, title: title || '新的一卷' });
      setDetail(next);
      onNotice('已新建一卷。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function createChapter(partId: string | null, title: string): Promise<void> {
    setBusy('chapter');
    setError('');
    try {
      const next = await window.lab.createWritingChapter({
        projectId,
        partId,
        title: title || '新的一章',
      });
      setDetail(next);
      onNotice('已新建一章。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function createScene(chapterId: string, title: string): Promise<void> {
    setBusy('scene');
    setError('');
    try {
      const next = await window.lab.createWritingScene({
        projectId,
        chapterId,
        title: title || '新的场景',
      });
      setDetail(next);
      const scenes = next.scenes.filter((scene) => scene.chapterId === chapterId);
      const created = scenes.at(-1);
      if (created) {
        setActiveSceneId(created.id);
        setContent(created.contentMd);
        setFontRanges(created.fontRanges);
        setSceneTitle(created.title);
        setSynopsis(created.synopsis);
        setPlanningState(created.planningState);
      }
      onNotice('已新建一个场景。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function applyRename(entity: TreeEntity, id: string, title: string): Promise<void> {
    setBusy('rename');
    setError('');
    try {
      if (entity === 'part') setDetail(await window.lab.updateWritingPart({ id, title }));
      else if (entity === 'chapter') {
        setDetail(await window.lab.updateWritingChapter({ id, title }));
      } else {
        setDetail(await window.lab.updateWritingScene({ id, title }));
        if (id === activeSceneId) setSceneTitle(title);
      }
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  function askRemove(entity: TreeEntity, id: string, title: string): void {
    const label = TREE_ENTITY_LABELS[entity];
    askConfirm({
      title: `删除${label}「${title}」`,
      detail:
        entity === 'part'
          ? '卷里还有章时不能删；删卷不会连带删掉章。删除后不能撤销。'
          : entity === 'chapter'
            ? '章里还有场景时不能删；删除后不能撤销。'
            : '场景正文会一起删掉，删除后不能撤销。',
      confirmLabel: '删除',
      danger: true,
      onConfirm: () => void remove(entity, id),
    });
  }

  async function remove(entity: 'part' | 'chapter' | 'scene', id: string): Promise<void> {
    setBusy('delete');
    setError('');
    try {
      let next: WritingProjectDetail;
      if (entity === 'part') next = await window.lab.deleteWritingPart({ id });
      else if (entity === 'chapter') next = await window.lab.deleteWritingChapter({ id });
      else next = await window.lab.deleteWritingScene({ id });
      setDetail(next);
      if (id === activeSceneId) {
        const first = next.scenes[0];
        setActiveSceneId(first?.id ?? null);
        setContent(first?.contentMd ?? '');
        setFontRanges(first?.fontRanges ?? []);
        setSceneTitle(first?.title ?? '');
        setSynopsis(first?.synopsis ?? '');
        setPlanningState(first?.planningState ?? 'flexible');
      }
      onNotice('已删除。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function reorder(
    entity: 'part' | 'chapter' | 'scene',
    ids: string[],
    parentId?: string | null,
  ): Promise<void> {
    setBusy('reorder');
    setError('');
    try {
      // 跨章/跨卷移动前先把当前场景正文落盘，避免详情刷新盖掉未保存内容。
      await flushSave();
      setDetail(
        await window.lab.reorderWriting({
          projectId,
          entity,
          ids,
          ...(parentId === undefined ? {} : { parentId }),
        }),
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function addBeat(): Promise<void> {
    if (!activeSceneId || !beatText.trim()) return;
    setBusy('beat');
    try {
      setDetail(
        await window.lab.createWritingBeat({
          projectId,
          sceneId: activeSceneId,
          text: beatText.trim(),
        }),
      );
      setBeatText('');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function toggleBeat(id: string, done: boolean): Promise<void> {
    try {
      setDetail(await window.lab.updateWritingBeat({ id, done }));
    } catch (reason) {
      setError(errorText(reason));
    }
  }

  async function deleteBeat(id: string): Promise<void> {
    try {
      setDetail(await window.lab.deleteWritingBeat({ id }));
    } catch (reason) {
      setError(errorText(reason));
    }
  }

  async function exportProject(
    format: WritingExportFormat,
    scope: WritingExportScope,
  ): Promise<WritingExportResult> {
    // 先落盘当前场景，再导出；异常抛回对话框，由它显示失败与重试。
    await flushSave();
    return window.lab.exportWritingProject({ projectId, format, scope });
  }

  async function saveProjectSettings(values: WritingProjectSettingsValues): Promise<void> {
    if (!detail) return;
    setBusy('project');
    setError('');
    try {
      setDetail(
        await window.lab.updateWritingProject({
          id: detail.project.id,
          title: values.title,
          targetWords: values.targetWords,
          dailyGoal: values.dailyGoal,
          summary: values.summary,
        }),
      );
      await queryClient.invalidateQueries({ queryKey: ['writing-stats', projectId] });
      onNotice('作品设置已保存。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  async function saveDailyGoal(value: string): Promise<void> {
    if (!detail) return;
    setBusy('daily-goal');
    setError('');
    try {
      setDetail(
        await window.lab.updateWritingProject({
          id: detail.project.id,
          dailyGoal: Math.max(0, Math.round(Number(value) || 0)),
        }),
      );
      await queryClient.invalidateQueries({ queryKey: ['writing-stats', projectId] });
      onNotice('每日目标已保存。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  function askDeleteProject(): void {
    if (!detail) return;
    askConfirm({
      title: `删除《${detail.project.title}》`,
      detail: '正文、章节、节拍、设定和阅读都会一起删掉，不能撤销。',
      confirmLabel: '删除作品',
      danger: true,
      onConfirm: () => void deleteProject(),
    });
  }

  async function deleteProject(): Promise<void> {
    if (!detail) return;
    setBusy('delete-project');
    setError('');
    try {
      await flushSave();
      pending.current = null;
      if (saveTimer.current !== null) {
        window.clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      const snapshot = await window.lab.deleteWritingProject(detail.project.id);
      queryClient.setQueryData(['writing-projects'], snapshot);
      onNotice(`已删除《${detail.project.title}》。`);
      onBack();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  }

  if (detailQuery.isPending && !detail) {
    return <p className="writing-empty">正在打开作品…</p>;
  }
  if (detailQuery.error && !detail) {
    return <p className="writing-error">{errorText(detailQuery.error)}</p>;
  }
  if (!detail) return <p className="writing-empty">没有找到这本作品。</p>;

  const saveLabel =
    saveState === 'saved'
      ? '已保存'
      : saveState === 'dirty'
        ? '未保存'
        : saveState === 'saving'
          ? '保存中…'
          : '保存失败';

  const chapterDialog = dialog?.kind === 'create-chapter' ? dialog : null;
  const sceneDialog = dialog?.kind === 'create-scene' ? dialog : null;
  const renameDialog = dialog?.kind === 'rename' ? dialog : null;

  return (
    <div className={`writing-workspace ${focus ? 'is-focus' : ''} ${inspectorOpen ? 'is-inspector-open' : ''}`}>
      {focus ? (
        <button type="button" className="writing-focus-exit" onClick={() => setFocus(false)}>
          退出专注 <span>Esc</span>
        </button>
      ) : null}
      {searchOpen ? (
        <div
          className="writing-search-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="搜索本作品"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSearchOpen(false);
          }}
        >
          <section className="writing-search-panel">
            <div className="writing-search-head">
              <input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="搜索章节、场景、梗概、正文（Ctrl+F）"
                aria-label="搜索关键词"
              />
              <button type="button" className="ghost small" onClick={() => setSearchOpen(false)}>
                关闭
              </button>
            </div>
            <div className="writing-search-results">
              {!searchQuery.trim() ? (
                <p className="writing-search-empty">输入关键词，只搜《{detail.project.title}》。</p>
              ) : searchHits.length ? (
                searchHits.map((hit) => (
                  <button
                    key={`${hit.chapterId}-${hit.sceneId}-${hit.where}`}
                    type="button"
                    className="writing-search-hit"
                    onClick={() => openSearchHit(hit)}
                  >
                    <span className="writing-search-where">
                      {hit.where === 'body'
                        ? '正文'
                        : hit.where === 'title'
                          ? '场景'
                          : hit.where === 'synopsis'
                            ? '梗概'
                            : '章节'}
                    </span>
                    <span className="writing-search-place">
                      {hit.chapterTitle} / {hit.sceneTitle}
                    </span>
                    <span className="writing-search-snippet">{renderSearchSnippet(hit)}</span>
                  </button>
                ))
              ) : (
                <p className="writing-search-empty">没有找到「{searchQuery.trim()}」。</p>
              )}
            </div>
          </section>
        </div>
      ) : null}
      {reviewOpen ? (
        <WritingReviewPanel
          detail={detail}
          stats={statsQuery.data ?? null}
          onClose={() => setReviewOpen(false)}
        />
      ) : null}
      <header className="writing-topbar">
        <div className="writing-topbar-left">
          <button type="button" className="ghost small" onClick={onBack}>
            ← 书架
          </button>
          <div>
            <h2>{detail.project.title}</h2>
            <p className="muted">
              {WRITING_KIND_LABELS[detail.project.kind]} · {WRITING_STATUS_LABELS[detail.project.status]} ·{' '}
              {projectWords.toLocaleString('zh-CN')} 字
              {detail.project.targetWords
                ? ` / ${detail.project.targetWords.toLocaleString('zh-CN')}`
                : ''}
            </p>
          </div>
        </div>
        <div className="writing-topbar-right">
          <span className={`writing-save-state ${saveState}`}>{saveLabel}</span>
          {statsQuery.data ? (
            <span
              className={`writing-goal-chip ${statsQuery.data.todayGoalMet ? 'is-met' : ''}`}
              title={
                statsQuery.data.dailyGoal
                  ? `每日目标 ${statsQuery.data.dailyGoal} 字`
                  : '还没有设置每日目标'
              }
            >
              今日 {statsQuery.data.todayWords.toLocaleString('zh-CN')}
              {statsQuery.data.dailyGoal
                ? ` / ${statsQuery.data.dailyGoal.toLocaleString('zh-CN')}`
                : ''}{' '}
              字 · 连续 {statsQuery.data.streak} 天
            </span>
          ) : null}
          <button type="button" className="ghost small" onClick={() => setFocus((value) => !value)}>
            {focus ? '退出专注' : '专注'}
          </button>
          <button
            type="button"
            className="ghost small writing-plan-toggle"
            onClick={() => setInspectorOpen((value) => !value)}
          >
            {inspectorOpen ? '收起规划' : '规划'}
          </button>
          <button type="button" className="ghost small" onClick={() => setSearchOpen(true)}>
            搜索
          </button>
          <button type="button" className="ghost small" onClick={() => setReviewOpen(true)}>
            复盘
          </button>
          <WritingGlossary />
          <details className="writing-more">
            <summary className="ghost small">更多</summary>
            <div className="writing-more-menu">
              <button
                type="button"
                onClick={() => setDialog({ kind: 'project-settings' })}
                disabled={busy === 'project'}
              >
                作品设置
              </button>
              <button
                type="button"
                className="danger"
                onClick={askDeleteProject}
                disabled={busy === 'delete-project'}
              >
                删除作品
              </button>
              <button type="button" onClick={() => setDialog({ kind: 'export' })}>
                导出…
              </button>
            </div>
          </details>
        </div>
      </header>

      {error ? <p className="writing-error writing-room-error">{error}</p> : null}

      <div className="writing-main">
        {!focus ? (
          <WritingTree
            detail={detail}
            activeSceneId={activeSceneId}
            onSelectScene={(id) => {
              const scene = detail.scenes.find((item) => item.id === id);
              if (scene) selectScene(scene);
            }}
            onAddPart={() => setDialog({ kind: 'create-part' })}
            onAddChapter={(partId) => setDialog({ kind: 'create-chapter', partId })}
            onAddScene={(chapterId) => setDialog({ kind: 'create-scene', chapterId })}
            onRename={(entity, id, current) => setDialog({ kind: 'rename', entity, id, current })}
            onDelete={askRemove}
            onReorder={(entity, ids, parentId) => void reorder(entity, ids, parentId)}
            onUpdateChapter={(id, patch) => updateChapterMeta(id, patch)}
            onUpdateScene={(id, patch) => updateSceneMeta(id, patch)}
          />
        ) : null}

        <section className="writing-editor-pane" aria-label="正文">
          {activeScene ? (
            <>
              <div className="writing-editor-head">
                <input
                  className="writing-scene-title"
                  value={sceneTitle}
                  onChange={(event) => setSceneTitle(event.target.value)}
                  onBlur={() => {
                    if (sceneTitle.trim() && sceneTitle.trim() !== activeScene.title) {
                      void updateMeta({ title: sceneTitle.trim() });
                    }
                  }}
                  maxLength={120}
                  aria-label="场景名"
                />
                <div className="writing-editor-meta">
                  <label>
                    规划
                    <select
                      value={planningState}
                      onChange={(event) => {
                        const value = event.target.value as WritingPlanningState;
                        setPlanningState(value);
                        void updateMeta({ planningState: value });
                      }}
                    >
                      <option value="fixed">已定</option>
                      <option value="flexible">弹性</option>
                      <option value="undefined">未定</option>
                    </select>
                  </label>
                  <span>{sceneWords} 字</span>
                </div>
              </div>

              <details className="writing-beats">
                <summary>
                  节拍 {beats.length ? `(${beats.filter((beat) => !beat.done).length}/${beats.length})` : ''}
                </summary>
                <ul>
                  {beats.map((beat) => (
                    <li key={beat.id} className={beat.done ? 'done' : ''}>
                      <label>
                        <input
                          type="checkbox"
                          checked={beat.done}
                          onChange={(event) => void toggleBeat(beat.id, event.target.checked)}
                        />
                        <span>{beat.text}</span>
                      </label>
                      <button type="button" className="writing-tree-icon danger" onClick={() => void deleteBeat(beat.id)}>
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="writing-beat-add">
                  <input
                    value={beatText}
                    onChange={(event) => setBeatText(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void addBeat();
                      }
                    }}
                    placeholder="这一场要发生什么？按 Enter 添加"
                    maxLength={500}
                  />
                  <button type="button" className="ghost small" onClick={() => void addBeat()} disabled={!beatText.trim()}>
                    添加
                  </button>
                </div>
              </details>

              <WritingEditor
                key={activeScene.id}
                ref={editorRef}
                sceneId={activeScene.id}
                initialValue={content}
                fontRanges={fontRanges}
                onChange={changeContent}
                onSaveShortcut={() => {
                  pending.current = {
                    id: activeScene.id,
                    contentMd: content,
                    fontRanges,
                  };
                  void flushSave();
                }}
              />

              <div className="writing-editor-foot">
                <details>
                  <summary className="ghost small">场景梗概</summary>
                  <textarea
                    value={synopsis}
                    onChange={(event) => setSynopsis(event.target.value)}
                    onBlur={() => {
                      if (synopsis !== activeScene.synopsis) void updateMeta({ synopsis });
                    }}
                    rows={3}
                    placeholder="一段话：这一场发生了什么（不会导出进正文）"
                  />
                </details>
                <span className="muted">
                  {WRITING_PLANNING_LABELS[planningState]} · {saveLabel} · Ctrl+S 立即保存
                </span>
              </div>
            </>
          ) : (
            <div className="writing-editor-empty">
              <h3>还没有场景</h3>
              <p>先建一章，再建一个场景，就能开始写。</p>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  const chapter = detail.chapters[0];
                  if (chapter) setDialog({ kind: 'create-scene', chapterId: chapter.id });
                  else setDialog({ kind: 'create-chapter', partId: null });
                }}
              >
                ＋ 新建场景
              </button>
            </div>
          )}
        </section>

        {!focus ? (
          <aside className="writing-inspector" aria-label="写作检查器">
            <div className="writing-inspector-tabs" role="tablist">
              {(
                [
                  ['project', '作品'],
                  ['codex', '设定'],
                  ['plot', '情节'],
                  ['outline', '大纲'],
                  ['input', '阅读'],
                  ['notes', '笔记'],
                ] as Array<[InspectorTab, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={inspector === id}
                  className={inspector === id ? 'active' : ''}
                  onClick={() => setInspector(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="writing-inspector-body">
              {inspector === 'project' ? (
                <section>
                  <h3>这本作品</h3>
                  <p className="muted">
                    {detail.project.sceneCount} 个场景 · {detail.parts.length} 卷 · {detail.chapters.length} 章
                  </p>
                  <p>{detail.project.summary || '还没有作品简介。'}</p>
                  <p className="muted">
                    每日目标：{detail.project.dailyGoal ? `${detail.project.dailyGoal} 字` : '未设置'}
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => setDialog({ kind: 'daily-goal' })}
                    >
                      改
                    </button>
                  </p>
                  {statsQuery.data ? (
                    <p className="muted">
                      今日 {statsQuery.data.todayWords} 字 · 连续 {statsQuery.data.streak} 天
                    </p>
                  ) : null}
                  <p className="hint">
                    书架里多本作品各自独立；这里只显示当前作品，搜索/导出/AI 也只认这一本。
                  </p>
                </section>
              ) : inspector === 'codex' ? (
                <WritingCodexPanel projectId={projectId} onNotice={onNotice} />
              ) : inspector === 'plot' ? (
                <WritingPlotPanel
                  projectId={projectId}
                  activeSceneId={activeSceneId}
                  onSelectScene={(id) => {
                    const scene = detail.scenes.find((item) => item.id === id);
                    if (scene) selectScene(scene);
                  }}
                  onNotice={onNotice}
                />
              ) : inspector === 'outline' ? (
                <WritingOutlinePanel
                  detail={detail}
                  activeSceneId={activeSceneId}
                  onReorder={(entity, ids, parentId) => void reorder(entity, ids, parentId)}
                  onSelectScene={(id) => {
                    const scene = detail.scenes.find((item) => item.id === id);
                    if (scene) selectScene(scene);
                  }}
                  onUpdateChapter={(id, patch) => updateChapterMeta(id, patch)}
                  onUpdateScene={(id, patch) => updateSceneMeta(id, patch)}
                />
              ) : inspector === 'input' ? (
                <WritingReadingPanel projectId={projectId} onNotice={onNotice} />
              ) : (
                <WritingNotesPanel projectId={projectId} onNotice={onNotice} />
              )}
            </div>
          </aside>
        ) : null}
      </div>

      {confirmDialog}
      {dialog?.kind === 'export' ? (
        <WritingExportDialog
          projectTitle={detail.project.title}
          sceneCount={detail.project.sceneCount}
          wordCount={projectWords}
          scopeTargets={{
            chapter: activeChapter
              ? { id: activeChapter.id, title: activeChapter.title }
              : null,
            scene: activeScene ? { id: activeScene.id, title: activeScene.title } : null,
          }}
          onExport={exportProject}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'create-part' ? (
        <WritingTextDialog
          title="新建一卷"
          label="卷名"
          description="卷是章的上层；短篇可以一直不分卷。"
          defaultValue="新的一卷"
          confirmLabel="新建"
          onConfirm={(value) => {
            setDialog(null);
            void createPart(value);
          }}
          onCancel={() => setDialog(null)}
        />
      ) : null}
      {chapterDialog ? (
        <WritingTextDialog
          title="新建一章"
          label="章名"
          description={chapterDialog.partId ? '加在所选卷的末尾。' : '加在「未分卷」下。'}
          defaultValue="新的一章"
          confirmLabel="新建"
          onConfirm={(value) => {
            setDialog(null);
            void createChapter(chapterDialog.partId, value);
          }}
          onCancel={() => setDialog(null)}
        />
      ) : null}
      {sceneDialog ? (
        <WritingTextDialog
          title="新建场景"
          label="场景名"
          description="场景是正文的最小单位；建好后直接落笔。"
          defaultValue="新的场景"
          confirmLabel="新建"
          onConfirm={(value) => {
            setDialog(null);
            void createScene(sceneDialog.chapterId, value);
          }}
          onCancel={() => setDialog(null)}
        />
      ) : null}
      {renameDialog ? (
        <WritingTextDialog
          title={`重命名${TREE_ENTITY_LABELS[renameDialog.entity]}`}
          label={`${TREE_ENTITY_LABELS[renameDialog.entity]}名`}
          defaultValue={renameDialog.current}
          confirmLabel="保存"
          onConfirm={(value) => {
            setDialog(null);
            if (value !== renameDialog.current) {
              void applyRename(renameDialog.entity, renameDialog.id, value);
            }
          }}
          onCancel={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'project-settings' ? (
        <WritingProjectSettingsDialog
          project={detail.project}
          onConfirm={(values) => {
            setDialog(null);
            void saveProjectSettings(values);
          }}
          onCancel={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'daily-goal' ? (
        <WritingTextDialog
          title="每日目标"
          label="每日目标字数（0 = 不设）"
          description={`当前 ${detail.project.dailyGoal || 0} 字；只影响今天的进度和连续天数。`}
          defaultValue={String(detail.project.dailyGoal || 0)}
          numeric
          allowEmpty
          confirmLabel="保存"
          onConfirm={(value) => {
            setDialog(null);
            void saveDailyGoal(value);
          }}
          onCancel={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}
