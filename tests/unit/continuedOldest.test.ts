import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { openSave } from '../../src/app/openSave';
import { ENGINE_STAGES } from '../../src/data/engine';
import { play } from '../play';
import { CREDIT, TO_DOMINION, TO_SOULSTEEL, TO_THE_SECOND_MOUTH } from '../playthrough';
import { engineOf } from './factory';

// See `continued.test.ts`.
// `play` waits for the end of the last stage there is, so the first chapters play on from there.
test('a game that was finished before there were graves can be played to the new end', () => {
  const simulation = openSave(readFileSync('tests/fixtures/save-v2.json', 'utf8'));
  play(simulation, () => undefined, [
    CREDIT,
    ...TO_SOULSTEEL,
    ...TO_DOMINION,
    ...TO_THE_SECOND_MOUTH,
  ]);
  expect(engineOf(simulation).stage).toBe(ENGINE_STAGES.length);
}, 120_000);
