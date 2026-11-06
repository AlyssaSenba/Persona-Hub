import type {
  LanguageId,
  LanguageOutputFeedback,
  LanguageOutputFix,
  LanguageOutputPrompt,
} from '../src/shared/types.ts';

/**
 * “输出本”的题目与反馈解析。
 *
 * 和阅读/写作不同，这里的目标不是考试评分，而是让用户每天用目标语言
 * 说/写 3–5 句，AI 只挑 1–3 个最值得改的地方，避免一次改十处让人放弃。
 */

const EN_PROMPTS: Array<Omit<LanguageOutputPrompt, 'id' | 'language'>> = [
  {
    title: '今天做了什么',
    prompt: 'Write or say three sentences about what you did today. Use the past tense.',
    tips: ['先写事实，再写感受', '至少用两个今天复习过的词'],
    minWords: 20,
  },
  {
    title: '我的通勤',
    prompt: 'Describe your commute to work or school in 3–5 sentences. How long does it take? What do you usually do on the way?',
    tips: ['用 usually / sometimes / never', '可以写交通方式、时间、路上做的事'],
    minWords: 30,
  },
  {
    title: '退款或换货',
    prompt: 'You bought a shirt but it is too small. Write a short message to the shop asking for a refund or an exchange.',
    tips: ['说明原因', '写清你想要退款还是换货', '保持礼貌'],
    minWords: 30,
  },
  {
    title: '约朋友周末',
    prompt: 'Invite a friend to do something this weekend. Suggest a time and a place, and ask if they are free.',
    tips: ['用 Would you like to…? / Are you free…?', '给出两个时间选项'],
    minWords: 25,
  },
  {
    title: '我最喜欢的一道菜',
    prompt: 'Describe your favorite dish. What is it, how is it made, and why do you like it?',
    tips: ['用 first / then / finally 说步骤', '写一点个人回忆'],
    minWords: 35,
  },
  {
    title: '最近学到的东西',
    prompt: 'Write about one thing you learned recently. It can be a word, a skill, or a small fact.',
    tips: ['用 I learned that… / I found out…', '说明它为什么让你印象深'],
    minWords: 30,
  },
  {
    title: '我的房间',
    prompt: 'Describe your room. What is in it, where is everything, and what do you like about it?',
    tips: ['用 there is / there are', '用 next to / across from / on the left'],
    minWords: 30,
  },
  {
    title: '一件烦心事',
    prompt: 'Describe something that annoyed you this week. What happened, and what did you do about it?',
    tips: ['先讲发生了什么，再讲你的反应', '用过去时'],
    minWords: 30,
  },
  {
    title: '推荐一部电影',
    prompt: 'Recommend a movie or a show to a friend. What is it about, and why should they watch it?',
    tips: ['不要只写“很好看”', '给一个具体场景或理由'],
    minWords: 30,
  },
  {
    title: '我的工作/学习日常',
    prompt: 'Describe a normal day at work or school. What do you do first, and what takes most of your time?',
    tips: ['用 usually / after that / before', '写一个最忙的时段'],
    minWords: 35,
  },
  {
    title: '一次旅行',
    prompt: 'Write about a trip you remember. Where did you go, who was with you, and what happened?',
    tips: ['用一般过去时', '写一个具体细节，不要只写“很好玩”'],
    minWords: 35,
  },
  {
    title: '下周计划',
    prompt: 'Write about your plans for next week. What will you do, and what do you need to prepare?',
    tips: ['用 I’m going to / I need to', '至少写三件事'],
    minWords: 30,
  },
];

const JA_PROMPTS: Array<Omit<LanguageOutputPrompt, 'id' | 'language'>> = [
  {
    title: '自己紹介',
    prompt: '日本語で自己紹介をしてください。名前、仕事か学生か、好きなことを書いてください。',
    tips: ['〜です / 〜ます 结尾', '至少 3 句'],
    minWords: 20,
  },
  {
    title: '今日したこと',
    prompt: '今日したことを三つ書いてください。朝、昼、夜で分けてもいいです。',
    tips: ['用过去时 〜ました', '加一个时间词：朝/昼/夜'],
    minWords: 25,
  },
  {
    title: '好きな食べ物',
    prompt: '好きな食べ物と、その理由を書いてください。',
    tips: ['〜が好きです / 〜からです', '写一个具体的味道或回忆'],
    minWords: 25,
  },
  {
    title: '週末の予定',
    prompt: '今週末の予定を書いてください。何をしますか。誰と一緒ですか。',
    tips: ['〜ます / 〜ません', '用 〜と一緒に'],
    minWords: 25,
  },
  {
    title: '私の部屋',
    prompt: '自分の部屋について書いてください。何がありますか。どこにありますか。',
    tips: ['〜があります / 〜は〜にあります', '用 隣/上/下'],
    minWords: 25,
  },
  {
    title: '好きな映画',
    prompt: '好きな映画やアニメについて書いてください。どんな話ですか。なぜ好きですか。',
    tips: ['〜は〜の話です', '不要只写“面白い”'],
    minWords: 30,
  },
  {
    title: '毎日の生活',
    prompt: '毎日の生活を書いてください。何時に起きますか。何をしますか。',
    tips: ['〜時に起きます', '用 それから / 後で'],
    minWords: 30,
  },
  {
    title: '旅行',
    prompt: '行きたい場所か、行ったことがある場所について書いてください。',
    tips: ['行きたいです / 行きました', '写一个具体理由'],
    minWords: 30,
  },
  {
    title: '友達を誘う',
    prompt: '友達を映画か食事に誘ってください。時間と場所も書いてください。',
    tips: ['〜ませんか / 〜ましょう', '用 〜時に'],
    minWords: 25,
  },
  {
    title: '買い物',
    prompt: '最近買った物について書いてください。いくらでしたか。なぜ買いましたか。',
    tips: ['〜を買いました', '用 〜から'],
    minWords: 25,
  },
  {
    title: '天気',
    prompt: '今日の天気と、その日にしたいことを書いてください。',
    tips: ['〜はいい天気です', '用 〜たら / 〜ので'],
    minWords: 25,
  },
  {
    title: '日本語を勉強する理由',
    prompt: '日本語を勉強する理由を書いてください。これから何をしたいですか。',
    tips: ['〜たいです / 〜からです', '写一个具体目标'],
    minWords: 30,
  },
];

export function listOutputPrompts(language: LanguageId): LanguageOutputPrompt[] {
  const source = language === 'ja' ? JA_PROMPTS : EN_PROMPTS;
  return source.map((prompt, index) => ({
    ...prompt,
    id: `${language}-out-${String(index + 1).padStart(2, '0')}`,
    language,
  }));
}

/** 每天的题按日期轮换；variant 用于“换一题”。 */
export function pickOutputPrompt(
  language: LanguageId,
  variant = 0,
  now = new Date(),
): LanguageOutputPrompt {
  const prompts = listOutputPrompts(language);
  if (!prompts.length) throw new Error('没有可用的输出题目。');
  const day = Math.floor(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000,
  );
  const index = (day + Math.max(0, Math.round(variant))) % prompts.length;
  return prompts[index];
}

export function normalizeOutputPrompt(
  value: unknown,
  language: LanguageId,
): LanguageOutputPrompt | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const prompt = String(raw.prompt ?? '').trim().slice(0, 2000);
  if (!prompt) return null;
  return {
    id: String(raw.id ?? `${language}-out-custom`).slice(0, 60),
    language,
    title: String(raw.title ?? '自定义题目').trim().slice(0, 80) || '自定义题目',
    prompt,
    tips: Array.isArray(raw.tips)
      ? raw.tips.map((tip) => String(tip).trim().slice(0, 120)).filter(Boolean).slice(0, 5)
      : [],
    minWords: Math.max(10, Math.min(500, Number(raw.minWords) || 20)),
  };
}

export function outputPromptForModel(
  prompt: LanguageOutputPrompt,
  text: string,
): { system: string; user: string } {
  return {
    system: [
      '你是语言学习陪练，正在批改一段短输出（不是考试作文）。',
      '只输出一个 JSON 对象，不要 markdown 代码块，不要解释。',
      'JSON 结构：',
      '{"corrected":"改后的完整文本","praise":["中文，最多2条"],"fixes":[{"original":"原句","suggestion":"改后","reason":"中文原因"}]}',
      '要求：',
      '- 只改 1–3 个最影响表达的地方，不要整篇重写，不要改用户的口吻和观点。',
      '- original 必须摘自原文；suggestion 是可直接替换的说法。',
      '- 如果原文已经很好，fixes 可以为空，但 corrected 仍要给出一版自然的文本。',
      '- praise 用中文，具体说哪里做得好，不要说“很棒”这种空话。',
      '- 日语输出时，解释用中文，修改保留日语。',
    ].join('\n'),
    user: [
      `题目：${prompt.prompt}`,
      `学习者语言：${prompt.language === 'ja' ? '日语' : '英语'}`,
      '学习者原文：',
      text,
    ].join('\n'),
  };
}

function text(value: unknown, max: number): string {
  return String(value ?? '').trim().slice(0, max);
}

export function parseOutputFeedback(raw: string): LanguageOutputFeedback {
  const cleaned = String(raw ?? '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('模型没有返回可解析的 JSON。');
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  }
  const data = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
  const corrected = text(data.corrected, 4000);
  const praise = Array.isArray(data.praise)
    ? data.praise.map((item) => text(item, 200)).filter(Boolean).slice(0, 3)
    : [];
  const fixes: LanguageOutputFix[] = (Array.isArray(data.fixes) ? data.fixes : [])
    .slice(0, 5)
    .map((item) => {
      const fix = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        original: text(fix.original, 300),
        suggestion: text(fix.suggestion, 300),
        reason: text(fix.reason, 300),
      };
    })
    .filter((fix) => fix.original && fix.suggestion);
  if (!corrected && !fixes.length && !praise.length) {
    throw new Error('模型没有给出可用的批改，请再提交一次。');
  }
  return { corrected, praise, fixes };
}
