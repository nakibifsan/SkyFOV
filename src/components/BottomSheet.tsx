import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { SPRINGS } from '../motion/tokens';

export type SheetDetent = 'peek' | 'half' | 'full';

interface BottomSheetProps {
  detent: SheetDetent;
  onDetentChange: (next: SheetDetent) => void;
  peekTitle: React.ReactNode;
  peekActions?: React.ReactNode;
  hiddenOnDesktop?: boolean;
  children: React.ReactNode;
}

const PEEK_VISIBLE_PX = 114;

function useViewportHeight(): number {
  const [height, setHeight] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight : 800
  );

  useEffect(() => {
    const onResize = () => setHeight(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return height;
}

function getMobileDetentY(detent: SheetDetent, viewportHeight: number): number {
  const sheetHeight = Math.round(viewportHeight * 0.88);
  if (detent === 'full') return 0;
  if (detent === 'half') return Math.round(sheetHeight * 0.22);
  return Math.max(0, sheetHeight - PEEK_VISIBLE_PX);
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
  peekTitle,
  peekActions,
  hiddenOnDesktop = false,
  children,
}: BottomSheetProps) {
  const isDesktop = useIsDesktop();
  const viewportHeight = useViewportHeight();
  const dragControls = useDragControls();
  const didDragRef = useRef(false);
  const [isAnimating, setIsAnimating] = useState(false);

  const fullY = getMobileDetentY('full', viewportHeight);
  const halfY = getMobileDetentY('half', viewportHeight);
  const peekY = getMobileDetentY('peek', viewportHeight);
  const targetY = getMobileDetentY(detent, viewportHeight);

  const cycleDetent = () => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    if (detent === 'peek') onDetentChange('half');
    else if (detent === 'half') onDetentChange('full');
    else onDetentChange('peek');
  };

  const handleDragStart = () => {
    didDragRef.current = false;
  };

  const handleDrag = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: { offset: { y: number } }
  ) => {
    if (Math.abs(info.offset.y) > 4) {
      didDragRef.current = true;
    }
  };

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: { offset: { y: number }; velocity: { y: number } }
  ) => {
    const dy = info.offset.y;
    const vy = info.velocity.y;

    // Fast flick overrides position
    if (vy < -360) {
      onDetentChange(detent === 'peek' ? 'half' : 'full');
      return;
    }
    if (vy > 360) {
      onDetentChange(detent === 'full' ? 'half' : 'peek');
      return;
    }

    // Small intentional drag threshold
    if (dy < -48) {
      onDetentChange(detent === 'peek' ? 'half' : 'full');
      return;
    }
    if (dy > 48) {
      onDetentChange(detent === 'full' ? 'half' : 'peek');
      return;
    }

    // Otherwise snap to nearest detent
    const currentY = targetY + dy;
    const candidates: { key: SheetDetent; y: number }[] = [
      { key: 'full', y: fullY },
      { key: 'half', y: halfY },
      { key: 'peek', y: peekY },
    ];
    candidates.sort((a, b) => Math.abs(a.y - currentY) - Math.abs(b.y - currentY));
    onDetentChange(candidates[0].key);
  };

  return (
    <>
      {/* Lightweight backdrop blur overlay above WebGL canvas (never blurs canvas directly) */}
      <AnimatePresence>
        {!isDesktop && detent === 'full' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={() => onDetentChange('half')}
            aria-hidden="true"
            className="fixed inset-0 z-20 bg-black/28 backdrop-blur-[10px]"
          />
        )}
      </AnimatePresence>

      <motion.section
        aria-label="Optics and Visibility Sheet"
        aria-hidden={isDesktop && hiddenOnDesktop ? true : undefined}
        initial={false}
        animate={
          isDesktop
            ? hiddenOnDesktop
              ? { y: 16, opacity: 0 }
              : { y: 0, opacity: 1 }
            : { y: targetY, opacity: 1 }
        }
        transition={
          isDesktop
            ? { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
            : { type: 'spring', stiffness: 380, damping: 32, mass: 0.85 }
        }
        drag={!isDesktop ? 'y' : false}
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: fullY, bottom: peekY }}
        dragElastic={{ top: 0.08, bottom: 0.12 }}
        dragMomentum={false}
        onDragStart={handleDragStart}
        onDrag={handleDrag}
        onDragEnd={handleDragEnd}
        onAnimationStart={() => setIsAnimating(true)}
        onAnimationComplete={() => setIsAnimating(false)}
        className={`glass-sheet fixed inset-x-0 bottom-0 z-30 flex h-[88dvh] flex-col rounded-t-[24px] md:h-auto md:max-h-[calc(100dvh-100px)] md:left-4 md:bottom-4 md:right-auto md:w-[396px] md:rounded-[24px] md:border-[0.5px] md:border-[var(--glass-ring)] ${
          isDesktop && hiddenOnDesktop ? 'pointer-events-none' : ''
        }`}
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
          onClick={cycleDetent}
          className="flex shrink-0 cursor-grab flex-col items-center justify-center pt-2 pb-1.5 active:cursor-grabbing touch-none"
        >
          <div className="h-1 w-10 rounded-full bg-[var(--text-muted)]/40" />
        </div>

        {/* Peek Header (always visible; non-button area is also draggable) */}
        <div
          onPointerDown={(e) => {
            if (isDesktop) return;
            const target = e.target as HTMLElement;
            if (target.closest('button, input, a, [role="slider"]')) return;
            dragControls.start(e);
          }}
          className="shrink-0 space-y-2 px-4 pb-2 touch-none md:touch-auto"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">{peekTitle}</div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              whileHover={{ scale: 1.04 }}
              transition={SPRINGS.tactile}
              onClick={() => onDetentChange(detent === 'peek' ? 'half' : 'peek')}
              aria-label={detent === 'peek' ? 'Expand camera sheet' : 'Collapse camera sheet'}
              className="mt-0.5 flex h-9 w-9 md:h-8 md:w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border)] md:border-[0.5px] bg-[var(--bg-input)] text-[var(--text-main)] transition-colors hover:bg-[var(--border)] cursor-pointer"
            >
              {detent === 'peek' ? (
                <ChevronUp className="h-4 w-4" strokeWidth={1.7} />
              ) : (
                <ChevronDown className="h-4 w-4" strokeWidth={1.7} />
              )}
            </motion.button>
          </div>
          {peekActions && <div className="w-full md:hidden">{peekActions}</div>}
        </div>

        {/* Expandable Content */}
        {(!isDesktop || detent !== 'peek') && (
          <div
            style={!isDesktop ? { paddingBottom: `${targetY + 20}px` } : undefined}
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
