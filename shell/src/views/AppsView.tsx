import { useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { AppRecord, StreamPrefs } from '../lib/types';
import { EASE_OUT, SPRING_FOCUS } from '../lib/motion';

export type AppFocusZone = 'topBack' | 'topOptions' | 'rail' | 'cta' | 'quit' | 'options';

export function AppsView({
  apps,
  prefs,
  selectedIndex,
  focusZone,
  loading,
  error,
  onSelectIndex,
  onLaunchApp,
  onQuitApp,
  onOpenOptions,
}: {
  apps: AppRecord[];
  prefs: StreamPrefs;
  selectedIndex: number;
  focusZone: AppFocusZone;
  loading: boolean;
  error: string | null;
  onSelectIndex: (idx: number) => void;
  onLaunchApp: (app: AppRecord) => void;
  onQuitApp: (app: AppRecord) => void;
  onOpenOptions: (app: AppRecord, anchor: { x: number; y: number }) => void;
}) {
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const safeIdx = apps.length > 0 ? Math.min(Math.max(0, selectedIndex), apps.length - 1) : 0;
  const selectedApp = apps[safeIdx] ?? null;
  const railOffset = Math.max(0, safeIdx - 3) * -218;

  const openMenuAt = (app: AppRecord, idx: number) => {
    const el = slotRefs.current[idx];
    if (el) {
      const r = el.getBoundingClientRect();
      onOpenOptions(app, { x: r.right + 16, y: r.top });
    } else {
      onOpenOptions(app, { x: 280, y: 120 });
    }
  };

  if (loading && apps.length === 0) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
        <span className="spinner lg" />
        <p className="hero-sub">正在拉取应用列表…</p>
      </div>
    );
  }

  if (error && apps.length === 0) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, textAlign: 'center' }}>
        <h2 className="sheet-title">无法获取应用列表</h2>
        <p className="sheet-sub" style={{ maxWidth: 460 }}>{error}</p>
      </div>
    );
  }

  if (apps.length === 0) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <p className="hero-sub">此主机暂未配置可显示的应用</p>
      </div>
    );
  }

  const codecLabel = prefs.videoCodec === 'auto' ? 'Auto' : prefs.videoCodec;

  return (
    <div className="apps-layout">
      <div className="rail-viewport">
        <motion.div
          className="poster-rail"
          animate={{ x: railOffset }}
          transition={{ duration: 0.28, ease: EASE_OUT }}
        >
          {apps.map((app, idx) => {
            const isSelected = idx === safeIdx;
            return (
              <div
                key={app.id}
                id={`app-slot-${idx}`}
                ref={(el) => {
                  slotRefs.current[idx] = el;
                }}
                className={`poster-slot ${isSelected ? 'selected' : ''} ${app.hidden ? 'hidden-app' : ''}`}
                style={{
                  transform: isSelected && focusZone === 'rail' ? 'scale(1.06)' : 'scale(1)',
                  transition: 'transform 200ms var(--ease-out)',
                  zIndex: isSelected ? 3 : 1,
                }}
                onClick={() => {
                  if (isSelected) {
                    onLaunchApp(app);
                  } else {
                    onSelectIndex(idx);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onSelectIndex(idx);
                  openMenuAt(app, idx);
                }}
              >
                {isSelected && focusZone === 'rail' && (
                  <motion.div
                    layoutId="apps-focus-ring"
                    className="shared-ring poster-ring"
                    transition={SPRING_FOCUS}
                  />
                )}
                <div className="poster">
                  {app.boxartUrl && (
                    <img className="poster-img" src={app.boxartUrl} alt={app.name} draggable={false} />
                  )}
                  <div className="poster-scrim" />
                  {app.running && (
                    <span className="poster-live">
                      <span className="dot green" />
                      运行中
                    </span>
                  )}
                  <div className="poster-title">{app.name}</div>
                </div>
              </div>
            );
          })}
        </motion.div>
      </div>

      {selectedApp && (
        <div className="hero" style={{ gap: 10 }}>
          <div className="hero-copy" style={{ minHeight: 104 }}>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={selectedApp.id}
                initial={{ opacity: 0, transform: 'translateY(8px)', filter: 'blur(2px)' }}
                animate={{
                  opacity: 1,
                  transform: 'translateY(0px)',
                  filter: 'blur(0px)',
                  transition: { duration: 0.19, ease: EASE_OUT },
                }}
                exit={{
                  opacity: 0,
                  transform: 'translateY(-6px)',
                  filter: 'blur(2px)',
                  transition: { duration: 0.13, ease: EASE_OUT },
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                <div className="hero-eye">
                  <span className={`dot ${selectedApp.running ? 'green' : 'muted'}`} />
                  {selectedApp.running ? '正在主机运行' : '就绪'}
                </div>
                <h1 className="hero-title" style={{ fontSize: 'clamp(34px, 3.5vw, 46px)' }}>
                  {selectedApp.name}
                </h1>
                <p className="hero-sub">
                  {prefs.height}p · {prefs.fps} fps
                  {prefs.hdr ? ' · HDR' : ''} · {codecLabel}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="hero-actions" style={{ marginTop: 6 }}>
            <button
              type="button"
              className={`btn solid ${focusZone === 'cta' ? 'focused' : ''}`}
              onClick={() => onLaunchApp(selectedApp)}
            >
              {selectedApp.running ? '继续游戏' : '启动游戏'}
            </button>
            {selectedApp.running && (
              <button
                type="button"
                className={`btn danger-text ${focusZone === 'quit' ? 'focused' : ''}`}
                onClick={() => onQuitApp(selectedApp)}
              >
                退出游戏
              </button>
            )}
            <button
              type="button"
              className={`btn ${focusZone === 'options' ? 'focused' : ''}`}
              onClick={() => openMenuAt(selectedApp, safeIdx)}
            >
              选项
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
