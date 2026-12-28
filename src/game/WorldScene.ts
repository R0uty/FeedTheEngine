import Phaser from 'phaser';
import { BUILDINGS } from '../data/buildings';
import type { Located } from '../shared/building';
import type { EngineProgress } from '../shared/hud';
import { TILE_SIZE } from '../shared/grid';
import type { Building, Conveyor, SimulationState } from '../simulation/simulation';
import type { WorldMap } from '../world/generateWorld';
import { WorldCamera } from './camera';
import { WorldInput } from './input';
import { itemPoint } from './itemPath';
import { playStageComplete } from './sound';
import { startView } from './startView';
import {
  activeTexture,
  buildingTexture,
  COLORS,
  createTextures,
  itemTexture,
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
const IRON = hex(COLORS.iron);

export class WorldScene extends Phaser.Scene {
  readonly #options: WorldSceneOptions;
  readonly #camera: WorldCamera;
  readonly #sprites = new Map<number, BuildingSprites>();
  #conveyors: Conveyor[] = [];
  /** Reused from frame to frame; those not needed are hidden. */
  readonly #itemImages: Phaser.GameObjects.Image[] = [];
  #engineStage: number | null = null;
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
        const ember = stage === 0 ? 0 : 0.7;
        const breath = stage === 0 ? 0 : 0.15 * Math.sin(this.#options.source.state.tick / 12);
        active.setAlpha(Math.min(1, ember + breath + (0.3 * fed) / Math.max(1, demand.length)));
      } else if (building.type !== 'conveyor') {
        active.setVisible(building.enabled && building.crafting);
      }
    }
    if (this.#engineStage !== null && stage > this.#engineStage) playStageComplete();
    this.#engineStage = stage;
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
    if (type === 'conveyor') return [image(buildingTexture(type)).setAngle(rotation * 90)];
    return [image(buildingTexture(type)), image(portsTexture(type)).setAngle(rotation * 90)];
  }

  #drawOverlay(): void {
    const { tools } = this.#options;
    this.#overlay.clear();

    if (tools.selected) this.#outline(tools.selected, 3);
    const { preview, target, hovered, mode } = tools;
    if (preview) {
      for (const placement of preview.placements) {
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
