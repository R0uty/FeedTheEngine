import { useState } from 'react';
import { BUILDINGS } from '../data/buildings';
import { ENGINE_STAGES, stageBefore, type EngineStage } from '../data/engine';
import { PLACES } from '../data/journey';
import { isOffered, rulesOf } from '../data/progression';
import { RECIPES } from '../data/recipes';
import { ITEMS } from '../data/resources';
import type { RuleSet } from '../shared/journey';
import { Button } from './Button';
import { useHudStore } from './hudStore';
import { ItemList } from './ItemList';

/** One compact line about the Engine, with the lifetime totals on demand. */
export function EngineStatus() {
  const { stage, until, place, totals } = useHudStore((hud) => hud.engine);
  const next = stageBefore(until, stage);
  // A journey goes on after the last stage here.
  const last = place === null ? until : PLACES.at(-1)?.until;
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
        <div className="absolute top-7 left-0 z-10 whitespace-normal w-68 panel p-1">
          <p>
            {next
              ? `Stage ${stage + 1} of ${last}: ${next.name}`
              : 'It has taken all it asked for. It still accepts more.'}
          </p>
          {next && <p className="mt-2">{rewardText(next, rulesOf({ place }))}</p>}
          <p className="mt-2 text-bone/70">Delivered in total</p>
          <ItemList items={totals} />
        </div>
      )}
    </div>
  );
}

/** What completing a stage gives. */
function rewardText({ opens, insight }: EngineStage, rules: RuleSet): string {
  const names = [
    ...opens.buildings
      .filter((type) => isOffered(rules, BUILDINGS[type].rules))
      .map((type) => BUILDINGS[type].name),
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
