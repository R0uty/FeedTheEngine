import { z } from 'zod';
import { MACHINE_TYPES } from '../shared/building';
import { ITEM_IDS } from '../shared/items';
import { RULE_SETS } from '../shared/journey';
import { BRANCHES, TECHNOLOGY_IDS, type TechnologyId } from '../shared/technology';
import { opensSchema } from './opens';

const percent = z.number().int().positive();

const technologySchema = z.strictObject({
  name: z.string().min(1),
  description: z.string().min(1),
  branch: z.enum(BRANCHES),
  /** What has to be known before. */
  after: z.enum(TECHNOLOGY_IDS).optional(),
  /** So many sets, each of one of every record that is named. */
  cost: z.strictObject({
    sets: z.number().int().positive(),
    records: z.array(z.enum(ITEM_IDS)).min(1),
  }),
  opens: opensSchema.optional(),
  /** How much more these machines do in the same time. */
  faster: z.strictObject({ machines: z.array(z.enum(MACHINE_TYPES)).min(1), percent }).optional(),
  /** How much more energy these fuels give. */
  moreEnergy: z.strictObject({ fuels: z.array(z.enum(ITEM_IDS)).min(1), percent }).optional(),
  /** How much longer Demon Engines work for what they eat. */
  longerFed: percent.optional(),
  /** How much further the corruption of Demon Engines and Blight Beacons reaches. */
  widerCorruption: percent.optional(),
  /** How much more a barge carries. */
  largerLoad: percent.optional(),
  /** How much longer a Heater burns for each coal. */
  longerHeat: percent.optional(),
  /** How much more ore fields hold. */
  moreOre: percent.optional(),
  /** How much faster drills are on an empty field. */
  moreFromEmpty: percent.optional(),
  /** How much more cargo the Gate takes. */
  moreCargo: percent.optional(),
  /** How much more ordinary machines gain from corrupted ground. */
  moreFromCorruption: percent.optional(),
  /** The only rules under which it is offered. */
  rules: z.enum(RULE_SETS).optional(),
});

export type Technology = z.infer<typeof technologySchema>;

const [FIELD, DEEP, BOUND] = ['field_record', 'deep_record', 'bound_record'] as const;

/** Canonical values: docs/GAME_DESIGN.md. Saves refer to them: work on a technology is less than its sets. */
export const TECHNOLOGIES: Readonly<Record<TechnologyId, Technology>> = z
  .record(z.enum(TECHNOLOGY_IDS), technologySchema)
  .parse({
    storage: {
      name: 'Storage',
      description: 'A building that buffers 200 items.',
      branch: 'logistics',
      cost: { sets: 30, records: [FIELD] },
      opens: { buildings: ['storage'] },
    },
    cast_cogs: {
      name: 'Cast Cogs',
      description: 'A recipe for the Assembler: 1 steel becomes 3 cogs.',
      branch: 'foundry',
      after: 'hotter_fires',
      cost: { sets: 60, records: [FIELD] },
      opens: { recipes: ['cast_cogs'] },
    },
    sharper_drills: {
      name: 'Sharper Drills',
      description: 'Extractors and Deep Extractors work 50% faster.',
      branch: 'mining',
      cost: { sets: 60, records: [FIELD] },
      faster: { machines: ['extractor', 'deep_extractor'], percent: 50 },
    },
    hotter_fires: {
      name: 'Hotter Fires',
      description: 'Furnaces work 50% faster.',
      branch: 'foundry',
      cost: { sets: 60, records: [FIELD] },
      faster: { machines: ['furnace'], percent: 50 },
    },
    tighter_gears: {
      name: 'Tighter Gears',
      description: 'Assemblers and Arc Furnaces work 50% faster, for the same power.',
      branch: 'foundry',
      after: 'cast_cogs',
      cost: { sets: 80, records: [FIELD, DEEP] },
      faster: { machines: ['assembler', 'arc_furnace'], percent: 50 },
    },
    slow_burning: {
      name: 'Slow Burning',
      description: 'Coal gives Generators 50% more energy.',
      branch: 'power',
      cost: { sets: 60, records: [FIELD] },
      moreEnergy: { fuels: ['coal'], percent: 50 },
    },
    swifter_rites: {
      name: 'Swifter Rites',
      description: 'Soul Forges work 50% faster, for the same power.',
      branch: 'souls',
      cost: { sets: 60, records: [DEEP, BOUND] },
      faster: { machines: ['soul_forge'], percent: 50 },
    },
    long_vigil: {
      name: 'Long Vigil',
      description: 'Refined Essence gives Infernal Generators 50% more energy.',
      branch: 'power',
      after: 'slow_burning',
      cost: { sets: 80, records: [DEEP, BOUND] },
      moreEnergy: { fuels: ['refined_essence'], percent: 50 },
    },
    containment_order: {
      name: 'Broken Seals',
      description:
        'Corruption spreads 20 tiles instead of 16 around Demon Engines, and 15 instead of 12 around Blight Beacons.',
      branch: 'containment',
      after: 'seasoned_iron',
      cost: { sets: 80, records: [DEEP, BOUND] },
      widerCorruption: 25,
    },
    rationing: {
      name: 'Rationing',
      description: 'Demon Engines work 50% longer for each Refined Essence.',
      branch: 'souls',
      after: 'swifter_rites',
      cost: { sets: 80, records: [DEEP, BOUND] },
      longerFed: 50,
    },
    deeper_holds: {
      name: 'Deeper Holds',
      description: 'Barges carry 300 items each way instead of 200.',
      branch: 'logistics',
      after: 'storage',
      cost: { sets: 80, records: [DEEP, BOUND] },
      largerLoad: 50,
      rules: 'linked',
    },
    banked_embers: {
      name: 'Banked Embers',
      description: 'Heaters burn 50% longer for each coal.',
      branch: 'power',
      after: 'slow_burning',
      cost: { sets: 60, records: [DEEP, BOUND] },
      longerHeat: 50,
      rules: 'linked',
    },
    deeper_seams: {
      name: 'Deeper Seams',
      description: 'Ore fields hold 25% more, also those that are in use or exhausted.',
      branch: 'mining',
      after: 'sharper_drills',
      cost: { sets: 80, records: [FIELD, DEEP] },
      moreOre: 25,
      rules: 'journey',
    },
    last_scrapings: {
      name: 'Last Scrapings',
      description: 'Exhausted fields give a fifth of the speed instead of a tenth.',
      branch: 'mining',
      after: 'deeper_seams',
      cost: { sets: 80, records: [FIELD, DEEP] },
      moreFromEmpty: 100,
      rules: 'journey',
    },
    wider_gate: {
      name: 'Wider Gate',
      description: 'The Demon Gate takes 1,500 items of cargo instead of 1,000.',
      branch: 'logistics',
      after: 'storage',
      cost: { sets: 80, records: [FIELD, DEEP] },
      moreCargo: 50,
      rules: 'journey',
    },
    seasoned_iron: {
      name: 'Seasoned Iron',
      description:
        'Ordinary machines and Research Labs on corrupted ground work 75% faster instead of 50%.',
      branch: 'containment',
      cost: { sets: 80, records: [FIELD, DEEP] },
      moreFromCorruption: 50,
    },
  });
