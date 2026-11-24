import { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  keymap,
  placeholder,
} from '@codemirror/view';

interface Props {
  /** 换场景时用 key 重建编辑器；同一个场景内部不要重置 doc。 */
  sceneId: string;
  initialValue: string;
  onChange: (value: string) => void;
  onSaveShortcut: () => void;
}

const writingTheme = EditorView.theme({
  '&': {
    height: '100%',
    color: 'var(--text)',
    backgroundColor: 'transparent',
    fontSize: '16px',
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
  '.cm-selectionBackground, ::selection': {
    backgroundColor: 'rgba(var(--accent-rgb), 0.2)',
  },
  '.cm-placeholder': { color: 'var(--faint)' },
});

export function WritingEditor({
  sceneId,
  initialValue,
  onChange,
  onSaveShortcut,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const changeRef = useRef(onChange);
  const saveRef = useRef(onSaveShortcut);
  changeRef.current = onChange;
  saveRef.current = onSaveShortcut;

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
          if (update.docChanged) changeRef.current(update.state.doc.toString());
        }),
        EditorView.contentAttributes.of({ 'aria-label': '写作正文' }),
        writingTheme,
      ],
    });
    const view = new EditorView({ state, parent: host });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // 只在换场景时重建；initialValue 是进入场景时的快照，后续由编辑器自己维护。
  }, [sceneId]);

  return <div className="writing-editor-host" ref={hostRef} />;
}
