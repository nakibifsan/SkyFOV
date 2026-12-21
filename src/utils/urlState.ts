import type { SetupConfig } from '../types/astro';

export interface UrlSyncState {
  targetId?: string;
  raDeg?: number;
  decDeg?: number;
  surveyId?: string;
  setup1?: Partial<SetupConfig>;
  compareEnabled?: boolean;
  setup2?: Partial<SetupConfig>;
  nightRed?: boolean;
}

export function parseUrlState(): UrlSyncState {
  const params = new URLSearchParams(window.location.search);
  const state: UrlSyncState = {};

  const target = params.get('target');
  if (target) state.targetId = target;

  const ra = params.get('ra');
  const dec = params.get('dec');
  if (ra && dec) {
    const raNum = Number.parseFloat(ra);
    const decNum = Number.parseFloat(dec);
    if (Number.isFinite(raNum) && Number.isFinite(decNum)) {
      state.raDeg = raNum;
      state.decDeg = decNum;
    }
  }

  const survey = params.get('survey');
  if (survey) state.surveyId = survey;

  const mode = params.get('mode');
  const cam = params.get('cam');
  const phone = params.get('phone');
  const lens = params.get('lens');
  const pa = params.get('pa');
  const mod = params.get('mod');
  const mosaic = params.get('mosaic');
  const overlap = params.get('overlap');
  const zoom = params.get('zoom');

  const setup1: Partial<SetupConfig> = {};
  if (mode === 'camera' || mode === 'phone') setup1.mode = mode;
  if (cam) setup1.cameraId = cam;
  if (phone) setup1.phoneId = phone;
  if (lens) setup1.opticId = lens;
  if (pa && Number.isFinite(Number.parseFloat(pa))) setup1.paDeg = Number.parseFloat(pa);
  if (mod && Number.isFinite(Number.parseFloat(mod))) setup1.modifierFactor = Number.parseFloat(mod);
  if (zoom && Number.isFinite(Number.parseFloat(zoom))) setup1.zoomFocalMm = Number.parseFloat(zoom);
  if (overlap && Number.isFinite(Number.parseFloat(overlap))) setup1.mosaicOverlapPct = Number.parseFloat(overlap);
  if (mosaic && /^\d+x\d+$/.test(mosaic)) {
    const [c, r] = mosaic.split('x').map((n) => Number.parseInt(n, 10));
    if (c >= 1 && r >= 1) {
      setup1.mosaicCols = c;
      setup1.mosaicRows = r;
    }
  }

  if (Object.keys(setup1).length > 0) {
    state.setup1 = setup1;
  }

  if (params.get('cmp') === '1') {
    state.compareEnabled = true;
    const setup2: Partial<SetupConfig> = {};
    const c2Mode = params.get('mode2');
    const c2Cam = params.get('cam2');
    const c2Phone = params.get('phone2');
    const c2Lens = params.get('lens2');
    const c2Pa = params.get('pa2');
    if (c2Mode === 'camera' || c2Mode === 'phone') setup2.mode = c2Mode;
    if (c2Cam) setup2.cameraId = c2Cam;
    if (c2Phone) setup2.phoneId = c2Phone;
    if (c2Lens) setup2.opticId = c2Lens;
    if (c2Pa && Number.isFinite(Number.parseFloat(c2Pa))) setup2.paDeg = Number.parseFloat(c2Pa);
    state.setup2 = setup2;
  }

  if (params.get('red') === '1') {
    state.nightRed = true;
  }

  return state;
}

export function buildShareUrl(
  targetId: string,
  raDeg: number,
  decDeg: number,
  surveyId: string,
  setup1: SetupConfig,
  compareEnabled: boolean,
  setup2: SetupConfig,
  nightRed: boolean
): string {
  const params = new URLSearchParams();
  params.set('target', targetId);
  params.set('ra', raDeg.toFixed(4));
  params.set('dec', decDeg.toFixed(4));
  params.set('survey', surveyId);
  params.set('mode', setup1.mode);

  if (setup1.mode === 'camera') {
    params.set('cam', setup1.cameraId);
    params.set('lens', setup1.opticId);
    if (setup1.zoomFocalMm) params.set('zoom', String(setup1.zoomFocalMm));
  } else {
    params.set('phone', setup1.phoneId);
  }

  if (setup1.paDeg !== 0) params.set('pa', String(Math.round(setup1.paDeg)));
  if (setup1.modifierFactor !== 1) params.set('mod', String(setup1.modifierFactor));
  if (setup1.mosaicCols > 1 || setup1.mosaicRows > 1) {
    params.set('mosaic', `${setup1.mosaicCols}x${setup1.mosaicRows}`);
    params.set('overlap', String(setup1.mosaicOverlapPct));
  }

  if (compareEnabled) {
    params.set('cmp', '1');
    params.set('mode2', setup2.mode);
    if (setup2.mode === 'camera') {
      params.set('cam2', setup2.cameraId);
      params.set('lens2', setup2.opticId);
    } else {
      params.set('phone2', setup2.phoneId);
    }
    if (setup2.paDeg !== 0) params.set('pa2', String(Math.round(setup2.paDeg)));
  }

  if (nightRed) params.set('red', '1');

  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?${params.toString()}`;
}
