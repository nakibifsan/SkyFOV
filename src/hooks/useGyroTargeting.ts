import { useCallback, useEffect, useRef, useState } from 'react';
import {
  altAzToRaDec,
  deviceOrientationToAltAz,
  lerpAngleDeg,
  normalizeDeg360,
  shortestAngleDeltaDeg,
} from '../utils/gyroMath';
import { getHorizCoords } from '../utils/ephemeris';
import type { ObserverLocation } from '../types/astro';

export interface GyroState {
  active: boolean;
  frozen: boolean;
  syncPa: boolean;
  permissionError: string | null;
  azimuthDeg: number;
  altitudeDeg: number;
  rollDeg: number;
  raDeg: number;
  decDeg: number;
  azOffsetDeg: number;
  altOffsetDeg: number;
  hasSignal: boolean;
}

interface UseGyroTargetingOptions {
  location: ObserverLocation;
  onUpdateSky: (raDeg: number, decDeg: number, rollDeg?: number) => void;
}

type OrientationEventWithWebkit = DeviceOrientationEvent & {
  webkitCompassHeading?: number;
};

type DeviceOrientationCtor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  const so = window.screen?.orientation?.angle;
  if (typeof so === 'number' && Number.isFinite(so)) return so;
  const legacy = (window as unknown as { orientation?: number }).orientation;
  return typeof legacy === 'number' && Number.isFinite(legacy) ? legacy : 0;
}

export function useGyroTargeting({ location, onUpdateSky }: UseGyroTargetingOptions) {
  const [state, setState] = useState<GyroState>({
    active: false,
    frozen: false,
    syncPa: false,
    permissionError: null,
    azimuthDeg: 180,
    altitudeDeg: 45,
    rollDeg: 0,
    raDeg: 83.8221,
    decDeg: -5.3911,
    azOffsetDeg: 0,
    altOffsetDeg: 0,
    hasSignal: false,
  });

  const activeRef = useRef(state.active);
  const frozenRef = useRef(state.frozen);
  const syncPaRef = useRef(state.syncPa);
  const locationRef = useRef(location);
  const onUpdateSkyRef = useRef(onUpdateSky);
  const offsetRef = useRef({ az: 0, alt: 0 });
  const rawRef = useRef<{ az: number; alt: number } | null>(null);
  const targetRawRef = useRef<{ az: number; alt: number; roll: number } | null>(null);
  const smoothRef = useRef<{ az: number; alt: number; roll: number } | null>(null);
  const usingAbsoluteRef = useRef(false);

  activeRef.current = state.active;
  frozenRef.current = state.frozen;
  syncPaRef.current = state.syncPa;
  locationRef.current = location;
  onUpdateSkyRef.current = onUpdateSky;

  const stop = useCallback(() => {
    setState((s) => ({ ...s, active: false, frozen: false, hasSignal: false }));
    smoothRef.current = null;
    rawRef.current = null;
    usingAbsoluteRef.current = false;
  }, []);

  const toggleGyro = useCallback(async () => {
    if (activeRef.current) {
      stop();
      return;
    }

    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      setState((s) => ({
        ...s,
        permissionError: 'Device orientation sensor is not supported on this device.',
      }));
      return;
    }

    const ctor = DeviceOrientationEvent as DeviceOrientationCtor;
    if (typeof ctor.requestPermission === 'function') {
      try {
        const res = await ctor.requestPermission();
        if (res !== 'granted') {
          setState((s) => ({
            ...s,
            permissionError: 'Motion sensor permission denied.',
          }));
          return;
        }
      } catch {
        setState((s) => ({
          ...s,
          permissionError: 'Could not request motion sensor permission (requires HTTPS).',
        }));
        return;
      }
    }

    setState((s) => ({
      ...s,
      active: true,
      frozen: false,
      permissionError: null,
      hasSignal: false,
    }));
  }, [stop]);

  const toggleFreeze = useCallback(() => {
    setState((s) => ({ ...s, frozen: !s.frozen }));
  }, []);

  const toggleSyncPa = useCallback(() => {
    setState((s) => ({ ...s, syncPa: !s.syncPa }));
  }, []);

  const syncToTarget = useCallback((targetRaDeg: number, targetDecDeg: number) => {
    if (!rawRef.current) return false;
    const expected = getHorizCoords(
      targetRaDeg,
      targetDecDeg,
      locationRef.current,
      new Date()
    );
    const nextAzOffset = shortestAngleDeltaDeg(rawRef.current.az, expected.azimuthDeg);
    const nextAltOffset = expected.altitudeDeg - rawRef.current.alt;
    offsetRef.current = { az: nextAzOffset, alt: nextAltOffset };
    smoothRef.current = {
      az: expected.azimuthDeg,
      alt: expected.altitudeDeg,
      roll: smoothRef.current?.roll ?? 0,
    };
    setState((s) => ({
      ...s,
      azOffsetDeg: nextAzOffset,
      altOffsetDeg: nextAltOffset,
      azimuthDeg: expected.azimuthDeg,
      altitudeDeg: expected.altitudeDeg,
      raDeg: targetRaDeg,
      decDeg: targetDecDeg,
    }));
    onUpdateSkyRef.current(
      targetRaDeg,
      targetDecDeg,
      syncPaRef.current ? smoothRef.current.roll : undefined
    );
    return true;
  }, []);

  const resetCalibration = useCallback(() => {
    offsetRef.current = { az: 0, alt: 0 };
    setState((s) => ({ ...s, azOffsetDeg: 0, altOffsetDeg: 0 }));
  }, []);

  useEffect(() => {
    if (!state.active) return;

    const handleOrientation = (ev: Event, isAbsolute: boolean) => {
      if (!activeRef.current) return;
      if (isAbsolute) usingAbsoluteRef.current = true;
      if (!isAbsolute && usingAbsoluteRef.current) return;

      const e = ev as OrientationEventWithWebkit;
      if (e.beta === null || e.gamma === null || e.alpha === null) return;

      const screenAngle = getScreenOrientationAngle();
      const raw = deviceOrientationToAltAz(e.alpha, e.beta, e.gamma, screenAngle, 0, 0);

      // Prefer iOS webkitCompassHeading when available for North reference
      let rawAz = raw.azimuthDeg;
      if (
        !isAbsolute &&
        typeof e.webkitCompassHeading === 'number' &&
        Number.isFinite(e.webkitCompassHeading)
      ) {
        // Compute current device-up azimuth delta so pitch/roll stays accurate while anchored to compass
        const headingAz = normalizeDeg360(e.webkitCompassHeading);
        const alphaOffset = shortestAngleDeltaDeg(e.alpha, 360 - headingAz);
        rawAz = normalizeDeg360(raw.azimuthDeg + alphaOffset);
      }

      rawRef.current = { az: rawAz, alt: raw.altitudeDeg };
      targetRawRef.current = {
        az: normalizeDeg360(rawAz + offsetRef.current.az),
        alt: Math.max(-90, Math.min(90, raw.altitudeDeg + offsetRef.current.alt)),
        roll: raw.rollDeg,
      };
    };

    const onAbs = (ev: Event) => handleOrientation(ev, true);
    const onRel = (ev: Event) => handleOrientation(ev, false);

    window.addEventListener('deviceorientationabsolute', onAbs, true);
    window.addEventListener('deviceorientation', onRel, true);

    // 120Hz / native-refresh-rate RAF loop with frame-rate-independent exponential damping
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!activeRef.current || frozenRef.current || !targetRawRef.current) return;

      const t = targetRawRef.current;
      const alphaFilter = 1 - Math.exp(-dt * 14);

      if (!smoothRef.current) {
        smoothRef.current = { az: t.az, alt: t.alt, roll: t.roll };
      } else {
        smoothRef.current = {
          az: lerpAngleDeg(smoothRef.current.az, t.az, alphaFilter),
          alt: smoothRef.current.alt + (t.alt - smoothRef.current.alt) * alphaFilter,
          roll: lerpAngleDeg(smoothRef.current.roll, t.roll, alphaFilter),
        };
      }

      const eq = altAzToRaDec(
        smoothRef.current.alt,
        smoothRef.current.az,
        locationRef.current,
        new Date()
      );

      setState((s) => ({
        ...s,
        hasSignal: true,
        azimuthDeg: smoothRef.current!.az,
        altitudeDeg: smoothRef.current!.alt,
        rollDeg: smoothRef.current!.roll,
        raDeg: eq.raDeg,
        decDeg: eq.decDeg,
      }));

      onUpdateSkyRef.current(
        eq.raDeg,
        eq.decDeg,
        syncPaRef.current ? smoothRef.current.roll : undefined
      );
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('deviceorientationabsolute', onAbs, true);
      window.removeEventListener('deviceorientation', onRel, true);
    };
  }, [state.active]);

  return {
    gyro: state,
    toggleGyro,
    stopGyro: stop,
    toggleFreeze,
    toggleSyncPa,
    syncToTarget,
    resetCalibration,
  };
}
