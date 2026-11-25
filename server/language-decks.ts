import fs from 'node:fs';
import type { LanguageDeckId, LanguageId } from '../src/shared/types.ts';
import {
  HAINAN_ACW_WEEKS,
  HAINAN_EAP_WEEKS,
  hainanVocabDeckId,
  type HainanWeek,
} from '../src/shared/hainan.ts';
import { PHRASEBANK_WORDS } from './decks/phrasebank.ts';

export interface DeckWord {
  lemma: string;
  phonetic: string;
  /** 日语假名读音；英语为空。 */
  kana?: string;
  /** 日语罗马音；英语为空。 */
  romaji?: string;
  meaning: string;
  example: string;
  tags: string[];
}

export interface LanguageDeckDef {
  id: LanguageDeckId;
  name: string;
  description: string;
  language: LanguageId;
  /** 普通单词卡，或“中文情境 → 英文句式”的短语卡。 */
  kind?: 'word' | 'phrase';
  words: DeckWord[];
}

interface DeckDataFile {
  description?: string;
  words?: Array<[string, string, string?, string?]>;
}

interface PhoneticDataFile {
  phonetics?: Record<string, string>;
}

/** 雅思音标由 `scripts/build-ielts-phonetics.mjs` 生成（MIT，见 THIRD_PARTY_NOTICES.md）。 */
function readIeltsPhonetics(): Record<string, string> {
  try {
    const raw = fs.readFileSync(new URL('./decks/ielts-phonetics.json', import.meta.url), 'utf8');
    const data = JSON.parse(raw) as PhoneticDataFile;
    return data.phonetics ?? {};
  } catch {
    return {};
  }
}

/** 雅思词表来自 `server/decks/ielts.json`（MIT，见 THIRD_PARTY_NOTICES.md）。 */
function readIeltsDeck(): { description: string; words: DeckWord[] } {
  try {
    const raw = fs.readFileSync(new URL('./decks/ielts.json', import.meta.url), 'utf8');
    const data = JSON.parse(raw) as DeckDataFile;
    const phonetics = readIeltsPhonetics();
    const words = (data.words ?? [])
      .map(([lemma, meaning, example, category]) => ({
        lemma: String(lemma ?? '').trim(),
        phonetic: phonetics[String(lemma ?? '').trim()] ?? '',
        meaning: String(meaning ?? '').trim(),
        example: String(example ?? '').trim(),
        // 第一个标签是主题分类，第二个固定 ielts；新词均衡会按第一个标签分桶。
        tags: [String(category ?? '').trim() || '未分类', 'ielts'],
      }))
      .filter((word) => word.lemma && word.meaning);
    return {
      description: data.description || `雅思主题词汇（${words.length} 词）`,
      words,
    };
  } catch {
    return { description: '雅思词表数据缺失，请重新安装或导入词表。', words: [] };
  }
}

const IELTS_DECK = readIeltsDeck();

interface JapaneseDeckFile {
  description?: string;
  words?: Array<{
    lemma?: string;
    kana?: string;
    romaji?: string;
    meaning?: string;
    example?: string;
    tags?: string[];
  }>;
}

/** 日语 N5 词表：`scripts/build-ja-n5.mts` 从 OpenJLPT/日中词库/Kanjium 生成。 */
function readJapaneseDeck(): { description: string; words: DeckWord[] } {
  try {
    const raw = fs.readFileSync(new URL('./decks/ja-n5.json', import.meta.url), 'utf8');
    const data = JSON.parse(raw) as JapaneseDeckFile;
    const words = (data.words ?? [])
      .map((word) => ({
        lemma: String(word.lemma ?? '').trim(),
        phonetic: '',
        kana: String(word.kana ?? '').trim(),
        romaji: String(word.romaji ?? '').trim(),
        meaning: String(word.meaning ?? '').trim(),
        example: String(word.example ?? '').trim(),
        tags: Array.isArray(word.tags) ? word.tags.map(String) : ['ja', 'n5'],
      }))
      .filter((word) => word.lemma && word.meaning);
    return {
      description: data.description || `日语 N5 词库（${words.length} 词）`,
      words,
    };
  } catch {
    return { description: '日语 N5 词库数据缺失，请重新安装。', words: [] };
  }
}

const JAPANESE_DECK = readJapaneseDeck();

/**
 * 海南 EAP/ACW 每周词汇直接复用现有词表/FSRS 体系：一周一个内置词表，
 * 不另做复习界面。英文释义放在 example（卡片上的补充段落），中文释义仍放 meaning。
 */
function buildHainanDecks(): LanguageDeckDef[] {
  const build = (course: 'eap' | 'acw', weeks: HainanWeek[]): LanguageDeckDef[] =>
    weeks.map((week) => ({
      id: hainanVocabDeckId(course, week.week),
      name: `${course.toUpperCase()} 第${week.week}周词汇`,
      description: `海南 ${course.toUpperCase()} 第${week.week}周：${week.title}（${week.vocab.length} 词）`,
      language: 'en',
      words: week.vocab.map((item) => ({
        lemma: item.term,
        phonetic: '',
        meaning: item.meaning,
        example: item.definition ? `Definition: ${item.definition}` : '',
        tags: ['hainan', course, `w${week.week}`],
      })),
    }));
  return [...build('eap', HAINAN_EAP_WEEKS), ...build('acw', HAINAN_ACW_WEEKS)];
}

/**
 * 内置词表：四级/日常是手写小样，雅思是从 MIT 词表转来的完整主题词表，
 * 日语是 JLPT N5 的 60 词小样。更大的考试词表继续走导入，不把音频/大词库塞进安装包。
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
  {
    id: 'ielts',
    name: '雅思',
    description: IELTS_DECK.description,
    language: 'en',
    words: IELTS_DECK.words,
  },
  {
    id: 'phrasebank',
    name: '学术句式（Phrasebank）',
    description: `曼大 Academic Phrasebank 精选 ${PHRASEBANK_WORDS.length} 条；按论文部分 + 通用写作功能分类，正面给中文写作情境，翻面看英文句式 + 例句。`,
    language: 'en',
    kind: 'phrase',
    words: PHRASEBANK_WORDS,
  },
  {
    id: 'ja-n5',
    name: '日语 N5',
    description: JAPANESE_DECK.description,
    language: 'ja',
    words: JAPANESE_DECK.words,
  },
  ...buildHainanDecks(),
];

export function languageDeck(id: string): LanguageDeckDef | null {
  return LANGUAGE_DECKS.find((deck) => deck.id === id) ?? null;
}
