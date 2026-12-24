export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export const SPRING_FOCUS = {
  type: 'spring' as const,
  duration: 0.28,
  bounce: 0.08,
};

export const SPRING_PILL = {
  type: 'spring' as const,
  duration: 0.24,
  bounce: 0.14,
};

export const VIEW_TRANSITION = {
  enter: (dir: number) => ({
    opacity: 0,
    transform: `translateX(${dir >= 0 ? 28 : -22}px)`,
  }),
  center: {
    opacity: 1,
    transform: 'translateX(0px)',
    transition: { duration: 0.26, ease: EASE_OUT },
  },
  exit: (dir: number) => ({
    opacity: 0,
    transform: `translateX(${dir >= 0 ? -18 : 22}px)`,
    transition: { duration: 0.18, ease: EASE_OUT },
  }),
};
