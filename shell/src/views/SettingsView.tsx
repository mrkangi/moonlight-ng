import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Gamepad2,
  Keyboard,
  Monitor,
  Server,
  SlidersHorizontal,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { MonoSlider, MonoSwitch, SegBar } from '../components/Controls';
import { EASE_OUT, SPRING_FOCUS } from '../lib/motion';
import type { SettingsCatId, StreamPrefs } from '../lib/types';

export const SETTINGS_CATS: {
  id: SettingsCatId;
  label: string;
  icon: typeof Monitor;
}[] = [
  { id: 'basic', label: '基础', icon: Monitor },
  { id: 'audio', label: '音频', icon: Volume2 },
  { id: 'host', label: '主机', icon: Server },
  { id: 'interface', label: '界面', icon: Sparkles },
  { id: 'input', label: '输入', icon: Keyboard },
  { id: 'gamepad', label: '手柄', icon: Gamepad2 },
  { id: 'advanced', label: '高级', icon: SlidersHorizontal },
];

const RESOLUTIONS = [
  { width: 1280, height: 720, label: '720p' },
  { width: 1920, height: 1080, label: '1080p' },
  { width: 2560, height: 1440, label: '1440p' },
  { width: 3840, height: 2160, label: '4K' },
];

export type SettingRowDef =
  | {
      id: string;
      group: string;
      label: string;
      desc?: string;
      kind: 'switch';
      value: boolean;
      onToggle: (next: boolean) => void;
    }
  | {
      id: string;
      group: string;
      label: string;
      desc?: string;
      kind: 'segment';
      value: string | number;
      options: { value: string | number; label: string }[];
      onSelect: (next: string | number) => void;
    }
  | {
      id: string;
      group: string;
      label: string;
      desc?: string;
      kind: 'slider';
      value: number;
      min: number;
      max: number;
      step: number;
      format: (v: number) => string;
      onChange: (v: number) => void;
    }
  | {
      id: string;
      group: string;
      label: string;
      desc?: string;
      kind: 'status';
      valueText: string;
      dotClass: string;
    }
  | {
      id: string;
      group: string;
      label: string;
      desc?: string;
      kind: 'input';
      value: string;
      placeholder: string;
      onChange: (v: string) => void;
    }
  | {
      id: string;
      group: string;
      label: string;
      desc?: string;
      kind: 'button';
      buttonLabel: string;
      danger?: boolean;
      onPress: () => void;
    };

export function buildSettingsRows(
  cat: SettingsCatId,
  prefs: StreamPrefs,
  moonlightFound: string | null,
  gamepadName: string | null,
  onUpdatePrefs: (patch: Partial<StreamPrefs>) => void,
  onResetPrefs: () => void
): SettingRowDef[] {
  const resKey = `${prefs.width}x${prefs.height}`;

  if (cat === 'basic') {
    return [
      {
        id: 'resolution',
        group: '视频',
        label: '分辨率',
        kind: 'segment',
        value: resKey,
        options: RESOLUTIONS.map((r) => ({ value: `${r.width}x${r.height}`, label: r.label })),
        onSelect: (val) => {
          const hit = RESOLUTIONS.find((r) => `${r.width}x${r.height}` === val);
          if (hit) onUpdatePrefs({ width: hit.width, height: hit.height });
        },
      },
      {
        id: 'fps',
        group: '视频',
        label: '帧率',
        kind: 'segment',
        value: prefs.fps,
        options: [
          { value: 60, label: '60' },
          { value: 120, label: '120' },
          { value: 144, label: '144' },
        ],
        onSelect: (fps) => onUpdatePrefs({ fps: Number(fps) }),
      },
      {
        id: 'bitrate',
        group: '视频',
        label: '视频码率',
        kind: 'slider',
        value: Math.round(prefs.bitrateKbps / 1000),
        min: 5,
        max: 150,
        step: 5,
        format: (v) => `${v} Mbps`,
        onChange: (mbps) => onUpdatePrefs({ bitrateKbps: mbps * 1000 }),
      },
      {
        id: 'codec',
        group: '视频',
        label: '视频编码',
        kind: 'segment',
        value: prefs.videoCodec,
        options: [
          { value: 'H.264', label: 'H.264' },
          { value: 'HEVC', label: 'HEVC' },
          { value: 'AV1', label: 'AV1' },
          { value: 'auto', label: '自动' },
        ],
        onSelect: (v) => onUpdatePrefs({ videoCodec: v as StreamPrefs['videoCodec'] }),
      },
      {
        id: 'hdr',
        group: '显示',
        label: 'HDR 串流',
        kind: 'switch',
        value: prefs.hdr,
        onToggle: (hdr) => onUpdatePrefs({ hdr }),
      },
      {
        id: 'yuv444',
        group: '显示',
        label: 'YUV 4:4:4',
        kind: 'switch',
        value: prefs.yuv444,
        onToggle: (yuv444) => onUpdatePrefs({ yuv444 }),
      },
      {
        id: 'displayMode',
        group: '显示',
        label: '串流画面模式',
        kind: 'segment',
        value: prefs.displayMode,
        options: [
          { value: 'windowed', label: '窗口' },
          { value: 'fullscreen', label: '全屏' },
          { value: 'borderless', label: '无边框' },
        ],
        onSelect: (v) => onUpdatePrefs({ displayMode: v as StreamPrefs['displayMode'] }),
      },
    ];
  }

  if (cat === 'audio') {
    return [
      {
        id: 'audioConfig',
        group: '输出',
        label: '声道配置',
        kind: 'segment',
        value: prefs.audioConfig,
        options: [
          { value: 'stereo', label: '立体声' },
          { value: '5.1-surround', label: '5.1' },
          { value: '7.1-surround', label: '7.1' },
        ],
        onSelect: (v) => onUpdatePrefs({ audioConfig: v as StreamPrefs['audioConfig'] }),
      },
      {
        id: 'audioOnHost',
        group: '输出',
        label: '在主机同时播放音频',
        desc: '串流时保留被控电脑扬声器输出',
        kind: 'switch',
        value: prefs.audioOnHost,
        onToggle: (audioOnHost) => onUpdatePrefs({ audioOnHost }),
      },
      {
        id: 'muteOnFocusLoss',
        group: '输出',
        label: '失去焦点时静音',
        kind: 'switch',
        value: prefs.muteOnFocusLoss,
        onToggle: (muteOnFocusLoss) => onUpdatePrefs({ muteOnFocusLoss }),
      },
    ];
  }

  if (cat === 'host') {
    return [
      {
        id: 'enableMdns',
        group: '主机行为',
        label: '自动发现局域网主机',
        kind: 'switch',
        value: prefs.enableMdns,
        onToggle: (enableMdns) => onUpdatePrefs({ enableMdns }),
      },
      {
        id: 'gameOptimization',
        group: '主机行为',
        label: '游戏画面优化',
        desc: '允许主机按掌机分辨率自动调整游戏设置',
        kind: 'switch',
        value: prefs.gameOptimization,
        onToggle: (gameOptimization) => onUpdatePrefs({ gameOptimization }),
      },
      {
        id: 'quitAfter',
        group: '主机行为',
        label: '断开后退出主机应用',
        kind: 'switch',
        value: prefs.quitAfter,
        onToggle: (quitAfter) => onUpdatePrefs({ quitAfter }),
      },
      {
        id: 'keepAwake',
        group: '主机行为',
        label: '串流时保持屏幕常亮',
        kind: 'switch',
        value: prefs.keepAwake,
        onToggle: (keepAwake) => onUpdatePrefs({ keepAwake }),
      },
    ];
  }

  if (cat === 'interface') {
    return [
      {
        id: 'shellMode',
        group: '外观与启动',
        label: '启动器显示模式',
        kind: 'segment',
        value: prefs.shellMode,
        options: [
          { value: 'fullscreen', label: '全屏' },
          { value: 'borderless', label: '无边框' },
          { value: 'windowed', label: '窗口' },
        ],
        onSelect: (v) => onUpdatePrefs({ shellMode: v as StreamPrefs['shellMode'] }),
      },
      {
        id: 'theme',
        group: '外观与启动',
        label: '外观主题',
        kind: 'segment',
        value: prefs.theme,
        options: [
          { value: 'dark', label: '深邃黑' },
          { value: 'light', label: '霜白' },
        ],
        onSelect: (v) => onUpdatePrefs({ theme: v as StreamPrefs['theme'] }),
      },
      {
        id: 'glyph',
        group: '外观与启动',
        label: '按键提示图标',
        kind: 'segment',
        value: prefs.glyph,
        options: [
          { value: 'xbox', label: 'Xbox' },
          { value: 'ps', label: 'PlayStation' },
        ],
        onSelect: (v) => onUpdatePrefs({ glyph: v as StreamPrefs['glyph'] }),
      },
      {
        id: 'perfOverlay',
        group: '外观与启动',
        label: '串流时显示性能统计',
        kind: 'switch',
        value: prefs.performanceOverlay,
        onToggle: (performanceOverlay) => onUpdatePrefs({ performanceOverlay }),
      },
    ];
  }

  if (cat === 'input') {
    return [
      {
        id: 'absoluteMouse',
        group: '鼠标与触控',
        label: '远程桌面鼠标优化',
        kind: 'switch',
        value: prefs.absoluteMouse,
        onToggle: (absoluteMouse) => onUpdatePrefs({ absoluteMouse }),
      },
      {
        id: 'swapMouseButtons',
        group: '鼠标与触控',
        label: '交换鼠标左右键',
        kind: 'switch',
        value: prefs.swapMouseButtons,
        onToggle: (swapMouseButtons) => onUpdatePrefs({ swapMouseButtons }),
      },
      {
        id: 'touchscreenTrackpad',
        group: '鼠标与触控',
        label: '触屏模拟触控板',
        kind: 'switch',
        value: prefs.touchscreenTrackpad,
        onToggle: (touchscreenTrackpad) => onUpdatePrefs({ touchscreenTrackpad }),
      },
      {
        id: 'reverseScroll',
        group: '鼠标与触控',
        label: '反转滚轮方向',
        kind: 'switch',
        value: prefs.reverseScroll,
        onToggle: (reverseScroll) => onUpdatePrefs({ reverseScroll }),
      },
      {
        id: 'captureSystemKeys',
        group: '鼠标与触控',
        label: '捕获系统快捷键',
        kind: 'segment',
        value: prefs.captureSystemKeys,
        options: [
          { value: 'never', label: '从不' },
          { value: 'fullscreen', label: '全屏' },
          { value: 'always', label: '始终' },
        ],
        onSelect: (v) =>
          onUpdatePrefs({ captureSystemKeys: v as StreamPrefs['captureSystemKeys'] }),
      },
    ];
  }

  if (cat === 'gamepad') {
    return [
      {
        id: 'padStatus',
        group: '控制器',
        label: '当前手柄状态',
        kind: 'status',
        dotClass: gamepadName ? 'green' : 'muted',
        valueText: gamepadName ? gamepadName.slice(0, 32) : '未检测到手柄（可用键盘操作）',
      },
      {
        id: 'multiController',
        group: '控制器',
        label: '多手柄支持',
        kind: 'switch',
        value: prefs.multiController,
        onToggle: (multiController) => onUpdatePrefs({ multiController }),
      },
      {
        id: 'swapFaceButtons',
        group: '控制器',
        label: '交换 A/B 与 X/Y（任天堂布局）',
        kind: 'switch',
        value: prefs.swapFaceButtons,
        onToggle: (swapFaceButtons) => onUpdatePrefs({ swapFaceButtons }),
      },
      {
        id: 'guideButtonCombo',
        group: '控制器',
        label: '模拟 PS / Guide 键',
        desc: '无 PS 键时组合触发；长按不会误开鼠标模式',
        kind: 'segment',
        value: prefs.guideButtonCombo,
        options: [
          { value: 'off', label: '关闭' },
          { value: 'select-start', label: 'Sel+Start' },
          { value: 'select-l3', label: 'Sel+L3' },
          { value: 'select-r3', label: 'Sel+R3' },
          { value: 'lb-rb-select', label: 'LB+RB+Sel' },
        ],
        onSelect: (v) =>
          onUpdatePrefs({ guideButtonCombo: v as StreamPrefs['guideButtonCombo'] }),
      },
      {
        id: 'touchpadButtonCombo',
        group: '控制器',
        label: '模拟 PS 触控板按键',
        desc:
          prefs.touchpadButtonCombo !== 'off' &&
          prefs.touchpadButtonCombo === prefs.guideButtonCombo
            ? '与模拟 PS 键组合冲突，将优先触发 PS 键'
            : '同时按住模拟触控板点击，不影响退出组合键',
        kind: 'segment',
        value: prefs.touchpadButtonCombo,
        options: [
          { value: 'off', label: '关闭' },
          { value: 'select-r3', label: 'Sel+R3' },
          { value: 'select-l3', label: 'Sel+L3' },
          { value: 'select-down', label: 'Sel+下' },
        ],
        onSelect: (v) =>
          onUpdatePrefs({ touchpadButtonCombo: v as StreamPrefs['touchpadButtonCombo'] }),
      },
      {
        id: 'backgroundGamepad',
        group: '控制器',
        label: '后台响应手柄输入',
        kind: 'switch',
        value: prefs.backgroundGamepad,
        onToggle: (backgroundGamepad) => onUpdatePrefs({ backgroundGamepad }),
      },
    ];
  }

  return [
    {
      id: 'videoDecoder',
      group: '解码与内核',
      label: '视频解码器',
      kind: 'segment',
      value: prefs.videoDecoder,
      options: [
        { value: 'auto', label: '自动' },
        { value: 'hardware', label: '硬解' },
        { value: 'software', label: '软解' },
      ],
      onSelect: (v) => onUpdatePrefs({ videoDecoder: v as StreamPrefs['videoDecoder'] }),
    },
    {
      id: 'vsync',
      group: '解码与内核',
      label: '垂直同步 (V-Sync)',
      kind: 'switch',
      value: prefs.vsync,
      onToggle: (vsync) => onUpdatePrefs({ vsync }),
    },
    {
      id: 'framePacing',
      group: '解码与内核',
      label: '帧率平滑',
      kind: 'switch',
      value: prefs.framePacing,
      onToggle: (framePacing) => onUpdatePrefs({ framePacing }),
    },
    {
      id: 'packetSize',
      group: '解码与内核',
      label: '数据包大小',
      kind: 'slider',
      value: prefs.packetSize,
      min: 1024,
      max: 1392,
      step: 32,
      format: (v) => `${v} B`,
      onChange: (packetSize) => onUpdatePrefs({ packetSize }),
    },
    {
      id: 'moonlightPath',
      group: '解码与内核',
      label: 'Moonlight 可执行文件路径',
      desc: moonlightFound
        ? `已自动检测到：${moonlightFound}`
        : '留空将自动查找 ./moonlight/ 或默认安装位置',
      kind: 'input',
      value: prefs.moonlightPath,
      placeholder: '留空自动探测 Moonlight.exe',
      onChange: (moonlightPath) => onUpdatePrefs({ moonlightPath }),
    },
    {
      id: 'reset',
      group: '维护',
      label: '恢复全部默认设置',
      kind: 'button',
      buttonLabel: '恢复默认',
      danger: true,
      onPress: onResetPrefs,
    },
  ];
}

export function SettingsView({
  activeCat,
  focusZone,
  focusedRowIdx,
  rows,
  onSelectCat,
  onFocusRow,
}: {
  activeCat: SettingsCatId;
  focusZone: 'cats' | 'rows';
  focusedRowIdx: number;
  rows: SettingRowDef[];
  onSelectCat: (cat: SettingsCatId) => void;
  onFocusRow: (idx: number) => void;
}) {
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (focusZone === 'rows') {
      rowRefs.current[focusedRowIdx]?.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      });
    }
  }, [focusZone, focusedRowIdx, activeCat]);

  // Preserve group order cleanly
  const groups: { name: string; items: { row: SettingRowDef; index: number }[] }[] = [];
  rows.forEach((row, index) => {
    let g = groups.find((x) => x.name === row.group);
    if (!g) {
      g = { name: row.group, items: [] };
      groups.push(g);
    }
    g.items.push({ row, index });
  });

  return (
    <div className="set-layout">
      <aside className="set-cats" aria-label="设置分类">
        {SETTINGS_CATS.map((cat) => {
          const Icon = cat.icon;
          const active = cat.id === activeCat;
          return (
            <button
              key={cat.id}
              type="button"
              className={`cat ${active ? 'active' : ''}`}
              onClick={() => onSelectCat(cat.id)}
            >
              {active && focusZone === 'cats' && (
                <motion.div
                  layoutId="settings-cat-ring"
                  className="shared-ring cat-ring"
                  transition={SPRING_FOCUS}
                />
              )}
              <Icon size={17} strokeWidth={1.9} />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </aside>

      <div className="set-body-wrap">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.main
            key={activeCat}
            className="set-body"
            initial={{ opacity: 0, transform: 'translateY(6px)' }}
            animate={{
              opacity: 1,
              transform: 'translateY(0px)',
              transition: { duration: 0.16, ease: EASE_OUT },
            }}
            exit={{
              opacity: 0,
              transform: 'translateY(-4px)',
              transition: { duration: 0.11, ease: EASE_OUT },
            }}
          >
            <h2 className="set-h">
              {SETTINGS_CATS.find((c) => c.id === activeCat)?.label}
            </h2>

            {groups.map((grp) => (
              <div key={grp.name}>
                <div className="grp-label">{grp.name}</div>
                <div className="grp">
                  {grp.items.map(({ row, index }) => {
                    const isFocused = focusZone === 'rows' && focusedRowIdx === index;
                    return (
                      <div
                        key={row.id}
                        id={`setting-row-${row.id}`}
                        ref={(el) => {
                          rowRefs.current[index] = el;
                        }}
                        className={`srow ${isFocused ? 'focused' : ''}`}
                        onClick={() => {
                          onFocusRow(index);
                          if (row.kind === 'switch') row.onToggle(!row.value);
                          else if (row.kind === 'button') row.onPress();
                        }}
                      >
                        <div className="srow-meta">
                          <span>{row.label}</span>
                          {row.desc && <span className="srow-desc">{row.desc}</span>}
                        </div>

                        <div className="srow-r">
                          {row.kind === 'switch' && (
                            <MonoSwitch
                              label={row.label}
                              checked={row.value}
                              onChange={row.onToggle}
                            />
                          )}
                          {row.kind === 'segment' && (
                            <SegBar
                              groupId={row.id}
                              value={row.value}
                              options={row.options}
                              onChange={row.onSelect}
                            />
                          )}
                          {row.kind === 'slider' && (
                            <MonoSlider
                              label={row.label}
                              value={row.value}
                              min={row.min}
                              max={row.max}
                              step={row.step}
                              format={row.format}
                              onChange={row.onChange}
                            />
                          )}
                          {row.kind === 'status' && (
                            <>
                              <span className={`dot ${row.dotClass}`} />
                              <span>{row.valueText}</span>
                            </>
                          )}
                          {row.kind === 'input' && (
                            <input
                              id={`setting-input-${row.id}`}
                              className="path-input"
                              placeholder={row.placeholder}
                              value={row.value}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => row.onChange(e.target.value)}
                            />
                          )}
                          {row.kind === 'button' && (
                            <button
                              type="button"
                              className={`btn sm ${row.danger ? 'danger-text' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                row.onPress();
                              }}
                            >
                              {row.buttonLabel}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </motion.main>
        </AnimatePresence>
      </div>
    </div>
  );
}
