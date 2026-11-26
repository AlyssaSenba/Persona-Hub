/**
 * 生成日语 N5–N3 语法数据：OpenJLPT grammar（CC BY-SA 4.0）+ 日中词库（Unlicense）的中文解释。
 *
 *   node --experimental-strip-types --no-warnings scripts/build-ja-grammar.mts [--cache-dir=...]
 *
 * 输出 src/shared/ja-grammar-n5n3.json；日中词库只覆盖一部分语法点，未命中时保留英文释义（UI 会标 EN）。
 *
 * 注意：仓库里的 ja-grammar-n5n3.json 已在 2.172 人工抽查修正 46 条中文；
 * 直接重跑本脚本会覆盖这些修正，需要先备份并重放修正。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const LEVELS = ['n5', 'n4', 'n3'] as const;
const OUT = 'src/shared/ja-grammar-n5n3.json';
const cacheArg = process.argv.find((item) => item.startsWith('--cache-dir='));
const CACHE_DIR = cacheArg ? cacheArg.slice('--cache-dir='.length) : '';

interface GrammarExample {
  ja: string;
  furigana?: string;
  en?: string;
}
interface GrammarPoint {
  id: string;
  pattern: string;
  romaji: string;
  level: string;
  meaning: string;
  formation: string;
  examples: GrammarExample[];
  tags: string[];
  notes: string;
}

async function load(url: string, name: string): Promise<string> {
  const dir = CACHE_DIR || path.join(os.tmpdir(), 'ph-ja-grammar-cache');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return fs.readFileSync(file, 'utf8');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  const text = await res.text();
  fs.writeFileSync(file, text, 'utf8');
  return text;
}

function normalize(value: string): string {
  return value.replace(/[\s〜～~（）()]/gu, '');
}

function clean(value: string): string {
  return value
    .replace(/^[（(][^）)]*[）)]\s*/u, '')
    .replace(/^[①-⑳⓪0-9]+\s*/u, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 260);
}

async function main(): Promise<void> {
  const thesaurus = JSON.parse(
    await load(
      'https://raw.githubusercontent.com/lxl66566/Japanese-Chinese-thesaurus/main/final.json',
      'thesaurus.json',
    ),
  ) as Record<string, string>;
  const keyed = new Map<string, string>();
  for (const [key, value] of Object.entries(thesaurus)) {
    keyed.set(normalize(key), value);
  }

  const output: Array<Record<string, unknown>> = [];
  for (const level of LEVELS) {
    const items = JSON.parse(
      await load(
        `https://raw.githubusercontent.com/evanclan/OpenJLPT/main/data/json/grammar/${level}.json`,
        `grammar-${level}.json`,
      ),
    ) as GrammarPoint[];
    for (const item of items) {
      const zh = keyed.get(normalize(item.pattern));
      output.push({
        id: item.id,
        level: item.level,
        pattern: item.pattern,
        romaji: item.romaji,
        meaningZh: zh ? clean(zh) : '',
        meaningEn: item.meaning,
        formation: item.formation,
        examples: (item.examples ?? []).slice(0, 3).map((example) => ({
          ja: example.ja,
          furigana: example.furigana ?? '',
          en: example.en ?? '',
        })),
        notesZh: '',
        notesEn: item.notes ?? '',
        tags: item.tags ?? [],
      });
    }
  }

  fs.writeFileSync(
    OUT,
    `${JSON.stringify(
      {
        description: 'OpenJLPT N5–N3 语法（280 点）；中文解释来自日中词库，未命中的保留英文。',
        source: 'OpenJLPT (CC BY-SA 4.0), Japanese-Chinese-thesaurus (Unlicense)',
        points: output,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  const zhCount = output.filter((item) => item.meaningZh).length;
  console.log(`wrote ${OUT}: ${output.length} points, zh=${zhCount}, bytes=${fs.statSync(OUT).size}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
