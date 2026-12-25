import { useEffect, useRef } from 'react';
import { RotateCcw } from 'lucide-react';

interface PaRulerDialProps {
  value: number;
  onChange: (paDeg: number) => void;
  className?: string;
}

const PIXELS_PER_DEG = 4;

export function PaRulerDial({ value, onChange, className = '' }: PaRulerDialProps) {
  const dragRef = useRef<{
    startX: number;
    startVal: number;
    lastX: number;
    lastTime: number;
    velocityDegPerSec: number;
  } | null>(null);
  const momentumRafRef = useRef<number | null>(null);
  const floatValRef = useRef<number>(value);
  floatValRef.current = value;

  useEffect(() => {
    return () => {
      if (momentumRafRef.current !== null) cancelAnimationFrame(momentumRafRef.current);
    };
  }, []);

  const normalized = ((Math.round(value) % 360) + 360) % 360;

  // Render visible ticks around current value (-46° to +46°)
  const centerDeg = ((value % 360) + 360) % 360;
  const ticks: { deg: number; offsetPx: number; isMajor: boolean; isMid: boolean }[] = [];
  for (let d = -46; d <= 46; d++) {
    const rawDeg = Math.round(centerDeg) + d;
    const modDeg = ((rawDeg % 360) + 360) % 360;
    const frac = rawDeg - centerDeg;
    ticks.push({
      deg: modDeg,
      offsetPx: frac * PIXELS_PER_DEG,
      isMajor: modDeg % 15 === 0,
      isMid: modDeg % 5 === 0,
    });
  }

  const stopMomentum = () => {
    if (momentumRafRef.current !== null) {
      cancelAnimationFrame(momentumRafRef.current);
      momentumRafRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    stopMomentum();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startVal: value,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocityDegPerSec: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const now = performance.now();
    const dt = Math.max(0.004, (now - dragRef.current.lastTime) / 1000);
    const stepDx = e.clientX - dragRef.current.lastX;
    const instVel = -stepDx / PIXELS_PER_DEG / dt;
    dragRef.current.velocityDegPerSec =
      dragRef.current.velocityDegPerSec * 0.45 + instVel * 0.55;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastTime = now;

    const totalDx = e.clientX - dragRef.current.startX;
    const next = ((dragRef.current.startVal - totalDx / PIXELS_PER_DEG) % 360 + 360) % 360;
    onChange(Math.round(next));
  };

  const handlePointerUp = () => {
    if (!dragRef.current) return;
    let vel = dragRef.current.velocityDegPerSec;
    dragRef.current = null;

    if (Math.abs(vel) < 8) return;
    let current = floatValRef.current;
    let lastTime = performance.now();

    const glide = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      current = ((current + vel * dt) % 360 + 360) % 360;
      vel *= Math.exp(-dt * 7.5);
      onChange(Math.round(current));
      if (Math.abs(vel) > 2) {
        momentumRafRef.current = requestAnimationFrame(glide);
      } else {
        momentumRafRef.current = null;
      }
    };
    momentumRafRef.current = requestAnimationFrame(glide);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onChange(((normalized - (e.shiftKey ? 5 : 1)) + 360) % 360);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      onChange((normalized + (e.shiftKey ? 5 : 1)) % 360);
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(0);
    }
  };

  return (
    <div className={`flex items-center gap-2 md:gap-2.5 select-none ${className}`}>
      <div className="flex shrink-0 items-center gap-1">
        <span className="hidden md:inline text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
          PA
        </span>
        <span className="font-mono-tabular w-[38px] md:w-[34px] text-left md:text-right text-[13px] md:text-[12px] font-semibold text-[var(--text-main)]">
          {String(normalized).padStart(3, '0')}°
        </span>
      </div>

      {/* Precision Ruler Scrub Track */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Rotation Angle Ruler"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={normalized}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        onDoubleClick={() => {
          stopMomentum();
          onChange(0);
        }}
        className="relative h-9 md:h-8 flex-1 cursor-ew-resize overflow-hidden rounded-full bg-[var(--bg-input)] border border-[var(--border)] md:border-[0.5px] touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
        style={{
          maskImage:
            'linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%)',
        }}
      >
        {/* Center Optic Red Needle */}
        <div
          className="pointer-events-none absolute left-1/2 top-0 bottom-0 z-10 w-[1.5px] -translate-x-1/2 bg-[var(--accent)]"
          aria-hidden="true"
        >
          <div className="absolute top-0 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-[var(--accent)]" />
        </div>

        {/* Moving Ruler Ticks */}
        <div className="pointer-events-none relative h-full w-full will-change-transform">
          {ticks.map((t, idx) => (
            <div
              key={`${t.deg}-${idx}`}
              className="absolute bottom-0 flex -translate-x-1/2 flex-col items-center"
              style={{
                left: `calc(50% + ${t.offsetPx}px)`,
              }}
            >
              {t.isMajor && (
                <span className="font-mono-tabular mb-0.5 text-[8px] font-medium leading-none text-[var(--text-muted)]">
                  {t.deg}
                </span>
              )}
              <div
                className="w-[1px] rounded-full"
                style={{
                  height: t.isMajor ? '11px' : t.isMid ? '7px' : '4px',
                  backgroundColor: t.isMajor
                    ? 'var(--text-main)'
                    : t.isMid
                      ? 'var(--border-strong)'
                      : 'var(--border)',
                  opacity: t.isMajor ? 0.65 : t.isMid ? 0.7 : 0.6,
                }}
              />
            </div>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          stopMomentum();
          onChange(0);
        }}
        disabled={normalized === 0}
        aria-label="Reset rotation to 0 degrees"
        title="Reset rotation to 0°"
        className="flex h-9 w-9 md:h-7 md:w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border)] md:border-[0.5px] bg-transparent text-[var(--text-muted)] transition-all duration-150 hover:bg-[var(--bg-input)] hover:text-[var(--text-main)] active:scale-90 disabled:opacity-30 cursor-pointer"
      >
        <RotateCcw className="h-3.5 w-3.5 md:h-3 md:w-3" strokeWidth={1.6} />
      </button>
    </div>
  );
}
