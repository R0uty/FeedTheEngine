import { BUILDINGS } from '../data/buildings';
import { COUNTDOWN_TICKS, PLACES, STARTER_KIT, type Place } from '../data/journey';
import type { DepartureProblem } from '../shared/hud';
import { addItems, itemEntries, type ItemCounts } from '../shared/items';
import { PLANET_NUMBERS } from '../shared/planet';
import { lookOf } from '../world/character';
import { generateWorld, type WorldMap } from '../world/generateWorld';
import { hash } from '../world/noise';
import { firstSight } from '../world/sight';
import { contentsOf } from './contents';
import { isGateBuilt } from './gate';
import type { SimulationState } from './simulation';
import type { BuildingState, GateState, PlanetState, State } from './state';

export type { DepartureProblem } from '../shared/hud';

/** Differs from the salts of the maps and of `src/world/character.ts`. */
const SALT = 30;

/** The number of the planet that follows. Never the same one. */
export function nextNumber(seed: number): number {
  const { least, most } = PLANET_NUMBERS;
  const next = least + (hash(seed, SALT, 0) % (most - least + 1));
  if (next !== seed) return next;
  return next === most ? least : next + 1;
}

/** A planet with nothing but its Engine and its Core, which get the ID given and the one after it. */
export function newPlanet(
  { engineSite, coreSite }: WorldMap,
  { from, until }: Pick<Place, 'from' | 'until'>,
  id: number,
  stock: ItemCounts,
): PlanetState {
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
  return { buildings, corruption: [], seen: firstSight(buildings), taken: [] };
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

/** The state after the tick in which the planet is left. The one given stays as it is. */
export function depart(from: SimulationState): State {
  const state = structuredClone(from) as State;
  const { journey, planets, statistics } = state;
  const [place, gate] = [nextPlace(state), builtGate(planets.home)];
  if (!journey || !place || !gate) throw new Error('There is no way to another planet');
  addLost(statistics.lost, planets.home);
  const { cargo } = gate;
  const stock = { ...gate.kit };
  for (const [item, count] of itemEntries(cargo)) addItems(stock, item, count);
  const tick = state.tick + 1;
  const seed = nextNumber(state.seed);
  return {
    ...state,
    tick,
    seed,
    map: 'round',
    look: lookOf(seed),
    nextId: state.nextId + 2,
    planets: {
      home: newPlanet(generateWorld(seed, 'home', 'round'), place, state.nextId, stock),
      frozen: null,
    },
    journey: {
      place: journey.place + 1,
      countdown: null,
      arrived: tick,
      // A copy, as the statistics go on.
      before: structuredClone(statistics),
      left: {
        ticks: tick - journey.arrived,
        extracted: difference(statistics.extracted, journey.before.extracted),
        delivered: difference(statistics.delivered, journey.before.delivered),
        cargo,
      },
    },
  };
}
