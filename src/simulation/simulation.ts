import { extractionRecipe, type Recipe } from '../data/recipes';
import type { Placement } from '../shared/building';
import type { EngineProgress, Inspection } from '../shared/hud';
import { generateWorld, type WorldMap } from '../world/generateWorld';
import { checkPlacements, footprint, type PlacementCheck } from '../world/placement';
import { advanceEngine, engineProgress } from './engine';
import { inspectBuilding } from './inspect';
import { LogisticsNetwork } from './logistics';
import { recipeOf, stepMachine } from './machines';
import {
  addItems,
  itemEntries,
  type BuildingState,
  type EngineState,
  type MachineState,
  type State,
} from './state';

export type Command =
  /** Places all of the list or, if any of it is not possible, nothing. */
  | { type: 'place_buildings'; placements: readonly Placement[] }
  | { type: 'remove_building'; id: number }
  | { type: 'set_enabled'; id: number; enabled: boolean };

export type CommandResult =
  PlacementCheck | { ok: false; reason: 'not_found' | 'not_removable' | 'not_a_machine' };

type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;

/** The state as everyone outside the simulation sees it. */
export type SimulationState = DeepReadonly<State>;
export type Building = DeepReadonly<BuildingState>;
export type Conveyor = Extract<Building, { type: 'conveyor' }>;

interface QueuedCommand {
  command: Command;
  onResult: ((result: CommandResult) => void) | undefined;
}

export class Simulation {
  readonly world: WorldMap;
  readonly #state: State;
  #queue: QueuedCommand[] = [];

  // Derived from the state and never saved.
  readonly #byId = new Map<number, BuildingState>();
  readonly #byTile = new Map<number, BuildingState>();
  readonly #engine: EngineState;
  #network: LogisticsNetwork | null = null;
  #revision = 0;

  /** Starts a new game from a seed, or continues from a state. */
  constructor(from: number | SimulationState) {
    const seed = typeof from === 'number' ? from : from.seed;
    this.world = generateWorld(seed);
    this.#state =
      typeof from === 'number' ? newState(seed, this.world) : (structuredClone(from) as State);
    for (const building of this.#state.buildings) this.#index(building);
    const engine = this.#state.buildings.find((building) => building.type === 'engine');
    if (engine?.type !== 'engine') throw new Error('The state has no Engine');
    this.#engine = engine;
  }

  get state(): SimulationState {
    return this.#state;
  }

  /** Rises whenever a building is placed, turned or removed. */
  get revision(): number {
    return this.#revision;
  }

  get engineProgress(): EngineProgress {
    return engineProgress(this.#engine);
  }

  buildingAt = (x: number, y: number): Building | undefined => this.#at(x, y);

  buildingById(id: number): Building | undefined {
    return this.#byId.get(id);
  }

  inspect(id: number): Inspection | null {
    const building = this.#byId.get(id);
    return building ? inspectBuilding(building, this.#links.node(id)) : null;
  }

  /** How far each item on a conveyor moved in the last tick, in order. For smooth drawing. */
  itemMovement(conveyorId: number): readonly number[] {
    return this.#links.node(conveyorId)?.moved ?? [];
  }

  /** What `place_buildings` would answer now, for previews. */
  checkPlacements(placements: readonly Placement[]): PlacementCheck {
    return checkPlacements(this.world, this.buildingAt, placements);
  }

  enqueue(command: Command, onResult?: (result: CommandResult) => void): void {
    this.#queue.push({ command, onResult });
  }

  /** Applies queued commands without advancing time. While paused, this is the only step that runs. */
  applyCommands(): void {
    const queue = this.#queue;
    this.#queue = [];
    for (const { command, onResult } of queue) {
      const result = this.#apply(command);
      onResult?.(result);
    }
  }

  /** The order of steps is part of the rules: docs/SIMULATION.md. */
  tick(): void {
    this.applyCommands();
    const { buildings, statistics } = this.#state;
    for (const building of buildings) {
      if (isMachine(building)) stepMachine(building, statistics);
    }
    this.#links.step(statistics);
    advanceEngine(this.#engine);
    this.#state.tick += 1;
  }

  get #links(): LogisticsNetwork {
    this.#network ??= new LogisticsNetwork(this.#state.buildings, (x, y) => this.#at(x, y));
    return this.#network;
  }

  #apply(command: Command): CommandResult {
    switch (command.type) {
      case 'place_buildings': {
        const check = this.checkPlacements(command.placements);
        if (check.ok) command.placements.forEach((placement) => this.#place(placement));
        return check;
      }
      case 'remove_building': {
        const building = this.#byId.get(command.id);
        if (!building) return { ok: false, reason: 'not_found' };
        if (building.type === 'engine') return { ok: false, reason: 'not_removable' };
        this.#remove(building);
        return { ok: true };
      }
      case 'set_enabled': {
        const building = this.#byId.get(command.id);
        if (!building) return { ok: false, reason: 'not_found' };
        if (!isMachine(building)) return { ok: false, reason: 'not_a_machine' };
        building.enabled = command.enabled;
        return { ok: true };
      }
    }
  }

  #place(placement: Placement): void {
    const existing = this.#at(placement.x, placement.y);
    if (existing) {
      // Only a conveyor on a conveyor gets this far with something in the way: it is turned.
      existing.rotation = placement.rotation;
    } else {
      const building = this.#create(placement);
      this.#state.buildings.push(building);
      this.#index(building);
    }
    this.#changed();
  }

  #create({ type, x, y, rotation }: Placement): BuildingState {
    const id = this.#state.nextId++;
    if (type === 'conveyor') return { id, type, x, y, rotation, items: [], nextInput: 0 };
    const deposit = type === 'extractor' ? this.world.depositAt(x, y) : null;
    return {
      id,
      type,
      x,
      y,
      rotation,
      enabled: true,
      recipeId: deposit && extractionRecipe(deposit),
      crafting: false,
      progress: 0,
      input: {},
      output: {},
    };
  }

  #remove(building: Exclude<BuildingState, EngineState>): void {
    const { voided } = this.#state.statistics;
    if (building.type === 'conveyor') {
      for (const { item } of building.items) addItems(voided, item, 1);
    } else {
      const recipe: Recipe | null = building.crafting ? recipeOf(building) : null;
      for (const counts of [building.input, building.output, recipe?.inputs ?? {}]) {
        for (const [item, count] of itemEntries(counts)) addItems(voided, item, count);
      }
    }
    this.#state.buildings.splice(this.#state.buildings.indexOf(building), 1);
    this.#byId.delete(building.id);
    for (const { x, y } of footprint(building)) this.#byTile.delete(this.#tileKey(x, y));
    this.#changed();
  }

  #changed(): void {
    this.#revision += 1;
    this.#network = null;
  }

  #at(x: number, y: number): BuildingState | undefined {
    if (this.world.terrainAt(x, y) === null) return undefined;
    return this.#byTile.get(this.#tileKey(x, y));
  }

  #index(building: BuildingState): void {
    this.#byId.set(building.id, building);
    for (const { x, y } of footprint(building)) this.#byTile.set(this.#tileKey(x, y), building);
  }

  #tileKey(x: number, y: number): number {
    return y * this.world.size + x;
  }
}

function isMachine(building: BuildingState): building is MachineState {
  return building.type === 'extractor' || building.type === 'furnace';
}

function newState(seed: number, world: WorldMap): State {
  const engine: EngineState = {
    id: 1,
    type: 'engine',
    ...world.engineSite,
    rotation: 0,
    stage: 0,
    delivered: {},
    totals: {},
  };
  return {
    tick: 0,
    seed,
    nextId: 2,
    buildings: [engine],
    statistics: { extracted: {}, crafted: {}, consumed: {}, delivered: {}, voided: {} },
  };
}
