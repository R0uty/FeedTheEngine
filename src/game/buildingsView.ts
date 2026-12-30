import { BARGE } from '../data/barges';
import { BUILDINGS } from '../data/buildings';
import { isTransportType, type PowerKind, type Tile } from '../shared/building';
import { TILE_SIZE } from '../shared/grid';
import type { PlanetId } from '../shared/planet';
import type { Building, Conveyor } from '../simulation/simulation';
import { footprint } from '../world/placement';
import { ahead, inputPorts, outputPort } from '../world/ports';
import { COLORS, hex } from './colors';
import { bargeAbove, glowsOf, poleTop, smokeOf, sparksOf } from './effects';
import { itemPoint } from './itemPath';
import { beltShape, engineLevel, engineShare, frameOf, isWorking, lightOf, markerOf } from './look';
import { ambientColour, flakes, haze, lavaLights, type GroundLight } from './mood';
import type { Frame } from './render/atlas';
import { Batch } from './render/batch';
import type { Context, Texture } from './render/context';
import { LightPass } from './render/lightPass';
import type { Projection } from './render/projection';
import { Shapes, type ShapeList } from './render/shapes';
import { GLOWS, type Scenery } from './scenery';
import type { WorldSceneOptions } from './WorldScene';

export const WIRE: Readonly<Record<PowerKind, number>> = {
  normal: hex(COLORS.copper),
  infernal: hex(COLORS.blood),
};
const LIGHT = {
  fire: hex(COLORS.furnace),
  lamp: hex(COLORS.bone),
  pale: hex(COLORS.pale),
  infernal: hex(COLORS.blood),
};
/** What fire does to the colours around it. Paler than the fire itself, or all would turn orange. */
const SHINE = { fire: 0xff8a45, lamp: 0xffe2c0, pale: 0xb4c4a8, infernal: 0xff3a38 };
const LAVA_LIGHT = 0xff6a28;
/** Smoke catches what light there is. As part of the light, large banks cost nothing. */
const HAZE = 0xd8d0d4;
const FLAKES: Readonly<Record<Scenery, number>> = {
  cinder: 0xffa070,
  green: 0x9fae84,
  rime: 0xffffff,
};

/** Ticks until a fire burns or is out. */
const WARM_UP = 30;
/** Ticks that the Engine flares up after a completed stage. */
const FLARE = 80;
/** How far smoke and light reach beyond a building, in tiles. */
const REACH = 5;
/** Half the picture of a port, and half a tile. */
const PORT_OFFSET = 12 / 64 + 0.5;
const MAX_SMOKE = 1500;
/** Buildings stand on their tiles and reach above them. */
const STANDING = { originX: 0, originY: 1 };

type Options = Pick<WorldSceneOptions, 'source' | 'tickFraction' | 'settings'>;

interface Picture {
  frame: string;
  x: number;
  y: number;
}

interface Drawn<T extends Building = Building> {
  building: T;
  rotation: number;
  /** The marks where items go in and out. */
  ports: Picture[];
  /** Which sides feed a conveyor. */
  shape: number;
  /** How well it has been burning lately, from 0 to 1. Fire and smoke come and go slowly. */
  heat: number;
  /** What it looks like now. `null` if it is not in view. */
  frame: string | null;
}

const isBelt = (drawn: Drawn): drawn is Drawn<Conveyor> => drawn.building.type === 'conveyor';

/** The part of the world that is on the screen, in pixels of the world. */
interface View {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Whether something is in view, or no further away than `margin` tiles. */
const isNear = ({ left, top, right, bottom }: View, { x, y }: Tile, size: number, margin: number) =>
  (x + size + margin) * TILE_SIZE > left &&
  (y + size + margin) * TILE_SIZE > top &&
  (x - margin) * TILE_SIZE < right &&
  (y - margin) * TILE_SIZE < bottom;

/** From mast to mast, hanging down a little. */
export function addWire(shapes: ShapeList, a: Tile, b: Tile, colour: number): void {
  const [from, to] = [poleTop(a), poleTop(b)];
  const sag = Math.hypot(to.x - from.x, to.y - from.y) * 0.045;
  const points = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t + sag * 4 * t * (1 - t),
  }));
  shapes.line(points, 4, colour);
}

/** What the buildings are drawn with. All of it is on the GPU. */
export class Brushes {
  /** Conveyors, items, machines and ports, in this order. */
  readonly standing: Batch;
  readonly light: LightPass;
  // Over the light, from below.
  readonly glows: Batch;
  readonly wires: Shapes;
  readonly sparks: Batch;
  readonly smoke: Batch;
  readonly flakes: Batch;
  readonly barges: Batch;
  readonly markers: Batch;
  /** Which wires there are now. */
  wiresKey = '';

  constructor(context: Context, frames: ReadonlyMap<string, Frame>, sheets: readonly Texture[]) {
    const batch = () => new Batch(context, frames, sheets);
    this.standing = batch();
    this.light = new LightPass(context, frames, sheets);
    this.glows = batch();
    this.wires = new Shapes(context);
    this.sparks = batch();
    this.smoke = batch();
    this.flakes = batch();
    this.barges = batch();
    this.markers = batch();
  }

  /** A frame that broke off leaves its pictures behind. */
  clear(): void {
    const { standing, glows, sparks, smoke, flakes, barges, markers } = this;
    for (const batch of [standing, glows, sparks, smoke, flakes, barges, markers]) batch.clear();
  }
}

/** Everything that stands on the ground, what moves on it, and its fire, smoke and light. */
export class BuildingsView {
  readonly #options: Options;
  #drawn = new Map<number, Drawn>();
  #belts: Drawn<Conveyor>[] = [];
  /** All others. */
  #machines: Drawn[] = [];
  /** The same, southern ones in front of northern ones, newer ones in front of older ones. */
  #southwards: Drawn[] = [];
  /** What `#drawn` shows. */
  #shown: { planet: PlanetId; revision: number } | null = null;
  readonly #lava = new Map<PlanetId, readonly GroundLight[]>();
  #engineStage: number | null = null;
  /** When the Engine last completed a stage. */
  #flaredAt = -FLARE;
  #lastTime: number | null = null;

  constructor(options: Options) {
    this.#options = options;
  }

  /** `dark` is laid over the light. */
  draw(brushes: Brushes, projection: Projection, dark: Texture): void {
    const { source, tickFraction, settings } = this.#options;
    this.#sync();
    this.#hangWires(brushes);
    // In ticks, with fractions. Stands still in a pause.
    const time = source.tick + tickFraction();
    this.#noticeStage(time);
    const { left, top, zoom, width, height } = projection;
    const view = { left, top, right: left + width / zoom, bottom: top + height / zoom };
    const { calmEffects: calm } = settings();

    brushes.clear();
    brushes.light.begin(projection, ambientColour(source.scenery, calm));
    this.#addAir(brushes, view, zoom, time, calm);
    this.#addBelts(brushes, view, time);
    this.#addMachines(brushes, view, zoom, time, calm);

    brushes.standing.draw(projection);
    brushes.light.cover(dark);
    brushes.light.end();
    const { glows, wires, sparks, smoke, flakes, barges, markers } = brushes;
    for (const layer of [glows, wires, sparks, smoke, flakes, barges, markers])
      layer.draw(projection);
  }

  #sync(): void {
    const { source } = this.#options;
    const { id: planet, revision } = source;
    if (this.#shown?.planet === planet && this.#shown.revision === revision) return;
    const before = this.#shown?.planet === planet ? this.#drawn : new Map<number, Drawn>();
    this.#drawn = new Map();
    this.#belts = [];
    this.#machines = [];
    for (const building of source.buildings) {
      const { id, rotation } = building;
      let drawn = before.get(id);
      if (drawn?.rotation !== rotation) {
        const heat = isWorking(building, source) ? 1 : 0;
        drawn = { building, rotation, ports: this.#portsOf(building), shape: 1, heat, frame: null };
      }
      this.#drawn.set(id, drawn);
      if (isBelt(drawn)) {
        // Changes with the neighbours.
        drawn.shape = beltShape(building, source.buildingAt);
        this.#belts.push(drawn);
      } else this.#machines.push(drawn);
    }
    const edge = ({ building }: Drawn) => building.y + BUILDINGS[building.type].size;
    this.#southwards = this.#machines.toSorted((a, b) => edge(a) - edge(b));
    this.#shown = { planet, revision };
  }

  #portsOf(building: Building): Picture[] {
    if (isTransportType(building.type)) return [];
    const { type, rotation } = building;
    const step = ahead({ x: 0, y: 0 }, rotation);
    const mark = (kind: string, { x, y }: Tile, forward: number): Picture => ({
      frame: `port-${kind}-${rotation}`,
      x: (x + 0.5 + step.x * PORT_OFFSET * forward) * TILE_SIZE,
      y: (y + 0.5 + step.y * PORT_OFFSET * forward) * TILE_SIZE,
    });
    // Barges are fuelled at home.
    const fuel = type === 'barge_pad' && this.#options.source.id === 'home' ? BARGE.fuelPort : -1;
    const ports = inputPorts(building).map((port, i) => mark(i === fuel ? 'fuel' : 'in', port, 1));
    const out = outputPort(building);
    return out ? [...ports, mark('out', out, -1)] : ports;
  }

  #hangWires(brushes: Brushes): void {
    const { source } = this.#options;
    const key = `${source.id} ${source.revision}`;
    if (key === brushes.wiresKey) return;
    brushes.wiresKey = key;
    brushes.wires.clear();
    for (const { kind, from, to } of source.powerLines)
      addWire(brushes.wires, from, to, WIRE[kind]);
  }

  #noticeStage(time: number): void {
    const { stage } = this.#options.source.engineProgress;
    if (stage === this.#engineStage) return;
    // Not for the stage that a loaded game starts with.
    if (this.#engineStage !== null) this.#flaredAt = time;
    this.#engineStage = stage;
  }

  /** The conveyors, and what they carry. */
  #addBelts({ standing }: Brushes, view: View, time: number): void {
    const { source, tickFraction } = this.#options;
    const loaded: Conveyor[] = [];
    for (const { building, shape } of this.#belts) {
      if (!isNear(view, building, 1, 1)) continue;
      const { x, y } = building;
      const frame = frameOf(building, source, time, shape);
      standing.add(frame, x * TILE_SIZE, (y + 1) * TILE_SIZE, STANDING);
      if (building.items.length > 0) loaded.push(building);
    }
    const behind = 1 - tickFraction();
    for (const belt of loaded) {
      const moved = source.itemMovement(belt.id);
      belt.items.forEach(({ item, pos, from }, i) => {
        const at = itemPoint(belt, pos - (moved[i] ?? 0) * behind, from);
        // They lie on the conveyor, a little above the ground.
        standing.add(`item-${item}`, at.x * TILE_SIZE, at.y * TILE_SIZE - 3);
      });
    }
  }

  /** What every other building does, with its smoke, sparks and light. */
  #addMachines(brushes: Brushes, view: View, zoom: number, time: number, calm: boolean): void {
    const { source } = this.#options;
    const { standing, light, glows, sparks, smoke, markers } = brushes;
    const passed = Math.max(time - (this.#lastTime ?? time), 0);
    this.#lastTime = time;
    // The Engine with its fire at full height, drawn over the dark one.
    const engine = this.#engineFire(time, calm);
    const isTileSeen = (tile: Tile) => source.isSeen(tile.x, tile.y);
    let smoking = 0;

    for (const drawn of this.#machines) {
      const { building } = drawn;
      const { id, type, x, y } = building;
      const { size } = BUILDINGS[type];
      const change = (isWorking(building, source) ? passed : -passed) / WARM_UP;
      drawn.heat = Math.min(Math.max(drawn.heat + change, 0), 1);
      drawn.frame = null;
      if (!isNear(view, building, size, REACH)) continue;

      // Only the dead Engine can stand where nobody has been.
      const isSeen = type !== 'dead_engine' || footprint(building).some(isTileSeen);
      if (isSeen && isNear(view, building, size, 1)) {
        drawn.frame = frameOf(building, source, time);
        const marker = markerOf(building, source);
        if (marker)
          markers.add(marker, (x + size / 2) * TILE_SIZE, (y + size / 2) * TILE_SIZE, {
            // Also to be seen from far away.
            scale: Math.max(1.2, 0.55 / zoom),
          });
      }
      if (type === 'barge_pad') this.#addBarge(brushes, building);

      const lit = type === 'core' ? 1 : drawn.heat;
      const fire = type === 'engine' ? engine.fire : lit;
      if (fire <= 0) continue;
      const [left, top] = [x * TILE_SIZE, y * TILE_SIZE];
      const kind = lightOf(building);
      for (const { x: dx, y: dy, radius, strength } of glowsOf(type, id, time, fire, calm)) {
        glows.add('glow', left + dx, top + dy, {
          tint: LIGHT[kind],
          scale: radius / 64,
          alpha: Math.min(strength * 0.6, 1),
          blend: 'add',
        });
        light.add(left + dx, top + dy, radius * 2.1, SHINE[kind], strength * 1.8);
      }
      const burning = Math.min(fire, 1);
      if (smoking < MAX_SMOKE)
        for (const puff of smokeOf(type, id, time, burning, calm)) {
          smoking += 1;
          smoke.add(puff.frame, left + puff.x, top + puff.y, puff);
        }
      for (const { frame, x: dx, y: dy, scale, alpha } of sparksOf(type, id, time, burning, calm))
        sparks.add(frame, left + dx, top + dy, { scale, alpha, blend: 'add' });
    }

    for (const { building, frame } of this.#southwards) {
      if (!frame) continue;
      const { type } = building;
      const left = building.x * TILE_SIZE;
      const bottom = (building.y + BUILDINGS[type].size) * TILE_SIZE;
      standing.add(frame, left, bottom, STANDING);
      if (type === 'engine')
        standing.add(engine.frame, left, bottom, { ...STANDING, alpha: engine.alpha });
    }
    for (const { ports, frame } of this.#machines)
      if (frame) for (const port of ports) standing.add(port.frame, port.x, port.y);
  }

  /** Brighter with every stage, a little with every delivery, and most of all after a stage. */
  #engineFire(time: number, calm: boolean): { frame: string; alpha: number; fire: number } {
    const engine = this.#options.source.engineProgress;
    const { demand, stage, from, until } = engine;
    const untouched = stage === from;
    const fed =
      demand.reduce((sum, { delivered, needed }) => sum + delivered / needed, 0) /
      Math.max(1, demand.length);
    const breath = untouched || calm ? 0 : 0.14 * Math.sin(time / 14);
    const flare = Math.max(1 - (time - this.#flaredAt) / FLARE, 0);
    const reached = Math.min(engineShare(engine) + (fed * 0.8) / (until - from), 1);
    return {
      frame: `engine-${engineLevel(engine)}-awake`,
      alpha: untouched ? fed * 0.5 : 0.8 + breath,
      fire: untouched && fed === 0 ? 0 : reached * (0.9 + breath) + flare * (calm ? 0.3 : 1.2),
    };
  }

  /** The light of the lava, banks of smoke, and ash or snow. */
  #addAir(brushes: Brushes, view: View, zoom: number, time: number, calm: boolean): void {
    const { id, scenery, world, isSeen } = this.#options.source;
    const lava = this.#lava.get(id) ?? (GLOWS[scenery] ? lavaLights(world) : []);
    this.#lava.set(id, lava);
    const { left, top, right, bottom } = view;
    const radius = 4.2 * TILE_SIZE;
    for (const { x, y, strength } of lava)
      if (x + radius > left && y + radius > top && x - radius < right && y - radius < bottom)
        brushes.light.add(x, y, radius, LAVA_LIGHT, strength * 0.9);
    const area = { x: left, y: top, width: right - left, height: bottom - top };
    for (const bank of haze(area, time, calm ? 0 : 14))
      brushes.light.add(bank.x, bank.y, bank.radius, HAZE, bank.alpha, bank.frame);
    for (const { x, y, scale, alpha } of flakes(area, time, zoom, calm ? 0 : 110)) {
      // None beyond the edge of the world, nor in the dark.
      const tile = [Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE)] as const;
      if (!isSeen(...tile) || world.terrainAt(...tile) === null) continue;
      brushes.flakes.add('spark', x, y, { tint: FLAKES[scenery], scale, alpha, blend: 'add' });
    }
  }

  /** The barge on a pad, or on its way up or down, with its shadow. */
  #addBarge({ barges }: Brushes, pad: Building): void {
    const { source, tickFraction } = this.#options;
    const barge = source.bargeOf(pad);
    const above = barge && bargeAbove(barge, source.id === 'home', barge.left - tickFraction());
    if (!above) return;
    const { height } = above;
    const { size } = BUILDINGS.barge_pad;
    const [x, y] = [(pad.x + size / 2) * TILE_SIZE, (pad.y + size / 2) * TILE_SIZE];
    const fade = Math.min((1 - height) * 3, 1);
    barges.add('barge-shadow', x + height * 500, y + height * 260, {
      scale: 1 - height * 0.4,
      alpha: fade * 0.8,
    });
    barges.add('barge', x + height * 700, y - 14 - height * 760, {
      scale: 1 + height * 0.5,
      alpha: fade,
    });
  }
}
