import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Clock, LocateFixed, MapPin, Moon, Sun } from 'lucide-react';
import { PRESET_LOCATIONS } from '../constants/surveys';
import { computeNightEphemeris } from '../utils/ephemeris';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import type { ObserverLocation, SkyTarget } from '../types/astro';

interface NightPlannerProps {
  target: SkyTarget;
  location: ObserverLocation;
  onLocationChange: (loc: ObserverLocation) => void;
  dateStr: string;
  onDateStrChange: (d: string) => void;
}

function formatTimeShort(d: Date | null): string {
  if (!d) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function NightPlanner({
  target,
  location,
  onLocationChange,
  dateStr,
  onDateStrChange,
}: NightPlannerProps) {
  const [expanded, setExpanded] = useState(true);
  const [gpsLoading, setGpsLoading] = useState(false);

  const selectedDate = useMemo(() => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const now = new Date();
    if (!y || !m || !d) return now;
    return new Date(y, m - 1, d, now.getHours(), now.getMinutes(), 0);
  }, [dateStr]);

  const ephemeris = useMemo(
    () => computeNightEphemeris(target, location, selectedDate),
    [target, location, selectedDate]
  );

  const handleUseGps = () => {
    if (!navigator.geolocation) return;
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onLocationChange({
          name: `GPS (${pos.coords.latitude.toFixed(2)}°, ${pos.coords.longitude.toFixed(2)}°)`,
          latitude: Number(pos.coords.latitude.toFixed(4)),
          longitude: Number(pos.coords.longitude.toFixed(4)),
          elevationM: Math.round(pos.coords.altitude ?? 50),
        });
        setGpsLoading(false);
      },
      () => setGpsLoading(false),
      { timeout: 8000 }
    );
  };

  const width = 560;
  const height = 108;
  const padL = 28;
  const padR = 10;
  const padT = 10;
  const padB = 20;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const altToY = (alt: number) => {
    const clamped = Math.max(0, Math.min(90, alt));
    return padT + plotH - (clamped / 90) * plotH;
  };

  const curvePts = ephemeris.curve;
  const startMs = curvePts[0]?.timeMs ?? 0;
  const endMs = curvePts[curvePts.length - 1]?.timeMs ?? 1;
  const timeToX = (ms: number) =>
    padL + ((ms - startMs) / Math.max(1, endMs - startMs)) * plotW;

  const targetPath = curvePts
    .map((pt, idx) => {
      const x = timeToX(pt.timeMs).toFixed(1);
      const y = altToY(Math.max(0, pt.altitudeDeg)).toFixed(1);
      return `${idx === 0 ? 'M' : 'L'}${x},${y}`;
    })
    .join(' ');

  const moonPath = curvePts
    .map((pt, idx) => {
      const x = timeToX(pt.timeMs).toFixed(1);
      const y = altToY(Math.max(0, pt.moonAltitudeDeg)).toFixed(1);
      return `${idx === 0 ? 'M' : 'L'}${x},${y}`;
    })
    .join(' ');

  const astroDuskX = ephemeris.twilight.astroDusk
    ? Math.max(padL, Math.min(padL + plotW, timeToX(ephemeris.twilight.astroDusk.getTime())))
    : null;
  const astroDawnX = ephemeris.twilight.astroDawn
    ? Math.max(padL, Math.min(padL + plotW, timeToX(ephemeris.twilight.astroDawn.getTime())))
    : null;

  const peakX = ephemeris.peakTime ? timeToX(ephemeris.peakTime.getTime()) : null;
  const peakY = altToY(Math.max(0, ephemeris.peakAltDeg));

  const sepVariant =
    ephemeris.moonSeparationDeg < 25
      ? 'warn'
      : ephemeris.moonSeparationDeg < 50
        ? 'caution'
        : 'good';

  return (
    <section className="shrink-0 border-t border-[var(--border)] bg-[var(--bg-panel)] z-15">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <button
          type="button"
          className="flex flex-wrap items-center gap-2 bg-transparent border-0 p-0 cursor-pointer text-left"
          onClick={() => setExpanded((e) => !e)}
        >
          <span className="text-xs font-semibold">Tonight&apos;s Visibility &amp; Ephemeris</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="default" className="font-mono">
              Alt {ephemeris.currentAltDeg.toFixed(0)}° / Az {ephemeris.currentAzDeg.toFixed(0)}°
            </Badge>
            <Badge variant="default" className="font-mono">
              Peak {ephemeris.peakAltDeg.toFixed(0)}° @ {formatTimeShort(ephemeris.peakTime)}
            </Badge>
            <Badge variant={sepVariant} className="font-mono">
              <Moon className="h-3 w-3" /> {ephemeris.moonIllumPct}% • Sep{' '}
              {ephemeris.moonSeparationDeg.toFixed(0)}°
            </Badge>
          </div>
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>

        {expanded && (
          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-2 py-0.5">
              <MapPin className="h-3 w-3 text-[var(--text-muted)]" />
              <select
                aria-label="Observer Location"
                className="bg-transparent text-[11px] max-w-[155px] focus:outline-none"
                value={
                  PRESET_LOCATIONS.some((l) => l.name === location.name)
                    ? location.name
                    : '__custom__'
                }
                onChange={(e) => {
                  const found = PRESET_LOCATIONS.find((l) => l.name === e.target.value);
                  if (found) onLocationChange(found);
                }}
              >
                {PRESET_LOCATIONS.map((loc) => (
                  <option key={loc.name} value={loc.name} className="bg-[var(--bg-panel)]">
                    {loc.name}
                  </option>
                ))}
                {!PRESET_LOCATIONS.some((l) => l.name === location.name) && (
                  <option value="__custom__" className="bg-[var(--bg-panel)]">
                    {location.name}
                  </option>
                )}
              </select>
              <Button
                type="button"
                size="xs"
                variant="default"
                onClick={handleUseGps}
                disabled={gpsLoading}
                title="Use Browser GPS Coordinates"
              >
                <LocateFixed className="h-3 w-3" />
                <span>{gpsLoading ? '…' : 'GPS'}</span>
              </Button>
            </div>

            <input
              type="date"
              aria-label="Observation Date"
              className="h-7 rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-2 text-[11px]"
              value={dateStr}
              onChange={(e) => onDateStrChange(e.target.value)}
            />
          </div>
        )}
      </div>

      {expanded && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-1.5 md:gap-2.5 px-2.5 md:px-3 pb-2 md:pb-2.5 items-center max-h-[34vh] overflow-y-auto md:max-h-none md:overflow-visible">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-input)] px-1.5 py-0.5 md:px-2 md:py-1">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="block h-[68px] md:h-[108px] w-full"
              role="img"
              aria-label="Target Altitude Curve"
            >
              {astroDuskX !== null && astroDawnX !== null && astroDawnX > astroDuskX && (
                <rect
                  x={astroDuskX}
                  y={padT}
                  width={astroDawnX - astroDuskX}
                  height={plotH}
                  className="astro-night-band"
                />
              )}

              <line
                x1={padL}
                y1={altToY(30)}
                x2={padL + plotW}
                y2={altToY(30)}
                className="chart-grid-line optimal"
              />
              <line
                x1={padL}
                y1={altToY(60)}
                x2={padL + plotW}
                y2={altToY(60)}
                className="chart-grid-line"
              />
              <line
                x1={padL}
                y1={altToY(0)}
                x2={padL + plotW}
                y2={altToY(0)}
                className="chart-axis-line"
              />

              <text x={4} y={altToY(60) + 3} className="chart-label">
                60°
              </text>
              <text x={4} y={altToY(30) + 3} className="chart-label">
                30°
              </text>
              <text x={8} y={altToY(0) + 3} className="chart-label">
                0°
              </text>

              <path d={moonPath} className="moon-curve-line" fill="none" />
              <path d={targetPath} className="target-curve-line" fill="none" />

              {peakX !== null && ephemeris.peakAltDeg > 0 && (
                <g>
                  <circle cx={peakX} cy={peakY} r={3.5} className="peak-dot" />
                  <text
                    x={peakX}
                    y={Math.max(padT + 9, peakY - 6)}
                    textAnchor="middle"
                    className="peak-label"
                  >
                    {ephemeris.peakAltDeg.toFixed(0)}°
                  </text>
                </g>
              )}

              {curvePts
                .filter((_, idx) => idx % 6 === 0)
                .map((pt) => (
                  <text
                    key={pt.timeMs}
                    x={timeToX(pt.timeMs)}
                    y={height - 4}
                    textAnchor="middle"
                    className="chart-label"
                  >
                    {pt.label}
                  </text>
                ))}
            </svg>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1 md:gap-1.5">
            <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1 md:px-2.5 md:py-1.5">
              <div className="text-[9.5px] md:text-[10.5px] text-[var(--text-muted)]">Current Alt / Az</div>
              <div className="font-mono text-[11px] md:text-xs font-bold">
                {ephemeris.currentAltDeg.toFixed(1)}° / {ephemeris.currentAzDeg.toFixed(0)}°
              </div>
              <div className="hidden md:block text-[10.5px] text-[var(--text-muted)]">
                Airmass: {ephemeris.currentAirmass !== null ? ephemeris.currentAirmass : 'Below horizon'}
              </div>
            </div>

            <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1 md:px-2.5 md:py-1.5">
              <div className="flex items-center gap-1 text-[9.5px] md:text-[10.5px] text-[var(--text-muted)]">
                <Moon className="h-2.5 w-2.5 md:h-3 md:w-3" /> {ephemeris.moonPhaseName}
              </div>
              <div className="font-mono text-[11px] md:text-xs font-bold">
                {ephemeris.moonIllumPct}% • Sep {ephemeris.moonSeparationDeg.toFixed(1)}°
              </div>
              <div className="hidden md:block text-[10.5px] text-[var(--text-muted)]">
                {ephemeris.moonSeparationDeg < 25
                  ? 'Strong moon glow near target'
                  : ephemeris.moonSeparationDeg < 50
                    ? 'Moderate moon proximity'
                    : 'Good separation from Moon'}
              </div>
            </div>

            <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1 md:px-2.5 md:py-1.5">
              <div className="flex items-center gap-1 text-[9.5px] md:text-[10.5px] text-[var(--text-muted)]">
                <Sun className="h-2.5 w-2.5 md:h-3 md:w-3" /> Evening Twilight
              </div>
              <div className="font-mono text-[11px] md:text-xs font-bold">
                Astro: {formatTimeShort(ephemeris.twilight.astroDusk)}
              </div>
              <div className="hidden md:block text-[10.5px] text-[var(--text-muted)]">
                Civil {formatTimeShort(ephemeris.twilight.civilDusk)} • Naut{' '}
                {formatTimeShort(ephemeris.twilight.nauticalDusk)}
              </div>
            </div>

            <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1 md:px-2.5 md:py-1.5">
              <div className="flex items-center gap-1 text-[9.5px] md:text-[10.5px] text-[var(--text-muted)]">
                <Clock className="h-2.5 w-2.5 md:h-3 md:w-3" /> Morning Dawn
              </div>
              <div className="font-mono text-[11px] md:text-xs font-bold">
                Astro: {formatTimeShort(ephemeris.twilight.astroDawn)}
              </div>
              <div className="hidden md:block text-[10.5px] text-[var(--text-muted)]">
                Naut {formatTimeShort(ephemeris.twilight.nauticalDawn)} • Sunrise{' '}
                {formatTimeShort(ephemeris.twilight.sunrise)}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
