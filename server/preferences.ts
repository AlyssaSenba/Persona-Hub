import fs from 'node:fs';
import path from 'node:path';
import type {
  AccentId,
  AppPreferences,
  MealReminder,
  ThemeSettings,
  WeatherPlace,
} from '../src/shared/types.ts';

const DEFAULT_MEALS: AppPreferences['meals'] = {
  breakfast: { enabled: true, time: '07:30' },
  lunch: { enabled: true, time: '12:00' },
  dinner: { enabled: true, time: '17:30' },
};

export const DEFAULT_PREFERENCES: AppPreferences = {
  city: null,
  weatherEnabled: true,
  weatherAnnounce: true,
  networkNotify: true,
  theme: { mode: 'dark', accent: 'amber' },
  meals: DEFAULT_MEALS,
};

const ACCENT_IDS: AccentId[] = ['amber', 'ocean', 'sage', 'rose', 'lilac', 'coral'];

function normalizeTheme(value: unknown): ThemeSettings {
  const theme = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    mode: theme.mode === 'light' ? 'light' : 'dark',
    accent: ACCENT_IDS.includes(theme.accent as AccentId) ? (theme.accent as AccentId) : 'amber',
  };
}

function normalizePlace(value: unknown): WeatherPlace | null {
  if (!value || typeof value !== 'object') return null;
  const place = value as Record<string, unknown>;
  const name = String(place.name ?? '').trim();
  const latitude = Number(place.latitude);
  const longitude = Number(place.longitude);
  if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return {
    name: name.slice(0, 80),
    latitude,
    longitude,
    ...(place.country ? { country: String(place.country).slice(0, 80) } : {}),
    ...(place.admin1 ? { admin1: String(place.admin1).slice(0, 80) } : {}),
  };
}

function normalizeMeal(value: unknown, fallback: MealReminder): MealReminder {
  if (!value || typeof value !== 'object') return fallback;
  const meal = value as Record<string, unknown>;
  const time = String(meal.time ?? fallback.time).trim();
  return {
    enabled: typeof meal.enabled === 'boolean' ? meal.enabled : fallback.enabled,
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : fallback.time,
  };
}

export function normalizePreferences(value: unknown): AppPreferences {
  const input = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const meals = (input.meals && typeof input.meals === 'object'
    ? input.meals
    : {}) as Record<string, unknown>;
  return {
    city: normalizePlace(input.city),
    weatherEnabled: typeof input.weatherEnabled === 'boolean' ? input.weatherEnabled : true,
    weatherAnnounce: typeof input.weatherAnnounce === 'boolean' ? input.weatherAnnounce : true,
    networkNotify: typeof input.networkNotify === 'boolean' ? input.networkNotify : true,
    theme: normalizeTheme(input.theme),
    meals: {
      breakfast: normalizeMeal(meals.breakfast, DEFAULT_MEALS.breakfast),
      lunch: normalizeMeal(meals.lunch, DEFAULT_MEALS.lunch),
      dinner: normalizeMeal(meals.dinner, DEFAULT_MEALS.dinner),
    },
  };
}

export function preferencesFile(configDir: string): string {
  return path.join(configDir, 'preferences.json');
}

export function loadPreferences(configDir: string): AppPreferences {
  try {
    const file = preferencesFile(configDir);
    if (!fs.existsSync(file)) return normalizePreferences(DEFAULT_PREFERENCES);
    return normalizePreferences(JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')));
  } catch {
    return normalizePreferences(DEFAULT_PREFERENCES);
  }
}

export function savePreferences(configDir: string, value: unknown): AppPreferences {
  const next = normalizePreferences(value);
  fs.mkdirSync(configDir, { recursive: true });
  fs.writeFileSync(preferencesFile(configDir), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}
