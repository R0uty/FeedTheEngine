import { BUILDINGS } from '../data/buildings';
import { extractionRecipe } from '../data/recipes';
import { DEPOSIT_RESOURCES, ITEMS } from '../data/resources';
import {
  buildingOpenedBy,
  isBuildingOffered,
  isBuildingOpen,
  recipeOpenedBy,
  type Progress,
} from '../data/progression';
import { BUILD_KEYS, BUILDABLE_TYPES, isMachineType } from '../shared/building';
import type { FieldLevel } from '../shared/hud';
import type { ItemId } from '../shared/items';
import type { Look } from '../shared/planet';
import type { ToolControls, ToolModel } from '../shared/tools';
import { Button } from './Button';
import { GuideLine } from './GuideLine';
import { corruptedText, fieldText, opensWhen } from './guideText';
import { describeCost, describeItems } from './ItemList';
import { useHudStore } from './hudStore';
import { useSettingsStore } from './settingsStore';
import { Sprite, type PictureOf } from './Sprite';
import { useToolStore } from './toolStore';
import { useProgress } from './useProgress';
import { useWorldStore } from './worldStore';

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

const FROM_AFAR =
  'From afar, tools rest · Drag to spin the planet · Click a place to go there · wheel to zoom · Home for the Engine';
const LOST = 'Nothing is uncovered here · Home leads back to the Engine';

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

function hint(
  { mode, building, cost, deposit, corrupted }: ToolModel,
  field: FieldLevel | null,
  isBall: boolean,
  progress: Progress,
): string {
  if (mode === 'demolish') return 'Click or drag to demolish, for a full refund · Esc to stop';
  const price = cost.length > 0 ? `Costs ${listed(cost)} · ` : '';
  if (building === 'conveyor')
    return `${price}Drag to draw · R to turn, or flip the bend · Esc to stop`;
  // Where a machine goes that needs a deposit depends on what is left of it.
  const isDrill = building && BUILDINGS[building].placement === 'deposit';
  const gain = building && corrupted ? corruptedText(building, corrupted, progress) : '';
  if (building)
    return `${isDrill && field ? groundText(deposit, field) : ''}${gain && `${gain} · `}${price}Click to build · R to turn · Esc to stop`;
  return `${groundText(deposit, field)}Click a building to inspect it · WASD or middle-drag to move · wheel to zoom${isBall ? ' · Page Up or Page Down to tilt' : ''}`;
}

export function BuildBar({ tools, pictureOf }: { tools: ToolControls; pictureOf: PictureOf }) {
  const smith = useSettingsStore((settings) => settings.smith);
  const model = useToolStore();
  const progress = useProgress();
  const { building } = model;
  const landed = useHudStore((hud) => hud.landed);
  const look = useHudStore((hud) => hud.look);
  const field = useHudStore((hud) => hud.pointedField);
  const isBall = useWorldStore((world) => world.isBall);
  // Said at once, before the pointer is over the world.
  const locked = building !== null && !isBuildingOpen(building, progress);
  const problem = locked ? opensWhen(buildingOpenedBy(building)) : problemText(model, look);

  const line = model.isResting
    ? FROM_AFAR
    : model.isLost
      ? LOST
      : problem
        ? `✕ ${problem}`
        : hint(model, field, isBall, progress);

  return (
    <footer
      data-smith={smith || undefined}
      className="pointer-events-auto relative mt-auto border-t border-bronze/50 bg-iron/95 px-3 py-1"
    >
      {smith && <div aria-hidden className="smith" />}
      <GuideLine />
      <p role="status" className="mb-1 h-4">
        {line}
        {!problem && landed && model.mode === 'select' && ' · M for the other planet'}
      </p>
      <div className="flex flex-wrap items-stretch gap-1">
        {CATEGORIES.map((category) => (
          <div key={category} role="group" aria-label={category} className="tool-group contents">
            {BUILDABLE_TYPES.map((type, i) =>
              BUILDINGS[type].category === category && isBuildingOffered(type, progress) ? (
                <Button
                  key={type}
                  title={`${BUILDINGS[type].name}: ${BUILDINGS[type].description} Costs ${describeCost(type)}.${
                    isBuildingOpen(type, progress) ? '' : ` ${opensWhen(buildingOpenedBy(type))}.`
                  }`}
                  look="tile"
                  className={`tool ${isBuildingOpen(type, progress) ? '' : 'border-dashed text-bone/50 [&>[data-picture]]:opacity-40'}`}
                  aria-pressed={model.building === type}
                  onClick={() => tools.chooseBuilding(type)}
                >
                  <Tool shortcut={BUILD_KEYS[i]} name={BUILDINGS[type].name}>
                    <Sprite name={pictureOf(type)} size={1.75} />
                  </Tool>
                </Button>
              ) : null,
            )}
          </div>
        ))}
        <Button
          look="tile"
          title="Demolish, for a full refund"
          className="tool ml-auto"
          aria-pressed={model.mode === 'demolish'}
          onClick={() => tools.toggleDemolish()}
        >
          <Tool shortcut="X" name="Demolish">
            <span aria-hidden className="flex size-7 items-center justify-center text-xl">
              ✕
            </span>
          </Tool>
        </Button>
      </div>
    </footer>
  );
}

/** What is on a tile. The name is always there for a screen reader, also where it has no room. */
const Tool = ({
  shortcut,
  name,
  children,
}: {
  shortcut: string | undefined;
  name: string;
  children: React.ReactNode;
}) => (
  <>
    <kbd className="absolute top-0 left-1 z-1 text-bone/90 [text-shadow:0_0_3px_#000,0_0_3px_#000]">
      {shortcut}
    </kbd>{' '}
    {children}
    <span className="tool-name">{name}</span>
  </>
);
