import { randomUUID } from 'node:crypto';
import type {
  LanguageReadingExercise,
  LanguageReadingLevel,
  LanguageReadingQuestion,
  LanguageWritingFeedback,
  LanguageWritingPrompt,
  LanguageWritingScores,
} from '../src/shared/types.ts';

/**
 * 阅读/写作练习的“题目构建 + 模型输出解析”。
 *
 * 模型调用留在 index.mts（那里有 Key、预算和用量记账）；这里只做纯函数，
 * 方便单测，也让没配 Key 时能退回内置短文。
 */

const LEVELS: LanguageReadingLevel[] = ['A2', 'B1', 'B2'];

export function normalizeReadingLevel(value: unknown): LanguageReadingLevel {
  return LEVELS.includes(value as LanguageReadingLevel) ? (value as LanguageReadingLevel) : 'B1';
}

function decodeJson(raw: string): unknown {
  const cleaned = String(raw ?? '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('模型没有返回可解析的 JSON。');
    return JSON.parse(cleaned.slice(start, end + 1));
  }
}

function text(value: unknown, max: number): string {
  return String(value ?? '').trim().slice(0, max);
}

/** 阅读生成提示：只要 JSON，题目答案用 0-based 下标。 */
export function readingPrompt(level: LanguageReadingLevel): {
  system: string;
  user: string;
} {
  return {
    system: [
      '你是英语阅读老师，为中文母语的英语学习者出题。',
      '只输出一个 JSON 对象，不要 markdown 代码块，不要解释。',
      'JSON 结构：',
      '{"title":"英文标题","passage":"英文短文","questions":[{"prompt":"英文题干","options":["A","B","C","D"],"answer":0,"explanation":"中文解析"}]}',
      '要求：',
      '- passage 120–180 词，语言自然，难度贴合 CEFR 等级；不要出现中文。',
      '- 正好 3 道单选题，每题 4 个选项；answer 是正确选项的 0-based 下标。',
      '- 题目考主旨、细节、词义/推断；解析用中文，一句话说清依据。',
      '- 不要重复使用常见鸡汤文；不要编造真实人物或数据。',
    ].join('\n'),
    user: `请生成一篇 CEFR ${level} 的英语短文阅读练习。`,
  };
}

export function parseReading(raw: string, level: LanguageReadingLevel): LanguageReadingExercise {
  const data = decodeJson(raw) as {
    title?: unknown;
    passage?: unknown;
    questions?: unknown;
  };
  const title = text(data.title, 120);
  const passage = text(data.passage, 4000);
  if (!title || !passage) throw new Error('模型返回的短文不完整，请再生成一次。');
  const rawQuestions = Array.isArray(data.questions) ? data.questions : [];
  const questions: LanguageReadingQuestion[] = rawQuestions
    .slice(0, 4)
    .map((item) => {
      const question = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const options = Array.isArray(question.options)
        ? question.options.map((option) => text(option, 200)).filter(Boolean).slice(0, 4)
        : [];
      const answer = Number(question.answer);
      return {
        prompt: text(question.prompt, 300),
        options,
        answer: Number.isInteger(answer) && answer >= 0 && answer < options.length ? answer : 0,
        explanation: text(question.explanation, 500),
      };
    })
    .filter((question) => question.prompt && question.options.length >= 2);
  if (questions.length < 2) throw new Error('模型没有给出足够的阅读题，请再生成一次。');
  return {
    id: randomUUID(),
    title,
    passage,
    level,
    questions,
    source: 'model',
    createdAt: new Date().toISOString(),
  };
}

/** 判分：没选的题算错，保留用户选择和解析，方便回看。 */
export function checkReading(
  exercise: LanguageReadingExercise,
  answers: Array<number | null>,
): {
  exercise: LanguageReadingExercise;
  score: number;
  total: number;
  items: Array<{
    prompt: string;
    options: string[];
    answer: number;
    chosen: number | null;
    correct: boolean;
    explanation: string;
  }>;
} {
  const items = exercise.questions.map((question, index) => {
    const raw = answers[index];
    const chosen =
      Number.isInteger(raw) && Number(raw) >= 0 && Number(raw) < question.options.length
        ? Number(raw)
        : null;
    return {
      prompt: question.prompt,
      options: [...question.options],
      answer: question.answer,
      chosen,
      correct: chosen === question.answer,
      explanation: question.explanation,
    };
  });
  return {
    exercise,
    score: items.filter((item) => item.correct).length,
    total: items.length,
    items,
  };
}

const BUILTIN_READINGS: Array<{  title: string;
  level: LanguageReadingLevel;
  passage: string;
  questions: Array<Omit<LanguageReadingQuestion, 'answer'> & { answer: number }>;
}> = [
  {
    title: 'The Quiet Power of Sleep',
    level: 'B1',
    passage:
      'For a long time, sleep looked like wasted time. If you were asleep, you could not work, study, or answer messages. Scientists now think the opposite. During sleep, the brain sorts the day’s experiences and moves important information into long-term memory. It also clears away waste that builds up while we are awake.\n\nA lack of sleep does more than make you tired. In one experiment, students who slept for only five hours remembered far fewer new words than those who slept for eight. They also had more trouble stopping themselves from checking their phones. The effect was not permanent, but it was clear.\n\nThe good news is that sleep is not a luxury you have to earn. A regular bedtime, a dark room, and less light from screens in the evening all help. None of these habits is exciting, but together they protect the hours when your brain does some of its best work.',
    questions: [
      {
        prompt: 'What is the main idea of the passage?',
        options: [
          'Sleep is a waste of productive time.',
          'Sleep helps the brain remember and clean itself.',
          'Students should study late at night.',
          'Phones are the only cause of poor sleep.',
        ],
        answer: 1,
        explanation: '第一段直接说明睡眠帮助整理记忆、清除废物，这是全文主旨。',
      },
      {
        prompt: 'In the experiment, what happened to students who slept only five hours?',
        options: [
          'They remembered fewer new words.',
          'They stopped using their phones completely.',
          'They became better at stopping themselves.',
          'They forgot how to read.',
        ],
        answer: 0,
        explanation: '第二段说只睡五小时的学生记住的新词明显更少。',
      },
      {
        prompt: 'What does the writer suggest about good sleep habits?',
        options: [
          'They are expensive to maintain.',
          'They require special equipment.',
          'They are simple but useful.',
          'They only work for students.',
        ],
        answer: 2,
        explanation: '最后一段说这些习惯都不刺激，但合起来很有用。',
      },
    ],
  },
  {
    title: 'A Town That Shares Its Tools',
    level: 'A2',
    passage:
      'In a small town by the sea, people used to buy a drill for one small job and then leave it in the garage for years. Last spring, the town opened a tool library. Anyone with a library card can borrow a drill, a ladder, or a garden hose for a week.\n\nThe library started with 80 tools. Most of them came from families who had two or three of the same thing. Now there are more than 300. A retired teacher repairs the broken ones every Tuesday. Volunteers teach short classes on how to use the tools safely.\n\nThe idea is simple: fewer things, better shared. The town saves money, and people meet neighbors they would never talk to in the supermarket. The library is not free, but a yearly card costs less than one new drill.',
    questions: [
      {
        prompt: 'What is the tool library?',
        options: [
          'A shop that sells cheap tools.',
          'A place where people can borrow tools.',
          'A class about building houses.',
          'A garage full of broken machines.',
        ],
        answer: 1,
        explanation: '第一段说明有借书证的人可以借用工具，所以它是借工具的地方。',
      },
      {
        prompt: 'Where did most of the first 80 tools come from?',
        options: [
          'A local factory.',
          'The retired teacher.',
          'Families with extra tools.',
          'The town supermarket.',
        ],
        answer: 2,
        explanation: '第二段说大部分工具来自家里有重复工具的家庭。',
      },
      {
        prompt: 'What is one benefit mentioned in the passage?',
        options: [
          'People meet their neighbors.',
          'Tools become free forever.',
          'The town builds a new garage.',
          'Everyone gets a new drill.',
        ],
        answer: 0,
        explanation: '最后一段提到人们会认识平时在超市不会说话的邻居。',
      },
    ],
  },
  {
    title: 'Why Names Slip Away',
    level: 'B2',
    passage:
      'You meet someone at a party. Ten seconds later, you cannot recall their name. This is not a sign that your memory is failing. In fact, forgetting a name is often a side effect of how attention works.\n\nWhen we meet a new person, our attention is split. We are reading their face, guessing their mood, and planning what to say. The name arrives during this busy moment and is rarely repeated. Without rehearsal, it never moves into long-term storage. Faces, by contrast, are processed automatically, which is why you may recognize someone long after their name has gone.\n\nPsychologists call this the “next-in-line” effect: memory is weakest for information received just before your own turn to speak. The fix is not to try harder but to do something with the name. Repeat it back, link it to an image, or use it once in the next sentence. Small actions beat silent effort.',
    questions: [
      {
        prompt: 'Why does the writer say forgetting names is not a sign of failure?',
        options: [
          'Because names are never stored in memory.',
          'Because attention is divided when we meet people.',
          'Because faces are harder to remember than names.',
          'Because everyone has a memory illness.',
        ],
        answer: 1,
        explanation: '第二段说认识新人时注意力被分到表情、情绪和对话上，名字没被复述。',
      },
      {
        prompt: 'What is the “next-in-line” effect?',
        options: [
          'People remember the last thing they hear best.',
          'Memory is weakest for information received just before your turn.',
          'People always forget the first name in a list.',
          'Waiting in line improves memory.',
        ],
        answer: 1,
        explanation: '第三段直接定义：轮到自己说话前刚接收的信息记得最差。',
      },
      {
        prompt: 'What solution does the passage recommend?',
        options: [
          'Trying harder in silence.',
          'Avoiding parties.',
          'Doing something with the name, such as repeating it.',
          'Writing down every name immediately.',
        ],
        answer: 2,
        explanation: '最后一段建议复述、联想或马上用一次，而不是干着急。',
      },
    ],
  },
];

let builtinCursor = 0;

/** 没配 Key/演示模式时用内置短文，保证阅读功能仍可用。 */
export function builtinReading(level?: LanguageReadingLevel): LanguageReadingExercise {
  const preferred = level ? BUILTIN_READINGS.filter((item) => item.level === level) : [];
  const pool = preferred.length ? preferred : BUILTIN_READINGS;
  const item = pool[builtinCursor % pool.length];
  builtinCursor += 1;
  return {
    id: randomUUID(),
    title: item.title,
    passage: item.passage,
    level: item.level,
    questions: item.questions.map((question) => ({
      ...question,
      options: [...question.options],
    })),
    source: 'builtin',
    createdAt: new Date().toISOString(),
  };
}

const WRITING_PROMPTS: Array<Omit<LanguageWritingPrompt, 'id'>> = [
  {
    title: '远程办公',
    prompt:
      'Some companies now let employees work from home most of the time. Do the advantages of remote work outweigh the disadvantages? Give reasons for your answer and include any relevant examples from your own knowledge or experience.',
    tips: ['先明确立场', '每一段只放一个中心论点', '用具体例子而不是空话'],
    minWords: 250,
  },
  {
    title: '城市里的汽车',
    prompt:
      'Many cities are trying to reduce the number of private cars in the city center. What are the benefits of this policy, and what problems might it create?',
    tips: ['benefits 和 problems 都要写', '可以按“环境/交通/生活”分组', '结尾给出平衡的判断'],
    minWords: 250,
  },
  {
    title: '学习一门新语言',
    prompt:
      'Some people believe that adults cannot learn a new language as well as children. To what extent do you agree or disagree?',
    tips: ['to what extent 需要明确程度', '承认对方观点再反驳', '用学习时间/动机等角度'],
    minWords: 250,
  },
  {
    title: '屏幕时间',
    prompt:
      'Young people today spend a great deal of time looking at screens. Is this a problem that should be solved by parents, schools, or governments?',
    tips: ['三方责任可以比较', '避免只写“要少看手机”', '给出可执行的做法'],
    minWords: 250,
  },
  {
    title: '小城市还是大城市',
    prompt:
      'Some people prefer to live in a small town, while others prefer a large city. Discuss both views and give your own opinion.',
    tips: ['discuss both views 要各给一段', '自己的观点必须出现', '比较生活成本/机会/节奏'],
    minWords: 250,
  },
  {
    title: '保护老建筑',
    prompt:
      'Historic buildings are often expensive to maintain. Should cities spend public money on protecting them, or use the money for new housing and roads?',
    tips: ['公共资金题要谈取舍', '可以给条件式结论', '避免绝对化'],
    minWords: 250,
  },
];

export function listWritingPrompts(): LanguageWritingPrompt[] {
  return WRITING_PROMPTS.map((prompt) => ({ ...prompt, id: `writing-${prompt.title}` }));
}

export function pickWritingPrompt(topic?: string): LanguageWritingPrompt {
  const prompts = listWritingPrompts();
  const needle = String(topic ?? '').trim().toLowerCase();
  if (needle) {
    const matched = prompts.filter(
      (prompt) =>
        prompt.title.toLowerCase().includes(needle) || prompt.prompt.toLowerCase().includes(needle),
    );
    if (matched.length) return matched[Math.floor(Math.random() * matched.length)];
  }
  return prompts[Math.floor(Math.random() * prompts.length)];
}

export function countEnglishWords(text: string): number {
  return String(text ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}export function writingPromptForModel(prompt: LanguageWritingPrompt, text: string): {
  system: string;
  user: string;
} {
  return {
    system: [
      '你是雅思写作考官，正在批改一篇英语作文。',
      '只输出一个 JSON 对象，不要 markdown 代码块，不要解释。',
      'JSON 结构：',
      '{"scores":{"task":6.0,"coherence":6.0,"lexical":6.0,"grammar":6.0},"strengths":["中文，最多3条"],"fixes":[{"original":"原句","suggestion":"改后","reason":"中文原因"}],"rewritten":"改写后的英文段落（可只改最需要改的部分，不要整篇重写）"}',
      '评分要求：',
      '- 四个维度都用雅思 1–9 分，可带 0.5；task = 任务完成，coherence = 连贯衔接，lexical = 词汇资源，grammar = 语法多样性与准确性。',
      '- 评分要严格但公平；不要因为字数不够就直接给 4 分以下，先看内容是否切题。',
      '- strengths 用中文，最多 3 条；fixes 挑最影响表达的 3–6 处，original 必须摘自原文。',
      '- rewritten 只示范修改，不要添加原文没有的观点。',
    ].join('\n'),
    user: [
      `题目：${prompt.prompt}`,
      `建议字数：${prompt.minWords}`,
      `学生作文（${countEnglishWords(text)} 词）：`,
      text,
    ].join('\n'),
  };
}

function score(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round(Math.min(9, Math.max(1, number)) * 2) / 2;
}

export function parseWritingFeedback(
  raw: string,
  prompt: LanguageWritingPrompt,
  essay: string,
): LanguageWritingFeedback {
  const data = decodeJson(raw) as {
    scores?: Record<string, unknown>;
    strengths?: unknown;
    fixes?: unknown;
    rewritten?: unknown;
  };
  const rawScores = (data.scores ?? {}) as Record<string, unknown>;
  const scores: LanguageWritingScores = {
    task: score(rawScores.task),
    coherence: score(rawScores.coherence),
    lexical: score(rawScores.lexical),
    grammar: score(rawScores.grammar),
  };
  if (!scores.task && !scores.coherence && !scores.lexical && !scores.grammar) {
    throw new Error('模型没有给出评分，请再提交一次。');
  }
  if (!scores.task || !scores.coherence || !scores.lexical || !scores.grammar) {
    throw new Error('模型返回的评分不完整，请再提交一次。');
  }
  const strengths = Array.isArray(data.strengths)
    ? data.strengths.map((item) => text(item, 200)).filter(Boolean).slice(0, 4)
    : [];
  const fixes = (Array.isArray(data.fixes) ? data.fixes : [])
    .slice(0, 8)
    .map((item) => {
      const fix = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        original: text(fix.original, 300),
        suggestion: text(fix.suggestion, 300),
        reason: text(fix.reason, 300),
      };
    })
    .filter((fix) => fix.original && fix.suggestion);
  const overall =
    Math.round(
      ((scores.task + scores.coherence + scores.lexical + scores.grammar) / 4) * 2,
    ) / 2;
  return {
    id: randomUUID(),
    prompt,
    text: String(essay ?? '').slice(0, 20_000),
    wordCount: countEnglishWords(essay),
    scores,
    overall,
    strengths,
    fixes,
    rewritten: text(data.rewritten, 4000),
    createdAt: new Date().toISOString(),
  };
}
