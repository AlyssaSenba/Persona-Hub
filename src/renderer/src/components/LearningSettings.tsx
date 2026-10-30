import { useEffect, useState, type ReactNode } from 'react';
import type {
  ExperienceStage,
  ExperienceZone,
  LearningExperience,
  LearningSnapshot,
} from '@shared/types';

const ZONE_LABEL: Record<ExperienceZone, string> = {
  golden: '有效',
  warning: '踩坑',
  preference: '偏好',
};

const STAGE_LABEL: Record<ExperienceStage, string> = {
  checkin: '开场',
  comfort: '安慰',
  plan: '商量',
  repair: '修复',
  playful: '玩笑',
  closing: '收尾',
};

function meta(experience: LearningExperience): string {
  return `${ZONE_LABEL[experience.zone]} · ${STAGE_LABEL[experience.stage]} · 证据 ${experience.evidence}`;
}

export function LearningSettings() {
  const [snapshot, setSnapshot] = useState<LearningSnapshot | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  function load(): void {
    setBusy('load');
    setError('');
    window.lab
      .getLearning()
      .then((next) => setSnapshot(next))
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : String(reason));
      })
      .finally(() => setBusy(''));
  }

  useEffect(() => {
    load();
  }, []);

  async function consolidate(): Promise<void> {
    setBusy('consolidate');
    setError('');
    setNotice('');
    try {
      const result = await window.lab.consolidateLearning();
      setNotice(result.message);
      setSnapshot(await window.lab.getLearning());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  async function update(
    experience: LearningExperience,
    action: 'activate' | 'retire' | 'delete',
  ): Promise<void> {
    setBusy(experience.id);
    setError('');
    setNotice('');
    try {
      setSnapshot(await window.lab.updateExperience({ id: experience.id, action }));
      setNotice(
        action === 'activate'
          ? '已收下；下一轮聊天生效。'
          : action === 'retire'
            ? '已停用；文件还在，可重新启用。'
            : '已删除。',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  async function saveEdit(experience: LearningExperience): Promise<void> {
    const text = editText.trim();
    if (!text) return;
    setBusy(experience.id);
    setError('');
    setNotice('');
    try {
      setSnapshot(await window.lab.updateExperience({ id: experience.id, action: 'edit', text }));
      setEditingId(null);
      setEditText('');
      setNotice('已修改；如果这条在生效中，下一轮会用新说法。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  const candidates = snapshot?.experiences.filter((item) => item.status === 'candidate') ?? [];
  const active = snapshot?.experiences.filter((item) => item.status === 'active') ?? [];
  const retired = snapshot?.experiences.filter((item) => item.status === 'retired') ?? [];

  function renderItem(experience: LearningExperience, actions: ReactNode): ReactNode {
    return (
      <div className="patch-row" key={experience.id}>
        <div>
          {editingId === experience.id ? (
            <div className="inline-row">
              <input
                value={editText}
                onChange={(event) => setEditText(event.target.value)}
                maxLength={60}
                aria-label="修改经验"
              />
              <button
                type="button"
                className="primary small"
                disabled={busy === experience.id}
                onClick={() => void saveEdit(experience)}
              >
                保存
              </button>
              <button
                type="button"
                className="ghost small"
                onClick={() => {
                  setEditingId(null);
                  setEditText('');
                }}
              >
                取消
              </button>
            </div>
          ) : (
            <>
              <strong>{experience.text}</strong>
              <p>{meta(experience)}</p>
              <p className="hint">适用：{experience.trigger}</p>
            </>
          )}
        </div>
        {editingId === experience.id ? null : <div className="inline-row">{actions}</div>}
      </div>
    );
  }

  return (
    <section className="form-section">
      <h3>磨合</h3>
      <p className="hint">
        只记录你点过“像/不像/重生成/改写”的时刻，不存全部聊天。经验先放候选，你收下才进提示词；同时生效最多 8 条，提示词里取最近 5 条。
      </p>
      <p className="hint">如果聊天里没有“像/不像”，去设置 → 调试 → 打开“调试版本”。</p>
      <div className="inline-row">
        <span className="muted">
          学习时刻 {snapshot?.momentsCount ?? 0} 条 · 生效 {snapshot?.activeCount ?? 0} 条
        </span>
        <button
          type="button"
          className="primary small"
          onClick={() => void consolidate()}
          disabled={busy === 'consolidate' || busy === 'load'}
        >
          {busy === 'consolidate' ? '整理中…' : '整理经验'}
        </button>
      </div>
      {error ? <div className="inline-error">{error}</div> : null}
      {notice ? <div className="notice-line">{notice}</div> : null}

      <h4>候选（未生效）</h4>
      {candidates.length ? (
        <div className="patch-list">
          {candidates.map((experience) =>
            renderItem(
              experience,
              <>
                <button
                  type="button"
                  className="primary small"
                  disabled={busy === experience.id}
                  onClick={() => void update(experience, 'activate')}
                >
                  收下
                </button>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => {
                    setEditingId(experience.id);
                    setEditText(experience.text);
                  }}
                >
                  改一下
                </button>
                <button
                  type="button"
                  className="ghost small"
                  disabled={busy === experience.id}
                  onClick={() => void update(experience, 'delete')}
                >
                  不要
                </button>
              </>,
            ),
          )}
        </div>
      ) : (
        <p className="hint">还没有候选。先聊几次，点几个“不像/像”，再点“整理经验”。</p>
      )}

      <h4>生效中</h4>
      {active.length ? (
        <div className="patch-list">
          {active.map((experience) =>
            renderItem(
              experience,
              <button
                type="button"
                className="ghost small"
                disabled={busy === experience.id}
                onClick={() => void update(experience, 'retire')}
              >
                停用
              </button>,
            ),
          )}
        </div>
      ) : (
        <p className="hint">还没有生效的经验。</p>
      )}

      {retired.length ? (
        <>
          <h4>已停用</h4>
          <div className="patch-list">
            {retired.map((experience) =>
              renderItem(
                experience,
                <>
                  <button
                    type="button"
                    className="ghost small"
                    disabled={busy === experience.id}
                    onClick={() => void update(experience, 'activate')}
                  >
                    重新启用
                  </button>
                  <button
                    type="button"
                    className="ghost small"
                    disabled={busy === experience.id}
                    onClick={() => void update(experience, 'delete')}
                  >
                    删除
                  </button>
                </>,
              ),
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}
