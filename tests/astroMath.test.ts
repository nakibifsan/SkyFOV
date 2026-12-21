import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeAstroStats,
  computeFovDeg,
  computeImageScale,
  computeMosaicPolygons,
  computeUntrackedShutter,
  evaluateFramingFit,
} from '../src/utils/astroMath.ts';
import type { CameraProfile, OpticProfile, SetupConfig, SkyTarget } from '../src/types/astro.ts';

test('computeFovDeg matches full-frame 50mm standard FOV', () => {
  // 36mm sensor on 50mm lens = 2 * atan(36 / 100) * 180/pi = ~39.60 deg
  const fovW = computeFovDeg(36, 50);
  assert.ok(Math.abs(fovW - 39.5978) < 0.01);
});

test('computeImageScale matches ZWO ASI2600MC on RedCat 51 (250mm)', () => {
  // 206.265 * 3.76 / 250 = 3.102 "/px
  const scale = computeImageScale(3.76, 250);
  assert.ok(Math.abs(scale - 3.102) < 0.01);
});

test('computeUntrackedShutter calculates NPF and 500 rule', () => {
  const { npfSec, rule500Sec } = computeUntrackedShutter(1.8, 3.76, 20, 1);
  // NPF = (35*1.8 + 30*3.76) / 20 = (63 + 112.8) / 20 = 8.79s
  assert.ok(Math.abs(npfSec - 8.79) < 0.01);
  assert.ok(Math.abs(rule500Sec - 25) < 0.01);
});

test('computeMosaicPolygons generates 2x2 grid with 4 closed 5-point polygons', () => {
  const polys = computeMosaicPolygons(83.8221, -5.3911, 2.0, 1.5, 45, 2, 2, 15);
  assert.equal(polys.length, 4);
  for (const poly of polys) {
    assert.equal(poly.length, 5);
    assert.deepEqual(poly[0], poly[4]);
  }
});

test('evaluateFramingFit detects when M31 needs mosaic on small sensor', () => {
  const fit = evaluateFramingFit(178, 63, 1.5, 1.0);
  assert.equal(fit.status, 'needs-mosaic');
});

test('computeAstroStats integrates camera + optic + reducer', () => {
  const cam: CameraProfile = {
    id: 'zwo-asi2600mc',
    brand: 'ZWO',
    model: 'ASI2600MC Pro',
    category: 'Dedicated Astro',
    sensorWidthMm: 23.5,
    sensorHeightMm: 15.7,
    resolutionX: 6248,
    resolutionY: 4176,
    pixelPitchUm: 3.76,
    colorType: 'OSC',
  };
  const optic: OpticProfile = {
    id: 'askar-fra400',
    brand: 'Askar',
    model: 'FRA400',
    type: 'Astrograph',
    focalLengthMm: 400,
    maxAperture: 5.6,
  };
  const setup: SetupConfig = {
    mode: 'camera',
    cameraId: cam.id,
    phoneId: '',
    opticId: optic.id,
    modifierFactor: 0.7,
    mosaicCols: 1,
    mosaicRows: 1,
    mosaicOverlapPct: 15,
    paDeg: 0,
  };
  const target: SkyTarget = {
    id: 'M42',
    name: 'M42',
    catalog: 'Messier',
    type: 'Emission Nebula',
    raDeg: 83.8221,
    decDeg: -5.3911,
    sizeArcminW: 85,
    sizeArcminH: 60,
  };
  const stats = computeAstroStats(setup, cam, undefined, optic, target);
  assert.equal(stats.effectiveFocalMm, 280);
  assert.ok(Math.abs(stats.singleFovWDeg - 4.806) < 0.05);
});
