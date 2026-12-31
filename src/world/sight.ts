import { BUILDINGS } from '../data/buildings';
import { sightOf, START_SIGHT } from '../data/sight';
import type { BuildingType, Tile } from '../shared/building';
import type { WorldMap } from './generateWorld';
import type { Grid } from './grid';

/** Four tiles for each hexadecimal digit, the first one in the highest bit. One text for each row. */
export type SeenRows = string[];

/** What the text of a row looks like in a save. */
export const seenRow = ({ width }: Grid) => new RegExp(`^[0-9a-f]{${width / 4}}$`);

interface Stands {
  readonly type: BuildingType;
  readonly x: number;
  readonly y: number;
}

/** Which tiles the player has ever seen. Keeps the rows, which belong to the state, up to date. */
export class Sight {
  readonly #rows: SeenRows;
  readonly #grid: Grid;
  /** By the numbers of the tiles. */
  readonly #seen: Uint8Array;
  #revision = 0;

  constructor(rows: SeenRows, grid: Grid) {
    this.#rows = rows;
    this.#grid = grid;
    this.#seen = new Uint8Array(grid.width * grid.height);
    rows.forEach((row, y) => {
      for (let i = 0; i < row.length; i++) {
        const four = Number.parseInt(row.charAt(i), 16);
        for (let bit = 0; bit < 4; bit++)
          this.#seen[y * grid.width + i * 4 + bit] = (four >> (3 - bit)) & 1;
      }
    });
  }

  /** Rises whenever more can be seen. */
  get revision(): number {
    return this.#revision;
  }

  has = (x: number, y: number): boolean => this.#seen[this.#grid.key(x, y)] === 1;

  /** Around some buildings. */
  uncover(buildings: readonly Stands[]): void {
    const changed = new Set<number>();
    for (const { type, x, y } of buildings) {
      const reach = sightOf(type);
      if (reach > 0) this.#circle(2 * x, 2 * y, BUILDINGS[type].size, reach, changed);
    }
    this.#write(changed);
  }

  /** Around the place where a game begins. */
  uncoverStart({ x, y }: Tile): void {
    const changed = new Set<number>();
    this.#circle(2 * x, 2 * y, 0, START_SIGHT, changed);
    this.#write(changed);
  }

  /** In half tiles, so that all numbers are whole. */
  #circle(left: number, top: number, size: number, reach: number, changed: Set<number>): void {
    const [middleX, middleY] = [left + size, top + size];
    const radius = 2 * reach + size;
    // Counted from the middle, as it may lie anywhere in a damaged save.
    const far = Math.ceil(radius / 2) + 1;
    for (let dy = -far; dy < far; dy++)
      for (let dx = -far; dx < far; dx++) {
        const [x, y] = [Math.ceil(middleX / 2) + dx, Math.ceil(middleY / 2) + dy];
        const key = this.#grid.key(x, y);
        if (key < 0 || this.#seen[key]) continue;
        if ((2 * x + 1 - middleX) ** 2 + (2 * y + 1 - middleY) ** 2 > radius ** 2) continue;
        this.#seen[key] = 1;
        changed.add(y);
      }
  }

  #write(changed: ReadonlySet<number>): void {
    if (changed.size === 0) return;
    this.#revision += 1;
    const { width } = this.#grid;
    for (const y of changed) {
      let row = '';
      for (let x = 0; x < width; x += 4) {
        const at = (bit: number) => this.#seen[y * width + x + bit] ?? 0;
        row += ((at(0) << 3) | (at(1) << 2) | (at(2) << 1) | at(3)).toString(16);
      }
      this.#rows[y] = row;
    }
  }
}

/** For a new map, or one from before the ground could be hidden. */
export function firstSight(
  buildings: readonly Stands[],
  { grid, start }: Pick<WorldMap, 'grid' | 'start'>,
): SeenRows {
  const rows = Array.from({ length: grid.height }, () => '0'.repeat(grid.width / 4));
  const sight = new Sight(rows, grid);
  sight.uncoverStart(start);
  sight.uncover(buildings);
  return rows;
}
