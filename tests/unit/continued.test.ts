import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { openSave } from '../../src/app/openSave';
import { ENGINE_STAGES } from '../../src/data/engine';
import { play } from '../play';
import { TO_DOMINION, TO_THE_SECOND_MOUTH } from '../playthrough';
import { engineOf } from './factory';

// Apart from the whole game and the oldest save, so that all three run at the same time.
// `play` waits for the end of the last stage there is, so the first chapters play on from there.
test('a game that was finished before there were Demon Engines can be played to the new end', () => {
  const simulation = openSave(readFileSync('tests/fixtures/save-v3.json', 'utf8'));
  play(simulation, () => undefined, [...TO_DOMINION, ...TO_THE_SECOND_MOUTH]);
  expect(engineOf(simulation).stage).toBe(ENGINE_STAGES.length);
}, 120_000);

test('a game that was finished before there was a second planet can be played to the new end', () => {
  const simulation = openSave(readFileSync('tests/fixtures/save-v4.json', 'utf8'));
  play(simulation, () => undefined, TO_THE_SECOND_MOUTH);
  expect(engineOf(simulation).stage).toBe(ENGINE_STAGES.length);
}, 120_000);

// Whatever runs into a line while it is half drawn stays there, and one wrong item can block it.
test('a slow hand reaches the new end as well', () => {
  const simulation = openSave(readFileSync('tests/fixtures/save-v4.json', 'utf8'));
  play(simulation, () => undefined, TO_THE_SECOND_MOUTH, 100);
  expect(engineOf(simulation).stage).toBe(ENGINE_STAGES.length);
}, 120_000);
