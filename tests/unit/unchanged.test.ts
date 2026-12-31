import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { openSave } from '../../src/app/openSave';
import { BARGE } from '../../src/data/barges';
import { Simulation } from '../../src/simulation/simulation';
import { ALL_SEEN, build, editState, line, machine, PLENTY, run, sorted, ticks } from './factory';

// Games on flat maps go on exactly as they did before there were planets to spin. A hash that differs
// is a mistake in the code, never a reason to store it anew.

const saved = (name: string) => () => openSave(readFileSync(`tests/fixtures/${name}.json`, 'utf8'));

/** A linked game on a round map, with an Extractor and its Heater on Rime. */
function withRime(): Simulation {
  const start = editState(new Simulation({ seed: 4, map: 'round' }), ({ planets }) => {
    planets.home.seen = ALL_SEEN;
    for (const building of planets.home.buildings) {
      if (building.type === 'core') building.stock = { ...PLENTY };
      if (building.type === 'engine') building.stage = 15;
    }
  });
  build(start, { type: 'barge_pad', x: 118, y: 126, rotation: 0 });
  const fuelled = editState(start, ({ planets }) => {
    for (const building of planets.home.buildings)
      if (building.type === 'barge_pad') {
        building.fuel = { refined_essence: BARGE.fuelPerTrip * 2 };
        building.outgoing = ['coal', 'steel'];
      }
  });
  const pad = fuelled.buildingAt(118, 126);
  expect(run(fuelled, { type: 'land', id: pad?.id ?? 0 })).toEqual({ ok: true });
  const iron = fuelled.planet('frozen')?.world.startDeposits.iron_ore;
  if (!iron) throw new Error('No iron ore');
  const { x, y } = iron;
  const placements = [
    machine('extractor', x, y, 0),
    { type: 'heater', x: x - 3, y, rotation: 0 } as const,
    ...line([x + 2, y], [x + 7, y]),
  ];
  const all = editState(fuelled, ({ planets }) => {
    if (planets.frozen) planets.frozen.seen = ALL_SEEN;
    for (const building of planets.frozen?.buildings ?? [])
      if (building.type === 'core') building.stock = { ...PLENTY };
  });
  expect(run(all, { type: 'place_buildings', planet: 'frozen', placements })).toEqual({ ok: true });
  return editState(all, ({ planets }) => {
    for (const building of planets.frozen?.buildings ?? [])
      if (building.type === 'heater') building.fuel = { coal: 2 };
  });
}

/** Not of the whole state, as later versions may add to that. */
function hash({ state: { planets, statistics, research } }: Simulation): string {
  return createHash('sha256').update(sorted({ planets, statistics, research })).digest('hex');
}

test.each<[string, () => Simulation, string]>([
  [
    'a journey on the square map',
    saved('save-v11'),
    '803757fe42da2245e163af2892cb025c68d6be1f3aff1962a9074ba87051141e',
  ],
  [
    'a linked game on the square map',
    saved('save-v8-factory-later'),
    '94d1c4796e477ad42ff4aa4d5b0afaebfa1ddbaeeb4c7f77f58aa9ea75bb7150',
  ],
  [
    'a journey on a round map',
    saved('save-v10'),
    'ed2d0dd4127819928bd5b7cdbf6d81ab23836a3405c307467380ec1c1c48c714',
  ],
  [
    'a linked game with Rime on round maps',
    withRime,
    '07d93e830fcb8ad566cba6b624c0927539f2b24fcd9a87bffba898d9028e2790',
  ],
])('%s goes on as ever', (_, start, expected) => {
  const simulation = start();
  const { extracted } = structuredClone(simulation.state.statistics);
  const before = hash(simulation);
  ticks(simulation, 2000);
  expect(simulation.state.statistics.extracted).not.toEqual(extracted);
  expect(hash(simulation)).not.toBe(before);
  expect(hash(simulation)).toBe(expected);
});
