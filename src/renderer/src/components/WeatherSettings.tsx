import { useEffect, useState } from 'react';
import type {
  AppPreferences,
  MealReminder,
  WeatherPlace,
  WeatherReport,
} from '@shared/types';

const MEAL_LABELS: Array<{ key: keyof AppPreferences['meals']; label: string }> = [
  { key: 'breakfast', label: '早饭' },
  { key: 'lunch', label: '午饭' },
  { key: 'dinner', label: '晚饭' },
];

export function WeatherSettings() {
  const [preferences, setPreferences] = useState<AppPreferences | null>(null);
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<WeatherPlace[]>([]);
  const [weather, setWeather] = useState<WeatherReport | null>(null);
  const [busy, setBusy] = useState<'load' | 'search' | 'save' | 'weather' | ''>('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    setBusy('load');
    Promise.all([window.lab.getPreferences(), window.lab.getWeather()])
      .then(([next, report]) => {
        if (!mounted) return;
        setPreferences(next);
        setWeather(report);
      })
      .catch((reason: unknown) => {
        if (!mounted) return;
        setError(reason instanceof Error ? reason.message : String(reason));
      })
      .finally(() => {
        if (mounted) setBusy('');
      });
    return () => {
      mounted = false;
    };
  }, []);

  function updateMeal(key: keyof AppPreferences['meals'], patch: Partial<MealReminder>): void {
    setPreferences((current) => {
      if (!current) return current;
      return {
        ...current,
        meals: {
          ...current.meals,
          [key]: { ...current.meals[key], ...patch },
        },
      };
    });
  }

  async function search(): Promise<void> {
    const name = query.trim();
    if (!name) return;
    setBusy('search');
    setError('');
    try {
      const found = await window.lab.searchPlaces(name);
      setPlaces(found);
      if (!found.length) setError('没找到这个城市，换个写法试试。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  async function save(): Promise<void> {
    if (!preferences) return;
    setBusy('save');
    setError('');
    setNotice('');
    try {
      const saved = await window.lab.savePreferences(preferences);
      setPreferences(saved);
      setWeather(await window.lab.getWeather(true));
      setNotice('天气与提醒设置已保存。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  async function refreshWeather(): Promise<void> {
    setBusy('weather');
    setError('');
    try {
      setWeather(await window.lab.getWeather(true));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  if (!preferences) {
    return (
      <section className="form-section">
        <h3>天气与提醒</h3>
        <p className="hint">{busy === 'load' ? '读取设置…' : '设置读取失败。'}</p>
        {error ? <p className="inline-error">{error}</p> : null}
      </section>
    );
  }

  return (
    <section className="form-section">
      <h3>天气与提醒</h3>
      <p className="hint">
        城市只由你手动搜索并选择；不会读取 IP 或系统定位。改完点下面的「保存天气设置」。
      </p>

      <div className="field-grid">
        <label className="field">
          <span>城市</span>
          <div className="inline-field">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void search();
                }
              }}
              placeholder="输入城市名后点搜索"
            />
            <button type="button" className="ghost small" onClick={() => void search()} disabled={busy === 'search'}>
              {busy === 'search' ? '搜索中…' : '搜索'}
            </button>
          </div>
        </label>
        <label className="field">
          <span>当前选择</span>
          <input value={preferences.city?.name ?? '未选择（不会自动定位）'} readOnly />
        </label>
      </div>

      {places.length ? (
        <div className="place-list">
          {places.map((place) => (
            <button
              type="button"
              key={`${place.latitude},${place.longitude}`}
              className="place-item"
              onClick={() => {
                setPreferences({ ...preferences, city: place });
                setPlaces([]);
                setNotice('已选择城市，记得保存。');
              }}
            >
              {place.name}
              {place.admin1 ? ` · ${place.admin1}` : ''}
              {place.country ? ` · ${place.country}` : ''}
            </button>
          ))}
        </div>
      ) : null}

      <div className="prefs-toggles">
        <label className="checkbox">
          <input
            type="checkbox"
            checked={preferences.weatherEnabled}
            onChange={(event) =>
              setPreferences({ ...preferences, weatherEnabled: event.target.checked })
            }
          />
          <span>允许查天气（需要城市）</span>
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={preferences.weatherAnnounce}
            onChange={(event) =>
              setPreferences({ ...preferences, weatherAnnounce: event.target.checked })
            }
          />
          <span>早上/变化时主动播报</span>
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={preferences.networkNotify}
            onChange={(event) =>
              setPreferences({ ...preferences, networkNotify: event.target.checked })
            }
          />
          <span>网络断/恢复时播报</span>
        </label>
      </div>

      <div className="meal-grid">
        {MEAL_LABELS.map(({ key, label }) => (
          <div className="meal-row" key={key}>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={preferences.meals[key].enabled}
                onChange={(event) => updateMeal(key, { enabled: event.target.checked })}
              />
              <span>{label}</span>
            </label>
            <input
              type="time"
              value={preferences.meals[key].time}
              onChange={(event) => updateMeal(key, { time: event.target.value })}
              disabled={!preferences.meals[key].enabled}
            />
          </div>
        ))}
      </div>

      <div className="prefs-actions">
        <button type="button" className="primary small" onClick={() => void save()} disabled={busy === 'save'}>
          {busy === 'save' ? '保存中…' : '保存天气设置'}
        </button>
        <button type="button" className="ghost small" onClick={() => void refreshWeather()} disabled={busy === 'weather'}>
          {busy === 'weather' ? '刷新中…' : '刷新天气'}
        </button>
        {preferences.city ? (
          <button
            type="button"
            className="ghost small"
            onClick={() => {
              setPreferences({ ...preferences, city: null });
              setWeather(null);
            }}
          >
            清除城市
          </button>
        ) : null}
      </div>

      {weather ? (
        <p className="hint">
          现在 {weather.current.temperature}℃，{weather.current.description}；今天{' '}
          {weather.today.min}–{weather.today.max}℃，降水概率 {weather.today.precipitationProbability}%。
        </p>
      ) : (
        <p className="hint">还没有天气数据；选城市并保存后，会在早上或手动刷新时获取。</p>
      )}
      {notice ? <p className="hint">{notice}</p> : null}
      {error ? <p className="inline-error">{error}</p> : null}
    </section>
  );
}
