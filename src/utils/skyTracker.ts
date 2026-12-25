import type { AladinInstance } from 'aladin-lite';
import type { ObserverLocation } from '../types/astro';

const DEG = Math.PI / 180;

export interface SkyTrackerContext {
  location: ObserverLocation;
  observationTime: Date;
  speed: number;
}

export interface SkyTrackerController {
  setContext: (context: SkyTrackerContext) => void;
  setTrackingEnabled: (enabled: boolean) => void;
  setGyroActive: (active: boolean) => void;
  captureCurrentView: () => void;
  destroy: () => void;
}

const sin = (angleDeg: number) => Math.sin(angleDeg * DEG);
const cos = (angleDeg: number) => Math.cos(angleDeg * DEG);
const wrap = (angleDeg: number) => ((angleDeg % 360) + 360) % 360;
const dot = (a: number[], b: number[]) =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function precess(raDeg: number, decDeg: number, jd: number, sign: number): [number, number] {
  const years = ((jd - 2451545) / 365.25) * sign;
  const decTan = Math.tan(Math.max(-85, Math.min(85, decDeg)) * DEG);
  return [
    wrap(raDeg + (years * (3.075 + 1.336 * sin(raDeg) * decTan) * 15) / 3600),
    decDeg + (years * 20.04 * cos(raDeg)) / 3600,
  ];
}

function getAxes(latitudeDeg: number) {
  return [
    [0, -sin(latitudeDeg), cos(latitudeDeg)],
    [-1, 0, 0],
    [0, cos(latitudeDeg), sin(latitudeDeg)],
  ];
}

function getSiderealTime(jd: number, longitudeDeg: number) {
  return wrap(280.46061837 + 360.98564736629 * (jd - 2451545) + longitudeDeg);
}

function skyToEnu(
  raDeg: number,
  decDeg: number,
  jd: number,
  latitudeDeg: number,
  longitudeDeg: number
) {
  const [ra, dec] = precess(raDeg, decDeg, jd, 1);
  const hourAngle = getSiderealTime(jd, longitudeDeg) - ra;
  const [meridian, west, pole] = getAxes(latitudeDeg);
  return [0, 1, 2].map(
    (index) =>
      cos(dec) * cos(hourAngle) * meridian[index] +
      cos(dec) * sin(hourAngle) * west[index] +
      sin(dec) * pole[index]
  );
}

function enuToSky(
  vector: number[],
  jd: number,
  latitudeDeg: number,
  longitudeDeg: number
): [number, number] {
  const [meridian, west, pole] = getAxes(latitudeDeg);
  const hourAngle = Math.atan2(dot(vector, west), dot(vector, meridian)) / DEG;
  const dec = Math.asin(Math.max(-1, Math.min(1, dot(vector, pole)))) / DEG;
  return precess(wrap(getSiderealTime(jd, longitudeDeg) - hourAngle), dec, jd, -1);
}

export function initSkyTracker(aladin: AladinInstance): SkyTrackerController {
  const box = aladin.aladinDiv;
  if (!box) {
    throw new Error('Aladin Lite did not expose its existing map container.');
  }

  let context: SkyTrackerContext = {
    location: { name: '', latitude: 0, longitude: 0, elevationM: 0 },
    observationTime: new Date(),
    speed: 1,
  };
  let anchorTimeMs = context.observationTime.getTime();
  let anchorPerfMs = performance.now();
  let lockedDirection: number[] | null = null;
  let trackingEnabled = false;
  let gyroActive = false;
  let dragging = false;
  let rafId = 0;
  let lastTrackDraw = 0;

  const julianDate = (timeMs: number) => timeMs / 86_400_000 + 2440587.5;
  const currentTimeMs = () =>
    anchorTimeMs + (performance.now() - anchorPerfMs) * context.speed;

  const captureCurrentView = () => {
    if (!trackingEnabled) return;
    const timeMs = currentTimeMs();
    const [raDeg, decDeg] = aladin.getRaDec();
    if (!Number.isFinite(raDeg) || !Number.isFinite(decDeg)) return;
    lockedDirection = skyToEnu(
      raDeg,
      decDeg,
      julianDate(timeMs),
      context.location.latitude,
      context.location.longitude
    );
  };

  const updateTrackedView = (timeMs: number) => {
    if (!lockedDirection) {
      captureCurrentView();
      if (!lockedDirection) return;
    }

    const jd = julianDate(timeMs);
    const [raDeg, decDeg] = enuToSky(
      lockedDirection,
      jd,
      context.location.latitude,
      context.location.longitude
    );
    const zenith = [0, 0, 1];
    const up = zenith.map((value, index) => value - lockedDirection![2] * lockedDirection![index]);
    const upLength = Math.hypot(...up) || 1;
    const [upRa, upDec] = enuToSky(
      up.map((value) => value / upLength),
      jd,
      context.location.latitude,
      context.location.longitude
    );
    const positionAngle =
      Math.atan2(
        sin(upRa - raDeg) * cos(upDec),
        cos(decDeg) * sin(upDec) - sin(decDeg) * cos(upDec) * cos(upRa - raDeg)
      ) / DEG;

    aladin.gotoRaDec(raDeg, decDeg);
    aladin.setRotation(positionAngle);
  };

  const stopLoopIfIdle = () => {
    if (trackingEnabled || !rafId) return;
    cancelAnimationFrame(rafId);
    rafId = 0;
  };

  const tick = (now: number) => {
    rafId = 0;
    const timeMs = currentTimeMs();

    if (trackingEnabled && !gyroActive && !dragging && now - lastTrackDraw >= 100) {
      lastTrackDraw = now;
      updateTrackedView(timeMs);
    }
    if (trackingEnabled) {
      rafId = requestAnimationFrame(tick);
    }
  };

  const schedule = () => {
    if (!rafId && trackingEnabled) {
      rafId = requestAnimationFrame(tick);
    }
  };

  const onPointerDown = () => {
    dragging = true;
  };
  const onPointerUp = () => {
    if (!dragging) return;
    dragging = false;
    if (trackingEnabled && !gyroActive) captureCurrentView();
  };
  const onPointerCancel = () => {
    if (!dragging) return;
    dragging = false;
    if (trackingEnabled && !gyroActive) captureCurrentView();
  };
  const onWheel = () => {
    if (trackingEnabled && !gyroActive) captureCurrentView();
  };

  box.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);
  box.addEventListener('wheel', onWheel, { passive: true });

  return {
    setContext(next) {
      const previousTimeMs = currentTimeMs();
      const locationChanged =
        context.location.latitude !== next.location.latitude ||
        context.location.longitude !== next.location.longitude;
      anchorTimeMs =
        context.observationTime.getTime() === next.observationTime.getTime()
          ? previousTimeMs
          : next.observationTime.getTime();
      anchorPerfMs = performance.now();
      context = next;
      if (locationChanged && trackingEnabled && !gyroActive) captureCurrentView();
      schedule();
    },
    setTrackingEnabled(enabled) {
      if (trackingEnabled === enabled) return;
      trackingEnabled = enabled;
      if (enabled) captureCurrentView();
      else lockedDirection = null;
      schedule();
      stopLoopIfIdle();
    },
    setGyroActive(active) {
      const wasActive = gyroActive;
      gyroActive = active;
      if (wasActive && !active && trackingEnabled) {
        schedule();
        updateTrackedView(currentTimeMs());
      }
    },
    captureCurrentView,
    destroy() {
      if (rafId) cancelAnimationFrame(rafId);
      box.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      box.removeEventListener('wheel', onWheel);
    },
  };
}
