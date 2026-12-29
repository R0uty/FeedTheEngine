import { BARGE } from '../data/barges';
import {
  BUILDINGS,
  HEATER,
  POLE_RANGE,
  POLE_REACH,
  STARTING_STOCK,
  STORAGE_CAPACITY,
  WARD,
} from '../data/buildings';
import { CORRUPTION, GROWTH_PER_TICK, PARTS_PER_TILE } from '../data/corruption';
import { ENGINE_STAGES, firstOre } from '../data/engine';
import { GATE } from '../data/journey';
import { LANDING_STOCK, PLANETS } from '../data/planets';
import { mayNeed, powerNeed } from '../data/power';
import { buildingOpenedBy, isBuildingOffered, recipeOpenedBy } from '../data/progression';
import { RECIPES, recipesOf, recipeUsing, type Recipe } from '../data/recipes';
import { ITEMS } from '../data/resources';
import { sightOf } from '../data/sight';
import { TECHNOLOGIES, type Technology } from '../data/technologies';
import {
  BUILD_KEYS,
  BUILDABLE_TYPES,
  isDemonType,
  isMachineType,
  type BuildableType,
  type PowerKind,
} from '../shared/building';
import { itemEntries, type ItemId } from '../shared/items';
import { TECHNOLOGY_IDS } from '../shared/technology';
import { opensWhen } from './guideText';
import { describeCost, describeItems } from './ItemList';

// The words of the manual. Whatever `src/data` knows is read from there and never typed here.

const TICKS_PER_SECOND = 20;
const TICKS_PER_MINUTE = 60 * TICKS_PER_SECOND;

export type ManualPage = 'loop' | 'stages' | BuildableType | 'demolish';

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

const DEMON_TEXT = [
  `Lead Refined Essence to any of its inputs. It eats only for work it does. It cannot be switched off, only starved or demolished.`,
  `While it works, corruption spreads around it, one tile in ${PARTS_PER_TILE / GROWTH_PER_TICK / TICKS_PER_SECOND} seconds, up to ${CORRUPTION.reach} tiles from its middle. Ordinary machines on corrupted ground work at ${CORRUPTION.machinePercent}% speed. A Demon Engine works ${CORRUPTION.demonPercent - 100}% faster once all of its own ground is corrupted.`,
  `Build it far away and lead long conveyors to it, or hold the ground around it with Wards.`,
] as const;

const poleText = (generator: BuildableType, other: BuildableType) => [
  `Place one near the ${nameOf(generator)}, and more in a row to what needs power, at most ${POLE_RANGE} tiles apart. They link themselves.`,
  `It serves every building that touches the ${square(2 * POLE_REACH + 1)} around it.`,
  `It never links to ${nameOf(other)}s, but both may serve the same building.`,
];

/** How to use each building. A building without an entry does not compile. */
export const HOW_TO_USE: Readonly<Record<BuildableType, readonly string[]>> = {
  conveyor: [
    'Drag to draw a line with at most one corner. R flips the bend. A line is built completely or not at all.',
    'Lead it from the output of one building to an input of the next. The Engine and the Core take items on every side.',
    'Start on a conveyor to turn it, and end on one to join it.',
    'An item that the building ahead does not take blocks the line. Give each item its own conveyor.',
  ],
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
  extractor: [
    'Place it fully on one deposit. The deposit decides what it extracts. Deposits never run out.',
    'Draw a conveyor away from its output, or it stops when it is full.',
  ],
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
  deep_extractor: [
    `Place it fully on one deposit of what an ${nameOf('extractor')} cannot reach. These lie far from the Engine.`,
    'It needs power, so lead a line of poles there, and a conveyor back.',
    `${ITEMS.still_iron.name} lies on ${PLANETS.frozen.name} only.`,
  ],
  soul_forge: [
    'Click it and choose what it should make. The recipe decides which kind of power it needs.',
    'Lead each item to one of its inputs. Any input takes any item of the recipe.',
  ],
  maw: ['Place it fully on one deposit of any kind.', ...DEMON_TEXT],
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
  ward: [
    `It keeps corruption away from ${square(covered('ward', WARD.reach))}, with itself in the middle, while it has any infernal power.`,
    'Place it so that the machines to protect lie inside. The preview shows how far it reaches.',
  ],
  heater: [
    `It warms ${square(covered('heater', HEATER.reach))}, with itself in the middle, as long as it has ${COAL}.`,
    'The cold stops ordinary machines completely. One works only if it lies in the warmth of one Heater as a whole.',
    `There is no ${COAL} on ${PLANETS.frozen.name}. Bring it by barge.`,
    'Conveyors, generators, poles, Barge Pads and Demon Engines do not feel the cold.',
  ],
  gate: [
    'Place it where all of its ground is corrupted. Placing it costs nothing, and there can be one on each planet.',
    `Lead ${describeItems(GATE.cost)} to it by conveyor, on any side. Until it has them all, it takes nothing else.`,
    `Then it takes up to ${GATE.cargo.toLocaleString('en')} items of any kind as cargo. When it is full, the conveyors wait.`,
    'Demolish it, and the Core gets back all that was brought to it.',
  ],
};

export const DEMOLISH = {
  name: 'Demolish',
  key: 'X',
  description: 'Takes buildings away.',
  howToUse: [
    'Click a building, or drag over several.',
    'The Core gets back all that the building cost, and all that was in it. A mistake costs nothing.',
    `The Engine and the Core cannot be demolished, nor the Barge Pad that the landing leaves on ${PLANETS.frozen.name}.`,
    'Ground that was uncovered stays so, and corruption stays where it is for a while.',
  ],
} as const;

const powerWord = (kind: PowerKind): string => (kind === 'infernal' ? ' infernal' : '');
/** Whole numbers stay whole. */
const perMinute = (count: number, ticks: number): number =>
  Math.round((count * TICKS_PER_MINUTE * 10) / ticks) / 10;

function powerFact(type: BuildableType): string {
  const { generator, pole, ward, feeds } = BUILDINGS[type];
  if (generator) return `Makes up to ${generator.powerKW} kW${powerWord(generator.kind)}`;
  if (pole) return `Carries${powerWord(pole.kind)} power, uses none`;
  if (ward) return `${ward.powerKW} kW${powerWord(ward.kind)}, always`;
  if (feeds) return 'None, but it eats';
  if (!isMachineType(type) || !(mayNeed(type, 'normal') || mayNeed(type, 'infernal')))
    return 'None';
  const needs = new Set(
    recipesOf(type).map(([recipeId]) => {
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
export function factsOf(type: BuildableType): Fact[] {
  const { size, onlyOn, rules } = BUILDINGS[type];
  const facts: (Fact | null)[] = [
    { label: 'Key', text: BUILD_KEYS[BUILDABLE_TYPES.indexOf(type)] ?? '' },
    { label: 'Cost', text: describeCost(type) },
    { label: 'Size', text: size === 1 ? '1 tile' : square(size) },
    { label: 'Power', text: powerFact(type) },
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
    rules === 'journey' ? { label: 'Game', text: 'Only in a journey' } : null,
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

export function recipesFor(type: BuildableType): ManualRecipe[] {
  if (!isMachineType(type)) return [];
  return recipesOf(type).map(([id, { inputs, output, ticks, power }]) => {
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
export function improvementsOf(type: BuildableType): Technology[] {
  const { generator, heater } = BUILDINGS[type];
  return TECHNOLOGY_IDS.map((id) => TECHNOLOGIES[id]).filter(
    ({ faster, moreEnergy, longerFed, lessCorruption, largerLoad, longerHeat }) =>
      (isMachineType(type) && faster?.machines.includes(type)) ||
      generator?.fuels.some((item) => moreEnergy?.fuels.includes(item)) ||
      (isDemonType(type) && (longerFed ?? lessCorruption) !== undefined) ||
      (type === 'barge_pad' && largerLoad !== undefined) ||
      (heater !== undefined && longerHeat !== undefined),
  );
}

/** The whole game in a few paragraphs. */
export function loopSections(): Section[] {
  const [first] = ENGINE_STAGES;
  if (!first) throw new Error('The Engine has no stages');
  const ore = firstOre();
  const smelting = RECIPES[recipeUsing('furnace', ore) ?? ''];
  if (!smelting) throw new Error('No furnace takes the first ore');
  const opened = first.opens.buildings.map(nameOf);
  const pad = buildingOpenedBy('barge_pad');
  const insight = ENGINE_STAGES.reduce((sum, stage) => sum + stage.insight, 0);
  return [
    {
      title: '1. Take ore from the ground',
      text: [
        `Place an ${nameOf('extractor')} on a deposit. Deposits never run out.`,
        `All you build is paid from the Core. It begins with ${describeItems(STARTING_STOCK)}, so lead a conveyor with each of them there early.`,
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
        `Lead a conveyor into the Engine, from any side. Its first stage, ${first.name}, asks for ${describeItems(first.demand)}.`,
        'It takes only what its stage still needs. Anything else waits on the conveyor and blocks it. Nothing is lost, and there is no penalty for feeding slowly.',
      ],
    },
    {
      title: '4. Use what it opens',
      text: [
        `A completed stage opens what the next one needs. ${first.name} opens ${both(opened)}.`,
        `It also gives Insight, which buys technologies. Open Insight at the top of the game to choose. None is needed to go on, and all stages together give ${insight}, enough for every one.`,
      ],
    },
    {
      title: '5. Build larger',
      text: [
        'Each stage asks for more, and for things that take more steps to make. Add machines, bring power, and build at the edge of the dark to uncover new ground and what lies in it.',
        ...(pad.by === 'stage'
          ? [
              `When stage ${pad.stage + 1}, ${ENGINE_STAGES[pad.stage]?.name}, is complete, the way to a second planet is open: ${PLANETS.frozen.name}. Both planets then work at the same time.`,
            ]
          : []),
        `After stage ${ENGINE_STAGES.length} the Engine asks for nothing new. It still accepts more. Nobody knows what for.`,
      ],
    },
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
  readonly insight: number;
}

/** The manual tells of linked planets only. */
export const stageRows = (): ManualStage[] =>
  ENGINE_STAGES.map(({ name, demand, opens, insight }) => ({
    name,
    demand: describeItems(demand),
    buildings: opens.buildings.filter((type) => isBuildingOffered(type, { place: null })),
    recipes: opens.recipes.map((id) => RECIPES[id]?.name ?? id),
    insight,
  }));
