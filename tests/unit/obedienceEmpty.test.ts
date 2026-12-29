import { expect, test } from 'vitest';
import { FIELD, STARTER_KIT } from '../../src/data/journey';
import { STARTING_STOCK } from '../../src/data/buildings';
import { itemEntries } from '../../src/shared/items';
import { Simulation } from '../../src/simulation/simulation';
import { FieldMap } from '../../src/world/fields';
import { coreOf, editState } from './factory';
import { obeyUntilPlace } from './obedientPlayer';

/**
 * The promise that nobody gets stuck. This player needs no conveyors: that the first iron can be led to
 * the Core with the starting stock is tested in planets.test.ts.
 */
test('also with every field empty from the start', () => {
  const fresh = new Simulation({ seed: 5, map: 'round', rules: 'journey' });
  const empty = editState(fresh, (state) => {
    state.planets.home.taken = new FieldMap(fresh.world).all.map(({ key, tiles }) => [
      key,
      tiles * FIELD.perTile,
    ]);
  });
  expect(coreOf(empty).stock).toEqual(STARTING_STOCK);
  const { player, minutes } = obeyUntilPlace(empty.state, 1);
  const { stock } = coreOf(player.simulation);
  for (const [item, count] of itemEntries(STARTER_KIT))
    expect(stock[item]).toBeGreaterThanOrEqual(count);
  // Hours of waiting, but not days.
  expect(minutes).toBeLessThan(480);
  const cargo = JSON.stringify(player.simulation.state.journey?.left?.cargo);
  console.info(`Cinder is left after ${Math.round(minutes)} minutes, with ${cargo}`);
}, 120_000);
