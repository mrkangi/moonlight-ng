import { useEffect, useRef, useState } from 'react';

export type PadAction =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'confirm'
  | 'back'
  | 'options'
  | 'actionX'
  | 'menu';

export function useGamepad(
  onAction: (action: PadAction) => void,
  onGlyphHint?: (kind: 'xbox' | 'ps') => void
) {
  const cbRef = useRef(onAction);
  cbRef.current = onAction;
  const glyphRef = useRef(onGlyphHint);
  glyphRef.current = onGlyphHint;

  const [connectedName, setConnectedName] = useState<string | null>(null);

  useEffect(() => {
    let raf = 0;
    const prevButtons = new Map<number, boolean[]>();
    const lastRepeat = new Map<PadAction, number>();

    const checkRepeat = (action: PadAction, now: number, first: boolean) => {
      if (first) {
        lastRepeat.set(action, now + 290);
        cbRef.current(action);
        return;
      }
      const next = lastRepeat.get(action) ?? 0;
      if (now >= next) {
        lastRepeat.set(action, now + 115);
        cbRef.current(action);
      }
    };

    const detectKind = (id: string) => {
      const lower = id.toLowerCase();
      if (
        lower.includes('dualsense') ||
        lower.includes('dualshock') ||
        lower.includes('sony') ||
        lower.includes('playstation') ||
        lower.includes('054c')
      ) {
        glyphRef.current?.('ps');
      } else {
        glyphRef.current?.('xbox');
      }
    };

    const onConn = (e: GamepadEvent) => {
      setConnectedName(e.gamepad.id);
      detectKind(e.gamepad.id);
    };
    const onDisc = () => {
      const pads = navigator.getGamepads?.() ?? [];
      const first = pads.find((p): p is Gamepad => p !== null);
      setConnectedName(first ? first.id : null);
    };

    window.addEventListener('gamepadconnected', onConn);
    window.addEventListener('gamepaddisconnected', onDisc);

    const tick = (now: number) => {
      const pads = navigator.getGamepads?.() ?? [];
      const pad = pads.find((p): p is Gamepad => p !== null);
      if (pad) {
        const prev = prevButtons.get(pad.index) ?? [];
        const pressed = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
        const edge = (idx: number) => pressed(idx) && !prev[idx];

        if (edge(0)) cbRef.current('confirm');
        if (edge(1)) cbRef.current('back');
        if (edge(2)) cbRef.current('actionX');
        if (edge(3)) cbRef.current('options');
        if (edge(9)) cbRef.current('menu');

        const lx = pad.axes[0] ?? 0;
        const ly = pad.axes[1] ?? 0;

        if (pressed(14) || lx < -0.55) checkRepeat('left', now, edge(14) || (!prev[100] && lx < -0.55));
        if (pressed(15) || lx > 0.55) checkRepeat('right', now, edge(15) || (!prev[101] && lx > 0.55));
        if (pressed(12) || ly < -0.55) checkRepeat('up', now, edge(12) || (!prev[102] && ly < -0.55));
        if (pressed(13) || ly > 0.55) checkRepeat('down', now, edge(13) || (!prev[103] && ly > 0.55));

        const nextState = pad.buttons.map((b) => b.pressed);
        nextState[100] = lx < -0.55;
        nextState[101] = lx > 0.55;
        nextState[102] = ly < -0.55;
        nextState[103] = ly > 0.55;
        prevButtons.set(pad.index, nextState);
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('gamepadconnected', onConn);
      window.removeEventListener('gamepaddisconnected', onDisc);
    };
  }, []);

  return { connectedName };
}
