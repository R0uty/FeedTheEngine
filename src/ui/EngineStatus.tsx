import { useState } from 'react';
import { BUILDINGS } from '../data/buildings';
import { ENGINE_STAGES, type EngineStage } from '../data/engine';
import { RECIPES } from '../data/recipes';
import { ITEMS } from '../data/resources';
import { Button } from './Button';
import { useHudStore } from './hudStore';
import { ItemList } from './ItemList';

/** One compact line about the Engine, with the lifetime totals on demand. */
export function EngineStatus() {
  const { stage, demand, totals } = useHudStore((hud) => hud.engine);
  const next = ENGINE_STAGES[stage];
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <Button
        className="tabular-nums"
        aria-expanded={open}
        aria-label="The Engine"
        onClick={() => setOpen(!open)}
      >
        <EngineLine />
      </Button>
      {open && (
        <div className="absolute top-7 left-0 z-10 whitespace-normal w-64 border border-bronze/50 bg-iron/95 p-2">
          <p>
            {demand.length > 0
              ? `Stage ${stage + 1} of ${ENGINE_STAGES.length}: ${ENGINE_STAGES[stage]?.name}`
              : 'It has taken all it asked for. It still accepts more.'}
          </p>
          {next && <p className="mt-2">{rewardText(next)}</p>}
          <p className="mt-2 text-bone/70">Delivered in total</p>
          <ItemList items={totals} />
        </div>
      )}
    </div>
  );
}

/** What completing a stage gives. */
function rewardText({ opens, insight }: EngineStage): string {
  const names = [
    ...opens.buildings.map((type) => BUILDINGS[type].name),
    ...opens.recipes.map((id) => RECIPES[id]?.name),
  ];
  return `It will give ${insight} Insight${names.length > 0 ? ` and open: ${names.join(', ')}` : ''}.`;
}

function EngineLine() {
  const { stage, demand } = useHudStore((hud) => hud.engine);
  if (demand.length === 0) {
    return stage === 0 ? null : <>Delivery accepted. The Engine is not satisfied.</>;
  }
  return (
    <>
      {ENGINE_STAGES[stage]?.name}
      {demand.map(({ item, delivered, needed }) => (
        <span key={item} className="ml-2">
          {ITEMS[item].name} {delivered} / {needed}
        </span>
      ))}
    </>
  );
}
