import path from 'node:path';
import type { AppPreferences, CyclePeriod, LabSettings, WeatherReport } from '../src/shared/types.ts';
import { loadPreferences } from './preferences.ts';
import { ensureWeather, readWeatherCache } from './weather.ts';
import type { ProactiveStore } from './proactive.ts';
import { readJsonFile, writeJsonAtomic } from './json-file.ts';
import { cycleReminders } from './cycle.ts';

const TICK_MS = 20_000;

interface SchedulerOptions {
  dataDir: string;
  configDir: string;
  store: ProactiveStore;
  getSettings: () => LabSettings;
  /** 经期历史；提醒用最近 3–6 次中位数算预计日。 */
  getPeriods: () => CyclePeriod[];
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function localDate(now: Date): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function minutesSinceMidnight(now: Date): number {
  return now.getHours() * 60 + now.getMinutes();
}

function parseTime(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function isRainy(code: number): boolean {
  return (
    (code >= 51 && code <= 67) ||
    (code >= 80 && code <= 82) ||
    (code >= 95 && code <= 99)
  );
}

function sameWeather(a: WeatherReport, b: WeatherReport): boolean {
  return (
    a.today.code === b.today.code &&
    a.today.min === b.today.min &&
    a.today.max === b.today.max &&
    a.today.precipitationProbability === b.today.precipitationProbability &&
    a.current.description === b.current.description
  );
}

function describeToday(report: WeatherReport): string {
  return `今天 ${report.today.min}–${report.today.max}℃，${report.today.description}，降水概率 ${report.today.precipitationProbability}%。现在 ${report.current.temperature}℃。`;
}

export function startScheduler(options: SchedulerOptions): () => void {
  const { dataDir, configDir, store } = options;
  const stateFile = path.join(configDir, 'scheduler-state.json');
  const loaded = readJsonFile<unknown>(stateFile, {});
  const state: Record<string, string> =
    loaded && typeof loaded === 'object' && !Array.isArray(loaded)
      ? (loaded as Record<string, string>)
      : {};

  let running = false;

  function saveState(): void {
    writeJsonAtomic(stateFile, state);
  }

  function done(key: string, date: string): boolean {
    return state[key] === date;
  }

  function mark(key: string, date: string): void {
    state[key] = date;
    saveState();
  }

  async function weatherFor(preferences: AppPreferences, force: boolean): Promise<WeatherReport | null> {
    if (!preferences.weatherEnabled || !preferences.city) return null;
    return ensureWeather(dataDir, preferences.city, 15 * 60 * 1000, force);
  }

  async function run(): Promise<void> {
    if (running) return;
    running = true;
    try {
      const now = new Date();
      const date = localDate(now);
      const minutes = minutesSinceMidnight(now);
      const preferences = loadPreferences(configDir);
      const settings = options.getSettings();

      // 经期提醒/关心只在 8:00–22:00 发，避免半夜吵醒；每个 key 每个本地日只发一次。
      if (minutes >= 8 * 60 && minutes <= 22 * 60) {
        for (const reminder of cycleReminders(settings, options.getPeriods(), now)) {
          if (done(reminder.key, date)) continue;
          store.append('cycle', reminder.text);
          mark(reminder.key, date);
        }
      }

      if (preferences.meals.breakfast.enabled) {
        const at = parseTime(preferences.meals.breakfast.time);
        if (at !== null && minutes >= at && minutes <= at + 2 && !done('meal:breakfast', date)) {
          store.append('meal', `${preferences.meals.breakfast.time} 了，早饭别拖太晚。`);
          mark('meal:breakfast', date);
        }
      }
      if (preferences.meals.lunch.enabled) {
        const at = parseTime(preferences.meals.lunch.time);
        if (at !== null && minutes >= at && minutes <= at + 2 && !done('meal:lunch', date)) {
          store.append('meal', `${preferences.meals.lunch.time} 了，先去吃饭，回来再弄。`);
          mark('meal:lunch', date);
        }
      }
      if (preferences.meals.dinner.enabled) {
        const at = parseTime(preferences.meals.dinner.time);
        if (at !== null && minutes >= at && minutes <= at + 2 && !done('meal:dinner', date)) {
          store.append('meal', `${preferences.meals.dinner.time} 了，晚饭时间。`);
          mark('meal:dinner', date);
        }
      }

      if (
        preferences.weatherAnnounce &&
        minutes >= 7 * 60 + 30 &&
        minutes <= 10 * 60 &&
        !done('weather:morning', date)
      ) {
        const report = await weatherFor(preferences, true);
        if (report) {
          store.append('weather', describeToday(report));
          mark('weather:morning', date);
        }
      }

      if (
        preferences.weatherAnnounce &&
        minutes >= 12 * 60 &&
        minutes <= 12 * 60 + 2 &&
        !done('weather:update:noon', date)
      ) {
        const before = readWeatherCache(dataDir);
        const report = await weatherFor(preferences, true);
        if (report && before && !sameWeather(before, report)) {
          const rainChanged = isRainy(before.today.code) !== isRainy(report.today.code);
          const temperatureChanged =
            Math.abs(before.today.max - report.today.max) >= 3 ||
            Math.abs(before.today.min - report.today.min) >= 3;
          const rainProbabilityChanged =
            Math.abs(before.today.precipitationProbability - report.today.precipitationProbability) >= 30;
          if (rainChanged || temperatureChanged || rainProbabilityChanged) {
            store.append('weather', `天气有变化：${describeToday(report)}`);
          }
        }
        if (report) mark('weather:update:noon', date);
      }

      if (
        preferences.weatherAnnounce &&
        minutes >= 18 * 60 &&
        minutes <= 18 * 60 + 2 &&
        !done('weather:update:evening', date)
      ) {
        const before = readWeatherCache(dataDir);
        const report = await weatherFor(preferences, true);
        if (report && before && !sameWeather(before, report)) {
          const rainChanged = isRainy(before.today.code) !== isRainy(report.today.code);
          const temperatureChanged =
            Math.abs(before.today.max - report.today.max) >= 3 ||
            Math.abs(before.today.min - report.today.min) >= 3;
          if (rainChanged || temperatureChanged) {
            store.append('weather', `天气有变化：${describeToday(report)}`);
          }
        }
        if (report) mark('weather:update:evening', date);
      }
    } catch {
      // 天气/定时失败时静默，不编造。
    } finally {
      running = false;
    }
  }

  void run();
  const timer = setInterval(() => {
    void run();
  }, TICK_MS);
  timer.unref();
  return () => clearInterval(timer);
}
