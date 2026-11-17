/**
 * 重置外语复习进度（FSRS），保留词条、自定义词表和导入记录。
 *
 *   npm run language:reset-progress            # dry-run：只报数量
 *   npm run language:reset-progress -- --apply # 先 VACUUM INTO 备份，再清进度
 *
 * 会清：`language_reviews` 全部；`language_cards` 的 state/due_at/stability/
 * difficulty/reps/lapses/last_review_at/group_no（state 回 `new`，due 回现在）。
 * 不动：词条本身、`language_decks`（在学/暂停/归档 + 权重）、自定义词表、
 * 输入/输出/练习记录、`language_meta`。
 *
 * 运行前先退出 app（避免和 sidecar 抢 `memory.sqlite`）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const dirArg = args.find((arg) => arg.startsWith('--dir='));

function defaultDataDir(): string {
  if (process.env.PERSONA_DATA_DIR) return process.env.PERSONA_DATA_DIR;
  if (process.platform === 'win32') {
    return path.join(process.env.LOCALAPPDATA ?? '', 'PersonaHub', 'data');
  }
  return path.join(process.cwd(), 'data');
}

const dir = dirArg ? path.resolve(dirArg.slice('--dir='.length)) : defaultDataDir();
const file = path.join(dir, 'memory.sqlite');
if (!fs.existsSync(file)) {
  console.error(`没有找到 ${file}；用 --dir 指定数据目录。`);
  process.exit(1);
}

const db = new DatabaseSync(file);
try {
  db.exec('pragma busy_timeout=5000');
  const table = db
    .prepare("select name from sqlite_master where type='table' and name='language_cards'")
    .get();
  if (!table) {
    console.error('这个库里没有 language_cards；不是外语数据目录？');
    process.exit(1);
  }
  const cards = db.prepare('select count(*) as n from language_cards').get() as { n: number };
  const learned = db
    .prepare('select count(*) as n from language_cards where reps > 0')
    .get() as { n: number };
  const reviews = db.prepare('select count(*) as n from language_reviews').get() as { n: number };
  const decks = db
    .prepare("select count(*) as n from language_decks where builtin = 0")
    .get() as { n: number };
  console.log(`数据目录：${dir}`);
  console.log(
    `词条 ${cards.n} 张（学过 ${learned.n} 张）、复习记录 ${reviews.n} 条、自定义词表 ${decks.n} 个。`,
  );

  if (!apply) {
    console.log('\n这是 dry-run；加 --apply 才会备份并清空复习进度。');
  } else {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
    const backupDir = path.join(dir, 'backups', `manual-${stamp}-before-language-reset`);
    fs.mkdirSync(backupDir, { recursive: true });
    const backupFile = path.join(backupDir, 'memory.sqlite');
    db.exec(`VACUUM INTO '${backupFile.replaceAll("'", "''")}'`);
    console.log(`已用 VACUUM INTO 备份 → ${backupFile}`);

    const now = new Date().toISOString();
    db.exec('begin');
    try {
      const deleted = db.prepare('delete from language_reviews').run();
      const updated = db
        .prepare(
          `update language_cards
           set state = 'new', due_at = ?, stability = 0, difficulty = 0,
               reps = 0, lapses = 0, last_review_at = null, group_no = 0, updated_at = ?`,
        )
        .run(now, now);
      db.exec('commit');
      console.log(
        `已清空复习记录 ${Number(deleted.changes)} 条；重置卡片 ${Number(updated.changes)} 张。`,
      );
    } catch (error) {
      db.exec('rollback');
      throw error;
    }

    const afterCards = db.prepare('select count(*) as n from language_cards').get() as { n: number };
    const afterLearned = db
      .prepare('select count(*) as n from language_cards where reps > 0')
      .get() as { n: number };
    const afterReviews = db.prepare('select count(*) as n from language_reviews').get() as {
      n: number;
    };
    console.log(
      `完成：词条仍 ${afterCards.n} 张、学过 ${afterLearned.n} 张、复习记录 ${afterReviews.n} 条。`,
    );
  }
} finally {
  db.close();
}
