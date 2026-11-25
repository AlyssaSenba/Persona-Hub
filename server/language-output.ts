import type {
  LanguageId,
  LanguageOutputFeedback,
  LanguageOutputFix,
  LanguageOutputLevel,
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
  {
    title: '描述一张照片',
    prompt: 'Describe a photo you like. What is in it, where was it taken, and why do you keep it?',
    tips: ['用 there is / there are', '写一个具体细节'],
    minWords: 30,
  },
  {
    title: '点一杯咖啡',
    prompt: 'Order a drink and something to eat at a café. Ask about milk options and whether it is for here or to go.',
    tips: ['用 I’d like… / Could I have…?', '问一个 follow-up 问题'],
    minWords: 20,
  },
  {
    title: '给人指路',
    prompt: 'A visitor asks how to get to the train station. Give clear directions with two turns and one landmark.',
    tips: ['用 go straight / turn left / next to', '最后确认距离'],
    minWords: 25,
  },
  {
    title: '看医生',
    prompt: 'You have a sore throat and a headache. Describe your symptoms and ask what you should do.',
    tips: ['用 I’ve had… for…', '说清有没有发烧'],
    minWords: 25,
  },
  {
    title: '租房看房',
    prompt: 'Ask a landlord about an apartment: rent, utilities, move-in date, and one thing you want to know.',
    tips: ['用 Is… included? / How much…?', '至少问三个问题'],
    minWords: 25,
  },
  {
    title: '面试自我介绍',
    prompt: 'Introduce yourself in a job interview. Talk about your experience, one strength, and why you want the job.',
    tips: ['用 I’ve worked… / I’m good at…', '不要背简历'],
    minWords: 35,
  },
  {
    title: '投诉一次服务',
    prompt: 'Write a short complaint about a late delivery. Explain what happened and what you want them to do.',
    tips: ['先事实后要求', '保持礼貌但明确'],
    minWords: 30,
  },
  {
    title: '工作进度同步',
    prompt: 'Give a one-minute work update: what you finished, what is next, and one blocker.',
    tips: ['用 finished / next / blocked by', '只讲三点'],
    minWords: 30,
  },
  {
    title: '周末安排',
    prompt: 'Plan a weekend with a friend. Suggest two activities, a time, and a meeting place.',
    tips: ['用 How about…? / Let’s…', '给出两个选项'],
    minWords: 25,
  },
  {
    title: '学英语的目标',
    prompt: 'Why are you learning English? Write about one goal and one thing you will do this week.',
    tips: ['用 I want to… / I’m going to…', '目标要具体'],
    minWords: 25,
  },
  {
    title: '介绍一个朋友',
    prompt: 'Describe a friend. How did you meet, what are they like, and what do you do together?',
    tips: ['用 met / got along / usually', '写一个共同回忆'],
    minWords: 30,
  },
  {
    title: '一次尴尬经历',
    prompt: 'Write about an awkward moment. What happened, how did you feel, and what did you do?',
    tips: ['用过去时', '结尾写一句现在的看法'],
    minWords: 30,
  },
  {
    title: '给朋友建议',
    prompt: 'A friend cannot sleep well before exams. Give three practical pieces of advice.',
    tips: ['用 You could… / Try…', '建议要具体，不说空话'],
    minWords: 30,
  },
  {
    title: '比较两个城市',
    prompt: 'Compare your city with another city you know. Which one is better for you, and why?',
    tips: ['用 compared with / however', '至少比较两个方面'],
    minWords: 35,
  },
  {
    title: '手机与生活',
    prompt: 'How does your phone help you, and how does it distract you? Give one habit you want to change.',
    tips: ['用 help me… / distract me from…', '给一个可执行的小改变'],
    minWords: 30,
  },
  {
    title: '一个环保小习惯',
    prompt: 'Describe one small habit that is good for the environment. Why did you start, and how do you keep it?',
    tips: ['用 because / so that', '不要写宏大口号'],
    minWords: 30,
  },
  {
    title: '感谢信',
    prompt: 'Write a short thank-you message to someone who helped you recently. Say what they did and how it made you feel.',
    tips: ['用 Thank you for… / It meant a lot', '具体到一件事'],
    minWords: 25,
  },
  {
    title: '道歉与改约',
    prompt: 'You need to cancel a plan and suggest a new time. Write a short message that is polite and clear.',
    tips: ['用 I’m sorry, but… / Could we…?', '给出一个新时间'],
    minWords: 25,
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
  {
    title: 'レストランで注文',
    prompt: 'レストランで料理を一つ注文してください。飲み物もお願いしてください。',
    tips: ['〜をください / 〜でお願いします', '加一句礼貌用语'],
    minWords: 25,
  },
  {
    title: '道を聞く',
    prompt: '駅までの行き方を聞いてください。遠いかどうかも聞いてください。',
    tips: ['〜はどこですか / どのくらい', '用 まっすぐ / 左'],
    minWords: 25,
  },
  {
    title: '病院で',
    prompt: '体の調子を説明してください。いつからか、どんな症状か、熱があるか。',
    tips: ['〜が痛いです / 〜から', '用 熱があります'],
    minWords: 30,
  },
  {
    title: '部屋を借りる',
    prompt: '部屋について聞いてください。家賃、駅からの時間、いつから住めるか。',
    tips: ['〜はいくらですか / 〜から', '至少问三个问题'],
    minWords: 30,
  },
  {
    title: '面接の自己紹介',
    prompt: '面接で自己紹介をしてください。仕事の経験と、なぜこの仕事がしたいか。',
    tips: ['〜をしました / 〜たいです', '不要只写名字'],
    minWords: 35,
  },
  {
    title: '返品したい',
    prompt: '買った物を返したいと店の人に言ってください。理由も説明してください。',
    tips: ['〜を返したいです / 〜から', '问能不能退款'],
    minWords: 25,
  },
  {
    title: 'アルバイト',
    prompt: 'アルバイトについて書いてください。何をしますか。大変なことは何ですか。',
    tips: ['〜で働きます / 〜のは大変です', '写一个具体例子'],
    minWords: 30,
  },
  {
    title: '夏休み',
    prompt: '夏休みにしたいことを書いてください。どこへ行きますか。誰と行きますか。',
    tips: ['〜たいです / 〜と一緒に', '至少两件事'],
    minWords: 30,
  },
  {
    title: '毎日の習慣',
    prompt: '毎日していることを書いてください。何時にしますか。なぜ続けていますか。',
    tips: ['〜時に / 〜てから', '写一个理由'],
    minWords: 30,
  },
  {
    title: '友達を紹介する',
    prompt: '友達を紹介してください。どこで会いましたか。どんな人ですか。',
    tips: ['〜で会いました / 〜は〜です', '写一个共同回忆'],
    minWords: 30,
  },
  {
    title: '恥ずかしかったこと',
    prompt: '恥ずかしかった経験を書いてください。何が起きましたか。どうしましたか。',
    tips: ['用过去时 〜ました', '结尾写现在的想法'],
    minWords: 30,
  },
  {
    title: '友達にアドバイス',
    prompt: '友達が試験の前によく眠れません。三つアドバイスしてください。',
    tips: ['〜たほうがいいです / 〜てください', '建议要具体'],
    minWords: 30,
  },
  {
    title: '二つの町',
    prompt: '自分の町と別の町を比べてください。どちらが好きですか。なぜですか。',
    tips: ['〜より / 〜のほうが', '至少比较两点'],
    minWords: 35,
  },
  {
    title: '携帯電話',
    prompt: '携帯電話は生活にどう役立ちますか。困ることも書いてください。',
    tips: ['〜に便利です / 〜すぎます', '写一个想改的习惯'],
    minWords: 30,
  },
  {
    title: '環境にいい習慣',
    prompt: '環境にいい小さな習慣を書いてください。いつも何をしていますか。',
    tips: ['〜ています / 〜から', '不要写大口号'],
    minWords: 30,
  },
  {
    title: 'ありがとうの手紙',
    prompt: '手伝ってくれた人に感謝のメッセージを書いてください。何をしてくれましたか。',
    tips: ['〜てくれてありがとう', '具体到一件事'],
    minWords: 25,
  },
  {
    title: '謝って約束を変える',
    prompt: '約束をキャンセルして、新しい時間を提案してください。',
    tips: ['すみませんが / 〜はどうですか', '给出一个新时间'],
    minWords: 25,
  },
  {
    title: '趣味',
    prompt: '趣味について書いてください。いつ始めましたか。どこが楽しいですか。',
    tips: ['〜が趣味です / 〜てから', '写一个具体场景'],
    minWords: 30,
  },
];

/** 日语分级输出题：N5/N4/N3 各 8 题；通用 30 题仍保留在“全部”里。 */
const JA_LEVEL_PROMPTS: Array<Omit<LanguageOutputPrompt, 'id' | 'language'>> = [
  {
    level: 'N5',
    title: '自己紹介（N5）',
    prompt: '日本語で自己紹介をしてください。名前、学生か社会人か、好きなことを書いてください。',
    tips: ['〜です / 〜ます', '至少 3 句'],
    minWords: 20,
  },
  {
    level: 'N5',
    title: '今日の天気（N5）',
    prompt: '今日の天気について書いてください。暑いですか、寒いですか。何を着ましたか。',
    tips: ['〜は〜です', '用 暑い/寒い/雨/雪'],
    minWords: 20,
  },
  {
    level: 'N5',
    title: '好きな食べ物（N5）',
    prompt: '好きな食べ物と、その理由を書いてください。いつ食べますか。',
    tips: ['〜が好きです', '〜からです'],
    minWords: 20,
  },
  {
    level: 'N5',
    title: 'わたしの部屋（N5）',
    prompt: '自分の部屋について書いてください。何がありますか。どこにありますか。',
    tips: ['〜があります', '用 上/下/隣'],
    minWords: 20,
  },
  {
    level: 'N5',
    title: '週末（N5）',
    prompt: '今週末の予定を書いてください。何をしますか。誰と一緒ですか。',
    tips: ['〜ます / 〜ません', '〜と一緒に'],
    minWords: 20,
  },
  {
    level: 'N5',
    title: '家族（N5）',
    prompt: '家族について書いてください。何人ですか。兄弟がいますか。',
    tips: ['〜人がいます', '用 父/母/兄/姉/弟/妹'],
    minWords: 20,
  },
  {
    level: 'N5',
    title: '一日の生活（N5）',
    prompt: '毎日の生活を書いてください。何時に起きますか。何をしますか。',
    tips: ['〜時に起きます', '用 それから/後で'],
    minWords: 25,
  },
  {
    level: 'N5',
    title: '趣味（N5）',
    prompt: '趣味について書いてください。何が好きですか。いつしますか。',
    tips: ['〜が趣味です', '写一个具体场景'],
    minWords: 20,
  },
  {
    level: 'N4',
    title: '旅行の思い出（N4）',
    prompt: '覚えている旅行について書いてください。どこへ行きましたか。何が印象に残りましたか。',
    tips: ['用过去时 〜ました', '写一个具体细节'],
    minWords: 30,
  },
  {
    level: 'N4',
    title: '来週の予定（N4）',
    prompt: '来週の予定を書いてください。何をするつもりですか。何を準備しますか。',
    tips: ['〜つもりです / 〜ておきます', '至少三件事'],
    minWords: 30,
  },
  {
    level: 'N4',
    title: 'びっくりしたこと（N4）',
    prompt: '最近びっくりしたことを書いてください。何が起きましたか。どう思いましたか。',
    tips: ['〜てびっくりしました', '先事实后感受'],
    minWords: 30,
  },
  {
    level: 'N4',
    title: '友達へのアドバイス（N4）',
    prompt: '試験の前で眠れない友達に、アドバイスを三つ書いてください。',
    tips: ['〜たほうがいいです', '建议要具体'],
    minWords: 30,
  },
  {
    level: 'N4',
    title: '二つの町（N4）',
    prompt: '自分の町と、もう一つの町を比べてください。どちらが住みやすいですか。',
    tips: ['〜より〜のほうが', '至少比两个方面'],
    minWords: 30,
  },
  {
    level: 'N4',
    title: '最近聞いたニュース（N4）',
    prompt: '最近聞いたニュースについて書いてください。内容と、あなたの意見を書いてください。',
    tips: ['〜そうです（传闻）', '不要只写“びっくりした”'],
    minWords: 30,
  },
  {
    level: 'N4',
    title: 'アルバイト（N4）',
    prompt: 'アルバイトの経験について書いてください。何をしましたか。何を学びましたか。',
    tips: ['〜たことがあります', '写一个具体困难'],
    minWords: 30,
  },
  {
    level: 'N4',
    title: '友達を誘う（N4）',
    prompt: '友達を週末の映画に誘うメッセージを書いてください。時間と場所も書いてください。',
    tips: ['〜ませんか / 〜ましょう', '给出两个时间选项'],
    minWords: 25,
  },
  {
    level: 'N3',
    title: 'スマホと集中（N3）',
    prompt: 'スマホが勉強や仕事の集中に与える影響について、あなたの意見を書いてください。',
    tips: ['〜一方で / 〜ため', '给一个具体例子'],
    minWords: 40,
  },
  {
    level: 'N3',
    title: '問題と解決（N3）',
    prompt: '身近な問題を一つ取り上げ、原因と解決策を書いてください。',
    tips: ['〜と考えられます', '原因→对策结构'],
    minWords: 40,
  },
  {
    level: 'N3',
    title: '習慣を変える（N3）',
    prompt: '変えたい習慣と、これからどう変えるかを書いてください。',
    tips: ['〜ようにしています', '具体到每天做什么'],
    minWords: 40,
  },
  {
    level: 'N3',
    title: '都会と田舎（N3）',
    prompt: '都会と田舎、どちらがいいと思いますか。理由を二つ書いてください。',
    tips: ['〜に対して / 〜点で', '不要只写“便利”'],
    minWords: 40,
  },
  {
    level: 'N3',
    title: '技術と生活（N3）',
    prompt: '技術の進歩が生活をどう変えたか、良い点と悪い点を書いてください。',
    tips: ['〜によって / 〜とは限らない', '各写一点'],
    minWords: 40,
  },
  {
    level: 'N3',
    title: '環境のために（N3）',
    prompt: '環境のために、自分がしていること／これからしたいことを書いてください。',
    tips: ['〜ようにする / 〜べきだ', '不要写口号'],
    minWords: 40,
  },
  {
    level: 'N3',
    title: 'お礼とお詫び（N3）',
    prompt: '助けてくれた人へのお礼、または遅れたことのお詫びを書いてください。',
    tips: ['〜ていただき / 申し訳ありません', '具体到一件事'],
    minWords: 35,
  },
  {
    level: 'N3',
    title: '将来の目標（N3）',
    prompt: '将来の目標と、そのために今していることを書いてください。',
    tips: ['〜ために / 〜ようと思っています', '目标要具体'],
    minWords: 40,
  },
];

export function listOutputPrompts(
  language: LanguageId,
  level: LanguageOutputLevel = 'all',
): LanguageOutputPrompt[] {
  const base = language === 'ja' ? [...JA_PROMPTS, ...JA_LEVEL_PROMPTS] : EN_PROMPTS;
  const source =
    language === 'ja' && level !== 'all' ? base.filter((prompt) => prompt.level === level) : base;
  return source.map((prompt, index) => ({
    ...prompt,
    id: `${language}-out-${level === 'all' ? '' : `${level.toLowerCase()}-`}${String(index + 1).padStart(2, '0')}`,
    language,
  }));
}

/** 每天的题按日期轮换；variant 用于“换一题”；日语可按 N5/N4/N3 过滤。 */
export function pickOutputPrompt(
  language: LanguageId,
  variant = 0,
  now = new Date(),
  level: LanguageOutputLevel = 'all',
): LanguageOutputPrompt {
  const prompts = listOutputPrompts(language, level);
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
    level:
      raw.level === 'N5' || raw.level === 'N4' || raw.level === 'N3' ? raw.level : undefined,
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
      prompt.level
        ? `- 学习者等级：${prompt.level}；只按这个等级要求，不要用更高级语法，也不要因为“简单”而扣分。`
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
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
