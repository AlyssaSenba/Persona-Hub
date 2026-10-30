import { chmodSync, copyFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const appDir = path.join(root, 'src-tauri', 'resources', 'app');

const renderer = path.join(root, 'out', 'renderer');
const persona = path.join(root, 'persona.md');

rmSync(appDir, { recursive: true, force: true });
mkdirSync(appDir, { recursive: true });

copyDir('server', 'server');
copyDir(path.join('src', 'shared'), path.join('src', 'shared'));
copyDir(path.join('out', 'renderer'), 'renderer');
copyFileSync(persona, path.join(appDir, 'persona.md'));

// server/calendar-store.ts 运行时需要 rrule（+ tslib）；sidecar 没有仓库根
// node_modules，所以把这两个包一起放进发布资源。
mkdirSync(path.join(appDir, 'node_modules'), { recursive: true });
copyDir(path.join('node_modules', 'rrule'), path.join('node_modules', 'rrule'));
copyDir(path.join('node_modules', 'tslib'), path.join('node_modules', 'tslib'));

// 复制 npm 正在使用的 Node，保证 sidecar 和开发时版本一致。
const nodeName = process.platform === 'win32' ? 'node.exe' : 'node';
copyFileSync(process.execPath, path.join(appDir, nodeName));
if (process.platform !== 'win32') chmodSync(path.join(appDir, nodeName), 0o755);

// 让复制出来的 .ts 按 ESM 解析，避免依赖工作区根目录的 package.json。
writeFileSync(
  path.join(appDir, 'package.json'),
  `${JSON.stringify({ private: true, type: 'module' }, null, 2)}\n`,
  'utf8',
);

console.log(
  `[build:app] staged ${path.relative(root, appDir)} with ${nodeName} (${process.version})`,
);

function copyDir(from, to) {
  cpSync(path.join(root, from), path.join(appDir, to), { recursive: true });
}
