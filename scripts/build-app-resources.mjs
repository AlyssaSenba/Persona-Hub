import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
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

// 按当前平台已安装的锁文件依赖树收集 sidecar 依赖，保留嵌套版本和原生可选包。
const packages = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages;
const staged = new Set();
function stageDependency(name, parent = '', optional = false) {
  let scope = parent;
  while (true) {
    const key = path.posix.join(scope, 'node_modules', name);
    if (staged.has(key)) return;
    const pkg = packages[key];
    if (pkg && existsSync(path.join(root, key, 'package.json'))) {
      staged.add(key);
      cpSync(path.join(root, key), path.join(appDir, key), {
        recursive: true,
        filter: (source) => path.basename(source) !== 'node_modules',
      });
      for (const dep of Object.keys({
        ...pkg.dependencies,
        ...pkg.peerDependencies,
        ...pkg.optionalDependencies,
      })) {
        stageDependency(
          dep,
          key,
          Boolean(pkg.optionalDependencies?.[dep] || pkg.peerDependenciesMeta?.[dep]?.optional),
        );
      }
      return;
    }
    if (!scope) break;
    scope = scope.slice(0, scope.lastIndexOf('node_modules/')).replace(/\/$/, '');
  }
  if (!optional) fail('缺少服务端依赖 ' + name + '，请运行 npm ci。');
}
for (const name of [
  'zod',
  'ai',
  '@ai-sdk/deepseek',
  '@modelcontextprotocol/client',
  '@napi-rs/keyring',
])
  stageDependency(name);
if (process.platform === 'win32') stageDependency('koffi');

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
