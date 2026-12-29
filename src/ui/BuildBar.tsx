import { BUILDINGS } from '../data/buildings';
import { extractionRecipe } from '../data/recipes';
import { DEPOSIT_RESOURCES, ITEMS } from '../data/resources';
import {
  buildingOpenedBy,
  isBuildingOffered,
  isBuildingOpen,
  recipeOpenedBy,
} from '../data/progression';
import { BUILD_KEYS, BUILDABLE_TYPES, isMachineType } from '../shared/building';
import type { FieldLevel } from '../shared/hud';
import type { ItemId } from '../shared/items';
import type { Look } from '../shared/planet';
import type { ToolControls, ToolModel } from '../shared/tools';
import { Button } from './Button';
import { GuideLine } from './GuideLine';
import { fieldText, opensWhen } from './guideText';
import { describeCost, describeItems } from './ItemList';
import { useHudStore } from './hudStore';
import { useToolStore } from './toolStore';
import { useProgress } from './useProgress';

const PROBLEMS: Record<
  Exclude<ToolModel['problem'], null | 'locked' | 'locked_deposit' | 'lava'>,
  string
> = {
  out_of_bounds: 'Outside the map',
  unseen: 'Not explored yet. Build at the edge of the dark to see further',
  chasm: 'Cannot build over a chasm',
  wrong_planet: 'Only of use where the cold stops machines',
  occupied: 'Something is already here',
  needs_deposit: 'Place it fully on one deposit, such as iron ore, the light grey rocks',
  needs_corruption: 'All of its ground has to be corrupted',
  only_one: 'This planet has a Gate',
  cannot_afford: 'The Core does not hold enough',
  crosses_conveyor: 'Conveyors can only cross straight, over a junction',
  not_removable: 'This cannot be demolished',
  way_out: 'The Engine is overloaded. The Gate is the way out and cannot be demolished',
};

/** What the simulation calls lava is water on a green planet. */
const LAVA: Readonly<Record<Look, string>> = {
  cinder: 'Cannot build on lava',
  green: 'Cannot build on water',
};

const CATEGORIES = ['logistics', 'production', 'power'] as const;

const listed = (cost: ToolModel['cost']) =>
  describeItems(Object.fromEntries(cost.map(({ item, count }) => [item, count])));

/** The building is open, but what lies here is not. */
function depositLocked(building: ToolModel['building'], deposit: ItemId | null): string {
  const resource = DEPOSIT_RESOURCES.find((entry) => entry === deposit);
  const recipeId =
    building && isMachineType(building) && resource && extractionRecipe(building, resource);
  return recipeId && resource
    ? `${ITEMS[resource].deposit ?? ITEMS[resource].name}: ${opensWhen(recipeOpenedBy(recipeId))}`
    : 'Not open yet';
}

function problemText({ problem, locked, cost, building, deposit }: ToolModel, look: Look): string {
  if (problem === null) return '';
  if (problem === 'lava') return LAVA[look];
  if (problem === 'locked_deposit') return depositLocked(building, deposit);
  if (problem === 'locked') {
    if (!locked) return 'Not open yet';
    const when = opensWhen(buildingOpenedBy(locked));
    // Conveyors cross over a junction that places itself.
    return building === locked ? when : `${BUILDINGS[locked].name} needed here. ${when}`;
  }
  return `${PROBLEMS[problem]}${problem === 'cannot_afford' ? `: ${listed(cost)}` : ''}`;
}

/** What lies under the pointer, with what is left of it where ore runs out. */
function groundText(deposit: ItemId | null, field: FieldLevel | null): string {
  if (!deposit) return '';
  const { name, deposit: place } = ITEMS[deposit];
  // The two are not published together.
  if (field?.item !== deposit) return `${place ?? `${name} deposit`} · `;
  return `${place ?? name}: ${fieldText(field)} · `;
}

function hint({ mode, building, cost, deposit }: ToolModel, field: FieldLevel | null): string {
  if (mode === 'demolish') return 'Click or drag to demolish, for a full refund · Esc to stop';
  const price = cost.length > 0 ? `Costs ${listed(cost)} · ` : '';
  if (building === 'conveyor')
    return `${price}Drag to draw · R to turn, or flip the bend · Esc to stop`;
  // Where a machine goes that needs a deposit depends on what is left of it.
  const isDrill = building && BUILDINGS[building].placement === 'deposit';
  if (building)
    return `${isDrill && field ? groundText(deposit, field) : ''}${price}Click to build · R to turn · Esc to stop`;
  return `${groundText(deposit, field)}Click a building to inspect it · WASD or middle-drag to move · wheel to zoom`;
}

export function BuildBar({ tools }: { tools: ToolControls }) {
  const model = useToolStore();
  const progress = useProgress();
  const { building } = model;
  const landed = useHudStore((hud) => hud.landed);
  const look = useHudStore((hud) => hud.look);
  const field = useHudStore((hud) => hud.pointedField);
  // Said at once, before the pointer is over the world.
  const locked = building !== null && !isBuildingOpen(building, progress);
  const problem = locked ? opensWhen(buildingOpenedBy(building)) : problemText(model, look);

  return (
    <footer className="pointer-events-auto mt-auto border-t border-bronze/50 bg-iron/95 px-3 py-1.5">
      <GuideLine />
      <p role="status" className="mb-1.5 h-4">
        {problem ? `✕ ${problem}` : hint(model, field)}
        {!problem && landed && model.mode === 'select' && ' · M for the other planet'}
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {CATEGORIES.map((category) => (
          <div key={category} role="group" aria-label={category} className="flex gap-1">
            {BUILDABLE_TYPES.map((type, i) =>
              BUILDINGS[type].category === category && isBuildingOffered(type, progress) ? (
                <Button
                  key={type}
                  title={`${BUILDINGS[type].description} Costs ${describeCost(type)}.${
                    isBuildingOpen(type, progress) ? '' : ` ${opensWhen(buildingOpenedBy(type))}.`
                  }`}
                  look={isBuildingOpen(type, progress) ? 'plate' : 'line'}
                  className={isBuildingOpen(type, progress) ? '' : 'border-dashed text-bone/50'}
                  aria-pressed={model.building === type}
                  onClick={() => tools.chooseBuilding(type)}
                >
                  <kbd className="mr-1 text-bone/70">{BUILD_KEYS[i]}</kbd>
                  {BUILDINGS[type].name}
                </Button>
              ) : null,
            )}
          </div>
        ))}
        <Button
          className="ml-auto"
          aria-pressed={model.mode === 'demolish'}
          onClick={() => tools.toggleDemolish()}
        >
          <kbd className="mr-1 text-bone/70">X</kbd>
          Demolish
        </Button>
      </div>
    </footer>
  );
}
