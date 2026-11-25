import { useState } from 'react';
import type { WritingChapter, WritingPart, WritingProjectDetail, WritingScene } from '@shared/types';
import { WRITING_PLANNING_LABELS } from '@shared/writing';

type Entity = 'part' | 'chapter' | 'scene';
type MetaEntity = 'chapter' | 'scene';

interface MetaTarget {
  entity: MetaEntity;
  id: string;
  title: string;
  synopsis: string;
  notes: string;
}

interface Props {
  detail: WritingProjectDetail;
  activeSceneId: string | null;
  onSelectScene: (id: string) => void;
  onAddPart: () => void;
  onAddChapter: (partId: string | null) => void;
  onAddScene: (chapterId: string) => void;
  onRename: (entity: Entity, id: string, current: string) => void;
  onDelete: (entity: Entity, id: string, title: string) => void;
  onReorder: (entity: Entity, ids: string[], parentId?: string | null) => void;
  onUpdateChapter: (
    id: string,
    patch: { title: string; synopsis: string; notes: string },
  ) => Promise<boolean>;
  onUpdateScene: (
    id: string,
    patch: { title: string; synopsis: string; notes: string },
  ) => Promise<boolean>;
}

function chapterWords(scenes: WritingScene[], chapterId: string): number {
  return scenes
    .filter((scene) => scene.chapterId === chapterId)
    .reduce((sum, scene) => sum + scene.wordCount, 0);
}

function sceneTitle(scene: WritingScene): string {
  return scene.title.trim() || '未命名场景';
}

export function WritingTree({
  detail,
  activeSceneId,
  onSelectScene,
  onAddPart,
  onAddChapter,
  onAddScene,
  onRename,
  onDelete,
  onReorder,
  onUpdateChapter,
  onUpdateScene,
}: Props) {
  const [drag, setDrag] = useState<{ entity: Entity; id: string; parentId: string | null } | null>(
    null,
  );
  const [dropHint, setDropHint] = useState<string | null>(null);
  const [meta, setMeta] = useState<MetaTarget | null>(null);
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaError, setMetaError] = useState('');
  const chaptersByPart = new Map<string | null, WritingChapter[]>();
  for (const chapter of detail.chapters) {
    const list = chaptersByPart.get(chapter.partId) ?? [];
    list.push(chapter);
    chaptersByPart.set(chapter.partId, list);
  }
  const scenesByChapter = new Map<string, WritingScene[]>();
  for (const scene of detail.scenes) {
    const list = scenesByChapter.get(scene.chapterId) ?? [];
    list.push(scene);
    scenesByChapter.set(scene.chapterId, list);
  }

  function openMeta(
    entity: MetaEntity,
    id: string,
    title: string,
    synopsis: string,
    notes: string,
  ): void {
    setMeta({ entity, id, title, synopsis, notes });
    setMetaError('');
  }

  function closeMeta(): void {
    if (savingMeta) return;
    setMeta(null);
    setMetaError('');
  }

  async function saveMeta(): Promise<void> {
    if (!meta || savingMeta) return;
    const title = meta.title.trim();
    if (!title) {
      setMetaError('标题不能为空。');
      return;
    }
    setSavingMeta(true);
    setMetaError('');
    const ok =
      meta.entity === 'chapter'
        ? await onUpdateChapter(meta.id, {
            title,
            synopsis: meta.synopsis.trim(),
            notes: meta.notes.trim(),
          })
        : await onUpdateScene(meta.id, {
            title,
            synopsis: meta.synopsis.trim(),
            notes: meta.notes.trim(),
          });
    setSavingMeta(false);
    if (ok) setMeta(null);
    else setMetaError('保存失败，请看右侧错误提示。');
  }

  function renderMeta(entry: MetaTarget) {
    return (
      <div className="writing-tree-meta">
        <input
          value={entry.title}
          onChange={(event) => setMeta({ ...entry, title: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void saveMeta();
            } else if (event.key === 'Escape') {
              closeMeta();
            }
          }}
          maxLength={120}
          aria-label="标题"
          placeholder="标题"
        />
        <textarea
          value={entry.synopsis}
          onChange={(event) => setMeta({ ...entry, synopsis: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Escape') closeMeta();
          }}
          rows={2}
          maxLength={4000}
          aria-label="梗概"
          placeholder="梗概：这一章/场发生了什么，不会进正文"
        />
        <textarea
          value={entry.notes}
          onChange={(event) => setMeta({ ...entry, notes: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Escape') closeMeta();
          }}
          rows={3}
          maxLength={500000}
          aria-label="备注"
          placeholder="备注：作者批注、演出指令、待确认项，不会进正文"
        />
        {metaError ? <p className="writing-tree-meta-error">{metaError}</p> : null}
        <div className="writing-tree-meta-actions">
          <button
            type="button"
            className="primary small"
            onClick={() => void saveMeta()}
            disabled={savingMeta || !entry.title.trim()}
          >
            {savingMeta ? '保存中…' : '保存'}
          </button>
          <button type="button" className="ghost small" onClick={closeMeta} disabled={savingMeta}>
            取消
          </button>
        </div>
      </div>
    );
  }

  /**
   * 把 movedId 移到 targetId 之前；targetId 为 null 表示放到末尾。
   * 同一父级沿用原来的“换位”语义（删掉自己后在目标原下标插入）；
   * 跨父级时目标列表本来就不含自己，直接插到目标前面。
   */
  function reorderWithin(
    ids: string[],
    movedId: string,
    targetId: string | null,
    sameList: boolean,
  ): string[] | null {
    const from = ids.indexOf(movedId);
    if (sameList && from < 0) return null;
    const reduced = ids.filter((id) => id !== movedId);
    let at: number;
    if (!targetId) at = ids.length;
    else {
      const raw = ids.indexOf(targetId);
      if (raw < 0) return null;
      at = sameList ? raw : reduced.indexOf(targetId);
    }
    at = Math.max(0, Math.min(at, reduced.length));
    const next = [...reduced];
    next.splice(at, 0, movedId);
    return next.join('|') === ids.join('|') ? null : next;
  }

  function dropScene(chapterId: string, targetId: string | null): void {
    if (!drag || drag.entity !== 'scene') {
      setDropHint(null);
      return;
    }
    const ids = (scenesByChapter.get(chapterId) ?? []).map((scene) => scene.id);
    const sameList = drag.parentId === chapterId;
    const next = reorderWithin(ids, drag.id, targetId, sameList);
    setDropHint(null);
    setDrag(null);
    if (!next) return;
    onReorder('scene', next, sameList ? undefined : chapterId);
  }

  function dropChapter(partId: string | null, targetId: string | null): void {
    if (!drag || drag.entity !== 'chapter') {
      setDropHint(null);
      return;
    }
    const ids = (chaptersByPart.get(partId) ?? []).map((chapter) => chapter.id);
    const sameList = drag.parentId === partId;
    const next = reorderWithin(ids, drag.id, targetId, sameList);
    setDropHint(null);
    setDrag(null);
    if (!next) return;
    onReorder('chapter', next, sameList ? undefined : partId);
  }

  function dropPart(targetId: string): void {
    if (!drag || drag.entity !== 'part') {
      setDropHint(null);
      return;
    }
    const ids = detail.parts.map((part) => part.id);
    const from = ids.indexOf(drag.id);
    const to = ids.indexOf(targetId);
    setDropHint(null);
    setDrag(null);
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0] as string);
    onReorder('part', ids);
  }

  function renderChapter(chapter: WritingChapter, parentId: string | null) {
    const scenes = scenesByChapter.get(chapter.id) ?? [];
    const editing = meta?.entity === 'chapter' && meta.id === chapter.id;
    return (
      <li
        key={chapter.id}
        className={`writing-tree-chapter ${dropHint === `chapter:${chapter.id}` ? 'is-drop-target' : ''}`}
        draggable={!editing}
        onDragStart={(event) => {
          event.stopPropagation();
          setDrag({ entity: 'chapter', id: chapter.id, parentId });
        }}
        onDragOver={(event) => {
          if (!drag) return;
          event.preventDefault();
          event.stopPropagation();
          setDropHint(`chapter:${chapter.id}`);
        }}
        onDrop={(event) => {
          event.stopPropagation();
          if (drag?.entity === 'scene') dropScene(chapter.id, null);
          else dropChapter(parentId, chapter.id);
        }}
      >
        <div className="writing-tree-row">
          <button
            type="button"
            className="writing-tree-label"
            onClick={() =>
              openMeta('chapter', chapter.id, chapter.title, chapter.synopsis, chapter.notes)
            }
            title="点一下改章名、写备注"
          >
            {chapter.title || '未命名章节'}
          </button>
          <span className="writing-tree-words">{chapterWords(detail.scenes, chapter.id)} 字</span>
          <button
            type="button"
            className="writing-tree-icon"
            title="在这一章里加场景"
            onClick={() => onAddScene(chapter.id)}
          >
            ＋
          </button>
          <button
            type="button"
            className="writing-tree-icon danger"
            title="删除这一章"
            onClick={() => onDelete('chapter', chapter.id, chapter.title)}
          >
            ×
          </button>
        </div>
        {chapter.synopsis.trim() && !editing ? (
          <p className="writing-tree-note-preview" title={chapter.synopsis}>
            {chapter.synopsis}
          </p>
        ) : null}
        {editing && meta ? renderMeta(meta) : null}
        <ul
          className={`writing-tree-scenes ${dropHint === `scenes:${chapter.id}` ? 'is-drop-target' : ''}`}
          onDragOver={(event) => {
            if (drag?.entity !== 'scene') return;
            event.preventDefault();
            event.stopPropagation();
            setDropHint(`scenes:${chapter.id}`);
          }}
          onDrop={(event) => {
            event.stopPropagation();
            if (drag?.entity === 'scene') dropScene(chapter.id, null);
          }}
        >
          {scenes.map((scene) => {
            const sceneEditing = meta?.entity === 'scene' && meta.id === scene.id;
            return (
              <li
                key={scene.id}
                className={`writing-tree-scene ${activeSceneId === scene.id ? 'active' : ''} ${
                  dropHint === `scene:${scene.id}` ? 'is-drop-target' : ''
                }`}
                draggable={!sceneEditing}
                onDragStart={(event) => {
                  // 不让 dragstart 冒到章节行，否则祖先会把 drag 覆盖成 chapter。
                  event.stopPropagation();
                  setDrag({ entity: 'scene', id: scene.id, parentId: chapter.id });
                }}
                onDragOver={(event) => {
                  if (!drag) return;
                  event.preventDefault();
                  event.stopPropagation();
                  if (drag.entity === 'scene') setDropHint(`scene:${scene.id}`);
                }}
                onDrop={(event) => {
                  event.stopPropagation();
                  dropScene(chapter.id, scene.id);
                }}
              >
                <div className="writing-tree-scene-row">
                  <button type="button" onClick={() => onSelectScene(scene.id)} title={sceneTitle(scene)}>
                    <span
                      className={`writing-planning-dot ${scene.planningState}`}
                      title={WRITING_PLANNING_LABELS[scene.planningState]}
                    />
                    <span>{sceneTitle(scene)}</span>
                    <small>{scene.wordCount} 字</small>
                  </button>
                  <button
                    type="button"
                    className="writing-tree-icon"
                    title="编辑场景名和备注"
                    onClick={() => {
                      onSelectScene(scene.id);
                      openMeta('scene', scene.id, scene.title, scene.synopsis, scene.notes);
                    }}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className="writing-tree-icon danger"
                    title="删除这个场景"
                    onClick={() => onDelete('scene', scene.id, scene.title)}
                  >
                    ×
                  </button>
                </div>
                {scene.synopsis.trim() && !sceneEditing ? (
                  <p className="writing-tree-note-preview" title={scene.synopsis}>
                    {scene.synopsis}
                  </p>
                ) : null}
                {sceneEditing && meta ? renderMeta(meta) : null}
              </li>
            );
          })}
          {!scenes.length ? (
            <li className="writing-tree-empty">
              <button type="button" className="ghost small" onClick={() => onAddScene(chapter.id)}>
                ＋ 第一个场景
              </button>
            </li>
          ) : null}
        </ul>
      </li>
    );
  }

  const rootChapters = chaptersByPart.get(null) ?? [];

  return (
    <aside
      className="writing-tree"
      aria-label="文稿树"
      onDragEnd={() => {
        setDrag(null);
        setDropHint(null);
      }}
    >
      <div className="writing-tree-head">
        <span>文稿树</span>
        <span className="muted">{detail.project.wordCount.toLocaleString('zh-CN')} 字</span>
      </div>
      <div className="writing-tree-actions">
        <button type="button" className="ghost small" onClick={onAddPart}>
          ＋ 卷
        </button>
        <button type="button" className="ghost small" onClick={() => onAddChapter(null)}>
          ＋ 章
        </button>
      </div>

      <div className="writing-tree-scroll">
        {detail.parts.map((part: WritingPart) => {
          const chapters = chaptersByPart.get(part.id) ?? [];
          return (
            <div
              key={part.id}
              className={`writing-tree-part ${dropHint === `part:${part.id}` ? 'is-drop-target' : ''}`}
              role="treeitem"
              aria-label={part.title}
              tabIndex={0}
              draggable={!meta}
              onDragStart={() => setDrag({ entity: 'part', id: part.id, parentId: null })}
              onDragOver={(event) => {
                if (!drag) return;
                event.preventDefault();
                if (drag.entity === 'chapter' || drag.entity === 'part') {
                  setDropHint(`part:${part.id}`);
                }
              }}
              onDrop={(event) => {
                event.stopPropagation();
                if (drag?.entity === 'chapter') dropChapter(part.id, null);
                else dropPart(part.id);
              }}
            >
              <div className="writing-tree-part-head">
                <span className="writing-tree-caret">卷</span>
                <button
                  type="button"
                  className="writing-tree-label"
                  onClick={() => onRename('part', part.id, part.title)}
                  title="点一下改卷名"
                >
                  {part.title}
                </button>
                <button
                  type="button"
                  className="writing-tree-icon"
                  title="这一卷加一章"
                  onClick={() => onAddChapter(part.id)}
                >
                  ＋
                </button>
                <button
                  type="button"
                  className="writing-tree-icon danger"
                  title="删除这一卷"
                  onClick={() => onDelete('part', part.id, part.title)}
                >
                  ×
                </button>
              </div>
              <ul className="writing-tree-chapters">
                {chapters.map((chapter) => renderChapter(chapter, part.id))}
                {!chapters.length ? (
                  <li className="writing-tree-empty">
                    <button type="button" className="ghost small" onClick={() => onAddChapter(part.id)}>
                      ＋ 这一卷的第一章
                    </button>
                  </li>
                ) : null}
              </ul>
            </div>
          );
        })}

        {rootChapters.length || (drag?.entity === 'chapter' && detail.parts.length) ? (
          <div
            className={`writing-tree-part is-root ${
              dropHint === 'root' ? 'is-drop-target' : ''
            }`}
            role="treeitem"
            aria-label="未分卷"
            tabIndex={0}
            onDragOver={(event) => {
              if (!drag) return;
              event.preventDefault();
              if (drag.entity === 'chapter') setDropHint('root');
            }}
            onDrop={(event) => {
              event.stopPropagation();
              if (drag?.entity === 'chapter') dropChapter(null, null);
            }}
          >
            <div className="writing-tree-part-head">
              <span className="writing-tree-caret">未分卷</span>
              <span className="writing-tree-words">
                {detail.scenes
                  .filter((scene) => rootChapters.some((chapter) => chapter.id === scene.chapterId))
                  .reduce((sum, scene) => sum + scene.wordCount, 0)}{' '}
                字
              </span>
            </div>
            <ul className="writing-tree-chapters">
              {rootChapters.map((chapter) => renderChapter(chapter, null))}
              {!rootChapters.length ? (
                <li className="writing-tree-empty">
                  <span className="muted">拖到这里 = 移出卷</span>
                </li>
              ) : null}
            </ul>
          </div>
        ) : null}

        {!detail.chapters.length ? (
          <div className="writing-tree-empty-card">
            <p>还没有章节。</p>
            <button type="button" className="primary small" onClick={() => onAddChapter(null)}>
              ＋ 新建第一章
            </button>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
