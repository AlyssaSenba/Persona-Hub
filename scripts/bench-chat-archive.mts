/**
 * 聊天归档大历史基准（只读临时目录，不碰真实数据）。
 *
 *   npm run bench:chat-archive [-- --sizes=5000,20000,100000] [--months=36] [--page=50]
 *
 * 生成合成归档（chat-archive/YYYY-MM.jsonl）+ 当前窗口 chat.json，测：
 * - 冷启动首次解析全部归档（含缓存写入）
 * - 第二次读取（命中缓存）
 * - pageBefore（加载更早 50 条）
 * - hasEarlier（是否还有更早）
 * - load（当前窗口 200 条）
 * 每个规模用新的临时数据目录，跑完即删。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ChatHistoryStore } from '../server/chat-history.ts';

const args = process.argv.slice(2);
function arg(name: string, fallback: string): string {
  const hit = args.find((item) => item.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}
const sizes = arg('sizes', '5000,20000,100000')
  .split(',')
  .map((value) => Math.max(100, Math.floor(Number(value) || 0)))
  .filter((value) => value > 0);
const months = Math.max(1, Math.floor(Number(arg('months', '36')) || 36));
const pageSize = Math.min(100, Math.max(1, Math.floor(Number(arg('page', '50')) || 50)));
const repeats = Math.min(9, Math.max(1, Math.floor(Number(arg('repeat', '3')) || 3)));

function median(values: number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

interface Row {
  size: number;
  files: number;
  coldMs: number;
  warmMs: number;
  pageMs: number;
  hasEarlierMs: number;
  loadMs: number;
  rssMb: number;
}

function makeMessages(count: number, monthCount: number): Array<{
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}> {
  const start = Date.UTC(2023, 0, 1);
  const span = 30 * 24 * 60 * 60 * 1000;
  return Array.from({ length: count }, (_, index) => {
    const month = index % monthCount;
    const createdAt = new Date(start + month * span + index * 1000).toISOString();
    return {
      id: `bench-${index.toString(36)}`,
      role: index % 2 === 0 ? 'user' : 'assistant',
      content: `第 ${index} 条合成消息：这是一段用于压测归档解析和分页的普通对话文本。`,
      createdAt,
    };
  });
}

function writeFixture(dir: string, count: number, monthCount: number): number {
  const archiveDir = path.join(dir, 'chat-archive');
  fs.mkdirSync(archiveDir, { recursive: true });
  const messages = makeMessages(count, monthCount);
  const byMonth = new Map<string, typeof messages>();
  for (const message of messages) {
    const month = message.createdAt.slice(0, 7);
    const list = byMonth.get(month) ?? [];
    list.push(message);
    byMonth.set(month, list);
  }
  for (const [month, list] of byMonth) {
    fs.writeFileSync(
      path.join(archiveDir, `${month}.jsonl`),
      `${list.map((message) => JSON.stringify(message)).join('\n')}\n`,
      'utf8',
    );
  }
  const window = messages.slice(-200);
  fs.writeFileSync(path.join(dir, 'chat.json'), JSON.stringify({ messages: window }), 'utf8');
  return byMonth.size;
}

function ms(started: number): number {
  return Math.round((performance.now() - started) * 10) / 10;
}

const rows: Row[] = [];
for (const size of sizes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ph-bench-chat-${size}-`));
  try {
    const files = writeFixture(dir, size, months);
    const beforeRss = process.memoryUsage().rss;
    const cold: number[] = [];
    const warm: number[] = [];
    const page: number[] = [];
    const earlier: number[] = [];
    const loads: number[] = [];
    for (let run = 0; run < repeats; run += 1) {
      const store = new ChatHistoryStore(dir, () => 200);
      let started = performance.now();
      const all = store.archivedMessages();
      cold.push(ms(started));
      started = performance.now();
      store.archivedMessages();
      warm.push(ms(started));
      const cursor = all[Math.floor(all.length / 2)];
      if (!cursor) throw new Error('空归档');
      started = performance.now();
      const pageResult = store.pageBefore(cursor.createdAt, cursor.id, pageSize);
      page.push(ms(started));
      if (pageResult.messages.length > pageSize) throw new Error('分页超限');
      started = performance.now();
      store.hasEarlier(cursor);
      earlier.push(ms(started));
      started = performance.now();
      const windowMessages = store.load();
      loads.push(ms(started));
      if (windowMessages.length > 200) throw new Error('当前窗口超限');
    }
    const rssMb = Math.round(((process.memoryUsage().rss - beforeRss) / 1024 / 1024) * 10) / 10;
    rows.push({
      size,
      files,
      coldMs: median(cold),
      warmMs: median(warm),
      pageMs: median(page),
      hasEarlierMs: median(earlier),
      loadMs: median(loads),
      rssMb,
    });
    console.log(
      `${String(size).padStart(7)} 条 | 文件 ${String(files).padStart(2)} | 冷 ${String(median(cold)).padStart(7)}ms | 热 ${String(median(warm)).padStart(4)}ms | pageBefore ${String(median(page)).padStart(4)}ms | hasEarlier ${String(median(earlier)).padStart(4)}ms | load ${String(median(loads)).padStart(4)}ms | RSS +${rssMb}MB`,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

console.log('\n汇总（JSON）');
console.log(JSON.stringify(rows, null, 2));
