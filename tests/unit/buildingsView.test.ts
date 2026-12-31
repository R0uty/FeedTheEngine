import { expect, it } from 'vitest';
import type { Brushes } from '../../src/game/brushes';
import { BuildingsView } from '../../src/game/buildingsView';
import type { Look } from '../../src/game/render/batch';
import type { FlatView } from '../../src/game/render/projection';
import type { WorldSource } from '../../src/game/worldSource';
import { gridOf } from '../../src/world/grid';
import type { Building } from '../../src/simulation/simulation';

// Node has no WebGL, so these brushes only write down what they are to draw.

interface Added extends Look {
  name: string;
  x: number;
  y: number;
}

function pretend() {
  const layer = () => {
    const added: Added[] = [];
    return {
      added,
      add: (name: string, x: number, y: number, look?: Look) => added.push({ name, x, y, ...look }),
      line: () => undefined,
      clear: () => (added.length = 0),
    };
  };
  const [standing, glows, wires, sparks, smoke, flakes, barges, markers] = Array.from(
    { length: 8 },
    layer,
  );
  const light = { begin() {}, add() {}, cover() {}, end() {} };
  const layers = { standing, glows, wires, sparks, smoke, flakes, barges, markers };
  const clear = () => Object.values(layers).forEach((it) => it?.clear());
  return {
    brushes: { ...layers, light, clear, wiresKey: '' } as unknown as Brushes,
    standing: () => standing?.added.map(({ name }) => name) ?? [],
    glow: () => glows?.added[0]?.alpha ?? 0,
    glows: () => glows?.added.length,
  };
}

const conveyor = (id: number, x: number, y: number) =>
  ({
    id,
    type: 'conveyor',
    x,
    y,
    rotation: 0,
    items: [{ item: 'iron_plate', pos: 128, from: 0 }],
  }) as unknown as Building;
const furnace = (id: number, x: number, y: number, crafting = false) =>
  ({
    id,
    type: 'furnace',
    x,
    y,
    rotation: 0,
    enabled: true,
    recipeId: 'smelt_iron_plate',
    crafting,
    progress: 0,
  }) as unknown as Building;

function viewOf(buildings: Building[]) {
  const source = {
    id: 'home' as WorldSource['id'],
    scenery: 'green',
    world: { grid: gridOf('square'), terrainAt: () => 'ash' },
    tick: 0,
    revision: 1,
    buildings,
    powerLines: [],
    engineProgress: { stage: 0, from: 0, until: 6, demand: [] },
    isSeen: () => true,
    buildingAt: () => undefined,
    itemMovement: () => [0],
    powerOf: () => 1,
    isFrozen: () => false,
  };
  const played: string[] = [];
  const view = new BuildingsView({
    source: source as unknown as WorldSource,
    sound: { play: (name) => played.push(name), setLoops: () => undefined },
    tickFraction: () => 0,
    settings: () => ({ cameraSpeed: 100, calmEffects: true }),
  });
  const { brushes, standing, glow, glows } = pretend();
  const projection: FlatView = {
    kind: 'flat',
    left: 0,
    top: 0,
    zoom: 1,
    width: 640,
    height: 640,
    ratio: 1,
  };
  return {
    source,
    standing,
    glow,
    glows,
    played,
    /** A frame while the ground is out of view. */
    pass: () => view.now(),
    /** One in which it is drawn. Says what is heard. */
    draw: () => {
      brushes.clear();
      return view.add(brushes, projection, view.now());
    },
  };
}

it('draws conveyors, then items, then buildings from north to south, then ports', () => {
  const { draw, standing } = viewOf([
    furnace(1, 2, 5),
    furnace(2, 2, 2),
    conveyor(3, 7, 7),
    furnace(4, 5, 2),
    conveyor(5, 8, 7),
  ]);
  draw();
  const names = standing();
  const kinds = names.map((name) => name.split('-')[0]);
  expect(kinds.filter((kind, i) => kind !== kinds[i - 1])).toEqual([
    'belt',
    'item',
    'furnace',
    'port',
  ]);
  expect(names.filter((name) => name.startsWith('belt'))).toHaveLength(2);
});

it('puts southern buildings in front, and of those on one line the newer ones', () => {
  const burning = [furnace(1, 2, 5, true), furnace(2, 2, 2), furnace(3, 4, 2, true)];
  const { draw, standing } = viewOf(burning);
  draw();
  const bodies = standing().filter((name) => name.startsWith('furnace'));
  expect(bodies.map((name) => (name === 'furnace-still' ? 'still' : 'burning'))).toEqual([
    'still',
    'burning',
    'burning',
  ]);
});

it('leaves out what is not in view', () => {
  const { draw, standing, glows } = viewOf([
    furnace(1, 40, 40, true),
    conveyor(2, 40, 2),
    conveyor(3, -3, 2),
    // Ten tiles are in view. The light of this one reaches into it.
    furnace(4, 13, 2, true),
  ]);
  draw();
  expect(standing()).toEqual([]);
  expect(glows()).toBe(1);
});

it('lets a fire burn at once in a game that is opened, and then come and go slowly', () => {
  const { draw, source, glow } = viewOf([furnace(1, 2, 2, true)]);
  source.tick = 1000;
  draw();
  const full = glow();
  expect(full).toBeGreaterThan(0);
  source.buildings[0] = Object.assign(source.buildings[0] as Building, { crafting: false });
  source.tick += 15;
  draw();
  expect(glow()).toBeCloseTo(full / 2);
  // In a pause no time passes.
  draw();
  expect(glow()).toBeCloseTo(full / 2);
  source.tick += 15;
  draw();
  expect(glow()).toBe(0);
});

it('forgets the fires of a planet that goes out of view', () => {
  const { draw, source, glow } = viewOf([furnace(1, 2, 2, false)]);
  draw();
  source.id = 'frozen';
  source.buildings = [furnace(1, 2, 2, true)];
  draw();
  expect(glow()).toBeGreaterThan(0);
});

it('sounds once for all that is built, turned or gone, but not for what a game or planet starts with', () => {
  const { draw, played, source } = viewOf([furnace(1, 2, 2)]);
  const change = (...buildings: Building[]) => {
    source.buildings = buildings;
    source.revision += 1;
    draw();
    return played.splice(0);
  };
  draw();
  expect(played).toEqual([]);
  expect(change(furnace(1, 2, 2), conveyor(2, 5, 5), conveyor(3, 6, 5))).toEqual(['place']);
  draw();
  expect(played).toEqual([]);
  const turned = Object.assign(conveyor(2, 5, 5), { rotation: 1 });
  expect(change(furnace(1, 2, 2), turned, conveyor(3, 6, 5))).toEqual(['place']);
  expect(change(furnace(1, 2, 2))).toEqual(['demolish']);
  // Something changed, but all buildings stay.
  expect(change(furnace(1, 2, 2))).toEqual([]);
  // Something else in its place, as when a conveyor line crosses another.
  expect(change(conveyor(4, 2, 2))).toEqual(['place']);
  source.id = 'frozen';
  expect(change(furnace(5, 2, 2))).toEqual([]);
});

it('stays silent for the first look at a planet, however it was left', () => {
  const { draw, pass, played, source } = viewOf([furnace(1, 2, 2)]);
  draw();
  source.id = 'frozen';
  pass();
  source.id = 'home';
  source.buildings = [];
  source.revision += 1;
  draw();
  expect(played).toEqual([]);
});

it('sounds and flares up when the Engine completes a stage, but not for the one it starts with', () => {
  const engine = { ...furnace(1, 0, 0), type: 'engine' } as unknown as Building;
  const { draw, pass, played, source, glow } = viewOf([engine]);
  source.engineProgress.stage = 2;
  draw();
  const before = glow();
  expect(played).toEqual([]);
  source.engineProgress.stage = 3;
  // Also while the planet is seen from afar.
  pass();
  expect(played).toEqual(['stage']);
  draw();
  expect(played).toEqual(['stage']);
  const flaring = glow();
  source.tick += 80;
  draw();
  expect(glow()).toBeGreaterThan(before);
  expect(flaring).toBeGreaterThan(glow());
});

it('lets no fire jump after a look from afar', () => {
  const { draw, pass, source, glow } = viewOf([furnace(1, 2, 2, true)]);
  draw();
  const full = glow();
  source.buildings[0] = Object.assign(source.buildings[0] as Building, { crafting: false });
  source.tick += 100;
  pass();
  source.tick += 15;
  draw();
  expect(glow()).toBeCloseTo(full / 2);
});

it('hears what works in view, and nothing beyond it', () => {
  const engine = { ...furnace(5, 4, 4), type: 'engine' } as unknown as Building;
  const { draw, source } = viewOf([
    furnace(1, 2, 2, true),
    furnace(2, 4, 2, true),
    furnace(3, 6, 2),
    // Its light reaches into the view, but it cannot be seen.
    furnace(4, 13, 2, true),
  ]);
  expect(draw()).toEqual({ machines: new Map([['fire', 2]]), engine: false });
  source.buildings = [engine];
  source.revision += 1;
  expect(draw()).toEqual({ machines: new Map(), engine: true });
});
