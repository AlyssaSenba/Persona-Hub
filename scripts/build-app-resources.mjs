import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const appDir = path.join(root, 'src-tauri', 'resources', 'app');

const renderer = path.join(root, 'out', 'renderer');
const personaExample = path.join(root, 'persona.example.md');

// 只复制不构建，所以必须先确认 out/renderer 比源码新；
// 否则单独跑 npm run build:app（或安装脚本）会把旧前端装进包里。
assertRendererFresh();

rmSync(appDir, { recursive: true, force: true });
mkdirSync(appDir, { recursive: true });

copyDir('server', 'server');
copyDir(path.join('src', 'shared'), path.join('src', 'shared'));
copyDir(path.join('out', 'renderer'), 'renderer');
// 发布包只带通用示例；个人 persona.md 属于运行时数据，不进安装包。
copyFileSync(personaExample, path.join(appDir, 'persona.example.md'));
// 关于页指向这份声明；安装包内要能直接看到，不能只在仓库根目录。
copyFileSync(
  path.join(root, 'THIRD_PARTY_NOTICES.md'),
  path.join(appDir, 'THIRD_PARTY_NOTICES.md'),
);

// 服务端运行时依赖目前只有 zod（其余都是 Node 内置）；打包时必须一起带上，
// 否则发布版 sidecar 启动就会 Cannot find package 'zod'。
for (const name of ['zod']) {
  const from = path.join(root, 'node_modules', name);
  if (!existsSync(from)) fail(`缺少服务端运行时依赖 ${name}，先运行 npm ci。`);
  mkdirSync(path.join(appDir, 'node_modules'), { recursive: true });
  cpSync(from, path.join(appDir, 'node_modules', name), { recursive: true });
}

// 重复日程展开已改为 server 内的本地日期算法，不再需要 rrule/tslib。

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

/** 递归取目录里最新的 mtime；跳过 node_modules / out 这类生成物。 */
function newestMtime(dir) {
  if (!existsSync(dir)) return 0;
  let newest = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) newest = Math.max(newest, newestMtime(full));
    else newest = Math.max(newest, statSync(full).mtimeMs);
  }
  return newest;
}

function assertRendererFresh() {
  const index = path.join(renderer, 'index.html');
  if (!existsSync(index)) {
    fail('out/renderer 还没有构建，请先运行 npm run build。');
  }
  const builtAt = statSync(index).mtimeMs;
  const newestSource = Math.max(
    newestMtime(path.join(root, 'src', 'renderer')),
    newestMtime(path.join(root, 'src', 'shared')),
    newestMtime(path.join(root, 'server')),
    statSync(personaExample).mtimeMs,
  );
  // 给文件系统几秒余量，避免同一批写入的 mtime 抖动误报。
  if (newestSource > builtAt + 2000) {
    fail('前端/服务端源码比 out/renderer 新，请先运行 npm run build，再打包/安装。');
  }
}

function fail(message) {
  console.error(`[build:app] ${message}`);
  process.exit(1);
}
