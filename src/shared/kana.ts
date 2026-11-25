export type KanaScript = 'hiragana' | 'katakana';

export interface KanaCell {
  kana: string;
  romaji: string;
  row: string;
}

interface RowDef {
  row: string;
  hiragana: Array<[string, string] | null>;
  katakana: Array<[string, string] | null>;
}

const BASIC_ROWS: RowDef[] = [
  {
    row: 'あ',
    hiragana: [['あ', 'a'], ['い', 'i'], ['う', 'u'], ['え', 'e'], ['お', 'o']],
    katakana: [['ア', 'a'], ['イ', 'i'], ['ウ', 'u'], ['エ', 'e'], ['オ', 'o']],
  },
  {
    row: 'か',
    hiragana: [['か', 'ka'], ['き', 'ki'], ['く', 'ku'], ['け', 'ke'], ['こ', 'ko']],
    katakana: [['カ', 'ka'], ['キ', 'ki'], ['ク', 'ku'], ['ケ', 'ke'], ['コ', 'ko']],
  },
  {
    row: 'さ',
    hiragana: [['さ', 'sa'], ['し', 'shi'], ['す', 'su'], ['せ', 'se'], ['そ', 'so']],
    katakana: [['サ', 'sa'], ['シ', 'shi'], ['ス', 'su'], ['セ', 'se'], ['ソ', 'so']],
  },
  {
    row: 'た',
    hiragana: [['た', 'ta'], ['ち', 'chi'], ['つ', 'tsu'], ['て', 'te'], ['と', 'to']],
    katakana: [['タ', 'ta'], ['チ', 'chi'], ['ツ', 'tsu'], ['テ', 'te'], ['ト', 'to']],
  },
  {
    row: 'な',
    hiragana: [['な', 'na'], ['に', 'ni'], ['ぬ', 'nu'], ['ね', 'ne'], ['の', 'no']],
    katakana: [['ナ', 'na'], ['ニ', 'ni'], ['ヌ', 'nu'], ['ネ', 'ne'], ['ノ', 'no']],
  },
  {
    row: 'は',
    hiragana: [['は', 'ha'], ['ひ', 'hi'], ['ふ', 'fu'], ['へ', 'he'], ['ほ', 'ho']],
    katakana: [['ハ', 'ha'], ['ヒ', 'hi'], ['フ', 'fu'], ['ヘ', 'he'], ['ホ', 'ho']],
  },
  {
    row: 'ま',
    hiragana: [['ま', 'ma'], ['み', 'mi'], ['む', 'mu'], ['め', 'me'], ['も', 'mo']],
    katakana: [['マ', 'ma'], ['ミ', 'mi'], ['ム', 'mu'], ['メ', 'me'], ['モ', 'mo']],
  },
  {
    row: 'や',
    hiragana: [['や', 'ya'], null, ['ゆ', 'yu'], null, ['よ', 'yo']],
    katakana: [['ヤ', 'ya'], null, ['ユ', 'yu'], null, ['ヨ', 'yo']],
  },
  {
    row: 'ら',
    hiragana: [['ら', 'ra'], ['り', 'ri'], ['る', 'ru'], ['れ', 're'], ['ろ', 'ro']],
    katakana: [['ラ', 'ra'], ['リ', 'ri'], ['ル', 'ru'], ['レ', 're'], ['ロ', 'ro']],
  },
  {
    row: 'わ',
    hiragana: [['わ', 'wa'], null, null, null, ['を', 'wo']],
    katakana: [['ワ', 'wa'], null, null, null, ['ヲ', 'wo']],
  },
  {
    row: 'ん',
    hiragana: [['ん', 'n'], null, null, null, null],
    katakana: [['ン', 'n'], null, null, null, null],
  },
];

const VOICED_ROWS: RowDef[] = [
  {
    row: 'が',
    hiragana: [['が', 'ga'], ['ぎ', 'gi'], ['ぐ', 'gu'], ['げ', 'ge'], ['ご', 'go']],
    katakana: [['ガ', 'ga'], ['ギ', 'gi'], ['グ', 'gu'], ['ゲ', 'ge'], ['ゴ', 'go']],
  },
  {
    row: 'ざ',
    hiragana: [['ざ', 'za'], ['じ', 'ji'], ['ず', 'zu'], ['ぜ', 'ze'], ['ぞ', 'zo']],
    katakana: [['ザ', 'za'], ['ジ', 'ji'], ['ズ', 'zu'], ['ゼ', 'ze'], ['ゾ', 'zo']],
  },
  {
    row: 'だ',
    hiragana: [['だ', 'da'], ['ぢ', 'ji'], ['づ', 'zu'], ['で', 'de'], ['ど', 'do']],
    katakana: [['ダ', 'da'], ['ヂ', 'ji'], ['ヅ', 'zu'], ['デ', 'de'], ['ド', 'do']],
  },
  {
    row: 'ば',
    hiragana: [['ば', 'ba'], ['び', 'bi'], ['ぶ', 'bu'], ['べ', 'be'], ['ぼ', 'bo']],
    katakana: [['バ', 'ba'], ['ビ', 'bi'], ['ブ', 'bu'], ['ベ', 'be'], ['ボ', 'bo']],
  },
  {
    row: 'ぱ',
    hiragana: [['ぱ', 'pa'], ['ぴ', 'pi'], ['ぷ', 'pu'], ['ぺ', 'pe'], ['ぽ', 'po']],
    katakana: [['パ', 'pa'], ['ピ', 'pi'], ['プ', 'pu'], ['ペ', 'pe'], ['ポ', 'po']],
  },
];

/** 平假名/片假名基本表（含浊音/半浊音），用于五十音图和认读练习。 */
export function kanaRows(script: KanaScript, voiced = false): KanaCell[][] {
  return (voiced ? VOICED_ROWS : BASIC_ROWS).map((row) =>
    row[script].map((cell) =>
      cell ? { kana: cell[0], romaji: cell[1], row: row.row } : null,
    ),
  ).map((cells) => cells.filter((cell): cell is KanaCell => Boolean(cell)));
}

export function allKana(script: KanaScript, voiced = false): KanaCell[] {
  return kanaRows(script, voiced).flat();
}

/** 允许的等价罗马音写法；判分时忽略大小写和空格。 */
const ALIASES: Record<string, string[]> = {
  shi: ['si'],
  chi: ['ti'],
  tsu: ['tu'],
  fu: ['hu'],
  ji: ['zi'],
  wo: ['o'],
};

export function normalizeRomaji(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '');
}

export function checkRomaji(input: string, expected: string): boolean {
  const value = normalizeRomaji(input);
  const target = normalizeRomaji(expected);
  if (!value) return false;
  return value === target || (ALIASES[target] ?? []).includes(value);
}

/** 从全部假名里抽 4 个不同罗马音选项，正确项随机插入。 */
export function kanaQuizOptions(
  correct: KanaCell,
  pool: KanaCell[],
  random: () => number = Math.random,
): string[] {
  const distractors = new Set<string>();
  let guard = 0;
  while (distractors.size < 3 && guard < 200) {
    const candidate = pool[Math.floor(random() * pool.length)];
    if (candidate && candidate.romaji !== correct.romaji) distractors.add(candidate.romaji);
    guard += 1;
  }
  // 随机源退化（或池子太小）时按池子顺序补齐，避免死循环。
  for (const candidate of pool) {
    if (distractors.size >= 3) break;
    if (candidate.romaji !== correct.romaji) distractors.add(candidate.romaji);
  }
  const options = [correct.romaji, ...distractors].slice(0, 4);
  for (let index = options.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [options[index], options[swap]] = [options[swap] ?? '', options[index] ?? ''];
  }
  return options;
}
