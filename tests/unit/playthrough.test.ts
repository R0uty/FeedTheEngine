import { expect, test } from 'vitest';
import { parseSave, serializeSave } from '../../src/saves/saveGame';
import { Simulation } from '../../src/simulation/simulation';
import { readFileSync } from 'node:fs';
import { openSave } from '../../src/app/openSave';
import { play, TICKS_PER_MINUTE } from '../play';
import { AFTER_RESONANCE } from '../playthrough';
import { engineOf, expectAccountsToBalance, hash, SEED, ticks } from './factory';

test('a player gets from the starting stock to the end of the last stage', () => {
  const simulation = new Simulation(SEED);
  const log: string[] = [];
  try {
    play(simulation, (text) => log.push(text));
  } catch (error) {
    const stuck = simulation.state.buildings
      .map(({ id, type, x, y }) => ({ type, x, y, ...(simulation.inspect(id) ?? {}) }))
      .filter(
        (b) =>
          'status' in b && !['working', 'moving', 'empty', 'waiting'].includes(String(b.status)),
      )
      .map((b) => `${b.type} ${b.x},${b.y} ${'status' in b ? b.status : ''}`);
    throw new Error(
      [...log, String(error), ...stuck, JSON.stringify(simulation.stock)].join('\n'),
      {
        cause: error,
      },
    );
  }
  expectAccountsToBalance(simulation);
  // Someone who knows what to do and never builds more than needed takes about an hour.
  expect(simulation.state.tick).toBeLessThan(70 * TICKS_PER_MINUTE);
  expect(simulation.insight).toBe(0);
  // A factory with everything in it survives saving, and plays on in the same way.
  const { buildings } = simulation.state;
  expect(buildings.some((b) => b.type === 'splitter' && b.item)).toBe(true);
  expect(buildings.some((b) => b.type === 'generator' && b.energy > 0)).toBe(true);
  expect(buildings.some((b) => b.type === 'soul_forge' && b.recipeId)).toBe(true);
  expect(buildings.some((b) => b.type === 'infernal_generator' && b.energy > 0)).toBe(true);
  const loaded = new Simulation(parseSave(serializeSave(simulation.state, 0)).state);
  expect(loaded.state).toEqual(simulation.state);
  for (let i = 0; i < 5; i++) {
    ticks(simulation, 240);
    ticks(loaded, 240);
    expect(hash(loaded)).toBe(hash(simulation));
  }

  // The factory runs on: the Engine still eats after its last stage.
  const before = engineOf(simulation).totals.soulsteel ?? 0;
  ticks(simulation, TICKS_PER_MINUTE);
  expect(engineOf(simulation).totals.soulsteel).toBeGreaterThan(before);
  console.info(log.join('\n'));
});

test('a game that was finished before there were graves can be played to the new end', () => {
  const simulation = openSave(readFileSync('tests/fixtures/save-v2.json', 'utf8'));
  play(simulation, () => undefined, AFTER_RESONANCE);
  expect(engineOf(simulation).stage).toBe(9);
});
