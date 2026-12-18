import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readSync,
  rmSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import type { HostContext, HostResult, HostTool } from './agent-host.ts';

const start = z.strictObject({
  program: z.string().min(1).optional(),
  args: z.array(z.string()).optional(),
  shell: z.enum(['sh', 'bash', 'powershell', 'pwsh', 'cmd']).optional(),
  script: z.string().min(1).optional(),
  cwd: z.string().min(1).optional(),
  stdin: z.string().optional(),
  env: z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/), z.string()).optional(),
  background: z.boolean().optional(),
  timeoutMs: z.int().min(1).max(3600000).optional(),
  encoding: z.enum(['utf-8', 'gb18030', 'utf-16le']).optional(),
});
const control = z.strictObject({
  id: z.uuid(),
  action: z.enum(['status', 'input', 'stop']),
  stdin: z.string().optional(),
  eof: z.boolean().optional(),
});
const output = z.strictObject({
  id: z.uuid(),
  stream: z.enum(['stdout', 'stderr']),
  line: z.int().positive().optional(),
  count: z.int().min(1).max(200).optional(),
});

export function shellTools(): HostTool[] {
  return [
    {
      name: 'shell_exec',
      description:
        '执行主机程序 program+args 或指定 shell+script。默认在本任务目录，输入 UTF-8，超时默认 60 秒。background 启动可交互管道，返回 id，无 PTY。',
      inputSchema: z.toJSONSchema(start),
      readOnly: false,
    },
    {
      name: 'shell_process',
      description: '按当前会话进程 id 查询、追加 stdin（eof 关闭输入）或停止。',
      inputSchema: z.toJSONSchema(control),
      readOnly: false,
    },
    {
      name: 'shell_output',
      description: '从第 line 行（从 1 起）读取当前会话进程 stdout 或 stderr，最多 200 行。',
      inputSchema: z.toJSONSchema(output),
      readOnly: true,
    },
  ];
}

export function childEnv(): Record<string, string> {
  const allowed = [
    'PATH',
    'HOME',
    'USER',
    'SHELL',
    'LANG',
    'LC_ALL',
    'TMPDIR',
    'TEMP',
    'TMP',
    'USERPROFILE',
    'LOCALAPPDATA',
    'APPDATA',
    'SYSTEMROOT',
    'WINDIR',
    'COMSPEC',
    'PATHEXT',
    'PROGRAMFILES',
    'PROGRAMFILES(X86)',
  ];
  return Object.fromEntries(allowed.flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])));
}

// The wrapper joins the job before starting the target. Its non-inheritable
// job handle closes on exit, including termination of this supervisor.
const windowsSupervisor = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TaskJob {
  [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr attrs, string name);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int cls, IntPtr info, int size);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr proc);
  public static void Attach() {
    var job = CreateJobObject(IntPtr.Zero, null);
    var limits = new byte[IntPtr.Size == 8 ? 144 : 112];
    var pin = GCHandle.Alloc(limits, GCHandleType.Pinned);
    try {
      Marshal.WriteInt32(pin.AddrOfPinnedObject(), 16, 0x2000);
      if (job == IntPtr.Zero || !SetInformationJobObject(job, 9, pin.AddrOfPinnedObject(), limits.Length)
          || !AssignProcessToJobObject(job, new IntPtr(-1))) throw new Exception("Job Object unavailable");
    } finally { pin.Free(); }
  }
}
'@
[TaskJob]::Attach()
$spec = ConvertFrom-Json $env:PERSONA_JOB
Remove-Item Env:PERSONA_JOB
$owner = Get-Process -Id $spec.owner
$info = New-Object System.Diagnostics.ProcessStartInfo
$info.UseShellExecute = $false
$info.FileName = $spec.file
$info.Arguments = $spec.args
$proc = [System.Diagnostics.Process]::Start($info)
while (-not $proc.WaitForExit(500)) { if ($owner.HasExited) { exit 1 } }
exit $proc.ExitCode
`;

function winArg(value: string) {
  return '"' + value.replace(/(\\*)"/g, '$1$1\\"').replace(/\\+$/, (s) => s + s) + '"';
}
export function launchSpec(file: string, args: string[], env: Record<string, string>) {
  if (process.platform !== 'win32') return { command: file, args, env };
  const runner = join(
    process.env.SystemRoot ?? 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  if (!existsSync(runner)) throw new Error('需要 Windows PowerShell 来管理进程组');
  const line =
    /^(.*[\\/])?cmd(\.exe)?$/i.test(file) && args[2] === '/c'
      ? '/d /s /c "' + args[3] + '"'
      : args.map(winArg).join(' ');
  return {
    command: runner,
    args: [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      Buffer.from(windowsSupervisor, 'utf16le').toString('base64'),
    ],
    env: { ...env, PERSONA_JOB: JSON.stringify({ file, args: line, owner: process.pid }) },
  };
}

function commandFor(spec: z.infer<typeof start>) {
  if (spec.program && !spec.shell && !spec.script)
    return launchSpec(spec.program, spec.args ?? [], { ...childEnv(), ...spec.env });
  if (!spec.shell || !spec.script || spec.program || spec.args)
    throw new Error('请选择 program+args 或 shell+script');
  const args =
    spec.shell === 'cmd'
      ? ['/d', '/s', '/c', spec.script]
      : spec.shell === 'powershell' || spec.shell === 'pwsh'
        ? ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', spec.script]
        : ['-c', spec.script];
  return launchSpec(spec.shell, args, { ...childEnv(), ...spec.env });
}

const previewLimit = 8192;
const fileLimit = 16 * 1024 * 1024;
class Log {
  file: string;
  fd: number;
  decoder: TextDecoder;
  text = '';
  size = 0;
  truncated = false;
  error = false;
  constructor(file: string, encoding: string) {
    this.decoder = new TextDecoder(encoding);
    this.file = file;
    this.fd = openSync(file, 'wx', 0o600);
  }
  append(bytes?: Buffer) {
    const text = this.decoder.decode(bytes, { stream: !!bytes });
    this.text = (this.text + text).slice(-previewLimit);
    const body = Buffer.from(text);
    const count = Math.min(fileLimit - this.size, body.length);
    this.truncated ||= count < body.length;
    if (this.error || !count) return;
    try {
      const written = writeSync(this.fd, body, 0, count);
      this.error = written !== count;
      this.size += written;
    } catch {
      this.error = true;
    }
  }
  close() {
    this.append();
    closeSync(this.fd);
  }
}

type ProcessInfo = {
  owner: string;
  child: ChildProcessWithoutNullStreams;
  stop: (reason: string) => void;
  snapshot: () => HostResult;
  done: Promise<HostResult>;
  ended: boolean;
};

export class ShellHost {
  root: string;
  jobs = new Map<string, ProcessInfo>();
  privateDirs = new Map<string, string>();
  directory(id: string) {
    return join(this.root, createHash('sha256').update(id).digest('hex'));
  }
  async cancelRun(id: string) {
    const owned = [...this.jobs.values()].filter((job) => job.owner === id);
    for (const job of owned) job.stop('cancelled');
    await Promise.all(owned.map((job) => job.done));
  }
  async forgetRun(id: string) {
    await this.cancelRun(id);
    for (const [key, job] of this.jobs) if (job.owner === id) this.jobs.delete(key);
    rmSync(this.privateDirs.get(id) ?? this.directory(id), { recursive: true, force: true });
    this.privateDirs.delete(id);
  }
  constructor(home: string) {
    this.root = resolve(home, 'data', 'agent-jobs');
  }

  async execute(name: string, input: unknown, ctx: HostContext): Promise<HostResult> {
    ctx.signal.throwIfAborted();
    if (ctx.private && !this.privateDirs.has(ctx.runId))
      this.privateDirs.set(ctx.runId, mkdtempSync(join(tmpdir(), 'persona-hub-private-')));
    const dir = this.privateDirs.get(ctx.runId) ?? this.directory(ctx.runId);
    if (name === 'shell_output') {
      const { id, stream, line = 1, count = 50 } = output.parse(input);
      const fd = openSync(join(dir, id + '.' + stream), 'r');
      const buf = Buffer.alloc(65536);
      let pos = 1,
        result = '',
        cut = false;
      const decoder = new TextDecoder();
      try {
        while (pos < line + count) {
          const n = readSync(fd, buf);
          const chunk = decoder.decode(buf.subarray(0, n), { stream: !!n });
          for (const c of chunk) {
            if (pos >= line && pos < line + count) {
              if (result.length < previewLimit) result += c;
              else cut = true;
            }
            if (c === '\n') pos++;
          }
          if (!n || cut) break;
        }
      } finally {
        closeSync(fd);
      }
      return { ok: true, summary: '已读取输出', data: { text: result, truncated: cut } };
    }
    if (name === 'shell_process') {
      const req = control.parse(input);
      const job = this.jobs.get(req.id);
      if (!job || job.owner !== ctx.runId) throw new Error('当前任务找不到该进程');
      if (req.action === 'stop') {
        if (job.ended) return job.snapshot();
        job.stop('stopped');
        const stopped = await job.done;
        return { ...stopped, ok: true, summary: '已停止进程，之前的副作用仍需核实' };
      }
      if (req.action === 'input') {
        if (job.ended || !job.child.stdin.writable) throw new Error('进程输入已关闭');
        if (req.stdin)
          await new Promise<void>((resolve, reject) =>
            job.child.stdin.write(req.stdin, (e) => (e ? reject(e) : resolve())),
          );
        if (req.eof) job.child.stdin.end();
      }
      return job.snapshot();
    }
    const spec = start.parse(input);
    const { command, args, env } = commandFor(spec);
    for (const [id, job] of this.jobs) if (job.ended && this.jobs.size >= 100) this.jobs.delete(id);
    if ([...this.jobs.values()].filter((j) => !j.ended).length >= 8)
      throw new Error('同时运行的进程已达上限');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const id = randomUUID(),
      cwd = resolve(spec.cwd ?? dir);
    const stdout = new Log(join(dir, id + '.stdout'), spec.encoding ?? 'utf-8');
    let stderr: Log, child: ChildProcessWithoutNullStreams;
    try {
      stderr = new Log(join(dir, id + '.stderr'), spec.encoding ?? 'utf-8');
    } catch (e) {
      stdout.close();
      throw e;
    }
    try {
      child = spawn(command, args, {
        env,
        cwd,
        detached: process.platform !== 'win32',
        windowsHide: true,
        stdio: 'pipe',
      });
    } catch (e) {
      stdout.close();
      stderr.close();
      throw e;
    }
    let reason = '',
      error = '',
      last = 0,
      ended = false,
      code: number | null = null,
      signal: NodeJS.Signals | null = null;
    const stop = (why: string) => {
      if (ended || reason || !child.pid) return;
      reason = why;
      if (child.exitCode !== null || child.signalCode !== null) {
        child.stdout.destroy();
        child.stderr.destroy();
      }
      if (process.platform === 'win32') child.kill();
      else {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ESRCH') error = '进程组停止失败';
        }
      }
    };
    // An independently detached descendant may still hold the inherited pipes.
    // Bound the shutdown wait by closing this side once the supervisor exits.
    child.once('exit', () => {
      if (reason) {
        child.stdout.destroy();
        child.stderr.destroy();
      }
    });
    const snapshot = (): HostResult => ({
      ok: !error && !reason && (!ended || code === 0),
      summary: error || reason || (ended ? '进程退出，退出码 ' + code : '进程运行中'),
      uncertain: !!reason || (!!signal && code === null),
      data: {
        id,
        cwd,
        pid: child.pid,
        ended,
        code,
        signal,
        timedOut: reason === 'timeout',
        stdout: stdout.text,
        stderr: stderr.text,
        files: { stdout: stdout.file, stderr: stderr.file },
        truncated:
          stdout.truncated ||
          stderr.truncated ||
          stdout.size > previewLimit ||
          stderr.size > previewLimit,
        logError: stdout.error || stderr.error,
      },
    });
    const abort = () => stop('cancelled');
    const timeout = setTimeout(() => stop('timeout'), spec.timeoutMs ?? 60000);
    ctx.signal.addEventListener('abort', abort, { once: true });
    for (const [pipe, log] of [
      [child.stdout, stdout],
      [child.stderr, stderr],
    ] as const) {
      pipe.on('data', (bytes: Buffer) => {
        log.append(bytes);
        if (Date.now() - last > 500) {
          last = Date.now();
          ctx.onProgress?.(log.text.slice(-240));
        }
      });
    }
    child.stdin.on('error', (e) => {
      if (!reason) error = '无法写入输入 ' + (e as NodeJS.ErrnoException).code;
    });
    child.on('error', (e) => {
      error = '进程错误 ' + (e as NodeJS.ErrnoException).code;
    });
    const done = new Promise<HostResult>((resolveDone) =>
      child.once('close', (exitCode, exitSignal) => {
        code = exitCode;
        signal = exitSignal;
        ended = true;
        clearTimeout(timeout);
        ctx.signal.removeEventListener('abort', abort);
        stdout.close();
        stderr.close();
        job.ended = true;
        resolveDone(snapshot());
      }),
    );
    const job = { owner: ctx.runId, child, stop, snapshot, done, ended: false };
    this.jobs.set(id, job);
    if (spec.stdin) child.stdin.write(spec.stdin);
    if (!spec.background) child.stdin.end();
    if (spec.background) {
      await new Promise<void>((resolve) => {
        child.once('spawn', resolve);
        child.once('error', () => resolve());
      });
      if (!error) return snapshot();
    }
    return done;
  }
  async close() {
    for (const job of this.jobs.values()) job.stop('stopped');
    await Promise.all([...this.jobs.values()].map((j) => j.done));
    for (const dir of this.privateDirs.values()) rmSync(dir, { recursive: true, force: true });
    this.privateDirs.clear();
    this.jobs.clear();
  }
}
