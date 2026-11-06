#!/usr/bin/env node
/**
 * 生成 `server/decks/ielts-phonetics.json`：给雅思词表补英式/美式音标。
 *
 * 数据源：open-dict-data/ipa-dict 的 `data/en_US.txt`（MIT，见 THIRD_PARTY_NOTICES.md）。
 * 词典是“单词<TAB>/音标/”的纯文本，一个词可能有多个读音，取第一个。
 *
 * 用法：
 *   node scripts/build-ielts-phonetics.mjs            # 联网下载词典
 *   node scripts/build-ielts-phonetics.mjs --dict en_US.txt
 */
import fs from 'node:fs';
import path from 'node:path';

const DICT_URL = 'https://raw.githubusercontent.com/open-dict-data/ipa-dict/master/data/en_US.txt';
const ROOT = path.resolve(import.meta.dirname, '..');
const DECK_FILE = path.join(ROOT, 'server', 'decks', 'ielts.json');
const OUT_FILE = path.join(ROOT, 'server', 'decks', 'ielts-phonetics.json');

function dictPathFromArgs() {
  const index = process.argv.indexOf('--dict');
  return index >= 0 ? path.resolve(process.argv[index + 1]) : '';
}

async function readDictionary() {
  const local = dictPathFromArgs();
  if (local) return fs.readFileSync(local, 'utf8');
  const response = await fetch(DICT_URL);
  if (!response.ok) throw new Error(`下载词典失败：HTTP ${response.status}`);
  return response.text();
}

function parseDictionary(text) {
  const map = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [rawWord, rawPhonetic] = line.split('\t');
    const word = String(rawWord ?? '').trim().toLowerCase();
    if (!word) continue;
    // 只取第一个读音；去掉多余空白。
    const phonetic = String(rawPhonetic ?? '').split(',')[0].trim();
    if (!phonetic) continue;
    if (!map.has(word)) map.set(word, phonetic);
  }
  return map;
}

function main() {
  const deck = JSON.parse(fs.readFileSync(DECK_FILE, 'utf8'));
  const words = Array.isArray(deck.words) ? deck.words : [];
  return readDictionary().then((text) => {
    const dictionary = parseDictionary(text);
    const phonetics = {};
    const missing = [];
    for (const entry of words) {
      const lemma = String(entry?.[0] ?? '').trim();
      if (!lemma) continue;
      const key = lemma.toLowerCase();
      let phonetic = dictionary.get(key);
      if (!phonetic && key.includes(' ')) {
        // 词组（science fiction）在词典里通常拆开；用各词音标拼起来，至少能读。
        const parts = key.split(/\s+/).map((part) => dictionary.get(part));
        if (parts.every(Boolean)) phonetic = parts.join(' ');
      }
      if (phonetic) phonetics[lemma] = phonetic;
      else missing.push(lemma);
    }
    const ordered = Object.fromEntries(
      Object.keys(phonetics)
        .sort((a, b) => a.localeCompare(b))
        .map((key) => [key, phonetics[key]]),
    );
    const payload = {
      source: 'open-dict-data/ipa-dict (en_US)',
      license: 'MIT',
      phonetics: ordered,
    };
    fs.writeFileSync(OUT_FILE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    const covered = Object.keys(ordered).length;
    console.log(`写入 ${path.relative(ROOT, OUT_FILE)}：${covered}/${words.length} 个词有音标。`);
    if (missing.length) {
      console.log(`没有音标 ${missing.length} 个，例如：${missing.slice(0, 20).join(', ')}`);
    }
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
