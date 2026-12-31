import type { WorldMap } from '../world/generateWorld';
import { corruptionTiles, groundLayers, SHEETS } from './ground';
import { TileGrid } from './render/groundPass';
import type { Scenery } from './scenery';
import type { WorldSource } from './worldSource';

/** Ticks between two looks at the corruption, which spreads slowly. */
const CORRUPTION_EVERY = 20;

const tileOf = (key: string) => key.split(',').map(Number) as [number, number];

/** Which pictures lie on the ground of one planet now. Knows nothing of WebGL. */
export class PlanetGround {
  /** From below, each with the file that its pictures are in. All grids are as large as the map. */
  readonly layers: readonly { readonly sheet: string; readonly tiles: TileGrid }[];
  readonly #world: WorldMap;
  readonly #ore: TileGrid;
  /** Ore that nobody has found yet, with its pictures. */
  #hidden: { x: number; y: number; picture: number }[] = [];
  #spentKey = '';
  readonly #corruption: TileGrid;
  #corrupted = new Map<string, number>();
  #corruptionSeen = -1;
  #corruptionKey = '';

  constructor(world: WorldMap, scenery: Scenery, isSeen: WorldSource['isSeen']) {
    this.#world = world;
    const { ground, borders, deposits } = groundLayers(world, scenery);
    const grid = (rows: readonly (readonly number[])[] = []) => {
      const tiles = new TileGrid(world.grid.width, world.grid.height);
      rows.forEach((row, y) => row.forEach((picture, x) => tiles.set(x, y, picture)));
      return tiles;
    };
    this.#corruption = grid();
    this.#ore = grid();
    deposits.forEach((row, y) =>
      row.forEach((picture, x) => {
        if (picture >= 0) this.#hidden.push({ x, y, picture });
      }),
    );
    this.reveal(isSeen);
    this.layers = [
      { sheet: SHEETS[scenery].ground, tiles: grid(ground) },
      { sheet: SHEETS[scenery].borders, tiles: grid(borders) },
      { sheet: 'corruption.png', tiles: this.#corruption },
      // Corruption must not hide what lies in the ground.
      { sheet: 'deposits.png', tiles: this.#ore },
    ];
  }

  /** Shows the ore that is in sight by now. */
  reveal(isSeen: WorldSource['isSeen']): void {
    this.#hidden = this.#hidden.filter(({ x, y, picture }) => {
      if (!isSeen(x, y)) return true;
      this.#ore.set(x, y, picture);
      return false;
    });
  }

  /** Darkens the ore of empty fields, as far as it was found. A technology can fill them again. */
  showSpent(fields: WorldSource['fields'], sightRevision: number): void {
    if (!fields?.revision) return;
    const key = `${sightRevision} ${fields.revision}`;
    if (key === this.#spentKey) return;
    this.#spentKey = key;
    const { width, height } = this.#world.grid;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const picture = this.#ore.get(x, y);
        if (picture >= 0) this.#ore.set(x, y, picture, fields.isEmpty(x, y) ? 1 : 0);
      }
  }

  corrupt(ground: WorldSource['ground'], tick: number): void {
    const now = Math.floor(tick / CORRUPTION_EVERY);
    if (now === this.#corruptionSeen) return;
    this.#corruptionSeen = now;
    if (ground.key === this.#corruptionKey) return;
    this.#corruptionKey = ground.key;
    const tiles = corruptionTiles(ground.tiles(), this.#world.grid);
    for (const [key, picture] of tiles) {
      const [x, y] = tileOf(key);
      const terrain = this.#world.terrainAt(x, y);
      // Lava burns it away.
      if (terrain === null || terrain === 'lava' || terrain === 'chasm') tiles.delete(key);
      else this.#corruption.set(x, y, picture);
    }
    for (const key of this.#corrupted.keys())
      if (!tiles.has(key)) this.#corruption.set(...tileOf(key), -1);
    this.#corrupted = tiles;
  }
}
