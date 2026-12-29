import type {
  CameraCategory,
  CameraProfile,
  OpticProfile,
  OpticType,
  PhoneLensRole,
  PhoneProfile,
} from '../types/astro';
import {
  buildNormalizedCacheKey,
  classifyDeviceMatches,
  isExactDeviceMatch,
  parseDeviceName,
  splitBrandAndModelSmart,
  type GearKind,
  type MatchStatus,
} from './gearMatcher.ts';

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

export type OnlineGearResult = OnlineCameraResult | OnlinePhoneResult | OnlineOpticResult;

export interface GearFetchOptions {
  signal?: AbortSignal;
  /** When the user clicked a specific candidate from a list, validate strictly against this exact device name. */
  expectedTitle?: string;
}

export interface GearFetchResponse<T extends OnlineGearResult> {
  status: MatchStatus;
  query: string;
  normalizedKey: string;
  exactMatches: T[];
  suggestions: T[];
  fromCache: boolean;
}

interface CacheEntry<T extends OnlineGearResult> {
  key: string;
  sourceTitle: string;
  items: T[];
  savedAt: number;
}

const CACHE_STORAGE_KEY = 'skyfov_gear_cache_v2';
const LEGACY_CACHE_KEYS = ['skyfov_gear_cache_v1', 'skyfov_online_cache'];
const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const memoryCache = new Map<string, CacheEntry<OnlineGearResult>>();

function hasLocalStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

function readCacheStore(): Record<string, CacheEntry<OnlineGearResult>> {
  if (!hasLocalStorage()) return {};
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, CacheEntry<OnlineGearResult>>)
      : {};
  } catch {
    return {};
  }
}

function writeCacheStore(store: Record<string, CacheEntry<OnlineGearResult>>): void {
  if (!hasLocalStorage()) return;
  try {
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota or privacy-mode storage errors
  }
}

/**
 * Purges legacy caches and removes any entry whose stored sourceTitle
 * does not strictly match the normalized cache key.
 */
export function purgeInvalidGearCache(): void {
  for (const legacyKey of LEGACY_CACHE_KEYS) {
    if (hasLocalStorage()) {
      try {
        localStorage.removeItem(legacyKey);
      } catch {
        // ignore
      }
    }
  }

  // Validate in-memory cache
  for (const [key, entry] of memoryCache.entries()) {
    const valid = isCacheEntryValid(key, entry);
    if (!valid) memoryCache.delete(key);
  }

  // Validate persistent cache
  if (!hasLocalStorage()) return;
  const store = readCacheStore();
  let dirty = false;
  for (const [key, entry] of Object.entries(store)) {
    if (!isCacheEntryValid(key, entry)) {
      delete store[key];
      dirty = true;
    }
  }
  if (dirty) writeCacheStore(store);
}

function isCacheEntryValid(key: string, entry: CacheEntry<OnlineGearResult> | undefined): boolean {
  if (!entry || entry.key !== key || !Array.isArray(entry.items) || entry.items.length === 0) {
    return false;
  }
  if (Date.now() - entry.savedAt > CACHE_TTL_MS) return false;

  const parts = key.split(':');
  if (parts.length !== 3) return false;
  const [, brand, modelSlug] = parts;
  if (!brand || brand === 'unknown' || !modelSlug) return false;

  const reconstructedQuery = `${brand} ${modelSlug.replace(/-/g, ' ')}`;
  // Every cached item MUST pass strict identity validation against the cache key
  return entry.items.every((item) => isExactDeviceMatch(reconstructedQuery, item.sourceTitle));
}

function getCachedExact<T extends OnlineGearResult>(
  key: string,
  query: string
): T[] | null {
  let entry = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (!entry && hasLocalStorage()) {
    const store = readCacheStore();
    entry = store[key] as CacheEntry<T> | undefined;
    if (entry) memoryCache.set(key, entry);
  }

  if (!entry) return null;

  if (!isCacheEntryValid(key, entry) || !entry.items.every((item) => isExactDeviceMatch(query, item.sourceTitle))) {
    // Reject and evict wrongly cached entry immediately
    memoryCache.delete(key);
    if (hasLocalStorage()) {
      const store = readCacheStore();
      delete store[key];
      writeCacheStore(store);
    }
    return null;
  }

  return entry.items;
}

function setCachedExact<T extends OnlineGearResult>(
  key: string,
  query: string,
  items: T[]
): void {
  if (items.length === 0) return;
  const sourceTitle = items[0].sourceTitle;
  // Never cache unless every item strictly matches the normalized device ID and query
  if (!items.every((item) => isExactDeviceMatch(query, item.sourceTitle))) return;

  const entry: CacheEntry<T> = {
    key,
    sourceTitle,
    items,
    savedAt: Date.now(),
  };
  memoryCache.set(key, entry);
  if (hasLocalStorage()) {
    const store = readCacheStore();
    store[key] = entry;
    writeCacheStore(store);
  }
}

export function clearGearCacheForTesting(): void {
  memoryCache.clear();
  if (hasLocalStorage()) {
    try {
      localStorage.removeItem(CACHE_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

// Run cleanup eagerly on module load
purgeInvalidGearCache();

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
  const { brand, model } = splitBrandAndModelSmart(title);

  return {
    id: `online-cam-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    brand: brand || 'Unknown',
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

  const { brand, model } = splitBrandAndModelSmart(title);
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
      brand: brand || 'Unknown',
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

  const { brand, model } = splitBrandAndModelSmart(title);

  return {
    id: `online-optic-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    brand: brand || 'Unknown',
    model,
    type,
    focalLengthMm,
    minFocalMm,
    maxFocalMm,
    maxAperture,
    isCustom: true,
  };
}

interface WikiPage {
  pageid: number;
  title: string;
  wikitext: string;
  url: string;
}

async function fetchWikipediaPages(
  deviceQuery: string,
  suffix: string,
  signal?: AbortSignal
): Promise<WikiPage[]> {
  const pageIds = new Set<number>();

  // 1. Exact title lookup (handles redirects cleanly without losing exact pages to unrelated search hits)
  const titleUrl = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
    deviceQuery
  )}&redirects=1&format=json&origin=*`;

  // 2. Full-text search for candidates / disambiguations / missing-brand queries
  const searchTerm = suffix ? `${deviceQuery} ${suffix}` : deviceQuery;
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    searchTerm
  )}&srlimit=6&format=json&origin=*`;

  const [titleRes, searchRes] = await Promise.all([
    fetch(titleUrl, { signal }),
    fetch(searchUrl, { signal }),
  ]);

  if (titleRes.ok) {
    const titleJson = (await titleRes.json()) as {
      query?: { pages?: Record<string, { pageid?: number; missing?: string }> };
    };
    for (const p of Object.values(titleJson.query?.pages ?? {})) {
      if (p.pageid && p.pageid > 0 && p.missing === undefined) {
        pageIds.add(p.pageid);
      }
    }
  }

  if (!searchRes.ok) {
    throw new Error(`Wikipedia search failed (${searchRes.status})`);
  }
  const searchJson = (await searchRes.json()) as {
    query?: { search?: Array<{ pageid: number; title: string }> };
  };
  for (const hit of searchJson.query?.search ?? []) {
    if (hit.pageid > 0) pageIds.add(hit.pageid);
  }

  if (pageIds.size === 0) return [];

  const idsParam = Array.from(pageIds).slice(0, 8).join('|');
  const contentUrl = `https://en.wikipedia.org/w/api.php?action=query&pageids=${idsParam}&prop=revisions&rvprop=content&rvslots=main&format=json&origin=*`;
  const contentRes = await fetch(contentUrl, { signal });
  if (!contentRes.ok) {
    throw new Error(`Wikipedia fetch failed (${contentRes.status})`);
  }
  const contentJson = (await contentRes.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          pageid: number;
          title: string;
          revisions?: Array<{ slots?: { main?: { '*'?: string } } }>;
        }
      >;
    };
  };

  const pages = Object.values(contentJson.query?.pages ?? {});
  return pages
    .map((p) => ({
      pageid: p.pageid,
      title: p.title,
      wikitext: p.revisions?.[0]?.slots?.main?.['*'] ?? '',
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
    }))
    .filter((p) => p.wikitext.length > 0);
}

function validateAndClassify<T extends OnlineGearResult>(
  kind: GearKind,
  query: string,
  items: T[],
  expectedTitle?: string
): GearFetchResponse<T> {
  const targetQuery = expectedTitle?.trim() || query.trim();
  const normalizedKey = buildNormalizedCacheKey(kind, targetQuery);

  const classified = classifyDeviceMatches(
    targetQuery,
    items.map((item) => ({
      item,
      name: item.sourceTitle,
    }))
  );

  // Double-check every exact match in code against brand + model + variant tokens
  const parsedQuery = parseDeviceName(targetQuery);
  const verifiedExact = parsedQuery.brand
    ? classified.exactMatches.filter((item) => isExactDeviceMatch(targetQuery, item.sourceTitle))
    : classified.exactMatches;

  // Group multi-lens phone modules of the SAME sourceTitle as 1 distinct device
  const uniqueExactTitles = new Set(verifiedExact.map((i) => i.sourceTitle));

  let status: MatchStatus = 'not_found';
  if (!parsedQuery.brand && verifiedExact.length > 0) {
    status = 'ambiguous';
  } else if (uniqueExactTitles.size === 1) {
    status = 'exact';
  } else if (uniqueExactTitles.size > 1) {
    status = 'ambiguous';
  } else {
    status = 'not_found';
  }

  // Only cache strictly verified exact single-device matches with a known brand
  if (status === 'exact' && parsedQuery.brand && verifiedExact.length > 0) {
    setCachedExact(normalizedKey, targetQuery, verifiedExact);
  }

  return {
    status,
    query: query.trim(),
    normalizedKey,
    exactMatches: verifiedExact,
    suggestions: classified.suggestions,
    fromCache: false,
  };
}

export async function fetchOnlineCameras(
  query: string,
  options: GearFetchOptions = {}
): Promise<GearFetchResponse<OnlineCameraResult>> {
  const trimmed = (options.expectedTitle ?? query).trim();
  const normalizedKey = buildNormalizedCacheKey('camera', trimmed);
  const parsed = parseDeviceName(trimmed);

  if (parsed.brand) {
    const cached = getCachedExact<OnlineCameraResult>(normalizedKey, trimmed);
    if (cached) {
      return {
        status: 'exact',
        query: query.trim(),
        normalizedKey,
        exactMatches: cached,
        suggestions: [],
        fromCache: true,
      };
    }
  }

  const pages = await fetchWikipediaPages(trimmed, 'camera', options.signal);
  const results: OnlineCameraResult[] = [];
  for (const page of pages) {
    const profile = parseCameraFromWikitext(page.title, page.wikitext);
    if (profile) {
      results.push({ profile, sourceTitle: page.title, sourceUrl: page.url });
    }
  }
  return validateAndClassify('camera', query, results, options.expectedTitle);
}

export async function fetchOnlinePhones(
  query: string,
  options: GearFetchOptions = {}
): Promise<GearFetchResponse<OnlinePhoneResult>> {
  const trimmed = (options.expectedTitle ?? query).trim();
  const normalizedKey = buildNormalizedCacheKey('phone', trimmed);
  const parsed = parseDeviceName(trimmed);

  if (parsed.brand) {
    const cached = getCachedExact<OnlinePhoneResult>(normalizedKey, trimmed);
    if (cached) {
      return {
        status: 'exact',
        query: query.trim(),
        normalizedKey,
        exactMatches: cached,
        suggestions: [],
        fromCache: true,
      };
    }
  }

  const pages = await fetchWikipediaPages(trimmed, 'smartphone', options.signal);
  const results: OnlinePhoneResult[] = [];
  for (const page of pages) {
    const profiles = parsePhonesFromWikitext(page.title, page.wikitext);
    for (const profile of profiles) {
      results.push({ profile, sourceTitle: page.title, sourceUrl: page.url });
    }
  }
  return validateAndClassify('phone', query, results, options.expectedTitle);
}

export async function fetchOnlineOptics(
  query: string,
  options: GearFetchOptions = {}
): Promise<GearFetchResponse<OnlineOpticResult>> {
  const trimmed = (options.expectedTitle ?? query).trim();
  const normalizedKey = buildNormalizedCacheKey('optic', trimmed);
  const parsed = parseDeviceName(trimmed);

  if (parsed.brand) {
    const cached = getCachedExact<OnlineOpticResult>(normalizedKey, trimmed);
    if (cached) {
      return {
        status: 'exact',
        query: query.trim(),
        normalizedKey,
        exactMatches: cached,
        suggestions: [],
        fromCache: true,
      };
    }
  }

  const pages = await fetchWikipediaPages(trimmed, 'lens OR telescope', options.signal);
  const results: OnlineOpticResult[] = [];
  for (const page of pages) {
    const profile = parseOpticFromWikitext(page.title, page.wikitext);
    if (profile) {
      results.push({ profile, sourceTitle: page.title, sourceUrl: page.url });
    }
  }
  return validateAndClassify('optic', query, results, options.expectedTitle);
}
