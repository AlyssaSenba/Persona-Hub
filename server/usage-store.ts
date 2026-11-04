import { randomUUID } from 'node:crypto';
import type { UsageSnapshot, UsageTotals } from '../src/shared/types.ts';
import type { MemoryStore } from './memory.ts';
import { costOf, emptyTotals, type TokenUsage } from './usage.ts';

function startOfToday(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function startOfMonth(): Date {
  const date = new Date();
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  return date;
}

export class UsageStore {
  private readonly memory: MemoryStore;

  constructor(memory: MemoryStore) {
    this.memory = memory;
    this.memory.connection.exec(`
      create table if not exists usage_log(
        id text primary key,
        kind text not null,
        model text not null,
        input_tokens integer not null default 0,
        output_tokens integer not null default 0,
        cache_hit_tokens integer not null default 0,
        cache_miss_tokens integer not null default 0,
        cost_cny real not null default 0,
        estimated integer not null default 0,
        created_at text not null
      );
      create index if not exists usage_log_created on usage_log(created_at);
      create table if not exists budget_warn_log(
        day text primary key,
        warned_at text not null
      );
    `);
  }

  /** 这一天是否已经发过 80% 预算提醒；跨重启保留，保证“每天只一次”。 */
  hasBudgetWarning(day: string): boolean {
    const row = this.memory.connection
      .prepare('select 1 as hit from budget_warn_log where day = ?')
      .get(day);
    return Boolean(row);
  }

  markBudgetWarning(day: string, at = new Date()): void {
    this.memory.connection
      .prepare('insert or ignore into budget_warn_log(day, warned_at) values (?, ?)')
      .run(day, at.toISOString());
  }

  record(input: {
    kind: string;
    model: string;
    usage: TokenUsage;
    estimated: boolean;
    at?: Date;
  }): void {
    const at = input.at ?? new Date();
    this.memory.connection
      .prepare(
        `insert into usage_log(
          id, kind, model, input_tokens, output_tokens, cache_hit_tokens,
          cache_miss_tokens, cost_cny, estimated, created_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        input.kind,
        input.model,
        input.usage.inputTokens,
        input.usage.outputTokens,
        input.usage.cacheHitTokens,
        input.usage.cacheMissTokens,
        costOf(input.usage, at),
        input.estimated ? 1 : 0,
        at.toISOString(),
      );
  }

  totals(since: Date): UsageTotals {
    const row = this.memory.connection
      .prepare(
        `select
          count(*) as calls,
          coalesce(sum(estimated), 0) as estimated_calls,
          coalesce(sum(input_tokens), 0) as input_tokens,
          coalesce(sum(output_tokens), 0) as output_tokens,
          coalesce(sum(cache_hit_tokens), 0) as cache_hit_tokens,
          coalesce(sum(cache_miss_tokens), 0) as cache_miss_tokens,
          coalesce(sum(cost_cny), 0) as cost_cny
         from usage_log where created_at >= ?`,
      )
      .get(since.toISOString()) as Record<string, unknown> | undefined;
    if (!row) return emptyTotals();
    const number = (value: unknown): number => {
      const result = Number(value);
      return Number.isFinite(result) ? result : 0;
    };
    return {
      calls: number(row.calls),
      estimatedCalls: number(row.estimated_calls),
      inputTokens: number(row.input_tokens),
      outputTokens: number(row.output_tokens),
      cacheHitTokens: number(row.cache_hit_tokens),
      cacheMissTokens: number(row.cache_miss_tokens),
      costCny: Math.round(number(row.cost_cny) * 1_000_000) / 1_000_000,
    };
  }

  todayCostCny(): number {
    return this.totals(startOfToday()).costCny;
  }

  snapshot(budgetCny: number): UsageSnapshot {
    const today = this.totals(startOfToday());
    return {
      today,
      month: this.totals(startOfMonth()),
      budgetCny,
      remainingCny: budgetCny > 0 ? Math.max(0, budgetCny - today.costCny) : 0,
      serverNow: new Date().toISOString(),
    };
  }
}
