import { useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Lock, Monitor, Plus } from 'lucide-react';
import type { HostRecord } from '../lib/types';
import { EASE_OUT, SPRING_FOCUS } from '../lib/motion';

export function HostsView({
  hosts,
  selectedIndex,
  focusZone,
  onSelectIndex,
  onEnterHost,
  onOpenOptions,
  onOpenAdd,
}: {
  hosts: HostRecord[];
  selectedIndex: number;
  focusZone: 'rail' | 'cta' | 'options';
  onSelectIndex: (idx: number) => void;
  onEnterHost: (host: HostRecord) => void;
  onOpenOptions: (host: HostRecord, anchor: { x: number; y: number }) => void;
  onOpenAdd: () => void;
}) {
  const tileRefs = useRef<(HTMLDivElement | null)[]>([]);
  const totalSlots = hosts.length + 1; // + Add PC tile
  const safeIdx = Math.min(Math.max(0, selectedIndex), totalSlots - 1);
  const selectedHost = safeIdx < hosts.length ? hosts[safeIdx] : null;

  const railOffset = Math.max(0, safeIdx - 3) * -172;

  const openMenuAt = (host: HostRecord, idx: number) => {
    const el = tileRefs.current[idx];
    if (el) {
      const r = el.getBoundingClientRect();
      onOpenOptions(host, { x: r.right + 16, y: r.top });
    } else {
      onOpenOptions(host, { x: 240, y: 112 });
    }
  };

  return (
    <div className="hosts-layout">
      <div className="rail-viewport">
        <motion.div
          className="host-rail"
          animate={{ x: railOffset }}
          transition={{ duration: 0.28, ease: EASE_OUT }}
        >
          {hosts.map((host, idx) => {
            const isSelected = idx === safeIdx;
            const tileClass = !host.online
              ? 'offline'
              : host.paired
                ? 'online-paired'
                : 'online-unpaired';
            const dotColor = !host.online
              ? 'var(--ink-3)'
              : host.paired
                ? 'var(--sig-green)'
                : 'var(--sig-amber)';

            return (
              <div
                key={host.id}
                ref={(el) => {
                  tileRefs.current[idx] = el;
                }}
                className={`host-wrap ${isSelected ? 'selected' : ''}`}
                onClick={() => {
                  if (isSelected) {
                    onEnterHost(host);
                  } else {
                    onSelectIndex(idx);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onSelectIndex(idx);
                  openMenuAt(host, idx);
                }}
              >
                <div
                  className="host-tile-shell"
                  style={{
                    transform: isSelected && focusZone === 'rail' ? 'scale(1.045)' : 'scale(1)',
                  }}
                >
                  {isSelected && focusZone === 'rail' && (
                    <motion.div
                      layoutId="hosts-focus-ring"
                      className="shared-ring"
                      transition={SPRING_FOCUS}
                    />
                  )}
                  <div className={`host-tile ${tileClass}`}>
                    <span className="tile-dot" style={{ background: dotColor }} />
                    {host.online && !host.paired ? (
                      <Lock size={44} strokeWidth={1.55} />
                    ) : (
                      <Monitor size={46} strokeWidth={1.5} />
                    )}
                  </div>
                </div>
                <span className="host-label">{host.name}</span>
              </div>
            );
          })}

          <div
            ref={(el) => {
              tileRefs.current[hosts.length] = el;
            }}
            className={`host-wrap ${safeIdx === hosts.length ? 'selected' : ''}`}
            onClick={() => {
              if (safeIdx === hosts.length) {
                onOpenAdd();
              } else {
                onSelectIndex(hosts.length);
              }
            }}
          >
            <div
              className="host-tile-shell"
              style={{
                transform:
                  safeIdx === hosts.length && focusZone === 'rail' ? 'scale(1.045)' : 'scale(1)',
              }}
            >
              {safeIdx === hosts.length && focusZone === 'rail' && (
                <motion.div
                  layoutId="hosts-focus-ring"
                  className="shared-ring"
                  transition={SPRING_FOCUS}
                />
              )}
              <div className="host-tile add">
                <Plus size={34} strokeWidth={1.7} />
              </div>
            </div>
            <span className="host-label">添加主机</span>
          </div>
        </motion.div>
      </div>

      <div className="hero">
        <div className="hero-copy">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={selectedHost ? selectedHost.id : 'add-host-slot'}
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
              style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              {selectedHost ? (
                <>
                  <div className="hero-eye">
                    <span
                      className={`dot ${
                        !selectedHost.online
                          ? 'muted'
                          : selectedHost.paired
                            ? 'green'
                            : 'amber'
                      }`}
                    />
                    {!selectedHost.online
                      ? '离线'
                      : selectedHost.paired
                        ? '在线 · 已配对'
                        : '在线 · 未配对'}
                  </div>
                  <h1 className="hero-title">{selectedHost.name}</h1>
                  <p className="hero-sub">
                    {selectedHost.address}
                    {selectedHost.latencyMs !== null ? ` · 延迟 ${selectedHost.latencyMs} ms` : ''}
                    {selectedHost.software ? ` · ${selectedHost.software}` : ''}
                  </p>
                </>
              ) : (
                <>
                  <div className="hero-eye">
                    <span className="dot muted" />
                    手动连接局域网或远程主机
                  </div>
                  <h1 className="hero-title">添加主机</h1>
                  <p className="hero-sub">支持 Sunshine、Apollo 与 GameStream</p>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="hero-actions">
          {selectedHost ? (
            <>
              <button
                type="button"
                className={`btn solid ${focusZone === 'cta' ? 'focused' : ''}`}
                onClick={() => onEnterHost(selectedHost)}
              >
                {!selectedHost.online
                  ? selectedHost.wakeable
                    ? '唤醒主机'
                    : '选项'
                  : selectedHost.paired
                    ? '进入'
                    : '配对'}
              </button>
              <button
                type="button"
                className={`btn ${focusZone === 'options' ? 'focused' : ''}`}
                onClick={() => openMenuAt(selectedHost, safeIdx)}
              >
                选项
              </button>
            </>
          ) : (
            <button
              type="button"
              className={`btn solid ${focusZone === 'cta' ? 'focused' : ''}`}
              onClick={onOpenAdd}
            >
              添加主机
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
