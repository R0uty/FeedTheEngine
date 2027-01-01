import { CAMERA_SPEED, DEFAULT_SETTINGS, INTERFACE_SIZES, type Settings } from '../shared/settings';
import { readJson, writeJson, type Place } from './browserStorage';

const KEY = 'settings';

/** Takes over whatever can be used, one by one, so that a later version may add settings. */
export function loadSettings(place: Place): Settings {
  const value = readJson(place, KEY);
  const { interfaceSize, cameraSpeed, calmEffects, raised, guide, smith } = (
    typeof value === 'object' && value !== null ? value : {}
  ) as Partial<Record<keyof Settings, unknown>>;
  const { least, most } = CAMERA_SPEED;
  return {
    interfaceSize:
      INTERFACE_SIZES.find((size) => size === interfaceSize) ?? DEFAULT_SETTINGS.interfaceSize,
    cameraSpeed:
      typeof cameraSpeed === 'number' && cameraSpeed >= least && cameraSpeed <= most
        ? cameraSpeed
        : DEFAULT_SETTINGS.cameraSpeed,
    calmEffects: typeof calmEffects === 'boolean' ? calmEffects : DEFAULT_SETTINGS.calmEffects,
    raised: typeof raised === 'boolean' ? raised : DEFAULT_SETTINGS.raised,
    guide: typeof guide === 'boolean' ? guide : DEFAULT_SETTINGS.guide,
    smith: typeof smith === 'boolean' ? smith : DEFAULT_SETTINGS.smith,
  };
}

export const storeSettings = (place: Place, settings: Settings): void =>
  writeJson(place, KEY, settings);
