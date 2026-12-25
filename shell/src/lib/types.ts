export type PageId = 'hosts' | 'apps' | 'settings';

export type SettingsCatId =
  | 'basic'
  | 'audio'
  | 'host'
  | 'interface'
  | 'input'
  | 'gamepad'
  | 'advanced';

export type GamepadComboId =
  | 'off'
  | 'select-start'
  | 'select-l3'
  | 'select-r3'
  | 'select-down'
  | 'lb-rb-select';

export interface StreamPrefs {
  width: number;
  height: number;
  fps: number;
  bitrateKbps: number;
  videoCodec: 'auto' | 'H.264' | 'HEVC' | 'AV1';
  videoDecoder: 'auto' | 'hardware' | 'software';
  hdr: boolean;
  yuv444: boolean;
  vsync: boolean;
  framePacing: boolean;
  displayMode: 'fullscreen' | 'borderless' | 'windowed';
  audioConfig: 'stereo' | '5.1-surround' | '7.1-surround';
  audioOnHost: boolean;
  muteOnFocusLoss: boolean;
  gameOptimization: boolean;
  quitAfter: boolean;
  absoluteMouse: boolean;
  swapMouseButtons: boolean;
  touchscreenTrackpad: boolean;
  reverseScroll: boolean;
  captureSystemKeys: 'never' | 'fullscreen' | 'always';
  multiController: boolean;
  swapFaceButtons: boolean;
  guideButtonCombo: GamepadComboId;
  touchpadButtonCombo: GamepadComboId;
  backgroundGamepad: boolean;
  keepAwake: boolean;
  performanceOverlay: boolean;
  packetSize: number;
  moonlightPath: string;
  theme: 'dark' | 'light';
  glyph: 'xbox' | 'ps';
  shellMode: 'fullscreen' | 'borderless' | 'windowed';
  enableMdns: boolean;
  language: 'zh-CN' | 'en-US';
}

export interface HostRecord {
  id: string;
  uuid?: string;
  name: string;
  address: string;
  port: number;
  mac: string;
  software: string;
  online: boolean;
  statusUnknown?: boolean;
  paired: boolean;
  wakeable: boolean;
  latencyMs: number | null;
  currentGameId?: number;
  appCount?: number;
  deleted?: boolean;
}

export interface AppRecord {
  id: number;
  name: string;
  hdrSupported: boolean;
  appCollectorGame: boolean;
  hidden: boolean;
  directLaunch: boolean;
  boxartUrl: string;
  running: boolean;
}

export interface ShellState {
  hosts: HostRecord[];
  prefs: StreamPrefs;
}

export interface GamepadGlyphs {
  a: string;
  b: string;
  x: string;
  y: string;
}

export const GLYPHS: Record<'xbox' | 'ps', GamepadGlyphs> = {
  xbox: { a: 'A', b: 'B', x: 'X', y: 'Y' },
  ps: { a: '×', b: '○', x: '□', y: '△' },
};
