import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { AgentEvent, AgentRun, RunStatus } from '../src/shared/agent.ts';
import type { ChatMessage } from '../src/shared/types.ts';
import type { AgentMessage, AgentCall, AgentSummary } from './agent-model.ts';
import type { ChatHistoryStore } from './chat-history.ts';
import { gapSince, lastChatAt } from './time-gap.ts';
import { HttpError } from './errors.ts';

export interface RequestInput {
  requestId: string;
  text: string;
  room?: string;
  context?: string;
  replaceFrom?: string;
}
export interface Checkpoint {
  run: AgentRun;
  input: RequestInput;
  turn: AgentMessage[];
  pending: AgentCall[];
  step: number;
  count: number;
  expanded: string[];
  receipts: string[];
  failed: boolean;
  last?: string;
  approved?: string;
  offered: Record<string, string>;
  spent: number;
}
export const now = () => new Date().toISOString();
export const isPrivate = (id: string) => id.startsWith('private:');
export const active = (status: RunStatus) =>
  ['queued', 'running', 'paused', 'waiting'].includes(status);
export const digest = (data: unknown) =>
  createHash('sha256').update(JSON.stringify(data)).digest('hex');
export interface Receipt {
  ok: boolean;
  summary: string;
  data?: unknown;
  uncertain?: boolean;
}
const schema = `
create table if not exists agent_forgotten(key text primary key);
create table if not exists agent_sessions(
 id text primary key, summary text, created_at text not null);
create table if not exists agent_runs(
 id text primary key, session_id text not null, request_id text not null, status text not null,
 checkpoint text not null, unique(session_id, request_id));
create unique index if not exists agent_active on agent_runs(session_id) where status in ('running','queued','waiting','paused');
create table if not exists agent_messages(
 seq integer primary key,session_id text not null,id text not null,message text not null,unique(session_id,id));
create table if not exists agent_events(
 seq integer primary key autoincrement,run_id text not null,event text not null);
create index if not exists agent_event_run on agent_events(run_id,seq);
create table if not exists agent_steps(
 operation text primary key,run_id text not null,call_id text not null,name text not null,
 fingerprint text not null,state text not null,receipt text,created_at text not null);
create index if not exists agent_step_run on agent_steps(run_id);
`;
function decode(row: Record<string, unknown> | undefined): Checkpoint | undefined {
  return row && JSON.parse(String(row.checkpoint));
}
export class AgentLedger {
  readonly disk: DatabaseSync;
  readonly transient = new DatabaseSync(':memory:');
  readonly history: ChatHistoryStore;
  constructor(db: DatabaseSync, history: ChatHistoryStore) {
    this.disk = db;
    this.history = history;
    for (const store of [db, this.transient]) store.exec(schema);
    // Summaries are a derived view. Discard them on edits, removals and restores.
    for (const table of ['memories', 'memory_episodes']) {
      for (const operation of ['update', 'delete'])
        db.exec(`create temp trigger if not exists invalidate_agent_${table}_${operation}
        after ${operation} on ${table} begin update agent_sessions set summary=null where id='main'; end`);
    }
    // External writes may have completed before the process stopped. Never dispatch them again.
    for (const row of db
      .prepare("select checkpoint from agent_runs where status in ('running','queued')")
      .all()) {
      const state = decode(row)!;
      const unresolved = db
        .prepare("select 1 from agent_steps where run_id=? and state in ('executing','unknown')")
        .get(state.run.id);
      state.run.status = unresolved ? 'unknown' : 'paused';
      state.run.message = unresolved
        ? '上次操作的结果待核实，不会重复执行。'
        : '上次运行中断，可继续。';
      db.prepare("update agent_steps set state='unknown' where run_id=? and state='executing'").run(
        state.run.id,
      );
      this.save(state);
      this.event(state.run, 'waiting', state.run.message);
    }
  }
  db(id: string) {
    return isPrivate(id) ? this.transient : this.disk;
  }
  get(id: string) {
    const sql = 'select checkpoint from agent_runs where id=?';
    const state = decode(this.disk.prepare(sql).get(id) ?? this.transient.prepare(sql).get(id));
    if (!state) throw new HttpError(404, '任务不存在或临时会话已关闭。');
    return state;
  }
  latest(session: string) {
    return decode(
      this.db(session)
        .prepare('select checkpoint from agent_runs where session_id=? order by rowid desc limit 1')
        .get(session),
    );
  }
  messages(session: string): ChatMessage[] {
    if (session === 'main') return this.history.load();
    return this.db(session)
      .prepare('select message from agent_messages where session_id=? order by seq')
      .all(session)
      .map((r) => JSON.parse(String(r.message)));
  }
  // The UI window is a projection. Keep a stable prefix for incremental summaries.
  contextHistory(session: string): ChatMessage[] {
    if (session !== 'main') return this.messages(session);
    return this.disk
      .prepare("select message from agent_messages where session_id='main' order by seq")
      .all()
      .map((r) => JSON.parse(String(r.message)));
  }
  private indexMessage(session: string, message: ChatMessage) {
    this.db(session)
      .prepare('insert or ignore into agent_messages(session_id,id,message) values(?,?,?)')
      .run(session, message.id, JSON.stringify(message));
  }
  append(session: string, message: ChatMessage) {
    if (session === 'main') this.history.save([message]);
    this.indexMessage(session, message);
  }
  start(session: string, input: RequestInput): { state: Checkpoint; fresh: boolean } {
    const db = this.db(session);
    const prior = decode(
      db
        .prepare('select checkpoint from agent_runs where session_id=? and request_id=?')
        .get(session, input.requestId),
    );
    if (prior) {
      if (digest(prior.input) !== digest(input)) throw new HttpError(409, '请求编号已使用。');
      return { state: prior, fresh: false };
    }
    if (
      db
        .prepare('select 1 from agent_forgotten where key=?')
        .get(digest([session, input.requestId]))
    )
      throw new HttpError(409, '该请求已清除，不能重放。');
    const latest = this.latest(session);
    if (latest && active(latest.run.status))
      throw new HttpError(409, '当前会话还有未结束的任务，请先继续或停止。');
    const messages = this.messages(session);
    if (messages.some((m) => m.id === input.requestId))
      throw new HttpError(409, '消息编号已使用。');
    if (session === 'main') {
      const last = db
        .prepare("select id from agent_messages where session_id='main' order by seq desc limit 1")
        .get();
      if (last?.id !== messages.at(-1)?.id) for (const m of messages) this.indexMessage(session, m);
    }
    if (
      !input.replaceFrom &&
      session === 'main' &&
      gapSince(new Date(), lastChatAt(messages)).resetHistory
    ) {
      this.history.rotate();
      db.prepare("delete from agent_messages where session_id='main'").run();
      this.summarize(session);
    }
    if (input.replaceFrom) {
      const idx = messages.findIndex((m) => m.id === input.replaceFrom && m.role === 'user');
      if (idx < 0) throw new HttpError(409, '找不到要替换的消息。');
      if (session === 'main') this.history.replaceWindow(messages.slice(0, idx));
      db.prepare(
        'delete from agent_messages where session_id=? and seq >= (select seq from agent_messages where session_id=? and id=?)',
      ).run(session, session, input.replaceFrom);
      db.prepare('update agent_sessions set summary=null where id=?').run(session);
    }
    const createdAt = now();
    const run: AgentRun = {
      id: randomUUID(),
      sessionId: session,
      requestId: input.requestId,
      text: '',
      message: '',
      createdAt,
      updatedAt: createdAt,
      status: 'queued',
    };
    const state: Checkpoint = {
      run,
      input,
      step: 0,
      count: 0,
      spent: 0,
      turn: [],
      pending: [],
      expanded: [],
      receipts: [],
      failed: false,
      offered: {},
    };
    db.prepare('insert or ignore into agent_sessions(id,created_at) values(?,?)').run(
      session,
      createdAt,
    );
    db.prepare(
      'insert into agent_runs(id,session_id,request_id,status,checkpoint) values(?,?,?,?,?)',
    ).run(run.id, session, input.requestId, run.status, JSON.stringify(state));
    this.append(session, {
      id: input.requestId,
      role: 'user',
      createdAt,
      content: input.text,
      room: input.room,
    });
    this.event(run, 'start', '开始处理');
    return { state, fresh: true };
  }
  save(state: Checkpoint) {
    const r = state.run;
    r.updatedAt = now();
    this.db(r.sessionId)
      .prepare('update agent_runs set checkpoint=?,status=? where id=?')
      .run(JSON.stringify(state), r.status, r.id);
  }
  summary(id: string): AgentSummary | undefined {
    const raw = this.db(id)
      .prepare('select summary from agent_sessions where id=?')
      .get(id)?.summary;
    return raw ? JSON.parse(String(raw)) : undefined;
  }
  summarize(id: string, summary?: AgentSummary) {
    this.db(id)
      .prepare('update agent_sessions set summary=? where id=?')
      .run(summary ? JSON.stringify(summary) : null, id);
  }
  event(run: AgentRun, type: AgentEvent['type'], text: string, tool?: string) {
    this.db(run.sessionId)
      .prepare('insert into agent_events(run_id,event) values(?,?)')
      .run(run.id, JSON.stringify({ type, text: text.slice(0, 1600), tool }));
  }
  events(run: AgentRun, after: number): AgentEvent[] {
    return this.db(run.sessionId)
      .prepare('select seq,event from agent_events where run_id=? and seq>? order by seq')
      .all(run.id, after)
      .map((r) => ({ ...JSON.parse(String(r.event)), seq: r.seq }));
  }
  claim(state: Checkpoint, call: AgentCall) {
    const run = state.run;
    const operation = run.id + ':' + state.step + ':' + state.count;
    const db = this.db(run.sessionId);
    const fingerprint = digest([call.name, call.input]);
    const result = db
      .prepare(
        "insert or ignore into agent_steps(operation,run_id,call_id,name,fingerprint,state,created_at) values(?,?,?,?,?,'executing',?)",
      )
      .run(operation, run.id, call.id, call.name, fingerprint, now());
    if (result.changes) return { operation };
    const row = db
      .prepare('select fingerprint,receipt from agent_steps where operation=?')
      .get(operation);
    if (row?.fingerprint !== fingerprint || !row.receipt)
      throw new HttpError(409, '该操作的结果待核实。');
    return { operation, receipt: JSON.parse(String(row.receipt)) as Receipt };
  }
  record(state: Checkpoint, operation: string, receipt: Receipt) {
    this.db(state.run.sessionId)
      .prepare('update agent_steps set state=?,receipt=? where operation=?')
      .run(
        receipt.uncertain ? 'unknown' : receipt.ok ? 'done' : 'failed',
        JSON.stringify(receipt),
        operation,
      );
  }
  clear(id: string) {
    const db = this.db(id);
    if (id === 'main') this.history.clear();
    const forget = db.prepare('insert or ignore into agent_forgotten(key) values(?)');
    for (const r of db.prepare('select request_id from agent_runs where session_id=?').all(id))
      forget.run(digest([id, r.request_id]));
    for (const table of ['agent_steps', 'agent_events'])
      db.prepare(
        `delete from ${table} where run_id in (select id from agent_runs where session_id=?)`,
      ).run(id);
    db.prepare('delete from agent_runs where session_id=?').run(id);
    db.prepare('delete from agent_messages where session_id=?').run(id);
    db.prepare('delete from agent_sessions where id=?').run(id);
  }
}
