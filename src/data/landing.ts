import type { HowFar, PlanetKind } from '../shared/planet';
import { START_SIGHT } from './sight';

/**
 * Where the Engine can land on a belt, and what is told about a place. Canonical: docs/GAME_DESIGN.md. In tiles.
 * These values decide the ground of a belt too, so old saves keep the old values: docs/ARCHITECTURE.md, Persistence.
 */
export const LANDING = {
  /** For the middle of the Engine. */
  rows: { first: 27, last: 96 },
  /** The least distance to the middle of old corruption. */
  fromScar: 26,
  /** The least share of a first ore that lies on land which can be reached. */
  oreOnLand: 0.9,
  /** The least share of a crystal field or a mass grave that the landing must leave, or it does not count. */
  oreLeft: 0.5,
  /** The least number of crystal fields, and of mass graves, that can be reached. */
  fields: 2,
} as const;

/** How much of a belt has to be allowed. */
export const landingShare = (kind: PlanetKind): number => (kind === 'scarred' ? 0.1 : 0.15);

/** Up to this distance to the middle of a field. Beyond the last one, it is very far. */
export const HOW_FAR: readonly (readonly [HowFar, number])[] = [
  ['in_sight', START_SIGHT],
  ['near', 50],
  ['far', 80],
];

/** Takes the square of the distance, which is a whole number. */
export const howFar = (squared: number): HowFar =>
  HOW_FAR.find(([, most]) => squared <= most ** 2)?.[0] ?? 'very_far';

/** Old corruption counts as near up to this distance to its middle. */
export const CORRUPTION_NEAR = 48;

/**
 * The share of land among all tiles within `reach`. Below `someLava` a place is tight.
 * That fits only a little more than the 5% of all allowed places that the tests ask for.
 */
export const ROOM = { reach: 32, open: 0.95, someLava: 0.8 } as const;
