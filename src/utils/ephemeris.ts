import * as Astronomy from 'astronomy-engine';
import type { ObserverLocation, SkyTarget } from '../types/astro';

export interface AltitudePoint {
  timeMs: number;
  label: string;
  altitudeDeg: number;
  azimuthDeg: number;
  moonAltitudeDeg: number;
}

export interface TwilightWindow {
  sunset: Date | null;
  civilDusk: Date | null;
  nauticalDusk: Date | null;
  astroDusk: Date | null;
  astroDawn: Date | null;
  nauticalDawn: Date | null;
  civilDawn: Date | null;
  sunrise: Date | null;
}

export interface NightEphemeris {
  currentAltDeg: number;
  currentAzDeg: number;
  currentAirmass: number | null;
  peakAltDeg: number;
  peakTime: Date | null;
  moonPhaseDeg: number;
  moonIllumPct: number;
  moonPhaseName: string;
  moonSeparationDeg: number;
  twilight: TwilightWindow;
  curve: AltitudePoint[];
}

export function getMoonPhaseName(phaseDeg: number): string {
  if (phaseDeg < 22.5 || phaseDeg >= 337.5) return 'New Moon';
  if (phaseDeg < 67.5) return 'Waxing Crescent';
  if (phaseDeg < 112.5) return 'First Quarter';
  if (phaseDeg < 157.5) return 'Waxing Gibbous';
  if (phaseDeg < 202.5) return 'Full Moon';
  if (phaseDeg < 247.5) return 'Waning Gibbous';
  if (phaseDeg < 292.5) return 'Last Quarter';
  return 'Waning Crescent';
}

/**
 * Maximum possible altitude (degrees) an object at `decDeg` ever reaches
 * from an observer at `latitudeDeg`. If <= 0, it never rises above the horizon.
 */
export function getMaxPossibleAltitudeDeg(latitudeDeg: number, decDeg: number): number {
  return 90 - Math.abs(latitudeDeg - decDeg);
}

/**
 * Returns true if the target ever rises above minAltDeg (default 0°) from the observer's latitude.
 */
export function isTargetVisibleFromLocation(
  target: Pick<SkyTarget, 'decDeg'>,
  location: Pick<ObserverLocation, 'latitude'>,
  minAltDeg = 0
): boolean {
  return getMaxPossibleAltitudeDeg(location.latitude, target.decDeg) > minAltDeg;
}

/**
 * Computes current Horizon (Altitude, Azimuth) for any RA/Dec at a given location & date.
 */
export function getHorizCoords(
  raDeg: number,
  decDeg: number,
  location: ObserverLocation,
  date: Date
): { altitudeDeg: number; azimuthDeg: number } {
  const observer = new Astronomy.Observer(
    location.latitude,
    location.longitude,
    location.elevationM
  );
  const h = Astronomy.Horizon(date, observer, raDeg / 15, decDeg, 'normal');
  return { altitudeDeg: h.altitude, azimuthDeg: h.azimuth };
}

function computeAngularSeparationDeg(
  ra1Deg: number,
  dec1Deg: number,
  ra2Deg: number,
  dec2Deg: number
): number {
  const deg2rad = Math.PI / 180;
  const ra1 = ra1Deg * deg2rad;
  const dec1 = dec1Deg * deg2rad;
  const ra2 = ra2Deg * deg2rad;
  const dec2 = dec2Deg * deg2rad;

  const cosSep =
    Math.sin(dec1) * Math.sin(dec2) +
    Math.cos(dec1) * Math.cos(dec2) * Math.cos(ra1 - ra2);
  return Math.acos(Math.max(-1, Math.min(1, cosSep))) * (180 / Math.PI);
}

function searchSunAlt(
  observer: Astronomy.Observer,
  altitudeDeg: number,
  direction: number,
  startDate: Date
): Date | null {
  try {
    const t = Astronomy.SearchAltitude(
      Astronomy.Body.Sun,
      observer,
      direction,
      startDate,
      1.5,
      altitudeDeg
    );
    return t ? t.date : null;
  } catch {
    return null;
  }
}

export function computeNightEphemeris(
  target: SkyTarget,
  location: ObserverLocation,
  date: Date
): NightEphemeris {
  const observer = new Astronomy.Observer(
    location.latitude,
    location.longitude,
    location.elevationM
  );

  const raHours = target.raDeg / 15;
  const decDeg = target.decDeg;

  // Current target alt/az
  const horiz = Astronomy.Horizon(date, observer, raHours, decDeg, 'normal');
  const currentAltDeg = horiz.altitude;
  const currentAzDeg = horiz.azimuth;
  const currentAirmass =
    currentAltDeg > 5
      ? Number((1 / Math.sin((currentAltDeg * Math.PI) / 180)).toFixed(2))
      : null;

  // Moon info
  const moonEq = Astronomy.Equator(Astronomy.Body.Moon, date, observer, true, true);
  const moonRaDeg = moonEq.ra * 15;
  const moonDecDeg = moonEq.dec;
  const moonSeparationDeg = computeAngularSeparationDeg(
    target.raDeg,
    target.decDeg,
    moonRaDeg,
    moonDecDeg
  );

  const moonPhaseDeg = Astronomy.MoonPhase(date);
  const moonIllum = Astronomy.Illumination(Astronomy.Body.Moon, date);
  const moonIllumPct = Math.round(moonIllum.phase_fraction * 100);
  const moonPhaseName = getMoonPhaseName(moonPhaseDeg);

  // Determine night window centered around local evening -> next morning
  // Anchor at 16:00 local time of the selected date (or if before 10:00, previous day 16:00)
  const nightStart = new Date(date);
  if (nightStart.getHours() < 10) {
    nightStart.setDate(nightStart.getDate() - 1);
  }
  nightStart.setHours(16, 0, 0, 0);

  const sunset = searchSunAlt(observer, -0.833, -1, nightStart);
  const civilDusk = searchSunAlt(observer, -6, -1, nightStart);
  const nauticalDusk = searchSunAlt(observer, -12, -1, nightStart);
  const astroDusk = searchSunAlt(observer, -18, -1, nightStart);

  const midnightAnchor = new Date(nightStart.getTime() + 8 * 3600 * 1000);
  const astroDawn = searchSunAlt(observer, -18, 1, midnightAnchor);
  const nauticalDawn = searchSunAlt(observer, -12, 1, midnightAnchor);
  const civilDawn = searchSunAlt(observer, -6, 1, midnightAnchor);
  const sunrise = searchSunAlt(observer, -0.833, 1, midnightAnchor);

  // Sample 14 hours from 17:00 to 07:00 every 20 minutes (43 points)
  const curveStart = new Date(nightStart.getTime() + 1 * 3600 * 1000);
  const curve: AltitudePoint[] = [];
  let peakAltDeg = -90;
  let peakTime: Date | null = null;

  for (let i = 0; i <= 42; i++) {
    const sampleDate = new Date(curveStart.getTime() + i * 20 * 60 * 1000);
    const h = Astronomy.Horizon(sampleDate, observer, raHours, decDeg, 'normal');
    const mEq = Astronomy.Equator(Astronomy.Body.Moon, sampleDate, observer, true, true);
    const mHoriz = Astronomy.Horizon(sampleDate, observer, mEq.ra, mEq.dec, 'normal');

    if (h.altitude > peakAltDeg) {
      peakAltDeg = h.altitude;
      peakTime = sampleDate;
    }

    const hh = String(sampleDate.getHours()).padStart(2, '0');
    const mm = String(sampleDate.getMinutes()).padStart(2, '0');

    curve.push({
      timeMs: sampleDate.getTime(),
      label: `${hh}:${mm}`,
      altitudeDeg: h.altitude,
      azimuthDeg: h.azimuth,
      moonAltitudeDeg: mHoriz.altitude,
    });
  }

  return {
    currentAltDeg,
    currentAzDeg,
    currentAirmass,
    peakAltDeg,
    peakTime,
    moonPhaseDeg,
    moonIllumPct,
    moonPhaseName,
    moonSeparationDeg,
    twilight: {
      sunset,
      civilDusk,
      nauticalDusk,
      astroDusk,
      astroDawn,
      nauticalDawn,
      civilDawn,
      sunrise,
    },
    curve,
  };
}
