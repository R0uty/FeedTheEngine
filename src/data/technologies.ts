import { z } from 'zod';
import { MACHINE_TYPES } from '../shared/building';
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
  /** How much more energy fuel gives. */
  moreFuelEnergy: percent.optional(),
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
      moreFuelEnergy: 50,
    },
  });
