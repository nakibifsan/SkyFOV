import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  parseCameraFromWikitext,
  parseOpticFromWikitext,
  parsePhonesFromWikitext,
} from '../src/utils/gearFetcher.ts';

test('parseCameraFromWikitext extracts full-frame camera specs', () => {
  const wiki = `
{{Infobox camera
| camera_name = Canon EOS R1
| type = Mirrorless interchangeable-lens camera
| sensor_size = 36 × 24 mm (Full-frame)
| res = 6000 × 4000 (24.2 megapixels)
}}`;
  const cam = parseCameraFromWikitext('Canon EOS R1', wiki);
  assert.ok(cam);
  assert.equal(cam.brand, 'Canon');
  assert.equal(cam.model, 'EOS R1');
  assert.equal(cam.category, 'Full Frame');
  assert.equal(cam.sensorWidthMm, 36);
  assert.equal(cam.sensorHeightMm, 24);
  assert.equal(cam.resolutionX, 6000);
  assert.equal(cam.resolutionY, 4000);
  assert.equal(cam.pixelPitchUm, 6);
});

test('parsePhonesFromWikitext extracts multi-lens smartphone modules', () => {
  const wiki = `
{{Infobox mobile phone
| name = Google Pixel 9 Pro
| rear_camera = 50 MP, f/1.68, 25 mm (wide), 1/1.31"
48 MP, f/2.8, 113 mm (periscope telephoto), 1/2.55"
48 MP, f/1.7, (ultrawide), 1/2.55"
}}`;
  const phones = parsePhonesFromWikitext('Google Pixel 9 Pro', wiki);
  assert.equal(phones.length, 3);
  assert.equal(phones[0].lensRole, 'Main');
  assert.equal(phones[0].sensorWidthMm, 9.6);
  assert.equal(phones[1].lensRole, 'Periscope 5x');
  assert.equal(phones[1].equivFocalLengthMm, 113);
  assert.equal(phones[2].lensRole, 'Ultrawide');
});

test('parseOpticFromWikitext extracts zoom lens focal range and aperture', () => {
  const wiki = `
{{Infobox photographic lens
| name = Sony FE 70-200mm f/2.8 GM OSS II
| flength = 70–200 mm
| aperture = f/2.8
}}`;
  const optic = parseOpticFromWikitext('Sony FE 70-200mm f/2.8 GM OSS II', wiki);
  assert.ok(optic);
  assert.equal(optic.brand, 'Sony');
  assert.equal(optic.type, 'Zoom Lens');
  assert.equal(optic.minFocalMm, 70);
  assert.equal(optic.maxFocalMm, 200);
  assert.equal(optic.maxAperture, 2.8);
});
