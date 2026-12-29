import { BUILDINGS } from '../data/buildings';
import { sightOf, START_SIGHT } from '../data/sight';
import type { BuildingType } from '../shared/building';
import { MAP_SIZE } from './generateWorld';

/** Four tiles for each hexadecimal digit, the first one in the highest bit. One text for each row. */
export type SeenRows = string[];

/** The part of a row's text that a save must have. */
export const SEEN_ROW = new RegExp(`^[0-9a-f]{${MAP_SIZE / 4}}$`);

interface Stands {
  readonly type: BuildingType;
  readonly x: number;
  readonly y: number;
}

/** Which tiles the player has ever seen. Keeps the rows, which belong to the state, up to date. */
export class Sight {
  readonly #rows: SeenRows;
  readonly #seen = new Uint8Array(MAP_SIZE * MAP_SIZE);
  #revision = 0;

  constructor(rows: SeenRows) {
    this.#rows = rows;
    rows.forEach((row, y) => {
      for (let i = 0; i < row.length; i++) {
        const four = Number.parseInt(row.charAt(i), 16);
        for (let bit = 0; bit < 4; bit++)
          this.#seen[y * MAP_SIZE + i * 4 + bit] = (four >> (3 - bit)) & 1;
      }
    });
  }

  /** Rises whenever more can be seen. */
  get revision(): number {
    return this.#revision;
  }

  has = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < MAP_SIZE && y < MAP_SIZE && this.#seen[y * MAP_SIZE + x] === 1;

  /** Around some buildings. */
  uncover(buildings: readonly Stands[]): void {
    const changed = new Set<number>();
    for (const { type, x, y } of buildings) {
      const reach = sightOf(type);
      if (reach > 0) this.#circle(2 * x, 2 * y, BUILDINGS[type].size, reach, changed);
    }
    this.#write(changed);
  }

  /** Around the middle of the map. */
  uncoverStart(): void {
    const changed = new Set<number>();
    this.#circle(MAP_SIZE, MAP_SIZE, 0, START_SIGHT, changed);
    this.#write(changed);
  }

  /** In half tiles, so that all numbers are whole. */
  #circle(left: number, top: number, size: number, reach: number, changed: Set<number>): void {
    const [middleX, middleY] = [left + size, top + size];
    const radius = 2 * reach + size;
    const clamp = (tile: number) => Math.min(Math.max(tile, 0), MAP_SIZE - 1);
    const from = (middle: number) => clamp(Math.floor((middle - radius) / 2));
    const to = (middle: number) => clamp(Math.ceil((middle + radius) / 2));
    for (let y = from(middleY); y <= to(middleY); y++)
      for (let x = from(middleX); x <= to(middleX); x++) {
        if (this.#seen[y * MAP_SIZE + x]) continue;
        if ((2 * x + 1 - middleX) ** 2 + (2 * y + 1 - middleY) ** 2 > radius ** 2) continue;
        this.#seen[y * MAP_SIZE + x] = 1;
        changed.add(y);
      }
  }

  #write(changed: ReadonlySet<number>): void {
    if (changed.size === 0) return;
    this.#revision += 1;
    for (const y of changed) {
      let row = '';
      for (let x = 0; x < MAP_SIZE; x += 4) {
        const at = (bit: number) => this.#seen[y * MAP_SIZE + x + bit] ?? 0;
        row += ((at(0) << 3) | (at(1) << 2) | (at(2) << 1) | at(3)).toString(16);
      }
      this.#rows[y] = row;
    }
  }
}

/** For a new map, or one from before the ground could be hidden. */
export function firstSight(buildings: readonly Stands[]): SeenRows {
  const rows = Array.from({ length: MAP_SIZE }, () => '0'.repeat(MAP_SIZE / 4));
  const sight = new Sight(rows);
  sight.uncoverStart();
  sight.uncover(buildings);
  return rows;
}
