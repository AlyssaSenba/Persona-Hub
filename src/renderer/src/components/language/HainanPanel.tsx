// biome-ignore-all lint/a11y/useMediaCaption: 本地 MOS 听力音频没有字幕轨
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  HainanMosResult,
  HainanMosState,
} from '@shared/hainan';
import {
  HAINAN_ACW_NOTE,
  HAINAN_ACW_WEEKS,
  HAINAN_EAP_ASSESSMENTS,
  HAINAN_EAP_WEEKS,
  HAINAN_MOS,
  HAINAN_WEEK_COUNT,
  adminWeekForHainanWeek,
  hainanVocabDeckId,
  hainanWeekRange,
  type HainanCourseId,
} from '@shared/hainan';
import { errorText, type LanguagePanelProps } from './shared';
import { ExternalLink } from './ExternalLink';
import { HainanSpeaking } from './HainanSpeaking';
import { HainanVocab } from './HainanVocab';
import { apiAssetUrl } from '../../apiUrl';
import {
  HAINAN_WEEK_EVENT,
  publishHainanWeek,
  readHainanWeek,
} from '../../hainanWeek';

type HainanSection = 'vocab' | 'week' | 'mock' | 'assessment';
type MockSection = 'reading' | 'listening' | 'writing' | 'speaking';

function clock(total: number): string {
  const value = Math.max(0, Math.floor(total));
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

const MOCK_SECONDS: Record<MockSection, number> = {
  reading: 40 * 60,
  listening: 20 * 60,
  writing: 50 * 60,
  speaking: 0,
};

const CLOUD_COURSE: Record<HainanCourseId, string> = {
  eap: 'https://www.cloudcampus.com.cn/course/view.php?id=12519',
  acw: 'https://www.cloudcampus.com.cn/course/view.php?id=12751',
};

/** 海南预科：EAP / ACW 课程地图 + ALC1 MOS 模考。course 由右侧“词表”选择器控制。 */
export function HainanPanel({
  onNotice,
  course,
}: LanguagePanelProps & { course: HainanCourseId }) {
  const [week, setWeek] = useState(() => readHainanWeek());
  const [currentWeek, setCurrentWeek] = useState(() => readHainanWeek());
  const [section, setSection] = useState<HainanSection>('week');
  const [state, setState] = useState<HainanMosState | null>(null);
  const [mockSection, setMockSection] = useState<MockSection>('reading');
  const [answers, setAnswers] = useState<{
    reading: Record<string, string>;
    listening: Record<string, string>;
  }>({ reading: {}, listening: {} });
  const [result, setResult] = useState<HainanMosResult | null>(null);
  const [writing, setWriting] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [remaining, setRemaining] = useState(MOCK_SECONDS.reading);
  const [running, setRunning] = useState(false);

  const weeks = course === 'eap' ? HAINAN_EAP_WEEKS : HAINAN_ACW_WEEKS;
  const activeWeek = weeks.find((item) => item.week === week) ?? weeks[0];
  const activeRange = hainanWeekRange(activeWeek.week);
  const activeAdminWeek = adminWeekForHainanWeek(activeWeek.week);
  const attempts = state?.attempts ?? [];

  const weekBar = (
    <div className="hainan-week-bar" role="tablist" aria-label="课程周次">
      {weeks.map((item) => (
        <button
          key={item.week}
          type="button"
          role="tab"
          aria-selected={item.week === week}
          className={`ghost small${item.week === week ? ' is-active' : ''}`}
          onClick={() => {
            setWeek(item.week);
            setCurrentWeek(item.week);
            publishHainanWeek(item.week);
          }}
        >
          第 {item.week} 周
        </button>
      ))}
    </div>
  );

  const load = useCallback(async () => {
    try {
      const next = await window.lab.getHainanState();
      setState(next);
      setWriting(next.writingText);
    } catch (reason) {
      setError(errorText(reason));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const next = readHainanWeek();
    setWeek(next);
    setCurrentWeek(next);
    setSection('week');
    setResult(null);
    setError('');
  }, [course]);

  useEffect(() => {
    const onWeek = (event: Event): void => {
      const detail = Number((event as CustomEvent<number>).detail);
      if (!Number.isFinite(detail)) return;
      const next = Math.max(1, Math.min(HAINAN_WEEK_COUNT, Math.round(detail)));
      setWeek(next);
      setCurrentWeek(next);
    };
    window.addEventListener(HAINAN_WEEK_EVENT, onWeek);
    return () => window.removeEventListener(HAINAN_WEEK_EVENT, onWeek);
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setRemaining((value) => {
        if (value <= 1) {
          setRunning(false);
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  function changeMockSection(next: MockSection): void {
    setMockSection(next);
    setRemaining(MOCK_SECONDS[next]);
    setRunning(false);
  }

  function setAnswer(group: 'reading' | 'listening', number: number, value: string): void {
    setAnswers((previous) => ({
      ...previous,
      [group]: { ...previous[group], [String(number)]: value },
    }));
  }

  async function submitMock(): Promise<void> {
    setBusy(true);
    setError('');
    try {
      const response = await window.lab.gradeHainanMos({
        reading: answers.reading,
        listening: answers.listening,
      });
      setResult(response.result);
      setState((previous) =>
        previous
          ? { ...previous, attempts: [response.attempt, ...previous.attempts].slice(0, 50) }
          : previous,
      );
      onNotice(
        `MOS 模考：阅读 ${response.result.readingScore}/30 · 听力 ${response.result.listeningScore}/30。`,
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function saveWriting(): Promise<void> {
    setBusy(true);
    setError('');
    try {
      const response = await window.lab.saveHainanWriting(writing);
      setState(response.state);
      onNotice('MOS 写作草稿已保存。');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function saveAssessment(id: string, date: string, score: string): Promise<void> {
    setError('');
    try {
      const response = await window.lab.saveHainanAssessment({ id, date, score });
      setState(response.state);
      onNotice('评估信息已保存。');
    } catch (reason) {
      setError(errorText(reason));
    }
  }

  const mockPages = useMemo(() => {
    if (mockSection === 'reading') return HAINAN_MOS.readingPages;
    if (mockSection === 'listening') return HAINAN_MOS.listeningPages;
    return [HAINAN_MOS.writingPage];
  }, [mockSection]);
  const answerGroup = mockSection === 'reading' ? 'reading' : 'listening';
  const answerCount = mockSection === 'reading' ? HAINAN_MOS.readingCount : HAINAN_MOS.listeningCount;
  const answeredCount = Object.values(answers[answerGroup]).filter((value) => value.trim()).length;

  return (
    <div className="lang-skill hainan-panel">
      <div className="lang-skill-head">
        <div>
          <h3>海南学习</h3>
          <p className="muted">
            EAP101/ALC1 与 ACW 的 1–{HAINAN_WEEK_COUNT} 周课程地图、读写/听说任务，以及 ALC1 MOS 机考模考。
          </p>
        </div>
        <div className="lang-skill-actions">
          <span className="lang-level">{course === 'eap' ? 'EAP101/ALC1' : 'ACW1'}</span>
        </div>
      </div>

      <div className="hainan-tabs">
        <button
          type="button"
          className={`ghost small${section === 'vocab' ? ' is-active' : ''}`}
          onClick={() => setSection('vocab')}
        >
          词汇
        </button>
        <button
          type="button"
          className={`ghost small${section === 'week' ? ' is-active' : ''}`}
          onClick={() => setSection('week')}
        >
          本周
        </button>
        {course === 'eap' ? (
          <button
            type="button"
            className={`ghost small${section === 'mock' ? ' is-active' : ''}`}
            onClick={() => setSection('mock')}
          >
            MOS 模考
          </button>
        ) : null}
        <button
          type="button"
          className={`ghost small${section === 'assessment' ? ' is-active' : ''}`}
          onClick={() => setSection('assessment')}
        >
          评估
        </button>
      </div>

      {section === 'vocab' ? (
        <>
          {weekBar}
          <HainanVocab
            key={`${course}-${week}`}
            deckId={hainanVocabDeckId(course, week)}
            deckName={`${course.toUpperCase()} 第${week}周词汇`}
            onNotice={onNotice}
          />
        </>
      ) : section === 'week' ? (
        <>
          {weekBar}

          <div className="hainan-week-head">
            <div>
              <h4>
                Week {activeWeek.week}
                {activeWeek.week === currentWeek ? ' · 本周' : ''} · {activeWeek.title}
              </h4>
              <p className="muted">
                行政周 {activeAdminWeek} · {activeRange.start}–{activeRange.end}
                {course === 'eap'
                  ? ' · RW = Reading & Writing · LS = Listening & Speaking'
                  : ' · ACW 每周主题同时练读写（RW）和听说（LS）。'}
              </p>
            </div>
            <ExternalLink className="ghost small" href={CLOUD_COURSE[course]}>
              Cloud Campus
            </ExternalLink>
          </div>

          <div className="hainan-two">
            <div className="hainan-card">
              <h4>RW · 读写</h4>
              <ul>
                {activeWeek.rw.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="hainan-card">
              <h4>LS · 听说</h4>
              <ul>
                {activeWeek.ls.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="hainan-card">
            <h4>本周任务</h4>
            <ul>
              {activeWeek.tasks.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="hainan-card">
            <div className="hainan-card-head">
              <h4>本周词汇</h4>
              {activeWeek.vocab.length ? (
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => setSection('vocab')}
                >
                  背这一周
                </button>
              ) : null}
            </div>
            {activeWeek.vocab.length ? (
              <div className="hainan-vocab">
                {activeWeek.vocab.map((item) => (
                  <div className="hainan-vocab-item" key={item.term}>
                    <b>{item.term}</b>
                    {item.definition ? (
                      <small className="hainan-vocab-def">{item.definition}</small>
                    ) : null}
                    <span>{item.meaning}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">
                本周没有新的词卡（Cloud Campus 第 14–15 周没有词汇互动书）；去“词汇”页复习前几周。
              </p>
            )}
          </div>

          {course === 'acw' && week >= 10 ? (
            <div className="hainan-card">
              <h4>Poster 项目 · Future Careers</h4>
              <p className="muted">
                ACW 不单独打分，但为 EOS Poster 提供 discipline knowledge。第 10 周开始定题、第 14 周排练、第 15 周正式
                poster presentation；先做提纲、来源和演讲卡，暂不生成海报图。
              </p>
              <ul>
                <li>选一个与 CS 相关的 future career</li>
                <li>找 3 个 credible sources，做 APA7 引用</li>
                <li>按 5 个问题列提纲：职业、变化、ACW 知识、未来、能力</li>
                <li>准备 3–5 分钟演讲 + 1–2 个 Q&amp;A</li>
              </ul>
            </div>
          ) : null}
        </>
      ) : null}

      {section === 'mock' && course === 'eap' ? (
        <div className="hainan-mock">
          <div className="hainan-mock-head">
            <div>
              <h4>{HAINAN_MOS.title}</h4>
              <p className="muted">
                {mockSection === 'speaking'
                  ? 'Speaking cards · 按 LS Lesson 抽卡练习，不录音/不评分'
                  : HAINAN_MOS.subtitle}
              </p>
            </div>
            {mockSection === 'speaking' ? (
              <span className="hainan-mock-mode-note">Speaking practice</span>
            ) : (
              <div className="hainan-mock-timer">
                <b>{clock(remaining)}</b>
                <button type="button" className="ghost small" onClick={() => setRunning((v) => !v)}>
                  {running ? '暂停' : '开始'}
                </button>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => {
                    setRemaining(MOCK_SECONDS[mockSection]);
                    setRunning(false);
                  }}
                >
                  重置
                </button>
              </div>
            )}
          </div>

          <div className="hainan-tabs">
            {(['reading', 'listening', 'writing', 'speaking'] as MockSection[]).map((item) => (
              <button
                key={item}
                type="button"
                className={`ghost small${mockSection === item ? ' is-active' : ''}`}
                onClick={() => changeMockSection(item)}
              >
                {item === 'reading'
                  ? 'Reading'
                  : item === 'listening'
                    ? 'Listening'
                    : item === 'writing'
                      ? 'Writing'
                      : 'Speaking'}
              </button>
            ))}
          </div>

          {mockSection === 'speaking' ? (
            <HainanSpeaking />
          ) : (
            <div className="ielts-cbt hainan-mock-body">
              <div className="ielts-cbt-paper">
              <div className="ielts-cbt-paper-head">
                <b>题目</b>
                <span className="muted">
                  {mockSection === 'writing'
                    ? 'Writing 题面'
                    : `${mockSection === 'reading' ? 'Reading' : 'Listening'} · 共 ${mockPages.length} 页`}
                </span>
              </div>
              {mockPages.map((page) => (
                <img
                  key={page}
                  className="ielts-question-page"
                  src={apiAssetUrl(`/api/hainan/mos/page?n=${page}`)}
                  alt={`MOS 模考第 ${page} 页`}
                  loading="lazy"
                />
              ))}
            </div>

            <aside className="ielts-cbt-side">
              {mockSection === 'listening' ? (
                <audio
                  className="hainan-audio"
                  controls
                  preload="metadata"
                  src={apiAssetUrl('/api/hainan/mos/audio')}
                />
              ) : null}

              {mockSection !== 'writing' ? (
                <div className="ielts-answer-card">
                  <div className="ielts-answer-head">
                    <b>答题卡</b>
                    <span className="muted">
                      {mockSection === 'reading' ? 'Reading' : 'Listening'} 1–{answerCount} · 已填 {answeredCount}
                    </span>
                  </div>
                  <div className="ielts-cbt-grid">
                    {Array.from({ length: answerCount }, (_, index) => index + 1).map((number) => (
                      <label className="ielts-cbt-row" key={number}>
                        <span className="ielts-cbt-number">{number}</span>
                        <input
                          value={answers[answerGroup][String(number)] ?? ''}
                          onChange={(event) => setAnswer(answerGroup, number, event.target.value)}
                          placeholder={
                            mockSection === 'reading'
                              ? number >= 21
                                ? '≤2 words'
                                : 'A/B/C/D or TRUE...'
                              : number >= 11
                                ? '≤2 words'
                                : 'A/B/C/D or TRUE...'
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="primary small"
                    onClick={() => void submitMock()}
                    disabled={busy}
                  >
                    {busy ? '判分中…' : '交卷判分（阅读 + 听力）'}
                  </button>
                </div>
              ) : (
                <div className="hainan-writing">
                  <p className="hainan-writing-prompt">{HAINAN_MOS.writingPrompt}</p>
                  <p className="muted">
                    建议 {HAINAN_MOS.minWords}–{HAINAN_MOS.maxWords} 词；至少 1 处 paraphrase + APA7 in-text citation。
                  </p>
                  <textarea
                    className="lang-writing-input hainan-writing-input"
                    value={writing}
                    onChange={(event) => setWriting(event.target.value)}
                    placeholder="Write one source-based academic paragraph..."
                    rows={12}
                    maxLength={20000}
                  />
                  <div className="lang-skill-footer">
                    <span className={countWords(writing) < HAINAN_MOS.minWords ? 'muted' : ''}>
                      {countWords(writing)} 词 / 建议 {HAINAN_MOS.minWords}–{HAINAN_MOS.maxWords}
                    </span>
                    <button type="button" className="ghost small" onClick={() => void saveWriting()} disabled={busy}>
                      保存写作草稿
                    </button>
                  </div>
                  <p className="muted">
                    可引用：{HAINAN_MOS.sources.join(' · ')}
                  </p>
                </div>
              )}
              </aside>
            </div>
          )}

          {result && mockSection !== 'speaking' ? (
            <div className="hainan-result">
              <div className="hainan-result-head">
                <b>
                  阅读 {result.readingScore}/{result.readingTotal} · 听力 {result.listeningScore}/
                  {result.listeningTotal}
                </b>
                <span>合计 {result.total}/{result.totalPossible}</span>
              </div>
              <details>
                <summary>逐题对错</summary>
                <div className="hainan-result-grid">
                  {[
                    ...result.readingItems.map((item) => ({ ...item, key: `R${item.number}` })),
                    ...result.listeningItems.map((item) => ({ ...item, key: `L${item.number}` })),
                  ].map((item) => (
                    <span key={item.key} className={item.correct ? 'ok' : 'bad'}>
                      {item.key}. {item.given || '—'} / {item.expected}
                    </span>
                  ))}
                </div>
              </details>
            </div>
          ) : null}
        </div>
      ) : null}

      {section === 'assessment' ? (
        <div className="hainan-assessment">
          {course === 'eap' ? (
            <>
              <div className="hainan-card">
                <h4>EAP101/ALC1 评估权重</h4>
                <div className="hainan-assessment-list">
                  {HAINAN_EAP_ASSESSMENTS.map((item) => {
                    const saved = state?.assessments[item.id] ?? { date: '', score: '' };
                    return (
                      <div className="hainan-assessment-row" key={item.id}>
                        <div>
                          <b>{item.label}</b>
                          <span>{item.weight}</span>
                          <p className="muted">{item.detail}</p>
                        </div>
                        <div className="hainan-assessment-fields">
                          <input
                            type="date"
                            value={saved.date}
                            onChange={(event) =>
                              void saveAssessment(item.id, event.target.value, saved.score)
                            }
                            aria-label={`${item.label} 日期`}
                          />
                          <input
                            value={saved.score}
                            onChange={(event) =>
                              void saveAssessment(item.id, saved.date, event.target.value)
                            }
                            placeholder="成绩"
                            aria-label={`${item.label} 成绩`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="hainan-card">
                <h4>最近 MOS 模考</h4>
                {attempts.length ? (
                  <ul>
                    {attempts.slice(0, 8).map((item) => (
                      <li key={item.id}>
                        <span>{new Date(item.createdAt).toLocaleDateString('zh-CN')}</span>
                        <b>
                          R {item.readingScore}/30 · L {item.listeningScore}/30
                        </b>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">还没有模考记录；去 MOS 模考做一次。</p>
                )}
              </div>
            </>
          ) : (
            <div className="hainan-card">
              <h4>ACW 评估</h4>
              <p className="muted">{HAINAN_ACW_NOTE}</p>
            </div>
          )}
        </div>
      ) : null}

      {error ? <p className="notes-error">{error}</p> : null}
    </div>
  );
}
