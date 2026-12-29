import { useEffect, useMemo, useRef, useState } from 'react';
import { Globe, Loader2, PlusCircle, Search, X } from 'lucide-react';
import { resolveTargetWithSesame } from '../utils/sesameResolver';
import {
  fetchOnlineCameras,
  fetchOnlineOptics,
  fetchOnlinePhones,
  type OnlineCameraResult,
  type OnlineOpticResult,
  type OnlinePhoneResult,
} from '../utils/gearFetcher';
import {
  classifyDeviceMatches,
  isExactDeviceMatch,
  parseDeviceName,
  type MatchStatus,
} from '../utils/gearMatcher';
import { getMaxPossibleAltitudeDeg, isTargetVisibleFromLocation } from '../utils/ephemeris';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { Switch } from './ui/switch';
import type {
  CameraProfile,
  ObserverLocation,
  OpticProfile,
  PhoneProfile,
  SkyTarget,
} from '../types/astro';

export type SearchModalKind = 'camera' | 'phone' | 'optic' | 'target';

interface GearSearchModalProps {
  open: boolean;
  kind: SearchModalKind;
  onClose: () => void;
  cameras: CameraProfile[];
  phones: PhoneProfile[];
  optics: OpticProfile[];
  targets: SkyTarget[];
  location: ObserverLocation;
  selectedId: string;
  onSelectCamera: (cam: CameraProfile) => void;
  onSelectPhone: (phone: PhoneProfile) => void;
  onSelectOptic: (optic: OpticProfile) => void;
  onSelectTarget: (target: SkyTarget) => void;
  onImportCamera?: (cam: CameraProfile) => void;
  onImportPhone?: (phone: PhoneProfile) => void;
  onImportOptic?: (optic: OpticProfile) => void;
  onOpenManualEntry?: (prefillQuery: string) => void;
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException
    ? err.name === 'AbortError'
    : err instanceof Error && err.name === 'AbortError';
}

export function GearSearchModal({
  open,
  kind,
  onClose,
  cameras,
  phones,
  optics,
  targets,
  location,
  selectedId,
  onSelectCamera,
  onSelectPhone,
  onSelectOptic,
  onSelectTarget,
  onImportCamera,
  onImportPhone,
  onImportOptic,
  onOpenManualEntry,
}: GearSearchModalProps) {
  const [query, setQuery] = useState('');
  const [chip, setChip] = useState('All');
  const [showBelowHorizon, setShowBelowHorizon] = useState(false);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineStatus, setOnlineStatus] = useState<MatchStatus | null>(null);
  const [onlineExactCameras, setOnlineExactCameras] = useState<OnlineCameraResult[]>([]);
  const [onlineSuggestedCameras, setOnlineSuggestedCameras] = useState<OnlineCameraResult[]>([]);
  const [onlineExactPhones, setOnlineExactPhones] = useState<OnlinePhoneResult[]>([]);
  const [onlineSuggestedPhones, setOnlineSuggestedPhones] = useState<OnlinePhoneResult[]>([]);
  const [onlineExactOptics, setOnlineExactOptics] = useState<OnlineOpticResult[]>([]);
  const [onlineSuggestedOptics, setOnlineSuggestedOptics] = useState<OnlineOpticResult[]>([]);

  // Request cancellation / stale-response guards
  const requestIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const cancelPendingFetch = () => {
    requestIdRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setOnlineLoading(false);
  };

  const clearOnlineResults = () => {
    setOnlineError(null);
    setOnlineStatus(null);
    setOnlineExactCameras([]);
    setOnlineSuggestedCameras([]);
    setOnlineExactPhones([]);
    setOnlineSuggestedPhones([]);
    setOnlineExactOptics([]);
    setOnlineSuggestedOptics([]);
  };

  // Reset search state cleanly and abort any in-flight request whenever modal opens/closes or switches kind
  useEffect(() => {
    cancelPendingFetch();
    if (open) {
      setQuery('');
      setChip('All');
      clearOnlineResults();
    }
    return () => {
      cancelPendingFetch();
    };
  }, [open, kind]);

  const chips = useMemo(() => {
    if (kind === 'camera') {
      return ['All', 'Dedicated Astro', 'Full Frame', 'APS-C', 'Micro 4/3', 'Medium Format', 'Custom'];
    }
    if (kind === 'phone') {
      return ['All', 'Main', 'Ultrawide', 'Telephoto 3x', 'Periscope 5x', 'Custom'];
    }
    if (kind === 'optic') {
      return ['All', 'Astrograph', 'Refractor', 'Reflector / Newt', 'SCT / Mak', 'Prime Lens', 'Zoom Lens', 'Custom'];
    }
    return ['All', 'Messier', 'NGC', 'IC', 'Caldwell', 'Sharpless', 'Barnard'];
  }, [kind]);

  const q = query.trim();
  const qLower = q.toLowerCase();

  const localCameraMatch = useMemo(() => {
    if (kind !== 'camera') return { exact: [] as CameraProfile[], suggestions: [] as CameraProfile[] };
    const pool = cameras.filter((c) => {
      if (chip === 'Custom' && !c.isCustom) return false;
      if (chip !== 'All' && chip !== 'Custom' && c.category !== chip) return false;
      return true;
    });
    if (!q) return { exact: pool, suggestions: [] };
    const res = classifyDeviceMatches(
      q,
      pool.map((c) => ({ item: c, name: `${c.brand} ${c.model}`, brand: c.brand, model: c.model }))
    );
    return { exact: res.exactMatches, suggestions: res.suggestions };
  }, [kind, cameras, chip, q]);

  const localPhoneMatch = useMemo(() => {
    if (kind !== 'phone') return { exact: [] as PhoneProfile[], suggestions: [] as PhoneProfile[] };
    const pool = phones.filter((p) => {
      if (chip === 'Custom' && !p.isCustom) return false;
      if (chip !== 'All' && chip !== 'Custom' && p.lensRole !== chip) return false;
      return true;
    });
    if (!q) return { exact: pool, suggestions: [] };
    const res = classifyDeviceMatches(
      q,
      pool.map((p) => ({ item: p, name: `${p.brand} ${p.model}`, brand: p.brand, model: p.model }))
    );
    return { exact: res.exactMatches, suggestions: res.suggestions };
  }, [kind, phones, chip, q]);

  const localOpticMatch = useMemo(() => {
    if (kind !== 'optic') return { exact: [] as OpticProfile[], suggestions: [] as OpticProfile[] };
    const pool = optics.filter((o) => {
      if (chip === 'Custom' && !o.isCustom) return false;
      if (chip !== 'All' && chip !== 'Custom' && o.type !== chip) return false;
      return true;
    });
    if (!q) return { exact: pool, suggestions: [] };
    const res = classifyDeviceMatches(
      q,
      pool.map((o) => ({ item: o, name: `${o.brand} ${o.model}`, brand: o.brand, model: o.model }))
    );
    return { exact: res.exactMatches, suggestions: res.suggestions };
  }, [kind, optics, chip, q]);

  const filteredTargets = useMemo(() => {
    if (kind !== 'target') return [];
    return targets.filter((t) => {
      if (!showBelowHorizon && !isTargetVisibleFromLocation(t, location)) return false;
      if (chip !== 'All' && t.catalog !== chip) return false;
      if (!qLower) return true;
      return `${t.name} ${t.commonName ?? ''} ${t.type} ${t.constellation ?? ''}`
        .toLowerCase()
        .includes(qLower);
    });
  }, [kind, targets, chip, qLower, showBelowHorizon, location]);

  const handleQueryChange = (val: string) => {
    // Cancel any stale in-flight request when the user edits the query
    if (onlineLoading || onlineStatus !== null || onlineError !== null) {
      cancelPendingFetch();
      clearOnlineResults();
    }
    setQuery(val);
  };

  const handleOnlineFetch = async (overrideQuery?: string, expectedTitle?: string) => {
    const trimmed = (overrideQuery ?? query).trim();
    if (!trimmed) return;

    cancelPendingFetch();
    const myRequestId = requestIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    setOnlineLoading(true);
    clearOnlineResults();

    try {
      if (kind === 'target') {
        const resolved = await resolveTargetWithSesame(trimmed);
        if (myRequestId !== requestIdRef.current || controller.signal.aborted) return;
        if (!resolved) {
          setOnlineError(`No object found in SIMBAD/Sesame for "${trimmed}"`);
        } else {
          onSelectTarget(resolved);
          onClose();
        }
      } else if (kind === 'camera') {
        const res = await fetchOnlineCameras(trimmed, {
          signal: controller.signal,
          expectedTitle,
        });
        if (myRequestId !== requestIdRef.current || controller.signal.aborted) return;

        setOnlineStatus(res.status);
        setOnlineExactCameras(res.exactMatches);
        setOnlineSuggestedCameras(res.suggestions);

        const targetCheck = expectedTitle ?? trimmed;
        if (
          res.status === 'exact' &&
          res.exactMatches.length === 1 &&
          isExactDeviceMatch(targetCheck, res.exactMatches[0].sourceTitle)
        ) {
          const cam = res.exactMatches[0].profile;
          onImportCamera?.(cam);
          onSelectCamera(cam);
          onClose();
        } else if (res.status === 'not_found') {
          setOnlineError(`Exact device not found for "${trimmed}".`);
        }
      } else if (kind === 'phone') {
        const res = await fetchOnlinePhones(trimmed, {
          signal: controller.signal,
          expectedTitle,
        });
        if (myRequestId !== requestIdRef.current || controller.signal.aborted) return;

        setOnlineStatus(res.status);
        setOnlineExactPhones(res.exactMatches);
        setOnlineSuggestedPhones(res.suggestions);

        if (res.status === 'not_found') {
          setOnlineError(`Exact device not found for "${trimmed}".`);
        }
        // Always show verified online phone specs for explicit user confirmation before saving/applying
      } else if (kind === 'optic') {
        const res = await fetchOnlineOptics(trimmed, {
          signal: controller.signal,
          expectedTitle,
        });
        if (myRequestId !== requestIdRef.current || controller.signal.aborted) return;

        setOnlineStatus(res.status);
        setOnlineExactOptics(res.exactMatches);
        setOnlineSuggestedOptics(res.suggestions);

        const targetCheck = expectedTitle ?? trimmed;
        if (
          res.status === 'exact' &&
          res.exactMatches.length === 1 &&
          isExactDeviceMatch(targetCheck, res.exactMatches[0].sourceTitle)
        ) {
          const optic = res.exactMatches[0].profile;
          onImportOptic?.(optic);
          onSelectOptic(optic);
          onClose();
        } else if (res.status === 'not_found') {
          setOnlineError(`Exact device not found for "${trimmed}".`);
        }
      }
    } catch (err) {
      if (isAbortError(err) || myRequestId !== requestIdRef.current) return;
      const reason = err instanceof Error ? err.message : 'Online lookup failed';
      setOnlineError(`Fetch failed: ${reason}`);
    } finally {
      if (myRequestId === requestIdRef.current) {
        abortRef.current = null;
        setOnlineLoading(false);
      }
    }
  };

  const title =
    kind === 'camera'
      ? 'Search Cameras'
      : kind === 'phone'
        ? 'Search Phones'
        : kind === 'optic'
          ? 'Search Optics'
          : 'Search Targets';

  const subtitle =
    kind === 'target' ? `Visible from ${location.name}` : undefined;

  const queryMissingBrand = kind !== 'target' && q.length > 0 && !parseDeviceName(q).brand;

  const hasLocalExact =
    (kind === 'camera' && localCameraMatch.exact.length > 0) ||
    (kind === 'phone' && localPhoneMatch.exact.length > 0) ||
    (kind === 'optic' && localOpticMatch.exact.length > 0) ||
    (kind === 'target' && filteredTargets.length > 0);

  const hasLocalSuggestions =
    (kind === 'camera' && localCameraMatch.suggestions.length > 0) ||
    (kind === 'phone' && localPhoneMatch.suggestions.length > 0) ||
    (kind === 'optic' && localOpticMatch.suggestions.length > 0);

  const hasOnlineAny =
    onlineExactCameras.length > 0 ||
    onlineSuggestedCameras.length > 0 ||
    onlineExactPhones.length > 0 ||
    onlineSuggestedPhones.length > 0 ||
    onlineExactOptics.length > 0 ||
    onlineSuggestedOptics.length > 0;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className="flex flex-col gap-3.5 p-4 sm:p-5 max-h-[86dvh] w-[calc(100%-1.5rem)] max-w-lg">
        <DialogHeader className="pr-12 space-y-1">
          <DialogTitle className="text-[17px] font-semibold leading-tight text-[var(--text-main)]">
            {title}
          </DialogTitle>
          {subtitle && (
            <p className="text-[13px] text-[var(--text-muted)]">{subtitle}</p>
          )}
        </DialogHeader>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--accent)]"
              strokeWidth={2}
            />
            <Input
              autoFocus
              className="h-11 rounded-full border border-[var(--border)] bg-[var(--bg-input)] pl-10 pr-10 text-[14px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !hasLocalExact && query.trim()) {
                  handleOnlineFetch();
                }
              }}
              placeholder={
                kind === 'target'
                  ? 'M31, Orion, NGC 7000…'
                  : 'Brand and model (e.g. Nikon Z9)…'
              }
            />
            {query && (
              <button
                type="button"
                onClick={() => handleQueryChange('')}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--border)] hover:text-[var(--text-main)] cursor-pointer"
              >
                <X className="h-4 w-4" strokeWidth={2} />
              </button>
            )}
          </div>
          {query.trim() && (
            <Button
              type="button"
              variant="default"
              className="h-11 shrink-0 rounded-full px-4 text-[14px] font-semibold"
              onClick={() => handleOnlineFetch()}
              disabled={onlineLoading}
            >
              {onlineLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Globe className="h-4 w-4" />
              )}
              <span>{kind === 'target' ? 'Lookup' : 'Fetch'}</span>
            </Button>
          )}
        </div>

        <div className="space-y-2.5">
          <div className="no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5">
            {chips.map((c) => {
              const active = chip === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setChip(c)}
                  className={`h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm'
                      : 'border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)] hover:bg-[var(--border)]'
                  }`}
                >
                  {c}
                </button>
              );
            })}
          </div>

          {kind === 'target' && (
            <label className="flex min-h-[36px] items-center justify-between gap-2 rounded-xl bg-[var(--bg-input)]/70 px-3 py-1.5 text-[13px] font-medium text-[var(--text-main)] cursor-pointer">
              <span>Show objects below horizon</span>
              <Switch
                checked={showBelowHorizon}
                onCheckedChange={setShowBelowHorizon}
              />
            </label>
          )}
        </div>

        {queryMissingBrand && !onlineError && (
          <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3.5 py-2 text-[12.5px] text-[var(--text-muted)]">
            Brand missing — select a specific device below or include the brand (e.g. <strong className="text-[var(--text-main)]">Nikon {q}</strong> or <strong className="text-[var(--text-main)]">iQOO {q}</strong>).
          </div>
        )}

        {onlineError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--accent)]">
            <span>{onlineError}</span>
            {kind !== 'target' && onOpenManualEntry && (
              <Button
                type="button"
                size="xs"
                variant="outline"
                className="rounded-full border-[var(--accent-border)] text-[var(--accent)]"
                onClick={() => onOpenManualEntry(q)}
              >
                Manual Entry
              </Button>
            )}
          </div>
        )}

        {onlineStatus === 'ambiguous' && (
          <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--text-main)]">
            Multiple matches found — choose the exact device below:
          </div>
        )}

        {kind === 'phone' && onlineStatus === 'exact' && onlineExactPhones.length > 0 && (
          <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--text-main)]">
            Exact match found — review specs below and tap a lens to save &amp; apply:
          </div>
        )}

        <div className="astro-scroll flex-1 overflow-y-auto space-y-2 pr-0.5 max-h-[50dvh]">
          {kind === 'camera' &&
            localCameraMatch.exact.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`w-full text-left rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                  c.id === selectedId
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border)] bg-[var(--bg-card)] hover:border-[var(--border-strong)]'
                }`}
                onClick={() => {
                  onSelectCamera(c);
                  onClose();
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-[14px] font-semibold text-[var(--text-main)]">
                    {c.brand} {c.model}
                  </strong>
                  <Badge variant="secondary">{c.category}</Badge>
                  {c.isCustom && <Badge variant="accent">Custom</Badge>}
                </div>
                <div className="mt-1 font-mono-tabular text-[12.5px] text-[var(--text-muted)]">
                  {c.sensorWidthMm}×{c.sensorHeightMm}mm · {c.pixelPitchUm}µm · {c.resolutionX}×{c.resolutionY} · {c.colorType}
                </div>
              </button>
            ))}

          {kind === 'phone' &&
            localPhoneMatch.exact.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`w-full text-left rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                  p.id === selectedId
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border)] bg-[var(--bg-card)] hover:border-[var(--border-strong)]'
                }`}
                onClick={() => {
                  onSelectPhone(p);
                  onClose();
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-[14px] font-semibold text-[var(--text-main)]">
                    {p.brand} {p.model}
                  </strong>
                  <Badge variant="secondary">{p.lensRole}</Badge>
                  {p.unverified && <Badge variant="caution">unverified</Badge>}
                  {p.isCustom && <Badge variant="accent">Custom</Badge>}
                </div>
                <div className="mt-1 font-mono-tabular text-[12.5px] text-[var(--text-muted)]">
                  {p.actualFocalLengthMm}mm ({p.equivFocalLengthMm}mm eq) · f/{p.maxAperture} · {p.sensorWidthMm}×{p.sensorHeightMm}mm
                </div>
              </button>
            ))}

          {kind === 'optic' &&
            localOpticMatch.exact.map((o) => (
              <button
                key={o.id}
                type="button"
                className={`w-full text-left rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                  o.id === selectedId
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border)] bg-[var(--bg-card)] hover:border-[var(--border-strong)]'
                }`}
                onClick={() => {
                  onSelectOptic(o);
                  onClose();
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-[14px] font-semibold text-[var(--text-main)]">
                    {o.brand} {o.model}
                  </strong>
                  <Badge variant="secondary">{o.type}</Badge>
                  {o.isCustom && <Badge variant="accent">Custom</Badge>}
                </div>
                <div className="mt-1 font-mono-tabular text-[12.5px] text-[var(--text-muted)]">
                  {o.minFocalMm && o.maxFocalMm
                    ? `${o.minFocalMm}–${o.maxFocalMm}mm`
                    : `${o.focalLengthMm}mm`}{' '}
                  · f/{o.maxAperture}
                </div>
              </button>
            ))}

          {kind === 'target' &&
            filteredTargets.map((t) => {
              const maxAlt = getMaxPossibleAltitudeDeg(location.latitude, t.decDeg);
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`w-full text-left rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                    t.id === selectedId
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border)] bg-[var(--bg-card)] hover:border-[var(--border-strong)]'
                  }`}
                  onClick={() => {
                    onSelectTarget(t);
                    onClose();
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-semibold text-[var(--text-main)]">
                        {t.name}
                        {t.commonName ? (
                          <span className="font-normal text-[var(--text-muted)]">
                            {' '}
                            — {t.commonName}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 text-[13px] text-[var(--text-muted)]">
                        {t.type}
                        {t.constellation ? ` · ${t.constellation}` : ''}
                      </div>
                    </div>
                    <Badge
                      className="shrink-0"
                      variant={maxAlt > 20 ? 'good' : maxAlt > 0 ? 'caution' : 'warn'}
                    >
                      {maxAlt > 0 ? `Max ${maxAlt.toFixed(0)}°` : 'Below'}
                    </Badge>
                  </div>
                  <div className="mt-1.5 font-mono-tabular text-[12px] text-[var(--text-muted)]">
                    {t.sizeArcminW}&apos;×{t.sizeArcminH}&apos; · Mag {t.magnitude ?? '—'}
                    {t.bestSeason ? ` · ${t.bestSeason}` : ''}
                  </div>
                </button>
              );
            })}

          {!hasLocalExact && !hasOnlineAny && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-input)]/50 px-4 py-6 text-center">
              <p className="text-[14px] text-[var(--text-muted)]">
                {onlineStatus === 'not_found'
                  ? `Exact device not found${q ? ` for "${q}"` : ''}.`
                  : `No exact match in the local catalog${q ? ` for "${q}"` : ''}.`}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {q && (
                  <Button
                    type="button"
                    variant="default"
                    className="h-10 gap-2 rounded-full px-5 text-[13px] font-semibold shadow-md"
                    onClick={() => handleOnlineFetch()}
                    disabled={onlineLoading}
                  >
                    {onlineLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Globe className="h-4 w-4" />
                    )}
                    <span>
                      {onlineLoading
                        ? 'Searching online…'
                        : kind === 'target'
                          ? `Search "${q}" online`
                          : `Fetch "${q}" online`}
                    </span>
                  </Button>
                )}
                {kind !== 'target' && onOpenManualEntry && (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 rounded-full px-4 text-[13px]"
                    onClick={() => onOpenManualEntry(q)}
                  >
                    Manual Entry
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Local suggestions (different/neighbouring devices) */}
          {hasLocalSuggestions && (
            <div className="space-y-2 pt-1">
              <p className="px-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                Suggestions (different devices)
              </p>
              {kind === 'camera' &&
                localCameraMatch.suggestions.map((c) => (
                  <button
                    key={`sug-${c.id}`}
                    type="button"
                    className="w-full text-left rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]/70 p-3 transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                    onClick={() => {
                      onSelectCamera(c);
                      onClose();
                    }}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-[13.5px] font-semibold text-[var(--text-main)]">
                        {c.brand} {c.model}
                      </strong>
                      <Badge variant="secondary">Suggestion</Badge>
                      <Badge variant="secondary">{c.category}</Badge>
                    </div>
                    <div className="mt-1 font-mono-tabular text-[12px] text-[var(--text-muted)]">
                      {c.sensorWidthMm}×{c.sensorHeightMm}mm · {c.pixelPitchUm}µm · {c.resolutionX}×{c.resolutionY}
                    </div>
                  </button>
                ))}
              {kind === 'phone' &&
                localPhoneMatch.suggestions.map((p) => (
                  <button
                    key={`sug-${p.id}`}
                    type="button"
                    className="w-full text-left rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]/70 p-3 transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                    onClick={() => {
                      onSelectPhone(p);
                      onClose();
                    }}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-[13.5px] font-semibold text-[var(--text-main)]">
                        {p.brand} {p.model}
                      </strong>
                      <Badge variant="secondary">Suggestion</Badge>
                      <Badge variant="secondary">{p.lensRole}</Badge>
                    </div>
                    <div className="mt-1 font-mono-tabular text-[12px] text-[var(--text-muted)]">
                      {p.actualFocalLengthMm}mm ({p.equivFocalLengthMm}mm eq) · f/{p.maxAperture}
                    </div>
                  </button>
                ))}
              {kind === 'optic' &&
                localOpticMatch.suggestions.map((o) => (
                  <button
                    key={`sug-${o.id}`}
                    type="button"
                    className="w-full text-left rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]/70 p-3 transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                    onClick={() => {
                      onSelectOptic(o);
                      onClose();
                    }}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-[13.5px] font-semibold text-[var(--text-main)]">
                        {o.brand} {o.model}
                      </strong>
                      <Badge variant="secondary">Suggestion</Badge>
                      <Badge variant="secondary">{o.type}</Badge>
                    </div>
                    <div className="mt-1 font-mono-tabular text-[12px] text-[var(--text-muted)]">
                      {o.minFocalMm && o.maxFocalMm ? `${o.minFocalMm}–${o.maxFocalMm}mm` : `${o.focalLengthMm}mm`} · f/{o.maxAperture}
                    </div>
                  </button>
                ))}
            </div>
          )}

          {/* Online Exact / Ambiguous Matches */}
          {kind === 'camera' &&
            onlineExactCameras.map((item) => {
              const c = item.profile;
              return (
                <button
                  key={c.id}
                  type="button"
                  className="w-full text-left rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] p-2.5 cursor-pointer"
                  onClick={() => {
                    onImportCamera?.(c);
                    onSelectCamera(c);
                    onClose();
                  }}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <PlusCircle className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <strong className="text-xs">{c.brand} {c.model}</strong>
                    <Badge variant="accent">Matched Online</Badge>
                    <Badge variant="secondary">{c.category}</Badge>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                    {c.sensorWidthMm}×{c.sensorHeightMm}mm • {c.pixelPitchUm}µm • {c.resolutionX}×{c.resolutionY} • Source: {item.sourceTitle}
                  </div>
                </button>
              );
            })}

          {kind === 'phone' &&
            onlineExactPhones.map((item) => {
              const p = item.profile;
              return (
                <button
                  key={p.id}
                  type="button"
                  className="w-full text-left rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] p-2.5 cursor-pointer"
                  onClick={() => {
                    onImportPhone?.(p);
                    onSelectPhone(p);
                    onClose();
                  }}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <PlusCircle className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <strong className="text-xs">{p.brand} {p.model}</strong>
                    <Badge variant="accent">Matched Online</Badge>
                    <Badge variant="secondary">{p.lensRole}</Badge>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                    {p.actualFocalLengthMm}mm ({p.equivFocalLengthMm}mm eq) • f/{p.maxAperture} • {p.sensorWidthMm}×{p.sensorHeightMm}mm • Source: {item.sourceTitle}
                  </div>
                </button>
              );
            })}

          {kind === 'optic' &&
            onlineExactOptics.map((item) => {
              const o = item.profile;
              return (
                <button
                  key={o.id}
                  type="button"
                  className="w-full text-left rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] p-2.5 cursor-pointer"
                  onClick={() => {
                    onImportOptic?.(o);
                    onSelectOptic(o);
                    onClose();
                  }}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <PlusCircle className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <strong className="text-xs">{o.brand} {o.model}</strong>
                    <Badge variant="accent">Matched Online</Badge>
                    <Badge variant="secondary">{o.type}</Badge>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                    {o.minFocalMm && o.maxFocalMm ? `${o.minFocalMm}–${o.maxFocalMm}mm` : `${o.focalLengthMm}mm`} • f/{o.maxAperture} • Source: {item.sourceTitle}
                  </div>
                </button>
              );
            })}

          {/* Online Suggestions (clearly separated, never auto-applied) */}
          {(onlineSuggestedCameras.length > 0 ||
            onlineSuggestedPhones.length > 0 ||
            onlineSuggestedOptics.length > 0) && (
            <div className="space-y-2 pt-2">
              <p className="px-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                Online Suggestions (different devices)
              </p>
              {kind === 'camera' &&
                onlineSuggestedCameras.map((item) => {
                  const c = item.profile;
                  return (
                    <button
                      key={`osug-${c.id}`}
                      type="button"
                      className="w-full text-left rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-2.5 hover:border-[var(--border-strong)] cursor-pointer"
                      onClick={() => {
                        onImportCamera?.(c);
                        onSelectCamera(c);
                        onClose();
                      }}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-xs">{c.brand} {c.model}</strong>
                        <Badge variant="secondary">Suggestion</Badge>
                        <Badge variant="secondary">{c.category}</Badge>
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                        {c.sensorWidthMm}×{c.sensorHeightMm}mm • {c.pixelPitchUm}µm • Source: {item.sourceTitle}
                      </div>
                    </button>
                  );
                })}
              {kind === 'phone' &&
                onlineSuggestedPhones.map((item) => {
                  const p = item.profile;
                  return (
                    <button
                      key={`osug-${p.id}`}
                      type="button"
                      className="w-full text-left rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-2.5 hover:border-[var(--border-strong)] cursor-pointer"
                      onClick={() => {
                        onImportPhone?.(p);
                        onSelectPhone(p);
                        onClose();
                      }}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-xs">{p.brand} {p.model}</strong>
                        <Badge variant="secondary">Suggestion</Badge>
                        <Badge variant="secondary">{p.lensRole}</Badge>
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                        {p.actualFocalLengthMm}mm ({p.equivFocalLengthMm}mm eq) • f/{p.maxAperture} • Source: {item.sourceTitle}
                      </div>
                    </button>
                  );
                })}
              {kind === 'optic' &&
                onlineSuggestedOptics.map((item) => {
                  const o = item.profile;
                  return (
                    <button
                      key={`osug-${o.id}`}
                      type="button"
                      className="w-full text-left rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-2.5 hover:border-[var(--border-strong)] cursor-pointer"
                      onClick={() => {
                        onImportOptic?.(o);
                        onSelectOptic(o);
                        onClose();
                      }}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-xs">{o.brand} {o.model}</strong>
                        <Badge variant="secondary">Suggestion</Badge>
                        <Badge variant="secondary">{o.type}</Badge>
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                        {o.minFocalMm && o.maxFocalMm ? `${o.minFocalMm}–${o.maxFocalMm}mm` : `${o.focalLengthMm}mm`} • f/{o.maxAperture} • Source: {item.sourceTitle}
                      </div>
                    </button>
                  );
                })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
