import { expect, test } from 'vitest';
import { openSave } from '../../src/app/openSave';
import { KINDS } from '../../src/data/kinds';
import type { PlanetKind, StarSystem } from '../../src/shared/planet';
import { serializeSave } from '../../src/saves/saveGame';
import { isPoleType, type Tile } from '../../src/shared/building';
import type { Simulation } from '../../src/simulation/simulation';
import { groundIn, makeSystem } from '../../src/world/system';
import { placeOn, type Landing } from './beltLanding';
import { hash, ticks } from './factory';
import { ObedientPlayer, obeyUntil, obeyUntilPlace, obeyUntilStage } from './obedientPlayer';
import { planetsOf, worstPlace } from './worstPlace';

/** In a system where that kind is the start, or the first choice after another planet. */
function systemWith(kind: PlanetKind, isStart: boolean): StarSystem {
  const { number, planets } = makeSystem(48213);
  const own = planets.filter((planet) => planet.kind === kind);
  const others = planets.filter((planet) => planet.kind !== kind);
  const start = kind === 'ordinary' ? 'rich' : 'ordinary';
  const first = others.filter((planet) => planet.kind === start);
  const rest = others.filter((planet) => planet.kind !== start);
  return { number, planets: isStart ? [...own, ...others] : [...first, ...own, ...rest] };
}

/** What was played there opens again, however unlike an ordinary planet it is, and goes on alike. */
function expectToOpen(simulation: Simulation): void {
  const loaded = openSave(serializeSave(simulation.state, 0));
  expect(loaded.state).toEqual(simulation.state);
  ticks(simulation, 300);
  ticks(loaded, 300);
  expect(hash(loaded)).toBe(hash(simulation));
}

/** Whoever only follows the guide gets away from such a planet. */
export function leaves(kind: PlanetKind): void {
  test(`whoever obeys leaves a planet of the kind ${KINDS[kind].name}`, () => {
    const { player, minutes } = obeyUntilPlace(groundIn(systemWith(kind, true), 0), 1);
    expect(player.simulation.state.journey).toMatchObject({ place: 1 });
    expect(player.simulation.state.journey?.system.planets[0]).toMatchObject({
      kind,
      isGone: true,
    });
    expectToOpen(player.simulation);
    console.info(`Round, ${kind}: left after ${Math.round(minutes)} minutes`);
    // Within an evening.
    expect(minutes).toBeLessThan(300);
  }, 120_000);
}

/** All that there is to do on a second planet of the kind. */
export function finishes(kind: PlanetKind): void {
  test(`whoever obeys completes stage 12 on a second planet of the kind ${KINDS[kind].name}`, () => {
    const { player } = obeyUntilStage(groundIn(systemWith(kind, false), 0), 12);
    expect(player.simulation.world.kind).toBe(kind);
    expect(player.simulation.state.journey).toMatchObject({ place: 1, planet: 1 });
    expectToOpen(player.simulation);
  }, 300_000);
}

/** Where the guide has led to, although no conveyor can lead there from the Engine. Power can. */
const outOfReach = ({ state, world }: Simulation): string[] =>
  state.planets.home.buildings
    .filter(({ type, x, y }) => !isPoleType(type) && !world.canReach(x, y))
    .map(({ type, x, y }) => `${type} at ${x}, ${y}`);

/** The same from such a place on a belt. Returns where the Engine stood. */
function leavesBelt({ system, planet, at }: Landing, name: string): Tile {
  const kind = system.planets[planet]?.kind;
  const player = new ObedientPlayer(groundIn(system, planet, at), true);
  const { simulation } = player;
  const { engineSite } = simulation.world;
  obeyUntil(player, ({ state }) => state.journey?.countdown !== null, 20);
  // The whole factory still stands.
  expect(openSave(serializeSave(simulation.state, 0)).state).toEqual(simulation.state);
  expect(outOfReach(simulation)).toEqual([]);

  const { minutes } = obeyUntil(player, ({ state }) => state.journey?.place === 1, 20);
  expect(simulation.state.journey?.system.planets[planet]).toMatchObject({ kind, isGone: true });
  expectToOpen(simulation);
  console.info(
    `Belt, ${kind}, ${name}: left after ${Math.round(minutes)} minutes. Planet ${planet + 1} of system ${system.number}, at ${at.x}, ${at.y}`,
  );
  // Round planets take less than two hours. When the guide asked for the wrong ore, it was almost four.
  expect(minutes).toBeLessThan(150);
  return engineSite;
}

/** From a good place and from the worst one. */
export function leavesFromAnywhere(kind: PlanetKind): void {
  const title = `whoever obeys leaves a belt of the kind ${KINDS[kind].name}`;
  test(`${title} from the place that is chosen`, () => {
    const system = systemWith(kind, true);
    leavesBelt({ system, planet: 0, at: placeOn(system, 0) }, 'chosen');
  }, 120_000);

  test(`${title} from the worst of all places`, () => {
    const worst = worstPlace(planetsOf(kind));
    // Further than on any round planet, or it would show nothing.
    expect(worst.away).toBeGreaterThan(110);
    leavesBelt(worst, `${Math.round(worst.away)} tiles from the second field`);
  }, 120_000);
}

/** Where the grid meets itself under the Engine. */
export function leavesFromTheLine(): void {
  test('whoever obeys leaves a belt with the Engine on the meeting line', () => {
    const system = makeSystem(1);
    const planet = system.planets.findIndex(({ kind }) => kind === 'ordinary');
    const { x, y } = leavesBelt({ system, planet, at: placeOn(system, planet) }, 'on the line');
    // Eight tiles wide.
    expect(x).toBeGreaterThan(384 - 8);
    expect(y).toBeGreaterThan(0);
  }, 120_000);
}
