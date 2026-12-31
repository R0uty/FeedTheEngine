import { FIELD } from '../data/journey';
import { engineReach, KINDS } from '../data/kinds';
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

/** What makes a planet better or worse than an ordinary one, worked out from what the game uses. */
export function traitsOf(kind: PlanetKind): Trait[] {
  const { basicPerTile, doubled, scars, engineStep } = KINDS[kind];
  const traits: Trait[] = doubled.map((item) => ({
    isGood: true,
    text:
      item === 'soul_essence'
        ? 'Four mass graves instead of two'
        : 'Four crystal fields instead of two',
  }));
  if (engineStep !== KINDS.ordinary.engineStep)
    traits.push({
      isGood: engineStep < KINDS.ordinary.engineStep,
      text: `After six stages the Engine corrupts ${engineReach(6, kind)} tiles around it instead of ${engineReach(6)}`,
    });
  if (basicPerTile !== FIELD.perTile)
    traits.push({
      isGood: basicPerTile > FIELD.perTile,
      text: `Iron, copper, coal and stone: ${basicPerTile} for each tile instead of ${FIELD.perTile}`,
    });
  if (scars > 0)
    traits.push({ isGood: false, text: `${scars} patches of old corruption that never recede` });
  return traits.sort((a, b) => Number(b.isGood) - Number(a.isGood));
}

/** The same in a sentence. */
export const kindText = (kind: PlanetKind): string => {
  const traits = traitsOf(kind);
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
