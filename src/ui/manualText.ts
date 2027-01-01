import { BARGE } from '../data/barges';
import {
  BUILDINGS,
  HEATER,
  LAB,
  POLE_RANGE,
  POLE_REACH,
  STARTING_STOCK,
  STORAGE_CAPACITY,
  WARD,
} from '../data/buildings';
import { CORRUPTION, GROWTH_PER_TICK, PARTS_PER_TILE } from '../data/corruption';
import { ENGINE_STAGES, firstOre } from '../data/engine';
import { COUNTDOWN_TICKS, FIELD, GATE, PLACES, STARTER_KIT } from '../data/journey';
import { beltFields, engineReach, KINDS, roundFields } from '../data/kinds';
import { CORRUPTION_NEAR, LANDING, ROOM } from '../data/landing';
import { LANDING_STOCK, PLANETS } from '../data/planets';
import { mayNeed, powerNeed } from '../data/power';
import {
  buildingOpenedBy,
  isOffered,
  offeredTechnologies,
  recipeOpenedBy,
} from '../data/progression';
import { RECIPES, recipeMaking, recipesOf, recipeUsing, type Recipe } from '../data/recipes';
import { ITEMS } from '../data/resources';
import { sightOf } from '../data/sight';
import { TECHNOLOGIES, type Technology } from '../data/technologies';
import {
  BUILD_KEYS,
  BUILDABLE_TYPES,
  isDemonType,
  isMachineType,
  isWorkerType,
  type MachineType,
  type BuildableType,
  type PowerKind,
} from '../shared/building';
import { itemEntries, type ItemId } from '../shared/items';
import type { RuleSet } from '../shared/journey';
import { PLANET_KINDS } from '../shared/planet';
import { TECHNOLOGY_IDS } from '../shared/technology';
import { opensWhen } from './guideText';
import { distanceText, kindText } from './planetText';
import { describeCost, describeItems } from './ItemList';

// The words of the manual. Whatever `src/data` knows is read from there and never typed here.
// It tells only of what the rules of the game offer.

const TICKS_PER_SECOND = 20;
const TICKS_PER_MINUTE = 60 * TICKS_PER_SECOND;

/** `landing` and `leaving` are there in a journey only. */
export type ManualPage =
  'loop' | 'stages' | 'research' | 'landing' | 'leaving' | BuildableType | 'demolish';

/** Of pages that others name. */
export const TITLES = { landing: 'Where to land', leaving: 'Leaving a planet' } as const;

export interface Section {
  readonly title: string;
  readonly text: readonly string[];
}

export interface Fact {
  readonly label: string;
  readonly text: string;
}

const both = (names: readonly string[]): string => names.join(' and ');
const square = (side: number): string => `${side} x ${side} tiles`;
/** The side of the square that a building covers with a reach beyond its own ground. */
const covered = (type: BuildableType, reach: number): number => BUILDINGS[type].size + 2 * reach;
const nameOf = (type: BuildableType): string => BUILDINGS[type].name;
const FUEL = ITEMS[BARGE.fuel].name;
const COAL = ITEMS[HEATER.fuel].name;

const LAST_PLACE = PLACES.at(-1);
const CARGO = GATE.cargo.toLocaleString('en');
const SECONDS_PER_TILE = PARTS_PER_TILE / GROWTH_PER_TICK / TICKS_PER_SECOND;

/** The buildings that have a page, in the order of the build bar. */
export const buildingsIn = (rules: RuleSet): BuildableType[] =>
  BUILDABLE_TYPES.filter((type) => isOffered(rules, BUILDINGS[type].rules));

const offeredRecipesOf = (type: MachineType, rules: RuleSet) =>
  recipesOf(type).filter(([, recipe]) => isOffered(rules, recipe.rules));

const FIELD_TEXT = `All tiles of one resource that touch by a side are a field. On an ordinary planet it holds ${FIELD.perTile} items for each tile, and all machines on it share them. Once it is exhausted, they go on at ${FIELD.emptyPercent}% of the speed, without end.`;

const DEMON_TEXT = [
  `Lead Refined Essence to any of its inputs. It eats only for work it does. It cannot be switched off, only starved or demolished.`,
  `While it works, corruption spreads around it, one tile in ${SECONDS_PER_TILE} seconds, up to ${CORRUPTION.reach} tiles from its middle. Ordinary machines and ${nameOf('research_lab')}s work ${CORRUPTION.machinePercent - 100}% faster where all of their ground is corrupted, and a Demon Engine ${CORRUPTION.demonPercent - 100}%.`,
  `Build it in the middle of your other machines, so that they gain from its corruption. If it starves or is demolished, the corruption recedes again.`,
] as const;

const BEACON_TEXT = [
  `While it has any infernal power, it corrupts the ground, one tile in ${SECONDS_PER_TILE} seconds, up to ${WARD.reach} tiles from its middle. Without power, the corruption recedes again.`,
  `Place it at a distant ore field or between your machines. They work ${CORRUPTION.machinePercent - 100}% faster where all of their ground is corrupted. The preview shows how far it reaches.`,
] as const;

const poleText = (generator: BuildableType, other: BuildableType) => [
  `Place one near the ${nameOf(generator)}, and more in a row to what needs power, at most ${POLE_RANGE} tiles apart. They link themselves.`,
  `It serves every building that touches the ${square(2 * POLE_REACH + 1)} around it.`,
  `It never links to ${nameOf(other)}s, but both may serve the same building.`,
];

type Text = readonly string[];

/** How to use each building. A building without an entry does not compile. */
const HOW_TO_USE: Readonly<Record<BuildableType, Text | Readonly<Record<RuleSet, Text>>>> = {
  conveyor: {
    linked: [
      'Drag to draw a line with at most one corner. R flips the bend. A line is built completely or not at all.',
      'Lead it from the output of one building to an input of the next. The Engine and the Core take items on every side.',
      'Start on a conveyor to turn it, and end on one to join it.',
      'An item that the building ahead does not take blocks the line. Give each item its own conveyor.',
    ],
    journey: [
      'Drag to draw a line with at most one corner. R flips the bend. A line is built completely or not at all.',
      'Lead it from the output of one building to an input of the next. The Engine, the Core and the Demon Gate take items on every side.',
      'Start on a conveyor to turn it, and end on one to join it.',
      'An item that the building ahead does not take blocks the line. Give each item its own conveyor.',
    ],
  },
  splitter: [
    'Place it in a line, or on a conveyor that is already there, and lead conveyors away from its front and sides.',
    'It serves its exits in turn. One that is blocked, or does not take the item, is skipped.',
    'Use it to feed several machines from one line, or to send a share to the Core.',
  ],
  junction: [
    'Draw a conveyor straight across another one, and it is built by itself.',
    'What enters goes straight on and leaves on the opposite side.',
  ],
  storage: [
    `Lead a conveyor in and another one out. It holds ${STORAGE_CAPACITY} items of any kind and bridges short gaps in a supply.`,
    'It does not pay for construction. Only the Core does.',
  ],
  barge_pad: [
    `A barge flies between one pad on ${PLANETS.home.name} and one on ${PLANETS.frozen.name}. Pads link themselves, the oldest first. More pairs carry more.`,
    `Click the first one to start the landing on ${PLANETS.frozen.name}. It takes ${BARGE.fuelPerTrip} ${FUEL} from the pad, and ${describeItems(LANDING_STOCK)} from the Core.`,
    `On ${PLANETS.home.name}, the port with the flame takes ${FUEL} for the barge and nothing else. The other port takes cargo.`,
    'Lead away what arrives. While the pad is full, the barge waits.',
  ],
  extractor: {
    linked: [
      'Place it fully on one deposit. The deposit decides what it extracts. Deposits never run out.',
      'Draw a conveyor away from its output, or it stops when it is full.',
    ],
    journey: [
      'Place it fully on one deposit. The deposit decides what it extracts.',
      'Draw a conveyor away from its output, or it stops when it is full.',
      `${FIELD_TEXT} Point at a deposit to see what is left.`,
    ],
  },
  furnace: [
    'Lead ore to its input. The first ore that arrives decides what it makes. It may change when it is empty.',
    'One conveyor with two kinds of ore will block it.',
  ],
  assembler: [
    'Click it and choose what it should make.',
    'Lead each part to one of its inputs. Any input takes any part of the recipe.',
    `Link it to a ${nameOf('generator')} with ${nameOf('power_pole')}s.`,
  ],
  arc_furnace: [
    'Lead one item to each of its inputs. Which one goes where does not matter.',
    `Link it to a ${nameOf('generator')} with ${nameOf('power_pole')}s.`,
  ],
  research_lab: [
    `Lead records to its inputs. Any input takes any record. An ${nameOf('assembler')} writes them.`,
    'Open Research at the top and choose a technology. All Labs work on the same one. Without a choice they take nothing and stand still.',
    `It takes only the records that the technology asks for, and uses one of each every ${LAB.ticks / TICKS_PER_SECOND} seconds. More Labs are done sooner.`,
    'You may choose another technology at any time. What was found out so far is kept.',
    `Link it to a ${nameOf('generator')} with ${nameOf('power_pole')}s.`,
  ],
  deep_extractor: {
    linked: [
      `Place it fully on one deposit of what an ${nameOf('extractor')} cannot reach. These lie far from the Engine.`,
      'It needs power, so lead a line of poles there, and a conveyor back.',
      `${ITEMS.still_iron.name} lies on ${PLANETS.frozen.name} only.`,
    ],
    journey: [
      `Place it fully on one deposit of what an ${nameOf('extractor')} cannot reach. These lie far from the Engine.`,
      'It needs power, so lead a line of poles there, and a conveyor back.',
      FIELD_TEXT,
    ],
  },
  soul_forge: [
    'Click it and choose what it should make. The recipe decides which kind of power it needs.',
    'Lead each item to one of its inputs. Any input takes any item of the recipe.',
  ],
  maw: {
    linked: ['Place it fully on one deposit of any kind.', ...DEMON_TEXT],
    journey: [
      'Place it fully on one deposit of any kind.',
      `${FIELD_TEXT} It empties a field sooner than any other machine, but gets no more out of it.`,
      ...DEMON_TEXT,
    ],
  },
  demon_forge: [
    `Lead ${both(itemEntries(RECIPES.smelt_steel_from_ore?.inputs ?? {}).map(([item]) => ITEMS[item].name))} straight to it. No furnaces are needed in between.`,
    ...DEMON_TEXT,
  ],
  generator: [
    `Lead ${COAL} to its input. It burns only as much as is used.`,
    `Link it to machines with ${nameOf('power_pole')}s. When power is short, all machines in the network slow down.`,
  ],
  power_pole: poleText('generator', 'infernal_pole'),
  infernal_generator: [
    `Lead ${both((BUILDINGS.infernal_generator.generator?.fuels ?? []).map((item) => ITEMS[item].name))} to its inputs. It burns only as much as is used.`,
    `Link it with ${nameOf('infernal_pole')}s. Infernal power has a network of its own.`,
  ],
  infernal_pole: poleText('infernal_generator', 'power_pole'),
  ward: {
    linked: BEACON_TEXT,
    journey: [...BEACON_TEXT, `A ${nameOf('gate')} can stand on the ground that it corrupts.`],
  },
  heater: [
    `It warms ${square(covered('heater', HEATER.reach))}, with itself in the middle, as long as it has ${COAL}.`,
    'The cold stops ordinary machines completely. One works only if it lies in the warmth of one Heater as a whole.',
    `There is no ${COAL} on ${PLANETS.frozen.name}. Bring it by barge.`,
    'Conveyors, generators, poles, Barge Pads and Demon Engines do not feel the cold.',
  ],
  gate: [
    'It is the way to the next planet, so there can be one on every planet but the last. Place it where all of its ground is corrupted. Placing it costs nothing.',
    `First it is built up. Lead ${describeItems(GATE.cost)} to it by conveyor, on any side. Until it has them all, it takes nothing else.`,
    'An item that it does not take yet blocks its conveyor, and with it the parts behind. Do not mix items on one conveyor before the Gate is built up.',
    'The Engine goes on taking what its stages asked for, and the parts of the Gate are among that. What a conveyor brings to the Engine does not reach the Gate.',
    `Then it takes up to ${CARGO} items of any kind as cargo. When it is full, the conveyors wait. Cargo arrives in the Core of the next planet. It pays for construction.`,
    'Demolish it, and its parts and its cargo go to the Core. The Core has no output, so another Gate has to be built up and loaded from the factory again. Once the Engine is overloaded, it can no longer be demolished.',
  ],
};

export function howToUse(type: BuildableType, rules: RuleSet): Text {
  const text = HOW_TO_USE[type];
  return 'linked' in text ? text[rules] : text;
}

export const DEMOLISH = {
  name: 'Demolish',
  key: 'X',
  description: 'Takes buildings away.',
} as const;

export const demolishText = (rules: RuleSet): Text => [
  'Click a building, or drag over several.',
  `The Core gets back all that the building cost, and all that was in it.${rules === 'linked' ? ' A mistake costs nothing.' : ''}`,
  ...(rules === 'linked'
    ? [
        `The Engine and the Core cannot be demolished, nor the Barge Pad that the landing leaves on ${PLANETS.frozen.name}.`,
        'Ground that was uncovered stays so, and corruption stays where it is for a while.',
      ]
    : [
        'The Engine and the Core cannot be demolished, nor the Demon Gate once the Engine is overloaded.',
        'A Demon Gate is dear to lose: its parts and its cargo go to the Core as well. The Core has no output, so they pay for construction, but reach no other Gate.',
        'Ground that was uncovered stays so. The corruption of a Demon Engine stays where it is for a while. That of the Engine never goes away.',
        'What was taken from a field does not come back.',
      ]),
];

const powerWord = (kind: PowerKind): string => (kind === 'infernal' ? ' infernal' : '');
/** Whole numbers stay whole. */
const perMinute = (count: number, ticks: number): number =>
  Math.round((count * TICKS_PER_MINUTE * 10) / ticks) / 10;

function powerFact(type: BuildableType, rules: RuleSet): string {
  const { generator, pole, ward, feeds } = BUILDINGS[type];
  if (generator) return `Makes up to ${generator.powerKW} kW${powerWord(generator.kind)}`;
  if (pole) return `Carries${powerWord(pole.kind)} power, uses none`;
  if (ward) return `${ward.powerKW} kW${powerWord(ward.kind)}, always`;
  if (feeds) return 'None, but it eats';
  if (type === 'research_lab') return `${LAB.powerKW} kW, while it works`;
  if (!isMachineType(type) || !(mayNeed(type, 'normal') || mayNeed(type, 'infernal')))
    return 'None';
  const needs = new Set(
    offeredRecipesOf(type, rules).map(([recipeId]) => {
      const { kind, kW } = powerNeed({ type, recipeId });
      return `${kW} kW${powerWord(kind)}`;
    }),
  );
  return `${[...needs].join(' or ')}, while it works`;
}

/** What a building burns or eats, if anything. */
function fuelFact(type: BuildableType): Fact | null {
  const { generator, feeds, heater } = BUILDINGS[type];
  if (generator)
    return {
      label: 'Burns',
      text: `${generator.fuels
        .map((item) => {
          const kJ = ITEMS[item].fuelKJ ?? 0;
          return `${(generator.powerKW * 60) / kJ} ${ITEMS[item].name}`;
        })
        .join(' or ')} a minute at full load`,
    };
  if (feeds)
    return {
      label: 'Eats',
      text: `${perMinute(1, feeds.ticks)} ${ITEMS[feeds.item].name} a minute, while it works`,
    };
  if (heater)
    return {
      label: 'Burns',
      text: `${perMinute(1, heater.ticks)} ${ITEMS[heater.fuel].name} a minute, always`,
    };
  if (type === 'barge_pad')
    return { label: 'Burns', text: `${BARGE.fuelPerTrip} ${FUEL} for each round trip` };
  return null;
}

function portFact(type: BuildableType): Fact | null {
  const { inputs, output } = BUILDINGS[type].ports;
  const parts = [
    inputs.length > 0 && `${inputs.length} in`,
    output !== null && '1 out, on the opposite side',
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return { label: 'Ports', text: inputs.length > 0 ? parts.join(', ') : '1 out' };
}

/** What `src/data` says about a building, apart from its recipes. */
export function factsOf(type: BuildableType, rules: RuleSet): Fact[] {
  const { size, onlyOn } = BUILDINGS[type];
  const facts: (Fact | null)[] = [
    { label: 'Key', text: BUILD_KEYS[BUILDABLE_TYPES.indexOf(type)] ?? '' },
    { label: 'Cost', text: describeCost(type) },
    { label: 'Size', text: size === 1 ? '1 tile' : square(size) },
    { label: 'Power', text: powerFact(type, rules) },
    fuelFact(type),
    type === 'barge_pad'
      ? {
          label: 'Carries',
          text: `${BARGE.load} items each way, ${BARGE.ticks / TICKS_PER_MINUTE} min for each`,
        }
      : null,
    portFact(type),
    { label: 'Uncovers', text: `The ground ${sightOf(type)} tiles around it` },
    onlyOn ? { label: 'Planet', text: `Only on ${PLANETS[onlyOn].name}` } : null,
    { label: 'Opens', text: opensWhen(buildingOpenedBy(type)).replace(/^Opens? /, '') },
  ];
  return facts.filter((fact) => fact !== null);
}

export interface ManualRecipe {
  readonly id: string;
  readonly inputs: readonly [ItemId, number][];
  /** Where it is drilled from, if it has no inputs. */
  readonly from: string | null;
  readonly output: Recipe['output'];
  /** At normal speed. */
  readonly perMinute: number;
  /** Only where the recipe decides about the power. */
  readonly power: string | null;
  /** When the recipe opens, if that is later than the machine. */
  readonly opens: string | null;
}

export function recipesFor(type: BuildableType, rules: RuleSet): ManualRecipe[] {
  if (!isMachineType(type)) return [];
  return offeredRecipesOf(type, rules).map(([id, { inputs, output, ticks, power }]) => {
    const { name, deposit } = ITEMS[output.item];
    const opened = recipeOpenedBy(id);
    return {
      id,
      inputs: itemEntries(inputs),
      from: itemEntries(inputs).length === 0 ? (deposit ?? `${name} deposit`) : null,
      output,
      perMinute: perMinute(output.count, ticks),
      power: power ? `${power.kW} kW${powerWord(power.kind)}` : null,
      opens: opened.by === 'start' ? null : opensWhen(opened),
    };
  });
}

/** The technologies that change what a building does. */
export function improvementsOf(type: BuildableType, rules: RuleSet): Technology[] {
  const { generator, heater } = BUILDINGS[type];
  return TECHNOLOGY_IDS.map((id) => TECHNOLOGIES[id])
    .filter((technology) => isOffered(rules, technology.rules))
    .filter(
      ({
        faster,
        moreEnergy,
        longerFed,
        widerCorruption,
        largerLoad,
        longerHeat,
        moreOre,
        moreFromEmpty,
        moreCargo,
        moreFromCorruption,
      }) =>
        (isMachineType(type) && faster?.machines.includes(type)) ||
        generator?.fuels.some((item) => moreEnergy?.fuels.includes(item)) ||
        (isDemonType(type) && longerFed !== undefined) ||
        ((isDemonType(type) || type === 'ward') && widerCorruption !== undefined) ||
        (type === 'barge_pad' && largerLoad !== undefined) ||
        (heater !== undefined && longerHeat !== undefined) ||
        (BUILDINGS[type].placement === 'deposit' && (moreOre ?? moreFromEmpty) !== undefined) ||
        (type === 'gate' && moreCargo !== undefined) ||
        (isWorkerType(type) && !isDemonType(type) && moreFromCorruption !== undefined),
    );
}

const endText = (stages: number) =>
  `After stage ${stages} the Engine asks for nothing new. It still accepts more. Nobody knows what for.`;

const corruptionSection = (): Section => ({
  title: '6. Work on corrupted ground',
  text: [
    `Once the Engine has completed a stage on a planet, it corrupts the ground: up to ${engineReach(1)} tiles from its middle, and ${engineReach(2) - engineReach(1)} more with every further stage, ${engineReach(2, 'rich') - engineReach(1, 'rich')} on a ${KINDS.rich.name} planet or ${engineReach(2, 'quiet') - engineReach(1, 'quiet')} on a ${KINDS.quiet.name} one. This spreads one tile in ${SECONDS_PER_TILE} seconds and never recedes.`,
    `Corruption is good for the factory. Extractors, all machines that make something and ${nameOf('research_lab')}s work ${CORRUPTION.machinePercent - 100}% faster where all of their ground is corrupted, for the same power. So build close to the Engine, and feed it. Fields under such machines run out sooner. Conveyors, generators and the Core do not change.`,
    `Later, Demon Engines and ${nameOf('ward')}s corrupt the ground elsewhere. ${TECHNOLOGIES.seasoned_iron.name} makes machines faster still, and with ${TECHNOLOGIES.containment_order.name} the corruption of both reaches further.`,
  ],
});

const NTH = ['first', 'second', 'third'];

/** Such as "stages 1 to 6 on the first planet, 7 to 12 on the second". */
const stagesByPlace = (): string =>
  `stages ${PLACES.map(({ from, until }, i) => `${from + 1} to ${until} on the ${NTH[i]}${i === 0 ? ' planet' : ''}`).join(', ')}`;

const planetsSection = (): Section => ({
  title: '7. Use the planet up and leave it',
  text: [
    `Each planet has an Engine of its own, which is fed some of the stages, whichever planet it is: ${stagesByPlace()}.`,
    `Once these are complete, a ${nameOf('gate')} leads on from every planet but the last. You load it, overload the Engine, and the planet is gone. The page ${TITLES.leaving} says what that costs and brings.`,
    endText(LAST_PLACE?.until ?? 0),
  ],
});

/** Such as "Stage 3, Resolve,". */
function stageOpening(type: BuildableType): string {
  const opened = buildingOpenedBy(type);
  if (opened.by !== 'stage') throw new Error(`No stage opens the building ${type}`);
  return `Stage ${opened.stage + 1}, ${ENGINE_STAGES[opened.stage]?.name},`;
}

export const researchText = (): Text => [
  `${stageOpening('research_lab')} opens the ${nameOf('research_lab')}. Build one, lead records to it and choose a technology under Research at the top.`,
  'Each technology takes a number of sets, and a set is one of each record that it asks for. Some can be chosen only when another one is known.',
  'None is needed to go on. What records are made of is what the Engine and the Core want as well, so you decide what it is worth.',
];

export interface ManualRecord {
  readonly item: ItemId;
  readonly count: number;
  readonly inputs: readonly [ItemId, number][];
  readonly machine: string;
  /** At normal speed. */
  readonly perMinute: number;
  readonly opens: string;
}

/** All that technologies ask for, in the order it opens. */
export const recordRows = (rules: RuleSet): ManualRecord[] =>
  [...new Set(offeredTechnologies(rules).flatMap((id) => TECHNOLOGIES[id].cost.records))].map(
    (item) => {
      const id = recipeMaking(item) ?? '';
      const recipe = RECIPES[id];
      if (!recipe) throw new Error(`Nothing makes ${item}`);
      const { output, inputs, machine, ticks } = recipe;
      return {
        item,
        count: output.count,
        inputs: itemEntries(inputs),
        machine: nameOf(machine),
        perMinute: perMinute(output.count, ticks),
        opens: opensWhen(recipeOpenedBy(id)),
      };
    },
  );

/** Such as "60 sets of 1 Field Record and 1 Deep Record, after Hotter Fires". */
export function technologyCost({ cost, after }: Technology): string {
  const set = both(cost.records.map((item) => `1 ${ITEMS[item].name}`));
  return `${cost.sets} sets of ${set}${after ? `, after ${TECHNOLOGIES[after].name}` : ''}`;
}

export const technologyRows = (rules: RuleSet): Technology[] =>
  offeredTechnologies(rules).map((id) => TECHNOLOGIES[id]);

/** Such as "stage 5", the first one that asks for it. */
const stageAskingFor = (item: ItemId): string =>
  `stage ${ENGINE_STAGES.findIndex(({ demand }) => demand[item]) + 1}`;

/** How the player chooses a place on a planet, before a new game and after each departure. */
export function landingSections(): Section[] {
  const scarred = PLANET_KINDS.filter((kind) => KINDS[kind].scars > 0).map(
    (kind) => KINDS[kind].name,
  );
  const percent = (share: number) => `${Math.round(share * 100)}%`;
  return [
    {
      title: '1. Look at the planet',
      text: [
        'Choose a planet on the star map and press Approach. You see its ground, its lava or water and its old corruption. You do not see its ore, as finding that is part of the game.',
        'Drag to turn the planet. The wheel comes closer. Closer to the ground, Page Up tilts the view, and Page Down tilts it back.',
      ],
    },
    {
      title: '2. Mark a place',
      text: [
        `The outline under the pointer is as large as the Engine, ${square(BUILDINGS.engine.size)}. It is pale where the Engine can land. Where it cannot, the outline is dark with a cross, and you are told why.`,
        `The Engine needs firm ground, not too near a pole, and at least ${LANDING.fromScar} tiles between its middle and that of old corruption.`,
        'Click to mark the place. Only then are you told what it is like. Each click moves the mark, so you can compare places. A click where the Engine cannot land leaves it where it was.',
      ],
    },
    {
      title: '3. Compare what you are told',
      text: [
        `Nearest crystal and nearest mass grave: ${distanceText()}. You never learn in which direction. The Engine asks for crystal from ${stageAskingFor('crystal')}, and for what lies in mass graves from ${stageAskingFor('soul_essence')}.`,
        `Room: how much of the ground within ${ROOM.reach} tiles is land. It is open from ${percent(ROOM.open)}, has some lava or water from ${percent(ROOM.someLava)}, and is tight below that. Where it is tight, conveyors go a long way around.`,
        `Old corruption: near if its middle is at most ${CORRUPTION_NEAR} tiles away. Only ${both(scarred)} planets have any. Near is better: machines work faster on it, and the ${nameOf('gate')} can stand on it.`,
        'Iron, copper, coal and stone lie around every place. What the Engine, the Core or these four fields come to lie on is lost.',
      ],
    },
    {
      title: '4. Land',
      text: [
        'Land here brings the Engine down on the marked place. Choose for me marks a good one. Back returns to the star map. Until the Engine has landed, time stands still.',
        'With the keys: the arrows move the outline by one tile, or with Shift by as much as the Engine is wide. Enter marks the place, and Enter again lands there. Esc goes back.',
      ],
    },
  ];
}

/** What a journey does between two planets. */
export function leavingSections(isBall: boolean): Section[] {
  const opened = buildingOpenedBy('gate');
  const stage = opened.by === 'stage' ? opened.stage : 0;
  return [
    {
      title: '1. Finish what the Engine asks for',
      text: [
        `An Engine is fed ${stagesByPlace()}. Stage ${stage + 1}, ${ENGINE_STAGES[stage]?.name}, opens the ${nameOf('gate')}. The last planet has none.`,
        'After its last stage, the Engine goes on taking what its stages asked for. That includes much of what the Gate and the Core need now, so lead that past it.',
      ],
    },
    {
      title: '2. Build the Gate and load it',
      text: [
        `Place the ${nameOf('gate')} on corrupted ground, and bring it ${describeItems(GATE.cost)} by conveyor.`,
        `Then lead cargo to it, up to ${CARGO} items of any kind. You may leave with less.`,
      ],
    },
    {
      title: '3. Overload the Engine',
      text: [
        `Click the Engine and choose to overload it. That takes a starter kit from the Core: ${describeItems(STARTER_KIT)}. While the Core holds less, the Engine cannot be overloaded.`,
        `${COUNTDOWN_TICKS / TICKS_PER_SECOND} seconds of game time later, the planet is gone. The countdown cannot be stopped. A pause only holds it. Until the end the factory works, and the Gate takes cargo as long as it has room.`,
      ],
    },
    {
      title: '4. Choose where to go',
      text: [
        `Then the star map opens. Choose any planet that is left, and a place on it: see ${TITLES.landing}. Until the Engine has landed, time stands still, and the game waits also if you close it.`,
        'You can look at the map before, from the top of the game, and pack for the planet you want.',
        ...PLANET_KINDS.map((kind) => `${KINDS[kind].name}: ${kindText(kind)}`),
        ...(isBall ? [] : [olderPlanetText()]),
      ],
    },
    {
      title: '5. Begin again with more',
      text: [
        'The starter kit and the cargo arrive in the Core of the next planet, where they pay for construction. What the stages opened, your technologies and all that was found out so far come along too.',
        'All else is written off: every building, what it holds, what is left in the Core, and the parts of the Gate.',
        'The next planet has full fields. Its Engine begins with the stage that follows.',
      ],
    },
  ];
}

/** Every planet that can be chosen has a belt, but an older game may still be on one without. */
const olderPlanetText = (): string => {
  const [usual, most] = (['ordinary', 'crystal'] as const).map(
    (kind) => `${roundFields(kind, 'crystal')} where these have ${beltFields(kind, 'crystal')}`,
  );
  return `The planet that you are on comes from an older game and has fewer crystal fields and mass graves: ${usual}, and ${most}.`;
};

/** How to move the view. Only a planet with a belt is a ball on which the factory stands. */
const movingSection = (isBall: boolean): Section => ({
  title: 'Moving around',
  text: isBall
    ? [
        'Drag with the middle mouse button, or use WASD or the arrow keys. In the east and west there is no edge: go on, and you come back to where you began. In the north and south the ground ends before the poles.',
        'The wheel zooms, from close by to the whole planet. Closer to the ground, Page Up tilts the view towards the horizon, and Page Down tilts it back. North is always up.',
        'Buildings stand up from the ground, and a click on a tower takes its building. With a tool in hand they lie flat, so that you see what is behind them. If the game runs slowly, turn Raised buildings off in the settings.',
        'From afar, tools rest: you can neither build nor demolish, nor click a building. Drag to spin the planet, and click a place to go there.',
        'Home leads back to the Engine, from wherever you are.',
      ]
    : [
        'Drag with the middle mouse button, or use WASD or the arrow keys.',
        'The wheel zooms. A round planet is seen as a whole from furthest out, and tools rest meanwhile. Zoom in to go on building.',
      ],
});

const stagesIn = (rules: RuleSet) =>
  rules === 'linked' ? ENGINE_STAGES : ENGINE_STAGES.slice(0, LAST_PLACE?.until);

/** The whole game in a few paragraphs. */
export function loopSections(rules: RuleSet, isBall: boolean): Section[] {
  const isLinked = rules === 'linked';
  const stages = stagesIn(rules);
  const [first] = ENGINE_STAGES;
  if (!first) throw new Error('The Engine has no stages');
  const ore = firstOre();
  const smelting = RECIPES[recipeUsing('furnace', ore) ?? ''];
  if (!smelting) throw new Error('No furnace takes the first ore');
  const opened = first.opens.buildings.map(nameOf);
  const pad = buildingOpenedBy('barge_pad');
  return [
    {
      title: '1. Take ore from the ground',
      text: [
        `Place an ${nameOf('extractor')} on a deposit. ${isLinked ? 'Deposits never run out.' : FIELD_TEXT}`,
        `${isLinked ? 'All you build is paid from the Core. It' : 'All you build is paid from the Core, except the parts of the Demon Gate. On the first planet the Core'} begins with ${describeItems(STARTING_STOCK)}, so lead a conveyor with each of them there early.`,
      ],
    },
    {
      title: '2. Make parts from it',
      text: [
        `Conveyors carry the ore to machines. A ${nameOf('furnace')} makes ${ITEMS[smelting.output.item].name} from ${ITEMS[ore].name}. Later machines make parts from plates, and from those parts others.`,
      ],
    },
    {
      title: '3. Feed the Engine',
      text: [
        `Lead a conveyor into the Engine, from any side. ${isLinked ? 'Its first stage' : 'The first stage of all'}, ${first.name}, asks for ${describeItems(first.demand)}.`,
        'It takes only what its stage still needs. Anything else waits on the conveyor and blocks it. Nothing is lost, and there is no penalty for feeding slowly.',
      ],
    },
    {
      title: '4. Use what it opens',
      text: [
        `A completed stage opens what the next one needs. ${first.name} opens ${both(opened)}.`,
        `${stageOpening('research_lab')} opens the ${nameOf('research_lab')}, which finds out technologies that make the factory better. None is needed to go on.`,
      ],
    },
    {
      title: '5. Build larger',
      text: [
        'Each stage asks for more, and for things that take more steps to make. Add machines, bring power, and build at the edge of the dark to uncover new ground and what lies in it.',
        ...(isLinked && pad.by === 'stage'
          ? [
              `When stage ${pad.stage + 1}, ${ENGINE_STAGES[pad.stage]?.name}, is complete, the way to a second planet is open: ${PLANETS.frozen.name}. Both planets then work at the same time.`,
            ]
          : []),
        isLinked
          ? endText(stages.length)
          : 'Go on to the next field before the last one is exhausted.',
      ],
    },
    ...(isLinked ? [] : [corruptionSection(), planetsSection()]),
    movingSection(isBall),
    {
      title: 'Tools in hand',
      text: [
        'Choose a tool in the bar at the bottom or by its key. The same key, Esc or a right click puts it away.',
        'R turns a building before it is placed. Q takes the kind of building under the pointer.',
        'Click a building without a tool to see what it does, and why it stands still.',
      ],
    },
  ];
}

export interface ManualStage {
  readonly name: string;
  readonly demand: string;
  readonly buildings: readonly BuildableType[];
  readonly recipes: readonly string[];
}

export const stageRows = (rules: RuleSet): ManualStage[] =>
  stagesIn(rules).map(({ name, demand, opens }) => ({
    name,
    demand: describeItems(demand),
    buildings: opens.buildings.filter((type) => isOffered(rules, BUILDINGS[type].rules)),
    recipes: opens.recipes
      .filter((id) => isOffered(rules, RECIPES[id]?.rules))
      .map((id) => RECIPES[id]?.name ?? id),
  }));
