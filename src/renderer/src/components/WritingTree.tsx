import { useState } from 'react';
import type { WritingChapter, WritingPart, WritingProjectDetail, WritingScene } from '@shared/types';
import { WRITING_PLANNING_LABELS } from '@shared/writing';

type Entity = 'part' | 'chapter' | 'scene';

interface Props {
  detail: WritingProjectDetail;
  activeSceneId: string | null;
  onSelectScene: (id: string) => void;
  onAddPart: () => void;
  onAddChapter: (partId: string | null) => void;
  onAddScene: (chapterId: string) => void;
  onRename: (entity: Entity, id: string, current: string) => void;
  onDelete: (entity: Entity, id: string, title: string) => void;
  onReorder: (entity: Entity, ids: string[]) => void;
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
}: Props) {
  const [drag, setDrag] = useState<{ entity: Entity; id: string; parentId: string | null } | null>(
    null,
  );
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

  function dropScene(chapterId: string, targetId: string): void {
    if (!drag || drag.entity !== 'scene' || drag.parentId !== chapterId) return;
    const ids = (scenesByChapter.get(chapterId) ?? []).map((scene) => scene.id);
    const from = ids.indexOf(drag.id);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0] as string);
    onReorder('scene', ids);
    setDrag(null);
  }

  function dropChapter(parentId: string | null, targetId: string): void {
    if (!drag || drag.entity !== 'chapter' || drag.parentId !== parentId) return;
    const ids = (chaptersByPart.get(parentId) ?? []).map((chapter) => chapter.id);
    const from = ids.indexOf(drag.id);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0] as string);
    onReorder('chapter', ids);
    setDrag(null);
  }

  function dropPart(targetId: string): void {
    if (!drag || drag.entity !== 'part') return;
    const ids = detail.parts.map((part) => part.id);
    const from = ids.indexOf(drag.id);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0] as string);
    onReorder('part', ids);
    setDrag(null);
  }

  function renderChapter(chapter: WritingChapter, parentId: string | null) {
    const scenes = scenesByChapter.get(chapter.id) ?? [];
    return (
      <li
        key={chapter.id}
        className="writing-tree-chapter"
        draggable
        onDragStart={() => setDrag({ entity: 'chapter', id: chapter.id, parentId })}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.stopPropagation();
          dropChapter(parentId, chapter.id);
        }}
      >
        <div className="writing-tree-row">
          <span className="writing-tree-caret">章</span>
          <button
            type="button"
            className="writing-tree-label"
            onClick={() => onRename('chapter', chapter.id, chapter.title)}
            title="点一下改章名"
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
        <ul className="writing-tree-scenes">
          {scenes.map((scene) => (
            <li
              key={scene.id}
              draggable
              onDragStart={() => setDrag({ entity: 'scene', id: scene.id, parentId: chapter.id })}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.stopPropagation();
                dropScene(chapter.id, scene.id);
              }}
              className={`writing-tree-scene ${activeSceneId === scene.id ? 'active' : ''}`}
            >
              <button type="button" onClick={() => onSelectScene(scene.id)}>
                <span className={`writing-planning-dot ${scene.planningState}`} title={WRITING_PLANNING_LABELS[scene.planningState]} />
                <span>{sceneTitle(scene)}</span>
                <small>{scene.wordCount} 字</small>
              </button>
              <button
                type="button"
                className="writing-tree-icon danger"
                title="删除这个场景"
                onClick={() => onDelete('scene', scene.id, scene.title)}
              >
                ×
              </button>
            </li>
          ))}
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
    <aside className="writing-tree" aria-label="文稿树">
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
              className="writing-tree-part"
              role="treeitem"
              aria-label={part.title}
              tabIndex={0}
              draggable
              onDragStart={() => setDrag({ entity: 'part', id: part.id, parentId: null })}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.stopPropagation();
                dropPart(part.id);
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
                <button type="button" className="writing-tree-icon" title="这一卷加一章" onClick={() => onAddChapter(part.id)}>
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

        {rootChapters.length ? (
          <section className="writing-tree-part">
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
            </ul>
          </section>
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
