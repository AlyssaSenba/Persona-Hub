import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  applyPendingRestore,
  autoBackupIfDue,
  createBackup,
  listBackups,
  pendingRestore,
  pruneAutoBackups,
  stageRestore,
} from '../server/backup.ts';

function fixture(): { dir: string; close: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-backup-'));
  fs.mkdirSync(path.join(dir, 'config'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'config', 'web-settings.json'), '{}');
  fs.mkdirSync(path.join(dir, 'memory', 'cards'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'memory', 'cards', 'a.md'), '# a');
  fs.writeFileSync(path.join(dir, 'chat.json'), '[]');
  fs.mkdirSync(path.join(dir, 'hainan', 'mos'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'hainan', 'mos', 'listening.wav'), Buffer.from('wav'));
  fs.mkdirSync(path.join(dir, 'ielts-writing'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'ielts-writing', 'progress.json'), '{"favorites":[]}');
  fs.writeFileSync(path.join(dir, 'ielts-wrong.json'), '[]');
  fs.writeFileSync(path.join(dir, 'memory.sqlite'), Buffer.from('sqlite'));
  fs.writeFileSync(path.join(dir, 'persona.md'), '# persona');
  // 不该进备份的：Key、日志、旧备份、缓存。
  fs.writeFileSync(path.join(dir, '.env'), 'DEEPSEEK_API_KEY=secret');
  fs.mkdirSync(path.join(dir, 'logs'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'logs', 'sidecar.log'), 'log');
  return {
    dir,
    close: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

test('备份包含海南课程/雅思错题本/写作素材，排除 Key 与日志', () => {
  const f = fixture();
  try {
    const result = createBackup(f.dir, 'manual');
    assert.ok(result.files.includes('hainan/'));
    assert.ok(result.files.includes('ielts-writing/'));
    assert.ok(result.files.includes('ielts-wrong.json'));
    assert.ok(result.files.includes('memory.sqlite'));
    assert.ok(!result.files.includes('.env'));
    assert.ok(!result.files.some((name) => name.startsWith('logs')));
    assert.ok(result.bytes > 0);
    assert.equal(listBackups(f.dir).length, 1);
  } finally {
    f.close();
  }
});

test('自动备份每天最多一份，只保留最近 7 天', () => {
  const f = fixture();
  try {
    const first = autoBackupIfDue(f.dir, { now: new Date(2026, 10, 1, 3, 0, 0) });
    assert.ok(first);
    assert.equal(first.name, 'auto-2026-11-01');
    // 每天自动备份不带 52MB 的海南课程文件，只在手动备份里包含。
    assert.equal(first.files.includes('hainan/'), false);
    assert.ok(first.files.includes('config/'));
    assert.equal(autoBackupIfDue(f.dir, { now: new Date(2026, 10, 1, 20, 0, 0) }), null);

    for (let day = 2; day <= 9; day += 1) {
      createBackup(f.dir, 'auto', { now: new Date(2026, 10, day, 3, 0, 0) });
    }
    pruneAutoBackups(f.dir, 7);
    const autos = listBackups(f.dir).filter((item) => item.kind === 'auto');
    assert.equal(autos.length, 7);
    assert.ok(!autos.some((item) => item.name === 'auto-2026-11-01'));
  } finally {
    f.close();
  }
});

test('登记恢复后，下次启动用备份覆盖并把旧文件移到 pre-restore', () => {
  const f = fixture();
  try {
    const backup = createBackup(f.dir, 'manual');
    fs.writeFileSync(path.join(f.dir, 'chat.json'), '[{"changed":true}]');

    assert.throws(() => stageRestore(f.dir, '../escape'), /不合法/);
    const marker = stageRestore(f.dir, backup.name);
    assert.equal(marker.name, backup.name);
    assert.equal(pendingRestore(f.dir)?.name, backup.name);

    const applied = applyPendingRestore(f.dir);
    assert.ok(applied && 'restored' in applied);
    assert.equal(fs.readFileSync(path.join(f.dir, 'chat.json'), 'utf8'), '[]');
    assert.equal(pendingRestore(f.dir), null);

    const pre = fs
      .readdirSync(path.join(f.dir, 'backups'))
      .filter((name) => name.startsWith('pre-restore-'));
    assert.equal(pre.length, 1);
    assert.equal(
      fs.readFileSync(path.join(f.dir, 'backups', pre[0], 'chat.json'), 'utf8'),
      '[{"changed":true}]',
    );
  } finally {
    f.close();
  }
});

test('没有恢复标记时 applyPendingRestore 返回 null', () => {
  const f = fixture();
  try {
    assert.equal(applyPendingRestore(f.dir), null);
  } finally {
    f.close();
  }
});

test('在线快照只恢复已保存版本，丢弃之后的 WAL 旁文件', () => {
  const f = fixture();
  const file = path.join(f.dir, 'memory.sqlite');
  try {
    fs.unlinkSync(file);
    const db = new DatabaseSync(file);
    db.exec(
      "pragma journal_mode=WAL; create table runs(id text); insert into runs values('original')",
    );
    const backup = createBackup(f.dir, 'manual', {
      snapshot: (target) => db.prepare('vacuum into ?').run(target),
    });
    assert.equal(backup.files.includes('memory.sqlite-wal'), false);
    db.exec("insert into runs values('later')");
    db.close();
    fs.writeFileSync(file + '-wal', 'old');
    stageRestore(f.dir, backup.name);
    assert.deepEqual(applyPendingRestore(f.dir), { restored: backup.name });
    assert.equal(fs.existsSync(file + '-wal'), false);
    const restored = new DatabaseSync(file);
    assert.deepEqual(
      restored
        .prepare('select id from runs')
        .all()
        .map((row) => row.id),
      ['original'],
    );
    restored.close();
  } finally {
    f.close();
  }
});
