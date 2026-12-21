import type {
  CameraCategory,
  CameraProfile,
  OpticProfile,
  OpticType,
  PhoneLensRole,
  PhoneProfile,
} from '../types/astro';

export interface OnlineCameraResult {
  profile: CameraProfile;
  sourceTitle: string;
  sourceUrl: string;
}

export interface OnlinePhoneResult {
  profile: PhoneProfile;
  sourceTitle: string;
  sourceUrl: string;
}

export interface OnlineOpticResult {
  profile: OpticProfile;
  sourceTitle: string;
  sourceUrl: string;
}

const SENSOR_FORMAT_DIMENSIONS: Array<{ pattern: RegExp; w: number; h: number; category: CameraCategory }> = [
  { pattern: /medium\s*format|43\.8|44\s*[x×]\s*33/i, w: 43.8, h: 32.9, category: 'Medium Format' },
  { pattern: /full[\s-]*frame|36\s*[x×]\s*24|35\.9\s*[x×]\s*23\.9|35\s*mm/i, w: 36.0, h: 24.0, category: 'Full Frame' },
  { pattern: /aps-c|23\.5\s*[x×]\s*15\.6|23\.6\s*[x×]\s*15\.6|22\.3\s*[x×]\s*14\.9|dx/i, w: 23.5, h: 15.7, category: 'APS-C' },
  { pattern: /micro\s*four\s*thirds|m4\/3|mft|17\.3\s*[x×]\s*13|17\.4\s*[x×]\s*13/i, w: 17.3, h: 13.0, category: 'Micro 4/3' },
];

const PHONE_SENSOR_FORMATS: Array<{ pattern: RegExp; w: number; h: number }> = [
  { pattern: /1\/1\.1[24]?\s*["″]?/i, w: 11.4, h: 8.5 },
  { pattern: /1\/1\.2[0-9]?\s*["″]?/i, w: 9.8, h: 7.35 },
  { pattern: /1\/1\.3[0-9]?\s*["″]?/i, w: 9.6, h: 7.2 },
  { pattern: /1\/1\.4[0-9]?\s*["″]?/i, w: 9.0, h: 6.75 },
  { pattern: /1\/1\.5[0-9]?\s*["″]?/i, w: 8.2, h: 6.15 },
  { pattern: /1\/1\.6[0-9]?\s*["″]?/i, w: 7.8, h: 5.85 },
  { pattern: /1\/1\.7[0-9]?\s*["″]?/i, w: 7.6, h: 5.7 },
  { pattern: /1\/1\.9[0-9]?\s*["″]?/i, w: 6.8, h: 5.1 },
  { pattern: /1\/2\.0\s*["″]?/i, w: 6.4, h: 4.8 },
  { pattern: /1\/2\.3\s*["″]?/i, w: 6.17, h: 4.55 },
  { pattern: /1\/2\.5[0-9]?\s*["″]?/i, w: 5.6, h: 4.2 },
  { pattern: /1\/2\.7[0-9]?\s*["″]?/i, w: 5.2, h: 3.9 },
  { pattern: /1\/3(\.0|\.1|\.2)?\s*["″]?/i, w: 4.8, h: 3.6 },
  { pattern: /1\/3\.4\s*["″]?|1\/3\.6\s*["″]?/i, w: 4.4, h: 3.3 },
  { pattern: /(?<![/.0-9])1(?:\.0)?\s*(?:["″]|-inch|inch)/i, w: 13.1, h: 9.8 },
];

function cleanWikitext(raw: string): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<ref[^/]*\/>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/\{\{cvt\|([^|}]+)\|([^|}]+)[^}]*\}\}/gi, '$1 $2')
    .replace(/\{\{convert\|([^|}]+)\|([^|}]+)[^}]*\}\}/gi, '$1 $2')
    .replace(/\{\{nowrap\|([^}]+)\}\}/gi, '$1')
    .replace(/&times;|×/g, 'x')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

export function extractInfoboxFields(wikitext: string): Record<string, string> {
  const fields: Record<string, string> = {};
  const lines = wikitext.split('\n');
  let currentKey: string | null = null;
  let currentVal = '';

  for (const line of lines) {
    const match = line.match(/^\s*\|\s*([a-zA-Z0-9_ -]+?)\s*=\s*(.*)$/);
    if (match) {
      if (currentKey) {
        fields[currentKey] = cleanWikitext(currentVal);
      }
      currentKey = match[1].trim().toLowerCase().replace(/[\s-]+/g, '_');
      currentVal = match[2];
    } else if (currentKey && !line.trim().startsWith('}}')) {
      if (line.trim().startsWith('{{Infobox')) continue;
      currentVal += '\n' + line;
    } else if (line.trim().startsWith('}}') && currentKey) {
      fields[currentKey] = cleanWikitext(currentVal);
      currentKey = null;
      currentVal = '';
    }
  }
  if (currentKey) {
    fields[currentKey] = cleanWikitext(currentVal);
  }
  return fields;
}

function splitBrandAndModel(title: string): { brand: string; model: string } {
  const clean = title.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  const knownBrands = [
    'Canon',
    'Nikon',
    'Sony',
    'Fujifilm',
    'OM System',
    'Olympus',
    'Panasonic',
    'Leica',
    'Hasselblad',
    'Pentax',
    'Sigma',
    'Tamron',
    'Samyang',
    'Rokinon',
    'Laowa',
    'Viltrox',
    'Zeiss',
    'Apple',
    'Samsung',
    'Google',
    'Xiaomi',
    'Vivo',
    'OPPO',
    'OnePlus',
    'Huawei',
    'Honor',
    'ZWO',
    'Celestron',
    'Meade',
    'Sky-Watcher',
    'Takahashi',
    'William Optics',
  ];
  for (const b of knownBrands) {
    if (clean.toLowerCase().startsWith(b.toLowerCase() + ' ')) {
      return { brand: b, model: clean.slice(b.length).trim() };
    }
  }
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return { brand: parts[0], model: parts.slice(1).join(' ') };
  }
  return { brand: 'Custom', model: clean };
}

export function parseCameraFromWikitext(
  title: string,
  wikitext: string
): CameraProfile | null {
  const fields = extractInfoboxFields(wikitext);
  const sensorRaw = fields.sensor_size || fields.sensor || fields.sensor_type || '';
  const resRaw = fields.res || fields.resolution || fields.max_res || '';
  const allText = `${sensorRaw} ${resRaw} ${fields.type || ''}`;

  if (!sensorRaw && !resRaw) return null;

  let sensorWidthMm = 0;
  let sensorHeightMm = 0;
  let category: CameraCategory = 'APS-C';

  // Try explicit "W x H mm"
  const dimMatch = sensorRaw.match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*mm/i);
  if (dimMatch) {
    sensorWidthMm = Number.parseFloat(dimMatch[1]);
    sensorHeightMm = Number.parseFloat(dimMatch[2]);
    if (sensorWidthMm >= 40) category = 'Medium Format';
    else if (sensorWidthMm >= 34) category = 'Full Frame';
    else if (sensorWidthMm >= 20) category = 'APS-C';
    else if (sensorWidthMm >= 16) category = 'Micro 4/3';
    else category = 'Dedicated Astro';
  } else {
    for (const fmt of SENSOR_FORMAT_DIMENSIONS) {
      if (fmt.pattern.test(allText)) {
        sensorWidthMm = fmt.w;
        sensorHeightMm = fmt.h;
        category = fmt.category;
        break;
      }
    }
  }

  if (sensorWidthMm <= 0 || sensorHeightMm <= 0) return null;

  let resolutionX = 6000;
  let resolutionY = 4000;
  const resDimMatch = resRaw.match(/(\d{3,5})\s*[x×]\s*(\d{3,5})/);
  if (resDimMatch) {
    resolutionX = Number.parseInt(resDimMatch[1], 10);
    resolutionY = Number.parseInt(resDimMatch[2], 10);
  } else {
    const mpMatch = resRaw.match(/(\d+(?:\.\d+)?)\s*(?:MP|megapixels?)/i);
    if (mpMatch) {
      const mp = Number.parseFloat(mpMatch[1]) * 1_000_000;
      const aspect = sensorWidthMm / sensorHeightMm;
      resolutionY = Math.round(Math.sqrt(mp / aspect));
      resolutionX = Math.round(resolutionY * aspect);
    }
  }

  const pixelPitchUm = Number(((sensorWidthMm * 1000) / resolutionX).toFixed(2));
  const { brand, model } = splitBrandAndModel(title);

  return {
    id: `online-cam-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    brand,
    model,
    category,
    sensorWidthMm,
    sensorHeightMm,
    resolutionX,
    resolutionY,
    pixelPitchUm,
    colorType: /monochrome|mono\b/i.test(allText) ? 'Mono' : 'OSC',
    isCustom: true,
  };
}

export function parsePhonesFromWikitext(
  title: string,
  wikitext: string
): PhoneProfile[] {
  const fields = extractInfoboxFields(wikitext);
  const camText = fields.rear_camera || fields.camera || '';
  if (!camText) return [];

  const { brand, model } = splitBrandAndModel(title);
  const lines = camText
    .split(/\n|;/)
    .map((l) => l.trim())
    .filter((l) => l.length > 5 && /\d+\s*MP|mm|f\//i.test(l));

  const results: PhoneProfile[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const mpMatch = line.match(/(\d+(?:\.\d+)?)\s*MP/i);
    const apMatch = line.match(/f\/(\d+(?:\.\d+)?)/i);
    const mmMatch = line.match(/(\d+(?:\.\d+)?)\s*mm/i);
    if (!mpMatch && !mmMatch) continue;

    let sensorW = 7.6;
    let sensorH = 5.7;
    for (const fmt of PHONE_SENSOR_FORMATS) {
      if (fmt.pattern.test(line)) {
        sensorW = fmt.w;
        sensorH = fmt.h;
        break;
      }
    }

    let lensRole: PhoneLensRole = 'Main';
    if (/ultrawide|ultra-wide|ultra wide/i.test(line)) lensRole = 'Ultrawide';
    else if (/periscope|5x|10x/i.test(line)) lensRole = 'Periscope 5x';
    else if (/3x|telephoto/i.test(line)) lensRole = 'Telephoto 3x';
    else if (/2x/i.test(line)) lensRole = 'Telephoto 2x';

    const equivFocalLengthMm = mmMatch
      ? Number.parseFloat(mmMatch[1])
      : lensRole === 'Ultrawide'
        ? 13
        : lensRole === 'Periscope 5x'
          ? 120
          : lensRole === 'Telephoto 3x'
            ? 75
            : 24;

    // 35mm diagonal = 43.27mm; actualFocal = equiv * (sensorDiag / 43.27)
    const sensorDiag = Math.hypot(sensorW, sensorH);
    const actualFocalLengthMm = Number(
      ((equivFocalLengthMm * sensorDiag) / 43.27).toFixed(2)
    );

    const mp = mpMatch ? Number.parseFloat(mpMatch[1]) * 1_000_000 : 12_000_000;
    const resolutionY = Math.round(Math.sqrt(mp / (4 / 3)));
    const resolutionX = Math.round(resolutionY * (4 / 3));
    const pixelPitchUm = Number(((sensorW * 1000) / resolutionX).toFixed(2));

    results.push({
      id: `online-phone-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${i}`,
      brand,
      model,
      lensRole,
      sensorWidthMm: sensorW,
      sensorHeightMm: sensorH,
      actualFocalLengthMm,
      equivFocalLengthMm,
      maxAperture: apMatch ? Number.parseFloat(apMatch[1]) : 1.8,
      resolutionX,
      resolutionY,
      pixelPitchUm,
      isCustom: true,
    });
  }

  return results;
}

export function parseOpticFromWikitext(
  title: string,
  wikitext: string
): OpticProfile | null {
  const fields = extractInfoboxFields(wikitext);
  const flRaw = fields.flength || fields.focal_length || fields.focallength || '';
  const apRaw = fields.aperture || fields.max_aperture || fields.f_number || fields.focal_ratio || '';
  const diamRaw = fields.diameter || fields.aperture_diameter || '';
  const combined = `${title} ${flRaw} ${apRaw} ${diamRaw} ${fields.type || ''}`;

  // Try focal length from infobox or title (e.g., "70-200mm", "135mm", "400 mm")
  const zoomMatch = (flRaw || title).match(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*mm/i);
  const primeMatch = (flRaw || title).match(/(\d+(?:\.\d+)?)\s*mm/i);

  let focalLengthMm = 0;
  let minFocalMm: number | undefined;
  let maxFocalMm: number | undefined;
  let type: OpticType = 'Prime Lens';

  if (zoomMatch) {
    minFocalMm = Number.parseFloat(zoomMatch[1]);
    maxFocalMm = Number.parseFloat(zoomMatch[2]);
    focalLengthMm = Math.round((minFocalMm + maxFocalMm) / 2);
    type = 'Zoom Lens';
  } else if (primeMatch) {
    focalLengthMm = Number.parseFloat(primeMatch[1]);
  }

  if (focalLengthMm <= 0) return null;

  let maxAperture = 2.8;
  const apMatch = (apRaw || title).match(/f\/(\d+(?:\.\d+)?)/i);
  if (apMatch) {
    maxAperture = Number.parseFloat(apMatch[1]);
  } else if (diamRaw) {
    const dMatch = diamRaw.match(/(\d+(?:\.\d+)?)\s*mm/i);
    if (dMatch) {
      const diamMm = Number.parseFloat(dMatch[1]);
      if (diamMm > 0) {
        maxAperture = Number((focalLengthMm / diamMm).toFixed(1));
      }
    }
  }

  if (/refractor|apochromat|ed\b/i.test(combined)) type = 'Refractor';
  else if (/schmidt|cassegrain|maksutov|sct\b/i.test(combined)) type = 'SCT / Mak';
  else if (/newtonian|reflector|dobson/i.test(combined)) type = 'Reflector / Newt';
  else if (/astrograph|petzval|rasa/i.test(combined)) type = 'Astrograph';

  const { brand, model } = splitBrandAndModel(title);

  return {
    id: `online-optic-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    brand,
    model,
    type,
    focalLengthMm,
    minFocalMm,
    maxFocalMm,
    maxAperture,
    isCustom: true,
  };
}

async function fetchWikipediaPages(searchQuery: string): Promise<Array<{ title: string; wikitext: string; url: string }>> {
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    searchQuery
  )}&srlimit=4&format=json&origin=*`;
  const searchRes = await fetch(searchUrl);
  if (!searchRes.ok) {
    throw new Error(`Wikipedia search failed (${searchRes.status})`);
  }
  const searchJson = (await searchRes.json()) as {
    query?: { search?: Array<{ pageid: number; title: string }> };
  };
  const hits = searchJson.query?.search ?? [];
  if (hits.length === 0) return [];

  const pageIds = hits.map((h) => h.pageid).join('|');
  const contentUrl = `https://en.wikipedia.org/w/api.php?action=query&pageids=${pageIds}&prop=revisions&rvprop=content&rvslots=main&format=json&origin=*`;
  const contentRes = await fetch(contentUrl);
  if (!contentRes.ok) {
    throw new Error(`Wikipedia fetch failed (${contentRes.status})`);
  }
  const contentJson = (await contentRes.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          title: string;
          revisions?: Array<{ slots?: { main?: { '*'?: string } } }>;
        }
      >;
    };
  };

  const pages = Object.values(contentJson.query?.pages ?? {});
  return pages
    .map((p) => ({
      title: p.title,
      wikitext: p.revisions?.[0]?.slots?.main?.['*'] ?? '',
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
    }))
    .filter((p) => p.wikitext.length > 0);
}

export async function fetchOnlineCameras(query: string): Promise<OnlineCameraResult[]> {
  const pages = await fetchWikipediaPages(`${query} camera`);
  const results: OnlineCameraResult[] = [];
  for (const page of pages) {
    const profile = parseCameraFromWikitext(page.title, page.wikitext);
    if (profile) {
      results.push({ profile, sourceTitle: page.title, sourceUrl: page.url });
    }
  }
  return results;
}

export async function fetchOnlinePhones(query: string): Promise<OnlinePhoneResult[]> {
  const pages = await fetchWikipediaPages(`${query} smartphone`);
  const results: OnlinePhoneResult[] = [];
  for (const page of pages) {
    const profiles = parsePhonesFromWikitext(page.title, page.wikitext);
    for (const profile of profiles) {
      results.push({ profile, sourceTitle: page.title, sourceUrl: page.url });
    }
  }
  return results;
}

export async function fetchOnlineOptics(query: string): Promise<OnlineOpticResult[]> {
  const pages = await fetchWikipediaPages(`${query} lens OR telescope`);
  const results: OnlineOpticResult[] = [];
  for (const page of pages) {
    const profile = parseOpticFromWikitext(page.title, page.wikitext);
    if (profile) {
      results.push({ profile, sourceTitle: page.title, sourceUrl: page.url });
    }
  }
  return results;
}
