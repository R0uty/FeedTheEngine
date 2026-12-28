import { useState } from 'react';
import { ENGINE_STAGES } from '../data/engine';
import { ITEMS } from '../data/resources';
import { Button } from './Button';
import { useHudStore } from './hudStore';
import { ItemList } from './ItemList';

/** One compact line about the Engine, with the lifetime totals on demand. */
export function EngineStatus() {
  const { stage, demand, totals } = useHudStore((hud) => hud.engine);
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
        <div className="absolute top-7 left-0 z-10 w-64 border border-bronze/50 bg-iron/95 p-2">
          <p>
            {demand.length > 0
              ? `Stage ${stage + 1} of ${ENGINE_STAGES.length}: ${ENGINE_STAGES[stage]?.name}`
              : 'It has taken all it asked for. It still accepts more.'}
          </p>
          <p className="mt-2 text-bone/70">Delivered in total</p>
          <ItemList items={totals} />
        </div>
      )}
    </div>
  );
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
