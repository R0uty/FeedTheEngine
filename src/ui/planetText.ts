import { FIELD } from '../data/journey';
import { HOW_FAR as LIMITS } from '../data/landing';
import { beltFields, engineReach, KINDS, roundFields } from '../data/kinds';
import type { LandingProblem } from '../shared/hud';
import type { SaveInfo } from '../shared/savesModel';
import type {
  Ground,
  HowFar,
  Look,
  OreKind,
  PlanetKind,
  TerrainKind,
  Verdict,
} from '../shared/planet';

export const TERRAINS: Readonly<Record<Look, Readonly<Record<TerrainKind, string>>>> = {
  cinder: {
    plains: 'Open plains',
    seas: 'Seas of lava',
    highlands: 'Rocky highlands',
    pools: 'Many pools of lava',
  },
  green: {
    plains: 'Green plains',
    seas: 'Green land between wide lakes',
    highlands: 'Mossy highlands',
    pools: 'Green land with many small lakes',
  },
};

export const ORES: Readonly<Record<OreKind, string>> = {
  even: 'ordinary ore fields',
  large: 'few but large ore fields',
  scattered: 'many small ore fields',
};

export interface Trait {
  readonly isGood: boolean;
  readonly text: string;
}

const NUMBERS: Readonly<Record<number, string>> = { 2: 'two', 4: 'four', 6: 'six', 8: 'eight' };
const inWords = (count: number) => NUMBERS[count] ?? String(count);

/**
 * What makes a planet better or worse than an ordinary one, worked out from what the game uses. New
 * planets have a belt, and only older games are played on round maps.
 */
export function traitsOf(kind: PlanetKind, map: 'belt' | 'round' = 'belt'): Trait[] {
  const fieldsOn = map === 'belt' ? beltFields : roundFields;
  const { basicPerTile, doubled, scars, engineStep } = KINDS[kind];
  const traits: Trait[] = doubled.map((item) => {
    const count = inWords(fieldsOn(kind, item));
    const name = item === 'soul_essence' ? 'mass graves' : 'crystal fields';
    const usual = inWords(fieldsOn('ordinary', item));
    return {
      isGood: true,
      text: `${count[0]?.toUpperCase()}${count.slice(1)} ${name} instead of ${usual}`,
    };
  });
  if (engineStep !== KINDS.ordinary.engineStep)
    traits.push({
      isGood: engineStep > KINDS.ordinary.engineStep,
      text: `After six stages the Engine corrupts ${engineReach(6, kind)} tiles around it instead of ${engineReach(6)}`,
    });
  if (basicPerTile !== FIELD.perTile)
    traits.push({
      isGood: basicPerTile > FIELD.perTile,
      text: `Iron, copper, coal and stone: ${basicPerTile} for each tile instead of ${FIELD.perTile}`,
    });
  if (scars > 0)
    traits.push({
      isGood: true,
      text: `${inWords(scars).replace(/^./, (letter) => letter.toUpperCase())} patches of old corruption, where machines work faster`,
    });
  return traits.sort((a, b) => Number(b.isGood) - Number(a.isGood));
}

/** The same in a sentence. */
export const kindText = (kind: PlanetKind, map: 'belt' | 'round' = 'belt'): string => {
  const traits = traitsOf(kind, map);
  return traits.length > 0
    ? `${traits.map(({ text }) => text).join('. ')}.`
    : 'Nothing special, good or bad.';
};

const HOW_FAR: Readonly<Record<HowFar, string>> = {
  in_sight: 'in sight',
  near: 'near',
  far: 'far',
  very_far: 'very far',
};

/** What the words for a distance mean. */
export const distanceText = (): string =>
  `${LIMITS.map(([far, most]) => `${HOW_FAR[far]} up to ${most} tiles`).join(', ')}, and ${HOW_FAR.very_far} beyond that`;

const LIQUID: Readonly<Record<Look, string>> = { cinder: 'lava', green: 'water' };

/**
 * Why the Engine cannot land at a place, after a sentence that names it. It must not give hidden ore
 * away. So the last two never say more than that the place is no good, whichever part of the rule was
 * broken.
 */
export function problemText(problem: LandingProblem, look: Look): string {
  switch (problem) {
    case 'lava':
      return `There is ${LIQUID[look]} under it.`;
    case 'near_pole':
      return 'It is too near a pole.';
    case 'old_corruption':
      return 'It is too near old corruption.';
    case 'cut_off':
      return 'A factory could not last in this place.';
    case 'no_room':
      return 'There is too little firm ground around it.';
  }
}

/** What is told about a place that was marked. Never where anything lies. */
export const placeLines = (
  { crystal, graves, room, corruption }: Extract<Verdict, { ok: true }>,
  look: Look,
) =>
  [
    ['Nearest crystal', HOW_FAR[crystal]],
    ['Nearest mass grave', HOW_FAR[graves]],
    ['Room', { open: 'open', some_lava: `some ${LIQUID[look]}`, tight: 'tight' }[room]],
    ['Old corruption', corruption === 'near' ? 'near' : 'none near'],
  ] as const;

/** The old square maps have no number that a player could type in. */
const groundName = ({ seed, map }: Ground): string =>
  map === 'square' ? 'The old square map' : `Planet ${seed}`;

/** On which planet a game was saved. Nothing if the save is damaged. */
export const whereOf = ({ at, ground }: Pick<SaveInfo, 'at' | 'ground'>): string | undefined =>
  at ? `${at.name}, system ${at.system}` : ground && groundName(ground);
