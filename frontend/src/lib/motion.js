/**
 * @file motion.js
 * @description Motion tokens and spring presets (motion-foundations). Components take every duration,
 * easing, distance and spring from here; nothing is hardcoded in component files.
 */

import { useReducedMotion } from 'motion/react';

export const motionTokens = {
  duration: { instant: 0.08, fast: 0.18, normal: 0.35, slow: 0.6, crawl: 1.0 },
  easing: { smooth: [0.22, 1, 0.36, 1], sharp: [0.4, 0, 0.2, 1], bounce: [0.34, 1.56, 0.64, 1], linear: [0, 0, 1, 1] },
  distance: { xs: 4, sm: 8, md: 16, lg: 24, xl: 48 },
  scale: { subtle: 0.98, press: 0.95, pop: 1.04 },
  stagger: 0.04
};

export const springs = {
  snappy: { type: 'spring', stiffness: 300, damping: 30 },
  gentle: { type: 'spring', stiffness: 120, damping: 14 },
  bouncy: { type: 'spring', stiffness: 400, damping: 10 },
  instant: { type: 'spring', stiffness: 600, damping: 35 },
  release: { type: 'spring', stiffness: 200, damping: 20, restDelta: 0.001 }
};

/** Enter/exit props that drop the movement (keeping a short fade) when the user prefers reduced motion. */
export function useSafeMotion(distance = motionTokens.distance.md) {
  const reduce = useReducedMotion();
  // Spread straight onto motion elements: only motion props here, or they leak to the DOM
  return {
    initial: { opacity: 0, y: reduce ? 0 : distance },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: reduce ? 0 : -distance / 2 },
    transition: reduce ? { duration: motionTokens.duration.fast } : springs.snappy
  };
}

/** Parent/child variants for lists that fill in one row after another. */
export const staggerList = {
  hidden: {},
  show: { transition: { staggerChildren: motionTokens.stagger } }
};
export const staggerItem = (reduce) => ({
  hidden: { opacity: 0, y: reduce ? 0 : motionTokens.distance.sm },
  show: { opacity: 1, y: 0, transition: reduce ? { duration: motionTokens.duration.fast } : springs.snappy }
});
