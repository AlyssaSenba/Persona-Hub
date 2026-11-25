import type {
  WritingAiInput,
  WritingCodexSnapshot,
  WritingProjectDetail,
} from '../src/shared/types.ts';

export interface WritingAiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function clip(value: string, max: number): string {
  const text = String(value ?? '').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function modeInstruction(mode: WritingAiInput['mode']): string {
  if (mode === 'brainstorm') {
    return [
      '模式：头脑风暴。',
      '给 3–5 个真正不同的后续方向/冲突/人物选择，每个 2–4 句，说明它会改变什么。',
      '允许大胆，但必须贴合已经出现的人设、关系和伏笔；不要替作者定稿。',
    ].join('\n');
  }
  return [
    '模式：评论/修改建议。',
    '只围绕当前场景，指出具体的段落、节奏、视角、对话、人物动机问题；引用短句作依据。',
    '给 3–6 条可执行建议；如果用户要求示例，只给一小段示范，不要重写整场，也不要直接改文件。',
  ].join('\n');
}

/** 只保留最近 6 条合法 turn；坏 role/空内容直接丢掉，单条截 2000 字。 */
export function writingAiHistoryMessages(
  history: WritingAiInput['history'],
): WritingAiMessage[] {
  if (!Array.isArray(history)) return [];
  const turns: WritingAiMessage[] = [];
  for (const turn of history) {
    if (!turn || (turn.role !== 'user' && turn.role !== 'assistant')) continue;
    if (typeof turn.content !== 'string') continue;
    const content = clip(turn.content, 2000);
    if (!content) continue;
    turns.push({ role: turn.role, content });
  }
  return turns.slice(-6);
}

/** 只组装当前作品、当前场景的上下文；不读取其他作品、聊天记忆或随记。 */
export function buildWritingAiMessages(
  detail: WritingProjectDetail,
  codex: WritingCodexSnapshot,
  input: WritingAiInput,
): WritingAiMessage[] {
  const scene = detail.scenes.find((item) => item.id === input.sceneId) ?? detail.scenes[0];
  if (!scene) throw new Error('这个作品还没有场景，先写一点再来。');
  const index = detail.scenes.findIndex((item) => item.id === scene.id);
  const chapter = detail.chapters.find((item) => item.id === scene.chapterId);
  const previous = index > 0 ? detail.scenes[index - 1] : null;
  const beats = detail.beats.filter((beat) => beat.sceneId === scene.id);
  const linked = new Set(
    codex.links.filter((link) => link.sceneId === scene.id).map((link) => link.entryId),
  );
  const bodyText = `${scene.title}\n${scene.synopsis}\n${scene.contentMd}`;
  const entries = codex.entries
    .filter(
      (entry) =>
        linked.has(entry.id) ||
        [entry.name, ...entry.aliases].some((name) => name && bodyText.includes(name)),
    )
    .slice(0, 8);

  const context = [
    `作品：《${detail.project.title}》（${detail.project.kind}）`,
    detail.project.summary ? `作品简介：${clip(detail.project.summary, 800)}` : '',
    chapter ? `章：${chapter.title}` : '',
    chapter?.synopsis ? `章梗概：${clip(chapter.synopsis, 1200)}` : '',
    previous ? `前一场：${previous.title}｜${clip(previous.synopsis, 900)}` : '',
    `当前场景：${scene.title}`,
    scene.synopsis ? `场景梗概：${clip(scene.synopsis, 1200)}` : '',
    scene.notes ? `场景备注/演出提示：\n${clip(scene.notes, 1800)}` : '',
    beats.length
      ? `节拍：\n${beats.map((beat) => `- [${beat.done ? 'x' : ' '}] ${beat.text}`).join('\n')}`
      : '节拍：无',
    entries.length
      ? `本场相关设定（只来自本作品 Codex）：\n${entries
          .map(
            (entry) =>
              `- ${entry.name}（${entry.kind}）${entry.summary ? `：${clip(entry.summary, 300)}` : ''}${
                entry.details ? `\n  ${clip(entry.details, 700)}` : ''
              }`,
          )
          .join('\n')}`
      : '本场相关设定：未关联/未命中 Codex 条目。',
    '',
    '当前场景正文（只用于本次评论，不要整段复述）：',
    '<<<',
    clip(scene.contentMd, 14000) || '（还没写正文）',
    '>>>',
    input.prompt?.trim() ? `\n作者这次的请求：${clip(input.prompt, 2000)}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const system = [
    '你是中文写作搭档，只服务当前这一本作品、当前这一场。',
    '你看到的正文是作者私下的草稿；不要声称看过其他作品、全局聊天、用户记忆或随记。',
    '不要修改文件，不要输出“已保存”，只给评论/讨论；用中文，具体、克制、可执行。',
    modeInstruction(input.mode),
  ].join('\n\n');

  return [
    { role: 'system', content: system },
    ...writingAiHistoryMessages(input.history),
    { role: 'user', content: context },
  ];
}
