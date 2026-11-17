#!/usr/bin/env node
/**
 * 一次性修复：把记忆卡片的 createdAt 从“整理时刻”改成“这段对话发生的时刻”。
 *
 * 背景（2026-11-17）：卡片原来的 createdAt 是抽卡那一刻（`addCard` 用 `new Date()`），
 * 一次整理出的 5 张卡共享同一分钟，且整理窗口可能横跨好几天，于是列表看起来是乱的。
 * 现在 `parseMemoryExtraction` 会按 sourceRefs 取来源消息的最早时间；这个脚本负责把
 * **已经写好的旧卡片**按同样规则回填，同时补上 `timeSource`：
 * `message`（查到了来源消息）/ `event`（模块事件卡）/ `write`（查不到，提示词里标“更早消息”）。
 * Markdown 是真相源，只改 frontmatter 的 createdAt / timeSource 行。
 *
 * 用法（默认 dry-run，只打印不写）：
 *   node --experimental-strip-types scripts/repair-memory-timeline.mts --data <dataDir>
 *   node --experimental-strip-types scripts/repair-memory-timeline.mts --data <dataDir> --apply
 *
 * 写入前会把 `memory/cards` 复制到 `<dataDir>/backups/memory-timeline-<时间>/cards`。
 * 改完要重启 app（或用设置 → 记忆 → 重建索引）才会进 SQLite 索引。
 */
import fs from 'node:fs';
import path from 'node:path';

interface Args {
  data: string;
  apply: boolean;
}

function parseArgs(argv: string[]): Args {
  let data = process.cwd();
  let apply = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--apply') apply = true;
    else if (arg === '--data') {
      const value = argv[index + 1];
      if (!value) throw new Error('--data 需要一个目录');
      data = path.resolve(value);
      index += 1;
    }
  }
  return { data, apply };
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** chat.json 的形状是 `{ messages: [...] }`；读坏了当成没有。 */
function messagesOf(file: string): unknown {
  const data = readJson(file);
  if (!data || typeof data !== 'object') return undefined;
  return (data as { messages?: unknown }).messages;
}

function addMessages(target: Map<string, string>, list: unknown): void {
  if (!Array.isArray(list)) return;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const record = item as { id?: unknown; createdAt?: unknown };
    if (typeof record.id !== 'string' || typeof record.createdAt !== 'string') continue;
    if (!Number.isFinite(Date.parse(record.createdAt))) continue;
    if (!target.has(record.id)) target.set(record.id, new Date(record.createdAt).toISOString());
  }
}

/** 消息来源：当前窗口 + 月份归档 + 归档前备份（只读）。 */
function collectMessageTimes(dataDir: string): Map<string, string> {
  const times = new Map<string, string>();
  addMessages(times, messagesOf(path.join(dataDir, 'chat.json')));

  const archiveDir = path.join(dataDir, 'chat-archive');
  if (fs.existsSync(archiveDir)) {
    for (const name of fs.readdirSync(archiveDir).filter((item) => item.endsWith('.jsonl'))) {
      const text = fs.readFileSync(path.join(archiveDir, name), 'utf8');
      const items: unknown[] = [];
      for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          items.push(JSON.parse(trimmed));
        } catch {
          // 强杀/断电可能留下半截行，跳过即可。
        }
      }
      addMessages(times, items);
    }
  }

  const backupsDir = path.join(dataDir, 'backups');
  if (fs.existsSync(backupsDir)) {
    for (const name of fs.readdirSync(backupsDir)) {
      addMessages(times, messagesOf(path.join(backupsDir, name, 'chat.json')));
    }
  }
  return times;
}

interface CardFile {
  file: string;
  createdAt: string;
  timeSource: string;
  sourceRefs: string[];
  head: string;
  body: string;
}

function parseCard(file: string): CardFile | null {
  const text = fs.readFileSync(file, 'utf8');
  const match = text
    .replace(/^\uFEFF/, '')
    .match(/^(---\r?\n)([\s\S]*?)(\r?\n---\r?\n?)([\s\S]*)$/);
  if (!match) return null;
  const meta: Record<string, string> = {};
  for (const line of match[2].split(/\r?\n/)) {
    const index = line.indexOf(':');
    if (index <= 0) continue;
    meta[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
  const sourceRefs = String(meta.sourceRefs ?? '')
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean);
  return {
    file,
    createdAt: String(meta.createdAt ?? ''),
    timeSource: String(meta.timeSource ?? ''),
    sourceRefs,
    head: match[1],
    body: text,
  };
}

/** 只替换 frontmatter 里的 createdAt / timeSource 行，其余字节不动。 */
function withTimes(card: CardFile, createdAt: string, timeSource: string): string {
  const text = card.body;
  const frontmatterEnd = text.indexOf('\n---', card.head.length);
  const head = text.slice(0, frontmatterEnd);
  const rest = text.slice(frontmatterEnd);
  // 必须用 test 判断“行是否存在”：replace 在值没变化时返回原文，用 === 比较会误判成缺行，
  // 结果就是每次重跑都追加一行 createdAt（2026-11-17 真踩过）。
  const base = /^createdAt:/m.test(head)
    ? head.replace(/^(createdAt:)[^\r\n]*(\r?)$/m, `$1 ${createdAt}$2`)
    : `${head}\ncreatedAt: ${createdAt}`;
  const finalHead = /^timeSource:/m.test(base)
    ? base.replace(/^(timeSource:)[^\r\n]*(\r?)$/m, `$1 ${timeSource}$2`)
    : `${base}\ntimeSource: ${timeSource}`;
  return finalHead + rest;
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function main(): void {
  const { data, apply } = parseArgs(process.argv.slice(2));
  const cardsDir = path.join(data, 'memory', 'cards');
  if (!fs.existsSync(cardsDir)) {
    console.error(`找不到卡片目录：${cardsDir}`);
    process.exitCode = 1;
    return;
  }
  const messageTimes = collectMessageTimes(data);
  const files = fs
    .readdirSync(cardsDir)
    .filter((name) => name.endsWith('.md'))
    .map((name) => path.join(cardsDir, name));

  const changes: Array<{ file: string; from: string; to: string; source: string; card: CardFile }> =
    [];
  let unresolved = 0;
  for (const file of files) {
    const card = parseCard(file);
    if (!card) continue;
    const times = card.sourceRefs
      .map((ref) => messageTimes.get(ref) ?? '')
      .filter(Boolean)
      .sort();
    const occurredAt = times[0] ?? '';
    // 查得到来源 → message；模块事件卡本来就是 event；其余只能标 write（提示词里显示“更早消息”）。
    const timeSource = occurredAt
      ? 'message'
      : card.timeSource === 'event'
        ? 'event'
        : 'write';
    const createdAt = occurredAt || card.createdAt;
    if (!occurredAt) unresolved += 1;
    if (createdAt === card.createdAt && timeSource === card.timeSource) continue;
    changes.push({ file, from: card.createdAt, to: createdAt, source: timeSource, card });
  }

  if (apply && changes.length) {
    const backup = path.join(data, 'backups', `memory-timeline-${stamp()}`);
    fs.mkdirSync(backup, { recursive: true });
    fs.cpSync(cardsDir, path.join(backup, 'cards'), { recursive: true });
    console.log(`卡片已备份到：${backup}`);
    // 备份完再写，保证备份里是改前的内容（之前是先写后备份，无法回滚）。
    for (const change of changes) {
      fs.writeFileSync(change.file, withTimes(change.card, change.to, change.source), 'utf8');
    }
  }

  console.log(`消息索引：${messageTimes.size} 条消息；卡片 ${files.length} 张`);
  console.log(`需要改时间/来源：${changes.length} 张；没有可用来源消息：${unresolved} 张`);
  for (const change of changes.slice(0, 20)) {
    console.log(
      `  ${path.basename(change.file)}  ${change.from} → ${change.to}  [${change.source}]`,
    );
  }
  if (changes.length > 20) console.log(`  ……还有 ${changes.length - 20} 张`);
  console.log(
    apply ? '已写入（重启 app 或重建索引后生效）。' : '这是 dry-run，加 --apply 才会写文件。',
  );
}

main();
