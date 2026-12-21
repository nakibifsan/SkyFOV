import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getMaxPossibleAltitudeDeg,
  isTargetVisibleFromLocation,
} from '../src/utils/ephemeris.ts';

test('Bangladesh (23.81° N) hides Tarantula Nebula (-69.1° Dec) and shows M42 (-5.39° Dec)', () => {
  const dhaka = { latitude: 23.8103 };
  const tarantula = { decDeg: -69.1 };
  const m42 = { decDeg: -5.3911 };
  const m31 = { decDeg: 41.2687 };

  assert.equal(isTargetVisibleFromLocation(tarantula, dhaka), false);
  assert.ok(getMaxPossibleAltitudeDeg(dhaka.latitude, tarantula.decDeg) < 0);

  assert.equal(isTargetVisibleFromLocation(m42, dhaka), true);
  assert.ok(getMaxPossibleAltitudeDeg(dhaka.latitude, m42.decDeg) > 60);

  assert.equal(isTargetVisibleFromLocation(m31, dhaka), true);
});
