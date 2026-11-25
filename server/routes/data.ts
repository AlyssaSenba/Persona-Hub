import type http from 'node:http';
import type {
  AppPreferences,
  BackupEntry,
  BackupResult,
  ExportResult,
  LabSettings,
  PublicSettings,
  SettingsSaveInput,
  ThemeSettings,
  UsageSnapshot,
  WeatherPlace,
} from '../../src/shared/types.ts';
import { json } from '../http.ts';
import { SettingsSaveSchema } from '../schemas.ts';
import { parseBody } from '../validation.ts';

export interface DataRouteContext {
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
  loadSettings: () => LabSettings;
  saveSettings: (input: SettingsSaveInput) => LabSettings;
  publicSettings: (settings: LabSettings) => PublicSettings;
  resetOnboarding: () => void;
  clearApiKey: () => void;
  getPersonaText: () => { text: string; path: string };
  loadPreferences: () => AppPreferences;
  savePreferences: (value: unknown) => AppPreferences;
  usageSnapshot: () => UsageSnapshot;
  backupData: () => BackupResult;
  listBackups: () => BackupEntry[];
  stageRestore: (name: string) => { name: string; requestedAt: string };
  exportData: () => ExportResult;
  openDataDir: () => void;
  /** 只允许数据目录内的路径；文件会定位选中，目录直接打开。 */
  openPath: (target: string) => { ok: boolean; path: string };
  searchPlaces: (query: string) => Promise<unknown>;
  ensureWeather: (city: WeatherPlace, maxAgeMs: number, force: boolean) => Promise<unknown>;
}


/** 设置/偏好/主题/天气/用量/备份导出：与聊天/外语无关的“数据层”路由。 */
export async function handleDataRoute(
  ctx: DataRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;

  if (method === 'POST' && p === '/api/backup') {
    json(res, 200, ctx.backupData());
    return true;
  }
  if (method === 'GET' && p === '/api/backups') {
    json(res, 200, { backups: ctx.listBackups() });
    return true;
  }
  if (method === 'POST' && p === '/api/backup/restore') {
    const input = (await ctx.readBody(req)) as { name?: unknown };
    try {
      const marker = ctx.stageRestore(String(input.name ?? ''));
      json(res, 200, { ok: true, ...marker, restartRequired: true });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'GET' && p === '/api/export') {
    json(res, 200, ctx.exportData());
    return true;
  }
  if (method === 'POST' && p === '/api/open-data') {
    ctx.openDataDir();
    json(res, 200, { ok: true });
    return true;
  }
  if (method === 'POST' && p === '/api/open-path') {
    const body = (await ctx.readBody(req)) as { path?: unknown };
    const target = String(body?.path ?? '').trim();
    if (!target) {
      json(res, 400, { error: '缺少要打开的路径。' });
      return true;
    }
    try {
      json(res, 200, ctx.openPath(target));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'GET' && p === '/api/settings') {
    json(res, 200, ctx.publicSettings(ctx.loadSettings()));
    return true;
  }
  if (method === 'GET' && p === '/api/usage') {
    json(res, 200, ctx.usageSnapshot());
    return true;
  }
  if (method === 'POST' && p === '/api/settings') {
    const body = parseBody<SettingsSaveInput>(SettingsSaveSchema, await ctx.readBody(req));
    json(res, 200, ctx.publicSettings(ctx.saveSettings(body)));
    return true;
  }
  if (method === 'POST' && p === '/api/onboarding/reset') {
    ctx.resetOnboarding();
    json(res, 200, ctx.publicSettings(ctx.loadSettings()));
    return true;
  }
  if (method === 'POST' && p === '/api/clear-key') {
    ctx.clearApiKey();
    json(res, 200, ctx.publicSettings(ctx.loadSettings()));
    return true;
  }
  if (method === 'GET' && p === '/api/persona') {
    json(res, 200, ctx.getPersonaText());
    return true;
  }
  if (method === 'GET' && p === '/api/preferences') {
    json(res, 200, ctx.loadPreferences());
    return true;
  }
  if (method === 'POST' && p === '/api/preferences') {
    const body = await ctx.readBody(req);
    json(res, 200, ctx.savePreferences(body));
    return true;
  }
  if (method === 'POST' && p === '/api/appearance') {
    const body = (await ctx.readBody(req)) as Partial<ThemeSettings>;
    const preferences = ctx.loadPreferences();
    const saved = ctx.savePreferences({ ...preferences, theme: body });
    json(res, 200, saved.theme);
    return true;
  }
  if (method === 'GET' && p === '/api/weather/search') {
    json(res, 200, { places: await ctx.searchPlaces(url.searchParams.get('q') ?? '') });
    return true;
  }
  if (method === 'GET' && p === '/api/weather') {
    const preferences = ctx.loadPreferences();
    if (!preferences.weatherEnabled || !preferences.city) {
      json(res, 200, { report: null });
      return true;
    }
    const report = await ctx.ensureWeather(
      preferences.city,
      15 * 60 * 1000,
      url.searchParams.get('force') === '1',
    );
    json(res, 200, { report });
    return true;
  }

  return false;
}
