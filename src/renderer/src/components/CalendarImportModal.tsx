import { useMemo, useRef, useState } from 'react';
import type { CalendarCategory, CalendarEventInput } from '@shared/types';

interface Props {
  categories: CalendarCategory[];
  onImport: (events: CalendarEventInput[]) => Promise<void>;
  onClose: () => void;
}

interface ImportRow {
  key: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  category: string;
  notes: string;
  include: boolean;
}

const HEADER_ALIASES: Record<string, string[]> = {
  title: ['title', '标题', '名称', '日程'],
  start: ['start', '开始', '开始时间', '开始日期'],
  end: ['end', '结束', '结束时间', '结束日期'],
  allDay: ['allday', 'all_day', '全天', '是否全天'],
  category: ['category', '分类'],
  notes: ['notes', '备注'],
};

const SAMPLE = `标题,开始,结束,全天,分类,备注
牙医复诊,2026-11-10 15:00,2026-11-10 16:00,否,健康,带上医保卡
朋友生日,2026-11-12,2026-11-13,是,纪念日,`;

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim()));
}

function truthy(value: string): boolean {
  return /^(1|true|yes|y|是|全天)$/i.test(value.trim());
}

function normalizeStart(value: string): { allDay: boolean; startAt: string } | null {
  const text = value.trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return { allDay: true, startAt: text };
  const date = new Date(text.replace(' ', 'T'));
  if (!Number.isFinite(date.getTime())) return null;
  return { allDay: false, startAt: date.toISOString() };
}

function normalizeEnd(value: string, allDay: boolean, startAt: string): string {
  const text = value.trim();
  if (allDay) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
    if (text) {
      const date = new Date(text.replace(' ', 'T'));
      if (Number.isFinite(date.getTime())) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      }
    }
    const date = new Date(`${startAt.slice(0, 10)}T12:00:00`);
    date.setDate(date.getDate() + 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const localDate = new Date(`${text}T00:00:00`);
    if (Number.isFinite(localDate.getTime())) return localDate.toISOString();
  }
  const date = new Date(text.replace(' ', 'T'));
  if (Number.isFinite(date.getTime())) return date.toISOString();
  return new Date(Date.parse(startAt) + 3600000).toISOString();
}

function errorFor(row: ImportRow): string {
  if (!row.title.trim()) return '缺少标题';
  if (!normalizeStart(row.start)) return '开始时间无法识别';
  return '';
}

/** CSV 导入：先解析成可编辑预览，用户确认后才逐条创建。 */
export function CalendarImportModal({ categories, onImport, onClose }: Props) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  function parse(): void {
    setError('');
    const table = parseCsv(text);
    if (!table.length) {
      setError('没有读到内容；可以先选一个 CSV 文件，或粘贴表格。');
      return;
    }
    const first = table[0].map((cell) => cell.trim().toLowerCase());
    const indexes: Record<string, number> = {};
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      const index = first.findIndex((cell) => aliases.includes(cell));
      if (index >= 0) indexes[field] = index;
    }
    const hasHeader = Object.keys(indexes).length > 0;
    const body = hasHeader ? table.slice(1) : table;
    if (!body.length) {
      setError('只有表头，没有数据行。');
      return;
    }
    const parsed = body.slice(0, 200).map((cells, index) => {
      const get = (field: string, fallback: number): string => {
        const at = indexes[field] ?? fallback;
        return cells[at]?.trim() ?? '';
      };
      const categoryText = get('category', 4);
      const category =
        categories.find(
          (item) => item.id === categoryText || item.label === categoryText,
        )?.id ?? categories[0]?.id ?? 'personal';
      return {
        key: `${index}-${cells.join('|').slice(0, 20)}`,
        title: get('title', 0),
        start: get('start', 1),
        end: get('end', 2),
        allDay: hasHeader ? truthy(get('allDay', 3)) : truthy(cells[3] ?? ''),
        category,
        notes: get('notes', 5),
        include: true,
      };
    });
    setRows(parsed);
  }

  const validRows = useMemo(
    () => (rows ?? []).filter((row) => row.include && !errorFor(row)),
    [rows],
  );

  async function confirm(): Promise<void> {
    if (!validRows.length) {
      setError('没有可导入的行；检查标题和开始时间。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const events: CalendarEventInput[] = validRows.map((row) => {
        const start = normalizeStart(row.start);
        if (!start) throw new Error('开始时间无法识别');
        const allDay = row.allDay || start.allDay;
        return {
          title: row.title.trim().slice(0, 120),
          notes: row.notes.trim().slice(0, 2000),
          startAt: allDay ? start.startAt.slice(0, 10) : start.startAt,
          endAt: normalizeEnd(row.end, allDay, start.startAt),
          allDay,
          category: row.category,
          remindStart: true,
          remindBefore: 10,
        };
      });
      await onImport(events);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <div
        className="modal calendar-import-modal"
        role="dialog"
        aria-modal="true"
        aria-label="导入 CSV"
      >
        <header className="modal-head">
          <div>
            <h2>导入 CSV</h2>
            <p>先预览、改错，再导入；最多 200 行。全天事件用日期，定时事件用“日期 时间”。</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </header>

        <div className="calendar-import-body">
          <div className="calendar-import-source">
            {rows ? (
              <div className="calendar-import-actions">
                <span className="muted">已解析 {rows.length} 行</span>
                <button type="button" className="ghost small" onClick={() => setRows(null)}>
                  重新编辑 CSV
                </button>
              </div>
            ) : (
              <>
                <label className="field">
                  <span>CSV 文件</span>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      file.text().then((value) => {
                        setText(value);
                        setRows(null);
                      });
                    }}
                  />
                </label>
                <label className="field">
                  <span>或直接粘贴</span>
                  <textarea
                    rows={5}
                    value={text}
                    onChange={(event) => {
                      setText(event.target.value);
                      setRows(null);
                    }}
                    placeholder={SAMPLE}
                  />
                </label>
                <div className="calendar-import-actions">
                  <button type="button" className="ghost small" onClick={() => setText(SAMPLE)}>
                    填入示例
                  </button>
                  <button type="button" className="primary small" onClick={parse}>
                    解析预览
                  </button>
                </div>
                <p className="hint">
                  表头可用：标题/开始/结束/全天/分类/备注（也支持 title/start/end/allDay/category/notes）；没有表头时按这个顺序读。
                </p>
              </>
            )}
          </div>

          {rows ? (
            <div className="calendar-import-preview">
              <div className="calendar-import-preview-head">
                <strong>{rows.length} 行</strong>
                <span className="muted">勾选要导入的行；红色是错误行，改好后再导入。</span>
              </div>
              <div className="calendar-import-table">
                <div className="calendar-import-row is-head">
                  <span />
                  <span>标题</span>
                  <span>开始</span>
                  <span>结束</span>
                  <span>全天</span>
                  <span>分类</span>
                </div>
                {rows.map((row, index) => {
                  const errorText = errorFor(row);
                  return (
                    <div
                      className={`calendar-import-row ${errorText ? 'has-error' : ''}`}
                      key={row.key}
                    >
                      <input
                        type="checkbox"
                        checked={row.include}
                        onChange={(event) =>
                          setRows((current) =>
                            current?.map((item, at) =>
                              at === index ? { ...item, include: event.target.checked } : item,
                            ) ?? current,
                          )
                        }
                      />
                      <input
                        value={row.title}
                        onChange={(event) =>
                          setRows((current) =>
                            current?.map((item, at) =>
                              at === index ? { ...item, title: event.target.value } : item,
                            ) ?? current,
                          )
                        }
                        title={errorText || row.title}
                      />
                      <input
                        value={row.start}
                        onChange={(event) =>
                          setRows((current) =>
                            current?.map((item, at) =>
                              at === index ? { ...item, start: event.target.value } : item,
                            ) ?? current,
                          )
                        }
                        title={errorText || row.start}
                      />
                      <input
                        value={row.end}
                        onChange={(event) =>
                          setRows((current) =>
                            current?.map((item, at) =>
                              at === index ? { ...item, end: event.target.value } : item,
                            ) ?? current,
                          )
                        }
                      />
                      <input
                        type="checkbox"
                        checked={row.allDay}
                        onChange={(event) =>
                          setRows((current) =>
                            current?.map((item, at) =>
                              at === index ? { ...item, allDay: event.target.checked } : item,
                            ) ?? current,
                          )
                        }
                      />
                      <select
                        value={row.category}
                        onChange={(event) =>
                          setRows((current) =>
                            current?.map((item, at) =>
                              at === index ? { ...item, category: event.target.value } : item,
                            ) ?? current,
                          )
                        }
                      >
                        {categories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
              {rows.some((row) => errorFor(row)) ? (
                <p className="calendar-import-error">
                  有错误行：{rows.filter((row) => errorFor(row)).map((row) => errorFor(row)).join('；')}
                </p>
              ) : null}
            </div>
          ) : null}

          {error ? <p className="calendar-import-error">{error}</p> : null}
        </div>

        <footer className="modal-foot">
          <span className="hint">
            {rows ? `将导入 ${validRows.length} 条` : '先解析预览，再导入。'}
          </span>
          <div className="modal-foot-right">
            <button type="button" className="ghost" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => void confirm()}
              disabled={busy || !validRows.length}
            >
              {busy ? '导入中…' : '导入'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
