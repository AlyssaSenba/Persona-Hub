interface Props {
  original: string;
  alternative: string;
  alternativeFirst: boolean;
  busy: boolean;
  onChoose: (preference: 'original' | 'alternative' | 'neither') => void;
  onSkip: () => void;
}

export function CompareModal({
  original,
  alternative,
  alternativeFirst,
  busy,
  onChoose,
  onSkip,
}: Props) {
  const a = alternativeFirst ? alternative : original;
  const b = alternativeFirst ? original : alternative;
  const chooseA = (): void => onChoose(alternativeFirst ? 'alternative' : 'original');
  const chooseB = (): void => onChoose(alternativeFirst ? 'original' : 'alternative');

  return (
    <div className="modal-backdrop">
      <div className="modal compare-modal" role="dialog" aria-modal="true" aria-label="对比回复">
        <header className="modal-head">
          <div>
            <h2>哪版更像他？</h2>
            <p>同一句话，两版回复。选一个，或者都不像；这次对比会用来整理经验。</p>
          </div>
          <button type="button" className="icon-button" onClick={onSkip} aria-label="关闭">
            ×
          </button>
        </header>

        <div className="compare-grid">
          <div className="compare-card">
            <span className="compare-label">A</span>
            <p>{a}</p>
            <button type="button" className="primary" disabled={busy} onClick={chooseA}>
              A 更像他
            </button>
          </div>
          <div className="compare-card">
            <span className="compare-label">B</span>
            <p>{b}</p>
            <button type="button" className="primary" disabled={busy} onClick={chooseB}>
              B 更像他
            </button>
          </div>
        </div>

        <footer className="modal-foot">
          <span className="hint">不确定就选“都不像”，或者先不选；先不选只记“不像”。</span>
          <div className="modal-foot-right">
            <button type="button" className="ghost" disabled={busy} onClick={onSkip}>
              先不选
            </button>
            <button type="button" className="ghost" disabled={busy} onClick={() => onChoose('neither')}>
              都不像
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
