import { AgentJobs, jobTool } from './agent-jobs.ts';
import { join } from 'node:path';
import type { AgentRun, AgentSettings, RunStatus } from '../src/shared/agent.ts';
import {
  AgentLedger,
  active,
  digest,
  isPrivate,
  type Checkpoint,
  type Receipt,
  type RequestInput,
} from './agent-ledger.ts';
import { agentModelStep, type AgentCall, type AgentMessage } from './agent-model.ts';
import { AgentHost } from './agent-host.ts';
import { AgentBuiltins } from './agent-builtins.ts';
import { agentPrompt } from './agent-prompt.ts';
import { hostTool, selectTools, searchTool, type Tool } from './agent-catalog.ts';
import { type ChatStreamContext, demoReply, localTimeReply } from './chat-stream.ts';
import { handleSchedulingMessage, simpleSchedulingIntent } from './scheduled.ts';
import { HttpError } from './errors.ts';
import { readJsonFile, writeJsonAtomic } from './json-file.ts';
import { stripToolCallMarkup } from '../src/shared/toolCallText.ts';
import { gapSince, lastChatAt } from './time-gap.ts';
import { weatherPrompt } from './weather.ts';

interface Options {
  ctx: ChatStreamContext;
  home: string;
  restoredSnapshot?: boolean;
  executeAction: ConstructorParameters<typeof AgentBuiltins>[1];
  remainingCny: () => number;
  step?: typeof agentModelStep;
}
const maxTime = 90000;
const reason = (e: unknown) => (e instanceof Error ? e.message : '运行中断');
const finishText = (s: Checkpoint, msg: string) => [...s.receipts, msg].filter(Boolean).join('\n');
export class AgentRuntime {
  readonly jobs: AgentJobs;
  readonly host: AgentHost;
  readonly ledger: AgentLedger;
  readonly builtins: AgentBuiltins;
  readonly options: Options;
  readonly modeFile: string;
  private mode: AgentSettings['mode'];
  private closing = false;
  private live = new Map<
    string,
    { state: Checkpoint; controller: AbortController; done: Promise<void> }
  >();
  constructor(options: Options) {
    this.options = options;
    const { ctx, home, executeAction } = options;
    this.host = new AgentHost(home);
    this.builtins = new AgentBuiltins(ctx, executeAction, home);
    this.ledger = new AgentLedger(ctx.stores.memory.connection, ctx.stores.chatHistory);
    this.modeFile = join(home, 'config', 'agent-mode.json');
    this.mode = readJsonFile(this.modeFile, 'trust');
    if (!['trust', 'ask', 'disabled'].includes(this.mode)) this.mode = 'disabled';
    this.jobs = new AgentJobs(this);
    if (options.restoredSnapshot) {
      this.ledger.summarize('main');
      // A restored copy cannot prove whether its pending external actions already ran.
      this.ledger.disk.exec("update agent_jobs set status='cancelled' where status='scheduled'");
      for (const row of this.ledger.disk
        .prepare("select id from agent_runs where status in ('paused','waiting')")
        .all()) {
        const state = this.ledger.get(String(row.id));
        state.run.status = 'unknown';
        state.run.message = '已从备份恢复，请核对实际执行情况。';
        this.ledger.save(state);
      }
    }
  }
  settings() {
    return { mode: this.mode, connections: this.host.list(), status: this.host.status() };
  }
  async configure(value: AgentSettings) {
    await this.host.save(value.connections);
    writeJsonAtomic(this.modeFile, value.mode);
    this.mode = value.mode;
    return this.settings();
  }
  snapshot(session: string) {
    const messages = this.ledger.messages(session);
    const latest = this.ledger.latest(session);
    return {
      messages,
      run: latest ? this.current(latest.run.id).run : null,
      hasMore: session === 'main' && this.ledger.history.hasEarlier(messages[0]),
    };
  }
  current(id: string) {
    return this.live.get(id)?.state ?? this.ledger.get(id);
  }
  start(session: string, input: RequestInput) {
    if (this.closing) throw new HttpError(503, '服务正在退出。');
    const { state, fresh } = this.ledger.start(session, input);
    if (fresh) this.launch(state);
    return state.run;
  }
  private launch(state: Checkpoint) {
    const controller = new AbortController();
    const id = state.run.id;
    state.run.status = 'running';
    state.run.message = '';
    this.ledger.save(state);
    const done = Promise.resolve()
      .then(() => this.drive(state, controller.signal))
      .catch((e) => {
        if (this.closing || (e instanceof Error && e.name === 'TimeoutError')) {
          state.run.status = 'paused';
          state.run.text = '';
          state.run.message = this.closing
            ? '服务已退出，可从上次进度继续。'
            : '本轮已到时间上限，可继续。';
          this.ledger.save(state);
          return;
        }
        const cancelled = controller.signal.aborted;
        const message = cancelled ? '已停止，已完成的操作仍然保留。' : reason(e);
        this.finish(
          state,
          cancelled ? 'cancelled' : state.receipts.length ? 'partial' : 'failed',
          finishText(state, message),
        );
      })
      .finally(() => this.live.delete(id));
    this.live.set(id, { state, controller, done });
  }
  async cancel(id: string) {
    const current = this.live.get(id);
    if (current) {
      current.controller.abort();
      await current.done;
    } else {
      const state = this.ledger.get(id);
      if (active(state.run.status)) this.finish(state, 'cancelled', finishText(state, '已停止。'));
    }
    await this.host.cancelRun(id);
    return this.ledger.get(id).run;
  }
  resume(id: string, approve: boolean, text?: string) {
    const state = this.ledger.get(id);
    if (this.live.has(id) || !['waiting', 'paused'].includes(state.run.status))
      throw new HttpError(409, '当前任务不能继续。');
    if (state.run.status === 'waiting') {
      if (!approve || !state.pending.length) throw new HttpError(409, '请确认本次操作。');
      state.approved = digest(state.pending[0]);
    } else {
      if (text && state.pending.length) throw new HttpError(409, '先处理未完成的工具调用。');
      if (text) state.turn.push({ role: 'user', text });
      state.spent = 0;
    }
    this.launch(state);
    return state.run;
  }
  async clear(session: string) {
    const latest = this.ledger.latest(session);
    if (latest && active(latest.run.status)) await this.cancel(latest.run.id);
    if (isPrivate(session)) {
      for (const row of this.ledger.transient
        .prepare('select id from agent_runs where session_id=?')
        .all(session))
        await this.host.forgetRun(String(row.id));
    }
    this.ledger.clear(session);
  }
  async close() {
    this.closing = true;
    this.jobs.close();
    for (const item of this.live.values()) item.controller.abort();
    await Promise.all([...this.live.values()].map((x) => x.done));
    await this.host.close();
  }
  private finish(state: Checkpoint, status: RunStatus, text: string) {
    const run = state.run;
    run.status = status;
    run.text = text;
    run.message = status === 'completed' ? '' : text;
    this.ledger.save(state);
    this.ledger.event(run, status === 'failed' ? 'error' : 'done', text);
    if (run.sessionId.startsWith('job:'))
      this.options.ctx.stores.proactive.append(
        'system',
        '后台委托' + (status === 'completed' ? '已完成' : '已停止') + '，可在执行设置中查看结果。',
      );
    if (text)
      this.ledger.append(run.sessionId, {
        role: 'assistant',
        id: run.id,
        room: state.input.room,
        content: text,
        createdAt: run.updatedAt,
      });
  }
  private async catalog(state: Checkpoint, signal: AbortSignal, discover = false): Promise<Tool[]> {
    if (this.mode === 'disabled' || state.input.replaceFrom) return [];
    const session = state.run.sessionId;
    const tools: Tool[] = this.builtins.tools(session.startsWith('job:') ? 'main' : session);
    if (session === 'main') tools.push(jobTool);
    if (session === 'main' || session.startsWith('job:') || isPrivate(session)) {
      const remote =
        discover ||
        state.expanded.some((n) => n.startsWith('mcp_')) ||
        state.pending.some((c) => c.name.startsWith('mcp_'));
      const host = remote ? await this.host.tools(signal) : this.host.shellTools();
      tools.push(...host.map(hostTool));
    }
    return tools.length
      ? [{ ...searchTool, readOnly: !this.host.list().some((c) => c.enabled) }, ...tools]
      : [];
  }
  private async search(state: Checkpoint, call: AgentCall, signal: AbortSignal): Promise<Receipt> {
    const all = (await this.catalog(state, signal, true)).filter((t) => t.name !== searchTool.name);
    const keywords = String(call.input.query ?? '')
      .toLowerCase()
      .split(/[\s,，]+/)
      .filter(Boolean);
    const matches = all.filter(
      (t) =>
        !keywords.length ||
        keywords.some((k) => (t.name + ' ' + t.description).toLowerCase().includes(k)),
    );
    const names = matches.map((t) => t.name);
    state.expanded = [...new Set([...names, ...state.expanded])].slice(0, 8);
    return {
      ok: true,
      summary: '已查找工具。',
      data: {
        available: all.map((t) => t.name).slice(0, 100),
        matched: matches.slice(0, 8).map((t) => [t.name, t.description.slice(0, 90)]),
      },
    };
  }
  private async dispatch(
    state: Checkpoint,
    call: AgentCall,
    tool: Tool,
    signal: AbortSignal,
  ): Promise<Receipt> {
    const run = state.run;
    const db = this.ledger;
    const local = () =>
      call.name === jobTool.name
        ? this.jobs.create(run.id, call.input)
        : this.builtins.execute(run.sessionId.startsWith('job:') ? 'main' : run.sessionId, call);
    if (tool.atomic) {
      try {
        return this.options.ctx.stores.memory.transaction(() => {
          const claim = db.claim(state, call);
          if (claim.receipt) return claim.receipt;
          const receipt = local();
          db.record(state, claim.operation, receipt);
          return receipt;
        });
      } catch (e) {
        return { ok: false, summary: reason(e) };
      }
    }
    if (tool.name === searchTool.name) return this.search(state, call, signal);
    const claim = db.claim(state, call);
    if (claim.receipt) return claim.receipt;
    let result: Receipt;
    // A later request may inspect a live process only within its original conversation.
    let owner = run.id;
    if (
      ['shell_output', 'shell_process'].includes(call.name) &&
      typeof call.input.id === 'string'
    ) {
      const candidate = this.host.shell.jobs.get(call.input.id)?.owner;
      if (
        candidate &&
        this.ledger
          .db(run.sessionId)
          .prepare('select 1 from agent_runs where id=? and session_id=?')
          .get(candidate, run.sessionId)
      )
        owner = candidate;
    }
    try {
      result = tool.host
        ? await this.host.execute(call.name, call.input, {
            runId: owner,
            private: isPrivate(run.sessionId),
            signal:
              call.name === 'shell_exec' && call.input.background === true
                ? this.live.get(run.id)!.controller.signal
                : signal,
            onProgress: (text) => {
              if (!signal.aborted && this.live.has(run.id))
                db.event(run, 'progress', text, call.name);
            },
          })
        : local();
    } catch (e) {
      result = { ok: false, summary: reason(e), uncertain: !tool.readOnly };
    }
    db.record(state, claim.operation, result);
    return result;
  }
  private async processCall(state: Checkpoint, signal: AbortSignal) {
    const call = state.pending[0],
      run = state.run;
    const tool = (await this.catalog(state, signal)).find((t) => t.name === call.name);
    signal.throwIfAborted();
    const allowed = tool && state.offered[call.name] === digest(tool);
    if (allowed && !tool.readOnly && this.mode === 'ask' && state.approved !== digest(call)) {
      run.status = 'waiting';
      run.message = '确认执行 ' + call.name + ' ' + JSON.stringify(call.input);
      this.ledger.event(run, 'waiting', run.message, call.name);
      this.ledger.save(state);
      return;
    }
    this.ledger.event(run, 'tool_start', '正在执行 ' + call.name, call.name);
    const inputKey = digest([call.name, call.input]);
    const repeated = state.turn.some(
      (m) =>
        m.role === 'tool' &&
        m.name === call.name &&
        state.turn.some(
          (a) =>
            a.role === 'assistant' &&
            a.calls?.some((c) => c.id === m.id && digest([c.name, c.input]) === inputKey),
        ),
    );
    let receipt: Receipt;
    if (!allowed || this.mode === 'disabled')
      receipt = { ok: false, summary: '工具已停用或签名已改变，未执行。' };
    else if (state.count >= 12) receipt = { ok: false, summary: '调用次数已用完，未执行。' };
    else if (repeated && !tool.readOnly && !['shell_process', 'tool_search'].includes(call.name))
      receipt = { ok: false, summary: '相同操作已经请求过，未重复写入。' };
    else receipt = await this.dispatch(state, call, tool, signal);
    const outcome = digest([inputKey, receipt]);
    const stuck = outcome === state.last;
    state.last = outcome;
    state.approved = undefined;
    state.pending.shift();
    state.count++;
    state.turn.push({ role: 'tool', id: call.id, name: call.name, text: JSON.stringify(receipt) });
    if (!receipt.ok) state.failed = true;
    if (!tool?.readOnly || !receipt.ok) state.receipts.push(receipt.summary);
    this.ledger.event(run, 'tool_end', receipt.summary, call.name);
    if (receipt.uncertain) {
      this.finish(state, 'unknown', finishText(state, '操作结果待核实，已停止后续步骤。'));
      return;
    }
    if (stuck) {
      this.finish(state, 'partial', finishText(state, '连续两次没有进展，已停止。'));
      return;
    }
    this.ledger.save(state);
  }
  private async drive(state: Checkpoint, external: AbortSignal) {
    const { run, input } = state;
    const { ctx } = this.options;
    const started = Date.now(),
      spent = state.spent;
    external.throwIfAborted();
    const signal = AbortSignal.any([external, AbortSignal.timeout(Math.max(1, maxTime - spent))]);
    const history = this.ledger.contextHistory(run.sessionId).filter((m) => m.id !== run.requestId);
    if (!state.step && !state.turn.length) {
      const time = localTimeReply(input.text);
      if (time) return this.finish(state, 'completed', time);
      if (
        run.sessionId === 'main' &&
        !input.replaceFrom &&
        this.mode === 'trust' &&
        simpleSchedulingIntent(input.text)
      ) {
        const claim = this.ledger.claim(state, {
          id: run.id,
          name: 'local_reminder',
          input: { text: input.text },
        });
        if (claim.receipt?.summary) return this.finish(state, 'completed', claim.receipt.summary);
        if (!claim.receipt) {
          let reminder;
          try {
            reminder = handleSchedulingMessage(input.text, ctx.scheduledStore);
          } catch {
            const summary = '未确认定时提醒是否保存，请查看提醒列表。';
            this.ledger.record(state, claim.operation, { ok: false, summary, uncertain: true });
            return this.finish(state, 'unknown', summary);
          }
          this.ledger.record(state, claim.operation, { ok: true, summary: reminder?.reply ?? '' });
          if (reminder) return this.finish(state, 'completed', reminder.reply);
        }
      }
      if (input.text === '天气' && run.sessionId === 'main') {
        const prefs = ctx.loadPreferences();
        const weather =
          prefs.weatherEnabled && prefs.city ? await ctx.ensureWeather(prefs.city) : null;
        signal.throwIfAborted();
        return this.finish(
          state,
          'completed',
          weather ? weatherPrompt(weather).join('\n') : '暂时没有天气信息，请检查城市设置和网络。',
        );
      }
    }
    const settings = ctx.loadSettings(),
      key = ctx.resolveApiKey().key;
    if (!key || settings.demoMode) {
      if (run.sessionId.startsWith('job:')) throw new Error('没有可用模型，后台委托未执行。');
      if (state.pending.length || state.step) throw new Error('恢复任务需要先启用模型。');
      return this.finish(state, 'completed', demoReply(input.text));
    }
    const prior: AgentMessage[] =
      gapSince(new Date(), lastChatAt(history)).resetHistory && run.sessionId === 'main'
        ? []
        : history.map((m) => ({ role: m.role, text: m.content }));
    const system = await agentPrompt(ctx, state, history);
    while (run.status === 'running') {
      state.spent = spent + Date.now() - started;
      external.throwIfAborted();
      if (signal.aborted) {
        run.status = 'paused';
        run.message = '本轮已到时间上限。';
        this.ledger.save(state);
        return;
      }
      if (state.pending.length) {
        await this.processCall(state, signal);
        continue;
      }
      if (state.step >= 6 || state.count >= 12)
        return this.finish(state, 'partial', finishText(state, '已达到本次任务的步骤上限。'));
      if (ctx.budgetBlocked()) throw ctx.budgetError();
      const tools = selectTools(state, await this.catalog(state, signal), system);
      state.offered = Object.fromEntries(tools.map((t) => [t.name, digest(t)]));
      run.text = '';
      const result = await (this.options.step ?? agentModelStep)({
        apiKey: key,
        system,
        tools,
        signal,
        remainingCny: this.options.remainingCny,
        recordUsage: ctx.recordUsage,
        messages: [...prior, { role: 'user', text: input.text }, ...state.turn],
        summary: this.ledger.summary(run.sessionId),
        onChunk: (chunk) => {
          run.text += chunk;
        },
      });
      signal.throwIfAborted();
      this.ledger.summarize(run.sessionId, result.summary);
      state.step++;
      if (!result.calls.length) {
        const text = stripToolCallMarkup(result.text).trim();
        if (!text && !state.receipts.length)
          return this.finish(state, 'failed', '模型没有返回可用的正文或原生工具调用。');
        return this.finish(
          state,
          state.failed ? 'partial' : 'completed',
          state.failed ? finishText(state, text) : text || finishText(state, '未收到可用的回复。'),
        );
      }
      run.text = '';
      state.turn.push({ role: 'assistant', text: result.text, calls: result.calls });
      state.pending = [...result.calls];
      this.ledger.save(state);
    }
  }
}
