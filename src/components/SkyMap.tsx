import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import A, { type AladinInstance, type GraphicOverlay } from 'aladin-lite';
import { SPRINGS } from '../motion/tokens';
import {
  Check,
  Clock,
  Compass,
  Crosshair,
  Download,
  Eye,
  Flame,
  Grid,
  Loader2,
  Lock,
  Mail,
  Minus,
  Moon,
  Plus,
  Smartphone,
  Target,
  Unlock,
  X,
} from 'lucide-react';
import { SKY_SURVEYS } from '../constants/surveys';
import { computeMosaicPolygons, formatDec, formatRa } from '../utils/astroMath';
import { getHorizCoords } from '../utils/ephemeris';
import { initSkyTracker, type SkyTrackerController } from '../utils/skyTracker';
import { Slider } from './ui/slider';
import type { ComputedAstroStats, ObserverLocation, SetupConfig, SkyTarget } from '../types/astro';
import type { GyroState } from '../hooks/useGyroTargeting';

export interface SkyMapHandle {
  gotoRaDec: (raDeg: number, decDeg: number) => void;
  frameHere: () => void;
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
  observationSpeed: number;
  isLiveTime: boolean;
  onObservationTimeChange: (next: Date) => void;
  onObservationSpeedChange: (speed: number) => void;
  onResetToLiveTime: () => void;
  skyTrackingEnabled: boolean;
  gyro: GyroState;
  onToggleGyro: () => void;
  onToggleFreeze: () => void;
  onPauseGyro: () => void;
  onToggleSyncPa: () => void;
  onSyncCompass: () => void;
  onResetCalibration: () => void;
  layersOpen: boolean;
  onLayersOpenChange: (open: boolean) => void;
  timeOpen: boolean;
  onTimeOpenChange: (open: boolean) => void;
  hideMapControls?: boolean;
  hideMobileTimePill?: boolean;
  onViewInfoChange?: (info: { raDeg: number; decDeg: number; fovDeg: number }) => void;
  showUpdateCheck?: boolean;
  checkingUpdate?: boolean;
  updateCheckMessage?: string | null;
  onCheckForUpdates?: () => void;
  onOpenContact?: () => void;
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
    visibleTargets,
    observationTime,
    observationSpeed,
    isLiveTime,
    onObservationTimeChange,
    onObservationSpeedChange,
    onResetToLiveTime,
    skyTrackingEnabled,
    gyro,
    onToggleGyro,
    onToggleFreeze,
    onPauseGyro,
    onToggleSyncPa,
    onSyncCompass,
    onResetCalibration,
    layersOpen,
    onLayersOpenChange,
    timeOpen,
    onTimeOpenChange,
    hideMapControls = false,
    hideMobileTimePill = false,
    onViewInfoChange,
    showUpdateCheck = false,
    checkingUpdate = false,
    updateCheckMessage = null,
    onCheckForUpdates,
    onOpenContact,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const aladinRef = useRef<AladinInstance | null>(null);
  const skyTrackerRef = useRef<SkyTrackerController | null>(null);
  const fovOverlay1Ref = useRef<GraphicOverlay | null>(null);
  const fovOverlay2Ref = useRef<GraphicOverlay | null>(null);
  const targetOverlayRef = useRef<GraphicOverlay | null>(null);
  const zoomAnimRef = useRef<number | null>(null);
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
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useImperativeHandle(ref, () => ({
    gotoRaDec(raDeg: number, decDeg: number) {
      if (!aladinRef.current) return;
      try {
        aladinRef.current.gotoRaDec(raDeg, decDeg);
      } catch {
        // ignore transient call
      }
    },
    frameHere() {
      onUpdateFramingCenter(viewCenter[0], viewCenter[1]);
    },
  }));

  useEffect(() => {
    onViewInfoChange?.({
      raDeg: viewCenter[0],
      decDeg: viewCenter[1],
      fovDeg: viewFovDeg,
    });
  }, [onViewInfoChange, viewCenter, viewFovDeg]);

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
        skyTrackerRef.current = initSkyTracker(aladin);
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
      skyTrackerRef.current?.destroy();
      skyTrackerRef.current = null;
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

  useEffect(() => {
    if (!isReady) return;
    skyTrackerRef.current?.setContext({
      location,
      observationTime,
      speed: isLiveTime ? 1 : observationSpeed,
    });
  }, [isReady, location, observationTime, isLiveTime, observationSpeed]);

  useEffect(() => {
    if (!isReady) return;
    skyTrackerRef.current?.setTrackingEnabled(skyTrackingEnabled);
  }, [isReady, skyTrackingEnabled]);

  useEffect(() => {
    if (!isReady) return;
    skyTrackerRef.current?.setGyroActive(gyro.active);
  }, [isReady, gyro.active]);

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
      skyTrackerRef.current?.captureCurrentView();
      const idealFov = Math.min(
        175,
        Math.max(0.25, Math.max(stats1.mosaicFovWDeg * 1.8, (target.sizeArcminW / 60) * 2.4))
      );
      aladinRef.current.setFov(idealFov);
    }
  }, [isReady, gyro.active, target.id, target.sizeArcminW, framingRaDeg, framingDecDeg, stats1.mosaicFovWDeg]);

  useEffect(() => {
    if (!isReady || !skyTrackingEnabled || gyro.active) return;
    skyTrackerRef.current?.captureCurrentView();
  }, [isReady, target.id, skyTrackingEnabled, gyro.active]);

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

  // Close Time or Layers sheet on Escape
  useEffect(() => {
    if (!timeOpen && !layersOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (timeOpen) onTimeOpenChange(false);
        if (layersOpen) onLayersOpenChange(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [timeOpen, layersOpen, onTimeOpenChange, onLayersOpenChange]);

  // Noon-to-noon observing night anchor:
  // If current hour < 12, start at yesterday's 12:00 so the whole night stays centered.
  const noonAnchor = useMemo(() => {
    const d = new Date(observationTime);
    if (d.getHours() < 12) {
      d.setDate(d.getDate() - 1);
    }
    d.setHours(12, 0, 0, 0);
    return d;
  }, [observationTime]);

  const noonSliderMinutes = useMemo(() => {
    const diff = Math.round((observationTime.getTime() - noonAnchor.getTime()) / 60_000);
    return Math.max(0, Math.min(1440, Math.round(diff / 5) * 5));
  }, [observationTime, noonAnchor]);

  const setTonight21 = () => {
    const next = new Date(noonAnchor);
    next.setHours(21, 0, 0, 0);
    onObservationTimeChange(next);
  };

  const handleFrameHere = () => {
    const liveCenter = aladinRef.current?.getRaDec?.();
    const ra = Array.isArray(liveCenter) ? liveCenter[0] : viewCenter[0];
    const dec = Array.isArray(liveCenter) ? liveCenter[1] : viewCenter[1];
    setViewCenter([ra, dec]);
    onUpdateFramingCenter(ra, dec);
    skyTrackerRef.current?.captureCurrentView();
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

      {/* Desktop Floating Survey + Layer Pill Stack (moved into Layers sheet on mobile) */}
      <div
        className="pointer-events-none absolute z-20 hidden md:flex md:left-auto md:top-[max(12px,env(safe-area-inset-top))] md:right-[max(16px,env(safe-area-inset-right))] md:w-[328px] md:flex-col md:items-stretch md:gap-2"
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

      {/* Portaled Layers Bottom Sheet */}
      {createPortal(
        <AnimatePresence>
          {layersOpen && (
            <div className="fixed inset-0 z-[110] flex items-end justify-center md:items-center md:p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22 }}
                onClick={() => onLayersOpenChange(false)}
                aria-hidden="true"
                className="fixed inset-0 bg-black/28 backdrop-blur-[10px]"
                style={{ WebkitBackdropFilter: 'blur(10px)', willChange: 'opacity' }}
              />
              <motion.section
                role="dialog"
                aria-modal="true"
                aria-label="Map Layers"
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.85 }}
                drag="y"
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0.04, bottom: 0.35 }}
                dragMomentum={false}
                onDragEnd={(_e, info) => {
                  if (info.offset.y > 80 || info.velocity.y > 380) {
                    onLayersOpenChange(false);
                  }
                }}
                className="glass-solid relative z-10 flex w-full max-w-md flex-col gap-4 rounded-t-[24px] p-4 text-[14px] text-[var(--text-main)] md:rounded-[24px] max-h-[82dvh] overflow-y-auto overscroll-contain"
                style={{
                  paddingBottom: 'max(20px, env(safe-area-inset-bottom))',
                  willChange: 'transform',
                }}
              >
              <div className="mx-auto h-1 w-10 rounded-full bg-[var(--text-muted)]/35 md:hidden" />

              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-semibold text-[var(--text-main)]">Layers</h2>
                <button
                  type="button"
                  onClick={() => onLayersOpenChange(false)}
                  aria-label="Close Layers"
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)] hover:bg-[var(--border)] cursor-pointer"
                >
                  <X className="h-5 w-5" strokeWidth={1.8} />
                </button>
              </div>

              {/* Sky Survey */}
              <div className="space-y-2">
                <div className="text-[13px] font-semibold text-[var(--text-muted)]">
                  Sky Survey
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {SKY_SURVEYS.map((s) => {
                    const active = surveyId === s.id;
                    const label =
                      s.id === 'mellinger' ? 'Mel' : s.id === 'halpha' ? 'Hα' : 'DSS2';
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => onSurveyChange(s.id)}
                        aria-pressed={active}
                        className={`flex min-h-[48px] flex-col items-center justify-center rounded-2xl border px-2 py-2 text-[14px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm'
                            : 'border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)] hover:bg-[var(--border)]'
                        }`}
                      >
                        <span>{label}</span>
                        <span
                          className={`text-[11px] font-normal ${
                            active ? 'text-white/90' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {s.id === 'dss2' ? 'Color' : s.id === 'mellinger' ? 'Wide' : 'Nebula'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Map Overlays */}
              <div className="space-y-2">
                <div className="text-[13px] font-semibold text-[var(--text-muted)]">
                  Overlays
                </div>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setShowGrid((v) => !v)}
                    aria-pressed={showGrid}
                    className={`flex min-h-[48px] w-full items-center justify-between rounded-2xl border px-3.5 text-[14px] font-medium transition-colors cursor-pointer ${
                      showGrid
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-main)]'
                        : 'border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Grid className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
                      <span>Coordinate Grid</span>
                    </span>
                    <span className="text-[13px] font-semibold text-[var(--text-muted)]">
                      {showGrid ? 'On' : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setHalphaBoost((v) => !v)}
                    aria-pressed={halphaBoost}
                    className={`flex min-h-[48px] w-full items-center justify-between rounded-2xl border px-3.5 text-[14px] font-medium transition-colors cursor-pointer ${
                      halphaBoost
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-main)]'
                        : 'border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Flame className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
                      <span>Hα Nebula Overlay</span>
                    </span>
                    <span className="text-[13px] font-semibold text-[var(--text-muted)]">
                      {halphaBoost ? 'On' : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowCatalogMarkers((v) => !v)}
                    aria-pressed={showCatalogMarkers}
                    className={`flex min-h-[48px] w-full items-center justify-between rounded-2xl border px-3.5 text-[14px] font-medium transition-colors cursor-pointer ${
                      showCatalogMarkers
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-main)]'
                        : 'border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Eye className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
                      <span>Deep-Sky Markers ({visibleTargets.length})</span>
                    </span>
                    <span className="text-[13px] font-semibold text-[var(--text-muted)]">
                      {showCatalogMarkers ? 'On' : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setCooFrame((f) => (f === 'equatorial' ? 'galactic' : 'equatorial'))
                    }
                    className="flex min-h-[48px] w-full items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg-input)] px-3.5 text-[14px] font-medium text-[var(--text-main)] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Compass className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
                      <span>Coordinate System</span>
                    </span>
                    <span className="text-[13px] font-semibold text-[var(--text-muted)]">
                      {cooFrame === 'equatorial' ? 'Equatorial' : 'Galactic'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Display & Aiming */}
              <div className="space-y-2">
                <div className="text-[13px] font-semibold text-[var(--text-muted)]">
                  Display &amp; Aiming
                </div>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={onToggleNightRed}
                    aria-pressed={nightRed}
                    className={`flex min-h-[48px] w-full items-center justify-between rounded-2xl border px-3.5 text-[14px] font-medium transition-colors cursor-pointer ${
                      nightRed
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Moon className="h-4 w-4" strokeWidth={1.8} />
                      <span>Night Mode (Red)</span>
                    </span>
                    <span
                      className={`text-[13px] font-semibold ${
                        nightRed ? 'text-white' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {nightRed ? 'On' : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleGyro}
                    aria-pressed={gyro.active}
                    className={`flex min-h-[48px] w-full items-center justify-between rounded-2xl border px-3.5 text-[14px] font-medium transition-colors cursor-pointer ${
                      gyro.active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-main)]'
                        : 'border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Smartphone className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
                      <span>Point-to-Sky Gyroscope</span>
                    </span>
                    <span className="text-[13px] font-semibold text-[var(--text-muted)]">
                      {gyro.active ? 'On' : 'Off'}
                    </span>
                  </button>

                  {gyro.active && (
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={onToggleFreeze}
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-input)] px-2 text-[13px] font-medium text-[var(--text-main)] cursor-pointer"
                      >
                        {gyro.frozen ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                        <span>{gyro.frozen ? 'Resume' : 'Lock'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={onSyncCompass}
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-input)] px-2 text-[13px] font-medium text-[var(--text-main)] cursor-pointer"
                      >
                        <Target className="h-4 w-4" />
                        <span>Sync</span>
                      </button>
                      <button
                        type="button"
                        onClick={onToggleSyncPa}
                        className={`flex min-h-[44px] items-center justify-center rounded-xl border px-2 text-[13px] font-medium cursor-pointer ${
                          gyro.syncPa
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)]'
                        }`}
                      >
                        Roll Sync
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {showUpdateCheck && onCheckForUpdates && (
                <div className="space-y-2 border-t border-[var(--border)] pt-3">
                  <div className="text-[13px] font-semibold text-[var(--text-muted)]">
                    App Updates
                  </div>
                  <button
                    type="button"
                    onClick={onCheckForUpdates}
                    disabled={checkingUpdate}
                    className="flex min-h-[48px] w-full items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg-input)] px-3.5 text-[14px] font-medium text-[var(--text-main)] transition-colors hover:bg-[var(--border)] disabled:opacity-60 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      {checkingUpdate ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" strokeWidth={1.8} />
                      ) : (
                        <Download className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
                      )}
                      <span>{checkingUpdate ? 'Checking…' : 'Check for updates'}</span>
                    </span>
                    {updateCheckMessage && (
                      <span className="text-[12px] font-semibold text-[var(--text-muted)]">
                        {updateCheckMessage}
                      </span>
                    )}
                  </button>
                </div>
              )}
              </motion.section>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Portaled Time Panel (mobile: bottom sheet, desktop: anchored above Time button) */}
      {createPortal(
        <AnimatePresence>
          {timeOpen && (
            <div
              className={
                isDesktop
                  ? 'fixed inset-0 z-[110] pointer-events-none'
                  : 'fixed inset-0 z-[110] flex items-end justify-center'
              }
            >
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22 }}
                onClick={() => onTimeOpenChange(false)}
                aria-hidden="true"
                className={
                  isDesktop
                    ? 'fixed inset-0 pointer-events-auto bg-transparent'
                    : 'fixed inset-0 bg-black/28 backdrop-blur-[10px]'
                }
                style={
                  isDesktop
                    ? undefined
                    : { WebkitBackdropFilter: 'blur(10px)', willChange: 'opacity' }
                }
              />
              <motion.section
                role="dialog"
                aria-modal="true"
                aria-label="Observation Time"
                initial={
                  isDesktop
                    ? { opacity: 0, scale: 0.94, y: 12 }
                    : { y: '100%' }
                }
                animate={isDesktop ? { opacity: 1, scale: 1, y: 0 } : { y: 0 }}
                exit={
                  isDesktop
                    ? { opacity: 0, scale: 0.94, y: 12 }
                    : { y: '100%' }
                }
                transition={
                  isDesktop
                    ? { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
                    : { type: 'spring', stiffness: 380, damping: 32, mass: 0.85 }
                }
                drag={!isDesktop ? 'y' : false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0.04, bottom: 0.35 }}
                dragMomentum={false}
                onDragEnd={(_e, info) => {
                  if (!isDesktop && (info.offset.y > 80 || info.velocity.y > 380)) {
                    onTimeOpenChange(false);
                  }
                }}
                className={
                  isDesktop
                    ? 'glass-solid pointer-events-auto fixed z-10 flex w-[328px] flex-col gap-3.5 rounded-[24px] p-4 text-[14px] text-[var(--text-main)]'
                    : 'glass-solid relative z-10 flex w-full max-w-md flex-col gap-3.5 rounded-t-[24px] p-4 text-[14px] text-[var(--text-main)]'
                }
                style={
                  isDesktop
                    ? {
                        right: 'max(16px, env(safe-area-inset-right))',
                        bottom: '116px',
                        transformOrigin: 'bottom right',
                        willChange: 'transform, opacity',
                      }
                    : {
                        paddingBottom: 'max(20px, env(safe-area-inset-bottom))',
                        willChange: 'transform',
                      }
                }
              >
              <div className="mx-auto h-1 w-10 rounded-full bg-[var(--text-muted)]/35 md:hidden" />

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-[16px] font-semibold text-[var(--text-main)]">
                    Observation Time
                  </h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold ${
                      isLiveTime
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'bg-[var(--bg-input)] text-[var(--text-muted)]'
                    }`}
                  >
                    {isLiveTime ? 'LIVE' : 'CUSTOM'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onTimeOpenChange(false)}
                  aria-label="Close Time Panel"
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)] hover:bg-[var(--border)] cursor-pointer"
                >
                  <X className="h-5 w-5" strokeWidth={1.8} />
                </button>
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
                className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-input)] px-3 font-mono-tabular text-[14px] text-[var(--text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
              />

              {/* Single Noon-to-Noon Slider */}
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-input)] px-3.5 py-3">
                <div className="mb-2.5 flex items-center justify-between text-[14px]">
                  <span className="font-medium text-[var(--text-muted)]">Noon to noon</span>
                  <span className="font-mono-tabular font-semibold text-[var(--text-main)]">
                    {observationTime.toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })}
                  </span>
                </div>
                <Slider
                  aria-label="Noon to noon observation time"
                  min={0}
                  max={1440}
                  step={5}
                  value={[noonSliderMinutes]}
                  onValueChange={(value) => {
                    const next = new Date(noonAnchor.getTime() + (value[0] ?? 0) * 60_000);
                    onObservationTimeChange(next);
                  }}
                />
                <div className="mt-2 flex justify-between font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  <span>12:00</span>
                  <span>18:00</span>
                  <span>00:00</span>
                  <span>06:00</span>
                  <span>12:00</span>
                </div>
              </div>

              {/* Playback Speed */}
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-input)] px-3.5 py-3">
                <div className="mb-2.5 flex items-center justify-between text-[14px]">
                  <span className="font-medium text-[var(--text-muted)]">Playback speed</span>
                  <span className="font-mono-tabular font-semibold text-[var(--text-main)]">
                    {observationSpeed === 0 ? 'Paused' : `${observationSpeed}×`}
                  </span>
                </div>
                <Slider
                  aria-label="Observation playback speed"
                  min={0}
                  max={3}
                  step={1}
                  value={[
                    observationSpeed === 0
                      ? 0
                      : observationSpeed === 1
                        ? 1
                        : observationSpeed === 60
                          ? 2
                          : 3,
                  ]}
                  onValueChange={(value) => {
                    const speeds = [0, 1, 60, 600];
                    onObservationSpeedChange(speeds[value[0] ?? 0]);
                  }}
                />
                <div className="mt-2 flex justify-between font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  <span>Pause</span>
                  <span>1×</span>
                  <span>60×</span>
                  <span>600×</span>
                </div>
              </div>

              {/* Tonight & Now */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={setTonight21}
                  className="h-11 rounded-xl border border-[var(--border)] bg-[var(--bg-input)] text-[14px] font-semibold text-[var(--text-main)] hover:bg-[var(--border)] cursor-pointer"
                >
                  Tonight
                </button>
                <button
                  type="button"
                  onClick={onResetToLiveTime}
                  className="h-11 rounded-xl bg-[var(--accent)] text-[14px] font-semibold text-white hover:brightness-105 cursor-pointer"
                >
                  Now
                </button>
              </div>
              </motion.section>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Desktop Live Gyroscope Status Banner (mobile shows status/errors directly on Gyro button) */}
      {(gyro.active || gyro.permissionError) && (
        <div
          className="pointer-events-none fixed right-[72px] z-20 hidden md:flex flex-col items-end gap-1.5 top-[calc(max(12px,env(safe-area-inset-top))+136px)]"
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

      {/* Right-Edge Floating Map Controls (hidden while target search panel is open) */}
      {!hideMapControls && (
      <div
        className="absolute z-20 flex flex-col gap-2 right-[max(12px,env(safe-area-inset-right))] md:right-[max(16px,env(safe-area-inset-right))] top-[calc(max(12px,env(safe-area-inset-top))+52px)] md:top-[calc(max(12px,env(safe-area-inset-top))+104px)]"
      >
        <div className="glass-pill flex flex-col overflow-hidden rounded-full">
          <button
            type="button"
            onClick={() => handleZoom(0.65)}
            title="Zoom In"
            aria-label="Zoom In"
            className="flex h-11 w-11 items-center justify-center text-[var(--text-main)] transition-colors hover:bg-[var(--bg-input)] cursor-pointer"
          >
            <Plus className="h-5 w-5" strokeWidth={1.8} />
          </button>
          <div className="mx-2 h-[1px] bg-[var(--border)]" />
          <button
            type="button"
            onClick={() => handleZoom(1.5)}
            title="Zoom Out"
            aria-label="Zoom Out"
            className="flex h-11 w-11 items-center justify-center text-[var(--text-main)] transition-colors hover:bg-[var(--bg-input)] cursor-pointer"
          >
            <Minus className="h-5 w-5" strokeWidth={1.8} />
          </button>
        </div>

        <button
          type="button"
          onClick={handleFrameHere}
          title="Frame Here"
          aria-label="Frame Here"
          className="glass-pill flex h-11 w-11 items-center justify-center rounded-full text-[var(--text-main)] transition-colors hover:bg-[var(--bg-input)] cursor-pointer"
        >
          <Crosshair className="h-5 w-5" strokeWidth={1.8} />
        </button>

        {onOpenContact && (
          <button
            type="button"
            onClick={onOpenContact}
            title="Contact, Bug Report & Donate"
            aria-label="Contact, Bug Report & Donate"
            className="glass-pill flex h-11 w-11 items-center justify-center rounded-full text-[var(--text-main)] transition-colors hover:bg-[var(--bg-input)] hover:text-[var(--accent)] cursor-pointer"
          >
            <Mail className="h-5 w-5" strokeWidth={1.8} />
          </button>
        )}

        {/* Live Gyroscope Point-to-Sky Toggle (desktop only; moved to Layers sheet on mobile) */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.91 }}
          transition={SPRINGS.tactile}
          onClick={onToggleGyro}
          title={gyro.active ? 'Stop Live Gyroscope' : 'Point-to-Sky Live Gyroscope'}
          aria-label="Toggle Live Gyroscope Point-to-Sky"
          className={`hidden md:flex h-11 w-11 items-center justify-center rounded-full cursor-pointer ${
            gyro.active
              ? 'bg-[var(--accent)] text-white shadow-lg'
              : 'glass-pill text-[var(--text-main)] hover:bg-[var(--bg-input)]'
          }`}
        >
          <Smartphone className="h-4 w-4" strokeWidth={1.7} />
        </motion.button>

        {gyro.active && (
          <div className="hidden md:flex flex-col gap-2">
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
          </div>
        )}

      </div>
      )}

      {/* Desktop Live Telemetry Coordinate Island + Stacked Time Pill */}
      <div
        className="pointer-events-none absolute z-30 hidden md:flex md:flex-col md:items-end gap-2 md:left-auto md:right-[max(16px,env(safe-area-inset-right))] md:bottom-4"
      >
        <button
          type="button"
          onClick={() => onTimeOpenChange(!timeOpen)}
          title="Change observation date & time"
          aria-label="Change observation date and time"
          className={`pointer-events-auto flex h-10 shrink-0 items-center justify-center gap-2 overflow-hidden rounded-full px-4 font-mono-tabular text-[12px] font-semibold transition-all active:scale-95 cursor-pointer ${
            timeOpen
              ? 'bg-[var(--accent)] text-white shadow-md'
              : 'glass-pill text-[var(--text-main)] hover:brightness-[0.98]'
          }`}
        >
          {isLiveTime ? (
            <span
              className={`h-2 w-2 rounded-full ${
                timeOpen ? 'bg-white' : 'bg-[var(--accent)]'
              }`}
            />
          ) : (
            <Clock
              className={`h-3.5 w-3.5 ${timeOpen ? 'text-white' : 'text-[var(--accent)]'}`}
              strokeWidth={1.9}
            />
          )}
          <span className="whitespace-nowrap">
            {formatTimePillLabel(observationTime, isLiveTime)}
          </span>
        </button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={SPRINGS.tactile}
          onClick={handleCopyCoords}
          title="Tap to copy RA/Dec & Alt/Az coordinates"
          aria-label="Copy coordinates"
          className="glass-pill pointer-events-auto relative flex w-[328px] flex-none items-center justify-center whitespace-nowrap rounded-full px-3 h-11 font-mono-tabular text-[11px] transition-[filter] duration-150 hover:brightness-[0.98] cursor-pointer"
        >
          <span
            className={`flex items-center gap-2 transition-opacity duration-150 ${
              copiedCoords ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <span className="truncate font-semibold text-[var(--text-main)]">
              {formatRa(viewCenter[0])} {formatDec(viewCenter[1])}
            </span>
            <span className="text-[var(--border-strong)]">·</span>
            <span className="text-[var(--text-muted)]">
              {viewHoriz.altitudeDeg.toFixed(0)}° {viewHoriz.azimuthDeg.toFixed(0)}°
              {azimuthToCardinal(viewHoriz.azimuthDeg)}
            </span>
            <span className="shrink-0 text-[var(--border-strong)]">·</span>
            <span className="shrink-0 text-[var(--text-muted)]">
              {viewFovDeg >= 1 ? `${viewFovDeg.toFixed(1)}°` : `${(viewFovDeg * 60).toFixed(0)}'`}
            </span>
          </span>

          <AnimatePresence>
            {copiedCoords && (
              <motion.span
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5 font-semibold text-[var(--accent)]"
              >
                <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                <span>Copied</span>
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>
      </div>

      {/* Mobile Floating Gyro + Time Equal-Width Row (outside Gears sheet, 8px above peek header) */}
      <AnimatePresence>
        {!hideMobileTimePill && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="fixed z-20 grid grid-cols-2 gap-2 md:hidden left-[max(12px,env(safe-area-inset-left))] right-[max(12px,env(safe-area-inset-right))] bottom-[122px]"
          >
            <button
              type="button"
              onClick={() => {
                if (!gyro.active) {
                  onToggleGyro();
                } else {
                  onToggleFreeze();
                }
              }}
              aria-pressed={gyro.active && !gyro.frozen}
              aria-label={
                gyro.active && !gyro.frozen
                  ? 'Pause live gyro'
                  : 'Turn on and sync live gyro'
              }
              className={`flex h-11 w-full items-center justify-center overflow-hidden rounded-full px-3 font-mono-tabular text-[13px] font-semibold transition-colors duration-200 active:scale-[0.97] cursor-pointer ${
                gyro.permissionError
                  ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] shadow-sm'
                  : gyro.active && !gyro.frozen
                    ? 'bg-[var(--accent)] text-white shadow-md'
                    : 'glass-pill text-[var(--text-main)] hover:brightness-[0.97]'
              }`}
            >
              <AnimatePresence mode="wait" initial={false}>
                {gyro.permissionError ? (
                  <motion.span
                    key={`err-${gyro.permissionError}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="flex items-center gap-1.5 truncate"
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]" />
                    <span className="truncate">{gyro.permissionError}</span>
                  </motion.span>
                ) : gyro.active && !gyro.frozen ? (
                  <motion.span
                    key="gyro-live"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="flex items-center gap-2 whitespace-nowrap"
                  >
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
                    </span>
                    <span>Live Gyro</span>
                  </motion.span>
                ) : (
                  <motion.span
                    key="gyro-paused"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="flex items-center gap-2 whitespace-nowrap"
                  >
                    <span className="h-2 w-2 rounded-full bg-[var(--text-muted)]/60" />
                    <span>Gyro · Paused</span>
                  </motion.span>
                )}
              </AnimatePresence>
            </button>

            <button
              type="button"
              onClick={() => onTimeOpenChange(!timeOpen)}
              aria-expanded={timeOpen}
              aria-label="Open observation time"
              className={`flex h-11 w-full items-center justify-center gap-2 rounded-full px-3 font-mono-tabular text-[13px] font-semibold transition-colors duration-200 active:scale-[0.97] cursor-pointer ${
                timeOpen
                  ? 'bg-[var(--accent)] text-white shadow-md'
                  : 'glass-pill text-[var(--text-main)] hover:brightness-[0.97]'
              }`}
            >
              {isLiveTime ? (
                <span
                  className={`h-2 w-2 rounded-full ${
                    timeOpen ? 'bg-white' : 'bg-[var(--accent)]'
                  }`}
                />
              ) : (
                <Clock
                  className={`h-4 w-4 ${timeOpen ? 'text-white' : 'text-[var(--accent)]'}`}
                  strokeWidth={2}
                />
              )}
              <span className="whitespace-nowrap">
                {formatTimePillLabel(observationTime, isLiveTime)}
              </span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
