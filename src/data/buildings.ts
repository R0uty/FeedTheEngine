import { z } from 'zod';
import { BUILDING_TYPES, type BuildingType } from '../shared/building';

const row = z.number().int().nonnegative();

const buildingSchema = z.strictObject({
  name: z.string().min(1),
  description: z.string().min(1),
  /** Side length of the square footprint, in tiles. */
  size: z.number().int().positive(),
  placement: z.enum(['ground', 'deposit']),
  /** Rows of the west (input) and east (output) sides that have a port, at rotation 0. */
  ports: z.strictObject({ inputs: z.array(row), output: row.nullable() }),
});

export type BuildingDefinition = z.infer<typeof buildingSchema>;

/** Canonical values: docs/GAME_DESIGN.md and docs/SIMULATION.md. */
export const BUILDINGS: Readonly<Record<BuildingType, BuildingDefinition>> = z
  .record(z.enum(BUILDING_TYPES), buildingSchema)
  .parse({
    conveyor: {
      name: 'Conveyor',
      description: 'Carries items one way.',
      size: 1,
      placement: 'ground',
      ports: { inputs: [], output: null },
    },
    extractor: {
      name: 'Extractor',
      description: 'Drills the deposit below it. All four tiles must cover the same resource.',
      size: 2,
      placement: 'deposit',
      ports: { inputs: [], output: 0 },
    },
    furnace: {
      name: 'Furnace',
      description: 'Smelts ore into plates.',
      size: 2,
      placement: 'ground',
      ports: { inputs: [0], output: 0 },
    },
    engine: {
      name: 'The Engine',
      description: 'It takes items from conveyors on every side. Nobody knows what it is for.',
      size: 8,
      placement: 'ground',
      ports: { inputs: [], output: null },
    },
  });
