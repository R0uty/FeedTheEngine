import { describe, expect, test } from 'vitest';
import { glowsOf } from '../../src/game/effects';
import { beltShape, frameOf, isWorking, lightOf, markerOf } from '../../src/game/look';
import type { BuildableType, Rotation } from '../../src/shared/building';
import type { Building, Simulation } from '../../src/simulation/simulation';
import { build, editState, line, run, sandbox, ticks } from './factory';

const machine = (type: BuildableType, x: number, y: number, rotation: Rotation = 0) => ({
  type,
  x,
  y,
  rotation,
});

const at = (simulation: Simulation, x: number, y: number): Building => {
  const building = simulation.buildingAt(x, y);
  if (!building) throw new Error(`Nothing at ${x},${y}`);
  return building;
};
const shapeAt = (simulation: Simulation, x: number, y: number) =>
  beltShape(at(simulation, x, y), simulation.buildingAt, simulation.world.grid);

describe('the shape of a conveyor', () => {
  test('follows from what feeds it: 1 rear, 2 left, 4 right', () => {
    const simulation = sandbox();
    // East along y = 100, then a bend south.
    build(simulation, ...line([100, 100], [104, 100]), ...line([105, 100], [105, 103]));
    expect(shapeAt(simulation, 100, 100)).toBe(1);
    expect(shapeAt(simulation, 102, 100)).toBe(1);
    // Heading south, fed from the west, which is on its right.
    expect(shapeAt(simulation, 105, 100)).toBe(4);
    // A side line from the north joins.
    build(simulation, ...line([102, 97], [102, 99]));
    expect(shapeAt(simulation, 102, 100)).toBe(3);
    // One from the south as well.
    build(simulation, ...line([102, 103], [102, 101]));
    expect(shapeAt(simulation, 102, 100)).toBe(7);
  });

  test('opens for machines, splitters and junctions, but not for what passes by', () => {
    const simulation = sandbox();
    build(simulation, ...line([100, 100], [104, 100]));
    build(simulation, ...line([100, 99], [104, 99]));
    expect(shapeAt(simulation, 102, 100)).toBe(1);
    // A furnace facing south puts its plates on the conveyor below.
    build(simulation, machine('furnace', 110, 108, 1), ...line([110, 110], [113, 110]));
    expect([110, 111, 112].map((x) => shapeAt(simulation, x, 110))).toEqual([1, 3, 1]);
    build(simulation, { type: 'splitter', x: 120, y: 120, rotation: 0 });
    build(simulation, ...line([118, 121], [122, 121]));
    expect(shapeAt(simulation, 120, 121)).toBe(3);
  });
});

describe('what a building shows', () => {
  const furnaceLine = () => {
    const simulation = sandbox();
    build(
      simulation,
      machine('extractor', 128, 109, 1),
      ...line([129, 111], [129, 112]),
      machine('furnace', 128, 113, 1),
    );
    return simulation;
  };

  test('a machine is still until it works, and still again when it is switched off', () => {
    const simulation = furnaceLine();
    const furnace = () => at(simulation, 128, 113);
    const frame = (time: number) => frameOf(furnace(), simulation, time);
    expect(frame(0)).toBe('furnace-still');
    ticks(simulation, 120);
    expect(isWorking(furnace(), simulation)).toBe(true);
    expect(new Set([0, 3, 6, 9].map(frame)).size).toBeGreaterThan(1);
    run(simulation, { type: 'set_enabled', id: furnace().id, enabled: false });
    expect(frame(0)).toBe('furnace-still');
    expect(frame(7)).toBe('furnace-still');
  });

  test('a drill turns with its progress, not with the clock', () => {
    const simulation = furnaceLine();
    const drill = () => at(simulation, 128, 109);
    ticks(simulation, 5);
    expect(frameOf(drill(), simulation, 0)).toBe(frameOf(drill(), simulation, 500));
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      ticks(simulation, 1);
      seen.add(frameOf(drill(), simulation, 0));
    }
    expect(seen.size).toBeGreaterThan(8);
  });

  test('a machine without power is still', () => {
    const simulation = sandbox();
    build(simulation, machine('assembler', 100, 100));
    expect(isWorking(at(simulation, 100, 100), simulation)).toBe(false);
    expect(frameOf(at(simulation, 100, 100), simulation, 9)).toBe('assembler-still');
  });

  test('a conveyor runs, unless everything on it waits', () => {
    const simulation = furnaceLine();
    const belt = () => at(simulation, 129, 111);
    const moves = () => frameOf(belt(), simulation, 0) !== frameOf(belt(), simulation, 2);
    expect(moves()).toBe(true);
    // The furnace has nowhere to put its plates, so in the end all stops.
    ticks(simulation, 6000);
    expect(moves()).toBe(false);
  });

  test('conveyors and splitters have a picture for every direction', () => {
    const simulation = sandbox();
    build(simulation, { type: 'splitter', x: 100, y: 100, rotation: 3 });
    build(simulation, { type: 'conveyor', x: 102, y: 100, rotation: 2 });
    expect(frameOf(at(simulation, 100, 100), simulation, 0)).toBe('splitter-3');
    expect(frameOf(at(simulation, 102, 100), simulation, 0)).toBe('belt-1-2-0');
  });

  test('a storage shows how full it is', () => {
    const simulation = sandbox();
    build(simulation, machine('storage', 100, 100));
    const storage = at(simulation, 100, 100) as Extract<Building, { type: 'storage' }>;
    const shows = (count: number) =>
      frameOf({ ...storage, items: Array(count).fill('coal') }, simulation, 0);
    expect([0, 1, 50, 51, 199, 200].map(shows)).toEqual([
      'storage-0',
      'storage-1',
      'storage-1',
      'storage-2',
      'storage-4',
      'storage-4',
    ]);
  });

  test('a generator with fuel is still while nobody needs its power', () => {
    let simulation = sandbox();
    build(
      simulation,
      machine('generator', 100, 100),
      machine('generator', 100, 103),
      machine('power_pole', 103, 101),
      machine('assembler', 104, 102),
    );
    simulation = editState(simulation, (state) => {
      for (const building of state.planets.home.buildings) {
        if (building.type === 'generator') building.fuel = { coal: 2 };
        if (building.type !== 'assembler') continue;
        building.recipeId = 'assemble_cog';
        building.input = { iron_plate: 4 };
      }
    });
    ticks(simulation, 5);
    const working = () => [100, 103].map((y) => isWorking(at(simulation, 100, y), simulation));
    // One is enough for an assembler, so the second one rests.
    expect(working()).toEqual([true, false]);
    expect(frameOf(at(simulation, 100, 103), simulation, 4)).toBe('generator-still');
    run(simulation, {
      type: 'set_enabled',
      id: at(simulation, 104, 102).id,
      enabled: false,
    });
    ticks(simulation, 1);
    expect(at(simulation, 100, 100)).toMatchObject({ type: 'generator' });
    expect(working()).toEqual([false, false]);
  });

  test('a supplied furnace never pauses between two plates, and a full one stops', () => {
    let simulation = sandbox();
    build(simulation, machine('furnace', 100, 100));
    const frames = (count: number) =>
      Array.from({ length: count }, () => {
        simulation = editState(simulation, (state) => {
          for (const building of state.planets.home.buildings)
            if (building.type === 'furnace')
              Object.assign(building, { recipeId: 'smelt_iron_plate', input: { iron_ore: 2 } });
        });
        ticks(simulation, 1);
        return frameOf(at(simulation, 100, 100), simulation, simulation.state.tick);
      });
    frames(2);
    expect(frames(60)).not.toContain('furnace-still');
    // Nothing takes its plates away.
    frames(200);
    expect(new Set(frames(10))).toEqual(new Set(['furnace-still']));
  });

  test('a Soul Forge shows which kind of power it runs on', () => {
    let simulation = sandbox();
    build(
      simulation,
      machine('soul_forge', 100, 100),
      machine('generator', 96, 100),
      machine('power_pole', 99, 99),
      machine('infernal_generator', 100, 104),
      machine('infernal_pole', 103, 103),
    );
    const forge = () => at(simulation, 100, 100);
    expect(frameOf(forge(), simulation, 0)).toBe('soul_forge-still');
    const workOn = (recipeId: string) => {
      simulation = editState(simulation, (state) => {
        for (const b of state.planets.home.buildings) {
          if (b.type === 'soul_forge')
            Object.assign(b, {
              recipeId,
              crafting: false,
              input: { soul_essence: 4, refined_essence: 2, steel: 4 },
            });
          if (b.type === 'generator') b.fuel = { coal: 1 };
          if (b.type === 'infernal_generator') b.fuel = { refined_essence: 1 };
        }
      });
      ticks(simulation, 5);
    };
    workOn('refine_essence');
    expect(frameOf(forge(), simulation, 0)).toMatch(/^soul_forge-normal-/);
    expect(lightOf(forge())).toBe('pale');
    workOn('forge_soulsteel');
    expect(frameOf(forge(), simulation, 0)).toMatch(/^soul_forge-infernal-/);
    expect(lightOf(forge())).toBe('infernal');
    expect(frameOf(at(simulation, 100, 104), simulation, 0)).toMatch(/^infernal_generator-\d$/);
    expect(frameOf(at(simulation, 96, 100), simulation, 0)).toBe('generator-still');
  });

  test('a Demon Engine is still and marked when it starves, and shuts its mouth when it waits', () => {
    let simulation = sandbox();
    build(simulation, machine('demon_forge', 100, 100));
    const forge = () => at(simulation, 100, 100);
    const fill = (essence: number, ore: number) => {
      simulation = editState(simulation, (state) => {
        for (const b of state.planets.home.buildings)
          if (b.type === 'demon_forge') {
            b.recipeId = 'smelt_steel_from_ore';
            b.input = { iron_ore: ore, coal: ore };
            b.feed = { items: essence ? { refined_essence: essence } : {}, left: 0 };
          }
      });
      ticks(simulation, 3);
    };
    fill(0, 6);
    expect(markerOf(forge(), simulation)).toBe('starving');
    expect(isWorking(forge(), simulation)).toBe(false);
    expect(frameOf(forge(), simulation, 7)).toBe('demon_forge-still');
    fill(2, 6);
    expect(markerOf(forge(), simulation)).toBeNull();
    expect(isWorking(forge(), simulation)).toBe(true);
    expect(frameOf(forge(), simulation, 7)).toMatch(/^demon_forge-\d$/);
    expect(lightOf(forge())).toBe('infernal');
  });

  test('the Core shines by itself, in a colour that means nothing else', () => {
    const core = sandbox().state.planets.home.buildings.find(({ type }) => type === 'core');
    if (!core) throw new Error('No Core');
    expect(lightOf(core)).toBe('lamp');
    expect(glowsOf('core', core.id, 0, 1, true)).not.toEqual([]);
  });

  test('a Ward is marked and still without infernal power, and turns with it', () => {
    let simulation = sandbox();
    build(simulation, machine('ward', 100, 100));
    const ward = () => at(simulation, 100, 100);
    ticks(simulation, 1);
    expect(markerOf(ward(), simulation)).toBe('no-power');
    expect(frameOf(ward(), simulation, 3)).toBe('ward-still');
    build(simulation, machine('infernal_generator', 104, 100), machine('infernal_pole', 102, 102));
    simulation = editState(simulation, (state) => {
      for (const b of state.planets.home.buildings)
        if (b.type === 'infernal_generator') b.fuel = { refined_essence: 2 };
    });
    ticks(simulation, 2);
    expect(markerOf(ward(), simulation)).toBeNull();
    expect(frameOf(ward(), simulation, 3)).toMatch(/^ward-\d$/);
    expect(lightOf(ward())).toBe('pale');
  });

  test('only machines that need power are marked without it', () => {
    const simulation = sandbox();
    build(simulation, machine('assembler', 100, 100), machine('furnace', 104, 100));
    ticks(simulation, 1);
    expect(markerOf(at(simulation, 100, 100), simulation)).toBe('no-power');
    expect(markerOf(at(simulation, 104, 100), simulation)).toBeNull();
  });
});
