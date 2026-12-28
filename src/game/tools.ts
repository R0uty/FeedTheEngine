import { BUILDINGS } from '../data/buildings';
import type { BuildableType, PlacedBuilding, Placement, Rotation, Tile } from '../shared/building';
import type { ToolControls, ToolModel } from '../shared/tools';
import type { Building, Simulation } from '../simulation/simulation';
import { planBeltLine, tilesBetween } from '../world/beltLine';

/** The parts of the simulation that tools may use: queries and commands. */
export type ToolWorld = Pick<
  Simulation,
  'buildingAt' | 'buildingById' | 'checkPlacements' | 'enqueue'
>;

export interface Preview {
  placements: readonly Placement[];
  problem: ToolModel['problem'];
  ok: boolean;
}

type Tool = { mode: 'select' } | { mode: 'demolish' } | { mode: 'build'; building: BuildableType };

/**
 * Turns pointer and keyboard actions, given in tiles, into simulation commands.
 * Knows nothing of pixels, Phaser or React.
 */
export class Tools implements ToolControls {
  readonly #world: ToolWorld;
  readonly #publish: (model: ToolModel) => void;
  #tool: Tool = { mode: 'select' };
  #rotation: Rotation = 0;
  #hover: Tile | null = null;
  /** Where the current drag began, or `null` when no button is held. */
  #dragStart: Tile | null = null;
  #flipBend = false;
  #selectedId: number | null = null;
  #published: ToolModel = { mode: 'select', building: null, problem: null, selected: null };

  constructor(world: ToolWorld, publish: (model: ToolModel) => void) {
    this.#world = world;
    this.#publish = publish;
  }

  /** What a click or release would build now. */
  get preview(): Preview | null {
    if (this.#tool.mode !== 'build' || !this.#hover) return null;
    const placements = this.#plan(this.#tool.building, this.#hover);
    const check = this.#world.checkPlacements(placements);
    const crosses = placements.some((placement, i) => {
      if (i === 0 || placement.type !== 'conveyor') return false;
      const existing = this.#world.buildingAt(placement.x, placement.y);
      return existing?.type === 'conveyor' && existing.rotation !== placement.rotation;
    });
    const problem = !check.ok ? check.reason : crosses ? 'crosses_conveyor' : null;
    return { placements, problem, ok: problem === null };
  }

  get mode(): ToolModel['mode'] {
    return this.#tool.mode;
  }

  get hovered(): Tile | null {
    return this.#hover;
  }

  /** The building that a click would select or demolish. */
  get target(): PlacedBuilding | null {
    if (this.#tool.mode === 'build' || this.#blockedDemolish) return null;
    return this.#buildingUnderPointer();
  }

  get selected(): PlacedBuilding | null {
    if (this.#selectedId === null) return null;
    const building = this.#world.buildingById(this.#selectedId);
    return building ? placed(building) : null;
  }

  chooseBuilding(building: BuildableType): void {
    const putAway = this.#tool.mode === 'build' && this.#tool.building === building;
    this.#use(putAway ? { mode: 'select' } : { mode: 'build', building });
  }

  toggleDemolish(): void {
    this.#use({ mode: this.#tool.mode === 'demolish' ? 'select' : 'demolish' });
  }

  toggleSelectedMachine(): void {
    const building = this.#selectedId === null ? null : this.#world.buildingById(this.#selectedId);
    if (building?.type !== 'extractor' && building?.type !== 'furnace') return;
    this.#world.enqueue({ type: 'set_enabled', id: building.id, enabled: !building.enabled });
  }

  /** Turns the building to place, or flips the bend while a conveyor line is being drawn. */
  rotate(turns: 1 | -1): void {
    if (this.#dragStart) this.#flipBend = !this.#flipBend;
    else this.#rotation = ((this.#rotation + turns + 4) % 4) as Rotation;
    this.refresh();
  }

  /** Steps back once: stops a drag, or puts the tool away, or clears the selection. */
  cancel(): void {
    if (this.#dragStart) this.abortDrag();
    else if (this.#tool.mode !== 'select') this.#use({ mode: 'select' });
    else this.#selectedId = null;
    this.refresh();
  }

  /** Takes the type and rotation of the building under the pointer. */
  pick(): void {
    const building = this.#buildingUnderPointer();
    if (!building || building.type === 'engine' || this.#dragStart) return;
    this.#rotation = building.rotation;
    this.#use({ mode: 'build', building: building.type });
  }

  /** Reports the tile under the pointer, or `null` when it is not over the world. */
  hover(tile: Tile | null): void {
    const previous = this.#hover;
    if (previous?.x === tile?.x && previous?.y === tile?.y) return;
    this.#hover = tile;
    if (this.#tool.mode === 'demolish' && this.#dragStart && tile) {
      this.#demolishBetween(previous ?? tile, tile);
    }
    this.refresh();
  }

  press(): void {
    if (!this.#hover) return;
    this.#dragStart = this.#hover;
    this.#flipBend = false;
    if (this.#tool.mode === 'select') this.#selectedId = this.#buildingUnderPointer()?.id ?? null;
    if (this.#tool.mode === 'demolish') this.#demolishBetween(this.#hover, this.#hover);
    this.refresh();
  }

  release(): void {
    if (!this.#dragStart) return;
    const preview = this.preview;
    this.#dragStart = null;
    if (preview?.ok) {
      this.#world.enqueue({ type: 'place_buildings', placements: preview.placements });
    }
    this.refresh();
  }

  /** Forgets a drag without building, for example when the window loses focus. */
  abortDrag(): void {
    this.#dragStart = null;
    this.refresh();
  }

  /** Publishes the model if it changed. Also called every frame, as commands may change the world. */
  refresh(): void {
    const model: ToolModel = {
      mode: this.#tool.mode,
      building: this.#tool.mode === 'build' ? this.#tool.building : null,
      problem: this.preview?.problem ?? (this.#blockedDemolish ? 'not_removable' : null),
      selected: this.selected,
    };
    const last = this.#published;
    const same =
      model.mode === last.mode &&
      model.building === last.building &&
      model.problem === last.problem &&
      model.selected?.id === last.selected?.id &&
      model.selected?.rotation === last.selected?.rotation;
    if (same) return;
    this.#published = model;
    this.#publish(model);
  }

  get #blockedDemolish(): boolean {
    return this.#tool.mode === 'demolish' && this.#buildingUnderPointer()?.type === 'engine';
  }

  #use(tool: Tool): void {
    this.#tool = tool;
    this.#dragStart = null;
    this.refresh();
  }

  #buildingUnderPointer(): Building | null {
    if (!this.#hover) return null;
    return this.#world.buildingAt(this.#hover.x, this.#hover.y) ?? null;
  }

  #plan(type: BuildableType, pointer: Tile): Placement[] {
    if (type === 'conveyor') {
      const line = planBeltLine(
        this.#dragStart ?? pointer,
        pointer,
        this.#rotation,
        this.#flipBend,
      );
      // A line that ends on a conveyor feeds into it, so that conveyor keeps its direction.
      const joins = line.length > 1 && this.#buildingUnderPointer()?.type === 'conveyor';
      return joins ? line.slice(0, -1) : line;
    }
    const offset = Math.floor((BUILDINGS[type].size - 1) / 2);
    return [{ type, x: pointer.x - offset, y: pointer.y - offset, rotation: this.#rotation }];
  }

  #demolishBetween(from: Tile, to: Tile): void {
    const ids = tilesBetween(from, to).map(({ x, y }) => {
      const building = this.#world.buildingAt(x, y);
      return building?.type === 'engine' ? undefined : building?.id;
    });
    for (const id of new Set(ids)) {
      if (id !== undefined) this.#world.enqueue({ type: 'remove_building', id });
    }
  }
}

/** A copy without contents, as buildings change while the simulation runs. */
function placed({ id, type, x, y, rotation }: Building): PlacedBuilding {
  return { id, type, x, y, rotation };
}
