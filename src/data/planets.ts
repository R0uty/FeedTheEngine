import type { ItemCounts } from '../shared/items';
import type { PlanetId } from '../shared/planet';

/** Canonical values: docs/GAME_DESIGN.md. */
export const PLANETS: Readonly<Record<PlanetId, { name: string; cold: boolean }>> = {
  home: { name: 'Cinder', cold: false },
  frozen: { name: 'Rime', cold: true },
};

/** What the first landing takes from the Core at home, and brings to the new one. */
export const LANDING_STOCK: Readonly<ItemCounts> = {
  iron_plate: 500,
  copper_plate: 200,
  steel: 200,
  cog: 100,
  relay: 50,
};
