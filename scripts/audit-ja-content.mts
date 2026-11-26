/**
 * 只读抽查日语 N5 词库/语法数据（不调模型、不写文件）。
 *
 *   node --experimental-strip-types --no-warnings scripts/audit-ja-content.mts
 *   ... --sample=40          每份数据抽取多少条人工复核样本
 *   ... --theme=日常          只看某个主题的词条样本
 *
 * 输出分四块：
 * 1. 结构检查：数量、主题、缺中文、振假名括号、例句是否含词形；
 * 2. 严重问题：缺中文、中文混假名、括号不配对、Tatoeba id 泄漏、主题缺失/重复；
 * 3. 提示项：重复译文/重复例句（同一 Tatoeba 句可能挂到多个词）、词典风格标签、活用导致的词形误判；
 * 4. 抽样：按固定步长抽取，便于人工核对语气/专有名词。
 */
import fs from 'node:fs';

const DECK_PATH = 'server/decks/ja-n5.json';
const GRAMMAR_PATH = 'src/shared/ja-grammar-n5n3.json';
const THEMES = ['旅行', '日常', '校园', '工作', '情感', '自然', '食物', '其他'];

const sampleArg = process.argv.find((item) => item.startsWith('--sample='));
const sampleSize = sampleArg ? Math.max(0, Number(sampleArg.slice('--sample='.length)) || 0) : 30;
const themeArg = process.argv.find((item) => item.startsWith('--theme='));
const onlyTheme = themeArg ? themeArg.slice('--theme='.length) : '';

interface DeckWord {
  lemma: string;
  kana: string;
  romaji: string;
  meaning: string;
  example: string;
  tags: string[];
}
interface DeckFile {
  description: string;
  source: string;
  missingChinese?: string[];
  words: DeckWord[];
}
interface GrammarPoint {
  id: string;
  level: string;
  pattern: string;
  meaningZh: string;
  meaningEn: string;
  examples?: Array<{ ja: string; en: string }>;
}

const deck = JSON.parse(fs.readFileSync(DECK_PATH, 'utf8')) as DeckFile;
const grammar = JSON.parse(fs.readFileSync(GRAMMAR_PATH, 'utf8')) as {
  points: GrammarPoint[];
};

function stripFurigana(text: string): string {
  return text.replace(/\{([^}|]*)\|([^}]*)\}/g, '$1');
}

function countChar(text: string, char: string): number {
  return [...text].filter((item) => item === char).length;
}

const problems: string[] = [];
const styleHints: string[] = [];
const lemmaHints: string[] = [];
const duplicateMeanings: string[] = [];
const duplicateChinese: string[] = [];
const themeCounts = new Map<string, number>();
const meaningSeen = new Map<string, string[]>();
const zhSeen = new Map<string, string[]>();
const exampleSeen = new Map<string, string>();

for (const word of deck.words) {
  const themes = word.tags.filter((tag) => THEMES.includes(tag));
  for (const theme of themes) themeCounts.set(theme, (themeCounts.get(theme) ?? 0) + 1);
  if (themes.length !== 1) {
    problems.push(`主题数量=${themes.length}：${word.lemma}（${themes.join('/') || '无'}）`);
  }
  if (!/[\u4e00-\u9fff]/u.test(word.meaning)) {
    problems.push(`词义没有中文：${word.lemma} → ${word.meaning}`);
  } else if (
    /【[^】]*[\u3040-\u30ff][^】]*】/u.test(word.meaning) ||
    /（[^）]*[\u3040-\u30ff][^）]*）/u.test(word.meaning)
  ) {
    styleHints.push(`词义含日文词性/读音标签：${word.lemma} → ${word.meaning}`);
  } else if (/[\u3040-\u30ff]/u.test(word.meaning)) {
    styleHints.push(`词义混入假名：${word.lemma} → ${word.meaning}`);
  }
  if (/^(名词|动词|形容词|副词|接续词|感叹词|代词|数词)\s*/u.test(word.meaning)) {
    styleHints.push(`词义带词性前缀：${word.lemma} → ${word.meaning}`);
  }
  meaningSeen.set(word.meaning, [...(meaningSeen.get(word.meaning) ?? []), word.lemma]);

  const lines = word.example.split('\n');
  if (word.example && lines.length < 2) {
    problems.push(`例句缺中文：${word.lemma} → ${word.example}`);
  }
  if (lines.length >= 2) {
    const [ja, zh] = lines;
    const stripped = stripFurigana(ja);
    const base = word.lemma;
    const kana = word.kana;
    if (!stripped.includes(base) && !stripped.includes(kana)) {
      // 只作提示：动词/形容词会变形，不能用原形直接判断对错。
      lemmaHints.push(`${word.lemma}（${kana}）→ ${stripped}`);
    }
    if (/[\u3040-\u30ff]/u.test(zh)) {
      problems.push(`例句中文混入假名：${word.lemma} → ${zh}`);
    }
    if (zh.trim() === ja.trim()) {
      problems.push(`例句中文与日文相同：${word.lemma} → ${zh}`);
    }
    if (zh.includes('{') || zh.includes('}')) {
      problems.push(`例句中文残留括号：${word.lemma} → ${zh}`);
    }
    if ([...zh].length < 2) problems.push(`例句中文过短：${word.lemma} → ${zh}`);
    if ([...zh].length > 120) problems.push(`例句中文过长：${word.lemma} → ${zh}`);
    zhSeen.set(zh, [...(zhSeen.get(zh) ?? []), word.lemma]);
  }
  if (countChar(word.example, '{') !== countChar(word.example, '}')) {
    problems.push(`振假名括号不配对：${word.lemma} → ${word.example}`);
  }
  if (/\{[^}]*#[0-9]+[^}]*\}/u.test(word.example)) {
    problems.push(`振假名读数里混入编号：${word.lemma} → ${word.example}`);
  }
  if (exampleSeen.has(word.example)) {
    styleHints.push(`例句重复：${word.lemma} 与 ${exampleSeen.get(word.example)}`);
  }
  exampleSeen.set(word.example, word.lemma);
}

for (const [meaning, lemmas] of meaningSeen) {
  if (lemmas.length > 1) duplicateMeanings.push(`${lemmas.join('/')} → ${meaning}`);
}
for (const [zh, lemmas] of zhSeen) {
  if (lemmas.length > 1) duplicateChinese.push(`${lemmas.join('/')} → ${zh}`);
}

const grammarProblems: string[] = [];
for (const point of grammar.points) {
  if (!point.meaningZh) grammarProblems.push(`语法缺中文：${point.id}`);
  else if (!/[\u4e00-\u9fff]/u.test(point.meaningZh)) {
    grammarProblems.push(`语法中文无汉字：${point.id} → ${point.meaningZh}`);
  }
  if (point.meaningZh && point.meaningZh === point.meaningEn) {
    grammarProblems.push(`语法中文等于英文：${point.id} → ${point.meaningZh}`);
  }
  if (point.meaningZh.includes('\\n')) {
    grammarProblems.push(`语法中文含字面 \\n：${point.id} → ${point.meaningZh}`);
  }
}

console.log('== 结构 ==');
console.log(`词条：${deck.words.length}`);
console.log(`有例句：${deck.words.filter((word) => word.example).length}`);
console.log(
  `有例句中文：${deck.words.filter((word) => word.example.split('\n').length >= 2).length}`,
);
console.log(`主题标签：${deck.words.filter((word) => word.tags.some((tag) => THEMES.includes(tag))).length}`);
console.log(`语法点：${grammar.points.length}；有中文：${grammar.points.filter((point) => point.meaningZh).length}`);
console.log(
  `主题分布：${[...themeCounts.entries()].map(([theme, count]) => `${theme} ${count}`).join(' / ')}`,
);

console.log(`\n== 严重问题（${problems.length}）==`);
for (const item of problems) console.log(item);
console.log(`\n== 语法问题（${grammarProblems.length}）==`);
for (const item of grammarProblems) console.log(item);
console.log(`\n== 提示：词典风格标签（${styleHints.length}）==`);
for (const item of styleHints) console.log(item);
console.log(`\n== 提示：重复词义（${duplicateMeanings.length}）==`);
for (const item of duplicateMeanings) console.log(item);
console.log(`\n== 提示：重复例句中文（${duplicateChinese.length}）==`);
for (const item of duplicateChinese) console.log(item);
console.log(`\n== 提示：例句可能不含词形（${lemmaHints.length}，活用属正常）==`);
for (const item of lemmaHints) console.log(item);

function sample<T>(items: T[], size: number): T[] {
  if (size <= 0) return [];
  if (items.length <= size) return items;
  const step = items.length / size;
  return Array.from({ length: size }, (_, index) => items[Math.floor(index * step)]).filter(
    (item): item is T => Boolean(item),
  );
}

const words = onlyTheme
  ? deck.words.filter((word) => word.tags.includes(onlyTheme))
  : deck.words;
console.log(`\n== 词条抽样（${Math.min(sampleSize, words.length)} / ${words.length}）==`);
for (const word of sample(words, sampleSize)) {
  const [ja = '', zh = ''] = word.example.split('\n');
  console.log(
    [
      `${word.lemma} [${word.kana}] {${word.tags.filter((tag) => THEMES.includes(tag)).join('/')}}`,
      `  释义：${word.meaning}`,
      `  日文：${ja}`,
      `  中文：${zh || '（无）'}`,
    ].join('\n'),
  );
}

console.log(`\n== 语法抽样（${Math.min(sampleSize, grammar.points.length)} / ${grammar.points.length}）==`);
for (const point of sample(grammar.points, sampleSize)) {
  console.log(
    [
      `${point.level} ${point.pattern}（${point.id}）`,
      `  中文：${point.meaningZh || '（无）'}`,
      `  英文：${point.meaningEn}`,
      `  例句：${point.examples?.[0]?.ja ?? ''}`,
    ].join('\n'),
  );
}
