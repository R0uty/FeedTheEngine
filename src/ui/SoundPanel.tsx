import { VOLUME_KINDS, type VolumeControls, type VolumeKind } from '../shared/volume';
import { useVolumeStore } from './volumeStore';

const LABELS: Record<VolumeKind, string> = {
  all: 'Everything',
  effects: 'Machines and building',
  ambience: 'Wind',
};

export function SoundPanel({ controls }: { controls: VolumeControls }) {
  const volume = useVolumeStore();
  return (
    <section
      aria-label="Sound"
      className="absolute top-7 right-0 z-10 w-80 border border-bronze/50 bg-iron p-2"
      data-hud
    >
      {VOLUME_KINDS.map((kind) => (
        <label key={kind} className="flex items-center gap-2 py-1">
          <span className="w-36">{LABELS[kind]}</span>
          <input
            type="range"
            className="min-w-0 flex-1 accent-bronze [color-scheme:dark]"
            min={0}
            max={100}
            step={5}
            value={Math.round(volume[kind] * 100)}
            onChange={(event) => controls.set(kind, Number(event.target.value) / 100)}
            // The keys of the game do nothing while a control has the focus.
            onPointerUp={(event) => event.currentTarget.blur()}
          />
          <span className="w-9 text-right tabular-nums">{Math.round(volume[kind] * 100)}%</span>
        </label>
      ))}
    </section>
  );
}
