import { useEffect, useMemo, useState } from 'react';
import { LocateFixed, Moon } from 'lucide-react';
import { PRESET_LOCATIONS } from '../constants/surveys';
import { computeNightEphemeris } from '../utils/ephemeris';
import { DropdownSelect } from './ui/dropdown-select';
import { Input } from './ui/input';
import type { ObserverLocation, SkyTarget } from '../types/astro';

interface NightPlannerProps {
  target: SkyTarget;
  location: ObserverLocation;
  onLocationChange: (loc: ObserverLocation) => void;
  observationTime: Date;
  skyTrackingEnabled: boolean;
  onSkyTrackingChange: (enabled: boolean) => void;
  gyroActive: boolean;
}

function formatTimeShort(d: Date | null): string {
  if (!d) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function NightPlanner({
  target,
  location,
  onLocationChange,
  observationTime,
  skyTrackingEnabled,
  onSkyTrackingChange,
  gyroActive,
}: NightPlannerProps) {
  const [gpsLoading, setGpsLoading] = useState(false);
  const [latitudeText, setLatitudeText] = useState(String(location.latitude));
  const [longitudeText, setLongitudeText] = useState(String(location.longitude));
  const [locationError, setLocationError] = useState<string | null>(null);

  useEffect(() => {
    setLatitudeText(String(location.latitude));
    setLongitudeText(String(location.longitude));
  }, [location.latitude, location.longitude]);

  const ephemeris = useMemo(
    () => computeNightEphemeris(target, location, observationTime),
    [target, location, observationTime]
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

  const applyCoordinates = () => {
    const latitude = Number(latitudeText);
    const longitude = Number(longitudeText);
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      setLocationError('Enter latitude from −90 to 90 and longitude from −180 to 180.');
      return;
    }

    setLocationError(null);
    onLocationChange({
      ...location,
      name: `Custom (${latitude.toFixed(2)}°, ${longitude.toFixed(2)}°)`,
      latitude,
      longitude,
    });
  };

  const locationOptions = useMemo(() => {
    const base = PRESET_LOCATIONS.map((loc) => ({
      value: loc.name,
      label: loc.name,
      meta: `${loc.latitude.toFixed(1)}°`,
    }));
    if (!PRESET_LOCATIONS.some((l) => l.name === location.name)) {
      return [
        {
          value: location.name,
          label: location.name,
          meta: 'GPS',
        },
        ...base,
      ];
    }
    return base;
  }, [location.name]);

  const width = 460;
  const height = 132;
  const padL = 28;
  const padR = 10;
  const padT = 14;
  const padB = 22;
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

  const targetAreaPath = `${targetPath} L${timeToX(endMs).toFixed(1)},${altToY(0).toFixed(1)} L${timeToX(startMs).toFixed(1)},${altToY(0).toFixed(1)} Z`;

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

  return (
    <div className="space-y-3 py-0.5">
      {/* Location + GPS Bar */}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <DropdownSelect
            ariaLabel="Observer Location"
            value={location.name}
            onValueChange={(val) => {
              const found = PRESET_LOCATIONS.find((l) => l.name === val);
              if (found) onLocationChange(found);
            }}
            options={locationOptions}
          />
        </div>
        <button
          type="button"
          onClick={handleUseGps}
          disabled={gpsLoading}
          title="Use GPS Coordinates"
          className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[var(--text-main)] px-3 text-[10.5px] font-semibold text-[var(--bg-root)] transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          <LocateFixed className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span>{gpsLoading ? '…' : 'GPS'}</span>
        </button>
      </div>

      <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg-input)] p-2.5">
        <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
          <label className="space-y-1 text-[9px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Latitude
            <Input
              aria-label="Observer latitude"
              type="number"
              min={-90}
              max={90}
              step="any"
              value={latitudeText}
              onChange={(event) => setLatitudeText(event.target.value)}
              className="h-8 font-mono-tabular text-[11px]"
            />
          </label>
          <label className="space-y-1 text-[9px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Longitude
            <Input
              aria-label="Observer longitude"
              type="number"
              min={-180}
              max={180}
              step="any"
              value={longitudeText}
              onChange={(event) => setLongitudeText(event.target.value)}
              className="h-8 font-mono-tabular text-[11px]"
            />
          </label>
          <button
            type="button"
            onClick={applyCoordinates}
            className="h-8 rounded-lg bg-[var(--text-main)] px-3 text-[10px] font-semibold text-[var(--bg-root)] transition-opacity hover:opacity-90 cursor-pointer"
          >
            Set
          </button>
        </div>
        {locationError && (
          <p role="alert" className="text-[10px] text-[var(--accent)]">
            {locationError}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2">
        <button
          type="button"
          aria-pressed={skyTrackingEnabled}
          onClick={() => onSkyTrackingChange(!skyTrackingEnabled)}
          className={`min-h-10 rounded-xl border px-3 text-left transition-colors cursor-pointer ${
            skyTrackingEnabled
              ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)]'
          }`}
        >
          <span className="block text-[10.5px] font-semibold">Sky rotation</span>
          <span className="block text-[9px] text-[var(--text-muted)]">
            {skyTrackingEnabled ? 'Tracking time and location' : 'Off'}
          </span>
        </button>
      </div>
      {gyroActive && skyTrackingEnabled && (
        <p className="text-[10px] text-[var(--text-muted)]">
          Phone pointing controls the view; sky rotation resumes when gyro stops.
        </p>
      )}

      {/* Clean SVG Altitude Curve */}
      <div className="pt-0.5">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block h-[132px] w-full"
          role="img"
          aria-label="Tonight's Target Altitude Curve"
        >
          {astroDuskX !== null && astroDawnX !== null && astroDawnX > astroDuskX && (
            <rect
              x={astroDuskX}
              y={padT}
              width={astroDawnX - astroDuskX}
              height={plotH}
              className="astro-night-band"
              rx={4}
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

          <text x={2} y={altToY(60) + 3} className="chart-label">
            60°
          </text>
          <text x={2} y={altToY(30) + 3} className="chart-label">
            30°
          </text>
          <text x={6} y={altToY(0) + 3} className="chart-label">
            0°
          </text>

          <path d={targetAreaPath} className="target-curve-area" />
          <path d={moonPath} className="moon-curve-line" fill="none" />
          <path d={targetPath} className="target-curve-line" fill="none" />

          {peakX !== null && ephemeris.peakAltDeg > 0 && (
            <g>
              <circle cx={peakX} cy={peakY} r={3.5} className="peak-dot" />
              <text
                x={peakX}
                y={Math.max(padT - 2, peakY - 7)}
                textAnchor="middle"
                className="peak-label"
              >
                {ephemeris.peakAltDeg.toFixed(0)}° @ {formatTimeShort(ephemeris.peakTime)}
              </text>
            </g>
          )}

          {curvePts
            .filter((_, idx) => idx % 6 === 0)
            .map((pt) => (
              <text
                key={pt.timeMs}
                x={timeToX(pt.timeMs)}
                y={height - 5}
                textAnchor="middle"
                className="chart-label"
              >
                {pt.label}
              </text>
            ))}
        </svg>
      </div>

      {/* Restrained Hairline Summary Readouts */}
      <div className="divide-y divide-[var(--border)] border-t border-[var(--border)] text-[11.5px]">
        <div className="flex items-center justify-between py-1.5">
          <span className="text-[var(--text-muted)]">Current Alt / Az</span>
          <span className="font-mono-tabular font-semibold">
            {ephemeris.currentAltDeg.toFixed(1)}° / {ephemeris.currentAzDeg.toFixed(0)}°
            {ephemeris.currentAirmass !== null && (
              <span className="ml-1.5 font-normal text-[var(--text-muted)]">
                ({ephemeris.currentAirmass}× airmass)
              </span>
            )}
          </span>
        </div>

        <div className="flex items-center justify-between py-1.5">
          <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
            <Moon className="h-3 w-3" strokeWidth={1.6} />
            <span>{ephemeris.moonPhaseName}</span>
          </span>
          <span className="font-mono-tabular font-semibold">
            {ephemeris.moonIllumPct}% · Sep{' '}
            <span className={ephemeris.moonSeparationDeg < 25 ? 'text-[var(--accent)]' : ''}>
              {ephemeris.moonSeparationDeg.toFixed(0)}°
            </span>
          </span>
        </div>

        <div className="flex items-center justify-between py-1.5">
          <span className="text-[var(--text-muted)]">Astronomical Dark</span>
          <span className="font-mono-tabular font-semibold">
            {formatTimeShort(ephemeris.twilight.astroDusk)} →{' '}
            {formatTimeShort(ephemeris.twilight.astroDawn)}
          </span>
        </div>

        <div className="flex items-center justify-between py-1.5">
          <span className="text-[var(--text-muted)]">Sunset / Sunrise</span>
          <span className="font-mono-tabular text-[var(--text-muted)]">
            {formatTimeShort(ephemeris.twilight.sunset)} /{' '}
            {formatTimeShort(ephemeris.twilight.sunrise)}
          </span>
        </div>
      </div>
    </div>
  );
}
