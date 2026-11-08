import { useState } from 'react';
import { HAINAN_MOS_SPEAKING } from '@shared/hainan-speaking';
import { readHainanWeek } from '../../hainanWeek';

/**
 * ALC1 MOS Speaking Cards：按 LS Lesson 展示 4 张题卡。
 * 只展示题目，不录音、不评分；计时由用户自己控制。
 */
export function HainanSpeaking() {
  const [lessonNo, setLessonNo] = useState(() =>
    Math.min(8, Math.max(1, readHainanWeek())),
  );
  const lesson =
    HAINAN_MOS_SPEAKING.find((item) => item.lesson === lessonNo) ?? HAINAN_MOS_SPEAKING[0];

  return (
    <div className="hainan-speaking">
      <div className="hainan-card hainan-speaking-head">
        <div>
          <h4>ALC1 MOS Speaking Cards</h4>
          <p className="muted">
            考试从题卡里随机抽 1 张；这里按 LS Lesson 展示，只给题目，不录音、不评分。
          </p>
        </div>
        <span className="hainan-speaking-count">8 lessons · 32 张</span>
      </div>

      <div className="hainan-week-bar" role="tablist" aria-label="Speaking lessons">
        {HAINAN_MOS_SPEAKING.map((item) => (
          <button
            key={item.lesson}
            type="button"
            role="tab"
            aria-selected={item.lesson === lessonNo}
            className={`ghost small${item.lesson === lessonNo ? ' is-active' : ''}`}
            onClick={() => setLessonNo(item.lesson)}
          >
            LS {item.lesson}
          </button>
        ))}
      </div>

      <div className="hainan-speaking-meta">
        <div>
          <h4>
            LS Lesson {lesson.lesson} · {lesson.command}
          </h4>
          <p className="muted">{lesson.focus}</p>
        </div>
        <span className="hainan-speaking-badge">{lesson.cards.length} 张</span>
      </div>

      <p className="hainan-speaking-requirement">
        <b>作答要求：</b>
        {lesson.requirement}
      </p>

      <div className="hainan-speaking-grid">
        {lesson.cards.map((card) => (
          <article className="hainan-speaking-card" key={card.id}>
            <header>
              <span>Card {card.id}</span>
              <em>{card.command}</em>
            </header>
            <strong>{card.prompt}</strong>
            <p className="hainan-speaking-should">You should cover:</p>
            <ul>
              {card.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>

      <p className="muted hainan-speaking-note">
        练习建议：准备 1 分钟，说 1–2 分钟；可以自己按考试要求计时。这里不录音、不批改。
      </p>
    </div>
  );
}
