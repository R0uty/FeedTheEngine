import { BUILDINGS } from '../data/buildings';
import type { BuildingType, Tile } from '../shared/building';
import { directionTo, type Clue } from '../shared/guide';
import type { ItemId } from '../shared/items';
import type { WorldMap } from '../world/generateWorld';
import type { Fields } from './fields';
import type { BuildingState } from './state';

/** Where a building has room on a deposit, as far as the player can know. */
export type Finding =
  /** In sight, at the nearest place. */
  | { kind: 'here'; at: Tile }
  /** Nowhere in sight, but there is some. */
  | ({ kind: 'hidden' } & Clue)
  /** Nowhere at all. */
  | { kind: 'none' };

type InSight = Pick<Clue, 'glimpsed' | 'exhausted' | 'cutOff'>;

interface Surroundings {
  world: WorldMap;
  buildings: readonly BuildingState[];
  isSeen(x: number, y: number): boolean;
  buildingAt(x: number, y: number): BuildingState | undefined;
  /** `null` where ore never runs out. */
  fields: Fields | null;
}

/** In tiles, counted along the way. */
const FAR = 40;
const SIDES = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
] as const;
/** A place that belongs to one of the deposits every map has is this near to its middle. */
const SAME_DEPOSIT = 8;

/** So many conveyors should be at hand to go and look for something. */
export const EXPLORING = 5;

/** Looks for room on deposits. To be made anew whenever something was built or a field ran out. */
export class Search {
  readonly #around: Surroundings;
  readonly #known = new Map<string, Finding>();

  constructor(around: Surroundings) {
    this.#around = around;
  }

  find(item: ItemId, type: BuildingType): Finding {
    const key = `${item} ${type}`;
    const known = this.#known.get(key);
    if (known) return known;
    let finding = this.#find(item, type, false);
    // A little is better than nothing.
    if (finding.kind === 'none' && this.#around.fields?.revision)
      finding = this.#find(item, type, true);
    this.#known.set(key, finding);
    return finding;
  }

  #find(item: ItemId, type: BuildingType, evenEmpty: boolean): Finding {
    const { world, isSeen, buildingAt, fields } = this.#around;
    const { size } = BUILDINGS[type];
    const { grid, start } = world;
    const distance = (a: Tile, b: Tile) => grid.across(a.x, b.x) ** 2 + (a.y - b.y) ** 2;
    const hidden: Tile[] = [];
    let here: Tile | null = null;
    let glimpsed = false;
    let exhausted = false;
    let cutOff = false;
    // From opposite the start, so that of two equal places, it does not matter where the grid meets.
    const west = start.x - grid.width / 2;
    for (let y = 0; y < grid.height; y++)
      for (let i = 0; i < grid.width; i++) {
        const x = grid.column(west + i);
        if (world.depositAt(x, y) !== item) continue;
        if (!world.canReach(x, y)) {
          cutOff ||= isSeen(x, y);
          continue;
        }
        glimpsed ||= isSeen(x, y);
        if (!evenEmpty && fields?.isEmpty(x, y)) {
          exhausted ||= isSeen(x, y);
          continue;
        }
        let isFree = true;
        let isKnown = true;
        for (let part = 0; part < size * size && isFree; part++) {
          const [tx, ty] = [x + (part % size), y + Math.floor(part / size)];
          isFree = world.depositAt(tx, ty) === item && !buildingAt(tx, ty);
          isKnown &&= isSeen(tx, ty);
        }
        if (!isFree) continue;
        const at = { x: grid.column(x + Math.floor(size / 2)), y: y + Math.floor(size / 2) };
        if (!isKnown) hidden.push(at);
        else if (!here || distance(at, start) < distance(here, start)) here = at;
      }
    if (here) {
      const place = here;
      const sites = [world.startDeposits, world.distantDeposits].flatMap((deposits) =>
        Object.entries(deposits).flatMap(([name, tiles]) => (name === item ? tiles : [])),
      );
      const site = sites.find(
        (tile) =>
          distance(tile, place) <= SAME_DEPOSIT ** 2 && (fields?.isSame(tile, place) ?? true),
      );
      return { kind: 'here', at: site ?? place };
    }

    return this.#wayTo(hidden, {
      glimpsed,
      ...(exhausted && { exhausted }),
      ...(cutOff && !glimpsed && { cutOff }),
    });
  }

  /**
   * Where the way over land to the nearest of these places leaves the ground in sight. Building there
   * always leads closer, while a straight line could end at a shore.
   */
  #wayTo(places: readonly Tile[], inSight: InSight): Finding {
    const { world, isSeen } = this.#around;
    const { grid, terrainAt } = world;
    const { width } = grid;
    /** One more than the number of steps, so that 0 is none. */
    const steps = new Uint16Array(width * grid.height);
    const open = places.map(({ x, y }) => grid.key(x, y));
    for (const tile of open) steps[tile] = 1;
    for (const tile of open) {
      const [x, y] = [tile % width, Math.floor(tile / width)];
      if (isSeen(x, y)) return this.#clue({ x, y }, steps[tile] ?? 0, inSight);
      for (const [dx, dy] of SIDES) {
        const terrain = terrainAt(x + dx, y + dy);
        if (terrain === null || terrain === 'lava' || terrain === 'chasm') continue;
        // Two pieces of land may touch by a corner, which no conveyor crosses.
        if (!world.canReach(x + dx, y + dy)) continue;
        const other = grid.key(x + dx, y + dy);
        if (steps[other]) continue;
        steps[other] = (steps[tile] ?? 0) + 1;
        open.push(other);
      }
    }
    return { kind: 'none' };
  }

  #clue(edge: Tile, left: number, inSight: InSight): Finding {
    const {
      buildings,
      world: { grid },
    } = this.#around;
    const middleOf = ({ type, x, y }: BuildingState) => {
      const half = BUILDINGS[type].size / 2;
      return { x: x + half, y: y + half };
    };
    const landmark =
      buildings.find(({ type }) => type === 'engine') ??
      buildings.find(({ type }) => type === 'core');
    let best: Finding = { kind: 'none' };
    let least = Infinity;
    for (const building of buildings) {
      const { type, x, y } = building;
      // The dead Engine would give away what lies around it.
      if (type === 'dead_engine') continue;
      const middle = middleOf(building);
      const way = directionTo(middle, { x: edge.x + 0.5, y: edge.y + 0.5 }, grid);
      if (way.distance >= least) continue;
      least = way.distance;
      const start = landmark ? middleOf(landmark) : middle;
      const from = { type, at: { x, y }, ...directionTo(start, middle, grid) };
      const isFar = way.distance + left > FAR;
      best = { kind: 'hidden', from, direction: way.direction, isFar, ...inSight };
    }
    return best;
  }
}
