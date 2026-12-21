import { useEffect, useMemo, useState } from 'react';
import {
  GitCompare,
  Moon,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { SkyMap } from './components/SkyMap';
import { NightPlanner } from './components/NightPlanner';
import { SetupPanel } from './components/SetupPanel';
import { GearSearchModal, type SearchModalKind } from './components/GearSearchModal';
import { CustomGearModal, type CustomModalKind } from './components/CustomGearModal';
import { Button } from './components/ui/button';
import { PRESET_LOCATIONS } from './constants/surveys';
import { computeAstroStats, formatDec, formatRa } from './utils/astroMath';
import { isTargetVisibleFromLocation } from './utils/ephemeris';
import { parseUrlState } from './utils/urlState';
import type {
  CameraProfile,
  ObserverLocation,
  OpticProfile,
  PhoneProfile,
  SetupConfig,
  SkyTarget,
} from './types/astro';

const STORAGE_CUSTOM_CAMERAS = 'skyfov_custom_cameras_v1';
const STORAGE_CUSTOM_PHONES = 'skyfov_custom_phones_v1';
const STORAGE_CUSTOM_OPTICS = 'skyfov_custom_optics_v1';

const DEFAULT_TARGET: SkyTarget = {
  id: 'M42',
  name: 'M42',
  commonName: 'Orion Nebula',
  catalog: 'Messier',
  type: 'Emission Nebula',
  raDeg: 83.8221,
  decDeg: -5.3911,
  sizeArcminW: 85,
  sizeArcminH: 60,
  magnitude: 4.0,
  constellation: 'Ori',
  bestSeason: 'Winter',
};

const DEFAULT_SETUP_1: SetupConfig = {
  mode: 'camera',
  cameraId: 'zwo-asi2600mc',
  phoneId: 'iphone-16pro-main',
  opticId: 'wo-redcat-51',
  modifierFactor: 1.0,
  mosaicCols: 1,
  mosaicRows: 1,
  mosaicOverlapPct: 15,
  paDeg: 0,
};

const DEFAULT_SETUP_2: SetupConfig = {
  mode: 'phone',
  cameraId: 'sony-a7iv',
  phoneId: 'iphone-16pro-tele',
  opticId: 'samyang-135-20',
  modifierFactor: 1.0,
  mosaicCols: 1,
  mosaicRows: 1,
  mosaicOverlapPct: 15,
  paDeg: 0,
};

function readLocalJson<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is T => Boolean(item && typeof item === 'object' && 'id' in item))
      : [];
  } catch {
    return [];
  }
}

export default function App() {
  const urlInit = useMemo(() => parseUrlState(), []);

  const [baseCameras, setBaseCameras] = useState<CameraProfile[]>([]);
  const [basePhones, setBasePhones] = useState<PhoneProfile[]>([]);
  const [baseOptics, setBaseOptics] = useState<OpticProfile[]>([]);
  const [targets, setTargets] = useState<SkyTarget[]>([DEFAULT_TARGET]);

  const [customCameras, setCustomCameras] = useState<CameraProfile[]>(() =>
    readLocalJson<CameraProfile>(STORAGE_CUSTOM_CAMERAS)
  );
  const [customPhones, setCustomPhones] = useState<PhoneProfile[]>(() =>
    readLocalJson<PhoneProfile>(STORAGE_CUSTOM_PHONES)
  );
  const [customOptics, setCustomOptics] = useState<OpticProfile[]>(() =>
    readLocalJson<OpticProfile>(STORAGE_CUSTOM_OPTICS)
  );

  const cameras = useMemo(() => [...customCameras, ...baseCameras], [customCameras, baseCameras]);
  const phones = useMemo(() => [...customPhones, ...basePhones], [customPhones, basePhones]);
  const optics = useMemo(() => [...customOptics, ...baseOptics], [customOptics, baseOptics]);

  const [target, setTarget] = useState<SkyTarget>(DEFAULT_TARGET);
  const [framingRaDeg, setFramingRaDeg] = useState<number>(
    urlInit.raDeg ?? DEFAULT_TARGET.raDeg
  );
  const [framingDecDeg, setFramingDecDeg] = useState<number>(
    urlInit.decDeg ?? DEFAULT_TARGET.decDeg
  );
  const [surveyId, setSurveyId] = useState<string>(urlInit.surveyId ?? 'dss2');

  const [setup1, setSetup1] = useState<SetupConfig>({
    ...DEFAULT_SETUP_1,
    ...urlInit.setup1,
  });
  const [compareEnabled, setCompareEnabled] = useState<boolean>(
    Boolean(urlInit.compareEnabled)
  );
  const [setup2, setSetup2] = useState<SetupConfig>({
    ...DEFAULT_SETUP_2,
    ...urlInit.setup2,
  });

  const [nightRed, setNightRed] = useState<boolean>(Boolean(urlInit.nightRed));
  // Default to Dhaka, Bangladesh (index 7 in PRESET_LOCATIONS)
  const [location, setLocation] = useState<ObserverLocation>(PRESET_LOCATIONS[7]);
  const [dateStr, setDateStr] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  });

  const [searchModal, setSearchModal] = useState<{
    kind: SearchModalKind;
    slot: 1 | 2;
  } | null>(null);
  const [customModal, setCustomModal] = useState<{
    kind: CustomModalKind;
    slot: 1 | 2;
    initialMode?: 'camera' | 'phone';
  } | null>(null);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Load JSON databases
  useEffect(() => {
    Promise.all([
      fetch('/data/cameras.json').then((r) => r.json()),
      fetch('/data/phones.json').then((r) => r.json()),
      fetch('/data/optics.json').then((r) => r.json()),
      fetch('/data/targets.json').then((r) => r.json()),
    ])
      .then(
        ([cams, phs, opts, targs]: [
          CameraProfile[],
          PhoneProfile[],
          OpticProfile[],
          SkyTarget[],
        ]) => {
          setBaseCameras(cams);
          setBasePhones(phs);
          setBaseOptics(opts);
          setTargets(targs);

          if (urlInit.targetId) {
            const found = targs.find(
              (t) =>
                t.id.toLowerCase() === urlInit.targetId?.toLowerCase() ||
                t.name.toLowerCase() === urlInit.targetId?.toLowerCase()
            );
            if (found) {
              setTarget(found);
              if (urlInit.raDeg === undefined || urlInit.decDeg === undefined) {
                setFramingRaDeg(found.raDeg);
                setFramingDecDeg(found.decDeg);
              }
            }
          }
        }
      )
      .catch((err) => {
        console.error('Failed to load catalog JSON:', err);
      });
  }, [urlInit.targetId, urlInit.raDeg, urlInit.decDeg]);

  // Apply Night Red theme
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', nightRed ? 'night-red' : 'dark');
  }, [nightRed]);

  // Filter catalog targets that are actually visible from the user's location
  const visibleTargets = useMemo(
    () => targets.filter((t) => isTargetVisibleFromLocation(t, location)),
    [targets, location]
  );

  const stats1 = useMemo(
    () =>
      computeAstroStats(
        setup1,
        cameras.find((c) => c.id === setup1.cameraId),
        phones.find((p) => p.id === setup1.phoneId),
        optics.find((o) => o.id === setup1.opticId),
        target
      ),
    [setup1, cameras, phones, optics, target]
  );

  const stats2 = useMemo(
    () =>
      computeAstroStats(
        setup2,
        cameras.find((c) => c.id === setup2.cameraId),
        phones.find((p) => p.id === setup2.phoneId),
        optics.find((o) => o.id === setup2.opticId),
        target
      ),
    [setup2, cameras, phones, optics, target]
  );

  const handleSelectTarget = (next: SkyTarget) => {
    setTarget(next);
    setFramingRaDeg(next.raDeg);
    setFramingDecDeg(next.decDeg);
    if (next.catalog === 'Sesame') {
      setTargets((prev) => (prev.some((t) => t.id === next.id) ? prev : [next, ...prev]));
    }
  };

  const handleAddCustomCamera = (cam: CameraProfile) => {
    if (!cameras.some((c) => c.id === cam.id)) {
      const next = [cam, ...customCameras];
      setCustomCameras(next);
      localStorage.setItem(STORAGE_CUSTOM_CAMERAS, JSON.stringify(next));
    }
    if (customModal?.slot === 2) {
      setSetup2((s) => ({ ...s, mode: 'camera', cameraId: cam.id }));
    } else {
      setSetup1((s) => ({ ...s, mode: 'camera', cameraId: cam.id }));
    }
  };

  const handleAddCustomPhone = (phone: PhoneProfile) => {
    if (!phones.some((p) => p.id === phone.id)) {
      const next = [phone, ...customPhones];
      setCustomPhones(next);
      localStorage.setItem(STORAGE_CUSTOM_PHONES, JSON.stringify(next));
    }
    if (customModal?.slot === 2) {
      setSetup2((s) => ({ ...s, mode: 'phone', phoneId: phone.id }));
    } else {
      setSetup1((s) => ({ ...s, mode: 'phone', phoneId: phone.id }));
    }
  };

  const handleAddCustomOptic = (optic: OpticProfile) => {
    if (!optics.some((o) => o.id === optic.id)) {
      const next = [optic, ...customOptics];
      setCustomOptics(next);
      localStorage.setItem(STORAGE_CUSTOM_OPTICS, JSON.stringify(next));
    }
    if (customModal?.slot === 2) {
      setSetup2((s) => ({ ...s, mode: 'camera', opticId: optic.id }));
    } else {
      setSetup1((s) => ({ ...s, mode: 'camera', opticId: optic.id }));
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-[var(--bg-root)] text-[var(--text-main)]">
      {/* Top Header (Deep Navy-Blue, clean 2-row layout on mobile, 1-row on desktop) */}
      <header className="z-30 flex shrink-0 flex-col gap-2 border-b border-slate-800 bg-[var(--bg-header)] px-3 py-2 text-[var(--text-header)] md:h-13 md:flex-row md:items-center md:justify-between md:gap-3 md:px-4 md:py-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <img
              src="/favicon.svg"
              alt="SkyFOV"
              className="h-6 w-6 shrink-0 rounded-md"
            />
            <strong className="text-sm tracking-tight">SkyFOV</strong>
          </div>

          {/* Mobile-only right controls */}
          <div className="flex items-center gap-1.5 md:hidden">
            <Button
              type="button"
              size="xs"
              variant="ghost"
              className="h-7 border border-slate-700 bg-slate-900/70 px-2.5 text-slate-100 hover:bg-slate-800"
              onClick={() => setMobileSidebarOpen((v) => !v)}
              aria-label="Toggle Gear Sidebar"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Gear</span>
            </Button>

            <Button
              type="button"
              size="xs"
              variant={nightRed ? 'destructive' : 'ghost'}
              className={
                nightRed
                  ? 'h-7 px-2.5'
                  : 'h-7 border border-slate-700 bg-slate-900/70 px-2.5 text-slate-100 hover:bg-slate-800'
              }
              onClick={() => setNightRed((v) => !v)}
              title="Toggle Red-Light Night Mode for field use"
            >
              <Moon className="h-3.5 w-3.5" />
              <span>Night</span>
            </Button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSearchModal({ kind: 'target', slot: 1 })}
          className="flex w-full items-center gap-2 rounded-lg border border-slate-700/90 bg-slate-900/90 px-3 py-1.5 text-left text-slate-100 transition-colors hover:border-sky-400 cursor-pointer overflow-hidden md:max-w-xl md:flex-1"
        >
          <Search className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          <span className="truncate text-xs font-semibold">
            {target.name}
            {target.commonName ? ` — ${target.commonName}` : ''}
          </span>
          <span className="ml-auto whitespace-nowrap font-mono text-[10.5px] text-slate-400">
            <span className="sm:hidden">{target.sizeArcminW}&apos;×{target.sizeArcminH}&apos;</span>
            <span className="hidden sm:inline">
              {target.sizeArcminW}&apos;×{target.sizeArcminH}&apos; • {formatRa(target.raDeg)}{' '}
              {formatDec(target.decDeg)}
            </span>
          </span>
        </button>

        {/* Desktop-only right controls */}
        <div className="hidden items-center gap-2 md:flex">
          <Button
            type="button"
            size="sm"
            variant={nightRed ? 'destructive' : 'ghost'}
            className={nightRed ? '' : 'text-slate-200 border border-slate-700 hover:bg-slate-800'}
            onClick={() => setNightRed((v) => !v)}
            title="Toggle Red-Light Night Mode for field use"
          >
            <Moon className="h-3.5 w-3.5" />
            <span>Night Red</span>
          </Button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="relative flex min-h-0 flex-1">
        {/* Smooth Gaussian-blur backdrop behind mobile Gears drawer */}
        <div
          className={`fixed inset-0 z-40 bg-black/45 backdrop-blur-md transition-opacity duration-300 ease-out md:hidden ${
            mobileSidebarOpen
              ? 'pointer-events-auto opacity-100'
              : 'pointer-events-none opacity-0'
          }`}
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden={!mobileSidebarOpen}
        />
        {/* Left Sidebar */}
        <aside
          className={`z-50 flex w-[340px] shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg-panel)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:w-[min(340px,88vw)] max-md:shadow-2xl ${
            mobileSidebarOpen ? 'max-md:translate-x-0' : 'max-md:-translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2.5 md:hidden">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Gear &amp; Optics
            </span>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Close Gear Sidebar"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-3">
            <SetupPanel
              label="Primary Setup"
              accentColor="primary"
              setup={setup1}
              onChange={setSetup1}
              cameras={cameras}
              phones={phones}
              optics={optics}
              stats={stats1}
              onOpenSearch={(kind) => setSearchModal({ kind, slot: 1 })}
              onOpenCustom={(kind) =>
                setCustomModal({ kind, slot: 1, initialMode: setup1.mode })
              }
            />

            <Button
              type="button"
              variant={compareEnabled ? 'secondary' : 'outline'}
              className="w-full border-dashed"
              onClick={() => setCompareEnabled((v) => !v)}
            >
              <GitCompare className="h-3.5 w-3.5" />
              <span>
                {compareEnabled ? 'Hide Comparison Setup #2' : '+ Compare Setup #2'}
              </span>
            </Button>

            {compareEnabled && (
              <SetupPanel
                label="Setup #2 (Compare)"
                accentColor="secondary"
                setup={setup2}
                onChange={setSetup2}
                cameras={cameras}
                phones={phones}
                optics={optics}
                stats={stats2}
                onOpenSearch={(kind) => setSearchModal({ kind, slot: 2 })}
                onOpenCustom={(kind) =>
                  setCustomModal({ kind, slot: 2, initialMode: setup2.mode })
                }
              />
            )}
          </div>
        </aside>

        {/* Sky Viewport + Bottom Night Planner */}
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1">
            <SkyMap
              framingRaDeg={framingRaDeg}
              framingDecDeg={framingDecDeg}
              target={target}
              location={location}
              surveyId={surveyId}
              onSurveyChange={setSurveyId}
              setup1={setup1}
              stats1={stats1}
              compareEnabled={compareEnabled}
              setup2={setup2}
              stats2={stats2}
              nightRed={nightRed}
              onUpdateFramingCenter={(ra, dec) => {
                setFramingRaDeg(ra);
                setFramingDecDeg(dec);
              }}
              onResetFramingToTarget={() => {
                setFramingRaDeg(target.raDeg);
                setFramingDecDeg(target.decDeg);
              }}
              onPaChange={(paDeg) =>
                setSetup1((s) => ({ ...s, paDeg }))
              }
              visibleTargets={visibleTargets}
            />
          </div>

          <NightPlanner
            target={target}
            location={location}
            onLocationChange={setLocation}
            dateStr={dateStr}
            onDateStrChange={setDateStr}
          />
        </main>
      </div>

      {/* Search Dialog */}
      <GearSearchModal
        open={Boolean(searchModal)}
        kind={searchModal?.kind ?? 'camera'}
        onClose={() => setSearchModal(null)}
        cameras={cameras}
        phones={phones}
        optics={optics}
        targets={targets}
        location={location}
        selectedId={
          searchModal?.kind === 'target'
            ? target.id
            : searchModal?.slot === 2
              ? searchModal.kind === 'camera'
                ? setup2.cameraId
                : searchModal.kind === 'phone'
                  ? setup2.phoneId
                  : setup2.opticId
              : searchModal?.kind === 'camera'
                ? setup1.cameraId
                : searchModal?.kind === 'phone'
                  ? setup1.phoneId
                  : setup1.opticId
        }
        onSelectCamera={(cam) => {
          const slot = searchModal?.slot ?? 1;
          const updater = (s: SetupConfig): SetupConfig => ({
            ...s,
            mode: 'camera',
            cameraId: cam.id,
          });
          if (slot === 1) setSetup1(updater);
          else setSetup2(updater);
        }}
        onSelectPhone={(phone) => {
          const slot = searchModal?.slot ?? 1;
          const updater = (s: SetupConfig): SetupConfig => ({
            ...s,
            mode: 'phone',
            phoneId: phone.id,
          });
          if (slot === 1) setSetup1(updater);
          else setSetup2(updater);
        }}
        onSelectOptic={(optic) => {
          const slot = searchModal?.slot ?? 1;
          const updater = (s: SetupConfig): SetupConfig => ({
            ...s,
            opticId: optic.id,
            zoomFocalMm: undefined,
          });
          if (slot === 1) setSetup1(updater);
          else setSetup2(updater);
        }}
        onSelectTarget={handleSelectTarget}
        onImportCamera={(cam) => {
          if (!cameras.some((c) => c.id === cam.id)) {
            const next = [cam, ...customCameras];
            setCustomCameras(next);
            localStorage.setItem(STORAGE_CUSTOM_CAMERAS, JSON.stringify(next));
          }
        }}
        onImportPhone={(phone) => {
          if (!phones.some((p) => p.id === phone.id)) {
            const next = [phone, ...customPhones];
            setCustomPhones(next);
            localStorage.setItem(STORAGE_CUSTOM_PHONES, JSON.stringify(next));
          }
        }}
        onImportOptic={(optic) => {
          if (!optics.some((o) => o.id === optic.id)) {
            const next = [optic, ...customOptics];
            setCustomOptics(next);
            localStorage.setItem(STORAGE_CUSTOM_OPTICS, JSON.stringify(next));
          }
        }}
      />

      {/* Custom Add Dialog */}
      <CustomGearModal
        open={Boolean(customModal)}
        kind={customModal?.kind ?? 'camera-or-phone'}
        initialMode={customModal?.initialMode}
        onClose={() => setCustomModal(null)}
        onAddCamera={handleAddCustomCamera}
        onAddPhone={handleAddCustomPhone}
        onAddOptic={handleAddCustomOptic}
      />
    </div>
  );
}
