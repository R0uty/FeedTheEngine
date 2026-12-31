import { BUILDINGS } from '../data/buildings';
import type { Located, Rotation, Tile } from '../shared/building';

/** A place where a conveyor can meet a machine. */
export interface Port extends Tile {
  // `x` and `y` are the tile just outside the machine.
  /** Direction in which items travel through the port. */
  readonly direction: Rotation;
}

const STEPS = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
] as const;

/** The neighbouring tile in a direction. Its column may lie beyond the first or the last one. */
export function ahead({ x, y }: Tile, direction: Rotation): Tile {
  return { x: x + STEPS[direction].x, y: y + STEPS[direction].y };
}

/** Turns a tile, given relative to an unrotated building, along with the building. */
function turned(building: Located, column: number, row: number): Port {
  const { size } = BUILDINGS[building.type];
  let [x, y] = [column, row];
  for (let i = 0; i < building.rotation; i++) [x, y] = [size - 1 - y, x];
  return { x: building.x + x, y: building.y + y, direction: building.rotation };
}

export function inputPorts(building: Located): Port[] {
  return BUILDINGS[building.type].ports.inputs.map((row) => turned(building, -1, row));
}

export function outputPort(building: Located): Port | null {
  const { size, ports } = BUILDINGS[building.type];
  return ports.output === null ? null : turned(building, size, ports.output);
}
