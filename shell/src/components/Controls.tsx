import { motion } from 'motion/react';
import { SPRING_PILL } from '../lib/motion';

export function MonoSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`sw ${checked ? 'on' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
    >
      <motion.span
        className="sw-thumb"
        animate={{ x: checked ? 18 : 0 }}
        transition={SPRING_PILL}
      />
    </button>
  );
}

export function SegBar<T extends string | number>({
  groupId,
  value,
  options,
  onChange,
}: {
  groupId: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="seg" role="radiogroup">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={active}
            className={`seg-btn ${active ? 'on' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onChange(opt.value);
            }}
          >
            {active && (
              <motion.span
                layoutId={`seg-${groupId}`}
                className="seg-pill"
                transition={SPRING_PILL}
              />
            )}
            <span className="seg-label">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function MonoSlider({
  value,
  min,
  max,
  step,
  format,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
  label: string;
}) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <div className="mini-slider">
      <div className="mini-slider-fill" style={{ width: `${pct}%` }} />
      <span className="mini-slider-val">{format(value)}</span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}
