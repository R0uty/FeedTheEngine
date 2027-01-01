/** Text and controls compared with the normal size. */
export const INTERFACE_SIZES = [100, 115, 130] as const;
export const CAMERA_SPEED = { least: 50, most: 200 } as const;

/** Choices of this browser and not of a game, so they are not part of a save. */
export interface Settings {
  /** In percent. */
  readonly interfaceSize: (typeof INTERFACE_SIZES)[number];
  /** In percent. */
  readonly cameraSpeed: number;
  /** More light, less smoke, and no ash or snow in the air, sparks or flicker. */
  readonly calmEffects: boolean;
  /** Buildings stand up from the ground of a ball. Takes a graphics card some effort. */
  readonly raised: boolean;
  /** Names the next step above the build bar. */
  readonly guide: boolean;
  /** Shows the Demonsmith beside the build bar, where there is room. */
  readonly smith: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  interfaceSize: 100,
  cameraSpeed: 100,
  calmEffects: false,
  raised: true,
  guide: true,
  smith: true,
};

export interface SettingsControls {
  change(settings: Partial<Settings>): void;
}
