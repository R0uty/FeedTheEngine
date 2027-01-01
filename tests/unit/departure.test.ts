import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { openSave } from '../../src/app/openSave';
import { COUNTDOWN_TICKS, GATE, PLACES, STARTER_KIT } from '../../src/data/journey';
import { isBuildingOpen, isRecipeOpen } from '../../src/data/progression';
import { RECIPES } from '../../src/data/recipes';
import { migrate, serializeSave } from '../../src/saves/saveGame';
import { BUILDABLE_TYPES } from '../../src/shared/building';
import { addItems, itemEntries, type ItemCounts, type ItemId } from '../../src/shared/items';
import type { StarSystem } from '../../src/shared/planet';
import { depart } from '../../src/simulation/departure';
import { Simulation, type Command, type CommandResult } from '../../src/simulation/simulation';
import { lookOf } from '../../src/world/character';
import { footprint } from '../../src/world/placement';
import { LANDING_SAMPLE } from '../../src/world/landing';
import { firstSight } from '../../src/world/sight';
import { nextNumber } from '../../src/world/system';
import { choose, placeOn, refusedPlace } from './beltLanding';
import {
  arriveOnRound,
  build,
  coreOf,
  editState,
  engineOf,
  expectAccountsToBalance,
  hash,
  leaveFor,
  PLENTY,
  run,
  ticks,
  tickUntil,
  type EditableState,
  sandbox,
} from './factory';
import { beside, corrupted, gateAt, gateOf, place, withGate } from './gateSite';

const CARGO: ItemCounts = { coal: 7, fettered_core: 3 };

const sum = (...all: Readonly<ItemCounts>[]): ItemCounts => {
  const counts: ItemCounts = {};
  for (const [item, count] of all.flatMap(itemEntries)) addItems(counts, item, count);
  return counts;
};

/** With a Gate that is built up and holds some cargo, and a conveyor into it. */
function ready(stock: ItemCounts = PLENTY) {
  const { simulation, site } = withGate();
  const [north] = beside(site);
  build(simulation, { type: 'conveyor', ...north });
  const loaded = editState(simulation, (state) => {
    for (const b of state.planets.home.buildings) {
      if (b.type === 'gate') Object.assign(b, { built: { ...GATE.cost }, cargo: { ...CARGO } });
      if (b.type === 'core') b.stock = { ...stock };
    }
  });
  return { simulation: loaded, north };
}

const goodPlaceOn = ({ state: { journey } }: Simulation, planet: number) =>
  placeOn(journey?.system as StarSystem, planet);

const overload = (simulation: Simulation) => run(simulation, { type: 'overload' });

/** One in which the countdown has so many ticks left. */
function leavingIn(left: number, simulation = ready().simulation): Simulation {
  expect(overload(simulation)).toEqual({ ok: true });
  ticks(simulation, COUNTDOWN_TICKS - left);
  expect(simulation.departure.countdown).toBe(left);
  return simulation;
}

function landed(simulation = ready().simulation): Simulation {
  leaveFor(leavingIn(0, simulation), 1);
  expect(simulation.state.journey?.place).toBe(1);
  return simulation;
}

/** An item at the start of the conveyor into the Gate or at its end. */
const withItem = (
  simulation: Simulation,
  at: { x: number; y: number },
  item: ItemId,
  pos: number,
) =>
  editState(simulation, (state) => {
    for (const b of state.planets.home.buildings)
      if (b.type === 'conveyor' && b.x === at.x && b.y === at.y) b.items = [{ item, pos, from: 0 }];
  });

/** With one of everything that can hold items, at work. Returns what there was at the start, too. */
function busy() {
  const { simulation: empty } = ready();
  const isFree = (x: number, y: number) => {
    const check = empty.checkPlacements(
      Array.from({ length: 16 * 9 }, (_, i) => ({
        type: 'conveyor' as const,
        x: x + (i % 16),
        y: y + Math.floor(i / 16),
        rotation: 0 as const,
      })),
    );
    return check.ok;
  };
  const corner = Array.from({ length: 60 * 60 }, (_, i) => ({
    x: 98 + (i % 60),
    y: 98 + Math.floor(i / 60),
  })).find(({ x, y }) => isFree(x, y));
  if (!corner) throw new Error('No room');
  const at = (x: number, y: number) => ({
    x: corner.x + x,
    y: corner.y + y,
    rotation: 0 as const,
  });
  // All buildings are open for a moment.
  const open = (simulation: Simulation, stage: number) =>
    editState(simulation, (state) => {
      for (const b of state.planets.home.buildings) if (b.type === 'engine') b.stage = stage;
    });
  const built = open(empty, 12);
  // What a sandbox knows.
  const knowing = editState(built, (state) => {
    state.technologies = ['storage'];
  });
  build(
    knowing,
    { type: 'demon_forge', ...at(0, 0) },
    { type: 'furnace', ...at(7, 0) },
    { type: 'generator', ...at(10, 0) },
    { type: 'storage', ...at(7, 3) },
    { type: 'splitter', ...at(10, 4) },
    { type: 'junction', ...at(12, 4) },
    { type: 'conveyor', ...at(7, 7) },
  );
  const put: ItemCounts[] = [];
  const holding = (counts: ItemCounts) => {
    put.push(counts);
    return { ...counts };
  };
  const simulation = editState(open(knowing, 6), (state) => {
    for (const b of state.planets.home.buildings) {
      if (b.type === 'demon_forge') {
        b.recipeId = 'smelt_steel_from_ore';
        b.input = holding({ iron_ore: 7, coal: 9 });
        b.feed = { items: holding({ refined_essence: 2 }), left: 0 };
      }
      if (b.type === 'furnace') {
        Object.assign(b, { recipeId: 'smelt_iron_plate', crafting: true, enabled: false });
        put.push({ iron_ore: 1 });
        b.input = holding({ iron_ore: 1 });
        b.output = holding({ iron_plate: 1 });
      }
      if (b.type === 'generator') Object.assign(b, { fuel: holding({ coal: 2 }), energy: 500 });
      if (b.type === 'storage') {
        b.items = ['cog', 'relay', 'cog'];
        put.push({ cog: 2, relay: 1 });
      }
      if (b.type === 'splitter') {
        b.item = 'stone';
        put.push({ stone: 1 });
      }
      if (b.type === 'junction') {
        b.lanes = [{ item: 'crystal', direction: 0 }, null];
        put.push({ crystal: 1 });
      }
      if (b.type === 'conveyor' && b.y === corner.y + 7) {
        b.items = [{ item: 'soulsteel', pos: 256, from: 0 }];
        put.push({ soulsteel: 1 });
      }
    }
  });
  // The conveyor into the Gate cost a plate before the Core was filled anew.
  const start = sum(PLENTY, { iron_plate: 1 }, GATE.cost, CARGO, ...put);
  return { simulation, start };
}

describe('overloading the Engine', () => {
  test('is refused without a built Gate, without the kit, twice, and on the last place', () => {
    const refused = (simulation: Simulation, reason: string) => {
      const before = hash(simulation);
      expect(simulation.departure.problem).toBe(reason);
      expect(overload(simulation)).toEqual({ ok: false, reason });
      expect(hash(simulation)).toBe(before);
    };
    refused(corrupted(), 'no_gate');
    refused(withGate().simulation, 'no_gate');
    for (const [item, count] of itemEntries(STARTER_KIT))
      refused(ready({ ...STARTER_KIT, [item]: count - 1 }).simulation, 'cannot_afford');

    const { simulation } = ready(STARTER_KIT);
    expect(simulation.departure).toEqual({ problem: null, countdown: null });
    expect(overload(simulation)).toEqual({ ok: true });
    expect(simulation.departure).toEqual({ problem: 'already_leaving', countdown: 1200 });
    refused(simulation, 'already_leaving');

    const last = editState(ready().simulation, (state) => {
      if (state.journey) state.journey.place = PLACES.length - 1;
    });
    refused(last, 'last_place');
    refused(new Simulation({ seed: 5, map: 'round' }), 'last_place');
  });

  test('moves the kit from the Core into the Gate', () => {
    const { simulation } = ready(sum(STARTER_KIT, { stone: 5 }));
    overload(simulation);
    expect(gateOf(simulation)).toMatchObject({ kit: STARTER_KIT, cargo: CARGO });
    expect(itemEntries(coreOf(simulation).stock)).toEqual([['stone', 5]]);
  });

  test('pausing stops the countdown', () => {
    const { simulation } = ready();
    overload(simulation);
    for (let i = 0; i < 100; i++) simulation.applyCommands();
    expect(simulation.departure.countdown).toBe(1200);
    simulation.tick();
    expect(simulation.departure.countdown).toBe(1199);
  });

  test('from then on the Gate cannot be demolished, but other buildings can', () => {
    const { simulation, north } = ready();
    const remove = (id: number) => run(simulation, { type: 'remove_building', id });
    const belt = simulation.buildingAt(north.x, north.y);
    overload(simulation);
    expect(remove(gateOf(simulation).id)).toEqual({ ok: false, reason: 'not_removable' });
    expect(gateOf(simulation).kit).toEqual(STARTER_KIT);
    expect(remove(belt?.id ?? 0)).toEqual({ ok: true });
  });
});

describe('leaving', () => {
  test('waits at 0 for the choice of a planet, which takes a tick', () => {
    const simulation = leavingIn(1);
    expect(simulation.isLeaving).toBe(false);
    simulation.tick();
    expect(simulation.isLeaving).toBe(true);
    const waiting = hash(simulation);
    for (let i = 0; i < 50; i++) simulation.tick();
    expect(hash(simulation)).toBe(waiting);
    expect(simulation.state.journey?.place).toBe(0);
    leaveFor(simulation, 1);
    expect(simulation.isLeaving).toBe(false);
    expect(simulation.state.journey?.place).toBe(1);
    expect(simulation.state.tick).toBe(1201);
    expect(simulation.departure).toEqual({ problem: 'last_place', countdown: null });
  });

  test('is worked out without touching the state, and is what the choice does', () => {
    const simulation = leavingIn(0, busy().simulation);
    const before = structuredClone(simulation.state);
    const next = depart(simulation.state, 1, goodPlaceOn(simulation, 1));
    expect(simulation.state).toEqual(before);
    leaveFor(simulation, 1);
    expect(next).toEqual(simulation.state);
    expect(hash(new Simulation(next))).toBe(hash(simulation));
  });

  test('leads to the planet that was chosen, and to no other', () => {
    const at = { x: 5, y: 62 };
    const choose = (simulation: Simulation, planet: number) =>
      run(simulation, { type: 'choose_planet', planet, at });
    const early = leavingIn(5);
    expect(choose(early, 1)).toEqual({ ok: false, reason: 'not_leaving' });
    const simulation = leavingIn(0);
    const { journey } = simulation.state;
    const waiting = hash(simulation);
    for (const planet of [-1, 6, 0.5])
      expect(choose(simulation, planet)).toEqual({ ok: false, reason: 'not_a_planet' });
    expect(choose(simulation, 0)).toEqual({ ok: false, reason: 'planet_gone' });
    expect(hash(simulation)).toBe(waiting);

    const chosen = journey?.system.planets.findIndex(({ kind }) => kind === 'crystal') ?? -1;
    const planet = structuredClone(journey?.system.planets[chosen]);
    leaveFor(simulation, chosen);
    const { state, world } = simulation;
    expect(state.seed).toBe(planet?.seed);
    expect(state.look).toBe(planet?.look);
    expect(world.kind).toBe('crystal');
    expect(world.distantDeposits.crystal).toHaveLength(8);
    expect(state.journey?.planet).toBe(chosen);
    expect(state.journey?.system.planets.map(({ isGone }) => isGone)).toEqual(
      [0, 1, 2, 3, 4, 5].map((i) => i === 0),
    );
    // Also from a save.
    expect(hash(openSave(serializeSave(state, 0)))).toBe(hash(simulation));
  });

  test('the kit is safe', () => {
    const { simulation } = ready(sum(STARTER_KIT, { iron_plate: 3 }));
    overload(simulation);
    const spend = () => {
      for (let x = 100; x < 156; x++)
        for (let y = 100; y < 156; y++)
          if (simulation.checkPlacements([{ type: 'conveyor', x, y, rotation: 0 }]).ok)
            place(simulation, { type: 'conveyor', x, y, rotation: 0 });
    };
    spend();
    expect(itemEntries(coreOf(simulation).stock)).toEqual([]);
    ticks(simulation, 1201);
    expect(itemEntries(coreOf(simulation).stock)).toEqual(itemEntries(sum(STARTER_KIT, CARGO)));
  });

  test('the Gate takes cargo until the end', () => {
    const { simulation, north } = ready();
    const last = leavingIn(1, simulation);
    const arrives = withItem(last, north, 'cog', 240);
    const late = withItem(last, north, 'cog', 0);
    ticks(arrives, 2);
    ticks(late, 2);
    expect(arrives.state.journey?.left?.cargo).toEqual({ ...CARGO, cog: 1 });
    expect(coreOf(arrives).stock.cog).toBe((STARTER_KIT.cog ?? 0) + 1);
    expect(late.state.journey?.left?.cargo).toEqual(CARGO);
    expect(coreOf(late).stock.cog).toBe(STARTER_KIT.cog);
    expect((late.state.statistics.lost.cog ?? 0) - (arrives.state.statistics.lost.cog ?? 0)).toBe(
      1,
    );
  });

  test('what the planet gave', () => {
    const simulation = editState(ready().simulation, (state) => {
      state.tick = 5000;
      state.statistics.extracted = { iron_ore: 900, coal: 40 };
      state.statistics.delivered = { cog: 70, steel: 5 };
      if (!state.journey) return;
      state.journey.arrived = 3000;
      state.journey.before.extracted = { iron_ore: 300, coal: 40 };
      state.journey.before.delivered = { cog: 20 };
    });
    landed(simulation);
    expect(simulation.state.journey?.left).toEqual({
      planet: 0,
      ticks: 5000 + 1201 - 3000,
      extracted: { iron_ore: 600 },
      delivered: { cog: 50, steel: 5 },
      cargo: CARGO,
    });
    expect(simulation.state.journey?.arrived).toBe(5000 + 1201);
    expect(simulation.state.statistics.extracted).toEqual({ iron_ore: 900, coal: 40 });
  });

  test('the next planet', () => {
    const { simulation } = busy();
    const { nextId, seed } = simulation.state;
    landed(simulation);
    const { state, progress, world } = simulation;
    expect(state).toMatchObject({ map: 'belt', seed: nextNumber(seed), nextId: nextId + 2 });
    expect(state.landing).toEqual(world.start);
    expect(state.look).toBe(lookOf(state.seed));
    expect(state.planets.frozen).toBeNull();
    const { buildings, corruption, taken, seen } = state.planets.home;
    expect(buildings.map(({ id, type }) => [id, type])).toEqual([
      [nextId, 'engine'],
      [nextId + 1, 'core'],
    ]);
    expect(engineOf(simulation)).toMatchObject({
      ...world.engineSite,
      stage: 6,
      from: 6,
      until: 12,
      delivered: {},
      totals: {},
    });
    expect(coreOf(simulation)).toMatchObject(world.coreSite);
    expect([corruption, taken]).toEqual([[], []]);
    expect(seen).toEqual(firstSight([], world));
    expect(state.technologies).toEqual(['storage']);
    expect(simulation.engineProgress).toMatchObject({ stage: 6, place: 1 });
    expect(simulation.rates).toEqual([]);

    const before = { ...progress, place: 0 };
    const open = BUILDABLE_TYPES.filter((type) => isBuildingOpen(type, before));
    expect(open).toContain('gate');
    expect(BUILDABLE_TYPES.filter((type) => isBuildingOpen(type, progress))).toEqual(
      open.filter((type) => type !== 'gate'),
    );
    const recipes = Object.keys(RECIPES);
    expect(recipes.filter((id) => isRecipeOpen(id, progress))).toEqual(
      recipes.filter((id) => isRecipeOpen(id, before)),
    );
  });

  test('the factory of the old planet is gone, and the new one can be built on', () => {
    const { simulation, north } = ready();
    const belt = simulation.buildingAt(north.x, north.y)?.id ?? 0;
    landed(simulation);
    expect(simulation.buildingById(belt)).toBeUndefined();
    expect(simulation.inspect(belt)).toBeNull();
    const { x = 0, y = 0 } = simulation.world.startDeposits.iron_ore ?? {};
    build(simulation, { type: 'extractor', x, y, rotation: 0 });
    tickUntil(simulation, () => simulation.state.planets.home.taken.length > 0);
    // Only what happened here: nothing was used up yet.
    ticks(simulation, 20);
    expect(simulation.rates.map(({ item }) => item)).toEqual(['iron_ore']);
  });

  test('is the same for the same game', () => {
    const [one, other] = [busy(), busy()].map(({ simulation }) => landed(simulation));
    if (!one || !other) throw new Error('No games');
    ticks(one, 300);
    ticks(other, 300);
    expect(hash(one)).toBe(hash(other));
  });

  test('the number of the next planet can be typed in and is another one', () => {
    const numbers = Array.from({ length: 10_000 }, (_, i) => i + 1);
    for (const seed of [...numbers, 999_999, 4_294_967_295, 0]) {
      const next = nextNumber(seed);
      if (!Number.isInteger(next) || next < 1 || next > 999_999 || next === seed)
        throw new Error(`${seed} leads to ${next}`);
    }
    expect(new Set(numbers.map(nextNumber)).size).toBeGreaterThan(9900);
  });

  test('nothing vanishes unseen', () => {
    const { simulation, start } = busy();
    expectAccountsToBalance(simulation, start);
    overload(simulation);
    expectAccountsToBalance(simulation, start);
    for (let i = 0; i < 12; i++) {
      ticks(simulation, 100);
      expectAccountsToBalance(simulation, start);
    }
    // It did work: two crafts of three ore each, for which it ate a piece.
    const { consumed } = simulation.state.statistics;
    expect(consumed).toMatchObject({ iron_ore: 6, coal: 2, refined_essence: 1 });
    expect(simulation.state.statistics.lost).toEqual({});
    leaveFor(simulation, 1);
    expectAccountsToBalance(simulation, start);
    const { lost } = simulation.state.statistics;
    // Two in work and in the input of the Furnace, one left in the Demon Forge.
    expect(lost).toMatchObject({ soulsteel: 1_000_001, crystal: 1_000_001, resonator: 1_000_100 });
    expect(lost.iron_ore).toBe(1_000_003);
    expect(lost.refined_essence).toBe(1_000_001);
    ticks(simulation, 100);
    expectAccountsToBalance(simulation, start);
  });

  test('what was written down of it does not change while the next planet is played', () => {
    const simulation = landed();
    const { before, left } = structuredClone(simulation.state.journey) ?? {};
    expect(before).toEqual(simulation.state.statistics);
    const { x = 0, y = 0 } = simulation.world.startDeposits.iron_ore ?? {};
    build(simulation, { type: 'extractor', x, y, rotation: 0 });
    ticks(simulation, 200);
    expect(simulation.state.statistics).not.toEqual(before);
    expect(simulation.state.journey).toMatchObject({ before, left });
    expect(simulation.state.journey?.before).toEqual(before);
    expect(simulation.state.journey?.left).toEqual(left);
  });
});

describe('a departure onto a belt', () => {
  /** At the end of a journey on a round map, and a good place on the Scarred planet. */
  const atTheEnd = () => {
    const simulation = leavingIn(0);
    const system = structuredClone(simulation.state.journey?.system) as StarSystem;
    const planet = system.planets.findIndex(({ kind }) => kind === 'scarred');
    return { simulation, system, planet, at: placeOn(system, planet) };
  };

  test('lands where the player chose, and is worked out without touching the state', () => {
    const { simulation, system, planet, at } = atTheEnd();
    const before = structuredClone(simulation.state);
    const next = depart(simulation.state, planet, at);
    expect(simulation.state).toEqual(before);
    expect(choose(simulation, planet, at)).toEqual({ ok: true });
    expect(simulation.state).toEqual(next);
    expect(simulation.state).toMatchObject({
      ...{ map: 'belt', landing: at, seed: system.planets[planet]?.seed },
      journey: { place: 1, planet },
    });
    expect(simulation.world.start).toEqual(at);
    expect(simulation.world.kind).toBe('scarred');
    expect(engineOf(simulation)).toMatchObject({ ...simulation.world.engineSite, stage: 6 });
    expect(coreOf(simulation).stock).toMatchObject(CARGO);
    // Old corruption lies there from the start.
    expect(simulation.state.planets.home.corruption).toHaveLength(6);

    build(simulation, {
      type: 'extractor',
      ...(simulation.world.startDeposits.iron_ore ?? { x: 0, y: 0 }),
      rotation: 0,
    });
    ticks(simulation, 100);
    const loaded = openSave(serializeSave(simulation.state, 0));
    ticks(simulation, 300);
    ticks(loaded, 300);
    expect(simulation.state.planets.home.taken).toHaveLength(1);
    expect(hash(loaded)).toBe(hash(simulation));
  });

  test('is refused for a place where the Engine cannot land, which changes nothing', () => {
    const { simulation, system, planet, at } = atTheEnd();
    const waiting = hash(simulation);
    const refused = (where: { x: number; y: number }, reason: string) => {
      expect(choose(simulation, planet, where)).toEqual({ ok: false, reason });
      expect(() => depart(simulation.state, planet, where)).toThrow();
      expect(hash(simulation)).toBe(waiting);
    };
    for (const reason of ['lava', 'old_corruption'])
      refused(refusedPlace({ system, planet }, reason), reason);
    for (const y of [26, 97]) refused({ x: at.x, y }, 'near_pole');
    for (const y of [NaN, at.y + 0.5]) refused({ x: at.x, y }, 'lava');
    refused({ x: at.x + 0.5, y: at.y }, 'lava');
    // Such a row and column name whole tiles elsewhere, so some would pass for good places.
    for (const { x, y } of LANDING_SAMPLE.places.filter((_, i) => i % 40 === 0)) {
      const between = choose(simulation, planet, { x, y: y + 0.5 });
      expect(between).toEqual({ ok: false, reason: 'lava' });
    }
    // What speaks against the planet comes first.
    expect(choose(simulation, 0, at)).toEqual({ ok: false, reason: 'planet_gone' });
    expect(choose(simulation, 6, at)).toEqual({ ok: false, reason: 'not_a_planet' });
    expect(choose(leavingIn(5), planet, at)).toEqual({ ok: false, reason: 'not_leaving' });
    expect(choose(simulation, planet, at)).toEqual({ ok: true });
  });

  test('stores the one name of the column', () => {
    const { simulation, planet, at } = atTheEnd();
    const far = depart(simulation.state, planet, { x: at.x - 384, y: at.y });
    expect(far).toEqual(depart(simulation.state, planet, at));
    expect(far.landing).toEqual(at);
  });

  test('can lead from one belt to another', () => {
    const { simulation, planet, at } = atTheEnd();
    expect(choose(simulation, planet, at)).toEqual({ ok: true });
    // As if this were the first planet, since only that can be left so far.
    const onBelt = structuredClone(simulation.state) as EditableState;
    const { journey } = onBelt;
    if (!journey) throw new Error('No journey');
    Object.assign(journey, { place: 0, countdown: 0 });
    const gate = structuredClone(gateOf(leavingIn(0)));
    onBelt.planets.home.buildings.push(gate as EditableState['planets']['home']['buildings'][0]);
    const next = journey.system.planets.findIndex(({ isGone }, i) => !isGone && i !== planet);
    const there = placeOn(journey.system as StarSystem, next);
    expect(depart(onBelt, next, there)).toMatchObject({
      ...{ map: 'belt', landing: there, journey: { planet: next } },
    });
  });

  test('leaves older games alone that are on a second round map', () => {
    const simulation = new Simulation(arriveOnRound(leavingIn(0), 1));
    expect(simulation.state).toMatchObject({ map: 'round', landing: null, journey: { place: 1 } });
    expect(simulation.world.grid.wraps).toBe(false);
    const loaded = openSave(serializeSave(simulation.state, 0));
    ticks(simulation, 300);
    ticks(loaded, 300);
    expect(hash(loaded)).toBe(hash(simulation));
  });

  test('can end a journey that version 11 saved', () => {
    const v9 = readFileSync('tests/fixtures/save-v9.json', 'utf8');
    const v11 = JSON.stringify(migrate(JSON.parse(v9) as { version: number }, 11));
    expect(v11).toContain('"version":11');
    expect(v11).not.toContain('"landing"');
    const simulation = openSave(v11);
    ticks(simulation, 400);
    const system = structuredClone(simulation.state.journey?.system) as StarSystem;
    const at = placeOn(system, 2);
    expect(choose(simulation, 2, at)).toEqual({ ok: true });
    const loaded = openSave(serializeSave(simulation.state, 0));
    expect(loaded.state).toMatchObject({ map: 'belt', landing: at, journey: { planet: 2 } });
    expect(coreOf(loaded).stock).toMatchObject({ iron_plate: 500, resonator: 151 });
  });
});

describe('saving', () => {
  test.each([1200, 600, 1, 0])('can be done with %i ticks left', (left) => {
    const simulation = leavingIn(left, busy().simulation);
    const { corruption } = simulation.state.planets.home;
    expect(corruption.length).toBeGreaterThan(0);
    expect(gateOf(simulation)).toMatchObject({ kit: STARTER_KIT, cargo: CARGO });
    const loaded = openSave(serializeSave(simulation.state, 0));
    expect(loaded.state).toEqual(simulation.state);
    ticks(simulation, 1300);
    ticks(loaded, 1300);
    expect(loaded.state.journey?.place).toBe(1);
    expect(hash(loaded)).toBe(hash(simulation));
  });

  test('can be done after the landing, also while the Engine corrupts the new planet', () => {
    const simulation = editState(landed(), (state) => {
      for (const b of state.planets.home.buildings) if (b.type === 'engine') b.stage = 7;
    });
    ticks(simulation, 100);
    expect(simulation.state.planets.home.corruption).toMatchObject([{ reach: 200 }]);
    const loaded = openSave(serializeSave(simulation.state, 0));
    ticks(simulation, 500);
    ticks(loaded, 500);
    expect(hash(loaded)).toBe(hash(simulation));
  });
});

describe('commands that come when the planet is being left', () => {
  const answered = (simulation: Simulation, commands: Command[], go: () => void) => {
    const results: CommandResult[] = [];
    for (const command of commands) simulation.enqueue(command, (result) => results.push(result));
    go();
    return results;
  };
  const commandsFor = (simulation: Simulation, at: { x: number; y: number }): Command[] => [
    { type: 'place_buildings', placements: [{ type: 'conveyor', ...at, rotation: 0 }] },
    { type: 'remove_building', id: gateOf(simulation).id },
    { type: 'research', technologyId: 'storage' },
    { type: 'overload' },
  ];
  const refusal = { ok: false, reason: 'already_leaving' };

  test('are all refused, and change neither planet', () => {
    const { simulation, north } = ready();
    leavingIn(0, simulation);
    const waiting = structuredClone(simulation.state);
    const next = depart(waiting, 1, goodPlaceOn(simulation, 1));
    const results = answered(simulation, commandsFor(simulation, north), () => {
      simulation.tick();
    });
    expect(results).toEqual([refusal, refusal, refusal, refusal]);
    expect(simulation.state).toEqual(waiting);
    leaveFor(simulation, 1);
    expect(simulation.state).toEqual(next);
    // None of them is kept for later.
    ticks(simulation, 1);
    expect(simulation.state.planets.home.buildings).toHaveLength(2);
    expect(results).toHaveLength(4);
  });

  test('are refused while paused, too', () => {
    const { simulation, north } = ready();
    const before = hash(leavingIn(0, simulation));
    const results = answered(simulation, commandsFor(simulation, north), () => {
      simulation.applyCommands();
    });
    expect(results).toEqual([refusal, refusal, refusal, refusal]);
    expect(hash(simulation)).toBe(before);
  });

  test('are carried out one tick earlier', () => {
    const simulation = leavingIn(1);
    expect(run(simulation, { type: 'research', technologyId: 'storage' })).toEqual({ ok: true });
    ticks(simulation, 2);
    expect(simulation.state.research.chosen).toBe('storage');
  });
});

describe('a save that no game can have made counts as damaged', () => {
  /** During the countdown, which a loaded Gate and its kit belong to. */
  const damaged = (edit: (state: EditableState, gate: ReturnType<typeof gateOf>) => void) => {
    const state = structuredClone(leavingIn(600).state) as EditableState;
    edit(state, gateOf({ state } as unknown as Simulation));
    return () => openSave(serializeSave(state, 0));
  };
  const setCountdown = (state: EditableState, countdown: number | null) => {
    if (state.journey) state.journey.countdown = countdown;
  };
  const problem = expect.objectContaining({ problem: 'damaged' }) as Error;
  const engine = (state: EditableState) => {
    const found = state.planets.home.buildings.find(({ type }) => type === 'engine');
    if (found?.type !== 'engine') throw new Error('No Engine');
    return found;
  };
  const setBefore =
    (kind: 'extracted' | 'crafted' | 'lost') =>
    ({ journey, statistics }: EditableState) => {
      if (journey) journey.before[kind] = { cog: (statistics[kind].cog ?? 0) + 1 };
    };

  test('but not one of a full Gate', () => {
    expect(
      damaged((_state, gate) => {
        gate.cargo = { stone: GATE.cargo };
      }),
    ).not.toThrow();
  });

  test.each<[string, Parameters<typeof damaged>[0]]>([
    ['more of a part than it costs', (_, gate) => (gate.built.steel = 201)],
    ['a part that it is not made of', (_, gate) => (gate.built.cog = 1)],
    ['more cargo than it holds', (_, gate) => (gate.cargo = { stone: GATE.cargo + 1 })],
    [
      'cargo before it is built up',
      (state, gate) => {
        setCountdown(state, null);
        Object.assign(gate, { built: { steel: 200 }, kit: {} });
      },
    ],
    [
      'a kit without a countdown',
      (state) => {
        setCountdown(state, null);
      },
    ],
    ['a countdown without the kit', (_, gate) => (gate.kit = {})],
    ['another kit', (_, gate) => (gate.kit.cog = 101)],
    [
      'a countdown without a Gate',
      ({ planets: { home } }) => {
        home.buildings = home.buildings.filter(({ type }) => type !== 'gate');
      },
    ],
    [
      'a longer countdown than there is',
      (state) => {
        setCountdown(state, COUNTDOWN_TICKS + 1);
      },
    ],
    [
      'a countdown on the last place',
      (state) => {
        if (state.journey) state.journey.place = PLACES.length - 1;
      },
    ],
    ['a stage after those of the place', (state) => (engine(state).stage = 7)],
    ['stages of another place', (state) => Object.assign(engine(state), { until: 12 })],
    ['stages of no place', (state) => Object.assign(engine(state), { from: 6 })],
    ['an arrival still to come', ({ journey, tick }) => journey && (journey.arrived = tick + 1)],
    ['more extracted before the arrival than ever', setBefore('extracted')],
    ['more crafted before the arrival than ever', setBefore('crafted')],
    ['more lost before the arrival than ever', setBefore('lost')],
  ])('%s', (_name, edit) => {
    expect(damaged(edit)).toThrow(problem);
  });

  test('a stage before those of the place', () => {
    const over = leavingIn(0);
    const there = new Simulation(depart(over.state, 1, goodPlaceOn(over, 1)));
    expect(() => openSave(serializeSave(there.state, 0))).not.toThrow();
    const odd = editState(there, (state) => (engine(state).stage = 5));
    expect(() => openSave(serializeSave(odd.state, 0))).toThrow(problem);
  });

  test('stages of a journey in a linked game', () => {
    const linked = editState(sandbox(), (state) => (engine(state).stage = 15));
    expect(() => openSave(serializeSave(linked.state, 0))).not.toThrow();
    const odd = editState(linked, (state) => Object.assign(engine(state), { stage: 6, until: 6 }));
    expect(() => openSave(serializeSave(odd.state, 0))).toThrow(problem);
  });

  test('two Gates', () => {
    const { simulation } = ready();
    const text = (state: Simulation['state']) => serializeSave(state, 0);
    expect(() => openSave(text(simulation.state))).not.toThrow();
    const both = editState(simulation, (state) => {
      const { x, y } = gateOf(simulation);
      const other = Array.from({ length: 80 }, (_, i) => gateAt(x - 40 + i, y - 8)).find(
        (at) =>
          simulation.checkPlacements(
            footprint(at).map((tile) => ({ ...tile, type: 'conveyor', rotation: 0 })),
          ).ok,
      );
      if (!other) throw new Error('No room for another');
      state.planets.home.buildings.push({
        id: state.nextId++,
        ...other,
        type: 'gate',
        built: {},
        cargo: {},
        kit: {},
      });
    });
    expect(() => openSave(text(both.state))).toThrow(problem);
  });
});
