import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MemoryStore } from '../server/memory.ts';
import { WritingStore } from '../server/writing-store.ts';
import { countWritingWords } from '../src/shared/writing.ts';

function withStores(run: (writing: WritingStore, dataDir: string) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-writing-'));
  const memory = new MemoryStore(dir);
  const writing = new WritingStore(memory, dir);
  try {
    run(writing, dir);
  } finally {
    try {
      memory.connection.close();
    } catch {
      // 已关闭时忽略。
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('写作：新作品自动建第一章/第一场，两个作品互不串', () => {
  withStores((writing) => {
    const a = writing.createProject({ title: '长夜之后', kind: 'novel', targetWords: 80000 });
    const b = writing.createProject({ title: '另一本', kind: 'short' });
    assert.equal(a.chapters.length, 1);
    assert.equal(a.scenes.length, 1);
    assert.equal(a.project.id === b.project.id, false);
    assert.equal(a.scenes[0]?.projectId, a.project.id);
    assert.equal(b.scenes[0]?.projectId, b.project.id);

    const sceneA = a.scenes[0];
    assert.ok(sceneA);
    writing.saveScene({ id: sceneA.id, contentMd: '你好 world\n\n第二段' });
    const freshA = writing.getProject(a.project.id);
    const freshB = writing.getProject(b.project.id);
    assert.equal(freshA.scenes[0]?.contentMd.includes('你好'), true);
    assert.equal(freshB.scenes[0]?.contentMd, '');
    assert.equal(freshA.project.wordCount, 6);
    assert.equal(freshB.project.wordCount, 0);

    const summary = writing.summaryLines().join('\n');
    assert.match(summary, /长夜之后/);
    assert.match(summary, /另一本/);
    assert.doesNotMatch(summary, /你好 world/);

    assert.equal(writing.snapshot().projects.length, 2);
  });
});

test('写作：场景字数、规划状态、节拍、改名和排序', () => {
  withStores((writing) => {
    const detail = writing.createProject({ title: '测试作品' });
    const scene = detail.scenes[0];
    assert.ok(scene);
    const saved = writing.saveScene({ id: scene.id, contentMd: '第一段。\n\nSecond paragraph.' });
    assert.equal(saved.wordCount, countWritingWords('第一段。\n\nSecond paragraph.'));
    assert.equal(saved.wordCount, 5);

    const updated = writing.updateScene({
      id: scene.id,
      title: '开场',
      planningState: 'fixed',
      synopsis: '她走进房间。',
    });
    assert.equal(updated.scenes[0]?.title, '开场');
    assert.equal(updated.scenes[0]?.planningState, 'fixed');
    assert.equal(updated.scenes[0]?.id, scene.id);
    assert.equal(updated.scenes[0]?.chapterId, detail.chapters[0]?.id);
    assert.equal(updated.project.wordCount, 5);

    const chapter = detail.chapters[0];
    assert.ok(chapter);
    const renamedChapter = writing.updateChapter({
      id: chapter.id,
      title: '改名后的章',
      synopsis: '这一章只改标题和备注。',
    });
    const chapterAfter = renamedChapter.chapters.find((item) => item.id === chapter.id);
    assert.ok(chapterAfter);
    assert.equal(chapterAfter.title, '改名后的章');
    assert.equal(chapterAfter.synopsis, '这一章只改标题和备注。');
    assert.equal(chapterAfter.partId, chapter.partId);
    assert.equal(renamedChapter.project.id, detail.project.id);
    assert.equal(renamedChapter.project.wordCount, 5);
    const sceneAfter = renamedChapter.scenes.find((item) => item.id === scene.id);
    assert.ok(sceneAfter);
    assert.equal(sceneAfter.chapterId, chapter.id);
    assert.equal(sceneAfter.contentMd.includes('第一段'), true);

    const withBeat = writing.createBeat({ projectId: detail.project.id, sceneId: scene.id, text: '门没锁' });
    assert.equal(withBeat.beats[0]?.text, '门没锁');
    const done = writing.updateBeat({ id: withBeat.beats[0]!.id, done: true });
    assert.equal(done.beats[0]?.done, true);

    const second = writing.createScene({
      projectId: detail.project.id,
      chapterId: detail.chapters[0]!.id,
      title: '第二场',
    });
    const sceneIds = second.scenes.map((item) => item.id);
    assert.ok(sceneIds.length >= 2);
    const reordered = writing.reorder({
      projectId: detail.project.id,
      entity: 'scene',
      ids: [...sceneIds].reverse(),
    });
    assert.equal(reordered.scenes[0]?.id, sceneIds.at(-1));

    const rootChapter = writing.createChapter({
      projectId: detail.project.id,
      partId: null,
      title: '未分卷的一章',
    });
    assert.equal(rootChapter.chapters.some((chapter) => chapter.partId === null && chapter.title === '未分卷的一章'), true);
  });
});

test('写作：卷/章/场景删除守卫，以及 Markdown 导出', () => {
  withStores((writing, dir) => {
    const detail = writing.createProject({ title: '导出测试', kind: 'essay' });
    const chapter = detail.chapters[0];
    const scene = detail.scenes[0];
    assert.ok(chapter && scene);
    writing.saveScene({ id: scene.id, contentMd: '正文第一段。\n\n正文第二段。' });

    assert.throws(() => writing.deleteChapter(chapter.id), /还有场景/);
    const part = writing.createPart({ projectId: detail.project.id, title: '第一卷' });
    const partId = part.parts[0]?.id;
    assert.ok(partId);
    writing.createChapter({
      projectId: detail.project.id,
      partId,
      title: '卷内的一章',
    });
    assert.throws(() => writing.deletePart(partId), /还有章节/);

    const exported = writing.exportProject({
      projectId: detail.project.id,
      format: 'markdown-dir',
    });
    assert.ok(fs.existsSync(path.join(exported.path, 'index.md')));
    assert.ok(exported.files.some((file) => file.endsWith('.md')));
    const all = exported.files.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
    assert.match(all, /导出测试/);
    assert.match(all, /正文第一段/);

    const single = writing.exportProject({
      projectId: detail.project.id,
      format: 'markdown-single',
    });
    assert.equal(single.files.length, 1);
    assert.match(fs.readFileSync(single.files[0]!, 'utf8'), /正文第二段/);

    const txt = writing.exportProject({ projectId: detail.project.id, format: 'txt' });
    assert.match(fs.readFileSync(txt.files[0]!, 'utf8'), /正文第一段/);
    assert.ok(fs.existsSync(path.join(dir, 'exports', 'writing')));
  });
});

test('写作：删作品按 project_id 清理，不影响另一本', () => {
  withStores((writing) => {
    const a = writing.createProject({ title: 'A' });
    const b = writing.createProject({ title: 'B' });
    writing.saveScene({ id: a.scenes[0]!.id, contentMd: 'A 的内容' });
    writing.saveScene({ id: b.scenes[0]!.id, contentMd: 'B 的内容' });
    const after = writing.deleteProject(a.project.id);
    assert.equal(after.projects.length, 1);
    assert.throws(() => writing.getProject(a.project.id), /没有找到/);
    const freshB = writing.getProject(b.project.id);
    assert.equal(freshB.scenes[0]?.contentMd, 'B 的内容');
  });
});
