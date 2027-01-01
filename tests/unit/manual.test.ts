import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { BUILDINGS } from '../../src/data/buildings';
import { ENGINE_STAGES } from '../../src/data/engine';
import { KINDS } from '../../src/data/kinds';
import { isOffered } from '../../src/data/progression';
import { RECIPES } from '../../src/data/recipes';
import { pictureOf } from '../../src/game/look';
import { BUILDABLE_TYPES, type BuildableType } from '../../src/shared/building';
import { ITEM_IDS } from '../../src/shared/items';
import { RULE_SETS, type RuleSet } from '../../src/shared/journey';
import { PLANET_KINDS } from '../../src/shared/planet';
import {
  buildingsIn,
  DEMOLISH,
  demolishText,
  factsOf,
  howToUse,
  improvementsOf,
  landingSections,
  leavingSections,
  loopSections,
  recipesFor,
  recordRows,
  researchText,
  stageRows,
  technologyCost,
  technologyRows,
} from '../../src/ui/manualText';

const fact = (type: BuildableType, label: string, rules: RuleSet = 'journey') =>
  factsOf(type, rules).find((entry) => entry.label === label)?.text;

const textOfSections = (sections: ReturnType<typeof loopSections>) =>
  sections.flatMap(({ title, text }) => [title, ...text]).join(' ');

/** All that a player can read in it. */
const everything = (rules: RuleSet) =>
  [
    ...[true, false].flatMap((isBall) => [
      textOfSections(loopSections(rules, isBall)),
      ...(rules === 'journey' ? [textOfSections(leavingSections(isBall))] : []),
    ]),
    ...(rules === 'journey' ? [textOfSections(landingSections())] : []),
    DEMOLISH.description,
    ...demolishText(rules),
    JSON.stringify(stageRows(rules)),
    ...researchText(),
    JSON.stringify(recordRows(rules)),
    JSON.stringify(technologyRows(rules)),
    ...buildingsIn(rules).flatMap((type) => [
      BUILDINGS[type].name,
      BUILDINGS[type].description,
      ...howToUse(type, rules),
      JSON.stringify([factsOf(type, rules), recipesFor(type, rules), improvementsOf(type, rules)]),
    ]),
  ].join(' ');

const atlas = JSON.parse(
  readFileSync(new URL('../../public/assets/sprites.json', import.meta.url), 'utf8'),
) as { textures: { frames: { filename: string }[] }[] };
const pictures = new Set(
  atlas.textures.flatMap(({ frames }) => frames.map(({ filename }) => filename)),
);

describe.each(RULE_SETS)('the manual of a %s game', (rules) => {
  const offered = BUILDABLE_TYPES.filter((type) => isOffered(rules, BUILDINGS[type].rules));

  test('has a page for every building that is offered, and for no other', () => {
    expect(buildingsIn(rules)).toEqual(offered);
  });

  test.each(offered)('has an entry for %s', (type) => {
    expect(howToUse(type, rules).join('').length).toBeGreaterThan(40);
    for (const label of ['Key', 'Cost', 'Size', 'Power', 'Opens'])
      expect(fact(type, label, rules), label).toBeTruthy();
    expect(pictures).toContain(pictureOf(type));
    // The index is made from these categories.
    expect(['logistics', 'production', 'power']).toContain(BUILDINGS[type].category);
  });

  test('names every recipe that is offered once', () => {
    const shown = offered.flatMap((type) => recipesFor(type, rules).map(({ id }) => id));
    const all = Object.entries(RECIPES).filter(([, recipe]) => isOffered(rules, recipe.rules));
    expect(shown.toSorted()).toEqual(all.map(([id]) => id).toSorted());
  });
});

describe('the manual of a journey', () => {
  const all = everything('journey');

  test('says nothing of linked planets, or of ore without end', () => {
    expect(all).not.toMatch(/barge|rime|heater|banked|deeper holds|(still|awakened) iron|awaken/i);
    expect(all).not.toMatch(/never run out|second planet/i);
  });

  test('says that a field is shared and gives a tenth when it is empty', () => {
    for (const text of [
      loopSections('journey', true)[0]?.text.join(' '),
      howToUse('extractor', 'journey').join(' '),
      howToUse('deep_extractor', 'journey').join(' '),
      howToUse('maw', 'journey').join(' '),
    ]) {
      expect(text).toContain('100 items for each tile');
      expect(text).toContain('share');
      expect(text).toContain('10% of the speed');
    }
  });

  test('says how far the Engine corrupts its planet', () => {
    const loop = textOfSections(loopSections('journey', true));
    expect(loop).toContain('10 tiles from its middle, and 3 more with every further stage');
    expect(loop).toContain('stages 1 to 6 on the first planet, 7 to 12 on the second');
    expect(loop).toContain('After stage 12');
    // The second Engine begins with another one.
    expect(loop).toContain('The first stage of all, Ignition,');
    expect(demolishText('journey').join(' ')).toContain('That of the Engine never goes away');
  });

  test('says what records are made of, and what each technology takes', () => {
    expect(recordRows('journey')).toMatchObject([
      { item: 'field_record', count: 1, machine: 'Assembler', perMinute: 12 },
      { item: 'deep_record', count: 2, perMinute: 12 },
      { item: 'bound_record', count: 2, perMinute: 12 },
    ]);
    const tighter = technologyRows('journey').find(({ name }) => name === 'Tighter Gears');
    expect(tighter && technologyCost(tighter)).toBe(
      '80 sets of 1 Field Record and 1 Deep Record, after Cast Cogs',
    );
    expect(fact('research_lab', 'Power')).toBe('150 kW, while it works');
    expect(howToUse('research_lab', 'journey').join(' ')).toContain('every 5 seconds');
  });

  test('says how the Gate is built up and loaded, and what can go wrong', () => {
    const text = howToUse('gate', 'journey').join(' ');
    expect(text).toContain('200 Relay, 200 Steel, 100 Resonator');
    expect(text).toContain('blocks its conveyor');
    // Demolishing one that is loaded is dear.
    expect(text).toContain('The Core has no output');
    expect(demolishText('journey').join(' ')).toContain('The Core has no output');
    expect(demolishText('journey').join(' ')).not.toContain('costs nothing');
    expect(demolishText('linked').join(' ')).toContain('A mistake costs nothing.');
    expect(text).toContain('The Engine goes on taking');
    expect(text).toContain('1,000 items');
    expect(text).toContain('but the last');
  });

  test('says what leaving costs and brings', () => {
    const text = textOfSections(leavingSections(true));
    expect(text).toContain('500 Iron Plate');
    expect(text).toContain('50 Stone');
    expect(text).toContain('60 seconds');
    expect(text).toContain('Choose any planet that is left');
    for (const kind of PLANET_KINDS) expect(text).toContain(`${KINDS[kind].name}: `);
  });

  test('says how to choose a place, with the numbers that the judge uses', () => {
    const text = textOfSections(landingSections());
    expect(text).toContain('as large as the Engine, 8 x 8 tiles');
    expect(text).toContain('at least 26 tiles between its middle');
    expect(text).toContain(
      'in sight up to 34 tiles, near up to 50 tiles, far up to 80 tiles, and very far beyond that',
    );
    expect(text).toContain('within 32 tiles is land. It is open from 95%');
    expect(text).toContain('lava or water from 80%');
    expect(text).toContain('at most 48 tiles away. Only Rich and Scarred planets');
    expect(text).toContain('crystal from stage 5, and for what lies in mass graves from stage 7');
    expect(text).toContain('Closer to the ground, Page Up tilts the view');
    for (const word of ['Shift', 'Enter', 'Esc', 'Choose for me', 'Land here'])
      expect(text).toContain(word);
    // A refusal must not give hidden ore away, and the manual would explain it.
    expect(text).not.toMatch(/reached|cut off|two (crystal|mass)|half/i);
    expect(textOfSections(leavingSections(true))).toContain('Where to land');
  });

  test('says how to move, and what rests from afar', () => {
    const ball = textOfSections(loopSections('journey', true));
    expect(ball).toContain('Closer to the ground, Page Up tilts the view');
    expect(ball).toContain('come back to where you began');
    expect(ball).toContain('From afar, tools rest');
    expect(ball).toContain('Home leads back to the Engine');
    for (const rules of RULE_SETS) {
      const flat = textOfSections(loopSections(rules, false));
      expect(flat).toContain('tools rest');
      expect(flat).not.toMatch(/page up|spin|come back|home leads/i);
    }
  });

  test('counts the fields of the planets that can be chosen, and of an older one', () => {
    for (const isBall of [true, false])
      expect(textOfSections(leavingSections(isBall))).toContain(
        'Crystal: Eight crystal fields instead of four',
      );
    expect(textOfSections(leavingSections(true))).not.toContain('older game');
    expect(textOfSections(leavingSections(false))).toContain(
      '2 where these have 4, and 4 where these have 8',
    );
  });

  test('lists the stages of the journey', () => {
    const rows = stageRows('journey');
    expect(rows.map(({ name }) => name)).toEqual(ENGINE_STAGES.slice(0, 12).map((s) => s.name));
    expect(rows[5]?.buildings).toEqual(['gate']);
    expect(rows[11]?.buildings).toEqual([]);
  });
});

describe('the manual of linked planets', () => {
  test('has a picture for every item', () => {
    for (const item of ITEM_IDS) expect(pictures).toContain(`item-${item}`);
  });

  test('works out what the tables of GAME_DESIGN.md say', () => {
    expect(fact('extractor', 'Cost', 'linked')).toBe('5 Stone, 10 Iron Plate');
    expect(fact('extractor', 'Key', 'linked')).toBe('2');
    expect(fact('extractor', 'Power', 'linked')).toBe('None');
    expect(fact('extractor', 'Opens', 'linked')).toBe('from the start');
    expect(fact('assembler', 'Power', 'linked')).toBe('150 kW, while it works');
    expect(fact('soul_forge', 'Power', 'linked')).toBe('300 kW or 900 kW infernal, while it works');
    expect(fact('generator', 'Burns', 'linked')).toBe('15 Coal a minute at full load');
    expect(fact('infernal_generator', 'Burns', 'linked')).toBe(
      '15 Refined Essence a minute at full load',
    );
    expect(fact('maw', 'Eats', 'linked')).toBe('5 Refined Essence a minute, while it works');
    expect(fact('demon_forge', 'Eats', 'linked')).toBe(
      '10 Refined Essence a minute, while it works',
    );
    expect(fact('heater', 'Burns', 'linked')).toBe('5 Coal a minute, always');
    expect(fact('heater', 'Planet', 'linked')).toBe('Only on Rime');
    expect(howToUse('heater', 'linked')[0]).toContain('16 x 16');
    expect(howToUse('ward', 'linked')[0]).toContain('up to 12 tiles from its middle');
    expect(howToUse('maw', 'linked').join(' ')).toContain('one tile in 15 seconds');
    expect(recipesFor('maw', 'linked').map(({ perMinute }) => perMinute)).toEqual([
      150, 150, 150, 150, 100, 100, 100,
    ]);
    expect(recipesFor('arc_furnace', 'linked')[0]?.perMinute).toBe(15);
  });

  test('says when something opens that is not there from the start', () => {
    expect(fact('storage', 'Opens', 'linked')).toContain('technology Storage');
    expect(fact('maw', 'Opens', 'linked')).toContain('stage 10, The Binding');
    const casting = recipesFor('assembler', 'linked').find(({ id }) => id === 'cast_cogs');
    expect(casting?.opens).toContain('technology Cast Cogs');
  });

  test('names the technologies that change a building', () => {
    const names = (type: BuildableType) => improvementsOf(type, 'linked').map(({ name }) => name);
    expect(names('furnace')).toEqual(['Hotter Fires', 'Seasoned Iron']);
    expect(names('research_lab')).toEqual(['Seasoned Iron']);
    expect(names('generator')).toEqual(['Slow Burning']);
    expect(names('infernal_generator')).toEqual(['Long Vigil']);
    expect(names('maw')).toEqual(['Broken Seals', 'Rationing']);
    expect(names('ward')).toEqual(['Broken Seals']);
    expect(names('barge_pad')).toEqual(['Deeper Holds']);
    expect(names('heater')).toEqual(['Banked Embers']);
    expect(names('conveyor')).toEqual([]);
  });

  test('explains the loop, the stages and demolishing', () => {
    const text = loopSections('linked', false)
      .flatMap((section) => section.text)
      .join(' ');
    expect(text).toContain('50 Stone, 100 Iron Plate');
    expect(text).toContain('Ignition opens Splitter and Junction');
    expect(stageRows('linked').map(({ name }) => name)).toEqual(
      ENGINE_STAGES.map(({ name }) => name),
    );
    expect(everything('linked')).not.toMatch(/gate|journey|overload/i);
    expect(text).toContain('Deposits never run out');
    expect(demolishText('linked').length).toBeGreaterThan(0);
  });
});
