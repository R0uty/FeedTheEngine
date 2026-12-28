import type { ItemId } from '../shared/items';

/** Canonical values: docs/GAME_DESIGN.md. */
export const BARGE = {
  /** Items each way, before technologies. A pad holds as many waiting to leave, and as many arrived. */
  load: 200,
  /** One way, in ticks. */
  ticks: 1200,
  fuel: 'refined_essence' satisfies ItemId as ItemId,
  /** Burnt for each round trip, and by the landing. */
  fuelPerTrip: 10,
  /** A pad at home holds this much. */
  fuelStore: 20,
  /** Which input of a pad at home takes the fuel, and nothing else. The other takes the cargo. */
  fuelPort: 1,
} as const;
