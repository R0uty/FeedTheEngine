import { BUILDINGS } from '../data/buildings';
import { isBuildingOffered } from '../data/progression';
import {
  isBuildableType,
  isMachineType,
  isTransportType,
  isWorkerType,
  type BuildableType,
  type PlacedBuilding,
  type Placement,
  type Rotation,
  type Tile,
} from '../shared/building';
import { itemEntries } from '../shared/items';
import type { FieldLevel } from '../shared/hud';
import type { ToolControls, ToolModel } from '../shared/tools';
import type { Building, Simulation } from '../simulation/simulation';
import { planBeltLine, tilesBetween } from '../world/beltLine';

/** The parts of the simulation that tools may use: queries and commands. */
export type ToolWorld = Pick<
  Simulation,
  | 'world'
  | 'progress'
  | 'departure'
  | 'fields'
  | 'ground'
  | 'isSeen'
  | 'buildingAt'
  | 'buildingById'
  | 'checkPlacements'
  | 'placementCost'
  | 'enqueue'
>;

export interface Preview {
  placements: readonly Placement[];
  problem: ToolModel['problem'];
  locked: ToolModel['locked'];
  ok: boolean;
}

type Tool = { mode: 'select' } | { mode: 'demolish' } | { mode: 'build'; building: BuildableType };

/**
 * Turns pointer and keyboard actions, given in tiles, into simulation commands.
 * Knows nothing of pixels, WebGL or React.
 */
export class Tools implements ToolControls {
  readonly #world: ToolWorld;
  readonly #publish: (model: ToolModel) => void;
  readonly #refused: () => void;
  readonly #beforeOverload: (() => Promise<boolean>) | undefined;
  #isOverloading = false;
  /** The selection for which the player was told that there is no save to return to. */
  #unsavedId: number | null = null;
  #tool: Tool = { mode: 'select' };
  #rotation: Rotation = 0;
  #hover: Tile | null = null;
  /** Where the current drag began, or `null` when no button is held. */
  #dragStart: Tile | null = null;
  #flipBend = false;
  #isAfar = false;
  #isLost = false;
  #selectedId: number | null = null;
  #published: ToolModel = {
    mode: 'select',
    building: null,
    problem: null,
    locked: null,
    selected: null,
    cost: [],
    deposit: null,
    corrupted: null,
    isUnsaved: false,
    isResting: false,
    isLost: false,
  };

  /**
   * `refused` is called when a click can neither build, demolish nor overload what it should.
   * `beforeOverload` has to be over before the command is sent, and tells whether all went well.
   */
  constructor(
    world: ToolWorld,
    publish: (model: ToolModel) => void,
    refused: () => void = () => undefined,
    beforeOverload?: () => Promise<boolean>,
  ) {
    this.#beforeOverload = beforeOverload;
    this.#world = world;
    this.#publish = publish;
    this.#refused = refused;
  }

  /** What a click or release would build now. */
  get preview(): Preview | null {
    if (this.#tool.mode !== 'build' || !this.#hover) return null;
    const placements = this.#plan(this.#tool.building, this.#hover);
    const check = this.#world.checkPlacements(placements);
    const start = this.#dragStart ?? this.#hover;
    const crosses = placements.some(({ type, x, y, rotation }) => {
      if (type !== 'conveyor' || (x === start.x && y === start.y)) return false;
      const existing = this.#world.buildingAt(x, y);
      if (!existing || !isTransportType(existing.type)) return false;
      return existing.type !== 'conveyor' || existing.rotation !== rotation;
    });
    const problem = !check.ok ? check.reason : crosses ? 'crosses_conveyor' : null;
    const locked = check.ok || problem !== 'locked' ? null : placements[check.index]?.type;
    return { placements, problem, locked: locked ?? null, ok: problem === null };
  }

  get mode(): ToolModel['mode'] {
    return this.#tool.mode;
  }

  get hovered(): Tile | null {
    return this.#hover;
  }

  /**
   * What is left of the ore under the pointer, as far as the player may know. Not in the model, which
   * is published at once: this changes with every piece that a machine extracts.
   */
  get pointedField(): FieldLevel | null {
    if (!this.#hover || !this.#isInSight) return null;
    return this.#world.fields?.level(this.#hover.x, this.#hover.y) ?? null;
  }

  /** The building that a click would select or demolish. */
  get target(): PlacedBuilding | null {
    if (this.#tool.mode === 'build' || this.#demolishProblem) return null;
    return this.#buildingUnderPointer();
  }

  get selected(): PlacedBuilding | null {
    if (this.#selectedId === null) return null;
    const building = this.#world.buildingById(this.#selectedId);
    return building ? placed(building) : null;
  }

  chooseBuilding(building: BuildableType): void {
    // Its key is there under all rules.
    if (!isBuildingOffered(building, this.#world.progress)) return;
    const putAway = this.#tool.mode === 'build' && this.#tool.building === building;
    this.#use(putAway ? { mode: 'select' } : { mode: 'build', building });
  }

  toggleDemolish(): void {
    this.#use({ mode: this.#tool.mode === 'demolish' ? 'select' : 'demolish' });
  }

  toggleSelectedMachine(): void {
    const building = this.#selectedId === null ? null : this.#world.buildingById(this.#selectedId);
    if (!building || !('enabled' in building)) return;
    this.#world.enqueue({ type: 'set_enabled', id: building.id, enabled: !building.enabled });
  }

  setSelectedRecipe(recipeId: string): void {
    const { selected } = this;
    if (selected && isMachineType(selected.type))
      this.#world.enqueue({ type: 'set_recipe', id: selected.id, recipeId });
  }

  land(): void {
    const { selected } = this;
    if (selected?.type === 'barge_pad') this.#world.enqueue({ type: 'land', id: selected.id });
  }

  overload(): void {
    const send = () => {
      this.#unsavedId = null;
      this.#world.enqueue({ type: 'overload' }, ({ ok }) => {
        if (!ok) this.#refused();
      });
    };
    if (this.#isOverloading) return;
    // What will be refused needs no preparation.
    if (!this.#beforeOverload || this.#world.departure.problem) return send();
    this.#isOverloading = true;
    const isTold = this.#unsavedId !== null;
    const goOn = (isSaved: boolean) => {
      this.#isOverloading = false;
      if (isSaved || isTold) return send();
      this.#unsavedId = this.#selectedId;
      this.refresh();
    };
    void this.#beforeOverload().then(goOn, () => goOn(false));
  }

  /** Another planet came into view. The tool stays in hand, but what it was doing is over. */
  leave(): void {
    this.#selectedId = null;
    this.#hover = null;
    this.abortDrag();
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
    if (!building || !isBuildableType(building.type) || this.#dragStart) return;
    this.#rotation = building.rotation;
    this.#use({ mode: 'build', building: building.type });
  }

  /** Seen from afar, tools rest. What a drag began to do before is still done. */
  setAfar(isAfar: boolean): void {
    if (isAfar === this.#isAfar) return;
    this.#isAfar = isAfar;
    this.refresh();
  }

  /** Whether nothing that is in view was ever uncovered. The player is told the way back. */
  setLost(isLost: boolean): void {
    if (isLost === this.#isLost) return;
    this.#isLost = isLost;
    this.refresh();
  }

  get #isResting(): boolean {
    return this.#isAfar && (this.#dragStart === null || this.#tool.mode === 'select');
  }

  /** Reports the tile under the pointer, or `null` when it is not over the world. */
  hover(pointed: Tile | null): void {
    const tile = this.#isResting ? null : pointed;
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
    if (this.#demolishProblem) this.#refused();
    if (this.#tool.mode === 'demolish') this.#demolishBetween(this.#hover, this.#hover);
    this.refresh();
  }

  release(): void {
    if (!this.#dragStart) return;
    const preview = this.preview;
    this.#dragStart = null;
    if (preview?.ok) {
      this.#world.enqueue({ type: 'place_buildings', placements: preview.placements });
    } else if (preview) this.#refused();
    this.refresh();
  }

  /** Forgets a drag without building, for example when the window loses focus. */
  abortDrag(): void {
    this.#dragStart = null;
    this.refresh();
  }

  /** Publishes the model if it changed. Also called every frame, as commands may change the world. */
  refresh(): void {
    // Whoever turns away is asked from the start.
    if (this.#unsavedId !== this.#selectedId) this.#unsavedId = null;
    // Also at the end of a drag.
    if (this.#isResting) this.#hover = null;
    const { preview } = this;
    const hover = this.#hover;
    const model: ToolModel = {
      mode: this.#tool.mode,
      building: this.#tool.mode === 'build' ? this.#tool.building : null,
      problem: preview?.problem ?? this.#demolishProblem,
      locked: preview?.locked ?? null,
      selected: this.selected,
      cost: itemEntries(this.#world.placementCost(preview?.placements ?? []))
        .filter(([, count]) => count > 0)
        .map(([item, count]) => ({ item, count })),
      deposit: this.#isInSight ? this.#world.world.depositAt(hover?.x ?? -1, hover?.y ?? -1) : null,
      corrupted: this.#corruptedUnder(preview),
      isUnsaved: this.#unsavedId !== null,
      isResting: this.#isResting,
      isLost: this.#isLost,
    };
    const last = this.#published;
    const same =
      model.mode === last.mode &&
      model.building === last.building &&
      model.problem === last.problem &&
      model.locked === last.locked &&
      model.selected?.id === last.selected?.id &&
      model.selected?.rotation === last.selected?.rotation &&
      model.deposit === last.deposit &&
      model.corrupted === last.corrupted &&
      model.isUnsaved === last.isUnsaved &&
      model.isResting === last.isResting &&
      model.isLost === last.isLost &&
      JSON.stringify(model.cost) === JSON.stringify(last.cost);
    if (same) return;
    this.#published = model;
    this.#publish(model);
  }

  /** How much of the ground is corrupted below what a click would build, if that makes it faster. */
  #corruptedUnder(preview: Preview | null): ToolModel['corrupted'] {
    const [placement] = preview?.ok ? preview.placements : [];
    return placement && isWorkerType(placement.type) ? this.#world.ground.under(placement) : null;
  }

  /** Why the building under the pointer cannot be demolished. */
  get #demolishProblem(): 'not_removable' | 'way_out' | null {
    const building = this.#tool.mode === 'demolish' ? this.#buildingUnderPointer() : null;
    return building && this.#keeps(building);
  }

  /** Why a building has to stay, or `null` if it can go. */
  #keeps({ type }: Building): 'not_removable' | 'way_out' | null {
    if (!isBuildableType(type)) return 'not_removable';
    return type === 'gate' && this.#world.departure.countdown !== null ? 'way_out' : null;
  }

  /** Whether the pointer is over ground that the player may know about. */
  get #isInSight(): boolean {
    return this.#hover !== null && this.#world.isSeen(this.#hover.x, this.#hover.y);
  }

  #use(tool: Tool): void {
    this.#tool = tool;
    this.#dragStart = null;
    this.refresh();
  }

  #buildingUnderPointer(): Building | null {
    if (!this.#hover || !this.#isInSight) return null;
    return this.#world.buildingAt(this.#hover.x, this.#hover.y) ?? null;
  }

  #plan(type: BuildableType, pointer: Tile): Placement[] {
    const { grid } = this.#world.world;
    if (type === 'conveyor') {
      const line = planBeltLine(
        this.#dragStart ?? pointer,
        pointer,
        this.#rotation,
        this.#flipBend,
        grid,
      );
      return line.length > 1 ? line.flatMap((tile, i) => this.#fitIn(line, tile, i)) : line;
    }
    const offset = Math.floor((BUILDINGS[type].size - 1) / 2);
    const x = grid.column(pointer.x - offset);
    return [{ type, x, y: pointer.y - offset, rotation: this.#rotation }];
  }

  /** What a tile of a conveyor line becomes where something already carries items. */
  #fitIn(line: readonly Placement[], tile: Placement, i: number): Placement[] {
    const existing = this.#world.buildingAt(tile.x, tile.y);
    if (!existing || !isTransportType(existing.type)) return [tile];
    // A line that ends on something feeds into it, so that keeps its direction.
    if (i === line.length - 1) return [];
    // A line that starts on a conveyor turns it, but a splitter or junction stays.
    if (i === 0) return existing.type === 'conveyor' ? [tile] : [];
    if (line[i - 1]?.rotation !== tile.rotation) return [tile];
    if (existing.type === 'junction') return [];
    const across = existing.type === 'conveyor' && (existing.rotation - tile.rotation) % 2 !== 0;
    return across ? [{ ...tile, type: 'junction' }] : [tile];
  }

  #demolishBetween(from: Tile, to: Tile): void {
    const ids = tilesBetween(from, to, this.#world.world.grid).map(({ x, y }) => {
      const building = this.#world.buildingAt(x, y);
      return building && !this.#keeps(building) ? building.id : undefined;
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
