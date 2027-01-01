import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { SaveKeeper } from '../../src/app/saveKeeper';
import type { SaveRecord, SaveStore } from '../../src/saves/saveStore';
import type { Carried, Choice } from '../../src/shared/menu';
import { isArrival, type SavesModel } from '../../src/shared/savesModel';
import type { Tile } from '../../src/shared/building';
import type { Ground, StarSystem } from '../../src/shared/planet';
import { GATE, STARTER_KIT } from '../../src/data/journey';
import { parseSave, serializeSave } from '../../src/saves/saveGame';
import { depart } from '../../src/simulation/departure';
import { Simulation } from '../../src/simulation/simulation';
import { whereOf } from '../../src/ui/planetText';
import { makePlanet } from '../../src/world/belt';
import { judge, LANDING_SAMPLE } from '../../src/world/landing';
import { groundIn, makeSystem } from '../../src/world/system';
import { placeOn, refusedPlace } from './beltLanding';
import { build, editState, hash, leaveFor, run, ticks } from './factory';
import { editGate, withGate } from './gateSite';

class MemoryStore implements SaveStore {
  records = new Map<string, SaveRecord>();
  failing = false;
  list = () => this.#answer(() => [...this.records.values()].map((record) => ({ ...record })));
  put = (record: SaveRecord) => this.#answer(() => void this.records.set(record.key, record));
  remove = (key: string) => this.#answer(() => void this.records.delete(key));
  move = (from: string, record: SaveRecord, instead?: SaveRecord) =>
    this.#answer(() => {
      this.records.delete(from);
      this.records.set(record.key, record);
      if (instead) this.records.set(instead.key, instead);
    });
  #answer<T>(act: () => T): Promise<T> {
    return this.failing ? Promise.reject(new Error('Full')) : Promise.resolve(act());
  }
  damage(key: string, change = (text: string) => text.slice(0, -100)) {
    const record = this.records.get(key);
    if (!record) throw new Error(`No ${key}`);
    record.text = change(record.text);
  }
  get newest(): SaveRecord {
    const newest = [...this.records.values()].sort((a, b) => b.order - a.order)[0];
    if (!newest) throw new Error('Nothing saved');
    return newest;
  }
}

/** As in the browser: a save of a hidden page is also put aside, and the next start stores it. */
class LeavingStore extends MemoryStore {
  hidden = false;
  full = false;
  aside: SaveRecord | null = null;
  override put = (record: SaveRecord): Promise<undefined> => {
    if (this.hidden) this.aside = record;
    if (this.full) return Promise.reject(new Error('Full'));
    this.records.set(record.key, record);
    this.aside = null;
    return Promise.resolve(undefined);
  };
  recover() {
    const { aside } = this;
    const newest = Math.max(0, ...[...this.records.values()].map(({ order }) => order));
    if (aside && aside.order > newest) this.records.set(aside.key, aside);
    this.aside = null;
  }
}

let ids = 1;

function keeperOf(
  store: SaveStore | null,
  /** Whether the browser keeps a game as text while the page starts again. */
  isHandedOver = true,
) {
  const carried: Carried[] = [];
  let model: SavesModel | null = null;
  const leftFor: (string | null)[] = [];
  const keeper = new SaveKeeper({
    store,
    // Tests build where the first map has room.
    fresh: () => ({ seed: 1, map: 'square' }),
    now: () => 1000,
    newId: () => `game-${ids++}`,
    publish: (next) => (model = next),
    leave: (target) => leftFor.push(target),
    handOver: (game) => {
      if (!isHandedOver) throw new Error('Too large');
      carried.push(game);
    },
  });
  const read = () => {
    if (!model) throw new Error('Nothing published');
    return model;
  };
  return { keeper, read, leftFor, carried };
}

/** Opens the page: what a start of the browser does. */
async function start(
  store: SaveStore | null,
  requested: Choice = { kind: 'continue' },
  isHandedOver = true,
) {
  const page = keeperOf(store, isHandedOver);
  return { ...page, simulation: await page.keeper.start(requested) };
}

/** Plays on and autosaves, some times. */
async function playOn(keeper: SaveKeeper, simulation: Simulation, times: number) {
  for (let i = 0; i < times; i++) {
    ticks(simulation, 10);
    await keeper.autosave();
  }
}

test('a save says which planet of a journey was reached, and nothing for linked games', async () => {
  const store = new MemoryStore();
  const ground = { seed: 5, map: 'round', rules: 'journey' } as const;
  const begun = await start(store, { kind: 'new', ground });
  await playOn(begun.keeper, begun.simulation, 1);
  expect(store.newest.place).toBe(0);
  const again = await start(store);
  expect(again.read().saves[0]).toMatchObject({ stage: 0, place: 0 });
  const linked = await start(store, { kind: 'new', ground: { seed: 1, map: 'square' } });
  await playOn(linked.keeper, linked.simulation, 1);
  expect(store.newest.place).toBeUndefined();
});

describe('starting', () => {
  test('without saves, a new game', async () => {
    const { simulation, read } = await start(new MemoryStore());
    expect(simulation.state.tick).toBe(0);
    expect(read()).toEqual({ saves: [], notice: null, enabled: true });
  });

  test('continues the newest save, whether manual or automatic', async () => {
    const store = new MemoryStore();
    const one = await start(store);
    await playOn(one.keeper, one.simulation, 2);
    ticks(one.simulation, 5);
    await one.keeper.save('slot-2');
    const two = await start(store);
    expect(hash(two.simulation)).toBe(hash(one.simulation));
    expect(two.read().saves.map(({ tick }) => tick)).toEqual([25, 20, 10]);
    await playOn(two.keeper, two.simulation, 1);
    expect((await start(store)).simulation.state.tick).toBe(35);
  });

  test.each([
    ['cut off', undefined],
    ['with impossible contents', (text: string) => text.replace('"nextId":', '"nextId":-')],
  ])('a damaged newest save, %s, falls back to the one before', async (_, change) => {
    const store = new MemoryStore();
    const one = await start(store);
    await playOn(one.keeper, one.simulation, 3);
    store.damage(store.newest.key, change);
    const { text } = store.newest;

    const two = await start(store);
    expect(two.simulation.state.tick).toBe(20);
    expect(two.read().notice).toMatchObject({
      kind: 'fell_back',
      problem: 'damaged',
      opened: { tick: 20 },
    });
    // It survives any number of autosaves, and is not reported again.
    await playOn(two.keeper, two.simulation, 10);
    expect([...store.records.values()].filter((record) => record.text === text)).toHaveLength(1);
    const three = await start(store);
    expect(three.simulation.state.tick).toBe(120);
    expect(three.read().notice).toBeNull();
    expect(three.read().saves.filter(({ problem }) => problem === 'damaged')).toHaveLength(1);
  });

  test('with nothing but damaged saves, a new game, and all are kept', async () => {
    const store = new MemoryStore();
    const one = await start(store);
    await playOn(one.keeper, one.simulation, 3);
    for (const key of [...store.records.keys()]) store.damage(key);
    const two = await start(store);
    expect(two.simulation.state.tick).toBe(0);
    expect(two.read().notice).toEqual({ kind: 'fell_back', problem: 'damaged', opened: null });
    expect(store.records.size).toBe(3);
  });

  test('without storage the game runs and says that it cannot save', async () => {
    const { keeper, simulation, read } = await start(null);
    expect(read()).toMatchObject({ notice: { kind: 'unavailable' }, enabled: false });
    await playOn(keeper, simulation, 1);
    const store = new MemoryStore();
    store.failing = true;
    expect((await start(store)).read()).toMatchObject({
      notice: { kind: 'unavailable' },
      enabled: false,
    });
  });
});

describe('saving', () => {
  test('autosaves rotate through three slots', async () => {
    const store = new MemoryStore();
    const { keeper, simulation, read } = await start(store);
    await playOn(keeper, simulation, 5);
    expect(read().saves.map(({ tick }) => tick)).toEqual([50, 40, 30]);
    expect(store.records.size).toBe(3);
  });

  test('nothing is autosaved while nothing changes, but building in a pause counts', async () => {
    const store = new MemoryStore();
    const { keeper, simulation, read } = await start(store);
    await playOn(keeper, simulation, 1);
    await keeper.autosave();
    expect(store.records.size).toBe(1);
    build(simulation, { type: 'furnace', x: 108, y: 108, rotation: 0 });
    await keeper.autosave();
    expect(store.records.size).toBe(2);
    expect(read().saves.map(({ tick }) => tick)).toEqual([10, 10]);
  });

  test('a click just before saving is part of the save', async () => {
    const store = new MemoryStore();
    const { keeper, simulation } = await start(store);
    simulation.enqueue({
      type: 'place_buildings',
      placements: [{ type: 'furnace', x: 108, y: 108, rotation: 0 }],
    });
    await keeper.save('slot-1');
    expect(store.newest.text).toContain('furnace');
  });

  test('a failed save is reported, and the older save stays in the list', async () => {
    const store = new MemoryStore();
    const { keeper, simulation, read } = await start(store);
    await keeper.save('slot-1');
    ticks(simulation, 10);
    store.failing = true;
    await keeper.save('slot-1');
    expect(read().notice).toEqual({ kind: 'save_failed' });
    expect(read().saves.map(({ tick }) => tick)).toEqual([0]);
    // The next one that works says that all is well again, and nothing was skipped as unchanged.
    store.failing = false;
    await keeper.autosave();
    expect(read().notice).toBeNull();
    expect(read().saves.map(({ tick }) => tick)).toEqual([10, 0]);
  });
});

describe('deleting', () => {
  test('removes that save and no other, and frees its place', async () => {
    const store = new MemoryStore();
    const { keeper, simulation, read } = await start(store);
    await playOn(keeper, simulation, 3);
    await keeper.save('slot-1');
    await keeper.remove('slot-1');
    await keeper.remove('auto-2');
    expect([...store.records.keys()].sort()).toEqual(['auto-1', 'auto-3']);
    expect(read().saves.map(({ key }) => key)).toEqual(['auto-3', 'auto-1']);
    await playOn(keeper, simulation, 1);
    expect(store.newest.key).toBe('auto-2');
  });

  test('works in the menu, where no game runs, and continues with the next newest', async () => {
    const store = new MemoryStore();
    const first = await start(store);
    await playOn(first.keeper, first.simulation, 2);
    const { keeper, read } = keeperOf(store);
    await keeper.list();
    await keeper.remove('auto-2');
    expect(read().saves).toMatchObject([{ key: 'auto-1', tick: 10 }]);
    expect((await start(store)).simulation.state.tick).toBe(10);
  });

  test('the game that is played is saved again, even if nothing has changed since', async () => {
    const store = new MemoryStore();
    const { keeper, simulation } = await start(store);
    await playOn(keeper, simulation, 1);
    await keeper.remove('auto-1');
    expect(store.records.size).toBe(0);
    await keeper.autosave();
    expect(store.newest.tick).toBe(simulation.state.tick);
  });

  test('a later save never gets the number of a deleted one', async () => {
    const store = new MemoryStore();
    const { keeper, simulation } = await start(store);
    await playOn(keeper, simulation, 2);
    const { order, key } = store.newest;
    await keeper.remove(key);
    await playOn(keeper, simulation, 1);
    expect(store.newest.order).toBeGreaterThan(order);
  });

  test('a save that cannot be opened can be deleted too', async () => {
    const store = new MemoryStore();
    const first = await start(store);
    await playOn(first.keeper, first.simulation, 2);
    store.damage('auto-2');
    const { keeper, read } = await start(store);
    const broken = read().saves.find(({ problem }) => problem);
    await keeper.remove(broken?.key ?? '');
    expect(read().saves.map(({ key }) => key)).toEqual(['auto-1']);
    expect([...store.records.keys()]).toEqual(['auto-1']);
  });

  test('a failure is told, and the save stays', async () => {
    const store = new MemoryStore();
    const { keeper, read } = await start(store);
    await keeper.save('slot-1');
    store.failing = true;
    await keeper.remove('slot-1');
    expect(read().notice).toEqual({ kind: 'delete_failed' });
    expect(read().saves).toHaveLength(1);
    store.failing = false;
    await keeper.remove('slot-1');
    expect(read().notice).toBeNull();
    expect(read().saves).toEqual([]);
  });
});

describe('leaving for another game', () => {
  test('loading saves the current game first, and nothing after that', async () => {
    const store = new MemoryStore();
    const { keeper, simulation, leftFor } = await start(store);
    await playOn(keeper, simulation, 3);
    ticks(simulation, 7);
    // The oldest autosave would be the next to be overwritten.
    await keeper.load('auto-1');
    expect(leftFor).toEqual(['auto-1']);
    expect(store.records.get('auto-1')?.tick).toBe(10);
    expect(store.newest.tick).toBe(37);
    // Reloading the page hides it, which autosaves.
    ticks(simulation, 1);
    await keeper.autosave();
    expect(store.newest.tick).toBe(37);

    const next = await start(store, { kind: 'load', key: 'auto-1' });
    expect(next.simulation.state.tick).toBe(10);
    expect(next.read().notice).toBeNull();
  });

  test('the way to the menu saves the current game first, so that it is the one to continue', async () => {
    const store = new MemoryStore();
    const { keeper, simulation, leftFor } = await start(store);
    await keeper.save('slot-1');
    ticks(simulation, 7);
    await keeper.toMenu();
    expect(store.newest.tick).toBe(7);
    expect(leftFor).toEqual([null]);
    // An old slot that is left at once, without a change, is also the game to continue.
    const second = await start(store, { kind: 'load', key: 'slot-1' });
    await second.keeper.toMenu();
    expect((await start(store)).simulation.state.tick).toBe(0);
  });

  test('a damaged save is not loaded; the game goes on and still autosaves', async () => {
    const store = new MemoryStore();
    const { keeper, simulation, read, leftFor } = await start(store);
    await keeper.save('slot-1');
    store.damage('slot-1');
    ticks(simulation, 7);
    await keeper.load('slot-1');
    expect(leftFor).toEqual([]);
    expect(read().notice).toEqual({ kind: 'unreadable', problem: 'damaged' });
    expect(read().saves).toMatchObject([{ problem: 'damaged' }]);
    await playOn(keeper, simulation, 1);
    expect(store.newest.tick).toBe(17);
  });

  test('if the current game cannot be saved, it is not left', async () => {
    const store = new MemoryStore();
    const { keeper, simulation, read, leftFor } = await start(store);
    ticks(simulation, 7);
    store.put = () => Promise.reject(new Error('Full'));
    await keeper.toMenu();
    expect(leftFor).toEqual([]);
    expect(read().notice).toEqual({ kind: 'save_failed' });
  });
});

describe('the menu', () => {
  test('lists the saves without starting or changing anything', async () => {
    const store = new MemoryStore();
    const one = await start(store);
    await playOn(one.keeper, one.simulation, 2);
    const before = new Map(store.records);
    let model: SavesModel | null = null;
    const keeper = new SaveKeeper({
      store,
      fresh: () => ({ seed: 9, map: 'round' }),
      now: () => 1000,
      newId: () => 'x',
      publish: (next) => (model = next),
      leave: () => undefined,
      handOver: () => undefined,
    });
    await keeper.list();
    expect(model).toMatchObject({ saves: [{ tick: 20 }, { tick: 10 }], enabled: true });
    await keeper.autosave();
    expect(store.records).toEqual(before);
  });

  test('a new game that cannot begin changes no save, and another can begin', async () => {
    const store = new MemoryStore();
    const one = await start(store);
    build(one.simulation, { type: 'furnace', x: 108, y: 108, rotation: 0 });
    await playOn(one.keeper, one.simulation, 3);
    const before = new Map(store.records);
    const system = makeSystem(4);
    const { keeper } = keeperOf(store);
    await keeper.list();
    const lava = groundIn(system, 0, refusedPlace({ system, planet: 0 }, 'lava'));
    await expect(keeper.start({ kind: 'new', ground: lava })).rejects.toThrow('lava');
    await keeper.autosave();
    expect(store.records).toEqual(before);

    const at = placeOn(system, 0);
    const simulation = await keeper.start({ kind: 'new', ground: groundIn(system, 0, at) });
    expect(simulation.state).toMatchObject({ map: 'belt', landing: at });
    await playOn(keeper, simulation, 3);
    // The game before has lost none but its older autosaves.
    const texts = [...store.records.values()].map(({ text }) => text);
    const [last] = [...before.values()].sort((a, b) => b.order - a.order);
    expect(texts).toContain(last?.text);
  });

  test('a new game after a save that failed to open loses nothing of the old one', async () => {
    const store = new MemoryStore();
    const one = await start(store);
    build(one.simulation, { type: 'furnace', x: 108, y: 108, rotation: 0 });
    await playOn(one.keeper, one.simulation, 3);
    const { text } = store.newest;
    let isFailing = false;
    const keeper = new SaveKeeper({
      store,
      fresh: () => ({ seed: 9, map: 'round' }),
      now: () => 1000,
      newId: () => 'another',
      // The last thing that is done, so the save has been opened by then.
      publish: () => {
        if (isFailing) throw new Error('Cannot show it');
      },
      leave: () => undefined,
      handOver: () => undefined,
    });
    await keeper.list();
    isFailing = true;
    await expect(keeper.start({ kind: 'continue' })).rejects.toThrow('Cannot show it');
    isFailing = false;
    const ground = { seed: 9, map: 'round' } as const;
    await playOn(keeper, await keeper.start({ kind: 'new', ground }), 5);
    expect([...store.records.values()].map((record) => record.text)).toContain(text);
    expect(store.newest.game).toBe('another');
  });

  test('says which ground a save stands on', async () => {
    const store = new MemoryStore();
    const old = await start(store);
    await old.keeper.save('slot-1');
    const planet = { seed: 4711, map: 'round' } as const;
    const { keeper, simulation, read } = await start(store, { kind: 'new', ground: planet });
    expect(simulation.state).toMatchObject(planet);
    await keeper.save('slot-2');
    const grounds = [planet, { seed: 1, map: 'square' }];
    expect(read().saves.map(({ ground }) => ground)).toEqual(grounds);
    expect((await start(store)).read().saves.map(({ ground }) => ground)).toEqual(grounds);
    const named = [...grounds, { seed: 7, map: 'belt' }] as const;
    expect(named.map((ground) => whereOf({ ground: ground as Ground }))).toEqual([
      ...['Planet 4711', 'The old square map', 'Planet 7'],
    ]);
  });

  describe('on a belt', () => {
    /** The second planet of a journey, reached from a round one. */
    const onScarred = () => {
      const { simulation } = withGate();
      const end = editGate(simulation, (gate, { journey }) => {
        Object.assign(gate, { built: { ...GATE.cost }, kit: { ...STARTER_KIT } });
        if (journey) journey.countdown = 0;
      });
      const system = structuredClone(end.state.journey?.system) as StarSystem;
      const planet = system.planets.findIndex(({ kind }) => kind === 'scarred');
      const at = placeOn(system, planet);
      return { end, system, planet, at, landed: new Simulation(depart(end.state, planet, at)) };
    };

    test.each([
      ['its end', (text: string) => text.slice(0, -100)],
      ['half of it', (text: string) => text.slice(0, text.length / 2)],
    ])('a save that lost %s still tells its ground, whenever it is listed', async (_, cut) => {
      const { planet, at, landed } = onScarred();
      const store = new MemoryStore();
      const text = serializeSave(landed.state, 0);
      const { keeper } = await start(store, { kind: 'carry_on', text, game: 'mine' });
      await keeper.save('slot-1');
      store.damage('slot-1', cut);
      const system = landed.state.journey?.system;
      const ground = { map: 'belt', at, from: { system, planet } };
      // The first page sets it aside, and the second only finds it there.
      for (let i = 0; i < 2; i++) {
        const { read } = await start(store, { kind: 'load', key: 'slot-1' });
        const lost = read().saves.find(({ key }) => key.endsWith('slot-1'));
        expect(lost).toMatchObject({ problem: 'damaged', ground });
      }
      // Also where the record itself says nothing of it, as long as the text does.
      const aside = [...store.records.values()].find(({ problem }) => problem);
      if (!aside) throw new Error('Not set aside');
      delete aside.ground;
      const known = (await start(store)).read().saves.find(({ key }) => key === aside.key);
      expect(known?.ground !== undefined).toBe(aside.text.includes('"countdown"'));
    });

    test('a text that ends within the kind of its map leaves the ground to the record', async () => {
      const { landed } = onScarred();
      const store = new MemoryStore();
      const text = serializeSave(landed.state, 0);
      const { keeper, read } = await start(store, { kind: 'carry_on', text, game: 'mine' });
      await keeper.save('slot-1');
      const whole = read().saves.find(({ key }) => key === 'slot-1')?.ground;
      expect(whole?.map).toBe('belt');
      for (const end of ['"map"', '"map":"belt', '"landing"']) {
        store.damage('slot-1', () => text.slice(0, text.indexOf(end) + end.length));
        const page = keeperOf(store);
        await page.keeper.list();
        const listed = () => page.read().saves.find(({ key }) => key === 'slot-1');
        expect(listed()?.ground).toEqual(whole);
        const record = store.records.get('slot-1');
        if (!record) throw new Error('No save');
        store.records.set('slot-1', { ...record, ground: undefined });
        await page.keeper.list();
        expect(listed()?.ground).toBeUndefined();
        store.records.set('slot-1', record);
      }
    });

    test('a planet is offered again after its save was lost, with the same ground', async () => {
      const { planet, at, landed } = onScarred();
      const store = new MemoryStore();
      const text = serializeSave(landed.state, 0);
      const one = await start(store, { kind: 'carry_on', text, game: 'mine' });
      await one.keeper.save('slot-1');
      const system = landed.state.journey?.system;
      const ground = { seed: landed.state.seed, map: 'belt', rules: 'journey', at };
      const whole = { ...ground, from: { system, planet } };
      // The same as told by the page that saved it.
      expect(one.read().saves.find(({ key }) => key === 'slot-1')?.ground).toEqual(whole);
      // The end of the text is gone, but not what says where it was.
      for (const key of [...store.records.keys()]) store.damage(key);
      const { read } = await start(store);
      const lost = read().saves.find(({ key }) => key.endsWith('slot-1'));
      expect(lost).toMatchObject({ problem: 'damaged', ground: whole });
      if (!lost?.ground) throw new Error('No ground');

      const again = await start(store, { kind: 'new', ground: lost.ground });
      const { state, world } = again.simulation;
      expect(state).toMatchObject({ map: 'belt', landing: at, seed: landed.state.seed });
      expect(state.look).toBe(landed.state.look);
      expect(world.kind).toBe('scarred');
      for (let y = 0; y < world.grid.height; y++)
        for (let x = 0; x < world.grid.width; x++)
          if (
            world.terrainAt(x, y) !== landed.world.terrainAt(x, y) ||
            world.depositAt(x, y) !== landed.world.depositAt(x, y)
          )
            throw new Error(`Other ground at ${x}, ${y}`);
      // It is a new journey, on which no planet is gone. So it can be saved and opened.
      expect(state.journey?.place).toBe(0);
      expect(state.journey?.system.planets.some(({ isGone }) => isGone)).toBe(false);
      await again.keeper.save('slot-2');
      expect((await start(store)).simulation.state).toEqual(state);
    });

    test('the next planet is reached at the place given, and a refused one is not', async () => {
      const { end, system, planet, at, landed } = onScarred();
      const store = new MemoryStore();
      const text = serializeSave(end.state, 0);
      const { keeper, carried } = await start(store, { kind: 'carry_on', text, game: 'mine' });
      const before = new Map(store.records);
      const lava = refusedPlace({ system, planet }, 'lava');
      expect(await keeper.carryOn(planet, lava)).toBe('lava');
      expect(carried).toEqual([]);
      expect(store.records).toEqual(before);
      // The one that was left.
      await expect(keeper.carryOn(0, placeOn(system, 0))).rejects.toThrow();
      expect(store.records).toEqual(before);
      expect(await keeper.carryOn(planet, at)).toBeNull();
      expect(store.newest.ground).toMatchObject({ map: 'belt', at });
      const next = await start(store, { kind: 'carry_on', ...(carried[0] as Carried) });
      expect(hash(next.simulation)).toBe(hash(landed));
    });

    test('the same end of a planet can lead to two others, and both are kept', async () => {
      const { end, system, planet, at } = onScarred();
      const { seed = 0, kind = 'scarred' } = system.planets[planet] ?? {};
      const elsewhere = LANDING_SAMPLE.places.find(
        ({ x, y }) => (x !== at.x || y !== at.y) && judge(makePlanet(seed, kind), { x, y }).ok,
      );
      if (!elsewhere) throw new Error('No other place');
      const other = system.planets.findIndex((_, i) => i > 0 && i !== planet);
      const ways: [to: number, at: Tile][][] = [
        // Two places on one planet, and two planets.
        [
          [planet, at],
          [planet, elsewhere],
        ],
        [
          [planet, at],
          [other, placeOn(system, other)],
        ],
      ];
      for (const [first, second] of ways) {
        const store = new MemoryStore();
        const text = serializeSave(end.state, 0);
        const page = await start(store, { kind: 'carry_on', text, game: 'mine' });
        await page.keeper.save('slot-1');
        /** Leaves from the end once more, plays on, and gives what was reached. */
        const reach = async ([to, where]: [number, Tile], saves: number) => {
          const { keeper, carried } = await start(store, { kind: 'load', key: 'slot-1' });
          await keeper.carryOn(to, where);
          const next = await start(store, { kind: 'carry_on', ...(carried[0] as Carried) });
          await playOn(next.keeper, next.simulation, saves);
          return structuredClone(next.simulation.state);
        };
        if (!first || !second) throw new Error('Two ways');
        const one = await reach(first, 3);
        const two = await reach(second, 5);
        // Going back moves the second to a place of its own, which must not be that of the first.
        await start(store, { kind: 'load', key: 'slot-1' });
        const saved = [...store.records.values()].map((record) => parseSave(record.text).state);
        expect(saved).toContainEqual(one);
        expect(saved).toContainEqual(two);
      }
    });
  });

  test('says of saves from before there were kinds of maps that they are square', async () => {
    const store = new MemoryStore();
    const one = await start(store);
    for (const [slot, version] of [
      ['slot-1', 1],
      ['slot-2', 5],
    ] as const) {
      await one.keeper.save(slot);
      const text = readFileSync(`tests/fixtures/save-v${version}.json`, 'utf8');
      expect(text).not.toContain('"map"');
      store.records.set(slot, { ...store.newest, text, ground: undefined });
    }
    const { read } = await start(store);
    const grounds = read().saves.map(({ ground }) => ground);
    expect(grounds).toEqual([
      { seed: 1, map: 'square' },
      { seed: 1, map: 'square' },
    ]);
  });

  test('a damaged save is set aside before anything starts', async () => {
    const store = new MemoryStore();
    const one = await start(store);
    await one.keeper.save('slot-1');
    ticks(one.simulation, 5);
    await one.keeper.autosave();
    store.damage('slot-1');
    const { keeper, read } = await start(store);
    expect(await keeper.check('slot-1')).toBe(false);
    expect(await keeper.check('auto-1')).toBe(true);
    expect(read().notice).toEqual({ kind: 'unreadable', problem: 'damaged' });
  });
});

describe('games that were left', () => {
  const furnace = { type: 'furnace', x: 108, y: 108, rotation: 0 } as const;
  const fresh = { kind: 'new', ground: { seed: 1, map: 'square' } } as const;
  const left = (store: MemoryStore) =>
    [...store.records.values()].filter(({ key }) => key.startsWith('left-'));

  test('a long game survives two new ones in a row, however long they are played', async () => {
    const store = new MemoryStore();
    const long = await start(store);
    build(long.simulation, furnace);
    ticks(long.simulation, 500);
    await long.keeper.toMenu();
    for (let i = 0; i < 2; i++) {
      const next = await start(store, fresh);
      build(next.simulation, furnace);
      await playOn(next.keeper, next.simulation, 6);
      await next.keeper.toMenu();
    }
    expect(left(store).map(({ tick }) => tick)).toContain(500);
    const again = await start(store, { kind: 'load', key: left(store)[0]?.key ?? '' });
    expect(again.simulation.state.tick).toBe(500);
  });

  test('there is one for each game, the newest, and five in all', async () => {
    const store = new MemoryStore();
    for (let game = 1; game <= 7; game++) {
      const next = await start(store, fresh);
      build(next.simulation, furnace);
      ticks(next.simulation, game * 100);
      await next.keeper.toMenu();
    }
    expect(
      left(store)
        .map(({ tick }) => tick)
        .sort(),
    ).toEqual([200, 300, 400, 500, 600]);

    // Going back to one of them and leaving it again takes no second place.
    const key = left(store).find(({ tick }) => tick === 600)?.key ?? '';
    const back = await start(store, { kind: 'load', key });
    ticks(back.simulation, 1);
    await back.keeper.toMenu();
    await start(store, fresh);
    expect(
      left(store)
        .map(({ tick }) => tick)
        .sort(),
    ).toEqual([300, 400, 500, 601, 700]);
  });

  /** Plays a new game with one building until a tick, saves it, and goes to the menu. */
  async function playUntil(store: MemoryStore, tick: number) {
    const { keeper, simulation } = await start(store, fresh);
    build(simulation, furnace);
    ticks(simulation, tick);
    await keeper.toMenu();
  }
  const stored = (store: MemoryStore) =>
    new Set([...store.records.values()].map(({ tick }) => tick));

  test('loading one while all places are taken never leaves it without a save', async () => {
    const store = new MemoryStore();
    for (const tick of [100, 200, 300, 400, 500, 600]) await playUntil(store, tick);
    await start(store, fresh);
    await playUntil(store, 700);
    const all = stored(store);
    const oldest = left(store).sort((a, b) => a.order - b.order)[0];
    expect(left(store)).toHaveLength(5);
    const { simulation } = await start(store, { kind: 'load', key: oldest?.key ?? '' });
    expect(simulation.state.tick).toBe(oldest?.tick);
    // Before the first autosave.
    expect(stored(store)).toEqual(all);
    expect((await start(store, { kind: 'load', key: 'none' })).simulation.state.tick).toBe(700);
  });

  test('an old autosave of a game that has lost its place takes none from a newer game', async () => {
    const store = new MemoryStore();
    const first = await start(store, fresh);
    build(first.simulation, furnace);
    await playOn(first.keeper, first.simulation, 3);
    for (const tick of [100, 200, 300, 400, 500]) await playUntil(store, tick);
    await start(store, fresh);
    expect(
      left(store)
        .map(({ tick }) => tick)
        .sort(),
    ).toEqual([100, 200, 300, 400, 500]);
  });

  test('a game in which nothing was built takes no place', async () => {
    const store = new MemoryStore();
    const idle = await start(store);
    ticks(idle.simulation, 50);
    await idle.keeper.toMenu();
    await start(store, fresh);
    expect(left(store)).toEqual([]);
  });

  test('going on with the same game moves nothing', async () => {
    const store = new MemoryStore();
    const one = await start(store);
    build(one.simulation, furnace);
    await playOn(one.keeper, one.simulation, 4);
    await one.keeper.toMenu();
    await start(store);
    expect(left(store)).toEqual([]);
  });
});

describe('leaving a planet', () => {
  const built = editGate(withGate().simulation, (gate) => {
    gate.built = { ...GATE.cost };
    gate.cargo = { relay: 30 };
  });
  const atTheEnd = editState(built, () => undefined);
  run(atTheEnd, { type: 'overload' });
  /** The countdown is over. */
  const over = editState(atTheEnd, (state) => {
    if (state.journey) state.journey.countdown = 0;
  });
  const there = placeOn(over.state.journey?.system as StarSystem, 1);
  const landed = new Simulation(over.state);
  leaveFor(landed, 1, () => there);

  const carry = (simulation: Simulation, game = 'mine'): Choice => ({
    kind: 'carry_on',
    text: serializeSave(simulation.state, 0),
    game,
  });
  const recordOf = ({ state }: Simulation) => ({
    ...{ text: serializeSave(state, 0), tick: state.tick, place: state.journey?.place },
  });
  const keys = (store: MemoryStore) => [...store.records.keys()].sort();
  const isLanded = (text: string | undefined) => {
    expect(hash(new Simulation(parseSave(text ?? '').state))).toBe(hash(landed));
  };

  describe('the save before it', () => {
    test('has a place of its own, and leaves those of the player alone', async () => {
      const store = new MemoryStore();
      const { keeper, simulation, read } = await start(store, carry(built));
      for (const slot of ['slot-1', 'slot-2', 'slot-3'] as const) await keeper.save(slot);
      const before = new Map(store.records);
      ticks(simulation, 5);
      await keeper.saveBeforeLeaving();
      expect(keys(store)).toEqual(['auto-1', 'departure', 'slot-1', 'slot-2', 'slot-3']);
      for (const [key, record] of before) expect(store.records.get(key)).toEqual(record);
      expect(read().saves[0]).toMatchObject({ key: 'departure', place: 0, game: 'mine' });
      // However long the game goes on.
      await playOn(keeper, simulation, 5);
      const again = await start(store, { kind: 'load', key: 'departure' });
      expect(again.simulation.state.tick).toBe(built.state.tick + 5);
      expect(again.simulation.departure).toEqual({ problem: null, countdown: null });
    });

    test('is one for each game, and no game takes that of another', async () => {
      const store = new MemoryStore();
      const depart = async (choice: Choice, count: number) => {
        const { keeper, simulation } = await start(store, choice);
        ticks(simulation, count);
        await keeper.saveBeforeLeaving();
      };
      const saved = () =>
        [...store.records.values()]
          .filter(({ key }) => key.startsWith('departure'))
          .map(({ tick }) => tick - built.state.tick);
      await depart(carry(built), 10);
      await depart(carry(built, 'theirs'), 20);
      expect(saved()).toEqual([10, 20]);
      // The first one again: its own is replaced.
      await depart({ kind: 'load', key: 'departure' }, 5);
      expect(saved().sort()).toEqual([15, 20]);
      expect(store.records.get('departure')?.game).toBe('mine');
      const other = keys(store).find((key) => key.startsWith('departure-')) ?? '';
      await depart({ kind: 'load', key: other }, 5);
      expect(saved().sort()).toEqual([15, 25]);
    });

    test('is not needed where nothing can be saved, and a failure is told', async () => {
      const none = await start(null, carry(built));
      expect(await none.keeper.saveBeforeLeaving()).toBe(true);
      const store = new MemoryStore();
      const { keeper, read } = await start(store, carry(built));
      const { put } = store;
      store.put = () => Promise.reject(new Error('Full'));
      expect(await keeper.saveBeforeLeaving()).toBe(false);
      expect(read().notice).toEqual({ kind: 'save_failed' });
      // A fault that passes does not cost the way back.
      store.put = put;
      expect(await keeper.saveBeforeLeaving()).toBe(true);
      expect(keys(store)).toContain('departure');
    });
  });

  test('carries on with the state that the next tick would give, in the same game', async () => {
    const store = new MemoryStore();
    const { keeper, simulation, carried, leftFor } = await start(store, carry(over));
    const before = hash(simulation);
    await keeper.carryOn(1, there);
    // The scene still draws the old planet.
    expect(hash(simulation)).toBe(before);
    expect(carried).toHaveLength(1);
    expect(leftFor).toEqual([]);
    isLanded(carried[0]?.text);
    isLanded(store.newest.text);
    expect(store.newest).toMatchObject({ place: 1, stage: 6, game: carried[0]?.game });
    expect(store.newest.key).toMatch(/^auto-/);

    const next = await start(store, { kind: 'carry_on', ...(carried[0] as Carried) });
    expect(hash(next.simulation)).toBe(hash(landed));
    expect(next.keeper.hasCarriedOn).toBe(true);
    expect(next.read().notice).toBeNull();
    // It was saved already.
    expect(store.records.size).toBe(2);
    await playOn(next.keeper, next.simulation, 1);
    expect(store.newest.game).toBe(carried[0]?.game);
    expect((await start(store)).keeper.hasCarriedOn).toBe(false);
  });

  test('nothing writes the old planet over the new one while the page starts again', async () => {
    const store = new MemoryStore();
    const { keeper } = await start(store, carry(over));
    const going = keeper.carryOn(1, there);
    // Reloading hides the page.
    await expect(keeper.carryOn(1, there)).rejects.toThrow();
    await Promise.all([keeper.autosave(), keeper.save('slot-1'), going]);
    await keeper.autosave();
    isLanded(store.newest.text);
    expect(keys(store)).toEqual(['auto-1', 'auto-2']);
  });

  test('works where nothing can be saved', async () => {
    const { keeper, carried } = await start(null, carry(over));
    await keeper.carryOn(1, there);
    isLanded(carried[0]?.text);
    const next = await start(null, { kind: 'carry_on', ...(carried[0] as Carried) });
    expect(hash(next.simulation)).toBe(hash(landed));
    expect(next.keeper.hasCarriedOn).toBe(true);
    expect(next.read()).toMatchObject({ notice: { kind: 'unavailable' }, enabled: false });
  });

  test('works with a full storage, tries again on the next page, and tells the player', async () => {
    const store = new MemoryStore();
    const put = store.put;
    const { keeper, carried } = await start(store, carry(over));
    store.put = () => Promise.reject(new Error('Full'));
    await keeper.carryOn(1, there);
    const choice = { kind: 'carry_on', ...(carried[0] as Carried) } as const;
    const next = await start(store, choice);
    expect(hash(next.simulation)).toBe(hash(landed));
    expect(next.read().notice).toEqual({ kind: 'save_failed' });
    expect(keys(store)).toEqual(['auto-1']);
    store.put = put;
    await start(store, choice);
    isLanded(store.newest.text);
  });

  test('after a failure, the Engine can land elsewhere, and that place is the one to continue', async () => {
    const store = new MemoryStore();
    const page = await start(store, carry(over), false);
    await page.keeper.autosave();
    const { seed = 0, kind = 'quiet' } = over.state.journey?.system.planets[1] ?? {};
    const elsewhere = LANDING_SAMPLE.places.find(
      (at) => at.x !== there.x && judge(makePlanet(seed, kind), at).ok,
    );
    if (!elsewhere) throw new Error('No other place');
    // The first is stored, but the page cannot start again.
    const refusing = vi.spyOn(page.leftFor, 'push').mockImplementation(() => {
      throw new Error('No storage for the session');
    });
    await expect(page.keeper.carryOn(1, there)).rejects.toThrow();
    isLanded(store.newest.text);
    // Whoever closes the page now still has the choice.
    page.keeper.dismissNotice();
    expect(await page.keeper.autosave()).toBe(true);
    expect((await start(store)).simulation.isLeaving).toBe(true);

    refusing.mockRestore();
    expect(await page.keeper.carryOn(1, elsewhere)).toBeNull();
    expect([...page.leftFor]).toEqual([store.newest.key]);
    expect((await start(store)).simulation.state).toMatchObject({ landing: elsewhere });
  });

  test('opens the save if the browser does not keep the text', async () => {
    const store = new MemoryStore();
    const { keeper, leftFor } = await start(store, carry(over), false);
    await keeper.carryOn(1, there);
    expect(leftFor).toEqual([store.newest.key]);
    isLanded(store.newest.text);
  });

  test('stays, says so and can try again if the browser keeps neither', async () => {
    const store = new MemoryStore();
    const put = store.put;
    const almost = editState(over, (state) => {
      if (state.journey) state.journey.countdown = 1;
    });
    const { keeper, simulation, read, leftFor, carried } = await start(store, carry(almost), false);
    store.put = () => Promise.reject(new Error('Full'));
    ticks(simulation, 1);
    await expect(keeper.carryOn(1, there)).rejects.toThrow();
    expect([leftFor, carried]).toEqual([[], []]);
    expect(read().notice).toEqual({ kind: 'cannot_carry_on' });
    // A save that fails meanwhile must not take the way on from the player.
    await keeper.autosave();
    expect(read().notice).toEqual({ kind: 'cannot_carry_on' });
    expect(keys(store)).toEqual(['auto-1']);
    store.put = put;
    // The end of the countdown can be saved again, and leads on.
    await keeper.autosave();
    expect((await start(store)).simulation.isLeaving).toBe(true);
    await keeper.carryOn(1, there);
    expect(leftFor).toEqual([store.newest.key]);
    expect(store.newest).toMatchObject({ place: 1, tick: simulation.state.tick + 1 });
  });

  test('does nothing before the countdown is over', async () => {
    const store = new MemoryStore();
    const { keeper, carried, simulation } = await start(store, carry(built));
    await expect(keeper.carryOn(1, there)).rejects.toThrow();
    expect(carried).toEqual([]);
    ticks(simulation, 1);
    expect(await keeper.autosave()).toBe(true);
    expect(store.newest.tick).toBe(simulation.state.tick);
  });

  test('a text that cannot be opened is kept, and the newest save is opened instead', async () => {
    const store = new MemoryStore();
    const one = await start(store);
    await playOn(one.keeper, one.simulation, 1);
    const text = serializeSave(landed.state, 0).slice(0, -9);
    const next = await start(store, { kind: 'carry_on', text, game: 'mine' });
    expect(next.simulation.state.tick).toBe(10);
    expect(next.keeper.hasCarriedOn).toBe(false);
    expect(next.read().notice).toMatchObject({ kind: 'fell_back', opened: { tick: 10 } });
    expect([...store.records.values()].some((record) => record.text === text)).toBe(true);
  });

  test.each(['no storage', 'a full one'])(
    'such a text is lost with %s, and that is told',
    async (kind) => {
      const store = kind === 'no storage' ? null : new MemoryStore();
      if (store) store.move = () => Promise.reject(new Error('Full'));
      const text = serializeSave(landed.state, 0).slice(0, -9);
      const { read } = await start(store, { kind: 'carry_on', text, game: 'mine' });
      expect(read().notice).toEqual({
        ...{ kind: 'fell_back', problem: 'damaged', opened: null },
        isLost: true,
      });
      expect(read().saves).toEqual([]);
    },
  );

  test('a stored save that cannot be moved is still kept', async () => {
    const store = new MemoryStore();
    const one = await start(store);
    await playOn(one.keeper, one.simulation, 1);
    store.damage('auto-1');
    store.move = () => Promise.reject(new Error('Full'));
    const { read } = await start(store);
    expect(read().notice).toEqual({ kind: 'fell_back', problem: 'damaged', opened: null });
    expect(read().saves).toHaveLength(1);
  });

  describe('a text that is still there later', () => {
    /** Leaves the planet and returns what the next page finds. */
    const leaveIt = async (keeper: SaveKeeper, carried: Carried[]): Promise<Carried> => {
      await keeper.carryOn(1, there);
      const text = carried.at(-1);
      if (!text) throw new Error('Nothing handed over');
      return text;
    };
    const open = (text: Carried): Choice => ({ kind: 'carry_on', ...text });
    /** Asks as the page does before it opens anything. */
    const ask = (store: SaveStore | null, text: Carried) => keeperOf(store).keeper.lookUp(text);

    test('is stored already after a departure, and new if the save failed', async () => {
      const store = new MemoryStore();
      const one = await start(store, carry(over));
      expect(await ask(store, await leaveIt(one.keeper, one.carried))).toBe('stored');
      const full = new MemoryStore();
      const two = await start(full, carry(over));
      full.put = () => Promise.reject(new Error('Full'));
      expect(await ask(full, await leaveIt(two.keeper, two.carried))).toBe('new');
      expect(await ask(null, { text: 'any', game: 'mine', newest: 0 })).toBe('new');
    });

    test('is over once the same game was saved further on, but not another', async () => {
      const store = new MemoryStore();
      const one = await start(store, carry(over));
      const text = await leaveIt(one.keeper, one.carried);
      const other = await start(store, carry(built, 'theirs'));
      await playOn(other.keeper, other.simulation, 1);
      expect(await ask(store, text)).toBe('stored');
      const next = await start(store, open(text));
      expect(await ask(store, text)).toBe('stored');
      await playOn(next.keeper, next.simulation, 1);
      expect(await ask(store, text)).toBe('over');
    });

    test('is not over because the old planet was recovered after its saves had failed', async () => {
      const store = new LeavingStore();
      const almost = editState(over, (state) => {
        if (state.journey) state.journey.countdown = 1;
      });
      const one = await start(store, carry(almost));
      store.full = store.hidden = true;
      ticks(one.simulation, 1);
      expect(await one.keeper.autosave()).toBe(false);
      store.hidden = false;
      const text = await leaveIt(one.keeper, one.carried);
      store.full = false;
      store.recover();
      const recovered = store.newest;
      expect(recovered.place).toBe(0);
      expect(await ask(store, text)).toBe('new');
      const next = await start(store, open(text));
      expect(hash(next.simulation)).toBe(hash(new Simulation(parseSave(text.text).state)));
      expect(next.simulation.state.journey?.place).toBe(1);
      // Continue leads to the new planet from here on.
      expect(store.newest.place).toBe(1);
      expect(store.newest.order).toBeGreaterThan(recovered.order);
    });

    test('is over if the player went back and played on, however early that is', async () => {
      const store = new MemoryStore();
      const early = await start(store, carry(built));
      await early.keeper.saveBeforeLeaving();
      const late = editState(over, (state) => void (state.tick += 5000));
      const one = await start(store, carry(late));
      const text = await leaveIt(one.keeper, one.carried);
      const back = await start(store, { kind: 'load', key: 'departure' });
      await playOn(back.keeper, back.simulation, 3);
      expect(back.simulation.state.tick).toBeLessThan(late.state.tick);
      expect(await ask(store, text)).toBe('over');
      expect((await start(store)).simulation.state.tick).toBe(back.simulation.state.tick);
    });

    test('is not over because of a later save that cannot be opened', async () => {
      const store = new MemoryStore();
      const one = await start(store, carry(over));
      const text = await leaveIt(one.keeper, one.carried);
      const next = await start(store, open(text));
      await playOn(next.keeper, next.simulation, 1);
      store.damage(store.newest.key);
      expect(await ask(store, text)).toBe('stored');
    });

    test('wins over the later saves of a first run, if the planet was left again', async () => {
      const store = new MemoryStore();
      const one = await start(store, carry(over));
      await one.keeper.save('slot-1');
      const first = await start(store, open(await leaveIt(one.keeper, one.carried)));
      await playOn(first.keeper, first.simulation, 5);
      await first.keeper.save('slot-2');
      // Back to the end of the first planet.
      const again = await start(store, { kind: 'load', key: 'slot-1' });
      const text = await leaveIt(again.keeper, again.carried);
      expect(store.records.get('slot-2')?.tick).toBeGreaterThan(landed.state.tick);
      expect(await ask(store, text)).toBe('stored');
      const second = await start(store, open(text));
      expect(hash(second.simulation)).toBe(hash(landed));
    });

    test('wins if the page before it could not save, although there are saves of that game', async () => {
      const store = new MemoryStore();
      const one = await start(store, carry(over));
      const text = await leaveIt(one.keeper, one.carried);
      // For example because another tab was open.
      const second = await start(null, open({ ...text, text: serializeSave(over.state, 0) }));
      const later = await leaveIt(second.keeper, second.carried);
      store.damage(store.newest.key, (was) => was.replace(/"tick":\d+/, '"tick":7'));
      expect(await ask(store, later)).toBe('new');
    });
  });

  describe('going back before a departure', () => {
    /** Leaves the planet that is open, and plays on for so many autosaves on the next. */
    const leaveFor = async (
      store: MemoryStore,
      from: Awaited<ReturnType<typeof start>>,
      saves = 3,
    ) => {
      const { keeper, simulation, carried } = from;
      await keeper.saveBeforeLeaving();
      expect(run(simulation, { type: 'overload' })).toEqual({ ok: true });
      while (!simulation.isLeaving) simulation.tick();
      await keeper.carryOn(1, there);
      const next = await start(store, { kind: 'carry_on', ...(carried[0] as Carried) });
      await playOn(next.keeper, next.simulation, saves);
      return next.simulation.state.tick;
    };
    const goBack = (store: MemoryStore, key = 'departure') => start(store, { kind: 'load', key });
    const barrows = (store: MemoryStore) =>
      [...store.records.values()].filter(({ place }) => place === 1).map(({ tick }) => tick);

    test('keeps the next planet, however long the old one is played again', async () => {
      const store = new MemoryStore();
      const reached = await leaveFor(store, await start(store, carry(built)));
      const back = await goBack(store);
      const kept = back.read().saves.find(isArrival);
      expect(kept).toMatchObject({ tick: reached, place: 1, game: 'mine' });
      await playOn(back.keeper, back.simulation, 5);
      expect(barrows(store)).toEqual([reached]);
      expect(back.read().saves.filter(isArrival)).toHaveLength(1);
      // The newest is the game that is played.
      expect((await start(store)).simulation.state.journey?.place).toBe(0);
      const again = await goBack(store, kept?.key);
      expect(again.simulation.state).toMatchObject({ tick: reached, journey: { place: 1 } });
    });

    test('and going on to the next planet keeps the old one that was played again', async () => {
      const store = new MemoryStore();
      const reached = await leaveFor(store, await start(store, carry(built)));
      const back = await goBack(store);
      await playOn(back.keeper, back.simulation, 5);
      const replayed = back.simulation.state.tick;
      const next = await goBack(store, back.read().saves.find(isArrival)?.key);
      expect(next.simulation.state).toMatchObject({ tick: reached, journey: { place: 1 } });
      await playOn(next.keeper, next.simulation, 5);
      const kept = next.read().saves.filter((save) => isArrival(save) && save.place === 0);
      expect(kept).toMatchObject([{ tick: replayed, game: 'mine' }]);
      // Neither way costs the other planet, and there are no copies.
      const again = await goBack(store, kept[0]?.key);
      expect(again.simulation.state).toMatchObject({ tick: replayed, journey: { place: 0 } });
      await playOn(again.keeper, again.simulation, 5);
      expect(again.read().saves.filter(isArrival)).toMatchObject([
        { tick: next.simulation.state.tick, place: 1 },
        { tick: replayed, place: 0 },
      ]);
    });

    test('an old planet that could not be kept is not replaced, and tried again', async () => {
      const store = new MemoryStore();
      await leaveFor(store, await start(store, carry(built)));
      const back = await goBack(store);
      await playOn(back.keeper, back.simulation, 3);
      const replayed = back.simulation.state.tick;
      const { move } = store;
      store.move = () => Promise.reject(new Error('Full'));
      const next = await goBack(store, back.read().saves.find(isArrival)?.key);
      expect(next.read().notice).toEqual({ kind: 'cannot_keep' });
      await playOn(next.keeper, next.simulation, 5);
      const cinders = () =>
        [...store.records.values()].filter(({ place }) => place === 0).map(({ tick }) => tick);
      expect(cinders()).toContain(replayed);
      store.move = move;
      await playOn(next.keeper, next.simulation, 5);
      expect(next.read().notice).toBeNull();
      expect(cinders()).toContain(replayed);
    });

    test('a departure without going back keeps nothing but the save before it', async () => {
      const store = new MemoryStore();
      const first = await start(store, carry(built));
      await playOn(first.keeper, first.simulation, 3);
      await leaveFor(store, first, 1);
      // The page is loaded again while autosaves of the old planet are still there.
      const next = await start(store);
      expect(next.simulation.state.journey?.place).toBe(1);
      await playOn(next.keeper, next.simulation, 5);
      expect(next.read().saves.filter(isArrival)).toEqual([]);
    });

    test('from any earlier save, not only that before the departure', async () => {
      const store = new MemoryStore();
      const first = await start(store, carry(built));
      await first.keeper.save('slot-1');
      const reached = await leaveFor(store, first);
      const back = await goBack(store, 'slot-1');
      await playOn(back.keeper, back.simulation, 4);
      expect(barrows(store)).toEqual([reached]);
    });

    test('again and again makes no copies and costs other games nothing', async () => {
      const store = new MemoryStore();
      for (let i = 0; i < 6; i++) {
        const other = await start(store, { kind: 'new', ground: { seed: i + 1, map: 'square' } });
        build(other.simulation, { type: 'conveyor', x: 108, y: 108, rotation: 0 });
        await playOn(other.keeper, other.simulation, 1);
      }
      const reached = await leaveFor(store, await start(store, carry(built)));
      const others = () => keys(store).filter((key) => /^left-\d$/.test(key));
      expect(others()).toHaveLength(5);
      const before = others().map((key) => store.records.get(key));
      for (let i = 0; i < 4; i++) {
        const back = await goBack(store);
        await playOn(back.keeper, back.simulation, 4);
      }
      expect(others().map((key) => store.records.get(key))).toEqual(before);
      expect(barrows(store)).toEqual([reached]);
    });

    test('a kept planet that was played on replaces itself', async () => {
      const store = new MemoryStore();
      await leaveFor(store, await start(store, carry(built)));
      const back = await goBack(store);
      const kept = back.read().saves.find(isArrival);
      const next = await goBack(store, kept?.key);
      await playOn(next.keeper, next.simulation, 4);
      const last = await goBack(store);
      expect(last.read().saves.filter(isArrival)).toMatchObject([
        { key: kept?.key, tick: next.simulation.state.tick },
      ]);
    });

    test('a second departure has a planet of its own, and both can be returned to', async () => {
      const store = new MemoryStore();
      const one = await leaveFor(store, await start(store, carry(built)));
      const back = await goBack(store);
      ticks(back.simulation, 50);
      const two = await leaveFor(store, back, 4);
      // The last departure counts.
      expect(store.records.get('departure')?.tick).toBe(built.state.tick + 50);
      expect(barrows(store)).toContain(one);
      // Going to the first planet must not cost the second, and the other way round.
      const kept = [...store.records.values()].find((save) => isArrival(save));
      const first = await goBack(store, kept?.key);
      await playOn(first.keeper, first.simulation, 4);
      expect(barrows(store)).toContain(two);
      const last = await goBack(store);
      await playOn(last.keeper, last.simulation, 4);
      expect(barrows(store).sort()).toEqual([first.simulation.state.tick, two].sort());
    });

    test('another game played in between does not cost the planet either', async () => {
      const store = new MemoryStore();
      const reached = await leaveFor(store, await start(store, carry(built)));
      const other = await start(store, { kind: 'new', ground: { seed: 1, map: 'square' } });
      build(other.simulation, { type: 'conveyor', x: 108, y: 108, rotation: 0 });
      await playOn(other.keeper, other.simulation, 4);
      // It lies among the games that were left now.
      const back = await goBack(store);
      await playOn(back.keeper, back.simulation, 4);
      const again = await start(store, { kind: 'new', ground: { seed: 2, map: 'square' } });
      build(again.simulation, { type: 'conveyor', x: 108, y: 108, rotation: 0 });
      await playOn(again.keeper, again.simulation, 4);
      expect(barrows(store)).toEqual([reached]);
    });

    test('a damaged last save does not take the place of one that opens', async () => {
      const store = new MemoryStore();
      const reached = await leaveFor(store, await start(store, carry(built)));
      store.damage(store.newest.key);
      const back = await goBack(store);
      expect(back.read().saves.filter(isArrival)).toMatchObject([{ tick: reached - 10 }]);
    });

    test('a save with a journey that makes no sense does not stop the start', async () => {
      const store = new MemoryStore();
      const reached = await leaveFor(store, await start(store, carry(built)));
      store.damage(store.newest.key, (text) => text.replace('"before":', '"after":'));
      const back = await goBack(store);
      expect(back.simulation.state.journey?.place).toBe(0);
      expect(back.read().saves.filter(isArrival)).toMatchObject([{ tick: reached - 10 }]);
    });

    test('a kept planet whose save has no journey does not stop the start', async () => {
      const store = new MemoryStore();
      const reached = await leaveFor(store, await start(store, carry(built)));
      await goBack(store);
      const kept = [...store.records.values()].find(isArrival);
      if (!kept) throw new Error('Nothing kept');
      const text = '{"version":12,"savedAt":0,"state":{}}';
      const newer = { ...kept, key: 'auto-1', order: store.newest.order + 1 };
      store.records.set('auto-1', newer);
      store.damage(kept.key, () => text);
      const back = await goBack(store);
      expect(back.simulation.state.journey?.place).toBe(0);
      expect(store.records.get(kept.key)?.text).toBe(text);
      expect(barrows(store)).toContain(reached);
    });

    test('nothing is replaced if it cannot be kept, which is told and tried again', async () => {
      const store = new MemoryStore();
      const reached = await leaveFor(store, await start(store, carry(built)));
      const { move } = store;
      store.move = () => Promise.reject(new Error('Full'));
      const back = await goBack(store);
      expect(back.read().notice).toEqual({ kind: 'cannot_keep' });
      await playOn(back.keeper, back.simulation, 5);
      expect(barrows(store)).toContain(reached);
      expect(back.simulation.state.tick).toBe(store.newest.tick);
      expect(back.read().notice).toEqual({ kind: 'cannot_keep' });
      // Another game must not replace it either.
      const other = await start(store, { kind: 'new', ground: { seed: 1, map: 'square' } });
      await playOn(other.keeper, other.simulation, 5);
      expect(barrows(store)).toContain(reached);
      const again = await start(store, { kind: 'load', key: 'departure' });
      store.move = move;
      await playOn(again.keeper, again.simulation, 1);
      expect(again.read().notice).toBeNull();
      expect(again.read().saves.filter(isArrival)).toMatchObject([{ tick: reached }]);
      await playOn(again.keeper, again.simulation, 5);
      expect(barrows(store)).toEqual([reached]);
    });

    test('an arrival that is brought back is still over, and a new one still wins', async () => {
      const store = new MemoryStore();
      const one = await start(store, carry(over));
      await one.keeper.saveBeforeLeaving();
      store.records.set('slot-1', { ...store.newest, ...recordOf(built), key: 'slot-1' });
      await one.keeper.carryOn(1, there);
      const text = one.carried[0] as Carried;
      const back = await goBack(store, 'slot-1');
      expect(await keeperOf(store).keeper.lookUp(text)).toBe('stored');
      await playOn(back.keeper, back.simulation, 1);
      expect(await keeperOf(store).keeper.lookUp(text)).toBe('over');
      run(back.simulation, { type: 'overload' });
      while (!back.simulation.isLeaving) back.simulation.tick();
      await back.keeper.carryOn(1, there);
      expect(await keeperOf(store).keeper.lookUp(back.carried[0] as Carried)).toBe('stored');
    });
  });

  test('a second tab that can save by then keeps the last autosave of the first', async () => {
    const store = new MemoryStore();
    const first = await start(store);
    build(first.simulation, { type: 'furnace', x: 108, y: 108, rotation: 0 });
    await playOn(first.keeper, first.simulation, 1);
    const second = await start(store, carry(landed));
    await playOn(second.keeper, second.simulation, 5);
    expect(store.records.get('left-1')?.tick).toBe(10);
  });
});
