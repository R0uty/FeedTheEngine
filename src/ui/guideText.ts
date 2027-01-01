import { BUILDINGS } from '../data/buildings';
import { CORRUPTION } from '../data/corruption';
import {
  corruptedPercent,
  emptyPercent,
  isBuildingOpen,
  type OpenedBy,
  type Progress,
} from '../data/progression';
import { BARGE } from '../data/barges';
import { ENGINE_STAGES } from '../data/engine';
import { PLACES } from '../data/journey';
import { PLANETS } from '../data/planets';
import { RECIPES } from '../data/recipes';
import { ITEMS } from '../data/resources';
import { TECHNOLOGIES } from '../data/technologies';
import { isDemonType, isPoleType, type BuildingType } from '../shared/building';
import type { Corrupted, FieldLevel } from '../shared/hud';
import type { ItemId } from '../shared/items';
import type { GuideStep, Purpose } from '../shared/guide';
import type { Look, PlanetId } from '../shared/planet';

const named = (type: BuildingType): string => {
  const { name, category, single } = BUILDINGS[type];
  if (category === 'landmark') return name.replace(/^The/, 'the');
  if (single) return `the ${name}`;
  return `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`;
};

/** What the ground does for a machine or Research Lab. Nothing where it is clean. */
export function corruptedText(
  type: BuildingType,
  corrupted: Corrupted,
  known: Pick<Progress, 'technologies'>,
): string {
  if (corrupted === 'none') return '';
  if (corrupted === 'part') return 'Partly corrupted: faster only once all of it is';
  const percent = isDemonType(type) ? CORRUPTION.demonPercent : corruptedPercent(known);
  return `Corrupted: ${percent - 100}% faster`;
}

/** What is left of a field. */
export const fieldText = ({ left, holds }: Pick<FieldLevel, 'left' | 'holds'>): string =>
  `${left.toLocaleString('en')} of ${holds.toLocaleString('en')}`;

const inGround = (item: ItemId): string => {
  const { name, deposit } = ITEMS[item];
  return deposit ? `a ${deposit}` : name;
};

const purpose = (what: Purpose): string => {
  if (what === 'landing' || what === 'departure') return `the ${what}`;
  return isPoleType(what) ? `${BUILDINGS[what].name}s` : named(what);
};

function exploreText(step: Extract<GuideStep, { kind: 'explore' }>, look: Look): string {
  const { item, building, from, direction, isFar, glimpsed, exhausted, cutOff } = step;
  const { name, deposit } = ITEMS[item];
  const what = deposit ?? name;
  const { category, name: start } = BUILDINGS[from.type];
  const origin =
    category === 'landmark'
      ? named(from.type)
      : `the ${start} that stands ${from.distance} tiles ${from.direction} of ${step.on ? 'the Core' : 'the Engine'}`;
  const none = glimpsed
    ? `The ${what} in sight ${exhausted ? 'is exhausted or ' : ''}has no room for another ${BUILDINGS[building].name}.`
    : cutOff
      ? `The ${what} in sight lies beyond ${look === 'green' ? 'water' : 'lava'}, where no conveyor can lead.`
      : `No ${what} has been found yet.`;
  return `${none} The way to ${glimpsed || cutOff ? 'more' : deposit ? 'one' : 'some'} leads ${isFar ? 'far ' : ''}${direction} from ${origin}. Build along it to uncover the ground.`;
}

/** After its last stage, the Engine competes with the Gate and the Core. */
const engineIsDone = (item: ItemId): string =>
  ENGINE_STAGES.some(({ demand }) => demand[item])
    ? ' The Engine needs no more of it, but takes all it gets.'
    : '';

/** What is true wherever the player looks. */
const ANYWHERE: readonly GuideStep['kind'][] = ['research', 'feeding', 'done'];

/** One sentence or two about the next step. Names its planet if that is not the one in view. */
export function guideText(
  step: GuideStep,
  progress: Progress,
  viewed: PlanetId = 'home',
  look: Look = 'cinder',
): string {
  const text = textOf(step, progress, look);
  const planet = step.on ?? 'home';
  if (planet === viewed || ANYWHERE.includes(step.kind)) return text;
  return `On ${PLANETS[planet].name}: ${text}`;
}

function textOf(step: GuideStep, progress: Progress, look: Look): string {
  switch (step.kind) {
    case 'extract':
      return `Place ${named(step.building)} on ${inGround(step.item)}, about ${step.distance} tiles ${step.direction} of ${step.on ? 'the Core' : 'the Engine'}.`;
    case 'explore':
      return exploreText(step, look);
    case 'build':
      if (step.building === 'barge_pad')
        return 'Build a Barge Pad. What the Engine wants next lies on another planet.';
      return step.item
        ? `Build ${named(step.building)} to make ${ITEMS[step.item].name}.`
        : `Build ${named(step.building)} for ${BUILDINGS[step.building].generator?.kind === 'infernal' ? 'infernal power' : 'power'}.`;
    case 'choose_recipe':
      return `Click the ${BUILDINGS[step.building].name} and choose the recipe ${RECIPES[step.recipeId]?.name}.`;
    case 'lead':
      if (step.to === 'barge_pad' && step.item === BARGE.fuel && !step.on)
        return `Barges burn ${ITEMS[step.item].name}. Lead some to the Barge Pad, to the port with the flame.`;
      return `Draw a conveyor that brings ${ITEMS[step.item].name} to ${named(step.to)}.${step.to === 'gate' ? engineIsDone(step.item) : ''}`;
    case 'supply': {
      if (step.on || step.building === 'landing' || step.building === 'departure')
        return `The Core has ${step.have} of ${step.needed} ${ITEMS[step.item].name} for ${purpose(step.building)}. ${step.on ? 'Lead some to a Barge Pad at home, and from the pad here to the Core' : 'Draw a conveyor that brings it more'}.${step.building === 'departure' ? engineIsDone(step.item) : ''}`;
      const { name } = BUILDINGS[step.building];
      const many = step.building === 'conveyor' || isPoleType(step.building);
      const how = isBuildingOpen('splitter', progress)
        ? ' A Splitter can take a share from any conveyor.'
        : '';
      return `The Core has ${step.have} of ${step.needed} ${ITEMS[step.item].name} for ${many ? `${name}s` : named(step.building)}. Draw a conveyor that brings it more.${how}`;
    }
    case 'collect': {
      return `The Core has ${step.have} of ${step.needed} ${ITEMS[step.item].name} for ${purpose(step.building)}. More is on its way.`;
    }
    case 'recycle':
      return `The Core cannot pay for ${purpose(step.building)}. Demolish something you do not need, for a full refund.`;
    case 'connect':
      return step.power === 'infernal'
        ? `Link ${named(step.building)} to an Infernal Generator with Infernal Poles, at most 7 tiles apart.`
        : `Link ${named(step.building)} to a Generator with Power Poles, at most 7 tiles apart.`;
    case 'more':
      return `${ITEMS[step.item].name} is what holds ${purpose(step.to ?? 'engine')} up. ${
        BUILDINGS[step.building].placement === 'deposit' ? 'Place' : 'Build'
      } another ${BUILDINGS[step.building].name} ${step.onFresh ? 'on a field that is not exhausted' : 'to get more of it'}.`;
    case 'divert':
      return `The Core has plenty of ${ITEMS[step.item].name}. Lead more of it to ${named(step.to)} instead.`;
    case 'more_power':
      return `${BUILDINGS[step.building].generator?.kind === 'infernal' ? 'Infernal power' : 'Power'} is short, so machines run slowly. Build another ${BUILDINGS[step.building].name}.`;
    case 'corruption':
      return `The Engine corrupts the ground around it, and that is good: machines work ${corruptedPercent(progress) - 100}% faster where all of their ground is corrupted.`;
    case 'unload':
      return `The Barge Pad is full, and nothing takes the ${ITEMS[step.item].name}. Lead it to the Core, which takes everything.`;
    case 'land':
      return `Click the Barge Pad and start the landing on ${PLANETS.frozen.name}.`;
    case 'warm':
      return `The cold stops ${named(step.building)}. A Heater that burns coal warms the ground, 7 tiles to every side.`;
    case 'blocked':
      if (step.to === 'gate')
        return `${ITEMS[step.item].name} blocks a conveyor into the Demon Gate, which takes no more of it until it is built up. Give each item its own conveyor.`;
      return `${ITEMS[step.item].name} blocks a conveyor into the Engine, which wants no more of it now. Give each item its own conveyor.`;
    case 'jammed': {
      const holder = BUILDINGS[step.holder].name;
      const { x, y } = step.at;
      return `${ITEMS[step.item].name} is stuck ${step.holder === 'conveyor' ? 'on' : 'in'} a ${holder} into ${named(step.to)}, which cannot use it: ${step.distance} tiles ${step.direction} of ${step.on ? 'the Core' : 'the Engine'}, at ${x}, ${y}. Demolish that ${holder} and place it again.`;
    }
    case 'wait':
      return `${ITEMS[step.item].name} is being made for the first time.`;
    case 'on_the_way':
      return `${ITEMS[step.item].name} is on its way to ${named(step.to)}.`;
    case 'research':
      return 'If you want better machines, build a Research Lab, lead Field Records to it and choose a technology under Research at the top.';
    case 'field_low':
      return `A field of ${ITEMS[step.item].name} runs low: ${fieldText(step)} left. Exhausted, it gives ${emptyPercent(progress)}% of the speed. ${step.isLast ? 'More machines make up for it' : 'Machines on a fuller field keep up the pace'}.`;
    case 'field_empty':
      return `A field of ${ITEMS[step.item].name} is exhausted. It still gives ${emptyPercent(progress)}% of the speed. ${step.isLast ? 'More machines' : 'More machines, or another field,'} make up for it.`;
    case 'gate': {
      const { size } = BUILDINGS.gate;
      return `Place the Demon Gate where all ${size} x ${size} tiles are corrupted, near the Engine. Demolish what stands in its way.`;
    }
    case 'build_up':
      return `The Demon Gate has ${step.have} of ${step.needed} ${ITEMS[step.item].name}. It takes cargo once it is built up.`;
    case 'load':
      return `The Demon Gate holds ${fieldText({ left: step.count, holds: step.capacity })} items of cargo. Lead more to it, or click the Engine and overload it to leave with less.`;
    case 'overload':
      return `The Demon Gate is full. Click the Engine and overload it to leave the planet.`;
    case 'leaving':
      return 'The Engine is overloaded. The Demon Gate takes cargo until the end, as long as it has room. Then you choose the next planet, and where to land on it.';
    case 'feeding':
      return 'The Engine is being fed. More machines feed it faster.';
    case 'done': {
      const isLast = progress.place !== null && !PLACES[progress.place + 1];
      return `The Engine has all it asked for. It still accepts more.${isLast ? ' No Gate leads on from this planet.' : ''}`;
    }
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
      return `Opens with the technology ${TECHNOLOGIES[opened.technology].name}, from a Research Lab`;
  }
}
