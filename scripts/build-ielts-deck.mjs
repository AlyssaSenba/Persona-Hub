#!/usr/bin/env node
/**
 * 给 `server/decks/ielts.json` 补回主题分类（不重新抓词义/例句）。
 *
 * 原项目 hefengxian/ielts-vocabulary 的 `vocabulary.txt` 用 `===` 分 11 个主题，
 * 词条行是 `单词|词性|释义|例句`。本脚本只做“单词 → 主题”的映射，
 * 保留现有 JSON 的词条顺序、词性和例句，避免重新转换引入差异。
 *
 * 用法：
 *   node scripts/build-ielts-deck.mjs --source vocabulary.txt
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DECK_FILE = path.join(ROOT, 'server', 'decks', 'ielts.json');

function sourcePath() {
  const index = process.argv.indexOf('--source');
  if (index < 0) throw new Error('用法：node scripts/build-ielts-deck.mjs --source vocabulary.txt');
  return path.resolve(process.argv[index + 1]);
}

function readCategories(text) {
  const map = new Map();
  let category = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^[-=+]{2,}$/.test(line)) continue;
    if (!line.includes('|')) {
      category = line;
      continue;
    }
    const lemma = line.split('|')[0].trim().toLowerCase();
    if (lemma && category && !map.has(lemma)) map.set(lemma, category);
  }
  return map;
}

const categories = readCategories(fs.readFileSync(sourcePath(), 'utf8'));
const deck = JSON.parse(fs.readFileSync(DECK_FILE, 'utf8'));
let missing = 0;
const words = (deck.words ?? []).map((entry) => {
  const [lemma, meaning, example] = entry;
  const category = categories.get(String(lemma ?? '').trim().toLowerCase());
  if (!category) missing += 1;
  return [lemma, meaning, example ?? '', category ?? '未分类'];
});
deck.description = `雅思主题词汇（${words.length} 词，11 个分类）；来源见 THIRD_PARTY_NOTICES。`;
deck.words = words;
fs.writeFileSync(DECK_FILE, `${JSON.stringify(deck)}\n`, 'utf8');
console.log(`写入 ${path.relative(ROOT, DECK_FILE)}：${words.length} 词，未匹配分类 ${missing} 个。`);
