/** Canonical values: docs/GAME_DESIGN.md. */
export const CORRUPTION = {
  /** Tiles from the middle of a Demon Engine, before technologies. */
  reach: 16,
  /** The speed of ordinary machines on corrupted ground, and of Demon Engines. 100 is normal. */
  machinePercent: 150,
  demonPercent: 125,
} as const;

/** Reach is counted in these parts of a tile, so that it can grow a little in every tick. */
export const PARTS_PER_TILE = 600;
/** One tile in 15 seconds, and back in 30. */
export const GROWTH_PER_TICK = 2;
export const DECAY_PER_TICK = 1;
