import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { openSave } from '../../src/app/openSave';
import { migrate, parseSave, serializeSave } from '../../src/saves/saveGame';
import { TECHNOLOGY_IDS } from '../../src/shared/technology';
import { Simulation } from '../../src/simulation/simulation';
import { systemAround } from '../../src/world/system';
import { generateWorld, type WorldMap } from '../../src/world/generateWorld';
import { coreOf, engineOf, SEED, ticks, type EditableState } from './factory';

const V1 = readFileSync('tests/fixtures/save-v1.json', 'utf8');
const V2 = readFileSync('tests/fixtures/save-v2.json', 'utf8');
const V3 = readFileSync('tests/fixtures/save-v3.json', 'utf8');
const V4 = readFileSync('tests/fixtures/save-v4.json', 'utf8');
const V5 = readFileSync('tests/fixtures/save-v5.json', 'utf8');
const V6 = readFileSync('tests/fixtures/save-v6.json', 'utf8');
const V7 = readFileSync('tests/fixtures/save-v7.json', 'utf8');
const V8 = readFileSync('tests/fixtures/save-v8.json', 'utf8');
/** A factory on a Cinder whose first fields are empty, 400 ticks before the planet is left. */
const V9 = readFileSync('tests/fixtures/save-v9.json', 'utf8');
/** A factory on a Scarred planet, the second of its journey. */
const V10 = readFileSync('tests/fixtures/save-v10.json', 'utf8');
/** A journey whose Lab is in the middle of a set. */
const V11 = readFileSync('tests/fixtures/save-v11.json', 'utf8');
/** A factory on both planets, and the same one 2,400 ticks later, both from version 8. */
const V8_FACTORY = readFileSync('tests/fixtures/save-v8-factory.json', 'utf8');
const V8_FACTORY_LATER = readFileSync('tests/fixtures/save-v8-factory-later.json', 'utf8');

function groundWithout(world: WorldMap, later: readonly string[]): string {
  let text = '';
  for (let y = 0; y < world.grid.height; y++)
    for (let x = 0; x < world.grid.width; x++) {
      const deposit = world.depositAt(x, y);
      text +=
        (world.terrainAt(x, y)?.[0] ?? '') + (deposit && !later.includes(deposit) ? deposit : '-');
    }
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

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

  test('a game that version 2 called finished goes on at the seventh stage', () => {
    const simulation = openSave(V2);
    expect(engineOf(simulation).stage).toBe(6);
    expect(simulation.engineProgress.demand.map(({ item }) => item)).toContain('soul_essence');
    expect(simulation.guide).toMatchObject({ kind: 'explore', item: 'soul_essence' });
    expect(simulation.state.technologies).toHaveLength(4);
    const before = engineOf(simulation).totals.resonator ?? 0;
    ticks(simulation, 1200);
    expect(engineOf(simulation).totals.resonator).toBeGreaterThan(before);
  });

  test('a game that version 3 called finished goes on at the tenth stage', () => {
    const simulation = openSave(V3);
    expect(engineOf(simulation).stage).toBe(9);
    expect(simulation.state.planets.home.corruption).toEqual([]);
    expect(simulation.engineProgress.demand.map(({ item }) => item)).toContain('fettered_core');
    expect(simulation.guide.kind).not.toBe('done');
    const before = engineOf(simulation).totals.steel ?? 0;
    ticks(simulation, 1200);
    expect(engineOf(simulation).totals.steel).toBeGreaterThan(before);
  });

  test('a finished game saved by version 4 opens and runs, with its corruption', () => {
    const simulation = openSave(V4);
    expect(engineOf(simulation).stage).toBe(12);
    expect(simulation.state.planets.frozen).toBeNull();
    expect(simulation.guide).toMatchObject({ kind: 'build', building: 'barge_pad' });
    expect(simulation.state.planets.home.corruption).toHaveLength(2);
    const before = engineOf(simulation).totals.steel ?? 0;
    ticks(simulation, 1200);
    expect(engineOf(simulation).totals.steel).toBeGreaterThan(before);
  });

  test('a finished game saved by version 5 opens and runs on both planets', () => {
    const simulation = openSave(V5);
    expect(engineOf(simulation).stage).toBe(15);
    expect(simulation.guide).toEqual({ kind: 'done' });
    const rime = simulation.planet('frozen');
    expect(rime?.state.buildings.filter(({ type }) => type === 'deep_extractor')).toHaveLength(3);
    const before = engineOf(simulation).totals.awakened_iron ?? 0;
    ticks(simulation, 2400);
    expect(engineOf(simulation).totals.awakened_iron).toBeGreaterThan(before);
  });

  test('games from before there were round planets stay on their square maps', () => {
    for (const text of [V1, V2, V3, V4, V5]) {
      const simulation = openSave(text);
      expect(simulation.state.map).toBe('square');
      for (const id of ['home', 'frozen'] as const)
        expect(simulation.planet(id)?.world.terrainAt(0, 0) ?? 'no landing').not.toBeNull();
    }
  });

  test('a round planet saved by version 6 opens with its extractor on iron', () => {
    const simulation = openSave(V6);
    expect(simulation.state).toMatchObject({ seed: 4, map: 'round' });
    expect(simulation.world.terrainAt(0, 0)).toBeNull();
    const before = simulation.state.statistics.extracted.iron_ore ?? 0;
    expect(before).toBeGreaterThan(0);
  });

  test('an explored planet saved by version 7 opens with what was found still in sight', () => {
    const simulation = openSave(V7);
    // The building that found it is gone.
    expect(simulation.planet('home')?.search('crystal', 'deep_extractor').kind).toBe('here');
    expect(openSave(V6).planet('home')?.search('crystal', 'deep_extractor').kind).toBe('hidden');
  });

  test('a planet saved by version 7 keeps its ash, also where a new game would be green', () => {
    const green = V7.replace('"seed":4', '"seed":7');
    expect(green).not.toBe(V7);
    expect(new Simulation({ seed: 7, map: 'round' }).state.look).toBe('green');
    for (const text of [V6, V7, green]) expect(parseSave(text).state.look).toBe('cinder');
  });

  test('a green planet saved by version 8 opens green', () => {
    const simulation = openSave(V8);
    expect(simulation.state).toMatchObject({ seed: 7, map: 'round', look: 'green' });
    expect(simulation.state.statistics.extracted.iron_ore ?? 0).toBeGreaterThan(0);
  });

  test('a journey saved by version 9 opens during the countdown and gets to the next planet', () => {
    const simulation = openSave(V9);
    expect(simulation.state).toMatchObject({ seed: SEED, map: 'square' });
    expect(simulation.state.journey).toMatchObject({ place: 0, countdown: 400 });
    expect(simulation.state.planets.home.taken.length).toBeGreaterThan(0);
    expect(simulation.state.planets.home.corruption).toHaveLength(1);
    ticks(simulation, 401);
    expect(simulation.state.journey).toMatchObject({ place: 1, countdown: null });
    expect(coreOf(simulation).stock).toMatchObject({ iron_plate: 500, resonator: 151 });
    expect(engineOf(simulation)).toMatchObject({ from: 6, stage: 6 });
  });

  test('a factory on the second planet of a system saved by version 10 opens and runs', () => {
    const simulation = openSave(V10);
    const { journey } = simulation.state;
    expect(journey).toMatchObject({ place: 1, planet: 1, countdown: null });
    expect(journey?.system.number).toBe(48213);
    expect(journey?.system.planets.map(({ isGone }) => isGone)).toEqual([
      ...[true, false, false, false, false, false],
    ]);
    expect(simulation.world.kind).toBe('scarred');
    expect(engineOf(simulation)).toMatchObject({ from: 6, stage: 9 });
    expect(simulation.state.planets.home.corruption.length).toBeGreaterThan(6);
    const { tick } = simulation.state;
    ticks(simulation, 400);
    expect(simulation.state.tick).toBe(tick + 400);
  });

  test('a factory saved by version 8 plays on as it did then', () => {
    const simulation = openSave(V8_FACTORY);
    ticks(simulation, 2400);
    // Read as it was written, since a migration would change both sides alike.
    const { state } = JSON.parse(V8_FACTORY_LATER) as { state: EditableState };
    state.journey = null;
    state.statistics.lost = {};
    // What its stages gave and nobody had spent.
    state.research = { chosen: null, done: {}, credit: 40 };
    for (const planet of [state.planets.home, state.planets.frozen]) {
      if (!planet) throw new Error('A planet is missing');
      planet.taken = [];
      for (const building of planet.buildings)
        if (building.type === 'engine') Object.assign(building, { from: 0, until: 15 });
    }
    expect(simulation.state).toEqual(state);
  });

  test('games from before there were journeys keep the rules they began with', () => {
    for (const text of [V1, V2, V3, V4, V5, V6, V7, V8, V8_FACTORY]) {
      const simulation = openSave(text);
      const { journey, planets, statistics } = simulation.state;
      expect(journey).toBeNull();
      expect(engineOf(simulation)).toMatchObject({ from: 0, until: 15 });
      expect(planets.home.taken).toEqual([]);
      if (planets.frozen) expect(planets.frozen.taken).toEqual([]);
      expect(statistics.lost).toEqual({});
    }
  });

  test('a save of version 1 has the unlocks of its stages, and credit for its Insight', () => {
    const simulation = openSave(V1);
    expect(simulation.state.technologies).toEqual([]);
    expect(simulation.state.research).toEqual({ chosen: null, done: {}, credit: 6 * 40 });
    expect(simulation.engineProgress.stage).toBe(4);
    expect(simulation.engineProgress.demand.map(({ item }) => item)).toEqual(['steel', 'crystal']);
  });

  test('every technology that was bought stays known, also without the one before it', () => {
    // Bought in any order, for 1 Insight.
    const alone = openSave(
      V10.replace(/"technologies":\[[^\]]*\]/, '"technologies":["cast_cogs"]'),
    );
    expect(alone.state.technologies).toEqual(['cast_cogs']);
    expect(alone.state.research.credit % 40).toBe(0);
    for (const text of [V1, V2, V3, V4, V5, V6, V7, V8, V9, V10]) {
      const { technologies } = openSave(text).state;
      const before = JSON.parse(text) as { state: { technologies?: string[] } };
      expect(technologies).toEqual(before.state.technologies ?? []);
    }
  });

  test('research goes on where version 11 saved it', () => {
    const simulation = openSave(V11);
    expect(simulation.state).toEqual((JSON.parse(V11) as { state: unknown }).state);
    const { chosen, done } = simulation.state.research;
    const before = chosen && done[chosen];
    expect(before).toBeGreaterThan(0);
    ticks(simulation, 200);
    expect(chosen && simulation.state.research.done[chosen]).toBeGreaterThan(before ?? 0);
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
  ])('the ground of seed %i is as it was before there was Crystal', (seed, ground) => {
    const world = generateWorld(seed);
    expect(groundWithout(world, ['crystal', 'soul_essence'])).toBe(ground);
  });

  // Factories of version 2 stand on Crystal too. What came later may only lie where nothing was.
  test.each([
    [SEED, '656195834fffec15'],
    [2, 'ca8b2884e4f86e42'],
    [7, '57e194b5197ab726'],
    [42, 'e2fd24aadef782ea'],
    [7919, 'f6ecbe0bc7ecf513'],
    [123456789, 'f527faca98331532'],
    [4294967295, 'd7ed8e4bfa4eeb33'],
  ])('the ground of seed %i is as it was before there were graves', (seed, ground) => {
    expect(groundWithout(generateWorld(seed), ['soul_essence'])).toBe(ground);
  });

  // The same for round planets, from the first version that had them.
  test.each([
    [1, 'home', '8ded15c44b1059b5'],
    [1, 'frozen', '5889968a182c4a9d'],
    [4, 'home', '0f5c33eab0fa491a'],
    [4, 'frozen', '0261468095ffe8b0'],
    [10, 'home', '5cc716a9838974fd'],
    [10, 'frozen', 'b637024b0a7ffc10'],
    [999999, 'home', 'aff5543aa2352d63'],
    [999999, 'frozen', 'ebcc9cc51f7af9d0'],
  ] as const)('the ground of planet %i, %s, stays as it is', (seed, planet, ground) => {
    expect(groundWithout(generateWorld(seed, planet, 'round'), [])).toBe(ground);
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

const journeyTo = (place: number): EditableState['journey'] => ({
  place,
  system: systemAround(1, 'cinder'),
  planet: 0,
  countdown: null,
  arrived: 0,
  before: { extracted: {}, crafted: {}, consumed: {}, delivered: {}, lost: {} },
  left: null,
});

describe('saves that cannot be opened', () => {
  test('one from a newer version is not called damaged', () => {
    const text = V1.replace('"version":1', '"version":99');
    expect(() => openSave(text)).toThrow(expect.objectContaining({ problem: 'newer_version' }));
  });

  const first = (state: EditableState, type: string) => {
    const building = state.planets.home.buildings.find((entry) => entry.type === type);
    if (!building) throw new Error(`No ${type}`);
    return building;
  };
  test.each<[string, string]>([
    ['nothing', ''],
    ['another kind of text', '"hello"'],
    ['a cut-off file', V1.slice(0, V1.length / 2)],
    ['no version', V1.replace('"version":1,', '')],
    ['a negative tick', edited((state) => (state.tick = -1))],
    ['no Core', edited((state) => state.planets.home.buildings.splice(1, 1))],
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
      'technologies that cost more Insight than there was',
      V10.replace(
        /"technologies":\[[^\]]*\]/,
        `"technologies":${JSON.stringify(TECHNOLOGY_IDS.slice(0, 12))}`,
      ),
    ],
    ['a place that no journey leads to', edited((state) => (state.journey = journeyTo(9)))],
    [
      'fields out of order',
      edited((state) => {
        state.planets.home.taken = [
          [8, 1],
          [7, 1],
        ];
      }),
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

  test('a journey survives saving', () => {
    const begun = new Simulation({ seed: 5, map: 'round', rules: 'journey' });
    expect(openSave(serializeSave(begun.state, 0)).state).toEqual(begun.state);

    const later = structuredClone(begun.state) as EditableState;
    const { statistics } = later;
    statistics.lost = { iron_plate: 7 };
    later.planets.home.taken = [
      [300, 12],
      [4000, 3600],
    ];
    later.journey = {
      place: 1,
      system: systemAround(5, 'cinder', 1),
      planet: 0,
      countdown: 1200,
      arrived: 500,
      before: { ...structuredClone(statistics), extracted: { iron_ore: 9 } },
      left: { planet: 1, ticks: 500, extracted: { iron_ore: 9 }, delivered: {}, cargo: { cog: 3 } },
    };
    expect(parseSave(serializeSave(later, 0)).state).toEqual(later);
  });

  test('a good save is opened unchanged', () => {
    const { state } = new Simulation(SEED);
    expect(openSave(serializeSave(state, 0)).state).toEqual(state);
    expect(openSave(V1).state).toEqual(parseSave(V1).state);
  });
});
