import Phaser from 'phaser';
import { BUILDINGS } from '../data/buildings';
import { ENGINE_STAGES } from '../data/engine';
import { isMachineType, type Located, type Tile } from '../shared/building';
import type { EngineProgress } from '../shared/hud';
import { TILE_SIZE } from '../shared/grid';
import type { Building, Conveyor, SimulationState } from '../simulation/simulation';
import type { WorldMap } from '../world/generateWorld';
import { WorldCamera } from './camera';
import { WorldInput } from './input';
import { poleArea, polesConnect } from '../world/power';
import { itemPoint } from './itemPath';
import { playStageComplete } from './sound';
import { startView } from './startView';
import {
  activeTexture,
  buildingTexture,
  COLORS,
  createTextures,
  itemTexture,
  marksTexture,
  portsTexture,
  TERRAIN_TEXTURE,
  terrainTileRows,
} from './textures';
import type { Tools } from './tools';

/** What the renderer may see of the simulation. */
export interface WorldSource {
  readonly world: WorldMap;
  readonly state: SimulationState;
  readonly revision: number;
  readonly engineProgress: EngineProgress;
  itemMovement(conveyorId: number): readonly number[];
  powerOf(id: number): number;
  readonly powerLines: readonly (readonly [Tile, Tile])[];
}

export interface WorldSceneOptions {
  element: HTMLElement;
  source: WorldSource;
  tools: Tools;
  togglePause: () => void;
  /** How far time has come towards the next tick, from 0 to 1. */
  tickFraction: () => number;
}

interface BuildingSprites {
  building: Building;
  rotation: number;
  images: Phaser.GameObjects.Image[];
  /** Shown while the building works. */
  active: Phaser.GameObjects.Image | null;
}

const DEPTH = { conveyors: 1, items: 2, machines: 3, preview: 4, overlay: 5 };
const hex = (color: string) => Phaser.Display.Color.HexStringToColor(color).color;
const BONE = hex(COLORS.bone);
const COPPER = hex(COLORS.copper);
const IRON = hex(COLORS.iron);

export class WorldScene extends Phaser.Scene {
  readonly #options: WorldSceneOptions;
  readonly #camera: WorldCamera;
  readonly #sprites = new Map<number, BuildingSprites>();
  #conveyors: Conveyor[] = [];
  /** Reused from frame to frame; those not needed are hidden. */
  readonly #itemImages: Phaser.GameObjects.Image[] = [];
  #engineStage: number | null = null;
  #marks: Phaser.GameObjects.Image | null = null;
  #wires!: Phaser.GameObjects.Graphics;
  #ghosts: Phaser.GameObjects.Image[] = [];
  #ghostKey = '';
  #drawnRevision = -1;
  #overlay!: Phaser.GameObjects.Graphics;
  #input!: WorldInput;

  constructor(options: WorldSceneOptions) {
    super('world');
    this.#options = options;
    this.#camera = new WorldCamera(
      options.source.world.size * TILE_SIZE,
      startView(options.source.world),
    );
  }

  create(): void {
    const { element, source, tools, togglePause } = this.#options;
    createTextures(this.textures);

    const map = this.make.tilemap({
      data: terrainTileRows(source.world),
      tileWidth: TILE_SIZE,
      tileHeight: TILE_SIZE,
    });
    const tileset = map.addTilesetImage(TERRAIN_TEXTURE);
    if (!tileset) throw new Error('Missing terrain tileset');
    // Drawn on the GPU as a single quad, so it needs no chunks or culling.
    map.createLayer(0, tileset, 0, 0, true);

    this.#wires = this.add.graphics().setDepth(DEPTH.machines);
    this.#overlay = this.add.graphics().setDepth(DEPTH.overlay);
    this.#input = new WorldInput(element, this.#camera, tools, togglePause, () =>
      this.#updateHover(),
    );
  }

  override update(_time: number, elapsedMs: number): void {
    this.#camera.resize(this.scale.width, this.scale.height);
    this.#input.update(elapsedMs);
    // The camera may have moved under a still pointer.
    this.#updateHover();
    this.#options.tools.refresh();

    // Phaser zooms around the middle of the view, so the middle is scroll plus half the size.
    this.cameras.main
      .setZoom(this.#camera.zoom)
      .setScroll(this.#camera.x - this.scale.width / 2, this.#camera.y - this.scale.height / 2);

    this.#syncBuildings();
    this.#showActivity();
    this.#drawItems();
    this.#syncGhosts();
    this.#drawOverlay();
  }

  #updateHover(): void {
    const { source, tools } = this.#options;
    const pointer = this.#input.pointer;
    if (!pointer) {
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
    this.#drawnRevision = source.revision;

    const gone = new Set(this.#sprites.keys());
    for (const building of source.state.buildings) {
      gone.delete(building.id);
      const drawn = this.#sprites.get(building.id);
      if (drawn?.rotation === building.rotation) continue;
      drawn?.images.forEach((image) => image.destroy());
      const depth = building.type === 'conveyor' ? DEPTH.conveyors : DEPTH.machines;
      const images = this.#createImages(building, depth);
      const active = this.textures.exists(activeTexture(building.type))
        ? this.#imageFor(building, activeTexture(building.type)).setDepth(depth)
        : null;
      if (active) images.push(active);
      this.#sprites.set(building.id, { building, rotation: building.rotation, images, active });
    }
    this.#drawWires();
    this.#conveyors = source.state.buildings.filter((building) => building.type === 'conveyor');
    for (const id of gone) {
      this.#sprites.get(id)?.images.forEach((image) => image.destroy());
      this.#sprites.delete(id);
    }
  }

  /** Lights working machines, and the Engine according to how well it is fed. */
  #showActivity(): void {
    const { stage, demand } = this.#options.source.engineProgress;
    for (const { building, active } of this.#sprites.values()) {
      if (!active) continue;
      if (building.type === 'engine') {
        const fed = demand.reduce((sum, { delivered, needed }) => sum + delivered / needed, 0);
        // Brighter with every stage, and a little with every delivery.
        const reached = (stage + fed / Math.max(1, demand.length)) / ENGINE_STAGES.length;
        const breath = stage === 0 ? 0 : 0.1 * Math.sin(this.#options.source.state.tick / 12);
        active.setAlpha(Math.min(1, 0.9 * Math.sqrt(reached) + breath));
      } else if (building.type === 'generator') {
        active.setVisible(building.energy > 0);
      } else if ('crafting' in building) {
        const powered =
          BUILDINGS[building.type].machine?.powerKW === 0 ||
          this.#options.source.powerOf(building.id) > 0;
        active.setVisible(building.enabled && building.crafting && powered);
      }
    }
    if (stage === this.#engineStage) return;
    if (this.#engineStage !== null) playStageComplete(stage);
    this.#engineStage = stage;
    const { x, y } = this.#options.source.world.engineSite;
    this.#marks?.destroy();
    this.#marks = this.#imageFor(
      { type: 'engine', x, y, rotation: 0 },
      marksTexture(stage),
    ).setDepth(DEPTH.machines);
  }

  #drawWires(): void {
    this.#wires.clear().lineStyle(4, COPPER);
    for (const [a, b] of this.#options.source.powerLines) this.#wire(this.#wires, a, b);
  }

  #wire(graphics: Phaser.GameObjects.Graphics, a: Tile, b: Tile): void {
    const middle = (at: number) => (at + 0.5) * TILE_SIZE;
    graphics.lineBetween(middle(a.x), middle(a.y), middle(b.x), middle(b.y));
  }

  /** What a pole serves, and which poles it would connect to. */
  #drawReach(pole: Tile): void {
    const [first, last] = [poleArea(pole)[0], poleArea(pole).at(-1)];
    if (!first || !last) return;
    const side = (last.x - first.x + 1) * TILE_SIZE;
    this.#overlay
      .fillStyle(COPPER, 0.2)
      .fillRect(first.x * TILE_SIZE, first.y * TILE_SIZE, side, side)
      .lineStyle(4, COPPER);
    for (const other of this.#options.source.state.buildings)
      if (other.type === 'power_pole' && polesConnect(pole, other))
        this.#wire(this.#overlay, pole, other);
  }

  /** A crossed-out bolt on machines that need power and get none. */
  #drawUnpowered(): void {
    const { source } = this.#options;
    for (const { building } of this.#sprites.values()) {
      if (!isMachineType(building.type) || !BUILDINGS[building.type].machine?.powerKW) continue;
      if (source.powerOf(building.id) > 0) continue;
      const [x, y] = [(building.x + 0.55) * TILE_SIZE, (building.y + 0.6) * TILE_SIZE];
      this.#overlay
        .fillStyle(IRON, 1)
        .fillCircle(x, y, 24)
        .fillStyle(BONE, 1)
        .fillTriangle(x + 4, y - 17, x - 11, y + 3, x + 3, y + 3)
        .fillTriangle(x - 4, y + 17, x + 11, y - 3, x - 3, y - 3)
        .lineStyle(5, BONE)
        .lineBetween(x - 16, y - 16, x + 16, y + 16);
    }
  }

  #drawItems(): void {
    const { source, tickFraction } = this.#options;
    const behind = 1 - tickFraction();
    const topLeft = this.#camera.toWorld(0, 0);
    const bottomRight = this.#camera.toWorld(this.scale.width, this.scale.height);
    let used = 0;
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
        const image = (this.#itemImages[used] ??= this.add
          .image(0, 0, itemTexture(item))
          .setDepth(DEPTH.items));
        used += 1;
        image
          .setTexture(itemTexture(item))
          .setPosition(at.x * TILE_SIZE, at.y * TILE_SIZE)
          .setVisible(true);
      });
    }
    for (let i = used; i < this.#itemImages.length; i++) {
      const image = this.#itemImages[i];
      if (!image?.visible) break;
      image.setVisible(false);
    }
  }

  #syncGhosts(): void {
    const preview = this.#options.tools.preview;
    const key = JSON.stringify(preview?.placements ?? null);
    if (key === this.#ghostKey) return;
    this.#ghostKey = key;
    this.#ghosts.forEach((image) => image.destroy());
    this.#ghosts = (preview?.placements ?? []).flatMap((placement) =>
      this.#createImages(placement, DEPTH.preview).map((image) => image.setAlpha(0.6)),
    );
  }

  #imageFor({ type, x, y }: Located, texture: string): Phaser.GameObjects.Image {
    const half = BUILDINGS[type].size / 2;
    return this.add.image((x + half) * TILE_SIZE, (y + half) * TILE_SIZE, texture);
  }

  #createImages(building: Located, depth: number): Phaser.GameObjects.Image[] {
    const { type, rotation } = building;
    const image = (texture: string) => this.#imageFor(building, texture).setDepth(depth);
    // Conveyors turn as a whole. Machines keep one sprite and only their ports turn.
    if (type === 'conveyor' || type === 'splitter')
      return [image(buildingTexture(type)).setAngle(rotation * 90)];
    return [image(buildingTexture(type)), image(portsTexture(type)).setAngle(rotation * 90)];
  }

  #drawOverlay(): void {
    const { tools } = this.#options;
    this.#overlay.clear();

    this.#drawUnpowered();
    const { preview, target, hovered, mode, selected } = tools;
    if (selected?.type === 'power_pole') this.#drawReach(selected);
    if (selected) this.#outline(selected, 3);
    if (preview) {
      for (const placement of preview.placements) {
        if (placement.type === 'power_pole') this.#drawReach(placement);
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
