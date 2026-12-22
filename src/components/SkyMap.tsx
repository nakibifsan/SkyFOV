import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import A, { type AladinInstance, type GraphicOverlay } from 'aladin-lite';
import { SPRINGS } from '../motion/tokens';
import {
  Check,
  Clock,
  Compass,
  Crosshair,
  Eye,
  Flame,
  Focus,
  Grid,
  Lock,
  Minus,
  Moon,
  Plus,
  Smartphone,
  Target,
  Unlock,
} from 'lucide-react';
import { SKY_SURVEYS } from '../constants/surveys';
import { computeMosaicPolygons, formatDec, formatRa } from '../utils/astroMath';
import { getHorizCoords } from '../utils/ephemeris';
import type { ComputedAstroStats, ObserverLocation, SetupConfig, SkyTarget } from '../types/astro';
import type { GyroState } from '../hooks/useGyroTargeting';

export interface SkyMapHandle {
  gotoRaDec: (raDeg: number, decDeg: number) => void;
}

interface SkyMapProps {
  framingRaDeg: number;
  framingDecDeg: number;
  target: SkyTarget;
  location: ObserverLocation;
  surveyId: string;
  onSurveyChange: (surveyId: string) => void;
  setup1: SetupConfig;
  stats1: ComputedAstroStats;
  compareEnabled: boolean;
  setup2?: SetupConfig;
  stats2?: ComputedAstroStats;
  nightRed: boolean;
  onToggleNightRed: () => void;
  onUpdateFramingCenter: (raDeg: number, decDeg: number) => void;
  onResetFramingToTarget: () => void;
  visibleTargets: SkyTarget[];
  observationTime: Date;
  isLiveTime: boolean;
  onObservationTimeChange: (next: Date) => void;
  onResetToLiveTime: () => void;
  gyro: GyroState;
  onToggleGyro: () => void;
  onToggleFreeze: () => void;
  onPauseGyro: () => void;
  onToggleSyncPa: () => void;
  onSyncCompass: () => void;
  onResetCalibration: () => void;
}

function formatDateTimeLocalInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

function formatTimePillLabel(date: Date, isLive: boolean): string {
  const hhmm = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  if (isLive) return `LIVE · ${hhmm}`;
  const dayMonth = date.toLocaleDateString([], { day: '2-digit', month: 'short' });
  return `${dayMonth} · ${hhmm}`;
}

function gyroSourceLabel(source: GyroState['source']): string {
  if (source === 'absolute') return 'ABS';
  if (source === 'webkit-compass') return 'CMP';
  return 'REL';
}

function azimuthToCardinal(az: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round((((az % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

export const SkyMap = forwardRef<SkyMapHandle, SkyMapProps>(function SkyMap(
  {
    framingRaDeg,
    framingDecDeg,
    target,
    location,
    surveyId,
    onSurveyChange,
    setup1,
    stats1,
    compareEnabled,
    setup2,
    stats2,
    nightRed,
    onToggleNightRed,
    onUpdateFramingCenter,
    onResetFramingToTarget,
    visibleTargets,
    observationTime,
    isLiveTime,
    onObservationTimeChange,
    onResetToLiveTime,
    gyro,
    onToggleGyro,
    onToggleFreeze,
    onPauseGyro,
    onToggleSyncPa,
    onSyncCompass,
    onResetCalibration,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const aladinRef = useRef<AladinInstance | null>(null);
  const fovOverlay1Ref = useRef<GraphicOverlay | null>(null);
  const fovOverlay2Ref = useRef<GraphicOverlay | null>(null);
  const targetOverlayRef = useRef<GraphicOverlay | null>(null);
  const zoomAnimRef = useRef<number | null>(null);
  const timeBtnRef = useRef<HTMLButtonElement | null>(null);
  const timePopoverRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const [isReady, setIsReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cooFrame, setCooFrame] = useState<'equatorial' | 'galactic'>('equatorial');
  const [showGrid, setShowGrid] = useState(false);
  const [showCatalogMarkers, setShowCatalogMarkers] = useState(true);
  const [halphaBoost, setHalphaBoost] = useState(false);
  const [viewCenter, setViewCenter] = useState<[number, number]>([framingRaDeg, framingDecDeg]);
  const [viewFovDeg, setViewFovDeg] = useState<number>(Math.max(stats1.mosaicFovWDeg * 1.8, 3));
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [timePopoverOpen, setTimePopoverOpen] = useState(false);
  const [timePopoverPos, setTimePopoverPos] = useState<{ top: number; left: number }>({
    top: 120,
    left: 16,
  });

  useImperativeHandle(ref, () => ({
    gotoRaDec(raDeg: number, decDeg: number) {
      if (!aladinRef.current) return;
      try {
        aladinRef.current.gotoRaDec(raDeg, decDeg);
      } catch {
        // ignore transient call
      }
    },
  }));

  useEffect(() => {
    let cancelled = false;

    async function initAladin() {
      try {
        await A.init;
        if (cancelled || !containerRef.current) return;

        const survey = SKY_SURVEYS.find((s) => s.id === surveyId)?.hipsId ?? 'P/DSS2/color';
        const initialFov = Math.min(175, Math.max(0.5, stats1.mosaicFovWDeg * 1.8));

        const aladin = A.aladin(containerRef.current, {
          survey,
          fov: initialFov,
          target: `${framingRaDeg} ${framingDecDeg}`,
          projection: 'STG',
          cooFrame: 'equatorial',
          showReticle: true,
          reticleColor: '#E53935',
          reticleSize: 16,
          showZoomControl: false,
          showFullscreenControl: false,
          showLayersControl: false,
          showGotoControl: false,
          showShareControl: false,
          showCatalogControl: false,
          showCooGridControl: false,
          showSimbadPointerControl: false,
          showSettingsControl: false,
          showProjectionControl: false,
          showCooGrid: false,
          showContextMenu: false,
        });

        const overlay1 = A.graphicOverlay({
          color: '#E53935',
          lineWidth: 2,
          name: 'Setup #1 FOV',
        });
        const overlay2 = A.graphicOverlay({
          color: 'rgba(255, 255, 255, 0.85)',
          lineWidth: 1.5,
          name: 'Setup #2 FOV',
        });
        const targetOverlay = A.graphicOverlay({
          color: 'rgba(255, 255, 255, 0.3)',
          lineWidth: 1,
          name: 'Visible Deep-Sky Catalog',
        });

        aladin.addOverlay(targetOverlay);
        aladin.addOverlay(overlay1);
        aladin.addOverlay(overlay2);

        aladin.on('positionChanged', () => {
          try {
            const [ra, dec] = aladin.getRaDec();
            if (Number.isFinite(ra) && Number.isFinite(dec)) {
              setViewCenter([ra, dec]);
            }
          } catch {
            // ignore transient read
          }
        });

        aladin.on('zoomChanged', () => {
          try {
            const [fovW] = aladin.getFov();
            if (Number.isFinite(fovW)) {
              if (fovW > 175) {
                aladin.setFov(175);
                setViewFovDeg(175);
              } else {
                setViewFovDeg(fovW);
              }
            }
          } catch {
            // ignore transient read
          }
        });

        aladinRef.current = aladin;
        fovOverlay1Ref.current = overlay1;
        fovOverlay2Ref.current = overlay2;
        targetOverlayRef.current = targetOverlay;
        setIsReady(true);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Failed to initialize Aladin Lite');
        }
      }
    }

    initAladin();

    return () => {
      cancelled = true;
      if (aladinRef.current?.destroy) {
        try {
          aladinRef.current.destroy();
        } catch {
          // ignore
        }
      }
      aladinRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync survey
  useEffect(() => {
    if (!isReady || !aladinRef.current) return;
    const survey = SKY_SURVEYS.find((s) => s.id === surveyId);
    if (survey) {
      aladinRef.current.setImageSurvey(survey.hipsId);
    }
  }, [isReady, surveyId]);

  // Sync optional H-Alpha nebulosity overlay
  useEffect(() => {
    if (!isReady || !aladinRef.current) return;
    const aladin = aladinRef.current;
    const OVERLAY_NAME = 'nebulosity';

    try {
      if (halphaBoost && surveyId !== 'halpha' && aladin.setOverlayImageLayer) {
        const layer = aladin.setOverlayImageLayer('P/Finkbeiner', OVERLAY_NAME);
        if (layer?.setOpacity) {
          layer.setOpacity(0.28);
        } else if (layer?.setAlpha) {
          layer.setAlpha(0.28);
        }
      } else {
        aladin.removeImageLayer?.(OVERLAY_NAME);
      }
    } catch (err) {
      console.warn('Nebulosity overlay update failed:', err);
    }
  }, [isReady, halphaBoost, surveyId]);

  // Sync coordinate frame & grid
  useEffect(() => {
    if (!isReady || !aladinRef.current) return;
    aladinRef.current.setFrame(cooFrame);
  }, [isReady, cooFrame]);

  useEffect(() => {
    if (!isReady || !aladinRef.current) return;
    if (showGrid) {
      aladinRef.current.showCooGrid();
    } else {
      aladinRef.current.hideCooGrid();
    }
  }, [isReady, showGrid]);

  // Pan smoothly to target when target changes
  const prevTargetIdRef = useRef<string>(target.id);
  useEffect(() => {
    if (!isReady || !aladinRef.current || gyro.active) return;
    if (prevTargetIdRef.current !== target.id) {
      prevTargetIdRef.current = target.id;
      aladinRef.current.gotoRaDec(framingRaDeg, framingDecDeg);
      const idealFov = Math.min(
        175,
        Math.max(0.25, Math.max(stats1.mosaicFovWDeg * 1.8, (target.sizeArcminW / 60) * 2.4))
      );
      aladinRef.current.setFov(idealFov);
    }
  }, [isReady, gyro.active, target.id, target.sizeArcminW, framingRaDeg, framingDecDeg, stats1.mosaicFovWDeg]);

  // Auto-expand map FOV when switching to a wider lens/phone/mosaic
  useEffect(() => {
    if (!isReady || !aladinRef.current) return;
    try {
      const [curFovW, curFovH] = aladinRef.current.getFov();
      const aspect =
        Number.isFinite(curFovW) && Number.isFinite(curFovH) && curFovH > 0
          ? curFovW / curFovH
          : 1;
      const requiredFovW = Math.max(stats1.mosaicFovWDeg, stats1.mosaicFovHDeg * aspect);
      if (Number.isFinite(curFovW) && requiredFovW > curFovW * 0.85) {
        aladinRef.current.setFov(Math.min(175, requiredFovW * 1.35));
      }
    } catch {
      // ignore transient read
    }
  }, [isReady, stats1.mosaicFovWDeg, stats1.mosaicFovHDeg]);

  // Draw FOV Overlays (Optic Red primary + clean white dashed compare)
  useEffect(() => {
    if (!isReady || !fovOverlay1Ref.current || !fovOverlay2Ref.current) return;

    const ov1 = fovOverlay1Ref.current;
    ov1.removeAll();
    const color1 = nightRed ? '#ff2d2d' : '#E53935';

    const polys1 = computeMosaicPolygons(
      framingRaDeg,
      framingDecDeg,
      stats1.singleFovWDeg,
      stats1.singleFovHDeg,
      setup1.paDeg,
      setup1.mosaicCols,
      setup1.mosaicRows,
      setup1.mosaicOverlapPct
    );

    for (const poly of polys1) {
      ov1.add(A.polyline(poly, { color: color1, lineWidth: 2 }));
    }

    const ov2 = fovOverlay2Ref.current;
    ov2.removeAll();
    if (compareEnabled && setup2 && stats2) {
      const color2 = nightRed ? '#ff8a8a' : 'rgba(255, 255, 255, 0.9)';
      const polys2 = computeMosaicPolygons(
        framingRaDeg,
        framingDecDeg,
        stats2.singleFovWDeg,
        stats2.singleFovHDeg,
        setup2.paDeg,
        setup2.mosaicCols,
        setup2.mosaicRows,
        setup2.mosaicOverlapPct
      );
      for (const poly of polys2) {
        ov2.add(A.polyline(poly, { color: color2, lineWidth: 1.5, lineDash: [6, 4] }));
      }
      ov2.show();
    } else {
      ov2.hide();
    }
  }, [
    isReady,
    framingRaDeg,
    framingDecDeg,
    stats1.singleFovWDeg,
    stats1.singleFovHDeg,
    setup1.paDeg,
    setup1.mosaicCols,
    setup1.mosaicRows,
    setup1.mosaicOverlapPct,
    compareEnabled,
    setup2,
    stats2,
    nightRed,
  ]);

  // Draw visible Deep-Sky Target Markers (dim targets currently below the horizon)
  useEffect(() => {
    if (!isReady || !targetOverlayRef.current) return;
    const ov = targetOverlayRef.current;
    ov.removeAll();
    if (!showCatalogMarkers) {
      ov.hide();
      return;
    }
    ov.show();
    const aboveColor = nightRed ? 'rgba(255, 70, 70, 0.45)' : 'rgba(255, 255, 255, 0.42)';
    const belowColor = nightRed ? 'rgba(255, 70, 70, 0.14)' : 'rgba(255, 255, 255, 0.12)';
    const activeColor = nightRed ? '#ff2d2d' : '#E53935';
    for (const t of visibleTargets) {
      const horiz = getHorizCoords(t.raDeg, t.decDeg, location, observationTime);
      const isAbove = horiz.altitudeDeg > 0;
      const radiusDeg = Math.max(0.05, Math.min(2.5, t.sizeArcminW / 120));
      ov.add(
        A.circle(t.raDeg, t.decDeg, radiusDeg, {
          color: t.id === target.id ? activeColor : isAbove ? aboveColor : belowColor,
          lineWidth: t.id === target.id ? 1.8 : isAbove ? 1.0 : 0.7,
        })
      );
    }
  }, [isReady, showCatalogMarkers, visibleTargets, target.id, nightRed, location, observationTime]);

  const viewHoriz = useMemo(
    () => getHorizCoords(viewCenter[0], viewCenter[1], location, observationTime),
    [viewCenter, location, observationTime]
  );

  // Close Time popover on outside click or Escape
  useEffect(() => {
    if (!timePopoverOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const node = e.target as Node;
      if (timePopoverRef.current?.contains(node)) return;
      if (timeBtnRef.current?.contains(node)) return;
      setTimePopoverOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTimePopoverOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [timePopoverOpen]);

  const handleToggleTimePopover = () => {
    if (!timePopoverOpen && timeBtnRef.current) {
      const rect = timeBtnRef.current.getBoundingClientRect();
      const popoverW = 264;
      const left = Math.max(12, Math.min(window.innerWidth - popoverW - 12, rect.left));
      setTimePopoverPos({ top: rect.bottom + 8, left });
    }
    setTimePopoverOpen((v) => !v);
  };

  const shiftObservationHours = (hours: number) => {
    onObservationTimeChange(new Date(observationTime.getTime() + hours * 3600_000));
  };

  const setTonight21 = () => {
    const next = new Date(observationTime);
    next.setHours(21, 0, 0, 0);
    onObservationTimeChange(next);
  };

  const handleCenterOnTarget = () => {
    if (!aladinRef.current) return;
    onResetFramingToTarget();
    aladinRef.current.gotoRaDec(target.raDeg, target.decDeg);
    const idealFov = Math.min(
      175,
      Math.max(0.25, Math.max(stats1.mosaicFovWDeg * 1.8, (target.sizeArcminW / 60) * 2.4))
    );
    aladinRef.current.setFov(idealFov);
  };

  const handleZoom = (factor: number) => {
    if (!aladinRef.current) return;
    if (zoomAnimRef.current !== null) {
      cancelAnimationFrame(zoomAnimRef.current);
      zoomAnimRef.current = null;
    }

    const aladin = aladinRef.current;
    const [startFov] = aladin.getFov();
    const targetFov = Math.min(175, Math.max(0.05, startFov * factor));
    const durationMs = 220;
    const startTime = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const nextFov = startFov * Math.pow(targetFov / startFov, eased);
      aladin.setFov(nextFov);
      if (t < 1) {
        zoomAnimRef.current = requestAnimationFrame(step);
      } else {
        zoomAnimRef.current = null;
      }
    };

    zoomAnimRef.current = requestAnimationFrame(step);
  };

  const hasCalibrationOffset =
    Math.abs(gyro.azOffsetDeg) > 0.2 || Math.abs(gyro.altOffsetDeg) > 0.2;

  const handleCopyCoords = async () => {
    const text = `RA ${formatRa(viewCenter[0])} Dec ${formatDec(viewCenter[1])} | Alt ${viewHoriz.altitudeDeg.toFixed(1)}° Az ${viewHoriz.azimuthDeg.toFixed(0)}° (${azimuthToCardinal(viewHoriz.azimuthDeg)})`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // fallback for WebView / older browsers
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      document.body.removeChild(ta);
    }
    setCopiedCoords(true);
    window.setTimeout(() => setCopiedCoords(false), 1500);
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#020306]">
      {/* Full-Bleed Real Sky Canvas */}
      <div
        ref={containerRef}
        className="absolute inset-0 h-full w-full"
        onPointerDown={(e) => {
          dragStartRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!dragStartRef.current || !gyro.active || gyro.frozen) return;
          const dist = Math.hypot(
            e.clientX - dragStartRef.current.x,
            e.clientY - dragStartRef.current.y
          );
          if (dist > 8) {
            onPauseGyro();
            dragStartRef.current = null;
          }
        }}
        onPointerUp={() => {
          dragStartRef.current = null;
        }}
        onPointerCancel={() => {
          dragStartRef.current = null;
        }}
      />

      {!isReady && !loadError && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#020306] text-white/80">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/20 border-t-[#E53935]" />
          <span className="font-mono-tabular text-[11px] tracking-wide uppercase">
            Initializing Sky Survey
          </span>
        </div>
      )}

      {loadError && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#020306] px-6 text-center text-xs text-[#E53935]">
          Sky Map Error: {loadError}
        </div>
      )}

      {/* Floating Survey + Layer Pill Stack (equal-width 2-row on PC, aligned full-width single row on mobile) */}
      <div
        className="pointer-events-none absolute z-20 flex flex-nowrap items-center justify-between gap-1.5 top-[calc(max(12px,env(safe-area-inset-top))+54px)] left-[max(12px,env(safe-area-inset-left))] right-[max(12px,env(safe-area-inset-right))] md:left-auto md:top-[max(12px,env(safe-area-inset-top))] md:right-[max(16px,env(safe-area-inset-right))] md:w-[292px] md:flex-col md:items-stretch md:gap-2"
      >
        {/* Tools + Night Pill (Row 1 on PC, right side on mobile) */}
        <div className="glass-pill pointer-events-auto order-2 md:order-1 flex flex-[1.35] md:flex-none min-w-0 items-center justify-between gap-0.5 rounded-full p-1 md:w-full h-9 md:h-auto">
          <button
            type="button"
            onClick={() => setHalphaBoost((v) => !v)}
            title="Overlay Finkbeiner H-Alpha nebulosity"
            aria-label="Toggle H-Alpha nebulosity overlay"
            className={`flex h-7 w-7 md:h-8 md:w-8 items-center justify-center rounded-full transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-90 cursor-pointer ${
              halphaBoost
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <Flame className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>
          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            title="Toggle ICRS Coordinate Grid"
            aria-label="Toggle Coordinate Grid"
            className={`flex h-7 w-7 md:h-8 md:w-8 items-center justify-center rounded-full transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-90 cursor-pointer ${
              showGrid
                ? 'bg-[var(--text-main)] text-[var(--bg-root)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <Grid className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>
          <button
            type="button"
            onClick={() => setCooFrame((f) => (f === 'equatorial' ? 'galactic' : 'equatorial'))}
            title="Switch Equatorial / Galactic Frame"
            aria-label="Switch Coordinate Frame"
            className={`flex h-7 md:h-8 items-center justify-center gap-0.5 rounded-full px-1.5 md:px-2 text-[9.5px] md:text-[10px] font-mono-tabular font-semibold transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-90 cursor-pointer ${
              cooFrame === 'galactic'
                ? 'bg-[var(--text-main)] text-[var(--bg-root)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <Compass className="h-3 w-3 md:h-3.5 md:w-3.5" strokeWidth={1.6} />
            <span>{cooFrame === 'equatorial' ? 'EQ' : 'GAL'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCatalogMarkers((v) => !v)}
            title={`Toggle Visible Deep-Sky Object Circles (${visibleTargets.length})`}
            aria-label="Toggle DSO Markers"
            className={`flex h-7 md:h-8 items-center justify-center gap-0.5 md:gap-1 rounded-full px-1.5 md:px-2 text-[9.5px] md:text-[10px] font-mono-tabular font-semibold transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-90 cursor-pointer ${
              showCatalogMarkers
                ? 'bg-[var(--bg-input)] text-[var(--text-main)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <Eye className="h-3 w-3 md:h-3.5 md:w-3.5" strokeWidth={1.6} />
            <span>{visibleTargets.length}</span>
          </button>
          <button
            type="button"
            onClick={onToggleNightRed}
            title="Toggle Dark-Site Night Red Mode"
            aria-label="Toggle Night Red Mode"
            className={`flex h-7 w-7 md:h-8 md:w-auto items-center justify-center gap-1 rounded-full md:px-2.5 text-[10.5px] font-semibold transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-90 cursor-pointer ${
              nightRed
                ? 'bg-[var(--accent)] text-white shadow-sm'
                : 'text-[var(--text-main)] hover:bg-[var(--bg-input)]'
            }`}
          >
            <Moon className="h-3.5 w-3.5" strokeWidth={1.7} />
            <span className="hidden md:inline">Night</span>
          </button>
        </div>

        {/* Survey Switcher Pill (Row 2 on PC, left side on mobile) with shared-element layoutId glide */}
        <div className="glass-pill pointer-events-auto order-1 md:order-2 flex flex-1 md:flex-none min-w-0 items-center justify-between gap-0.5 rounded-full p-1 md:w-full h-9 md:h-auto">
          {SKY_SURVEYS.map((s) => {
            const active = surveyId === s.id;
            const mobileLabel =
              s.id === 'mellinger' ? 'Mel' : s.id === 'halpha' ? 'Hα' : s.shortLabel;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onSurveyChange(s.id)}
                title={s.label}
                className={`relative h-7 md:h-8 flex-1 rounded-full px-2 md:px-3 text-[10px] md:text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--bg-root)] font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                {active && (
                  <motion.div
                    layoutId="survey-active-pill"
                    transition={SPRINGS.pillGlide}
                    className="absolute inset-0 rounded-full bg-[var(--text-main)] shadow-sm"
                  />
                )}
                <span className="relative z-10 md:hidden">{mobileLabel}</span>
                <span className="relative z-10 hidden md:inline">{s.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Floating Date & Time Pill (Global Observation Time) */}
      <div
        className="pointer-events-none absolute z-20 left-[max(12px,env(safe-area-inset-left))] top-[calc(max(12px,env(safe-area-inset-top))+98px)] md:left-[420px] md:top-[max(12px,env(safe-area-inset-top))]"
      >
        <button
          ref={timeBtnRef}
          type="button"
          onClick={handleToggleTimePopover}
          title="Change observation date & time"
          aria-label="Change observation date and time"
          className="glass-pill pointer-events-auto flex h-8 md:h-11 items-center gap-1.5 rounded-full px-3 md:px-3.5 font-mono-tabular text-[10.5px] md:text-[11px] font-semibold text-[var(--text-main)] transition-transform active:scale-95 cursor-pointer"
        >
          {isLiveTime ? (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
          ) : (
            <Clock className="h-3 w-3 shrink-0 text-[var(--accent)]" strokeWidth={1.9} />
          )}
          <span className="whitespace-nowrap">
            {formatTimePillLabel(observationTime, isLiveTime)}
          </span>
        </button>
      </div>

      {/* Portaled Global Date & Time Popover */}
      {timePopoverOpen &&
        createPortal(
          <div
            ref={timePopoverRef}
            className="glass-popover fixed z-[110] w-[264px] rounded-2xl p-3 text-[var(--text-main)]"
            style={{ top: timePopoverPos.top, left: timePopoverPos.left }}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Observation Time
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono-tabular text-[9.5px] font-semibold ${
                  isLiveTime
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-[var(--bg-input)] text-[var(--text-muted)]'
                }`}
              >
                {isLiveTime ? 'LIVE' : 'CUSTOM'}
              </span>
            </div>

            <input
              type="datetime-local"
              aria-label="Observation Date and Time"
              value={formatDateTimeLocalInput(observationTime)}
              onChange={(e) => {
                if (!e.target.value) return;
                const parsed = new Date(e.target.value);
                if (!Number.isNaN(parsed.getTime())) {
                  onObservationTimeChange(parsed);
                }
              }}
              className="mb-2.5 h-9 w-full rounded-xl border-[0.5px] border-[var(--border)] bg-[var(--bg-input)] px-2.5 font-mono-tabular text-[11.5px] text-[var(--text-main)] focus:outline-none"
            />

            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => shiftObservationHours(-1)}
                className="h-8 rounded-lg border-[0.5px] border-[var(--border)] bg-[var(--bg-input)] font-mono-tabular text-[10.5px] font-semibold text-[var(--text-main)] hover:brightness-95 cursor-pointer"
              >
                -1h
              </button>
              <button
                type="button"
                onClick={() => shiftObservationHours(1)}
                className="h-8 rounded-lg border-[0.5px] border-[var(--border)] bg-[var(--bg-input)] font-mono-tabular text-[10.5px] font-semibold text-[var(--text-main)] hover:brightness-95 cursor-pointer"
              >
                +1h
              </button>
              <button
                type="button"
                onClick={setTonight21}
                className="h-8 rounded-lg border-[0.5px] border-[var(--border)] bg-[var(--bg-input)] font-mono-tabular text-[10.5px] font-semibold text-[var(--text-main)] hover:brightness-95 cursor-pointer"
              >
                21:00
              </button>
              <button
                type="button"
                onClick={onResetToLiveTime}
                className="h-8 rounded-lg bg-[var(--accent)] font-mono-tabular text-[10.5px] font-semibold text-white hover:brightness-105 cursor-pointer"
              >
                Now
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Live Gyroscope Status Banner (only when active or error) */}
      {(gyro.active || gyro.permissionError) && (
        <div
          className="pointer-events-none absolute left-3 z-20 flex flex-col items-start gap-1.5 md:left-auto md:right-[72px]"
          style={{
            top: 'calc(max(12px, env(safe-area-inset-top)) + 136px)',
          }}
        >
          {gyro.permissionError ? (
            <div className="glass-pill pointer-events-auto max-w-[260px] rounded-2xl px-3 py-2 text-[11px] font-medium text-[var(--accent)]">
              {gyro.permissionError}
            </div>
          ) : (
            <div className="glass-pill pointer-events-auto flex flex-wrap items-center gap-2 rounded-full px-3 py-1.5">
              <button
                type="button"
                onClick={gyro.frozen ? onToggleFreeze : undefined}
                title={gyro.frozen ? 'Tap to resume live gyro tracking' : undefined}
                className={`flex items-center gap-1.5 ${gyro.frozen ? 'cursor-pointer' : 'cursor-default'}`}
              >
                <span className="relative flex h-2 w-2">
                  <span
                    className={`absolute inline-flex h-full w-full rounded-full bg-[var(--accent)] ${
                      gyro.frozen ? '' : 'animate-ping opacity-75'
                    }`}
                  />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--accent)]" />
                </span>
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-main)]">
                  {gyro.frozen ? 'Paused · Tap' : gyro.hasSignal ? 'Live Gyro' : 'Waiting Sensor'}
                </span>
              </button>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold uppercase ${
                  gyro.source === 'relative'
                    ? 'bg-[var(--bg-input)] text-[var(--accent)]'
                    : 'bg-[var(--bg-input)] text-[var(--text-muted)]'
                }`}
                title={`Sensor source: ${gyro.source}`}
              >
                {gyroSourceLabel(gyro.source)}
              </span>
              <span className="font-mono-tabular text-[10.5px] text-[var(--text-muted)]">
                Alt {gyro.altitudeDeg.toFixed(0)}° Az {gyro.azimuthDeg.toFixed(0)}°
              </span>
              {(hasCalibrationOffset || gyro.source === 'relative') && (
                <button
                  type="button"
                  onClick={onResetCalibration}
                  className="text-[10px] font-medium text-[var(--accent)] underline-offset-2 hover:underline cursor-pointer"
                >
                  {hasCalibrationOffset ? 'Reset Cal' : 'Re-anchor'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Right-Edge Floating Map Controls (44x44px touch targets) */}
      <div
        className="absolute z-20 flex flex-col gap-2 right-[max(12px,env(safe-area-inset-right))] md:right-[max(16px,env(safe-area-inset-right))] top-[calc(max(12px,env(safe-area-inset-top))+96px)] md:top-[calc(max(12px,env(safe-area-inset-top))+104px)]"
      >
        <div className="glass-pill flex flex-col overflow-hidden rounded-full">
          <button
            type="button"
            onClick={() => handleZoom(0.65)}
            title="Zoom In"
            aria-label="Zoom In"
            className="flex h-11 w-11 items-center justify-center text-[var(--text-main)] transition-colors hover:bg-[var(--bg-input)] cursor-pointer"
          >
            <Plus className="h-4 w-4" strokeWidth={1.7} />
          </button>
          <div className="mx-2 h-[0.5px] bg-[var(--border)]" />
          <button
            type="button"
            onClick={() => handleZoom(1.5)}
            title="Zoom Out"
            aria-label="Zoom Out"
            className="flex h-11 w-11 items-center justify-center text-[var(--text-main)] transition-colors hover:bg-[var(--bg-input)] cursor-pointer"
          >
            <Minus className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </div>

        <button
          type="button"
          onClick={handleCenterOnTarget}
          title="Center View on Target"
          aria-label="Center View on Target"
          className="glass-pill flex h-11 w-11 items-center justify-center rounded-full text-[var(--text-main)] transition-colors hover:bg-[var(--bg-input)] cursor-pointer"
        >
          <Crosshair className="h-4 w-4" strokeWidth={1.7} />
        </button>

        {/* Live Gyroscope Point-to-Sky Toggle */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.91 }}
          transition={SPRINGS.tactile}
          onClick={onToggleGyro}
          title={gyro.active ? 'Stop Live Gyroscope' : 'Point-to-Sky Live Gyroscope'}
          aria-label="Toggle Live Gyroscope Point-to-Sky"
          className={`flex h-11 w-11 items-center justify-center rounded-full cursor-pointer ${
            gyro.active
              ? 'bg-[var(--accent)] text-white shadow-lg'
              : 'glass-pill text-[var(--text-main)] hover:bg-[var(--bg-input)]'
          }`}
        >
          <Smartphone className="h-4 w-4" strokeWidth={1.7} />
        </motion.button>

        {gyro.active && (
          <>
            <button
              type="button"
              onClick={onToggleFreeze}
              title={gyro.frozen ? 'Resume Live Tracking' : 'Lock / Freeze Coordinates'}
              aria-label={gyro.frozen ? 'Unlock Gyroscope' : 'Lock Gyroscope'}
              className={`glass-pill flex h-11 w-11 items-center justify-center rounded-full transition-colors cursor-pointer ${
                gyro.frozen ? 'text-[var(--accent)]' : 'text-[var(--text-main)]'
              }`}
            >
              {gyro.frozen ? (
                <Lock className="h-4 w-4" strokeWidth={1.7} />
              ) : (
                <Unlock className="h-4 w-4" strokeWidth={1.7} />
              )}
            </button>

            <button
              type="button"
              onClick={onSyncCompass}
              title={`1-Tap Compass Sync to ${target.name}`}
              aria-label="Sync Compass to Current Target"
              className="glass-pill flex h-11 w-11 items-center justify-center rounded-full text-[var(--text-main)] transition-colors hover:text-[var(--accent)] cursor-pointer"
            >
              <Target className="h-4 w-4" strokeWidth={1.7} />
            </button>

            <button
              type="button"
              onClick={onToggleSyncPa}
              title="Sync Camera Roll to PA°"
              aria-label="Toggle Roll to PA Sync"
              className={`glass-pill flex h-11 w-11 items-center justify-center rounded-full text-[10px] font-mono-tabular font-bold transition-colors cursor-pointer ${
                gyro.syncPa ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              PA
            </button>
          </>
        )}

      </div>

      {/* Live Telemetry Coordinate Island + Bigger Frame Here Button */}
      <div
        className="pointer-events-none absolute z-30 flex items-center justify-between gap-1.5 md:gap-2 left-[max(10px,env(safe-area-inset-left))] right-[max(10px,env(safe-area-inset-right))] bottom-[calc(max(12px,env(safe-area-inset-bottom))+118px)] md:left-auto md:right-[max(16px,env(safe-area-inset-right))] md:bottom-4"
      >
        <button
          type="button"
          onClick={handleCopyCoords}
          title="Tap to copy RA/Dec & Alt/Az coordinates"
          aria-label="Copy coordinates"
          className="glass-pill pointer-events-auto flex flex-1 md:flex-none min-w-0 items-center justify-center gap-1.5 md:gap-2 whitespace-nowrap rounded-full px-2.5 md:px-3.5 h-10 md:h-12 font-mono-tabular text-[9.5px] sm:text-[10.5px] md:text-[11px] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:brightness-[0.98] active:scale-[0.96] cursor-pointer"
        >
          {copiedCoords ? (
            <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent)]">
              <Check className="h-3 w-3 shrink-0" strokeWidth={2.2} />
              <span>Copied</span>
            </span>
          ) : (
            <>
              <span className="truncate font-semibold text-[var(--text-main)]">
                {formatRa(viewCenter[0])} {formatDec(viewCenter[1])}
              </span>
              <span className="hidden sm:inline text-[var(--border-strong)]">·</span>
              <span className="hidden sm:inline text-[var(--text-muted)]">
                {viewHoriz.altitudeDeg.toFixed(0)}° {viewHoriz.azimuthDeg.toFixed(0)}°
                {azimuthToCardinal(viewHoriz.azimuthDeg)}
              </span>
              <span className="shrink-0 text-[var(--border-strong)]">·</span>
              <span className="shrink-0 text-[var(--text-muted)]">
                {viewFovDeg >= 1 ? `${viewFovDeg.toFixed(1)}°` : `${(viewFovDeg * 60).toFixed(0)}'`}
              </span>
            </>
          )}
        </button>

        <motion.button
          type="button"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.93 }}
          transition={SPRINGS.tactile}
          onClick={() => onUpdateFramingCenter(viewCenter[0], viewCenter[1])}
          className="pointer-events-auto flex h-10 md:h-12 shrink-0 items-center gap-1.5 md:gap-2 whitespace-nowrap rounded-full bg-[var(--accent)] px-3.5 md:px-6 text-[11.5px] md:text-[13px] font-semibold text-white shadow-lg hover:brightness-105 cursor-pointer"
        >
          <Focus className="h-3.5 w-3.5 md:h-4 md:w-4" strokeWidth={1.9} />
          <span>Frame Here</span>
        </motion.button>
      </div>
    </div>
  );
});
