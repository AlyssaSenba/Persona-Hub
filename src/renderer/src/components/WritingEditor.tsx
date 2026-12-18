import {setWritingSelection} from '../store/writingDock';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { EditorState, StateEffect, StateField } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import {
  Decoration,
  EditorView,
  drawSelection,
  highlightActiveLine,
  keymap,
  placeholder,
} from '@codemirror/view';
import type { WritingFontRange } from '@shared/types';
import {
  parseWritingType,
  writingTypeCssVars,
  WRITING_LINE_HEIGHTS,
  WRITING_PARA_SCALES,
  type WritingFontKey,
  type WritingTypePrefs,
} from '@shared/writingType';

export interface WritingEditorHandle {
  /** 有选区时只改选区；没有选区时返回 global，由调用方改全局字号。 */
  applyFontSize(size: number): 'selection' | 'global';
  /** 搜索命中后滚到第一处并选中；标题/梗概命中时返回 false。 */
  revealText(query: string): boolean;
}

interface Props {
  /** 换场景时用 key 重建编辑器；同一个场景内部不要重置 doc。 */
  sceneId: string;
  initialValue: string;
  fontRanges: WritingFontRange[];
  onChange: (value: string, fontRanges: WritingFontRange[]) => void;
  onSaveShortcut: () => void;
}

const FONT_SIZES = [14, 16, 18, 20, 22, 24, 28, 32];

const setFontRanges = StateEffect.define<WritingFontRange[]>();

/** 区间字号只存在 scene.fontRanges，不往 Markdown 正文里塞 HTML。 */
const fontRangesField = StateField.define<WritingFontRange[]>({
  create: () => [],
  update(value, transaction) {
    let next = value;
    for (const effect of transaction.effects) {
      if (effect.is(setFontRanges)) next = effect.value;
    }
    if (transaction.docChanged) {
      next = next
        .map((range) => ({
          ...range,
          from: transaction.changes.mapPos(range.from, 1),
          to: transaction.changes.mapPos(range.to, -1),
        }))
        .filter((range) => range.to > range.from);
    }
    return next;
  },
});

const fontDecorations = EditorView.decorations.from(fontRangesField, (ranges) =>
  Decoration.set(
    ranges.map((range) =>
      Decoration.mark({ attributes: { style: `font-size:${range.size}px` } }).range(
        range.from,
        range.to,
      ),
    ),
  ),
);

function sizeAtSelection(view: EditorView): number | null {
  const selection = view.state.selection.main;
  if (selection.empty) return null;
  const ranges = view.state.field(fontRangesField);
  const hit = ranges.find(
    (range) => range.from <= selection.from && range.to >= selection.to,
  );
  return hit?.size ?? null;
}

function mergeRange(
  ranges: WritingFontRange[],
  next: WritingFontRange,
): WritingFontRange[] {
  return [
    ...ranges.filter((range) => range.to <= next.from || range.from >= next.to),
    next,
  ].sort((a, b) => a.from - b.from);
}

const writingTheme = EditorView.theme({
  '&': {
    height: '100%',
    color: 'var(--text)',
    backgroundColor: 'transparent',
    fontSize: 'var(--writing-editor-font-size, 16px)',
  },
  '.cm-scroller': {
    fontFamily: '"Songti SC", "Noto Serif SC", Georgia, serif',
    lineHeight: '1.9',
    overflow: 'auto',
  },
  '.cm-content': {
    padding: '26px 34px 60px',
    caretColor: 'var(--accent)',
    maxWidth: 'var(--writing-editor-max-width, 860px)',
    margin: '0 auto',
  },
  '.cm-line': { padding: '0 2px' },
  '.cm-activeLine': { backgroundColor: 'transparent' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground':
    {
      backgroundColor: 'color-mix(in srgb, var(--accent) 34%, #000 66%) !important',
      color: 'var(--text)',
    },
  '.cm-placeholder': { color: 'var(--faint)' },
}, { dark: true });

export const WritingEditor = forwardRef<WritingEditorHandle, Props>(function WritingEditor(
  { sceneId, initialValue, fontRanges, onChange, onSaveShortcut },
  ref,
) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const changeRef = useRef(onChange);
  const saveRef = useRef(onSaveShortcut);
  const [baseFontSize, setBaseFontSize] = useState(() => {
    try {
      const stored = Number(window.localStorage.getItem('writing-font-size'));
      return FONT_SIZES.includes(stored) ? stored : 16;
    } catch {
      return 16;
    }
  });
  const [selectionSize, setSelectionSize] = useState<number | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [typePrefs, setTypePrefs] = useState<WritingTypePrefs>(() => {
    try {
      return parseWritingType(window.localStorage.getItem('writing-type-prefs'));
    } catch {
      return parseWritingType(null);
    }
  });
  changeRef.current = onChange;
  saveRef.current = onSaveShortcut;

  useEffect(() => {
    try {
      window.localStorage.setItem('writing-type-prefs', JSON.stringify(typePrefs));
    } catch {
      // localStorage 不可用时只影响本次会话。
    }
    const host = hostRef.current;
    if (!host) return;
    for (const [name, value] of Object.entries(writingTypeCssVars(typePrefs))) {
      host.style.setProperty(name, value);
    }
  }, [typePrefs]);

  useEffect(() => {
    try {
      window.localStorage.setItem('writing-font-size', String(baseFontSize));
    } catch {
      // localStorage 不可用时只影响本次会话。
    }
    hostRef.current?.style.setProperty('--writing-editor-font-size', `${baseFontSize}px`);
  }, [baseFontSize]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const state = EditorState.create({
      doc: initialValue,
      extensions: [
        history(),
        drawSelection(),
        highlightActiveLine(),
        EditorView.lineWrapping,
        EditorState.tabSize.of(2),
        placeholder('从这里开始写……'),
        fontRangesField.init(() => fontRanges),
        fontDecorations,
        keymap.of([
          {
            key: 'Mod-s',
            preventDefault: true,
            run: () => {
              saveRef.current();
              return true;
            },
          },
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            changeRef.current(
              update.state.doc.toString(),
              update.state.field(fontRangesField),
            );
          }
          if (update.selectionSet || update.docChanged) {
            setSelectionSize(sizeAtSelection(update.view));
            setHasSelection(!update.state.selection.main.empty);
            const {from,to}=update.state.selection.main;
            setWritingSelection(sceneId,from,to);
          }
        }),
        EditorView.contentAttributes.of({ 'aria-label': '写作正文' }),
        writingTheme,
      ],
    });
    const view = new EditorView({ state, parent: host });
    viewRef.current = view;
    host.style.setProperty('--writing-editor-font-size', `${baseFontSize}px`);
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // 只在换场景时重建；initialValue 是进入场景时的快照，后续由编辑器自己维护。
  }, [sceneId]);

  function applyFontSize(size: number): 'selection' | 'global' {
    const view = viewRef.current;
    if (!view) return 'global';
    const selection = view.state.selection.main;
    if (selection.empty) {
      setBaseFontSize(size);
      setSelectionSize(null);
      return 'global';
    }
    const next = mergeRange(view.state.field(fontRangesField), {
      from: selection.from,
      to: selection.to,
      size,
    });
    view.dispatch({ effects: setFontRanges.of(next) });
    setSelectionSize(size);
    changeRef.current(view.state.doc.toString(), next);
    return 'selection';
  }

  useImperativeHandle(ref, () => ({ applyFontSize, revealText }));

  function revealText(query: string): boolean {
    const view = viewRef.current;
    const needle = query.trim();
    if (!view || !needle) return false;
    const index = view.state.doc.toString().toLocaleLowerCase().indexOf(needle.toLocaleLowerCase());
    if (index < 0) return false;
    const from = index;
    const to = index + needle.length;
    view.dispatch({
      selection: { anchor: from, head: to },
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
    });
    view.focus();
    return true;
  }

  const sizes = FONT_SIZES.includes(selectionSize ?? baseFontSize)
    ? FONT_SIZES
    : [...FONT_SIZES, selectionSize ?? baseFontSize].sort((a, b) => a - b);

  return (
    <div className="writing-editor-stack">
      <div className="writing-font-bar">
        <span className="writing-font-hint">
          {hasSelection ? '已选中：只改这一段' : '未选中：全局 + 后续输入'}
        </span>
        <label>
          字号
          <select
            value={selectionSize ?? baseFontSize}
            onChange={(event) => {
              const size = Number(event.target.value);
              const mode = applyFontSize(size);
              if (mode === 'global') setBaseFontSize(size);
            }}
          >
            {sizes.map((size) => (
              <option key={size} value={size}>
                {size}px
              </option>
            ))}
          </select>
        </label>
        <details className="writing-type-pop">
          <summary>排版</summary>
          <div className="writing-type-panel">
            <label>
              行距
              <select
                value={typePrefs.lineHeight}
                onChange={(event) =>
                  setTypePrefs({ ...typePrefs, lineHeight: Number(event.target.value) })
                }
              >
                {WRITING_LINE_HEIGHTS.map((value) => (
                  <option key={value} value={value}>
                    {value} 倍
                  </option>
                ))}
              </select>
            </label>
            <label>
              段距
              <select
                value={typePrefs.paraScale}
                onChange={(event) =>
                  setTypePrefs({ ...typePrefs, paraScale: Number(event.target.value) })
                }
              >
                {WRITING_PARA_SCALES.map((value) => (
                  <option key={value} value={value}>
                    {value === 0.5 ? '紧凑' : value === 1 ? '标准' : '宽松'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              段首缩进
              <input
                type="checkbox"
                checked={typePrefs.indent}
                onChange={(event) =>
                  setTypePrefs({ ...typePrefs, indent: event.target.checked })
                }
              />
            </label>
            <label>
              字体
              <select
                value={typePrefs.font}
                onChange={(event) =>
                  setTypePrefs({ ...typePrefs, font: event.target.value as WritingFontKey })
                }
              >
                <option value="serif">宋体</option>
                <option value="sans">黑体</option>
                <option value="mono">等宽</option>
              </select>
            </label>
            <p className="hint">只改显示，不写进正文；换设备不同步。</p>
          </div>
        </details>
      </div>
      <div className="writing-editor-host" ref={hostRef} />
    </div>
  );
});
