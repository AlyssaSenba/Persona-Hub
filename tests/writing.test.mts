import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MemoryStore } from '../server/memory.ts';
import { WritingStore } from '../server/writing-store.ts';
import { countWritingWords } from '../src/shared/writing.ts';
import { searchWritingDetail } from '../src/shared/writingSearch.ts';
import { buildWritingAiMessages } from '../server/writing-ai.ts';
import { processMemoryEvent } from '../server/memory-worker.ts';
import { writingModule } from '../server/modules/writing.ts';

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

    writing.saveScene({
      id: sceneA.id,
      contentMd: '你好 world\n\n第二段',
      fontRanges: [
        { from: 0, to: 2, size: 20 },
        { from: 3, to: 8, size: 24 },
      ],
    });
    const ranged = writing.getProject(a.project.id).scenes[0];
    assert.deepEqual(ranged?.fontRanges, [
      { from: 0, to: 2, size: 20 },
      { from: 3, to: 8, size: 24 },
    ]);
    writing.saveScene({ id: sceneA.id, contentMd: '你好 world\n\n第二段' });
    assert.equal(writing.getProject(a.project.id).scenes[0]?.fontRanges.length, 2);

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

test('写作：场景可跨章移动、章可跨卷移动，非法父级被拒', () => {
  withStores((writing) => {
    const detail = writing.createProject({ title: '移动测试' });
    const firstChapter = detail.chapters[0]!;
    const withSecondScene = writing.createScene({
      projectId: detail.project.id,
      chapterId: firstChapter.id,
      title: '要移动的场景',
    });
    const movedScene = withSecondScene.scenes.find((scene) => scene.title === '要移动的场景')!;
    writing.saveScene({ id: movedScene.id, contentMd: '正文不能丢。' });

    const withSecondChapter = writing.createChapter({
      projectId: detail.project.id,
      partId: null,
      title: '第二章',
    });
    const secondChapter = withSecondChapter.chapters.find((chapter) => chapter.title === '第二章')!;
    const withTargetScene = writing.createScene({
      projectId: detail.project.id,
      chapterId: secondChapter.id,
      title: '第二章第一场',
    });
    const targetScene = withTargetScene.scenes.find((scene) => scene.title === '第二章第一场')!;
    assert.ok(targetScene);

    // 场跨章：movedScene 插到第二章第一场之前
    const moved = writing.reorder({
      projectId: detail.project.id,
      entity: 'scene',
      ids: [movedScene.id, targetScene.id],
      parentId: secondChapter.id,
    });
    const movedAfter = moved.scenes.find((scene) => scene.id === movedScene.id)!;
    assert.equal(movedAfter.chapterId, secondChapter.id);
    assert.equal(movedAfter.contentMd.includes('正文不能丢'), true);
    assert.deepEqual(
      moved.scenes.filter((scene) => scene.chapterId === secondChapter.id).map((scene) => scene.id),
      [movedScene.id, targetScene.id],
    );
    assert.equal(moved.scenes.filter((scene) => scene.chapterId === firstChapter.id).length, 1);

    // 章跨卷：第二章移进新建的卷，再移回未分卷
    const withPart = writing.createPart({ projectId: detail.project.id, title: '第一卷' });
    const part = withPart.parts[0]!;
    const inPart = writing.reorder({
      projectId: detail.project.id,
      entity: 'chapter',
      ids: [secondChapter.id],
      parentId: part.id,
    });
    assert.equal(inPart.chapters.find((chapter) => chapter.id === secondChapter.id)?.partId, part.id);
    const backToRoot = writing.reorder({
      projectId: detail.project.id,
      entity: 'chapter',
      ids: [secondChapter.id],
      parentId: null,
    });
    assert.equal(
      backToRoot.chapters.find((chapter) => chapter.id === secondChapter.id)?.partId,
      null,
    );

    // 非法：场景不能没有章；part 不能换父级
    assert.throws(
      () =>
        writing.reorder({
          projectId: detail.project.id,
          entity: 'scene',
          ids: [movedScene.id],
          parentId: null,
        }),
      /场景必须属于某一章/,
    );
    assert.throws(
      () => writing.reorder({ projectId: detail.project.id, entity: 'part', ids: [part.id], parentId: null }),
      /只有章可以换卷/,
    );

    // 跨作品的父级被拒
    const other = writing.createProject({ title: '另一本' });
    const otherChapter = other.chapters[0]!;
    const otherPart = writing.createPart({ projectId: other.project.id, title: '别的卷' }).parts[0]!;
    assert.throws(
      () =>
        writing.reorder({
          projectId: detail.project.id,
          entity: 'scene',
          ids: [movedScene.id],
          parentId: otherChapter.id,
        }),
      /目标章不属于这本作品/,
    );
    assert.throws(
      () =>
        writing.reorder({
          projectId: detail.project.id,
          entity: 'chapter',
          ids: [secondChapter.id],
          parentId: otherPart.id,
        }),
      /目标卷不属于这本作品/,
    );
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

    // 范围导出（2.154）：章范围只写这一章的场；场景范围只写一场。
    const chapterScoped = writing.exportProject({
      projectId: detail.project.id,
      format: 'markdown-dir',
      scope: { kind: 'chapter', id: chapter.id },
    });
    assert.ok(chapterScoped.path.includes(chapter.title));
    assert.equal(
      chapterScoped.files.filter((file) => file.endsWith('.md') && !file.endsWith('index.md')).length,
      1,
    );
    const indexText = fs.readFileSync(path.join(chapterScoped.path, 'index.md'), 'utf8');
    assert.match(indexText, /范围：/);
    assert.match(indexText, new RegExp(chapter.title));
    assert.doesNotMatch(indexText, /卷内的一章/);

    const sceneScoped = writing.exportProject({
      projectId: detail.project.id,
      format: 'markdown-single',
      scope: { kind: 'scene', id: scene.id },
    });
    assert.equal(sceneScoped.files.length, 1);
    assert.ok(sceneScoped.path.includes(scene.title));
    assert.match(fs.readFileSync(sceneScoped.files[0]!, 'utf8'), /正文第二段/);

    const other = writing.createProject({ title: '别的书' });
    assert.throws(
      () =>
        writing.exportProject({
          projectId: detail.project.id,
          format: 'txt',
          scope: { kind: 'chapter', id: other.chapters[0]!.id },
        }),
      /不属于这本作品/,
    );
    assert.throws(
      () =>
        writing.exportProject({
          projectId: detail.project.id,
          format: 'txt',
          scope: { kind: 'scene', id: 'missing-scene' },
        }),
      /场景/,
    );
  });
});

test('写作：Codex、情节线、状态标签按 project_id 隔离', () => {
  withStores((writing) => {
    const a = writing.createProject({ title: '规划测试' });
    const b = writing.createProject({ title: '另一本规划' });
    const chapter = a.chapters[0]!;
    const scene = a.scenes[0]!;

    const tagged = writing.updateChapter({ id: chapter.id, tags: ['主线', '雨夜'] });
    assert.deepEqual(tagged.chapters[0]?.tags, ['主线', '雨夜']);
    assert.equal(tagged.chapters[0]?.status, 'draft');
    const sceneTagged = writing.updateScene({ id: scene.id, tags: ['POV'], status: 'revised' });
    assert.deepEqual(sceneTagged.scenes[0]?.tags, ['POV']);
    assert.equal(sceneTagged.scenes[0]?.status, 'revised');

    const codex = writing.createCodexEntry({
      projectId: a.project.id,
      kind: 'character',
      name: '白意岚',
      aliases: ['Lucien'],
      summary: '美术生',
    });
    assert.equal(codex.entries.length, 1);
    assert.equal(codex.entries[0]?.kind, 'character');
    assert.deepEqual(codex.entries[0]?.aliases, ['Lucien']);
    const location = writing.createCodexEntry({
      projectId: a.project.id,
      kind: 'location',
      name: '巴黎',
    });
    const locationId = location.entries.find((entry) => entry.name === '巴黎')!.id;
    const linked = writing.createCodexRelation({
      projectId: a.project.id,
      fromId: codex.entries[0]!.id,
      toId: locationId,
      kind: '所在地',
    });
    assert.equal(linked.relations.length, 1);
    const sceneLinked = writing.linkCodexScene({
      projectId: a.project.id,
      entryId: codex.entries[0]!.id,
      sceneId: scene.id,
      role: 'pov',
    });
    assert.equal(sceneLinked.links[0]?.role, 'pov');
    assert.equal(writing.codexSnapshot(b.project.id).entries.length, 0);

    const plot = writing.createPlotline({
      projectId: a.project.id,
      title: '雨伞伏笔',
      kind: 'sub',
    });
    const lineId = plot.plotlines[0]!.id;
    const event = writing.createPlotEvent({
      projectId: a.project.id,
      plotlineId: lineId,
      sceneId: scene.id,
      title: '第一次见黑伞',
      status: 'active',
    });
    assert.equal(event.events[0]?.sceneId, scene.id);
    assert.equal(event.events[0]?.chapterId, chapter.id);
    assert.equal(writing.plotSnapshot(b.project.id).plotlines.length, 0);

    const deleted = writing.deleteCodexEntry(codex.entries[0]!.id);
    assert.equal(deleted.entries.length, 1);
    assert.equal(deleted.relations.length, 0);
    assert.equal(deleted.links.length, 0);

    writing.deleteProject(a.project.id);
    assert.equal(writing.codexSnapshot(b.project.id).entries.length, 0);
  });
});

test('写作：本作品搜索命中正文/标题，不串作品', () => {
  withStores((writing) => {
    const a = writing.createProject({ title: '搜索 A' });
    const b = writing.createProject({ title: '搜索 B' });
    const scene = a.scenes[0];
    assert.ok(scene);
    writing.saveScene({ id: scene.id, contentMd: '雨夜里他握住黑伞。\n\n第二段' });
    writing.updateScene({ id: scene.id, title: '独特标题' });

    const bodyHits = searchWritingDetail(writing.getProject(a.project.id), '黑伞');
    assert.equal(bodyHits.length, 1);
    assert.equal(bodyHits[0]?.where, 'body');
    assert.equal(bodyHits[0]?.sceneId, scene.id);

    const titleHits = searchWritingDetail(writing.getProject(a.project.id), '独特');
    assert.equal(titleHits.some((hit) => hit.where === 'title'), true);
    assert.equal(searchWritingDetail(writing.getProject(b.project.id), '黑伞').length, 0);
  });
});

test('写作：每日字数目标与阅读输入按 project_id 隔离', () => {
  withStores((writing) => {
    const a = writing.createProject({ title: '统计 A', dailyGoal: 2 });
    const b = writing.createProject({ title: '统计 B' });
    const scene = a.scenes[0];
    assert.ok(scene);
    writing.saveScene({ id: scene.id, contentMd: '一二三' });

    const stats = writing.stats(a.project.id);
    assert.equal(stats.dailyGoal, 2);
    assert.equal(stats.todayWords, 3);
    assert.equal(stats.todayGoalMet, true);
    assert.equal(stats.streak, 1);
    assert.equal(writing.stats(b.project.id).todayWords, 0);
    assert.match(writing.summaryLines().join('\n'), /今日写《统计 A》3 字/);

    const created = writing.createReading({
      projectId: a.project.id,
      title: '一本参考书',
      author: '某人',
      excerpt: '摘一句',
      why: '有用',
    });
    assert.equal(created.readings.length, 1);
    assert.equal(created.readings[0]?.status, 'reading');
    const updated = writing.updateReading({
      id: created.readings[0]!.id,
      status: 'done',
      reflection: '读完了',
    });
    assert.equal(updated.readings[0]?.status, 'done');
    assert.equal(updated.readings[0]?.reflection, '读完了');
    assert.equal(writing.readingSnapshot(b.project.id).readings.length, 0);

    writing.deleteProject(a.project.id);
    assert.throws(() => writing.readingSnapshot(a.project.id), /没有找到/);
  });
});

test('写作：AI 上下文只含当前作品/场景', () => {
  withStores((writing) => {
    const a = writing.createProject({ title: 'AI 作品 A' });
    const b = writing.createProject({ title: 'AI 作品 B' });
    const sceneA = a.scenes[0];
    const sceneB = b.scenes[0];
    assert.ok(sceneA && sceneB);
    writing.saveScene({ id: sceneA.id, contentMd: '这是 A 的专属正文。' });
    writing.saveScene({ id: sceneB.id, contentMd: '这是 B 的专属正文。' });
    const messages = buildWritingAiMessages(
      writing.getProject(a.project.id),
      writing.codexSnapshot(a.project.id),
      { projectId: a.project.id, sceneId: sceneA.id, mode: 'review', prompt: '看节奏' },
    );
    const user = messages.find((message) => message.role === 'user')?.content ?? '';
    assert.match(user, /A 的专属正文/);
    assert.doesNotMatch(user, /B 的专属正文/);
    assert.match(messages[0]?.content ?? '', /不要声称看过其他作品/);
  });
});

test('写作：AI 多轮历史只带最近 6 条，坏 role/空内容被丢掉', () => {
  withStores((writing) => {
    const a = writing.createProject({ title: '多轮作品' });
    const scene = a.scenes[0];
    assert.ok(scene);
    const history: Array<{ role: string; content: string }> = [
      { role: 'system', content: '不该出现' },
      { role: 'user', content: '第一问' },
      { role: 'assistant', content: '' },
      { role: 'user', content: '第二问' },
      { role: 'assistant', content: '第二答' },
      { role: 'user', content: '第三问' },
      { role: 'assistant', content: '第三答' },
      { role: 'user', content: '第四问' },
      { role: 'assistant', content: '第四答' },
      { role: 'user', content: '第五问' },
      { role: 'assistant', content: 'x'.repeat(2500) },
    ];
    const messages = buildWritingAiMessages(
      writing.getProject(a.project.id),
      writing.codexSnapshot(a.project.id),
      {
        projectId: a.project.id,
        sceneId: scene.id,
        mode: 'review',
        prompt: '继续',
        history: history as never,
      },
    );
    assert.deepEqual(
      messages.map((message) => message.role),
      ['system', 'user', 'assistant', 'user', 'assistant', 'user', 'assistant', 'user'],
    );
    assert.equal(messages[1]?.content, '第三问');
    assert.equal(messages.at(-2)?.content.length, 2001);
    assert.ok(messages.at(-2)?.content.endsWith('…'));
    assert.doesNotMatch(messages.map((message) => message.content).join('\n'), /不该出现/);
  });
});

test('写作：每日汇总进 rooms/writing，同作品同日只更新一张', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-writing-memory-'));
  const memory = new MemoryStore(dir);
  try {
    const event = {
      id: 'writing-event-1',
      module: writingModule.id,
      kind: 'writing.daily',
      namespace: writingModule.namespace,
      occurredAt: new Date().toISOString(),
      status: 'pending' as const,
      attempts: 0,
      createdAt: new Date().toISOString(),
      payload: {
        projectId: 'project-a',
        projectTitle: '测试书',
        day: '2026-11-24',
        todayWords: 500,
        totalWords: 12000,
        streak: 2,
        dailyGoal: 500,
        sceneTitle: '第一场',
        chapterTitle: '第一章',
      },
    };
    processMemoryEvent(memory, event);
    const first = memory.listCards().filter((card) => card.module === 'writing');
    assert.equal(first.length, 1);
    assert.equal(first[0]?.namespace, 'rooms/writing');
    assert.equal(first[0]?.status, 'active');
    assert.match(first[0]?.text ?? '', /今天 500 字/);
    processMemoryEvent(memory, {
      ...event,
      id: 'writing-event-2',
      payload: { ...event.payload, todayWords: 900 },
    });
    const second = memory.listCards().filter((card) => card.module === 'writing');
    assert.equal(second.length, 1);
    assert.match(second[0]?.text ?? '', /今天 900 字/);
  } finally {
    memory.connection.close();
  }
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

test('写作：作品随记增删改，只属于当前作品', () => {
  withStores((writing) => {
    const a = writing.createProject({ title: '随记 A' });
    const b = writing.createProject({ title: '随记 B' });
    const created = writing.createNote({
      projectId: a.project.id,
      text: '这一章要让雨一直下',
      tags: '氛围,雨',
    });
    assert.equal(created.notes.length, 1);
    assert.equal(created.notes[0]?.tags, '氛围,雨');
    assert.equal(writing.notesSnapshot(b.project.id).notes.length, 0);

    const updated = writing.updateNote({
      id: created.notes[0]!.id,
      text: '这一章要让雨一直下，直到告白',
    });
    assert.equal(updated.notes[0]?.text, '这一章要让雨一直下，直到告白');
    assert.equal(updated.notes[0]?.tags, '氛围,雨');

    assert.throws(
      () => writing.createNote({ projectId: a.project.id, text: '   ' }),
      /随记不能是空的/,
    );

    writing.deleteNote(created.notes[0]!.id);
    assert.equal(writing.notesSnapshot(a.project.id).notes.length, 0);

    writing.createNote({ projectId: a.project.id, text: '删除作品时一起清' });
    writing.deleteProject(a.project.id);
    assert.throws(() => writing.notesSnapshot(a.project.id), /没有找到/);
  });
});
