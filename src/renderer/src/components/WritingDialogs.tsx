import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { WritingProject } from '@shared/types';

/**
 * 写作模块的正式对话框：替代 `window.prompt` / `window.confirm`。
 * 只负责收集输入并回调，真正的写库仍由调用方的异步 action 完成
 * （别把创建/改名改成就地同步写库，否则自动保存会和它抢同一份 detail）。
 */

interface DialogFrameProps {
  title: string;
  description?: string;
  children: ReactNode;
  footer: ReactNode;
  onCancel: () => void;
}

function DialogFrame({ title, description, children, footer, onCancel }: DialogFrameProps) {
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  // 上层（专注模式/搜索面板）也监听 Esc；对话框打开时先吃掉这个键，
  // 避免一次 Esc 把两层都关掉。
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      cancelRef.current();
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) cancelRef.current();
      }}
    >
      <div className="modal writing-dialog">
        <header className="modal-head">
          <div>
            <h2>{title}</h2>
            {description ? <p>{description}</p> : null}
          </div>
          <button type="button" className="icon-button" onClick={onCancel} aria-label="关闭">
            ×
          </button>
        </header>
        <div className="modal-body">{children}</div>
        <footer className="modal-foot">{footer}</footer>
      </div>
    </div>
  );
}

interface TextDialogProps {
  title: string;
  label: string;
  description?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  numeric?: boolean;
  maxLength?: number;
  /** 默认必须填；false 时允许空串（调用方自己决定兜底值）。 */
  allowEmpty?: boolean;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

/** 单字段输入：新建卷/章/场、改名、每日目标。Enter 确认、Esc 取消。 */
export function WritingTextDialog({
  title,
  label,
  description,
  defaultValue = '',
  placeholder,
  confirmLabel = '确定',
  numeric = false,
  maxLength = 120,
  allowEmpty = false,
  onConfirm,
  onCancel,
}: TextDialogProps) {
  const [value, setValue] = useState(defaultValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, []);

  const trimmed = value.trim();
  const blocked = !allowEmpty && !trimmed;

  function submit(): void {
    if (blocked) return;
    onConfirm(trimmed);
  }

  return (
    <DialogFrame
      title={title}
      description={description}
      onCancel={onCancel}
      footer={
        <>
          <span className="hint">Enter 确认 · Esc 取消</span>
          <div className="modal-foot-right">
            <button type="button" className="ghost" onClick={onCancel}>
              取消
            </button>
            <button type="button" className="primary" onClick={submit} disabled={blocked}>
              {confirmLabel}
            </button>
          </div>
        </>
      }
    >
      <label className="writing-dialog-field">
        {label}
        <input
          ref={inputRef}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            // 中文输入法候选框的 Enter 不算确认。
            if (event.nativeEvent.isComposing) return;
            event.preventDefault();
            submit();
          }}
          placeholder={placeholder}
          inputMode={numeric ? 'numeric' : undefined}
          maxLength={maxLength}
        />
      </label>
    </DialogFrame>
  );
}

export interface WritingProjectSettingsValues {
  title: string;
  targetWords: number;
  dailyGoal: number;
  summary: string;
}

interface ProjectSettingsDialogProps {
  project: WritingProject;
  onConfirm: (values: WritingProjectSettingsValues) => void;
  onCancel: () => void;
}

function countOf(raw: string): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.round(parsed));
}

/** 作品设置：作品名、目标字数、每日目标、作品简介，一次提交。 */
export function WritingProjectSettingsDialog({
  project,
  onConfirm,
  onCancel,
}: ProjectSettingsDialogProps) {
  const [title, setTitle] = useState(project.title);
  const [targetWords, setTargetWords] = useState(String(project.targetWords || 0));
  const [dailyGoal, setDailyGoal] = useState(String(project.dailyGoal || 0));
  const [summary, setSummary] = useState(project.summary ?? '');
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const input = titleRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, []);

  const trimmedTitle = title.trim();
  const blocked = !trimmedTitle;

  function submit(): void {
    if (blocked) return;
    onConfirm({
      title: trimmedTitle,
      targetWords: countOf(targetWords),
      dailyGoal: countOf(dailyGoal),
      summary: summary.trim(),
    });
  }

  return (
    <DialogFrame
      title="作品设置"
      description="只改当前这一本；作品名、目标、简介都按 project_id 保存。"
      onCancel={onCancel}
      footer={
        <>
          <span className="hint">{blocked ? '作品名不能是空的。' : '目标填 0 = 不设上限。'}</span>
          <div className="modal-foot-right">
            <button type="button" className="ghost" onClick={onCancel}>
              取消
            </button>
            <button type="button" className="primary" onClick={submit} disabled={blocked}>
              保存
            </button>
          </div>
        </>
      }
    >
      <label className="writing-dialog-field">
        作品名
        <input
          ref={titleRef}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            if (event.nativeEvent.isComposing) return;
            event.preventDefault();
            submit();
          }}
          maxLength={120}
        />
      </label>
      <div className="writing-dialog-row">
        <label className="writing-dialog-field">
          目标字数
          <input
            value={targetWords}
            onChange={(event) => setTargetWords(event.target.value)}
            inputMode="numeric"
            placeholder="80000"
          />
        </label>
        <label className="writing-dialog-field">
          每日目标字数
          <input
            value={dailyGoal}
            onChange={(event) => setDailyGoal(event.target.value)}
            inputMode="numeric"
            placeholder="0"
          />
        </label>
      </div>
      <label className="writing-dialog-field">
        作品简介
        <textarea
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          rows={4}
          maxLength={4000}
          placeholder="一段话：这本写什么、想写多长（只显示在作品页，不进正文）"
        />
      </label>
    </DialogFrame>
  );
}

interface ConfirmDialogProps {
  title: string;
  description?: string;
  detail?: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** 危险操作确认：Esc/遮罩/取消都能退；默认不响应 Enter，避免手快删掉。 */
export function WritingConfirmDialog({
  title,
  description,
  detail,
  confirmLabel = '确认',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <DialogFrame
      title={title}
      description={description}
      onCancel={onCancel}
      footer={
        <>
          <span className="hint">Esc 取消 · 点遮罩也能关</span>
          <div className="modal-foot-right">
            <button type="button" className="ghost" onClick={onCancel} disabled={busy}>
              取消
            </button>
            <button
              type="button"
              className={danger ? 'danger' : 'primary'}
              onClick={onConfirm}
              disabled={busy}
            >
              {busy ? '处理中…' : confirmLabel}
            </button>
          </div>
        </>
      }
    >
      <p className="writing-confirm-text">{detail ?? '操作完成后不能撤销。'}</p>
    </DialogFrame>
  );
}

export interface WritingConfirmRequest {
  title: string;
  description?: string;
  detail?: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
}

/**
 * 各写作面板共用的确认框状态：`confirm({...})` 打开，把 `dialog` 渲染到组件末尾。
 * 确认后回调立即执行、对话框关闭；失败仍由调用方自己的错误条提示。
 */
export function useWritingConfirm() {
  const [request, setRequest] = useState<WritingConfirmRequest | null>(null);
  const dialog = request ? (
    <WritingConfirmDialog
      title={request.title}
      description={request.description}
      detail={request.detail}
      confirmLabel={request.confirmLabel}
      danger={request.danger}
      onConfirm={() => {
        const run = request.onConfirm;
        setRequest(null);
        run();
      }}
      onCancel={() => setRequest(null)}
    />
  ) : null;
  return { confirm: setRequest, dialog };
}
