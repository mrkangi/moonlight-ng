import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { ChevronLeft, Lock, Monitor, MoreHorizontal, Plus, Settings } from 'lucide-react';
import {
  AddPcModal,
  ConfirmModal,
  ContextMenuOverlay,
  InfoModal,
  PinPairModal,
  RenamePcModal,
  StreamSegueOverlay,
  type ContextMenuItem,
} from './components/Overlays';
import {
  addHostRpc,
  deleteHostRpc,
  findMoonlightBinary,
  generatePin,
  getHostsRpc,
  isTauri,
  listHostApps,
  loadShellState,
  pairHostRpc,
  quitRunningApp,
  quitShell,
  renameHostRpc,
  saveShellState,
  setAppDirectLaunchRpc,
  setAppHiddenRpc,
  setShellDisplayMode,
  startRpcDaemon,
  startStream,
  subscribeRpcEvents,
  syncPrefsRpc,
  wakeHostRpc,
} from './lib/bridge';
import { DEFAULT_PREFS, DEMO_APPS, DEMO_HOSTS } from './lib/mockData';
import { EASE_OUT, VIEW_TRANSITION } from './lib/motion';
import {
  GLYPHS,
  type AppRecord,
  type HostRecord,
  type PageId,
  type SettingsCatId,
  type StreamPrefs,
} from './lib/types';
import { useGamepad, type PadAction } from './lib/useGamepad';
import { AppsView, type AppFocusZone } from './views/AppsView';
import { HostsView, type HostFocusZone } from './views/HostsView';
import { SETTINGS_CATS, SettingsView, buildSettingsRows } from './views/SettingsView';

function useClock(): string {
  const format = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const [time, setTime] = useState(format);
  useEffect(() => {
    const id = setInterval(() => setTime(format()), 15000);
    return () => clearInterval(id);
  }, []);
  return time;
}

function readBootQuery() {
  const qs = new URLSearchParams(window.location.search);
  const pageParam = qs.get('page');
  const themeParam = qs.get('theme');
  const glyphParam = qs.get('glyph');
  const catParam = qs.get('cat') as SettingsCatId | null;
  const modalParam = qs.get('modal');
  return {
    hasPreviewOverride: Boolean(themeParam || glyphParam || pageParam || modalParam),
    page: (pageParam === 'apps' || pageParam === 'settings' ? pageParam : 'hosts') as PageId,
    theme: (themeParam === 'light' || themeParam === 'dark' ? themeParam : null) as 'dark' | 'light' | null,
    glyph: (glyphParam === 'ps' || glyphParam === 'xbox' ? glyphParam : null) as 'xbox' | 'ps' | null,
    cat: catParam && SETTINGS_CATS.some((c) => c.id === catParam) ? catParam : null,
    modal: modalParam,
  };
}

export default function App() {
  const clock = useClock();
  const bootRef = useRef(readBootQuery());
  const boot = bootRef.current;

  const [ready, setReady] = useState(false);
  const [hosts, setHosts] = useState<HostRecord[]>(DEMO_HOSTS);
  const [prefs, setPrefs] = useState<StreamPrefs>(() => {
    const next = { ...DEFAULT_PREFS };
    if (boot.theme) next.theme = boot.theme;
    if (boot.glyph) next.glyph = boot.glyph;
    return next;
  });
  const [moonlightFound, setMoonlightFound] = useState<string | null>(null);

  const [page, setPage] = useState<PageId>(boot.page);
  const [direction, setDirection] = useState(1);

  const [hostIdx, setHostIdx] = useState(0);
  const [hostFocus, setHostFocus] = useState<HostFocusZone>('rail');
  const [activeHostId, setActiveHostId] = useState<string | null>(() =>
    boot.page === 'apps' ? DEMO_HOSTS[0].id : null
  );

  const [apps, setApps] = useState<AppRecord[]>(() =>
    boot.page === 'apps' ? DEMO_APPS['host-main'] : []
  );
  const [appsLoading, setAppsLoading] = useState(false);
  const [appsError, setAppsError] = useState<string | null>(null);
  const [appIdx, setAppIdx] = useState(0);
  const [appFocus, setAppFocus] = useState<AppFocusZone>('rail');

  const [settingsCat, setSettingsCat] = useState<SettingsCatId>(boot.cat ?? 'basic');
  const [settingsZone, setSettingsZone] = useState<'cats' | 'rows'>('cats');
  const [settingsRowIdx, setSettingsRowIdx] = useState(0);
  const [confirmFocusIdx, setConfirmFocusIdx] = useState<0 | 1>(0);
  const [addFocusIdx, setAddFocusIdx] = useState(0);
  const [renameFocusIdx, setRenameFocusIdx] = useState(0);
  const navRef = useRef<(action: PadAction) => void>(() => {});
  const { connectedName } = useGamepad((action) => navRef.current(action), {
    swapFaceButtons: prefs.swapFaceButtons,
    onGlyphHint: (kind) => {
      setPrefs((prev) => (prev.glyph === kind ? prev : { ...prev, glyph: kind }));
    },
  });

  // Modals & overlays
  const [addOpen, setAddOpen] = useState(boot.modal === 'add');
  const [pairState, setPairState] = useState<{
    host: HostRecord;
    pin: string;
    error: string | null;
  } | null>(() =>
    boot.modal === 'pair' ? { host: DEMO_HOSTS[1], pin: '4821', error: null } : null
  );
  const [renameTarget, setRenameTarget] = useState<HostRecord | null>(null);
  const [infoModal, setInfoModal] = useState<{
    kicker: string;
    title: string;
    lines: string[];
  } | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{
    anchor: { x: number; y: number };
    sourceRect?: { x: number; y: number; width: number; height: number } | null;
    sourceHost?: HostRecord | null;
    items: ContextMenuItem[];
    activeIndex: number;
  } | null>(() =>
    boot.modal === 'ctx'
      ? {
          anchor: { x: 220, y: 102 },
          sourceRect: { x: 48, y: 102, width: 148, height: 192 },
          sourceHost: DEMO_HOSTS[0],
          activeIndex: 0,
          items: [
            { id: 'all', label: '查看全部应用', onSelect: () => {} },
            { id: 'test', label: '测试网络', onSelect: () => {} },
            { id: 'rename', label: '重命名主机', onSelect: () => {} },
            { id: 'info', label: '主机详情', onSelect: () => {} },
            { id: 'del', label: '删除主机', danger: true, separatorBefore: true, onSelect: () => {} },
          ],
        }
      : null
  );
  const [segue, setSegue] = useState<{
    title: string;
    hint: string;
    artUrl?: string;
  } | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  // Load persisted state (URL query overrides stay ephemeral)
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', prefs.theme);
    let alive = true;
    (async () => {
      const loaded = await loadShellState();
      if (!alive) return;

      const mergedPrefs: StreamPrefs = {
        ...loaded.prefs,
        ...(boot.theme ? { theme: boot.theme } : {}),
        ...(boot.glyph ? { glyph: boot.glyph } : {}),
      };

      setHosts(loaded.hosts);
      setPrefs(mergedPrefs);
      document.documentElement.setAttribute('data-theme', mergedPrefs.theme);

      if (boot.page === 'apps' && loaded.hosts.length > 0) {
        const target = loaded.hosts.find((h) => h.online && h.paired) ?? loaded.hosts[0];
        setActiveHostId(target.id);
        setApps(DEMO_APPS[target.id] ?? DEMO_APPS['host-main']);
      }

      if (isTauri()) {
        try {
          const bin = await startRpcDaemon(mergedPrefs.moonlightPath);
          if (alive) {
            setMoonlightFound(bin);
            const rpcHosts = await getHostsRpc(mergedPrefs.moonlightPath);
            if (alive) setHosts(rpcHosts);
          }
        } catch (err) {
          const fallback = await findMoonlightBinary(mergedPrefs.moonlightPath);
          if (alive) {
            setMoonlightFound(fallback);
            showToast(err instanceof Error ? err.message : String(err));
          }
        }
      }

      setReady(true);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Subscribe to real-time push events from Moonlight RPC daemon
  useEffect(() => {
    if (!isTauri()) return;
    let dispose: (() => void) | null = null;
    void subscribeRpcEvents((msg) => {
      const ev = msg.event;
      const d = msg.data;
      if (ev === 'hostsSnapshot' && Array.isArray(d)) {
        const list = (d as unknown as HostRecord[]).filter((h) => !h.deleted);
        setHosts(list);
        return;
      }
      if (ev === 'hostChanged') {
        const h = d as unknown as HostRecord;
        setHosts((prev) => {
          if (h.deleted) return prev.filter((item) => item.id !== h.id);
          const idx = prev.findIndex((item) => item.id === h.id);
          if (idx === -1) return [...prev, h];
          const copy = [...prev];
          copy[idx] = { ...copy[idx], ...h };
          return copy;
        });
        return;
      }
      if (ev === 'pairResult') {
        const err = String(d.error ?? '');
        if (err) {
          setPairState((prev) => (prev ? { ...prev, error: err } : null));
        } else {
          setPairState(null);
          showToast('主机配对成功');
        }
        return;
      }
      if (ev === 'addHostResult') {
        const ok = Boolean(d.success);
        showToast(ok ? '已添加主机' : '无法连接到指定主机');
        return;
      }
      if (ev === 'quitAppResult') {
        const err = String(d.error ?? '');
        setSegue(null);
        if (err) {
          showToast(err);
        } else {
          setApps((prev) => prev.map((a) => ({ ...a, running: false })));
          showToast('已退出主机应用');
        }
        return;
      }
      if (ev === 'boxArtLoaded') {
        const appId = Number(d.appId);
        const dataUrl = String(d.dataUrl ?? '');
        if (dataUrl) {
          setApps((prev) =>
            prev.map((a) => (a.id === appId ? { ...a, boxartUrl: dataUrl } : a))
          );
        }
        return;
      }
      if (ev === 'streamStage') {
        setSegue((prev) => (prev ? { ...prev, title: `正在启动 ${String(d.stage ?? '')}…` } : null));
        return;
      }
      if (ev === 'streamFailed') {
        setSegue(null);
        setInfoModal({
          kicker: '串流启动失败',
          title: `阶段失败：${String(d.stage ?? '')}`,
          lines: [
            `错误码：${String(d.errorCode ?? '')}`,
            ...(d.failingPorts ? [`受阻端口：${String(d.failingPorts)}`] : []),
          ],
        });
        return;
      }
      if (ev === 'streamError') {
        setSegue(null);
        setInfoModal({
          kicker: '启动错误',
          title: '无法启动串流',
          lines: [String(d.text ?? '未知错误')],
        });
        return;
      }
      if (ev === 'streamQuitStarting') {
        setSegue((prev) => ({
          title: '正在退出串流…',
          hint: prev?.hint ?? '',
          artUrl: prev?.artUrl,
        }));
        return;
      }
      if (ev === 'streamFinished') {
        setSegue(null);
        void getHostsRpc(prefs.moonlightPath).then((list) => setHosts(list)).catch(() => {});
        return;
      }
      if (ev === 'rpcDisconnected') {
        setSegue(null);
        showToast('Moonlight 内核已退出');
      }
    }).then((fn) => {
      dispose = fn;
    });
    return () => {
      dispose?.();
    };
  }, [prefs.moonlightPath, showToast]);

  // Persist changes (skip writing when preview query overrides are active)
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', prefs.theme);
    if (!ready || boot.hasPreviewOverride) return;
    void saveShellState({ hosts, prefs });
  }, [boot.hasPreviewOverride, hosts, prefs, ready]);

  const updatePrefs = useCallback(
    (patch: Partial<StreamPrefs>) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        if (patch.shellMode && patch.shellMode !== prev.shellMode) {
          void setShellDisplayMode(patch.shellMode);
        }
        if (isTauri()) {
          void syncPrefsRpc(next, next.moonlightPath).catch(() => {});
        }
        return next;
      });
    },
    []
  );

  const handleResetPrefs = useCallback(() => {
    setPrefs(DEFAULT_PREFS);
    showToast('已恢复全部默认设置');
  }, [showToast]);

  const settingsRows = useMemo(
    () =>
      buildSettingsRows(
        settingsCat,
        prefs,
        moonlightFound,
        connectedName,
        updatePrefs,
        handleResetPrefs
      ),
    [connectedName, handleResetPrefs, moonlightFound, prefs, settingsCat, updatePrefs]
  );

  // Reset row focus whenever switching settings category
  useEffect(() => {
    setSettingsRowIdx(0);
  }, [settingsCat]);

  // Keep host cursor in bounds when hosts change (mDNS discovery / deletion)
  useEffect(() => {
    if (hosts.length === 0) {
      setHostIdx(0);
      setHostFocus((prev) => (prev === 'rail' || prev === 'options' ? 'cta' : prev));
    } else if (hostIdx >= hosts.length) {
      setHostIdx(hosts.length - 1);
    }
  }, [hosts.length, hostIdx]);

  // Always default destructive confirm dialog focus to Cancel (index 0)
  useEffect(() => {
    if (confirmModal) setConfirmFocusIdx(0);
  }, [confirmModal]);

  useEffect(() => {
    if (addOpen) setAddFocusIdx(0);
  }, [addOpen]);

  useEffect(() => {
    if (renameTarget) setRenameFocusIdx(0);
  }, [renameTarget]);

  const activeHost = useMemo(
    () => hosts.find((h) => h.id === activeHostId) ?? null,
    [hosts, activeHostId]
  );

  const selectedApp = apps[appIdx] ?? null;

  const openAppsForHost = useCallback(
    async (host: HostRecord) => {
      setActiveHostId(host.id);
      setDirection(1);
      setPage('apps');
      setAppIdx(0);
      setAppFocus('rail');
      setAppsLoading(true);
      setAppsError(null);
      try {
        const list = await listHostApps(host, prefs.moonlightPath);
        setApps(list);
      } catch (err) {
        setApps([]);
        setAppsError(err instanceof Error ? err.message : String(err));
      } finally {
        setAppsLoading(false);
      }
    },
    [prefs.moonlightPath]
  );

  const beginPair = useCallback(
    async (host: HostRecord) => {
      const pin = generatePin();
      setPairState({ host, pin, error: null });
      try {
        await pairHostRpc(host, pin, prefs.moonlightPath);
        if (!isTauri()) {
          window.setTimeout(() => {
            setHosts((prev) =>
              prev.map((h) => (h.id === host.id ? { ...h, paired: true } : h))
            );
            setPairState(null);
            showToast(`已与 ${host.name} 配对`);
          }, 3000);
        }
      } catch (err) {
        setPairState((prev) =>
          prev ? { ...prev, error: err instanceof Error ? err.message : String(err) } : null
        );
      }
    },
    [prefs.moonlightPath, showToast]
  );

  const openHostOptions = useCallback(
    (host: HostRecord, anchor: { x: number; y: number }) => {
      const items: ContextMenuItem[] = [];
      if (host.online && host.paired) {
        items.push({
          id: 'open',
          label: '查看全部应用',
          onSelect: () => void openAppsForHost(host),
        });
      }
      if (!host.online && host.wakeable) {
        items.push({
          id: 'wake',
          label: '唤醒主机',
          onSelect: async () => {
            try {
              await wakeHostRpc(host, prefs.moonlightPath);
              showToast(`已向 ${host.name} 发送唤醒包`);
            } catch (err) {
              showToast(err instanceof Error ? err.message : String(err));
            }
          },
        });
      }
      items.push({
        id: 'test',
        label: '刷新状态',
        onSelect: async () => {
          if (isTauri()) {
            const list = await getHostsRpc(prefs.moonlightPath);
            setHosts(list);
          }
          setInfoModal({
            kicker: '主机状态',
            title: host.online ? '当前在线' : '当前离线',
            lines: [
              `地址：${host.address}:${host.port}`,
              `服务端：${host.software || 'Sunshine'}`,
              host.online ? '已通过 Moonlight RPC 内核持续探测。' : '请确认主机已开机且 Sunshine 正在运行。',
            ],
          });
        },
      });
      items.push({
        id: 'rename',
        label: '重命名主机',
        onSelect: () => setRenameTarget(host),
      });
      items.push({
        id: 'details',
        label: '主机详情',
        onSelect: () =>
          setInfoModal({
            kicker: '主机信息',
            title: host.name,
            lines: [
              `地址：${host.address}:${host.port}`,
              `MAC：${host.mac || '未知'}`,
              `服务端：${host.software || '未知'}`,
              `状态：${!host.online ? '离线' : host.paired ? '在线 · 已配对' : '在线 · 未配对'}`,
            ],
          }),
      });
      items.push({
        id: 'delete',
        label: '删除主机',
        danger: true,
        separatorBefore: true,
        onSelect: () =>
          setConfirmModal({
            title: `删除「${host.name}」？`,
            message: '仅从当前启动器列表中移除，不会影响电脑上的 Sunshine 配置。',
            confirmLabel: '删除',
            onConfirm: () => {
              void deleteHostRpc(host.uuid ?? host.id, prefs.moonlightPath);
              setHosts((prev) => prev.filter((h) => h.id !== host.id));
              setHostIdx((prev) => Math.max(0, prev - 1));
              setConfirmModal(null);
              showToast(`已删除 ${host.name}`);
            },
          }),
      });
      setCtxMenu({
        anchor,
        sourceRect: { x: Math.max(24, anchor.x - 168), y: anchor.y, width: 148, height: 192 },
        sourceHost: host,
        items,
        activeIndex: 0,
      });
    },
    [openAppsForHost, prefs.moonlightPath, showToast]
  );

  const openAppOptions = useCallback(
    (app: AppRecord, anchor: { x: number; y: number }) => {
      const items: ContextMenuItem[] = [
        {
          id: 'launch',
          label: app.running ? '继续游戏' : '启动游戏',
          onSelect: () => void handleLaunchApp(app),
        },
      ];
      if (app.running) {
        items.push({
          id: 'quit',
          label: '退出游戏',
          danger: true,
          onSelect: () => handleQuitApp(app),
        });
      }
      items.push({
        id: 'direct',
        label: app.directLaunch ? '取消直连启动' : '设为直连启动',
        separatorBefore: true,
        onSelect: () => {
          const next = !app.directLaunch;
          if (activeHost) {
            void setAppDirectLaunchRpc(activeHost, app.id, next, prefs.moonlightPath);
          }
          setApps((prev) =>
            prev.map((a) => ({ ...a, directLaunch: a.id === app.id ? next : false }))
          );
          showToast(app.directLaunch ? '已取消直连启动' : `已设「${app.name}」为直连启动`);
        },
      });
      items.push({
        id: 'hide',
        label: app.hidden ? '取消隐藏' : '隐藏应用',
        onSelect: () => {
          const next = !app.hidden;
          if (activeHost) {
            void setAppHiddenRpc(activeHost, app.id, next, prefs.moonlightPath);
          }
          setApps((prev) =>
            prev.map((a) => (a.id === app.id ? { ...a, hidden: next } : a))
          );
        },
      });
      setCtxMenu({
        anchor,
        items,
        activeIndex: 0,
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeHost, prefs, showToast]
  );

  const handleEnterHost = useCallback(
    async (host: HostRecord) => {
      if (!host.online) {
        if (host.wakeable) {
          await wakeHostRpc(host, prefs.moonlightPath);
          showToast(`已向 ${host.name} 发送唤醒包`);
        } else {
          openHostOptions(host, { x: 240, y: 120 });
        }
        return;
      }
      if (!host.paired) {
        await beginPair(host);
        return;
      }
      await openAppsForHost(host);
    },
    [beginPair, openAppsForHost, openHostOptions, showToast]
  );

  const handleLaunchApp = useCallback(
    async (app: AppRecord) => {
      if (!activeHost) return;
      const hint =
        prefs.glyph === 'ps'
          ? '按 Options + Share + L1 + R1 断开串流'
          : '按 Start + Select + L1 + R1 或 Ctrl+Alt+Shift+Q 断开串流';
      setSegue({
        title: `${app.running ? '正在恢复' : '正在启动'} ${app.name}…`,
        hint,
        artUrl: app.boxartUrl,
      });
      try {
        await startStream(activeHost, app, prefs);
        setApps((prev) =>
          prev.map((a) => ({ ...a, running: a.id === app.id }))
        );
        if (!isTauri()) {
          window.setTimeout(() => {
            setSegue(null);
            showToast(`预览模式：已模拟启动「${app.name}」`);
          }, 900);
        }
      } catch (err) {
        setSegue(null);
        setInfoModal({
          kicker: '启动失败',
          title: `无法启动 ${app.name}`,
          lines: [err instanceof Error ? err.message : String(err)],
        });
      }
    },
    [activeHost, prefs, showToast]
  );

  const handleQuitApp = useCallback(
    (app: AppRecord) => {
      if (!activeHost) return;
      setConfirmModal({
        title: `退出「${app.name}」？`,
        message: '主机上的未保存进度可能会丢失。',
        confirmLabel: '退出游戏',
        onConfirm: async () => {
          setConfirmModal(null);
          setSegue({
            title: `正在退出 ${app.name}…`,
            hint: '正在通知主机安全结束当前会话',
            artUrl: app.boxartUrl,
          });
          try {
            await quitRunningApp(activeHost, prefs.moonlightPath);
            if (!isTauri()) {
              setApps((prev) => prev.map((a) => ({ ...a, running: false })));
              setSegue(null);
              showToast(`已退出 ${app.name}`);
            }
          } catch (err) {
            setSegue(null);
            showToast(err instanceof Error ? err.message : String(err));
          }
        },
      });
    },
    [activeHost, prefs.moonlightPath, showToast]
  );

  const handleAddHost = useCallback(
    async (address: string, alias?: string): Promise<string | null> => {
      if (isTauri()) {
        try {
          await addHostRpc(address, prefs.moonlightPath);
          showToast(`正在连接 ${address}…`);
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : String(err);
        }
      }
      if (hosts.some((h) => h.address.toLowerCase() === address.toLowerCase())) {
        return '列表中已存在相同地址的主机';
      }
      await addHostRpc(address, prefs.moonlightPath);
      const id = `host-${Date.now()}`;
      const newHost: HostRecord = {
        id,
        name: alias || address,
        address,
        port: 47989,
        mac: '',
        software: 'Sunshine',
        online: !address.endsWith('.95'),
        paired: false,
        wakeable: false,
        latencyMs: address.endsWith('.95') ? null : 2,
      };
      setHosts((prev) => [...prev, newHost]);
      setHostIdx(hosts.length);
      showToast(newHost.online ? `已添加 ${newHost.name}（在线）` : `已添加 ${newHost.name}（当前离线）`);
      return null;
    },
    [hosts, prefs.moonlightPath, showToast]
  );

  const goBack = useCallback(() => {
    if (ctxMenu) {
      setCtxMenu(null);
      return;
    }
    if (confirmModal) {
      setConfirmModal(null);
      return;
    }
    if (infoModal) {
      setInfoModal(null);
      return;
    }
    if (renameTarget) {
      setRenameTarget(null);
      return;
    }
    if (addOpen) {
      setAddOpen(false);
      return;
    }
    if (pairState) {
      setPairState(null);
      return;
    }
    if (segue) {
      setSegue(null);
      return;
    }
    if (page === 'settings' && settingsZone === 'rows') {
      setSettingsZone('cats');
      return;
    }
    if (page !== 'hosts') {
      setDirection(-1);
      setPage('hosts');
      return;
    }
    if (isTauri()) {
      setConfirmModal({
        title: '退出 Moonlight NG？',
        message: '返回 Windows 桌面。',
        confirmLabel: '退出',
        onConfirm: () => void quitShell(),
      });
    }
  }, [addOpen, confirmModal, ctxMenu, infoModal, page, pairState, renameTarget, segue, settingsZone]);

  const openSettings = useCallback(() => {
    if (page === 'settings') return;
    setDirection(1);
    setSettingsZone('cats');
    setSettingsRowIdx(0);
    setPage('settings');
  }, [page]);

  const handleNavAction = useCallback(
    (action: PadAction) => {
      if (action === 'back') {
        goBack();
        return;
      }
      if (segue) {
        return;
      }
      if (addOpen) {
        const blurActive = () => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        };
        if (action === 'down') {
          blurActive();
          setAddFocusIdx((i) => (i === 0 ? 1 : i === 1 ? 3 : i));
        } else if (action === 'up') {
          blurActive();
          setAddFocusIdx((i) => (i >= 2 ? 1 : 0));
        } else if (action === 'left' && addFocusIdx === 3) {
          setAddFocusIdx(2);
        } else if (action === 'right' && addFocusIdx === 2) {
          setAddFocusIdx(3);
        } else if (action === 'confirm') {
          if (addFocusIdx === 0) document.getElementById('add-host-ip')?.focus();
          else if (addFocusIdx === 1) document.getElementById('add-host-name')?.focus();
          else if (addFocusIdx === 2) setAddOpen(false);
          else if (addFocusIdx === 3) document.getElementById('add-host-submit')?.click();
        }
        return;
      }
      if (renameTarget) {
        const blurActive = () => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        };
        if (action === 'down') {
          blurActive();
          setRenameFocusIdx((i) => (i === 0 ? 2 : i));
        } else if (action === 'up') {
          blurActive();
          setRenameFocusIdx(0);
        } else if (action === 'left' && renameFocusIdx === 2) {
          setRenameFocusIdx(1);
        } else if (action === 'right' && renameFocusIdx === 1) {
          setRenameFocusIdx(2);
        } else if (action === 'confirm') {
          if (renameFocusIdx === 0) document.getElementById('rename-host-input')?.focus();
          else if (renameFocusIdx === 1) setRenameTarget(null);
          else if (renameFocusIdx === 2) document.getElementById('rename-host-save')?.click();
        }
        return;
      }
      if (pairState) {
        if (action === 'confirm') setPairState(null);
        return;
      }
      if (confirmModal) {
        if (action === 'left') setConfirmFocusIdx(0);
        else if (action === 'right') setConfirmFocusIdx(1);
        else if (action === 'confirm') {
          if (confirmFocusIdx === 0) setConfirmModal(null);
          else confirmModal.onConfirm();
        }
        return;
      }
      if (infoModal) {
        if (action === 'confirm') setInfoModal(null);
        return;
      }
      if (ctxMenu) {
        if (action === 'up') {
          setCtxMenu({
            ...ctxMenu,
            activeIndex: (ctxMenu.activeIndex - 1 + ctxMenu.items.length) % ctxMenu.items.length,
          });
        } else if (action === 'down') {
          setCtxMenu({
            ...ctxMenu,
            activeIndex: (ctxMenu.activeIndex + 1) % ctxMenu.items.length,
          });
        } else if (action === 'confirm') {
          const item = ctxMenu.items[ctxMenu.activeIndex];
          setCtxMenu(null);
          item?.onSelect();
        }
        return;
      }
      if (page === 'hosts') {
        const selectedHost = hosts.length > 0 ? hosts[Math.min(hostIdx, hosts.length - 1)] : null;
        const getHostAnchor = () => {
          const el = document.getElementById(`host-tile-${Math.min(hostIdx, Math.max(0, hosts.length - 1))}`);
          if (el) {
            const r = el.getBoundingClientRect();
            return { x: r.right + 16, y: r.top };
          }
          return { x: 230, y: 112 };
        };

        // Menu or Y always opens the context menu for the currently focused host
        if ((action === 'options' || action === 'menu') && selectedHost) {
          if (hostFocus !== 'topAdd' && hostFocus !== 'topSettings') {
            openHostOptions(selectedHost, getHostAnchor());
          }
          return;
        }

        if (hostFocus === 'topAdd') {
          if (action === 'right') setHostFocus('topSettings');
          else if (action === 'down') setHostFocus(hosts.length > 0 ? 'rail' : 'cta');
          else if (action === 'confirm') setAddOpen(true);
        } else if (hostFocus === 'topSettings') {
          if (action === 'left') setHostFocus('topAdd');
          else if (action === 'down') setHostFocus(hosts.length > 0 ? 'rail' : 'cta');
          else if (action === 'confirm') openSettings();
        } else if (hostFocus === 'rail') {
          if (hosts.length === 0) {
            if (action === 'up') setHostFocus('topAdd');
            else setHostFocus('cta');
            return;
          }
          if (action === 'left') setHostIdx((i) => Math.max(0, i - 1));
          else if (action === 'right') setHostIdx((i) => Math.min(hosts.length - 1, i + 1));
          else if (action === 'up') setHostFocus('topAdd');
          else if (action === 'down') setHostFocus('cta');
          else if (action === 'confirm' && selectedHost) void handleEnterHost(selectedHost);
        } else {
          if (action === 'up') setHostFocus(hosts.length > 0 ? 'rail' : 'topAdd');
          else if (action === 'right' && selectedHost && hostFocus === 'cta') setHostFocus('options');
          else if (action === 'left' && hostFocus === 'options') setHostFocus('cta');
          else if (action === 'confirm') {
            if (!selectedHost) setAddOpen(true);
            else if (hostFocus === 'cta') void handleEnterHost(selectedHost);
            else openHostOptions(selectedHost, getHostAnchor());
          }
        }
        return;
      }

      if (page === 'apps') {
        const getAppAnchor = () => {
          const el = document.getElementById(`app-slot-${appIdx}`);
          if (el) {
            const r = el.getBoundingClientRect();
            return { x: r.right + 16, y: r.top };
          }
          return { x: 280, y: 124 };
        };

        // Menu or Y opens context menu for the currently focused app
        if ((action === 'options' || action === 'menu') && selectedApp) {
          if (appFocus !== 'topBack' && appFocus !== 'topOptions') {
            openAppOptions(selectedApp, getAppAnchor());
          }
          return;
        }

        if (appFocus === 'topBack') {
          if (action === 'right' && selectedApp) setAppFocus('topOptions');
          else if (action === 'down' && apps.length > 0) setAppFocus('rail');
          else if (action === 'confirm') goBack();
        } else if (appFocus === 'topOptions') {
          if (action === 'left') setAppFocus('topBack');
          else if (action === 'down' && apps.length > 0) setAppFocus('rail');
          else if (action === 'confirm' && selectedApp) {
            openAppOptions(selectedApp, { x: window.innerWidth - 310, y: 74 });
          }
        } else if (appFocus === 'rail') {
          if (action === 'left') setAppIdx((i) => Math.max(0, i - 1));
          else if (action === 'right') setAppIdx((i) => Math.min(apps.length - 1, i + 1));
          else if (action === 'up') setAppFocus('topBack');
          else if (action === 'down' && selectedApp) setAppFocus('cta');
          else if (action === 'confirm' && selectedApp) void handleLaunchApp(selectedApp);
          else if (action === 'actionX' && selectedApp?.running) handleQuitApp(selectedApp);
        } else {
          if (action === 'up') setAppFocus('rail');
          else if (action === 'right') {
            if (appFocus === 'cta') setAppFocus(selectedApp?.running ? 'quit' : 'options');
            else if (appFocus === 'quit') setAppFocus('options');
          } else if (action === 'left') {
            if (appFocus === 'options') setAppFocus(selectedApp?.running ? 'quit' : 'cta');
            else if (appFocus === 'quit') setAppFocus('cta');
          } else if (action === 'confirm' && selectedApp) {
            if (appFocus === 'cta') void handleLaunchApp(selectedApp);
            else if (appFocus === 'quit') handleQuitApp(selectedApp);
            else openAppOptions(selectedApp, getAppAnchor());
          }
        }
        return;
      }

      if (page === 'settings') {
        const curIdx = SETTINGS_CATS.findIndex((c) => c.id === settingsCat);
        if (action === 'lb') {
          setSettingsCat(SETTINGS_CATS[(curIdx - 1 + SETTINGS_CATS.length) % SETTINGS_CATS.length].id);
          return;
        }
        if (action === 'rb') {
          setSettingsCat(SETTINGS_CATS[(curIdx + 1) % SETTINGS_CATS.length].id);
          return;
        }

        if (settingsZone === 'cats') {
          if (action === 'up') {
            setSettingsCat(SETTINGS_CATS[(curIdx - 1 + SETTINGS_CATS.length) % SETTINGS_CATS.length].id);
          } else if (action === 'down') {
            setSettingsCat(SETTINGS_CATS[(curIdx + 1) % SETTINGS_CATS.length].id);
          } else if (action === 'right' || action === 'confirm') {
            if (settingsRows.length > 0) {
              setSettingsZone('rows');
              setSettingsRowIdx(0);
            }
          }
          return;
        }

        // Inside right-hand settings rows
        const row = settingsRows[settingsRowIdx];
        if (!row) {
          setSettingsZone('cats');
          return;
        }
        if (action === 'up') {
          if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
          setSettingsRowIdx((i) => Math.max(0, i - 1));
        } else if (action === 'down') {
          if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
          setSettingsRowIdx((i) => Math.min(settingsRows.length - 1, i + 1));
        } else if (action === 'left') {
          if (row.kind === 'segment') {
            const oi = row.options.findIndex((o) => o.value === row.value);
            if (oi > 0) row.onSelect(row.options[oi - 1].value);
            else setSettingsZone('cats');
          } else if (row.kind === 'slider') {
            row.onChange(Math.max(row.min, row.value - row.step));
          } else {
            setSettingsZone('cats');
          }
        } else if (action === 'right') {
          if (row.kind === 'segment') {
            const oi = row.options.findIndex((o) => o.value === row.value);
            if (oi >= 0 && oi < row.options.length - 1) row.onSelect(row.options[oi + 1].value);
          } else if (row.kind === 'slider') {
            row.onChange(Math.min(row.max, row.value + row.step));
          }
        } else if (action === 'confirm') {
          if (row.kind === 'switch') {
            row.onToggle(!row.value);
          } else if (row.kind === 'segment') {
            const oi = row.options.findIndex((o) => o.value === row.value);
            row.onSelect(row.options[(oi + 1) % row.options.length].value);
          } else if (row.kind === 'button') {
            row.onPress();
          } else if (row.kind === 'input') {
            const el = document.getElementById(`setting-input-${row.id}`);
            if (el instanceof HTMLInputElement) el.focus();
          }
        }
      }
    },
    [
      addFocusIdx,
      addOpen,
      appFocus,
      appIdx,
      apps.length,
      confirmFocusIdx,
      confirmModal,
      ctxMenu,
      goBack,
      handleEnterHost,
      handleLaunchApp,
      handleQuitApp,
      hostFocus,
      hostIdx,
      hosts,
      infoModal,
      openAppOptions,
      openHostOptions,
      openSettings,
      page,
      pairState,
      renameFocusIdx,
      renameTarget,
      segue,
      selectedApp,
      settingsCat,
      settingsRowIdx,
      settingsRows,
      settingsZone,
    ]
  );

  navRef.current = handleNavAction;

  // Keyboard mapping mirrors gamepad exactly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      if (inInput) {
        if (e.key === 'Escape') {
          e.preventDefault();
          target.blur();
          if (addOpen || renameTarget) goBack();
        }
        return;
      }

      const map: Record<string, PadAction> = {
        ArrowLeft: 'left',
        ArrowRight: 'right',
        ArrowUp: 'up',
        ArrowDown: 'down',
        Enter: 'confirm',
        ' ': 'confirm',
        Escape: 'back',
        Backspace: 'back',
        y: 'options',
        Y: 'options',
        x: 'actionX',
        X: 'actionX',
        q: 'lb',
        Q: 'lb',
        e: 'rb',
        E: 'rb',
        m: 'menu',
        M: 'menu',
      };
      const act = map[e.key];
      if (act) {
        e.preventDefault();
        handleNavAction(act);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addOpen, goBack, handleNavAction, renameTarget]);

  const g = GLYPHS[prefs.glyph];

  return (
    <MotionConfig reducedMotion="user">
      <div className="shell">
        <div className="ambient" />

        {/* Live blurred box-art backdrop (Apps view) */}
        <AnimatePresence initial={false}>
          {page === 'apps' && selectedApp?.boxartUrl && (
            <motion.div
              key={selectedApp.boxartUrl}
              className="art-backdrop"
              style={{ backgroundImage: `url("${selectedApp.boxartUrl}")` }}
              initial={{ opacity: 0 }}
              animate={{
                opacity: prefs.theme === 'dark' ? 0.42 : 0.22,
                transition: { duration: 0.36, ease: EASE_OUT },
              }}
              exit={{ opacity: 0, transition: { duration: 0.26, ease: EASE_OUT } }}
            />
          )}
        </AnimatePresence>
        {page === 'apps' && <div className="art-scrim" />}

        {/* Quiet oversized monitor watermark (Hosts view) */}
        {page === 'hosts' && (
          <Monitor className="watermark" strokeWidth={0.85} aria-hidden="true" />
        )}

        {/* Fixed 64px borderless Top Bar */}
        <header className="topbar" data-tauri-drag-region>
          <div className="tb-left">
            {page === 'hosts' ? (
              <button
                type="button"
                className="nav-link active"
                onClick={() => setPage('hosts')}
              >
                串流
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={`back-btn ${page === 'apps' && appFocus === 'topBack' ? 'focused' : ''}`}
                  onClick={goBack}
                >
                  <ChevronLeft size={16} strokeWidth={2.4} />
                  <span>返回</span>
                </button>
                <span className="app-crumb">
                  {page === 'apps' ? activeHost?.name ?? '应用' : '设置'}
                </span>
              </>
            )}
          </div>

          <div className="tb-right">
            {page === 'hosts' && (
              <>
                {!isTauri() && (
                  <span className="mode-badge" title="浏览器预览模式，打包成 Tauri exe 后将自动调用真实 Moonlight.exe">
                    预览模式
                  </span>
                )}
                <button
                  type="button"
                  className={`icon-btn ${hostFocus === 'topAdd' ? 'focused' : ''}`}
                  aria-label="添加主机"
                  title="添加主机"
                  onMouseEnter={() => setHostFocus('topAdd')}
                  onClick={() => setAddOpen(true)}
                >
                  <Plus size={18} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  className={`icon-btn ${hostFocus === 'topSettings' ? 'focused' : ''}`}
                  aria-label="设置"
                  title="设置"
                  onMouseEnter={() => setHostFocus('topSettings')}
                  onClick={openSettings}
                >
                  <Settings size={18} strokeWidth={1.9} />
                </button>
                <span>{clock}</span>
              </>
            )}
            {page === 'apps' && (
              <>
                <button
                  type="button"
                  className={`icon-btn ${appFocus === 'topOptions' ? 'focused' : ''}`}
                  aria-label="应用选项"
                  onMouseEnter={() => setAppFocus('topOptions')}
                  onClick={() => {
                    if (selectedApp) openAppOptions(selectedApp, { x: window.innerWidth - 310, y: 74 });
                  }}
                >
                  <MoreHorizontal size={18} />
                </button>
                <span>{clock}</span>
              </>
            )}
            {page === 'settings' && (
              <span className="app-ver">Moonlight NG Shell · v0.1</span>
            )}
          </div>
        </header>

        {/* Main View Stage with directional spatial transition */}
        <div className="workspace">
          <div className="view-stage">
            <AnimatePresence mode="popLayout" custom={direction} initial={false}>
              <motion.div
                key={page}
                className="view-pane"
                custom={direction}
                variants={VIEW_TRANSITION}
                initial="enter"
                animate="center"
                exit="exit"
              >
                {page === 'hosts' && (
                  <HostsView
                    hosts={hosts}
                    selectedIndex={hostIdx}
                    focusZone={hostFocus}
                    autoDiscover={prefs.enableMdns}
                    onSelectIndex={(idx) => {
                      setHostIdx(idx);
                      setHostFocus('rail');
                    }}
                    onEnterHost={(h) => void handleEnterHost(h)}
                    onOpenOptions={openHostOptions}
                    onOpenAdd={() => setAddOpen(true)}
                  />
                )}
                {page === 'apps' && (
                  <AppsView
                    apps={apps}
                    prefs={prefs}
                    selectedIndex={appIdx}
                    focusZone={appFocus}
                    loading={appsLoading}
                    error={appsError}
                    onSelectIndex={(idx) => {
                      setAppIdx(idx);
                      setAppFocus('rail');
                    }}
                    onLaunchApp={(a) => void handleLaunchApp(a)}
                    onQuitApp={handleQuitApp}
                    onOpenOptions={openAppOptions}
                  />
                )}
                {page === 'settings' && (
                  <SettingsView
                    activeCat={settingsCat}
                    focusZone={settingsZone}
                    focusedRowIdx={settingsRowIdx}
                    rows={settingsRows}
                    onSelectCat={(cat) => {
                      setSettingsCat(cat);
                      setSettingsZone('cats');
                    }}
                    onFocusRow={(idx) => {
                      setSettingsZone('rows');
                      setSettingsRowIdx(idx);
                    }}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* Fixed 40px Hint Bar */}
        <footer className="hintbar">
          <div className="hrow">
            {page === 'hosts' && hostFocus === 'topAdd' && (
              <span className="h"><span className="k">{g.a}</span>添加主机</span>
            )}
            {page === 'hosts' && hostFocus === 'topSettings' && (
              <span className="h"><span className="k">{g.a}</span>打开设置</span>
            )}
            {page === 'hosts' && hostFocus !== 'topAdd' && hostFocus !== 'topSettings' && (
              <>
                <span className="h">
                  <span className="k">{g.a}</span>
                  {hosts.length === 0 ? '手动添加' : '进入'}
                </span>
                {hosts.length > 0 && (
                  <span className="h">
                    <span className="k">{g.y}</span>
                    <span className="kp">Menu</span>
                    选项
                  </span>
                )}
              </>
            )}
            {page === 'apps' && appFocus === 'topBack' && (
              <span className="h"><span className="k">{g.a}</span>返回主机</span>
            )}
            {page === 'apps' && appFocus === 'topOptions' && (
              <span className="h"><span className="k">{g.a}</span>应用选项</span>
            )}
            {page === 'apps' && appFocus !== 'topBack' && appFocus !== 'topOptions' && (
              <>
                <span className="h">
                  <span className="k">{g.a}</span>
                  {selectedApp?.running ? '继续游戏' : '启动游戏'}
                </span>
                <span className="h"><span className="k">{g.b}</span>返回主机</span>
                <span className="h">
                  <span className="k">{g.y}</span>
                  <span className="kp">Menu</span>
                  选项
                </span>
              </>
            )}
            {page === 'settings' && settingsZone === 'cats' && (
              <>
                <span className="h"><span className="k">{g.a}</span>进入分类</span>
                <span className="h"><span className="kp">LB / RB</span>切换分类</span>
                <span className="h"><span className="k">{g.b}</span>返回并保存</span>
              </>
            )}
            {page === 'settings' && settingsZone === 'rows' && (
              <>
                <span className="h"><span className="k">{g.a}</span>切换</span>
                <span className="h"><span className="kp">← / →</span>调整</span>
                <span className="h"><span className="k">{g.b}</span>返回分类</span>
              </>
            )}
          </div>
          <div className="hrow">
            {page === 'hosts' && (hostFocus === 'topAdd' || hostFocus === 'topSettings') && (
              <span>← / → 切换 · ↓ 返回列表</span>
            )}
            {page === 'hosts' && hostFocus !== 'topAdd' && hostFocus !== 'topSettings' && (
              <span>↑ 添加 · 设置</span>
            )}
            {page === 'apps' && (appFocus === 'topBack' || appFocus === 'topOptions') && (
              <span>← / → 切换 · ↓ 返回列表</span>
            )}
            {page === 'apps' && appFocus !== 'topBack' && appFocus !== 'topOptions' && (
              <span>↑ 返回 · 选项</span>
            )}
            {page === 'settings' && <span>修改即时生效</span>}
          </div>
        </footer>

        {/* Modals & Overlays */}
        <AddPcModal
          open={addOpen}
          focusIndex={addFocusIdx}
          onClose={() => setAddOpen(false)}
          onSubmit={handleAddHost}
        />

        <PinPairModal
          open={Boolean(pairState)}
          hostName={pairState?.host.name ?? ''}
          pin={pairState?.pin ?? '0000'}
          error={pairState?.error ?? null}
          onCancel={() => setPairState(null)}
        />

        <RenamePcModal
          open={Boolean(renameTarget)}
          initialName={renameTarget?.name ?? ''}
          focusIndex={renameFocusIdx}
          onClose={() => setRenameTarget(null)}
          onSave={(name) => {
            if (!renameTarget) return;
            void renameHostRpc(renameTarget.uuid ?? renameTarget.id, name, prefs.moonlightPath);
            setHosts((prev) =>
              prev.map((h) => (h.id === renameTarget.id ? { ...h, name } : h))
            );
            showToast(`已重命名为 ${name}`);
          }}
        />

        <InfoModal
          open={Boolean(infoModal)}
          kicker={infoModal?.kicker ?? ''}
          title={infoModal?.title ?? ''}
          lines={infoModal?.lines ?? []}
          onClose={() => setInfoModal(null)}
        />

        <ConfirmModal
          open={Boolean(confirmModal)}
          title={confirmModal?.title ?? ''}
          message={confirmModal?.message ?? ''}
          confirmLabel={confirmModal?.confirmLabel ?? '确定'}
          focusIndex={confirmFocusIdx}
          onCancel={() => setConfirmModal(null)}
          onConfirm={() => confirmModal?.onConfirm()}
        />

        <ContextMenuOverlay
          open={Boolean(ctxMenu)}
          anchor={ctxMenu?.anchor ?? { x: 240, y: 120 }}
          sourceRect={ctxMenu?.sourceRect ?? null}
          sourceContent={
            ctxMenu?.sourceHost ? (
              <div className="host-wrap selected" style={{ pointerEvents: 'none' }}>
                <div className="host-tile-shell" style={{ transform: 'scale(1.045)' }}>
                  <div className="shared-ring" />
                  <div
                    className={`host-tile ${
                      !ctxMenu.sourceHost.online
                        ? 'offline'
                        : ctxMenu.sourceHost.paired
                          ? 'online-paired'
                          : 'online-unpaired'
                    }`}
                  >
                    <span
                      className="tile-dot"
                      style={{
                        background: !ctxMenu.sourceHost.online
                          ? 'var(--ink-3)'
                          : ctxMenu.sourceHost.paired
                            ? 'var(--sig-green)'
                            : 'var(--sig-amber)',
                      }}
                    />
                    {ctxMenu.sourceHost.online && !ctxMenu.sourceHost.paired ? (
                      <Lock size={44} strokeWidth={1.55} />
                    ) : (
                      <Monitor size={46} strokeWidth={1.5} />
                    )}
                  </div>
                </div>
                <span className="host-label">{ctxMenu.sourceHost.name}</span>
              </div>
            ) : null
          }
          items={ctxMenu?.items ?? []}
          activeIndex={ctxMenu?.activeIndex ?? 0}
          onHoverIndex={(idx) =>
            setCtxMenu((prev) => (prev ? { ...prev, activeIndex: idx } : null))
          }
          onClose={() => setCtxMenu(null)}
        />

        <StreamSegueOverlay
          open={Boolean(segue)}
          title={segue?.title ?? ''}
          hint={segue?.hint ?? ''}
          artUrl={segue?.artUrl}
          onClose={() => setSegue(null)}
        />

        <AnimatePresence>
          {toast && (
            <motion.div
              className="toast"
              initial={{ opacity: 0, transform: 'translate(-50%, 10px) scale(0.96)' }}
              animate={{
                opacity: 1,
                transform: 'translate(-50%, 0px) scale(1)',
                transition: { duration: 0.2, ease: EASE_OUT },
              }}
              exit={{
                opacity: 0,
                transform: 'translate(-50%, 6px) scale(0.97)',
                transition: { duration: 0.14, ease: EASE_OUT },
              }}
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
