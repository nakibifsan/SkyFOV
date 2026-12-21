import type { SkyTarget } from '../types/astro';

/**
 * Queries the CDS Sesame name resolver for any astronomical object name
 * not found in the local offline catalog.
 */
export async function resolveTargetWithSesame(query: string): Promise<SkyTarget | null> {
  const trimmed = query.trim();
  if (!trimmed) return null;

  const url = `https://cdsweb.u-strasbg.fr/cgi-bin/nph-sesame/-oI/A?${encodeURIComponent(trimmed)}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Sesame lookup failed (${response.status})`);
  }

  const text = await response.text();
  // Look for %J line: e.g., "%J 83.822083 -5.391111 = 05 35 17.3 -05 23 28"
  const jLine = text.split('\n').find((line) => line.startsWith('%J '));
  if (!jLine) {
    return null;
  }

  const parts = jLine.slice(3).trim().split(/\s+/);
  const raDeg = Number.parseFloat(parts[0]);
  const decDeg = Number.parseFloat(parts[1]);

  if (!Number.isFinite(raDeg) || !Number.isFinite(decDeg)) {
    return null;
  }

  // Optional object type (%C.0 or %T)
  const oTypeLine = text.split('\n').find((line) => line.startsWith('%C.0 '));
  const rawType = oTypeLine ? oTypeLine.slice(5).trim() : '';

  // Optional magnitude (%M.V)
  const magLine = text.split('\n').find((line) => line.startsWith('%M.V '));
  const magVal = magLine ? Number.parseFloat(magLine.slice(5).trim().split(/\s+/)[0]) : undefined;

  return {
    id: `sesame-${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: trimmed,
    commonName: rawType ? `SIMBAD (${rawType})` : 'Resolved via CDS Sesame',
    catalog: 'Sesame',
    type: 'Deep-Sky Object',
    raDeg,
    decDeg,
    sizeArcminW: 10,
    sizeArcminH: 10,
    magnitude: Number.isFinite(magVal) ? magVal : undefined,
  };
}
