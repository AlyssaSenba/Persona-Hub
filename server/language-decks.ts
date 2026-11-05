import type { LanguageDeckId, LanguageId } from '../src/shared/types.ts';

export interface DeckWord {
  lemma: string;
  phonetic: string;
  meaning: string;
  example: string;
  tags: string[];
}

export interface LanguageDeckDef {
  id: LanguageDeckId;
  name: string;
  description: string;
  language: LanguageId;
  words: DeckWord[];
}

/**
 * 内置词表只放“能直接用”的小样；完整雅思/四级/JLPT 词表走导入，
 * 不把几千条数据塞进安装包（见 D024/D025 与 docs/MEMORY_MODULES.md 的边界）。
 */
export const LANGUAGE_DECKS: LanguageDeckDef[] = [
  {
    id: 'cet4',
    name: '英语四级',
    description: '四级核心词小样（20 个）；可以导入或手动添加更多。',
    language: 'en',
    words: [
      { lemma: 'abandon', phonetic: '/əˈbændən/', meaning: '放弃；抛弃', example: 'They had to abandon the plan because of the rain.', tags: ['cet4'] },
      { lemma: 'absorb', phonetic: '/əbˈzɔːb/', meaning: '吸收；理解', example: 'Plants absorb water through their roots.', tags: ['cet4'] },
      { lemma: 'academic', phonetic: '/ˌækəˈdemɪk/', meaning: '学术的', example: 'She is writing an academic paper on memory.', tags: ['cet4'] },
      { lemma: 'accurate', phonetic: '/ˈækjərət/', meaning: '准确的', example: 'The report is accurate and easy to read.', tags: ['cet4'] },
      { lemma: 'adapt', phonetic: '/əˈdæpt/', meaning: '适应；改编', example: 'It took him a month to adapt to the new job.', tags: ['cet4'] },
      { lemma: 'adequate', phonetic: '/ˈædɪkwət/', meaning: '足够的', example: 'Make sure you get adequate sleep before the exam.', tags: ['cet4'] },
      { lemma: 'advocate', phonetic: '/ˈædvəkeɪt/', meaning: '提倡；拥护者', example: 'She advocates for quieter public spaces.', tags: ['cet4'] },
      { lemma: 'alternative', phonetic: '/ɔːlˈtɜːnətɪv/', meaning: '替代的；备选', example: 'We need an alternative route when the road is closed.', tags: ['cet4'] },
      { lemma: 'analyze', phonetic: '/ˈænəlaɪz/', meaning: '分析', example: "Let's analyze the data before making a decision.", tags: ['cet4'] },
      { lemma: 'anticipate', phonetic: '/ænˈtɪsɪpeɪt/', meaning: '预期；预料', example: 'We anticipate a busy week after the holiday.', tags: ['cet4'] },
      { lemma: 'apparent', phonetic: '/əˈpærənt/', meaning: '明显的；表面的', example: 'It became apparent that the file was missing.', tags: ['cet4'] },
      { lemma: 'approach', phonetic: '/əˈprəʊtʃ/', meaning: '方法；接近', example: 'This approach saves time but needs more testing.', tags: ['cet4'] },
      { lemma: 'assess', phonetic: '/əˈses/', meaning: '评估', example: 'The teacher will assess your writing next week.', tags: ['cet4'] },
      { lemma: 'assume', phonetic: '/əˈsjuːm/', meaning: '假设；以为', example: "Don't assume the meeting is cancelled.", tags: ['cet4'] },
      { lemma: 'benefit', phonetic: '/ˈbenɪfɪt/', meaning: '好处；受益', example: 'Walking every day benefits your heart.', tags: ['cet4'] },
      { lemma: 'capacity', phonetic: '/kəˈpæsəti/', meaning: '容量；能力', example: 'The room has a capacity of fifty people.', tags: ['cet4'] },
      { lemma: 'challenge', phonetic: '/ˈtʃælɪndʒ/', meaning: '挑战', example: 'Learning a language is a long-term challenge.', tags: ['cet4'] },
      { lemma: 'circumstance', phonetic: '/ˈsɜːkəmstəns/', meaning: '情况', example: 'Under no circumstances should you share the key.', tags: ['cet4'] },
      { lemma: 'consume', phonetic: '/kənˈsjuːm/', meaning: '消耗；消费', example: 'This app consumes very little memory.', tags: ['cet4'] },
      { lemma: 'contribute', phonetic: '/kənˈtrɪbjuːt/', meaning: '贡献；促成', example: 'Everyone contributed something to the project.', tags: ['cet4'] },
    ],
  },
  {
    id: 'daily',
    name: '日常高频',
    description: '生活场景高频词小样（12 个）；适合日常/看剧。',
    language: 'en',
    words: [
      { lemma: 'commute', phonetic: '/kəˈmjuːt/', meaning: '通勤', example: 'My commute takes about forty minutes.', tags: ['daily'] },
      { lemma: 'grocery', phonetic: '/ˈɡrəʊsəri/', meaning: '食品杂货', example: 'I need to buy some groceries after work.', tags: ['daily'] },
      { lemma: 'laundry', phonetic: '/ˈlɔːndri/', meaning: '洗衣；要洗的衣物', example: 'The laundry is still in the machine.', tags: ['daily'] },
      { lemma: 'appointment', phonetic: '/əˈpɔɪntmənt/', meaning: '预约', example: 'I have a dentist appointment at four.', tags: ['daily'] },
      { lemma: 'receipt', phonetic: '/rɪˈsiːt/', meaning: '收据', example: 'Keep the receipt in case you need a refund.', tags: ['daily'] },
      { lemma: 'refund', phonetic: '/ˈriːfʌnd/', meaning: '退款', example: 'The shop gave me a full refund.', tags: ['daily'] },
      { lemma: 'deadline', phonetic: '/ˈdedlaɪn/', meaning: '截止日期', example: 'The deadline is Friday afternoon.', tags: ['daily'] },
      { lemma: 'errand', phonetic: '/ˈerənd/', meaning: '差事', example: 'I have a few errands to run downtown.', tags: ['daily'] },
      { lemma: 'recipe', phonetic: '/ˈresəpi/', meaning: '食谱', example: 'This recipe only needs five ingredients.', tags: ['daily'] },
      { lemma: 'overdue', phonetic: '/ˌəʊvəˈdjuː/', meaning: '过期的；逾期的', example: 'The library book is two days overdue.', tags: ['daily'] },
      { lemma: 'recharge', phonetic: '/ˌriːˈtʃɑːdʒ/', meaning: '充电', example: 'I need to recharge my headphones.', tags: ['daily'] },
      { lemma: 'takeout', phonetic: '/ˈteɪkaʊt/', meaning: '外卖', example: "Let's order takeout instead of cooking.", tags: ['daily'] },
    ],
  },
];

export function languageDeck(id: string): LanguageDeckDef | null {
  return LANGUAGE_DECKS.find((deck) => deck.id === id) ?? null;
}
