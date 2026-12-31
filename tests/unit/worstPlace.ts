import { LANDING } from '../../src/data/landing';
import type { Tile } from '../../src/shared/building';
import type { PlanetKind } from '../../src/shared/planet';
import { makePlanet } from '../../src/world/belt';
import { gridOf, squaredDistance } from '../../src/world/grid';
import { fieldsThatCount, judge, LOST_WITHIN } from '../../src/world/landing';
import type { OreField } from '../../src/world/oreField';
import { makeSystem } from '../../src/world/system';
import type { Landing } from './beltLanding';

const GRID = gridOf('belt');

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

type Deep = 'crystal' | 'soul_essence';

/** The squares of the distances to these fields, the second one of each kind, and of both the larger. */
function secondOf(fields: readonly OreField[], at: Tile): number {
  const nearest = { crystal: [Infinity, Infinity], soul_essence: [Infinity, Infinity] };
  for (const field of fields) {
    const two = nearest[field.item as Deep];
    const far = squaredDistance(GRID, at, field);
    if (far < (two[0] ?? 0)) [two[0], two[1]] = [far, two[0] ?? 0];
    else if (far < (two[1] ?? 0)) two[1] = far;
  }
  return Math.max(nearest.crystal[1] ?? 0, nearest.soul_essence[1] ?? 0);
}

/**
 * Of all allowed places, the one whose second-nearest crystal field or mass grave is furthest away.
 * Looks at every tile.
 */
export function worstPlace(planets: readonly Pick<Landing, 'system' | 'planet'>[]): WorstPlace {
  let worst: WorstPlace | null = null;
  let most = -1;
  for (const { system, planet } of planets) {
    const { seed, kind } = system.planets[planet] ?? {};
    if (seed === undefined || !kind) throw new Error('No such planet');
    const ground = makePlanet(seed, kind);
    const land = (tile: Tile) => ground.land[GRID.key(tile.x, tile.y)] ?? 0;
    const onLand = new Map<number, OreField[]>();
    for (const field of ground.fields) {
      if (field.item !== 'crystal' && field.item !== 'soul_essence') continue;
      onLand.set(land(field), [...(onLand.get(land(field)) ?? []), field]);
    }
    for (let y = LANDING.rows.first; y <= LANDING.rows.last; y++)
      for (let x = 0; x < GRID.width; x++) {
        const at = { x, y };
        const fields = onLand.get(land(at));
        if (!fields) continue;
        // No landing takes ore this far away, so the second field is at most as far as among these.
        const safe = fields.filter((field) => squaredDistance(GRID, at, field) > LOST_WITHIN ** 2);
        if (secondOf(safe, at) <= most) continue;
        const far = secondOf(fieldsThatCount(ground, at).left, at);
        if (far <= most || !judge(ground, at).ok) continue;
        most = far;
        worst = { system, planet, at, away: Math.sqrt(far) };
      }
  }
  if (!worst) throw new Error('No place is allowed');
  return worst;
}
