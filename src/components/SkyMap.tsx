import { useEffect, useMemo, useRef, useState } from 'react';
import A, { type AladinInstance, type GraphicOverlay } from 'aladin-lite';
import { Compass, Crosshair, Eye, Flame, Focus, Grid, Minus, Plus, RotateCcw } from 'lucide-react';
import { SKY_SURVEYS } from '../constants/surveys';
import { computeMosaicPolygons, formatDec, formatRa } from '../utils/astroMath';
import { getHorizCoords } from '../utils/ephemeris';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Slider } from './ui/slider';
import type { ComputedAstroStats, ObserverLocation, SetupConfig, SkyTarget } from '../types/astro';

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
  onUpdateFramingCenter: (raDeg: number, decDeg: number) => void;
  onResetFramingToTarget: () => void;
  onPaChange: (paDeg: number) => void;
  visibleTargets: SkyTarget[];
}

function azimuthToCardinal(az: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round((((az % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

export function SkyMap({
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
  onUpdateFramingCenter,
  onResetFramingToTarget,
  onPaChange,
  visibleTargets,
}: SkyMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const aladinRef = useRef<AladinInstance | null>(null);
  const fovOverlay1Ref = useRef<GraphicOverlay | null>(null);
  const fovOverlay2Ref = useRef<GraphicOverlay | null>(null);
  const targetOverlayRef = useRef<GraphicOverlay | null>(null);
  const zoomAnimRef = useRef<number | null>(null);

  const [isReady, setIsReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cooFrame, setCooFrame] = useState<'equatorial' | 'galactic'>('equatorial');
  const [showGrid, setShowGrid] = useState(false);
  const [showCatalogMarkers, setShowCatalogMarkers] = useState(true);
  const [halphaBoost, setHalphaBoost] = useState(false);
  const [viewCenter, setViewCenter] = useState<[number, number]>([framingRaDeg, framingDecDeg]);
  const [viewFovDeg, setViewFovDeg] = useState<number>(Math.max(stats1.mosaicFovWDeg * 1.8, 3));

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
          reticleColor: nightRed ? '#ef4444' : '#38bdf8',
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
          color: nightRed ? '#ff4444' : '#38bdf8',
          lineWidth: 2,
          name: 'Setup #1 FOV',
        });
        const overlay2 = A.graphicOverlay({
          color: nightRed ? '#f97316' : '#f59e0b',
          lineWidth: 2,
          name: 'Setup #2 FOV',
        });
        const targetOverlay = A.graphicOverlay({
          color: nightRed ? '#dc2626' : '#94a3b8',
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

  // Sync optional H-Alpha nebulosity overlay layer (kept subtle at 25% opacity)
  useEffect(() => {
    if (!isReady || !aladinRef.current) return;
    const aladin = aladinRef.current;
    const OVERLAY_NAME = 'nebulosity';

    try {
      if (halphaBoost && surveyId !== 'halpha' && aladin.setOverlayImageLayer) {
        const layer = aladin.setOverlayImageLayer('P/Finkbeiner', OVERLAY_NAME);
        if (layer?.setOpacity) {
          layer.setOpacity(0.25);
        } else if (layer?.setAlpha) {
          layer.setAlpha(0.25);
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
    if (!isReady || !aladinRef.current) return;
    if (prevTargetIdRef.current !== target.id) {
      prevTargetIdRef.current = target.id;
      aladinRef.current.gotoRaDec(framingRaDeg, framingDecDeg);
      const idealFov = Math.min(
        175,
        Math.max(0.25, Math.max(stats1.mosaicFovWDeg * 1.8, (target.sizeArcminW / 60) * 2.4))
      );
      aladinRef.current.setFov(idealFov);
    }
  }, [isReady, target.id, target.sizeArcminW, framingRaDeg, framingDecDeg, stats1.mosaicFovWDeg]);

  // Auto-expand map FOV when switching to a wider lens/phone/mosaic
  useEffect(() => {
    if (!isReady || !aladinRef.current) return;
    try {
      const [curFov] = aladinRef.current.getFov();
      if (Number.isFinite(curFov) && stats1.mosaicFovWDeg > curFov * 0.85) {
        aladinRef.current.setFov(Math.min(175, stats1.mosaicFovWDeg * 1.55));
      }
    } catch {
      // ignore transient read
    }
  }, [isReady, stats1.mosaicFovWDeg]);

  // Draw FOV Overlays
  useEffect(() => {
    if (!isReady || !fovOverlay1Ref.current || !fovOverlay2Ref.current) return;

    const ov1 = fovOverlay1Ref.current;
    ov1.removeAll();
    const color1 = nightRed ? '#ff3b3b' : '#38bdf8';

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
      const color2 = nightRed ? '#f97316' : '#f59e0b';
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
        ov2.add(A.polyline(poly, { color: color2, lineWidth: 2, lineDash: [6, 4] }));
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

  // Draw ONLY visible Deep-Sky Target Markers from current location
  useEffect(() => {
    if (!isReady || !targetOverlayRef.current) return;
    const ov = targetOverlayRef.current;
    ov.removeAll();
    if (!showCatalogMarkers) {
      ov.hide();
      return;
    }
    ov.show();
    const markerColor = nightRed ? 'rgba(239, 68, 68, 0.5)' : 'rgba(148, 163, 184, 0.45)';
    for (const t of visibleTargets) {
      const radiusDeg = Math.max(0.05, Math.min(2.5, t.sizeArcminW / 120));
      ov.add(
        A.circle(t.raDeg, t.decDeg, radiusDeg, {
          color: t.id === target.id ? (nightRed ? '#ff5555' : '#34d399') : markerColor,
          lineWidth: t.id === target.id ? 2 : 1,
        })
      );
    }
  }, [isReady, showCatalogMarkers, visibleTargets, target.id, nightRed]);

  const viewHoriz = useMemo(
    () => getHorizCoords(viewCenter[0], viewCenter[1], location, new Date()),
    [viewCenter, location]
  );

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
      // Smooth ease-out cubic with logarithmic FOV interpolation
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

  const isOffsetFromTarget =
    Math.abs(framingRaDeg - target.raDeg) > 0.01 || Math.abs(framingDecDeg - target.decDeg) > 0.01;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--bg-panel)]">
      {/* Dedicated Top Sky Toolbar (centered on mobile, split left/right on desktop) */}
      <div className="flex flex-wrap items-center justify-center md:justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5">
        <div className="flex flex-wrap items-center justify-center gap-1">
          {SKY_SURVEYS.map((s) => (
            <Button
              key={s.id}
              type="button"
              size="xs"
              variant={surveyId === s.id ? 'default' : 'ghost'}
              onClick={() => onSurveyChange(s.id)}
              title={s.label}
            >
              {s.shortLabel}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1">
          <Button
            type="button"
            size="xs"
            variant={halphaBoost ? 'default' : 'outline'}
            onClick={() => setHalphaBoost((v) => !v)}
            title="Overlay Finkbeiner H-Alpha to reveal faint nebulosity when zoomed out"
          >
            <Flame className="h-3.5 w-3.5" />
            <span>Nebulosity</span>
          </Button>

          <Button
            type="button"
            size="xs"
            variant={showGrid ? 'secondary' : 'outline'}
            onClick={() => setShowGrid((v) => !v)}
            title="Toggle Coordinate Grid"
          >
            <Grid className="h-3.5 w-3.5" />
            <span>Grid</span>
          </Button>

          <Button
            type="button"
            size="xs"
            variant={cooFrame === 'galactic' ? 'secondary' : 'outline'}
            onClick={() => setCooFrame((f) => (f === 'equatorial' ? 'galactic' : 'equatorial'))}
            title="Switch Equatorial / Galactic Frame"
          >
            <Compass className="h-3.5 w-3.5" />
            <span>{cooFrame === 'equatorial' ? 'RA/Dec' : 'Galactic'}</span>
          </Button>

          <Button
            type="button"
            size="xs"
            variant={showCatalogMarkers ? 'secondary' : 'outline'}
            onClick={() => setShowCatalogMarkers((v) => !v)}
            title="Toggle Visible Deep-Sky Object Circles"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>DSO ({visibleTargets.length})</span>
          </Button>
        </div>
      </div>

      {/* Sky Canvas */}
      <div className="relative min-h-0 flex-1 bg-[#020617]">
        <div ref={containerRef} className="h-full w-full" />

        {!isReady && !loadError && (
          <div className="absolute inset-0 z-15 flex flex-col items-center justify-center gap-3 bg-[#020617]/90 text-slate-100">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-600 border-t-sky-400" />
            <span className="text-xs font-medium">Loading Aladin Lite v3 Stereographic Sky…</span>
          </div>
        )}

        {loadError && (
          <div className="absolute inset-0 z-15 flex items-center justify-center bg-[#020617]/90 text-red-400 text-xs">
            Sky Map Error: {loadError}
          </div>
        )}

        {/* Top-Right Zoom & Center Controls */}
        <div className="absolute right-3 top-3 z-10 flex flex-col gap-1.5">
          <Button
            type="button"
            size="icon"
            variant="secondary"
            className="h-8 w-8 shadow-md"
            onClick={() => handleZoom(0.65)}
            title="Zoom In"
          >
            <Plus className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="secondary"
            className="h-8 w-8 shadow-md"
            onClick={() => handleZoom(1.5)}
            title="Zoom Out"
          >
            <Minus className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="secondary"
            className="h-8 w-8 shadow-md"
            onClick={handleCenterOnTarget}
            title="Center View on Target"
          >
            <Crosshair className="h-4 w-4" />
          </Button>
          {isOffsetFromTarget && (
            <Button
              type="button"
              size="icon"
              variant="default"
              className="h-8 w-8 shadow-md"
              onClick={handleCenterOnTarget}
              title="Reset Framing to Target"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Dedicated Bottom Telemetry Status Bar (zero overlap with Aladin logo or canvas) */}
      <div className="flex flex-col gap-1.5 border-t border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-[11px]">
        <div className="flex flex-col gap-1.5 md:flex-row md:items-center md:justify-between md:gap-2">
          <div className="flex flex-col gap-1.5 md:flex-row md:flex-wrap md:items-center md:gap-2 font-mono">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[var(--text-muted)]">RA/Dec</span>
              <span className="font-semibold">{formatRa(viewCenter[0])}</span>
              <span className="font-semibold">{formatDec(viewCenter[1])}</span>
              <span className="text-[var(--border-strong)]">|</span>
              <span className="text-[var(--text-muted)]">Alt/Az</span>
              <span className="font-semibold">{viewHoriz.altitudeDeg.toFixed(1)}°</span>
              <span className="font-semibold">
                {viewHoriz.azimuthDeg.toFixed(0)}° ({azimuthToCardinal(viewHoriz.azimuthDeg)})
              </span>
            </div>

            <span className="hidden md:inline text-[var(--border-strong)]">|</span>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge variant={viewHoriz.altitudeDeg > 0 ? 'good' : 'warn'}>
                  {viewHoriz.altitudeDeg > 0 ? 'Above Horizon' : 'Below Horizon'}
                </Badge>
                <span className="text-[var(--border-strong)]">|</span>
                <span className="text-[var(--text-muted)]">
                  View FOV {viewFovDeg >= 1 ? `${viewFovDeg.toFixed(1)}°` : `${(viewFovDeg * 60).toFixed(0)}'`}
                </span>
              </div>

              <Button
                type="button"
                size="sm"
                variant="default"
                onClick={() => onUpdateFramingCenter(viewCenter[0], viewCenter[1])}
                className="md:hidden h-7 shrink-0 px-3 text-xs font-semibold shadow-sm hover:brightness-110"
              >
                <Focus className="h-3.5 w-3.5" />
                <span>Frame Here</span>
              </Button>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            variant="default"
            onClick={() => onUpdateFramingCenter(viewCenter[0], viewCenter[1])}
            className="hidden md:inline-flex h-7 shrink-0 px-3 text-xs font-semibold shadow-sm hover:brightness-110"
          >
            <Focus className="h-3.5 w-3.5" />
            <span>Frame Here</span>
          </Button>
        </div>

        {/* Rotation (PA) Slider Bar */}
        <div className="flex items-center gap-3">
          <span className="shrink-0 text-[11px] font-medium text-[var(--text-muted)]">
            Rotation (PA)
          </span>
          <Slider
            min={0}
            max={360}
            step={1}
            value={[setup1.paDeg]}
            onValueChange={([v]) => onPaChange(v)}
            className="flex-1"
            aria-label="Rotation Position Angle"
          />
          <span className="w-9 shrink-0 text-right font-mono text-[11px] font-semibold">
            {Math.round(setup1.paDeg)}°
          </span>
        </div>
      </div>
    </div>
  );
}
