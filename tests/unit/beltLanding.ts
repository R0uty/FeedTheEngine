import { BASIC_DEPOSITS } from '../../src/data/resources';
import type { Placement, Rotation, Tile } from '../../src/shared/building';
import { PLANET_KINDS, type PlanetKind, type StarSystem } from '../../src/shared/planet';
import type { Simulation } from '../../src/simulation/simulation';
import { makePlanet } from '../../src/world/belt';
import { gridOf } from '../../src/world/grid';
import { choosePlace, judge, LANDING_SAMPLE } from '../../src/world/landing';
import { makeSystem } from '../../src/world/system';
import { build, run } from './factory';

// Real planets on a belt. Every place is asked of the game, as its rules for landing may change.

const GRID = gridOf('belt');

export interface Landing {
  system: StarSystem;
  planet: number;
  at: Tile;
}

/** A good place so near the meeting line that a first ore lies beyond it. */
export function landingAtTheLine(kinds: readonly PlanetKind[] = PLANET_KINDS): Landing {
  for (let number = 1; number < 100; number++) {
    const system = makeSystem(number);
    for (const [planet, { seed, kind }] of system.planets.entries()) {
      if (!kinds.includes(kind)) continue;
      const at = choosePlace(makePlanet(seed, kind));
      if (Math.abs(GRID.across(0, at.x)) <= 14) return { system, planet, at };
    }
  }
  throw new Error('No such place');
}

const planetIn = ({ system, planet }: Pick<Landing, 'system' | 'planet'>) => {
  const { seed, kind } = system.planets[planet] ?? {};
  if (seed === undefined || !kind) throw new Error('No such planet');
  return makePlanet(seed, kind);
};

export const placeOn = (system: StarSystem, planet: number): Tile =>
  choosePlace(planetIn({ system, planet }));

/** A place for which the judge gives that reason. */
export function refusedPlace(on: Pick<Landing, 'system' | 'planet'>, reason: string): Tile {
  const planet = planetIn(on);
  const place = LANDING_SAMPLE.places.find((at) => {
    const verdict = judge(planet, at);
    return !verdict.ok && verdict.reason === reason;
  });
  if (!place) throw new Error(`No place is refused for ${reason}`);
  return place;
}

/** To the east, south, west and north, as conveyors turn. */
const STEPS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

/** The shortest line of conveyors over free ground, from a tile into the Core. */
function lineToCore(simulation: Simulation, from: Tile): Placement[] {
  const name = ({ x, y }: Tile) => GRID.key(x, y);
  const cameFrom = new Map<number, Placement | null>([[name(from), null]]);
  const open: Tile[] = [from];
  for (const tile of open)
    for (const [rotation, [east, south]] of STEPS.entries()) {
      const here: Placement = { type: 'conveyor', ...tile, rotation: rotation as Rotation };
      const next = { x: GRID.column(tile.x + east), y: tile.y + south };
      if (simulation.buildingAt(next.x, next.y)?.type === 'core') {
        const line = [here];
        for (let last = cameFrom.get(name(tile)); last; last = cameFrom.get(name(last)))
          line.unshift(last);
        return line;
      }
      const isFree = simulation.checkPlacements([{ type: 'conveyor', ...next, rotation: 0 }]).ok;
      if (cameFrom.has(name(next)) || !isFree) continue;
      cameFrom.set(name(next), here);
      open.push(next);
    }
  throw new Error('The Core cannot be reached');
}

/** An Extractor on each of the first ores, with conveyors to the Core. Some cross the meeting line. */
export function buildAcrossTheLine(simulation: Simulation): void {
  const { startDeposits } = simulation.world;
  for (const item of BASIC_DEPOSITS) {
    const middle = startDeposits[item];
    if (!middle) throw new Error(`No ${item}`);
    const extractor: Placement = { type: 'extractor', ...middle, rotation: 0 };
    build(simulation, extractor);
    // Its output is on the north-east.
    build(simulation, ...lineToCore(simulation, { x: GRID.column(middle.x + 2), y: middle.y }));
  }
  const columns = new Set(
    simulation.state.planets.home.buildings
      .filter(({ type }) => type === 'conveyor')
      .map(({ x }) => x),
  );
  if (!columns.has(0) || !columns.has(GRID.width - 1)) throw new Error('Nothing crosses the line');
}

export const choose = (simulation: Simulation, planet: number, at?: Tile) =>
  run(simulation, { type: 'choose_planet', planet, ...(at && { at }) });
