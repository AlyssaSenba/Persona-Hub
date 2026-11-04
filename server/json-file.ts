import fs from 'node:fs';
import path from 'node:path';

/**
 * 运行时 JSON 文件很小，但直接 writeFileSync 会先截断再写；进程被强杀/断电时
 * 会留下半截文件。统一走“同目录临时文件 + rename”，保证读到的不是半份 JSON。
 */
export function atomicWriteFile(file: string, content: string): void {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const temp = path.join(
    dir,
    `.${path.basename(file)}.${process.pid}.${Date.now()}.tmp`,
  );
  let fd: number | null = null;
  try {
    fd = fs.openSync(temp, 'w');
    fs.writeFileSync(fd, content, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(temp, file);
  } catch (error) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // 已经关闭时忽略。
      }
    }
    try {
      fs.unlinkSync(temp);
    } catch {
      // 临时文件可能已经不存在。
    }
    throw error;
  }
}

export function writeJsonAtomic(file: string, value: unknown): void {
  atomicWriteFile(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** 把坏文件改名保留，避免下一次保存把唯一副本覆盖掉。 */
export function quarantineFile(file: string): string | null {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = `${file}.corrupt-${stamp}`;
  try {
    fs.renameSync(file, target);
    return target;
  } catch {
    return null;
  }
}

/**
 * 解析失败时隔离坏文件并回退；读取失败（权限/被占用）则抛出，让上层看到问题，
 * 而不是悄悄用默认值覆盖真实数据。
 */
export function readJsonFile<T>(file: string, fallback: T): T {
  if (!fs.existsSync(file)) return fallback;
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  try {
    return JSON.parse(text) as T;
  } catch {
    quarantineFile(file);
    return fallback;
  }
}
