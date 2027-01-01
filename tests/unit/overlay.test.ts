import { expect, it } from 'vitest';
import type { Look } from '../../src/game/render/batch';
import type { Brushes } from '../../src/game/brushes';
import { Overlay } from '../../src/game/overlay';
import type { WorldSource } from '../../src/game/worldSource';
import type { Preview, Tools } from '../../src/game/tools';
import type { Located, PlacedBuilding, Placement } from '../../src/shared/building';
import type { MapKind } from '../../src/shared/planet';
import { gridOf } from '../../src/world/grid';

// Node has no WebGL, so these brushes only write down what they are to draw.

type Shown = Partial<Pick<Tools, 'target' | 'hovered' | 'mode' | 'selected'>> & {
  placements?: Placement[];
  ok?: boolean;
};

const at = (type: Placement['type'], x: number, y: number, rotation: 0 | 1 = 0) =>
  ({ id: x, type, x, y, rotation }) as Placement & PlacedBuilding;

function overlayOf(buildings: Located[] = [], id = 'home', map: MapKind = 'square') {
  const tools = { target: null, hovered: null, mode: 'select', selected: null };
  const source = {
    id,
    buildings,
    world: { grid: gridOf(map) },
    progress: { technologies: [] },
    buildingAt: (x: number, y: number) => buildings.find((it) => it.x === x && it.y === y),
  };
  let shown: object = tools;
  const overlay = new Overlay({
    source: source as unknown as WorldSource,
    get tools() {
      return shown as Tools;
    },
  });
  return {
    source,
    show: ({ placements, ok = true, ...rest }: Shown, zoom = 1) => {
      const preview = placements && ({ placements, ok } as unknown as Preview);
      shown = { ...tools, ...rest, preview: preview ?? null };
      const pictures: { name: string; x: number; y: number; look?: Look }[] = [];
      const shapes: [kind: string, ...numbers: unknown[]][] = [];
      const write =
        (kind: string) =>
        (...numbers: unknown[]) =>
          shapes.push([kind, ...numbers]);
      overlay.add(
        {
          preview: {
            add: (name: string, x: number, y: number, look?: Look) =>
              pictures.push({ name, x, y, ...(look && { look }) }),
          },
          overlay: Object.fromEntries(
            ['line', 'rect', 'outline', 'circle', 'ring'].map((kind) => [kind, write(kind)]),
          ),
        } as unknown as Pick<Brushes, 'preview' | 'overlay'>,
        zoom,
      );
      return { pictures, shapes, kinds: shapes.map(([kind]) => kind) };
    },
  };
}

it('shows nothing without a tool or a pointer', () => {
  const { pictures, shapes } = overlayOf().show({});
  expect([pictures, shapes]).toEqual([[], []]);
});

it('puts conveyors of a preview lowest, southern buildings in front, and all ports on top', () => {
  const placements = [at('furnace', 0, 5), at('furnace', 0, 1), at('conveyor', 9, 9)];
  const { pictures } = overlayOf().show({ placements });
  const kinds = pictures.map(({ name }) => name.split('-')[0]);
  expect(kinds.slice(0, 3)).toEqual(['belt', 'furnace', 'furnace']);
  expect(new Set(kinds.slice(3))).toEqual(new Set(['port']));
  expect(kinds.length).toBeGreaterThan(4);
  // They stand on the lower edge of their tiles.
  expect(pictures.slice(1, 3).map(({ y }) => y)).toEqual([3 * 64, 7 * 64]);
  expect(pictures.every(({ look }) => look?.alpha === 0.65)).toBe(true);
});

it('bends the conveyors of a preview after each other and after what is there', () => {
  // The last one is fed from the north by the plan, the first from the west by what stands there.
  const line = [at('conveyor', 5, 5), at('conveyor', 6, 5, 1), at('conveyor', 6, 6, 1)];
  const names = (buildings: Located[]) =>
    overlayOf(buildings)
      .show({ placements: line })
      .pictures.map(({ name }) => name);
  expect(names([])).toEqual(['belt-1-0-0', 'belt-4-1-0', 'belt-1-1-0']);
  expect(names([at('conveyor', 5, 4, 1)])[0]).toBe('belt-2-0-0');
});

it('marks the fuel of a barge pad only at home, also when the planet changes under it', () => {
  const { show, source } = overlayOf();
  const hasFuel = () =>
    show({ placements: [at('barge_pad', 3, 3)] }).pictures.some(({ name }) =>
      name.startsWith('port-fuel'),
    );
  expect(hasFuel()).toBe(true);
  source.id = 'frozen';
  expect(hasFuel()).toBe(false);
});

it('crosses out what cannot be built and what is to be demolished, below its outline', () => {
  const { show } = overlayOf();
  const building = at('furnace', 1, 1);
  expect(show({ placements: [building] }).kinds).toEqual(['outline']);
  expect(show({ placements: [building], ok: false }).kinds).toEqual([
    'rect',
    'line',
    'line',
    'outline',
  ]);
  expect(show({ target: building }).kinds).toEqual(['outline']);
  expect(show({ target: building, mode: 'demolish' }).kinds).toEqual([
    'rect',
    'line',
    'line',
    'outline',
  ]);
});

it('outlines a tile just inside its edge, two pixels of the screen wide at any zoom', () => {
  const { show } = overlayOf();
  const outline = (zoom: number) => show({ hovered: { x: 3, y: 4 } }, zoom).shapes[0]?.slice(1, 6);
  expect(outline(1)).toEqual([193, 257, 62, 62, 2]);
  expect(outline(0.25)).toEqual([196, 260, 56, 56, 8]);
});

it('shows what a pole reaches and connects to, selected or planned', () => {
  const near = at('power_pole', 4, 0);
  const { show } = overlayOf([near, at('infernal_pole', 0, 3), at('power_pole', 90, 0)]);
  const pole = at('power_pole', 0, 0);
  // One wire, to the only one of its kind that is near.
  expect(show({ selected: pole }).kinds).toEqual(['rect', 'line', 'outline']);
  expect(show({ placements: [pole] }).kinds).toEqual(['rect', 'line', 'outline']);
});

it('shows the reach of Demon Engines and Blight Beacons', () => {
  const { show } = overlayOf();
  expect(show({ selected: at('maw', 0, 0) }).kinds).toEqual(['circle', 'ring', 'outline']);
  expect(show({ placements: [at('ward', 0, 0)] }).kinds).toEqual(['circle', 'ring', 'outline']);
});

it('shows where it is warm on the cold planet, for machines only', () => {
  const heater = at('heater', 0, 0);
  const warm = ['rect', 'outline', 'outline'];
  const furnace = { placements: [at('furnace', 9, 9)] };
  expect(overlayOf([heater], 'frozen').show(furnace).kinds).toEqual(warm);
  expect(overlayOf([heater], 'home').show(furnace).kinds).toEqual(['outline']);
  const belt = { placements: [at('conveyor', 9, 9)] };
  expect(overlayOf([heater], 'frozen').show(belt).kinds).toEqual(['outline']);
});

it('looks across the line where a belt meets itself', () => {
  const { show } = overlayOf([at('power_pole', 382, 0)], 'home', 'belt');
  // Both the last conveyor of a row and the first one feed those beside them.
  const bent = [at('conveyor', 383, 5), at('conveyor', 0, 5, 1), at('conveyor', 0, 6, 1)];
  expect(show({ placements: bent }).pictures.map(({ name }) => name)).toEqual([
    'belt-1-0-0',
    'belt-4-1-0',
    'belt-1-1-0',
  ]);
  // One wire, to the pole on the other side. It goes the shorter way.
  const { kinds, shapes } = show({ selected: at('power_pole', 3, 0) });
  expect(kinds).toEqual(['rect', 'line', 'outline']);
  const points = shapes[1]?.[1] as { x: number }[];
  expect((points[0]?.x ?? NaN) - (points.at(-1)?.x ?? NaN)).toBe(5 * 64);
});
