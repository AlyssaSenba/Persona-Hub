import type { ThemeSettings } from '../theme';
import { ACCENTS } from '../theme';

interface Props {
  theme: ThemeSettings;
  onChange: (theme: ThemeSettings) => void;
}

export function AppearanceSettings({ theme, onChange }: Props) {
  const current = ACCENTS.find((option) => option.id === theme.accent) ?? ACCENTS[0];

  return (
    <section className="form-section appearance-section">
      <h3>外观</h3>
      <p className="hint">主题色和亮/暗只影响主窗口；桌宠气泡保持深色，避免在桌面上太跳。</p>

      <div className="appearance-group">
        <span className="appearance-label">页面</span>
        <div className="segmented">
          <button
            type="button"
            className={theme.mode === 'dark' ? 'active' : ''}
            onClick={() => onChange({ ...theme, mode: 'dark' })}
            aria-pressed={theme.mode === 'dark'}
          >
            暗色
          </button>
          <button
            type="button"
            className={theme.mode === 'light' ? 'active' : ''}
            onClick={() => onChange({ ...theme, mode: 'light' })}
            aria-pressed={theme.mode === 'light'}
          >
            亮色
          </button>
        </div>
      </div>

      <div className="appearance-group">
        <span className="appearance-label">主题色</span>
        <div className="accent-grid">
          {ACCENTS.map((option) => (
            <button
              type="button"
              key={option.id}
              className={`accent-option ${theme.accent === option.id ? 'active' : ''}`}
              onClick={() => onChange({ ...theme, accent: option.id })}
              aria-pressed={theme.accent === option.id}
              title={option.label}
            >
              <span className="accent-dot" style={{ background: option.color }} />
              <span>{option.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="appearance-preview" data-preview>
        <div className="appearance-preview-head">
          <span>预览</span>
          <span>
            {theme.mode === 'dark' ? '暗色' : '亮色'} · {current.label}
          </span>
        </div>
        <p className="appearance-preview-text">日常聊天是主页面；换主题只改外观，不改人设。</p>
        <div className="appearance-preview-actions">
          <span className="appearance-preview-pill">主色</span>
          <span className="appearance-preview-pill ghost">次色</span>
        </div>
      </div>

      <button
        type="button"
        className="ghost small"
        onClick={() => onChange({ mode: 'dark', accent: 'amber' })}
      >
        恢复默认（暗色 · 琥珀金）
      </button>
    </section>
  );
}
