import type { ItemId } from '../shared/items';
import type { PlanetKind } from '../shared/planet';
import { FIELD } from './journey';
import { BASIC_DEPOSITS, type DistantDeposit } from './resources';

/** What makes a planet of a journey worth choosing, and what it costs. Canonical: docs/GAME_DESIGN.md. */
export interface Kind {
  readonly name: string;
  /** How many items of iron, copper, coal and stone lie below each tile. */
  readonly basicPerTile: number;
  /** Of these there are four fields instead of two, and on a belt eight instead of four. */
  readonly doubled: readonly Extract<DistantDeposit, 'crystal' | 'soul_essence'>[];
  /** Patches of old corruption, which never recede. */
  readonly scars: number;
  /** How many tiles further the Engine corrupts with each stage after the first. */
  readonly engineStep: number;
}

// Saves are checked against these values when they are opened, see src/data/journey.ts.
export const KINDS: Readonly<Record<PlanetKind, Kind>> = {
  ordinary: { name: 'Ordinary', basicPerTile: 100, doubled: [], scars: 0, engineStep: 3 },
  rich: { name: 'Rich', basicPerTile: 150, doubled: [], scars: 6, engineStep: 2 },
  crystal: { name: 'Crystal', basicPerTile: 60, doubled: ['crystal'], scars: 0, engineStep: 3 },
  burial: { name: 'Burial', basicPerTile: 60, doubled: ['soul_essence'], scars: 0, engineStep: 3 },
  quiet: { name: 'Quiet', basicPerTile: 200, doubled: [], scars: 0, engineStep: 1 },
  scarred: {
    name: 'Scarred',
    basicPerTile: 80,
    doubled: ['crystal', 'soul_essence'],
    scars: 6,
    engineStep: 3,
  },
};

/** How many fields of a kind there are on a round planet. */
export const roundFields = (kind: PlanetKind, item: Kind['doubled'][number]): number =>
  KINDS[kind].doubled.includes(item) ? 4 : 2;

/** The same on a belt, which is longer than a round planet is wide. */
export const beltFields = (kind: PlanetKind, item: Kind['doubled'][number]): number =>
  KINDS[kind].doubled.includes(item) ? 8 : 4;

/** How many tiles a patch of old corruption reaches from its middle. */
export const SCAR = { least: 10, most: 14 } as const;

/** How many items lie below each tile of a field. */
export const perTile = (kind: PlanetKind, item: ItemId): number =>
  BASIC_DEPOSITS.some((basic) => basic === item) ? KINDS[kind].basicPerTile : FIELD.perTile;

/** How many tiles an Engine corrupts from its middle, by the stages completed on its planet. */
export const engineReach = (completedHere: number, kind: PlanetKind = 'ordinary'): number =>
  completedHere === 0 ? 0 : 10 + KINDS[kind].engineStep * (completedHere - 1);
