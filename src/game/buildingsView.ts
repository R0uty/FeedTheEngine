import { BUILDINGS } from '../data/buildings';
import type { Tile } from '../shared/building';
import { TILE_SIZE } from '../shared/grid';
import type { PlanetId } from '../shared/planet';
import type { Building, Conveyor } from '../simulation/simulation';
import { footprint } from '../world/placement';
import { addStanding, addWire, WIRE, type Brushes } from './brushes';
import { COLORS, hex } from './colors';
import { bargeAbove, glowsOf, smokeOf, sparksOf } from './effects';
import { itemPoint } from './itemPath';
import {
  beltShape,
  engineLevel,
  engineShare,
  frameOf,
  isWorking,
  lightOf,
  markerOf,
  portsOf,
  type PortMark,
} from './look';
import {
  ambientColour,
  beltFlakes,
  beltHaze,
  closeness,
  flakes,
  haze,
  lavaLights,
  type Bank,
  type GroundLight,
  type Speck,
} from './mood';
import { seenOnBall, shrinkOf, zoomFrom, type Projection } from './render/projection';
import { RELIEF_SCALE, SHADOW_START } from './render/reliefSheet';
import type { Rise } from './relief';
import { GLOWS, type Scenery } from './scenery';
import { SOUND_OF } from './soundMix';
import type { LoopName } from './synth';
import type { Heard } from './worldSound';
import type { WorldViewOptions } from './worldSource';

const LIGHT = {
  fire: hex(COLORS.furnace),
  lamp: hex(COLORS.bone),
  pale: hex(COLORS.pale),
  infernal: hex(COLORS.blood),
};
/** What fire does to the colours around it. Paler than the fire itself, or all would turn orange. */
const SHINE = { fire: 0xff8a45, lamp: 0xffe2c0, pale: 0xb4c4a8, infernal: 0xff3a38 };
const LAVA_LIGHT = 0xff6a28;
/** In tiles. */
const LAVA_REACH = 4.2;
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
const MAX_SMOKE = 1500;
/** Where tiles have so many pixels, marks over buildings begin to show, and where all of them do. */
const MARKED = { from: 8, all: 12 };
type Options = Pick<WorldViewOptions, 'source' | 'sound' | 'tickFraction' | 'settings'>;

/** In ticks, with fractions. Stands still in a pause. */
interface Moment {
  time: number;
  /** Since the frame before. */
  passed: number;
}

interface Drawn<T extends Building = Building> {
  building: T;
  rotation: number;
  /** The marks where items go in and out. */
  ports: readonly PortMark[];
  /** Which sides feed a conveyor. */
  shape: number;
  /** How well it has been burning lately, from 0 to 1. Fire and smoke come and go slowly. */
  heat: number;
  /** What it looks like now. `null` if it is not in view. */
  frame: string | null;
}

/** How high items lie over their conveyor where buildings stand up, in world pixels. */
const ITEM_LIFT = 7;
const ITEM_SHADOW = { x: 4, y: 3, alpha: 0.5 } as const;

const isBelt = (drawn: Drawn): drawn is Drawn<Conveyor> => drawn.building.type === 'conveyor';

/** What the screen shows. */
interface View {
  readonly projection: Projection;
  /** Pixels of the screen for each of the world, in the middle. */
  readonly zoom: number;
  /** Whether something is in view, or no further away than `margin` tiles. */
  readonly isNear: (tile: Tile, size: number, margin: number) => boolean;
}

function viewOf(projection: Projection): View {
  if (projection.kind === 'ball') {
    const isSeen = seenOnBall(projection);
    return {
      projection,
      zoom: zoomFrom(projection) * shrinkOf(projection.y),
      isNear: ({ x, y }, size, margin) => {
        const half = size / 2;
        const reach = (half + margin) * Math.SQRT2 * TILE_SIZE;
        return isSeen((x + half) * TILE_SIZE, (y + half) * TILE_SIZE, reach);
      },
    };
  }
  const { left, top, zoom, width, height } = projection;
  const [right, bottom] = [left + width / zoom, top + height / zoom];
  return {
    projection,
    zoom,
    isNear: ({ x, y }, size, margin) =>
      (x + size + margin) * TILE_SIZE > left &&
      (y + size + margin) * TILE_SIZE > top &&
      (x - margin) * TILE_SIZE < right &&
      (y - margin) * TILE_SIZE < bottom,
  };
}

/** The banks of smoke in view, and the ash or snow. */
function airIn(
  { projection, zoom, isNear }: View,
  time: number,
): { banks: Bank[]; specks: Speck[] } {
  const across = projection.width / zoom;
  if (projection.kind === 'flat') {
    const { left: x, top: y, height } = projection;
    const area = { x, y, width: across, height: height / zoom };
    return { banks: haze(area, time, 14), specks: flakes(area, time, zoom, 110) };
  }
  const share = closeness(across);
  if (share === 0) return { banks: [], specks: [] };
  const isIn = ({ x, y }: Tile, reach: number) =>
    isNear({ x: x / TILE_SIZE, y: y / TILE_SIZE }, 0, reach / TILE_SIZE);
  return {
    banks: beltHaze(time)
      .filter((bank) => isIn(bank, bank.radius))
      .map((bank) => ({ ...bank, alpha: bank.alpha * share })),
    specks: beltFlakes(projection, across, time, zoom).filter((speck) => isIn(speck, 0)),
  };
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
  #planet: PlanetId | null = null;
  /** The revision that `#drawn` shows. `null` before anything of the planet was drawn. */
  #shown: number | null = null;
  readonly #lava = new Map<PlanetId, readonly GroundLight[]>();
  #engineStage: number | null = null;
  /** When the Engine last completed a stage. */
  #flaredAt = -FLARE;
  #lastTime: number | null = null;

  constructor(options: Options) {
    this.#options = options;
  }

  /** Has to be called once in every frame, also while the ground is out of view. */
  now(): Moment {
    const { source, tickFraction } = this.#options;
    if (source.id !== this.#planet) {
      this.#planet = source.id;
      this.#drawn = new Map();
      this.#shown = null;
    }
    const time = source.tick + tickFraction();
    const passed = Math.max(time - (this.#lastTime ?? time), 0);
    this.#lastTime = time;
    this.#noticeStage(time);
    return { time, passed };
  }

  /**
   * Adds everything in view to what the brushes will draw. Says what can be heard of it. Without a
   * `rise`, buildings are flat and cast no shadows.
   */
  add(brushes: Brushes, projection: Projection, moment: Moment, rise: Rise | null = null): Heard {
    const { source, settings } = this.#options;
    this.#sync();
    this.#hangWires(brushes);
    const view = viewOf(projection);
    const { calmEffects: calm } = settings();

    brushes.light.begin(projection, ambientColour(source.scenery, calm));
    this.#addAir(brushes, view, moment.time, calm);
    // The overlay shows the wires of a selected pole once more.
    brushes.wires.share = brushes.overlay.share = rise?.share ?? 0;
    this.#addBelts(brushes, view, moment.time, rise?.share ?? 0);
    return this.#addMachines(brushes, view, moment, calm, rise);
  }

  #sync(): void {
    const { source, sound } = this.#options;
    const { id: planet, revision } = source;
    if (this.#shown === revision) return;
    const isOpened = this.#shown === null;
    this.#shown = revision;
    const gone = this.#drawn;
    let isBuilt = false;
    this.#drawn = new Map();
    this.#belts = [];
    this.#machines = [];
    for (const building of source.buildings) {
      const { id, rotation } = building;
      let drawn = gone.get(id);
      gone.delete(id);
      if (drawn?.rotation !== rotation) {
        isBuilt = true;
        const ports = portsOf(building, planet);
        const heat = isWorking(building, source) ? 1 : 0;
        drawn = { building, rotation, ports, shape: 1, heat, frame: null };
      }
      this.#drawn.set(id, drawn);
      if (isBelt(drawn)) {
        // Changes with the neighbours.
        drawn.shape = beltShape(building, source.buildingAt, source.world.grid);
        this.#belts.push(drawn);
      } else this.#machines.push(drawn);
    }
    const edge = ({ building }: Drawn) => building.y + BUILDINGS[building.type].size;
    this.#southwards = this.#machines.toSorted((a, b) => edge(a) - edge(b));
    // One sound for a whole line, and none for what a loaded game starts with.
    if (!isOpened && isBuilt) sound.play('place', 0.7, 0.94 + Math.random() * 0.12);
    else if (!isOpened && gone.size > 0) sound.play('demolish', 0.7);
  }

  #hangWires(brushes: Brushes): void {
    const { source } = this.#options;
    const key = `${source.id} ${source.revision}`;
    if (key === brushes.wiresKey) return;
    brushes.wiresKey = key;
    brushes.wires.clear();
    for (const { kind, from, to } of source.powerLines)
      addWire(brushes.wires, from, to, WIRE[kind], source.world.grid);
  }

  #noticeStage(time: number): void {
    const { stage } = this.#options.source.engineProgress;
    if (stage === this.#engineStage) return;
    // Not for the stage that a loaded game starts with.
    if (this.#engineStage !== null) {
      // Higher with every stage.
      this.#options.sound.play('stage', 1, Math.min(0.8 + stage * 0.1, 1.7));
      this.#flaredAt = time;
    }
    this.#engineStage = stage;
  }

  /** The conveyors, and what they carry. */
  #addBelts({ standing }: Brushes, view: View, time: number, share: number): void {
    const { source, tickFraction } = this.#options;
    const loaded: Conveyor[] = [];
    for (const { building, shape } of this.#belts) {
      if (!view.isNear(building, 1, 1)) continue;
      addStanding(standing, frameOf(building, source, time, shape), building);
      if (building.items.length > 0) loaded.push(building);
    }
    const behind = 1 - tickFraction();
    const items = loaded.flatMap((belt) => {
      const moved = source.itemMovement(belt.id);
      return belt.items.map(({ item, pos, from }, i) => {
        const at = itemPoint(belt, pos - (moved[i] ?? 0) * behind, from);
        // They lie on the conveyor, a little above the ground.
        return { frame: `item-${item}`, x: at.x * TILE_SIZE, y: at.y * TILE_SIZE - 3 };
      });
    });
    // All shadows first, as one would fall on the item before it.
    if (share > 0)
      for (const { frame, x, y } of items)
        standing.add(frame, x + ITEM_SHADOW.x, y + ITEM_SHADOW.y, {
          tint: 0,
          alpha: ITEM_SHADOW.alpha * share,
        });
    for (const { frame, x, y } of items) standing.add(frame, x, y, { lift: ITEM_LIFT * share });
  }

  /** What every other building does, with its smoke, sparks and light. */
  #addMachines(
    brushes: Brushes,
    view: View,
    { time, passed }: Moment,
    calm: boolean,
    rise: Rise | null,
  ): Heard {
    const { source } = this.#options;
    const { light, glows, sparks, smoke, markers } = brushes;
    const share = rise?.share ?? 0;
    // Towers and shadows reach further into view.
    const margin = rise && rise.shade > 0 ? 2 : 1;
    // The Engine with its fire at full height, drawn over the dark one.
    const engine = this.#engineFire(time, calm);
    const isTileSeen = (tile: Tile) => source.isSeen(tile.x, tile.y);
    const { from, all } = MARKED;
    const marked = Math.min(Math.max((view.zoom * TILE_SIZE - from) / (all - from), 0), 1);
    let smoking = 0;
    const heard = new Map<LoopName, number>();
    let isEngineHeard = false;

    for (const drawn of this.#machines) {
      const { building } = drawn;
      const { id, type, x, y } = building;
      const { size } = BUILDINGS[type];
      const works = isWorking(building, source);
      const change = (works ? passed : -passed) / WARM_UP;
      drawn.heat = Math.min(Math.max(drawn.heat + change, 0), 1);
      drawn.frame = null;
      if (!view.isNear(building, size, REACH)) continue;

      // Only the dead Engine can stand where nobody has been.
      const isSeen = type !== 'dead_engine' || footprint(building).some(isTileSeen);
      if (isSeen && view.isNear(building, size, margin))
        drawn.frame = frameOf(building, source, time);
      if (isSeen && view.isNear(building, size, 1)) {
        const loop = works ? SOUND_OF[type] : undefined;
        if (loop) heard.set(loop, (heard.get(loop) ?? 0) + 1);
        if (type === 'engine') isEngineHeard = true;
        const marker = markerOf(building, source);
        const middle = (size * TILE_SIZE) / 2;
        if (marker && marked > 0)
          markers.add(marker, (x + size / 2) * TILE_SIZE, (y + size / 2) * TILE_SIZE, {
            // Also to be seen from far away.
            scale: Math.max(1.2, 0.55 / view.zoom),
            alpha: marked,
            // Not down in a pit.
            lift: share * Math.max(rise?.relief.at(type, middle, middle) ?? 0, 0),
          });
      }
      if (type === 'barge_pad') this.#addBarge(brushes, building);

      const lit = type === 'core' ? 1 : drawn.heat;
      const fire = type === 'engine' ? engine.fire : lit;
      if (fire <= 0) continue;
      const [left, top] = [x * TILE_SIZE, y * TILE_SIZE];
      const kind = lightOf(building);
      for (const glow of glowsOf(type, id, time, fire, calm)) {
        const { x: dx, y: dy, radius, strength, lift = 0 } = glow;
        glows.add('glow', left + dx, top + dy, {
          tint: LIGHT[kind],
          scale: radius / 64,
          alpha: Math.min(strength * 0.6, 1),
          blend: 'add',
          lift: lift * share,
        });
        light.add(left + dx, top + dy, radius * 2.1, SHINE[kind], strength * 1.8);
      }
      const burning = Math.min(fire, 1);
      if (smoking < MAX_SMOKE)
        for (const puff of smokeOf(type, id, time, burning, calm)) {
          smoking += 1;
          smoke.add(puff.frame, left + puff.x, top + puff.y, { ...puff, lift: puff.lift * share });
        }
      for (const spark of sparksOf(type, id, time, burning, calm))
        sparks.add(spark.frame, left + spark.x, top + spark.y, {
          scale: spark.scale,
          alpha: spark.alpha,
          blend: 'add',
          lift: spark.lift * share,
        });
    }

    this.#addBodies(brushes, engine, rise);
    return { machines: heard, engine: isEngineHeard };
  }

  /** The pictures of what is in view, with shadows and arrows, and raised as far as it stands up. */
  #addBodies(
    { standing, raised, ports: arrows }: Brushes,
    engine: { frame: string; alpha: number },
    rise: Rise | null,
  ): void {
    const share = rise?.share ?? 0;
    if (rise && rise.shade > 0)
      for (const { building, frame } of this.#southwards) {
        const { type, x, y } = building;
        const heights = rise.relief.of(type);
        if (!frame || !heights) continue;
        // Something thin that lies flat has none to be seen.
        const shade = rise.shade * (heights.isUpright ? share : 1);
        if (shade <= 0) continue;
        const top = (y + BUILDINGS[type].size) * TILE_SIZE - heights.frame.h * RELIEF_SCALE;
        const [left, above] = [x * TILE_SIZE - SHADOW_START, top - SHADOW_START];
        for (const part of heights.shadow)
          standing.add(part.frame, left + part.x, above + part.y, {
            originX: 0,
            originY: 0,
            scale: RELIEF_SCALE,
            alpha: shade,
          });
      }
    if (share > 0) raised.share = share;
    for (const { building, frame } of this.#southwards) {
      if (!frame) continue;
      const { type, x, y } = building;
      const layers = [{ frame, alpha: 1 }, ...(type === 'engine' ? [engine] : [])];
      const heights = share > 0 ? rise?.relief.of(type) : null;
      for (const layer of layers) {
        // It would be seen beside the one that stands.
        if (!heights?.isUpright) addStanding(standing, layer.frame, building, layer.alpha);
        const bottom = (y + BUILDINGS[type].size) * TILE_SIZE;
        if (heights) raised.add(layer.frame, x * TILE_SIZE, bottom, layer.alpha, heights);
      }
    }
    for (const { building, ports, frame } of this.#machines)
      if (frame)
        for (const port of ports) {
          const [east, south] = [port.x - building.x * TILE_SIZE, port.y - building.y * TILE_SIZE];
          const height = share > 0 ? rise?.relief.at(building.type, east, south) : 0;
          arrows.add(port.frame, port.x, port.y, { lift: share * (height ?? 0) });
        }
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
  #addAir(brushes: Brushes, view: View, time: number, calm: boolean): void {
    const { id, scenery, world, isSeen } = this.#options.source;
    const lava = this.#lava.get(id) ?? (GLOWS[scenery] ? lavaLights(world) : []);
    this.#lava.set(id, lava);
    for (const { x, y, strength } of lava)
      if (view.isNear({ x: x / TILE_SIZE, y: y / TILE_SIZE }, 0, LAVA_REACH))
        brushes.light.add(x, y, LAVA_REACH * TILE_SIZE, LAVA_LIGHT, strength * 0.9);
    if (calm) return;
    const { banks, specks } = airIn(view, time);
    for (const { x, y, radius, alpha, frame } of banks)
      brushes.light.add(x, y, radius, HAZE, alpha, frame);
    for (const { x, y, scale, alpha } of specks) {
      // None beyond the edge of the world, nor in the dark.
      const column = world.grid.column(Math.floor(x / TILE_SIZE));
      const tile = [column, Math.floor(y / TILE_SIZE)] as const;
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
