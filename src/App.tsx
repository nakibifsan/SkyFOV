import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { GitCompare, Search } from 'lucide-react';
import { SPRINGS, VARIANTS } from './motion/tokens';
import { SkyMap, type SkyMapHandle } from './components/SkyMap';
import { NightPlanner } from './components/NightPlanner';
import { SetupPanel } from './components/SetupPanel';
import { BottomSheet, type SheetDetent } from './components/BottomSheet';
import { PaRulerDial } from './components/PaRulerDial';
import { GearSearchModal, type SearchModalKind } from './components/GearSearchModal';
import { CustomGearModal, type CustomModalKind } from './components/CustomGearModal';
import { Button } from './components/ui/button';
import { PRESET_LOCATIONS } from './constants/surveys';
import { computeAstroStats, formatAngle } from './utils/astroMath';
import { isTargetVisibleFromLocation } from './utils/ephemeris';
import { parseUrlState } from './utils/urlState';
import { useGyroTargeting } from './hooks/useGyroTargeting';
import { altAzToRaDec } from './utils/gyroMath';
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

const DEFAULT_LOCATION = PRESET_LOCATIONS[7];

function getLocalMeridianSkyCenter(
  location: Pick<ObserverLocation, 'latitude' | 'longitude'>,
  date: Date
): { raDeg: number; decDeg: number } {
  const az = location.latitude >= 0 ? 180 : 0;
  return altAzToRaDec(60, az, location, date);
}

const INITIAL_TARGET: SkyTarget = {
  id: 'unselected',
  name: 'No target selected',
  catalog: 'NGC',
  type: 'Deep-Sky Object',
  raDeg: 83.8221,
  decDeg: -5.3911,
  sizeArcminW: 0,
  sizeArcminH: 0,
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
  const skyMapRef = useRef<SkyMapHandle | null>(null);

  const [baseCameras, setBaseCameras] = useState<CameraProfile[]>([]);
  const [basePhones, setBasePhones] = useState<PhoneProfile[]>([]);
  const [baseOptics, setBaseOptics] = useState<OpticProfile[]>([]);
  const [targets, setTargets] = useState<SkyTarget[]>([]);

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

  const [isLiveTime, setIsLiveTime] = useState<boolean>(true);
  const [observationTime, setObservationTime] = useState<Date>(() => new Date());
  const [location, setLocation] = useState<ObserverLocation>(DEFAULT_LOCATION);

  const initialSkyCenter = useMemo(
    () => getLocalMeridianSkyCenter(DEFAULT_LOCATION, observationTime),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [target, setTarget] = useState<SkyTarget>({
    ...INITIAL_TARGET,
    raDeg: initialSkyCenter.raDeg,
    decDeg: initialSkyCenter.decDeg,
  });
  const [hasSelectedTarget, setHasSelectedTarget] = useState<boolean>(
    Boolean(urlInit.targetId)
  );
  const [framingRaDeg, setFramingRaDeg] = useState<number>(
    urlInit.raDeg ?? initialSkyCenter.raDeg
  );
  const [framingDecDeg, setFramingDecDeg] = useState<number>(
    urlInit.decDeg ?? initialSkyCenter.decDeg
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

  // Open Gears panel by default on desktop; keep 'peek' on mobile for max sky space
  const [sheetDetent, setSheetDetent] = useState<SheetDetent>(() =>
    typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches
      ? 'half'
      : 'peek'
  );
  const [sheetTab, setSheetTab] = useState<'gear' | 'visibility'>('gear');

  const [searchModal, setSearchModal] = useState<{
    kind: SearchModalKind;
    slot: 1 | 2;
  } | null>(null);
  const [customModal, setCustomModal] = useState<{
    kind: CustomModalKind;
    slot: 1 | 2;
    initialMode?: 'camera' | 'phone';
  } | null>(null);

  // Live observation clock tick (every 15 seconds while in LIVE mode)
  useEffect(() => {
    if (!isLiveTime) return;
    const id = window.setInterval(() => {
      setObservationTime(new Date());
    }, 15_000);
    return () => window.clearInterval(id);
  }, [isLiveTime]);

  const handleObservationTimeChange = useCallback((next: Date) => {
    setIsLiveTime(false);
    setObservationTime(next);
  }, []);

  const handleResetToLiveTime = useCallback(() => {
    setIsLiveTime(true);
    setObservationTime(new Date());
  }, []);

  const handleLocationChange = useCallback(
    (nextLoc: ObserverLocation) => {
      setLocation(nextLoc);
      if (!hasSelectedTarget && !gyro.active) {
        const nextCenter = getLocalMeridianSkyCenter(nextLoc, observationTime);
        setFramingRaDeg(nextCenter.raDeg);
        setFramingDecDeg(nextCenter.decDeg);
        skyMapRef.current?.gotoRaDec(nextCenter.raDeg, nextCenter.decDeg);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasSelectedTarget, observationTime]
  );

  // Live Gyroscope Point-to-Sky targeting
  const handleGyroSkyUpdate = useCallback((raDeg: number, decDeg: number, rollDeg?: number) => {
    skyMapRef.current?.gotoRaDec(raDeg, decDeg);
    if (typeof rollDeg === 'number' && Number.isFinite(rollDeg)) {
      setSetup1((prev) => ({ ...prev, paDeg: Math.round(rollDeg) }));
    }
  }, []);

  const {
    gyro,
    toggleGyro,
    toggleFreeze,
    pauseGyro,
    toggleSyncPa,
    syncToTarget,
    resetCalibration,
  } = useGyroTargeting({
    location,
    observationTime,
    onUpdateSky: handleGyroSkyUpdate,
  });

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
              setHasSelectedTarget(true);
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

  // Apply Night Red theme + status bar color
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', nightRed ? 'night-red' : 'light');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', nightRed ? '#050000' : '#F5F5F7');
    }
  }, [nightRed]);

  const visibleTargets = useMemo(
    () => targets.filter((t) => isTargetVisibleFromLocation(t, location)),
    [targets, location]
  );

  const selectedCamera1 = cameras.find((c) => c.id === setup1.cameraId);
  const selectedPhone1 = phones.find((p) => p.id === setup1.phoneId);
  const selectedOptic1 = optics.find((o) => o.id === setup1.opticId);

  const stats1 = useMemo(
    () => computeAstroStats(setup1, selectedCamera1, selectedPhone1, selectedOptic1, target),
    [setup1, selectedCamera1, selectedPhone1, selectedOptic1, target]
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

  const activeSetupLabel = useMemo(() => {
    if (setup1.mode === 'phone') {
      return selectedPhone1
        ? `${selectedPhone1.model} · ${selectedPhone1.lensRole}`
        : 'Smartphone';
    }
    const camShort = selectedCamera1?.model ?? 'Camera';
    const optShort = selectedOptic1?.model ?? 'Optic';
    return `${camShort} + ${optShort}`;
  }, [setup1.mode, selectedCamera1, selectedPhone1, selectedOptic1]);

  const handleSelectTarget = (next: SkyTarget) => {
    setTarget(next);
    setHasSelectedTarget(true);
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
    <MotionConfig reducedMotion="user" transition={SPRINGS.expressive}>
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#020306] text-[var(--text-main)]">
      {/* Full-Bleed Real Sky Map Canvas */}
      <SkyMap
        ref={skyMapRef}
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
        onToggleNightRed={() => setNightRed((v) => !v)}
        onUpdateFramingCenter={(ra, dec) => {
          setFramingRaDeg(ra);
          setFramingDecDeg(dec);
        }}
        onResetFramingToTarget={() => {
          setFramingRaDeg(target.raDeg);
          setFramingDecDeg(target.decDeg);
        }}
        visibleTargets={visibleTargets}
        observationTime={observationTime}
        isLiveTime={isLiveTime}
        onObservationTimeChange={handleObservationTimeChange}
        onResetToLiveTime={handleResetToLiveTime}
        gyro={gyro}
        onToggleGyro={toggleGyro}
        onToggleFreeze={toggleFreeze}
        onPauseGyro={pauseGyro}
        onToggleSyncPa={toggleSyncPa}
        onSyncCompass={() => syncToTarget(target.raDeg, target.decDeg)}
        onResetCalibration={resetCalibration}
      />

      {/* Top Floating Target Search Island (aligned with Gears panel on desktop) */}
      <header
        className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center px-3 md:px-4"
        style={{
          paddingTop: 'max(12px, env(safe-area-inset-top))',
          paddingLeft: 'max(12px, env(safe-area-inset-left))',
          paddingRight: 'max(12px, env(safe-area-inset-right))',
        }}
      >
        <button
          type="button"
          onClick={() => setSearchModal({ kind: 'target', slot: 1 })}
          className="glass-island pointer-events-auto flex h-11 w-full items-center gap-2 rounded-full px-4 text-left transition-all hover:brightness-[0.98] cursor-pointer md:w-[396px]"
        >
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={1.8} />
          {hasSelectedTarget ? (
            <>
              <span className="truncate text-[12.5px] font-semibold text-[var(--text-main)]">
                {target.name}
                {target.commonName ? (
                  <span className="font-normal text-[var(--text-muted)]">
                    {' '}
                    — {target.commonName}
                  </span>
                ) : null}
              </span>
              <span className="ml-auto shrink-0 font-mono-tabular text-[10.5px] text-[var(--text-muted)]">
                {target.sizeArcminW}&apos;×{target.sizeArcminH}&apos;
              </span>
            </>
          ) : (
            <span className="truncate text-[12.5px] text-[var(--text-muted)]">
              Search targets (Messier, NGC, IC…)
            </span>
          )}
        </button>
      </header>

      {/* iOS-Style Bottom Sheet (Peek -> Half -> Full) */}
      <BottomSheet
        detent={sheetDetent}
        onDetentChange={setSheetDetent}
        peekContent={
          <div className="space-y-2">
            {/* Compact Active Setup + Live FOV */}
            <div className="flex items-baseline justify-between gap-2">
              <div className="min-w-0 truncate text-[13px] font-semibold tracking-tight text-[var(--text-main)]">
                {activeSetupLabel}
              </div>
              <div className="shrink-0 font-mono-tabular text-[12px] font-semibold text-[var(--accent)]">
                {formatAngle(stats1.mosaicFovWDeg)} × {formatAngle(stats1.mosaicFovHDeg)}
              </div>
            </div>

            {/* Tactile Horizontal PA° Ruler Dial */}
            <PaRulerDial
              value={setup1.paDeg}
              onChange={(paDeg) => setSetup1((s) => ({ ...s, paDeg }))}
            />
          </div>
        }
      >
        {/* Sheet Section Switcher (Gear & Optics | Visibility) with layoutId pill glide */}
        <div className="mb-3 flex items-center gap-1 rounded-full border-[0.5px] border-[var(--border)] bg-[var(--bg-input)] p-0.5">
          {(['gear', 'visibility'] as const).map((tab) => {
            const active = sheetTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setSheetTab(tab)}
                className={`relative flex-1 rounded-full py-1.5 text-[11.5px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--text-main)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                {active && (
                  <motion.div
                    layoutId="sheet-tab-pill"
                    transition={SPRINGS.pillGlide}
                    className="absolute inset-0 rounded-full bg-[var(--bg-panel)] shadow-sm"
                  />
                )}
                <span className="relative z-10">
                  {tab === 'gear' ? 'Gear & Optics' : "Tonight's Visibility"}
                </span>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {sheetTab === 'gear' ? (
            <motion.div
              key="tab-gear"
              initial={VARIANTS.tabBlurSwap.initial}
              animate={VARIANTS.tabBlurSwap.animate}
              exit={VARIANTS.tabBlurSwap.exit}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4"
            >
              <SetupPanel
                label="Primary Setup"
                accentColor="primary"
                targetSelected={hasSelectedTarget}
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
                className="w-full"
                onClick={() => setCompareEnabled((v) => !v)}
              >
                <GitCompare className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>
                  {compareEnabled ? 'Hide Comparison Setup #2' : 'Compare Setup #2'}
                </span>
              </Button>

              {compareEnabled && (
                <div className="border-t border-[var(--border)] pt-3">
                  <SetupPanel
                    label="Setup #2 (Compare)"
                    accentColor="secondary"
                    targetSelected={hasSelectedTarget}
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
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="tab-visibility"
              initial={VARIANTS.tabBlurSwap.initial}
              animate={VARIANTS.tabBlurSwap.animate}
              exit={VARIANTS.tabBlurSwap.exit}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <NightPlanner
                target={target}
                location={location}
                onLocationChange={handleLocationChange}
                observationTime={observationTime}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </BottomSheet>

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
            ? hasSelectedTarget
              ? target.id
              : ''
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
    </MotionConfig>
  );
}
