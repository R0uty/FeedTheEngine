import { BASIC_DEPOSITS, type DepositResource } from '../../src/data/resources';
import type { Tile } from '../../src/shared/building';
import type { WorldMap } from '../../src/world/generateWorld';
import { gridOf } from '../../src/world/grid';

/** In the middle between the edges, and far from where the grid meets itself. */
export const MIDDLE: Tile = { x: 192, y: 62 };

/** A square of ore. The place of its middle and how far it reaches from there, in tiles from the start. */
export interface Ore {
  item: DepositResource;
  east: number;
  south: number;
  reach: number;
  /** Set if no conveyor can lead there. */
  isCutOff?: true;
}

/** A planet of bare ash with a belt around it, made by hand. The Engine stands around `start`. */
export function emptyBelt(start: Tile = MIDDLE, ...ores: Ore[]): WorldMap {
  const grid = gridOf('belt');
  const from = (east: number, south: number): Tile => ({
    x: grid.column(start.x + east),
    y: start.y + south,
  });
  const middles = (item: DepositResource) =>
    ores.filter((ore) => ore.item === item).map(({ east, south }) => from(east, south));
  const oreAt = (x: number, y: number) =>
    ores.find(
      ({ east, south, reach }) =>
        Math.abs(grid.across(start.x + east, x)) <= reach && Math.abs(y - start.y - south) <= reach,
    );
  return {
    planet: 'home',
    grid,
    start,
    radius: grid.width / 2,
    character: { terrain: 'plains', ore: 'even' },
    kind: 'ordinary',
    scars: [],
    engineSite: from(-4, -4),
    coreSite: from(-9, -12),
    padSite: null,
    startDeposits: Object.fromEntries(
      BASIC_DEPOSITS.flatMap((item) =>
        middles(item)
          .slice(0, 1)
          .map((middle) => [item, middle]),
      ),
    ),
    distantDeposits: {
      crystal: middles('crystal'),
      soul_essence: middles('soul_essence'),
      still_iron: middles('still_iron'),
    },
    terrainAt: (x, y) => (grid.key(x, y) < 0 ? null : 'ash'),
    canReach: (x, y) => grid.key(x, y) >= 0 && !oreAt(x, y)?.isCutOff,
    depositAt: (x, y) => oreAt(x, y)?.item ?? null,
  };
}
