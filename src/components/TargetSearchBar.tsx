import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Globe, Loader2, Menu, Search, X } from 'lucide-react';
import { resolveTargetWithSesame } from '../utils/sesameResolver';
import { getMaxPossibleAltitudeDeg, isTargetVisibleFromLocation } from '../utils/ephemeris';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Switch } from './ui/switch';
import type { ObserverLocation, SkyTarget } from '../types/astro';

const TARGET_CHIPS = ['All', 'Messier', 'NGC', 'IC', 'Caldwell', 'Sharpless', 'Barnard'] as const;

interface TargetSearchBarProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targets: SkyTarget[];
  location: ObserverLocation;
  target: SkyTarget;
  hasSelectedTarget: boolean;
  onSelectTarget: (target: SkyTarget) => void;
  layersOpen: boolean;
  onToggleLayers: () => void;
}

export function TargetSearchBar({
  open,
  onOpenChange,
  targets,
  location,
  target,
  hasSelectedTarget,
  onSelectTarget,
  layersOpen,
  onToggleLayers,
}: TargetSearchBarProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const chipsRef = useRef<HTMLDivElement | null>(null);
  const chipDragRef = useRef<{ startX: number; startScrollLeft: number; moved: boolean } | null>(
    null
  );
  const pushedHistoryRef = useRef(false);

  const [panelMounted, setPanelMounted] = useState(false);
  const [query, setQuery] = useState('');
  const [chip, setChip] = useState<string>('All');
  const [showBelowHorizon, setShowBelowHorizon] = useState(false);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setPanelMounted(true);
  }, [open]);

  const showExpandedFrame = open || panelMounted;

  const q = query.trim().toLowerCase();

  const filteredTargets = useMemo(() => {
    return targets.filter((t) => {
      if (!showBelowHorizon && !isTargetVisibleFromLocation(t, location)) return false;
      if (chip !== 'All' && t.catalog !== chip) return false;
      if (!q) return true;
      return `${t.name} ${t.commonName ?? ''} ${t.type} ${t.constellation ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [targets, chip, q, showBelowHorizon, location]);

  // Reset search query/errors when opened (do not auto-focus input so mobile keyboard stays closed)
  useEffect(() => {
    if (open) {
      setQuery('');
      setChip('All');
      setOnlineError(null);
    }
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onOpenChange(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  // Close on Android back button (popstate)
  useEffect(() => {
    if (!open) {
      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        if (window.history.state?.skyfovTargetSearch) {
          window.history.back();
        }
      }
      return;
    }

    if (!pushedHistoryRef.current) {
      window.history.pushState({ skyfovTargetSearch: true }, '');
      pushedHistoryRef.current = true;
    }

    const onPopState = () => {
      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        onOpenChange(false);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [open, onOpenChange]);

  // Non-passive wheel listener so mouse-wheel scrolls category chips horizontally on PC
  useEffect(() => {
    if (!open) return;
    const el = chipsRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [open]);

  const handleOnlineFetch = async () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setOnlineLoading(true);
    setOnlineError(null);

    try {
      const resolved = await resolveTargetWithSesame(trimmed);
      if (!resolved) {
        setOnlineError(`No object found in SIMBAD/Sesame for "${trimmed}"`);
      } else {
        onSelectTarget(resolved);
        onOpenChange(false);
      }
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Online lookup failed');
    } finally {
      setOnlineLoading(false);
    }
  };

  return (
    <>
      {/* Light dim over sky map (no blur) */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => onOpenChange(false)}
            aria-hidden="true"
            className="fixed inset-0 z-20 bg-black/25"
          />
        )}
      </AnimatePresence>

      <header
        className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start gap-2 px-3 md:px-4"
        style={{
          paddingTop: 'max(12px, env(safe-area-inset-top))',
          paddingLeft: 'max(12px, env(safe-area-inset-left))',
          paddingRight: 'max(12px, env(safe-area-inset-right))',
        }}
      >
        <div
          ref={containerRef}
          className="pointer-events-auto relative min-w-0 flex-1 md:w-[396px] md:flex-none"
        >
          {/* Top Search Bar (turns into active input when open, sits above dropdown) */}
          {showExpandedFrame ? (
            <div className="glass-solid relative z-20 flex h-11 w-full items-center gap-2 rounded-t-[22px] rounded-b-none border-b-0 pl-4 pr-1.5">
              <Search className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={2} />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredTargets.length === 0 && query.trim()) {
                    handleOnlineFetch();
                  }
                }}
                placeholder="Select target (M31, Orion, NGC 7000…)"
                aria-label="Select sky target"
                className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              {query.trim() && (
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  className="h-8 shrink-0 rounded-full px-3 text-[12px] font-semibold"
                  onClick={handleOnlineFetch}
                  disabled={onlineLoading}
                >
                  {onlineLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Globe className="h-3.5 w-3.5" />
                  )}
                  <span>Lookup</span>
                </Button>
              )}
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Close target search"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-main)] transition-colors hover:bg-[var(--bg-input)] cursor-pointer"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenChange(true)}
              className="glass-solid flex h-11 w-full items-center gap-2.5 rounded-full px-4 text-left transition-all hover:brightness-[0.98] cursor-pointer"
            >
              <Search className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={2} />
              {hasSelectedTarget ? (
                <>
                  <span className="truncate text-[14px] font-semibold text-[var(--text-main)]">
                    {target.name}
                    {target.commonName ? (
                      <span className="font-normal text-[var(--text-muted)]">
                        {' '}
                        — {target.commonName}
                      </span>
                    ) : null}
                  </span>
                  <span className="ml-auto hidden shrink-0 font-mono-tabular text-[12px] text-[var(--text-muted)] sm:inline">
                    {target.sizeArcminW}&apos;×{target.sizeArcminH}&apos;
                  </span>
                </>
              ) : (
                <span className="truncate text-[14px] text-[var(--text-muted)]">
                  Select target…
                </span>
              )}
            </button>
          )}

          {/* Attached Expanding Results Panel (pure GPU transform + opacity, no backdrop-filter/clip-path re-raster) */}
          <AnimatePresence initial={false} onExitComplete={() => setPanelMounted(false)}>
            {open && (
              <motion.div
                key="target-search-panel"
                initial={{ opacity: 0, y: -12, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.99 }}
                transition={{ type: 'spring', stiffness: 440, damping: 34, mass: 0.8 }}
                style={{
                  transformOrigin: 'top center',
                  willChange: 'transform, opacity',
                }}
                className="absolute inset-x-0 top-full z-10 overflow-hidden rounded-t-none rounded-b-[22px] border border-t-0 border-[var(--glass-ring)] bg-[var(--bg-panel)] shadow-[var(--glass-shadow)]"
              >
                <div className="flex max-h-[min(75dvh,calc(100dvh-84px))] flex-col gap-2.5 border-t border-[var(--border)] px-3.5 pb-3.5 pt-2.5">
                  {/* 1. Filter Chips (mouse wheel + click-drag + touch horizontal slide) */}
                  <div
                    ref={chipsRef}
                    onPointerDown={(e) => {
                      if (e.pointerType === 'touch') return;
                      const el = chipsRef.current;
                      if (!el) return;
                      chipDragRef.current = {
                        startX: e.clientX,
                        startScrollLeft: el.scrollLeft,
                        moved: false,
                      };
                    }}
                    onPointerMove={(e) => {
                      const drag = chipDragRef.current;
                      const el = chipsRef.current;
                      if (!drag || !el) return;
                      const dx = e.clientX - drag.startX;
                      if (Math.abs(dx) > 4) drag.moved = true;
                      if (drag.moved) {
                        el.scrollLeft = drag.startScrollLeft - dx;
                      }
                    }}
                    onPointerUp={() => {
                      window.setTimeout(() => {
                        chipDragRef.current = null;
                      }, 0);
                    }}
                    onPointerCancel={() => {
                      chipDragRef.current = null;
                    }}
                    className="no-scrollbar flex shrink-0 flex-nowrap gap-1.5 overflow-x-auto pb-0.5 select-none"
                  >
                    {TARGET_CHIPS.map((c) => {
                      const active = chip === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            if (chipDragRef.current?.moved) return;
                            setChip(c);
                          }}
                          className={`h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm'
                              : 'border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)] hover:bg-[var(--border)]'
                          }`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>

                  {/* 2. Show objects below horizon toggle */}
                  <label className="flex min-h-[36px] shrink-0 items-center justify-between gap-2 rounded-xl bg-[var(--bg-input)]/70 px-3 py-1.5 text-[13px] font-medium text-[var(--text-main)] cursor-pointer">
                    <span>Show objects below horizon</span>
                    <Switch
                      checked={showBelowHorizon}
                      onCheckedChange={setShowBelowHorizon}
                    />
                  </label>

                  {/* 3. Small muted location text above results */}
                  <div className="shrink-0 px-0.5 text-[12px] text-[var(--text-muted)]">
                    Visible from {location.name}
                  </div>

                  {onlineError && (
                    <div className="shrink-0 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-[13px] font-medium text-[var(--accent)]">
                      {onlineError}
                    </div>
                  )}

                  {/* 4. Scrollable results list */}
                  <div className="astro-scroll min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
                    {filteredTargets.map((t) => {
                      const maxAlt = getMaxPossibleAltitudeDeg(location.latitude, t.decDeg);
                      const isSelected = hasSelectedTarget && t.id === target.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          className={`w-full rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border)] bg-[var(--bg-card)] hover:border-[var(--border-strong)]'
                          }`}
                          onClick={() => {
                            onSelectTarget(t);
                            onOpenChange(false);
                          }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="truncate text-[14px] font-semibold text-[var(--text-main)]">
                                {t.name}
                                {t.commonName ? (
                                  <span className="font-normal text-[var(--text-muted)]">
                                    {' '}
                                    — {t.commonName}
                                  </span>
                                ) : null}
                              </div>
                              <div className="mt-0.5 text-[13px] text-[var(--text-muted)]">
                                {t.type}
                                {t.constellation ? ` · ${t.constellation}` : ''}
                              </div>
                            </div>
                            <Badge
                              className="shrink-0"
                              variant={maxAlt > 20 ? 'good' : maxAlt > 0 ? 'caution' : 'warn'}
                            >
                              {maxAlt > 0 ? `Max ${maxAlt.toFixed(0)}°` : 'Below'}
                            </Badge>
                          </div>
                          <div className="mt-1.5 font-mono-tabular text-[12px] text-[var(--text-muted)]">
                            {t.sizeArcminW}&apos;×{t.sizeArcminH}&apos; · Mag {t.magnitude ?? '—'}
                            {t.bestSeason ? ` · ${t.bestSeason}` : ''}
                          </div>
                        </button>
                      );
                    })}

                    {filteredTargets.length === 0 && (
                      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-input)]/50 px-4 py-8 text-center">
                        <p className="text-[14px] text-[var(--text-muted)]">
                          No matches in the local catalog
                          {query.trim() ? ` for "${query.trim()}"` : ''}.
                        </p>
                        {query.trim() && (
                          <Button
                            type="button"
                            variant="default"
                            className="h-11 w-full max-w-sm gap-2 rounded-full text-[14px] font-semibold shadow-md"
                            onClick={handleOnlineFetch}
                            disabled={onlineLoading}
                          >
                            {onlineLoading ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Globe className="h-4 w-4" />
                            )}
                            <span>
                              {onlineLoading
                                ? 'Searching online…'
                                : `Search "${query.trim()}" online`}
                            </span>
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Mobile 3-bar menu button (hidden when target search is open so bar spans full width) */}
        {!showExpandedFrame && (
          <button
            type="button"
            onClick={onToggleLayers}
            aria-expanded={layersOpen}
            aria-label="Open layers and menu"
            title="Layers & Menu"
            className={`pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-all cursor-pointer md:hidden ${
              layersOpen
                ? 'bg-[var(--accent)] text-white shadow-md'
                : 'glass-pill text-[var(--text-main)] hover:brightness-[0.97]'
            }`}
          >
            <Menu className="h-5 w-5" strokeWidth={2} />
          </button>
        )}
      </header>
    </>
  );
}
