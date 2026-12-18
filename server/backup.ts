import fs from 'node:fs';
import path from 'node:path';

/** 状态类条目：每天自动备份都包含。 */
const STATE_DIRS = ['config', 'memory', 'learning', 'chat-archive', 'ielts-writing'];
/** 大体积静态内容（海南课程音频/原卷，约 52MB）：只在手动备份里带，避免每天多占 50MB。 */
const MEDIA_DIRS = ['hainan'];
const BACKUP_DIRS = [...STATE_DIRS, ...MEDIA_DIRS];
const BACKUP_FILES = [
  'persona.md',
  'chat.json',
  'proactive.json',
  'scheduled.json',
  'ielts-wrong.json',
  'memory.sqlite',
  'memory.sqlite-wal',
  'memory.sqlite-shm',
];
/** 刻意不备份：.env / Key、logs、backups、cache、exports。 */
export const AUTO_BACKUP_KEEP = 7;

export interface BackupResult {
  name: string;
  path: string;
  kind: 'manual' | 'auto';
  createdAt: string;
  files: string[];
  bytes: number;
}

export interface BackupInfo {
  name: string;
  kind: 'manual' | 'auto';
  createdAt: string;
  bytes: number;
}

export interface RestoreMarker {
  name: string;
  requestedAt: string;
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function localDay(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function dirBytes(target: string): number {
  if (!fs.existsSync(target)) return 0;
  const stat = fs.statSync(target);
  if (stat.isFile()) return stat.size;
  let total = 0;
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    total += dirBytes(path.join(target, entry.name));
  }
  return total;
}

function backupRoot(dataDir: string): string {
  return path.join(dataDir, 'backups');
}

/**
 * 在线数据库使用 SQLite 自身快照，避免直接打开并关闭 WAL 文件干扰进程锁。
 * 备份过程是同步的，Node 单线程下不会夹进新的写入。
 */
export function createBackup(
  dataDir: string,
  kind: 'manual' | 'auto',
  options: { snapshot?: (file: string) => void; now?: Date; includeMedia?: boolean } = {},
): BackupResult {
  const now = options.now ?? new Date();
  const includeMedia = options.includeMedia ?? kind === 'manual';
  const name = kind === 'auto' ? `auto-${localDay(now)}` : `manual-${stamp()}`;
  const dir = path.join(backupRoot(dataDir), name);
  if (fs.existsSync(dir)) {
    throw new Error(`备份已存在：${name}`);
  }
  fs.mkdirSync(dir, { recursive: true });
  const files: string[] = [];
  const dirs = includeMedia ? BACKUP_DIRS : STATE_DIRS;
  for (const entry of dirs) {
    const source = path.join(dataDir, entry);
    if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) continue;
    fs.cpSync(source, path.join(dir, entry), { recursive: true });
    files.push(`${entry}/`);
  }
  if (options.snapshot) {
    try {
      options.snapshot(path.join(dir, 'memory.sqlite'));
      files.push('memory.sqlite');
    } catch (error) {
      fs.rmSync(dir, { recursive: true, force: true });
      throw error;
    }
  }
  for (const entry of BACKUP_FILES) {
    if (options.snapshot && entry.startsWith('memory.sqlite')) continue;
    const source = path.join(dataDir, entry);
    if (!fs.existsSync(source) || !fs.statSync(source).isFile()) continue;
    fs.copyFileSync(source, path.join(dir, entry));
    files.push(entry);
  }

  return {
    name,
    path: dir,
    kind,
    createdAt: now.toISOString(),
    files,
    bytes: dirBytes(dir),
  };
}

export function listBackups(dataDir: string): BackupInfo[] {
  const root = backupRoot(dataDir);
  if (!fs.existsSync(root)) return [];
  const result: BackupInfo[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const kind = entry.name.startsWith('auto-')
      ? 'auto'
      : entry.name.startsWith('manual-')
        ? 'manual'
        : null;
    if (!kind) continue;
    const full = path.join(root, entry.name);
    const stat = fs.statSync(full);
    result.push({
      name: entry.name,
      kind,
      createdAt: stat.mtime.toISOString(),
      bytes: dirBytes(full),
    });
  }
  return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** 自动备份只保留最近 N 天；手动备份不自动删。 */
export function pruneAutoBackups(dataDir: string, keep = AUTO_BACKUP_KEEP): string[] {
  const autos = listBackups(dataDir)
    .filter((item) => item.kind === 'auto')
    .sort((a, b) => b.name.localeCompare(a.name));
  const removed: string[] = [];
  for (const item of autos.slice(Math.max(0, keep))) {
    try {
      fs.rmSync(path.join(backupRoot(dataDir), item.name), { recursive: true, force: true });
      removed.push(item.name);
    } catch {
      // 被占用时下次再清。
    }
  }
  return removed;
}

/** 每天最多一份自动备份；已经存在今天的就跳过。 */
export function autoBackupIfDue(
  dataDir: string,
  options: { snapshot?: (file: string) => void; now?: Date } = {},
): BackupResult | null {
  const now = options.now ?? new Date();
  const name = `auto-${localDay(now)}`;
  if (fs.existsSync(path.join(backupRoot(dataDir), name))) return null;
  const result = createBackup(dataDir, 'auto', { ...options, now, includeMedia: false });
  pruneAutoBackups(dataDir);
  return result;
}

function safeName(name: string): boolean {
  return /^[A-Za-z0-9._-]+$/.test(name) && !name.startsWith('.');
}

export function pendingRestore(dataDir: string): RestoreMarker | null {
  const file = path.join(dataDir, 'restore-pending.json');
  if (!fs.existsSync(file)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as RestoreMarker;
    return parsed && typeof parsed.name === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

/** 只登记恢复请求；真正替换文件在下次启动、数据库打开之前执行。 */
export function stageRestore(dataDir: string, name: string): RestoreMarker {
  if (!safeName(name)) throw new Error('备份名称不合法。');
  const dir = path.join(backupRoot(dataDir), name);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error('找不到这份备份。');
  }
  const marker: RestoreMarker = { name, requestedAt: new Date().toISOString() };
  fs.writeFileSync(
    path.join(dataDir, 'restore-pending.json'),
    `${JSON.stringify(marker, null, 2)}\n`,
    'utf8',
  );
  return marker;
}

/**
 * 启动时应用“待恢复”标记：先把当前条目移到 backups/pre-restore-<时间>/，
 * 再把备份内容复制回来。必须在 MemoryStore 打开数据库之前调用。
 */
export function applyPendingRestore(
  dataDir: string,
): { restored: string } | { error: string } | null {
  const marker = pendingRestore(dataDir);
  if (!marker) return null;
  const markerFile = path.join(dataDir, 'restore-pending.json');
  const source = path.join(backupRoot(dataDir), marker.name);
  if (!safeName(marker.name) || !fs.existsSync(source)) {
    fs.rmSync(markerFile, { force: true });
    return { error: '备份不存在，恢复请求已取消。' };
  }

  const pre = path.join(backupRoot(dataDir), `pre-restore-${stamp()}`);
  fs.mkdirSync(pre, { recursive: true });
  const moveAside = (entry: string): void => {
    const current = path.join(dataDir, entry);
    if (!fs.existsSync(current)) return;
    fs.renameSync(current, path.join(pre, entry));
  };
  const copyBack = (entry: string): void => {
    const from = path.join(source, entry);
    if (!fs.existsSync(from)) return;
    const to = path.join(dataDir, entry);
    fs.rmSync(to, { recursive: true, force: true });
    fs.cpSync(from, to, { recursive: true });
  };

  try {
    // 只处理备份里真实存在的条目：自动备份不含 hainan，恢复时不能把现有课程文件搬走。
    const entries = [...BACKUP_DIRS, ...BACKUP_FILES].filter((entry) =>
      fs.existsSync(path.join(source, entry)),
    );
    for (const entry of entries) moveAside(entry);
    if (entries.includes('memory.sqlite')) {
      for (const suffix of ['-wal', '-shm', '-journal']) moveAside('memory.sqlite' + suffix);
    }
    for (const entry of entries) copyBack(entry);
    fs.rmSync(markerFile, { force: true });
    const logDir = path.join(dataDir, 'logs');
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(
      path.join(logDir, 'restore.log'),
      `[${new Date().toISOString()}] restored ${marker.name}; previous -> ${pre}\n`,
      'utf8',
    );
    return { restored: marker.name };
  } catch (error) {
    fs.rmSync(markerFile, { force: true });
    return { error: `恢复失败：${error instanceof Error ? error.message : String(error)}` };
  }
}
