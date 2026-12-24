import { DEFAULT_PREFS, DEMO_APPS, DEMO_HOSTS } from './mockData';
import type { AppRecord, HostRecord, ShellState, StreamPrefs } from './types';

const STORAGE_KEY = 'moonlight-shell-state-v1';

export interface RpcEventMessage {
  event: string;
  data: Record<string, unknown>;
}

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: tauriInvoke } = await import('@tauri-apps/api/core');
  return tauriInvoke<T>(cmd, args);
}

export async function rpcCall<T>(
  method: string,
  params?: Record<string, unknown>,
  customPath?: string
): Promise<T> {
  return invoke<T>('rpc_call', {
    method,
    params: params ?? {},
    customPath: customPath ?? '',
  });
}

export async function startRpcDaemon(customPath: string): Promise<string | null> {
  if (!isTauri()) return null;
  return invoke<string>('start_rpc', { customPath });
}

export async function subscribeRpcEvents(
  handler: (msg: RpcEventMessage) => void
): Promise<() => void> {
  if (!isTauri()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  const unlisten = await listen<RpcEventMessage>('moonlight-rpc', (ev) => {
    handler(ev.payload);
  });
  return unlisten;
}

export async function loadShellState(): Promise<ShellState> {
  try {
    if (isTauri()) {
      const raw = await invoke<string | null>('load_state');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ShellState>;
        return {
          hosts: [],
          prefs: { ...DEFAULT_PREFS, ...(parsed.prefs ?? {}) },
        };
      }
      return { hosts: [], prefs: DEFAULT_PREFS };
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ShellState>;
      return {
        hosts: Array.isArray(parsed.hosts) ? parsed.hosts : DEMO_HOSTS,
        prefs: { ...DEFAULT_PREFS, ...(parsed.prefs ?? {}) },
      };
    }
  } catch {
    // Fallback cleanly to demo state
  }
  return { hosts: DEMO_HOSTS, prefs: DEFAULT_PREFS };
}

export async function saveShellState(state: ShellState): Promise<void> {
  const json = JSON.stringify(state, null, 2);
  if (isTauri()) {
    await invoke('save_state', { json });
    return;
  }
  localStorage.setItem(STORAGE_KEY, json);
}

export async function setShellDisplayMode(mode: StreamPrefs['shellMode']): Promise<void> {
  if (isTauri()) {
    await invoke('set_display_mode', { mode });
  }
}

export async function quitShell(): Promise<void> {
  if (isTauri()) {
    await invoke('quit_shell');
  }
}

export async function findMoonlightBinary(customPath: string): Promise<string | null> {
  if (!isTauri()) return null;
  return invoke<string | null>('find_moonlight_binary', { customPath });
}

export async function getHostsRpc(customPath: string): Promise<HostRecord[]> {
  if (isTauri()) {
    return rpcCall<HostRecord[]>('getHosts', {}, customPath);
  }
  return DEMO_HOSTS;
}

export async function addHostRpc(address: string, customPath: string): Promise<void> {
  if (isTauri()) {
    await rpcCall('addHost', { address }, customPath);
    return;
  }
  await new Promise((r) => setTimeout(r, 250));
}

export async function renameHostRpc(uuid: string, name: string, customPath: string): Promise<void> {
  if (isTauri()) {
    await rpcCall('renameHost', { uuid, name }, customPath);
  }
}

export async function deleteHostRpc(uuid: string, customPath: string): Promise<void> {
  if (isTauri()) {
    await rpcCall('deleteHost', { uuid }, customPath);
  }
}

export async function wakeHostRpc(host: HostRecord, customPath: string): Promise<void> {
  if (isTauri()) {
    await rpcCall('wakeHost', { uuid: host.uuid ?? host.id }, customPath);
    return;
  }
  await new Promise((r) => setTimeout(r, 300));
}

export async function listHostApps(
  host: HostRecord,
  moonlightPath: string
): Promise<AppRecord[]> {
  if (isTauri()) {
    return rpcCall<AppRecord[]>(
      'listApps',
      { uuid: host.uuid ?? host.id, includeHidden: false },
      moonlightPath
    );
  }
  await new Promise((r) => setTimeout(r, 120));
  return DEMO_APPS[host.id] ?? DEMO_APPS['host-main'];
}

export async function setAppHiddenRpc(
  host: HostRecord,
  appId: number,
  hidden: boolean,
  moonlightPath: string
): Promise<void> {
  if (isTauri()) {
    await rpcCall('setAppHidden', { uuid: host.uuid ?? host.id, appId, hidden }, moonlightPath);
  }
}

export async function setAppDirectLaunchRpc(
  host: HostRecord,
  appId: number,
  directLaunch: boolean,
  moonlightPath: string
): Promise<void> {
  if (isTauri()) {
    await rpcCall(
      'setAppDirectLaunch',
      { uuid: host.uuid ?? host.id, appId, directLaunch },
      moonlightPath
    );
  }
}

export async function pairHostRpc(
  host: HostRecord,
  pin: string,
  moonlightPath: string
): Promise<{ pin: string }> {
  if (isTauri()) {
    return rpcCall<{ pin: string }>(
      'pairHost',
      { uuid: host.uuid ?? host.id, pin },
      moonlightPath
    );
  }
  return { pin };
}

export async function quitRunningApp(
  host: HostRecord,
  moonlightPath: string
): Promise<void> {
  if (isTauri()) {
    await rpcCall('quitApp', { uuid: host.uuid ?? host.id }, moonlightPath);
    return;
  }
  await new Promise((r) => setTimeout(r, 900));
}

export async function syncPrefsRpc(
  prefs: StreamPrefs,
  moonlightPath: string
): Promise<void> {
  if (isTauri()) {
    await rpcCall('setPrefs', { ...prefs }, moonlightPath);
  }
}

export async function startStream(
  host: HostRecord,
  app: AppRecord,
  prefs: StreamPrefs
): Promise<void> {
  if (isTauri()) {
    await rpcCall(
      'startStream',
      {
        uuid: host.uuid ?? host.id,
        appId: app.id,
        prefs: { ...prefs },
      },
      prefs.moonlightPath
    );
    return;
  }
  await new Promise((r) => setTimeout(r, 1200));
}

export function generatePin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}
