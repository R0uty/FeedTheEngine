import { PLACES } from '../data/journey';
import { RECIPES } from '../data/recipes';
import { isMachineType } from '../shared/building';
import { parseSave, SaveError } from '../saves/saveGame';
import { PLANET_IDS } from '../shared/planet';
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
  const { state, insight } = simulation;
  const { technologies, journey } = state;
  if (journey && !PLACES[journey.place]) throw new Error('No journey leads there');
  if (insight < 0 || new Set(technologies).size < technologies.length)
    throw new Error('The technologies cost more Insight than there was');
  for (const id of PLANET_IDS) {
    const planet = simulation.planet(id);
    if (planet) checkPlanet(planet);
  }
}

function checkPlanet({ state, world, buildingAt }: PlanetView): void {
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
