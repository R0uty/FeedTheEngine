import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { openSave } from '../../src/app/openSave';
import { migrate, parseSave, serializeSave } from '../../src/saves/saveGame';
import { Simulation } from '../../src/simulation/simulation';
import { generateWorld } from '../../src/world/generateWorld';
import { engineOf, SEED, ticks, type EditableState } from './factory';

const V1 = readFileSync('tests/fixtures/save-v1.json', 'utf8');
const V2 = readFileSync('tests/fixtures/save-v2.json', 'utf8');

/** The stored factory with a change that JSON can still express. */
function edited(edit: (state: EditableState) => void): string {
  const state = structuredClone(parseSave(V1).state) as EditableState;
  edit(state);
  return serializeSave(state, 0);
}

describe('saves of earlier versions', () => {
  // Never regenerate these files. If a change breaks a test, add a migration.
  test('a stage 4 factory saved by version 1 still opens and runs', () => {
    const simulation = openSave(V1);
    expect(engineOf(simulation).stage).toBe(4);
    const before = engineOf(simulation).totals.steel ?? 0;
    ticks(simulation, 1200);
    expect(engineOf(simulation).totals.steel).toBeGreaterThan(before);
  });

  test('a finished game saved by version 2 still opens and runs', () => {
    const simulation = openSave(V2);
    expect(engineOf(simulation).stage).toBe(6);
    expect(simulation.state.technologies).toHaveLength(4);
    const before = engineOf(simulation).totals.resonator ?? 0;
    ticks(simulation, 1200);
    expect(engineOf(simulation).totals.resonator).toBeGreaterThan(before);
  });

  test('a save of version 1 has the unlocks and the Insight of its stages', () => {
    const simulation = openSave(V1);
    expect(simulation.state.technologies).toEqual([]);
    expect(simulation.insight).toBe(6);
    expect(simulation.engineProgress.stage).toBe(4);
    expect(simulation.engineProgress.demand.map(({ item }) => item)).toEqual(['steel', 'crystal']);
  });

  // Saves hold only the seed. If this changes, factories may stand on different ground.
  test.each([
    [SEED, '21bfe48753711f8d'],
    [2, '0b45654d81cac859'],
    [7, 'cc2f7aa7c7355bdf'],
    [42, '6f92527d7512dcfa'],
    [7919, 'e5451a9edb744a06'],
    [123456789, '7e209cfadcdd7985'],
    [4294967295, '51c46ced55eda7eb'],
  ])('the ground of seed %i never changes', (seed, ground) => {
    const world = generateWorld(seed);
    // Crystal came later and may only lie where there was nothing.
    const depositAt = (x: number, y: number) => {
      const deposit = world.depositAt(x, y);
      return deposit === 'crystal' ? null : deposit;
    };
    let text = '';
    for (let y = 0; y < world.size; y++)
      for (let x = 0; x < world.size; x++)
        text += (world.terrainAt(x, y)?.[0] ?? '') + (depositAt(x, y) ?? '-');
    expect(createHash('sha256').update(text).digest('hex').slice(0, 16)).toBe(ground);
  });

  test('migrations run in order, from the version of the save', () => {
    const steps = {
      1: (save: object) => ({ ...save, trail: 'one' }),
      2: (save: object) => ({ ...save, trail: `${(save as { trail?: string }).trail} two` }),
    };
    expect(migrate({ version: 1 }, 3, steps)).toEqual({ version: 3, trail: 'one two' });
    expect(migrate(Object.assign({ version: 2 }, { trail: 'x' }), 3, steps)).toEqual({
      version: 3,
      trail: 'x two',
    });
    expect(migrate({ version: 3 }, 3, steps)).toEqual({ version: 3 });
    expect(() => migrate({ version: 1 }, 3, { 2: steps[2] })).toThrow();
  });
});

describe('saves that cannot be opened', () => {
  test('one from a newer version is not called damaged', () => {
    const text = V1.replace('"version":1', '"version":99');
    expect(() => openSave(text)).toThrow(expect.objectContaining({ problem: 'newer_version' }));
  });

  const first = (state: EditableState, type: string) => {
    const building = state.buildings.find((entry) => entry.type === type);
    if (!building) throw new Error(`No ${type}`);
    return building;
  };
  test.each<[string, string]>([
    ['nothing', ''],
    ['another kind of text', '"hello"'],
    ['a cut-off file', V1.slice(0, V1.length / 2)],
    ['no version', V1.replace('"version":1,', '')],
    ['a negative tick', edited((state) => (state.tick = -1))],
    ['no Core', edited((state) => state.buildings.splice(1, 1))],
    ['two buildings with one ID', edited((state) => (first(state, 'splitter').id = 5))],
    ['an ID to be given out again', edited((state) => (state.nextId = 10))],
    [
      'an unknown recipe',
      edited((state) => Object.assign(first(state, 'furnace'), { recipeId: 'smelt_gold' })),
    ],
    [
      "another machine's recipe",
      edited((state) => Object.assign(first(state, 'furnace'), { recipeId: 'assemble_cog' })),
    ],
    [
      'a technology that costs more Insight than there was',
      serializeSave({ ...new Simulation(SEED).state, technologies: ['storage'] }, 0),
    ],
    ['a building off the map', edited((state) => (first(state, 'splitter').x = 5000))],
    [
      'two buildings in one place',
      edited((state) => {
        const { x, y } = first(state, 'furnace');
        Object.assign(first(state, 'splitter'), { x, y });
      }),
    ],
  ])('%s counts as damage', (_, text) => {
    expect(() => openSave(text)).toThrow(expect.objectContaining({ problem: 'damaged' }));
  });

  test('a good save is opened unchanged', () => {
    const { state } = new Simulation(SEED);
    expect(openSave(serializeSave(state, 0)).state).toEqual(state);
    expect(openSave(V1).state).toEqual(parseSave(V1).state);
  });
});
