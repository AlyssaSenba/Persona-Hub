import type { WritingProjectDetail } from './types.ts';
import { stripMarkdown } from './writing.ts';

export type WritingSearchWhere = 'chapter' | 'title' | 'synopsis' | 'body';

export interface WritingSearchHit {
  chapterId: string;
  chapterTitle: string;
  sceneId: string;
  sceneTitle: string;
  where: WritingSearchWhere;
  snippet: string;
}

const RESULT_LIMIT = 80;

function plainText(value: string): string {
  return stripMarkdown(value).replace(/\s+/g, ' ').trim();
}

function makeSnippet(text: string, query: string, radius = 52): string {
  const index = text.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
  if (index < 0) return text.slice(0, radius * 2);
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + query.length + radius);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

/** 只在当前作品的详情里搜，章节/场景/梗概/正文；不碰其他作品。 */
export function searchWritingDetail(
  detail: WritingProjectDetail,
  rawQuery: string,
  limit = RESULT_LIMIT,
): WritingSearchHit[] {
  const query = rawQuery.trim();
  if (!query) return [];
  const lower = query.toLocaleLowerCase();
  const hits: WritingSearchHit[] = [];
  for (const chapter of detail.chapters) {
    const scenes = detail.scenes.filter((scene) => scene.chapterId === chapter.id);
    const first = scenes[0];
    if (first && chapter.title.toLocaleLowerCase().includes(lower)) {
      hits.push({
        chapterId: chapter.id,
        chapterTitle: chapter.title,
        sceneId: first.id,
        sceneTitle: first.title,
        where: 'chapter',
        snippet: chapter.title,
      });
    }
    for (const scene of scenes) {
      const body = plainText(scene.contentMd);
      let hit: WritingSearchHit | null = null;
      if (body.toLocaleLowerCase().includes(lower)) {
        hit = {
          chapterId: chapter.id,
          chapterTitle: chapter.title,
          sceneId: scene.id,
          sceneTitle: scene.title,
          where: 'body',
          snippet: makeSnippet(body, query),
        };
      } else if (scene.title.toLocaleLowerCase().includes(lower)) {
        hit = {
          chapterId: chapter.id,
          chapterTitle: chapter.title,
          sceneId: scene.id,
          sceneTitle: scene.title,
          where: 'title',
          snippet: scene.title,
        };
      } else if (scene.synopsis.toLocaleLowerCase().includes(lower)) {
        hit = {
          chapterId: chapter.id,
          chapterTitle: chapter.title,
          sceneId: scene.id,
          sceneTitle: scene.title,
          where: 'synopsis',
          snippet: makeSnippet(scene.synopsis, query),
        };
      }
      if (hit) {
        hits.push(hit);
        if (hits.length >= limit) return hits;
      }
    }
  }
  return hits;
}
