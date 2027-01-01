import { BUILDINGS } from '../data/buildings';
import { COUNTDOWN_TICKS, PLACES, STARTER_KIT, type Place } from '../data/journey';
import type { Tile } from '../shared/building';
import type { ChoiceProblem, DepartureProblem, LandingProblem } from '../shared/hud';
import { addItems, itemEntries, type ItemCounts } from '../shared/items';
import type { MapKind, SystemPlanet } from '../shared/planet';
import { makePlanet } from '../world/belt';
import { generateWorld, type WorldMap } from '../world/generateWorld';
import { judge } from '../world/landing';
import { firstSight } from '../world/sight';
import { contentsOf } from './contents';
import { oldCorruption } from './corruption';
import { isGateBuilt } from './gate';
import type { SimulationState } from './simulation';
import type { BuildingState, GateState, PlanetState, State } from './state';

export type { ChoiceProblem, DepartureProblem, LandingProblem } from '../shared/hud';

/** A planet with nothing but its Engine and its Core, which get the ID given and the one after it. */
export function newPlanet(
  world: WorldMap,
  { from, until }: Pick<Place, 'from' | 'until'>,
  id: number,
  stock: ItemCounts,
): PlanetState {
  const { engineSite, coreSite, scars } = world;
  const buildings: BuildingState[] = [
    {
      id,
      type: 'engine',
      ...engineSite,
      rotation: 0,
      stage: from,
      from,
      until,
      delivered: {},
      totals: {},
    },
    { id: id + 1, type: 'core', ...coreSite, rotation: 0, stock },
  ];
  return {
    buildings,
    corruption: oldCorruption(scars),
    seen: firstSight(buildings, world),
    taken: [],
  };
}

const builtGate = ({ buildings }: PlanetState): GateState | undefined =>
  buildings.find((entry): entry is GateState => entry.type === 'gate' && isGateBuilt(entry));

const nextPlace = ({ journey }: State): Place | undefined =>
  journey ? PLACES[journey.place + 1] : undefined;

/** Why the Engine cannot be overloaded now. `stock` is what the Core holds. */
export function departureProblem(
  state: State,
  stock: Readonly<ItemCounts>,
): DepartureProblem | null {
  if (typeof state.journey?.countdown === 'number') return 'already_leaving';
  if (!nextPlace(state)) return 'last_place';
  if (!builtGate(state.planets.home)) return 'no_gate';
  const lacks = itemEntries(STARTER_KIT).some(([item, count]) => (stock[item] ?? 0) < count);
  return lacks ? 'cannot_afford' : null;
}

/** After `departureProblem` found none. Puts the kit in the Gate, where nothing else can take it. */
export function overload({ journey, planets }: State, stock: ItemCounts): void {
  const gate = builtGate(planets.home);
  if (!journey || !gate) return;
  for (const [item, count] of itemEntries(STARTER_KIT)) {
    addItems(stock, item, -count);
    addItems(gate.kit, item, count);
  }
  journey.countdown = COUNTDOWN_TICKS;
}

/** All that is lost with a planet: what the buildings cost and hold. Only the kit and the cargo are not. */
function addLost(lost: ItemCounts, { buildings }: PlanetState): void {
  for (const building of buildings) {
    const stays = building.type === 'gate' ? { ...building, kit: {}, cargo: {} } : building;
    for (const [item, count] of [
      ...itemEntries(BUILDINGS[building.type].cost),
      ...contentsOf(stays),
    ])
      addItems(lost, item, count);
  }
}

function difference(now: Readonly<ItemCounts>, before: Readonly<ItemCounts>): ItemCounts {
  const counts = { ...now };
  for (const [item, count] of itemEntries(before)) addItems(counts, item, -count);
  return Object.fromEntries(itemEntries(counts));
}

/** Why the Engine cannot land there. Asked before a landing only: a save opens whatever the rules are by then. */
export function placeProblem(
  { seed, kind }: Pick<SystemPlanet, 'seed' | 'kind'>,
  at: Tile,
): LandingProblem | null {
  // Between two tiles there is no ground, but half a row would name a tile on the other side.
  if (!Number.isInteger(at.x) || !Number.isInteger(at.y)) return 'lava';
  const verdict = judge(makePlanet(seed, kind), at);
  return verdict.ok ? null : verdict.reason;
}

/** Why the player cannot go to a planet of the system, or not to that place, once the countdown is over. */
export function choiceProblem(
  { journey }: SimulationState,
  planet: number,
  at: Tile,
): ChoiceProblem | LandingProblem | null {
  if (journey?.countdown !== 0) return 'not_leaving';
  const chosen = journey.system.planets[planet];
  if (!chosen) return 'not_a_planet';
  if (chosen.isGone || planet === journey.planet) return 'planet_gone';
  return placeProblem(chosen, at);
}

/**
 * The state on the next planet, where the Engine has landed at that place, after `choiceProblem` found
 * nothing against it. That takes a tick. The state given stays as it is.
 */
export function depart(from: SimulationState, planet: number, at: Tile): State {
  const next = from.journey?.system.planets[planet];
  if (!next || choiceProblem(from, planet, at))
    throw new Error('There is no way to another planet');
  return arrive(from, planet, 'belt', generateWorld(next.seed, 'home', 'belt', next.kind, at));
}

/**
 * What `depart` does once the ground is known. On its own, it makes journeys with a second planet on a
 * round map, as they were before there were belts.
 */
export function arrive(
  from: SimulationState,
  planet: number,
  map: MapKind,
  world: WorldMap,
): State {
  const state = structuredClone(from) as State;
  const { journey, planets, statistics } = state;
  const [place, gate] = [nextPlace(state), builtGate(planets.home)];
  const next = journey?.system.planets[planet];
  const old = journey?.system.planets[journey.planet];
  if (!journey || !place || !gate || !next || !old)
    throw new Error('There is no way to another planet');
  addLost(statistics.lost, planets.home);
  const { cargo } = gate;
  const stock = { ...gate.kit };
  for (const [item, count] of itemEntries(cargo)) addItems(stock, item, count);
  const tick = state.tick + 1;
  const { seed, look } = next;
  old.isGone = true;
  return {
    ...state,
    tick,
    seed,
    map,
    landing: map === 'belt' ? { ...world.start } : null,
    look,
    nextId: state.nextId + 2,
    planets: {
      home: newPlanet(world, place, state.nextId, stock),
      frozen: null,
    },
    journey: {
      place: journey.place + 1,
      system: journey.system,
      planet,
      countdown: null,
      arrived: tick,
      // A copy, as the statistics go on.
      before: structuredClone(statistics),
      left: {
        planet: journey.planet,
        ticks: tick - journey.arrived,
        extracted: difference(statistics.extracted, journey.before.extracted),
        delivered: difference(statistics.delivered, journey.before.delivered),
        cargo,
      },
    },
  };
}
