export type CameraCategory =
  | 'Full Frame'
  | 'APS-C'
  | 'Micro 4/3'
  | 'Medium Format'
  | 'Dedicated Astro';

export type ColorType = 'OSC' | 'Mono';

export interface CameraProfile {
  id: string;
  brand: string;
  model: string;
  category: CameraCategory;
  sensorWidthMm: number;
  sensorHeightMm: number;
  resolutionX: number;
  resolutionY: number;
  pixelPitchUm: number;
  colorType: ColorType;
  isCustom?: boolean;
}

export type PhoneLensRole =
  | 'Ultrawide'
  | 'Main'
  | 'Telephoto 2x'
  | 'Telephoto 3x'
  | 'Periscope 5x'
  | 'Telephoto';

export interface PhoneProfile {
  id: string;
  brand: string;
  model: string;
  lensRole: PhoneLensRole;
  sensorWidthMm: number;
  sensorHeightMm: number;
  actualFocalLengthMm: number;
  equivFocalLengthMm: number;
  maxAperture: number;
  resolutionX: number;
  resolutionY: number;
  pixelPitchUm: number;
  sensorFormat?: string;
  sensorModel?: string;
  megapixels?: number;
  sourceUrl?: string;
  unverified?: boolean;
  unverifiedFields?: string[];
  isCustom?: boolean;
}

export type OpticType =
  | 'Prime Lens'
  | 'Zoom Lens'
  | 'Refractor'
  | 'Reflector / Newt'
  | 'SCT / Mak'
  | 'Astrograph';

export interface OpticProfile {
  id: string;
  brand: string;
  model: string;
  type: OpticType;
  focalLengthMm: number;
  minFocalMm?: number;
  maxFocalMm?: number;
  maxAperture: number;
  isCustom?: boolean;
}

export type TargetCatalog =
  | 'Messier'
  | 'Caldwell'
  | 'NGC'
  | 'IC'
  | 'Sharpless'
  | 'Barnard'
  | 'Sesame';

export type TargetType =
  | 'Galaxy'
  | 'Emission Nebula'
  | 'Reflection Nebula'
  | 'Planetary Nebula'
  | 'Dark Nebula'
  | 'Supernova Remnant'
  | 'Open Cluster'
  | 'Globular Cluster'
  | 'Nebula + Cluster'
  | 'Star / Asterism'
  | 'Deep-Sky Object';

export interface SkyTarget {
  id: string;
  name: string;
  commonName?: string;
  catalog: TargetCatalog;
  type: TargetType;
  raDeg: number;
  decDeg: number;
  sizeArcminW: number;
  sizeArcminH: number;
  magnitude?: number;
  constellation?: string;
  bestSeason?: string;
}

export interface SetupConfig {
  mode: 'camera' | 'phone';
  cameraId: string;
  phoneId: string;
  opticId: string;
  zoomFocalMm?: number;
  modifierFactor: number; // 1.0 = none, 0.7x reducer, 2.0x barlow, etc.
  apertureOverride?: number;
  mosaicCols: number;
  mosaicRows: number;
  mosaicOverlapPct: number;
  paDeg: number; // Position Angle in degrees (0-360)
}

export type SamplingStatus = 'under-sampled' | 'well-sampled' | 'over-sampled';

export type FramingFitStatus = 'fits-comfortably' | 'tight-fit' | 'clips' | 'needs-mosaic' | 'very-small';

export interface ComputedAstroStats {
  effectiveFocalMm: number;
  effectiveAperture: number;
  sensorWidthMm: number;
  sensorHeightMm: number;
  resolutionX: number;
  resolutionY: number;
  pixelPitchUm: number;
  singleFovWDeg: number;
  singleFovHDeg: number;
  mosaicFovWDeg: number;
  mosaicFovHDeg: number;
  imageScaleArcsecPx: number;
  samplingStatus: SamplingStatus;
  npfRuleSec: number;
  rule500Sec: number;
  framingFit: FramingFitStatus;
  framingCoveragePct: number;
}

export interface ObserverLocation {
  name: string;
  latitude: number;
  longitude: number;
  elevationM: number;
}

export interface SurveyOption {
  id: string;
  label: string;
  shortLabel: string;
  hipsId: string;
  wavelength: string;
}
