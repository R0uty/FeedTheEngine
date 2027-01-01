import { z } from 'zod';
import {
  BUILDING_TYPES,
  POWER_KINDS,
  type BuildingType,
  type DemonType,
  type GeneratorType,
  type PoleType,
} from '../shared/building';
import { ITEM_IDS, type ItemCounts } from '../shared/items';
import { RULE_SETS } from '../shared/journey';
import { PLANET_IDS } from '../shared/planet';

const row = z.number().int().nonnegative();
const itemCounts = z.partialRecord(z.enum(ITEM_IDS), z.number().int().positive());

const buildingSchema = z.strictObject({
  name: z.string().min(1),
  description: z.string().min(1),
  category: z.enum(['logistics', 'production', 'power', 'landmark']),
  /** Side length of the square footprint, in tiles. */
  size: z.number().int().positive(),
  /** What its whole footprint has to be. */
  placement: z.enum(['ground', 'deposit', 'corrupted']),
  /** Rows of the west (input) and east (output) sides that have a port, at rotation 0. */
  ports: z.strictObject({ inputs: z.array(row), output: row.nullable() }),
  /** Paid from the Core, and refunded in full. */
  cost: itemCounts,
  /** For machines, which craft by a recipe. */
  machine: z
    .strictObject({
      /** What decides the recipe. */
      recipeFrom: z.enum(['deposit', 'first_item', 'player']),
      /** Normal power drawn while crafting, unless the recipe says otherwise. */
      powerKW: z.number().int().nonnegative(),
    })
    .optional(),
  generator: z
    .strictObject({
      kind: z.enum(POWER_KINDS),
      powerKW: z.number().int().positive(),
      fuels: z.array(z.enum(ITEM_IDS)).min(1),
    })
    .optional(),
  pole: z.strictObject({ kind: z.enum(POWER_KINDS) }).optional(),
  /** Turns records into technologies. `ticks` is how long it takes over a set of them. */
  lab: z
    .strictObject({ powerKW: z.number().int().positive(), ticks: z.number().int().positive() })
    .optional(),
  /** For Demon Engines: what they eat while they craft, and for how many ticks one piece lasts. */
  feeds: z.strictObject({ item: z.enum(ITEM_IDS), ticks: z.number().int().positive() }).optional(),
  /** Warms the ground up to `reach` tiles beyond its own on every side. */
  heater: z
    .strictObject({
      fuel: z.enum(ITEM_IDS),
      /** How long one piece burns. */
      ticks: z.number().int().positive(),
      reach: z.number().int().positive(),
    })
    .optional(),
  /** The only planet where it can be built. */
  onlyOn: z.enum(PLANET_IDS).optional(),
  /** The only rules under which it is offered. */
  rules: z.enum(RULE_SETS).optional(),
  /** There can be only one on each planet. */
  single: z.boolean().optional(),
  /** The same on every side, so it does not face anywhere. */
  allSides: z.boolean().optional(),
  /** Of use only where another planet of the journey follows. */
  leadsOn: z.boolean().optional(),
  /** Spreads corruption. `reach` is how many tiles from its middle, before technologies. */
  ward: z
    .strictObject({
      kind: z.enum(POWER_KINDS),
      powerKW: z.number().int().positive(),
      reach: z.number().int().positive(),
    })
    .optional(),
});

export type BuildingDefinition = z.infer<typeof buildingSchema>;

const NO_PORTS = { inputs: [], output: null };

/** Canonical values: docs/GAME_DESIGN.md and docs/SIMULATION.md. */
export const BUILDINGS: Readonly<Record<BuildingType, BuildingDefinition>> = z
  .record(z.enum(BUILDING_TYPES), buildingSchema)
  .parse({
    conveyor: {
      name: 'Conveyor',
      description: 'Carries items one way.',
      category: 'logistics',
      size: 1,
      placement: 'ground',
      ports: NO_PORTS,
      cost: { iron_plate: 1 },
    },
    splitter: {
      name: 'Splitter',
      description: 'Shares what comes from behind between the front, left and right.',
      category: 'logistics',
      size: 1,
      placement: 'ground',
      ports: NO_PORTS,
      cost: { iron_plate: 5 },
    },
    junction: {
      name: 'Junction',
      description: 'Lets two conveyors cross without mixing.',
      category: 'logistics',
      size: 1,
      placement: 'ground',
      ports: NO_PORTS,
      cost: { iron_plate: 5 },
    },
    storage: {
      name: 'Storage',
      description: 'A buffer for 200 items. First in, first out.',
      category: 'logistics',
      size: 2,
      placement: 'ground',
      ports: { inputs: [0], output: 0 },
      cost: { iron_plate: 20 },
    },
    extractor: {
      name: 'Extractor',
      description: 'Drills the deposit below it. All four tiles must cover the same resource.',
      category: 'production',
      size: 2,
      placement: 'deposit',
      ports: { inputs: [], output: 0 },
      cost: { iron_plate: 10, stone: 5 },
      machine: { recipeFrom: 'deposit', powerKW: 0 },
    },
    furnace: {
      name: 'Furnace',
      description: 'Smelts ore into plates.',
      category: 'production',
      size: 2,
      placement: 'ground',
      ports: { inputs: [0], output: 0 },
      cost: { stone: 10 },
      machine: { recipeFrom: 'first_item', powerKW: 0 },
    },
    assembler: {
      name: 'Assembler',
      description: 'Builds parts from plates. Needs power and a recipe.',
      category: 'production',
      size: 3,
      placement: 'ground',
      ports: { inputs: [0, 2], output: 1 },
      cost: { iron_plate: 20, copper_plate: 10 },
      machine: { recipeFrom: 'player', powerKW: 150 },
    },
    arc_furnace: {
      name: 'Arc Furnace',
      description: 'Forges steel from iron plates and coal. Needs power.',
      category: 'production',
      size: 3,
      placement: 'ground',
      ports: { inputs: [0, 2], output: 1 },
      cost: { stone: 20, cog: 10, relay: 10 },
      machine: { recipeFrom: 'first_item', powerKW: 300 },
    },
    deep_extractor: {
      name: 'Deep Extractor',
      description: 'Drills for what lies deep, far from the Engine. All nine tiles must cover it.',
      category: 'production',
      size: 3,
      placement: 'deposit',
      ports: { inputs: [], output: 1 },
      cost: { steel: 20, cog: 20, relay: 10 },
      machine: { recipeFrom: 'deposit', powerKW: 300 },
    },
    soul_forge: {
      name: 'Soul Forge',
      description: 'Processes Soul Essence. The recipe decides which kind of power it needs.',
      category: 'production',
      size: 3,
      placement: 'ground',
      ports: { inputs: [0, 1, 2], output: 1 },
      cost: { steel: 30, resonator: 20 },
      machine: { recipeFrom: 'player', powerKW: 300 },
    },
    generator: {
      name: 'Generator',
      description: 'Burns coal for up to 900 kW, only as much as is used.',
      category: 'power',
      size: 2,
      placement: 'ground',
      ports: { inputs: [0], output: null },
      cost: { iron_plate: 20, copper_plate: 10 },
      generator: { kind: 'normal', powerKW: 900, fuels: ['coal'] },
    },
    power_pole: {
      name: 'Power Pole',
      description:
        'Links to poles up to 7 tiles away. Serves all that touches the 5 x 5 around it.',
      category: 'power',
      size: 1,
      placement: 'ground',
      ports: NO_PORTS,
      cost: { iron_plate: 1, copper_plate: 1 },
      pole: { kind: 'normal' },
    },
    infernal_generator: {
      name: 'Infernal Generator',
      description: 'Burns Refined Essence for up to 3600 kW of infernal power.',
      category: 'power',
      size: 3,
      placement: 'ground',
      ports: { inputs: [0, 2], output: null },
      cost: { steel: 40, resonator: 20 },
      generator: { kind: 'infernal', powerKW: 3600, fuels: ['refined_essence'] },
    },
    infernal_pole: {
      name: 'Infernal Pole',
      description:
        'Carries infernal power only. Links up to 7 tiles away and serves the 5 x 5 around it.',
      category: 'power',
      size: 1,
      placement: 'ground',
      ports: NO_PORTS,
      cost: { steel: 1 },
      pole: { kind: 'infernal' },
    },
    maw: {
      name: 'Maw',
      description:
        'A Demon Engine that empties any deposit. It eats Refined Essence and corrupts the ground.',
      category: 'production',
      size: 5,
      placement: 'deposit',
      ports: { inputs: [2], output: 2 },
      cost: { steel: 100, fettered_core: 20 },
      machine: { recipeFrom: 'deposit', powerKW: 0 },
      feeds: { item: 'refined_essence', ticks: 240 },
    },
    demon_forge: {
      name: 'Demon Forge',
      description:
        'A Demon Engine that makes steel from ore. It eats Refined Essence and corrupts the ground.',
      category: 'production',
      size: 6,
      placement: 'ground',
      ports: { inputs: [0, 3, 5], output: 2 },
      cost: { steel: 150, fettered_core: 30 },
      machine: { recipeFrom: 'first_item', powerKW: 0 },
      feeds: { item: 'refined_essence', ticks: 120 },
    },
    ward: {
      name: 'Blight Beacon',
      description:
        'Corrupts the ground up to 12 tiles from its middle. Draws 300 kW of infernal power.',
      category: 'power',
      size: 2,
      placement: 'ground',
      ports: NO_PORTS,
      cost: { steel: 20, fettered_core: 2 },
      ward: { kind: 'infernal', powerKW: 300, reach: 12 },
    },
    barge_pad: {
      name: 'Barge Pad',
      description:
        'A barge carries up to 200 items each way between two pads, in 2 minutes. At home it takes 10 Refined Essence for each trip.',
      category: 'logistics',
      size: 4,
      placement: 'ground',
      ports: { inputs: [0, 3], output: 1 },
      cost: { steel: 100, cog: 50, relay: 50 },
      rules: 'linked',
    },
    heater: {
      name: 'Heater',
      description: 'Burns 5 coal a minute and warms the ground 7 tiles to every side.',
      category: 'power',
      size: 2,
      placement: 'ground',
      ports: { inputs: [0], output: null },
      cost: { iron_plate: 20, copper_plate: 10 },
      heater: { fuel: 'coal', ticks: 240, reach: 7 },
      onlyOn: 'frozen',
      rules: 'linked',
    },
    research_lab: {
      name: 'Research Lab',
      description: 'Uses up records for the technology that you chose under Research. Needs power.',
      category: 'production',
      size: 3,
      placement: 'ground',
      ports: { inputs: [0, 1, 2], output: null },
      cost: { iron_plate: 20, cog: 10, relay: 10 },
      lab: { powerKW: 150, ticks: 100 },
    },
    // It costs what is in src/data/journey.ts, but that comes by conveyor.
    gate: {
      name: 'Demon Gate',
      description:
        'Built up by conveyor, then loaded with cargo. Stands only on corrupted ground. No planet has two.',
      category: 'logistics',
      size: 6,
      placement: 'corrupted',
      ports: NO_PORTS,
      cost: {},
      rules: 'journey',
      single: true,
      allSides: true,
      leadsOn: true,
    },
    engine: {
      name: 'The Engine',
      description: 'It takes items from conveyors on every side. Nobody knows what it is for.',
      category: 'landmark',
      size: 8,
      placement: 'ground',
      ports: NO_PORTS,
      cost: {},
    },
    core: {
      name: 'The Core',
      description: 'All construction is paid from here. Conveyors can bring it anything.',
      category: 'landmark',
      size: 4,
      placement: 'ground',
      ports: NO_PORTS,
      cost: {},
    },
    dead_engine: {
      name: 'The Dead Engine',
      description: 'It has not moved in a long time. Someone fed it once.',
      category: 'landmark',
      size: 8,
      placement: 'ground',
      ports: NO_PORTS,
      cost: {},
    },
  });

/** What the Core holds in a new game. */
export const STARTING_STOCK: Readonly<ItemCounts> = { iron_plate: 100, stone: 50 };
export const STORAGE_CAPACITY = 200;

export function generatorOf(type: GeneratorType): NonNullable<BuildingDefinition['generator']> {
  const { generator } = BUILDINGS[type];
  if (!generator) throw new Error(`${type} is not a generator`);
  return generator;
}

export function feedOf(type: DemonType): NonNullable<BuildingDefinition['feeds']> {
  const { feeds } = BUILDINGS[type];
  if (!feeds) throw new Error(`${type} eats nothing`);
  return feeds;
}

function heaterValues(): NonNullable<BuildingDefinition['heater']> {
  const { heater } = BUILDINGS.heater;
  if (!heater) throw new Error('A Heater without values');
  return heater;
}
export const HEATER = heaterValues();

function labValues(): NonNullable<BuildingDefinition['lab']> {
  const { lab } = BUILDINGS.research_lab;
  if (!lab) throw new Error('A Research Lab without values');
  return lab;
}
export const LAB = labValues();

function wardValues(): NonNullable<BuildingDefinition['ward']> {
  const { ward } = BUILDINGS.ward;
  if (!ward) throw new Error('A Blight Beacon without values');
  return ward;
}
export const WARD = wardValues();

export function poleKind(type: PoleType): NonNullable<BuildingDefinition['pole']>['kind'] {
  const { pole } = BUILDINGS[type];
  if (!pole) throw new Error(`${type} is not a pole`);
  return pole.kind;
}
/** Along each axis, in tiles. */
export const POLE_RANGE = 7;
/** A pole serves what touches the tiles up to this far away: 2 makes 5 x 5. */
export const POLE_REACH = 2;
