import { BUILDINGS } from '../data/buildings';
import { BUILDABLE_TYPES } from '../shared/building';
import type { ToolControls, ToolModel } from '../shared/tools';
import { Button } from './Button';
import { useToolStore } from './toolStore';

const PROBLEMS: Record<NonNullable<ToolModel['problem']>, string> = {
  out_of_bounds: 'Outside the map',
  lava: 'Cannot build on lava',
  occupied: 'Something is already here',
  needs_deposit: 'Place it fully on iron ore, the light grey squares',
  deposit_unusable: 'Only iron can be mined so far',
  crosses_conveyor: 'Conveyors cannot cross',
  not_removable: 'The Engine cannot be demolished',
};

function hint({ mode, building }: ToolModel): string {
  if (mode === 'demolish') return 'Click or drag to demolish · Esc to stop';
  if (building === 'conveyor') return 'Drag to draw · R to turn, or flip the bend · Esc to stop';
  if (building) return 'Click to build · R to turn · Esc to stop';
  return 'Click a building to inspect it · WASD or middle-drag to move · wheel to zoom';
}

export function BuildBar({ tools }: { tools: ToolControls }) {
  const model = useToolStore();

  return (
    <footer className="pointer-events-auto mt-auto border-t border-bronze/50 bg-iron/95 px-3 py-1.5">
      <p role="status" className="mb-1.5 h-4">
        {model.problem ? `✕ ${PROBLEMS[model.problem]}` : hint(model)}
      </p>
      <div className="flex gap-1.5">
        {BUILDABLE_TYPES.map((type, i) => (
          <Button
            key={type}
            aria-pressed={model.building === type}
            onClick={() => tools.chooseBuilding(type)}
          >
            <kbd className="mr-1.5 text-bone/70">{i + 1}</kbd>
            {BUILDINGS[type].name}
          </Button>
        ))}
        <Button
          className="ml-auto"
          aria-pressed={model.mode === 'demolish'}
          onClick={() => tools.toggleDemolish()}
        >
          <kbd className="mr-1.5 text-bone/70">X</kbd>
          Demolish
        </Button>
      </div>
    </footer>
  );
}
