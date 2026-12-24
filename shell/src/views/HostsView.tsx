import { useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Lock, Monitor, Plus } from 'lucide-react';
import type { HostRecord } from '../lib/types';
import { EASE_OUT, SPRING_FOCUS } from '../lib/motion';

export type HostFocusZone = 'topAdd' | 'topSettings' | 'rail' | 'cta' | 'options';

export function HostsView({
  hosts,
  selectedIndex,
  focusZone,
  autoDiscover,
  onSelectIndex,
  onEnterHost,
  onOpenOptions,
  onOpenAdd,
}: {
  hosts: HostRecord[];
  selectedIndex: number;
  focusZone: HostFocusZone;
  autoDiscover: boolean;
  onSelectIndex: (idx: number) => void;
  onEnterHost: (host: HostRecord) => void;
  onOpenOptions: (host: HostRecord, anchor: { x: number; y: number }) => void;
  onOpenAdd: () => void;
}) {
  const tileRefs = useRef<(HTMLDivElement | null)[]>([]);
  const safeIdx = hosts.length > 0 ? Math.min(Math.max(0, selectedIndex), hosts.length - 1) : 0;
  const selectedHost = hosts.length > 0 ? hosts[safeIdx] : null;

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

  if (hosts.length === 0) {
    return (
      <div className="hosts-layout">
        <div style={{ flex: 1 }} />
        <div className="hero">
          <div className="hero-copy">
            <div className="hero-eye">
              <span className={`dot ${autoDiscover ? 'green' : 'muted'}`} />
              {autoDiscover ? '正在自动搜索局域网主机…' : '自动发现已关闭'}
            </div>
            <h1 className="hero-title">暂无串流主机</h1>
            <p className="hero-sub">
              {autoDiscover
                ? '确保电脑已开启 Sunshine、Apollo 或 GameStream，也可手动输入 IP'
                : '点击右上角 + 或下方按钮手动输入主机 IP'}
            </p>
          </div>
          <div className="hero-actions">
            <button
              type="button"
              className={`btn solid ${focusZone === 'cta' ? 'focused' : ''}`}
              onClick={onOpenAdd}
            >
              <Plus size={17} strokeWidth={2.2} />
              手动添加主机
            </button>
          </div>
        </div>
      </div>
    );
  }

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
                id={`host-tile-${idx}`}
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
        </motion.div>
      </div>

      {selectedHost && (
        <div className="hero">
          <div className="hero-copy">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={selectedHost.id}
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
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="hero-actions">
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
          </div>
        </div>
      )}
    </div>
  );
}
