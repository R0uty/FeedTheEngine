import { DEFAULT_VOLUME, VOLUME_KINDS, type Volume } from '../shared/volume';

// A setting of this browser and not of a game, so it is not part of a save.

const KEY = 'volume';

/** A function, because only naming `localStorage` already fails when site data is blocked. */
type Place = () => Pick<Storage, 'getItem' | 'setItem'>;

const isVolume = (value: unknown): value is Volume =>
  typeof value === 'object' &&
  value !== null &&
  VOLUME_KINDS.every((kind) => {
    const level: unknown = (value as Record<string, unknown>)[kind];
    return typeof level === 'number' && level >= 0 && level <= 1;
  });

export function loadVolume(place: Place): Volume {
  try {
    const value: unknown = JSON.parse(place().getItem(KEY) ?? 'null');
    return isVolume(value) ? value : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
}

export function storeVolume(place: Place, volume: Volume): void {
  try {
    place().setItem(KEY, JSON.stringify(volume));
  } catch {
    // It still holds until the page is closed.
  }
}
