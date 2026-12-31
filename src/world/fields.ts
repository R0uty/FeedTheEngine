import type { DepositResource } from '../data/resources';
import type { WorldMap } from './generateWorld';
import type { Grid } from './grid';

/** Tiles of one resource that touch by a side. */
export interface Field {
  /** Its first tile: the one with the lowest number in the grid. */
  readonly key: number;
  readonly item: DepositResource;
  readonly tiles: number;
  /** Whether conveyors can lead from there to the Engine, as far as the map knows. */
  readonly inReach: boolean;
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
  readonly #grid: Grid;
  readonly #found: Found;

  constructor(world: WorldMap) {
    this.#grid = world.grid;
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
    return (this.#found.onTile[this.#grid.key(x, y)] ?? 0) - 1;
  }
}

function findFields({ grid, depositAt, canReach }: WorldMap): Found {
  const { width } = grid;
  const all: Field[] = [];
  const onTile = new Uint16Array(width * grid.height);
  for (let key = 0; key < onTile.length; key++) {
    const item = depositAt(key % width, Math.floor(key / width));
    if (!item || onTile[key]) continue;
    const tiles = [key];
    onTile[key] = all.length + 1;
    for (const tile of tiles) {
      const [x, y] = [tile % width, Math.floor(tile / width)];
      for (const [nx, ny] of [
        [x, y - 1],
        [x + 1, y],
        [x, y + 1],
        [x - 1, y],
      ] as const) {
        const next = grid.key(nx, ny);
        if (depositAt(nx, ny) !== item || onTile[next]) continue;
        onTile[next] = all.length + 1;
        tiles.push(next);
      }
    }
    const inReach = canReach(key % width, Math.floor(key / width));
    all.push({ key, item, tiles: tiles.length, inReach });
  }
  return { all, onTile };
}
