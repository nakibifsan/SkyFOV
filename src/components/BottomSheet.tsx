import { useEffect, useState } from 'react';
import { motion, useDragControls } from 'framer-motion';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { SPRINGS } from '../motion/tokens';

export type SheetDetent = 'peek' | 'half' | 'full';

interface BottomSheetProps {
  detent: SheetDetent;
  onDetentChange: (next: SheetDetent) => void;
  peekContent: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Returns the translateY percentage of the full (88dvh) sheet container
 * so we only ever animate GPU-accelerated `transform: translateY(...)`.
 */
function getMobileYPercent(detent: SheetDetent): string {
  if (detent === 'full') return '0%';
  if (detent === 'half') return '27%';
  // Peek sits at the bottom leaving ~112px visible (88dvh - 112px)
  return 'calc(100% - 112px)';
}

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

export function BottomSheet({
  detent,
  onDetentChange,
  peekContent,
  children,
}: BottomSheetProps) {
  const isDesktop = useIsDesktop();
  const dragControls = useDragControls();
  const [isAnimating, setIsAnimating] = useState(false);

  const cycleDetent = () => {
    if (detent === 'peek') onDetentChange('half');
    else if (detent === 'half') onDetentChange('full');
    else onDetentChange('peek');
  };

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: { offset: { y: number }; velocity: { y: number } }
  ) => {
    const dy = info.offset.y;
    const vy = info.velocity.y;

    // Velocity-first spring snap to detents
    if (vy < -420 || dy < -60) {
      if (detent === 'peek') onDetentChange('half');
      else if (detent === 'half') onDetentChange('full');
    } else if (vy > 420 || dy > 60) {
      if (detent === 'full') onDetentChange('half');
      else if (detent === 'half') onDetentChange('peek');
    }
  };

  return (
    <>
      {/* Lightweight backdrop blur overlay above WebGL canvas (never blurs canvas directly) */}
      {!isDesktop && detent === 'full' && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24 }}
          onClick={() => onDetentChange('half')}
          aria-hidden="true"
          className="fixed inset-0 z-20 bg-black/28 backdrop-blur-[10px]"
        />
      )}

      <motion.section
        aria-label="Optics and Visibility Sheet"
        initial={false}
        animate={isDesktop ? { y: 0 } : { y: getMobileYPercent(detent) }}
        transition={SPRINGS.expressive}
        drag={!isDesktop ? 'y' : false}
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.08, bottom: 0.18 }}
        onDragEnd={handleDragEnd}
        onAnimationStart={() => setIsAnimating(true)}
        onAnimationComplete={() => setIsAnimating(false)}
        className="glass-sheet fixed inset-x-0 bottom-0 z-30 flex h-[88dvh] flex-col rounded-t-[24px] md:h-auto md:max-h-[calc(100dvh-100px)] md:left-4 md:bottom-4 md:right-auto md:w-[396px] md:rounded-[24px] md:border-[0.5px] md:border-[var(--glass-ring)]"
        style={{
          paddingBottom: 'max(14px, env(safe-area-inset-bottom))',
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)',
          willChange: isAnimating ? 'transform' : 'auto',
        }}
      >
        {/* Grabber Handle */}
        <div
          onPointerDown={(e) => {
            if (!isDesktop) dragControls.start(e);
          }}
          onClick={() => cycleDetent()}
          className="flex shrink-0 cursor-grab flex-col items-center justify-center pt-2.5 pb-2 active:cursor-grabbing touch-none"
        >
          <div className="h-[3.5px] w-9 rounded-full bg-[var(--text-muted)]/35" />
        </div>

        {/* Peek Header (always visible) */}
        <div className="shrink-0 px-4 pb-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">{peekContent}</div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              whileHover={{ scale: 1.04 }}
              transition={SPRINGS.tactile}
              onClick={() => onDetentChange(detent === 'peek' ? 'half' : 'peek')}
              aria-label={detent === 'peek' ? 'Expand sheet' : 'Collapse sheet'}
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)] transition-colors hover:bg-[var(--border)] cursor-pointer"
            >
              {detent === 'peek' ? (
                <ChevronUp className="h-4 w-4" strokeWidth={1.6} />
              ) : (
                <ChevronDown className="h-4 w-4" strokeWidth={1.6} />
              )}
            </motion.button>
          </div>
        </div>

        {/* Expandable Content */}
        {(!isDesktop || detent !== 'peek') && (
          <div
            className={`astro-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-2.5 pt-1 overscroll-contain ${
              detent === 'peek' && !isDesktop ? 'pointer-events-none opacity-0' : 'opacity-100'
            } transition-opacity duration-150`}
          >
            {children}
          </div>
        )}
      </motion.section>
    </>
  );
}
