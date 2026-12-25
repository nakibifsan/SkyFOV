import { useEffect, useMemo, useState } from 'react';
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
}: GearSearchModalProps) {
  const [query, setQuery] = useState('');
  const [chip, setChip] = useState('All');
  const [showBelowHorizon, setShowBelowHorizon] = useState(false);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineCameras, setOnlineCameras] = useState<OnlineCameraResult[]>([]);
  const [onlinePhones, setOnlinePhones] = useState<OnlinePhoneResult[]>([]);
  const [onlineOptics, setOnlineOptics] = useState<OnlineOpticResult[]>([]);

  // Reset search state cleanly whenever modal opens or switches kind
  useEffect(() => {
    if (open) {
      setQuery('');
      setChip('All');
      setOnlineError(null);
      setOnlineCameras([]);
      setOnlinePhones([]);
      setOnlineOptics([]);
    }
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

  const q = query.trim().toLowerCase();

  const filteredCameras = useMemo(() => {
    if (kind !== 'camera') return [];
    return cameras.filter((c) => {
      if (chip === 'Custom' && !c.isCustom) return false;
      if (chip !== 'All' && chip !== 'Custom' && c.category !== chip) return false;
      if (!q) return true;
      return `${c.brand} ${c.model} ${c.category}`.toLowerCase().includes(q);
    });
  }, [kind, cameras, chip, q]);

  const filteredPhones = useMemo(() => {
    if (kind !== 'phone') return [];
    return phones.filter((p) => {
      if (chip === 'Custom' && !p.isCustom) return false;
      if (chip !== 'All' && chip !== 'Custom' && p.lensRole !== chip) return false;
      if (!q) return true;
      return `${p.brand} ${p.model} ${p.lensRole}`.toLowerCase().includes(q);
    });
  }, [kind, phones, chip, q]);

  const filteredOptics = useMemo(() => {
    if (kind !== 'optic') return [];
    return optics.filter((o) => {
      if (chip === 'Custom' && !o.isCustom) return false;
      if (chip !== 'All' && chip !== 'Custom' && o.type !== chip) return false;
      if (!q) return true;
      return `${o.brand} ${o.model} ${o.type} ${o.focalLengthMm}mm`.toLowerCase().includes(q);
    });
  }, [kind, optics, chip, q]);

  const filteredTargets = useMemo(() => {
    if (kind !== 'target') return [];
    return targets.filter((t) => {
      if (!showBelowHorizon && !isTargetVisibleFromLocation(t, location)) return false;
      if (chip !== 'All' && t.catalog !== chip) return false;
      if (!q) return true;
      return `${t.name} ${t.commonName ?? ''} ${t.type} ${t.constellation ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [kind, targets, chip, q, showBelowHorizon, location]);

  const handleOnlineFetch = async () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setOnlineLoading(true);
    setOnlineError(null);
    setOnlineCameras([]);
    setOnlinePhones([]);
    setOnlineOptics([]);

    try {
      if (kind === 'target') {
        const resolved = await resolveTargetWithSesame(trimmed);
        if (!resolved) {
          setOnlineError(`No object found in SIMBAD/Sesame for "${trimmed}"`);
        } else {
          onSelectTarget(resolved);
          onClose();
        }
      } else if (kind === 'camera') {
        const res = await fetchOnlineCameras(trimmed);
        if (res.length === 0) {
          setOnlineError(`No camera specs found online for "${trimmed}"`);
        } else {
          setOnlineCameras(res);
        }
      } else if (kind === 'phone') {
        const res = await fetchOnlinePhones(trimmed);
        if (res.length === 0) {
          setOnlineError(`No smartphone camera specs found online for "${trimmed}"`);
        } else {
          setOnlinePhones(res);
        }
      } else if (kind === 'optic') {
        const res = await fetchOnlineOptics(trimmed);
        if (res.length === 0) {
          setOnlineError(`No lens/telescope specs found online for "${trimmed}"`);
        } else {
          setOnlineOptics(res);
        }
      }
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Online lookup failed');
    } finally {
      setOnlineLoading(false);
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
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                const noLocal =
                  (kind === 'target' && filteredTargets.length === 0) ||
                  (kind === 'camera' && filteredCameras.length === 0) ||
                  (kind === 'phone' && filteredPhones.length === 0) ||
                  (kind === 'optic' && filteredOptics.length === 0);
                if (e.key === 'Enter' && noLocal && query.trim()) {
                  handleOnlineFetch();
                }
              }}
              placeholder={
                kind === 'target'
                  ? 'M31, Orion, NGC 7000…'
                  : 'Brand or model…'
              }
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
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
              onClick={handleOnlineFetch}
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

        {onlineError && (
          <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--accent)]">
            {onlineError}
          </div>
        )}

        <div className="astro-scroll flex-1 overflow-y-auto space-y-2 pr-0.5 max-h-[50dvh]">
          {kind === 'camera' &&
            filteredCameras.map((c) => (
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
            filteredPhones.map((p) => (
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
                  {p.isCustom && <Badge variant="accent">Custom</Badge>}
                </div>
                <div className="mt-1 font-mono-tabular text-[12.5px] text-[var(--text-muted)]">
                  {p.actualFocalLengthMm}mm ({p.equivFocalLengthMm}mm eq) · f/{p.maxAperture} · {p.sensorWidthMm}×{p.sensorHeightMm}mm
                </div>
              </button>
            ))}

          {kind === 'optic' &&
            filteredOptics.map((o) => (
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

          {((kind === 'camera' && filteredCameras.length === 0 && onlineCameras.length === 0) ||
            (kind === 'phone' && filteredPhones.length === 0 && onlinePhones.length === 0) ||
            (kind === 'optic' && filteredOptics.length === 0 && onlineOptics.length === 0) ||
            (kind === 'target' && filteredTargets.length === 0)) && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-input)]/50 px-4 py-8 text-center">
              <p className="text-[14px] text-[var(--text-muted)]">
                No matches in the local catalog
                {query.trim() ? ` for "${query.trim()}"` : ''}.
              </p>
              {query.trim() && (
                <Button
                  type="button"
                  variant="default"
                  className="h-11 w-full max-w-sm gap-2 rounded-full text-[14px] font-semibold shadow-md"
                  onClick={handleOnlineFetch}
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
                        ? `Search "${query.trim()}" online`
                        : `Fetch "${query.trim()}" specs online`}
                  </span>
                </Button>
              )}
            </div>
          )}

          {kind === 'camera' &&
            onlineCameras.map((item) => {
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
                    <strong className="text-xs">
                      {c.brand} {c.model}
                    </strong>
                    <Badge variant="accent">Fetched Online</Badge>
                    <Badge variant="secondary">{c.category}</Badge>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                    {c.sensorWidthMm}×{c.sensorHeightMm}mm • {c.pixelPitchUm}µm • {c.resolutionX}×{c.resolutionY} • Source: {item.sourceTitle}
                  </div>
                </button>
              );
            })}

          {kind === 'phone' &&
            onlinePhones.map((item) => {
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
                    <strong className="text-xs">
                      {p.brand} {p.model}
                    </strong>
                    <Badge variant="accent">Fetched Online</Badge>
                    <Badge variant="secondary">{p.lensRole}</Badge>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                    {p.actualFocalLengthMm}mm ({p.equivFocalLengthMm}mm eq) • f/{p.maxAperture} • {p.sensorWidthMm}×{p.sensorHeightMm}mm • Source: {item.sourceTitle}
                  </div>
                </button>
              );
            })}

          {kind === 'optic' &&
            onlineOptics.map((item) => {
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
                    <strong className="text-xs">
                      {o.brand} {o.model}
                    </strong>
                    <Badge variant="accent">Fetched Online</Badge>
                    <Badge variant="secondary">{o.type}</Badge>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                    {o.minFocalMm && o.maxFocalMm
                      ? `${o.minFocalMm}–${o.maxFocalMm}mm`
                      : `${o.focalLengthMm}mm`}{' '}
                    • f/{o.maxAperture} • Source: {item.sourceTitle}
                  </div>
                </button>
              );
            })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
