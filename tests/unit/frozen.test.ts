import { describe, expect, test } from 'vitest';
import { BARGE } from '../../src/data/barges';
import { STARTING_STOCK } from '../../src/data/buildings';
import { LANDING_STOCK } from '../../src/data/planets';
import type { Placement } from '../../src/shared/building';
import { ITEM_IDS, type ItemCounts, type ItemId } from '../../src/shared/items';
import { parseSave, serializeSave } from '../../src/saves/saveGame';
import { Simulation } from '../../src/simulation/simulation';
import { generateWorld } from '../../src/world/generateWorld';
import { footprint } from '../../src/world/placement';
import {
  build,
  coreOf,
  editState,
  expectAccountsToBalance,
  fill,
  hash,
  line,
  PLENTY,
  run,
  sandbox,
  SEED,
  ticks,
  tickUntil,
  type EditableState,
  ALL_SEEN,
} from './factory';

const PAD = { x: 110, y: 126 };
const TRIP = BARGE.ticks;

type Pad = Extract<EditableState['planets']['home']['buildings'][number], { type: 'barge_pad' }>;
const isPad = (building: { type: string }): building is Pad => building.type === 'barge_pad';

/** Changes a pad through a copy of the state. */
function editPad(simulation: Simulation, planet: 'home' | 'frozen', edit: (pad: Pad) => void) {
  return editState(simulation, (state) => {
    const pad = state.planets[planet]?.buildings.find(isPad);
    if (!pad) throw new Error('No pad');
    edit(pad);
  });
}

function padOf(simulation: Simulation, planet: 'home' | 'frozen') {
  const pad = simulation.state.planets[planet]?.buildings.find(
    (building) => building.type === 'barge_pad',
  );
  if (pad?.type !== 'barge_pad') throw new Error('No pad');
  return pad;
}

/** A pad at home that is ready for the landing. */
function ready(simulation = sandbox(), fuel: number = BARGE.fuelPerTrip): Simulation {
  build(simulation, { type: 'barge_pad', ...PAD, rotation: 0 });
  return editPad(simulation, 'home', (pad) => (pad.fuel = { refined_essence: fuel }));
}

const land = (simulation: Simulation) =>
  run(simulation, { type: 'land', id: padOf(simulation, 'home').id });

/** Both planets, with all that may be needed on the second. */
function landed(stock: ItemCounts = PLENTY): Simulation {
  const simulation = ready();
  expect(land(simulation)).toEqual({ ok: true });
  return editState(simulation, ({ planets }) => {
    for (const building of planets.frozen?.buildings ?? [])
      if (building.type === 'core') building.stock = { ...stock };
    if (planets.frozen) planets.frozen.seen = ALL_SEEN;
  });
}

function frozen(simulation: Simulation) {
  const planet = simulation.planet('frozen');
  if (!planet) throw new Error('Nobody has landed');
  return planet;
}

function buildThere(simulation: Simulation, ...placements: Placement[]) {
  const result = run(simulation, { type: 'place_buildings', planet: 'frozen', placements });
  if (!result.ok) throw new Error(`Cannot place: ${JSON.stringify(result)}`);
}

function stand(simulation: Simulation, x: number, y: number) {
  const building = frozen(simulation).buildingAt(x, y);
  if (!building) throw new Error(`Nothing at ${x}, ${y}`);
  return building;
}

/** A place for an Extractor on iron ore. */
function ironSite(simulation: Simulation) {
  const site = frozen(simulation).world.startDeposits.iron_ore;
  if (!site) throw new Error('No iron ore');
  return site;
}

function fuelHeaters(simulation: Simulation, coal: number): Simulation {
  return editState(simulation, ({ planets }) => {
    for (const building of planets.frozen?.buildings ?? [])
      if (building.type === 'heater') building.fuel = { coal };
  });
}

describe('the frozen planet', () => {
  test.each(Array.from({ length: 40 }, (_, seed) => seed))(
    'has what it should: seed %i',
    (seed) => {
      const world = generateWorld(seed, 'frozen');
      const { engineSite, coreSite, padSite, startDeposits, distantDeposits } = world;
      const lying = new Set<string>();
      for (let y = 0; y < world.grid.height; y++)
        for (let x = 0; x < world.grid.width; x++) {
          const deposit = world.depositAt(x, y);
          if (deposit) lying.add(deposit);
          expect(['snow', 'ice', 'chasm']).toContain(world.terrainAt(x, y));
        }
      expect([...lying].sort()).toEqual(['copper_ore', 'iron_ore', 'still_iron', 'stone']);
      expect(Object.keys(startDeposits).sort()).toEqual(['copper_ore', 'iron_ore', 'stone']);
      expect(padSite).not.toBeNull();
      if (!padSite) return;

      // What stands there from the start stands on free ground.
      for (const [type, site] of [
        ['core', coreSite],
        ['barge_pad', padSite],
        ['dead_engine', engineSite],
      ] as const)
        for (const { x, y } of footprint({ type, ...site, rotation: 0 })) {
          expect(world.terrainAt(x, y)).not.toBe('chasm');
          expect(world.depositAt(x, y)).toBeNull();
        }

      // Still Iron lies around the dead Engine, far away, with room for many Deep Extractors.
      const [site] = distantDeposits.still_iron;
      expect(site).toEqual({ x: engineSite.x + 4, y: engineSite.y + 4 });
      const distance = Math.hypot(engineSite.x + 4 - 128, engineSite.y + 4 - 128);
      expect(distance).toBeGreaterThan(40);
      expect(distance).toBeLessThan(60);
      let room = 0;
      for (let y = engineSite.y - 9; y < engineSite.y + 18; y += 3)
        for (let x = engineSite.x - 9; x < engineSite.x + 18; x += 3)
          if (
            footprint({ type: 'deep_extractor', x, y, rotation: 0 }).every(
              (tile) => world.depositAt(tile.x, tile.y) === 'still_iron',
            )
          )
            room += 1;
      expect(room).toBeGreaterThanOrEqual(12);

      // It can be reached on foot from the landing.
      const reached = new Set<number>();
      const open = [128 * world.grid.width + 128];
      for (let tile = open.pop(); tile !== undefined; tile = open.pop()) {
        const [x, y] = [tile % world.grid.width, Math.floor(tile / world.grid.width)];
        const terrain = world.terrainAt(x, y);
        if (reached.has(tile) || terrain === null || terrain === 'chasm') continue;
        reached.add(tile);
        if (x > 0) open.push(tile - 1);
        if (x < world.grid.width - 1) open.push(tile + 1);
        open.push(tile - world.grid.width, tile + world.grid.width);
      }
      expect(reached.has((engineSite.y - 3) * world.grid.width + engineSite.x)).toBe(true);
    },
  );

  test('is the same for the same seed', () => {
    const text = (seed: number) => {
      const world = generateWorld(seed, 'frozen');
      return Array.from({ length: 256 ** 2 }, (_, i) =>
        [world.terrainAt(i % 256, i >> 8), world.depositAt(i % 256, i >> 8)].join(),
      ).join();
    };
    expect(text(3)).toBe(text(3));
    expect(text(3)).not.toBe(text(4));
  });
});

describe('the landing', () => {
  test('is paid at home and brings a Core and a pad', () => {
    const simulation = ready();
    expect(simulation.planet('frozen')).toBeUndefined();
    const before = { ...coreOf(simulation).stock };
    expect(land(simulation)).toEqual({ ok: true });
    for (const item of ITEM_IDS)
      expect(coreOf(simulation).stock[item]).toBe((before[item] ?? 0) - (LANDING_STOCK[item] ?? 0));
    const { state, world } = frozen(simulation);
    expect(state.buildings.map(({ type }) => type)).toEqual(['dead_engine', 'core', 'barge_pad']);
    expect(state.buildings[1]).toMatchObject({ ...world.coreSite, stock: LANDING_STOCK });
    const [here, there] = [padOf(simulation, 'home'), padOf(simulation, 'frozen')];
    expect([here.partner, there.partner]).toEqual([there.id, here.id]);
    expect(here.fuel.refined_essence).toBe(0);
    expect(simulation.state.statistics.consumed).toEqual({ refined_essence: 10 });
  });

  test('is refused with a reason', () => {
    expect(run(sandbox(), { type: 'land', id: 2 })).toEqual({ ok: false, reason: 'not_a_pad' });
    expect(run(sandbox(), { type: 'land', id: 99 })).toEqual({ ok: false, reason: 'not_found' });
    expect(land(ready(sandbox(), 9))).toEqual({ ok: false, reason: 'no_fuel' });
    const poor = ready(sandbox(undefined, { ...PLENTY, relay: 99 }));
    expect(land(poor)).toEqual({ ok: false, reason: 'cannot_afford' });
    expect(coreOf(poor).stock.iron_plate).toBe(PLENTY.iron_plate);
    const twice = landed();
    expect(land(twice)).toEqual({ ok: false, reason: 'already_landed' });
  });

  test('never takes the means to start again', () => {
    const exact = { ...LANDING_STOCK, steel: 300, cog: 150, relay: 100, stone: 50 };
    expect(land(ready(sandbox(undefined, exact)))).toMatchObject({ reason: 'cannot_afford' });
    const enough = { ...exact, iron_plate: 500 + (STARTING_STOCK.iron_plate ?? 0) };
    expect(land(ready(sandbox(undefined, enough)))).toEqual({ ok: true });
  });

  test('its pad stays, as it is the way out of any trouble', () => {
    const simulation = landed();
    const { id } = padOf(simulation, 'frozen');
    expect(run(simulation, { type: 'remove_building', id })).toEqual({
      ok: false,
      reason: 'not_removable',
    });
  });

  test('opens with stage 12', () => {
    const placements: Placement[] = [{ type: 'barge_pad', ...PAD, rotation: 0 }];
    expect(run(sandbox(11), { type: 'place_buildings', placements })).toMatchObject({
      reason: 'locked',
    });
    expect(run(sandbox(12), { type: 'place_buildings', placements })).toEqual({ ok: true });
  });
});

describe('barges', () => {
  const waiting = (simulation: Simulation, items: ItemId[], fuel = 10) =>
    editPad(simulation, 'home', (pad) => {
      pad.outgoing = items;
      pad.fuel = { refined_essence: fuel };
    });

  test('take what waits there and back in two minutes', () => {
    let simulation = waiting(landed(), ['coal', 'steel']);
    simulation = editPad(simulation, 'frozen', (pad) => (pad.outgoing = ['still_iron']));
    ticks(simulation, 1);
    expect(padOf(simulation, 'home')).toMatchObject({
      outgoing: [],
      fuel: { refined_essence: 0 },
      barge: { at: 'going', cargo: ['coal', 'steel'] },
    });
    ticks(simulation, TRIP - 1);
    expect(padOf(simulation, 'frozen').incoming).toEqual([]);
    ticks(simulation, 1);
    expect(padOf(simulation, 'frozen')).toMatchObject({
      incoming: ['coal', 'steel'],
      outgoing: [],
    });
    expect(padOf(simulation, 'home').barge).toMatchObject({ at: 'returning' });
    ticks(simulation, TRIP);
    expect(padOf(simulation, 'home')).toMatchObject({
      incoming: ['still_iron'],
      barge: { at: 'home', cargo: [] },
    });
  });

  test('wait without fuel, and without anything to carry', () => {
    const hungry = waiting(landed(), ['coal'], 9);
    ticks(hungry, 10);
    expect(padOf(hungry, 'home').barge?.at).toBe('home');
    const idle = waiting(landed(), []);
    ticks(idle, 10);
    expect(padOf(idle, 'home')).toMatchObject({
      barge: { at: 'home' },
      fuel: { refined_essence: 10 },
    });
    // Something to fetch is reason enough.
    const fetching = editPad(idle, 'frozen', (pad) => (pad.outgoing = ['still_iron']));
    ticks(fetching, 1);
    expect(padOf(fetching, 'home').barge?.at).toBe('going');
  });

  test.each([
    [[], 200],
    [['deeper_holds'] as const, 300],
  ])('with the technologies %j carry %i items', (technologies, load) => {
    const simulation = editState(waiting(landed(), Array<ItemId>(450).fill('coal')), (state) => {
      state.technologies = [...technologies];
    });
    ticks(simulation, 1);
    expect(padOf(simulation, 'home').barge?.cargo).toHaveLength(load);
    expect(padOf(simulation, 'home').outgoing).toHaveLength(450 - load);
  });

  test('stay until all is unloaded', () => {
    let simulation = waiting(landed(), ['coal', 'coal', 'coal']);
    const full = Array<ItemId>(198).fill('stone');
    simulation = editPad(simulation, 'frozen', (pad) => (pad.incoming = full));
    ticks(simulation, TRIP + 100);
    expect(padOf(simulation, 'frozen').incoming).toHaveLength(200);
    expect(padOf(simulation, 'home').barge).toEqual({ at: 'there', left: 0, cargo: ['coal'] });
    simulation = editPad(simulation, 'frozen', (pad) => (pad.incoming = []));
    ticks(simulation, 1);
    expect(padOf(simulation, 'frozen').incoming).toEqual(['coal']);
    expect(padOf(simulation, 'home').barge?.at).toBe('returning');
  });

  test('conveyors load and unload them, with a port of its own for the fuel', () => {
    let simulation = landed();
    const { x, y } = PAD;
    const { padSite } = frozen(simulation).world;
    if (!padSite) throw new Error('No pad');
    const cargo = line([x - 8, y], [x - 1, y]);
    const fuel = line([x - 8, y + 3], [x - 1, y + 3]);
    build(simulation, ...cargo, ...fuel);
    simulation = editState(simulation, (state) => {
      fill(state, cargo, 'refined_essence');
      fill(state, fuel, 'refined_essence');
    });
    buildThere(simulation, ...line([padSite.x + 4, padSite.y + 1], [padSite.x + 6, padSite.y + 1]));
    tickUntil(simulation, () => padOf(simulation, 'home').barge?.at === 'going', 400);
    ticks(simulation, 300);
    // All of the cargo waits or flies, and fuel that does not fit stays outside.
    const pad = padOf(simulation, 'home');
    expect(pad.fuel.refined_essence).toBe(20);
    expect(pad.outgoing.length + (pad.barge?.cargo.length ?? 0)).toBe(32);
    tickUntil(simulation, () => padOf(simulation, 'home').barge?.at === 'returning', 2 * TRIP);
    ticks(simulation, 60);
    const belt = stand(simulation, padSite.x + 6, padSite.y + 1);
    expect(belt.type === 'conveyor' && belt.items.length).toBeGreaterThan(0);
  });

  test('take no other fuel, and none away from home', () => {
    let simulation = landed();
    const { padSite } = frozen(simulation).world;
    if (!padSite) throw new Error('No pad');
    const here = line([PAD.x - 3, PAD.y + 3], [PAD.x - 1, PAD.y + 3]);
    const there = line([padSite.x - 3, padSite.y + 3], [padSite.x - 1, padSite.y + 3]);
    build(simulation, ...here);
    buildThere(simulation, ...there);
    simulation = editState(simulation, (state) => {
      fill(state, here, 'coal');
      for (const building of state.planets.frozen?.buildings ?? [])
        if (building.type === 'conveyor')
          building.items = [{ item: 'refined_essence', pos: 100, from: 0 }];
    });
    ticks(simulation, 300);
    expect(padOf(simulation, 'home')).toMatchObject({ outgoing: [], fuel: { refined_essence: 0 } });
    expect(padOf(simulation, 'frozen')).toMatchObject({
      outgoing: ['refined_essence', 'refined_essence', 'refined_essence'],
      fuel: {},
    });
  });

  test('lose nothing when a pad is demolished on the way', () => {
    const simulation = waiting(landed(), ['coal', 'coal', 'steel']);
    ticks(simulation, 100);
    const before = coreOf(simulation).stock.coal ?? 0;
    run(simulation, { type: 'remove_building', id: padOf(simulation, 'home').id });
    expect(coreOf(simulation).stock.coal).toBe(before + 2);
    expect(padOf(simulation, 'frozen').partner).toBeNull();
    // The next pad takes over.
    build(simulation, { type: 'barge_pad', ...PAD, rotation: 1 });
    expect(padOf(simulation, 'frozen').partner).toBe(padOf(simulation, 'home').id);
  });

  test('bring everything back if the other pad is gone', () => {
    let simulation = landed();
    build(simulation, { type: 'barge_pad', x: PAD.x, y: PAD.y + 6, rotation: 0 });
    const { coreSite } = frozen(simulation).world;
    buildThere(simulation, { type: 'barge_pad', x: coreSite.x, y: coreSite.y + 7, rotation: 0 });
    const second = simulation.state.planets.home.buildings.findLast(
      (building) => building.type === 'barge_pad',
    );
    if (second?.type !== 'barge_pad' || second.partner === null) throw new Error('Not linked');
    const { id, partner } = second;
    simulation = editState(simulation, ({ planets }) => {
      for (const building of planets.home.buildings)
        if (building.type === 'barge_pad' && building.id === id)
          Object.assign(building, { outgoing: ['coal'], fuel: { refined_essence: 10 } });
    });
    ticks(simulation, 100);
    expect(run(simulation, { type: 'remove_building', id: partner })).toEqual({ ok: true });
    ticks(simulation, 2 * TRIP);
    expect(simulation.buildingById(id)).toMatchObject({
      incoming: ['coal'],
      partner: null,
      barge: { at: 'home', cargo: [] },
    });
  });
});

describe('the cold', () => {
  /** An Extractor on iron ore and a Heater close by. */
  function camp(coal: number) {
    const simulation = landed();
    const { x, y } = ironSite(simulation);
    buildThere(
      simulation,
      { type: 'extractor', x, y, rotation: 0 },
      { type: 'heater', x: x + 7, y, rotation: 0 },
    );
    return { simulation: fuelHeaters(simulation, coal), x, y };
  }
  const statusAt = (simulation: Simulation, x: number, y: number) => {
    const inspection = simulation.inspect(stand(simulation, x, y).id);
    return inspection && 'status' in inspection ? inspection.status : null;
  };

  test('stops ordinary machines until a Heater warms them', () => {
    const { simulation, x, y } = camp(0);
    ticks(simulation, 100);
    expect(stand(simulation, x, y)).toMatchObject({ progress: 0, output: {} });
    expect(statusAt(simulation, x, y)).toBe('frozen');
    const warm = fuelHeaters(simulation, 2);
    ticks(warm, 41);
    expect(stand(warm, x, y)).toMatchObject({ output: { iron_ore: 1 } });
    expect(statusAt(warm, x, y)).toBe('working');
  });

  test.each([
    [[], 240],
    [['banked_embers'] as const, 360],
  ])('with the technologies %j a coal lasts %i ticks', (technologies, lasts) => {
    const { simulation, x, y } = camp(1);
    const later = editState(simulation, (state) => (state.technologies = [...technologies]));
    ticks(later, lasts - 1);
    expect(statusAt(later, x, y)).not.toBe('frozen');
    ticks(later, 1);
    expect(statusAt(later, x, y)).toBe('frozen');
    expect(later.state.statistics.consumed.coal).toBe(1);
    const before = stand(later, x, y);
    const progress = 'progress' in before && before.progress;
    ticks(later, 50);
    expect(stand(later, x, y)).toMatchObject({ progress });
  });

  test('a Heater reaches 7 tiles to every side, and a building must lie in it whole', () => {
    const simulation = landed();
    const { x, y } = frozen(simulation).world.coreSite;
    const top = y - 14;
    const furnace = (left: number): Placement => ({
      type: 'furnace',
      x: left,
      y: top,
      rotation: 0,
    });
    buildThere(
      simulation,
      { type: 'heater', x, y: top, rotation: 0 },
      furnace(x + 7),
      furnace(x - 8),
      furnace(x - 6),
    );
    const warm = fuelHeaters(simulation, 1);
    const isWarm = (left: number) => frozen(warm).isWarm(stand(warm, left, top));
    expect([x + 7, x - 8, x - 6].map(isWarm)).toEqual([true, false, true]);
  });

  test('leaves Demon Engines, conveyors and power alone, and cold machines draw none', () => {
    const simulation = landed();
    const { world } = frozen(simulation);
    const [middle] = world.distantDeposits.still_iron;
    if (!middle) throw new Error('No Still Iron');
    let maw: Placement | null = null;
    for (let x = middle.x - 12; x < middle.x + 8 && !maw; x++)
      for (let y = middle.y - 12; y < middle.y + 8 && !maw; y++) {
        const placement: Placement = { type: 'maw', x, y, rotation: 0 };
        if (frozen(simulation).checkPlacements([placement]).ok) maw = placement;
      }
    if (!maw) throw new Error('No room for a Maw');
    buildThere(simulation, maw);
    const { x, y } = ironSite(simulation);
    buildThere(
      simulation,
      { type: 'assembler', x: x + 6, y, rotation: 0 },
      { type: 'power_pole', x: x + 9, y, rotation: 0 },
      { type: 'generator', x: x + 10, y, rotation: 0 },
    );
    const fed = editState(simulation, ({ planets }) => {
      for (const building of planets.frozen?.buildings ?? []) {
        if (building.type === 'maw') building.feed = { items: { refined_essence: 2 }, left: 0 };
        if (building.type === 'generator') building.fuel = { coal: 2 };
        if (building.type === 'assembler')
          Object.assign(building, { recipeId: 'assemble_cog', input: { iron_plate: 4 } });
      }
    });
    ticks(fed, 62);
    expect(stand(fed, maw.x, maw.y)).toMatchObject({ output: { still_iron: 5 } });
    expect(frozen(fed).power.normal).toMatchObject({ demandKW: 0, supplyKW: 900 });
    expect(frozen(fed).state.corruption).toHaveLength(1);
    expect(fed.state.planets.home.corruption).toHaveLength(0);
  });

  test('a Heater has no use at home', () => {
    const placements: Placement[] = [{ type: 'heater', x: 110, y: 110, rotation: 0 }];
    expect(sandbox().checkPlacements(placements)).toMatchObject({ reason: 'wrong_planet' });
  });
});

describe('two planets in one game', () => {
  /** A little of everything, with items on the way. */
  function busy(): Simulation {
    const simulation = landed();
    const { x, y } = ironSite(simulation);
    buildThere(
      simulation,
      { type: 'extractor', x, y, rotation: 0 },
      { type: 'heater', x: x + 7, y, rotation: 0 },
    );
    return editPad(fuelHeaters(simulation, 2), 'home', (pad) => {
      pad.outgoing = ['coal', 'steel', 'coal'];
      pad.fuel = { refined_essence: 20 };
    });
  }

  test('are saved, and go on in the same way', () => {
    const simulation = busy();
    ticks(simulation, 700);
    const loaded = new Simulation(parseSave(serializeSave(simulation.state, 0)).state);
    expect(loaded.state).toEqual(simulation.state);
    ticks(simulation, 3000);
    ticks(loaded, 3000);
    expect(hash(loaded)).toBe(hash(simulation));
  });

  test('lose no item', () => {
    let simulation = editState(new Simulation(SEED), (state) => {
      for (const building of state.planets.home.buildings) {
        if (building.type === 'engine') building.stage = 15;
        if (building.type === 'core') building.stock = { ...PLENTY };
      }
    });
    const start: ItemCounts = { ...PLENTY };
    simulation = ready(simulation);
    start.refined_essence = (start.refined_essence ?? 0) + 10;
    expect(land(simulation)).toEqual({ ok: true });
    expectAccountsToBalance(simulation, start);
    simulation = editPad(simulation, 'home', (pad) => {
      pad.outgoing = ['coal', 'steel', 'coal'];
      pad.fuel = { refined_essence: 20 };
    });
    start.coal = (start.coal ?? 0) + 2;
    start.steel = (start.steel ?? 0) + 1;
    start.refined_essence += 20;
    for (let i = 0; i < 5; i++) {
      ticks(simulation, 500);
      expectAccountsToBalance(simulation, start);
    }
    run(simulation, { type: 'remove_building', id: padOf(simulation, 'home').id });
    expectAccountsToBalance(simulation, start);
  });

  test('have no building in common, and commands find theirs', () => {
    const simulation = landed();
    const spot = frozen(simulation).world.coreSite;
    const furnace: Placement = { type: 'furnace', x: spot.x, y: spot.y - 6, rotation: 0 };
    buildThere(simulation, furnace);
    const { id } = stand(simulation, furnace.x, furnace.y);
    expect(simulation.buildingById(id)?.type).toBe('furnace');
    expect(simulation.buildingAt(furnace.x, furnace.y)?.id).not.toBe(id);
    run(simulation, { type: 'set_enabled', id, enabled: false });
    expect(simulation.inspect(id)).toMatchObject({ status: 'disabled' });
    const before = coreOf(simulation).stock.stone;
    run(simulation, { type: 'remove_building', id });
    expect(simulation.buildingById(id)).toBeUndefined();
    expect(coreOf(simulation).stock.stone).toBe(before);
  });
});

test('Rime has its own fog, and the dead Engine does not give itself away', () => {
  const simulation = ready();
  expect(land(simulation)).toEqual({ ok: true });
  const { isSeen, world, search } = frozen(simulation);
  expect(isSeen(128, 128)).toBe(true);
  expect(isSeen(world.engineSite.x + 4, world.engineSite.y + 4)).toBe(false);
  const clue = search('still_iron', 'deep_extractor');
  if (clue.kind === 'hidden') expect(clue.from.type).not.toBe('dead_engine');
  expect(clue.kind).not.toBe('none');
});
