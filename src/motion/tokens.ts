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

// GPU-friendly blur variants (capped <= 10px for mobile 60/120fps)
export const VARIANTS = {
  // Search modal, + Custom gear drawer, detail popovers
  dofModal: {
    initial: { opacity: 0, scale: 0.94, y: 18, filter: 'blur(10px)' },
    animate: { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' },
    exit: { opacity: 0, scale: 0.96, y: 10, filter: 'blur(8px)' },
  },
  // Tab & view cross-fade with subtle directional motion blur
  tabBlurSwap: {
    initial: { opacity: 0, y: 8, filter: 'blur(4px)' },
    animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
    exit: { opacity: 0, y: -6, filter: 'blur(4px)' },
  },
  // Staggered list items (Search results, Camera/Lens/Phone rows)
  listContainer: {
    animate: { transition: { staggerChildren: 0.025, delayChildren: 0.03 } },
  },
  listItem: {
    initial: { opacity: 0, y: 10, filter: 'blur(4px)' },
    animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  },
};
