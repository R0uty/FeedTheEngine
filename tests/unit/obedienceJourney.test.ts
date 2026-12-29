import { expect, test } from 'vitest';
import { GATE, STARTER_KIT } from '../../src/data/journey';
import { editGate, withGate } from './gateSite';
import { obeyUntilStage } from './obedientPlayer';

const game = { seed: 5, map: 'round', rules: 'journey' } as const;

test('whoever obeys leaves Cinder and completes stage 7 on planet 2', () => {
  const { player, minutes, kinds } = obeyUntilStage(game, 7);
  expect(player.simulation.state.journey).toMatchObject({ place: 1 });
  for (const kind of ['field_low', 'gate', 'load', 'overload', 'leaving'] as const)
    expect(kinds).toContain(kind);
  // Slower than someone who plans ahead, but within an evening.
  expect(minutes).toBeLessThan(240);
  console.info(`Stage 7 is complete after ${Math.round(minutes)} minutes`);
}, 120_000);

test('the starter kit alone is enough for stage 7', () => {
  const start = editGate(withGate().simulation, (gate, state) => {
    gate.built = { ...GATE.cost };
    for (const b of state.planets.home.buildings)
      if (b.type === 'core') b.stock = { ...STARTER_KIT };
  });
  const { player } = obeyUntilStage(start.state, 7, true);
  expect(player.simulation.state.journey?.left?.cargo).toEqual({});
  expect(player.simulation.state.journey?.place).toBe(1);
}, 120_000);
