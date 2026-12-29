export const GITHUB_RELEASES_LATEST_URL =
  'https://api.github.com/repos/nakibifsan/SkyFOV/releases/latest';

export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const UPDATE_DISMISS_DURATION_MS = 3 * 24 * 60 * 60 * 1000; // 3 days

const STORAGE_LAST_CHECK = 'skyfov_update_last_check_v1';
const STORAGE_DISMISSED = 'skyfov_update_dismissed_v1';

export interface ReleaseInfo {
  tagName: string;
  version: string;
  htmlUrl: string;
  notes: string;
  publishedAt?: string;
}

export type UpdateCheckResult =
  | { status: 'update-available'; release: ReleaseInfo; installedVersion: string }
  | { status: 'up-to-date'; release: ReleaseInfo; installedVersion: string }
  | { status: 'dismissed'; release: ReleaseInfo; installedVersion: string }
  | { status: 'skipped' }
  | { status: 'error'; reason: string };

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

export function parseSemver(raw: string): ParsedSemver | null {
  const cleaned = raw.trim().replace(/^[vV]/, '');
  if (!cleaned) return null;

  const [corePart, prePart] = cleaned.split('-', 2);
  const coreWithoutBuild = corePart.split('+', 1)[0];
  const segments = coreWithoutBuild.split('.');
  if (segments.length < 1 || segments.length > 3) return null;
  if (!segments.every((s) => /^\d+$/.test(s))) return null;

  const major = Number.parseInt(segments[0], 10);
  const minor = segments.length >= 2 ? Number.parseInt(segments[1], 10) : 0;
  const patch = segments.length >= 3 ? Number.parseInt(segments[2], 10) : 0;
  const prerelease = prePart
    ? prePart
        .split('+', 1)[0]
        .split('.')
        .filter(Boolean)
    : [];

  return { major, minor, patch, prerelease };
}

/**
 * Compares two semantic version strings (supports optional leading "v",
 * two-part versions like "1.2", and pre-release tags like "1.2.0-beta.1").
 * Returns -1 if a < b, 0 if a === b, 1 if a > b, or null if either is invalid.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 | null {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return null;

  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;

  // Release without pre-release tag is newer than one with pre-release tag
  const aPre = pa.prerelease;
  const bPre = pb.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    if (i >= aPre.length) return -1;
    if (i >= bPre.length) return 1;
    const ai = aPre[i];
    const bi = bPre[i];
    if (ai === bi) continue;

    const aNum = /^\d+$/.test(ai);
    const bNum = /^\d+$/.test(bi);
    if (aNum && bNum) {
      return Number.parseInt(ai, 10) < Number.parseInt(bi, 10) ? -1 : 1;
    }
    if (aNum !== bNum) return aNum ? -1 : 1;
    return ai < bi ? -1 : 1;
  }
  return 0;
}

export function isNewerVersion(installed: string, latest: string): boolean {
  return compareSemver(latest, installed) === 1;
}

export function formatReleaseNotes(body: string | null | undefined, maxLen = 280): string {
  if (!body) return 'Bug fixes and improvements.';
  const cleaned = body
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned) return 'Bug fixes and improvements.';
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen).trimEnd() + '…';
}

function safeGetItem(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota / privacy errors
  }
}

export function shouldRunAutoCheck(now = Date.now()): boolean {
  const raw = safeGetItem(STORAGE_LAST_CHECK);
  if (!raw) return true;
  const last = Number.parseInt(raw, 10);
  if (!Number.isFinite(last)) return true;
  return now - last >= UPDATE_CHECK_INTERVAL_MS;
}

export function dismissUpdateVersion(tagName: string, now = Date.now()): void {
  const payload = {
    version: tagName.trim(),
    until: now + UPDATE_DISMISS_DURATION_MS,
  };
  safeSetItem(STORAGE_DISMISSED, JSON.stringify(payload));
}

export function isVersionDismissed(tagName: string, now = Date.now()): boolean {
  const raw = safeGetItem(STORAGE_DISMISSED);
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as { version?: string; until?: number };
    if (!parsed.version || typeof parsed.until !== 'number') return false;
    return parsed.version === tagName.trim() && now < parsed.until;
  } catch {
    return false;
  }
}

export function getInstalledVersion(): string {
  if (typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()) {
    return __APP_VERSION__.trim();
  }
  return '0.0.0';
}

export function isAndroidNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  }).Capacitor;
  if (!cap) return false;
  try {
    return Boolean(cap.isNativePlatform?.() && cap.getPlatform?.() === 'android');
  } catch {
    return false;
  }
}

export function openExternalUrl(url: string): void {
  if (typeof window === 'undefined' || !url) return;
  try {
    window.open(url, '_blank', 'noopener,noreferrer');
  } catch {
    window.location.href = url;
  }
}

export interface CheckUpdateOptions {
  force?: boolean;
  installedVersion?: string;
  now?: number;
  fetchFn?: typeof fetch;
  signal?: AbortSignal;
}

export async function checkForAppUpdate(
  options: CheckUpdateOptions = {}
): Promise<UpdateCheckResult> {
  const {
    force = false,
    installedVersion = getInstalledVersion(),
    now = Date.now(),
    fetchFn = globalThis.fetch,
    signal,
  } = options;

  if (!force && !shouldRunAutoCheck(now)) {
    return { status: 'skipped' };
  }

  try {
    const res = await fetchFn(GITHUB_RELEASES_LATEST_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      signal,
    });
    safeSetItem(STORAGE_LAST_CHECK, String(now));

    if (!res.ok) {
      return { status: 'error', reason: `HTTP ${res.status}` };
    }

    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      body?: string;
      published_at?: string;
    };

    if (!data?.tag_name || !data?.html_url) {
      return { status: 'error', reason: 'Invalid release payload' };
    }

    const cmp = compareSemver(data.tag_name, installedVersion);
    if (cmp === null) {
      return { status: 'error', reason: 'Unrecognized version format' };
    }

    const release: ReleaseInfo = {
      tagName: data.tag_name,
      version: data.tag_name.replace(/^[vV]/, ''),
      htmlUrl: data.html_url,
      notes: formatReleaseNotes(data.body),
      publishedAt: data.published_at,
    };

    if (cmp === 1) {
      if (!force && isVersionDismissed(release.tagName, now)) {
        return { status: 'dismissed', release, installedVersion };
      }
      return { status: 'update-available', release, installedVersion };
    }

    return { status: 'up-to-date', release, installedVersion };
  } catch (err) {
    safeSetItem(STORAGE_LAST_CHECK, String(now));
    return {
      status: 'error',
      reason: err instanceof Error ? err.message : 'Network error',
    };
  }
}
