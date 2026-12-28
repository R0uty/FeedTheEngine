export const VOLUME_KINDS = ['all', 'effects', 'ambience'] as const;
export type VolumeKind = (typeof VOLUME_KINDS)[number];

/** From 0 to 1. `all` applies on top of the other two. */
export type Volume = Readonly<Record<VolumeKind, number>>;

export const DEFAULT_VOLUME: Volume = { all: 0.7, effects: 0.8, ambience: 0.8 };

export interface VolumeControls {
  set(kind: VolumeKind, value: number): void;
}
