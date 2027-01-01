import { describe, expect, test } from 'vitest';
import { GATE, PLACES } from '../../src/data/journey';
import { isBuildingOffered, isBuildingOpen } from '../../src/data/progression';
import { ENGINE_STAGES } from '../../src/data/engine';
import { frameOf, isWorking } from '../../src/game/look';
import { Tools } from '../../src/game/tools';
import { parseSave, serializeSave } from '../../src/saves/saveGame';
import { itemEntries, type ItemCounts, type ItemId } from '../../src/shared/items';
import type { ToolModel } from '../../src/shared/tools';
import { feedGate, isGateBuilt, partsMissing } from '../../src/simulation/gate';
import { Simulation } from '../../src/simulation/simulation';
import { rewardText } from '../../src/ui/EngineStatus';
import { ahead } from '../../src/world/ports';
import { footprint } from '../../src/world/placement';
import {
  beltItems,
  build,
  coreOf,
  editState,
  expectAccountsToBalance,
  hash,
  run,
  sandbox,
  ticks,
} from './factory';
import {
  beside,
  CENTRE,
  corrupted,
  editGate,
  gateAt,
  gateOf,
  place,
  REACH,
  siteFor,
  withGate,
} from './gateSite';

const total = (counts: ItemCounts) =>
  itemEntries(counts).reduce((sum, [, count]) => sum + count, 0);

describe('placing a Gate', () => {
  test('stands only on ground that is all corrupted', () => {
    const simulation = corrupted();
    const site = siteFor(simulation);
    if (!site) throw new Error('No site');
    const { ground } = simulation;
    const clean = (x: number, y: number) =>
      footprint(gateAt(x, y)).filter((tile) => !ground.isCorrupted(tile.x, tile.y)).length;
    expect(clean(site.x, site.y)).toBe(0);
    expect(place(simulation, gateAt(site.x, site.y))).toEqual({ ok: true });

    const other = corrupted();
    let refused = 0;
    for (let y = CENTRE - 27; y < CENTRE - 12; y++)
      for (let x = CENTRE - 27; x < CENTRE + 27; x++) {
        const check = other.checkPlacements([gateAt(x, y)]);
        if (clean(x, y) === 1 && !check.ok && check.reason === 'needs_corruption') refused++;
        if (check.ok) expect(clean(x, y)).toBe(0);
      }
    expect(refused).toBeGreaterThan(0);
    expect(corrupted(5, 0).checkPlacements([gateAt(site.x, site.y)])).toMatchObject({
      reason: 'needs_corruption',
    });
  });

  test('there can only be one', () => {
    const { simulation, site } = withGate();
    // Also where there is room, and before anything else is said about the ground.
    expect(place(simulation, gateAt(site.x + 9, site.y))).toMatchObject({
      ok: false,
      reason: 'only_one',
    });
    const both = [gateAt(site.x, site.y), gateAt(site.x + 6, site.y)];
    expect(place(corrupted(), ...both)).toEqual({ ok: false, reason: 'only_one', index: 1 });
    // One that is gone leaves room for another.
    run(simulation, { type: 'remove_building', id: gateOf(simulation).id });
    expect(place(simulation, gateAt(site.x, site.y))).toEqual({ ok: true });
  });

  test('is free, and pays by conveyor instead', () => {
    const { simulation } = withGate(corrupted(5, REACH, {}));
    expect(gateOf(simulation)).toMatchObject({ built: {}, cargo: {}, kit: {} });
    expect(coreOf(simulation).stock).toEqual({});
  });

  test('says first that the ground was never seen, and only then that it is not corrupted', () => {
    const simulation = corrupted(5, 0);
    const at = (seen: boolean) => {
      for (let x = CENTRE - 60; x < CENTRE + 60; x++) {
        const { ok, reason } = { reason: null, ...simulation.checkPlacements([gateAt(x, CENTRE)]) };
        const inSight = footprint(gateAt(x, CENTRE)).every((tile) =>
          simulation.isSeen(tile.x, tile.y),
        );
        if (!ok && inSight === seen && reason !== 'occupied') return reason;
      }
      return null;
    };
    expect(at(false)).toBe('unseen');
    expect(at(true)).toBe('needs_corruption');
  });

  test('a Blight Beacon that has power makes the ground fit for it', () => {
    const { simulation: held, site } = withGate();
    // The Gate only kept the place free, with room for these beside it.
    run(held, { type: 'remove_building', id: gateOf(held).id });
    const withBeacon = (fuel: ItemCounts) =>
      editState(held, (state) => {
        state.planets.home.corruption = [];
        // What the Engine has corrupted would be enough by itself, so it has just begun here.
        for (const b of state.planets.home.buildings)
          if (b.type === 'engine') Object.assign(b, { from: b.stage, until: b.stage + 6 });
        const add = (type: 'ward' | 'infernal_pole', x: number, y: number) =>
          state.planets.home.buildings.push({ id: state.nextId++, type, x, y, rotation: 0 });
        add('ward', site.x - 2, site.y);
        add('infernal_pole', site.x - 1, site.y + 2);
        state.planets.home.buildings.push({
          id: state.nextId++,
          type: 'infernal_generator',
          x: site.x - 1,
          y: site.y + 3,
          rotation: 0,
          fuel,
          energy: 0,
        });
      });
    const beside = gateAt(site.x + 2, site.y);
    const [dark, fed] = [withBeacon({}), withBeacon({ refined_essence: 9 })];
    for (const simulation of [dark, fed]) {
      expect(simulation.checkPlacements([beside])).toMatchObject({ reason: 'needs_corruption' });
      ticks(simulation, 3600);
    }
    expect(dark.checkPlacements([beside])).toMatchObject({ reason: 'needs_corruption' });
    expect(fed.checkPlacements([beside])).toEqual({ ok: true });
  });

  test('is not offered on the last planet', () => {
    const last = PLACES.length - 1;
    const simulation = editState(corrupted(), (state) => {
      if (state.journey) state.journey.place = last;
      for (const b of state.planets.home.buildings)
        if (b.type === 'engine') Object.assign(b, { stage: 12, from: 6, until: 12 });
    });
    expect(simulation.checkPlacements([gateAt(110, 110)])).toMatchObject({ reason: 'locked' });
    const at = (stage: number, where: number | null) => ({
      stage,
      place: where,
      technologies: [],
    });
    expect(isBuildingOpen('gate', at(5, 0))).toBe(false);
    expect(isBuildingOpen('gate', at(6, 0))).toBe(true);
    expect(isBuildingOpen('gate', at(12, last))).toBe(false);
    expect(isBuildingOpen('gate', at(15, null))).toBe(false);
    expect([0, last, null].map((where) => isBuildingOffered('gate', { place: where }))).toEqual([
      true,
      false,
      false,
    ]);
    expect(sandbox().checkPlacements([gateAt(100, 100)])).toMatchObject({ reason: 'locked' });
  });

  test('fits on every planet', () => {
    for (const number of Array.from({ length: 60 }, (_, i) => 1 + ((i * 611_953) % 999_999)))
      expect(siteFor(corrupted(number)), `planet ${number}`).not.toBeNull();
  });
});

describe('a Gate', () => {
  test('is built up first', () => {
    const { simulation, site } = withGate();
    const [north, east, south, west] = beside(site);
    const items: ItemId[] = ['steel', 'resonator', 'relay', 'cog'];
    build(
      simulation,
      ...[north, east, south, west].map((at) => ({ type: 'conveyor' as const, ...at })),
    );
    const fed = editGate(simulation, (_gate, state) => {
      [north, east, south, west].forEach(({ x, y }, i) => {
        const belt = state.planets.home.buildings.find((b) => b.x === x && b.y === y);
        const item = items[i];
        if (belt?.type === 'conveyor' && item) belt.items = [{ item, pos: 256, from: 0 }];
      });
    });
    ticks(fed, 5);
    expect(gateOf(fed)).toMatchObject({ built: { steel: 1, resonator: 1, relay: 1 }, cargo: {} });
    expect(beltItems(fed, west.x, west.y)).toHaveLength(1);
    const belt = fed.buildingAt(west.x, west.y);
    expect(fed.inspect(belt?.id ?? 0)).toMatchObject({ status: 'refused' });

    const gate = structuredClone(gateOf(simulation));
    for (const [item, needed] of itemEntries(GATE.cost)) {
      expect(partsMissing(gate, item)).toBe(needed);
      expect(isGateBuilt(gate)).toBe(false);
      for (let i = 0; i < needed; i++) expect(feedGate(gate, item, GATE.cargo)).toBe(true);
      // No 201st while it still lacks others.
      if (!isGateBuilt(gate)) expect(feedGate(gate, item, GATE.cargo)).toBe(false);
    }
    expect(isGateBuilt(gate)).toBe(true);
    expect(gate).toMatchObject({ built: GATE.cost, cargo: {} });
  });

  test('then takes cargo', () => {
    const { simulation, site } = withGate();
    const [north] = beside(site);
    const back = ahead(north, 3);
    build(
      simulation,
      { type: 'conveyor', ...back, rotation: 1 },
      { type: 'conveyor', x: north.x, y: north.y, rotation: 1 },
    );
    const nearlyFull = editGate(simulation, (gate, state) => {
      gate.built = { ...GATE.cost };
      gate.cargo = { stone: 600, fettered_core: 398 };
      for (const b of state.planets.home.buildings)
        if (b.type === 'conveyor')
          b.items = [256, 192, 128].map((pos) => ({ item: 'coal', pos, from: 0 }));
    });
    ticks(nearlyFull, 100);
    const gate = gateOf(nearlyFull);
    expect(gate.cargo).toEqual({ stone: 600, fettered_core: 398, coal: 2 });
    expect(total(gate.cargo)).toBe(GATE.cargo);
    expect(feedGate(structuredClone(gate), 'coal', GATE.cargo)).toBe(false);
    expect(beltItems(nearlyFull, north.x, north.y).length).toBeGreaterThan(0);
    const belt = nearlyFull.buildingAt(north.x, north.y);
    expect(nearlyFull.inspect(belt?.id ?? 0)).toMatchObject({ status: 'waiting' });
    expect(nearlyFull.inspect(gate.id)).toEqual({
      kind: 'gate',
      id: gate.id,
      built: [
        { item: 'relay', count: 200, needed: 200 },
        { item: 'steel', count: 200, needed: 200 },
        { item: 'resonator', count: 100, needed: 100 },
      ],
      cargo: [
        { item: 'coal', count: 2 },
        { item: 'stone', count: 600 },
        { item: 'fettered_core', count: 398 },
      ],
      count: 1000,
      capacity: 1000,
    });
  });

  test.each<[string, ItemId, ItemCounts, ItemCounts]>([
    ['the last part', 'steel', { ...GATE.cost, steel: 199, relay: 199 }, {}],
    ['the last cargo', 'coal', { ...GATE.cost }, { stone: 999 }],
  ])('takes only one of several that come in the same tick: %s', (_, item, built, cargo) => {
    const { simulation, site } = withGate();
    const belts = beside(site);
    build(simulation, ...belts.map((at) => ({ type: 'conveyor' as const, ...at })));
    const ready = editGate(simulation, (gate, state) => {
      Object.assign(gate, { built, cargo });
      for (const b of state.planets.home.buildings)
        if (b.type === 'conveyor') b.items = [{ item, pos: 256, from: 0 }];
    });
    const waiting = () => belts.filter(({ x, y }) => beltItems(ready, x, y).length > 0).length;
    ready.tick();
    expect(waiting()).toBe(3);
    ticks(ready, 20);
    expect(waiting()).toBe(3);
    const gate = gateOf(ready);
    expect(total(gate.built) + total(gate.cargo)).toBe(total(built) + total(cargo) + 1);
    expect(gate.built.steel).toBe(200);
  });

  test('gives back what has arrived when demolished before it is built up', () => {
    const { simulation } = withGate(corrupted(5, REACH, {}));
    const half = editGate(simulation, (gate) => {
      gate.built = { steel: 120, relay: 3 };
    });
    expect(run(half, { type: 'remove_building', id: gateOf(half).id })).toEqual({ ok: true });
    expect(coreOf(half).stock).toEqual({ steel: 120, relay: 3 });
    expectAccountsToBalance(half, { steel: 120, relay: 3 });
  });

  test('gives everything back when demolished', () => {
    const inside: ItemCounts = {
      steel: 200,
      resonator: 100,
      relay: 200,
      coal: 7,
      stone: 3,
      cog: 1,
    };
    const { simulation } = withGate(corrupted(5, REACH, {}));
    const full = editGate(simulation, (gate) => {
      gate.built = { ...GATE.cost };
      gate.cargo = { coal: 7, stone: 3 };
      gate.kit = { cog: 1 };
    });
    expectAccountsToBalance(full, inside);
    expect(run(full, { type: 'remove_building', id: gateOf(full).id })).toEqual({ ok: true });
    expect(coreOf(full).stock).toEqual(inside);
    expectAccountsToBalance(full, inside);
  });

  test('is saved with all that is in it', () => {
    const half = editGate(withGate().simulation, (gate) => {
      gate.built = { steel: 12 };
      gate.cargo = { coal: 7 };
      gate.kit = { cog: 1 };
    });
    const { state } = parseSave(serializeSave(half.state, 0));
    expect(state).toEqual(half.state);
    const loaded = new Simulation(state);
    ticks(half, 50);
    ticks(loaded, 50);
    expect(hash(loaded)).toBe(hash(half));
  });

  test('looks dark until it is built, and then breathes', () => {
    const { simulation } = withGate();
    const built = editGate(simulation, (gate) => {
      gate.built = { ...GATE.cost };
    });
    expect(isWorking(gateOf(simulation), simulation)).toBe(false);
    expect(frameOf(gateOf(simulation), simulation, 0)).toBe('gate-still');
    expect(isWorking(gateOf(built), built)).toBe(true);
    const frames = Array.from({ length: 200 }, (_, i) => frameOf(gateOf(built), built, i));
    expect([...new Set(frames)]).toEqual(Array.from({ length: 8 }, (_, i) => `gate-${i}`));
  });
});

describe('what is said of it', () => {
  test('what waits for the Gate to be built is not called stuck', () => {
    const { simulation, site } = withGate();
    const [north] = beside(site);
    build(simulation, { type: 'conveyor', x: north.x, y: north.y, rotation: 1 });
    // Before its last stage, so that the guide looks at what is stuck.
    const waiting = (gone: boolean) =>
      editGate(simulation, (_gate, state) => {
        const { buildings } = state.planets.home;
        for (const b of buildings) {
          if (b.type === 'engine') b.stage = 5;
          if (b.type === 'conveyor')
            b.items = [
              { item: 'cog', pos: 256, from: 0 },
              { item: 'coal', pos: 192, from: 0 },
              { item: 'steel', pos: 128, from: 0 },
            ];
        }
        if (!gone) return;
        const at = buildings.findIndex(({ type }) => type === 'gate');
        const { id, x, y } = gateOf({ state } as unknown as Simulation);
        // The same before a Generator, which never takes a cog.
        buildings[at] = { id, type: 'generator', x, y, rotation: 1, fuel: {}, energy: 0 };
        for (const b of buildings) if (b.type === 'conveyor') b.x = x + 1;
      });
    expect(waiting(true).guide).toMatchObject({ kind: 'jammed', to: 'generator' });
    expect(waiting(false).guide.kind).not.toBe('jammed');
  });

  test('stage 6 names it in a journey only', () => {
    const [stage] = ENGINE_STAGES.slice(5);
    if (!stage) throw new Error('No stage 6');
    expect(rewardText(stage, 0)).toContain('Demon Gate');
    for (const where of [PLACES.length - 1, null])
      expect(rewardText(stage, where)).not.toContain('Gate');
  });

  test('the key of what is not offered does nothing', () => {
    const chosen = (simulation: Simulation) => {
      const published: ToolModel[] = [];
      const tools = new Tools(simulation, (model) => published.push(model));
      for (const type of ['gate', 'barge_pad', 'heater'] as const) {
        tools.chooseBuilding('conveyor');
        tools.chooseBuilding(type);
        tools.refresh();
        if (published.at(-1)?.building === 'conveyor') tools.chooseBuilding('conveyor');
      }
      return new Set(published.map(({ building }) => building).filter(Boolean));
    };
    expect(chosen(corrupted())).toEqual(new Set(['conveyor', 'gate']));
    expect(chosen(sandbox())).toEqual(new Set(['conveyor', 'barge_pad', 'heater']));
  });
});
