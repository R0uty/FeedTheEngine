import { z } from 'zod';
import { MACHINE_TYPES } from '../shared/building';
import { ITEM_IDS } from '../shared/items';
import { RULE_SETS } from '../shared/journey';
import { TECHNOLOGY_IDS, type TechnologyId } from '../shared/technology';
import { opensSchema } from './opens';

const percent = z.number().int().positive();

const technologySchema = z.strictObject({
  name: z.string().min(1),
  description: z.string().min(1),
  /** What it costs. */
  insight: z.number().int().positive(),
  opens: opensSchema.optional(),
  /** How much more these machines do in the same time. */
  faster: z.strictObject({ machines: z.array(z.enum(MACHINE_TYPES)).min(1), percent }).optional(),
  /** How much more energy these fuels give. */
  moreEnergy: z.strictObject({ fuels: z.array(z.enum(ITEM_IDS)).min(1), percent }).optional(),
  /** How much longer Demon Engines work for what they eat. */
  longerFed: percent.optional(),
  /** How much less far corruption reaches. */
  lessCorruption: percent.max(99).optional(),
  /** How much more a barge carries. */
  largerLoad: percent.optional(),
  /** How much longer a Heater burns for each coal. */
  longerHeat: percent.optional(),
  /** The only rules under which it is offered. */
  rules: z.enum(RULE_SETS).optional(),
});

export type Technology = z.infer<typeof technologySchema>;

/** Canonical values: docs/GAME_DESIGN.md. */
export const TECHNOLOGIES: Readonly<Record<TechnologyId, Technology>> = z
  .record(z.enum(TECHNOLOGY_IDS), technologySchema)
  .parse({
    storage: {
      name: 'Storage',
      description: 'A building that buffers 200 items.',
      insight: 1,
      opens: { buildings: ['storage'] },
    },
    cast_cogs: {
      name: 'Cast Cogs',
      description: 'A recipe for the Assembler: 1 steel becomes 3 cogs.',
      insight: 1,
      opens: { recipes: ['cast_cogs'] },
    },
    sharper_drills: {
      name: 'Sharper Drills',
      description: 'Extractors and Deep Extractors work 50% faster.',
      insight: 2,
      faster: { machines: ['extractor', 'deep_extractor'], percent: 50 },
    },
    hotter_fires: {
      name: 'Hotter Fires',
      description: 'Furnaces work 50% faster.',
      insight: 2,
      faster: { machines: ['furnace'], percent: 50 },
    },
    tighter_gears: {
      name: 'Tighter Gears',
      description: 'Assemblers and Arc Furnaces work 50% faster, for the same power.',
      insight: 2,
      faster: { machines: ['assembler', 'arc_furnace'], percent: 50 },
    },
    slow_burning: {
      name: 'Slow Burning',
      description: 'Coal gives Generators 50% more energy.',
      insight: 2,
      moreEnergy: { fuels: ['coal'], percent: 50 },
    },
    swifter_rites: {
      name: 'Swifter Rites',
      description: 'Soul Forges work 50% faster, for the same power.',
      insight: 2,
      faster: { machines: ['soul_forge'], percent: 50 },
    },
    long_vigil: {
      name: 'Long Vigil',
      description: 'Refined Essence gives Infernal Generators 50% more energy.',
      insight: 2,
      moreEnergy: { fuels: ['refined_essence'], percent: 50 },
    },
    containment_order: {
      name: 'Containment Order',
      description: 'Corruption around Demon Engines spreads 12 tiles instead of 16.',
      insight: 2,
      lessCorruption: 25,
    },
    rationing: {
      name: 'Rationing',
      description: 'Demon Engines work 50% longer for each Refined Essence.',
      insight: 2,
      longerFed: 50,
    },
    deeper_holds: {
      name: 'Deeper Holds',
      description: 'Barges carry 300 items each way instead of 200.',
      insight: 2,
      largerLoad: 50,
      rules: 'linked',
    },
    banked_embers: {
      name: 'Banked Embers',
      description: 'Heaters burn 50% longer for each coal.',
      insight: 2,
      longerHeat: 50,
      rules: 'linked',
    },
  });
