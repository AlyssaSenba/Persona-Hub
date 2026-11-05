import { useState } from 'react';
import type { LabSettings } from '@shared/types';
import { familyRolesFor, isFamilyRoleAllowed } from '@shared/types';

interface Props {
  mode: 'required' | 'preview';
  form: LabSettings;
  onFinish: (patch: Partial<LabSettings>) => Promise<void>;
  onSkip: () => Promise<void>;
}

interface Draft {
  userName: string;
  userNickname: string;
  addressPreference: LabSettings['addressPreference'];
  aiName: string;
  aiNickname: string;
  relationship: LabSettings['relationship'];
  familyRole: LabSettings['familyRole'];
  familyAddress: string;
  userGender: LabSettings['userGender'];
  nationality: string;
  userNotes: string;
}

const STEPS = ['称呼', 'AI', '关系'];

const RELATIONSHIP_OPTIONS: Array<{ value: LabSettings['relationship']; label: string }> = [
  { value: 'couple', label: '情侣（默认）' },
  { value: 'friend', label: '朋友' },
  { value: 'family', label: '家人' },
  { value: 'mentor', label: '导师' },
  { value: 'custom', label: '自定义' },
];

const ADDRESS_OPTIONS: Array<{ value: LabSettings['addressPreference']; label: string }> = [
  { value: 'you', label: '默认“你”' },
  { value: 'name', label: '多用名字' },
  { value: 'nickname', label: '多用昵称' },
  { value: 'formal', label: '用“您”' },
];

function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function OnboardingWizard({ mode, form, onFinish, onSkip }: Props) {
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<Draft>(() => ({
    userName: form.userName,
    userNickname: form.userNickname,
    addressPreference: form.addressPreference,
    aiName: form.aiName || '伙伴',
    aiNickname: form.aiNickname,
    relationship: form.relationship,
    familyRole: form.familyRole,
    familyAddress: form.familyAddress,
    userGender: form.userGender,
    nationality: form.nationality,
    userNotes: form.userNotes,
  }));

  function patch(part: Partial<Draft>): void {
    setDraft((current) => ({ ...current, ...part }));
  }

  function next(): void {
    setError('');
    if (step === 0 && !draft.userName.trim()) {
      setError('先填一个名字或称呼，AI 才知道怎么叫你。');
      return;
    }
    if (step === 1 && !draft.aiName.trim()) {
      setError('先给 AI 起一个名字。');
      return;
    }
    setStep((current) => Math.min(2, current + 1));
  }

  function buildPatch(): Partial<LabSettings> {
    const result: Partial<LabSettings> = {
      userName: draft.userName.trim().slice(0, 40),
      userNickname: draft.userNickname.trim().slice(0, 40),
      addressPreference: draft.addressPreference,
      aiName: draft.aiName.trim().slice(0, 40) || '伙伴',
      aiNickname: draft.aiNickname.trim().slice(0, 40),
      relationship: draft.relationship,
      userGender: draft.userGender,
      nationality: draft.nationality.trim().slice(0, 40),
      userNotes: draft.userNotes.trim().slice(0, 500),
    };
    if (draft.relationship === 'family') {
      result.familyRole = draft.familyRole;
      result.familyAddress = draft.familyAddress.trim().slice(0, 12);
    }
    return result;
  }

  async function run(action: () => Promise<void>): Promise<void> {
    setSaving(true);
    setError('');
    try {
      await action();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="onboarding-backdrop">
      <section className="onboarding-card" role="dialog" aria-modal="true" aria-label="首次设置">
        <header className="onboarding-head">
          <div>
            <span className="onboarding-kicker">
              {mode === 'preview' ? '首次引导预览' : '第一次见面'} · 第 {step + 1} / 3 步
            </span>
            <h2>
              {step === 0 ? '先认识一下' : step === 1 ? '它是谁' : '你们是什么关系'}
            </h2>
          </div>
          <div className="onboarding-dots" aria-hidden="true">
            {STEPS.map((label, index) => (
              <span key={label} className={index === step ? 'active' : index < step ? 'done' : ''}>
                {label}
              </span>
            ))}
          </div>
        </header>

        {mode === 'preview' ? (
          <p className="onboarding-preview">
            预览模式：只显示界面，不会保存设置，也不会改变引导状态；关掉后刷新即恢复正常。
          </p>
        ) : null}

        {step === 0 ? (
          <>
            <p className="onboarding-intro">
              这是一个住在这台电脑里的本地 AI 伙伴，不是真人；它只能通过应用里的功能影响你看到的东西，
              不能替你操作电脑或出现在现实里。本应用面向成年人；R18 内容需要在设置 → 记忆里单独确认。
            </p>
            <div className="field-grid">
              <label className="field">
                <span>你的名字</span>
                <input
                  autoFocus
                  value={draft.userName}
                  maxLength={40}
                  placeholder="例如：小六"
                  onChange={(event) => patch({ userName: event.target.value })}
                />
              </label>
              <label className="field">
                <span>昵称（可选）</span>
                <input
                  value={draft.userNickname}
                  maxLength={40}
                  placeholder="例如：六六"
                  onChange={(event) => patch({ userNickname: event.target.value })}
                />
              </label>
              <label className="field field-wide">
                <span>希望它怎么叫你</span>
                <select
                  value={draft.addressPreference}
                  onChange={(event) =>
                    patch({ addressPreference: event.target.value as Draft['addressPreference'] })
                  }
                >
                  {ADDRESS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="hint">只用于称呼和语气；之后随时可以在设置 → 人设里改。</p>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <div className="field-grid">
              <label className="field">
                <span>AI 的名字</span>
                <input
                  autoFocus
                  value={draft.aiName}
                  maxLength={40}
                  placeholder="例如：Owl"
                  onChange={(event) => patch({ aiName: event.target.value })}
                />
              </label>
              <label className="field">
                <span>昵称（可选）</span>
                <input
                  value={draft.aiNickname}
                  maxLength={40}
                  placeholder="只有你同意后它才会用"
                  onChange={(event) => patch({ aiNickname: event.target.value })}
                />
              </label>
            </div>
            <div className="onboarding-persona">
              <span className="onboarding-persona-label">当前人设</span>
              <b>男 · 成熟冷静 · 高智 · 外冷内热 · 年龄感 21–27</b>
              <span className="muted">
                来自 persona.md。想换性别/性格：设置 → 调试人设，或直接编辑 data/persona.md；
                首次引导不重复做人设大改。
              </span>
            </div>
            <p className="hint">名字随时可以在设置 → 人设里改；现在只定一个能开口叫你的称呼。</p>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <div className="field-grid">
              <label className="field">
                <span>你们的关系</span>
                <select
                  value={draft.relationship}
                  onChange={(event) =>
                    patch({ relationship: event.target.value as Draft['relationship'] })
                  }
                >
                  {RELATIONSHIP_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              {draft.relationship === 'family' ? (
                <>
                  <label className="field">
                    <span>它该叫你什么</span>
                    <select
                      value={draft.familyRole}
                      onChange={(event) =>
                        patch({ familyRole: event.target.value as Draft['familyRole'] })
                      }
                    >
                      <option value="unspecified">不指定</option>
                      {familyRolesFor(draft.userGender).map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                      <option value="custom">自定义</option>
                    </select>
                  </label>
                  {draft.familyRole === 'custom' ? (
                    <label className="field">
                      <span>自定义称呼</span>
                      <input
                        value={draft.familyAddress}
                        maxLength={12}
                        placeholder="例如：阿姐"
                        onChange={(event) => patch({ familyAddress: event.target.value })}
                      />
                    </label>
                  ) : null}
                </>
              ) : null}
            </div>

            <details className="onboarding-optional">
              <summary>关于你（选填，不填也能用）</summary>
              <div className="field-grid">
                <label className="field">
                  <span>性别</span>
                  <select
                    value={draft.userGender}
                    onChange={(event) => {
                      const userGender = event.target.value as Draft['userGender'];
                      patch({
                        userGender,
                        ...(isFamilyRoleAllowed(draft.familyRole, userGender)
                          ? {}
                          : { familyRole: 'unspecified' as const }),
                      });
                    }}
                  >
                    <option value="unspecified">不填</option>
                    <option value="male">男</option>
                    <option value="female">女</option>
                    <option value="none">无性别</option>
                  </select>
                </label>
                <label className="field">
                  <span>国籍 / 所在地</span>
                  <input
                    value={draft.nationality}
                    maxLength={40}
                    placeholder="例如：中国"
                    onChange={(event) => patch({ nationality: event.target.value })}
                  />
                </label>
                <label className="field field-wide">
                  <span>特殊注意事项</span>
                  <textarea
                    value={draft.userNotes}
                    rows={2}
                    maxLength={500}
                    placeholder="例如：怕吵；某些话题请先问一句"
                    onChange={(event) => patch({ userNotes: event.target.value })}
                  />
                </label>
              </div>
              <p className="hint">
                经期在设置 → 关于你 → 经期（女性默认开）；这些资料只用来调语气和分寸，不主动盘问。
              </p>
            </details>

            <div className="onboarding-next">
              <p className="hint">
                现在默认演示模式；接真实模型：设置 → 模型里填 DeepSeek Key。
                外语、心理咨询、技能学习、小游戏还没做，之后会作为“待设定”的房间出现。
              </p>
            </div>
          </>
        ) : null}

        {error ? <p className="onboarding-error">{error}</p> : null}

        <footer className="onboarding-actions">
          <button
            type="button"
            className="ghost small"
            onClick={() => void run(onSkip)}
            disabled={saving}
          >
            {mode === 'preview' ? '关闭预览' : '稍后再说'}
          </button>
          <div className="onboarding-actions-right">
            {step > 0 ? (
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setError('');
                  setStep((current) => Math.max(0, current - 1));
                }}
                disabled={saving}
              >
                上一步
              </button>
            ) : null}
            {step < 2 ? (
              <button type="button" className="primary" onClick={next} disabled={saving}>
                下一步
              </button>
            ) : (
              <button
                type="button"
                className="primary"
                onClick={() => void run(() => onFinish(buildPatch()))}
                disabled={saving}
              >
                {saving ? '保存中…' : mode === 'preview' ? '完成（不保存）' : '完成并进入'}
              </button>
            )}
          </div>
        </footer>
      </section>
    </div>
  );
}
