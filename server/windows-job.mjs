// Supervising process for Shell and stdio MCP. Join the job before spawning so
// even immediate grandchildren die when Windows closes our last job handle.
import { spawn } from 'node:child_process';
import koffi from 'koffi';

const kernel = koffi.load('kernel32.dll');
const create = kernel.func('void * __stdcall CreateJobObjectW(void *attrs, void *name)');
const configure = kernel.func(
  'int __stdcall SetInformationJobObject(void *job, int cls, void *info, uint32_t size)',
);
const assign = kernel.func('int __stdcall AssignProcessToJobObject(void *job, void *proc)');
const current = kernel.func('void * __stdcall GetCurrentProcess()');
const job = create(null, null);
// JOBOBJECT_EXTENDED_LIMIT_INFORMATION.BasicLimitInformation.LimitFlags
const limits = Buffer.alloc(process.arch === 'ia32' ? 112 : 144);
limits.writeUInt32LE(0x2000, 16); // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
if (!job || !configure(job, 9, limits, limits.length) || !assign(job, current())) {
  throw new Error('无法建立 Windows 作业对象');
}

const { file, args, owner, cmd } = JSON.parse(process.env.PERSONA_JOB);
delete process.env.PERSONA_JOB;
const child = spawn(file, cmd ? [...args.slice(0, 3), '"' + args[3] + '"'] : args, {
  stdio: 'inherit',
  windowsHide: true,
  windowsVerbatimArguments: cmd,
});
child.once('spawn', () => process.send?.('ready'));
child.once('exit', (code) => process.exit(code ?? 1));
// If the sidecar crashes, exiting here closes the job as well.
setInterval(() => process.kill(owner, 0), 500).unref();
