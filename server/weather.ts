import fs from 'node:fs';
import path from 'node:path';
import type { WeatherDay, WeatherHour, WeatherNow, WeatherPlace, WeatherReport } from '../src/shared/types.ts';

const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const NETWORK_TIMEOUT_MS = 8000;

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

const REGION_PREFIXES = [
  '内蒙古',
  '黑龙江',
  '北京',
  '上海',
  '天津',
  '重庆',
  '河北',
  '山西',
  '辽宁',
  '吉林',
  '江苏',
  '浙江',
  '安徽',
  '福建',
  '江西',
  '山东',
  '河南',
  '湖北',
  '湖南',
  '广东',
  '海南',
  '四川',
  '贵州',
  '云南',
  '陕西',
  '甘肃',
  '青海',
  '广西',
  '西藏',
  '宁夏',
  '新疆',
  '香港',
  '澳门',
  '台湾',
];

/** Open-Meteo 对“海南陵水”这种省+市写法常返回空；退回“陵水”再搜一次。 */
function searchCandidates(query: string): string[] {
  const name = query.trim();
  if (!name) return [];
  const candidates: string[] = [];
  for (const prefix of REGION_PREFIXES) {
    if (!name.startsWith(prefix) || name.length <= prefix.length) continue;
    const rest = name
      .slice(prefix.length)
      .replace(/^(省|市|自治区|壮族自治区|回族自治区|维吾尔自治区)/, '')
      .trim();
    if (rest && rest !== name && !candidates.includes(rest)) candidates.push(rest);
  }
  if (!candidates.includes(name)) candidates.push(name);
  const withoutSuffix = name.replace(/(省|市|县|区|自治县|自治州)$/, '').trim();
  if (withoutSuffix && withoutSuffix !== name && !candidates.includes(withoutSuffix)) {
    candidates.push(withoutSuffix);
  }
  return candidates;
}

async function geocode(query: string): Promise<WeatherPlace[]> {
  const url = new URL(GEOCODE_URL);
  url.searchParams.set('name', query);
  url.searchParams.set('count', '6');
  url.searchParams.set('language', 'zh');
  url.searchParams.set('format', 'json');
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS) });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new Error('搜索超时，请检查网络后重试。');
    }
    throw new Error('搜索失败，请检查网络后重试。');
  }
  if (!response.ok) throw new Error(`天气定位失败（HTTP ${response.status}）`);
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

export async function searchPlaces(dataDir: string, query: string): Promise<WeatherPlace[]> {
  const raw = query.trim();
  if (!raw) return [];
  const candidates = searchCandidates(raw);
  const cache = readPlacesCache(dataDir);
  for (const candidate of candidates) {
    const cached = cache[candidate];
    if (cached?.length) return cached;
  }

  const seen = new Set<string>();
  let lastError: Error | null = null;
  for (const candidate of candidates) {
    let places: WeatherPlace[];
    try {
      places = await geocodeWithRetry(candidate);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      continue;
    }
    const fresh = places.filter((place) => {
      const key = `${place.latitude},${place.longitude}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (fresh.length) {
      cache[raw] = fresh;
      for (const item of candidates) cache[item] = fresh;
      writePlacesCache(dataDir, cache);
      return fresh;
    }
  }
  if (lastError) throw lastError;
  return [];
}

async function geocodeWithRetry(query: string): Promise<WeatherPlace[]> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await geocode(query);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  }
  throw lastError ?? new Error('搜索失败，请稍后重试。');
}

export function placesCacheFile(dataDir: string): string {
  return path.join(dataDir, 'cache', 'places.json');
}

export function readPlacesCache(dataDir: string): Record<string, WeatherPlace[]> {
  try {
    const file = placesCacheFile(dataDir);
    if (!fs.existsSync(file)) return {};
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, WeatherPlace[]>) : {};
  } catch {
    return {};
  }
}

function writePlacesCache(dataDir: string, cache: Record<string, WeatherPlace[]>): void {
  try {
    const file = placesCacheFile(dataDir);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(cache, null, 2)}\n`, 'utf8');
  } catch {
    // 缓存写失败不影响搜索。
  }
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

  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS) });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new Error('天气请求超时，请稍后重试。');
    }
    throw new Error('天气请求失败，请检查网络后重试。');
  }
  if (!response.ok) throw new Error(`天气请求失败（HTTP ${response.status}）`);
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

  // Open-Meteo 的 hourly.time 是“城市本地时间、无时区”；用接口返回的
  // current.time 做字符串定位，不能拿服务器本机 Date.now() 去比较。
  const startIndex = Math.max(
    0,
    data.hourly.time.findIndex((time) => time >= data.current.time),
  );
  const hourly: WeatherHour[] = data.hourly.time
    .slice(startIndex, startIndex + 8)
    .map((time, offset) => {
      const index = startIndex + offset;
      return {
        time,
        temperature: Math.round(data.hourly.temperature_2m[index] ?? 0),
        code: data.hourly.weather_code[index] ?? 0,
        description: describeWeather(data.hourly.weather_code[index] ?? 0),
        precipitationProbability: Math.round(data.hourly.precipitation_probability[index] ?? 0),
      };
    });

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

/** 失败后 60 秒内不再重试，避免离线时每条聊天都先等满 8 秒超时。 */
const failedUntil = new Map<string, number>();

function placeKey(place: WeatherPlace): string {
  return `${place.latitude.toFixed(3)},${place.longitude.toFixed(3)}`;
}

export async function ensureWeather(
  dataDir: string,
  place: WeatherPlace,
  maxAgeMs = 15 * 60 * 1000,
  force = false,
): Promise<WeatherReport | null> {
  const cached = readWeatherCache(dataDir);
  const same = Boolean(cached && samePlace(cached.place, place));
  const fresh = same && Date.now() - new Date(cached!.fetchedAt).getTime() < maxAgeMs;
  if (cached && same && fresh && !force) return cached;

  const key = placeKey(place);
  if (!force && (failedUntil.get(key) ?? 0) > Date.now()) {
    return same ? cached : null;
  }

  try {
    const report = await fetchWeather(place);
    writeWeatherCache(dataDir, report);
    failedUntil.delete(key);
    return report;
  } catch {
    failedUntil.set(key, Date.now() + 60_000);
    return same ? cached : null;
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
