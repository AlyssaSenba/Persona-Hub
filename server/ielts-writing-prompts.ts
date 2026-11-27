/**
 * 本地剑桥雅思 15–20 Writing Task 2 题目文字（个人学习用）。
 *
 * 题目页是扫描图，不能让模型直接读图；批改时需要可检索的题面文字。
 * 这里只收真实存在的 Task 2：C15–C19 共 20 套 + 剑 20 Test 2–4 共 3 套。
 * 剑 20 Test 1 的 PDF 只有 Task 1（且跨两页），没有 Task 2，不伪造。
 */

export interface IeltsWritingPromptText {
  book: number;
  test: 1 | 2 | 3 | 4;
  task: 1 | 2;
  /** 历史列表里用的短标题。 */
  title: string;
  /** Task 2 是真题题面；Task 1 是图表题说明（模型看不到题面图片）。 */
  prompt: string;
}

const TASK1_PROMPT =
  'Cambridge IELTS Academic Writing Task 1：根据题面图表、表格、地图或流程图，写一篇至少 150 词的描述。题面图片不在模型上下文中，不能假装看到具体数据。';

const TASK2_PROMPTS: Record<string, { title: string; prompt: string }> = {
  '15-1': {
    title: '买房还是租房',
    prompt:
      'In some countries, owning a home rather than renting one is very important for people.\n\nWhy might this be the case?\n\nDo you think this is a positive or negative situation?',
  },
  '15-2': {
    title: '纸质书与报纸的未来',
    prompt:
      'In the future, nobody will buy printed newspapers or books because they will be able to read everything they want online without paying.\n\nTo what extent do you agree or disagree with this statement?',
  },
  '15-3': {
    title: '广告的说服力',
    prompt:
      'Some people say that advertising is extremely successful at persuading us to buy things. Other people think that advertising is so common that we no longer pay attention to it.\n\nDiscuss both these views and give your own opinion.',
  },
  '15-4': {
    title: '努力就能成功',
    prompt:
      'In some cultures, children are often told that they can achieve anything if they try hard enough.\n\nWhat are the advantages and disadvantages of giving children this message?',
  },
  '16-1': {
    title: '住宅的历史',
    prompt:
      'In some countries, more and more people are becoming interested in finding out about the history of the house or building they live in.\n\nWhat are the reasons for this?\n\nHow can people research this?',
  },
  '16-2': {
    title: '广告强调新品',
    prompt:
      'In their advertising, businesses nowadays usually emphasise that their products are new in some way.\n\nWhy is this? Do you think it is a positive or negative development?',
  },
  '16-3': {
    title: '含糖食品涨价',
    prompt:
      'Many manufactured food and drink products contain high levels of sugar, which causes many health problems. Sugary products should be made more expensive to encourage people to consume less sugar.\n\nDo you agree or disagree?',
  },
  '16-4': {
    title: '无人驾驶',
    prompt:
      'In the future all cars, buses and trucks will be driverless. The only people travelling inside these vehicles will be passengers.\n\nDo you think the advantages of driverless vehicles outweigh the disadvantages?',
  },
  '17-1': {
    title: '冒险的利弊',
    prompt:
      'It is important for people to take risks, both in their professional lives and their personal lives.\n\nDo you think the advantages of taking risks outweigh the disadvantages?',
  },
  '17-2': {
    title: '孩子玩手机',
    prompt:
      'Some children spend hours every day on their smartphones.\n\nWhy is this the case? Do you think this is a positive or negative development?',
  },
  '17-3': {
    title: '专业人士海外工作',
    prompt:
      'Some people believe that professionals, such as doctors and engineers, should be required to work in the country where they did their training. Others believe they should be free to work in another country if they wish.\n\nDiscuss both these views and give your own opinion.',
  },
  '17-4': {
    title: '替代医学',
    prompt:
      'Nowadays, a growing number of people with health problems are trying alternative medicines and treatments instead of visiting their usual doctor.\n\nDo you think this is a positive or negative development?',
  },
  '18-1': {
    title: '科学的目标',
    prompt:
      "The most important aim of science should be to improve people's lives.\n\nTo what extent do you agree or disagree with this statement?",
  },
  '18-2': {
    title: '大学辅修',
    prompt:
      'Some university students want to learn about other subjects in addition to their main subjects. Others believe it is more important to give all their time and attention to studying for a qualification.\n\nDiscuss both these views and give your own opinion.',
  },
  '18-3': {
    title: '乡村人口减少',
    prompt:
      'In many countries around the world, rural people are moving to cities, so the population in the countryside is decreasing.\n\nDo you think this is a positive or negative development?',
  },
  '18-4': {
    title: '老龄化',
    prompt:
      'In many countries, people are now living longer than ever before. Some people say an ageing population creates problems for governments. Other people think there are benefits if society has more elderly people.\n\nTo what extent do the advantages of having an ageing population outweigh the disadvantages?',
  },
  '19-1': {
    title: '竞争还是合作',
    prompt:
      'Some people think that competition at work, at school and in daily life is a good thing. Others believe that we should try to cooperate more, rather than competing against each other.\n\nDiscuss both these views and give your own opinion.',
  },
  '19-2': {
    title: '缩短工作周',
    prompt:
      'The working week should be shorter and workers should have a longer weekend.\n\nDo you agree or disagree?',
  },
  '19-3': {
    title: '年轻人存钱',
    prompt:
      'It is important for everyone, including young people, to save money for their future.\n\nTo what extent do you agree or disagree with this statement?',
  },
  '19-4': {
    title: '全球食品',
    prompt:
      'In many countries nowadays, consumers can go to a supermarket and buy food produced all over the world.\n\nDo you think this is a positive or negative development?',
  },
  '20-2': {
    title: '学校长假',
    prompt:
      'In many countries, primary and secondary schools close for two months or more in the summer holidays.\n\nWhat is the value of long school holidays?\n\nWhat are the arguments in favour of shorter school holidays?',
  },
  '20-3': {
    title: '减少飞行',
    prompt:
      'Some people have decided to reduce the number of times they fly every year or to stop flying altogether.\n\nDo you think the environmental benefits of this development outweigh the disadvantages for individuals and businesses?',
  },
  '20-4': {
    title: '全球时尚',
    prompt:
      "Many aspects of the way people dress today are influenced by global fashion trends.\n\nHow has global fashion become such a strong influence on people's lives? Do you think this is a positive or negative development?",
  },
};

export function ieltsWritingPrompt(
  book: number,
  test: number,
  task: number,
): IeltsWritingPromptText | null {
  if (task === 1) {
    if (![15, 16, 17, 18, 19, 20].includes(book) || ![1, 2, 3, 4].includes(test)) return null;
    return {
      book,
      test: test as 1 | 2 | 3 | 4,
      task: 1,
      title: 'Task 1 图表描述',
      prompt: TASK1_PROMPT,
    };
  }
  if (task !== 2) return null;
  const item = TASK2_PROMPTS[`${book}-${test}`];
  if (!item) return null;
  return {
    book,
    test: test as 1 | 2 | 3 | 4,
    task: 2,
    title: item.title,
    prompt: item.prompt,
  };
}

export function hasIeltsWritingPrompt(book: number, test: number): boolean {
  return Boolean(TASK2_PROMPTS[`${book}-${test}`]);
}
