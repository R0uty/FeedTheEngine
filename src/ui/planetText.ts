import { FIELD } from '../data/journey';
import { engineReach, KINDS } from '../data/kinds';
import { ITEMS } from '../data/resources';
import type { SaveInfo } from '../shared/savesModel';
import type { Ground, Look, OreKind, PlanetKind, TerrainKind } from '../shared/planet';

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
    text: `Four ${(ITEMS[item].deposit ?? ITEMS[item].name).toLowerCase()} fields instead of two`,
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

/** The old square maps have no number that a player could type in. */
const groundName = ({ seed, map }: Ground): string =>
  map === 'round' ? `Planet ${seed}` : 'The old square map';

/** On which planet a game was saved. Nothing if the save is damaged. */
export const whereOf = ({ at, ground }: Pick<SaveInfo, 'at' | 'ground'>): string | undefined =>
  at ? `${at.name}, system ${at.system}` : ground && groundName(ground);
