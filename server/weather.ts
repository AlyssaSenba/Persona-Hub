import fs from 'node:fs';
import path from 'node:path';
import type { WeatherDay, WeatherHour, WeatherNow, WeatherPlace, WeatherReport } from '../src/shared/types.ts';

const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

const WEATHER_CODES: Record<number, string> = {
  0: '晴',
  1: '大致晴朗',
  2: '多云',
  3: '阴',
  45: '雾',
  48: '雾凇',
  51: '小毛毛雨',
  53: '毛毛雨',
  55: '大毛毛雨',
  56: '冻毛毛雨',
  57: '强冻毛毛雨',
  61: '小雨',
  63: '中雨',
  65: '大雨',
  66: '冻雨',
  67: '强冻雨',
  71: '小雪',
  73: '中雪',
  75: '大雪',
  77: '雪粒',
  80: '小阵雨',
  81: '阵雨',
  82: '强阵雨',
  85: '小阵雪',
  86: '强阵雪',
  95: '雷雨',
  96: '雷雨伴冰雹',
  99: '强雷雨伴冰雹',
};

export function describeWeather(code: number): string {
  return WEATHER_CODES[code] ?? '未知天气';
}

export async function searchPlaces(query: string): Promise<WeatherPlace[]> {
  const name = query.trim();
  if (!name) return [];
  const url = new URL(GEOCODE_URL);
  url.searchParams.set('name', name);
  url.searchParams.set('count', '6');
  url.searchParams.set('language', 'zh');
  url.searchParams.set('format', 'json');
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`天气定位失败（${response.status}）`);
  const data = (await response.json()) as {
    results?: Array<{
      name: string;
      latitude: number;
      longitude: number;
      country?: string;
      admin1?: string;
    }>;
  };
  return (data.results ?? []).map((place) => ({
    name: place.name,
    latitude: place.latitude,
    longitude: place.longitude,
    ...(place.country ? { country: place.country } : {}),
    ...(place.admin1 ? { admin1: place.admin1 } : {}),
  }));
}

export async function fetchWeather(place: WeatherPlace): Promise<WeatherReport> {
  const url = new URL(FORECAST_URL);
  url.searchParams.set('latitude', String(place.latitude));
  url.searchParams.set('longitude', String(place.longitude));
  url.searchParams.set(
    'current',
    'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day',
  );
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
  );
  url.searchParams.set('hourly', 'temperature_2m,weather_code,precipitation_probability');
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', '2');

  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`天气请求失败（${response.status}）`);
  const data = (await response.json()) as {
    current: {
      time: string;
      temperature_2m: number;
      apparent_temperature: number;
      relative_humidity_2m: number;
      weather_code: number;
      wind_speed_10m: number;
      is_day: number;
    };
    daily: {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max: number[];
      sunrise: string[];
      sunset: string[];
    };
    hourly: {
      time: string[];
      temperature_2m: number[];
      weather_code: number[];
      precipitation_probability: number[];
    };
  };

  const current: WeatherNow = {
    temperature: Math.round(data.current.temperature_2m),
    apparent: Math.round(data.current.apparent_temperature),
    humidity: Math.round(data.current.relative_humidity_2m),
    wind: Math.round(data.current.wind_speed_10m),
    code: data.current.weather_code,
    description: describeWeather(data.current.weather_code),
    isDay: data.current.is_day === 1,
  };

  const today: WeatherDay = {
    date: data.daily.time[0] ?? '',
    min: Math.round(data.daily.temperature_2m_min[0] ?? 0),
    max: Math.round(data.daily.temperature_2m_max[0] ?? 0),
    code: data.daily.weather_code[0] ?? 0,
    description: describeWeather(data.daily.weather_code[0] ?? 0),
    precipitationProbability: Math.round(data.daily.precipitation_probability_max[0] ?? 0),
    ...(data.daily.sunrise[0] ? { sunrise: data.daily.sunrise[0] } : {}),
    ...(data.daily.sunset[0] ? { sunset: data.daily.sunset[0] } : {}),
  };

  const now = Date.now();
  const hourly: WeatherHour[] = data.hourly.time
    .map((time, index) => ({
      time,
      temperature: Math.round(data.hourly.temperature_2m[index] ?? 0),
      code: data.hourly.weather_code[index] ?? 0,
      description: describeWeather(data.hourly.weather_code[index] ?? 0),
      precipitationProbability: Math.round(data.hourly.precipitation_probability[index] ?? 0),
    }))
    .filter((item) => new Date(item.time).getTime() >= now - 30 * 60 * 1000)
    .slice(0, 8);

  return {
    place,
    fetchedAt: new Date().toISOString(),
    current,
    today,
    hourly,
  };
}

export function weatherCacheFile(dataDir: string): string {
  return path.join(dataDir, 'cache', 'weather.json');
}

export function readWeatherCache(dataDir: string): WeatherReport | null {
  try {
    const file = weatherCacheFile(dataDir);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as WeatherReport;
  } catch {
    return null;
  }
}

export function writeWeatherCache(dataDir: string, report: WeatherReport): void {
  const file = weatherCacheFile(dataDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
}

function samePlace(a: WeatherPlace | null, b: WeatherPlace | null): boolean {
  if (!a || !b) return false;
  return (
    Math.abs(a.latitude - b.latitude) < 0.001 &&
    Math.abs(a.longitude - b.longitude) < 0.001
  );
}

export async function ensureWeather(
  dataDir: string,
  place: WeatherPlace,
  maxAgeMs = 15 * 60 * 1000,
  force = false,
): Promise<WeatherReport | null> {
  const cached = readWeatherCache(dataDir);
  const fresh =
    cached &&
    samePlace(cached.place, place) &&
    Date.now() - new Date(cached.fetchedAt).getTime() < maxAgeMs;
  if (cached && samePlace(cached.place, place) && fresh && !force) return cached;

  try {
    const report = await fetchWeather(place);
    writeWeatherCache(dataDir, report);
    return report;
  } catch {
    return cached && samePlace(cached.place, place) ? cached : null;
  }
}

export function weatherPrompt(weather: WeatherReport): string[] {
  const { current, today, place } = weather;
  const updated = new Date(weather.fetchedAt).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const nextHours = weather.hourly
    .slice(0, 4)
    .map((hour) => `${hour.time.slice(11, 16)} ${hour.temperature}℃ ${hour.description}`)
    .join('；');
  return [
    '【当前天气】',
    `- 城市：${place.name}；数据更新于 ${updated}。`,
    `- 现在 ${current.temperature}℃，${current.description}，体感 ${current.apparent}℃，湿度 ${current.humidity}%，风速 ${current.wind} km/h。`,
    `- 今天 ${today.min}–${today.max}℃，${today.description}，降水概率 ${today.precipitationProbability}%。`,
    ...(nextHours ? [`- 接下来几小时：${nextHours}。`] : []),
    '- 只按上面的真实数据回答天气；不要编造未给出的预警、空气质量或未来天气。',
    '',
  ];
}
