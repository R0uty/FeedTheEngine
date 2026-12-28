import { createHash } from 'node:crypto';
import type { Placement, Rotation } from '../../src/shared/building';
import {
  Simulation,
  type Command,
  type CommandResult,
  type SimulationState,
} from '../../src/simulation/simulation';
import { planBeltLine } from '../../src/world/beltLine';

export const SEED = 1;
type Point = readonly [number, number];

/** Runs a command and returns its result. */
export function run(simulation: Simulation, command: Command): CommandResult {
  const results: CommandResult[] = [];
  simulation.enqueue(command, (result) => results.push(result));
  simulation.applyCommands();
  const [result] = results;
  if (!result) throw new Error('The command gave no result');
  return result;
}

/** Places buildings and fails the test if that is not possible. */
export function build(simulation: Simulation, ...placements: Placement[]): void {
  const result = run(simulation, { type: 'place_buildings', placements });
  if (!result.ok) throw new Error(`Cannot place: ${JSON.stringify(result)}`);
}

export const line = (from: Point, to: Point, flipBend = false): Placement[] =>
  planBeltLine({ x: from[0], y: from[1] }, { x: to[0], y: to[1] }, 0, flipBend);

export const machine = (
  type: 'extractor' | 'furnace',
  x: number,
  y: number,
  rotation: Rotation = 1,
): Placement => ({ type, x, y, rotation });

/** On seed 1: iron ore, smelted and fed to the Engine from the north, in columns 129 and 131. */
export function buildFoundry(simulation: Simulation): void {
  for (const x of [128, 130]) {
    build(simulation, machine('extractor', x, 109), machine('furnace', x, 113));
    build(simulation, ...line([x + 1, 111], [x + 1, 112]), ...line([x + 1, 115], [x + 1, 123]));
  }
}

export function ticks(simulation: Simulation, count: number): void {
  for (let i = 0; i < count; i++) simulation.tick();
}

export function at(simulation: Simulation, x: number, y: number) {
  const building = simulation.buildingAt(x, y);
  if (!building) throw new Error(`Nothing at ${x}, ${y}`);
  return building;
}

export function machineAt(simulation: Simulation, x: number, y: number) {
  const building = at(simulation, x, y);
  if (building.type === 'conveyor' || building.type === 'engine') throw new Error('Not a machine');
  return building;
}

export function beltItems(simulation: Simulation, x: number, y: number) {
  const building = at(simulation, x, y);
  if (building.type !== 'conveyor') throw new Error('Not a conveyor');
  return building.items;
}

/** A copy of the state that a test may change before restoring it. */
export function editState(simulation: Simulation, edit: (state: EditableState) => void) {
  const state = structuredClone(simulation.state) as EditableState;
  edit(state);
  return new Simulation(state);
}
type Editable<T> = T extends object ? { -readonly [K in keyof T]: Editable<T[K]> } : T;
export type EditableState = Editable<SimulationState>;

/** Equal for equal states, whatever the order of their keys. */
export function hash(simulation: Simulation): string {
  const text = JSON.stringify(simulation.state, (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );
  return createHash('sha256').update(text).digest('hex');
}

/** Fills conveyors with tightly packed items. */
export function fill(state: EditableState, tiles: Placement[], item: 'iron_ore' | 'iron_plate') {
  const wanted = new Set(tiles.map(({ x, y }) => `${x},${y}`));
  for (const building of state.buildings) {
    if (building.type !== 'conveyor' || !wanted.has(`${building.x},${building.y}`)) continue;
    building.items = [192, 128, 64, 0].map((pos) => ({ item, pos, from: 0 }));
  }
}

export function engineOf(simulation: Simulation) {
  const engine = simulation.state.buildings.find((building) => building.type === 'engine');
  if (engine?.type !== 'engine') throw new Error('No Engine');
  return engine;
}

/** What the player placed: everything but the Engine, without its contents. */
export const placed = (simulation: Simulation) =>
  simulation.state.buildings
    .filter((building) => building.type !== 'engine')
    .map(({ id, type, x, y, rotation }) => ({ id, type, x, y, rotation }));

export function tickUntil(simulation: Simulation, done: () => boolean, limit = 1000): void {
  for (let i = 0; !done(); i++) {
    if (i === limit) throw new Error(`Still not done after ${limit} ticks`);
    simulation.tick();
  }
}
