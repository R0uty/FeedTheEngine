import { stageBefore } from '../data/engine';
import { isOffered, rulesOf } from '../data/progression';
import { TECHNOLOGIES } from '../data/technologies';
import type { ResearchControls } from '../shared/technology';
import { TECHNOLOGY_IDS } from '../shared/technology';
import { Button } from './Button';
import { useHudStore } from './hudStore';

/** What Insight can buy. */
export function InsightPanel({ controls }: { controls: ResearchControls }) {
  const insight = useHudStore((hud) => hud.insight);
  const known = useHudStore((hud) => hud.technologies);
  const next = useHudStore(({ engine }) => stageBefore(engine.until, engine.stage));
  const rules = useHudStore(({ engine }) => rulesOf(engine));

  return (
    <section
      aria-label="Insight"
      className="absolute top-7 right-0 z-10 max-h-[calc(100vh-14rem)] w-100 overflow-y-auto whitespace-normal panel p-1"
      data-hud
    >
      <p>
        <strong className="tabular-nums">{insight} Insight</strong> to spend.
        {next && ` The stage ${next.name} gives ${next.insight} more.`}
      </p>
      <ul className="mt-2 flex flex-col gap-2">
        {TECHNOLOGY_IDS.filter((id) => isOffered(rules, TECHNOLOGIES[id].rules)).map((id) => {
          const { name, description, insight: price } = TECHNOLOGIES[id];
          const owned = known.includes(id);
          const missing = price - insight;
          return (
            <li key={id} className="flex items-center gap-2 border-t border-bronze/30 pt-2">
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold">{name}</h3>
                <p className="text-bone/70">{description}</p>
              </div>
              {owned ? (
                <span>✓ Known</span>
              ) : (
                <Button
                  disabled={missing > 0}
                  title={missing > 0 ? `${missing} more Insight needed` : undefined}
                  aria-label={`${name} for ${price} Insight`}
                  onClick={() => controls.research(id)}
                >
                  {price} Insight
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
