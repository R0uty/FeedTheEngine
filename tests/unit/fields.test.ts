import { describe, expect, test } from 'vitest';
import { GameLoop } from '../../src/app/gameLoop';
import { openSave } from '../../src/app/openSave';
import { FIELD } from '../../src/data/journey';
import { Tools } from '../../src/game/tools';
import { serializeSave } from '../../src/saves/saveGame';
import type { HudModel } from '../../src/shared/hud';
import { Simulation } from '../../src/simulation/simulation';
import { FieldMap } from '../../src/world/fields';
import { generateWorld } from '../../src/world/generateWorld';
import {
  ALL_SEEN,
  at,
  build,
  editState,
  expectAccountsToBalance,
  hash,
  line,
  machine,
  machineAt,
  PLENTY,
  run,
  sandbox,
  SEED,
  ticks,
  type EditableState,
} from './factory';

/** The iron field by the start of the square map: 39 tiles, the first of them at 130, 105. */
const IRON = 105 * 256 + 130;
const HOLDS = 39 * FIELD.perTile;
/** Room for six Extractors on it. */
const SIX = [
  [129, 106],
  [131, 106],
  [133, 106],
  [128, 108],
  [130, 108],
  [132, 108],
] as const;

/** A journey on the square map, with all of it in sight and a Core that can pay for anything. */
const journey = (edit: (state: EditableState) => void = () => undefined) =>
  editState(new Simulation({ seed: SEED, map: 'square', rules: 'journey' }), (state) => {
    state.planets.home.seen = ALL_SEEN;
    for (const building of state.planets.home.buildings)
      if (building.type === 'core') building.stock = { ...PLENTY };
    edit(state);
  });

/** The iron field holds only so much more. */
const withIron = (left: number) =>
  journey((state) => {
    state.planets.home.taken = [[IRON, HOLDS - left]];
  });

const levelAt = (simulation: Simulation, x: number, y: number) =>
  simulation.planet('home')?.fields?.level(x, y);
const taken = (simulation: Simulation) => simulation.state.planets.home.taken;
const extracted = (simulation: Simulation) => simulation.state.statistics.extracted.iron_ore ?? 0;

/** An Extractor with a conveyor that is too long to fill up. */
function drill(simulation: Simulation): void {
  build(simulation, machine('extractor', 128, 109), ...line([129, 111], [129, 121]));
}

/** How many ticks pass between the next two pieces of ore. */
function ticksPerOre(simulation: Simulation): number {
  const next = () => {
    const before = extracted(simulation);
    for (let i = 1; i <= 1000; i++) {
      simulation.tick();
      if (extracted(simulation) > before) return i;
    }
    throw new Error('No ore');
  };
  next();
  return next();
}

describe('the fields of a map', () => {
  test('tiles that touch are one field, and every deposit tile is in one', () => {
    for (const planet of ['home', 'frozen'] as const)
      for (const seed of [1, 2, 3, 4, 5]) {
        const world = generateWorld(seed, planet, 'round');
        const fields = new FieldMap(world);
        let deposits = 0;
        for (let y = 0; y < world.grid.height; y++)
          for (let x = 0; x < world.grid.width; x++) {
            const item = world.depositAt(x, y);
            const field = fields.at(x, y);
            expect(field?.item ?? null).toBe(item);
            if (!field) continue;
            deposits += 1;
            expect(field.key).toBeLessThanOrEqual(y * world.grid.width + x);
            if (world.depositAt(x + 1, y) === item) expect(fields.at(x + 1, y)).toBe(field);
            if (world.depositAt(x, y + 1) === item) expect(fields.at(x, y + 1)).toBe(field);
          }
        expect(deposits).toBeGreaterThan(0);
        expect(fields.all.reduce((sum, { tiles }) => sum + tiles, 0)).toBe(deposits);
        const keys = fields.all.map(({ key }) => key);
        expect(keys).toEqual([...new Set(keys)].sort((a, b) => a - b));
        for (const { key, item } of fields.all)
          expect(world.depositAt(key % world.grid.width, Math.floor(key / world.grid.width))).toBe(
            item,
          );
      }
  });

  test('a field ends at the edge of the map and where nothing lies', () => {
    const fields = new FieldMap(generateWorld(SEED, 'home', 'square'));
    expect(fields.at(130, 105)).toMatchObject({ key: IRON, item: 'iron_ore', tiles: 39 });
    for (const [x, y] of [
      [120, 120],
      [-1, 5],
      [256, 5],
      [5, -1],
      [5, 256],
    ] as const)
      expect(fields.at(x, y)).toBeNull();
  });
});

describe('extraction in a journey', () => {
  test('an extractor takes from its field', () => {
    const simulation = journey();
    drill(simulation);
    expect(levelAt(simulation, 128, 109)).toEqual({ item: 'iron_ore', left: HOLDS, holds: HOLDS });
    expect(taken(simulation)).toEqual([]);
    ticks(simulation, 41);
    expect(extracted(simulation)).toBe(1);
    expect(levelAt(simulation, 134, 106)).toMatchObject({ left: HOLDS - 1, holds: HOLDS });
    expect(taken(simulation)).toEqual([[IRON, 1]]);
  });

  test('what was taken is kept in ascending order of the fields', () => {
    const simulation = journey();
    build(simulation, machine('extractor', 148, 131)); // copper, further south
    ticks(simulation, 41);
    drill(simulation);
    build(simulation, machine('extractor', 125, 148)); // coal
    ticks(simulation, 41);
    const keys = taken(simulation).map(([key]) => key);
    expect(keys).toHaveLength(3);
    expect(keys).toEqual(keys.toSorted((a, b) => a - b));
    expect(taken(simulation).map(([, count]) => count)).toEqual([1, 2, 1]);
    expect(() => openSave(serializeSave(simulation.state, 0))).not.toThrow();
  });

  test('a field that is empty gives a tenth', () => {
    const simulation = withIron(3);
    drill(simulation);
    expect(ticksPerOre(simulation)).toBe(40);
    ticks(simulation, 40);
    expect(levelAt(simulation, 128, 109)?.left).toBe(0);
    expect(ticksPerOre(simulation)).toBe(400);
    expect(taken(simulation)).toEqual([[IRON, HOLDS]]);
    expect(extracted(simulation)).toBe(5);
    expectAccountsToBalance(simulation, PLENTY);
  });

  test('it is a tenth of whatever the speed is, and never nothing', () => {
    const workOn = (left: number, reach: number) => {
      const simulation = editState(withIron(left), (state) => {
        state.technologies = ['sharper_drills'];
        // Too far gone to recede within two ticks.
        if (reach) state.planets.home.corruption = [{ x: 258, y: 220, reach }];
      });
      drill(simulation);
      ticks(simulation, 2);
      return machineAt(simulation, 128, 109).progress;
    };
    expect([workOn(9, 0), workOn(0, 0)]).toEqual([1500, 150]);
    expect([workOn(9, 6000), workOn(0, 6000)]).toEqual([2250, 225]);
  });

  test('a machine with hardly any power still gets somewhere', () => {
    const { all } = new FieldMap(generateWorld(SEED, 'home', 'square'));
    const start = journey((state) => {
      state.planets.home.taken = all.map(({ key, tiles }) => [key, tiles * FIELD.perTile]);
      for (const b of state.planets.home.buildings) if (b.type === 'engine') b.stage = 5;
    });
    build(
      start,
      machine('deep_extractor', 177, 130),
      { type: 'power_pole', x: 176, y: 129, rotation: 0 },
      { type: 'generator', x: 174, y: 127, rotation: 0 },
    );
    const simulation = editState(start, (state) => {
      for (const b of state.planets.home.buildings)
        // One joule for each two hundred that it needs.
        if (b.type === 'generator') b.energy = 75;
    });
    ticks(simulation, 2);
    expect(machineAt(simulation, 177, 130).progress).toBe(1);
  });

  test('the last ore is shared without loss', () => {
    const simulation = withIron(3);
    build(simulation, ...SIX.map(([x, y]) => machine('extractor', x, y)));
    ticks(simulation, 1);
    ticks(simulation, 40);
    expect(extracted(simulation)).toBe(6);
    expect(taken(simulation)).toEqual([[IRON, HOLDS]]);
    expectAccountsToBalance(simulation, PLENTY);
    ticks(simulation, 1);
    for (const [x, y] of SIX) expect(machineAt(simulation, x, y).progress).toBe(100);
  });

  test('a Maw takes what it devours, and an empty field slows it as well', () => {
    const start = journey((state) => {
      if (state.journey) state.journey.place = 1;
      for (const b of state.planets.home.buildings)
        if (b.type === 'engine') Object.assign(b, { stage: 12, from: 6, until: 12 });
      state.planets.home.taken = [[IRON, HOLDS - 8]];
    });
    build(start, machine('maw', 129, 106));
    const simulation = editState(start, (state) => {
      for (const b of state.planets.home.buildings)
        if ('feed' in b && b.feed) b.feed.items = { refined_essence: 2 };
    });
    ticks(simulation, 41);
    expect(taken(simulation)).toEqual([[IRON, HOLDS - 3]]);
    ticks(simulation, 40);
    expect(extracted(simulation)).toBe(10);
    expect(taken(simulation)).toEqual([[IRON, HOLDS]]);
    Object.assign(at(simulation, 129, 106), { output: {} });
    ticks(simulation, 2);
    expect(machineAt(simulation, 129, 106).progress).toBe(100);
    expect(simulation.inspect(at(simulation, 129, 106).id)).toMatchObject({
      status: 'exhausted',
      field: { item: 'iron_ore', left: 0, holds: HOLDS },
    });
  });

  test('other machines do not mind what lies below them', () => {
    const start = withIron(0);
    build(start, machine('furnace', 129, 106));
    const simulation = editState(start, (state) => {
      for (const b of state.planets.home.buildings)
        if (b.type === 'furnace')
          Object.assign(b, { recipeId: 'smelt_iron_plate', input: { iron_ore: 2 } });
    });
    ticks(simulation, 41);
    expect(machineAt(simulation, 129, 106).output).toEqual({ iron_plate: 1 });
    expect(simulation.inspect(at(simulation, 129, 106).id)).toMatchObject({
      status: 'working',
      field: null,
    });
    expect(taken(simulation)).toEqual([[IRON, HOLDS]]);
  });

  test('demolishing brings nothing back', () => {
    const simulation = journey();
    drill(simulation);
    ticks(simulation, 90);
    const before = levelAt(simulation, 128, 109);
    expect(before?.left).toBe(HOLDS - 2);
    run(simulation, { type: 'remove_building', id: at(simulation, 128, 109).id });
    expect(levelAt(simulation, 128, 109)).toEqual(before);
    build(simulation, machine('extractor', 128, 109));
    expect(levelAt(simulation, 128, 109)).toEqual(before);
    expectAccountsToBalance(simulation, PLENTY);
  });

  test('saving while a field runs out changes nothing', () => {
    const simulation = withIron(5);
    drill(simulation);
    build(simulation, machine('extractor', 131, 106));
    ticks(simulation, 70);
    const again = openSave(serializeSave(simulation.state, 0));
    ticks(simulation, 1000);
    ticks(again, 1000);
    expect(taken(simulation)).toEqual([[IRON, HOLDS]]);
    expect(hash(again)).toBe(hash(simulation));
  });

  test.each([
    ['a field that is none', [IRON + 1, 5]],
    ['more than a field holds', [IRON, HOLDS + 1]],
  ] as const)('a save that took from %s counts as damage', (_, entry) => {
    const { state } = journey();
    const text = serializeSave(
      { ...state, planets: { ...state.planets, home: { ...state.planets.home, taken: [entry] } } },
      0,
    );
    expect(() => openSave(text)).toThrow(expect.objectContaining({ problem: 'damaged' }));
  });
});

test('linked games never run out', () => {
  const simulation = sandbox();
  expect(simulation.planet('home')?.fields).toBeNull();
  build(simulation, ...SIX.map(([x, y]) => machine('extractor', x, y)));
  while (extracted(simulation) < 5000) {
    ticks(simulation, 40);
    for (const [x, y] of SIX) Object.assign(at(simulation, x, y), { output: {} });
  }
  expect(taken(simulation)).toEqual([]);
  const before = extracted(simulation);
  ticks(simulation, 40);
  expect(extracted(simulation)).toBe(before + 6);
  expect(simulation.inspect(at(simulation, 129, 106).id)).toMatchObject({
    status: 'working',
    field: null,
  });
});

describe('what the player is told', () => {
  test('the inspector shows the field and says when it is exhausted', () => {
    const simulation = withIron(1);
    drill(simulation);
    const inspect = () => simulation.inspect(at(simulation, 128, 109).id);
    ticks(simulation, 40);
    expect(inspect()).toMatchObject({ status: 'working', field: { left: 1, holds: HOLDS } });
    ticks(simulation, 1);
    expect(inspect()).toMatchObject({ status: 'exhausted', field: { left: 0, holds: HOLDS } });
    run(simulation, { type: 'set_enabled', id: at(simulation, 128, 109).id, enabled: false });
    expect(inspect()).toMatchObject({ status: 'disabled' });
  });

  test('the search prefers a field with something left', () => {
    const search = (simulation: Simulation) =>
      simulation.planet('home')?.search('iron_ore', 'extractor');
    expect(search(journey())).toEqual({ kind: 'here', at: { x: 131, y: 108 } });
    const simulation = withIron(1);
    expect(search(simulation)).toEqual({ kind: 'here', at: { x: 131, y: 108 } });
    drill(simulation);
    ticks(simulation, 40);
    expect(search(simulation)).toEqual({ kind: 'here', at: { x: 131, y: 108 } });
    // Without anything built in between.
    ticks(simulation, 1);
    const other = search(simulation);
    if (other?.kind !== 'here') throw new Error('Nothing found');
    expect(levelAt(simulation, other.at.x, other.at.y)).toMatchObject({ item: 'iron_ore' });
    expect(levelAt(simulation, other.at.x, other.at.y)?.left).toBeGreaterThan(0);
  });

  test('the search takes an empty field rather than none', () => {
    const { all } = new FieldMap(generateWorld(SEED, 'home', 'square'));
    const simulation = journey((state) => {
      state.planets.home.taken = all.map(({ key, tiles }) => [key, tiles * FIELD.perTile]);
    });
    expect(simulation.planet('home')?.search('iron_ore', 'extractor')).toEqual({
      kind: 'here',
      at: { x: 131, y: 108 },
    });
  });

  test('the pointer shows a field that was seen, and no other', () => {
    const { seen } = new Simulation({ seed: SEED, map: 'square' }).state.planets.home;
    const simulation = editState(withIron(1240), (state) => (state.planets.home.seen = [...seen]));
    const tools = new Tools(simulation, () => undefined);
    const published: HudModel[] = [];
    const loop = new GameLoop(
      simulation,
      () => null,
      (hud) => published.push(hud),
      () => 'home',
      () => tools.pointedField,
    );
    const pointAt = (x: number, y: number) => {
      tools.hover({ x, y });
      loop.publishNow();
      return published.at(-1)?.pointedField;
    };
    expect(pointAt(131, 108)).toEqual({ item: 'iron_ore', left: 1240, holds: HOLDS });
    expect(pointAt(125, 120)).toBeNull();
    expect(simulation.world.depositAt(178, 131)).toBe('crystal');
    expect(simulation.isSeen(178, 131)).toBe(false);
    expect(pointAt(178, 131)).toBeNull();
    tools.hover(null);
    expect(tools.pointedField).toBeNull();
  });

  test('a field that is worked does not make the tools publish', () => {
    const simulation = journey();
    drill(simulation);
    let published = 0;
    const tools = new Tools(simulation, () => (published += 1));
    tools.hover({ x: 131, y: 108 });
    const before = published;
    for (let i = 0; i < 200; i++) {
      simulation.tick();
      tools.refresh();
    }
    expect(extracted(simulation)).toBeGreaterThan(2);
    expect(published).toBe(before);
  });
});
