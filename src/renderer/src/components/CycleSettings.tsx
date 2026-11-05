import { useCallback, useEffect, useState } from 'react';
import type { CyclePeriod, CycleSnapshot, LabSettings } from '@shared/types';

interface Props {
  form: LabSettings;
  onFormChange: (patch: Partial<LabSettings>) => void;
}

interface Draft {
  id: string;
  startDate: string;
  endDate: string;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function todayKey(): string {
  const date = new Date();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 记录实际跨度（含首尾）；结束日缺失时返回 null。 */
function recordLength(period: CyclePeriod): number | null {
  if (!period.endDate) return null;
  const start = new Date(`${period.startDate}T12:00:00`).getTime();
  const end = new Date(`${period.endDate}T12:00:00`).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.round((end - start) / 86400000) + 1;
}

function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function CycleSettings({ form, onFormChange }: Props) {
  const autoOn = form.userGender === 'female';
  const enabled = form.periodEnabled ?? autoOn;
  const reminders = form.periodReminderEnabled ?? autoOn;
  const today = todayKey();

  const [snapshot, setSnapshot] = useState<CycleSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [draftStart, setDraftStart] = useState('');
  const [draftEnd, setDraftEnd] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [editing, setEditing] = useState<Draft | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setSnapshot(await window.lab.getCycle());
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<CycleSnapshot>, message: string): Promise<boolean> {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setSnapshot(await action());
      setNotice(message);
      return true;
    } catch (reason) {
      setError(errorText(reason));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addPeriod(): Promise<void> {
    if (!draftStart) {
      setError('先选一个开始日。');
      return;
    }
    const added = await run(
      () =>
        window.lab.createCyclePeriod({
          startDate: draftStart,
          endDate: draftEnd || undefined,
          note: draftNote || undefined,
        }),
      `已补录 ${draftStart}${draftEnd ? ` – ${draftEnd}` : ''}。`,
    );
    if (added) {
      setDraftStart('');
      setDraftEnd('');
      setDraftNote('');
    }
  }

  async function addToday(): Promise<void> {
    const added = await run(
      () => window.lab.createCyclePeriod({ startDate: today }),
      '已记下今天开始；结束日可以之后补。',
    );
    if (added && !enabled) {
      onFormChange({ periodEnabled: true });
      setNotice('已记下；已在表单里打开经期，点“保存”后日历和提醒才会生效。');
    }
  }

  function startEdit(period: CyclePeriod): void {
    setError('');
    setNotice('');
    setEditing({ id: period.id, startDate: period.startDate, endDate: period.endDate });
  }

  async function saveEdit(): Promise<void> {
    if (!editing) return;
    if (!editing.startDate) {
      setError('开始日不能为空。');
      return;
    }
    const saved = await run(
      () =>
        window.lab.updateCyclePeriod({
          id: editing.id,
          startDate: editing.startDate,
          endDate: editing.endDate || null,
        }),
      '这条记录已更新。',
    );
    if (saved) setEditing(null);
  }

  async function removePeriod(period: CyclePeriod): Promise<void> {
    setEditing(null);
    await run(() => window.lab.deleteCyclePeriod(period.id), `已删除 ${period.startDate} 的记录。`);
  }

  async function clearAll(): Promise<void> {
    if (!window.confirm('删除全部经期历史记录？删除后预测会重新按设置里的周期估算。')) return;
    await run(() => window.lab.clearCyclePeriods(), '经期历史已清空。');
  }

  const periods = snapshot?.periods ?? [];
  const state = snapshot?.state;
  const predictedLine = (() => {
    if (!state) return '';
    if (!state.lastStart) return '还没有历史记录；补录一次后就能预测。';
    if (state.currentDay !== null) return `今天是经期第 ${state.currentDay} 天。`;
    if (state.nextStart && state.daysUntilNext !== null) {
      return `下次预计 ${state.nextStart}（还有 ${state.daysUntilNext} 天，可能前后差几天）。`;
    }
    return '还没有下次预测。';
  })();
  const cycleLine = !state
    ? ''
    : state.predictionSource === 'history'
      ? `周期取最近 ${state.cycleSampleCount} 次中位数 ${state.medianCycleDays} 天，经期约 ${state.medianPeriodDays} 天。`
      : `记录还不够 3 次，暂用设置的 ${state.medianCycleDays} 天周期、经期约 ${state.medianPeriodDays} 天。`;

  return (
    <div className="period-block">
      <div className="period-head">
        <h4>经期</h4>
        <span className="period-tag">可选 · 本地保存</span>
      </div>
      <label className="check-row">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => onFormChange({ periodEnabled: event.target.checked })}
        />
        <span>启用经期记录与提醒（日历显示实际/预计经期）</span>
      </label>

      <div className="field-grid">
        <label className="field">
          <span>默认周期长度（天）</span>
          <input
            type="number"
            min={21}
            max={45}
            value={form.periodCycleDays}
            onChange={(event) =>
              onFormChange({
                periodCycleDays: Math.max(21, Math.min(45, Number(event.target.value) || 28)),
              })
            }
          />
        </label>
        <label className="field">
          <span>默认经期天数（天）</span>
          <input
            type="number"
            min={1}
            max={10}
            value={form.periodLengthDays}
            onChange={(event) =>
              onFormChange({
                periodLengthDays: Math.max(1, Math.min(10, Number(event.target.value) || 5)),
              })
            }
          />
        </label>
      </div>
      <p className="hint">
        这两项只是兜底：补录 3 次以上后，预测会改用最近 3–6 次的中位数。经期历史记录即时生效，不需要点保存。
      </p>

      <div className="period-summary">
        <div>
          <b>{loading ? '正在读取历史…' : periods.length ? `已记录 ${periods.length} 次` : '还没有历史记录'}</b>
          {!loading ? <span className="muted"> · {predictedLine}</span> : null}
        </div>
        {!loading && state?.lastStart ? <div className="muted">{cycleLine}</div> : null}
      </div>

      <div className="period-add">
        <div className="period-add-row">
          <label className="field">
            <span>补录开始日</span>
            <input
              type="date"
              value={draftStart}
              max={today}
              onChange={(event) => {
                setDraftStart(event.target.value);
                if (draftEnd && draftEnd < event.target.value) setDraftEnd('');
              }}
            />
          </label>
          <label className="field">
            <span>结束日（可留空）</span>
            <input
              type="date"
              value={draftEnd}
              min={draftStart || undefined}
              max={today}
              onChange={(event) => setDraftEnd(event.target.value)}
            />
          </label>
          <label className="field">
            <span>备注（可选）</span>
            <input
              value={draftNote}
              maxLength={200}
              placeholder="例如：量多 / 提前"
              onChange={(event) => setDraftNote(event.target.value)}
            />
          </label>
        </div>
        <div className="inline-row period-actions">
          <button type="button" className="ghost small" onClick={() => void addToday()} disabled={busy}>
            今天来了
          </button>
          <button type="button" className="ghost small" onClick={() => void addPeriod()} disabled={busy}>
            补录一条
          </button>
          {periods.length ? (
            <button
              type="button"
              className="ghost small danger"
              onClick={() => void clearAll()}
              disabled={busy}
            >
              清空历史
            </button>
          ) : null}
        </div>
      </div>

      {error ? <p className="path-line file-notice is-error">{error}</p> : null}
      {notice ? <p className="path-line file-notice">{notice}</p> : null}

      {periods.length ? (
        <ul className="period-history">
          {periods.map((period) => {
            const length = recordLength(period);
            const isEditing = editing?.id === period.id;
            return (
              <li key={period.id} className="period-record">
                {isEditing ? (
                  <>
                    <div className="period-edit-row">
                      <input
                        type="date"
                        value={editing.startDate}
                        max={today}
                        onChange={(event) =>
                          setEditing({ ...editing, startDate: event.target.value })
                        }
                      />
                      <span className="muted">至</span>
                      <input
                        type="date"
                        value={editing.endDate}
                        min={editing.startDate || undefined}
                        max={today}
                        onChange={(event) => setEditing({ ...editing, endDate: event.target.value })}
                      />
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => void saveEdit()}
                        disabled={busy}
                      >
                        保存
                      </button>
                      <button type="button" className="ghost small" onClick={() => setEditing(null)}>
                        取消
                      </button>
                    </div>
                    <span className="muted period-note">
                      结束日留空表示还没记录；之后可以回来补。
                    </span>
                  </>
                ) : (
                  <>
                    <span className="period-dates">
                      {period.startDate}
                      {period.endDate ? ` – ${period.endDate}` : ' – 未记录结束日'}
                      {length ? <em>{length} 天</em> : null}
                      {period.source === 'legacy' ? <i className="period-legacy">迁移</i> : null}
                    </span>
                    <span className="period-record-actions">
                      <button type="button" className="ghost small" onClick={() => startEdit(period)}>
                        修改
                      </button>
                      <button
                        type="button"
                        className="ghost small danger"
                        onClick={() => void removePeriod(period)}
                        disabled={busy}
                      >
                        删除
                      </button>
                    </span>
                    {period.note ? <span className="muted period-note">{period.note}</span> : null}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      <label className="check-row">
        <input
          type="checkbox"
          checked={reminders}
          disabled={!enabled}
          onChange={(event) => onFormChange({ periodReminderEnabled: event.target.checked })}
        />
        <span>提醒与经期关心（预计前 2 天 + 经期每天一次）</span>
      </label>
      <p className="hint">
        预计日期按最近 3–6 次中位数推算，可能前后差几天；仅供参考，不是诊断，也不能作为避孕依据。经期记录只保存在本机，不会发给模型（聊天里只带一句摘要）。
      </p>
    </div>
  );
}
