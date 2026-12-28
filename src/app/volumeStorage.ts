import { DEFAULT_VOLUME, VOLUME_KINDS, type Volume } from '../shared/volume';
import { readJson, writeJson, type Place } from './browserStorage';

// A setting of this browser and not of a game, so it is not part of a save.

const KEY = 'volume';

const isVolume = (value: unknown): value is Volume =>
  typeof value === 'object' &&
  value !== null &&
  VOLUME_KINDS.every((kind) => {
    const level: unknown = (value as Record<string, unknown>)[kind];
    return typeof level === 'number' && level >= 0 && level <= 1;
  });

export function loadVolume(place: Place): Volume {
  const value = readJson(place, KEY);
  return isVolume(value) ? value : DEFAULT_VOLUME;
}

export const storeVolume = (place: Place, volume: Volume): void => writeJson(place, KEY, volume);
