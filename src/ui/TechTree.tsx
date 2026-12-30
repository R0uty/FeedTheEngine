import { useEffect, useRef, useState } from 'react';
import {
  isChoosable,
  isRecipeOpen,
  offeredTechnologies,
  recipeOpenedBy,
  rulesOf,
  type Progress,
} from '../data/progression';
import { recipeMaking } from '../data/recipes';
import { ITEMS } from '../data/resources';
import { TECHNOLOGIES } from '../data/technologies';
import {
  BRANCHES,
  type Branch,
  type ResearchControls,
  type ResearchModel,
  type TechnologyId,
} from '../shared/technology';
import { Button } from './Button';
import { opensWhen } from './guideText';
import { useHudStore } from './hudStore';
import { Sprite, type PictureOf } from './Sprite';
import { useProgress } from './useProgress';

const NAMES: Readonly<Record<Branch, string>> = {
  mining: 'Mining',
  foundry: 'Foundry',
  power: 'Power',
  logistics: 'Logistics',
  souls: 'Souls',
  containment: 'Containment',
};

/** What each one changes, until they have pictures of their own. */
const picture = (id: TechnologyId, pictureOf: PictureOf): string =>
  ({
    storage: pictureOf('storage'),
    cast_cogs: 'item-cog',
    sharper_drills: pictureOf('extractor'),
    hotter_fires: pictureOf('furnace'),
    tighter_gears: pictureOf('assembler'),
    slow_burning: pictureOf('generator'),
    swifter_rites: pictureOf('soul_forge'),
    long_vigil: pictureOf('infernal_generator'),
    containment_order: pictureOf('demon_forge'),
    rationing: 'item-refined_essence',
    deeper_holds: pictureOf('barge_pad'),
    banked_embers: pictureOf('heater'),
    deeper_seams: 'item-iron_ore',
    last_scrapings: pictureOf('deep_extractor'),
    wider_gate: pictureOf('gate'),
    seasoned_iron: 'item-iron_plate',
  })[id];

/** How many technologies come before one in its line. */
function depth(id: TechnologyId): number {
  const { after } = TECHNOLOGIES[id];
  return after ? depth(after) + 1 : 0;
}

function stateText(id: TechnologyId, research: ResearchModel, progress: Progress): string {
  const { cost, after } = TECHNOLOGIES[id];
  if (progress.technologies.includes(id)) return '✓ Known';
  const done = research.done[id] ?? 0;
  if (research.chosen === id) return `In research: ${done} / ${cost.sets}`;
  if (done > 0) return `Begun: ${done} / ${cost.sets}`;
  if (isChoosable(id, progress)) return 'Can be chosen';
  return after ? `After ${TECHNOLOGIES[after].name}` : '';
}

/** All technologies and what leads to them, over the whole window. The game goes on behind it. */
export function TechTree({
  controls,
  pictureOf,
  onClose,
}: {
  controls: ResearchControls;
  pictureOf: PictureOf;
  onClose: () => void;
}) {
  const research = useHudStore((hud) => hud.research);
  const progress = useProgress();
  const offered = offeredTechnologies(rulesOf(progress));
  const [picked, setPicked] = useState<TechnologyId>(
    () =>
      research.chosen ??
      offered.find((id) => isChoosable(id, progress)) ??
      offered[0] ??
      'sharper_drills',
  );
  const screen = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    screen.current?.focus();
    // Nobody can see what the keys of the tools and of the camera would do.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape') close.current();
      else if (!/^(Key|Digit|Arrow)/.test(event.code)) return;
      event.stopPropagation();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, []);

  const { chosen, credit } = research;
  return (
    <section
      ref={screen}
      tabIndex={-1}
      aria-label="Research"
      className="star-map fixed inset-0 z-40 flex flex-col gap-2 p-4 whitespace-normal outline-none"
      data-hud
    >
      <div className="flex items-center gap-4">
        <h2 className="font-title text-2xl">Research</h2>
        <p className="mr-auto text-bone/70" data-testid="research-now">
          {chosen
            ? `All Research Labs work on ${TECHNOLOGIES[chosen].name}.`
            : 'Nothing is chosen, so Research Labs stand still.'}
          {credit > 0 &&
            ` ${credit} sets are already paid for, from before there were Labs. What you choose uses them up first.`}
        </p>
        <Button title="Esc" onClick={onClose}>
          Close
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 gap-4">
        <div className="@container flex min-w-0 flex-1 flex-col gap-1 overflow-y-auto pr-1 [scrollbar-color:var(--color-bronze)_transparent]">
          {BRANCHES.map((branch) => {
            const line = offered.filter((id) => TECHNOLOGIES[id].branch === branch);
            return (
              <section
                key={branch}
                aria-label={NAMES[branch]}
                className="grid flex-1 grid-cols-3 items-center gap-x-5 @min-[40rem]:grid-cols-[6.5rem_repeat(3,minmax(0,1fr))] border-t border-bronze/30 py-1"
              >
                <h3 className="col-span-3 font-title text-[1.1em] @min-[40rem]:col-span-1">
                  {NAMES[branch]}
                </h3>
                {[0, 1, 2].map((column) => (
                  <div key={column} className="flex min-w-0 flex-col gap-1">
                    {line
                      .filter((id) => depth(id) === column)
                      .map((id) => (
                        <Tile
                          key={id}
                          id={id}
                          picture={picture(id, pictureOf)}
                          state={stateText(id, research, progress)}
                          isKnown={progress.technologies.includes(id)}
                          isOpen={progress.technologies.includes(id) || isChoosable(id, progress)}
                          share={(research.done[id] ?? 0) / TECHNOLOGIES[id].cost.sets}
                          isPicked={picked === id}
                          pick={() => setPicked(id)}
                        />
                      ))}
                  </div>
                ))}
              </section>
            );
          })}
        </div>
        <Details
          id={picked}
          picture={picture(picked, pictureOf)}
          research={research}
          progress={progress}
          controls={controls}
        />
      </div>
    </section>
  );
}

function Tile({
  id,
  picture,
  state,
  isKnown,
  isOpen,
  share,
  isPicked,
  pick,
}: {
  id: TechnologyId;
  picture: string;
  state: string;
  isKnown: boolean;
  /** Known, or it can be chosen. */
  isOpen: boolean;
  /** How much of it is done, from 0 to 1. */
  share: number;
  isPicked: boolean;
  pick: () => void;
}) {
  return (
    <div className="relative">
      {TECHNOLOGIES[id].after && (
        <span aria-hidden className="absolute top-1/2 right-full w-5 border-t border-bronze" />
      )}
      <Button
        look="tile"
        aria-pressed={isPicked}
        className={`flex w-full items-center gap-2 overflow-hidden px-1.5 py-1 text-left whitespace-normal! ${
          isKnown ? 'border-bronze bg-bronze/30' : isOpen ? '' : 'border-dashed text-bone/60'
        }`}
        onClick={pick}
      >
        <span className={isOpen ? 'flex' : 'flex opacity-40'}>
          <Sprite name={picture} size={2.5} />
        </span>
        <span className="min-w-0">
          <strong className="block">{TECHNOLOGIES[id].name}</strong>
          <span className="block tabular-nums">{state}</span>
        </span>
        {!isKnown && share > 0 && (
          <span
            aria-hidden
            className="absolute bottom-0 left-0 h-0.75 bg-bone"
            style={{ width: `${share * 100}%` }}
          />
        )}
      </Button>
    </div>
  );
}

function Details({
  id,
  picture,
  research,
  progress,
  controls,
}: {
  id: TechnologyId;
  picture: string;
  research: ResearchModel;
  progress: Progress;
  controls: ResearchControls;
}) {
  const { name, description, cost } = TECHNOLOGIES[id];
  const isKnown = progress.technologies.includes(id);
  const left = cost.sets - (research.done[id] ?? 0);
  return (
    <aside
      aria-label="Technology"
      className="w-60 shrink-0 self-start overflow-y-auto panel p-1 max-h-full"
    >
      <div className="flex items-center gap-2">
        <Sprite name={picture} size={3.5} />
        <h3 className="font-title text-[1.25em]">{name}</h3>
      </div>
      <p className="mt-1">{description}</p>
      <p className="mt-2 border-t border-bronze/50 pt-1 text-bone/70">
        {isKnown
          ? `It takes ${cost.sets} sets of records, each of`
          : `${left} of ${cost.sets} sets of records are left, each of`}
      </p>
      <ul className="mt-1 flex flex-col gap-1">
        {cost.records.map((item) => {
          const recipeId = recipeMaking(item);
          const isClosed = !isKnown && recipeId && !isRecipeOpen(recipeId, progress);
          return (
            <li key={item}>
              <span className="flex items-center gap-1">
                <Sprite name={`item-${item}`} size={1.5} />1 {ITEMS[item].name}
              </span>
              {isClosed && (
                <span className="block text-bone/70">{opensWhen(recipeOpenedBy(recipeId))}</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-2" data-testid="technology-state">
        {stateText(id, research, progress)}
      </p>
      {!isKnown && (
        <Button
          className="mt-1"
          disabled={research.chosen === id || !isChoosable(id, progress)}
          onClick={() => controls.research(id)}
        >
          Research {name}
        </Button>
      )}
      {!isKnown &&
        research.chosen !== null &&
        research.chosen !== id &&
        isChoosable(id, progress) && (
          <p className="mt-1 text-bone/70">
            What was found out about {TECHNOLOGIES[research.chosen].name} is kept.
          </p>
        )}
    </aside>
  );
}
