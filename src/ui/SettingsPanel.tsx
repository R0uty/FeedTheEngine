import type { ReactNode } from 'react';
import { CAMERA_SPEED, INTERFACE_SIZES, type SettingsControls } from '../shared/settings';
import { VOLUME_KINDS, type VolumeControls, type VolumeKind } from '../shared/volume';
import { Button } from './Button';
import { useSettingsStore } from './settingsStore';
import { useVolumeStore } from './volumeStore';

const VOLUMES: Record<VolumeKind, string> = {
  all: 'Everything',
  effects: 'Machines and building',
  ambience: 'Wind',
};
const SIZES = { 100: 'Normal', 115: 'Large', 130: 'Largest' } as const;

export function SettingsPanel({
  controls,
  volume,
  className = 'absolute top-7 right-0 z-10 w-88 panel p-1',
}: {
  controls: SettingsControls;
  volume: VolumeControls;
  /** Where it is and what frames it. */
  className?: string;
}) {
  const settings = useSettingsStore();
  const levels = useVolumeStore();
  return (
    <section aria-label="Settings" className={`whitespace-normal ${className}`} data-hud>
      <Heading>Sound</Heading>
      {VOLUME_KINDS.map((kind) => (
        <Slider
          key={kind}
          label={VOLUMES[kind]}
          range={[0, 100]}
          value={Math.round(levels[kind] * 100)}
          onChange={(percent) => volume.set(kind, percent / 100)}
        />
      ))}
      <Heading>View</Heading>
      <div role="group" aria-label="Interface size" className="flex items-center gap-1 py-1">
        <span className="w-36">Interface size</span>
        {INTERFACE_SIZES.map((size) => (
          <Button
            key={size}
            aria-pressed={settings.interfaceSize === size}
            onClick={() => controls.change({ interfaceSize: size })}
          >
            {SIZES[size]}
          </Button>
        ))}
      </div>
      <Slider
        label="Camera speed"
        range={[CAMERA_SPEED.least, CAMERA_SPEED.most]}
        value={settings.cameraSpeed}
        onChange={(cameraSpeed) => controls.change({ cameraSpeed })}
      />
      <Switch
        label="Calmer effects: brighter, less smoke, no ash or flicker"
        on={settings.calmEffects}
        onChange={(calmEffects) => controls.change({ calmEffects })}
      />
      <Switch
        label="Raised buildings: turn off if the game runs slowly"
        on={settings.raised}
        onChange={(raised) => controls.change({ raised })}
      />
      <Heading>Help</Heading>
      <Switch
        label="Name the next step above the build bar"
        on={settings.guide}
        onChange={(guide) => controls.change({ guide })}
      />
      <Switch
        label="Show the Demonsmith in a wide window"
        on={settings.smith}
        onChange={(smith) => controls.change({ smith })}
      />
    </section>
  );
}

const Heading = ({ children }: { children: ReactNode }) => (
  <h3 className="mt-2 border-b border-bronze/30 font-title text-[1.1em] first:mt-0">{children}</h3>
);

// The keys of the game do nothing while a control has the focus, so these give it up again.

function Slider({
  label,
  range: [min, max],
  value,
  onChange,
}: {
  label: string;
  range: readonly [number, number];
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center gap-2 py-1">
      <span className="w-36">{label}</span>
      <input
        type="range"
        className="min-w-0 flex-1 accent-bronze [color-scheme:dark]"
        min={min}
        max={max}
        step={5}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        onPointerUp={(event) => event.currentTarget.blur()}
      />
      <span className="w-9 text-right tabular-nums">{value}%</span>
    </label>
  );
}

function Switch({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 py-1">
      <input
        type="checkbox"
        className="accent-bronze [color-scheme:dark]"
        checked={on}
        onChange={(event) => onChange(event.target.checked)}
        onPointerUp={(event) => event.currentTarget.blur()}
      />
      {label}
    </label>
  );
}
