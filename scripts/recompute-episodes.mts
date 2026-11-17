/**
 * 把旧的 `raw` 情节纪要重算成模型纪要（双方要点）。
 *
 * 用法（先把 app 停掉，避免和运行中的 sidecar 抢 `memory.sqlite`）：
 *   node --experimental-strip-types --no-warnings scripts/recompute-episodes.mts --dry-run
 *   node --experimental-strip-types --no-warnings scripts/recompute-episodes.mts --apply [--limit=10] [--dir=<data>]
 *
 * - 默认 dry-run，只列出会重算哪些，不调模型、不写库。
 * - `--apply` 会先备份 `memory.sqlite*` 到 `backups/manual-<时间>-before-episode-recompute/`。
 * - 原文按 sourceRefs 从 `chat.json` + 归档取；不足 2 条或模型/校验失败就跳过，原 raw 保留。
 * - API Key 优先取环境变量 `DEEPSEEK_API_KEY`，其次 `<data>/.env`、仓库 `.env`。
 */
import fs from 'node:fs';
import path from 'node:path';
import { ChatHistoryStore } from '../server/chat-history.ts';
import {
  buildEpisodeDigestPrompt,
  formatEpisodeDigest,
  parseEpisodeDigest,
  validateEpisodeDigest,
  type EpisodeDigest,
  type EpisodeMessage,
} from '../server/memory-episodes.ts';
import { MemoryStore } from '../server/memory.ts';
import type { ChatMessage } from '../src/shared/types.ts';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const limitArg = args.find((arg) => arg.startsWith('--limit='));
const dirArg = args.find((arg) => arg.startsWith('--dir='));
const limit = limitArg ? Math.max(1, Number(limitArg.slice('--limit='.length)) || 0) : 0;

function defaultDataDir(): string {
  if (process.env.PERSONA_DATA_DIR) return process.env.PERSONA_DATA_DIR;
  if (process.platform === 'win32') {
    return path.join(process.env.LOCALAPPDATA ?? '', 'PersonaHub', 'data');
  }
  return path.join(process.cwd(), 'data');
}

function readEnvFile(file: string): string {
  try {
    const text = fs.readFileSync(file, 'utf8');
    return /^DEEPSEEK_API_KEY=(.+)$/m.exec(text)?.[1]?.trim() ?? '';
  } catch {
    return '';
  }
}

function apiKey(dir: string): string {
  return (
    process.env.DEEPSEEK_API_KEY?.trim() ||
    readEnvFile(path.join(dir, '.env')) ||
    readEnvFile(path.join(process.cwd(), '.env'))
  );
}

async function callDigest(key: string, prompt: string): Promise<string> {
  const response = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: 'deepseek-flash',
      messages: [
        { role: 'system', content: '你是对话纪要员，只输出 JSON。' },
        { role: 'user', content: prompt },
      ],
      response_format: { type: 'json_object' },
      max_tokens: 800,
      temperature: 0.2,
      stream: false,
      thinking: { type: 'disabled' },
    }),
  });
  if (!response.ok) {
    throw new Error(`DeepSeek ${response.status}：${(await response.text()).slice(0, 200)}`);
  }
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return payload.choices?.[0]?.message?.content ?? '';
}

function backupDatabase(dir: string): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
  const dest = path.join(dir, 'backups', `manual-${stamp}-before-episode-recompute`);
  fs.mkdirSync(dest, { recursive: true });
  for (const name of ['memory.sqlite', 'memory.sqlite-wal', 'memory.sqlite-shm']) {
    const source = path.join(dir, name);
    if (fs.existsSync(source)) fs.copyFileSync(source, path.join(dest, name));
  }
  return dest;
}

async function main(): Promise<void> {
  const dir = dirArg ? path.resolve(dirArg.slice('--dir='.length)) : defaultDataDir();
  if (!fs.existsSync(path.join(dir, 'memory.sqlite'))) {
    throw new Error(`没有找到 ${path.join(dir, 'memory.sqlite')}；用 --dir 指定数据目录。`);
  }
  const store = new MemoryStore(dir);
  const history = new ChatHistoryStore(dir);
  try {
    const raw = store.episodes(200, true).filter((episode) => episode.summaryKind === 'raw');
    const byId = new Map<string, ChatMessage>();
    for (const message of [...history.load(), ...history.archivedMessages()]) {
      byId.set(message.id, message);
    }
    const targets = raw.filter((episode) => {
      const found = episode.sourceRefs.filter((ref) => byId.has(ref));
      return found.length >= 2;
    });
    console.log(`数据目录：${dir}`);
    console.log(`raw 情节 ${raw.length} 条；原文足够重算 ${targets.length} 条。`);
    if (!apply) {
      for (const episode of targets) {
        const found = episode.sourceRefs.filter((ref) => byId.has(ref));
        console.log(
          `- ${episode.id} | ${episode.startedAt.slice(0, 16)} | ${episode.title} | 原文 ${found.length}/${episode.sourceRefs.length}`,
        );
      }
      console.log('\n这是 dry-run；加 --apply 才会调模型并写库。');
      return;
    }
    const key = apiKey(dir);
    if (!key) throw new Error('没有 API Key（环境变量 / data/.env / 仓库 .env）。');
    const backup = backupDatabase(dir);
    console.log(`已备份 memory.sqlite* → ${backup}`);

    let updated = 0;
    let skipped = 0;
    const selected = limit ? targets.slice(0, limit) : targets;
    for (const [index, episode] of selected.entries()) {
      const messages = episode.sourceRefs
        .map((ref) => byId.get(ref))
        .filter((message): message is ChatMessage => Boolean(message))
        .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt));
      const prompt = buildEpisodeDigestPrompt(messages as EpisodeMessage[]);
      let digest: EpisodeDigest | null = null;
      try {
        digest = parseEpisodeDigest(await callDigest(key, prompt));
        if (digest) {
          const check = validateEpisodeDigest(digest, messages);
          if (!check.ok) {
            const retried = parseEpisodeDigest(
              await callDigest(key, buildEpisodeDigestPrompt(messages, { missing: check.missing })),
            );
            digest =
              retried && validateEpisodeDigest(retried, messages).ok ? retried : null;
          }
        }
      } catch (error) {
        console.warn(`  [${index + 1}/${selected.length}] ${episode.id} 调用失败：`, error);
      }
      if (!digest) {
        skipped += 1;
        console.log(`  [${index + 1}/${selected.length}] 跳过 ${episode.id}（模型/覆盖校验失败）`);
        continue;
      }
      const summary = formatEpisodeDigest(digest);
      const ok = store.updateEpisodeDigest(episode.id, { summary, digest });
      if (ok) {
        updated += 1;
        console.log(
          `  [${index + 1}/${selected.length}] ${episode.id} → model（${summary.length} 字）`,
        );
      } else {
        skipped += 1;
      }
    }
    console.log(`\n完成：重算 ${updated} 条，跳过 ${skipped} 条。`);
  } finally {
    store.connection.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
