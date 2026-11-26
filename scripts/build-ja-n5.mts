/**
 * 生成日语 N5 词库：OpenJLPT N5（674 词，振假名/例句）+ 日中词库（中文释义）+ Kanjium 维基词频（排序）。
 *
 *   node --experimental-strip-types --no-warnings scripts/build-ja-n5.mts
 *
 * 数据许可：OpenJLPT CC BY-SA 4.0；Japanese-Chinese-thesaurus Unlicense；Kanjium CC BY-SA 4.0。
 * 输出：server/decks/ja-n5.json（提交进仓库，运行时不联网）。
 *
 * 注意：仓库里的 ja-n5.json 已在 2.172 人工抽查修正（词义/例句翻译/标签）；
 * 直接重跑本脚本会覆盖这些修正，需要先备份并重放修正，或先合并再生成。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const OPENJLPT_N5 =
  'https://raw.githubusercontent.com/evanclan/OpenJLPT/main/data/json/vocab/n5.json';
const THESAURUS =
  'https://raw.githubusercontent.com/lxl66566/Japanese-Chinese-thesaurus/main/final.json';
const FREQ =
  'https://raw.githubusercontent.com/mifunetoshiro/kanjium/master/data/source_files/raw/wikipedia_freq.txt';
const OUT = 'server/decks/ja-n5.json';
const cacheArg = process.argv.find((item) => item.startsWith('--cache-dir='));
const CACHE_DIR = cacheArg ? cacheArg.slice('--cache-dir='.length) : '';

interface OpenJlptWord {
  word: string;
  reading: string;
  romaji: string;
  meanings: string[];
  pos?: string[];
  examples?: Array<{ ja: string; furigana?: string; en?: string }>;
}

async function download(url: string, name: string): Promise<string> {
  const dir = CACHE_DIR || path.join(os.tmpdir(), 'ph-ja-n5-cache');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return fs.readFileSync(file, 'utf8');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  const text = await res.text();
  fs.writeFileSync(file, text, 'utf8');
  return text;
}

function cleanMeaning(value: string): string {
  return value
    .replace(/^[（(][^）)]*[）)]\s*/u, '')
    .replace(/^[①-⑳⓪0-9]+\s*/u, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 120);
}

function posTag(pos: string[] | undefined): string {
  const first = pos?.[0] ?? '';
  if (first.startsWith('v')) return 'verb';
  if (first === 'n' || first === 'pn') return 'noun';
  if (first === 'adj') return 'adjective';
  if (first === 'adv') return 'adverb';
  if (first === 'exp') return 'expression';
  return 'other';
}

async function main(): Promise<void> {
  const [n5Text, thesaurusText, freqText] = await Promise.all([
    download(OPENJLPT_N5, 'n5.json'),
    download(THESAURUS, 'thesaurus.json'),
    download(FREQ, 'wikipedia_freq.txt'),
  ]);
  const words = JSON.parse(n5Text) as OpenJlptWord[];
  const thesaurus = JSON.parse(thesaurusText) as Record<string, string>;
  const freq = new Map<string, number>();
  for (const line of freqText.split('\n')) {
    const [word, count] = line.trim().split('\t');
    if (!word || word.startsWith('#') || !count) continue;
    freq.set(word, Number(count) || 0);
  }

  const missingChinese: string[] = [];
  const merged = words.map((word, index) => {
    const zhRaw = thesaurus[word.word] ?? thesaurus[word.reading] ?? '';
    const zh = zhRaw ? cleanMeaning(zhRaw) : '';
    if (!zh) missingChinese.push(word.word);
    const example = word.examples?.find((item) => item.furigana) ?? word.examples?.[0];
    return {
      lemma: word.word,
      kana: word.reading,
      romaji: word.romaji,
      meaning: zh || word.meanings.join('；'),
      example: example ? example.furigana || example.ja : '',
      tags: ['ja', 'n5', posTag(word.pos)],
      freq: freq.get(word.word) ?? 0,
      index,
    };
  });

  merged.sort((left, right) => {
    if (right.freq !== left.freq) return right.freq - left.freq;
    return left.index - right.index;
  });

  const output = {
    description: `OpenJLPT N5 全量 ${merged.length} 词；中文释义来自日中词库（缺 ${missingChinese.length} 条时回退英文），例句来自 Tatoeba/OpenJLPT，词频来自 Kanjium 维基统计。`,
    source: 'OpenJLPT (CC BY-SA 4.0), Japanese-Chinese-thesaurus (Unlicense), Kanjium (CC BY-SA 4.0)',
    missingChinese,
    words: merged.map(({ freq, index, ...word }) => word),
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(
    `wrote ${OUT}: ${merged.length} words, missingChinese=${missingChinese.length}, bytes=${fs.statSync(OUT).size}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
