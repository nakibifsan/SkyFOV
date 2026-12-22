import type {
  CameraProfile,
  ComputedAstroStats,
  FramingFitStatus,
  OpticProfile,
  PhoneProfile,
  SamplingStatus,
  SetupConfig,
  SkyTarget,
} from '../types/astro';

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

/**
 * Computes single-axis Field of View in degrees using rectilinear pinhole formula:
 * FOV = 2 * arctan(sensorMm / (2 * focalLengthMm)) * (180 / pi)
 */
export function computeFovDeg(sensorMm: number, focalLengthMm: number): number {
  if (sensorMm <= 0 || focalLengthMm <= 0) return 0;
  return 2 * Math.atan(sensorMm / (2 * focalLengthMm)) * RAD_TO_DEG;
}

/**
 * Computes image scale in arcseconds per pixel:
 * Scale = 206.265 * pixelPitchUm / focalLengthMm
 */
export function computeImageScale(pixelPitchUm: number, focalLengthMm: number): number {
  if (pixelPitchUm <= 0 || focalLengthMm <= 0) return 0;
  return (206.265 * pixelPitchUm) / focalLengthMm;
}

/**
 * Evaluates sampling quality against typical 1.5" - 3.0" atmospheric seeing.
 */
export function evaluateSampling(scaleArcsecPx: number): SamplingStatus {
  if (scaleArcsecPx > 2.5) return 'under-sampled';
  if (scaleArcsecPx < 0.7) return 'over-sampled';
  return 'well-sampled';
}

/**
 * Computes NPF Rule (more accurate for modern high-res sensors) and classic 500 Rule
 * for maximum untracked shutter speed in seconds.
 * NPF = (35 * aperture + 30 * pixelPitchUm) / effectiveFocalMm
 */
export function computeUntrackedShutter(
  aperture: number,
  pixelPitchUm: number,
  effectiveFocalMm: number,
  cropFactorFor500Rule = 1
): { npfSec: number; rule500Sec: number } {
  if (effectiveFocalMm <= 0) return { npfSec: 0, rule500Sec: 0 };
  const npfSec = (35 * aperture + 30 * pixelPitchUm) / effectiveFocalMm;
  const rule500Sec = 500 / (effectiveFocalMm * cropFactorFor500Rule);
  return { npfSec, rule500Sec };
}

/**
 * Computes mosaic total FOV in degrees given single-panel FOV, grid, and overlap %.
 */
export function computeMosaicFovDeg(
  singleFovDeg: number,
  panels: number,
  overlapPct: number
): number {
  if (panels <= 1) return singleFovDeg;
  const stepFactor = Math.max(0.1, 1 - overlapPct / 100);
  return singleFovDeg * (1 + (panels - 1) * stepFactor);
}

/**
 * Evaluates how well a target fits inside the framed FOV.
 */
export function evaluateFramingFit(
  targetWarcmin: number,
  targetHarcmin: number,
  fovWDeg: number,
  fovHDeg: number
): { status: FramingFitStatus; coveragePct: number } {
  const fovWArcmin = fovWDeg * 60;
  const fovHArcmin = fovHDeg * 60;
  if (fovWArcmin <= 0 || fovHArcmin <= 0 || targetWarcmin <= 0) {
    return { status: 'fits-comfortably', coveragePct: 0 };
  }

  const targetMax = Math.max(targetWarcmin, targetHarcmin);
  const targetMin = Math.min(targetWarcmin, targetHarcmin);
  const fovMax = Math.max(fovWArcmin, fovHArcmin);
  const fovMin = Math.min(fovWArcmin, fovHArcmin);

  const ratioMax = targetMax / fovMax;
  const ratioMin = targetMin / fovMin;
  const worstRatio = Math.max(ratioMax, ratioMin);
  const coveragePct = Math.min(999, Math.round(worstRatio * 100));

  if (worstRatio > 1.25) {
    return { status: 'needs-mosaic', coveragePct };
  }
  if (worstRatio > 0.98) {
    return { status: 'clips', coveragePct };
  }
  if (worstRatio > 0.72) {
    return { status: 'tight-fit', coveragePct };
  }
  if (worstRatio < 0.06) {
    return { status: 'very-small', coveragePct };
  }
  return { status: 'fits-comfortably', coveragePct };
}

/**
 * Computes all astrophotography statistics for a given setup and target.
 */
export function computeAstroStats(
  setup: SetupConfig,
  camera: CameraProfile | undefined,
  phone: PhoneProfile | undefined,
  optic: OpticProfile | undefined,
  target: SkyTarget
): ComputedAstroStats {
  const modifier = setup.modifierFactor > 0 ? setup.modifierFactor : 1;

  let sensorWidthMm = 36;
  let sensorHeightMm = 24;
  let resolutionX = 6000;
  let resolutionY = 4000;
  let pixelPitchUm = 3.76;
  let baseFocalMm = 200;
  let baseAperture = 4.0;

  if (setup.mode === 'phone' && phone) {
    sensorWidthMm = phone.sensorWidthMm;
    sensorHeightMm = phone.sensorHeightMm;
    resolutionX = phone.resolutionX;
    resolutionY = phone.resolutionY;
    pixelPitchUm = phone.pixelPitchUm;
    baseFocalMm = phone.actualFocalLengthMm;
    baseAperture = phone.maxAperture;
  } else if (camera) {
    sensorWidthMm = camera.sensorWidthMm;
    sensorHeightMm = camera.sensorHeightMm;
    resolutionX = camera.resolutionX;
    resolutionY = camera.resolutionY;
    pixelPitchUm = camera.pixelPitchUm;
    if (optic) {
      baseFocalMm =
        optic.type === 'Zoom Lens' && setup.zoomFocalMm
          ? setup.zoomFocalMm
          : optic.focalLengthMm;
      baseAperture = setup.apertureOverride ?? optic.maxAperture;
    }
  }

  const effectiveFocalMm = baseFocalMm * modifier;
  const effectiveAperture = baseAperture * modifier;

  const singleFovWDeg = computeFovDeg(sensorWidthMm, effectiveFocalMm);
  const singleFovHDeg = computeFovDeg(sensorHeightMm, effectiveFocalMm);

  const mosaicFovWDeg = computeMosaicFovDeg(
    singleFovWDeg,
    setup.mosaicCols,
    setup.mosaicOverlapPct
  );
  const mosaicFovHDeg = computeMosaicFovDeg(
    singleFovHDeg,
    setup.mosaicRows,
    setup.mosaicOverlapPct
  );

  const imageScaleArcsecPx = computeImageScale(pixelPitchUm, effectiveFocalMm);
  const samplingStatus = evaluateSampling(imageScaleArcsecPx);

  const sensorDiagMm = Math.hypot(sensorWidthMm, sensorHeightMm);
  const fullFrameDiagMm = Math.hypot(36, 24);
  const cropFactor = sensorDiagMm > 0 ? fullFrameDiagMm / sensorDiagMm : 1;

  const { npfSec, rule500Sec } = computeUntrackedShutter(
    effectiveAperture,
    pixelPitchUm,
    effectiveFocalMm,
    cropFactor
  );

  const { status: framingFit, coveragePct: framingCoveragePct } = evaluateFramingFit(
    target.sizeArcminW,
    target.sizeArcminH,
    mosaicFovWDeg,
    mosaicFovHDeg
  );

  return {
    effectiveFocalMm,
    effectiveAperture,
    sensorWidthMm,
    sensorHeightMm,
    resolutionX,
    resolutionY,
    pixelPitchUm,
    singleFovWDeg,
    singleFovHDeg,
    mosaicFovWDeg,
    mosaicFovHDeg,
    imageScaleArcsecPx,
    samplingStatus,
    npfRuleSec: npfSec,
    rule500Sec,
    framingFit,
    framingCoveragePct,
  };
}

/**
 * Formats an angular size in degrees nicely (deg or arcmin).
 */
export function formatAngle(deg: number): string {
  if (deg >= 1) {
    return `${deg.toFixed(2)}°`;
  }
  const arcmin = deg * 60;
  if (arcmin >= 1) {
    return `${arcmin.toFixed(1)}'`;
  }
  return `${(arcmin * 60).toFixed(0)}"`;
}

/**
 * Formats RA in degrees to HHh MMm SSs.
 */
export function formatRa(raDeg: number): string {
  const norm = ((raDeg % 360) + 360) % 360;
  const totalHours = norm / 15;
  const h = Math.floor(totalHours);
  const mFloat = (totalHours - h) * 60;
  const m = Math.floor(mFloat);
  const s = (mFloat - m) * 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${s.toFixed(1).padStart(4, '0')}s`;
}

/**
 * Formats Dec in degrees to +DD° MM' SS".
 */
export function formatDec(decDeg: number): string {
  const sign = decDeg >= 0 ? '+' : '-';
  const abs = Math.abs(decDeg);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  const m = Math.floor(mFloat);
  const s = (mFloat - m) * 60;
  return `${sign}${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}' ${s.toFixed(0).padStart(2, '0')}"`;
}

/**
 * Unprojects tangent-plane coordinates (xi, eta) in radians around (ra0Deg, dec0Deg)
 * back to celestial [raDeg, decDeg].
 */
function gnomonicUnproject(
  ra0Deg: number,
  dec0Deg: number,
  xi: number,
  eta: number
): [number, number] {
  const ra0 = ra0Deg * DEG_TO_RAD;
  const dec0 = dec0Deg * DEG_TO_RAD;
  const rho = Math.hypot(xi, eta);
  if (rho < 1e-12) {
    return [((ra0Deg % 360) + 360) % 360, dec0Deg];
  }
  const c = Math.atan(rho);
  const sinC = Math.sin(c);
  const cosC = Math.cos(c);
  const sinDec0 = Math.sin(dec0);
  const cosDec0 = Math.cos(dec0);

  const dec = Math.asin(
    Math.max(-1, Math.min(1, cosC * sinDec0 + (eta * sinC * cosDec0) / rho))
  );
  const ra =
    ra0 + Math.atan2(xi * sinC, rho * cosDec0 * cosC - eta * sinDec0 * sinC);

  const raDeg = ((ra * RAD_TO_DEG) % 360 + 360) % 360;
  const decDeg = dec * RAD_TO_DEG;
  return [raDeg, decDeg];
}

/**
 * Generates closed polygon vertices [raDeg, decDeg][] for each panel in a mosaic grid
 * centered at (raDeg, decDeg) with given single-panel FOV, PA, grid, and overlap %.
 */
export function computeMosaicPolygons(
  raDeg: number,
  decDeg: number,
  singleFovWDeg: number,
  singleFovHDeg: number,
  paDeg: number,
  cols: number,
  rows: number,
  overlapPct: number
): [number, number][][] {
  // Clamp single-panel FOV to < 155 deg for tangent-plane projection stability
  const clampedW = Math.min(155, Math.max(0.01, singleFovWDeg));
  const clampedH = Math.min(155, Math.max(0.01, singleFovHDeg));

  const halfW = Math.tan((clampedW * DEG_TO_RAD) / 2);
  const halfH = Math.tan((clampedH * DEG_TO_RAD) / 2);
  const stepFactor = Math.max(0.1, 1 - overlapPct / 100);

  const stepX = 2 * halfW * stepFactor;
  const stepY = 2 * halfH * stepFactor;

  const paRad = paDeg * DEG_TO_RAD;
  const cosPa = Math.cos(paRad);
  const sinPa = Math.sin(paRad);

  const polygons: [number, number][][] = [];

  // Subdivide edges along the tangent plane for wide/ultrawide FOVs so projected
  // borders stay accurate and do not distort or clip on Aladin Lite's STG view.
  const maxSingleFov = Math.max(clampedW, clampedH);
  const segsPerEdge = maxSingleFov > 15 ? Math.min(24, Math.max(4, Math.ceil(maxSingleFov / 6))) : 1;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = (c - (cols - 1) / 2) * stepX;
      const cy = (r - (rows - 1) / 2) * stepY;

      const corners: [number, number][] = [
        [cx - halfW, cy - halfH],
        [cx + halfW, cy - halfH],
        [cx + halfW, cy + halfH],
        [cx - halfW, cy + halfH],
      ];

      const localPoints: [number, number][] = [];
      for (let e = 0; e < 4; e++) {
        const [x0, y0] = corners[e];
        const [x1, y1] = corners[(e + 1) % 4];
        for (let s = 0; s < segsPerEdge; s++) {
          const t = s / segsPerEdge;
          localPoints.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
        }
      }
      // Close polygon back to the first vertex
      localPoints.push(corners[0]);

      const skyCorners = localPoints.map(([lx, ly]) => {
        const xi = lx * cosPa + ly * sinPa;
        const eta = -lx * sinPa + ly * cosPa;
        return gnomonicUnproject(raDeg, decDeg, xi, eta);
      });

      polygons.push(skyCorners);
    }
  }

  return polygons;
}
