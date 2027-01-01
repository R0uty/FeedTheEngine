import { describe, expect, test, vi } from 'vitest';
import { PARTS_PER_TILE } from '../../src/data/corruption';
import { corruptionTiles, groundLayers } from '../../src/game/ground';
import { beltShape } from '../../src/game/look';
import { PlanetGround } from '../../src/game/planetGround';
import { Tools } from '../../src/game/tools';
import type { Located, Placement } from '../../src/shared/building';
import type { GuideStep } from '../../src/shared/guide';
import { Warmth } from '../../src/simulation/cold';
import { middleOf } from '../../src/simulation/corruption';
import { Expedition } from '../../src/simulation/expedition';
import { Simulation } from '../../src/simulation/simulation';
import type { HeaterState, PlanetState } from '../../src/simulation/state';
import { planBeltLine } from '../../src/world/beltLine';
import { FieldMap } from '../../src/world/fields';
import type { WorldMap } from '../../src/world/generateWorld';
import { footprint } from '../../src/world/placement';
import { emptyBelt, MIDDLE, type Ore } from './emptyBelt';
import { at, build, editState, engineOf, PLENTY, run, ticks, type EditableState } from './factory';

// Whatever works in the middle of a belt works just as well where the grid meets itself. Every game
// here is played with its Engine in the middle, and again with the meeting line somewhere near it.

const map = vi.hoisted(() => ({ belt: null as WorldMap | null }));
vi.mock('../../src/world/generateWorld', async (load) => {
  const real = await load<typeof import('../../src/world/generateWorld')>();
  return {
    ...real,
    generateWorld: (...asked: Parameters<typeof real.generateWorld>) =>
      asked[2] === 'belt' && map.belt ? map.belt : real.generateWorld(...asked),
  };
});

// The judge would look at the real planet with that number.
vi.mock('../../src/world/landing', async (load) => ({
  ...(await load<typeof import('../../src/world/landing')>()),
  judge: () => ({ ok: true }),
}));

/** Tests name every place by its distance from the start, to the east and to the south. */
class Game {
  simulation: Simulation;
  readonly world: WorldMap;

  constructor(startX: number, ...ores: Ore[]) {
    this.world = map.belt = emptyBelt({ ...MIDDLE, x: startX }, ...ores);
    this.simulation = new Simulation({
      seed: 1,
      map: 'belt',
      rules: 'journey',
      at: this.world.start,
    });
    this.edit(({ technologies, planets }) => {
      technologies.push('storage');
      for (const building of planets.home.buildings) {
        if (building.type === 'core') building.stock = { ...PLENTY };
        // All of its stages, so that everything can be built.
        if (building.type === 'engine') Object.assign(building, { stage: 15, from: 9, until: 15 });
      }
    });
  }

  edit(change: (state: EditableState) => void): void {
    this.simulation = editState(this.simulation, change);
  }

  /** The name of a column. */
  x = (east: number): number => this.world.grid.column(this.world.start.x + east);
  y = (south: number): number => this.world.start.y + south;

  one = (type: Placement['type'], east: number, south: number, rotation: 0 | 1 | 2 | 3 = 0) => ({
    type,
    x: this.x(east),
    y: this.y(south),
    rotation,
  });

  line = (east: number, south: number, toEast: number, toSouth = south): Placement[] =>
    planBeltLine(
      { x: this.x(east), y: this.y(south) },
      { x: this.x(toEast), y: this.y(toSouth) },
      0,
      false,
      this.world.grid,
    );

  build(...placements: Placement[]): void {
    build(this.simulation, ...placements);
  }

  at = (east: number, south: number) => at(this.simulation, this.x(east), this.y(south));

  /** The tiles in a square around the start for which something holds. */
  where(reach: number, holds: (x: number, y: number) => boolean): string[] {
    const found: string[] = [];
    for (let south = -reach; south <= reach; south++)
      for (let east = -reach; east <= reach; east++)
        if (holds(this.x(east), this.y(south))) found.push(`${east},${south}`);
    return found;
  }

  /** Everything that stands there, without what depends on where the start is. */
  get state() {
    const { grid, start } = this.world;
    const { buildings, corruption } = this.simulation.state.planets.home;
    for (const { x } of buildings) expect(x).toBe(grid.column(x));
    for (const { x } of corruption) expect(x).toBe(grid.column(x, 2));
    return structuredClone({
      statistics: this.simulation.state.statistics,
      buildings: buildings.map((entry) => ({ ...entry, x: grid.across(start.x, entry.x) })),
      corruption: corruption.map((entry) => ({
        ...entry,
        x: grid.across(2 * start.x, entry.x, 2),
      })),
    });
  }
}

const NEAR = 16;
/** So the meeting line runs through every column that is at most 16 tiles from the start. */
const STARTS = Array.from({ length: 2 * NEAR + 1 }, (_, i) => (i - NEAR + 384) % 384);

/** Plays the same with every start, and gives what came out in the middle. */
function everywhere<T>(play: (startX: number) => T): T {
  const expected = play(MIDDLE.x);
  for (const start of STARTS) expect(play(start), `with the start at ${start}`).toEqual(expected);
  return expected;
}

const IRON: Ore = { item: 'iron_ore', east: -8, south: 13, reach: 2 };

describe('across the line where a belt meets itself', () => {
  test('poles connect and supply a machine', () => {
    const power = everywhere((start) => {
      const game = new Game(start);
      game.build(
        game.one('generator', -7, 8),
        game.one('power_pole', -4, 8),
        game.one('power_pole', 3, 8),
        game.one('assembler', 5, 8),
        // One tile too far from the second pole.
        game.one('power_pole', 11, 8),
        game.one('assembler', 13, 8),
      );
      game.edit(({ planets }) => {
        for (const building of planets.home.buildings) {
          if (building.type === 'generator') building.fuel = { coal: 2 };
          if (building.type === 'assembler')
            Object.assign(building, { recipeId: 'assemble_cog', input: { iron_plate: 10 } });
        }
      });
      ticks(game.simulation, 30);
      return {
        power: [5, 13].map((east) => game.simulation.powerOf(game.at(east, 8).id)),
        wires: game.simulation.powerLines.length,
        ...game.state,
      };
    });
    expect(power.power).toEqual([1000, 0]);
    expect(power.wires).toBe(1);
  });

  test('ore is mined, carried, smelted, sorted and stored', () => {
    const { statistics, buildings } = everywhere((start) => {
      const game = new Game(start, IRON);
      game.build(
        game.one('extractor', -9, 12),
        ...game.line(-7, 12, -4),
        game.one('furnace', -3, 12),
        ...game.line(-1, 12, 1),
        game.one('splitter', 2, 12),
        ...game.line(3, 12, 5),
        game.one('junction', 6, 12),
        ...game.line(7, 12, 9),
        game.one('storage', 10, 12),
        // From the east, so that ports on that side are crossed too.
        ...game.line(2, 13, 2, 14),
        ...game.line(2, 15, -2),
        game.one('storage', -4, 14, 2),
      );
      ticks(game.simulation, 1200);
      return game.state;
    });
    expect(statistics.crafted.iron_plate).toBeGreaterThan(5);
    const stored = buildings.flatMap((entry) => (entry.type === 'storage' ? [entry.items] : []));
    expect(stored.map(({ length }) => length > 0)).toEqual([true, true]);
  });

  test('corruption spreads from a Demon Engine and a Blight Beacon, and makes machines faster', () => {
    const { corrupted, corruption, speeds } = everywhere((start) => {
      const game = new Game(start);
      game.build(
        game.one('demon_forge', -3, 8),
        game.one('furnace', 5, 10),
        game.one('furnace', -14, 8),
        game.one('infernal_generator', -9, 14),
        game.one('infernal_pole', -11, 13),
        game.one('ward', -11, 10),
      );
      game.edit(({ planets }) => {
        for (const building of planets.home.buildings) {
          if (building.type === 'demon_forge')
            Object.assign(building, {
              recipeId: 'smelt_steel_from_ore',
              input: { iron_ore: 30_000, coal: 10_000 },
              feed: { items: { refined_essence: 2 }, left: 0 },
            });
          if (building.type === 'infernal_generator') building.fuel = { refined_essence: 2 };
          if (building.type === 'furnace')
            Object.assign(building, { recipeId: 'smelt_iron_plate', input: { iron_ore: 2 } });
        }
      });
      // The first steps of what spreads by itself, and then what that comes to.
      ticks(game.simulation, 10);
      const { corruption } = game.state;
      game.edit(({ planets }) => {
        for (const entry of planets.home.corruption) entry.reach = 11 * PARTS_PER_TILE;
      });
      const { ground } = game.simulation;
      const { grid, start: from } = game.world;
      const tiles = ground.tiles();
      for (const { x } of tiles) expect(x).toBe(grid.column(x));
      const byTile = game.where(30, (x, y) => ground.isCorrupted(x, y));
      const listed = tiles.map(({ x, y }) => `${grid.across(from.x, x)},${y - from.y}`);
      expect(listed.sort()).toEqual([...byTile].sort());
      return {
        corruption,
        corrupted: byTile,
        speeds: [game.at(-3, 8), game.at(5, 10), game.at(-14, 8)].map((entry) =>
          ground.percentFor(entry),
        ),
        // As text, with the pictures of the tiles around it that fray.
        frayed: [...corruptionTiles(tiles, grid)]
          .filter(([, picture]) => picture >= 64)
          .map(([key, picture]) => {
            const [x = 0, y = 0] = key.split(',').map(Number);
            return `${grid.across(from.x, x)},${y - from.y} ${picture}`;
          })
          .sort(),
      };
    });
    // One entry each for the Engine, the Beacon and the Demon Forge, which find theirs again in every
    // tick. The Forge had to eat first.
    expect(corruption.map(({ x, reach }) => [x, reach])).toEqual([
      [0, 20],
      [-20, 20],
      [0, 18],
    ]);
    expect(corrupted.length).toBeGreaterThan(300);
    expect(speeds).toEqual([125, 150, 150]);
  });

  test('the guide tells of the corruption around the Engine', () => {
    const kinds = everywhere((start) => {
      const game = new Game(start);
      const { x, y } = middleOf(engineOf(game.simulation));
      game.edit(({ planets }) => {
        for (const building of planets.home.buildings)
          if (building.type === 'engine') Object.assign(building, { stage: 1, from: 0, until: 6 });
        const column = game.world.grid.column(x, 2);
        planets.home.corruption = [{ x: column, y, reach: 7 * PARTS_PER_TILE }];
      });
      return game.simulation.guide.kind;
    });
    expect(kinds).toBe('corruption');
  });

  test('corrupted ground is drawn without a gap', () => {
    const drawn = everywhere((start) => {
      const game = new Game(start);
      const ground = new PlanetGround(game.world, 'cinder', () => true);
      const corruption = ground.layers[2]?.tiles;
      const { grid } = game.world;
      const paint = (reach: number, tick: number) =>
        ground.corrupt(
          {
            key: String(reach),
            tiles: () =>
              Array.from({ length: 2 * reach + 1 }, (_, i) => ({
                x: grid.column(game.x(i - reach)),
                y: 62,
              })),
          },
          tick,
        );
      paint(20, 0);
      const wide = game.where(25, (x, y) => (corruption?.get(x, y) ?? -1) >= 0);
      paint(3, 20);
      return [wide, game.where(25, (x, y) => (corruption?.get(x, y) ?? -1) >= 0)];
    });
    expect(drawn.map((tiles) => tiles.length)).toEqual([43 * 3, 9 * 3]);
  });

  test('buildings uncover the ground around them, and the start around itself', () => {
    const [first, more] = everywhere((start) => {
      const game = new Game(start);
      const { simulation } = game;
      const before = game.where(60, simulation.isSeen);
      game.build(...game.line(30, 0, 33), game.one('furnace', -32, 3));
      const after = game.where(60, simulation.isSeen);
      // What was seen is kept with the state.
      game.edit(() => undefined);
      expect(game.where(60, game.simulation.isSeen)).toEqual(after);
      return [before, after];
    });
    expect(first).toContain('-34,0');
    expect(first).not.toContain('34,0');
    expect(more).toContain('41,0');
    expect(more).toContain('-46,3');
  });

  test('a field of ore is one field, with the lowest of its numbers as its key', () => {
    everywhere((start) => {
      const game = new Game(start, IRON);
      const { grid } = game.world;
      const fields = new FieldMap(game.world);
      expect(fields.all).toHaveLength(1);
      const [field] = fields.all;
      const tiles = Array.from({ length: 25 }, (_, i) =>
        grid.key(game.x(-10 + (i % 5)), game.y(11 + Math.floor(i / 5))),
      );
      expect(field).toEqual({
        key: Math.min(...tiles),
        item: 'iron_ore',
        tiles: 25,
        inReach: true,
      });
      expect(fields.at(game.x(-10), game.y(11))).toBe(field);
      expect(fields.at(game.x(-6), game.y(15))).toBe(field);
      // Both take from the same one.
      game.build(game.one('extractor', -10, 11), game.one('extractor', -7, 13));
      ticks(game.simulation, 100);
      const { extracted } = game.simulation.state.statistics;
      expect(game.simulation.state.planets.home.taken).toEqual([[field?.key, extracted.iron_ore]]);
      return extracted;
    });
  });

  test('the search finds the same place, or the same way to one out of sight', () => {
    const found = everywhere((start) => {
      // Two places equally far from the start, and coal beyond what is in sight.
      const game = new Game(
        start,
        { item: 'copper_ore', east: -13, south: 0, reach: 1 },
        { item: 'copper_ore', east: 12, south: 0, reach: 1 },
        { item: 'coal', east: -50, south: 9, reach: 3 },
        // Its nearest place is far from its middle.
        { item: 'stone', east: 22, south: 0, reach: 10 },
      );
      const planet = game.simulation.planet('home');
      if (!planet) throw new Error('No home');
      const copper = planet.search('copper_ore', 'extractor');
      const coal = planet.search('coal', 'extractor');
      const stone = planet.search('stone', 'extractor');
      if (copper.kind !== 'here' || coal.kind !== 'hidden' || stone.kind !== 'here')
        throw new Error('Not found');
      const { grid } = game.world;
      for (const { x } of [copper.at, stone.at]) expect(x).toBe(grid.column(x));
      const from = { ...coal.from, at: grid.across(start, coal.from.at.x) };
      return [...[copper, stone].map((place) => grid.across(start, place.at.x)), { ...coal, from }];
    });
    expect(found).toEqual([
      -13,
      13,
      expect.objectContaining({
        direction: 'south-west',
        from: expect.objectContaining({ type: 'core' }),
      }),
    ]);
  });

  test('the guide points the shorter way, to ore and to a jam', () => {
    const steps = everywhere((start) => {
      const game = new Game(start, IRON);
      game.edit(({ planets }) => {
        for (const building of planets.home.buildings)
          if (building.type === 'engine') Object.assign(building, { stage: 0, from: 0, until: 6 });
      });
      const ore = game.simulation.guide;
      // Coal waits before a machine that never takes it, and what that needs comes behind.
      game.build(...game.line(6, 14, 9), {
        ...game.one('furnace', 10, 14),
      });
      game.edit(({ planets }) => {
        for (const building of planets.home.buildings) {
          if (building.type === 'furnace') building.recipeId = 'smelt_iron_plate';
          if (building.type === 'conveyor' && building.x === game.x(9))
            building.items = [
              { item: 'stone', pos: 256, from: 0 },
              { item: 'iron_ore', pos: 64, from: 0 },
            ];
        }
      });
      const jam = game.simulation.guide;
      if (jam.kind !== 'jammed') return [ore, jam];
      return [ore, { ...jam, at: { ...jam.at, x: game.world.grid.across(start, jam.at.x) } }];
    });
    expect(steps).toEqual([
      expect.objectContaining({ kind: 'extract', distance: 15, direction: 'south-west' }),
      expect.objectContaining({ kind: 'jammed', distance: 17, direction: 'south-east' }),
    ]);
  });

  test('the guide counts the poles between a machine and the nearest generator', () => {
    const step = everywhere((start) => {
      const game = new Game(start, IRON, { item: 'copper_ore', east: 9, south: 13, reach: 2 });
      game.build(
        game.one('extractor', -8, 12),
        game.one('extractor', 9, 12),
        game.one('furnace', -14, 6),
        game.one('furnace', -11, 6),
        game.one('assembler', -10, -3),
        game.one('generator', 10, -3),
      );
      game.edit(({ planets, statistics }) => {
        const recipes = ['smelt_iron_plate', 'smelt_copper_plate'];
        for (const building of planets.home.buildings) {
          if (building.type === 'engine') Object.assign(building, { stage: 2, from: 0, until: 6 });
          if (building.type === 'core') building.stock = { ...PLENTY, copper_plate: 0 };
          if (building.type === 'furnace') Object.assign(building, { recipeId: recipes.shift() });
          if (building.type === 'assembler')
            Object.assign(building, { recipeId: 'assemble_cog', input: { iron_plate: 10 } });
          if (building.type === 'generator') building.fuel = { coal: 2 };
        }
        statistics.extracted = { iron_ore: 9, copper_ore: 9 };
        statistics.crafted = { iron_plate: 9, copper_plate: 9 };
      });
      return game.simulation.guide;
    });
    // 20 tiles, and 7 from pole to pole.
    expect(step).toMatchObject({ kind: 'supply', item: 'copper_plate', needed: 4 });
  });

  test('so does its advice about another planet', () => {
    const step = everywhere((start) => {
      const { world, one } = new Game(start);
      const miner = { ...one('deep_extractor', -10, 0), id: 2, recipeId: 'extract_still_iron' };
      const generator = { ...one('generator', 10, 0), id: 3, energy: 1, fuel: {} };
      const lead: GuideStep = { kind: 'lead', item: 'copper_plate', to: 'barge_pad' };
      const planet = (...buildings: object[]) => ({ buildings }) as unknown as PlanetState;
      const pad = { ...one('barge_pad', 0, 9), incoming: [], outgoing: [], barge: null };
      return new Expedition(
        { make: () => null, lead: () => lead, afford: () => null },
        planet(pad),
        {
          state: planet(miner, generator),
          world,
          core: { ...one('conveyor', 0, 0), type: 'core', id: 1, stock: { iron_plate: 99 } },
          power: null,
          powerOf: () => 0,
          isWarm: () => true,
          isTravelling: () => false,
          isLinked: () => false,
          jam: null,
          search: () => ({ kind: 'none' }),
        },
        { stage: 15, technologies: [], place: null },
      ).next('still_iron');
    });
    expect(step).toMatchObject({ kind: 'supply', item: 'copper_plate', needed: 4, on: 'frozen' });
  });

  test('buildings that overlap are refused, and so is a list that overlaps itself', () => {
    const answers = everywhere((start) => {
      const game = new Game(start);
      const { simulation, one } = game;
      game.build(one('assembler', -1, 8));
      const check = (...placements: Placement[]) => simulation.checkPlacements(placements);
      return [
        check(one('assembler', 1, 10)),
        check(one('assembler', -3, 6)),
        check(one('assembler', 2, 8)),
        check(one('furnace', -1, 14), one('furnace', 0, 13)),
        // Any name of a column will do.
        check({ ...one('furnace', -1, 8), x: game.x(-1) + 384 }),
        check({ ...one('furnace', -1, 14), x: game.x(-1) - 384 }, one('furnace', -1, 14)),
      ].map((answer) => (answer.ok ? 'ok' : answer.reason));
    });
    expect(answers).toEqual(['occupied', 'occupied', 'ok', 'occupied', 'occupied', 'occupied']);
  });

  test('a building is stored under the name of its column, and can be demolished', () => {
    const game = new Game(0);
    game.build({ type: 'furnace', x: -1, y: 80, rotation: 0 });
    const furnace = at(game.simulation, 0, 81);
    expect(furnace).toMatchObject({ type: 'furnace', x: 383, y: 80 });
    expect(game.simulation.buildingAt(384, 80)).toBe(furnace);
    expect(run(game.simulation, { type: 'remove_building', id: furnace.id })).toEqual({ ok: true });
    expect(footprint(furnace).map(({ x, y }) => game.simulation.buildingAt(x, y))).toEqual(
      Array(4).fill(undefined),
    );
  });

  test('a Heater warms what lies within its reach', () => {
    const warm = everywhere((start) => {
      const { world, one, x } = new Game(start);
      const heater: HeaterState = {
        ...one('heater', 0, 0),
        type: 'heater',
        id: 1,
        fuel: { coal: 1 },
        left: 0,
      };
      const warmth = new Warmth([heater], world.grid);
      return Array.from({ length: 24 }, (_, i) => i - 12).filter((east) =>
        warmth.covers({ type: 'furnace', x: x(east), y: world.start.y, rotation: 0 } as Located),
      );
    });
    expect(warm).toEqual(Array.from({ length: 15 }, (_, i) => i - 7));
  });
});

describe('conveyors around a belt', () => {
  test('a line across the meeting line is straight, as planned and as built', () => {
    const game = new Game(0);
    const { grid } = game.world;
    const line = planBeltLine({ x: 380, y: 80 }, { x: 4, y: 80 }, 1, false, grid);
    expect(line).toHaveLength(9);
    expect(line.map(({ rotation }) => rotation)).toEqual(Array(9).fill(0));
    game.build(...line);
    const shapes = line.map((tile) => beltShape(tile, game.simulation.buildingAt, grid));
    expect(shapes).toEqual(Array(9).fill(1));
    // A side line from the north joins the first and the last column.
    game.build(
      ...[383, 0].map((x) => ({ type: 'conveyor' as const, x, y: 79, rotation: 1 as const })),
    );
    expect(
      [382, 383, 0, 1].map((x) =>
        beltShape(at(game.simulation, x, 80), game.simulation.buildingAt, grid),
      ),
    ).toEqual([1, 3, 3, 1]);
  });

  test('the tools draw and demolish the shorter way', () => {
    const game = new Game(0);
    const tools = new Tools(game.simulation, () => undefined);
    const drag = (from: number, to: number) => {
      tools.hover({ x: from, y: 80 });
      tools.press();
      tools.hover({ x: to, y: 80 });
      const { preview } = tools;
      tools.release();
      game.simulation.applyCommands();
      return preview;
    };
    const columns = () =>
      game.simulation.state.planets.home.buildings.slice(2).map(({ x, type }) => `${type} ${x}`);
    tools.chooseBuilding('conveyor');
    const line = [382, 383, 0, 1].map((x) => `conveyor ${x}`);
    expect(drag(382, 1)).toMatchObject({ ok: true });
    expect(columns()).toEqual(line);
    // Elsewhere on the same row, so that the long way would take it along.
    build(game.simulation, { type: 'conveyor', x: 20, y: 80, rotation: 0 });
    tools.toggleDemolish();
    drag(383, 0);
    expect(columns()).toEqual(['conveyor 382', 'conveyor 1', 'conveyor 20']);
    // Its middle is under the pointer, and it is planned under the name that it will have.
    tools.chooseBuilding('assembler');
    expect(drag(0, 0)?.placements).toEqual([{ type: 'assembler', x: 383, y: 79, rotation: 0 }]);
  });

  test('a ring around the planet keeps 200 items for 20,000 ticks, all of them moving', () => {
    const game = new Game(0);
    game.edit(({ planets }) => {
      planets.home.seen = Array.from({ length: 124 }, () => 'f'.repeat(96));
    });
    const ring = Array.from({ length: 384 }, (_, x) => game.one('conveyor', x, 20));
    game.build(...ring);
    game.edit(({ planets }) => {
      planets.home.buildings.forEach((building, i) => {
        // One on each, and the first 200 of the ring.
        if (building.type === 'conveyor' && i < 202)
          building.items = [{ item: 'cog', pos: 0, from: 0 }];
      });
    });
    const { simulation } = game;
    const belts = () =>
      simulation.state.planets.home.buildings.flatMap((entry) =>
        entry.type === 'conveyor' ? [entry] : [],
      );
    let [arrived, last] = [0, 0];
    for (let i = 0; i < 20_000; i++) {
      simulation.tick();
      const pos = belts()[0]?.items[0]?.pos ?? Infinity;
      // Every item begins at the rear of the first conveyor.
      if (pos < last) arrived += 1;
      last = pos;
    }
    // Three times around, so all of them crossed from the last column into the first.
    expect(arrived).toBeGreaterThanOrEqual(3 * 200);
    const moved = belts().flatMap(({ id }) => simulation.itemMovement(id));
    expect(moved.filter((some) => some > 0)).toHaveLength(200);
    expect(belts().flatMap(({ items }) => items)).toHaveLength(200);
  });
});

test('where all places on an ore are taken, the guide leads to the nearest one in reach', () => {
  const game = new Game(
    0,
    // No Deep Extractor fits on a single tile.
    { item: 'crystal', east: 60, south: 0, reach: 0 },
    { item: 'crystal', east: -20, south: 0, reach: 0, isCutOff: true },
    { item: 'crystal', east: 0, south: 30, reach: 0 },
  );
  game.edit(({ planets }) => {
    planets.home.seen = Array.from({ length: 124 }, () => 'f'.repeat(96));
    for (const building of planets.home.buildings)
      if (building.type === 'engine')
        Object.assign(building, { stage: 4, delivered: { steel: 1000 } });
  });
  expect(game.simulation.guide).toEqual({
    kind: 'extract',
    building: 'deep_extractor',
    item: 'crystal',
    distance: 30,
    direction: 'south',
  });
});

test('the ground is laid out for all tiles of a belt', () => {
  const game = new Game(0, { item: 'iron_ore', east: 0, south: 12, reach: 1 });
  const { ground, deposits } = groundLayers(game.world, 'cinder');
  expect([ground.length, ground[0]?.length, deposits.length]).toEqual([124, 384, 124]);
  expect([383, 0, 1].every((x) => (deposits[74]?.[x] ?? -1) >= 0)).toBe(true);
  expect(engineOf(game.simulation)).toMatchObject({ x: 380, y: 58 });
});
