import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Globe, Loader2, Sparkles } from 'lucide-react';
import {
  fetchOnlineCameras,
  fetchOnlineOptics,
  fetchOnlinePhones,
  type OnlineCameraResult,
  type OnlineOpticResult,
  type OnlinePhoneResult,
} from '../utils/gearFetcher';
import { classifyDeviceMatches, isExactDeviceMatch, splitBrandAndModelSmart } from '../utils/gearMatcher';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import type {
  CameraCategory,
  CameraProfile,
  ColorType,
  OpticProfile,
  OpticType,
  PhoneLensRole,
  PhoneProfile,
} from '../types/astro';

export type CustomModalKind = 'camera-or-phone' | 'optic';

interface CustomGearModalProps {
  open: boolean;
  kind: CustomModalKind;
  initialMode?: 'camera' | 'phone';
  initialQuery?: string;
  cameras?: CameraProfile[];
  phones?: PhoneProfile[];
  optics?: OpticProfile[];
  onClose: () => void;
  onAddCamera: (cam: CameraProfile) => void;
  onAddPhone: (phone: PhoneProfile) => void;
  onAddOptic: (optic: OpticProfile) => void;
}

const SENSOR_PRESETS: Record<string, { w: number; h: number }> = {
  'Full Frame (36×24mm)': { w: 36, h: 24 },
  'APS-C (23.5×15.7mm)': { w: 23.5, h: 15.7 },
  'Micro 4/3 (17.3×13mm)': { w: 17.3, h: 13.0 },
  '1-inch (13.2×8.8mm)': { w: 13.2, h: 8.8 },
  '1/1.28" Phone (9.8×7.35mm)': { w: 9.8, h: 7.35 },
  '1/1.56" Phone (8.2×6.1mm)': { w: 8.2, h: 6.1 },
  '1/2.55" Phone (5.6×4.2mm)': { w: 5.6, h: 4.2 },
};

const selectClass =
  'flex h-8 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-input)] px-2 text-xs text-[var(--text-main)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]';

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException
    ? err.name === 'AbortError'
    : err instanceof Error && err.name === 'AbortError';
}

export function CustomGearModal({
  open,
  kind,
  initialMode = 'camera',
  initialQuery,
  cameras = [],
  phones = [],
  optics = [],
  onClose,
  onAddCamera,
  onAddPhone,
  onAddOptic,
}: CustomGearModalProps) {
  const [gearSubType, setGearSubType] = useState<'camera' | 'phone'>(initialMode);
  const [fetching, setFetching] = useState(false);
  const [fetchStatus, setFetchStatus] = useState<{ type: 'ok' | 'err' | 'warn'; msg: string } | null>(null);
  const [unverifiedFields, setUnverifiedFields] = useState<string[] | null>(null);
  const [isSpecVerified, setIsSpecVerified] = useState(false);
  const [fetchedPhoneModules, setFetchedPhoneModules] = useState<OnlinePhoneResult[]>([]);
  const [cameraCandidates, setCameraCandidates] = useState<OnlineCameraResult[]>([]);
  const [phoneCandidates, setPhoneCandidates] = useState<OnlinePhoneResult[]>([]);
  const [opticCandidates, setOpticCandidates] = useState<OnlineOpticResult[]>([]);

  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [category, setCategory] = useState<CameraCategory>('APS-C');
  const [colorType, setColorType] = useState<ColorType>('OSC');
  const [sensorW, setSensorW] = useState('23.5');
  const [sensorH, setSensorH] = useState('15.7');
  const [resX, setResX] = useState('6000');
  const [resY, setResY] = useState('4000');
  const [pixelPitch, setPixelPitch] = useState('3.76');

  const [lensRole, setLensRole] = useState<PhoneLensRole>('Main');
  const [actualFocal, setActualFocal] = useState('6.8');
  const [equivFocal, setEquivFocal] = useState('24');
  const [phoneAperture, setPhoneAperture] = useState('1.8');

  const [opticBrand, setOpticBrand] = useState('');
  const [opticModel, setOpticModel] = useState('');
  const [opticType, setOpticType] = useState<OpticType>('Refractor');
  const [focalLength, setFocalLength] = useState('400');
  const [maxAperture, setMaxAperture] = useState('5.6');

  const requestIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const cancelPendingFetch = () => {
    requestIdRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setFetching(false);
  };

  const clearCandidates = () => {
    setFetchedPhoneModules([]);
    setCameraCandidates([]);
    setPhoneCandidates([]);
    setOpticCandidates([]);
  };

  useEffect(() => {
    cancelPendingFetch();
    if (open) {
      setGearSubType(initialMode);
      setFetchStatus(null);
      setUnverifiedFields(null);
      setIsSpecVerified(false);
      clearCandidates();
      if (initialQuery?.trim()) {
        const split = splitBrandAndModelSmart(initialQuery.trim());
        if (kind === 'optic') {
          setOpticBrand(split.brand);
          setOpticModel(split.model);
        } else {
          setBrand(split.brand);
          setModel(split.model);
        }
      }
    }
    return () => {
      cancelPendingFetch();
    };
  }, [open, initialMode, initialQuery, kind]);

  const applySensorPreset = (key: string) => {
    const p = SENSOR_PRESETS[key];
    if (!p) return;
    setSensorW(String(p.w));
    setSensorH(String(p.h));
  };

  const applyCameraResult = (item: OnlineCameraResult, queryToCheck?: string) => {
    if (queryToCheck && !isExactDeviceMatch(queryToCheck, item.sourceTitle)) {
      setFetchStatus({
        type: 'err',
        msg: `Rejected mismatched result "${item.sourceTitle}" for "${queryToCheck}".`,
      });
      return;
    }
    const best = item.profile;
    setBrand(best.brand);
    setModel(best.model);
    setCategory(best.category);
    setColorType(best.colorType);
    setSensorW(String(best.sensorWidthMm));
    setSensorH(String(best.sensorHeightMm));
    setResX(String(best.resolutionX));
    setResY(String(best.resolutionY));
    setPixelPitch(String(best.pixelPitchUm));
    setCameraCandidates([]);
    setIsSpecVerified(true);
    setUnverifiedFields(null);
    setFetchStatus({ type: 'ok', msg: `Auto-filled from exact match "${item.sourceTitle}"` });
  };

  const applyPhoneProfile = (p: PhoneProfile) => {
    if (p.brand && !brand.trim()) setBrand(p.brand);
    if (p.model && !model.trim()) setModel(p.model);
    setLensRole(p.lensRole);
    setSensorW(String(p.sensorWidthMm));
    setSensorH(String(p.sensorHeightMm));
    setResX(String(p.resolutionX));
    setResY(String(p.resolutionY));
    setPixelPitch(String(p.pixelPitchUm));
    setActualFocal(String(p.actualFocalLengthMm));
    setEquivFocal(String(p.equivFocalLengthMm));
    setPhoneAperture(String(p.maxAperture));
    setIsSpecVerified(!p.unverified);
    setUnverifiedFields(p.unverified ? (p.unverifiedFields ?? []) : null);
  };

  const applyOpticResult = (item: OnlineOpticResult, queryToCheck?: string) => {
    if (queryToCheck && !isExactDeviceMatch(queryToCheck, item.sourceTitle)) {
      setFetchStatus({
        type: 'err',
        msg: `Rejected mismatched result "${item.sourceTitle}" for "${queryToCheck}".`,
      });
      return;
    }
    const best = item.profile;
    setOpticBrand(best.brand);
    setOpticModel(best.model);
    setOpticType(best.type);
    setFocalLength(String(best.focalLengthMm));
    setMaxAperture(String(best.maxAperture));
    setOpticCandidates([]);
    setIsSpecVerified(true);
    setUnverifiedFields(null);
    setFetchStatus({ type: 'ok', msg: `Auto-filled from exact match "${item.sourceTitle}"` });
  };

  const handleFetchOnlineSpecs = async () => {
    const query =
      kind === 'optic'
        ? `${opticBrand} ${opticModel}`.trim()
        : `${brand} ${model}`.trim();

    if (!query) {
      setFetchStatus({ type: 'err', msg: 'Enter a brand and model name first.' });
      return;
    }

    cancelPendingFetch();
    const myRequestId = requestIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    setFetching(true);
    setFetchStatus(null);
    clearCandidates();

    try {
      if (kind === 'optic') {
        const localRes = classifyDeviceMatches(
          query,
          optics.map((o) => ({ item: o, name: `${o.brand} ${o.model}`, brand: o.brand, model: o.model }))
        );
        if (localRes.exactMatches.length === 1 && localRes.status === 'exact') {
          const o = localRes.exactMatches[0];
          setOpticBrand(o.brand);
          setOpticModel(o.model);
          setOpticType(o.type);
          setFocalLength(String(o.focalLengthMm));
          setMaxAperture(String(o.maxAperture));
          setFetchStatus({ type: 'ok', msg: `Filled from local database: "${o.brand} ${o.model}"` });
          return;
        }

        const res = await fetchOnlineOptics(query, { signal: controller.signal });
        if (myRequestId !== requestIdRef.current || controller.signal.aborted) return;

        if (res.status === 'exact' && res.exactMatches.length === 1) {
          applyOpticResult(res.exactMatches[0], query);
        } else if (res.status === 'ambiguous' && res.exactMatches.length > 0) {
          setOpticCandidates(res.exactMatches);
          setFetchStatus({
            type: 'warn',
            msg: 'Multiple matches found — choose the exact lens/telescope below.',
          });
        } else {
          setOpticCandidates(res.suggestions);
          setFetchStatus({
            type: 'err',
            msg: `Exact device not found for "${query}". Enter specs manually below${
              res.suggestions.length > 0 ? ' or pick a suggestion.' : '.'
            }`,
          });
        }
      } else if (gearSubType === 'phone') {
        const localRes = classifyDeviceMatches(
          query,
          phones.map((p) => ({ item: p, name: `${p.brand} ${p.model}`, brand: p.brand, model: p.model }))
        );
        if (localRes.exactMatches.length > 0 && localRes.query.brand) {
          const matchedResults: OnlinePhoneResult[] = localRes.exactMatches.map((p) => ({
            profile: p,
            sourceTitle: `${p.brand} ${p.model}`,
            sourceUrl: p.sourceUrl ?? '',
          }));
          setFetchedPhoneModules(matchedResults);
          setBrand(matchedResults[0].profile.brand);
          setModel(matchedResults[0].profile.model);
          applyPhoneProfile(matchedResults[0].profile);
          setFetchStatus({
            type: 'ok',
            msg: `Filled from local database: "${matchedResults[0].sourceTitle}" (${matchedResults.length} lens module${matchedResults.length > 1 ? 's' : ''})`,
          });
          return;
        }

        const res = await fetchOnlinePhones(query, { signal: controller.signal });
        if (myRequestId !== requestIdRef.current || controller.signal.aborted) return;

        if (res.status === 'exact' && res.exactMatches.length > 0) {
          const allMatch = res.exactMatches.every((m) => isExactDeviceMatch(query, m.sourceTitle));
          if (!allMatch) {
            setFetchStatus({
              type: 'err',
              msg: `Rejected mismatched phone result for "${query}". Enter specs manually.`,
            });
          } else {
            setFetchedPhoneModules(res.exactMatches);
            setBrand(res.exactMatches[0].profile.brand);
            setModel(res.exactMatches[0].profile.model);
            applyPhoneProfile(res.exactMatches[0].profile);
            setFetchStatus({
              type: 'ok',
              msg: `Auto-filled from exact match "${res.exactMatches[0].sourceTitle}" (${res.exactMatches.length} lens module${res.exactMatches.length > 1 ? 's' : ''})`,
            });
          }
        } else if (res.status === 'ambiguous' && res.exactMatches.length > 0) {
          setPhoneCandidates(res.exactMatches);
          setFetchStatus({
            type: 'warn',
            msg: 'Multiple phone matches found — choose the exact device below.',
          });
        } else {
          setPhoneCandidates(res.suggestions);
          setFetchStatus({
            type: 'err',
            msg: `Exact device not found for "${query}". Enter specs manually below${
              res.suggestions.length > 0 ? ' or pick a suggestion.' : '.'
            }`,
          });
        }
      } else {
        const localRes = classifyDeviceMatches(
          query,
          cameras.map((c) => ({ item: c, name: `${c.brand} ${c.model}`, brand: c.brand, model: c.model }))
        );
        if (localRes.exactMatches.length === 1 && localRes.status === 'exact') {
          const c = localRes.exactMatches[0];
          setBrand(c.brand);
          setModel(c.model);
          setCategory(c.category);
          setColorType(c.colorType);
          setSensorW(String(c.sensorWidthMm));
          setSensorH(String(c.sensorHeightMm));
          setResX(String(c.resolutionX));
          setResY(String(c.resolutionY));
          setPixelPitch(String(c.pixelPitchUm));
          setFetchStatus({ type: 'ok', msg: `Filled from local database: "${c.brand} ${c.model}"` });
          return;
        }

        const res = await fetchOnlineCameras(query, { signal: controller.signal });
        if (myRequestId !== requestIdRef.current || controller.signal.aborted) return;

        if (res.status === 'exact' && res.exactMatches.length === 1) {
          applyCameraResult(res.exactMatches[0], query);
        } else if (res.status === 'ambiguous' && res.exactMatches.length > 0) {
          setCameraCandidates(res.exactMatches);
          setFetchStatus({
            type: 'warn',
            msg: 'Multiple camera matches found — choose the exact device below.',
          });
        } else {
          setCameraCandidates(res.suggestions);
          setFetchStatus({
            type: 'err',
            msg: `Exact device not found for "${query}". Enter specs manually below${
              res.suggestions.length > 0 ? ' or pick a suggestion.' : '.'
            }`,
          });
        }
      }
    } catch (err) {
      if (isAbortError(err) || myRequestId !== requestIdRef.current) return;
      const reason = err instanceof Error ? err.message : 'Failed to fetch online specs';
      setFetchStatus({
        type: 'err',
        msg: `Fetch failed: ${reason}`,
      });
    } finally {
      if (myRequestId === requestIdRef.current) {
        abortRef.current = null;
        setFetching(false);
      }
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const uid = `custom-${Date.now().toString(36)}`;

    if (kind === 'optic') {
      const fl = Number.parseFloat(focalLength) || 200;
      const ap = Number.parseFloat(maxAperture) || 4.0;
      onAddOptic({
        id: uid,
        brand: opticBrand.trim() || 'Custom',
        model: opticModel.trim() || `${fl}mm f/${ap}`,
        type: opticType,
        focalLengthMm: fl,
        maxAperture: ap,
        isCustom: true,
      });
      onClose();
      return;
    }

    const w = Number.parseFloat(sensorW) || 23.5;
    const h = Number.parseFloat(sensorH) || 15.7;
    const rx = Number.parseInt(resX, 10) || 6000;
    const ry = Number.parseInt(resY, 10) || 4000;
    const pitch = Number.parseFloat(pixelPitch) || Number(((w * 1000) / rx).toFixed(2));

    if (gearSubType === 'phone') {
      onAddPhone({
        id: uid,
        brand: brand.trim() || 'Custom',
        model: model.trim() || 'Custom Phone',
        lensRole,
        sensorWidthMm: w,
        sensorHeightMm: h,
        actualFocalLengthMm: Number.parseFloat(actualFocal) || 6.8,
        equivFocalLengthMm: Number.parseFloat(equivFocal) || 24,
        maxAperture: Number.parseFloat(phoneAperture) || 1.8,
        resolutionX: rx,
        resolutionY: ry,
        pixelPitchUm: pitch,
        isCustom: true,
      });
    } else {
      onAddCamera({
        id: uid,
        brand: brand.trim() || 'Custom',
        model: model.trim() || 'Custom Camera',
        category,
        sensorWidthMm: w,
        sensorHeightMm: h,
        resolutionX: rx,
        resolutionY: ry,
        pixelPitchUm: pitch,
        colorType,
        isCustom: true,
      });
    }
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className="astro-scroll max-h-[88dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {kind === 'optic'
              ? 'Add Custom Lens / Telescope'
              : 'Add Custom Camera / Phone'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3">
          {kind === 'camera-or-phone' ? (
            <>
              <Tabs
                value={gearSubType}
                onValueChange={(v) => {
                  cancelPendingFetch();
                  setGearSubType(v as 'camera' | 'phone');
                  setFetchStatus(null);
                  clearCandidates();
                }}
              >
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="camera">Camera / Astro Cam</TabsTrigger>
                  <TabsTrigger value="phone">Smartphone</TabsTrigger>
                </TabsList>
              </Tabs>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                  <span>Brand</span>
                  <Input
                    placeholder={gearSubType === 'phone' ? 'Apple / Samsung / iQOO' : 'Canon / Sony / ZWO'}
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    required
                  />
                </label>
                <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                  <span>Model</span>
                  <Input
                    placeholder={gearSubType === 'phone' ? 'Galaxy S25 Ultra / Z9' : 'EOS R1 / Alpha a7C'}
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    required
                  />
                </label>
              </div>

              <Button
                type="button"
                variant="secondary"
                className="w-full border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                onClick={handleFetchOnlineSpecs}
                disabled={fetching}
              >
                {fetching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Globe className="h-3.5 w-3.5" />
                )}
                <span>
                  {fetching
                    ? 'Fetching specs online…'
                    : `Auto-Fetch ${gearSubType === 'phone' ? 'Phone' : 'Camera'} Specs Online`}
                </span>
              </Button>

              {fetchStatus && (
                <div
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] ${
                    fetchStatus.type === 'ok'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : fetchStatus.type === 'warn'
                        ? 'bg-amber-500/15 text-amber-500'
                        : 'bg-red-500/15 text-red-400'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>{fetchStatus.msg}</span>
                </div>
              )}

              {cameraCandidates.length > 0 && (
                <div className="space-y-1">
                  {cameraCandidates.map((item) => (
                    <button
                      key={item.profile.id}
                      type="button"
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-input)] px-2.5 py-1.5 text-left text-[11px] hover:border-[var(--accent)] cursor-pointer"
                      onClick={() => applyCameraResult(item)}
                    >
                      <strong>{item.sourceTitle}</strong> — {item.profile.sensorWidthMm}×{item.profile.sensorHeightMm}mm
                    </button>
                  ))}
                </div>
              )}

              {phoneCandidates.length > 0 && (
                <div className="space-y-1">
                  {phoneCandidates.map((item) => (
                    <button
                      key={item.profile.id}
                      type="button"
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-input)] px-2.5 py-1.5 text-left text-[11px] hover:border-[var(--accent)] cursor-pointer"
                      onClick={() => {
                        setBrand(item.profile.brand);
                        setModel(item.profile.model);
                        applyPhoneProfile(item.profile);
                        setPhoneCandidates([]);
                        setFetchStatus({ type: 'ok', msg: `Applied "${item.sourceTitle}" (${item.profile.lensRole})` });
                      }}
                    >
                      <strong>{item.sourceTitle}</strong> — {item.profile.lensRole} ({item.profile.equivFocalLengthMm}mm)
                    </button>
                  ))}
                </div>
              )}

              {fetchedPhoneModules.length > 1 && (
                <div className="flex flex-wrap gap-1">
                  {fetchedPhoneModules.map((m) => (
                    <Button
                      key={m.profile.id}
                      type="button"
                      size="xs"
                      variant={
                        lensRole === m.profile.lensRole &&
                        equivFocal === String(m.profile.equivFocalLengthMm)
                          ? 'default'
                          : 'outline'
                      }
                      className="rounded-full"
                      onClick={() => applyPhoneProfile(m.profile)}
                    >
                      {m.profile.lensRole} ({m.profile.equivFocalLengthMm}mm)
                    </Button>
                  ))}
                </div>
              )}

              <label className="block space-y-1 text-[11px] text-[var(--text-muted)]">
                <span>Quick Sensor Format Preset</span>
                <select
                  className={selectClass}
                  onChange={(e) => applySensorPreset(e.target.value)}
                  defaultValue=""
                >
                  <option value="" disabled>
                    Select a sensor preset (optional)…
                  </option>
                  {Object.keys(SENSOR_PRESETS).map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                  <span>Sensor W (mm)</span>
                  <Input
                    type="number"
                    step="0.01"
                    value={sensorW}
                    onChange={(e) => setSensorW(e.target.value)}
                    required
                  />
                </label>
                <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                  <span>Sensor H (mm)</span>
                  <Input
                    type="number"
                    step="0.01"
                    value={sensorH}
                    onChange={(e) => setSensorH(e.target.value)}
                    required
                  />
                </label>
                <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                  <span>Pixel Pitch (µm)</span>
                  <Input
                    type="number"
                    step="0.01"
                    value={pixelPitch}
                    onChange={(e) => setPixelPitch(e.target.value)}
                    required
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                  <span>Resolution X (px)</span>
                  <Input
                    type="number"
                    value={resX}
                    onChange={(e) => setResX(e.target.value)}
                    required
                  />
                </label>
                <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                  <span>Resolution Y (px)</span>
                  <Input
                    type="number"
                    value={resY}
                    onChange={(e) => setResY(e.target.value)}
                    required
                  />
                </label>
              </div>

              {gearSubType === 'camera' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                    <span>Category</span>
                    <select
                      className={selectClass}
                      value={category}
                      onChange={(e) => setCategory(e.target.value as CameraCategory)}
                    >
                      <option value="Dedicated Astro">Dedicated Astro</option>
                      <option value="Full Frame">Full Frame</option>
                      <option value="APS-C">APS-C</option>
                      <option value="Micro 4/3">Micro 4/3</option>
                      <option value="Medium Format">Medium Format</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                    <span>Sensor Type</span>
                    <select
                      className={selectClass}
                      value={colorType}
                      onChange={(e) => setColorType(e.target.value as ColorType)}
                    >
                      <option value="OSC">OSC (Color)</option>
                      <option value="Mono">Mono</option>
                    </select>
                  </label>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                    <span>Lens Role</span>
                    <select
                      className={selectClass}
                      value={lensRole}
                      onChange={(e) => setLensRole(e.target.value as PhoneLensRole)}
                    >
                      <option value="Main">Main (1x)</option>
                      <option value="Ultrawide">Ultrawide (0.5x)</option>
                      <option value="Telephoto 3x">Telephoto 3x</option>
                      <option value="Periscope 5x">Periscope 5x</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                    <span>Actual Focal (mm)</span>
                    <Input
                      type="number"
                      step="0.01"
                      value={actualFocal}
                      onChange={(e) => setActualFocal(e.target.value)}
                      required
                    />
                  </label>
                  <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                    <span>35mm Equiv (mm)</span>
                    <Input
                      type="number"
                      step="1"
                      value={equivFocal}
                      onChange={(e) => setEquivFocal(e.target.value)}
                      required
                    />
                  </label>
                  <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                    <span>Max Aperture (f/)</span>
                    <Input
                      type="number"
                      step="0.01"
                      value={phoneAperture}
                      onChange={(e) => setPhoneAperture(e.target.value)}
                      required
                    />
                  </label>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                  <span>Brand</span>
                  <Input
                    placeholder="William Optics / Sigma"
                    value={opticBrand}
                    onChange={(e) => setOpticBrand(e.target.value)}
                    required
                  />
                </label>
                <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                  <span>Model</span>
                  <Input
                    placeholder="GT81 / 85mm f/1.4"
                    value={opticModel}
                    onChange={(e) => setOpticModel(e.target.value)}
                    required
                  />
                </label>
              </div>

              <Button
                type="button"
                variant="secondary"
                className="w-full border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                onClick={handleFetchOnlineSpecs}
                disabled={fetching}
              >
                {fetching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Globe className="h-3.5 w-3.5" />
                )}
                <span>
                  {fetching ? 'Fetching specs online…' : 'Auto-Fetch Lens / Scope Specs Online'}
                </span>
              </Button>

              {fetchStatus && (
                <div
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] ${
                    fetchStatus.type === 'ok'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : fetchStatus.type === 'warn'
                        ? 'bg-amber-500/15 text-amber-500'
                        : 'bg-red-500/15 text-red-400'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>{fetchStatus.msg}</span>
                </div>
              )}

              {opticCandidates.length > 0 && (
                <div className="space-y-1">
                  {opticCandidates.map((item) => (
                    <button
                      key={item.profile.id}
                      type="button"
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-input)] px-2.5 py-1.5 text-left text-[11px] hover:border-[var(--accent)] cursor-pointer"
                      onClick={() => applyOpticResult(item)}
                    >
                      <strong>{item.sourceTitle}</strong> — {item.profile.focalLengthMm}mm f/{item.profile.maxAperture}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                  <span>Type</span>
                  <select
                    className={selectClass}
                    value={opticType}
                    onChange={(e) => setOpticType(e.target.value as OpticType)}
                  >
                    <option value="Astrograph">Astrograph</option>
                    <option value="Refractor">Refractor</option>
                    <option value="Reflector / Newt">Reflector / Newt</option>
                    <option value="SCT / Mak">SCT / Mak</option>
                    <option value="Prime Lens">Prime Lens</option>
                    <option value="Zoom Lens">Zoom Lens</option>
                  </select>
                </label>
                <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                  <span>Focal Length (mm)</span>
                  <Input
                    type="number"
                    step="1"
                    value={focalLength}
                    onChange={(e) => setFocalLength(e.target.value)}
                    required
                  />
                </label>
                <label className="space-y-1 text-[11px] text-[var(--text-muted)]">
                  <span>Aperture (f-stop)</span>
                  <Input
                    type="number"
                    step="0.1"
                    value={maxAperture}
                    onChange={(e) => setMaxAperture(e.target.value)}
                    required
                  />
                </label>
              </div>
            </>
          )}

          {!isSpecVerified && (
            <div className="flex items-start gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-600 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {unverifiedFields && unverifiedFields.length > 0
                  ? `Unverified data — derived/estimated fields: ${unverifiedFields.join(', ')}. Verify before saving.`
                  : 'Unverified data — double-check these specs before saving.'}
              </span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Save to My Gear</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
