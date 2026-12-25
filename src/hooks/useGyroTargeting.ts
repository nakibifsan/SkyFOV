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

export type GyroSensorSource = 'absolute' | 'webkit-compass' | 'relative';

export interface GyroState {
  active: boolean;
  frozen: boolean;
  syncPa: boolean;
  source: GyroSensorSource;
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
  observationTime: Date;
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

export function useGyroTargeting({
  location,
  observationTime,
  onUpdateSky,
}: UseGyroTargetingOptions) {
  const [state, setState] = useState<GyroState>({
    active: false,
    frozen: false,
    syncPa: false,
    source: 'relative',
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
  const observationTimeRef = useRef(observationTime);
  const onUpdateSkyRef = useRef(onUpdateSky);
  const offsetRef = useRef({ az: 0, alt: 0 });
  const headingOffsetRef = useRef<number | null>(null);
  const lastRollRef = useRef(0);
  const rawRef = useRef<{ az: number; alt: number } | null>(null);
  const targetRawRef = useRef<{ az: number; alt: number; roll: number } | null>(null);
  const smoothRef = useRef<{ az: number; alt: number; roll: number } | null>(null);
  const usingAbsoluteRef = useRef(false);
  const sourceRef = useRef<GyroSensorSource>('relative');
  const lastUiSyncRef = useRef(0);

  activeRef.current = state.active;
  frozenRef.current = state.frozen;
  syncPaRef.current = state.syncPa;
  locationRef.current = location;
  observationTimeRef.current = observationTime;
  onUpdateSkyRef.current = onUpdateSky;

  const stop = useCallback(() => {
    setState((s) => ({
      ...s,
      active: false,
      frozen: false,
      hasSignal: false,
      source: 'relative',
    }));
    smoothRef.current = null;
    rawRef.current = null;
    targetRawRef.current = null;
    headingOffsetRef.current = null;
    usingAbsoluteRef.current = false;
    sourceRef.current = 'relative';
  }, []);

  const toggleGyro = useCallback(async () => {
    if (activeRef.current) {
      stop();
      return;
    }

    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      setState((s) => ({
        ...s,
        permissionError: 'No Gyro Found',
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
            permissionError: 'Permission Denied',
          }));
          return;
        }
      } catch {
        setState((s) => ({
          ...s,
          permissionError: 'Permission Denied',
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

  const pauseGyro = useCallback(() => {
    if (!activeRef.current || frozenRef.current) return;
    setState((s) => (s.active && !s.frozen ? { ...s, frozen: true } : s));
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
      observationTimeRef.current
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
    headingOffsetRef.current = null;
    setState((s) => ({ ...s, azOffsetDeg: 0, altOffsetDeg: 0 }));
  }, []);

  useEffect(() => {
    if (!state.active) return;

    const handleOrientation = (ev: Event, isAbsolute: boolean) => {
      if (!activeRef.current) return;
      if (isAbsolute && !usingAbsoluteRef.current) {
        usingAbsoluteRef.current = true;
        // Clear relative anchor when upgrading to absolute True North sensor
        if (sourceRef.current === 'relative') {
          offsetRef.current = { az: 0, alt: 0 };
          headingOffsetRef.current = null;
          setState((s) => ({
            ...s,
            source: 'absolute',
            azOffsetDeg: 0,
            altOffsetDeg: 0,
          }));
        } else {
          setState((s) => ({ ...s, source: 'absolute' }));
        }
        sourceRef.current = 'absolute';
      }
      if (!isAbsolute && usingAbsoluteRef.current) return;

      const e = ev as OrientationEventWithWebkit;
      if (e.beta === null || e.gamma === null || e.alpha === null) return;

      const screenAngle = getScreenOrientationAngle();
      const raw = deviceOrientationToAltAz(
        e.alpha,
        e.beta,
        e.gamma,
        screenAngle,
        0,
        0,
        lastRollRef.current
      );
      lastRollRef.current = raw.rollDeg;

      // Prefer iOS webkitCompassHeading when available for North reference
      let rawAz = raw.azimuthDeg;
      let nextSource: GyroSensorSource = isAbsolute ? 'absolute' : 'relative';

      if (
        !isAbsolute &&
        typeof e.webkitCompassHeading === 'number' &&
        Number.isFinite(e.webkitCompassHeading)
      ) {
        nextSource = 'webkit-compass';
        const headingAz = normalizeDeg360(e.webkitCompassHeading);
        const absBeta = Math.abs(e.beta);
        // Anchor headingOffset cleanly only when 15° <= |beta| <= 75° (or before first anchor)
        if (
          headingOffsetRef.current === null ||
          (absBeta >= 15 && absBeta <= 75)
        ) {
          headingOffsetRef.current = shortestAngleDeltaDeg(e.alpha, 360 - headingAz);
        }
        rawAz = normalizeDeg360(raw.azimuthDeg + headingOffsetRef.current);
      }

      if (sourceRef.current !== nextSource) {
        sourceRef.current = nextSource;
        setState((s) => (s.source === nextSource ? s : { ...s, source: nextSource }));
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
        observationTimeRef.current
      );

      // Update sky canvas at native refresh rate, but throttle React HUD state
      // to ~6.5fps (150ms) so UI panels/sheets animate without 60Hz re-render jitter.
      if (now - lastUiSyncRef.current >= 150) {
        lastUiSyncRef.current = now;
        const nextAz = smoothRef.current.az;
        const nextAlt = smoothRef.current.alt;
        const nextRoll = smoothRef.current.roll;
        setState((s) => ({
          ...s,
          hasSignal: true,
          azimuthDeg: nextAz,
          altitudeDeg: nextAlt,
          rollDeg: nextRoll,
          raDeg: eq.raDeg,
          decDeg: eq.decDeg,
        }));
      }

      onUpdateSkyRef.current(
        eq.raDeg,
        eq.decDeg,
        syncPaRef.current ? smoothRef.current.roll : undefined
      );
    };

    rafId = requestAnimationFrame(tick);

    // If no sensor event arrives within 2s, report sensor not found and turn back off
    const signalTimeoutId = window.setTimeout(() => {
      if (activeRef.current && !rawRef.current) {
        setState((s) => ({
          ...s,
          active: false,
          frozen: false,
          hasSignal: false,
          permissionError: 'No Gyro Found',
        }));
      }
    }, 2000);

    return () => {
      window.clearTimeout(signalTimeoutId);
      cancelAnimationFrame(rafId);
      window.removeEventListener('deviceorientationabsolute', onAbs, true);
      window.removeEventListener('deviceorientation', onRel, true);
    };
  }, [state.active]);

  // Auto-clear permission/sensor error after 3.5s so the button returns to Paused
  useEffect(() => {
    if (!state.permissionError) return;
    const id = window.setTimeout(() => {
      setState((s) => (s.permissionError ? { ...s, permissionError: null } : s));
    }, 3500);
    return () => window.clearTimeout(id);
  }, [state.permissionError]);

  return {
    gyro: state,
    toggleGyro,
    stopGyro: stop,
    toggleFreeze,
    pauseGyro,
    toggleSyncPa,
    syncToTarget,
    resetCalibration,
  };
}
