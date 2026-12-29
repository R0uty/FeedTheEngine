import type { DepositResource } from '../data/resources';
import type { WorldMap } from './generateWorld';

/** Tiles of one resource that touch by a side. */
export interface Field {
  /** Its first tile: the lowest y * size + x. */
  readonly key: number;
  readonly item: DepositResource;
  readonly tiles: number;
}

interface Found {
  all: Field[];
  /** One more than the index of the field on each tile, so that 0 is none. */
  onTile: Uint16Array;
}

/** Maps never change, so each is searched only once. */
const known = new WeakMap<WorldMap, Found>();

/** The ore fields of a map. */
export class FieldMap {
  readonly #size: number;
  readonly #found: Found;

  constructor(world: WorldMap) {
    this.#size = world.size;
    this.#found = known.get(world) ?? findFields(world);
    known.set(world, this.#found);
  }

  /** In ascending order of their keys. */
  get all(): readonly Field[] {
    return this.#found.all;
  }

  at(x: number, y: number): Field | null {
    return this.all[this.indexAt(x, y)] ?? null;
  }

  /** Which of `all` lies on a tile, or -1. */
  indexAt(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.#size || y >= this.#size) return -1;
    return (this.#found.onTile[y * this.#size + x] ?? 0) - 1;
  }
}

function findFields({ size, depositAt }: WorldMap): Found {
  const all: Field[] = [];
  const onTile = new Uint16Array(size * size);
  for (let key = 0; key < size * size; key++) {
    const item = depositAt(key % size, Math.floor(key / size));
    if (!item || onTile[key]) continue;
    const tiles = [key];
    onTile[key] = all.length + 1;
    for (const tile of tiles) {
      const [x, y] = [tile % size, Math.floor(tile / size)];
      for (const [nx, ny] of [
        [x, y - 1],
        [x + 1, y],
        [x, y + 1],
        [x - 1, y],
      ] as const) {
        const next = ny * size + nx;
        if (depositAt(nx, ny) !== item || onTile[next]) continue;
        onTile[next] = all.length + 1;
        tiles.push(next);
      }
    }
    all.push({ key, item, tiles: tiles.length });
  }
  return { all, onTile };
}
