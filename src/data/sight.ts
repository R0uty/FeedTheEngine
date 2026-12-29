import { isPoleType, isTransportType, type BuildingType } from '../shared/building';

/** Canonical values: docs/GAME_DESIGN.md. In tiles. */
export const START_SIGHT = 34;
const SMALL = 8;
const LARGE = 14;

/** How far from its own edge a building uncovers the ground for good. */
export function sightOf(type: BuildingType): number {
  // It lay there long before anyone came.
  if (type === 'dead_engine') return 0;
  return isTransportType(type) || isPoleType(type) ? SMALL : LARGE;
}
