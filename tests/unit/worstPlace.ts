import type { Tile } from '../../src/shared/building';
import type { PlanetKind } from '../../src/shared/planet';
import { makePlanet, type BeltPlanet } from '../../src/world/belt';
import { gridOf, squaredDistance } from '../../src/world/grid';
import { firstOres, judge, LANDING_SAMPLE, whatIsLeft } from '../../src/world/landing';
import { makeSystem } from '../../src/world/system';
import type { Landing } from './beltLanding';

const GRID = gridOf('belt');
/** No first ore reaches a field whose middle is further away. */
const LOST_WITHIN = 40;

export interface WorstPlace extends Landing {
  /** How far the second-nearest crystal field or mass grave is, whichever is further. In tiles. */
  away: number;
}

/** The planet of a kind in each of the first systems. */
export const planetsOf = (kind: PlanetKind, count = 50) =>
  Array.from({ length: count }, (_, i) => {
    const system = makeSystem(i + 1);
    return { system, planet: system.planets.findIndex((planet) => planet.kind === kind) };
  });

/** The square of the distance to the second-nearest field that the judge would count, or -1. */
function secondNearest(planet: BeltPlanet, at: Tile, item: 'crystal' | 'soul_essence'): number {
  const land = (tile: Tile) => planet.land[GRID.key(tile.x, tile.y)];
  const [, second] = planet.fields
    .filter((field) => field.item === item && land(field) === land(at))
    .map((field) => ({ field, far: squaredDistance(GRID, at, field) }))
    .filter(
      ({ field, far }) =>
        far > LOST_WITHIN ** 2 || whatIsLeft(planet, at, firstOres(planet, at), field).isEnough,
    )
    .sort((a, b) => a.far - b.far);
  return second?.far ?? -1;
}

/**
 * Of all allowed places, the one whose second-nearest crystal field or mass grave is furthest away.
 * Looks at the places that the generator counts, which is every fourth tile in both directions.
 */
export function worstPlace(planets: readonly Pick<Landing, 'system' | 'planet'>[]): WorstPlace {
  let worst: WorstPlace | null = null;
  let most = -1;
  for (const { system, planet } of planets) {
    const { seed, kind } = system.planets[planet] ?? {};
    if (seed === undefined || !kind) throw new Error('No such planet');
    const ground = makePlanet(seed, kind);
    for (const at of LANDING_SAMPLE.places) {
      const far = Math.max(
        secondNearest(ground, at, 'crystal'),
        secondNearest(ground, at, 'soul_essence'),
      );
      // The judge takes longest, so it comes last.
      if (far <= most || !judge(ground, at).ok) continue;
      most = far;
      worst = { system, planet, at, away: Math.sqrt(far) };
    }
  }
  if (!worst) throw new Error('No place is allowed');
  return worst;
}
