import type { DepartureSummary } from '../shared/hud';
import { itemEntries, type ItemCounts } from '../shared/items';
import type { SimulationState } from '../simulation/simulation';

const total = (counts: Readonly<ItemCounts>) =>
  itemEntries(counts).reduce((sum, [, count]) => sum + count, 0);

/** What the planet before this one gave. `null` on the first one, and in linked games. */
export function summaryOf({ journey }: SimulationState): DepartureSummary | null {
  if (!journey?.left) return null;
  const { planets } = journey.system;
  const [left, here] = [planets[journey.left.planet], planets[journey.planet]];
  if (!left || !here) return null;
  const { ticks, extracted, delivered, cargo } = journey.left;
  return {
    left: left.name,
    here: here.name,
    ticks,
    extracted: total(extracted),
    delivered: total(delivered),
    cargo: total(cargo),
  };
}
