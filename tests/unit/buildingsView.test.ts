import { expect, it } from 'vitest';
import type { Brushes } from '../../src/game/brushes';
import { BuildingsView } from '../../src/game/buildingsView';
import type { Look } from '../../src/game/render/batch';
import type { Texture } from '../../src/game/render/context';
import type { Projection } from '../../src/game/render/projection';
import type { WorldSource } from '../../src/game/worldSource';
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
      draw: () => undefined,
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
    world: { terrainAt: () => 'ash' },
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
  const view = new BuildingsView({
    source: source as unknown as WorldSource,
    tickFraction: () => 0,
    settings: () => ({ cameraSpeed: 100, calmEffects: true }),
  });
  const { brushes, standing, glow, glows } = pretend();
  const projection: Projection = { left: 0, top: 0, zoom: 1, width: 640, height: 640, ratio: 1 };
  return {
    source,
    standing,
    glow,
    glows,
    draw: () => view.draw(brushes, projection, {} as Texture),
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
