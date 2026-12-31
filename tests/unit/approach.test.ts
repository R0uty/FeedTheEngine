import { describe, expect, it } from 'vitest';
import { askOnce } from '../../src/app/approach';
import { addSite } from '../../src/game/landingSite';
import { ShapeList, STRIDE } from '../../src/game/render/shapes';
import type { Tile } from '../../src/shared/building';
import type { LandingProblem } from '../../src/shared/hud';
import { LOOKS, type Sky, type SystemPlanet, type Verdict } from '../../src/shared/planet';
import { Approach } from '../../src/ui/Approach';
import { placeLines, problemText } from '../../src/ui/planetText';

it('asks the judge once for each tile, by any name of its column', () => {
  const asked: Tile[] = [];
  const verdictOn = askOnce((at) => {
    asked.push(at);
    return { ok: false, reason: at.y < 27 ? 'near_pole' : 'lava' };
  });
  for (const at of [
    { x: 1, y: 30 },
    { x: 1, y: 30 },
    { x: 385, y: 30 },
  ])
    expect(verdictOn(at)).toEqual({ ok: false, reason: 'lava' });
  expect(verdictOn({ x: 1, y: 3 })).toEqual({ ok: false, reason: 'near_pole' });
  expect(asked).toEqual([
    { x: 1, y: 30 },
    { x: 1, y: 3 },
  ]);
});

it('begins anew for another planet, and only then', () => {
  const planet: SystemPlanet = { seed: 1, name: 'A', kind: 'rich', look: 'cinder', isGone: false };
  const keyOf = (planet: SystemPlanet) =>
    Approach({ planet, sky: {} as Sky, land: () => Promise.resolve(null), back: () => undefined })
      .key;
  expect(keyOf({ ...planet })).toBe(keyOf(planet));
  expect(keyOf({ ...planet, seed: 2 })).not.toBe(keyOf(planet));
});

const PROBLEMS: readonly LandingProblem[] = [
  'lava',
  'near_pole',
  'old_corruption',
  'cut_off',
  'no_room',
];

describe.each(LOOKS)('on a planet that looks %s', (look) => {
  const other = look === 'green' ? /lava/ : /water/;

  it('has words for each reason, and none of them tells of ore or of a direction', () => {
    const texts = PROBLEMS.map((problem) => problemText(problem, look));
    expect(new Set(texts).size).toBe(PROBLEMS.length);
    for (const text of texts) {
      expect(text).not.toMatch(/crystal|grave|\bore|field|iron|copper|coal|stone|under the/i);
      // That something is missing would tell of ore, too.
      expect(text).not.toMatch(/need|reach|lack|supply/i);
      expect(text).not.toMatch(/north|south|east|west/i);
      expect(text).not.toMatch(other);
    }
  });

  it('tells how far things are, and nothing else', () => {
    const verdict: Extract<Verdict, { ok: true }> = {
      ok: true,
      crystal: 'very_far',
      graves: 'in_sight',
      room: 'some_lava',
      corruption: 'none',
    };
    const liquid = look === 'green' ? 'water' : 'lava';
    expect(placeLines(verdict, look)).toEqual([
      ['Nearest crystal', 'very far'],
      ['Nearest mass grave', 'in sight'],
      ['Room', `some ${liquid}`],
      ['Old corruption', 'none near'],
    ]);
  });
});

it('tells by its form alone whether the Engine can land', () => {
  /** Without the colours. */
  const formOf = (kind: Parameters<typeof addSite>[2]) => {
    const shapes = new ShapeList();
    addSite(shapes, { x: 10, y: 62 }, kind, 1);
    return Array.from({ length: shapes.count }, (_, i) =>
      shapes.data.slice(i * STRIDE, i * STRIDE + 8).join(' '),
    );
  };
  const forms = (['allowed', 'refused', 'marked'] as const).map(formOf);
  expect(new Set(forms.map((form) => form.join('\n'))).size).toBe(3);
  // The four strokes of the cross.
  expect((forms[1]?.length ?? 0) - (forms[0]?.length ?? 0)).toBe(4);
});
