import { describe, expect, test } from 'vitest';
import { SaveKeeper } from '../../src/app/saveKeeper';
import type { SaveRecord, SaveStore } from '../../src/saves/saveStore';
import type { SavesModel } from '../../src/shared/savesModel';
import type { Simulation } from '../../src/simulation/simulation';
import { build, hash, ticks } from './factory';

class MemoryStore implements SaveStore {
  records = new Map<string, SaveRecord>();
  failing = false;
  list = () => this.#answer(() => [...this.records.values()].map((record) => ({ ...record })));
  put = (record: SaveRecord) => this.#answer(() => void this.records.set(record.key, record));
  move = (from: string, record: SaveRecord) =>
    this.#answer(() => {
      this.records.delete(from);
      this.records.set(record.key, record);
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

/** Opens the page: what a start of the browser does. */
async function start(store: SaveStore | null, requested: string | null = null) {
  let model: SavesModel | null = null;
  const leftFor: string[] = [];
  const keeper = new SaveKeeper({
    store,
    seed: 1,
    now: () => 1000,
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

    const next = await start(store, 'auto-1');
    expect(next.simulation.state.tick).toBe(10);
    expect(next.read().notice).toBeNull();
  });

  test('a new game saves the current one first', async () => {
    const store = new MemoryStore();
    const { keeper, simulation, leftFor } = await start(store);
    ticks(simulation, 7);
    await keeper.newGame();
    expect(store.newest.tick).toBe(7);
    expect(leftFor).toEqual(['new']);
    expect((await start(store, 'new')).simulation.state.tick).toBe(0);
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
    await keeper.newGame();
    expect(leftFor).toEqual([]);
    expect(read().notice).toEqual({ kind: 'save_failed' });
  });
});
