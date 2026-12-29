import Phaser from 'phaser';
import { BARGE } from '../data/barges';
import { BUILDINGS, HEATER, poleKind, WARD } from '../data/buildings';
import { corruptionReach, type Progress } from '../data/progression';
import {
  isDemonType,
  isMachineType,
  isPoleType,
  isTransportType,
  type Located,
  type PoleType,
  type PowerKind,
  type Tile,
} from '../shared/building';
import { ahead, inputPorts, outputPort } from '../world/ports';
import type { EngineProgress } from '../shared/hud';
import { TILE_SIZE } from '../shared/grid';
import type { PlanetId } from '../shared/planet';
import type { Building, Conveyor } from '../simulation/simulation';
import type { WorldMap } from '../world/generateWorld';
import { footprint } from '../world/placement';
import { WorldCamera, type View } from './camera';
import { WorldInput } from './input';
import { poleArea, polesConnect } from '../world/power';
import { COLORS } from './colors';
import { bargeAbove, glowsOf, poleTop, smokeOf, sparksOf } from './effects';
import { corruptionTiles, GROUND_GAP, groundLayers, SHEETS } from './ground';
import { GLOWS, type Scenery } from './scenery';
import { ImagePool, SPRITES } from './imagePool';
import { itemPoint } from './itemPath';
import {
  beltShape,
  engineLevel,
  engineShare,
  frameOf,
  isWorking,
  lightOf,
  markerOf,
  stillFrame,
} from './look';
import { LightLayer } from './lightLayer';
import { ambientColour, flakes, haze, lavaLights, type GroundLight } from './mood';
import { BREAKS, type FarewellPicture } from './farewell';
import type { LoopLevels, Sound } from './sound';
import { distance, machineLevel, SOUND_OF } from './soundMix';
import { FarView } from './farView';
import { Fog, FOG } from './fog';
import { drawEdge, edgeRadius } from './planetEdge';
import { startView } from './startView';
import type { LoopName } from './synth';
import type { Settings } from '../shared/settings';
import type { Tools } from './tools';

/** What the renderer may see of the simulation. */
export interface WorldSource {
  readonly world: WorldMap;
  /** Which planet this is. It may change from one frame to the next. */
  readonly id: PlanetId;
  /** What it is drawn as. */
  readonly scenery: Scenery;
  readonly buildings: readonly Building[];
  readonly tick: number;
  readonly revision: number;
  readonly engineProgress: EngineProgress;
  readonly progress: Progress;
  /** What is left of the ore. `null` where it never runs out. */
  readonly fields: { readonly revision: number; isEmpty(x: number, y: number): boolean } | null;
  /** Which tiles are corrupted now. */
  readonly ground: { readonly key: string; tiles(): Tile[] };
  buildingAt(x: number, y: number): Building | undefined;
  /** Whether a tile was ever in sight. */
  isSeen(x: number, y: number): boolean;
  /** Rises whenever more can be seen. */
  readonly sightRevision: number;
  itemMovement(conveyorId: number): readonly number[];
  powerOf(id: number): number;
  isDelivering(generatorId: number): boolean;
  isFrozen(building: Building): boolean;
  /** The barge that serves a pad. */
  bargeOf(pad: Building): Barge | null;
  readonly powerLines: readonly { kind: PowerKind; from: Tile; to: Tile }[];
}

type Barge = Readonly<{ at: 'home' | 'going' | 'there' | 'returning'; left: number }>;

export interface WorldSceneOptions {
  element: HTMLElement;
  source: WorldSource;
  sound: Pick<Sound, 'play' | 'setLoops'>;
  tools: Tools;
  togglePause: () => void;
  switchPlanet: () => void;
  /** How far time has come towards the next tick, from 0 to 1. */
  tickFraction: () => number;
  settings: () => Pick<Settings, 'cameraSpeed' | 'calmEffects'>;
  /** The planet breaks up. `null` until then. */
  farewell: () => FarewellPicture | null;
}

interface Ore {
  layer: Phaser.Tilemaps.TilemapLayer;
  /** Those that nobody has found yet, with their pictures. The layer does not know of them. */
  hidden: { x: number; y: number; picture: number }[];
}

interface Drawn {
  building: Building;
  rotation: number;
  body: Phaser.GameObjects.Image;
  images: Phaser.GameObjects.Image[];
  /** The Engine with its fire at full height, drawn over the dark one. */
  awake: Phaser.GameObjects.Image | null;
  /** Which sides feed a conveyor. */
  shape: number;
  /** How well it has been burning lately, from 0 to 1. Fire and smoke come and go slowly. */
  heat: number;
}

// Machines lie between `machines` and `ports`, southern ones in front of northern ones.
const DEPTH = {
  ground: 0,
  corruption: 0.5,
  deposits: 0.6,
  edge: 0.7,
  conveyors: 1,
  items: 2,
  machines: 3,
  ports: 4,
  light: 4.05,
  glow: 4.1,
  wires: 4.2,
  sparks: 4.3,
  smoke: 4.4,
  flakes: 4.45,
  sky: 4.5,
  preview: 5,
  overlay: 6,
  markers: 7,
};
const hex = (color: string) => Phaser.Display.Color.HexStringToColor(color).color;
const BONE = hex(COLORS.bone);
const WIRE: Readonly<Record<PowerKind, number>> = {
  normal: hex(COLORS.copper),
  infernal: hex(COLORS.blood),
};
const IRON = hex(COLORS.iron);
const LIGHT = {
  fire: hex(COLORS.furnace),
  lamp: hex(COLORS.bone),
  pale: hex(COLORS.pale),
  infernal: hex(COLORS.blood),
};

/** What fire does to the colours around it. Paler than the fire itself, or all would turn orange. */
const SHINE = {
  fire: 0xff8a45,
  lamp: 0xffe2c0,
  pale: 0xb4c4a8,
  infernal: 0xff3a38,
};
const LAVA_LIGHT = 0xff6a28;
/** Smoke catches what light there is. As part of the light, large banks cost nothing. */
const HAZE = 0xd8d0d4;
const FLAKES: Readonly<Record<Scenery, number>> = {
  cinder: 0xffa070,
  green: 0x9fae84,
  rime: 0xffffff,
};

/** Ore of a field that is empty. */
const SPENT = 0x6a6460;
/** Ticks between two looks at the corruption, which spreads slowly. */
const CORRUPTION_EVERY = 20;
/** Ticks until a fire burns or is out. */
const WARM_UP = 30;
/** Ticks that the Engine flares up after a completed stage. */
const FLARE = 80;
/** How far smoke and light reach beyond a building, in tiles. */
const REACH = 5;
/** Half the picture of a port, and half a tile. */
const PORT_OFFSET = 12 / 64 + 0.5;
const MAX_SMOKE = 1500;

export class WorldScene extends Phaser.Scene {
  readonly #options: WorldSceneOptions;
  readonly #camera: WorldCamera;
  readonly #sprites = new Map<number, Drawn>();
  #conveyors: Conveyor[] = [];
  #items!: ImagePool;
  #smoke!: ImagePool;
  #sparks!: ImagePool;
  #glows!: ImagePool;
  #markers!: ImagePool;
  #barges!: ImagePool;
  #flakes!: ImagePool;
  #light!: LightLayer;
  readonly #lava = new Map<PlanetId, GroundLight[]>();
  /** The ground of each planet that has been in view. */
  readonly #ground = new Map<PlanetId, { setVisible(visible: boolean): unknown }[]>();
  #planet: PlanetId;
  /** Where the camera was on the other planet. */
  readonly #views = new Map<PlanetId, View>();
  #wires!: Phaser.GameObjects.Graphics;
  #corruption!: Phaser.Tilemaps.TilemapLayer;
  #corrupted = new Map<string, number>();
  #corruptionSeen = -1;
  #corruptionKey = '';
  #engineStage: number | null = null;
  /** When the Engine last completed a stage. */
  #flaredAt = -FLARE;
  #lastTime: number | null = null;
  #ghosts: Phaser.GameObjects.Image[] = [];
  #ghostKey = '';
  #drawnRevision = -1;
  #overlay!: Phaser.GameObjects.Graphics;
  #input!: WorldInput;
  #far!: FarView;
  #isBroken = false;
  #fog!: Fog;
  readonly #ore = new Map<PlanetId, Ore>();
  #spentKey = '';

  constructor(options: WorldSceneOptions) {
    super('world');
    this.#options = options;
    this.#planet = options.source.id;
    this.#camera = new WorldCamera(
      options.source.world.size * TILE_SIZE,
      startView(options.source.world),
      edgeRadius(options.source.world) !== null,
    );
  }

  preload(): void {
    this.load.setPath(`${import.meta.env.BASE_URL}assets`);
    this.load.multiatlas(SPRITES, 'sprites.json');
    // Rime may come into view later. Which looks there are besides is known from the start.
    const { scenery } = this.#options.source;
    const sheets = [SHEETS.rime, SHEETS[scenery]].flatMap(({ ground, borders }) => [
      ground,
      borders,
    ]);
    for (const file of new Set(sheets)) this.load.image(file, file);
    for (const layer of ['deposits', 'corruption']) this.load.image(layer, `${layer}.png`);
  }

  create(): void {
    const { element, source, tools, togglePause } = this.#options;
    // The GPU layer jumps across its sheet at the edges of tiles. With smaller copies of the sheet,
    // some renderers pick a tiny one there and draw thin lines between the tiles.
    for (const name of new Set([SHEETS.rime.ground, SHEETS[source.scenery].ground]))
      this.textures.get(name).setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.#showGround();
    const { size } = source.world;
    const nothing = Array.from({ length: size }, () => Array<number>(size).fill(-1));
    const layer = this.#createLayer('corruption', nothing, false);
    // Only the layer on the GPU is of the other kind.
    this.#corruption = (layer as Phaser.Tilemaps.TilemapLayer).setDepth(DEPTH.corruption);

    const { NORMAL, ADD } = Phaser.BlendModes;
    this.#items = new ImagePool(this, DEPTH.items, NORMAL);
    this.#smoke = new ImagePool(this, DEPTH.smoke, NORMAL);
    this.#sparks = new ImagePool(this, DEPTH.sparks, ADD);
    this.#glows = new ImagePool(this, DEPTH.glow, ADD);
    this.#markers = new ImagePool(this, DEPTH.markers, NORMAL);
    this.#barges = new ImagePool(this, DEPTH.sky, NORMAL);
    this.#flakes = new ImagePool(this, DEPTH.flakes, ADD);
    this.#light = new LightLayer(this, DEPTH.light);
    this.#wires = this.add.graphics().setDepth(DEPTH.wires);
    this.#overlay = this.add.graphics().setDepth(DEPTH.overlay);
    this.#fog = new Fog(this, source.world);
    this.#far = new FarView(element);
    this.#input = new WorldInput(
      element,
      this.#camera,
      tools,
      togglePause,
      () => this.#updateHover(),
      () => this.#options.settings().cameraSpeed / 100,
      this.#options.switchPlanet,
    );
    // Said to whoever cannot see it. Until now, the mouse did nothing here.
    element.ariaBusy = 'false';
  }

  /** Draws the ground of the planet in view, and hides the other. */
  #showGround(): void {
    const { id, world, scenery } = this.#options.source;
    if (!this.#ground.has(id)) {
      // The ground covers everything and is drawn on the GPU as a single quad. That costs the same
      // for empty tiles, so the others, which are mostly empty, draw only what is in view.
      const { ground, borders, deposits } = groundLayers(world, scenery);
      const { isSeen } = this.#options.source;
      const hidden: Ore['hidden'] = [];
      const found = deposits.map((row, y) =>
        row.map((picture, x) => {
          if (picture < 0 || isSeen(x, y)) return picture;
          hidden.push({ x, y, picture });
          return -1;
        }),
      );
      // Corruption must not hide what lies in the ground.
      const layer = this.#createLayer('deposits', found, false).setDepth(DEPTH.deposits);
      this.#ore.set(id, { layer: layer as Phaser.Tilemaps.TilemapLayer, hidden });
      const layers = [
        this.#createLayer(SHEETS[scenery].ground, ground, true).setDepth(DEPTH.ground),
        this.#createLayer(SHEETS[scenery].borders, borders, false).setDepth(DEPTH.ground),
        layer,
      ];
      const edge = drawEdge(this, world, scenery)?.setDepth(DEPTH.edge);
      this.#ground.set(id, edge ? [...layers, edge] : layers);
    }
    for (const [planet, layers] of this.#ground)
      for (const layer of layers) layer.setVisible(planet === id);
  }

  /** Puts everything of one planet away and starts with the other. */
  #syncPlanet(): void {
    const { source } = this.#options;
    if (source.id === this.#planet) return;
    this.#views.set(this.#planet, this.#camera.view);
    this.#planet = source.id;
    this.#camera.show(this.#views.get(source.id) ?? startView(source.world));
    this.#showGround();
    for (const { images } of this.#sprites.values()) images.forEach((image) => image.destroy());
    this.#sprites.clear();
    this.#drawnRevision = -1;
    for (const key of this.#corrupted.keys()) {
      const [x = 0, y = 0] = key.split(',').map(Number);
      this.#corruption.removeTileAt(x, y);
    }
    this.#corrupted.clear();
    this.#corruptionKey = '';
    this.#corruptionSeen = -1;
    this.#ghostKey = '';
  }

  #createLayer(texture: string, data: number[][], gpu: boolean) {
    const map = this.make.tilemap({ data, tileWidth: TILE_SIZE, tileHeight: TILE_SIZE });
    const tileset = map.addTilesetImage(
      texture,
      undefined,
      TILE_SIZE,
      TILE_SIZE,
      GROUND_GAP,
      GROUND_GAP * 2,
    );
    const layer = tileset && map.createLayer(0, tileset, 0, 0, gpu);
    if (!layer) throw new Error(`Missing picture of the ${texture}`);
    return layer;
  }

  override update(timeMs: number, elapsedMs: number): void {
    this.#syncPlanet();
    this.#camera.resize(this.scale.width, this.scale.height);
    const farewell = this.#options.farewell();
    if (!farewell) {
      this.#input.update(elapsedMs);
      // The camera may have moved under a still pointer.
      this.#updateHover();
      this.#options.tools.refresh();
    }

    const { isAfar } = this.#camera;
    // During a farewell, the planet comes into view over the ground.
    const isOnGround = !isAfar && (farewell?.zoom ?? 0) < 1;
    this.cameras.main.setVisible(isOnGround);
    if (isAfar || farewell) this.#drawAfar(timeMs, farewell);
    else this.#far.hide();
    if (farewell) this.#hearFarewell(farewell);
    if (!isOnGround) return;

    // Phaser zooms around the middle of the view, so the middle is scroll plus half the size.
    this.cameras.main
      .setZoom(this.#camera.zoom)
      .setScroll(this.#camera.x - this.scale.width / 2, this.#camera.y - this.scale.height / 2);

    this.#syncFog();
    this.#syncSpentFields();
    this.#syncBuildings();
    this.#syncCorruption();
    this.#noticeStage();
    this.#drawBuildings();
    this.#drawItems();
    this.#syncGhosts();
    this.#drawOverlay();
  }

  #drawAfar(timeMs: number, farewell: FarewellPicture | null): void {
    const { source, settings } = this.#options;
    this.#far.frame(
      source.world,
      source.scenery,
      source.isSeen,
      this.#sight,
      timeMs,
      settings().calmEffects,
      // Whoever was there already does not come from the ground.
      farewell && this.#camera.isAfar ? { ...farewell, zoom: 1 } : farewell,
    );
    if (farewell) return;
    this.#noticeStage();
    const time = this.#time;
    this.#hum(time > (this.#lastTime ?? time), new Map(), false);
    this.#lastTime = time;
  }

  /** The Engine gets louder until the planet breaks, and then there is nothing left to hear. */
  #hearFarewell({ crack }: FarewellPicture): void {
    const { sound, source } = this.#options;
    const isBroken = crack >= BREAKS;
    if (isBroken && !this.#isBroken) sound.play('rupture');
    this.#isBroken = isBroken;
    const engine = `engine-${engineLevel(source.engineProgress)}` as LoopName;
    sound.setLoops(isBroken ? {} : { [engine]: 0.4 + 0.6 * (crack / BREAKS) });
  }

  /** Changes whenever other ground is in sight. */
  get #sight(): string {
    const { id, sightRevision } = this.#options.source;
    return `${id} ${sightRevision}`;
  }

  #syncFog(): void {
    const { source } = this.#options;
    if (!this.#fog.show(source.world, source.isSeen, this.#sight)) return;
    const ore = this.#ore.get(source.id);
    if (!ore) return;
    ore.hidden = ore.hidden.filter(({ x, y, picture }) => {
      if (!source.isSeen(x, y)) return true;
      ore.layer.putTileAt(picture, x, y);
      return false;
    });
  }

  /** Darkens the ore of empty fields, as far as it was found. */
  #syncSpentFields(): void {
    const { fields } = this.#options.source;
    if (!fields?.revision) return;
    const key = `${this.#sight} ${fields.revision}`;
    if (key === this.#spentKey) return;
    this.#spentKey = key;
    this.#ore.get(this.#options.source.id)?.layer.forEachTile((tile) => {
      if (tile.index >= 0 && fields.isEmpty(tile.x, tile.y)) tile.tint = SPENT;
    });
  }

  #updateHover(): void {
    const { source, tools } = this.#options;
    const pointer = this.#input.pointer;
    if (!pointer || this.#camera.isAfar) {
      tools.hover(null);
      return;
    }
    const at = this.#camera.toWorld(pointer.x, pointer.y);
    const x = Math.floor(at.x / TILE_SIZE);
    const y = Math.floor(at.y / TILE_SIZE);
    tools.hover(source.world.terrainAt(x, y) === null ? null : { x, y });
  }

  #syncBuildings(): void {
    const { source } = this.#options;
    if (source.revision === this.#drawnRevision) return;
    const opened = this.#drawnRevision === -1;
    this.#drawnRevision = source.revision;

    const gone = new Set(this.#sprites.keys());
    let built = false;
    for (const building of source.buildings) {
      gone.delete(building.id);
      let drawn = this.#sprites.get(building.id);
      if (drawn?.rotation !== building.rotation) {
        drawn?.images.forEach((image) => image.destroy());
        const depth = building.type === 'conveyor' ? DEPTH.conveyors : DEPTH.machines;
        const images = this.#createImages(building, depth, source.buildingAt);
        const body = images[0];
        if (!body) continue;
        const awake =
          building.type === 'engine' ? this.#imageFor(building, 'engine-0-awake', depth) : null;
        if (awake) images.push(awake.setDepth(body.depth));
        const { rotation } = building;
        const heat = isWorking(building, source) ? 1 : 0;
        drawn = { building, rotation, images, body, awake, shape: 1, heat };
        this.#sprites.set(building.id, drawn);
        built = true;
      }
      // Changes with the neighbours.
      if (building.type === 'conveyor') drawn.shape = beltShape(building, source.buildingAt);
    }
    for (const id of gone) {
      this.#sprites.get(id)?.images.forEach((image) => image.destroy());
      this.#sprites.delete(id);
    }
    // One sound for a whole line, and none for what a loaded game starts with.
    if (!opened && built) this.#options.sound.play('place', 0.7, 0.94 + Math.random() * 0.12);
    else if (!opened && gone.size > 0) this.#options.sound.play('demolish', 0.7);
    this.#drawWires();
    this.#conveyors = source.buildings.filter((building) => building.type === 'conveyor');
  }

  /** Changes only the tiles that look different from last time. */
  #syncCorruption(): void {
    const { source } = this.#options;
    const now = Math.floor(source.tick / CORRUPTION_EVERY);
    if (now === this.#corruptionSeen) return;
    this.#corruptionSeen = now;
    const { world, ground } = source;
    if (ground.key === this.#corruptionKey) return;
    this.#corruptionKey = ground.key;
    const tiles = corruptionTiles(ground.tiles());
    const at = (key: string) => key.split(',').map(Number) as [number, number];
    for (const [key, picture] of tiles) {
      const [x, y] = at(key);
      const terrain = world.terrainAt(x, y);
      // Lava burns it away.
      if (terrain === null || terrain === 'lava' || terrain === 'chasm') tiles.delete(key);
      else if (this.#corrupted.get(key) !== picture) this.#corruption.putTileAt(picture, x, y);
    }
    for (const key of this.#corrupted.keys())
      if (!tiles.has(key)) this.#corruption.removeTileAt(...at(key));
    this.#corrupted = tiles;
  }

  #noticeStage(): void {
    const { stage } = this.#options.source.engineProgress;
    if (stage === this.#engineStage) return;
    // Not for the stage that a loaded game starts with.
    if (this.#engineStage !== null) {
      // Higher with every stage.
      this.#options.sound.play('stage', 1, Math.min(0.8 + stage * 0.1, 1.7));
      this.#flaredAt = this.#time;
    }
    this.#engineStage = stage;
  }

  /** In ticks, with fractions. Stands still in a pause. */
  get #time(): number {
    return this.#options.source.tick + this.#options.tickFraction();
  }

  /** Shows what every building in view does, with its smoke, sparks and light. */
  #drawBuildings(): void {
    const { source } = this.#options;
    const time = this.#time;
    const { calmEffects: calm } = this.#options.settings();
    const passed = Math.max(time - (this.#lastTime ?? time), 0);
    this.#lastTime = time;
    const from = this.#camera.toWorld(0, 0);
    const to = this.#camera.toWorld(this.scale.width, this.scale.height);
    const pools = [this.#glows, this.#smoke, this.#sparks, this.#markers, this.#barges];
    for (const pool of pools) pool.begin();
    this.#light.begin(
      from.x,
      from.y,
      this.#camera.zoom,
      this.scale.width,
      this.scale.height,
      ambientColour(source.scenery, calm),
    );
    this.#drawAir(from, to, time, calm);
    let smoking = 0;
    let engineInView = false;
    const isTileSeen = (tile: Tile) => source.isSeen(tile.x, tile.y);
    const heard = new Map<LoopName, number>();

    for (const drawn of this.#sprites.values()) {
      const { building, body, images, awake } = drawn;
      const { id, type, x, y } = building;
      const { size } = BUILDINGS[type];
      const working = isWorking(building, source);
      drawn.heat = Math.min(Math.max(drawn.heat + (working ? passed : -passed) / WARM_UP, 0), 1);

      const inView = (margin: number) =>
        (x + size + margin) * TILE_SIZE > from.x &&
        (y + size + margin) * TILE_SIZE > from.y &&
        (x - margin) * TILE_SIZE < to.x &&
        (y - margin) * TILE_SIZE < to.y;
      // Only the dead Engine can stand where nobody has been.
      const visible = inView(1) && (type !== 'dead_engine' || footprint(building).some(isTileSeen));
      if (body.visible !== visible) for (const image of images) image.setVisible(visible);
      if (visible) {
        const loop = working ? SOUND_OF[type] : undefined;
        if (loop) heard.set(loop, (heard.get(loop) ?? 0) + 1);
        if (type === 'engine') engineInView = true;
        const frame = frameOf(building, source, time, drawn.shape);
        if (body.frame.name !== frame) body.setFrame(frame);
        const marker = markerOf(building, source);
        if (marker)
          this.#markers
            .next(marker, (x + size / 2) * TILE_SIZE, (y + size / 2) * TILE_SIZE)
            // Also to be seen from far away.
            .setScale(Math.max(1.2, 0.55 / this.#camera.zoom));
      }
      if (type === 'conveyor' || !inView(REACH)) continue;
      if (type === 'barge_pad') this.#drawBarge(building);

      const lit = type === 'core' ? 1 : drawn.heat;
      const fire = awake ? this.#engineFire(awake, time, calm) : lit;
      if (fire <= 0) continue;
      const [left, top] = [x * TILE_SIZE, y * TILE_SIZE];
      for (const glow of glowsOf(type, id, time, fire, calm))
        this.#glows
          .next('glow', left + glow.x, top + glow.y)
          .setTint(LIGHT[lightOf(building)])
          .setScale(glow.radius / 64)
          .setAlpha(Math.min(glow.strength * 0.6, 1));
      for (const glow of glowsOf(type, id, time, fire, calm))
        this.#light.add(
          left + glow.x,
          top + glow.y,
          glow.radius * 2.1,
          SHINE[lightOf(building)],
          glow.strength * 1.8,
        );
      if (smoking < MAX_SMOKE)
        for (const puff of smokeOf(type, id, time, Math.min(fire, 1), calm)) {
          smoking += 1;
          this.#smoke
            .next(puff.frame, left + puff.x, top + puff.y)
            .setScale(puff.scale)
            .setAlpha(puff.alpha);
        }
      for (const spark of sparksOf(type, id, time, Math.min(fire, 1), calm))
        this.#sparks
          .next(spark.frame, left + spark.x, top + spark.y)
          .setScale(spark.scale)
          .setAlpha(spark.alpha);
    }
    for (const pool of pools) pool.end();
    this.#light.cover(FOG);
    this.#light.end();
    this.#hum(passed > 0, heard, engineInView);
  }

  /** The light of the lava, banks of smoke, and ash or snow. */
  #drawAir(from: Tile, to: Tile, time: number, calm: boolean): void {
    const { source } = this.#options;
    const lava =
      this.#lava.get(source.id) ?? (GLOWS[source.scenery] ? lavaLights(source.world) : []);
    this.#lava.set(source.id, lava);
    const radius = 4.2 * TILE_SIZE;
    for (const { x, y, strength } of lava)
      if (x + radius > from.x && y + radius > from.y && x - radius < to.x && y - radius < to.y)
        this.#light.add(x, y, radius, LAVA_LIGHT, strength * 0.9);
    const view = { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y };
    for (const bank of haze(view, time, calm ? 0 : 14))
      this.#light.add(bank.x, bank.y, bank.radius, HAZE, bank.alpha, bank.frame);
    this.#flakes.begin();
    for (const flake of flakes(view, time, this.#camera.zoom, calm ? 0 : 110)) {
      // None beyond the edge of the world, nor in the dark.
      const tile = [Math.floor(flake.x / TILE_SIZE), Math.floor(flake.y / TILE_SIZE)] as const;
      if (!source.isSeen(...tile) || source.world.terrainAt(...tile) === null) continue;
      this.#flakes
        .next('spark', flake.x, flake.y)
        .setTint(FLAKES[source.scenery])
        .setScale(flake.scale)
        .setAlpha(flake.alpha);
    }
    this.#flakes.end();
  }

  /** The barge on a pad, or on its way up or down, with its shadow. */
  #drawBarge(pad: Building): void {
    const { source, tickFraction } = this.#options;
    const barge = source.bargeOf(pad);
    const above = barge && bargeAbove(barge, source.id === 'home', barge.left - tickFraction());
    if (!above) return;
    const { height } = above;
    const { size } = BUILDINGS.barge_pad;
    const [x, y] = [(pad.x + size / 2) * TILE_SIZE, (pad.y + size / 2) * TILE_SIZE];
    const fade = Math.min((1 - height) * 3, 1);
    this.#barges
      .next('barge-shadow', x + height * 500, y + height * 260)
      .setScale(1 - height * 0.4)
      .setAlpha(fade * 0.8);
    this.#barges
      .next('barge', x + height * 700, y - 14 - height * 760)
      .setScale(1 + height * 0.5)
      .setAlpha(fade);
  }

  /** The sound of everything that works in view. A pause silences it. */
  #hum(running: boolean, heard: ReadonlyMap<LoopName, number>, engineInView: boolean): void {
    const { sound, source, farewell } = this.#options;
    // That has a sound of its own.
    if (farewell()) return;
    const levels: LoopLevels = {};
    if (running) {
      const { zoom } = this.#camera;
      levels.wind = 0.35;
      for (const [loop, count] of heard) levels[loop] = 0.55 * machineLevel(count, zoom);
      // Felt everywhere, but strongest close by.
      const elsewhere = source.id === 'home' ? 0.2 : 0;
      const near = engineInView ? distance(zoom) : elsewhere;
      const level = engineLevel(source.engineProgress);
      levels[`engine-${level}` as LoopName] = near * Math.min(0.35 + 0.1 * level, 1);
    }
    sound.setLoops(levels);
  }

  /** Brighter with every stage, a little with every delivery, and most of all after a stage. */
  #engineFire(awake: Phaser.GameObjects.Image, time: number, calm: boolean): number {
    const engine = this.#options.source.engineProgress;
    const { demand, stage, from, until } = engine;
    const untouched = stage === from;
    const frame = `engine-${engineLevel(engine)}-awake`;
    if (awake.frame.name !== frame) awake.setFrame(frame);
    const fed =
      demand.reduce((sum, { delivered, needed }) => sum + delivered / needed, 0) /
      Math.max(1, demand.length);
    const breath = untouched || calm ? 0 : 0.14 * Math.sin(time / 14);
    awake.setAlpha(untouched ? fed * 0.5 : 0.8 + breath);
    const flare = Math.max(1 - (time - this.#flaredAt) / FLARE, 0);
    const reached = Math.min(engineShare(engine) + (fed * 0.8) / (until - from), 1);
    return untouched && fed === 0 ? 0 : reached * (0.9 + breath) + flare * (calm ? 0.3 : 1.2);
  }

  #drawWires(): void {
    this.#wires.clear();
    for (const { kind, from, to } of this.#options.source.powerLines) {
      this.#wires.lineStyle(4, WIRE[kind]);
      this.#wire(this.#wires, from, to);
    }
  }

  /** From mast to mast, hanging down a little. */
  #wire(graphics: Phaser.GameObjects.Graphics, a: Tile, b: Tile): void {
    const [from, to] = [poleTop(a), poleTop(b)];
    const sag = Math.hypot(to.x - from.x, to.y - from.y) * 0.045;
    let last = from;
    for (const t of [0.25, 0.5, 0.75, 1]) {
      const next = {
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t + sag * 4 * t * (1 - t),
      };
      graphics.lineBetween(last.x, last.y, next.x, next.y);
      last = next;
    }
  }

  /** What a pole serves, and which poles it would connect to. */
  #drawReach(type: PoleType, pole: Tile): void {
    const colour = WIRE[poleKind(type)];
    const [first, last] = [poleArea(pole)[0], poleArea(pole).at(-1)];
    if (!first || !last) return;
    const side = (last.x - first.x + 1) * TILE_SIZE;
    this.#overlay
      .fillStyle(colour, 0.2)
      .fillRect(first.x * TILE_SIZE, first.y * TILE_SIZE, side, side)
      .lineStyle(4, colour);
    for (const other of this.#options.source.buildings)
      if (other.type === type && polesConnect(pole, other)) this.#wire(this.#overlay, pole, other);
  }

  /** How far corruption will spread around a Demon Engine, or what a Ward keeps clean. */
  #drawInfluence({ type, x, y }: Located): void {
    const { size } = BUILDINGS[type];
    const line = 2 / this.#camera.zoom;
    if (isDemonType(type)) {
      const middle = [(x + size / 2) * TILE_SIZE, (y + size / 2) * TILE_SIZE] as const;
      const radius = corruptionReach(this.#options.source.progress) * TILE_SIZE;
      this.#overlay
        .fillStyle(WIRE.infernal, 0.1)
        .fillCircle(...middle, radius)
        .lineStyle(line, WIRE.infernal)
        .strokeCircle(...middle, radius);
    } else if (type === 'ward' || type === 'heater') {
      const { reach } = type === 'ward' ? WARD : HEATER;
      const colour = type === 'ward' ? BONE : LIGHT.fire;
      const [left, top] = [(x - reach) * TILE_SIZE, (y - reach) * TILE_SIZE];
      const side = (size + 2 * reach) * TILE_SIZE;
      this.#overlay
        .fillStyle(colour, 0.1)
        .fillRect(left, top, side, side)
        .lineStyle(line, colour)
        .strokeRect(left, top, side, side);
    }
  }

  /** Where it is warm enough for the machines that are about to be placed. */
  #drawWarmth(placements: readonly Located[]): void {
    const { source } = this.#options;
    if (source.id === 'home') return;
    if (!placements.some(({ type }) => type === 'heater' || isMachineType(type))) return;
    for (const building of source.buildings)
      if (building.type === 'heater') this.#drawInfluence(building);
  }

  #drawItems(): void {
    const { source, tickFraction } = this.#options;
    const behind = 1 - tickFraction();
    const topLeft = this.#camera.toWorld(0, 0);
    const bottomRight = this.#camera.toWorld(this.scale.width, this.scale.height);
    this.#items.begin();
    for (const belt of this.#conveyors) {
      const visible =
        (belt.x + 2) * TILE_SIZE > topLeft.x &&
        (belt.y + 2) * TILE_SIZE > topLeft.y &&
        (belt.x - 1) * TILE_SIZE < bottomRight.x &&
        (belt.y - 1) * TILE_SIZE < bottomRight.y;
      if (!visible || belt.items.length === 0) continue;
      const moved = source.itemMovement(belt.id);
      belt.items.forEach(({ item, pos, from }, i) => {
        const at = itemPoint(belt, pos - (moved[i] ?? 0) * behind, from);
        // They lie on the conveyor, a little above the ground.
        this.#items.next(`item-${item}`, at.x * TILE_SIZE, at.y * TILE_SIZE - 3);
      });
    }
    this.#items.end();
  }

  #syncGhosts(): void {
    const preview = this.#options.tools.preview;
    const key = JSON.stringify(preview?.placements ?? null);
    if (key === this.#ghostKey) return;
    this.#ghostKey = key;
    this.#ghosts.forEach((image) => image.destroy());
    const placements = preview?.placements ?? [];
    const planned = new Map(placements.map((entry) => [`${entry.x},${entry.y}`, entry]));
    const at = (x: number, y: number) =>
      planned.get(`${x},${y}`) ?? this.#options.source.buildingAt(x, y);
    this.#ghosts = placements.flatMap((placement) =>
      this.#createImages(placement, DEPTH.preview, at).map((image) => image.setAlpha(0.65)),
    );
  }

  /** Stands on its tiles and reaches above them. */
  #imageFor({ type, x, y }: Located, frame: string, depth: number): Phaser.GameObjects.Image {
    const bottom = y + BUILDINGS[type].size;
    return this.add
      .image(x * TILE_SIZE, bottom * TILE_SIZE, SPRITES, frame)
      .setOrigin(0, 1)
      .setDepth(type === 'conveyor' ? depth : depth + bottom / 1000);
  }

  /** The building itself first, then the marks where items go in and out. */
  #createImages(
    building: Located,
    depth: number,
    at: (x: number, y: number) => Located | undefined,
  ): Phaser.GameObjects.Image[] {
    const images = [this.#imageFor(building, stillFrame(building, at), depth)];
    const mark = (kind: string, { x, y }: Tile, forward: number) => {
      const step = ahead({ x: 0, y: 0 }, building.rotation);
      images.push(
        this.add
          .image(
            (x + 0.5 + step.x * PORT_OFFSET * forward) * TILE_SIZE,
            (y + 0.5 + step.y * PORT_OFFSET * forward) * TILE_SIZE,
            SPRITES,
            `port-${kind}-${building.rotation}`,
          )
          .setDepth(depth === DEPTH.machines ? DEPTH.ports : depth + 0.5),
      );
    };
    if (!isTransportType(building.type)) {
      // Barges are fuelled at home.
      const fuel =
        building.type === 'barge_pad' && this.#options.source.id === 'home' ? BARGE.fuelPort : -1;
      inputPorts(building).forEach((port, i) => mark(i === fuel ? 'fuel' : 'in', port, 1));
      const out = outputPort(building);
      if (out) mark('out', out, -1);
    }
    return images;
  }

  #drawOverlay(): void {
    const { tools } = this.#options;
    this.#overlay.clear();

    const { preview, target, hovered, mode, selected } = tools;
    if (selected && isPoleType(selected.type)) this.#drawReach(selected.type, selected);
    if (selected) this.#drawInfluence(selected);
    if (selected) this.#outline(selected, 3);
    if (preview) {
      this.#drawWarmth(preview.placements);
      for (const placement of preview.placements) {
        if (isPoleType(placement.type)) this.#drawReach(placement.type, placement);
        this.#drawInfluence(placement);
        if (!preview.ok) this.#cross(placement);
        this.#outline(placement, 2);
      }
    } else if (target) {
      if (mode === 'demolish') this.#cross(target);
      this.#outline(target, 2);
    } else if (hovered) {
      this.#outlineSquare(hovered.x, hovered.y, 1, 2);
    }
  }

  #outline({ type, x, y }: Located, width: number): void {
    this.#outlineSquare(x, y, BUILDINGS[type].size, width);
  }

  /** Draws just inside the tiles, `width` screen pixels wide at any zoom. */
  #outlineSquare(x: number, y: number, size: number, width: number): void {
    const line = width / this.#camera.zoom;
    this.#overlay
      .lineStyle(line, BONE)
      .strokeRect(
        x * TILE_SIZE + line / 2,
        y * TILE_SIZE + line / 2,
        size * TILE_SIZE - line,
        size * TILE_SIZE - line,
      );
  }

  /** Darkens and crosses out a building: not possible, or about to be demolished. */
  #cross({ type, x, y }: Located): void {
    const left = x * TILE_SIZE;
    const top = y * TILE_SIZE;
    const side = BUILDINGS[type].size * TILE_SIZE;
    this.#overlay
      .fillStyle(IRON, 0.6)
      .fillRect(left, top, side, side)
      .lineStyle(3 / this.#camera.zoom, BONE)
      .lineBetween(left + side * 0.2, top + side * 0.2, left + side * 0.8, top + side * 0.8)
      .lineBetween(left + side * 0.8, top + side * 0.2, left + side * 0.2, top + side * 0.8);
  }
}
