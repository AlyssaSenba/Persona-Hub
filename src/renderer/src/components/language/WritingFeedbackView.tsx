import type { LanguageWritingFix, LanguageWritingScores } from '@shared/types';

export const WRITING_DIMENSIONS: Array<{
  key: keyof LanguageWritingScores;
  label: string;
  hint: string;
}> = [
  { key: 'task', label: '任务完成', hint: '是否回应题目所有问题、立场是否清楚' },
  { key: 'coherence', label: '连贯衔接', hint: '段落与连接是否自然' },
  { key: 'lexical', label: '词汇资源', hint: '用词是否准确、多样' },
  { key: 'grammar', label: '语法', hint: '句式与准确性' },
];

export function WritingScoreView({
  scores,
  overall,
}: {
  scores: LanguageWritingScores;
  overall: number;
}) {
  return (
    <div className="lang-writing-score">
      <div className="lang-overall">
        <small>总分</small>
        <b>{overall}</b>
        <span>/ 9</span>
      </div>
      <div className="lang-dimensions">
        {WRITING_DIMENSIONS.map((dimension) => (
          <div className="lang-dimension" key={dimension.key}>
            <div className="lang-dimension-top">
              <span>{dimension.label}</span>
              <b>{scores[dimension.key]}</b>
            </div>
            <div className="lang-dimension-bar">
              <i style={{ width: `${(scores[dimension.key] / 9) * 100}%` }} />
            </div>
            <small>{dimension.hint}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

export function WritingFeedbackView({
  scores,
  overall,
  strengths,
  fixes,
  rewritten,
}: {
  scores: LanguageWritingScores;
  overall: number;
  strengths: string[];
  fixes: LanguageWritingFix[];
  rewritten: string;
}) {
  return (
    <>
      <WritingScoreView scores={scores} overall={overall} />

      {strengths.length ? (
        <div className="lang-feedback-block">
          <h4>做得好的</h4>
          <ul>
            {strengths.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {fixes.length ? (
        <div className="lang-feedback-block">
          <h4>优先改这几处</h4>
          <ul className="lang-fixes">
            {fixes.map((fix, index) => (
              <li key={index}>
                <p className="lang-fix-original">{fix.original}</p>
                <p className="lang-fix-suggestion">{fix.suggestion}</p>
                {fix.reason ? <p className="muted lang-fix-reason">{fix.reason}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {rewritten ? (
        <div className="lang-feedback-block">
          <h4>示范改写</h4>
          <p className="lang-rewrite">{rewritten}</p>
        </div>
      ) : null}
    </>
  );
}
