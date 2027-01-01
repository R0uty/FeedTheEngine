import { describe, expect, test, vi } from 'vitest';
import { COUNTDOWN_TICKS, FIELD, GATE, STARTER_KIT } from '../../src/data/journey';
import type { Placement } from '../../src/shared/building';
import type { GuideStep } from '../../src/shared/guide';
import type { ItemCounts, ItemId } from '../../src/shared/items';
import { TECHNOLOGY_IDS } from '../../src/shared/technology';
import { Fields } from '../../src/simulation/fields';
import { LogisticsNetwork } from '../../src/simulation/logistics';
import { Search } from '../../src/simulation/search';
import { Simulation } from '../../src/simulation/simulation';
import { guideText } from '../../src/ui/guideText';
import { FieldMap } from '../../src/world/fields';
import type { WorldMap } from '../../src/world/generateWorld';
import { makeGrid } from '../../src/world/grid';
import {
  ALL_SEEN,
  arriveOnRound,
  at,
  build,
  coreOf,
  editState,
  engineOf,
  line,
  machine,
  PLENTY,
  run,
  SEED,
  ticks,
  type EditableState,
} from './factory';
import { beside, corrupted, editGate, withGate } from './gateSite';

/** With something known, so that no hint is about research. */
const learned = (state: EditableState) => {
  state.technologies = TECHNOLOGY_IDS.slice(0, 6);
};
const textOf = ({ guide, progress }: Simulation) => guideText(guide, progress);

/** A Gate that is built up, and what the Core holds. */
const builtUp = (stock: ItemCounts = PLENTY, cargo: ItemCounts = {}) =>
  editGate(withGate().simulation, (gate, state) => {
    gate.built = { ...GATE.cost };
    gate.cargo = cargo;
    learned(state);
    for (const b of state.planets.home.buildings) if (b.type === 'core') b.stock = { ...stock };
  });

/** Right after a landing on a round map, with a long history on the planet before. */
function landed(): Simulation {
  const simulation = editState(builtUp({ ...STARTER_KIT }), (state) => {
    state.statistics.crafted = { iron_plate: 5000 };
    state.statistics.extracted = { iron_ore: 5000 };
  });
  expect(run(simulation, { type: 'overload' })).toEqual({ ok: true });
  ticks(simulation, COUNTDOWN_TICKS);
  const there = new Simulation(arriveOnRound(simulation, 1));
  expect(there.state.journey?.place).toBe(1);
  return there;
}

describe('on planet 2', () => {
  test('it starts from nothing made', () => {
    const simulation = landed();
    expect(simulation.guide.kind).not.toBe('feeding');
    expect(simulation.guide).toHaveProperty('building');
    // Stage 11 wants iron plates, of which 5,000 were made on the planet before.
    const later = editState(simulation, (state) => {
      state.planets.home.seen = ALL_SEEN;
      for (const b of state.planets.home.buildings) if (b.type === 'engine') b.stage = 10;
    });
    expect(later.guide).toMatchObject({ kind: 'extract', item: 'iron_ore' });
    const found = later.planet('home')?.search('iron_ore', 'extractor');
    if (found?.kind !== 'here') throw new Error('No iron');
    const near: Placement[] = [];
    for (let i = 0; i < 25; i++)
      near.push(machine('extractor', found.at.x - 2 + (i % 5), found.at.y - 2 + Math.floor(i / 5)));
    const place = near.find((placement) => later.checkPlacements([placement]).ok);
    if (!place) throw new Error('No room');
    build(later, place, machine('furnace', 60, 128));
    const ready = editState(later, (state) => {
      for (const b of state.planets.home.buildings)
        if (b.type === 'furnace') b.recipeId = 'smelt_iron_plate';
    });
    expect(ready.guide).toEqual({ kind: 'lead', item: 'iron_ore', to: 'furnace' });
  });

  test('after stage 12 there is nothing to leave by', () => {
    const simulation = editState(landed(), (state) => {
      state.technologies = TECHNOLOGY_IDS.slice(0, 10);
      for (const b of state.planets.home.buildings) if (b.type === 'engine') b.stage = 12;
    });
    expect(simulation.guide).toEqual({ kind: 'done' });
    expect(textOf(simulation)).toBe(
      'The Engine has all it asked for. It still accepts more. No Gate leads on from this planet.',
    );
    expect(guideText({ kind: 'done' }, { ...simulation.progress, place: null })).toBe(
      'The Engine has all it asked for. It still accepts more.',
    );
  });
});

describe('after stage 6', () => {
  test('the Gate comes first, and what it is made of next', () => {
    const { simulation, site } = withGate(editState(corrupted(), learned));
    expect(editState(corrupted(), learned).guide).toEqual({ kind: 'gate' });
    // Nothing makes steel here, so the guide goes back to where it comes from.
    expect(simulation.guide).toMatchObject({ kind: 'extract' });
    const [, , , west] = beside(site);
    build(simulation, { type: 'conveyor', ...west });
    /** Everything it is made of was made, and one of each has arrived. */
    const under = (built: ItemCounts, onBelt: ItemId[]) =>
      editGate(simulation, (gate, state) => {
        gate.built = built;
        state.statistics.crafted = {
          steel: 9,
          resonator: 9,
          relay: 9,
          iron_plate: 9,
          copper_plate: 9,
        };
        state.statistics.extracted = { iron_ore: 9, coal: 9, crystal: 9, copper_ore: 9 };
        const { buildings } = state.planets.home;
        const idle = { rotation: 0, enabled: true, crafting: false, progress: 0 } as const;
        for (const [type, recipeId] of [
          ['extractor', 'extract_iron_ore'],
          ['extractor', 'extract_coal'],
          ['extractor', 'extract_copper_ore'],
          ['furnace', 'smelt_iron_plate'],
          ['furnace', 'smelt_copper_plate'],
          ['arc_furnace', 'forge_steel'],
          ['assembler', 'assemble_relay'],
          ['assembler', 'assemble_resonator'],
          ['deep_extractor', 'extract_crystal'],
        ] as const) {
          const [x, y] = [40 + 8 * (state.nextId % 8), 60];
          buildings.push({
            id: state.nextId++,
            type,
            x,
            y,
            ...idle,
            recipeId,
            input: {},
            output: {},
          });
          if (['furnace', 'extractor'].includes(type)) continue;
          buildings.push({ id: state.nextId++, type: 'power_pole', x: x + 3, y, rotation: 0 });
          const generator = { x: x + 3, y: y + 1, rotation: 0, fuel: {}, energy: 1e9 } as const;
          buildings.push({ id: state.nextId++, type: 'generator', ...generator });
        }
        for (const b of buildings)
          if (b.type === 'conveyor' && b.x === west.x && b.y === west.y)
            b.items = onBelt.map((item, i) => ({ item, pos: 100 - 64 * i, from: 0 }));
      });
    expect(under({}, []).guide).toEqual({ kind: 'lead', item: 'relay', to: 'gate' });
    const second = under({ relay: 200, steel: 1 }, []);
    expect(second.guide).toEqual({ kind: 'lead', item: 'resonator', to: 'gate' });
    expect(textOf(second)).toBe(
      'Draw a conveyor that brings Resonator to the Demon Gate. The Engine needs no more of it, but takes all it gets.',
    );
    const last = under({ relay: 200, resonator: 100, steel: 40 }, ['steel']);
    expect(last.guide).toEqual({ kind: 'build_up', item: 'steel', have: 40, needed: 200 });
    expect(textOf(last)).toBe(
      'The Demon Gate has 40 of 200 Steel. It takes cargo once it is built up.',
    );
  });

  test('then the Core needs the starter kit', () => {
    const simulation = editState(builtUp({ ...STARTER_KIT, stone: 49 }), (state) => {
      state.statistics.extracted = { stone: 9 };
    });
    // The Extractor that brings it can still be paid.
    expect(simulation.guide).toMatchObject({ kind: 'extract', item: 'stone' });
    const { progress } = simulation;
    const step: GuideStep = {
      kind: 'supply',
      item: 'stone',
      have: 49,
      needed: 50,
      building: 'departure',
    };
    expect(guideText(step, progress)).toBe(
      'The Core has 49 of 50 Stone for the departure. Draw a conveyor that brings it more.',
    );
    expect(guideText({ ...step, item: 'steel' }, progress)).toContain('takes all it gets.');
    expect(guideText({ kind: 'recycle', building: 'departure' }, progress)).toContain(
      'pay for the departure',
    );
  });

  test('then there is cargo to load, or less of it', () => {
    const simulation = builtUp(PLENTY, { steel: 340 });
    expect(simulation.guide).toEqual({ kind: 'load', count: 340, capacity: GATE.cargo });
    expect(textOf(simulation)).toBe(
      'The Demon Gate holds 340 of 1,000 items of cargo. Lead more to it, or click the Engine and overload it to leave with less.',
    );
    expect(simulation.departure.problem).toBeNull();
  });

  test('a full Gate leaves only one thing to do, and then nothing', () => {
    const simulation = builtUp(PLENTY, { steel: GATE.cargo });
    expect(simulation.guide).toEqual({ kind: 'overload' });
    expect(run(simulation, { type: 'overload' })).toEqual({ ok: true });
    for (const left of [COUNTDOWN_TICKS, 0]) {
      expect(simulation.state.journey?.countdown).toBe(left);
      expect(simulation.guide).toEqual({ kind: 'leaving' });
      // A full one takes no more.
      expect(textOf(simulation)).toContain('until the end, as long as it has room.');
      ticks(simulation, left);
    }
    ticks(simulation, 1);
    expect(simulation.state.journey?.place).toBe(1);
  });

  test('every hint can be followed, whatever the Gate and the Core hold', () => {
    const kinds = new Set<string>();
    const check = (simulation: Simulation) => {
      const { guide, departure, state } = simulation;
      expect(textOf(simulation)).toMatch(/^[A-Z][^_]*[.]$/);
      const { buildings } = state.planets.home;
      const hasGate = buildings.some(({ type }) => type === 'gate');
      expect(guide.kind === 'leaving').toBe(departure.countdown !== null);
      if (guide.kind === 'load' || guide.kind === 'overload') expect(departure.problem).toBeNull();
      if (guide.kind === 'gate') expect(hasGate).toBe(false);
      if (guide.kind === 'build_up' || ('to' in guide && guide.to === 'gate'))
        expect(hasGate).toBe(true);
      if ('building' in guide && guide.building === 'gate') throw new Error('It has a hint');
      kinds.add(guide.kind);
    };
    const stocks = [{}, { iron_plate: 100, stone: 50 }, STARTER_KIT, PLENTY];
    const edited = (start: Simulation, stock: ItemCounts, edit: (state: EditableState) => void) =>
      editState(start, (state) => {
        for (const b of state.planets.home.buildings) if (b.type === 'core') b.stock = { ...stock };
        edit(state);
      });
    const [empty, standing] = [corrupted(), withGate().simulation];
    for (const isLearned of [true, false])
      for (const stock of stocks) {
        const learn = (state: EditableState) => {
          if (isLearned) learned(state);
        };
        check(edited(empty, stock, learn));
        for (const built of [{}, { steel: 200 }])
          check(
            edited(
              editGate(standing, (gate) => (gate.built = { ...built })),
              stock,
              learn,
            ),
          );
        for (const cargo of [{}, { iron_plate: 7 }, { cog: GATE.cargo }])
          for (const countdown of [null, 600, 0])
            check(
              edited(builtUp(stock, cargo), stock, (state) => {
                learn(state);
                if (!isLearned) state.technologies = [];
                if (countdown === null || !state.journey) return;
                state.journey.countdown = countdown;
                for (const b of state.planets.home.buildings)
                  if (b.type === 'gate') b.kit = { ...STARTER_KIT };
              }),
            );
      }
    const next = landed();
    for (const stage of [6, 7, 8, 9, 10, 11, 12])
      for (const stock of stocks)
        check(
          edited(next, stock, (state) => {
            for (const b of state.planets.home.buildings) if (b.type === 'engine') b.stage = stage;
          }),
        );
    expect([...kinds]).toEqual(
      expect.arrayContaining(['gate', 'extract', 'load', 'overload', 'leaving']),
    );
  });

  describe('a factory that no longer brings what the kit lacks', () => {
    /** Iron plates go to the Core, which has too few of them. */
    const kitLine = () => {
      const simulation = builtUp({ ...PLENTY, iron_plate: 1000 });
      const { world } = simulation;
      const start = editState(simulation, (state) => {
        state.planets.home.seen = ALL_SEEN;
      });
      const drills: Placement[] = [];
      for (let y = 60; y < 196; y++)
        for (let x = 60; x < 196; x++)
          if (world.depositAt(x, y) === 'iron_ore') drills.push(machine('extractor', x, y, 0));
      /** The Extractor, the Furnace beside it, and all the way to the Core. */
      const core = coreOf(start);
      for (const drill of drills) {
        const [x, y] = [drill.x, drill.y];
        const furnace = machine('furnace', x + 3, y, 0);
        for (const isBent of [false, true]) {
          const belts = line(
            [x + 5, y],
            [core.x + 1, core.y > y ? core.y - 1 : core.y + 4],
            isBent,
          );
          const all = [drill, { type: 'conveyor', x: x + 2, y, rotation: 0 } as const, furnace];
          const last = belts.at(-1);
          if (last) belts[belts.length - 1] = { ...last, rotation: core.y > y ? 1 : 3 };
          if (!start.checkPlacements([...all, ...belts]).ok) continue;
          build(start, ...all, ...belts);
          return { simulation: start, link: { x: x + 2, y } };
        }
      }
      throw new Error('No line fits');
    };
    const short = (simulation: Simulation) =>
      editState(simulation, (state) => {
        for (const b of state.planets.home.buildings)
          if (b.type === 'core') b.stock.iron_plate = 40;
      });

    test('is told that power is short', () => {
      const { simulation } = kitLine();
      ticks(simulation, 4000);
      const dark = editState(short(simulation), (state) => {
        // An Assembler at work, and a Generator without coal.
        const place = (x: number) => ({ id: state.nextId++, x, y: 40, rotation: 0 }) as const;
        state.planets.home.buildings.push(
          { ...place(40), type: 'generator', fuel: {}, energy: 0 },
          { ...place(42), type: 'power_pole' },
          {
            ...{ ...place(44), type: 'assembler', recipeId: 'assemble_cog', enabled: true },
            ...{ crafting: true, progress: 1, input: {}, output: {} },
          },
        );
      });
      ticks(dark, 1300);
      expect(dark.guide).toMatchObject({ kind: 'extract', item: 'coal' });
    });

    test('is told what is missing, not that more is on its way', () => {
      const { simulation, link } = kitLine();
      ticks(simulation, 4000);
      const works = short(simulation);
      expect(works.guide).toMatchObject({ kind: 'collect', item: 'iron_plate' });
      ticks(works, 1300);
      // One Extractor would take a quarter of an hour.
      expect(works.guide).toMatchObject({ kind: 'more', to: 'departure' });
      expect(textOf(works)).toContain('is what holds the departure up.');
      run(works, { type: 'remove_building', id: at(works, link.x, link.y).id });
      ticks(works, 4000);
      expect(works.guide).toEqual({ kind: 'lead', item: 'iron_ore', to: 'furnace' });
    });

    test('is not told to demolish something while plates still come', () => {
      const { simulation } = kitLine();
      ticks(simulation, 4000);
      const poor = editState(simulation, (state) => {
        for (const b of state.planets.home.buildings)
          if (b.type === 'core') Object.assign(b.stock, { iron_plate: 20, stone: 7 });
      });
      ticks(poor, 1300);
      // All plates but one are spent, so the Core has gained nothing in the last minute.
      const tiles = Array.from({ length: 200 }, (_, i) => ({ x: 60 + i, y: 70 }));
      for (const tile of tiles) {
        const belt = { type: 'conveyor', ...tile, rotation: 0 } as const;
        if ((coreOf(poor).stock.iron_plate ?? 0) <= 1) break;
        if (poor.checkPlacements([belt]).ok) build(poor, belt);
      }
      expect(coreOf(poor).stock).toMatchObject({ iron_plate: 1, stone: 7 });
      ticks(poor, 120);
      // The Extractor for stone needs more plates. A second Furnace for them needs stone, which nothing brings.
      const have = coreOf(poor).stock.iron_plate;
      expect(poor.guide).toEqual({
        ...{ kind: 'collect', item: 'iron_plate', have, needed: 10, building: 'extractor' },
      });
    });
  });
});

describe('power that is short for want of coal', () => {
  test('asks for the conveyor to the Generator that has none', () => {
    const start = foundry(() => undefined);
    const free = { rotation: 0 } as const;
    const opened = editState(start, (state) => {
      for (const b of state.planets.home.buildings)
        if (b.type === 'engine') Object.assign(b, { stage: 2, delivered: { relay: 150, cog: 1 } });
    });
    const places = [
      [60, 100],
      [66, 100],
      [72, 100],
      [78, 100],
      [84, 100],
      [90, 100],
      [96, 100],
    ] as const;
    // Seven Assemblers need 1,050 kW, and one Generator gives 900.
    for (const [x, y] of places) {
      build(opened, machine('assembler', x, y, 0));
      const { id } = at(opened, x, y);
      run(opened, { type: 'set_recipe', id, recipeId: 'assemble_cog' });
      build(opened, { type: 'power_pole', x: x + 3, y: y + 3, ...free });
    }
    build(opened, { type: 'generator', x: 60, y: 104, ...free });
    build(opened, { type: 'generator', x: 66, y: 104, ...free });
    build(opened, { type: 'conveyor', x: 59, y: 104, ...free });
    const coal = (state: EditableState, hasBoth: boolean) => {
      state.statistics.crafted = { iron_plate: 9, cog: 9 };
      state.statistics.extracted = { iron_ore: 9, coal: 9 };
      const idle = { enabled: true, crafting: false, progress: 0, input: {}, output: {} } as const;
      state.planets.home.buildings.push({
        ...{ id: state.nextId++, type: 'extractor', x: 40, y: 40, ...free },
        ...{ ...idle, recipeId: 'extract_coal' },
      });
      let generators = 0;
      for (const b of state.planets.home.buildings) {
        if (b.type === 'assembler') Object.assign(b, { crafting: true, progress: 1 });
        if (b.type === 'generator' && (generators++ === 0 || hasBoth)) b.energy = 1e9;
        if (b.type === 'conveyor' && b.x === 59) b.items = [{ item: 'coal', pos: 0, from: 0 }];
      }
    };
    const dark = editState(opened, (state) => {
      coal(state, false);
    });
    expect(dark.power.normal?.shortage).toBe(true);
    expect(dark.guide).toEqual({ kind: 'lead', item: 'coal', to: 'generator' });
    const lit = editState(opened, (state) => {
      coal(state, true);
    });
    expect(lit.power.normal?.shortage).toBe(false);
  });
});

describe('what blocks a Gate', () => {
  /** Conveyors into the Gate from the west and the north, with the front items first. */
  const loaded = (
    built: ItemCounts,
    west: ItemId[],
    north: ItemId[] = [],
    upstream: ItemId[] = [],
  ) => {
    const { simulation, site } = withGate();
    const [top, , , left] = beside(site);
    const back = { ...left, x: left.x - 1 };
    for (const tile of [top, left, back]) build(simulation, { type: 'conveyor', ...tile });
    return editGate(simulation, (gate, state) => {
      gate.built = built;
      const put = (tile: { x: number; y: number }, items: ItemId[]) => {
        for (const b of state.planets.home.buildings)
          if (b.type === 'conveyor' && b.x === tile.x && b.y === tile.y)
            b.items = items.map((item, i) => ({ item, pos: 256 - 64 * i, from: 0 }));
      };
      put(left, west);
      put(top, north);
      put(back, upstream);
    });
  };
  const most = { steel: 200, resonator: 100, relay: 150 };

  test('is named if a part it lacks is behind it', () => {
    const simulation = loaded(most, ['cog', 'relay']);
    expect(simulation.guide).toEqual({ kind: 'blocked', item: 'cog', to: 'gate' });
    expect(textOf(simulation)).toBe(
      'Cog blocks a conveyor into the Demon Gate, which takes no more of it until it is built up. Give each item its own conveyor.',
    );
    // The 201st steel, and further back than the last conveyor.
    const steel: ItemId[] = ['steel', 'steel', 'steel', 'steel'];
    expect(loaded(most, steel, [], ['steel', 'relay']).guide).toMatchObject({
      kind: 'blocked',
      item: 'steel',
    });
    ticks(simulation, 600);
    expect(simulation.guide.kind).toBe('blocked');
  });

  test('is not named if nothing the Gate lacks is behind it, or if that comes another way', () => {
    expect(loaded(most, ['cog', 'steel']).guide.kind).not.toBe('blocked');
    expect(loaded(most, ['cog', 'relay'], ['relay']).guide.kind).not.toBe('blocked');
    expect(loaded(most, ['relay', 'cog', 'relay']).guide.kind).not.toBe('blocked');
  });

  test('is not named once the Gate takes cargo, also when it is full', () => {
    const waiting = loaded(GATE.cost, ['cog', 'relay']);
    expect(waiting.guide.kind).not.toBe('blocked');
    const full = editGate(waiting, (gate) => (gate.cargo = { stone: GATE.cargo }));
    ticks(full, 100);
    expect(full.guide.kind).not.toBe('blocked');
  });

  test('is looked for only when it matters, and only for the parts the Gate lacks', () => {
    const blocker = vi.spyOn(LogisticsNetwork.prototype, 'gateBlocker');
    const travelling = vi.spyOn(LogisticsNetwork.prototype, 'isTravelling');
    try {
      expect(foundry(() => undefined).guide.kind).not.toBe('blocked');
      expect(loaded(GATE.cost, ['cog']).guide.kind).not.toBe('blocked');
      expect(blocker).not.toHaveBeenCalled();
      const simulation = loaded(most, ['cog', 'relay']);
      travelling.mockClear();
      expect(simulation.guide.kind).toBe('blocked');
      expect(new Set(travelling.mock.calls.map(([item]) => item))).toEqual(new Set(['relay']));
    } finally {
      vi.restoreAllMocks();
    }
  });
});

/** The iron field by the start of the square map. */
const IRON = 105 * 256 + 130;
const HOLDS = 39 * FIELD.perTile;
const { all } = new FieldMap(new Simulation(SEED).world);
/** The iron field in the south of the square map has lava on all sides. */
const isInLava = (key: number) =>
  key % 256 >= 105 && key % 256 <= 115 && key >> 8 >= 176 && key >> 8 <= 186;

/** A journey on the square map that feeds iron plates from one Extractor to the Engine. */
function foundry(edit: (state: EditableState) => void, seen = true): Simulation {
  const start = editState(
    new Simulation({ seed: SEED, map: 'square', rules: 'journey' }),
    (state) => {
      if (seen) state.planets.home.seen = ALL_SEEN;
      for (const b of state.planets.home.buildings) if (b.type === 'core') b.stock = { ...PLENTY };
    },
  );
  build(start, machine('extractor', 130, 109), machine('furnace', 130, 113));
  build(start, ...line([131, 111], [131, 112]), ...line([131, 115], [131, 123]));
  // Until the Furnace knows what it smelts.
  ticks(start, 200);
  return editState(start, edit);
}
const withIron = (left: number) => (state: EditableState) => {
  state.planets.home.taken = [[IRON, HOLDS - left]];
};
/** The Engine has had some, so that nothing but the field is worth a word. */
const underWay = (state: EditableState) => {
  state.statistics.crafted = { iron_plate: 1 };
  state.statistics.extracted = { iron_ore: 1 };
  for (const b of state.planets.home.buildings)
    if (b.type === 'engine') b.delivered = { iron_plate: 90 };
};

describe('a field that is worked', () => {
  const holding = (left: number) =>
    foundry((state) => {
      withIron(left)(state);
      underWay(state);
    });

  test('runs low below a fifth, and is empty at 0', () => {
    expect(holding(HOLDS / 5).guide).toEqual({ kind: 'feeding' });
    const low = holding(HOLDS / 5 - 1);
    expect(low.guide).toEqual({ kind: 'field_low', item: 'iron_ore', left: 779, holds: HOLDS });
    expect(textOf(low)).toBe(
      'A field of Iron Ore runs low: 779 of 3,900 left. Exhausted, it gives 10% of the speed. Machines on a fuller field keep up the pace.',
    );
    const empty = holding(0);
    expect(empty.guide).toEqual({ kind: 'field_empty', item: 'iron_ore' });
    expect(textOf(empty)).toBe(
      'A field of Iron Ore is exhausted. It still gives 10% of the speed. More machines, or another field, make up for it.',
    );
  });

  test('names the way to a fuller one while none is in sight', () => {
    const blind = (edit: (state: EditableState) => void = () => undefined, iron = 300) =>
      foundry((state) => {
        withIron(0)(state);
        underWay(state);
        for (const b of state.planets.home.buildings)
          if (b.type === 'core') b.stock.iron_ore = iron;
        edit(state);
      }, false);
    const empty = blind();
    expect(empty.guide).toMatchObject({
      ...{ kind: 'explore', item: 'iron_ore', building: 'extractor' },
      ...{ direction: 'west', glimpsed: true, exhausted: true },
    });
    expect(textOf(empty)).toContain('The way to more leads far west from');
    // Not while the Core has plenty of it.
    const rich = blind(undefined, 301);
    expect(rich.guide).toEqual({ kind: 'field_empty', item: 'iron_ore' });
    // The only one left lies in lava, where nobody can build.
    const closed = blind((state) => {
      state.planets.home.taken = all
        .filter(({ item, key }) => item === 'iron_ore' && !isInLava(key))
        .map(({ key, tiles }) => [key, tiles * FIELD.perTile]);
    });
    expect(all.some(({ item, key }) => item === 'iron_ore' && isInLava(key))).toBe(true);
    expect(closed.guide.kind).toBe('field_empty');
  });

  test('has no fuller one beside it once all run low', () => {
    const everywhere = (left: number) =>
      foundry((state) => {
        underWay(state);
        state.planets.home.taken = all
          .filter(({ item }) => item === 'iron_ore')
          .map(({ key, tiles }) => [key, tiles * FIELD.perTile - left]);
      });
    const low = everywhere(100);
    expect(low.guide).toMatchObject({ kind: 'field_low', item: 'iron_ore', isLast: true });
    expect(textOf(low)).toBe(
      'A field of Iron Ore runs low: 100 of 3,900 left. Exhausted, it gives 10% of the speed. More machines make up for it.',
    );
    expect(textOf(everywhere(0))).toBe(
      'A field of Iron Ore is exhausted. It still gives 10% of the speed. More machines make up for it.',
    );
  });

  test('comes after corruption that slows a machine down', () => {
    const start = foundry((state) => {
      withIron(100)(state);
      underWay(state);
      state.technologies = TECHNOLOGY_IDS.slice(0, 10);
      // Appetite, with only iron plates missing.
      for (const b of state.planets.home.buildings)
        if (b.type === 'engine')
          Object.assign(b, {
            stage: 10,
            from: 6,
            until: 12,
            delivered: { fettered_core: 100, iron_plate: 1490 },
          });
      if (state.journey) state.journey.place = 1;
    });
    expect(start.guide).toMatchObject({ kind: 'field_low' });
    const slowed = editState(start, (state) => {
      state.planets.home.corruption = [{ x: 256, y: 256, reach: 22 * 600 }];
    });
    expect(slowed.guide).toEqual({ kind: 'ward', building: 'extractor' });
  });

  test('is no longer named once a machine works a better one', () => {
    const simulation = holding(0);
    const { search } = simulation.planet('home') ?? {};
    const found = search?.('iron_ore', 'extractor');
    if (found?.kind !== 'here') throw new Error('No other field');
    const near = Array.from({ length: 49 }, (_, i) =>
      machine('extractor', found.at.x - 3 + (i % 7), found.at.y - 3 + Math.floor(i / 7)),
    );
    const place = near.find((placement) => simulation.checkPlacements([placement]).ok);
    if (!place) throw new Error('No room');
    build(simulation, place);
    expect(simulation.guide.kind).not.toBe('field_empty');
  });

  test('is not worth a word while the Core holds plenty of what only it takes', () => {
    const withStone = (count: number) => {
      const start = foundry((state) => {
        underWay(state);
        state.planets.home.taken = all
          .filter(({ item }) => item === 'stone')
          .map(({ key, tiles }) => [key, tiles * FIELD.perTile - 100]);
        for (const b of state.planets.home.buildings) if (b.type === 'core') b.stock.stone = count;
      });
      const found = start.planet('home')?.search('stone', 'extractor');
      if (found?.kind !== 'here') throw new Error('No stone');
      const near = Array.from({ length: 49 }, (_, i) =>
        machine('extractor', found.at.x - 3 + (i % 7), found.at.y - 3 + Math.floor(i / 7)),
      );
      const place = near.find((placement) => start.checkPlacements([placement]).ok);
      if (!place) throw new Error('No room');
      build(start, place);
      return start.guide;
    };
    expect(withStone(300)).toMatchObject({ kind: 'field_low', item: 'stone' });
    expect(withStone(2993)).toEqual({ kind: 'feeding' });
  });

  test('is not one that no machine works', () => {
    const simulation = foundry((state) => {
      const copper = all.find(({ item }) => item === 'copper_ore');
      if (!copper) throw new Error('No copper');
      state.planets.home.taken = [[copper.key, copper.tiles * FIELD.perTile]];
      underWay(state);
    });
    expect(simulation.guide).toEqual({ kind: 'feeding' });
  });
});

describe('an empty field', () => {
  const slow = (taken: EditableState['planets']['home']['taken']) => {
    const simulation = foundry((state) => {
      state.planets.home.taken = taken;
    });
    ticks(simulation, 3000);
    return simulation;
  };

  test('calls for another machine, on a field with ore left if there is one', () => {
    const simulation = slow([[IRON, HOLDS]]);
    expect(simulation.guide).toEqual({
      kind: 'more',
      building: 'extractor',
      item: 'iron_ore',
      onFresh: true,
    });
    expect(textOf(simulation)).toBe(
      'Iron Ore is what holds the Engine up. Place another Extractor on a field that is not exhausted.',
    );
    const everywhere = slow(all.map(({ key, tiles }) => [key, tiles * FIELD.perTile]));
    expect(everywhere.guide).toEqual({ kind: 'more', building: 'extractor', item: 'iron_ore' });
  });

  test('is slow, which is not a missing conveyor', () => {
    const start = foundry(() => undefined);
    run(start, { type: 'remove_building', id: at(start, 131, 117).id });
    for (const y of [118, 119]) run(start, { type: 'remove_building', id: at(start, 131, y).id });
    const opened = editState(start, (state) => {
      state.planets.home.taken = [[IRON, HOLDS]];
      state.planets.home.corruption = [{ x: 261, y: 219, reach: 30_000 }];
      for (const b of state.planets.home.buildings)
        if (b.type === 'engine') Object.assign(b, { stage: 2, delivered: { relay: 150, cog: 1 } });
    });
    // Cogs from two plates each: on corrupted ground, minutes can pass without one.
    build(opened, machine('assembler', 129, 117), ...line([130, 120], [130, 123]));
    build(opened, { type: 'power_pole', x: 132, y: 118, rotation: 0 });
    build(opened, { type: 'generator', x: 133, y: 117, rotation: 0 });
    const { id } = at(opened, 129, 117);
    expect(run(opened, { type: 'set_recipe', id, recipeId: 'assemble_cog' })).toEqual({ ok: true });
    const slower = editState(opened, (state) => {
      for (const b of state.planets.home.buildings) if (b.type === 'generator') b.energy = 1e9;
      state.statistics.crafted.cog = 1;
    });
    let idle = 0;
    for (let i = 0; i < 30; i++) {
      ticks(slower, 300);
      expect(slower.guide.kind).not.toBe('lead');
      idle += slower.rates.some(({ item, produced }) => item === 'cog' && produced > 0) ? 0 : 1;
    }
    expect(idle).toBeGreaterThan(0);
    expect(engineOf(slower).delivered.cog).toBeGreaterThan(1);
    // Two steps back, one really is missing.
    run(slower, { type: 'remove_building', id: at(slower, 131, 111).id });
    ticks(slower, 6000);
    expect(slower.guide).toEqual({ kind: 'lead', item: 'iron_ore', to: 'furnace' });
  });

  test('keeps what an Extractor costs until something makes it', () => {
    const simulation = editState(
      new Simulation({ seed: SEED, map: 'square', rules: 'journey' }),
      (state) => {
        for (const b of state.planets.home.buildings)
          if (b.type === 'core') b.stock = { iron_plate: 100, stone: 17 };
      },
    );
    build(simulation, machine('extractor', 130, 109));
    expect(coreOf(simulation).stock.stone).toBe(12);
    // A Furnace costs 10 stone, and the last Extractor that brings some costs 5.
    expect(simulation.guide).toMatchObject({ kind: 'extract', item: 'stone' });
  });
});

describe('the search in a journey', () => {
  /** Two fields of iron with one column of rock between them, and a third far away. */
  const size = 64;
  const world = {
    grid: makeGrid(size, size, false),
    start: { x: size / 2, y: size / 2 },
    depositAt: (x: number, y: number) => {
      if (y < 30 || y > 31) return null;
      return (x >= 28 && x <= 31) || (x >= 33 && x <= 36) || (x >= 50 && x <= 53)
        ? 'iron_ore'
        : null;
    },
    terrainAt: (x: number, y: number) => (x < 0 || y < 0 || x >= size || y >= size ? null : 'rock'),
    canReach: () => true,
    startDeposits: { iron_ore: [{ x: 30, y: 30 }] },
    distantDeposits: {},
  } as unknown as WorldMap;
  const FIRST = 30 * size + 28;
  const SECOND = 30 * size + 33;
  const core = { id: 1, type: 'core', x: 30, y: 36, rotation: 0, stock: {} } as const;
  const search = (taken: [number, number][], sightEndsAt = size) =>
    new Search({
      world,
      buildings: [core],
      isSeen: (x) => x < sightEndsAt,
      buildingAt: () => undefined,
      fields: new Fields(new FieldMap(world), taken),
    }).find('iron_ore', 'extractor');

  test('names the middle of a deposit only for the field that has the place', () => {
    expect(search([])).toEqual({ kind: 'here', at: { x: 30, y: 30 } });
    const found = search([[FIRST, 800]]);
    if (found.kind !== 'here') throw new Error('Nothing found');
    expect(found.at.x).toBeGreaterThanOrEqual(33);
  });

  test('says that what is in sight is exhausted', () => {
    const taken: [number, number][] = [
      [FIRST, 800],
      [SECOND, 800],
    ];
    const found = search(taken, 45);
    expect(found).toMatchObject({ kind: 'hidden', glimpsed: true, exhausted: true });
    if (found.kind !== 'hidden') throw new Error('Found');
    const { progress } = new Simulation(SEED);
    const step: GuideStep = {
      ...found,
      kind: 'explore',
      item: 'iron_ore',
      building: 'extractor',
    };
    expect(guideText(step, progress)).toMatch(
      /^The Iron Ore in sight is exhausted or has no room for another Extractor[.] The way to more /,
    );
  });
});
