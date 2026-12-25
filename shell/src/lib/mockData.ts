import type { AppRecord, HostRecord, StreamPrefs } from './types';

const svgUri = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

export const POSTER_STAR = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 280" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#173247"/><stop offset="56%" stop-color="#33546c"/><stop offset="100%" stop-color="#c98e6b"/>
    </linearGradient>
  </defs>
  <rect width="210" height="280" fill="url(#g)"/>
  <circle cx="132" cy="112" r="44" fill="#fde6c2" opacity="0.9"/>
  <path d="M0 176 L58 134 L124 168 L178 122 L210 150 L210 280 L0 280Z" fill="#182230"/>
  <path d="M0 206 L74 172 L148 202 L210 178 L210 280 L0 280Z" fill="#0d131d"/>
</svg>`);

export const POSTER_DESKTOP = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 196 262" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#222a38"/><stop offset="100%" stop-color="#12151c"/>
    </linearGradient>
  </defs>
  <rect width="196" height="262" fill="url(#g)"/>
  <rect x="44" y="84" width="108" height="70" rx="10" fill="none" stroke="rgba(255,255,255,0.44)" stroke-width="4"/>
  <path d="M76 172h44M98 154v18" stroke="rgba(255,255,255,0.44)" stroke-width="4" stroke-linecap="round"/>
</svg>`);

export const POSTER_CYBER = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 196 262" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#231c36"/><stop offset="60%" stop-color="#4e2e4f"/><stop offset="100%" stop-color="#c46d5e"/>
    </linearGradient>
  </defs>
  <rect width="196" height="262" fill="url(#g)"/>
  <rect x="24" y="130" width="34" height="140" fill="#171424"/>
  <rect x="68" y="96" width="42" height="174" fill="#1f1a30"/>
  <rect x="122" y="118" width="50" height="152" fill="#14111f"/>
  <circle cx="146" cy="72" r="20" fill="#f7c8a0" opacity="0.68"/>
</svg>`);

export const POSTER_VALLEY = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 196 262" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2a3936"/><stop offset="100%" stop-color="#141c1a"/>
    </linearGradient>
  </defs>
  <rect width="196" height="262" fill="url(#g)"/>
  <circle cx="98" cy="108" r="36" fill="rgba(218,238,230,0.32)"/>
  <path d="M0 170 Q58 124 110 156 T196 138 L196 262 L0 262Z" fill="rgba(255,255,255,0.09)"/>
  <path d="M0 198 Q78 160 196 190 L196 262 L0 262Z" fill="#0e1413"/>
</svg>`);

export const POSTER_DRIFT = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 196 262" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#35373d"/><stop offset="100%" stop-color="#141519"/>
    </linearGradient>
  </defs>
  <rect width="196" height="262" fill="url(#g)"/>
  <path d="M98 122 L28 262 M98 122 L168 262" stroke="rgba(255,255,255,0.28)" stroke-width="3"/>
  <line x1="98" y1="126" x2="98" y2="250" stroke="rgba(255,255,255,0.48)" stroke-width="3" stroke-dasharray="14 14"/>
  <circle cx="98" cy="118" r="24" fill="rgba(255,255,255,0.18)"/>
</svg>`);

export const DEFAULT_PREFS: StreamPrefs = {
  width: 1920,
  height: 1080,
  fps: 120,
  bitrateKbps: 45000,
  videoCodec: 'HEVC',
  videoDecoder: 'auto',
  hdr: true,
  yuv444: false,
  vsync: false,
  framePacing: true,
  displayMode: 'fullscreen',
  audioConfig: 'stereo',
  audioOnHost: false,
  muteOnFocusLoss: true,
  gameOptimization: true,
  quitAfter: false,
  absoluteMouse: false,
  swapMouseButtons: false,
  touchscreenTrackpad: false,
  reverseScroll: false,
  captureSystemKeys: 'fullscreen',
  multiController: true,
  swapFaceButtons: false,
  guideButtonCombo: 'off',
  touchpadButtonCombo: 'off',
  backgroundGamepad: false,
  keepAwake: true,
  performanceOverlay: false,
  packetSize: 1392,
  moonlightPath: '',
  theme: 'dark',
  glyph: 'xbox',
  shellMode: 'fullscreen',
  enableMdns: true,
  language: 'zh-CN',
};

export const DEMO_HOSTS: HostRecord[] = [
  {
    id: 'host-main',
    name: 'DESKTOP-MAIN',
    address: '192.168.1.42',
    port: 47989,
    mac: 'A4:BB:6D:91:3C:12',
    software: 'Sunshine',
    online: true,
    paired: true,
    wakeable: true,
    latencyMs: 2,
  },
  {
    id: 'host-living',
    name: 'LIVING-ROOM',
    address: '192.168.1.68',
    port: 47989,
    mac: 'D8:5E:D3:22:7A:09',
    software: 'Apollo',
    online: true,
    paired: false,
    wakeable: true,
    latencyMs: 4,
  },
  {
    id: 'host-work',
    name: 'WORKSTATION',
    address: '192.168.1.95',
    port: 47989,
    mac: '18:C0:4D:55:B2:41',
    software: 'Sunshine',
    online: false,
    paired: true,
    wakeable: true,
    latencyMs: null,
  },
];

export const DEMO_APPS: Record<string, AppRecord[]> = {
  'host-main': [
    { id: 101, name: '星海漫游', hdrSupported: true, appCollectorGame: false, hidden: false, directLaunch: false, boxartUrl: POSTER_STAR, running: true },
    { id: 102, name: 'Desktop', hdrSupported: true, appCollectorGame: false, hidden: false, directLaunch: false, boxartUrl: POSTER_DESKTOP, running: false },
    { id: 103, name: '赛博夜行', hdrSupported: true, appCollectorGame: false, hidden: false, directLaunch: false, boxartUrl: POSTER_CYBER, running: false },
    { id: 104, name: '空谷回响', hdrSupported: false, appCollectorGame: false, hidden: false, directLaunch: false, boxartUrl: POSTER_VALLEY, running: false },
    { id: 105, name: '极速漂移', hdrSupported: true, appCollectorGame: false, hidden: false, directLaunch: false, boxartUrl: POSTER_DRIFT, running: false },
  ],
  'host-living': [
    { id: 201, name: 'Desktop', hdrSupported: true, appCollectorGame: false, hidden: false, directLaunch: false, boxartUrl: POSTER_DESKTOP, running: false },
    { id: 202, name: '空谷回响', hdrSupported: false, appCollectorGame: false, hidden: false, directLaunch: false, boxartUrl: POSTER_VALLEY, running: false },
  ],
};
