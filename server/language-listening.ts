import type {
  LanguageListeningCheckResult,
  LanguageListeningDrill,
  LanguageListeningKind,
  LanguageListeningQuestion,
  LanguageListeningResultItem,
  LanguageListeningSection,
} from '../src/shared/types.ts';

/**
 * 雅思听力专项：手写仿真题 + 纯函数判分。
 *
 * 这里不打包任何真题音频：音频由系统 TTS 读 `script`，题面/答案只在服务端；
 * 真人真题通过 IELTS 官方免费样题外链（见前端 ListeningPanel）。
 * 题目是“仿真”，不是剑桥真题，也不是官方评分。
 */

interface ListeningQuestionSeed extends LanguageListeningQuestion {
  /** 文字题的标准答案（可多个写法）；选择题用 answerIndex。 */
  answer?: string | string[];
  /** 选择题的正确选项下标（0-based）。 */
  answerIndex?: number;
}

interface ListeningDrillSeed {
  id: string;
  title: string;
  section: LanguageListeningSection;
  kind: LanguageListeningKind;
  instruction: string;
  script: string;
  questions: ListeningQuestionSeed[];
  transcript: string;
  tips: string[];
}

const LISTENING_DRILLS: ListeningDrillSeed[] = [
  {
    id: 'lis-s1-hall',
    title: '预订社区活动室',
    section: 1,
    kind: 'form',
    instruction: '听一段电话对话，补全预订表。每空不超过三个词或一个数字。',
    script: `A: Good morning, Riverside Community Centre. How can I help?
B: Hi, I'd like to book a room for a birthday party.
A: Certainly. Can I take your name?
B: It's Marta Kowalski. That's K-O-W-A-L-S-K-I.
A: Thank you. And a phone number?
B: 07734 215 908.
A: Which date would you like?
B: Saturday the 18th of May.
A: We have the Oak Room available from 6 p.m. It's £85 for three hours.
B: Does that include tables and chairs?
A: Yes, it does. But there's a £20 deposit, refundable after the event.
B: That's fine. I'll pay by card.`,
    questions: [
      { id: 'q1', prompt: 'Surname', answer: ['Kowalski'] },
      {
        id: 'q2',
        prompt: 'Phone number',
        answer: ['07734 215 908', '07734215908', '07734-215-908'],
      },
      {
        id: 'q3',
        prompt: 'Date',
        answer: ['18 May', '18th May', 'May 18', 'May 18th', '18/05'],
      },
      { id: 'q4', prompt: 'Room', answer: ['Oak Room', 'Oak'] },
      {
        id: 'q5',
        prompt: 'Hire cost',
        answer: ['£85', '85', 'eighty-five pounds', 'eighty five pounds'],
      },
      { id: 'q6', prompt: 'Deposit', answer: ['£20', '20', 'twenty pounds'] },
    ],
    transcript: `A: Good morning, Riverside Community Centre. How can I help?
B: Hi, I'd like to book a room for a birthday party.
A: Certainly. Can I take your name?
B: It's Marta Kowalski. That's K-O-W-A-L-S-K-I.
A: Thank you. And a phone number?
B: 07734 215 908.
A: Which date would you like?
B: Saturday the 18th of May.
A: We have the Oak Room available from 6 p.m. It's £85 for three hours.
B: Does that include tables and chairs?
A: Yes, it does. But there's a £20 deposit, refundable after the event.
B: That's fine. I'll pay by card.`,
    tips: [
      'Section 1 先看空前后：Surname / Phone / Date 都是送分题。',
      '拼写会逐字母读；电话号码常分组读，注意听清每组数字。',
      '租金和押金是两个不同的空，别填反。',
    ],
  },
  {
    id: 'lis-s1-hotel',
    title: '预订酒店',
    section: 1,
    kind: 'form',
    instruction: '听一段酒店预订对话，补全预订信息。',
    script: `A: Good evening, Harbour Hotel. How may I help you?
B: I'd like to book a double room for two nights.
A: When would you like to stay?
B: From the 3rd to the 5th of July.
A: We have a sea-view room at £120 per night, or a standard room at £95.
B: I'll take the sea-view room.
A: Breakfast is included. Could I have your surname?
B: It's Chen. C-H-E-N.
A: And an email address?
B: lin.chen@example.com.
A: Any special requests?
B: A quiet room, please. And we'll arrive late, around 10 p.m.`,
    questions: [
      { id: 'q1', prompt: 'Room type', answer: ['double', 'double room'] },
      {
        id: 'q2',
        prompt: 'Check-in date',
        answer: ['3 July', '3rd July', 'July 3', 'July 3rd', '3/7', '03/07'],
      },
      { id: 'q3', prompt: 'Number of nights', answer: ['two', '2'] },
      {
        id: 'q4',
        prompt: 'Price per night',
        answer: ['£120', '120', 'one hundred and twenty pounds'],
      },
      { id: 'q5', prompt: 'Surname', answer: ['Chen'] },
      { id: 'q6', prompt: 'Special request', answer: ['quiet room', 'quiet'] },
      {
        id: 'q7',
        prompt: 'Arrival time',
        answer: ['10 p.m.', '10 pm', '10pm', '22:00', '2200'],
      },
    ],
    transcript: `A: Good evening, Harbour Hotel. How may I help you?
B: I'd like to book a double room for two nights.
A: When would you like to stay?
B: From the 3rd to the 5th of July.
A: We have a sea-view room at £120 per night, or a standard room at £95.
B: I'll take the sea-view room.
A: Breakfast is included. Could I have your surname?
B: It's Chen. C-H-E-N.
A: And an email address?
B: lin.chen@example.com.
A: Any special requests?
B: A quiet room, please. And we'll arrive late, around 10 p.m.`,
    tips: [
      '先判断每个空要填“类型/日期/数字/名字/请求”。',
      '海景房和标准房价格不同，注意别被干扰项带走。',
      '时间可以写成 10 p.m.、10 pm 或 22:00。',
    ],
  },
  {
    id: 'lis-s1-spelling',
    title: '拼写与数字听写',
    section: 1,
    kind: 'dictation',
    instruction: '逐句听写。每题只播放一句；写出你听到的名字、邮编、日期、价格、时间或地址。',
    script: `Number one. The surname is Thornton. T-H-O-R-N-T-O-N.
Number two. The postcode is GL8 4QJ.
Number three. The course starts on the twenty-seventh of September.
Number four. The tickets cost sixteen pounds fifty.
Number five. The train leaves at seven forty-five.
Number six. The address is 14 Bramble Lane.
Number seven. Please call extension two oh four.
Number eight. The shop is open on Monday and Thursday.`,
    questions: [
      { id: 'q1', prompt: '姓氏', answer: ['Thornton'] },
      { id: 'q2', prompt: '邮编', answer: ['GL8 4QJ', 'GL84QJ'] },
      {
        id: 'q3',
        prompt: '开课日期',
        answer: [
          '27 September',
          '27th September',
          'September 27',
          'September 27th',
          '27/09',
        ],
      },
      {
        id: 'q4',
        prompt: '票价',
        answer: ['£16.50', '16.50', '16.5', 'sixteen pounds fifty'],
      },
      {
        id: 'q5',
        prompt: '发车时间',
        answer: ['07:45', '7:45', '7.45', 'seven forty-five', '0745'],
      },
      { id: 'q6', prompt: '地址（街道）', answer: ['14 Bramble Lane', 'Bramble Lane'] },
      {
        id: 'q7',
        prompt: '分机号',
        answer: ['204', 'ext. 204', 'extension 204', 'ext 204'],
      },
      {
        id: 'q8',
        prompt: '营业日',
        answer: ['Monday and Thursday', 'Monday & Thursday', 'Mon and Thu'],
      },
    ],
    transcript: `Number one. The surname is Thornton. T-H-O-R-N-T-O-N.
Number two. The postcode is GL8 4QJ.
Number three. The course starts on the twenty-seventh of September.
Number four. The tickets cost sixteen pounds fifty.
Number five. The train leaves at seven forty-five.
Number six. The address is 14 Bramble Lane.
Number seven. Please call extension two oh four.
Number eight. The shop is open on Monday and Thursday.`,
    tips: [
      'Section 1 的拼写题最容易丢分：姓、路名、邮编要逐字母听。',
      '价格和时间的写法都算对，但要写清楚。',
      '注意听清数字里的“oh”，不要多写或少写一位。',
    ],
  },
  {
    id: 'lis-s2-community',
    title: '社区中心开放日',
    section: 2,
    kind: 'notes',
    instruction: '听一段独白，补全笔记。每空不超过三个词或一个数字。',
    script: `Hello, and welcome to the Riverside Community Centre. I'm going to tell you about our open day next Saturday.
The event runs from 10 a.m. to 4 p.m., and entry is free.
The main hall will host a craft market, with over thirty local makers.
If you're interested in gardening, there's a talk at 11:30 in the small hall. The speaker is Dr Helen Marsh, who runs the city's rooftop garden project.
Children can join a treasure hunt in the courtyard; it starts at 1 p.m. and lasts about an hour.
There will also be a food stall serving vegetarian options. Please bring your own cup if you can, because we're trying to reduce waste.
Finally, the centre is looking for volunteers to help with the event. If you'd like to help, sign up at the front desk before Thursday.`,
    questions: [
      {
        id: 'q1',
        prompt: 'Event finishes at',
        answer: ['4 p.m.', '4pm', '16:00', '1600'],
      },
      { id: 'q2', prompt: 'Entry', answer: ['free', 'free of charge'] },
      {
        id: 'q3',
        prompt: 'Number of local makers',
        answer: ['30', 'thirty', 'over thirty', 'more than thirty'],
      },
      { id: 'q4', prompt: 'Gardening talk location', answer: ['small hall'] },
      {
        id: 'q5',
        prompt: 'Speaker',
        answer: ['Dr Helen Marsh', 'Helen Marsh', 'Doctor Helen Marsh'],
      },
      {
        id: 'q6',
        prompt: 'Treasure hunt starts at',
        answer: ['1 p.m.', '1pm', '13:00', '1300'],
      },
      { id: 'q7', prompt: 'Volunteers sign up before', answer: ['Thursday'] },
    ],
    transcript: `Hello, and welcome to the Riverside Community Centre. I'm going to tell you about our open day next Saturday.
The event runs from 10 a.m. to 4 p.m., and entry is free.
The main hall will host a craft market, with over thirty local makers.
If you're interested in gardening, there's a talk at 11:30 in the small hall. The speaker is Dr Helen Marsh, who runs the city's rooftop garden project.
Children can join a treasure hunt in the courtyard; it starts at 1 p.m. and lasts about an hour.
There will also be a food stall serving vegetarian options. Please bring your own cup if you can, because we're trying to reduce waste.
Finally, the centre is looking for volunteers to help with the event. If you'd like to help, sign up at the front desk before Thursday.`,
    tips: [
      'Section 2 是独白，先扫一遍笔记的标题和空，预判词性。',
      '开始时间和结束时间要分清，别填到错误的空。',
      '数量可以写成数字或英文单词，按你听到的填。',
    ],
  },
  {
    id: 'lis-s3-project',
    title: '学生项目讨论',
    section: 3,
    kind: 'choice',
    instruction: '听一段导师和学生的讨论，选出正确答案。',
    script: `Tutor: So, how's the group project on urban bees going?
Student A: We've finished the background research, but we're still collecting data from the rooftop hives.
Tutor: Have you had any problems?
Student A: The sensors kept losing power, so we switched to solar batteries. That seems to have fixed it.
Student B: We also found that the bees were more active in the morning than we expected.
Tutor: Interesting. What about the presentation?
Student B: We'd like to focus on the effect of temperature rather than the general behaviour.
Tutor: That's a good choice. Just make sure you explain why you chose that focus.
Student A: Should we include the failed sensor data?
Tutor: I'd mention it briefly in the method section, but don't spend too long on it.`,
    questions: [
      {
        id: 'q1',
        prompt: 'What have they finished?',
        options: ['Collecting data', 'Background research', 'The presentation'],
        answerIndex: 1,
      },
      {
        id: 'q2',
        prompt: 'What problem did they have?',
        options: ['The hives were too small', 'The sensors lost power', 'The bees were ill'],
        answerIndex: 1,
      },
      {
        id: 'q3',
        prompt: 'What change did they make?',
        options: ['They moved the hives', 'They used solar batteries', 'They changed the sensors'],
        answerIndex: 1,
      },
      {
        id: 'q4',
        prompt: 'What will they focus on?',
        options: [
          'The effect of temperature',
          'The general behaviour of bees',
          'The design of the hives',
        ],
        answerIndex: 0,
      },
      {
        id: 'q5',
        prompt: 'What should they do with the failed data?',
        options: ['Leave it out completely', 'Mention it briefly', 'Put it in the presentation'],
        answerIndex: 1,
      },
      {
        id: 'q6',
        prompt: 'What does the tutor remind them to do?',
        options: [
          'Explain why they chose the focus',
          'Add more photos',
          'Shorten the method section',
        ],
        answerIndex: 0,
      },
    ],
    transcript: `Tutor: So, how's the group project on urban bees going?
Student A: We've finished the background research, but we're still collecting data from the rooftop hives.
Tutor: Have you had any problems?
Student A: The sensors kept losing power, so we switched to solar batteries. That seems to have fixed it.
Student B: We also found that the bees were more active in the morning than we expected.
Tutor: Interesting. What about the presentation?
Student B: We'd like to focus on the effect of temperature rather than the general behaviour.
Tutor: That's a good choice. Just make sure you explain why you chose that focus.
Student A: Should we include the failed sensor data?
Tutor: I'd mention it briefly in the method section, but don't spend too long on it.`,
    tips: [
      'Section 3 先看题干，再听“谁说了什么”；注意学生 A/B 和导师的切换。',
      '转折词后面常是答案：but / so / rather than。',
      '导师给建议时常用“just make sure / I’d mention”这类委婉表达，注意听。',
    ],
  },
  {
    id: 'lis-s4-lecture',
    title: '城市树木与温度',
    section: 4,
    kind: 'notes',
    instruction: '听一段讲座，补全笔记。每空不超过三个词或一个数字。',
    script: `Today I want to talk about the role of trees in cities, and particularly how they affect temperature.
You might assume that trees mainly provide shade, but their biggest cooling effect comes from water evaporating from their leaves. This process is called transpiration.
A single mature tree can release several hundred litres of water on a hot day. As the water evaporates, it absorbs heat from the surrounding air.
Trees also reduce the amount of heat stored in buildings. However, the benefit depends on where they are planted. Trees on the south and west sides of a building are most effective in the northern hemisphere, because they block afternoon sun.
There is a downside, though. Trees can trap pollution in narrow streets, and some species produce pollen that causes allergies.
So planting the right tree in the right place matters more than simply planting more trees.`,
    questions: [
      {
        id: 'q1',
        prompt: 'Biggest cooling effect',
        answer: ['transpiration', 'water evaporating from leaves'],
      },
      {
        id: 'q2',
        prompt: 'One mature tree can release',
        answer: ['several hundred litres', 'hundreds of litres', 'several hundred liters'],
      },
      { id: 'q3', prompt: 'Trees reduce heat stored in', answer: ['buildings'] },
      { id: 'q4', prompt: 'Most effective sides', answer: ['south and west', 'south, west'] },
      {
        id: 'q5',
        prompt: 'Downside',
        answer: ['trap pollution', 'pollution', 'pollen allergies', 'allergies'],
      },
      {
        id: 'q6',
        prompt: 'Main message',
        answer: ['right tree in right place', 'right tree, right place', 'the right place'],
      },
    ],
    transcript: `Today I want to talk about the role of trees in cities, and particularly how they affect temperature.
You might assume that trees mainly provide shade, but their biggest cooling effect comes from water evaporating from their leaves. This process is called transpiration.
A single mature tree can release several hundred litres of water on a hot day. As the water evaporates, it absorbs heat from the surrounding air.
Trees also reduce the amount of heat stored in buildings. However, the benefit depends on where they are planted. Trees on the south and west sides of a building are most effective in the northern hemisphere, because they block afternoon sun.
There is a downside, though. Trees can trap pollution in narrow streets, and some species produce pollen that causes allergies.
So planting the right tree in the right place matters more than simply planting more trees.`,
    tips: [
      'Section 4 是学术独白，先看笔记结构，预判“过程/数字/地点/缺点”。',
      '注意转折词 but 后面的信息，讲座的考点常在那里。',
      '最后一题考主旨，注意听结尾的总结句。',
    ],
  },
];

/** 统一答案：全半角、大小写、标点、空格都不计较。 */
export function normalizeListeningAnswer(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9]+/g, '');
}

function acceptedAnswers(question: ListeningQuestionSeed): string[] {
  if (Array.isArray(question.answer)) return question.answer.map((item) => String(item));
  return question.answer ? [String(question.answer)] : [];
}

/** 只发题面；answer/transcript 字段留在服务端；script 供 TTS，UI 交卷前不展示。 */
export function listListeningDrills(): LanguageListeningDrill[] {
  return LISTENING_DRILLS.map((drill) => ({
    id: drill.id,
    title: drill.title,
    section: drill.section,
    kind: drill.kind,
    instruction: drill.instruction,
    script: drill.script,
    tips: drill.tips,
    questions: drill.questions.map((question) => ({
      id: question.id,
      prompt: question.prompt,
      options: question.options,
      hint: question.hint,
    })),
  }));
}

export function checkListeningDrill(
  drillId: string,
  answers: Record<string, unknown>,
): LanguageListeningCheckResult {
  const drill = LISTENING_DRILLS.find((item) => item.id === drillId);
  if (!drill) throw new Error('没有找到这套听力题，可能已经更新了。');

  const items: LanguageListeningResultItem[] = drill.questions.map((question) => {
    const given = String(answers[question.id] ?? '').trim();
    if (question.options && typeof question.answerIndex === 'number') {
      const expected = question.options[question.answerIndex] ?? '';
      return {
        id: question.id,
        prompt: question.prompt,
        given,
        expected,
        correct: given !== '' && Number(given) === question.answerIndex,
      };
    }
    const accepted = acceptedAnswers(question);
    const normalized = normalizeListeningAnswer(given);
    return {
      id: question.id,
      prompt: question.prompt,
      given,
      expected: accepted[0] ?? '',
      correct: Boolean(normalized) && accepted.some((item) => normalizeListeningAnswer(item) === normalized),
    };
  });

  return {
    drillId: drill.id,
    title: drill.title,
    score: items.filter((item) => item.correct).length,
    total: items.length,
    items,
    transcript: drill.transcript,
  };
}
