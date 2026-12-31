import { expect, type Page } from '@playwright/test';
import { GATE } from '../../src/data/journey';
import { serializeSave } from '../../src/saves/saveGame';
import type { ItemCounts } from '../../src/shared/items';
import type { Simulation } from '../../src/simulation/simulation';
import { lookOf } from '../../src/world/character';
import { systemAround } from '../../src/world/system';
import { editState, PLENTY, run } from '../unit/factory';
import { corrupted, editGate, withGate } from '../unit/gateSite';
import { landOn } from './helpers';

// A game at its departure from Cinder.

export const SEED = 5;
/** Where the tests go from there. */
export const NEXT = systemAround(SEED, lookOf(SEED)).planets[1]?.name ?? '';

/** After stage 6 on Cinder, with a Gate that is built up and holds some cargo. */
export function ready(stock: ItemCounts = PLENTY): Simulation {
  const { simulation } = withGate(corrupted(SEED));
  return editGate(simulation, (gate, state) => {
    gate.built = { ...GATE.cost };
    gate.cargo = { relay: 300, steel: 340 };
    for (const building of state.planets.home.buildings)
      if (building.type === 'core') building.stock = { ...stock };
  });
}

/** The same with so many ticks left until the planet is gone. */
export function leaving(countdown: number): Simulation {
  const simulation = ready();
  expect(run(simulation, { type: 'overload' })).toEqual({ ok: true });
  return editState(simulation, (state) => {
    if (state.journey) state.journey.countdown = countdown;
  });
}

export const textOf = (simulation: Simulation) => serializeSave(simulation.state, 0);

/** Opens a game without any storage, the way the game itself does after a departure. */
export const bring = (page: Page, simulation: Simulation, game = 'it', newest = 0) =>
  page.addInitScript(
    (carried) => {
      const [start] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      // Only the first time: after that, the game brings its own.
      if (start?.type === 'navigate') history.replaceState({ carried }, '');
    },
    { text: textOf(simulation), game, newest },
  );

/** On the map that opens once the planet is gone. */
export async function choose(page: Page): Promise<void> {
  const map = page.getByRole('main', { name: 'Next planet' });
  await expect(map).toBeVisible({ timeout: 60_000 });
  await expect(map.getByRole('button', { name: 'Cinder' })).toBeDisabled();
  await landOn(page, NEXT);
}
