import type { CalendarEditScope } from '@shared/types';

interface Props {
  title: string;
  description: string;
  busy: boolean;
  onChoose: (scope: CalendarEditScope) => void;
  onCancel: () => void;
}

const OPTIONS: Array<{ scope: CalendarEditScope; label: string; hint: string }> = [
  { scope: 'occurrence', label: '仅此次', hint: '只改这一次，其他重复不变' },
  { scope: 'following', label: '此后所有', hint: '从这次开始的后半段' },
  { scope: 'all', label: '全部', hint: '整条重复系列一起改' },
];

/** 重复日程改/删/拖拽时选择作用范围；只在用户明确选择后执行。 */
export function CalendarScopeDialog({ title, description, busy, onChoose, onCancel }: Props) {
  return (
    <div className="modal-backdrop">
      <div className="modal scope-modal" role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <div>
            <h2>{title}</h2>
            <p>{description}</p>
          </div>
          <button type="button" className="icon-button" onClick={onCancel} aria-label="关闭">
            ×
          </button>
        </header>
        <div className="scope-options">
          {OPTIONS.map((option) => (
            <button
              key={option.scope}
              type="button"
              className="scope-option"
              onClick={() => onChoose(option.scope)}
              disabled={busy}
            >
              <b>{option.label}</b>
              <small>{option.hint}</small>
            </button>
          ))}
        </div>
        <footer className="modal-foot">
          <span className="hint">{busy ? '处理中…' : '选一个范围；取消不会改动。'}</span>
          <button type="button" className="ghost" onClick={onCancel} disabled={busy}>
            取消
          </button>
        </footer>
      </div>
    </div>
  );
}
