import { Camera, Plus, Search, Smartphone, Telescope } from 'lucide-react';
import { formatAngle } from '../utils/astroMath';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { Slider } from './ui/slider';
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
  { label: '1.0× (Native)', value: 1.0 },
  { label: '0.7× Reducer', value: 0.7 },
  { label: '0.8× Reducer', value: 0.8 },
  { label: '1.4× Teleconverter', value: 1.4 },
  { label: '2.0× Barlow', value: 2.0 },
];

const FIT_LABELS: Record<
  ComputedAstroStats['framingFit'],
  { text: string; variant: 'good' | 'caution' | 'warn' | 'secondary' }
> = {
  'fits-comfortably': { text: 'Fits Comfortably', variant: 'good' },
  'tight-fit': { text: 'Tight Fit', variant: 'caution' },
  clips: { text: 'Clips Target', variant: 'warn' },
  'needs-mosaic': { text: 'Needs Mosaic', variant: 'warn' },
  'very-small': { text: 'Wide Field / Small Target', variant: 'secondary' },
};

const selectClass =
  'h-8 w-full rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-2 text-xs text-[var(--text-main)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]';

export function SetupPanel({
  label,
  accentColor,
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
  const samplingVariant =
    stats.samplingStatus === 'well-sampled'
      ? 'good'
      : stats.samplingStatus === 'under-sampled'
        ? 'caution'
        : 'warn';

  return (
    <Card
      className={`p-3 space-y-2.5 border-t-2 ${
        accentColor === 'primary' ? 'border-t-[var(--accent)]' : 'border-t-[var(--accent-2)]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
          {label}
        </span>

        <Tabs
          value={setup.mode}
          onValueChange={(val) => onChange({ ...setup, mode: val as 'camera' | 'phone' })}
        >
          <TabsList>
            <TabsTrigger value="camera">
              <Camera className="h-3 w-3" />
              <span>Camera</span>
            </TabsTrigger>
            <TabsTrigger value="phone">
              <Smartphone className="h-3 w-3" />
              <span>Phone</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Camera or Phone Picker */}
      {setup.mode === 'camera' ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
              Camera / Sensor
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => onOpenSearch('camera')}
              >
                <Search className="h-3 w-3" />
                <span>Search</span>
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => onOpenCustom('camera-or-phone')}
              >
                <Plus className="h-3 w-3" />
                <span>Custom</span>
              </Button>
            </div>
          </div>
          <select
            aria-label="Select Camera"
            className={selectClass}
            value={selectedCamera?.id ?? ''}
            onChange={(e) => onChange({ ...setup, cameraId: e.target.value })}
          >
            {cameras.map((c) => (
              <option key={c.id} value={c.id}>
                {c.brand} {c.model} ({c.category})
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
              Smartphone &amp; Built-in Lens
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => onOpenSearch('phone')}
              >
                <Search className="h-3 w-3" />
                <span>Search</span>
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => onOpenCustom('camera-or-phone')}
              >
                <Plus className="h-3 w-3" />
                <span>Custom</span>
              </Button>
            </div>
          </div>
          <select
            aria-label="Select Smartphone"
            className={selectClass}
            value={selectedPhone?.id ?? ''}
            onChange={(e) => onChange({ ...setup, phoneId: e.target.value })}
          >
            {phones.map((p) => (
              <option key={p.id} value={p.id}>
                {p.brand} {p.model} — {p.lensRole} ({p.equivFocalLengthMm}mm eq)
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Optic Picker (only in Camera mode) */}
      {setup.mode === 'camera' && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)]">
              <Telescope className="h-3 w-3" />
              <span>Lens / Telescope</span>
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => onOpenSearch('optic')}
              >
                <Search className="h-3 w-3" />
                <span>Search</span>
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => onOpenCustom('optic')}
              >
                <Plus className="h-3 w-3" />
                <span>Custom</span>
              </Button>
            </div>
          </div>
          <select
            aria-label="Select Lens or Telescope"
            className={selectClass}
            value={selectedOptic?.id ?? ''}
            onChange={(e) =>
              onChange({
                ...setup,
                opticId: e.target.value,
                zoomFocalMm: undefined,
              })
            }
          >
            {optics.map((o) => (
              <option key={o.id} value={o.id}>
                {o.brand} {o.model} (
                {o.minFocalMm && o.maxFocalMm
                  ? `${o.minFocalMm}-${o.maxFocalMm}mm`
                  : `${o.focalLengthMm}mm`}{' '}
                f/{o.maxAperture})
              </option>
            ))}
          </select>

          {isZoom && selectedOptic.minFocalMm && selectedOptic.maxFocalMm && (
            <div className="space-y-1 pt-0.5">
              <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                <span>Zoom Focal Length</span>
                <span className="font-mono text-[var(--text-main)]">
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

      {/* Optics Modifier */}
      <div className="space-y-1">
        <span className="text-[11px] text-[var(--text-muted)]">Optics Modifier</span>
        <select
          aria-label="Optics Modifier"
          className={selectClass}
          value={setup.modifierFactor}
          onChange={(e) =>
            onChange({ ...setup, modifierFactor: Number.parseFloat(e.target.value) })
          }
        >
          {MODIFIER_PRESETS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      {/* Computed Stats */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-input)] p-2.5 space-y-1.5 text-[11.5px]">
        <div className="flex items-center justify-between">
          <span className="text-[var(--text-muted)]">FOV</span>
          <span className="font-mono font-semibold">
            {formatAngle(stats.mosaicFovWDeg)} × {formatAngle(stats.mosaicFovHDeg)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[var(--text-muted)]">Effective Focal</span>
          <span className="font-mono font-semibold">
            {stats.effectiveFocalMm.toFixed(1)} mm (f/{stats.effectiveAperture.toFixed(1)})
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[var(--text-muted)]">Image Scale</span>
          <span className="inline-flex items-center gap-1.5 font-mono font-semibold">
            {stats.imageScaleArcsecPx.toFixed(2)} &quot;/px
            <Badge variant={samplingVariant}>{stats.samplingStatus}</Badge>
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[var(--text-muted)]">NPF Untracked</span>
          <span className="font-mono font-semibold">
            {stats.npfRuleSec.toFixed(1)}s{' '}
            <span className="font-normal text-[var(--text-muted)]">
              (500: {stats.rule500Sec.toFixed(1)}s)
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[var(--text-muted)]">Target Fit</span>
          <Badge variant={fitInfo.variant}>
            {fitInfo.text} ({stats.framingCoveragePct}%)
          </Badge>
        </div>
      </div>
    </Card>
  );
}
