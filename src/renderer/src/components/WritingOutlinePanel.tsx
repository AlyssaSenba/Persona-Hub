import type { WritingChapter, WritingProjectDetail, WritingScene } from '@shared/types';

interface Props {
  detail: WritingProjectDetail;
  activeSceneId: string | null;
  onSelectScene: (id: string) => void;
  onUpdateChapter: (id: string, patch: { status?: WritingChapter['status']; tags?: string[] }) => Promise<boolean>;
  onUpdateScene: (id: string, patch: { status?: WritingScene['status']; tags?: string[] }) => Promise<boolean>;
}

const STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  revised: '修订',
  done: '完成',
};

function tagsText(tags: string[]): string {
  return tags.join('，');
}

export function WritingOutlinePanel({
  detail,
  activeSceneId,
  onSelectScene,
  onUpdateChapter,
  onUpdateScene,
}: Props) {
  const scenesByChapter = new Map<string, WritingScene[]>();
  for (const scene of detail.scenes) {
    const list = scenesByChapter.get(scene.chapterId) ?? [];
    list.push(scene);
    scenesByChapter.set(scene.chapterId, list);
  }

  return (
    <section className="writing-outline-panel" aria-label="大纲板">
      <header className="writing-panel-head">
        <div>
          <h3>大纲</h3>
          <p className="muted">
            {detail.chapters.length} 章 / {detail.scenes.length} 场 · 状态和标签会存进本作品
          </p>
        </div>
      </header>

      <div className="writing-outline-list">
        {detail.chapters.map((chapter) => {
          const scenes = scenesByChapter.get(chapter.id) ?? [];
          return (
            <article key={chapter.id} className="writing-outline-chapter">
              <header>
                <strong>{chapter.title}</strong>
                <select
                  value={chapter.status}
                  aria-label={`${chapter.title} 状态`}
                  onChange={(event) =>
                    void onUpdateChapter(chapter.id, {
                      status: event.target.value as WritingChapter['status'],
                    })
                  }
                >
                  {Object.entries(STATUS_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </header>
              <input
                className="writing-outline-tags"
                defaultValue={tagsText(chapter.tags)}
                placeholder="章标签，用逗号分隔"
                aria-label={`${chapter.title} 标签`}
                onBlur={(event) => {
                  const tags = event.target.value
                    .split(/[，,]/)
                    .map((item) => item.trim())
                    .filter(Boolean);
                  void onUpdateChapter(chapter.id, { tags });
                }}
              />
              <div className="writing-outline-scenes">
                {scenes.map((scene) => (
                  <div
                    key={scene.id}
                    className={`writing-outline-scene ${activeSceneId === scene.id ? 'active' : ''} ${scene.status}`}
                  >
                    <button type="button" onClick={() => onSelectScene(scene.id)} title={scene.title}>
                      <span className={`writing-planning-dot ${scene.planningState}`} />
                      <span>{scene.title}</span>
                      <small>{scene.wordCount} 字</small>
                    </button>
                    <select
                      value={scene.status}
                      aria-label={`${scene.title} 状态`}
                      onChange={(event) =>
                        void onUpdateScene(scene.id, {
                          status: event.target.value as WritingScene['status'],
                        })
                      }
                    >
                      {Object.entries(STATUS_LABEL).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <input
                      defaultValue={tagsText(scene.tags)}
                      placeholder="标签"
                      aria-label={`${scene.title} 标签`}
                      onBlur={(event) => {
                        const tags = event.target.value
                          .split(/[，,]/)
                          .map((item) => item.trim())
                          .filter(Boolean);
                        void onUpdateScene(scene.id, { tags });
                      }}
                    />
                  </div>
                ))}
                {!scenes.length ? <p className="muted">这一章还没有场景。</p> : null}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
