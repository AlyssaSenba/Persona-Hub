import type { ProactiveStore } from './proactive.ts';
import { loadPreferences } from './preferences.ts';

const INTERVAL_MS = 30_000;
const PROBE_URL = process.env.PERSONA_NETWORK_PROBE ?? 'https://www.baidu.com/';

interface NetworkOptions {
  configDir: string;
  store: ProactiveStore;
}

/**
 * 30 秒探一次公网；连续 2 次失败才算断。
 * 只在“在线→断”或“断→恢复”时写主动消息；启动时的初始状态不播报。
 */
export function startNetworkMonitor(options: NetworkOptions): () => void {
  const { configDir, store } = options;
  let online: boolean | null = null;
  let failures = 0;
  let running = false;
  let offlineAnnounced = false;

  async function probe(): Promise<void> {
    if (running) return;
    running = true;
    try {
      await fetch(PROBE_URL, {
        method: 'HEAD',
        cache: 'no-store',
        redirect: 'follow',
        signal: AbortSignal.timeout(5000),
      });
      failures = 0;
      const wasAnnouncedOffline = online === false && offlineAnnounced;
      online = true;
      offlineAnnounced = false;
      if (wasAnnouncedOffline && loadPreferences(configDir).networkNotify) {
        store.append('network', '网恢复了。');
      }
    } catch {
      failures += 1;
      if (failures >= 2 && online !== false) {
        const wasOnline = online === true;
        online = false;
        if (wasOnline && loadPreferences(configDir).networkNotify) {
          store.append('network', '网断了。');
          offlineAnnounced = true;
        }
      }
    } finally {
      running = false;
    }
  }

  void probe();
  const timer = setInterval(() => {
    void probe();
  }, INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
