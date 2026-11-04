import { useCallback, useEffect, useState } from 'react';
import type { UsageSnapshot } from '@shared/types';

function money(value: number): string {
  return `¥${value >= 0.01 ? value.toFixed(2) : value.toFixed(4)}`;
}

function tokenText(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}

export function UsageSettings() {
  const [usage, setUsage] = useState<UsageSnapshot | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      setUsage(await window.lab.getUsage());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="usage-panel">
      <div className="usage-head">
        <strong>用量与预算</strong>
        <button type="button" className="ghost small" onClick={() => void load()} disabled={busy}>
          {busy ? '刷新中…' : '刷新'}
        </button>
      </div>
      {error ? <p className="inline-error">{error}</p> : null}
      {usage ? (
        <>
          <p>
            今日 {money(usage.today.costCny)}
            {usage.budgetCny > 0
              ? ` / 预算 ${money(usage.budgetCny)}（剩余 ${money(usage.remainingCny)}）`
              : '（未设预算上限）'}
          </p>
          <p className="hint">
            今日调用 {usage.today.calls} 次 · 输入 {tokenText(usage.today.inputTokens)} tokens
            （缓存命中 {tokenText(usage.today.cacheHitTokens)}）· 输出{' '}
            {tokenText(usage.today.outputTokens)} tokens
            {usage.today.estimatedCalls > 0
              ? `；其中 ${usage.today.estimatedCalls} 次按文本估算`
              : ''}
          </p>
          <p className="hint">
            本月 {money(usage.month.costCny)} · 调用 {usage.month.calls} 次 · 输入{' '}
            {tokenText(usage.month.inputTokens)} / 输出 {tokenText(usage.month.outputTokens)} tokens
          </p>
          <p className="hint">
            按 DeepSeek Flash 官方峰谷价估算（缓存命中 0.02/0.04、未命中 1/2、输出 4/8 元每百万
            tokens）；法定节假日没有单独扣除，可能差一档。
          </p>
        </>
      ) : (
        <p className="hint">还没有用量记录。</p>
      )}
    </div>
  );
}
