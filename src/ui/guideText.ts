import { BUILDINGS } from '../data/buildings';
import { isBuildingOpen, type OpenedBy, type Progress } from '../data/progression';
import { ENGINE_STAGES } from '../data/engine';
import { RECIPES } from '../data/recipes';
import { ITEMS } from '../data/resources';
import { TECHNOLOGIES } from '../data/technologies';
import { isPoleType, type BuildingType } from '../shared/building';
import type { ItemId } from '../shared/items';
import type { GuideStep } from '../shared/guide';

const named = (type: BuildingType): string => {
  const { name, category } = BUILDINGS[type];
  if (category === 'landmark') return name.replace(/^The/, 'the');
  return `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`;
};

const inGround = (item: ItemId): string => {
  const { name, deposit } = ITEMS[item];
  return deposit ? `a ${deposit}` : name;
};

/** One sentence or two about the next step. */
export function guideText(step: GuideStep, progress: Progress): string {
  switch (step.kind) {
    case 'extract':
      return `Place ${named(step.building)} on ${inGround(step.item)}, about ${step.distance} tiles ${step.direction} of the Engine.`;
    case 'build':
      return step.item
        ? `Build ${named(step.building)} to make ${ITEMS[step.item].name}.`
        : `Build ${named(step.building)} for ${BUILDINGS[step.building].generator?.kind === 'infernal' ? 'infernal power' : 'power'}.`;
    case 'choose_recipe':
      return `Click the ${BUILDINGS[step.building].name} and choose the recipe ${RECIPES[step.recipeId]?.name}.`;
    case 'lead':
      return `Draw a conveyor that brings ${ITEMS[step.item].name} to ${named(step.to)}.`;
    case 'supply': {
      const { name } = BUILDINGS[step.building];
      const many = step.building === 'conveyor' || isPoleType(step.building);
      const how = isBuildingOpen('splitter', progress)
        ? ' A Splitter can take a share from any conveyor.'
        : '';
      return `The Core has ${step.have} of ${step.needed} ${ITEMS[step.item].name} for ${many ? `${name}s` : named(step.building)}. Draw a conveyor that brings it more.${how}`;
    }
    case 'collect': {
      const { name } = BUILDINGS[step.building];
      const what = isPoleType(step.building) ? `${name}s` : named(step.building);
      return `The Core has ${step.have} of ${step.needed} ${ITEMS[step.item].name} for ${what}. More is on its way.`;
    }
    case 'recycle':
      return `The Core cannot pay for ${named(step.building)}. Demolish something you do not need, for a full refund.`;
    case 'connect':
      return step.power === 'infernal'
        ? `Link ${named(step.building)} to an Infernal Generator with Infernal Poles, at most 7 tiles apart.`
        : `Link ${named(step.building)} to a Generator with Power Poles, at most 7 tiles apart.`;
    case 'more':
      return `${ITEMS[step.item].name} is what holds the Engine up. ${
        BUILDINGS[step.building].placement === 'deposit' ? 'Place' : 'Build'
      } another ${BUILDINGS[step.building].name} to get more of it.`;
    case 'divert':
      return `The Core has plenty of ${ITEMS[step.item].name}. Lead more of it to ${named(step.to)} instead.`;
    case 'more_power':
      return `${BUILDINGS[step.building].generator?.kind === 'infernal' ? 'Infernal power' : 'Power'} is short, so machines run slowly. Build another ${BUILDINGS[step.building].name}.`;
    case 'ward':
      return `Corruption slows down ${named(step.building)}. A Ward with infernal power keeps the ground clean, 5 tiles to every side.`;
    case 'blocked':
      return `${ITEMS[step.item].name} blocks a conveyor into the Engine, which wants no more of it now. Give each item its own conveyor.`;
    case 'wait':
      return `${ITEMS[step.item].name} is being made for the first time.`;
    case 'on_the_way':
      return `${ITEMS[step.item].name} is on its way to ${named(step.to)}.`;
    case 'research':
      return `You have ${step.insight} Insight to spend. Open Insight at the top.`;
    case 'feeding':
      return 'The Engine is being fed. More machines feed it faster.';
    case 'done':
      return 'The Engine has all it asked for. It still accepts more.';
  }
}

/** When something that is still locked will open. */
export function opensWhen(opened: OpenedBy): string {
  switch (opened.by) {
    case 'start':
      return 'Open from the start';
    case 'stage':
      return `Opens when the Engine completes stage ${opened.stage + 1}, ${ENGINE_STAGES[opened.stage]?.name}`;
    case 'technology':
      return `Opens with the technology ${TECHNOLOGIES[opened.technology].name}, for Insight`;
  }
}
