import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { openSave } from '../../src/app/openSave';
import { migrate, parseSave, serializeSave } from '../../src/saves/saveGame';
import { BASIC_DEPOSITS } from '../../src/data/resources';
import type { Tile } from '../../src/shared/building';
import { TECHNOLOGY_IDS } from '../../src/shared/technology';
import { Simulation } from '../../src/simulation/simulation';
import { gridOf } from '../../src/world/grid';
import { groundIn, systemAround } from '../../src/world/system';
import { newPlanet } from '../../src/simulation/departure';
import { generateWorld, type WorldMap } from '../../src/world/generateWorld';
import { buildAcrossTheLine, landingAtTheLine, placeOn, refusedPlace } from './beltLanding';
import {
  coreOf,
  editState,
  engineOf,
  hash,
  PLENTY,
  SEED,
  ticks,
  type EditableState,
} from './factory';

const GRID = gridOf('belt');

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
/** A factory on both sides of the meeting line of a belt, reached by the journey of V9. */
const V12 = readFileSync('tests/fixtures/save-v12.json', 'utf8');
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
    state.landing = null;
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
    // Since then, corruption makes machines faster, and a Ward spreads it. So all else is compared on
    // Rime, where there is none, and the whole of it in `unchanged.test.ts`.
    const { home, frozen } = simulation.state.planets;
    expect(simulation.state.tick).toBe(state.tick);
    expect(simulation.state.research).toEqual(state.research);
    expect(frozen).toEqual(state.planets.frozen);
    const places = (buildings: typeof home.buildings) =>
      buildings.map(({ id, type, x, y }) => [id, type, x, y]);
    expect(places(home.buildings)).toEqual(places(state.planets.home.buildings));
  });

  test('the Wards of an old factory spread corruption, and that is saved like all else', () => {
    const simulation = openSave(V8_FACTORY);
    const { home } = simulation.state.planets;
    const wards = home.buildings.filter(({ type }) => type === 'ward');
    expect(wards.length).toBeGreaterThan(0);
    const before = home.corruption.length;
    ticks(simulation, 600);
    expect(home.corruption).toHaveLength(before + wards.length);
    const loaded = openSave(serializeSave(simulation.state, 0));
    expect(loaded.state).toEqual(simulation.state);
    ticks(simulation, 600);
    ticks(loaded, 600);
    expect(hash(loaded)).toBe(hash(simulation));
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
    const { state } = JSON.parse(V11) as { state: object };
    expect(simulation.state).toEqual({ ...state, landing: null });
    const { chosen, done } = simulation.state.research;
    const before = chosen && done[chosen];
    expect(before).toBeGreaterThan(0);
    ticks(simulation, 200);
    expect(chosen && simulation.state.research.done[chosen]).toBeGreaterThan(before ?? 0);
  });

  test('a factory on a belt saved by version 12 opens where it landed, and runs', () => {
    const simulation = openSave(V12);
    expect(simulation.state).toEqual((JSON.parse(V12) as { state: unknown }).state);
    expect(simulation.state).toMatchObject({
      ...{ map: 'belt', landing: { x: 2, y: 38 }, journey: { place: 1, planet: 4 } },
    });
    expect(groundWithout(simulation.world, [])).toBe('acdb1697eb3cad2a');
    const { extracted } = structuredClone(simulation.state.statistics);
    const stock = { ...coreOf(simulation).stock };
    ticks(simulation, 400);
    // Each has an Extractor, and the way of one leads across the line.
    for (const item of BASIC_DEPOSITS) {
      expect(simulation.state.statistics.extracted[item]).toBeGreaterThan(extracted[item] ?? 0);
      expect(coreOf(simulation).stock[item]).toBeGreaterThan(stock[item] ?? 0);
    }
  });

  test.each([
    ['v1', 'square', 'b85fe12ae982a8c6'],
    ['v2', 'square', 'b85fe12ae982a8c6'],
    ['v3', 'square', 'b85fe12ae982a8c6'],
    ['v4', 'square', 'b85fe12ae982a8c6'],
    ['v5', 'square', 'b85fe12ae982a8c6', '0be1e407c731a6db'],
    ['v6', 'round', '0f5c33eab0fa491a'],
    ['v7', 'round', '0f5c33eab0fa491a'],
    ['v8', 'round', '3f1811026e9f3867'],
    ['v8-factory', 'square', 'b85fe12ae982a8c6', '0be1e407c731a6db'],
    ['v9', 'square', 'b85fe12ae982a8c6'],
    ['v10', 'round', 'f81a590522503f0c'],
    ['v11', 'square', 'b85fe12ae982a8c6'],
  ])('save-%s stays on its flat map, with the ground it had', (name, map, home, rime?: string) => {
    const simulation = openSave(readFileSync(`tests/fixtures/save-${name}.json`, 'utf8'));
    expect(simulation.state).toMatchObject({ map, landing: null });
    expect(groundWithout(simulation.world, [])).toBe(home);
    const frozen = simulation.planet('frozen')?.world;
    expect(frozen && groundWithout(frozen, [])).toBe(rime);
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

describe('a game on a belt', () => {
  const landing = landingAtTheLine();
  const newGame = ({ system, planet, at } = landing) =>
    new Simulation(groundIn(system, planet, at));
  /** With its Core full, and lines of conveyors across the meeting line. */
  const playing = () => {
    const simulation = editState(newGame(), ({ planets }) => {
      for (const b of planets.home.buildings) if (b.type === 'core') b.stock = { ...PLENTY };
    });
    buildAcrossTheLine(simulation);
    ticks(simulation, 700);
    return simulation;
  };

  test('goes on after saving as if it had never stopped', () => {
    const simulation = playing();
    const { taken } = simulation.state.planets.home;
    expect(taken).toHaveLength(4);
    const loaded = openSave(serializeSave(simulation.state, 0));
    expect(loaded.state).toEqual(simulation.state);
    expect(loaded.state).toMatchObject({ map: 'belt', landing: landing.at });
    for (const game of [simulation, loaded]) ticks(game, 900);
    expect(hash(loaded)).toBe(hash(simulation));
    // And as if it had been played again from the start.
    const again = playing();
    ticks(again, 900);
    expect(hash(again)).toBe(hash(simulation));
    expect(coreOf(loaded).stock.iron_ore).toBeGreaterThan(PLENTY.iron_ore ?? 0);
  });

  /** A new game with its Engine anywhere on the Scarred planet, allowed or not. */
  const { system } = landing;
  const planet = system.planets.findIndex(({ kind }) => kind === 'scarred');
  const landedAt = (at: Tile): EditableState => {
    const { seed = 0, look = 'cinder' } = system.planets[planet] ?? {};
    const world = generateWorld(seed, 'home', 'belt', 'scarred', at);
    const state = structuredClone(newGame().state) as EditableState;
    if (state.journey) state.journey.planet = planet;
    const home = newPlanet(world, { from: 0, until: 6 }, 1, {});
    return { ...state, seed, look, landing: at, planets: { home, frozen: null } };
  };

  test('opens where the Engine could not land by the rules of today', () => {
    const at = refusedPlace({ system, planet }, 'old_corruption');
    expect(() => newGame({ system, planet, at })).toThrow('old_corruption');
    const state = landedAt(at);
    const simulation = openSave(serializeSave(state, 0));
    expect(simulation.state).toEqual(state);
    ticks(simulation, 10);
    expect(engineOf(simulation)).toMatchObject({ x: GRID.column(at.x - 4), y: at.y - 4 });
  });

  const good = placeOn(system, planet);
  const withSeen = (width: number, height: number) => {
    const state = landedAt(good);
    state.planets.home.seen = Array.from({ length: height }, () => '0'.repeat(width));
    return state;
  };
  const withCorruptionAt = (x: number) => {
    const state = landedAt(good);
    state.planets.home.corruption.push({ x, y: 125, reach: 600 });
    return state;
  };
  const withConveyorAt = (x: number) => {
    const state = structuredClone(playing().state) as EditableState;
    const conveyor = state.planets.home.buildings.find((b) => b.type === 'conveyor' && b.x === 0);
    if (!conveyor) throw new Error('No conveyor in the first column');
    conveyor.x = x;
    return state;
  };
  const linked = () => {
    const state = landedAt(good);
    for (const b of state.planets.home.buildings) if (b.type === 'engine') b.until = 15;
    return { ...state, journey: null };
  };
  const onFlat = () => ({ ...structuredClone(parseSave(V1).state), landing: { x: 128, y: 62 } });

  test.each<[string, () => EditableState | Simulation['state'], string]>([
    ['no landing', () => ({ ...landedAt(good), landing: null }), 'only there'],
    ['a landing on a flat map', onFlat, 'only there'],
    [
      'an Engine beside its landing',
      () => ({ ...landedAt(good), landing: { x: GRID.column(good.x + 1), y: good.y } }),
      'does not stand where it landed',
    ],
    [
      'another name for the column of the landing',
      () => ({ ...landedAt(good), landing: { x: good.x + 384, y: good.y } }),
      'No journey lands there',
    ],
    ['a landing too far north', () => landedAt({ x: good.x, y: 26 }), 'near a pole'],
    ['a landing too far south', () => landedAt({ x: good.x, y: 97 }), 'near a pole'],
    ['another name for the column of a building', () => withConveyorAt(384), 'another name'],
    ['another name for the column of corruption', () => withCorruptionAt(768), 'another name'],
    ['what was seen of a flat map', () => withSeen(64, 256), 'fit the map'],
    ['rows that are too short', () => withSeen(64, 124), 'fit the map'],
    ['too few rows', () => withSeen(96, 123), 'fit the map'],
    ['linked rules', linked, 'No journey lands there'],
  ])('with %s counts as damaged', (_, make, why) => {
    const cause = expect.objectContaining({ message: expect.stringContaining(why) as string });
    expect(() => openSave(serializeSave(make(), 0))).toThrow(
      expect.objectContaining({ problem: 'damaged', cause }),
    );
  });

  test.each<[string, () => EditableState]>([
    ['in the first row', () => landedAt({ x: good.x, y: 27 })],
    ['in the last row', () => landedAt({ x: good.x, y: 96 })],
    ['with corruption in the last half column', () => withCorruptionAt(767)],
    ['with a building in the first column', () => withConveyorAt(0)],
    ['with rows of the right size', () => withSeen(96, 124)],
  ])('opens %s', (_, make) => {
    expect(() => openSave(serializeSave(make(), 0))).not.toThrow();
  });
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
