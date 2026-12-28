import { BUILDINGS } from '../data/buildings';
import { ITEMS } from '../data/resources';
import { BUILDABLE_TYPES } from '../shared/building';
import type { ToolControls, ToolModel } from '../shared/tools';
import { Button } from './Button';
import { describeItems } from './ItemList';
import { useToolStore } from './toolStore';

const PROBLEMS: Record<NonNullable<ToolModel['problem']>, string> = {
  out_of_bounds: 'Outside the map',
  lava: 'Cannot build on lava',
  occupied: 'Something is already here',
  needs_deposit: 'Place it fully on one deposit, such as iron ore, the light grey squares',
  cannot_afford: 'The Core does not hold enough',
  crosses_conveyor: 'Conveyors can only cross straight, over a junction',
  not_removable: 'This cannot be demolished',
};

const CATEGORIES = ['logistics', 'production', 'power'] as const;

const listed = (cost: ToolModel['cost']) =>
  describeItems(Object.fromEntries(cost.map(({ item, count }) => [item, count])));

function hint({ mode, building, cost, deposit }: ToolModel): string {
  if (mode === 'demolish') return 'Click or drag to demolish, for a full refund · Esc to stop';
  const price = cost.length > 0 ? `Costs ${listed(cost)} · ` : '';
  if (building === 'conveyor')
    return `${price}Drag to draw · R to turn, or flip the bend · Esc to stop`;
  if (building) return `${price}Click to build · R to turn · Esc to stop`;
  const ground = deposit ? `${ITEMS[deposit].name} deposit · ` : '';
  return `${ground}Click a building to inspect it · WASD or middle-drag to move · wheel to zoom`;
}

export function BuildBar({ tools }: { tools: ToolControls }) {
  const model = useToolStore();
  const { problem, cost } = model;

  return (
    <footer className="pointer-events-auto mt-auto border-t border-bronze/50 bg-iron/95 px-3 py-1.5">
      <p role="status" className="mb-1.5 h-4">
        {problem
          ? `✕ ${PROBLEMS[problem]}${problem === 'cannot_afford' ? `: ${listed(cost)}` : ''}`
          : hint(model)}
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {CATEGORIES.map((category) => (
          <div key={category} role="group" aria-label={category} className="flex gap-1">
            {BUILDABLE_TYPES.map((type, i) =>
              BUILDINGS[type].category === category ? (
                <Button
                  key={type}
                  title={`${BUILDINGS[type].description} Costs ${describeItems(BUILDINGS[type].cost)}.`}
                  aria-pressed={model.building === type}
                  onClick={() => tools.chooseBuilding(type)}
                >
                  <kbd className="mr-1 text-bone/70">{(i + 1) % 10}</kbd>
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
