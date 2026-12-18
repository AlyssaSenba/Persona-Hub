import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { AgentRuntime } from './agent-runtime.ts';
import type { Tool } from './agent-catalog.ts';
import type { Receipt } from './agent-ledger.ts';
import { HttpError } from './errors.ts';

const input = z.strictObject({
  text: z.string().trim().min(1).max(2000),
  dueAt: z.iso.datetime({ offset: true }),
  deadline: z.iso.datetime({ offset: true }).optional(),
});
export const jobTool: Tool = {
  name: 'schedule_run',
  readOnly: false,
  atomic: true,
  description:
    '用户明确委托稍后自动执行一项任务时使用。提供带时区时间和完整的独立任务文字，默认过期15分钟。只提醒用户用 schedule_reminder。',
  parameters: z.toJSONSchema(input),
};
interface Job {
  id: string;
  text: string;
  dueAt: string;
  deadline: string;
  status: 'scheduled' | 'started' | 'cancelled' | 'expired';
}
export class AgentJobs {
  private readonly db: DatabaseSync;
  private readonly owner: AgentRuntime;
  private readonly timer: NodeJS.Timeout;
  constructor(owner: AgentRuntime) {
    this.owner = owner;
    this.db = owner.ledger.disk;
    this.db.exec(`create table if not exists agent_jobs(id text primary key,source text not null,text text not null,dueAt text not null,deadline text not null,status text not null);
  create index if not exists agent_due on agent_jobs(status,dueAt);`);
    this.timer = setInterval(() => this.tick(), 2000);
    this.timer.unref();
  }
  close() {
    clearInterval(this.timer);
  }
  create(source: string, args: unknown): Receipt {
    const value = input.safeParse(args);
    if (!value.success) return { ok: false, summary: '委托必须包含任务和带时区的执行时间。' };
    const { text, dueAt, deadline } = value.data;
    const due = Date.parse(dueAt),
      until = deadline ? Date.parse(deadline) : due + 900000;
    if (due <= Date.now() || until < due)
      return { ok: false, summary: '执行时间已过或截止时间无效。' };
    const id = randomUUID();
    this.db
      .prepare("insert into agent_jobs values(?,?,?,?,?,'scheduled')")
      .run(id, source, text, new Date(due).toISOString(), new Date(until).toISOString());
    return {
      ok: true,
      summary: '已登记后台委托，到期时需要应用运行。',
      data: { id, dueAt, deadline: new Date(until).toISOString() },
    };
  }
  list() {
    const jobs = this.db
      .prepare("select * from agent_jobs order by status='scheduled' desc,dueAt desc limit 100")
      .all() as unknown as Job[];
    return jobs.map((job) => {
      const last = this.owner.ledger.latest('job:' + job.id);
      const run = last ? this.owner.current(last.run.id).run : null;
      return { ...job, status: run?.status ?? job.status, run };
    });
  }
  async cancel(id: string) {
    if (
      this.db
        .prepare("update agent_jobs set status='cancelled' where id=? and status='scheduled'")
        .run(id).changes
    )
      return;
    const row = this.owner.ledger.latest('job:' + id);
    if (!row) throw new HttpError(404, '没有可停止的委托。');
    await this.owner.cancel(row.run.id);
  }
  private tick() {
    const now = new Date().toISOString();
    this.db
      .prepare("update agent_jobs set status='expired' where status='scheduled' and deadline<?")
      .run(now);
    if (this.owner.settings().mode === 'disabled') return;
    // Allow only one background worker, and give foreground conversations priority.
    if (
      this.db.prepare("select 1 from agent_runs where status in ('running','queued') limit 1").get()
    )
      return;
    const job = this.db
      .prepare(
        "select * from agent_jobs where status='scheduled' and dueAt<=? order by dueAt limit 1",
      )
      .get(now) as unknown as Job | undefined;
    if (!job) return;
    this.owner.start('job:' + job.id, { requestId: job.id, text: job.text });
    this.db.prepare("update agent_jobs set status='started' where id=?").run(job.id);
  }
}
