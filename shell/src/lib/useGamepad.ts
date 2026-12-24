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
  | 'lb'
  | 'rb'
  | 'menu';

export function useGamepad(
  onAction: (action: PadAction) => void,
  options?: {
    swapFaceButtons?: boolean;
    onGlyphHint?: (kind: 'xbox' | 'ps') => void;
  }
) {
  const cbRef = useRef(onAction);
  cbRef.current = onAction;
  const swapRef = useRef(Boolean(options?.swapFaceButtons));
  swapRef.current = Boolean(options?.swapFaceButtons);
  const glyphRef = useRef(options?.onGlyphHint);
  glyphRef.current = options?.onGlyphHint;

  const [connectedName, setConnectedName] = useState<string | null>(null);

  useEffect(() => {
    let raf = 0;
    const prevButtons = new Map<number, boolean[]>();
    const lastRepeat = new Map<PadAction, number>();

    const checkRepeat = (action: PadAction, now: number, first: boolean) => {
      if (first) {
        lastRepeat.set(action, now + 280);
        cbRef.current(action);
        return;
      }
      const next = lastRepeat.get(action) ?? 0;
      if (now >= next) {
        lastRepeat.set(action, now + 105);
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

    const scanInitial = () => {
      const pads = navigator.getGamepads?.() ?? [];
      const first = pads.find((p): p is Gamepad => p !== null);
      if (first) {
        setConnectedName(first.id);
        detectKind(first.id);
      }
    };
    scanInitial();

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

        const btnA = swapRef.current ? 1 : 0;
        const btnB = swapRef.current ? 0 : 1;
        const btnX = swapRef.current ? 3 : 2;
        const btnY = swapRef.current ? 2 : 3;

        if (edge(btnA)) cbRef.current('confirm');
        if (edge(btnB)) cbRef.current('back');
        if (edge(btnX)) cbRef.current('actionX');
        if (edge(btnY)) cbRef.current('options');
        if (edge(4)) cbRef.current('lb');
        if (edge(5)) cbRef.current('rb');
        if (edge(9) || edge(8)) cbRef.current('menu');

        const lx = pad.axes[0] ?? 0;
        const ly = pad.axes[1] ?? 0;
        const leftOn = pressed(14) || lx < -0.55;
        const rightOn = pressed(15) || lx > 0.55;
        const upOn = pressed(12) || ly < -0.55;
        const downOn = pressed(13) || ly > 0.55;

        if (leftOn) checkRepeat('left', now, edge(14) || (!prev[100] && lx < -0.55));
        else lastRepeat.delete('left');

        if (rightOn) checkRepeat('right', now, edge(15) || (!prev[101] && lx > 0.55));
        else lastRepeat.delete('right');

        if (upOn) checkRepeat('up', now, edge(12) || (!prev[102] && ly < -0.55));
        else lastRepeat.delete('up');

        if (downOn) checkRepeat('down', now, edge(13) || (!prev[103] && ly > 0.55));
        else lastRepeat.delete('down');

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
