import { z } from 'zod';
import {
  HAINAN_ACW_WEEKS,
  HAINAN_EAP_WEEKS,
  type HainanWeek,
} from '../../src/shared/hainan.ts';
import { LANGUAGE_DECKS, type LanguageDeckDef } from '../language-decks.ts';

/**
 * 只读内容包目录。
 *
 * 这里只登记“有哪些内容、来源/许可/在哪里”，不搬词表数据，也不读
 * `data/ielts-pages`、`data/hainan` 等本机文件；后续可以让前端按 catalog
 * 选择内容，再逐步把现有 deck/course 的加载路径统一。
 */
export const ContentPackSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['deck', 'phrasebank', 'course', 'exam']),
  title: z.string().min(1),
  description: z.string(),
  language: z.enum(['en', 'ja', 'zh', 'multi']),
  version: z.string().min(1),
  source: z.string().min(1),
  license: z.string().min(1),
  /** 数据入口（仓库内路径 + 可选锚点）；不是远程 URL，也不会在这里复制文件。 */
  entriesPath: z.string().min(1),
  count: z.number().int().nonnegative().optional(),
  hidden: z.boolean().optional(),
});

export type ContentPack = z.infer<typeof ContentPackSchema>;

interface DeckMeta {
  source: string;
  license: string;
  entriesPath: string;
}

const DECK_META: Record<string, DeckMeta> = {
  cet4: {
    source: 'Persona Hub 手写四级小样',
    license: '项目自有',
    entriesPath: 'server/language-decks.ts#cet4',
  },
  daily: {
    source: 'Persona Hub 手写日常小样',
    license: '项目自有',
    entriesPath: 'server/language-decks.ts#daily',
  },
  ielts: {
    source:
      'hefengxian/ielts-vocabulary（MIT，词表）+ open-dict-data/ipa-dict（MIT，音标）',
    license: 'MIT',
    entriesPath: 'server/decks/ielts.json',
  },
  phrasebank: {
    source: 'University of Manchester Academic Phrasebank（精选改写）',
    license: '仅个人学习；再分发/商用需 University of Manchester 授权',
    entriesPath: 'server/decks/phrasebank.ts',
  },
  'ja-n5': {
    source: 'Persona Hub 手写 JLPT N5 小样',
    license: '项目自有',
    entriesPath: 'server/decks/ja-n5.ts',
  },
};

const HAINAN_LICENSE = '仅本机个人学习；课程资料在 data/hainan，不进安装包/不对外分发';

function deckMeta(deck: LanguageDeckDef): DeckMeta {
  const known = DECK_META[deck.id];
  if (known) return known;
  if (deck.id.startsWith('hainan-')) {
    return {
      source: '海南 EAP/ACW 课程词汇（Cloud Campus 本地快照）',
      license: HAINAN_LICENSE,
      entriesPath: 'src/shared/hainan.ts#hainanVocabDeckId',
    };
  }
  return {
    source: 'Persona Hub 内置词表',
    license: '项目自有',
    entriesPath: 'server/language-decks.ts',
  };
}

function deckPack(deck: LanguageDeckDef): ContentPack {
  const meta = deckMeta(deck);
  const hainan = deck.id.startsWith('hainan-');
  return {
    id: `deck:${deck.id}`,
    kind: deck.kind === 'phrase' ? 'phrasebank' : 'deck',
    title: deck.name,
    description: deck.description,
    language: deck.language,
    version: '1.0.0',
    source: meta.source,
    license: meta.license,
    entriesPath: meta.entriesPath,
    count: deck.words.length,
    ...(hainan ? { hidden: true } : {}),
  };
}

function coursePacks(
  course: 'eap' | 'acw',
  weeks: HainanWeek[],
  entriesPath: string,
): ContentPack[] {
  return weeks.map((week) => ({
    id: `course:${course}-w${week.week}`,
    kind: 'course',
    title: `${course.toUpperCase()} 第${week.week}周 · ${week.title}`,
    description: `RW ${week.rw.length} 项 / LS ${week.ls.length} 项 / 词汇 ${week.vocab.length} 个`,
    language: 'en',
    version: '1.0.0',
    source: '海南 Cloud Campus 课程地图（本地快照）',
    license: HAINAN_LICENSE,
    entriesPath,
    count: week.vocab.length,
  }));
}

/** 当前可注册的只读内容包；顺序稳定，便于前端展示和测试断言。 */
export function contentCatalog(): ContentPack[] {
  const packs: ContentPack[] = [
    ...LANGUAGE_DECKS.map(deckPack),
    ...coursePacks('eap', HAINAN_EAP_WEEKS, 'src/shared/hainan.ts#HAINAN_EAP_WEEKS'),
    ...coursePacks('acw', HAINAN_ACW_WEEKS, 'src/shared/hainan.ts#HAINAN_ACW_WEEKS'),
  ];
  // 内部数据也走一次 Zod：防止后续手改 catalog 时漏字段/写错枚举。
  return packs.map((pack) => ContentPackSchema.parse(pack));
}
