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

export function SettingsView({
  activeCat,
  prefs,
  moonlightFound,
  gamepadName,
  onSelectCat,
  onUpdatePrefs,
  onResetPrefs,
}: {
  activeCat: SettingsCatId;
  prefs: StreamPrefs;
  moonlightFound: string | null;
  gamepadName: string | null;
  onSelectCat: (cat: SettingsCatId) => void;
  onUpdatePrefs: (patch: Partial<StreamPrefs>) => void;
  onResetPrefs: () => void;
}) {
  const resKey = `${prefs.width}x${prefs.height}`;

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
              {active && (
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

            {activeCat === 'basic' && (
              <>
                <div>
                  <div className="grp-label">视频</div>
                  <div className="grp">
                    <div className="srow">
                      <span>分辨率</span>
                      <div className="srow-r">
                        <SegBar
                          groupId="resolution"
                          value={resKey}
                          options={RESOLUTIONS.map((r) => ({
                            value: `${r.width}x${r.height}`,
                            label: r.label,
                          }))}
                          onChange={(val) => {
                            const hit = RESOLUTIONS.find((r) => `${r.width}x${r.height}` === val);
                            if (hit) onUpdatePrefs({ width: hit.width, height: hit.height });
                          }}
                        />
                      </div>
                    </div>
                    <div className="srow">
                      <span>帧率</span>
                      <div className="srow-r">
                        <SegBar
                          groupId="fps"
                          value={prefs.fps}
                          options={[
                            { value: 60, label: '60' },
                            { value: 120, label: '120' },
                            { value: 144, label: '144' },
                          ]}
                          onChange={(fps) => onUpdatePrefs({ fps })}
                        />
                      </div>
                    </div>
                    <div className="srow">
                      <span>视频码率</span>
                      <div className="srow-r">
                        <MonoSlider
                          label="视频码率"
                          value={Math.round(prefs.bitrateKbps / 1000)}
                          min={5}
                          max={150}
                          step={5}
                          format={(v) => `${v} Mbps`}
                          onChange={(mbps) => onUpdatePrefs({ bitrateKbps: mbps * 1000 })}
                        />
                      </div>
                    </div>
                    <div className="srow">
                      <span>视频编码</span>
                      <div className="srow-r">
                        <SegBar
                          groupId="codec"
                          value={prefs.videoCodec}
                          options={[
                            { value: 'H.264', label: 'H.264' },
                            { value: 'HEVC', label: 'HEVC' },
                            { value: 'AV1', label: 'AV1' },
                            { value: 'auto', label: '自动' },
                          ]}
                          onChange={(videoCodec) => onUpdatePrefs({ videoCodec })}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="grp-label">显示</div>
                  <div className="grp">
                    <div className="srow">
                      <span>HDR 串流</span>
                      <MonoSwitch
                        label="HDR 串流"
                        checked={prefs.hdr}
                        onChange={(hdr) => onUpdatePrefs({ hdr })}
                      />
                    </div>
                    <div className="srow">
                      <span>YUV 4:4:4</span>
                      <MonoSwitch
                        label="YUV 4:4:4"
                        checked={prefs.yuv444}
                        onChange={(yuv444) => onUpdatePrefs({ yuv444 })}
                      />
                    </div>
                    <div className="srow">
                      <span>串流画面模式</span>
                      <div className="srow-r">
                        <SegBar
                          groupId="stream-mode"
                          value={prefs.displayMode}
                          options={[
                            { value: 'windowed', label: '窗口' },
                            { value: 'fullscreen', label: '全屏' },
                            { value: 'borderless', label: '无边框' },
                          ]}
                          onChange={(displayMode) => onUpdatePrefs({ displayMode })}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}

            {activeCat === 'audio' && (
              <div>
                <div className="grp-label">输出</div>
                <div className="grp">
                  <div className="srow">
                    <span>声道配置</span>
                    <div className="srow-r">
                      <SegBar
                        groupId="audio-config"
                        value={prefs.audioConfig}
                        options={[
                          { value: 'stereo', label: '立体声' },
                          { value: '5.1-surround', label: '5.1' },
                          { value: '7.1-surround', label: '7.1' },
                        ]}
                        onChange={(audioConfig) => onUpdatePrefs({ audioConfig })}
                      />
                    </div>
                  </div>
                  <div className="srow">
                    <div className="srow-meta">
                      <span>在主机同时播放音频</span>
                      <span className="srow-desc">串流时保留被控电脑扬声器输出</span>
                    </div>
                    <MonoSwitch
                      label="在主机同时播放音频"
                      checked={prefs.audioOnHost}
                      onChange={(audioOnHost) => onUpdatePrefs({ audioOnHost })}
                    />
                  </div>
                  <div className="srow">
                    <span>失去焦点时静音</span>
                    <MonoSwitch
                      label="失去焦点时静音"
                      checked={prefs.muteOnFocusLoss}
                      onChange={(muteOnFocusLoss) => onUpdatePrefs({ muteOnFocusLoss })}
                    />
                  </div>
                </div>
              </div>
            )}

            {activeCat === 'host' && (
              <div>
                <div className="grp-label">主机行为</div>
                <div className="grp">
                  <div className="srow">
                    <span>自动发现局域网主机</span>
                    <MonoSwitch
                      label="自动发现局域网主机"
                      checked={prefs.enableMdns}
                      onChange={(enableMdns) => onUpdatePrefs({ enableMdns })}
                    />
                  </div>
                  <div className="srow">
                    <div className="srow-meta">
                      <span>游戏画面优化</span>
                      <span className="srow-desc">允许主机按掌机分辨率自动调整游戏设置</span>
                    </div>
                    <MonoSwitch
                      label="游戏画面优化"
                      checked={prefs.gameOptimization}
                      onChange={(gameOptimization) => onUpdatePrefs({ gameOptimization })}
                    />
                  </div>
                  <div className="srow">
                    <span>断开后退出主机应用</span>
                    <MonoSwitch
                      label="断开后退出主机应用"
                      checked={prefs.quitAfter}
                      onChange={(quitAfter) => onUpdatePrefs({ quitAfter })}
                    />
                  </div>
                  <div className="srow">
                    <span>串流时保持屏幕常亮</span>
                    <MonoSwitch
                      label="串流时保持屏幕常亮"
                      checked={prefs.keepAwake}
                      onChange={(keepAwake) => onUpdatePrefs({ keepAwake })}
                    />
                  </div>
                </div>
              </div>
            )}

            {activeCat === 'interface' && (
              <div>
                <div className="grp-label">外观与启动</div>
                <div className="grp">
                  <div className="srow">
                    <span>启动器显示模式</span>
                    <div className="srow-r">
                      <SegBar
                        groupId="shell-mode"
                        value={prefs.shellMode}
                        options={[
                          { value: 'fullscreen', label: '全屏' },
                          { value: 'borderless', label: '无边框' },
                          { value: 'windowed', label: '窗口' },
                        ]}
                        onChange={(shellMode) => onUpdatePrefs({ shellMode })}
                      />
                    </div>
                  </div>
                  <div className="srow">
                    <span>外观主题</span>
                    <div className="srow-r">
                      <SegBar
                        groupId="theme"
                        value={prefs.theme}
                        options={[
                          { value: 'dark', label: '深邃黑' },
                          { value: 'light', label: '霜白' },
                        ]}
                        onChange={(theme) => onUpdatePrefs({ theme })}
                      />
                    </div>
                  </div>
                  <div className="srow">
                    <span>按键提示图标</span>
                    <div className="srow-r">
                      <SegBar
                        groupId="glyph"
                        value={prefs.glyph}
                        options={[
                          { value: 'xbox', label: 'Xbox' },
                          { value: 'ps', label: 'PlayStation' },
                        ]}
                        onChange={(glyph) => onUpdatePrefs({ glyph })}
                      />
                    </div>
                  </div>
                  <div className="srow">
                    <span>串流时显示性能统计</span>
                    <MonoSwitch
                      label="串流时显示性能统计"
                      checked={prefs.performanceOverlay}
                      onChange={(performanceOverlay) => onUpdatePrefs({ performanceOverlay })}
                    />
                  </div>
                </div>
              </div>
            )}

            {activeCat === 'input' && (
              <div>
                <div className="grp-label">鼠标与触控</div>
                <div className="grp">
                  <div className="srow">
                    <span>远程桌面鼠标优化</span>
                    <MonoSwitch
                      label="远程桌面鼠标优化"
                      checked={prefs.absoluteMouse}
                      onChange={(absoluteMouse) => onUpdatePrefs({ absoluteMouse })}
                    />
                  </div>
                  <div className="srow">
                    <span>交换鼠标左右键</span>
                    <MonoSwitch
                      label="交换鼠标左右键"
                      checked={prefs.swapMouseButtons}
                      onChange={(swapMouseButtons) => onUpdatePrefs({ swapMouseButtons })}
                    />
                  </div>
                  <div className="srow">
                    <span>触屏模拟触控板</span>
                    <MonoSwitch
                      label="触屏模拟触控板"
                      checked={prefs.touchscreenTrackpad}
                      onChange={(touchscreenTrackpad) => onUpdatePrefs({ touchscreenTrackpad })}
                    />
                  </div>
                  <div className="srow">
                    <span>反转滚轮方向</span>
                    <MonoSwitch
                      label="反转滚轮方向"
                      checked={prefs.reverseScroll}
                      onChange={(reverseScroll) => onUpdatePrefs({ reverseScroll })}
                    />
                  </div>
                  <div className="srow">
                    <span>捕获系统快捷键</span>
                    <div className="srow-r">
                      <SegBar
                        groupId="capture-keys"
                        value={prefs.captureSystemKeys}
                        options={[
                          { value: 'never', label: '从不' },
                          { value: 'fullscreen', label: '全屏' },
                          { value: 'always', label: '始终' },
                        ]}
                        onChange={(captureSystemKeys) => onUpdatePrefs({ captureSystemKeys })}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeCat === 'gamepad' && (
              <div>
                <div className="grp-label">控制器</div>
                <div className="grp">
                  <div className="srow">
                    <span>当前手柄状态</span>
                    <span className="srow-r">
                      <span className={`dot ${gamepadName ? 'green' : 'muted'}`} />
                      <span>{gamepadName ? gamepadName.slice(0, 32) : '未检测到手柄（可用键盘操作）'}</span>
                    </span>
                  </div>
                  <div className="srow">
                    <span>多手柄支持</span>
                    <MonoSwitch
                      label="多手柄支持"
                      checked={prefs.multiController}
                      onChange={(multiController) => onUpdatePrefs({ multiController })}
                    />
                  </div>
                  <div className="srow">
                    <span>交换 A/B 与 X/Y（任天堂布局）</span>
                    <MonoSwitch
                      label="交换 A/B 与 X/Y"
                      checked={prefs.swapFaceButtons}
                      onChange={(swapFaceButtons) => onUpdatePrefs({ swapFaceButtons })}
                    />
                  </div>
                  <div className="srow">
                    <span>后台响应手柄输入</span>
                    <MonoSwitch
                      label="后台响应手柄输入"
                      checked={prefs.backgroundGamepad}
                      onChange={(backgroundGamepad) => onUpdatePrefs({ backgroundGamepad })}
                    />
                  </div>
                </div>
              </div>
            )}

            {activeCat === 'advanced' && (
              <>
                <div>
                  <div className="grp-label">解码与内核</div>
                  <div className="grp">
                    <div className="srow">
                      <span>视频解码器</span>
                      <div className="srow-r">
                        <SegBar
                          groupId="decoder"
                          value={prefs.videoDecoder}
                          options={[
                            { value: 'auto', label: '自动' },
                            { value: 'hardware', label: '硬解' },
                            { value: 'software', label: '软解' },
                          ]}
                          onChange={(videoDecoder) => onUpdatePrefs({ videoDecoder })}
                        />
                      </div>
                    </div>
                    <div className="srow">
                      <span>垂直同步 (V-Sync)</span>
                      <MonoSwitch
                        label="垂直同步"
                        checked={prefs.vsync}
                        onChange={(vsync) => onUpdatePrefs({ vsync })}
                      />
                    </div>
                    <div className="srow">
                      <span>帧率平滑</span>
                      <MonoSwitch
                        label="帧率平滑"
                        checked={prefs.framePacing}
                        onChange={(framePacing) => onUpdatePrefs({ framePacing })}
                      />
                    </div>
                    <div className="srow">
                      <span>数据包大小</span>
                      <div className="srow-r">
                        <MonoSlider
                          label="数据包大小"
                          value={prefs.packetSize}
                          min={1024}
                          max={1392}
                          step={32}
                          format={(v) => `${v} B`}
                          onChange={(packetSize) => onUpdatePrefs({ packetSize })}
                        />
                      </div>
                    </div>
                    <div className="srow">
                      <div className="srow-meta">
                        <span>Moonlight 可执行文件路径</span>
                        <span className="srow-desc">
                          {moonlightFound ? `已自动检测到：${moonlightFound}` : '留空将自动查找同目录或默认安装位置'}
                        </span>
                      </div>
                      <input
                        className="path-input"
                        placeholder="留空自动探测 Moonlight.exe"
                        value={prefs.moonlightPath}
                        onChange={(e) => onUpdatePrefs({ moonlightPath: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <div className="grp-label">维护</div>
                  <div className="grp">
                    <div className="srow">
                      <span>恢复全部默认设置</span>
                      <button type="button" className="btn sm danger-text" onClick={onResetPrefs}>
                        恢复默认
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </motion.main>
        </AnimatePresence>
      </div>
    </div>
  );
}
