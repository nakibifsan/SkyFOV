import { motion } from 'framer-motion';
import { Camera, Grid2x2, Plus, Search, Smartphone, Telescope } from 'lucide-react';
import { formatAngle } from '../utils/astroMath';
import { SPRINGS } from '../motion/tokens';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Slider } from './ui/slider';
import { DropdownSelect } from './ui/dropdown-select';
import type {
  CameraProfile,
  ComputedAstroStats,
  OpticProfile,
  PhoneProfile,
  SetupConfig,
} from '../types/astro';

interface SetupPanelProps {
  label: string;
  accentColor: 'primary' | 'secondary';
  targetSelected: boolean;
  setup: SetupConfig;
  onChange: (next: SetupConfig) => void;
  cameras: CameraProfile[];
  phones: PhoneProfile[];
  optics: OpticProfile[];
  stats: ComputedAstroStats;
  onOpenSearch: (kind: 'camera' | 'phone' | 'optic') => void;
  onOpenCustom: (kind: 'camera-or-phone' | 'optic') => void;
}

const MODIFIER_PRESETS = [
  { label: '1.0× Native', value: '1' },
  { label: '0.7× Reducer', value: '0.7' },
  { label: '0.8× Reducer', value: '0.8' },
  { label: '1.4× TC', value: '1.4' },
  { label: '2.0× Barlow', value: '2' },
];

const MOSAIC_PRESETS = [
  { label: '1×1', cols: 1, rows: 1 },
  { label: '2×1', cols: 2, rows: 1 },
  { label: '1×2', cols: 1, rows: 2 },
  { label: '2×2', cols: 2, rows: 2 },
];

const FIT_LABELS: Record<
  ComputedAstroStats['framingFit'],
  { text: string; variant: 'good' | 'caution' | 'warn' | 'secondary' }
> = {
  'fits-comfortably': { text: 'Fits', variant: 'good' },
  'tight-fit': { text: 'Tight', variant: 'caution' },
  clips: { text: 'Clips', variant: 'warn' },
  'needs-mosaic': { text: 'Mosaic', variant: 'warn' },
  'very-small': { text: 'Wide', variant: 'secondary' },
};

export function SetupPanel({
  label,
  accentColor,
  targetSelected,
  setup,
  onChange,
  cameras,
  phones,
  optics,
  stats,
  onOpenSearch,
  onOpenCustom,
}: SetupPanelProps) {
  const selectedCamera = cameras.find((c) => c.id === setup.cameraId) ?? cameras[0];
  const selectedPhone = phones.find((p) => p.id === setup.phoneId) ?? phones[0];
  const selectedOptic = optics.find((o) => o.id === setup.opticId) ?? optics[0];

  const isZoom =
    setup.mode === 'camera' &&
    selectedOptic?.type === 'Zoom Lens' &&
    selectedOptic.minFocalMm &&
    selectedOptic.maxFocalMm;

  const fitInfo = FIT_LABELS[stats.framingFit];
  const isMosaic = setup.mosaicCols > 1 || setup.mosaicRows > 1;

  const cameraOptions = cameras.map((c) => ({
    value: c.id,
    label: `${c.brand} ${c.model}`,
    meta: c.category,
  }));

  const phoneOptions = phones.map((p) => ({
    value: p.id,
    label: `${p.brand} ${p.model}`,
    meta: `${p.lensRole} ${p.equivFocalLengthMm}mm`,
  }));

  const opticOptions = optics.map((o) => ({
    value: o.id,
    label: `${o.brand} ${o.model}`,
    meta: `${o.minFocalMm && o.maxFocalMm ? `${o.minFocalMm}-${o.maxFocalMm}mm` : `${o.focalLengthMm}mm`} f/${o.maxAperture}`,
  }));

  return (
    <div className="space-y-2.5 py-0.5">
      {/* Header Row with Pill-Segmented Camera | Phone Switcher */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor:
                accentColor === 'primary' ? 'var(--accent)' : 'var(--text-main)',
            }}
          />
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
            {label}
          </span>
        </div>

        <div className="inline-flex h-8 items-center justify-center rounded-full bg-[var(--bg-input)] border-[0.5px] border-[var(--border)] p-0.5">
          {(['camera', 'phone'] as const).map((m) => {
            const active = setup.mode === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => onChange({ ...setup, mode: m })}
                className={`relative inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-[11px] transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--text-main)] font-semibold'
                    : 'text-[var(--text-muted)] font-medium hover:text-[var(--text-main)]'
                }`}
              >
                {active && (
                  <motion.div
                    layoutId={`mode-pill-${accentColor}`}
                    transition={SPRINGS.pillGlide}
                    className="absolute inset-0 rounded-full bg-[var(--bg-panel)] shadow-sm"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1">
                  {m === 'camera' ? (
                    <Camera className="h-3 w-3" strokeWidth={1.6} />
                  ) : (
                    <Smartphone className="h-3 w-3" strokeWidth={1.6} />
                  )}
                  <span>{m === 'camera' ? 'Camera' : 'Phone'}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Camera or Phone Picker */}
      {setup.mode === 'camera' ? (
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[var(--text-muted)]">
              Camera / Sensor
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => onOpenSearch('camera')}
              >
                <Search className="h-3 w-3" strokeWidth={1.6} />
                <span>Search</span>
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => onOpenCustom('camera-or-phone')}
              >
                <Plus className="h-3 w-3" strokeWidth={1.6} />
                <span>Custom</span>
              </Button>
            </div>
          </div>
          <DropdownSelect
            ariaLabel="Select Camera"
            value={selectedCamera?.id ?? ''}
            onValueChange={(val) => onChange({ ...setup, cameraId: val })}
            options={cameraOptions}
          />
        </div>
      ) : (
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[var(--text-muted)]">
              Smartphone &amp; Lens
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => onOpenSearch('phone')}
              >
                <Search className="h-3 w-3" strokeWidth={1.6} />
                <span>Search</span>
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => onOpenCustom('camera-or-phone')}
              >
                <Plus className="h-3 w-3" strokeWidth={1.6} />
                <span>Custom</span>
              </Button>
            </div>
          </div>
          <DropdownSelect
            ariaLabel="Select Smartphone"
            value={selectedPhone?.id ?? ''}
            onValueChange={(val) => onChange({ ...setup, phoneId: val })}
            options={phoneOptions}
          />
        </div>
      )}

      {/* Optic Picker (only in Camera mode) */}
      {setup.mode === 'camera' && (
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
              <Telescope className="h-3 w-3" strokeWidth={1.6} />
              <span>Lens / Telescope</span>
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => onOpenSearch('optic')}
              >
                <Search className="h-3 w-3" strokeWidth={1.6} />
                <span>Search</span>
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => onOpenCustom('optic')}
              >
                <Plus className="h-3 w-3" strokeWidth={1.6} />
                <span>Custom</span>
              </Button>
            </div>
          </div>
          <DropdownSelect
            ariaLabel="Select Lens or Telescope"
            value={selectedOptic?.id ?? ''}
            onValueChange={(val) =>
              onChange({
                ...setup,
                opticId: val,
                zoomFocalMm: undefined,
              })
            }
            options={opticOptions}
          />

          {isZoom && selectedOptic.minFocalMm && selectedOptic.maxFocalMm && (
            <div className="space-y-1 pt-0.5">
              <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                <span>Zoom Focal Length</span>
                <span className="font-mono-tabular font-semibold text-[var(--text-main)]">
                  {setup.zoomFocalMm ?? selectedOptic.focalLengthMm} mm
                </span>
              </div>
              <Slider
                min={selectedOptic.minFocalMm}
                max={selectedOptic.maxFocalMm}
                step={1}
                value={[setup.zoomFocalMm ?? selectedOptic.focalLengthMm]}
                onValueChange={([v]) => onChange({ ...setup, zoomFocalMm: v })}
              />
            </div>
          )}
        </div>
      )}

      {/* Modifier + Mosaic Grid Row */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <span className="text-[11px] font-medium text-[var(--text-muted)]">
            Reducer / Barlow
          </span>
          <DropdownSelect
            ariaLabel="Optics Modifier"
            value={String(setup.modifierFactor)}
            onValueChange={(val) =>
              onChange({ ...setup, modifierFactor: Number.parseFloat(val) })
            }
            options={MODIFIER_PRESETS}
          />
        </div>

        <div className="space-y-1">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
            <Grid2x2 className="h-3 w-3" strokeWidth={1.6} />
            <span>Mosaic</span>
          </span>
          <div className="flex h-9 items-center rounded-xl border-[0.5px] border-[var(--border)] bg-[var(--bg-input)] p-0.5">
            {MOSAIC_PRESETS.map((mp) => {
              const active =
                setup.mosaicCols === mp.cols && setup.mosaicRows === mp.rows;
              return (
                <button
                  key={mp.label}
                  type="button"
                  onClick={() =>
                    onChange({ ...setup, mosaicCols: mp.cols, mosaicRows: mp.rows })
                  }
                  className={`relative flex-1 h-full rounded-[9px] font-mono-tabular text-[10.5px] transition-colors cursor-pointer ${
                    active
                      ? 'text-[var(--text-main)] font-semibold'
                      : 'text-[var(--text-muted)] font-medium hover:text-[var(--text-main)]'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId={`mosaic-pill-${accentColor}`}
                      transition={SPRINGS.pillGlide}
                      className="absolute inset-0 rounded-[9px] bg-[var(--bg-panel)] shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{mp.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {isMosaic && (
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
            <span>Mosaic Overlap</span>
            <span className="font-mono-tabular font-semibold text-[var(--text-main)]">
              {setup.mosaicOverlapPct}%
            </span>
          </div>
          <Slider
            min={5}
            max={40}
            step={1}
            value={[setup.mosaicOverlapPct]}
            onValueChange={([v]) => onChange({ ...setup, mosaicOverlapPct: v })}
          />
        </div>
      )}

      {/* Clean Hairline Optical Telemetry Table (Zero Nested Boxes) */}
      <div className="divide-y divide-[var(--border)] border-t border-[var(--border)] pt-0.5 text-[11.5px]">
        <div className="flex items-center justify-between py-1.5">
          <span className="text-[var(--text-muted)]">Field of View</span>
          <span className="font-mono-tabular font-semibold">
            {formatAngle(stats.mosaicFovWDeg)} × {formatAngle(stats.mosaicFovHDeg)}
          </span>
        </div>
        <div className="flex items-center justify-between py-1.5">
          <span className="text-[var(--text-muted)]">Effective Focal</span>
          <span className="font-mono-tabular font-semibold">
            {stats.effectiveFocalMm.toFixed(0)} mm · f/{stats.effectiveAperture.toFixed(1)}
          </span>
        </div>
        <div className="flex items-center justify-between py-1.5">
          <span className="text-[var(--text-muted)]">Image Scale</span>
          <span className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold">
            {stats.imageScaleArcsecPx.toFixed(2)}&quot;/px
            <Badge variant={stats.samplingStatus === 'well-sampled' ? 'good' : 'caution'}>
              {stats.samplingStatus}
            </Badge>
          </span>
        </div>
        <div className="flex items-center justify-between py-1.5">
          <span className="text-[var(--text-muted)]">NPF / 500 Rule</span>
          <span className="font-mono-tabular font-semibold">
            {stats.npfRuleSec.toFixed(1)}s{' '}
            <span className="font-normal text-[var(--text-muted)]">
              / {stats.rule500Sec.toFixed(1)}s
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between py-1.5">
          <span className="text-[var(--text-muted)]">Target Fit</span>
          {targetSelected ? (
            <Badge variant={fitInfo.variant}>
              {fitInfo.text} · {stats.framingCoveragePct}%
            </Badge>
          ) : (
            <span className="text-[var(--text-muted)]">Select a target</span>
          )}
        </div>
      </div>
    </div>
  );
}
