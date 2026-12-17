import { useEffect, useState } from 'react';
import type { ActionRecord } from '@shared/types';

interface Props {
  actions: ActionRecord[];
  busyId: string | null;
  onConfirm: (id: string) => void;
  onCancel: (id: string) => void;
  onDismiss: (id: string) => void;
}

const KIND_LABEL: Record<ActionRecord['kind'], string> = {
  create_task: '创建任务',
  complete_task: '完成任务',
  reschedule_task: '任务改期',
  delete_task: '删除任务',
  create_calendar_event: '创建日程',
  update_calendar_event: '修改日程',
  delete_calendar_event: '删除日程',
  save_memory: '记住这件事',
  update_cycle: '经期记录',
  create_goal: '长期目标',
  unknown: '未识别的操作',
};

/** 确认按钮按动作类型给出更具体的话，避免“确认”看不出会做什么。 */
const CONFIRM_LABEL: Record<ActionRecord['kind'], string> = {
  create_task: '确认创建',
  complete_task: '确认完成',
  reschedule_task: '确认改期',
  delete_task: '删除',
  create_calendar_event: '确认创建',
  update_calendar_event: '确认修改',
  delete_calendar_event: '删除',
  save_memory: '确认记住',
  update_cycle: '确认记录',
  create_goal: '确认目标',
  unknown: '确认',
};

/** 删除不可撤销：这些 kind 必须点两次（第一次只进入“再确认一次”）。 */
const DESTRUCTIVE: ActionRecord['kind'][] = ['delete_task', 'delete_calendar_event'];

const STATUS_LABEL: Record<ActionRecord['status'], string> = {
  proposed: '待确认',
  executing: '正在执行',
  interrupted: '执行中断',
  confirmed: '已执行',
  cancelled: '已取消',
  failed: '没有执行',
};

function timeLabel(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * 聊天上方的行动卡：AI 只能用工具“提议”，用户点确认后才执行。
 * 最近行动是账本的可见部分，证明 AI 做过什么。
 */
export function ActionPanel({ actions, busyId, onConfirm, onCancel, onDismiss }: Props) {
  // 删除类动作的“第二次确认”；只记 id，账本刷新后失效的 id 会被清掉。
  const [confirmId, setConfirmId] = useState<string | null>(null);
  useEffect(() => {
    if (confirmId && !actions.some((action) => action.id === confirmId && action.status === 'proposed')) {
      setConfirmId(null);
    }
  }, [actions, confirmId]);

  const pending = actions.filter((action) => action.status === 'proposed');
  const recent = actions.filter((action) => action.status !== 'proposed').slice(0, 3);
  if (!pending.length && !recent.length) return null;

  return (
    <div className="action-panel">
      {pending.length ? (
        <div className="action-pending">
          <div className="action-panel-title">等你确认</div>
          {pending.map((action) => {
            const busy = busyId === action.id;
            const destructive = DESTRUCTIVE.includes(action.kind);
            const armed = destructive && confirmId === action.id;
            return (
              <div className={`action-card ${action.status}`} key={action.id}>
                <div className="action-card-head">
                  <span className="action-kind">{KIND_LABEL[action.kind]}</span>
                  <span className="muted">{timeLabel(action.createdAt)}</span>
                  <button
                    type="button"
                    className="ghost small action-dismiss"
                    aria-label="隐藏这张卡"
                    title="隐藏这张卡（不会执行）"
                    onClick={() => onDismiss(action.id)}
                    disabled={busy}
                  >
                    ×
                  </button>
                </div>
                <p className="action-preview">{action.preview}</p>
                {destructive ? (
                  <p className="action-warning">
                    {armed ? '再确认一次：删除后不能恢复。' : '删除后不能恢复，会先让你再确认一次。'}
                  </p>
                ) : null}
                {action.error ? <p className="action-error">{action.error}</p> : null}
                <div className="action-buttons">
                  {armed ? (
                    <>
                      <button
                        type="button"
                        className="danger small"
                        onClick={() => onConfirm(action.id)}
                        disabled={busy}
                      >
                        {busy ? '处理中…' : '确定删除'}
                      </button>
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => setConfirmId(null)}
                        disabled={busy}
                      >
                        先不删
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={destructive ? 'danger small' : 'primary small'}
                        onClick={() => {
                          if (destructive) setConfirmId(action.id);
                          else onConfirm(action.id);
                        }}
                        disabled={busy}
                      >
                        {busy ? '处理中…' : CONFIRM_LABEL[action.kind]}
                      </button>
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => onCancel(action.id)}
                        disabled={busy}
                      >
                        取消
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {recent.length ? (
        <details className="action-recent">
          <summary>最近行动（{recent.length}）</summary>
          <ul>
            {recent.map((action) => (
              <li key={action.id} className={`action-recent-row is-${action.status}`}>
                <span className="action-recent-status">{STATUS_LABEL[action.status]}</span>
                <span className="action-recent-text">{action.preview}</span>
                <span className="muted">{timeLabel(action.updatedAt || action.createdAt)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
