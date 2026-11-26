import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const THEMES = ['旅行', '日常', '校园', '工作', '情感', '自然', '食物', '其他'];

interface Word {
  lemma: string;
  kana: string;
  meaning: string;
  example: string;
  tags: string[];
}
interface Deck {
  description: string;
  source: string;
  words: Word[];
}
interface GrammarPoint {
  id: string;
  level: string;
  pattern: string;
  meaningZh: string;
}
interface Grammar {
  description: string;
  source: string;
  points: GrammarPoint[];
}

const deck = JSON.parse(fs.readFileSync('server/decks/ja-n5.json', 'utf8')) as Deck;
const grammar = JSON.parse(
  fs.readFileSync('src/shared/ja-grammar-n5n3.json', 'utf8'),
) as Grammar;

test('日语 N5 词库：674 词、664 例句、主题标签完整且每题一个主题', () => {
  assert.equal(deck.words.length, 674);
  assert.equal(deck.words.filter((word) => word.example).length, 664);
  assert.match(deck.description, /AI 初译/);
  assert.match(deck.source, /CC BY-SA 4\.0/);
  for (const word of deck.words) {
    assert.match(word.meaning, /[\u4e00-\u9fff]/u, `${word.lemma} 缺中文词义`);
    const themes = word.tags.filter((tag) => THEMES.includes(tag));
    assert.equal(themes.length, 1, `${word.lemma} 的主题数量应为 1`);
    assert.ok(themes[0], `${word.lemma} 的主题无效`);
  }
});

test('日语 N5 例句：中文行不混假名、不残留振假名括号或 Tatoeba 编号', () => {
  for (const word of deck.words) {
    if (!word.example) continue;
    const lines = word.example.split('\n');
    assert.equal(lines.length, 2, `${word.lemma} 的例句应为“日文\\n中文”两行`);
    const [ja, zh] = lines;
    assert.doesNotMatch(zh, /[\u3040-\u30ff]/u, `${word.lemma} 的中文例句混入了假名`);
    assert.doesNotMatch(zh, /[{}]/u, `${word.lemma} 的中文例句残留振假名括号`);
    assert.doesNotMatch(ja, /\{[^}]*#[0-9]+[^}]*\}/u, `${word.lemma} 的振假名读数混入编号`);
    assert.equal(
      [...ja].filter((char) => char === '{').length,
      [...ja].filter((char) => char === '}').length,
      `${word.lemma} 的振假名括号不配对`,
    );
  }
});

test('日语语法：280 点都有可读中文，且没有字面 \\n 或日文词性标签', () => {
  assert.equal(grammar.points.length, 280);
  assert.match(grammar.description, /AI 初译/);
  for (const point of grammar.points) {
    assert.ok(point.meaningZh.trim(), `${point.id} 缺中文解释`);
    assert.ok(
      [...point.meaningZh].length >= 6,
      `${point.id} 的中文解释过短：${point.meaningZh}`,
    );
    assert.doesNotMatch(point.meaningZh, /\\n/u, `${point.id} 含字面 \\n`);
    assert.doesNotMatch(point.meaningZh, /【[^】]*[イナ][^】]*】/u, `${point.id} 含日文词性标签`);
  }
});
