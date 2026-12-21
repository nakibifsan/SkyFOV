import type { ObserverLocation, SurveyOption } from '../types/astro';

export const SKY_SURVEYS: SurveyOption[] = [
  {
    id: 'dss2',
    label: 'DSS2 Color (Full-Sky Optical)',
    shortLabel: 'DSS2',
    hipsId: 'P/DSS2/color',
    wavelength: 'Optical',
  },
  {
    id: 'mellinger',
    label: 'Mellinger All-Sky (Wide Optical)',
    shortLabel: 'Mellinger',
    hipsId: 'P/Mellinger/color',
    wavelength: 'Optical',
  },
  {
    id: 'halpha',
    label: 'Finkbeiner H-Alpha (Emission Nebulae)',
    shortLabel: 'H-Alpha',
    hipsId: 'P/Finkbeiner',
    wavelength: 'H-Alpha',
  },
];

export const PRESET_LOCATIONS: ObserverLocation[] = [
  { name: 'Atacama Desert, Chile', latitude: -23.0234, longitude: -67.7538, elevationM: 2400 },
  { name: 'Mauna Kea, Hawaii', latitude: 19.8207, longitude: -155.4681, elevationM: 4205 },
  { name: 'Flagstaff, Arizona', latitude: 35.1983, longitude: -111.6513, elevationM: 2106 },
  { name: 'La Palma, Canary Islands', latitude: 28.7636, longitude: -17.8947, elevationM: 2396 },
  { name: 'London, UK', latitude: 51.5072, longitude: -0.1276, elevationM: 25 },
  { name: 'New York, USA', latitude: 40.7128, longitude: -74.006, elevationM: 10 },
  { name: 'Tokyo, Japan', latitude: 35.6762, longitude: 139.6503, elevationM: 40 },
  { name: 'Dhaka, Bangladesh', latitude: 23.8103, longitude: 90.4125, elevationM: 10 },
  { name: 'Sydney, Australia', latitude: -33.8688, longitude: 151.2093, elevationM: 20 },
];
