import { createHash } from 'node:crypto';
import { BUILDINGS, STARTING_STOCK } from '../../src/data/buildings';
import { ENGINE_STAGES } from '../../src/data/engine';
import { RECIPES } from '../../src/data/recipes';
import type { MachineType, Placement, Rotation, Tile } from '../../src/shared/building';
import { ITEM_IDS, type ItemCounts, type ItemId } from '../../src/shared/items';
import type { Ground, StarSystem, SystemPlanet } from '../../src/shared/planet';
import { arrive } from '../../src/simulation/departure';
import { recordsInWork } from '../../src/simulation/research';
import {
  Simulation,
  type Command,
  type CommandResult,
  type SimulationState,
} from '../../src/simulation/simulation';
import type { State } from '../../src/simulation/state';
import { makePlanet } from '../../src/world/belt';
import { planBeltLine } from '../../src/world/beltLine';
import { generateWorld } from '../../src/world/generateWorld';
import { gridOf } from '../../src/world/grid';
import { choosePlace } from '../../src/world/landing';

export const SEED = 1;
type Point = readonly [number, number];

export const PLENTY: ItemCounts = Object.fromEntries(ITEM_IDS.map((item) => [item, 1_000_000]));

/** For tests that build far from the start and are not about what can be seen. */
export const ALL_SEEN = Array.from({ length: 256 }, () => 'f'.repeat(64));

/** A new game on the square map, with all of it in sight. */
export const openGame = (seed: number): Simulation =>
  editState(new Simulation(seed), (state) => {
    state.planets.home.seen = ALL_SEEN;
  });

/**
 * A game whose Core can pay for anything, for tests that are not about costs. All stages are complete
 * unless said otherwise, so that every building is open.
 */
export function sandbox(stage = ENGINE_STAGES.length, stock = PLENTY): Simulation {
  return editState(openGame(SEED), (state) => {
    if (stage > 0) state.technologies = ['storage'];
    for (const building of state.planets.home.buildings) {
      if (building.type === 'core') building.stock = { ...stock };
      if (building.type === 'engine') building.stage = stage;
    }
  });
}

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

/** On a flat map. */
export const line = (from: Point, to: Point, flipBend = false): Placement[] =>
  planBeltLine({ x: from[0], y: from[1] }, { x: to[0], y: to[1] }, 0, flipBend, gridOf('square'));

export const machine = (
  type: MachineType,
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

/** Where to land on a planet. */
export type LandingOn = (planet: Readonly<SystemPlanet>) => Tile;
/** What the button of the landing screen chooses. */
export const goodPlace: LandingOn = ({ seed, kind }) => choosePlace(makePlanet(seed, kind));

export function ticks(simulation: Simulation, count: number, landing = goodPlace): void {
  for (let i = 0; i < count; i++) {
    // Whoever does not say which planet is next goes to the first one that is left.
    if (simulation.isLeaving) leaveFor(simulation, firstLeft(simulation), landing);
    else simulation.tick();
  }
}

const firstLeft = ({ state: { journey } }: Simulation) =>
  journey?.system.planets.findIndex(({ isGone }, i) => !isGone && i !== journey.planet) ?? -1;

/** Once the countdown is over. */
export function leaveFor(simulation: Simulation, planet: number, landing = goodPlace): void {
  const next = simulation.state.journey?.system.planets[planet];
  if (!next) throw new Error('No such planet');
  const result = run(simulation, { type: 'choose_planet', planet, at: landing(next) });
  if (!result.ok) throw new Error(`Cannot go there: ${JSON.stringify(result)}`);
}

/** What a journey was made from before there were belts. */
export function roundIn(system: StarSystem, planet: number): Ground {
  const { seed } = system.planets[planet] ?? {};
  if (seed === undefined) throw new Error('No such planet');
  return { seed, map: 'round', rules: 'journey', from: { system, planet } };
}

/** The second planet of a journey as it was before there were belts. Such games are still played on. */
export function arriveOnRound({ state }: Simulation, planet: number): State {
  const { seed, kind } = state.journey?.system.planets[planet] ?? {};
  if (seed === undefined) throw new Error('No such planet');
  return arrive(state, planet, 'round', generateWorld(seed, 'home', 'round', kind));
}

export function at(simulation: Simulation, x: number, y: number) {
  const building = simulation.buildingAt(x, y);
  if (!building) throw new Error(`Nothing at ${x}, ${y}`);
  return building;
}

export function machineAt(simulation: Simulation, x: number, y: number) {
  const building = at(simulation, x, y);
  if (!('recipeId' in building)) throw new Error('Not a machine');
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

/** The same text for equal values, whatever the order of their keys. */
export const sorted = (from: unknown): string =>
  JSON.stringify(from, (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );

/** Equal for equal states. */
export const hash = (simulation: Simulation): string =>
  createHash('sha256').update(sorted(simulation.state)).digest('hex');

/** Fills conveyors with tightly packed items. */
export function fill(state: EditableState, tiles: Placement[], item: ItemId) {
  const wanted = new Set(tiles.map(({ x, y }) => `${x},${y}`));
  for (const building of state.planets.home.buildings) {
    if (building.type !== 'conveyor' || !wanted.has(`${building.x},${building.y}`)) continue;
    building.items = [192, 128, 64, 0].map((pos) => ({ item, pos, from: 0 }));
  }
}

export function engineOf(simulation: Simulation) {
  const engine = simulation.state.planets.home.buildings.find(
    (building) => building.type === 'engine',
  );
  if (engine?.type !== 'engine') throw new Error('No Engine');
  return engine;
}

/** What the player placed: everything but the Engine and the Core, without its contents. */
export const placed = (simulation: Simulation) =>
  simulation.state.planets.home.buildings
    .filter(({ type }) => type !== 'engine' && type !== 'core')
    .map(({ id, type, x, y, rotation }) => ({ id, type, x, y, rotation }));

export function tickUntil(simulation: Simulation, done: () => boolean, limit = 1000): void {
  for (let i = 0; !done(); i++) {
    if (i === limit) throw new Error(`Still not done after ${limit} ticks`);
    simulation.tick();
  }
}

export function coreOf(simulation: Simulation) {
  const core = simulation.state.planets.home.buildings.find((building) => building.type === 'core');
  if (!core) throw new Error('No Core');
  return core;
}

/** An Engine past its last stage takes any number of what it ever asked for. */
export const FED_UP = ENGINE_STAGES.length;

/** Every item that ever existed is somewhere, or was left on a planet that is no more. Works that out without help from the simulation. */
export function expectAccountsToBalance(
  simulation: Simulation,
  start: ItemCounts = STARTING_STOCK,
): void {
  const { statistics } = simulation.state;
  const { home, frozen } = simulation.state.planets;
  const padSite = simulation.planet('frozen')?.world.padSite;
  const present: ItemCounts = {};
  const add = (item: ItemId, n = 1) => (present[item] = (present[item] ?? 0) + n);
  const addAll = (counts: ItemCounts) => {
    for (const item of ITEM_IDS) add(item, counts[item] ?? 0);
  };
  for (const building of [...home.buildings, ...(frozen?.buildings ?? [])]) {
    // The pad of the landing was free.
    const free =
      frozen?.buildings.includes(building) && building.x === padSite?.x && building.y === padSite.y;
    if (!free) addAll(BUILDINGS[building.type].cost);
    if (building.type === 'conveyor') building.items.forEach(({ item }) => add(item));
    else if (building.type === 'storage') building.items.forEach((item) => add(item));
    else if (building.type === 'splitter' && building.item) add(building.item);
    else if (building.type === 'junction') building.lanes.forEach((lane) => lane && add(lane.item));
    else if (building.type === 'barge_pad') {
      addAll(building.fuel);
      for (const item of [
        ...building.outgoing,
        ...building.incoming,
        ...(building.barge?.cargo ?? []),
      ])
        add(item);
    } else if (building.type === 'gate') {
      addAll(building.built);
      addAll(building.cargo);
      addAll(building.kit);
    } else if (building.type === 'research_lab') {
      addAll(building.input);
      for (const item of recordsInWork(building)) add(item);
    } else if ('fuel' in building) addAll(building.fuel);
    else if (building.type === 'core') addAll(building.stock);
    else if ('recipeId' in building) {
      addAll(building.input);
      addAll(building.output);
      addAll(building.feed?.items ?? {});
      if (building.crafting) addAll(RECIPES[building.recipeId ?? '']?.inputs ?? {});
    }
  }
  const { extracted, crafted, consumed, delivered, lost } = statistics;
  for (const item of ITEM_IDS) {
    const made = (start[item] ?? 0) + (extracted[item] ?? 0) + (crafted[item] ?? 0);
    const gone = (consumed[item] ?? 0) + (delivered[item] ?? 0) + (lost[item] ?? 0);
    if (made !== gone + (present[item] ?? 0))
      throw new Error(`${item}: made ${made}, used ${gone}, present ${present[item]}`);
  }
}
