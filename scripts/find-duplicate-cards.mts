/**
 * 只读查重：找同 speaker+claim、文本高度相似的记忆卡，供人工判断是否合并/归档。
 *
 *   npm run cards:duplicates [-- --threshold=0.55] [--limit=20] [--dir=<data>]
 *
 * - 只读：先把 `memory.sqlite*` 复制到临时目录再查，不动真实库、不调模型。
 * - 相似度用“去掉标点后的字符 bigram Jaccard”，阈值默认 0.55。
 * - 只列候选，不自动合并/删除；误报（同一分钟两条、同模板不同对象）要人工判断。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const thresholdArg = args.find((arg) => arg.startsWith('--threshold='));
const limitArg = args.find((arg) => arg.startsWith('--limit='));
const dirArg = args.find((arg) => arg.startsWith('--dir='));
const threshold = Math.min(
  1,
  Math.max(0.3, Number(thresholdArg?.slice('--threshold='.length)) || 0.55),
);
const limit = Math.max(1, Number(limitArg?.slice('--limit='.length)) || 20);

function defaultDataDir(): string {
  if (process.env.PERSONA_DATA_DIR) return process.env.PERSONA_DATA_DIR;
  if (process.platform === 'win32') {
    return path.join(process.env.LOCALAPPDATA ?? '', 'PersonaHub', 'data');
  }
  return path.join(process.cwd(), 'data');
}

function grams(text: string): Set<string> {
  const clean = text
    .replace(/[\s，。！？、；：,.!?;:'"“”‘’（）()【】[\]—…]/g, '')
    .toLowerCase();
  const chars = [...clean];
  const set = new Set<string>();
  for (let index = 0; index < chars.length - 1; index += 1) {
    set.add(`${chars[index]}${chars[index + 1]}`);
  }
  return set;
}

function jaccard(left: Set<string>, right: Set<string>): number {
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const item of left) if (right.has(item)) intersection += 1;
  return intersection / (left.size + right.size - intersection);
}

const dir = dirArg ? path.resolve(dirArg.slice('--dir='.length)) : defaultDataDir();
const source = path.join(dir, 'memory.sqlite');
if (!fs.existsSync(source)) {
  console.error(`没有找到 ${source}；用 --dir 指定数据目录。`);
  process.exit(1);
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-cards-dup-'));
try {
  for (const name of ['memory.sqlite', 'memory.sqlite-wal', 'memory.sqlite-shm']) {
    const file = path.join(dir, name);
    if (fs.existsSync(file)) fs.copyFileSync(file, path.join(temp, name));
  }
  const db = new DatabaseSync(path.join(temp, 'memory.sqlite'), { readOnly: true });
  const rows = db
    .prepare(
      "select id, text, speaker, claim, created_at from memories where status='active' and sensitivity='normal' and r18=0",
    )
    .all() as Array<{
    id: string;
    text: string;
    speaker: string;
    claim: string;
    created_at: string;
  }>;
  db.close();

  const prepared = rows.map((row) => ({ ...row, grams: grams(row.text) }));
  const pairs: Array<{ score: number; a: (typeof prepared)[number]; b: (typeof prepared)[number] }> =
    [];
  for (let left = 0; left < prepared.length; left += 1) {
    for (let right = left + 1; right < prepared.length; right += 1) {
      const first = prepared[left];
      const second = prepared[right];
      if (!first || !second) continue;
      if (first.speaker !== second.speaker || first.claim !== second.claim) continue;
      const score = jaccard(first.grams, second.grams);
      if (score >= threshold) pairs.push({ score, a: first, b: second });
    }
  }
  pairs.sort((first, second) => second.score - first.score);

  console.log(`数据目录：${dir}`);
  console.log(`active normal 卡片 ${rows.length} 张；≥${threshold} 的相似对 ${pairs.length} 组。`);
  if (!pairs.length) {
    console.log('没有发现高相似度重复卡。');
  } else {
    for (const pair of pairs.slice(0, limit)) {
      console.log(`\n${pair.score.toFixed(2)} | ${pair.a.speaker}/${pair.a.claim}`);
      console.log(`  A ${pair.a.id} (${pair.a.created_at.slice(0, 10)}): ${pair.a.text}`);
      console.log(`  B ${pair.b.id} (${pair.b.created_at.slice(0, 10)}): ${pair.b.text}`);
    }
    console.log('\n只列候选，不自动合并/删除；确认后再手工处理。');
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
