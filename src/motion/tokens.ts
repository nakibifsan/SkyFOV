// Android 17 / Material 3 Expressive Spring Presets
export const SPRINGS = {
  // Bottom sheets, modals, floating islands (lively overshoot & settle)
  expressive: { type: 'spring' as const, stiffness: 380, damping: 26, mass: 0.9 },
  // Shared-element pill glides (Camera|Phone, Survey tabs, Bottom nav)
  pillGlide: { type: 'spring' as const, stiffness: 440, damping: 30, mass: 0.8 },
  // Micro-bounce for buttons, chips, Gyro toggle, + Custom
  tactile: { type: 'spring' as const, stiffness: 520, damping: 24, mass: 0.7 },
  // Smooth settle for PA° dial & telemetry numbers
  dial: { type: 'spring' as const, stiffness: 300, damping: 28 },
};

// GPU-composited 120Hz variants (pure transform + opacity, zero filter/layout thrash)
export const VARIANTS = {
  // Search modal, + Custom gear drawer, detail popovers
  dofModal: {
    initial: { opacity: 0, scale: 0.96, y: 14 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 0.97, y: 8 },
  },
  // Tab & view cross-fade
  tabBlurSwap: {
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -4 },
  },
  // Staggered list items
  listContainer: {
    animate: { transition: { staggerChildren: 0.02, delayChildren: 0.02 } },
  },
  listItem: {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
  },
};
