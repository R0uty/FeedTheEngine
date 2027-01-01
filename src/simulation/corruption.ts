import { BUILDINGS } from '../data/buildings';
import { CORRUPTION, DECAY_PER_TICK, GROWTH_PER_TICK, PARTS_PER_TILE } from '../data/corruption';
import { isDemonType, type Located, type Tile } from '../shared/building';
import type { Corrupted } from '../shared/hud';
import { covers, discOf, type Disc } from '../world/disc';
import type { Scar } from '../world/generateWorld';
import type { Grid } from '../world/grid';
import type { Corruption } from './state';

/** The middle of a building, in half tiles. It may lie beyond the last column. */
export const middleOf = ({ type, x, y }: Located): Tile => ({
  x: 2 * x + BUILDINGS[type].size,
  y: 2 * y + BUILDINGS[type].size,
});

/** What the ground is like at one moment. */
export class Ground {
  readonly #corruption: readonly Readonly<Corruption>[];
  readonly #grid: Grid;
  readonly #percent: number;

  /** `percent` is the speed of ordinary machines where it is corrupted. 100 is normal. */
  constructor(
    corruption: readonly Readonly<Corruption>[],
    grid: Grid,
    percent: number = CORRUPTION.machinePercent,
  ) {
    this.#corruption = corruption;
    this.#grid = grid;
    this.#percent = percent;
  }

  /** Equal as long as the same tiles are corrupted. */
  get key(): string {
    return JSON.stringify(this.#corruption);
  }

  isCorrupted(x: number, y: number): boolean {
    const tile = { x, y };
    return this.#corruption.some((entry) => covers(entry, tile, this.#grid));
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

  /** How much of the ground below a building is corrupted. */
  under(building: Located): Corrupted {
    const { type, x, y } = building;
    const { size } = BUILDINGS[type];
    const middle = middleOf(building);
    const near = this.#corruption.filter(({ x: cx, y: cy, reach }) => {
      const far = (2 * reach) / PARTS_PER_TILE + size;
      return Math.abs(this.#grid.across(cx, middle.x, 2)) <= far && Math.abs(cy - middle.y) <= far;
    });
    if (near.length === 0) return 'none';
    const isIn = (entry: Disc, i: number) =>
      covers(entry, { x: x + (i % size), y: y + Math.floor(i / size) }, this.#grid);
    // A disc has no dents, so one that covers the corners covers all between them. It is the usual case.
    const corners = [0, size - 1, size * (size - 1), size * size - 1];
    if (near.some((entry) => corners.every((i) => isIn(entry, i)))) return 'all';
    const isCorrupted = (i: number) => near.some((entry) => isIn(entry, i));
    const first = isCorrupted(0);
    for (let i = 1; i < size * size; i++) if (isCorrupted(i) !== first) return 'part';
    return first ? 'all' : 'none';
  }

  /** The speed that the ground gives a machine. 100 is normal. It gains only if all of its ground is corrupted. */
  percentFor(building: Located): number {
    if (this.under(building) !== 'all') return 100;
    return isDemonType(building.type) ? CORRUPTION.demonPercent : this.#percent;
  }
}

/** What a source of corruption did in a tick. */
export type Doing = 'working' | 'waiting' | 'starving';

/** A Demon Engine, a Blight Beacon, the Engine or old corruption, and how many tiles it corrupts at most. */
export interface Source {
  /** Its middle, in half tiles. */
  readonly middle: Tile;
  readonly doing: Doing;
  readonly tiles: number;
  /** What it corrupted stays for good, even if it reaches less far than it did in an older version. */
  readonly lasts?: true;
}

/** Old corruption as it is when the planet is reached. */
export const oldCorruption = (scars: readonly Scar[]): Corruption[] => scars.map(discOf);

/** Spreads under sources that work, and recedes where none stands or it starves. */
export function stepCorruption(
  corruption: Corruption[],
  sources: readonly Source[],
  grid: Grid,
): void {
  const found = new Map<Corruption, { doing: Doing; most: number; lasts: boolean }>();
  for (const { middle, doing, tiles, lasts = false } of sources) {
    const [x, y] = [grid.column(middle.x, 2), middle.y];
    let entry = corruption.find((known) => known.x === x && known.y === y);
    if (!entry) {
      if (doing !== 'working') continue;
      entry = { x, y, reach: 0 };
      corruption.push(entry);
    }
    found.set(entry, { doing, most: tiles * PARTS_PER_TILE, lasts });
  }
  for (const entry of corruption) {
    const { doing, most, lasts } = found.get(entry) ?? { doing: 'starving', most: 0, lasts: false };
    if (lasts && entry.reach >= most) continue;
    if (doing === 'starving' || entry.reach > most) entry.reach -= DECAY_PER_TICK;
    else if (doing === 'working') entry.reach = Math.min(entry.reach + GROWTH_PER_TICK, most);
  }
  const gone = corruption.filter(({ reach }) => reach <= 0);
  for (const entry of gone) corruption.splice(corruption.indexOf(entry), 1);
}
