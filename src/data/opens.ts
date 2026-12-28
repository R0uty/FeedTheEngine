import { z } from 'zod';
import { BUILDABLE_TYPES } from '../shared/building';

/** What a stage or a technology makes available. */
export const opensSchema = z.strictObject({
  buildings: z.array(z.enum(BUILDABLE_TYPES)).default([]),
  /** Recipes that nothing opens are always available. */
  recipes: z.array(z.string()).default([]),
});

export type Opens = z.infer<typeof opensSchema>;
