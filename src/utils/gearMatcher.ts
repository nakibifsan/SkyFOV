export type GearKind = 'camera' | 'phone' | 'optic';

export interface ParsedDeviceName {
  raw: string;
  normalized: string;
  brand: string | null;
  brandDisplay: string | null;
  model: string;
  modelNormalized: string;
  tokens: string[];
  modelTokens: string[];
  variantTokens: string[];
}

export interface MatchCandidate<T> {
  item: T;
  name: string;
  brand?: string;
  model?: string;
}

export type MatchStatus = 'exact' | 'ambiguous' | 'not_found';

export interface MatchResult<T> {
  status: MatchStatus;
  query: ParsedDeviceName;
  exactMatches: T[];
  suggestions: T[];
}

const KNOWN_BRANDS: ReadonlyArray<{ canonical: string; display: string; aliases: string[] }> = [
  { canonical: 'iqoo', display: 'iQOO', aliases: ['iqoo', 'vivo iqoo'] },
  { canonical: 'vivo', display: 'Vivo', aliases: ['vivo'] },
  { canonical: 'nikon', display: 'Nikon', aliases: ['nikon'] },
  { canonical: 'canon', display: 'Canon', aliases: ['canon'] },
  { canonical: 'sony', display: 'Sony', aliases: ['sony'] },
  { canonical: 'fujifilm', display: 'Fujifilm', aliases: ['fujifilm', 'fuji'] },
  { canonical: 'om system', display: 'OM System', aliases: ['om system', 'omsystem'] },
  { canonical: 'olympus', display: 'Olympus', aliases: ['olympus'] },
  { canonical: 'panasonic', display: 'Panasonic', aliases: ['panasonic', 'lumix'] },
  { canonical: 'leica', display: 'Leica', aliases: ['leica'] },
  { canonical: 'hasselblad', display: 'Hasselblad', aliases: ['hasselblad'] },
  { canonical: 'pentax', display: 'Pentax', aliases: ['pentax'] },
  { canonical: 'sigma', display: 'Sigma', aliases: ['sigma'] },
  { canonical: 'tamron', display: 'Tamron', aliases: ['tamron'] },
  { canonical: 'samyang', display: 'Samyang', aliases: ['samyang'] },
  { canonical: 'rokinon', display: 'Rokinon', aliases: ['rokinon'] },
  { canonical: 'laowa', display: 'Laowa', aliases: ['laowa'] },
  { canonical: 'viltrox', display: 'Viltrox', aliases: ['viltrox'] },
  { canonical: 'zeiss', display: 'Zeiss', aliases: ['zeiss', 'carl zeiss'] },
  { canonical: 'apple', display: 'Apple', aliases: ['apple'] },
  { canonical: 'samsung', display: 'Samsung', aliases: ['samsung'] },
  { canonical: 'google', display: 'Google', aliases: ['google'] },
  { canonical: 'xiaomi', display: 'Xiaomi', aliases: ['xiaomi'] },
  { canonical: 'redmi', display: 'Redmi', aliases: ['redmi', 'xiaomi redmi'] },
  { canonical: 'poco', display: 'POCO', aliases: ['poco', 'xiaomi poco'] },
  { canonical: 'oppo', display: 'OPPO', aliases: ['oppo'] },
  { canonical: 'oneplus', display: 'OnePlus', aliases: ['oneplus', 'one plus'] },
  { canonical: 'realme', display: 'Realme', aliases: ['realme'] },
  { canonical: 'huawei', display: 'Huawei', aliases: ['huawei'] },
  { canonical: 'honor', display: 'Honor', aliases: ['honor'] },
  { canonical: 'motorola', display: 'Motorola', aliases: ['motorola', 'moto'] },
  { canonical: 'nothing', display: 'Nothing', aliases: ['nothing'] },
  { canonical: 'asus', display: 'Asus', aliases: ['asus', 'rog'] },
  { canonical: 'nokia', display: 'Nokia', aliases: ['nokia'] },
  { canonical: 'zte', display: 'ZTE', aliases: ['zte'] },
  { canonical: 'nubia', display: 'Nubia', aliases: ['nubia'] },
  { canonical: 'tecno', display: 'Tecno', aliases: ['tecno'] },
  { canonical: 'infinix', display: 'Infinix', aliases: ['infinix'] },
  { canonical: 'meizu', display: 'Meizu', aliases: ['meizu'] },
  { canonical: 'zwo', display: 'ZWO', aliases: ['zwo'] },
  { canonical: 'qhy', display: 'QHY', aliases: ['qhy', 'qhyccd'] },
  { canonical: 'player one', display: 'Player One', aliases: ['player one', 'playerone'] },
  { canonical: 'touptek', display: 'Touptek', aliases: ['touptek'] },
  { canonical: 'svbony', display: 'Svbony', aliases: ['svbony'] },
  { canonical: 'dwarflab', display: 'DWARFLAB', aliases: ['dwarflab'] },
  { canonical: 'celestron', display: 'Celestron', aliases: ['celestron'] },
  { canonical: 'meade', display: 'Meade', aliases: ['meade'] },
  { canonical: 'sky-watcher', display: 'Sky-Watcher', aliases: ['sky-watcher', 'sky watcher', 'skywatcher'] },
  { canonical: 'takahashi', display: 'Takahashi', aliases: ['takahashi'] },
  { canonical: 'william optics', display: 'William Optics', aliases: ['william optics'] },
  { canonical: 'askar', display: 'Askar', aliases: ['askar'] },
  { canonical: 'sharpstar', display: 'SharpStar', aliases: ['sharpstar'] },
];

// Sort longest alias first so "vivo iqoo" matches before "vivo", "om system" before others
const SORTED_BRAND_ALIASES = KNOWN_BRANDS.flatMap((b) =>
  b.aliases.map((alias) => ({
    alias,
    canonical: b.canonical,
    display: b.display,
  }))
).sort((a, b) => b.alias.length - a.alias.length);

const VARIANT_KEYWORDS = new Set([
  'pro',
  'plus',
  'ultra',
  'max',
  'lite',
  'mini',
  'turbo',
  'neo',
  'air',
  'se',
  'fe',
  'gt',
  'pe',
  'x',
  's',
  'c',
  'e',
  't',
  'z',
  'i',
  'ii',
  'iii',
  'iv',
  'v',
  'vi',
  'vii',
  'viii',
  'mark',
  'mk',
  'edition',
  'mono',
  'osc',
]);

// Network/radio suffixes that do not identify a distinct camera/phone variant
const IGNORED_NETWORK_SUFFIXES = new Set(['5g', '4g', 'lte']);

// Parenthetical Wikipedia disambiguators that do not change device identity
const DISAMBIGUATOR_RE = /\(\s*(?:smartphone|mobile\s*phone|phone|camera|digital\s*camera|mirrorless\s*camera|dslr|lens|telescope|camera\s*lens|telephoto\s*lens|zoom\s*lens|prime\s*lens|series|lineup|brand|device|handset|20\d{2}|19\d{2})\s*\)/gi;

export function normalizeText(raw: string): string {
  return raw
    .replace(DISAMBIGUATOR_RE, ' ')
    .replace(/[–—−]/g, '-')
    .replace(/[×]/g, 'x')
    .replace(/['’"″`]/g, '')
    .replace(/[-_]+/g, ' ')
    .replace(/[^a-zA-Z0-9.+/\s]/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(normalized: string): string[] {
  return normalized
    .replace(/\//g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

export function detectBrand(raw: string): { canonical: string; display: string; rest: string } | null {
  const norm = normalizeText(raw);
  for (const entry of SORTED_BRAND_ALIASES) {
    const aliasNorm = normalizeText(entry.alias);
    if (norm === aliasNorm) {
      return { canonical: entry.canonical, display: entry.display, rest: '' };
    }
    if (norm.startsWith(aliasNorm + ' ')) {
      return {
        canonical: entry.canonical,
        display: entry.display,
        rest: norm.slice(aliasNorm.length + 1).trim(),
      };
    }
  }
  return null;
}

export function canonicalizeBrand(rawBrand: string | undefined | null): { canonical: string; display: string } | null {
  if (!rawBrand) return null;
  const norm = normalizeText(rawBrand);
  if (!norm) return null;
  for (const entry of SORTED_BRAND_ALIASES) {
    if (norm === normalizeText(entry.alias)) {
      return { canonical: entry.canonical, display: entry.display };
    }
  }
  return { canonical: norm, display: rawBrand.trim() };
}

export function splitBrandAndModelSmart(title: string): { brand: string; model: string } {
  const cleaned = title.replace(DISAMBIGUATOR_RE, ' ').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const detected = detectBrand(cleaned);
  if (detected && detected.rest) {
    return {
      brand: detected.display,
      model: title
        .replace(DISAMBIGUATOR_RE, ' ')
        .trim()
        .replace(new RegExp(`^(?:${escapeRegExp(detected.display)}|vivo\\s+iqoo)\\s+`, 'i'), '')
        .trim(),
    };
  }
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return { brand: parts[0], model: parts.slice(1).join(' ') };
  }
  return { brand: '', model: cleaned };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeModelToken(token: string): string {
  // Normalize "+" suffix to "plus" token distinction while keeping it distinct from base
  if (token.endsWith('+')) {
    return token.slice(0, -1) + '+';
  }
  return token;
}

export function parseDeviceName(raw: string, explicitBrand?: string): ParsedDeviceName {
  const normalized = normalizeText(raw);
  let brand: string | null = null;
  let brandDisplay: string | null = null;
  let modelNormalized = normalized;

  if (explicitBrand) {
    const canon = canonicalizeBrand(explicitBrand);
    if (canon) {
      brand = canon.canonical;
      brandDisplay = canon.display;
      // Strip brand prefix from model if present
      const bNorm = canon.canonical;
      if (modelNormalized.startsWith(bNorm + ' ')) {
        modelNormalized = modelNormalized.slice(bNorm.length + 1).trim();
      } else if (modelNormalized === bNorm) {
        modelNormalized = '';
      }
      // Handle "iQOO" listed under "Vivo"
      if (bNorm === 'vivo' && modelNormalized.startsWith('iqoo ')) {
        brand = 'iqoo';
        brandDisplay = 'iQOO';
        modelNormalized = modelNormalized.slice(5).trim();
      }
    }
  } else {
    const detected = detectBrand(raw);
    if (detected) {
      brand = detected.canonical;
      brandDisplay = detected.display;
      modelNormalized = detected.rest;
    }
  }

  // Strip non-identifying network suffixes (e.g. "5G", "4G", "LTE") while keeping
  // model/variant tokens like Z9, Z9x, Z9s, Z9 Turbo, Z9 Lite, Pro, Plus, Ultra, II, III intact.
  const modelTokens = tokenize(modelNormalized)
    .map(normalizeModelToken)
    .filter((t) => !IGNORED_NETWORK_SUFFIXES.has(t));
  const variantTokens = modelTokens.filter((t) => VARIANT_KEYWORDS.has(t) || t.endsWith('+'));

  // Treat "iphone" as an implicit Apple brand so "iPhone 16 Pro" resolves cleanly
  if (!brand && modelTokens[0] === 'iphone') {
    brand = 'apple';
    brandDisplay = 'Apple';
  } else if (!brand && modelTokens[0] === 'galaxy') {
    brand = 'samsung';
    brandDisplay = 'Samsung';
  } else if (!brand && modelTokens[0] === 'pixel') {
    brand = 'google';
    brandDisplay = 'Google';
  } else if (!brand && modelTokens[0] === 'eos') {
    brand = 'canon';
    brandDisplay = 'Canon';
  } else if (!brand && (modelTokens[0] === 'lumix')) {
    brand = 'panasonic';
    brandDisplay = 'Panasonic';
  } else if (!brand && modelTokens[0] === 'xperia') {
    brand = 'sony';
    brandDisplay = 'Sony';
  }

  return {
    raw: raw.trim(),
    normalized,
    brand,
    brandDisplay,
    model: modelNormalized,
    modelNormalized: modelTokens.join(' '),
    tokens: tokenize(normalized),
    modelTokens,
    variantTokens,
  };
}

/**
 * Generates normalized model token variants for slash-separated catalog entries
 * like "Z8 / Z9" -> [["z8"], ["z9"]], or "iPhone 16 Pro / Pro Max" -> [["iphone","16","pro"], ["iphone","16","pro","max"]].
 */
function expandSlashAliases(modelRaw: string, brand?: string): ParsedDeviceName[] {
  const cleaned = modelRaw.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned.includes('/')) {
    return [parseDeviceName(cleaned, brand)];
  }
  const parts = cleaned.split('/').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) {
    return [parseDeviceName(cleaned, brand)];
  }
  const firstParsed = parseDeviceName(parts[0], brand);
  const aliases: ParsedDeviceName[] = [firstParsed];
  const firstTokens = firstParsed.modelTokens;

  for (let i = 1; i < parts.length; i++) {
    const partTokens = tokenize(normalizeText(parts[i]));
    if (partTokens.length === 0) continue;
    // Heuristic: "iPhone 16 Pro / Pro Max" -> reuse prefix "iphone 16"
    if (firstTokens.length > partTokens.length && partTokens[0] === firstTokens[firstTokens.length - 1]) {
      const combined = [...firstTokens.slice(0, -1), ...partTokens].join(' ');
      aliases.push(parseDeviceName(combined, brand));
    } else if (firstTokens.length >= 2 && (partTokens[0] === 'pro' || partTokens[0] === 'plus' || /^\d/.test(partTokens[0]))) {
      const prefix = firstTokens.slice(0, firstTokens.length - 1).join(' ');
      aliases.push(parseDeviceName(`${prefix} ${partTokens.join(' ')}`, brand));
    } else {
      aliases.push(parseDeviceName(parts[i], brand));
    }
  }
  return aliases;
}

export function buildNormalizedCacheKey(kind: GearKind, deviceName: string, explicitBrand?: string): string {
  const parsed = parseDeviceName(deviceName, explicitBrand);
  const brandPart = parsed.brand ?? 'unknown';
  const modelPart = parsed.modelTokens.join('-') || parsed.tokens.join('-');
  return `${kind}:${brandPart}:${modelPart}`;
}

export function tokensEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function isExactDeviceMatch(
  queryRaw: string,
  candidateTitle: string,
  candidateBrand?: string
): boolean {
  const q = parseDeviceName(queryRaw);
  if (q.tokens.length === 0) return false;
  // An exact match ALWAYS requires a brand in the query to avoid cross-brand confusion (e.g. "Z9" vs "iQOO Z9" vs "Nikon Z9")
  if (!q.brand) return false;

  const aliases = expandSlashAliases(candidateTitle, candidateBrand);
  for (const c of aliases) {
    if (!c.brand || c.brand !== q.brand) continue;
    if (q.modelTokens.length === 0 || c.modelTokens.length === 0) continue;
    if (tokensEqual(q.modelTokens, c.modelTokens)) {
      return true;
    }
  }
  return false;
}

function isModelOnlyExactMatch(q: ParsedDeviceName, c: ParsedDeviceName): boolean {
  if (q.modelTokens.length === 0 || c.modelTokens.length === 0) return false;
  return tokensEqual(q.modelTokens, c.modelTokens);
}

/**
 * Checks if `candidate` is a related suggestion (same brand or starts with the same base model token,
 * e.g. "iQOO Z9x", "iQOO Z9 Turbo" for query "iQOO Z9", or "Nikon Z8" for "Nikon Z9").
 * Suggestions are NEVER considered exact matches.
 */
function scoreSuggestion(q: ParsedDeviceName, c: ParsedDeviceName): number {
  if (q.modelTokens.length === 0 || c.modelTokens.length === 0) return 0;

  const brandMatches = Boolean(q.brand && c.brand && q.brand === c.brand);
  const brandConflicts = Boolean(q.brand && c.brand && q.brand !== c.brand);

  // Never suggest a completely unrelated brand unless the query omitted the brand
  if (brandConflicts) return 0;

  // Same exact model tokens (e.g. query omitted brand, or different brand)
  if (tokensEqual(q.modelTokens, c.modelTokens)) {
    return brandMatches ? 100 : 80;
  }

  // Exact prefix of model tokens (e.g. "iQOO Z9" -> "iQOO Z9 Turbo", "iQOO Z9 Lite")
  if (
    c.modelTokens.length > q.modelTokens.length &&
    q.modelTokens.every((t, idx) => c.modelTokens[idx] === t)
  ) {
    return brandMatches ? 70 : 50;
  }

  // Glued variant suffix (e.g. "z9" -> "z9x", "z9s")
  const qFirst = q.modelTokens[0];
  const cFirst = c.modelTokens[0];
  if (
    q.modelTokens.length === 1 &&
    cFirst.startsWith(qFirst) &&
    cFirst.length <= qFirst.length + 3 &&
    /^[a-z0-9+]+$/.test(cFirst)
  ) {
    return brandMatches ? 65 : 45;
  }

  // Multi-token partial overlap with same brand (e.g. "Canon EOS R6" -> "Canon EOS R6 Mark II")
  if (brandMatches) {
    let shared = 0;
    for (const qt of q.modelTokens) {
      if (c.modelTokens.includes(qt)) shared++;
    }
    if (shared > 0 && shared >= Math.ceil(q.modelTokens.length * 0.6)) {
      return 30 + shared * 5;
    }
  }

  return 0;
}

export function classifyDeviceMatches<T>(
  queryRaw: string,
  candidates: MatchCandidate<T>[]
): MatchResult<T> {
  const q = parseDeviceName(queryRaw);
  if (q.tokens.length === 0) {
    return { status: 'not_found', query: q, exactMatches: [], suggestions: [] };
  }

  const exactMatches: T[] = [];
  const modelOnlyMatches: T[] = [];
  const scoredSuggestions: Array<{ item: T; score: number }> = [];

  for (const cand of candidates) {
    const aliases = expandSlashAliases(cand.model ?? cand.name, cand.brand);
    let matchedExact = false;
    let matchedModelOnly = false;
    let bestScore = 0;

    for (const parsed of aliases) {
      if (q.brand && parsed.brand === q.brand && tokensEqual(q.modelTokens, parsed.modelTokens)) {
        matchedExact = true;
        break;
      }
      if (!q.brand && isModelOnlyExactMatch(q, parsed)) {
        matchedModelOnly = true;
      }
      const s = scoreSuggestion(q, parsed);
      if (s > bestScore) bestScore = s;
    }

    if (matchedExact) {
      exactMatches.push(cand.item);
    } else if (matchedModelOnly) {
      modelOnlyMatches.push(cand.item);
    } else if (bestScore > 0) {
      scoredSuggestions.push({ item: cand.item, score: bestScore });
    }
  }

  scoredSuggestions.sort((a, b) => b.score - a.score);
  const suggestions = scoredSuggestions.map((s) => s.item);

  // Brand missing -> NEVER auto-apply; treat model-only matches as ambiguous candidates
  if (!q.brand) {
    if (modelOnlyMatches.length > 0) {
      return {
        status: 'ambiguous',
        query: q,
        exactMatches: modelOnlyMatches,
        suggestions,
      };
    }
    return {
      status: 'not_found',
      query: q,
      exactMatches: [],
      suggestions,
    };
  }

  if (exactMatches.length === 1) {
    return { status: 'exact', query: q, exactMatches, suggestions };
  }

  if (exactMatches.length > 1) {
    return { status: 'ambiguous', query: q, exactMatches, suggestions };
  }

  return { status: 'not_found', query: q, exactMatches: [], suggestions };
}
