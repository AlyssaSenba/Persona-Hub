/**
 * 构建时补译日语内容（一次性脚本；结果提交进仓库，运行时不调用模型）。
 *
 *   node --experimental-strip-types --no-warnings scripts/fill-ja-content.mts --only=words
 *   ... --only=examples / --only=grammar / --only=themes / --only=all
 *
 * 数据源仍是 OpenJLPT/日中词库；这里只补两类缺口：
 * - 日中词库没覆盖的 N5 词义；
 * - Tatoeba 中文只覆盖 57/674，剩余例句用模型翻译（标记 AI 初译）。
 * 输出会写回 server/decks/ja-n5.json / src/shared/ja-grammar-n5n3.json。
 *
 * 注意：这两个文件已在 2.172 人工抽查修正（词义/例句/语法/标签）。
 * `--only=all` 或 examples/grammar 会重新调模型并覆盖修正，默认不要跑；
 * 真要补译先用 `docs/JA_CONTENT_REVIEW.md` 里的方法备份和比对。
 */
import fs from 'node:fs';
import path from 'node:path';

const API_URL = 'https://api.deepseek.com/chat/completions';
const MODEL = 'deepseek-flash';
const DATA_DIR = process.env.PERSONA_DATA_DIR || path.join(process.env.LOCALAPPDATA ?? '', 'PersonaHub', 'data');
const only = (process.argv.find((item) => item.startsWith('--only='))?.slice(7) || 'all') as
  | 'all'
  | 'words'
  | 'examples'
  | 'grammar'
  | 'themes';

const DECK_PATH = 'server/decks/ja-n5.json';
const GRAMMAR_PATH = 'src/shared/ja-grammar-n5n3.json';

function readKey(): string {
  const envFile = path.join(DATA_DIR, '.env');
  const raw = fs.readFileSync(envFile, 'utf8');
  const match = raw.match(/^\s*(?:export\s+)?DEEPSEEK_API_KEY\s*=\s*(.*)\s*$/m);
  const key = match?.[1]?.trim().replace(/^["']|["']$/g, '') ?? '';
  if (!key) throw new Error('没有找到 DEEPSEEK_API_KEY');
  return key;
}

const KEY = readKey();

async function askJson(system: string, user: string): Promise<unknown> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          stream: false,
          temperature: 0.2,
          response_format: { type: 'json_object' },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content ?? '';
      const cleaned = content.replace(/```json/gi, '').replace(/```/g, '').trim();
      return JSON.parse(cleaned);
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
  throw lastError;
}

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
interface GrammarFile {
  points: Array<{
    id: string;
    level: string;
    pattern: string;
    meaningZh: string;
    meaningEn: string;
    examples?: Array<{ ja: string; en: string }>;
  }>;
}

const deck = JSON.parse(fs.readFileSync(DECK_PATH, 'utf8')) as DeckFile;
const grammar = JSON.parse(fs.readFileSync(GRAMMAR_PATH, 'utf8')) as GrammarFile;

function saveDeck(): void {
  fs.writeFileSync(DECK_PATH, `${JSON.stringify(deck, null, 2)}\n`, 'utf8');
}
function saveGrammar(): void {
  fs.writeFileSync(GRAMMAR_PATH, `${JSON.stringify(grammar, null, 2)}\n`, 'utf8');
}

async function fillWords(): Promise<void> {
  const missing = deck.words.filter((word) => !/[\u4e00-\u9fff]/u.test(word.meaning));
  if (!missing.length) return;
  const payload = missing.map((word) => ({
    word: word.lemma,
    kana: word.kana,
    en: word.meaning,
  }));
  const result = (await askJson(
    '你是日语词典编辑。把给出的 N5 单词补成简洁中文释义（2–20 字，最多两个义项，用；分隔）。只输出 JSON：{"items":[{"word":"…","zh":"…"}]}，不要解释。',
    JSON.stringify(payload),
  )) as { items?: Array<{ word?: string; zh?: string }> };
  let filled = 0;
  for (const item of result.items ?? []) {
    const word = deck.words.find((candidate) => candidate.lemma === item.word);
    if (word && item.zh?.trim()) {
      word.meaning = item.zh.trim().slice(0, 40);
      filled += 1;
    }
  }
  deck.missingChinese = [];
  deck.source += '；缺中文词义由 AI 初译（待校对）';
  saveDeck();
  console.log(`words: ${filled}/${missing.length}`);
}

async function fillExamples(): Promise<void> {
  const targets = deck.words.filter((word) => word.example);
  const batchSize = 20;
  let filled = 0;
  for (let start = 0; start < targets.length; start += batchSize) {
    const batch = targets.slice(start, start + batchSize);
    const payload = batch.map((word, index) => ({ i: index, ja: word.example.split('\n')[0] }));
    const result = (await askJson(
      '你是日语教材编辑。把给出的日语例句（N5 水平）翻成自然、简短的中文。不要解释语法，不要漏句。只输出 JSON：{"items":[{"i":0,"zh":"…"}]}。',
      JSON.stringify(payload),
    )) as { items?: Array<{ i?: number; zh?: string }> };
    for (const item of result.items ?? []) {
      const word = batch[item.i ?? -1];
      if (!word || !item.zh?.trim()) continue;
      const firstLine = word.example.split('\n')[0] ?? '';
      word.example = `${firstLine}\n${item.zh.trim()}`;
      filled += 1;
    }
    console.log(`examples ${start + batch.length}/${targets.length}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  deck.source += '；例句中文由 AI 初译（待校对）';
  saveDeck();
  console.log(`examples: ${filled}/${targets.length}`);
}

async function fillGrammar(): Promise<void> {
  const missing = grammar.points.filter((point) => !point.meaningZh);
  const batchSize = 25;
  let filled = 0;
  for (let start = 0; start < missing.length; start += batchSize) {
    const batch = missing.slice(start, start + batchSize);
    const payload = batch.map((point) => ({
      id: point.id,
      pattern: point.pattern,
      level: point.level,
      en: point.meaningEn,
      example: point.examples?.[0]?.ja ?? '',
    }));
    const result = (await askJson(
      '你是日语语法教材编辑。用中文写一句简洁的语法意思（不超过 60 字），不要只逐字翻译英文，要点出用法。只输出 JSON：{"items":[{"id":"…","zh":"…"}]}。',
      JSON.stringify(payload),
    )) as { items?: Array<{ id?: string; zh?: string }> };
    for (const item of result.items ?? []) {
      const point = grammar.points.find((candidate) => candidate.id === item.id);
      if (point && item.zh?.trim()) {
        point.meaningZh = item.zh.trim().slice(0, 160);
        filled += 1;
      }
    }
    console.log(`grammar ${start + batch.length}/${missing.length}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  grammar.source += '；缺中文解释由 AI 初译（待校对）';
  saveGrammar();
  console.log(`grammar: ${filled}/${missing.length}`);
}

const THEMES = ['旅行', '日常', '校园', '工作', '情感', '自然', '食物', '其他'];

async function fillThemes(): Promise<void> {
  const targets = deck.words;
  const batchSize = 80;
  let filled = 0;
  for (let start = 0; start < targets.length; start += batchSize) {
    const batch = targets.slice(start, start + batchSize);
    const payload = batch.map((word) => ({ word: word.lemma, zh: word.meaning }));
    const result = (await askJson(
      `你是日语学习内容编辑。给每个 N5 单词选一个主题，只能从这些里选：${THEMES.join('、')}。只输出 JSON：{"items":[{"word":"…","theme":"日常"}]}。`,
      JSON.stringify(payload),
    )) as { items?: Array<{ word?: string; theme?: string }> };
    for (const item of result.items ?? []) {
      const word = targets.find((candidate) => candidate.lemma === item.word);
      if (!word || !item.theme || !THEMES.includes(item.theme)) continue;
      word.tags = [...word.tags.filter((tag) => !THEMES.includes(tag)), item.theme];
      filled += 1;
    }
    console.log(`themes ${start + batch.length}/${targets.length}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  saveDeck();
  console.log(`themes: ${filled}/${targets.length}`);
}

async function main(): Promise<void> {
  if (only === 'all' || only === 'words') await fillWords();
  if (only === 'all' || only === 'examples') await fillExamples();
  if (only === 'all' || only === 'grammar') await fillGrammar();
  if (only === 'all' || only === 'themes') await fillThemes();
  console.log('done');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
