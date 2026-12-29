import { describe, expect, test } from 'vitest';
import { SaveKeeper } from '../../src/app/saveKeeper';
import type { SaveRecord, SaveStore } from '../../src/saves/saveStore';
import type { Choice } from '../../src/shared/menu';
import type { SavesModel } from '../../src/shared/savesModel';
import type { Simulation } from '../../src/simulation/simulation';
import { build, hash, ticks } from './factory';

class MemoryStore implements SaveStore {
  records = new Map<string, SaveRecord>();
  failing = false;
  list = () => this.#answer(() => [...this.records.values()].map((record) => ({ ...record })));
  put = (record: SaveRecord) => this.#answer(() => void this.records.set(record.key, record));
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

let ids = 1;

/** Opens the page: what a start of the browser does. */
async function start(store: SaveStore | null, requested: Choice = { kind: 'continue' }) {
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
  });
  const simulation = await keeper.start(requested);
  const read = () => {
    if (!model) throw new Error('Nothing published');
    return model;
  };
  return { keeper, simulation, read, leftFor };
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
    });
    await keeper.list();
    expect(model).toMatchObject({ saves: [{ tick: 20 }, { tick: 10 }], enabled: true });
    await keeper.autosave();
    expect(store.records).toEqual(before);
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
