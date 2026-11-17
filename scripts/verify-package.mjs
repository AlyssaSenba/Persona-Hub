import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const root = process.cwd();
const appDir = path.join(root, 'src-tauri', 'resources', 'app');
const nodeName = process.platform === 'win32' ? 'node.exe' : 'node';
const nodePath = path.join(appDir, nodeName);
const serverPath = path.join(appDir, 'server', 'index.mts');

function fail(message) {
  console.error(`[verify-package] ${message}`);
  // 不要 process.exit：否则 finally 里的 child.kill()/临时目录清理会被跳过。
  throw new Error(message);
}

if (!fs.existsSync(nodePath) || !fs.existsSync(serverPath)) {
  fail('resources/app 还没打包，先运行 npm run build:app。');
}
if (!fs.existsSync(path.join(appDir, 'node_modules', 'zod', 'package.json'))) {
  fail('resources/app 缺少服务端运行时依赖 zod，检查 build-app-resources.mjs。');
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

const port = await freePort();
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-package-'));
const child = spawn(nodePath, ['--experimental-strip-types', '--no-warnings', serverPath], {
  cwd: appDir,
  env: {
    ...process.env,
    PORT: String(port),
    NO_OPEN: '1',
    PERSONA_DATA_DIR: dataDir,
    PERSONA_WEB_ROOT: path.join(appDir, 'renderer'),
  },
  stdio: 'ignore',
});

let exited = false;
child.on('exit', () => {
  exited = true;
});

async function waitForHealth() {
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    if (exited) fail('打包后的 sidecar 启动后退出了。');
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (response.ok) return;
    } catch {
      // 还没起来
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  fail('打包后的 sidecar 25 秒内没有就绪。');
}

try {
  await waitForHealth();
  const checks = [
    ['/', 'text/html'],
    ['/pet.html', 'text/html'],
    ['/bubble.html', 'text/html'],
  ];
  for (const [pathname, expectedType] of checks) {
    const response = await fetch(`http://127.0.0.1:${port}${pathname}`);
    if (!response.ok) fail(`${pathname} 返回 ${response.status}`);
    const type = response.headers.get('content-type') ?? '';
    if (!type.includes(expectedType)) fail(`${pathname} content-type 异常：${type}`);
  }
  console.log(`[verify-package] ok: health + / + pet.html + bubble.html（端口 ${port}）`);
} finally {
  child.kill();
  await new Promise((resolve) => setTimeout(resolve, 300));
  try {
    fs.rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // 临时目录删不掉不影响结果。
  }
}
