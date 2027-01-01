import { ENGINE_STAGES } from '../data/engine';
import { COUNTDOWN_TICKS, GATE, PLACES, STARTER_KIT } from '../data/journey';
import { LAB } from '../data/buildings';
import { LANDING } from '../data/landing';
import { gateCargo, isChoosable, offeredTechnologies, rulesOf } from '../data/progression';
import { RECIPES } from '../data/recipes';
import { TECHNOLOGIES } from '../data/technologies';
import { isMachineType } from '../shared/building';
import { itemEntries, type ItemCounts } from '../shared/items';
import { parseSave, SaveError } from '../saves/saveGame';
import { PLANET_IDS } from '../shared/planet';
import { TECHNOLOGY_IDS } from '../shared/technology';
import { cargoCount, isGateBuilt } from '../simulation/gate';
import { FULL } from '../simulation/power';
import { Simulation, type PlanetView } from '../simulation/simulation';
import { footprint } from '../world/placement';

/**
 * Opens a save, or throws a `SaveError`. The format alone cannot tell whether a factory is possible,
 * so this also looks at where things stand and what they make, and tries a tick on a copy.
 */
export function openSave(text: string): Simulation {
  const { state } = parseSave(text);
  try {
    const simulation = new Simulation(state);
    checkFactory(simulation);
    new Simulation(state).tick();
    return simulation;
  } catch (error) {
    throw new SaveError('damaged', error);
  }
}

function checkFactory(simulation: Simulation): void {
  const { state } = simulation;
  checkLanding(simulation);
  checkJourney(state);
  checkResearch(simulation);
  checkGate(state);
  for (const id of PLANET_IDS) {
    const planet = simulation.planet(id);
    if (planet) checkPlanet(planet);
  }
}

/**
 * The Engine of a belt stands where it landed. Of today's rules for landing only the rows are asked. The
 * others are not, as they may change.
 */
function checkLanding({ state: { map, landing, journey, planets }, world }: Simulation): void {
  if (map !== 'belt') return;
  const { grid, engineSite } = world;
  const { first, last } = LANDING.rows;
  if (!journey || !landing || grid.column(landing.x) !== landing.x)
    throw new Error('No journey lands there');
  if (landing.y < first || landing.y > last) throw new Error('The landing is too near a pole');
  const engine = planets.home.buildings.find(({ type }) => type === 'engine');
  if (engine?.x !== engineSite.x || engine.y !== engineSite.y)
    throw new Error('The Engine does not stand where it landed');
}

/** Nothing can be known twice, or worked on before it can be chosen or after it is known. */
function checkResearch({ state, progress }: Simulation): void {
  const { technologies, research, planets } = state;
  const offered = offeredTechnologies(rulesOf(progress));
  if (
    new Set(technologies).size < technologies.length ||
    !technologies.every((id) => offered.includes(id))
  )
    throw new Error('Nobody can know these technologies');
  const labs = [planets.home, planets.frozen].flatMap(
    (planet) => planet?.buildings.filter((entry) => entry.type === 'research_lab') ?? [],
  );
  const works = labs.flatMap(({ work }) => work ?? []);
  if (works.some(({ progress: done }) => done >= LAB.ticks * FULL))
    throw new Error('A Lab has done more than there is to do');
  if (research.chosen && !isChoosable(research.chosen, progress))
    throw new Error('Nobody can have chosen that technology');
  for (const id of TECHNOLOGY_IDS) {
    const inWork = works.filter(({ technology }) => technology === id).length;
    const done = research.done[id] ?? 0;
    if (done + inWork === 0) continue;
    const { sets } = TECHNOLOGIES[id].cost;
    if (!isChoosable(id, progress) || done >= sets || done + inWork > sets)
      throw new Error(`Nobody can have found out so much about ${id}`);
  }
}

/** Otherwise it would play, and fail only after the next departure. */
function checkJourney({
  tick,
  seed,
  look,
  journey,
  planets,
  statistics,
}: Simulation['state']): void {
  const place = journey ? PLACES[journey.place] : { from: 0, until: ENGINE_STAGES.length };
  if (!place) throw new Error('No journey leads there');
  const engine = planets.home.buildings.find((entry) => entry.type === 'engine');
  if (engine?.from !== place.from || engine.until !== place.until)
    throw new Error('The Engine is fed the stages of another place');
  if (engine.stage < place.from || engine.stage > place.until)
    throw new Error('The Engine is at a stage that it is not fed');
  if (!journey) return;
  const { arrived, before, system, planet, left } = journey;
  const here = system.planets[planet];
  const gone = system.planets.filter(({ isGone }) => isGone).length;
  if (!here || here.isGone || here.seed !== seed || here.look !== look || gone !== journey.place)
    throw new Error('The system has another planet there');
  if (left && !system.planets[left.planet]?.isGone)
    throw new Error('The planet that was left is still there');
  const isBefore = (['extracted', 'crafted', 'consumed', 'delivered', 'lost'] as const).every(
    (kind) =>
      itemEntries(before[kind]).every(([item, count]) => count <= (statistics[kind][item] ?? 0)),
  );
  if (arrived > tick || !isBefore) throw new Error('The planet was reached later than now');
}

/** The countdown needs a Gate to end well, and only then does the Gate hold the kit. */
function checkGate({ journey, planets, technologies }: Simulation['state']): void {
  const [gate, another] = planets.home.buildings.filter((entry) => entry.type === 'gate');
  if (another) throw new Error('There can only be one Gate');
  const countdown = journey?.countdown ?? null;
  const isBuilt = gate !== undefined && isGateBuilt(gate);
  if (countdown !== null) {
    const leadsOn = journey && PLACES[journey.place + 1];
    if (!isBuilt || !leadsOn || countdown > COUNTDOWN_TICKS)
      throw new Error('Nobody can have decided to leave');
  }
  if (!gate) return;
  const { built, kit } = gate;
  const isMadeOf = itemEntries(built).every(([item, count]) => count <= (GATE.cost[item] ?? 0));
  if (!isMadeOf || cargoCount(gate) > (isBuilt ? gateCargo({ technologies }) : 0))
    throw new Error('The Gate holds more than it can');
  const listed = (counts: Readonly<ItemCounts>) => JSON.stringify(itemEntries(counts));
  if (listed(kit) !== listed(countdown === null ? {} : STARTER_KIT))
    throw new Error('The Gate holds another kit than it should');
}

function checkPlanet({ state, world, buildingAt }: PlanetView): void {
  // The rules compare stored places, so each column must go by its one name.
  const { grid } = world;
  if (
    state.buildings.some(({ x }) => grid.column(x) !== x) ||
    state.corruption.some(({ x }) => grid.column(x, 2) !== x)
  )
    throw new Error('A place has another name than it should');
  for (const building of state.buildings) {
    const fits = footprint(building).every(
      ({ x, y }) => world.terrainAt(x, y) !== null && buildingAt(x, y)?.id === building.id,
    );
    if (!fits) throw new Error(`Building ${building.id} stands in an impossible place`);
    if (isMachineType(building.type) && 'recipeId' in building && building.recipeId !== null) {
      if (RECIPES[building.recipeId]?.machine !== building.type)
        throw new Error(`Building ${building.id} cannot make ${building.recipeId}`);
    }
  }
}
