import assert from 'node:assert/strict';
import test from 'node:test';
import * as Astronomy from 'astronomy-engine';
import {
  altAzToRaDec,
  deviceOrientationToAltAz,
  lerpAngleDeg,
  shortestAngleDeltaDeg,
} from '../src/utils/gyroMath.ts';

test('deviceOrientationToAltAz points near horizon North when phone is held upright facing North', () => {
  const res = deviceOrientationToAltAz(0, 90, 0, 0);
  assert.ok(Math.abs(res.altitudeDeg) < 1, `expected ~0 alt, got ${res.altitudeDeg}`);
  assert.ok(
    Math.abs(shortestAngleDeltaDeg(res.azimuthDeg, 0)) < 1,
    `expected ~0 az (North), got ${res.azimuthDeg}`
  );
});

test('deviceOrientationToAltAz points near zenith when phone screen faces down (beta=180)', () => {
  const res = deviceOrientationToAltAz(0, 180, 0, 0);
  assert.ok(res.altitudeDeg > 88, `expected ~90 alt (zenith), got ${res.altitudeDeg}`);
});

test('altAzToRaDec round-trips accurately with astronomy-engine Horizon', () => {
  const date = new Date('2026-12-22T18:00:00Z');
  const loc = { latitude: 23.8103, longitude: 90.4125, elevationM: 10 };
  const targetRaDeg = 83.8221; // M42
  const targetDecDeg = -5.3911;

  const observer = new Astronomy.Observer(loc.latitude, loc.longitude, loc.elevationM);
  const horiz = Astronomy.Horizon(date, observer, targetRaDeg / 15, targetDecDeg, 'normal');
  const recovered = altAzToRaDec(horiz.altitude, horiz.azimuth, loc, date);

  assert.ok(
    Math.abs(shortestAngleDeltaDeg(recovered.raDeg, targetRaDeg)) < 0.25,
    `expected RA ~${targetRaDeg}, got ${recovered.raDeg}`
  );
  assert.ok(
    Math.abs(recovered.decDeg - targetDecDeg) < 0.25,
    `expected Dec ~${targetDecDeg}, got ${recovered.decDeg}`
  );
});

test('lerpAngleDeg wraps smoothly across 359 -> 1 degrees', () => {
  const mid = lerpAngleDeg(359, 1, 0.5);
  assert.ok(
    Math.abs(shortestAngleDeltaDeg(mid, 0)) < 0.01,
    `expected 0°, got ${mid}`
  );
});
