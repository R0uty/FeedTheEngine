import { expect, it } from 'vitest';
import type { Brushes } from '../../src/game/brushes';
import { BuildingsView } from '../../src/game/buildingsView';
import type { Look } from '../../src/game/render/batch';
import {
  altitudeAt,
  altitudeOfWhole,
  type BallView,
  type FlatView,
  type Projection,
} from '../../src/game/render/projection';
import type { Rise } from '../../src/game/relief';
import type { WorldSource } from '../../src/game/worldSource';
import { TILE_SIZE } from '../../src/shared/grid';
import type { MapKind } from '../../src/shared/planet';
import { RELIEF } from './relief';
import { gridOf } from '../../src/world/grid';
import type { Building } from '../../src/simulation/simulation';

// Node has no WebGL, so these brushes only write down what they are to draw.

interface Added extends Look {
  name: string;
  x: number;
  y: number;
}

function pretend() {
  const lines: { x: number }[][] = [];
  const layer = () => {
    const added: Added[] = [];
    return {
      added,
      add: (name: string, x: number, y: number, look?: Look) => added.push({ name, x, y, ...look }),
      line: (points: { x: number }[]) => lines.push(points),
      clear: () => (added.length = 0),
    };
  };
  const [standing, ports, glows, wires, sparks, smoke, flakes, barges, markers] = Array.from(
    { length: 9 },
    layer,
  );
  const light = { begin() {}, add() {}, cover() {}, end() {} };
  const layers = { standing, ports, glows, wires, sparks, smoke, flakes, barges, markers };
  const raised = {
    added: [] as { name: string; left: number; bottom: number; alpha: number }[],
    share: 0,
    add: (name: string, left: number, bottom: number, alpha: number) =>
      raised.added.push({ name, left, bottom, alpha }),
  };
  const clear = () => {
    Object.values(layers).forEach((it) => it?.clear());
    Object.assign(raised, { added: [], share: 0 });
  };
  return {
    brushes: {
      ...layers,
      overlay: {},
      raised,
      light,
      begin: clear,
      wiresKey: '',
    } as unknown as Brushes,
    /** From below. */
    standing: () => [standing, ports].flatMap((it) => it?.added.map(({ name }) => name) ?? []),
    ports: () => ports?.added ?? [],
    smoke: () => smoke?.added ?? [],
    raised,
    wires: wires as unknown as { share: number },
    glow: () => glows?.added[0]?.alpha ?? 0,
    glows: () => glows?.added.length,
    flakes: () => flakes?.added ?? [],
    markers: () => markers?.added ?? [],
    lines,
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

function viewOf(
  buildings: Building[],
  { map = 'square', calm = true }: { map?: MapKind; calm?: boolean } = {},
) {
  const source = {
    id: 'home' as WorldSource['id'],
    scenery: 'green',
    world: { grid: gridOf(map), terrainAt: () => 'ash' },
    tick: 0,
    revision: 1,
    buildings,
    powerLines: [] as unknown[],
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
    settings: () => ({ cameraSpeed: 100, calmEffects: calm, raised: true, interfaceSize: 100 }),
  });
  const { brushes, standing, ports, smoke, raised, wires, glow, glows, flakes, markers, lines } =
    pretend();
  const flat: FlatView = {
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
    ports,
    smoke,
    raised,
    wires,
    glow,
    glows,
    flakes,
    markers,
    lines,
    played,
    /** A frame while the ground is out of view. */
    pass: () => view.now(),
    /** One in which it is drawn. Says what is heard. */
    draw: (projection: Projection = flat, rise: Rise | null = null) => {
      brushes.begin(projection);
      return view.add(brushes, projection, view.now(), rise);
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

/** A ball with the line where the belt meets itself in the middle of the screen. */
const ball = (zoom: number | null, tilt = 0): BallView => {
  const screen = { width: 1600, height: 900, ratio: 1 };
  return {
    kind: 'ball',
    x: 0,
    y: 62 * TILE_SIZE,
    altitude: zoom ? altitudeAt(zoom, screen.height) : altitudeOfWhole(screen, 0.86),
    tilt,
    ...screen,
  };
};

it.each([ball(1), ball(0.5, 0.6), ball(null)])(
  'draws what stands on both sides of the line where a belt meets itself, and nothing behind the ball',
  (view) => {
    const { draw, standing, glows } = viewOf(
      [
        furnace(1, 383, 60, true),
        furnace(2, 2, 60, true),
        furnace(3, 191, 60, true),
        conveyor(4, 381, 63),
        conveyor(5, 192, 63),
      ],
      { map: 'belt' },
    );
    draw(view);
    const kinds = standing().map((name) => name.split('-')[0]);
    expect(kinds.filter((kind) => kind === 'furnace')).toHaveLength(2);
    expect(kinds.filter((kind) => kind === 'belt')).toHaveLength(1);
    expect(glows()).toBe(2);
  },
);

it('hangs a wire across that line the shorter way', () => {
  const { draw, source, lines } = viewOf([], { map: 'belt' });
  source.powerLines = [{ kind: 'normal', from: { x: 382, y: 60 }, to: { x: 2, y: 60 } }];
  draw(ball(1));
  const [wire] = lines;
  expect((wire?.at(-1)?.x ?? NaN) - (wire?.[0]?.x ?? NaN)).toBe(4 * TILE_SIZE);
});

it('shows flakes on a ball only close by, and only over ground in sight', () => {
  const { draw, flakes, source } = viewOf([], { map: 'belt', calm: false });
  draw(ball(1));
  expect(flakes().length).toBeGreaterThan(50);
  draw(ball(null));
  expect(flakes()).toEqual([]);
  // In the west of the line only.
  source.isSeen = ((x: number) => x > 192) as () => boolean;
  draw(ball(1));
  const columns = flakes().map(({ x }) => gridOf('belt').column(Math.floor(x / TILE_SIZE)));
  expect(columns.length).toBeGreaterThan(20);
  expect(Math.min(...columns)).toBeGreaterThan(192);
});

it('leaves marks over buildings out where tiles are tiny', () => {
  const { draw, markers, source } = viewOf([furnace(1, 1, 60)], { map: 'belt' });
  source.isFrozen = () => true;
  draw(ball(1));
  expect(markers()[0]?.alpha).toBe(1);
  draw(ball(0.12));
  expect(markers()).toEqual([]);
});

it('raises what stands on a ball, with its shadow below, and arrows and smoke as high as they belong', () => {
  const { draw, standing, raised, ports, smoke } = viewOf(
    [furnace(1, 2, 60, true), conveyor(2, 2, 63)],
    { map: 'belt' },
  );
  draw(ball(1), { relief: RELIEF, share: 0.5, shade: 1 });
  const parts = RELIEF.of('furnace')?.shadow.map(() => 'shadow') ?? [];
  expect(parts.length).toBeGreaterThan(0);
  expect(standing().map((name) => name.split('-')[0])).toEqual([
    'belt',
    // Its shadow, and itself.
    'item',
    'item',
    ...parts,
    'furnace',
    'port',
    'port',
  ]);
  expect(raised.share).toBe(0.5);
  expect(raised.added).toHaveLength(1);
  expect(raised.added[0]).toMatchObject({ left: 2 * TILE_SIZE, bottom: 62 * TILE_SIZE, alpha: 1 });
  for (const { x, y, lift } of ports())
    expect(lift).toBe(0.5 * (RELIEF.at('furnace', x - 2 * TILE_SIZE, y - 60 * TILE_SIZE) ?? NaN));
  expect(smoke()[0]?.lift).toBe(50);
});

it('raises the fire of the Engine with the Engine', () => {
  const fed = { type: 'engine', from: 0, until: 6, stage: 3 };
  const engine = { ...furnace(1, 0, 58), ...fed } as unknown as Building;
  const { draw, raised, source } = viewOf([engine], { map: 'belt' });
  source.engineProgress.stage = 3;
  draw(ball(1), { relief: RELIEF, share: 1, shade: 1 });
  expect(raised.added.map(({ name }) => name)).toEqual(['engine-8', 'engine-8-awake']);
});

it.each([
  ['lie flat', { share: 0, shade: 1 }, true],
  ['are seen from afar', { share: 0, shade: 0 }, false],
])('raises nothing where buildings %s', (_, how, hasShadow) => {
  const { draw, standing, raised, ports } = viewOf([furnace(1, 2, 60)], { map: 'belt' });
  draw(ball(1), { relief: RELIEF, ...how });
  expect(raised.added).toEqual([]);
  expect(ports().every(({ lift }) => lift === 0)).toBe(true);
  expect(standing().some((name) => name.startsWith('shadow'))).toBe(hasShadow);
});

it('lifts items off their conveyor, and stands poles up instead of laying them down', () => {
  const pole = { id: 9, type: 'power_pole', x: 5, y: 60, rotation: 0 } as Building;
  const { draw, wires, standing, raised } = viewOf([conveyor(2, 2, 63), pole], { map: 'belt' });
  const names = () => standing().filter((name) => !name.startsWith('belt'));
  draw(ball(1), { relief: RELIEF, share: 0, shade: 1 });
  expect(names()).toEqual(['item-iron_plate', 'power_pole']);
  expect(wires.share).toBe(0);
  draw(ball(1), { relief: RELIEF, share: 0.5, shade: 1 });
  // The first is the shadow of the second.
  expect(names()).toEqual(['item-iron_plate', 'item-iron_plate', 'shadow-power_pole-0']);
  expect(raised.added.map(({ name }) => name)).toEqual(['power_pole']);
  expect(wires.share).toBe(0.5);
});
