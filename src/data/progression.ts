import type { BuildableType, MachineType } from '../shared/building';
import type { ItemId } from '../shared/items';
import type { RuleSet } from '../shared/journey';
import { TECHNOLOGY_IDS, type TechnologyId } from '../shared/technology';
import { BARGE } from './barges';
import { BUILDINGS, HEATER, WARD } from './buildings';
import { CORRUPTION } from './corruption';
import { ENGINE_STAGES } from './engine';
import { FIELD, GATE, PLACES } from './journey';
import type { Opens } from './opens';
import { RECIPES, recipesOf, type Recipe } from './recipes';
import { TECHNOLOGIES, type Technology } from './technologies';

/** All that decides what the player may use. Everything else here follows from it. */
export interface Progress {
  /** How many Engine stages are complete. */
  readonly stage: number;
  readonly technologies: readonly TechnologyId[];
  /** Which planet of the journey this is. `null` under linked rules. */
  readonly place: number | null;
}

export const rulesOf = ({ place }: Pick<Progress, 'place'>): RuleSet =>
  place === null ? 'linked' : 'journey';

/** Whether something is part of a game, if it is only for some rules. */
export const isOffered = (rules: RuleSet, only: RuleSet | undefined): boolean =>
  only === undefined || only === rules;

/** What a new game begins with. */
const START: Opens = { buildings: ['conveyor', 'extractor', 'furnace'], recipes: [] };

export type OpenedBy =
  | { by: 'start' }
  /** `stage` is the index of the stage to complete. */
  | { by: 'stage'; stage: number }
  | { by: 'technology'; technology: TechnologyId };

function find(opens: (what: Opens) => boolean): OpenedBy | null {
  if (opens(START)) return { by: 'start' };
  const stage = ENGINE_STAGES.findIndex((entry) => opens(entry.opens));
  if (stage >= 0) return { by: 'stage', stage };
  const technology = TECHNOLOGY_IDS.find((id) => {
    const what = TECHNOLOGIES[id].opens;
    return what !== undefined && opens(what);
  });
  return technology ? { by: 'technology', technology } : null;
}

export function buildingOpenedBy(type: BuildableType): OpenedBy {
  const found = find(({ buildings }) => buildings.includes(type));
  if (!found) throw new Error(`Nothing opens the building ${type}`);
  return found;
}

export const recipeOpenedBy = (recipeId: string): OpenedBy =>
  find(({ recipes }) => recipes.includes(recipeId)) ?? { by: 'start' };

function isOpen(opened: OpenedBy, { stage, technologies }: Progress): boolean {
  if (opened.by === 'stage') return stage > opened.stage;
  return opened.by === 'start' || technologies.includes(opened.technology);
}

/** Whether a building is part of the game on this planet, open or not. */
export function isBuildingOffered(
  type: BuildableType,
  { place }: Pick<Progress, 'place'>,
): boolean {
  const { rules, leadsOn } = BUILDINGS[type];
  if (leadsOn && place !== null && !PLACES[place + 1]) return false;
  return isOffered(rulesOf({ place }), rules);
}

export const isBuildingOpen = (type: BuildableType, progress: Progress): boolean =>
  isBuildingOffered(type, progress) && isOpen(buildingOpenedBy(type), progress);

export const isRecipeOpen = (recipeId: string, progress: Progress): boolean =>
  isOffered(rulesOf(progress), RECIPES[recipeId]?.rules) &&
  isOpen(recipeOpenedBy(recipeId), progress);

/** The recipes of a machine that are part of the game, open or not. */
export const offeredRecipes = (
  machine: MachineType,
  progress: Pick<Progress, 'place'>,
): [string, Recipe][] =>
  recipesOf(machine).filter(([, { rules }]) => isOffered(rulesOf(progress), rules));

/** The technologies that are part of a game, known or not. */
export const offeredTechnologies = (rules: RuleSet): TechnologyId[] =>
  TECHNOLOGY_IDS.filter((id) => isOffered(rules, TECHNOLOGIES[id].rules));

/** Whether research on a technology can begin. */
export function isChoosable(id: TechnologyId, progress: Progress): boolean {
  const { rules, after } = TECHNOLOGIES[id];
  const { technologies } = progress;
  return (
    isOffered(rulesOf(progress), rules) &&
    !technologies.includes(id) &&
    (after === undefined || technologies.includes(after))
  );
}

/** 100 is the normal speed. */
export function speedPercent(type: MachineType, { technologies }: Progress): number {
  return technologies.reduce((sum, id) => {
    const { faster } = TECHNOLOGIES[id];
    return faster?.machines.includes(type) ? sum + faster.percent : sum;
  }, 100);
}

/** 100 is the normal energy of a fuel. */
export function fuelPercent(item: ItemId, { technologies }: Progress): number {
  return technologies.reduce((sum, id) => {
    const { moreEnergy } = TECHNOLOGIES[id];
    return moreEnergy?.fuels.includes(item) ? sum + moreEnergy.percent : sum;
  }, 100);
}

/** How long a piece lasts a Demon Engine. 100 is normal. */
export function feedPercent({ technologies }: Progress): number {
  return technologies.reduce((sum, id) => sum + (TECHNOLOGIES[id].longerFed ?? 0), 100);
}

/** How many items a barge carries each way. */
export function bargeLoad({ technologies }: Progress): number {
  const more = technologies.reduce((sum, id) => sum + (TECHNOLOGIES[id].largerLoad ?? 0), 100);
  return Math.floor((BARGE.load * more) / 100);
}

/** For how many ticks a Heater burns a piece of coal. */
export function heatTicks({ technologies }: Progress): number {
  const more = technologies.reduce((sum, id) => sum + (TECHNOLOGIES[id].longerHeat ?? 0), 100);
  return Math.floor((HEATER.ticks * more) / 100);
}

/** How many tiles corruption spreads from the middle of a Demon Engine. */
export const demonReach = (known: Known): number => wider(CORRUPTION.reach, known);

/** The same for a Blight Beacon. */
export const beaconReach = (known: Known): number => wider(WARD.reach, known);

const wider = (tiles: number, known: Known): number =>
  Math.floor((tiles * (100 + sum(known, ({ widerCorruption }) => widerCorruption))) / 100);

type Known = Pick<Progress, 'technologies'>;

const sum = ({ technologies }: Known, of: (technology: Technology) => number | undefined): number =>
  technologies.reduce((total, id) => total + (of(TECHNOLOGIES[id]) ?? 0), 0);

/** What ore fields hold. 100 is normal. */
export const orePercent = (known: Known): number => 100 + sum(known, ({ moreOre }) => moreOre);

/** The speed at which an empty field still gives something. 100 is that of a full one. */
export const emptyPercent = (known: Known): number =>
  (FIELD.emptyPercent * (100 + sum(known, ({ moreFromEmpty }) => moreFromEmpty))) / 100;

/** How many items of any kind the Gate takes along. */
export const gateCargo = (known: Known): number =>
  Math.floor((GATE.cargo * (100 + sum(known, ({ moreCargo }) => moreCargo))) / 100);

/** The speed of ordinary machines on corrupted ground. 100 is normal. */
export function corruptedPercent(known: Known): number {
  const more = sum(known, ({ moreFromCorruption }) => moreFromCorruption);
  return 100 + Math.floor(((CORRUPTION.machinePercent - 100) * (100 + more)) / 100);
}
