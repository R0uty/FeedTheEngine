import { expect, test } from 'vitest';
import { parseSave, serializeSave } from '../../src/saves/saveGame';
import { Simulation } from '../../src/simulation/simulation';
import { play, TICKS_PER_MINUTE, whatIsStuck } from '../play';
import { engineOf, expectAccountsToBalance, hash, SEED, ticks } from './factory';

test('a player gets from the starting stock to the end of the last stage', () => {
  const simulation = new Simulation(SEED);
  const log: string[] = [];
  try {
    play(simulation, (text) => log.push(text));
  } catch (error) {
    throw new Error([...log, String(error), ...whatIsStuck(simulation)].join('\n'), {
      cause: error,
    });
  }
  expectAccountsToBalance(simulation);
  // Someone who knows what to do and never builds more than needed takes about four hours
  // with only three technologies.
  expect(simulation.state.tick).toBeLessThan(250 * TICKS_PER_MINUTE);
  // All that the Lab was asked for.
  expect(simulation.state.technologies).toEqual(['sharper_drills', 'hotter_fires', 'storage']);
  // A factory with everything in it survives saving, and plays on in the same way.
  const { buildings } = simulation.state.planets.home;
  expect(buildings.some((b) => b.type === 'splitter' && b.item)).toBe(true);
  expect(buildings.some((b) => b.type === 'generator' && b.energy > 0)).toBe(true);
  expect(buildings.some((b) => b.type === 'soul_forge' && b.recipeId)).toBe(true);
  expect(buildings.some((b) => b.type === 'infernal_generator' && b.energy > 0)).toBe(true);
  expect(buildings.some((b) => b.type === 'maw' && b.feed)).toBe(true);
  // Of the Maw, the Demon Forge and the Blight Beacon.
  expect(simulation.state.planets.home.corruption).toHaveLength(3);
  const rime = simulation.state.planets.frozen?.buildings ?? [];
  // Its Heater may be out: the barge brings coal only as fast as the forge at home uses the iron.
  expect(rime.some((b) => b.type === 'heater')).toBe(true);
  const loaded = new Simulation(parseSave(serializeSave(simulation.state, 0)).state);
  expect(loaded.state).toEqual(simulation.state);
  for (let i = 0; i < 5; i++) {
    ticks(simulation, 240);
    ticks(loaded, 240);
    expect(hash(loaded)).toBe(hash(simulation));
  }

  // The factory runs on: the Engine still eats after its last stage.
  const before = engineOf(simulation).totals.awakened_iron ?? 0;
  ticks(simulation, 2 * TICKS_PER_MINUTE);
  expect(engineOf(simulation).totals.awakened_iron).toBeGreaterThan(before);
  console.info(log.join('\n'));
}, 120_000);
