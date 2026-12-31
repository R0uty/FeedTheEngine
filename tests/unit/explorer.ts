import type { Placement, Tile } from '../../src/shared/building';
import { DIRECTIONS, type Direction } from '../../src/shared/guide';
import type { PlanetView } from '../../src/simulation/simulation';

const SIGHT = 8;

/**
 * Whether a tile is on the land of the start as far as anybody can see, so that a line can lead there.
 * On a flat map this always says yes, as the games there are older than the question.
 */
export function connectedInSight({ world, isSeen }: PlanetView): (x: number, y: number) => boolean {
  const { grid, start, terrainAt } = world;
  if (!grid.wraps) return () => true;
  const reached = new Uint8Array(grid.width * grid.height);
  const open = [start];
  for (let tile = open.pop(); tile; tile = open.pop()) {
    const { x, y } = tile;
    const key = grid.key(x, y);
    if (key < 0 || reached[key] || !isSeen(x, y) || terrainAt(x, y) === 'lava') continue;
    reached[key] = 1;
    open.push({ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 });
  }
  return (x, y) => reached[grid.key(x, y)] === 1;
}

/**
 * Where someone builds who knows only a building and one of eight directions: the nearest edge of the
 * dark that way.
 */
export function explorer(planet: PlanetView, from: Tile, direction: Direction): Placement {
  const angle = (DIRECTIONS.indexOf(direction) * Math.PI) / 4;
  const { world, isSeen } = planet;
  const isConnected = connectedInSight(planet);
  const tiles: { x: number; y: number; cost: number }[] = [];
  for (let y = 0; y < world.grid.height; y++)
    for (let x = 0; x < world.grid.width; x++) {
      if (!isSeen(x, y) || world.depositAt(x, y)) continue;
      const uncovers = DIRECTIONS.some((_, i) => {
        const way = (i * Math.PI) / 4;
        const nx = Math.round(x + (SIGHT - 1) * Math.cos(way));
        const ny = Math.round(y + (SIGHT - 1) * Math.sin(way));
        return world.terrainAt(nx, ny) !== null && !isSeen(nx, ny);
      });
      if (!uncovers) continue;
      const [dx, dy] = [world.grid.across(from.x, x), y - from.y];
      const along = dx * Math.cos(angle) + dy * Math.sin(angle);
      const across = Math.abs(dy * Math.cos(angle) - dx * Math.sin(angle));
      // Straight on first, then ever further to the sides. Beyond lava only if there is nothing else.
      const detour = (along < 0 ? 200 : 0) + (isConnected(x, y) ? 0 : 2000);
      tiles.push({ x, y, cost: Math.hypot(dx, dy) + 3 * across + detour });
    }
  for (const { x, y } of tiles.sort((a, b) => a.cost - b.cost)) {
    const placement: Placement = { type: 'conveyor', x, y, rotation: 0 };
    const check = planet.checkPlacements([placement]);
    if (check.ok || check.reason === 'cannot_afford') return placement;
  }
  throw new Error(`Nothing to explore to the ${direction} of ${from.x}, ${from.y}`);
}
