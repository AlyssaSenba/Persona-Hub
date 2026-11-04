import { useEffect, useState } from 'react';
import type { LabSettings, PersonaPatch, PublicSettings } from '@shared/types';
import { familyRolesFor, isFamilyRoleAllowed } from '@shared/types';
import type { ThemeSettings } from '../theme';
import { AppearanceSettings } from './AppearanceSettings';
import { LearningSettings } from './LearningSettings';
import { MemorySettings } from './MemorySettings';
import { WeatherSettings } from './WeatherSettings';
import { UsageSettings } from './UsageSettings';

interface Props {
  settings: PublicSettings;
  form: LabSettings;
  apiKeyInput: string;
  saving: boolean;
  personaPath: string;
  patches: PersonaPatch[];
  theme: ThemeSettings;
  onFormChange: (patch: Partial<LabSettings>) => void;
  onApiKeyChange: (value: string) => void;
  onThemeChange: (theme: ThemeSettings) => void;
  onSave: () => void;
  onClearKey: () => void;
  onRevert: (patchId: string) => void;
  onActivate: (patchId: string) => void;
  onClose: () => void;
  initialSection?: SettingsSection;
}

export type SettingsSection =
  | 'persona'
  | 'profile'
  | 'model'
  | 'weather'
  | 'appearance'
  | 'patches'
  | 'learning'
  | 'memory'
  | 'debug'
  | 'files';

const NAV: Array<{ id: SettingsSection; label: string; hint: string }> = [
  { id: 'persona', label: '人设', hint: '名字、关系、称呼' },
  { id: 'profile', label: '关于你', hint: '性别、所在地、经期' },
  { id: 'model', label: '模型', hint: 'Key、演示模式' },
  { id: 'weather', label: '天气与提醒', hint: '城市、饭点、网络' },
  { id: 'appearance', label: '外观', hint: '主题色、亮/暗' },
  { id: 'patches', label: 'persona patch', hint: '生效与停用' },
  { id: 'learning', label: '磨合', hint: '经验收件箱' },
  { id: 'memory', label: '记忆', hint: '收件箱/浏览' },
  { id: 'debug', label: '调试', hint: '安全词' },
  { id: 'files', label: '文件', hint: '数据路径' },
];

export function SettingsModal(props: Props) {
  const { settings, form, apiKeyInput, saving, personaPath, patches } = props;
  const [active, setActive] = useState<SettingsSection>(props.initialSection ?? 'persona');
  const periodAutoOn = form.userGender === 'female';
  const periodEnabled = form.periodEnabled ?? periodAutoOn;
  const periodReminder = form.periodReminderEnabled ?? periodAutoOn;
  const today = (() => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
      date.getDate(),
    ).padStart(2, '0')}`;
  })();
  useEffect(() => {
    // 设置已经打开时，再触发“记忆”等入口要能切页，而不是被首次挂载值锁死。
    if (props.initialSection) setActive(props.initialSection);
  }, [props.initialSection]);
  const activePatches = patches.filter((patch) => patch.active);
  const inactivePatches = patches.filter((patch) => !patch.active);
  const [fileBusy, setFileBusy] = useState(false);
  const [fileNotice, setFileNotice] = useState('');
  const dataDir = personaPath ? personaPath.replace(/[\\/][^\\/]+$/, '') : '';

  async function backup(): Promise<void> {
    setFileBusy(true);
    setFileNotice('');
    try {
      const result = await window.lab.backupData();
      setFileNotice(`已备份到：${result.path}`);
    } catch (reason) {
      setFileNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setFileBusy(false);
    }
  }

  async function exportBundle(): Promise<void> {
    setFileBusy(true);
    setFileNotice('');
    try {
      const result = await window.lab.exportData();
      setFileNotice(`已导出 ${Math.round(result.bytes / 1024)}KB 到：${result.path}`);
    } catch (reason) {
      setFileNotice(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setFileBusy(false);
    }
  }

  async function clearChat(): Promise<void> {
    if (!window.confirm('只清空聊天记录，不动记忆、日程、日历。确定？')) return;
    setFileBusy(true);
    setFileNotice('');
    try {
      await window.lab.clearChatHistory();
      setFileNotice('聊天记录已清空，正在刷新…');
      window.setTimeout(() => window.location.reload(), 600);
    } catch (reason) {
      setFileNotice(reason instanceof Error ? reason.message : String(reason));
      setFileBusy(false);
    }
  }

  async function openDataDir(): Promise<void> {
    try {
      await window.lab.openDataDir();
    } catch (reason) {
      setFileNotice(reason instanceof Error ? reason.message : String(reason));
    }
  }

  return (
    <div className="modal-backdrop">
      <div className="modal settings-modal" role="dialog" aria-modal="true" aria-label="设置">
        <header className="modal-head">
          <div>
            <h2>设置</h2>
            <p>左边选模块，右边改细节。</p>
          </div>
          <button type="button" className="icon-button" onClick={props.onClose} aria-label="关闭">
            ×
          </button>
        </header>

        <div className="settings-layout">
          <nav className="settings-nav" aria-label="设置模块">
            {NAV.map((item) => (
              <button
                type="button"
                key={item.id}
                className={`settings-nav-item ${active === item.id ? 'active' : ''}`}
                onClick={() => setActive(item.id)}
                aria-current={active === item.id ? 'page' : undefined}
              >
                <strong>{item.label}</strong>
                <span>{item.hint}</span>
              </button>
            ))}
          </nav>

          <div className="settings-pane">
            {active === 'persona' ? (
              <>
                <section className="form-section">
                  <h3>他是谁</h3>
                  <div className="field-grid">
                    <label className="field">
                      <span>AI 名字</span>
                      <input
                        value={form.aiName}
                        onChange={(event) => props.onFormChange({ aiName: event.target.value })}
                        placeholder="例如：沈砚"
                      />
                    </label>
                    <label className="field">
                      <span>你对他的昵称（可选）</span>
                      <input
                        value={form.aiNickname}
                        onChange={(event) => props.onFormChange({ aiNickname: event.target.value })}
                        placeholder="例如：砚"
                      />
                    </label>
                    <label className="field">
                      <span>关系</span>
                      <select
                        value={form.relationship}
                        onChange={(event) =>
                          props.onFormChange({
                            relationship: event.target.value as LabSettings['relationship'],
                          })
                        }
                      >
                        <option value="couple">情侣</option>
                        <option value="friend">朋友</option>
                        <option value="family">家人</option>
                        <option value="mentor">导师</option>
                        <option value="custom">自定义</option>
                      </select>
                    </label>
                    <label className="field">
                      <span>年龄感</span>
                      <input value="21–27（人设内固定）" readOnly />
                    </label>
                    {form.relationship === 'family' ? (
                      <>
                        <label className="field">
                          <span>他该叫你什么</span>
                          <select
                            value={form.familyRole}
                            onChange={(event) =>
                              props.onFormChange({
                                familyRole: event.target.value as LabSettings['familyRole'],
                              })
                            }
                          >
                            <option value="unspecified">不指定（用“你”或名字）</option>
                            {familyRolesFor(form.userGender).map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                            <option value="custom">自定义</option>
                          </select>
                        </label>
                        {form.familyRole === 'custom' ? (
                          <label className="field">
                            <span>自定义称呼</span>
                            <input
                              value={form.familyAddress}
                              onChange={(event) =>
                                props.onFormChange({ familyAddress: event.target.value })
                              }
                              placeholder="例如：阿姐"
                              maxLength={12}
                            />
                          </label>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                  {form.relationship === 'family' ? (
                    <p className="hint">
                      称呼选项按“关于你”里的性别筛选；性别不填或选“无性别”时给全部。只影响称呼，不改关系，也不会变成恋爱设定。
                    </p>
                  ) : null}
                </section>

                <section className="form-section">
                  <h3>他怎么称呼你</h3>
                  <div className="field-grid">
                    <label className="field">
                      <span>你的名字（可选）</span>
                      <input
                        value={form.userName}
                        onChange={(event) => props.onFormChange({ userName: event.target.value })}
                        placeholder="例如：小六"
                      />
                    </label>
                    <label className="field">
                      <span>你的昵称（可选）</span>
                      <input
                        value={form.userNickname}
                        onChange={(event) =>
                          props.onFormChange({ userNickname: event.target.value })
                        }
                        placeholder="例如：六六"
                      />
                    </label>
                    <label className="field">
                      <span>称呼偏好</span>
                      <select
                        value={form.addressPreference}
                        onChange={(event) =>
                          props.onFormChange({
                            addressPreference: event.target
                              .value as LabSettings['addressPreference'],
                          })
                        }
                      >
                        <option value="you">默认“你”</option>
                        <option value="name">多用名字</option>
                        <option value="nickname">多用昵称</option>
                        <option value="formal">用“您”</option>
                      </select>
                    </label>
                  </div>
                  <p className="hint">不会每句都叫名字；昵称需要你同意后才会用。</p>
                </section>
              </>
            ) : null}

            {active === 'profile' ? (
              <section className="form-section">
                <h3>关于你（选填）</h3>
                <div className="field-grid">
                  <label className="field">
                    <span>国籍 / 所在地</span>
                    <input
                      value={form.nationality}
                      onChange={(event) => props.onFormChange({ nationality: event.target.value })}
                      placeholder="例如：中国"
                      maxLength={40}
                    />
                  </label>
                  <label className="field">
                    <span>性别</span>
                    <select
                      value={form.userGender}
                      onChange={(event) => {
                        const userGender = event.target.value as LabSettings['userGender'];
                        const keepRole = isFamilyRoleAllowed(form.familyRole, userGender);
                        props.onFormChange({
                          userGender,
                          ...(keepRole
                            ? {}
                            : { familyRole: 'unspecified' as const, familyAddress: '' }),
                        });
                      }}
                    >
                      <option value="unspecified">不填</option>
                      <option value="male">男</option>
                      <option value="female">女</option>
                      <option value="none">无性别</option>
                    </select>
                  </label>
                  <label className="field field-wide">
                    <span>特殊注意事项</span>
                    <textarea
                      value={form.userNotes}
                      onChange={(event) => props.onFormChange({ userNotes: event.target.value })}
                      placeholder="例如：怕吵；被追问会烦；某些话题请先问一句"
                      rows={3}
                      maxLength={500}
                    />
                  </label>
                </div>
                <p className="hint">
                  只用于调整称呼、语气和分寸，不会当话题反复提。聊天里说“叫我某某”会立刻生效；要长期保留，回这里保存一次。
                </p>
                {form.userGender !== 'male' ? (
                  <div className="period-block">
                    <div className="period-head">
                      <h4>经期</h4>
                      <span className="period-tag">可选</span>
                    </div>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={periodEnabled}
                        onChange={(event) =>
                          props.onFormChange({ periodEnabled: event.target.checked })
                        }
                      />
                      <span>启用经期记录与提醒</span>
                    </label>
                    <div className="field-grid">
                      <label className="field">
                        <span>周期长度（天）</span>
                        <input
                          type="number"
                          min={21}
                          max={45}
                          value={form.periodCycleDays}
                          onChange={(event) =>
                            props.onFormChange({
                              periodCycleDays: Math.max(
                                21,
                                Math.min(45, Number(event.target.value) || 28),
                              ),
                            })
                          }
                        />
                      </label>
                      <label className="field">
                        <span>经期持续（天）</span>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={form.periodLengthDays}
                          onChange={(event) =>
                            props.onFormChange({
                              periodLengthDays: Math.max(
                                1,
                                Math.min(10, Number(event.target.value) || 5),
                              ),
                            })
                          }
                        />
                      </label>
                      <label className="field field-wide">
                        <span>最近一次开始日</span>
                        <input
                          type="date"
                          value={form.periodLastStart}
                          max={today}
                          onChange={(event) =>
                            props.onFormChange({ periodLastStart: event.target.value })
                          }
                        />
                      </label>
                    </div>
                    <div className="inline-row period-actions">
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() =>
                          props.onFormChange({ periodEnabled: true, periodLastStart: today })
                        }
                      >
                        今天来了
                      </button>
                      {form.periodLastStart ? (
                        <span className="muted">上次记录：{form.periodLastStart}</span>
                      ) : (
                        <span className="muted">待设定；留空时不会预测</span>
                      )}
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() =>
                          props.onFormChange({
                            periodEnabled: false,
                            periodReminderEnabled: false,
                            periodLastStart: '',
                          })
                        }
                      >
                        清除经期记录
                      </button>
                    </div>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={periodReminder}
                        disabled={!periodEnabled}
                        onChange={(event) =>
                          props.onFormChange({ periodReminderEnabled: event.target.checked })
                        }
                      />
                      <span>提醒与经期关心（预计前 2 天 + 经期每天一次）</span>
                    </label>
                    <p className="hint">
                      预计日期按最近一次开始日 + 周期长度推算，可能前后差几天；仅供参考，不是诊断，也不能作为避孕依据。经期信息会用于主动关心和日历显示。
                    </p>
                  </div>
                ) : null}
              </section>
            ) : null}

            {active === 'model' ? (
              <section className="form-section">
                <h3>模型</h3>
                <label className="field">
                  <span>DeepSeek API Key</span>
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(event) => props.onApiKeyChange(event.target.value)}
                    placeholder={
                      settings.keySource === 'env'
                        ? '由 .env 提供；留空不改'
                        : settings.hasApiKey
                          ? '已保存；留空不修改'
                          : 'sk-...'
                    }
                    autoComplete="off"
                  />
                </label>
                <div className="inline-row">
                  <span className={settings.hasApiKey ? 'ok' : 'muted'}>
                    {settings.keySource === 'env'
                      ? 'Key 来自 .env（每次请求实时读取）'
                      : settings.hasApiKey
                        ? 'Key 已保存（仅本次运行，重启需重填）'
                        : '未配置 Key'}
                  </span>
                  {settings.hasApiKey && settings.keySource !== 'env' ? (
                    <button type="button" className="ghost small" onClick={props.onClearKey}>
                      清除 Key
                    </button>
                  ) : null}
                </div>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={form.demoMode}
                    onChange={(event) => props.onFormChange({ demoMode: event.target.checked })}
                  />
                  <span>演示模式（不调用真实模型）</span>
                </label>
                <label className="field">
                  <span>每日模型预算（元，0 = 不限制）</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={form.dailyBudgetCny}
                    onChange={(event) =>
                      props.onFormChange({
                        dailyBudgetCny: Math.max(
                          0,
                          Math.min(100, Number(event.target.value) || 0),
                        ),
                      })
                    }
                  />
                </label>
                <p className="hint">
                  {settings.keySource === 'env'
                    ? '当前使用 .env 里的 DEEPSEEK_API_KEY；改完 .env 下一次请求立即生效，不需要重启。'
                    : '没有 Key 也能看界面；要真实调性格，关掉演示模式并填入 Key，或把它写进 .env。'}
                </p>
                <UsageSettings />
              </section>
            ) : null}

            {active === 'weather' ? <WeatherSettings /> : null}

            {active === 'appearance' ? (
              <AppearanceSettings theme={props.theme} onChange={props.onThemeChange} />
            ) : null}

            {active === 'patches' ? (
              <section className="form-section">
                <h3>persona patch</h3>
                {activePatches.length === 0 ? (
                  <p className="hint">没有生效中的 patch。打开调试，输入“别老反问”试试。</p>
                ) : (
                  <div className="patch-list">
                    {activePatches.map((patch) => (
                      <div className="patch-row" key={patch.id}>
                        <div>
                          <strong>{patch.title}</strong>
                          <p>{patch.rules.length} 条规则</p>
                        </div>
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => props.onRevert(patch.id)}
                        >
                          停用
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {inactivePatches.length > 0 ? (
                  <>
                    <p className="hint">已停用（文件还在，可重新启用）：</p>
                    <div className="patch-list">
                      {inactivePatches.map((patch) => (
                        <div className="patch-row" key={patch.id}>
                          <div>
                            <strong>{patch.title}</strong>
                            <p>{patch.rules.length} 条规则 · 已停用</p>
                          </div>
                          <button
                            type="button"
                            className="ghost small"
                            onClick={() => props.onActivate(patch.id)}
                          >
                            重新启用
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                ) : null}
              </section>
            ) : null}

            {active === 'learning' ? <LearningSettings /> : null}

            {active === 'memory' ? (
              <MemorySettings form={form} onFormChange={props.onFormChange} />
            ) : null}

            {active === 'debug' ? (
              <section className="form-section">
                <h3>调试版本</h3>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={form.feedbackEnabled}
                    onChange={(event) =>
                      props.onFormChange({ feedbackEnabled: event.target.checked })
                    }
                  />
                  <span>显示聊天反馈（像 / 一般 / 不像）</span>
                </label>
                <p className="hint">
                  打开后，AI 消息下会出现反馈按钮；关闭后不显示，但磨合里已有的经验仍会生效。
                </p>
              </section>
            ) : null}

            {active === 'debug' ? (
              <section className="form-section">
                <h3>调试入口</h3>
                <label className="field">
                  <span>安全词（可选）</span>
                  <input
                    value={form.safeWord}
                    onChange={(event) => props.onFormChange({ safeWord: event.target.value })}
                    placeholder="例如：今天不演了"
                  />
                </label>
                <p className="hint">
                  在聊天中“完全等于”这个词时，会本地打开调试，不会发给模型。也可以按 Ctrl+Shift+D。
                </p>
              </section>
            ) : null}

            {active === 'files' ? (
              <section className="form-section">
                <h3>文件与数据</h3>
                <p className="path-line" title={personaPath}>
                  {personaPath}
                </p>
                <p className="hint">
                  数据目录：{dataDir || '（未知）'}。patch 会写到 config/persona-patches/，不会改 persona.md。
                </p>
                <div className="file-actions">
                  <button type="button" className="ghost small" onClick={() => void backup()} disabled={fileBusy}>
                    {fileBusy ? '处理中…' : '立即备份'}
                  </button>
                  <button type="button" className="ghost small" onClick={() => void exportBundle()} disabled={fileBusy}>
                    导出 JSON
                  </button>
                  <button type="button" className="ghost small" onClick={() => void openDataDir()}>
                    打开数据目录
                  </button>
                  <button type="button" className="ghost small danger" onClick={() => void clearChat()} disabled={fileBusy}>
                    清空聊天记录
                  </button>
                </div>
                <p className="hint">
                  备份写到 data/backups/，不含 .env/Key 和日志；导出包含聊天、记忆卡片、任务、日程、日历和设置（不含 Key）。
                </p>
                {fileNotice ? <p className="path-line file-notice">{fileNotice}</p> : null}
              </section>
            ) : null}
          </div>
        </div>

        <footer className="modal-foot">
          <span className="hint">
            {active === 'learning'
              ? '磨合里的动作即时生效，不需要保存。'
              : '人设/模型点“保存”；天气/提醒有单独保存，外观即时生效。'}
          </span>
          <div className="modal-foot-right">
            <button type="button" className="ghost" onClick={props.onClose}>
              {active === 'learning' ? '关闭' : '取消'}
            </button>
            {active === 'learning' ? null : (
              <button type="button" className="primary" onClick={props.onSave} disabled={saving}>
                {saving ? '保存中…' : '保存'}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
