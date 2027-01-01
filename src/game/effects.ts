import { UPRIGHT_HEIGHT } from './render/reliefSheet';
import type { BuildingType, Tile } from '../shared/building';
import { BARGE } from '../data/barges';
import { TILE_SIZE } from '../shared/grid';
import { hashUnit } from '../world/noise';

// Smoke, sparks and light. Everything follows from the time in ticks, so a pause freezes it and
// nothing has to be remembered. Places are in pixels from the north-west corner of the building.

export interface Puff {
  frame: string;
  x: number;
  y: number;
  /** How high above the ground, where the building stands up. */
  lift: number;
  /** Compared with the size of the picture. */
  scale: number;
  alpha: number;
}

interface Smoke {
  from: readonly (readonly [x: number, y: number])[];
  /** Of the chimney, in world pixels. */
  lift?: number;
  size: number;
  /** How long a puff lasts, in ticks. */
  life: number;
  puffs: number;
}

export interface Glow {
  x: number;
  y: number;
  radius: number;
  strength: number;
  /** As with a puff. */
  lift?: number;
}

const T = TILE_SIZE;
/** The four towers of the Engine, between their horns. */
const STACKS = [
  [75, 56],
  [436, 56],
  [75, 395],
  [436, 395],
] as const;

// Measured on the painted buildings: see tools/art/paintedSprites.ts.
const SMOKE: Partial<Record<BuildingType, Smoke>> = {
  furnace: { from: [[103, -3]], lift: 100, size: 1.05, life: 90, puffs: 5 },
  arc_furnace: {
    from: [
      [62, 72],
      [130, 72],
    ],
    lift: 56,
    size: 0.75,
    life: 80,
    puffs: 4,
  },
  generator: { from: [[112, -5]], lift: 70, size: 0.8, life: 80, puffs: 4 },
  heater: { from: [[63, -26]], size: 0.6, life: 60, puffs: 3 },
  engine: { from: STACKS, lift: 108, size: 2.6, life: 190, puffs: 7 },
  demon_forge: {
    from: [
      [38, 6],
      [344, 6],
    ],
    lift: 96,
    size: 1.1,
    life: 90,
    puffs: 4,
  },
};

const GLOWS: Partial<Record<BuildingType, readonly Glow[]>> = {
  furnace: [{ x: 64, y: 105, radius: 105, strength: 0.46, lift: 22 }],
  extractor: [{ x: 64, y: 70, radius: 60, strength: 0.14 }],
  arc_furnace: [{ x: 96, y: 88, radius: 190, strength: 0.42, lift: 40 }],
  generator: [{ x: 64, y: 58, radius: 75, strength: 0.3, lift: 44 }],
  engine: [
    { x: T * 4, y: T * 4 - 10, radius: 620, strength: 0.5, lift: 50 },
    // The heart itself: nothing in the world is brighter.
    { x: T * 4, y: T * 4 - 10, radius: 230, strength: 0.6, lift: 50 },
  ],
  // The Core never goes out, so a new game does not begin in the dark.
  core: [{ x: T * 2, y: T * 2 - 20, radius: 400, strength: 0.34, lift: 64 }],
  soul_forge: [{ x: 96, y: 105, radius: 130, strength: 0.28, lift: 58 }],
  research_lab: [{ x: 96, y: 65, radius: 120, strength: 0.26, lift: 80 }],
  infernal_generator: [{ x: 96, y: 76, radius: 190, strength: 0.36, lift: 66 }],
  maw: [{ x: T * 2.5, y: T * 2.5 - 10, radius: 300, strength: 0.4 }],
  demon_forge: [{ x: T * 3, y: T * 3 + 23, radius: 360, strength: 0.4 }],
  heater: [{ x: T, y: T + 12, radius: 300, strength: 0.34 }],
  gate: [{ x: T * 3, y: T * 3, radius: 330, strength: 0.4 }],
  ward: [{ x: T, y: T - 22, radius: 80, strength: 0.3, lift: 70 }],
};

const SPARKS: Partial<
  Record<BuildingType, { x: number; y: number; lift?: number; reach: number; count: number }>
> = {
  arc_furnace: { x: 96, y: 88, reach: 60, count: 7, lift: 40 },
  engine: { x: T * 4, y: T * 4 - 10, reach: 190, count: 22, lift: 50 },
  demon_forge: { x: T * 3, y: T * 4, reach: 90, count: 10, lift: 34 },
};

const fraction = (value: number) => value - Math.floor(value);

/**
 * `heat`, from 0 to 1, says how well the building has been burning lately. `calm` leaves enough to
 * see that something burns.
 */
export function smokeOf(
  type: BuildingType,
  id: number,
  time: number,
  heat: number,
  calm: boolean,
): Puff[] {
  const smoke = SMOKE[type];
  if (!smoke || heat <= 0) return [];
  const { from, lift = 0, size, life, puffs } = smoke;
  return from.flatMap(([x, y], source) =>
    Array.from({ length: puffs }, (_, i) => {
      const clock = time / life + i / puffs + hashUnit(id, source, 3);
      const age = fraction(clock);
      const roll = hashUnit(id * 31 + source, i, Math.floor(clock));
      return {
        frame: `smoke-${Math.floor(roll * 3)}`,
        // The wind blows from the west.
        x: x + age * age * 46 * size + (roll - 0.5) * 14 * age,
        y: y - age * 74 * size,
        lift,
        scale: size * (0.28 + age * 0.95),
        alpha: heat * (calm ? 0.35 : 0.85) * Math.min(age * 7, 1) * (1 - age) ** 1.3,
      };
    }),
  );
}

export function sparksOf(
  type: BuildingType,
  id: number,
  time: number,
  heat: number,
  calm: boolean,
): Puff[] {
  const sparks = SPARKS[type];
  if (!sparks || calm || heat <= 0) return [];
  const { x, y, lift = 0, reach, count } = sparks;
  return Array.from({ length: Math.ceil(count * heat) }, (_, i) => {
    const life = 16 + hashUnit(id, i, 1) * 40;
    const clock = time / life + hashUnit(id, i, 2);
    const age = fraction(clock);
    const roll = (salt: number) => hashUnit(id * 7 + i, Math.floor(clock), salt);
    const angle = roll(4) * 2 * Math.PI;
    const distance = reach * (0.25 + roll(5) * 0.75) * age;
    return {
      frame: 'spark',
      x: x + Math.cos(angle) * distance,
      // They rise, and fall back.
      y: y + Math.sin(angle) * distance * 0.7 - reach * (age - age * age) * 1.6,
      lift,
      scale: 0.5 + roll(6) * 0.6,
      alpha: 1 - age,
    };
  });
}

export function glowsOf(
  type: BuildingType,
  id: number,
  time: number,
  heat: number,
  calm: boolean,
): Glow[] {
  if (heat <= 0) return [];
  const flicker = calm
    ? 0.86
    : 0.86 + 0.09 * Math.sin(time / 2.3 + id * 2.1) + 0.05 * Math.sin(time / 0.9 + id * 5.3);
  return (GLOWS[type] ?? []).map((glow) => ({ ...glow, strength: glow.strength * heat * flicker }));
}

/** Ticks in which a barge comes down, or is gone. */
const FLIGHT = 90;

/**
 * Where a barge is above a pad: `height` is 0 on the pad and 1 where it can no longer be seen. `null`
 * while it is somewhere else. `left` is in ticks, with fractions.
 */
export function bargeAbove(
  barge: Readonly<{ at: 'home' | 'going' | 'there' | 'returning'; left: number }>,
  isHome: boolean,
  left: number,
): { height: number } | null {
  const [here, away, back] = isHome
    ? (['home', 'going', 'returning'] as const)
    : (['there', 'returning', 'going'] as const);
  if (barge.at === here) return { height: 0 };
  const flown = barge.at === away ? BARGE.ticks - left : barge.at === back ? left : FLIGHT;
  if (flown >= FLIGHT) return null;
  // It lifts off slowly, and sets down slowly.
  return { height: (Math.max(flown, 0) / FLIGHT) ** 2 };
}

/** Where wires meet a pole: at the insulators, or the red stone, near its top. `lift` is while it stands. */
export const poleTop = ({ x, y }: Tile) => ({
  x: (x + 0.5) * T,
  y: (y + 0.5) * T - 46,
  // Its picture is 94 long, and the foot lies 32 below the middle of its tile.
  lift: (UPRIGHT_HEIGHT * (46 + 32)) / 94,
});
