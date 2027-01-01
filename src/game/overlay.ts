import { BUILDINGS, HEATER, poleKind } from '../data/buildings';
import { beaconReach, demonReach } from '../data/progression';
import {
  isDemonType,
  isPoleType,
  isWorkerType,
  type Located,
  type PoleType,
  type Tile,
} from '../shared/building';
import { TILE_SIZE } from '../shared/grid';
import { poleArea, polesConnect } from '../world/power';
import { addStanding, addWire, WIRE, type Brushes } from './brushes';
import { COLORS, hex } from './colors';
import { portsOf, stillFrame, type PortMark } from './look';
import type { ShapeList } from './render/shapes';
import type { WorldViewOptions } from './worldSource';

const BONE = hex(COLORS.bone);
const IRON = hex(COLORS.iron);
const FIRE = hex(COLORS.furnace);
/** How solid a building looks that is not there yet. */
const PLANNED = 0.65;

/** What the tools show in the world: plans, what is selected, and what a click would do. */
export class Overlay {
  readonly #options: Pick<WorldViewOptions, 'source' | 'tools'>;
  /** Which plan the next two show. */
  #key = '';
  #bodies: { building: Located; frame: string }[] = [];
  #ports: PortMark[] = [];

  constructor(options: Pick<WorldViewOptions, 'source' | 'tools'>) {
    this.#options = options;
  }

  add({ preview: pictures, overlay: shapes }: Pick<Brushes, 'preview' | 'overlay'>, zoom: number) {
    const { preview, target, hovered, mode, selected } = this.#options.tools;
    this.#plan(preview?.placements ?? []);
    for (const { building, frame } of this.#bodies) addStanding(pictures, frame, building, PLANNED);
    for (const { frame, x, y } of this.#ports) pictures.add(frame, x, y, { alpha: PLANNED });

    if (selected) {
      this.#addReach(shapes, selected, zoom);
      outline(shapes, selected, 3 / zoom);
    }
    if (preview) {
      this.#addWarmth(shapes, preview.placements, zoom);
      for (const placement of preview.placements) {
        this.#addReach(shapes, placement, zoom);
        if (!preview.ok) cross(shapes, placement, zoom);
        outline(shapes, placement, 2 / zoom);
      }
    } else if (target) {
      if (mode === 'demolish') cross(shapes, target, zoom);
      outline(shapes, target, 2 / zoom);
    } else if (hovered) outlineSquare(shapes, hovered, 1, 2 / zoom);
  }

  /** Finds the pictures of buildings that are about to be placed. */
  #plan(placements: readonly Located[]): void {
    const { source } = this.#options;
    const key = `${source.id} ${JSON.stringify(placements)}`;
    if (key === this.#key) return;
    this.#key = key;
    const { grid } = source.world;
    const nameOf = (x: number, y: number) => `${grid.column(x)},${y}`;
    const planned = new Map(placements.map((entry) => [nameOf(entry.x, entry.y), entry]));
    const at = (x: number, y: number) => planned.get(nameOf(x, y)) ?? source.buildingAt(x, y);
    // As in the world: conveyors lie below, and southern buildings stand in front of northern ones.
    const depth = ({ type, y }: Located) => (type === 'conveyor' ? -1 : y + BUILDINGS[type].size);
    this.#bodies = placements
      .toSorted((a, b) => depth(a) - depth(b))
      .map((building) => ({ building, frame: stillFrame(building, at, grid) }));
    this.#ports = placements.flatMap((placement) => portsOf(placement, source.id));
  }

  #addReach(shapes: ShapeList, building: Located, zoom: number): void {
    if (isPoleType(building.type)) this.#addPoleReach(shapes, building.type, building);
    this.#addInfluence(shapes, building, zoom);
  }

  /** What a pole serves, and which poles it would connect to. */
  #addPoleReach(shapes: ShapeList, type: PoleType, pole: Tile): void {
    const colour = WIRE[poleKind(type)];
    const [first, last] = [poleArea(pole)[0], poleArea(pole).at(-1)];
    if (!first || !last) return;
    const side = (last.x - first.x + 1) * TILE_SIZE;
    shapes.rect(first.x * TILE_SIZE, first.y * TILE_SIZE, side, side, colour, 0.2);
    const { buildings, world } = this.#options.source;
    for (const other of buildings)
      if (other.type === type && polesConnect(pole, other, world.grid))
        addWire(shapes, pole, other, colour, world.grid);
  }

  /** How far corruption will spread around a Demon Engine or a Blight Beacon, or what a Heater warms. */
  #addInfluence(shapes: ShapeList, { type, x, y }: Located, zoom: number): void {
    const { size } = BUILDINGS[type];
    const line = 2 / zoom;
    if (isDemonType(type) || type === 'ward') {
      const middle = [(x + size / 2) * TILE_SIZE, (y + size / 2) * TILE_SIZE] as const;
      const { progress } = this.#options.source;
      const reach = type === 'ward' ? beaconReach(progress) : demonReach(progress);
      const radius = reach * TILE_SIZE;
      shapes.circle(...middle, radius, WIRE.infernal, 0.1);
      shapes.ring(...middle, radius, line, WIRE.infernal);
    } else if (type === 'heater') {
      const { reach } = HEATER;
      const [left, top] = [(x - reach) * TILE_SIZE, (y - reach) * TILE_SIZE];
      const side = (size + 2 * reach) * TILE_SIZE;
      shapes.rect(left, top, side, side, FIRE, 0.1);
      shapes.outline(left, top, side, side, line, FIRE);
    }
  }

  /** Where it is warm enough for the machines that are about to be placed. */
  #addWarmth(shapes: ShapeList, placements: readonly Located[], zoom: number): void {
    const { source } = this.#options;
    if (source.id === 'home') return;
    if (!placements.some(({ type }) => type === 'heater' || isWorkerType(type))) return;
    for (const building of source.buildings)
      if (building.type === 'heater') this.#addInfluence(shapes, building, zoom);
  }
}

const outline = (shapes: ShapeList, building: Located, line: number) =>
  outlineSquare(shapes, building, BUILDINGS[building.type].size, line);

/** Just inside the tiles. */
function outlineSquare(shapes: ShapeList, { x, y }: Tile, size: number, line: number): void {
  const side = size * TILE_SIZE - line;
  shapes.outline(x * TILE_SIZE + line / 2, y * TILE_SIZE + line / 2, side, side, line, BONE);
}

/** Darkens and crosses out a building: not possible, or about to be demolished. */
function cross(shapes: ShapeList, { type, x, y }: Located, zoom: number): void {
  const [left, top] = [x * TILE_SIZE, y * TILE_SIZE];
  const side = BUILDINGS[type].size * TILE_SIZE;
  shapes.rect(left, top, side, side, IRON, 0.6);
  const [near, far] = [side * 0.2, side * 0.8];
  for (const [from, to] of [
    [near, far],
    [far, near],
  ] as const) {
    const ends = [
      { x: left + near, y: top + from },
      { x: left + far, y: top + to },
    ];
    shapes.line(ends, 3 / zoom, BONE);
  }
}
