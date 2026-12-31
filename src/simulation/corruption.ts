import { BUILDINGS, WARD } from '../data/buildings';
import { CORRUPTION, DECAY_PER_TICK, GROWTH_PER_TICK, PARTS_PER_TILE } from '../data/corruption';
import { isDemonType, type Located, type Tile } from '../shared/building';
import type { Scar } from '../world/generateWorld';
import type { Grid } from '../world/grid';
import type { Corruption } from './state';

/** The middle of a building, in half tiles. It may lie beyond the last column. */
export const middleOf = ({ type, x, y }: Located): Tile => ({
  x: 2 * x + BUILDINGS[type].size,
  y: 2 * y + BUILDINGS[type].size,
});

/** Whether the middle of a tile lies within reach. In integers, so equal in every browser. */
function covers({ x, y, reach }: Readonly<Corruption>, tile: Tile, grid: Grid): boolean {
  const [dx, dy] = [grid.across(x, 2 * tile.x + 1, 2), 2 * tile.y + 1 - y];
  return (dx * dx + dy * dy) * PARTS_PER_TILE ** 2 <= (2 * reach) ** 2;
}

/** `ward` is the north-west tile of one that has power. */
function keepsClean(ward: Tile, { x, y }: Tile, grid: Grid): boolean {
  const far = BUILDINGS.ward.size + WARD.reach;
  const [dx, dy] = [grid.across(ward.x, x), y - ward.y];
  return dx >= -WARD.reach && dy >= -WARD.reach && dx < far && dy < far;
}

/** What the ground is like at one moment. */
export class Ground {
  readonly #corruption: readonly Readonly<Corruption>[];
  /** Those that have power. */
  readonly #wards: readonly Tile[];
  readonly #grid: Grid;
  readonly #percent: number;

  /** `percent` is the speed of ordinary machines where it is corrupted. 100 is normal. */
  constructor(
    corruption: readonly Readonly<Corruption>[],
    wards: readonly Tile[],
    grid: Grid,
    percent: number = CORRUPTION.machinePercent,
  ) {
    this.#corruption = corruption;
    this.#wards = wards;
    this.#grid = grid;
    this.#percent = percent;
  }

  /** Equal as long as the same tiles are corrupted. */
  get key(): string {
    return JSON.stringify([this.#corruption, this.#wards.map(({ x, y }) => [x, y])]);
  }

  isCorrupted(x: number, y: number): boolean {
    const tile = { x, y };
    const grid = this.#grid;
    return (
      this.#corruption.some((entry) => covers(entry, tile, grid)) &&
      !this.#wards.some((ward) => keepsClean(ward, tile, grid))
    );
  }

  /** All corrupted tiles, each once. Some may lie beyond the edge of the map. */
  tiles(): Tile[] {
    const found = new Map<string, Tile>();
    for (const { x: cx, y: cy, reach } of this.#corruption) {
      const far = reach / PARTS_PER_TILE;
      for (let y = Math.floor(cy / 2 - far); y <= cy / 2 + far; y++)
        for (let east = Math.floor(cx / 2 - far); east <= cx / 2 + far; east++) {
          const x = this.#grid.column(east);
          const key = `${x},${y}`;
          if (!found.has(key) && this.isCorrupted(x, y)) found.set(key, { x, y });
        }
    }
    return [...found.values()];
  }

  /** Ordinary machines suffer from a single tile. Demon Engines gain once all theirs are corrupted. */
  affects(building: Located): boolean {
    const { type, x, y } = building;
    const { size } = BUILDINGS[type];
    const middle = middleOf(building);
    const near = this.#corruption.some(({ x: cx, y: cy, reach }) => {
      const far = (2 * reach) / PARTS_PER_TILE + size;
      return Math.abs(this.#grid.across(cx, middle.x, 2)) <= far && Math.abs(cy - middle.y) <= far;
    });
    if (!near) return false;
    const all = isDemonType(type);
    for (let i = 0; i < size * size; i++)
      if (this.isCorrupted(x + (i % size), y + Math.floor(i / size)) !== all) return !all;
    return all;
  }

  /** The speed that the ground allows a machine. 100 is normal. */
  percentFor(building: Located): number {
    if (!this.affects(building)) return 100;
    return isDemonType(building.type) ? CORRUPTION.demonPercent : this.#percent;
  }
}

/** What a source of corruption did in a tick. */
export type Doing = 'working' | 'waiting' | 'starving';

/** A Demon Engine, the Engine or old corruption, and how many tiles it corrupts at most. */
export interface Source {
  /** Its middle, in half tiles. */
  readonly middle: Tile;
  readonly doing: Doing;
  readonly tiles: number;
}

/** Old corruption as it is when the planet is reached. */
export const oldCorruption = (scars: readonly Scar[]): Corruption[] =>
  scars.map(({ x, y, tiles }) => ({ x, y, reach: tiles * PARTS_PER_TILE }));

/** Spreads under sources that work, and recedes where none stands or it starves. */
export function stepCorruption(
  corruption: Corruption[],
  sources: readonly Source[],
  grid: Grid,
): void {
  const found = new Map<Corruption, { doing: Doing; most: number }>();
  for (const { middle, doing, tiles } of sources) {
    const [x, y] = [grid.column(middle.x, 2), middle.y];
    let entry = corruption.find((known) => known.x === x && known.y === y);
    if (!entry) {
      if (doing !== 'working') continue;
      entry = { x, y, reach: 0 };
      corruption.push(entry);
    }
    found.set(entry, { doing, most: tiles * PARTS_PER_TILE });
  }
  for (const entry of corruption) {
    const { doing, most } = found.get(entry) ?? { doing: 'starving', most: 0 };
    if (doing === 'starving' || entry.reach > most) entry.reach -= DECAY_PER_TICK;
    else if (doing === 'working') entry.reach = Math.min(entry.reach + GROWTH_PER_TICK, most);
  }
  const gone = corruption.filter(({ reach }) => reach <= 0);
  for (const entry of gone) corruption.splice(corruption.indexOf(entry), 1);
}
