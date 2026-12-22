import * as Astronomy from 'astronomy-engine';
import type { ObserverLocation } from '../types/astro';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export interface GyroHorizResult {
  altitudeDeg: number;
  azimuthDeg: number;
  rollDeg: number;
}

export interface GyroEquatorialResult {
  raDeg: number;
  decDeg: number;
}

export function normalizeDeg360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function shortestAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  let diff = ((toDeg - fromDeg + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

export function lerpAngleDeg(fromDeg: number, toDeg: number, alpha: number): number {
  return normalizeDeg360(fromDeg + shortestAngleDeltaDeg(fromDeg, toDeg) * alpha);
}

/**
 * Multiplies a 3D vector by W3C DeviceOrientation Euler rotation Rz(alpha)*Rx(beta)*Ry(gamma)
 * transforming from device frame (+X right, +Y up on screen, +Z out of front glass)
 * into Earth ENU frame (+X East, +Y North, +Z Up).
 */
function rotateDeviceToEnu(
  vx: number,
  vy: number,
  vz: number,
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number
): [number, number, number] {
  const a = alphaDeg * DEG2RAD;
  const b = betaDeg * DEG2RAD;
  const g = gammaDeg * DEG2RAD;

  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const cb = Math.cos(b);
  const sb = Math.sin(b);
  const cg = Math.cos(g);
  const sg = Math.sin(g);

  // R = Rz(a) * Rx(b) * Ry(g)
  const m00 = ca * cg - sa * sb * sg;
  const m01 = -sa * cb;
  const m02 = ca * sg + sa * sb * cg;

  const m10 = sa * cg + ca * sb * sg;
  const m11 = ca * cb;
  const m12 = sa * sg - ca * sb * cg;

  const m20 = -cb * sg;
  const m21 = sb;
  const m22 = cb * cg;

  return [
    m00 * vx + m01 * vy + m02 * vz,
    m10 * vx + m11 * vy + m12 * vz,
    m20 * vx + m21 * vy + m22 * vz,
  ];
}

/**
 * Converts W3C DeviceOrientation (alpha, beta, gamma) + screen orientation angle
 * into rear-camera boresight Horizon coordinates (Altitude, Azimuth) and Camera Roll.
 */
export function deviceOrientationToAltAz(
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number,
  screenAngleDeg = 0,
  azOffsetDeg = 0,
  altOffsetDeg = 0,
  fallbackRollDeg = 0
): GyroHorizResult {
  // Rear camera looks straight out the back of the device: (0, 0, -1)
  const [bx, by, bz] = rotateDeviceToEnu(0, 0, -1, alphaDeg, betaDeg, gammaDeg);

  // Screen-up vector in device frame, rotated by -screenAngle around Z
  const sRad = -screenAngleDeg * DEG2RAD;
  const uxLocal = Math.sin(sRad);
  const uyLocal = Math.cos(sRad);
  const [ux, uy, uz] = rotateDeviceToEnu(uxLocal, uyLocal, 0, alphaDeg, betaDeg, gammaDeg);

  const clampedBz = Math.max(-1, Math.min(1, bz));
  const rawAltDeg = Math.asin(clampedBz) * RAD2DEG;
  const rawAzDeg = normalizeDeg360(Math.atan2(bx, by) * RAD2DEG);

  // Compute camera roll relative to local horizon zenith; preserve last valid roll near zenith
  const horizLen = Math.hypot(bx, by);
  let rollDeg = fallbackRollDeg;
  if (horizLen > 1e-4) {
    // Horizon-right vector = boresight x worldUp
    const rx = by / horizLen;
    const ry = -bx / horizLen;
    // Horizon-up vector = right x boresight
    const hx = ry * bz;
    const hy = -rx * bz;
    const hz = rx * by - ry * bx;

    const dotUp = ux * hx + uy * hy + uz * hz;
    const dotRight = ux * rx + uy * ry;
    rollDeg = normalizeDeg360(Math.atan2(dotRight, dotUp) * RAD2DEG);
  }

  return {
    altitudeDeg: Math.max(-90, Math.min(90, rawAltDeg + altOffsetDeg)),
    azimuthDeg: normalizeDeg360(rawAzDeg + azOffsetDeg),
    rollDeg,
  };
}

/**
 * Converts Horizon (Alt/Az) coordinates to Equatorial J2000 (RA/Dec)
 * using Local Sidereal Time from astronomy-engine.
 */
export function altAzToRaDec(
  altitudeDeg: number,
  azimuthDeg: number,
  location: Pick<ObserverLocation, 'latitude' | 'longitude'>,
  date: Date = new Date()
): GyroEquatorialResult {
  const alt = Math.max(-89.99, Math.min(89.99, altitudeDeg)) * DEG2RAD;
  const az = normalizeDeg360(azimuthDeg) * DEG2RAD;
  const lat = location.latitude * DEG2RAD;

  const sinDec =
    Math.sin(alt) * Math.sin(lat) +
    Math.cos(alt) * Math.cos(lat) * Math.cos(az);
  const clampedSinDec = Math.max(-1, Math.min(1, sinDec));
  const dec = Math.asin(clampedSinDec);
  const cosDec = Math.max(1e-6, Math.cos(dec));
  const cosLat = Math.max(1e-6, Math.cos(lat));

  const sinHa = (-Math.sin(az) * Math.cos(alt)) / cosDec;
  const cosHa = (Math.sin(alt) - Math.sin(lat) * clampedSinDec) / (cosLat * cosDec);
  const haDeg = Math.atan2(sinHa, cosHa) * RAD2DEG;

  // Greenwich Apparent Sidereal Time in hours -> degrees
  const gastHours = Astronomy.SiderealTime(date);
  const lstDeg = normalizeDeg360(gastHours * 15 + location.longitude);
  const raDeg = normalizeDeg360(lstDeg - haDeg);

  return {
    raDeg,
    decDeg: dec * RAD2DEG,
  };
}
