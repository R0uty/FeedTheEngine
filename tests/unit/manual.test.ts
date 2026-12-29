import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { BUILDINGS } from '../../src/data/buildings';
import { ENGINE_STAGES } from '../../src/data/engine';
import { RECIPES } from '../../src/data/recipes';
import { pictureOf } from '../../src/game/look';
import { BUILDABLE_TYPES, type BuildableType } from '../../src/shared/building';
import { ITEM_IDS } from '../../src/shared/items';
import {
  DEMOLISH,
  factsOf,
  HOW_TO_USE,
  improvementsOf,
  loopSections,
  recipesFor,
  stageRows,
} from '../../src/ui/manualText';

const fact = (type: BuildableType, label: string) =>
  factsOf(type).find((entry) => entry.label === label)?.text;

const atlas = JSON.parse(
  readFileSync(new URL('../../public/assets/sprites.json', import.meta.url), 'utf8'),
) as { textures: { frames: { filename: string }[] }[] };
const pictures = new Set(
  atlas.textures.flatMap(({ frames }) => frames.map(({ filename }) => filename)),
);

describe('the manual', () => {
  test.each(BUILDABLE_TYPES)('has an entry for %s', (type) => {
    expect(HOW_TO_USE[type].join('').length).toBeGreaterThan(40);
    for (const label of ['Key', 'Cost', 'Size', 'Power', 'Opens'])
      expect(fact(type, label), label).toBeTruthy();
    expect(pictures).toContain(pictureOf(type));
    // The index is made from these categories.
    expect(['logistics', 'production', 'power']).toContain(BUILDINGS[type].category);
  });

  test('has a picture for every item', () => {
    for (const item of ITEM_IDS) expect(pictures).toContain(`item-${item}`);
  });

  test('names every recipe once', () => {
    const shown = BUILDABLE_TYPES.flatMap((type) => recipesFor(type).map(({ id }) => id));
    expect(shown.toSorted()).toEqual(Object.keys(RECIPES).toSorted());
  });

  test('works out what the tables of GAME_DESIGN.md say', () => {
    expect(fact('extractor', 'Cost')).toBe('5 Stone, 10 Iron Plate');
    expect(fact('extractor', 'Key')).toBe('2');
    expect(fact('extractor', 'Power')).toBe('None');
    expect(fact('extractor', 'Opens')).toBe('from the start');
    expect(fact('assembler', 'Power')).toBe('150 kW, while it works');
    expect(fact('soul_forge', 'Power')).toBe('300 kW or 900 kW infernal, while it works');
    expect(fact('generator', 'Burns')).toBe('15 Coal a minute at full load');
    expect(fact('infernal_generator', 'Burns')).toBe('15 Refined Essence a minute at full load');
    expect(fact('maw', 'Eats')).toBe('5 Refined Essence a minute, while it works');
    expect(fact('demon_forge', 'Eats')).toBe('10 Refined Essence a minute, while it works');
    expect(fact('heater', 'Burns')).toBe('5 Coal a minute, always');
    expect(fact('heater', 'Planet')).toBe('Only on Rime');
    expect(HOW_TO_USE.heater[0]).toContain('16 x 16');
    expect(HOW_TO_USE.ward[0]).toContain('12 x 12');
    expect(HOW_TO_USE.maw.join(' ')).toContain('one tile in 15 seconds');
    expect(recipesFor('maw').map(({ perMinute }) => perMinute)).toEqual([
      150, 150, 150, 150, 100, 100, 100,
    ]);
    expect(recipesFor('arc_furnace')[0]?.perMinute).toBe(15);
  });

  test('says when something opens that is not there from the start', () => {
    expect(fact('storage', 'Opens')).toContain('technology Storage');
    expect(fact('maw', 'Opens')).toContain('stage 10, The Binding');
    const casting = recipesFor('assembler').find(({ id }) => id === 'cast_cogs');
    expect(casting?.opens).toContain('technology Cast Cogs');
  });

  test('names the technologies that change a building', () => {
    const names = (type: BuildableType) => improvementsOf(type).map(({ name }) => name);
    expect(names('furnace')).toEqual(['Hotter Fires']);
    expect(names('generator')).toEqual(['Slow Burning']);
    expect(names('infernal_generator')).toEqual(['Long Vigil']);
    expect(names('maw')).toEqual(['Containment Order', 'Rationing']);
    expect(names('barge_pad')).toEqual(['Deeper Holds']);
    expect(names('heater')).toEqual(['Banked Embers']);
    expect(names('conveyor')).toEqual([]);
  });

  test('explains the loop, the stages and demolishing', () => {
    const text = loopSections()
      .flatMap((section) => section.text)
      .join(' ');
    expect(text).toContain('50 Stone, 100 Iron Plate');
    expect(text).toContain('Ignition opens Splitter and Junction');
    expect(stageRows().map(({ name }) => name)).toEqual(ENGINE_STAGES.map(({ name }) => name));
    expect(DEMOLISH.howToUse.length).toBeGreaterThan(0);
  });
});
